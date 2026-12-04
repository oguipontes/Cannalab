"""Simulação — estimativas do ambiente a partir dos objetos colocados no espaço.

Modelo de regime permanente, simples de propósito (cada número tem uma
explicação curta na interface). Serve para comparar configurações e achar o
que falta, não para substituir medições.

Clima (com as luzes acesas e apagadas):
    calor G (W) = potência dos equipamentos ligados (quase toda vira calor)
    K (W/°C)   = exaustão + infiltração (0,335 W/°C por m³/h) + paredes (0,6 W/m²°C)
    T livre     = T externa + G ÷ K
    climatizador: retira até a capacidade (BTU × 0,293 W) para chegar ao seu
    ponto de ajuste; aquecedor: o inverso.
Umidade: razão de mistura do ar externo + transpiração ÷ vazão de ar, menos
    o que ar-condicionado (~0,8 L/h por 9.000 BTU em uso) e desumidificador retiram.
CO₂: ar externo − consumo das plantas na luz (~1,2 g/m²/h a 600 µmol/m²/s) ÷ vazão,
    mais o cilindro até o CO₂ desejado.
Luz: PPFD = PPF das luminárias × 0,9 ÷ área de cultivo; DLI = PPFD × horas × 0,0036.
Produção: ~0,45 g/m² por µmol/m²/s (até 1500), limitada a 7 g por litro de vaso.
"""

from __future__ import annotations

import math

from cannalab.simulacao import catalogo
from cannalab.simulacao.referencias import FASES, FRACAO_AGUA

W_POR_M3H = 1.2 * 1005 / 3600   # calor levado por 1 m³/h de ar a cada 1 °C
PERDA_PAREDES = 0.6             # W/m²·°C (sala fechada comum)
INFILTRACAO = 0.5               # trocas/h mesmo sem exaustor (frestas)
BTU_PARA_W = 0.293
PRESSAO = 101.325               # kPa


def psat(t: float) -> float:
    """Pressão de saturação do vapor (kPa), fórmula de Tetens."""
    return 0.61078 * math.exp(17.27 * t / (t + 237.3))


def razao_mistura(t: float, ur: float) -> float:
    pv = psat(t) * min(max(ur, 0), 100) / 100
    return 0.622 * pv / (PRESSAO - pv)


def ur_de(t: float, w: float) -> float:
    pv = w * PRESSAO / (0.622 + w)
    return 100 * pv / psat(t)


def _dentro(px: float, py: float, o: dict, folga: float = 0.0) -> bool:
    """O ponto está sobre a projeção do objeto (considera a rotação)?"""
    a = math.radians(-(o["rotacao"] or 0))
    dx, dy = px - o["x"], py - o["y"]
    lx = dx * math.cos(a) - dy * math.sin(a)
    ly = dx * math.sin(a) + dy * math.cos(a)
    return abs(lx) <= o["largura"] / 2 + folga and abs(ly) <= o["profundidade"] / 2 + folga


def _area_dentro(o: dict, largura: float, comprimento: float) -> float:
    """Área da projeção do objeto que fica dentro do espaço (aproximação pela caixa envolvente)."""
    a = math.radians(o["rotacao"] or 0)
    meia_l = (abs(o["largura"] * math.cos(a)) + abs(o["profundidade"] * math.sin(a))) / 2
    meia_p = (abs(o["largura"] * math.sin(a)) + abs(o["profundidade"] * math.cos(a))) / 2
    lx = max(0.0, min(largura, o["x"] + meia_l) - max(0.0, o["x"] - meia_l))
    ly = max(0.0, min(comprimento, o["y"] + meia_p) - max(0.0, o["y"] - meia_p))
    caixa = 4 * meia_l * meia_p
    return o["largura"] * o["profundidade"] * (lx * ly / caixa if caixa else 0)


def preparar(objetos: list[dict], itens: dict[int, dict]) -> list[dict]:
    """Junta a cada objeto seu tipo do catálogo e os parâmetros efetivos."""
    prontos = []
    for o in objetos:
        t = catalogo.tipo(o["tipo"])
        prontos.append({**o, "_tipo": t, "_p": catalogo.parametros_efetivos(o, itens.get(o.get("item_id")))})
    return prontos


def _clima(t_ext, calor, k, objetos):
    """Temperatura de equilíbrio e quanto cada equipamento de clima trabalha (0 a 1)."""
    t = t_ext + calor / k
    uso = {}
    frios = [o for o in objetos if o["_p"].get("btu")]
    if frios:
        capacidade = sum(o["_p"]["btu"] * BTU_PARA_W for o in frios)
        alvo = min(o["_p"].get("setpoint", 24) for o in frios)
        if t > alvo:
            necessario = (t - alvo) * k
            fracao = min(1.0, necessario / capacidade) if capacidade else 1.0
            t -= fracao * capacidade / k
            for o in frios:
                uso[o["id"]] = fracao
    quentes = [o for o in objetos if o["tipo"] == "aquecedor"]
    if quentes:
        capacidade = sum(o["_p"].get("potencia_w", 0) for o in quentes)
        alvo = max(o["_p"].get("setpoint", 20) for o in quentes)
        if t < alvo and capacidade:
            fracao = min(1.0, (alvo - t) * k / capacidade)
            t += fracao * capacidade / k
            for o in quentes:
                uso[o["id"]] = fracao
    return t, uso


def estimar(espaco: dict, objetos: list[dict]) -> dict:
    """Estimativas de todas as métricas estimáveis + grandezas auxiliares (energia, horas de uso)."""
    fase = espaco["fase"] if espaco["fase"] in FASES else "vegetativo"
    L, C, H = espaco["largura"], espaco["comprimento"], espaco["altura"]
    area, volume = L * C, L * C * H
    foto = espaco["fotoperiodo"] if espaco["fotoperiodo"] is not None else FASES[fase]["fotoperiodo"]
    foto = min(max(foto, 0), 24)

    por = lambda cond: [o for o in objetos if cond(o)]  # noqa: E731
    vasos = por(lambda o: o["_tipo"].get("planta"))
    luzes = por(lambda o: o["_p"].get("ppf"))
    superficies = por(lambda o: o["_tipo"].get("superficie"))
    exaustores = por(lambda o: o["tipo"].startswith("exaustor"))
    filtros = por(lambda o: o["tipo"] == "filtro_carvao")
    reservatorios = por(lambda o: o["tipo"].startswith("reservatorio"))

    # --- Luz ------------------------------------------------------------------
    area_cultivo = min(area, sum(_area_dentro(o, L, C) for o in superficies)) if superficies else area
    area_cultivo = max(area_cultivo, 0.01)
    ppf = sum(o["_p"]["ppf"] for o in luzes)
    ppfd = ppf * 0.9 / area_cultivo if foto > 0 else 0.0
    dli = ppfd * foto * 0.0036
    sob_luz = [v for v in vasos if any(_dentro(v["x"], v["y"], luz, folga=0.15) for luz in luzes)]
    cobertura = 100 * len(sob_luz) / len(vasos) if vasos else None
    potencia_luz = sum(o["_p"].get("potencia_w", 0) for o in luzes)

    # --- Água -----------------------------------------------------------------
    litros_vasos = sum(v["_p"].get("litros", 0) for v in vasos)
    agua_dia = litros_vasos * FRACAO_AGUA[fase]
    litros_reservatorio = sum(r["_p"].get("litros", 0) for r in reservatorios)
    autonomia = litros_reservatorio / agua_dia if agua_dia and reservatorios else None

    # --- Ar e clima -----------------------------------------------------------
    vazao_exaustao = sum(o["_p"].get("vazao_m3h", 0) for o in exaustores) * (0.8 if filtros else 1.0)
    vazao = vazao_exaustao + INFILTRACAO * volume
    superficie_paredes = 2 * (L * C + L * H + C * H)
    k = W_POR_M3H * vazao + PERDA_PAREDES * superficie_paredes

    def horas_fixas(o):
        h = o["_p"].get("horas_dia", o["_tipo"]["horas"])
        return h if isinstance(h, (int, float)) else 0

    # calor sempre ligado (exaustores, ventiladores, câmeras...) e calor das luzes
    calor_base = sum(o["_p"].get("potencia_w", 0) * min(horas_fixas(o), 24) / 24
                     for o in objetos if o["_tipo"]["horas"] not in ("luz", "clima"))
    calor_desumidificador = sum(o["_p"].get("potencia_w", 0) for o in objetos if o["tipo"] == "desumidificador")
    t_ext = espaco["temp_externa"]
    t_luz, uso_luz = _clima(t_ext, calor_base + potencia_luz + calor_desumidificador * 0.5, k, objetos)
    t_escuro, uso_escuro = _clima(t_ext, calor_base + calor_desumidificador * 0.5, k, objetos)
    temperatura = t_luz if foto > 0 else t_escuro

    # umidade (kg de água por hora)
    ar_kg_h = 1.2 * vazao
    w_ext = razao_mistura(t_ext, espaco["ur_externa"])
    transpiracao = agua_dia * 0.9 * (0.8 / foto if foto else 1 / 24)
    uso_clima = uso_luz if foto > 0 else uso_escuro
    retirado_ar = sum((o["_p"]["btu"] / 9000) * 0.8 * uso_clima.get(o["id"], 0)
                      for o in objetos if o["_p"].get("btu"))
    w = w_ext + max(transpiracao - retirado_ar, -w_ext * ar_kg_h * 0.5) / ar_kg_h
    for o in objetos:
        cap = o["_p"].get("capacidade_l_dia", 0) / 24
        alvo = o["_p"].get("setpoint_ur")
        if not cap or alvo is None:
            continue
        w_alvo = razao_mistura(temperatura, alvo)
        if o["tipo"] == "desumidificador" and w > w_alvo:
            retirar = min(cap, (w - w_alvo) * ar_kg_h)
            w -= retirar / ar_kg_h
            uso_clima[o["id"]] = retirar / cap
        elif o["tipo"] == "umidificador" and w < w_alvo:
            adicionar = min(cap, (w_alvo - w) * ar_kg_h)
            w += adicionar / ar_kg_h
            uso_clima[o["id"]] = adicionar / cap
    umidade = min(100.0, ur_de(temperatura, w))
    pv = psat(temperatura) * umidade / 100
    vpd = max(0.0, psat(temperatura - 1) - pv) if foto > 0 else max(0.0, psat(temperatura) - pv)

    # CO₂ (ppm) com as luzes acesas
    plantas = len(vasos)
    fator_fase = {"germinacao": 0.2, "muda": 0.4}.get(fase, 1.0)
    copa = min(area_cultivo, plantas * 0.36)
    consumo = copa * 1.2 * min(ppfd / 600, 1.5) * fator_fase if foto > 0 else 0.0
    co2 = espaco["co2_externo"] - consumo * 1000 / (vazao * 1.8)
    for o in por(lambda o: o["_p"].get("co2_g_h")):
        alvo = o["_p"].get("co2_alvo", 1000)
        if co2 < alvo:
            injetar = min(o["_p"]["co2_g_h"], (alvo - co2) * vazao * 1.8 / 1000)
            co2 += injetar * 1000 / (vazao * 1.8)
    co2 = max(co2, 150.0)

    renovacoes = vazao_exaustao / volume
    cadr = sum(o["_p"].get("cadr_m3h", 0) for o in objetos)
    trocas_total = vazao / volume
    pm25 = espaco["pm25_externo"] * trocas_total / (trocas_total + cadr / volume + 0.2)

    # --- Produção --------------------------------------------------------------
    g_m2 = 0.45 * min(ppfd, 1500) if plantas else 0.0
    producao_total = min(g_m2 * copa, 7 * litros_vasos) if plantas and luzes else 0.0
    producao_m2 = producao_total / area_cultivo if plantas else None

    # --- Horas de uso por objeto (para o custo de energia) ---------------------
    horas = {}
    for o in objetos:
        h = o["_tipo"]["horas"]
        if h == "luz":
            horas[o["id"]] = o["_p"].get("horas_dia", foto)
        elif h == "clima":
            horas[o["id"]] = uso_luz.get(o["id"], 0) * foto + uso_escuro.get(o["id"], 0) * (24 - foto)
            if o["id"] in uso_clima and o["_p"].get("capacidade_l_dia"):
                horas[o["id"]] = 24 * uso_clima[o["id"]]
        else:
            horas[o["id"]] = horas_fixas(o)

    return {
        "valores": {
            "temperatura": temperatura, "umidade": umidade, "vpd": vpd, "co2": co2, "renovacoes": renovacoes,
            "pm25": pm25, "ppfd": ppfd, "dli": dli, "fotoperiodo": foto, "cobertura_luz": cobertura,
            "agua_dia": agua_dia if vasos else None, "autonomia": autonomia,
            "densidade": plantas / area_cultivo if plantas else None, "producao_m2": producao_m2,
            "producao_total": producao_total if plantas else None,
            "producao_w": producao_total / potencia_luz if potencia_luz and plantas else None,
        },
        "auxiliares": {
            "area": area, "volume": volume, "area_cultivo": area_cultivo, "plantas": plantas,
            "temperatura_escuro": t_escuro, "vazao_m3h": vazao_exaustao, "calor_luz_w": potencia_luz,
            "potencia_luz_w": potencia_luz, "litros_vasos": litros_vasos, "copa_m2": copa,
            "vasos_fora_da_luz": len(vasos) - len(sob_luz), "fotoperiodo": foto,
        },
        "horas": horas,
    }
