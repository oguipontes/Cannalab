"""Catálogo de objetos da Simulação: tamanhos, preços e consumo de referência.

Medidas em metros. Preços em R$ de referência (2026), só para a primeira
estimativa: ao ligar o objeto a um item do Orçamento, valem o preço e a
potência do item.

Campos de cada tipo:
- ``forma``: como desenhar (caixa, cilindro, painel, porta, camera, tenda, rede);
- ``horas``: horas ligado por dia: número, ``"luz"`` (fotoperíodo) ou
  ``"clima"`` (o quanto o equipamento precisa trabalhar, calculado);
- ``parede``: fica presa a uma parede (portas, janelas, climatizador split);
- ``pendurado``: a altura padrão é perto do teto (luminárias, exaustores);
- ``superficie``: área de cultivo (estufas, bancadas) — o PPFD é medido nela;
- ``planta``: recebe uma planta (vasos);
- ``consumivel``: custo vira gasto mensal (preço ÷ meses de duração), não investimento;
- ``parametros``: valores técnicos editáveis (ver ``PARAMETROS``).
"""

from __future__ import annotations

GRUPOS = {
    "cultivo": "Cultivo",
    "clima": "Clima e ar",
    "luz": "Iluminação",
    "agua": "Água e irrigação",
    "nutricao": "Nutrição e insumos",
    "monitoramento": "Monitoramento",
    "seguranca": "Segurança e acesso",
    "outros": "Outros",
}

# Rótulo, unidade e passo de cada parâmetro técnico (para o painel de propriedades)
PARAMETROS = {
    "preco": ("Preço de referência", "R$", 10),
    "vida_util": ("Vida útil", "anos", 0.5),
    "potencia_w": ("Potência", "W", 5),
    "horas_dia": ("Horas ligado por dia", "h", 0.5),
    "ppf": ("Fluxo de fótons (PPF)", "µmol/s", 10),
    "btu": ("Capacidade de refrigeração", "BTU/h", 1000),
    "setpoint": ("Temperatura desejada", "°C", 0.5),
    "setpoint_ur": ("Umidade desejada", "%", 1),
    "capacidade_l_dia": ("Capacidade", "L/dia", 1),
    "vazao_m3h": ("Vazão de ar", "m³/h", 10),
    "cadr_m3h": ("Ar limpo entregue (CADR)", "m³/h", 10),
    "co2_g_h": ("Injeção máxima de CO₂", "g/h", 10),
    "co2_alvo": ("CO₂ desejado", "ppm", 50),
    "litros": ("Volume", "L", 1),
    "dura_meses": ("Dura", "meses", 0.5),
}


def _t(nome, grupo, categoria, forma, dims, cor, preco, vida=None, **extra) -> dict:
    largura, profundidade, altura = dims
    parametros = {"preco": preco}
    if vida:
        parametros["vida_util"] = vida
    parametros.update(extra.pop("parametros", {}))
    return {"nome": nome, "grupo": grupo, "categoria": categoria, "forma": forma, "largura": largura,
            "profundidade": profundidade, "altura": altura, "cor": cor, "elevacao": extra.pop("elevacao", 0.0),
            "horas": extra.pop("horas", None), "parametros": parametros, **extra}


VERDE, AZUL, CINZA, AREIA = "#7fc49b", "#8fb8dc", "#8b958e", "#c9b98a"
LILAS, PESSEGO, ROSA = "#b9a6dc", "#e0b088", "#d99aaa"
ESTR, CLIMA, SENSOR = "estrutura", "climatizacao", "sensores_automacao"  # categorias do Orçamento

TIPOS: dict[str, dict] = {
    # --- Cultivo ------------------------------------------------------------
    "estufa_60": _t("Estufa (grow tent) 60×60×160", "cultivo", ESTR, "tenda", (0.6, 0.6, 1.6), CINZA, 450, 5,
                    superficie=True),
    "estufa_120": _t("Estufa (grow tent) 120×120×200", "cultivo", ESTR, "tenda", (1.2, 1.2, 2.0), CINZA, 1100, 5,
                     superficie=True),
    "bancada": _t("Bancada de cultivo", "cultivo", ESTR, "caixa", (1.2, 0.8, 0.8), AREIA, 700, 10,
                  superficie=True, apoio=True),
    "prateleira": _t("Prateleira de cultivo (3 níveis)", "cultivo", ESTR, "caixa", (1.2, 0.5, 1.8), AREIA, 900, 10,
                     superficie=True),
    "vaso_11": _t("Vaso de tecido 11 L", "cultivo", ESTR, "cilindro", (0.25, 0.25, 0.25), VERDE, 15, 3,
                  planta=True, parametros={"litros": 11}),
    "vaso_20": _t("Vaso de tecido 20 L", "cultivo", ESTR, "cilindro", (0.32, 0.32, 0.28), VERDE, 22, 3,
                  planta=True, parametros={"litros": 20}),
    "vaso_30": _t("Vaso de tecido 30 L", "cultivo", ESTR, "cilindro", (0.38, 0.38, 0.30), VERDE, 30, 3,
                  planta=True, parametros={"litros": 30}),
    "bandeja_germinacao": _t("Bandeja de germinação com cúpula", "cultivo", ESTR, "caixa", (0.55, 0.3, 0.2),
                             VERDE, 60, 3),
    "rede_scrog": _t("Rede de tutoramento (SCROG)", "cultivo", ESTR, "rede", (1.2, 1.2, 0.02), VERDE, 60, 2,
                     elevacao=0.6),
    "varal_secagem": _t("Rede de secagem suspensa", "cultivo", ESTR, "cilindro", (0.6, 0.6, 0.6), AREIA, 120, 4,
                        pendurado=True),
    "ferramentas": _t("Ferramentas de poda e manejo", "cultivo", "outros", "caixa", (0.3, 0.2, 0.1), CINZA, 80, 3),

    # --- Clima e ar ---------------------------------------------------------
    "ar_split": _t("Ar-condicionado split 9.000 BTU", "clima", CLIMA, "caixa", (0.8, 0.2, 0.3), AZUL, 2200, 10,
                   parede=True, elevacao=1.9, horas="clima",
                   parametros={"potencia_w": 800, "btu": 9000, "setpoint": 24}),
    "ar_portatil": _t("Climatizador portátil 12.000 BTU", "clima", CLIMA, "caixa", (0.45, 0.4, 0.75), AZUL, 2600,
                      8, horas="clima", parametros={"potencia_w": 1200, "btu": 12000, "setpoint": 24}),
    "umidificador": _t("Umidificador", "clima", CLIMA, "cilindro", (0.25, 0.25, 0.35), AZUL, 250, 4,
                       horas="clima", parametros={"potencia_w": 30, "capacidade_l_dia": 6, "setpoint_ur": 65}),
    "desumidificador": _t("Desumidificador", "clima", CLIMA, "caixa", (0.35, 0.25, 0.55), AZUL, 1500, 6,
                          horas="clima", parametros={"potencia_w": 300, "capacidade_l_dia": 20, "setpoint_ur": 50}),
    "aquecedor": _t("Aquecedor elétrico", "clima", CLIMA, "caixa", (0.35, 0.2, 0.45), PESSEGO, 250, 5,
                    horas="clima", parametros={"potencia_w": 1500, "setpoint": 20}),
    "ventilador": _t("Ventilador de circulação", "clima", CLIMA, "cilindro", (0.25, 0.15, 0.3), AZUL, 120, 4,
                     elevacao=1.0, horas=24, parametros={"potencia_w": 25}),
    "exaustor_150": _t("Exaustor em linha 150 mm", "clima", CLIMA, "cilindro", (0.35, 0.2, 0.2), AZUL, 450, 6,
                       pendurado=True, horas=24, parametros={"potencia_w": 60, "vazao_m3h": 400}),
    "exaustor_200": _t("Exaustor em linha 200 mm", "clima", CLIMA, "cilindro", (0.4, 0.25, 0.25), AZUL, 750, 6,
                       pendurado=True, horas=24, parametros={"potencia_w": 110, "vazao_m3h": 800}),
    "filtro_carvao": _t("Filtro de carvão ativado (odor)", "clima", CLIMA, "cilindro", (0.25, 0.25, 0.5), CINZA,
                        400, 1.5, pendurado=True, parametros={"vazao_m3h": 450}),
    "purificador": _t("Purificador de ar HEPA", "clima", CLIMA, "caixa", (0.35, 0.25, 0.6), AZUL, 900, 6,
                      horas=24, parametros={"potencia_w": 45, "cadr_m3h": 250}),
    "co2_cilindro": _t("Cilindro de CO₂ com regulador", "clima", CLIMA, "cilindro", (0.25, 0.25, 1.0), CINZA,
                       1200, 10, parametros={"co2_g_h": 200, "co2_alvo": 1000}),

    # --- Iluminação ---------------------------------------------------------
    "led_mudas": _t("Luminária LED para mudas 40 W", "luz", "iluminacao", "painel", (1.2, 0.1, 0.05), ROSA, 180, 5,
                    pendurado=True, horas="luz", parametros={"potencia_w": 40, "ppf": 100}),
    "led_100": _t("Painel LED 100 W", "luz", "iluminacao", "painel", (0.3, 0.3, 0.05), ROSA, 600, 6,
                  pendurado=True, horas="luz", parametros={"potencia_w": 100, "ppf": 270}),
    "led_320": _t("Painel LED 320 W (barras)", "luz", "iluminacao", "painel", (0.9, 0.9, 0.06), ROSA, 2200, 7,
                  pendurado=True, horas="luz", parametros={"potencia_w": 320, "ppf": 880}),
    "led_650": _t("Painel LED 650 W (barras)", "luz", "iluminacao", "painel", (1.1, 1.1, 0.06), ROSA, 4200, 7,
                  pendurado=True, horas="luz", parametros={"potencia_w": 650, "ppf": 1750}),
    "timer": _t("Temporizador digital", "luz", SENSOR, "caixa", (0.1, 0.06, 0.1), CINZA, 60, 4,
                elevacao=1.2, parede=True),

    # --- Água e irrigação ---------------------------------------------------
    "reservatorio_50": _t("Reservatório 50 L", "agua", "irrigacao", "caixa", (0.45, 0.35, 0.4), AZUL, 120, 6,
                          parametros={"litros": 50}),
    "reservatorio_100": _t("Reservatório 100 L", "agua", "irrigacao", "caixa", (0.55, 0.45, 0.55), AZUL, 180, 6,
                           parametros={"litros": 100}),
    "bomba": _t("Bomba d'água submersa", "agua", "irrigacao", "caixa", (0.12, 0.1, 0.1), AZUL, 150, 3,
                horas=0.5, parametros={"potencia_w": 35}),
    "gotejamento": _t("Kit de irrigação por gotejamento", "agua", "irrigacao", "caixa", (1.2, 0.05, 0.03), AZUL,
                      120, 2),
    "osmose": _t("Filtro de osmose reversa", "agua", "irrigacao", "caixa", (0.4, 0.2, 0.45), AZUL, 900, 5),

    # --- Nutrição e insumos -------------------------------------------------
    "substrato": _t("Substrato (saco 50 L)", "nutricao", "insumos", "caixa", (0.5, 0.35, 0.15), AREIA, 80,
                    consumivel=True, parametros={"dura_meses": 4}),
    "fertilizantes": _t("Fertilizantes (vegetativo e floração)", "nutricao", "insumos", "caixa", (0.3, 0.2, 0.25),
                        LILAS, 280, consumivel=True, parametros={"dura_meses": 6}),
    "ajuste_ph": _t("Soluções de ajuste de pH (up/down)", "nutricao", "insumos", "caixa", (0.2, 0.1, 0.2), LILAS, 90,
                    consumivel=True, parametros={"dura_meses": 6}),
    "suplementos": _t("Enraizador e suplementos", "nutricao", "insumos", "caixa", (0.2, 0.1, 0.2), LILAS, 120,
                      consumivel=True, parametros={"dura_meses": 6}),
    "calibracao": _t("Soluções de calibração (pH e EC)", "nutricao", "insumos", "caixa", (0.15, 0.1, 0.15), LILAS, 70,
                     consumivel=True, parametros={"dura_meses": 6}),
    "epi": _t("EPIs (luvas, jaleco, óculos)", "nutricao", "insumos", "caixa", (0.4, 0.3, 0.2), LILAS, 150,
              consumivel=True, parametros={"dura_meses": 6}),

    # --- Monitoramento ------------------------------------------------------
    "termohigrometro": _t("Termo-higrômetro", "monitoramento", SENSOR, "caixa", (0.1, 0.03, 0.1), CINZA, 80,
                          3, elevacao=1.2, parede=True),
    "controlador": _t("Controlador de ambiente (temp., UR, CO₂)", "monitoramento", SENSOR, "caixa",
                      (0.2, 0.05, 0.15), CINZA, 700, 6, elevacao=1.4, parede=True, horas=24,
                      parametros={"potencia_w": 5}),
    "sensor_co2": _t("Sensor de CO₂", "monitoramento", SENSOR, "caixa", (0.1, 0.04, 0.1), CINZA, 600, 5,
                     elevacao=1.2, parede=True),
    "monitor_ar": _t("Monitor de qualidade do ar (PM2.5)", "monitoramento", SENSOR, "caixa",
                     (0.12, 0.06, 0.12), CINZA, 400, 5, elevacao=1.2, parede=True),
    "medidor_ph_ec": _t("Medidor de pH e EC", "monitoramento", SENSOR, "caixa", (0.05, 0.03, 0.18), CINZA,
                        300, 3),
    "medidor_par": _t("Medidor de luz (PAR)", "monitoramento", SENSOR, "caixa", (0.1, 0.06, 0.15), CINZA,
                      1200, 6),

    # --- Segurança e acesso -------------------------------------------------
    "porta_digital": _t("Porta com fechadura biométrica", "seguranca", ESTR, "porta", (0.9, 0.06, 2.1), PESSEGO,
                        1500, 10, parede=True, acesso=True),
    "porta_senha": _t("Porta com fechadura por senha", "seguranca", ESTR, "porta", (0.9, 0.06, 2.1), PESSEGO, 900,
                      10, parede=True, acesso=True),
    "porta": _t("Porta comum", "seguranca", ESTR, "porta", (0.8, 0.06, 2.1), AREIA, 600, 15, parede=True),
    "janela": _t("Janela vedada", "seguranca", ESTR, "porta", (1.0, 0.06, 1.0), AZUL, 400, 15, parede=True,
                 elevacao=1.1),
    "camera": _t("Câmera de segurança", "seguranca", SENSOR, "camera", (0.12, 0.12, 0.12), CINZA, 300, 5,
                 elevacao=2.2, parede=True, horas=24, parametros={"potencia_w": 5}),
    "sensor_presenca": _t("Sensor de presença", "seguranca", SENSOR, "caixa", (0.08, 0.05, 0.08), CINZA,
                          120, 5, elevacao=2.2, parede=True, horas=24, parametros={"potencia_w": 1}),
    "alarme": _t("Central de alarme", "seguranca", SENSOR, "caixa", (0.25, 0.08, 0.2), CINZA, 500, 8,
                 elevacao=1.5, parede=True, horas=24, parametros={"potencia_w": 5}),
    "extintor": _t("Extintor de incêndio (CO₂)", "seguranca", "outros", "cilindro", (0.2, 0.2, 0.6), ROSA, 250, 5),

    # --- Outros -------------------------------------------------------------
    "generico": _t("Objeto genérico", "outros", "outros", "caixa", (0.5, 0.5, 0.5), CINZA, 0),
}


def tipo(chave: str) -> dict:
    return TIPOS.get(chave) or TIPOS["generico"]


def parametros_efetivos(objeto: dict, item: dict | None = None) -> dict:
    """Parâmetros do catálogo + os editados no objeto + preço/potência/vida do item ligado."""
    p = {**tipo(objeto["tipo"])["parametros"], **(objeto.get("parametros") or {})}
    if item:
        p["preco"] = item.get("preco_pago") or item["preco_unitario"]  # pago de verdade, se já comprou
        if item.get("potencia_w") is not None:
            p["potencia_w"] = item["potencia_w"]
        if item.get("vida_util_anos"):
            p["vida_util"] = item["vida_util_anos"]
        if item.get("horas_dia") is not None and tipo(objeto["tipo"])["horas"] not in ("luz", "clima"):
            p["horas_dia"] = item["horas_dia"]
    return p
