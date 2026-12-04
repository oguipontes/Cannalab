"""Simulação — análise de um espaço: métricas x metas, custos, avisos e relatório.

Valor atual de cada métrica = a medição mais recente, se houver; senão, a estimativa.

Custos do espaço (cada objeto conta como 1 unidade):
    investimento = Σ preço dos objetos que não são consumíveis
    mensal       = energia + água + insumos (consumíveis ÷ meses de duração)
                   + manutenção (% do investimento/ano, das premissas) + depreciação
    por ciclo    = mensal × duração do ciclo (soma das fases)
O preço, a potência e a vida útil vêm do item do Orçamento quando o objeto está ligado a um.
"""

from __future__ import annotations

import sqlite3
from datetime import date

from cannalab.orcamento import itens as orcamento
from cannalab.orcamento.calculos import reais
from cannalab.simulacao import catalogo, espacos, estimativas
from cannalab.simulacao.referencias import DIAS_CICLO, FASES, GRUPOS_METRICAS, METRICAS

MESES_CICLO = DIAS_CICLO / 30.4


def _status(valor, meta) -> str:
    if valor is None:
        return "sem_dado"
    if not meta or (meta["minimo"] is None and meta["maximo"] is None):
        return "sem_meta"
    if meta["minimo"] is not None and valor < meta["minimo"] - 1e-9:
        return "abaixo"
    if meta["maximo"] is not None and valor > meta["maximo"] + 1e-9:
        return "acima"
    return "ok"


def _itens_por_id(con: sqlite3.Connection) -> dict[int, dict]:
    return orcamento.por_id(con)


def custos(espaco: dict, objetos: list[dict], est: dict, premissas: dict, itens: dict[int, dict]) -> dict:
    linhas_custo = []
    for o in objetos:
        t, p = o["_tipo"], o["_p"]
        preco = float(p.get("preco") or 0)
        potencia = float(p.get("potencia_w") or 0)
        horas = est["horas"].get(o["id"], 0)
        kwh = potencia * horas * 30 / 1000
        item = itens.get(o.get("item_id"))
        consumivel = bool(t.get("consumivel"))
        linhas_custo.append({
            "objeto_id": o["id"], "tipo": o["tipo"], "nome": o.get("nome") or t["nome"], "grupo": t["grupo"],
            "categoria": item["categoria"] if item else t["categoria"], "item_id": o.get("item_id"),
            "item": item["item"] if item else None, "preco": preco, "consumivel": consumivel,
            "mensal_insumo": preco / max(float(p.get("dura_meses") or MESES_CICLO), 0.1) if consumivel else 0.0,
            "depreciacao": preco / p["vida_util"] / 12 if p.get("vida_util") and not consumivel else 0.0,
            "potencia_w": potencia, "horas_dia": horas, "kwh_mes": kwh,
        })
    investimento = sum(c["preco"] for c in linhas_custo if not c["consumivel"])
    kwh_mes = sum(c["kwh_mes"] for c in linhas_custo)
    agua_l_dia = est["valores"]["agua_dia"] or 0
    mensal = {
        "energia": kwh_mes * premissas["tarifa_kwh"],
        "agua": agua_l_dia * 30 / 1000 * premissas["tarifa_agua_m3"],
        "insumos": sum(c["mensal_insumo"] for c in linhas_custo),
        "manutencao": investimento * premissas["manutencao_pct_capex_ano"] / 100 / 12,
        "depreciacao": sum(c["depreciacao"] for c in linhas_custo),
    }
    mensal["total"] = sum(mensal.values())

    # agrupa objetos iguais (ex.: 8 vasos de 20 L) para a tabela
    agrupados: dict[tuple, dict] = {}
    for c in linhas_custo:
        chave = (c["tipo"], c["nome"], c["item_id"], c["preco"])
        g = agrupados.setdefault(chave, {**c, "quantidade": 0, "subtotal": 0.0, "kwh_mes": 0.0, "objetos": []})
        g["quantidade"] += 1
        g["subtotal"] += c["preco"]
        g["kwh_mes"] += c["kwh_mes"]
        g["objetos"].append(c["objeto_id"])
    por_categoria: dict[str, float] = {}
    for c in linhas_custo:
        if not c["consumivel"]:
            por_categoria[c["categoria"]] = por_categoria.get(c["categoria"], 0) + c["preco"]

    custo_ciclo = mensal["total"] * MESES_CICLO
    producao = est["valores"]["producao_total"] or 0
    plantas = est["auxiliares"]["plantas"]
    return {
        "itens": sorted(agrupados.values(), key=lambda g: (g["consumivel"], -g["subtotal"])),
        "investimento": investimento,
        "investimento_por_categoria": sorted(
            [{"categoria": k, "rotulo": orcamento.CATEGORIAS.get(k, k), "valor": v} for k, v in por_categoria.items()],
            key=lambda x: x["valor"], reverse=True),
        "investimento_m2": investimento / est["auxiliares"]["area"],
        "mensal": mensal,
        "kwh_mes": kwh_mes,
        "energia_por_grupo": sorted(
            [{"grupo": g, "rotulo": catalogo.GRUPOS[g],
              "kwh_mes": sum(c["kwh_mes"] for c in linhas_custo if c["grupo"] == g)} for g in catalogo.GRUPOS
             if any(c["grupo"] == g and c["kwh_mes"] for c in linhas_custo)],
            key=lambda x: x["kwh_mes"], reverse=True),
        "custo_ciclo": custo_ciclo,
        "meses_ciclo": MESES_CICLO,
        "custo_grama": custo_ciclo / producao if producao else None,
        "custo_planta": custo_ciclo / plantas if plantas else None,
        "sem_item": sum(1 for c in linhas_custo if not c["item_id"]),
        "tarifa_kwh": premissas["tarifa_kwh"],
    }


def _avisos(espaco: dict, objetos: list[dict], metricas: list[dict], est: dict) -> list[dict]:
    """Itens faltando e problemas de montagem, do mais grave ao mais leve."""
    tem = lambda *prefixos: any(o["tipo"].startswith(prefixos) for o in objetos)  # noqa: E731
    por_chave = {m["chave"]: m for m in metricas}
    fase = espaco["fase"]
    escuro = fase == "secagem"
    avisos: list[dict] = []

    def aviso(nivel, titulo, texto, sugestao=None):
        avisos.append({"nivel": nivel, "titulo": titulo, "texto": texto, "sugestao": sugestao})

    def fora(chave):
        m = por_chave.get(chave)
        return m and m["status"] in ("abaixo", "acima") and m["origem"] == "estimativa"

    if not objetos:
        aviso("info", "Espaço vazio", "Adicione objetos do catálogo para estimar clima, luz, produção e custos.")
        return avisos
    if not tem("vaso") and fase != "secagem":
        aviso("alerta", "Sem vasos", "Sem vasos não há plantas: produção, água e densidade ficam sem estimativa.",
              "vaso_20")
    if not escuro and not tem("led"):
        aviso("critico", "Sem iluminação", "Em cultivo indoor a luz artificial é obrigatória.", "led_320")
    elif fora("ppfd"):
        m = por_chave["ppfd"]
        if m["status"] == "abaixo":
            aviso("alerta", "Luz insuficiente para a fase",
                  f"PPFD estimado de {m['valor']:.0f} µmol/m²/s, abaixo da meta. Adicione luminárias ou reduza a "
                  "área de cultivo.", "led_320")
        else:
            aviso("info", "Luz acima da meta", "Diminua a potência (dimmer), suba as luminárias ou amplie a área.")
    if est["auxiliares"]["vasos_fora_da_luz"]:
        n = est["auxiliares"]["vasos_fora_da_luz"]
        aviso("alerta", f"{n} {'vaso fora' if n == 1 else 'vasos fora'} da luz",
              "Mova os vasos para baixo das luminárias (contorno rosa na planta).")
    if not tem("exaustor"):
        aviso("critico", "Sem exaustão", "Sem exaustor o calor, a umidade e o odor se acumulam e o CO₂ cai.",
              "exaustor_150")
    elif fora("renovacoes"):
        aviso("alerta", "Renovação de ar fora da meta",
              f"{por_chave['renovacoes']['valor']:.0f} trocas/h. Ajuste a vazão ou o tamanho do exaustor.",
              "exaustor_200")
    if tem("exaustor") and not tem("filtro_carvao"):
        aviso("alerta", "Sem filtro de carvão", "O ar que sai leva odor. O filtro na exaustão evita incômodos.",
              "filtro_carvao")
    if not tem("ventilador") and not escuro:
        aviso("alerta", "Sem circulação interna",
              "Ventiladores evitam bolsões de umidade, fortalecem os caules e previnem fungos.", "ventilador")
    if fora("temperatura"):
        m = por_chave["temperatura"]
        if m["status"] == "acima":
            aviso("critico" if m["valor"] > 32 else "alerta", "Temperatura acima da meta",
                  f"Estimativa de {m['valor']:.1f} °C com as luzes acesas. Um climatizador ou mais exaustão resolve.",
                  None if tem("ar_") else "ar_split")
        else:
            aviso("alerta", "Temperatura abaixo da meta", f"Estimativa de {m['valor']:.1f} °C.",
                  None if tem("aquecedor") else "aquecedor")
    if fora("umidade"):
        m = por_chave["umidade"]
        if m["status"] == "acima":
            aviso("alerta", "Umidade acima da meta",
                  f"Estimativa de {m['valor']:.0f}%. Risco de mofo nas flores; um desumidificador ajuda.",
                  None if tem("desumidificador") else "desumidificador")
        else:
            aviso("alerta", "Umidade abaixo da meta", f"Estimativa de {m['valor']:.0f}%.",
                  None if tem("umidificador") else "umidificador")
    if fora("co2") and por_chave["co2"]["status"] == "abaixo":
        aviso("info", "CO₂ abaixo da meta", "As plantas consomem o CO₂ mais rápido do que a exaustão repõe. "
              "Mais exaustão ou um cilindro de CO₂ ajudam.", None if tem("co2") else "co2_cilindro")
    if fora("pm25"):
        aviso("info", "Ar com muitas partículas", "Um purificador HEPA reduz poeira e esporos.", "purificador")
    if tem("vaso") and not tem("reservatorio"):
        aviso("info", "Sem reservatório", "Um reservatório facilita preparar a solução nutritiva e regar.",
              "reservatorio_50")
    elif fora("autonomia"):
        aviso("info", "Reservatório pequeno", "A água dura menos que a meta de autonomia.", "reservatorio_100")
    if tem("vaso") and not tem("fertilizantes"):
        aviso("info", "Sem fertilizantes", "Registre os nutrientes para que entrem no custo mensal.", "fertilizantes")
    if not tem("substrato") and tem("vaso"):
        aviso("info", "Sem substrato", "Inclua o substrato dos vasos para o custo por ciclo ficar completo.",
              "substrato")
    if not tem("termohigrometro", "controlador"):
        aviso("alerta", "Sem termo-higrômetro", "Sem ele não há como registrar temperatura e umidade reais.",
              "termohigrometro")
    if tem("vaso") and not tem("medidor_ph_ec"):
        aviso("info", "Sem medidor de pH e EC", "Necessário para acompanhar a solução nutritiva.", "medidor_ph_ec")
    if not tem("camera"):
        aviso("alerta", "Sem câmera de segurança", "Registro de acesso e monitoramento remoto do cultivo.", "camera")
    if not any(o["_tipo"].get("acesso") for o in objetos):
        aviso("alerta", "Sem controle de acesso", "Uma porta com biometria ou senha restringe a entrada a pessoas "
              "autorizadas.", "porta_digital")
    if not tem("extintor"):
        aviso("info", "Sem extintor", "Há muitos equipamentos elétricos ligados por horas.", "extintor")

    # montagem
    L, C, H = espaco["largura"], espaco["comprimento"], espaco["altura"]
    fora_do_espaco = [o for o in objetos if not (0 <= o["x"] <= L and 0 <= o["y"] <= C)]
    if fora_do_espaco:
        aviso("alerta", "Objetos fora do espaço", f"{len(fora_do_espaco)} objeto(s) estão fora das paredes.")
    altos = [o for o in objetos if o["elevacao"] + o["altura"] > H + 1e-6]
    if altos:
        aviso("alerta", "Objetos acima do teto", f"{len(altos)} objeto(s) passam do pé-direito de {H:g} m.")
    ordem = {"critico": 0, "alerta": 1, "info": 2}
    return sorted(avisos, key=lambda a: ordem[a["nivel"]])


def analisar(con: sqlite3.Connection, espaco_id: int) -> dict:
    espaco = espacos.obter(con, espaco_id)
    itens = _itens_por_id(con)
    objetos = estimativas.preparar(espaco["objetos"], itens)
    est = estimativas.estimar(espaco, objetos)
    metas = espaco["metas"][espaco["fase"]]

    ultimas, contagem = espacos.ultimas_medicoes(con, espaco_id)

    metricas = []
    for chave, (grupo, rotulo, unidade, casas, estimavel, explicacao) in METRICAS.items():
        estimado = est["valores"].get(chave) if estimavel else None
        medida = ultimas.get(chave)
        valor = medida["valor"] if medida else estimado
        meta = metas.get(chave)
        metricas.append({
            "chave": chave, "grupo": grupo, "rotulo": rotulo, "unidade": unidade, "casas": casas,
            "estimavel": estimavel, "explicacao": explicacao, "estimado": estimado,
            "medido": medida["valor"] if medida else None, "medido_em": medida["data"] if medida else None,
            "medicoes": contagem.get(chave, 0), "valor": valor,
            "origem": "medicao" if medida else ("estimativa" if estimado is not None else None),
            "origem_medicao": medida["origem"] if medida else None,
            "meta": meta, "status": _status(valor, meta),
        })

    premissas = orcamento.premissas(con)
    c = custos(espaco, objetos, est, premissas, itens)
    com_meta = [m for m in metricas if m["status"] in ("ok", "abaixo", "acima")]
    resumo = {
        "area": est["auxiliares"]["area"], "volume": est["auxiliares"]["volume"],
        "area_cultivo": est["auxiliares"]["area_cultivo"], "plantas": est["auxiliares"]["plantas"],
        "objetos": len(objetos),
        "ocupacao": 100 * sum(estimativas._area_dentro(o, espaco["largura"], espaco["comprimento"])
                              for o in objetos if o["elevacao"] < 0.3 and o["_tipo"]["forma"] != "porta"
                              and not o["_tipo"].get("parede")) / est["auxiliares"]["area"],
        "metas_ok": sum(1 for m in com_meta if m["status"] == "ok"), "metas_total": len(com_meta),
        "potencia_luz_w": est["auxiliares"]["potencia_luz_w"],
        "luz_w_m2": est["auxiliares"]["potencia_luz_w"] / est["auxiliares"]["area_cultivo"],
        "temperatura_escuro": est["auxiliares"]["temperatura_escuro"],
        "fotoperiodo": est["auxiliares"]["fotoperiodo"],
    }
    del espaco["objetos"]
    return {
        "espaco": espaco, "fase": {"chave": espaco["fase"], **FASES[espaco["fase"]]},
        "grupos": GRUPOS_METRICAS, "metricas": metricas, "resumo": resumo,
        "avisos": _avisos(espaco, objetos, metricas, est), "custos": c,
    }


def painel(con: sqlite3.Connection) -> dict:
    """Comparação entre todos os espaços (para o Painel)."""
    lista = []
    for e in espacos.listar(con):
        a = analisar(con, e["id"])
        r, c = a["resumo"], a["custos"]
        lista.append({
            "id": e["id"], "nome": e["nome"], "fase": a["fase"]["rotulo"], "area": r["area"], "plantas": r["plantas"],
            "metas_ok": r["metas_ok"], "metas_total": r["metas_total"], "ocupacao": r["ocupacao"],
            "investimento": c["investimento"], "mensal": c["mensal"]["total"], "kwh_mes": c["kwh_mes"],
            "investimento_m2": c["investimento_m2"], "custo_grama": c["custo_grama"],
            "producao_total": next(m["valor"] for m in a["metricas"] if m["chave"] == "producao_total"),
            "avisos_criticos": sum(1 for x in a["avisos"] if x["nivel"] == "critico"),
            "avisos": len(a["avisos"]),
        })
    return {"espacos": lista}


# ---------------------------------------------------------------------------
# Relatório (Markdown)
# ---------------------------------------------------------------------------
STATUS_TEXTO = {"ok": "✅ na meta", "abaixo": "⬇️ abaixo", "acima": "⬆️ acima", "sem_meta": "—", "sem_dado": "sem dado"}


def _num(v, casas=1):
    if v is None:
        return "—"
    return f"{v:,.{casas}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _faixa(meta, casas):
    if not meta or (meta["minimo"] is None and meta["maximo"] is None):
        return "—"
    if meta["minimo"] is None:
        return f"até {_num(meta['maximo'], casas)}"
    if meta["maximo"] is None:
        return f"a partir de {_num(meta['minimo'], casas)}"
    if meta["minimo"] == meta["maximo"]:
        return _num(meta["minimo"], casas)
    return f"{_num(meta['minimo'], casas)} a {_num(meta['maximo'], casas)}"


def relatorio_markdown(con: sqlite3.Connection, espaco_id: int) -> str:
    a = analisar(con, espaco_id)
    e, r, c = a["espaco"], a["resumo"], a["custos"]
    partes = [
        f"# {e['nome']} — relatório da simulação",
        f"Gerado pelo Cannalab em {date.today():%d/%m/%Y}. Fase: **{a['fase']['rotulo']}**.",
        f"Espaço de {_num(e['largura'], 2)} × {_num(e['comprimento'], 2)} m, pé-direito de {_num(e['altura'], 2)} m "
        f"({_num(r['area'], 1)} m², {_num(r['volume'], 1)} m³). Área de cultivo: {_num(r['area_cultivo'], 2)} m². "
        f"{r['plantas']} plantas, {r['objetos']} objetos.",
        f"## Ambiente ({r['metas_ok']} de {r['metas_total']} métricas na meta)",
    ]
    for g, rotulo in a["grupos"].items():
        ms = [m for m in a["metricas"] if m["grupo"] == g]
        cabecalho = "| Métrica | Estimado | Medido | Meta | Situação |\n| --- | --- | --- | --- | --- |\n"
        partes.append(f"### {rotulo}\n\n{cabecalho}"
                      + "\n".join(f"| {m['rotulo']} ({m['unidade'] or '—'}) | {_num(m['estimado'], m['casas'])} | "
                                  f"{_num(m['medido'], m['casas'])} | {_faixa(m['meta'], m['casas'])} | "
                                  f"{STATUS_TEXTO[m['status']]} |" for m in ms))
    partes += [
        "## Custos",
        f"- Investimento (montagem): **{reais(c['investimento'])}** ({reais(c['investimento_m2'])}/m²)",
        f"- Custo mensal: **{reais(c['mensal']['total'])}** — energia {reais(c['mensal']['energia'])} "
        f"({_num(c['kwh_mes'], 0)} kWh), água {reais(c['mensal']['agua'])}, insumos {reais(c['mensal']['insumos'])}, "
        f"manutenção {reais(c['mensal']['manutencao'])}, depreciação {reais(c['mensal']['depreciacao'])}",
        f"- Custo por ciclo ({_num(c['meses_ciclo'], 1)} meses): **{reais(c['custo_ciclo'])}**",
        f"- Custo por grama estimada: {reais(c['custo_grama']) if c['custo_grama'] else '—'} · "
        f"por planta: {reais(c['custo_planta']) if c['custo_planta'] else '—'}",
        "| Objeto | Qtd. | Item do orçamento | Subtotal | kWh/mês |\n| --- | --- | --- | --- | --- |\n"
        + "\n".join(f"| {i['nome']} | {i['quantidade']} | {i['item'] or 'preço de referência'} | "
                    f"{reais(i['subtotal'])}{' (consumível)' if i['consumivel'] else ''} | {_num(i['kwh_mes'], 0)} |"
                    for i in c["itens"]),
        "## Pontos de atenção",
        "\n".join(f"- **{x['titulo']}**: {x['texto']}" for x in a["avisos"]) or "Nenhum.",
        "> Valores estimados por um modelo simplificado de regime permanente; use medições para confirmar.",
    ]
    return "\n\n".join(partes) + "\n"
