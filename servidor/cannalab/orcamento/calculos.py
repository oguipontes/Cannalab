"""Orçamento — cálculos: CAPEX, OPEX, cenários, sensibilidade e relatório.

CAPEX (investimento)  = Σ quantidade × preço unitário
OPEX mensal (operação) = energia + água + insumos + manutenção + mão de obra + depreciação
    energia      = Σ potência × quantidade × horas/dia × 30 ÷ 1000 (kWh) × tarifa
    manutenção   = % do CAPEX ao ano ÷ 12
    depreciação  = Σ (custo do item ÷ vida útil) ÷ 12
Custo anual equivalente = 12 × OPEX (a depreciação já dilui o CAPEX; não conta duas vezes)

Sensibilidade:
- tornado: cada premissa varia ±X%, uma por vez; mostra o que mais pesa;
- Monte Carlo: todas variam juntas, milhares de sorteios (vetorizado com numpy:
  10 000 amostras em milissegundos), resultando numa faixa provável de custo.
"""

from __future__ import annotations

import sqlite3
from datetime import date

import numpy as np

from cannalab.orcamento.itens import (
    CATEGORIAS,
    PREMISSAS_PADRAO,
    ROTULOS_PREMISSAS,
    listar_cenarios,
    listar_itens,
    premissas,
)


def calcular_bases(itens: list[dict]) -> dict:
    """Grandezas que não dependem das premissas (calculadas uma vez)."""
    return {
        "capex": sum(i["subtotal"] for i in itens),
        "kwh_mes": sum(i["kwh_mes"] for i in itens),
        "depreciacao": sum(i["subtotal"] / i["vida_util_anos"] for i in itens if i["vida_util_anos"]) / 12,
    }


def opex(bases: dict, p: dict, fator_precos=1.0, fator_energia=1.0) -> dict:
    """Componentes do OPEX mensal. Funciona com números ou arrays do numpy (Monte Carlo)."""
    componentes = {
        "energia": bases["kwh_mes"] * fator_energia * p["tarifa_kwh"],
        "agua": p["agua_l_dia"] * 30 / 1000 * p["tarifa_agua_m3"],
        "insumos": p["insumos_mensal"],
        "manutencao": bases["capex"] * fator_precos * p["manutencao_pct_capex_ano"] / 100 / 12,
        "mao_de_obra": p["mao_de_obra_mensal"],
        "depreciacao": bases["depreciacao"] * fator_precos,
    }
    componentes["total"] = sum(componentes.values())
    return componentes


def _premissas_cenario(p: dict, c: dict) -> dict:
    """As tarifas do cenário acompanham a base: ajuste em % (ex.: +25 = 25% mais cara)."""
    return {**p, "tarifa_kwh": p["tarifa_kwh"] * (1 + (c["ajuste_tarifa_kwh"] or 0) / 100),
            "tarifa_agua_m3": p["tarifa_agua_m3"] * (1 + (c["ajuste_tarifa_agua"] or 0) / 100)}


def tornado(bases: dict, p: dict, variacao: float) -> list[dict]:
    base = 12 * opex(bases, p)["total"]
    resultado = []
    for campo, rotulo in ROTULOS_PREMISSAS.items():
        custos = []
        for sinal in (-1, 1):
            f = 1 + sinal * variacao
            if campo == "fator_precos":
                custos.append(12 * opex(bases, p, fator_precos=f)["total"])
            elif campo == "fator_energia":
                custos.append(12 * opex(bases, p, fator_energia=f)["total"])
            else:
                custos.append(12 * opex(bases, {**p, campo: p[campo] * f})["total"])
        if abs(custos[1] - custos[0]) > 1e-9:
            resultado.append({"parametro": campo, "rotulo": rotulo, "base": base, "baixo": custos[0],
                              "alto": custos[1], "amplitude": abs(custos[1] - custos[0])})
    return sorted(resultado, key=lambda r: r["amplitude"], reverse=True)


def monte_carlo(bases: dict, p: dict, variacao: float, n: int = 10_000, semente: int = 42) -> dict:
    """Todas as premissas sorteadas juntas (uniforme em ±variacao). Vetorizado: rápido."""
    gerador = np.random.default_rng(semente)
    sorteio = {k: gerador.uniform(1 - variacao, 1 + variacao, n) for k in ROTULOS_PREMISSAS}
    p_sorteadas = {k: p[k] * sorteio[k] for k in PREMISSAS_PADRAO}
    custos = 12 * opex(bases, p_sorteadas, sorteio["fator_precos"], sorteio["fator_energia"])["total"]
    custos = np.broadcast_to(custos, (n,))
    contagens, bordas = np.histogram(custos, bins=30)
    p5, p50, p95 = np.percentile(custos, [5, 50, 95])
    return {
        "p5": float(p5), "p50": float(p50), "p95": float(p95), "amostras": n,
        "histograma": [{"de": float(bordas[i]), "ate": float(bordas[i + 1]), "n": int(contagens[i])}
                       for i in range(len(contagens))],
    }


def calcular(con: sqlite3.Connection, variacao: float = 0.2) -> dict:
    """Tudo o que a página Orçamento mostra, numa só chamada."""
    itens = listar_itens(con)
    p = premissas(con)
    bases = calcular_bases(itens)
    por_categoria: dict[str, float] = {}
    for i in itens:
        por_categoria[i["categoria"]] = por_categoria.get(i["categoria"], 0) + i["subtotal"]
    componentes = opex(bases, p)
    cenarios = []
    for c in listar_cenarios(con):
        o = opex(bases, _premissas_cenario(p, c), c["fator_precos"], c["fator_energia"])
        pc = _premissas_cenario(p, c)
        cenarios.append({**c, "capex": bases["capex"] * c["fator_precos"], "opex_mensal": o["total"],
                         "custo_anual": 12 * o["total"], "componentes": o,
                         "tarifa_kwh_efetiva": pc["tarifa_kwh"], "tarifa_agua_efetiva": pc["tarifa_agua_m3"]})
    return {
        "itens": itens,
        "premissas": p,
        "categorias": CATEGORIAS,
        "capex_total": bases["capex"],
        "compras": {
            "gasto": sum(i["gasto"] for i in itens),
            "falta": sum(i["falta"] for i in itens),
            "itens_comprados": sum(1 for i in itens if i["situacao"] == "comprado"),
            "itens_parciais": sum(1 for i in itens if i["situacao"] == "parcial"),
            "economia": sum(i["comprado"] * i["preco_unitario"] - i["gasto"] for i in itens if i["comprado"]),
        },
        "capex_por_categoria": sorted(
            [{"categoria": k, "rotulo": CATEGORIAS.get(k, k), "valor": v} for k, v in por_categoria.items()],
            key=lambda x: x["valor"], reverse=True),
        "energia_kwh_mes": bases["kwh_mes"],
        "opex": componentes,
        "custo_anual": 12 * componentes["total"],
        "cenarios": cenarios,
        "variacao": variacao,
        "tornado": tornado(bases, p, variacao),
        "monte_carlo": monte_carlo(bases, p, variacao),
    }


# ---------------------------------------------------------------------------
# Relatório
# ---------------------------------------------------------------------------
def reais(valor: float) -> str:
    texto = f"{valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {texto}"


def relatorio_markdown(con: sqlite3.Connection) -> str:
    r = calcular(con)
    mc = r["monte_carlo"]
    partes = [
        "# Cannalab — relatório de orçamento e viabilidade",
        f"Gerado em {date.today():%d/%m/%Y}.",
        "## Investimento inicial (CAPEX)",
        "| Categoria | Valor |\n| --- | --- |\n"
        + "\n".join(f"| {c['rotulo']} | {reais(c['valor'])} |" for c in r["capex_por_categoria"]),
        f"**Total: {reais(r['capex_total'])}** · já gasto em compras: {reais(r['compras']['gasto'])} · "
        f"falta comprar: {reais(r['compras']['falta'])}",
        "## Custo de operação mensal (OPEX, cenário base)",
        "| Componente | Valor |\n| --- | --- |\n"
        + "\n".join(f"| {k.replace('_', ' ')} | {reais(v)} |" for k, v in r["opex"].items() if k != "total"),
        f"**Total: {reais(r['opex']['total'])} por mês · {r['energia_kwh_mes']:.0f} kWh/mês**",
        "## Cenários",
        "| Cenário | CAPEX | OPEX/mês | Custo anual |\n| --- | --- | --- | --- |\n"
        + "\n".join(f"| {c['nome']} | {reais(c['capex'])} | {reais(c['opex_mensal'])} | {reais(c['custo_anual'])} |"
                    for c in r["cenarios"]),
        f"## Sensibilidade (±{r['variacao']:.0%})",
        "| Premissa | Custo anual (−) | Custo anual (+) |\n| --- | --- | --- |\n"
        + "\n".join(f"| {t['rotulo']} | {reais(t['baixo'])} | {reais(t['alto'])} |" for t in r["tornado"]),
        f"Monte Carlo ({mc['amostras']} sorteios): 90% dos casos entre {reais(mc['p5'])} e {reais(mc['p95'])} "
        f"por ano (mediana {reais(mc['p50'])}).",
        "## Itens",
        "| Item | Qtd. | Preço unit. | Subtotal | Fonte | Data |\n| --- | --- | --- | --- | --- | --- |\n"
        + "\n".join(f"| {i['item']} | {i['quantidade']:g} {i['unidade']} | {reais(i['preco_unitario'])} | "
                    f"{reais(i['subtotal'])} | {i['fonte'] or '—'} | {i['data_cotacao'] or '—'} |"
                    for i in r["itens"]),
    ]
    return "\n\n".join(partes) + "\n"
