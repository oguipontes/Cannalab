"""Números do dashboard inicial, reunidos numa única chamada (carrega rápido)."""

from __future__ import annotations

import sqlite3

from cannalab.biblioteca.obras import listar_obras
from cannalab.nucleo.banco import escalar, linhas
from cannalab.orcamento import calculos, itens
from cannalab.projeto import marcos


def resumo(con: sqlite3.Connection) -> dict:
    total = escalar(con, "SELECT COUNT(*) FROM obras") or 0
    lidos = escalar(con, "SELECT COUNT(*) FROM obras WHERE status_leitura = 'lido'") or 0
    lista_itens = itens.listar_itens(con)
    bases = calculos.calcular_bases(lista_itens)
    opex = calculos.opex(bases, itens.premissas(con))
    obras = listar_obras(con, ordem="atualizados")

    # Trabalhos adicionados por semana (últimas 8 semanas), para o mini-gráfico de atividade
    semanas = {r["semana"]: r["total"] for r in linhas(con, """
        SELECT CAST((julianday('now') - julianday(criado_em)) / 7 AS INTEGER) AS semana, COUNT(*) AS total
        FROM obras WHERE julianday('now') - julianday(criado_em) < 56 GROUP BY semana""")}

    return {
        "trabalhos": {
            "total": total,
            "novos_semana": semanas.get(0, 0),
            "lidos": lidos,
            "lendo": escalar(con, "SELECT COUNT(*) FROM obras WHERE status_leitura = 'lendo'") or 0,
            "pct_lidos": round(100 * lidos / total) if total else 0,
            "favoritos": escalar(con, "SELECT COUNT(*) FROM obras WHERE favorito = 1") or 0,
            "pdfs": escalar(con, "SELECT COUNT(*) FROM arquivos") or 0,
            "anotacoes": escalar(con, "SELECT COUNT(*) FROM anotacoes") or 0,
        },
        "orcamento": {
            "capex": bases["capex"],
            "opex_mensal": opex["total"],
            "itens": len(lista_itens),
            "energia_kwh_mes": bases["kwh_mes"],
        },
        "marcos": marcos.resumo(con),
        "continuar_lendo": [o for o in obras if o["status_leitura"] == "lendo"][:4],
        "recentes": obras[:6],
        "atividade": [{"semana": s, "total": semanas.get(s, 0)} for s in range(7, -1, -1)],
    }
