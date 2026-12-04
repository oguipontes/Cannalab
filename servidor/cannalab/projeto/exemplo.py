"""Dados de demonstração (fictícios, marcados com [EXEMPLO]).

Servem para explorar o app antes de cadastrar a pesquisa real. Podem ser
apagados a qualquer momento em Configurações > Dados.
"""

from __future__ import annotations

import sqlite3

from cannalab.biblioteca import importacao
from cannalab.nucleo import config
from cannalab.nucleo.banco import escalar
from cannalab.orcamento import itens
from cannalab.simulacao import exemplo as simulacao

# Estados variados para o dashboard e o painel ficarem "vivos"
ESTADOS = {
    "10.0000/exemplo.001": {"status_leitura": "lido", "favorito": 1, "avaliacao": 5},
    "10.0000/exemplo.002": {"status_leitura": "lido", "avaliacao": 4},
    "10.0000/exemplo.003": {"status_leitura": "lendo", "ultima_pagina": 3},
    "10.0000/exemplo.004": {"status_leitura": "lido", "favorito": 1, "avaliacao": 4},
    "10.0000/exemplo.005": {"status_leitura": "lendo"},
    "10.0000/exemplo.008": {"status_leitura": "lido", "avaliacao": 3},
}


FONTE_EXEMPLO = "Ilustrativo%"


def carregar(con: sqlite3.Connection) -> dict:
    """Importa as referências e o catálogo de exemplo. Retorna {novos, existentes, itens_orcamento}."""
    resultado = {"novos": 0, "existentes": 0, "itens_orcamento": 0, "espacos": 0}
    for nome in ("referencias.csv", "referencias.bib"):
        r = importacao.importar(con, nome, (config.PASTA_EXEMPLO / nome).read_bytes())
        resultado["novos"] += r["novos"]
        resultado["existentes"] += r["existentes"]
    with con:
        for doi, campos in ESTADOS.items():
            atribuicoes = ", ".join(f"{c} = ?" for c in campos)
            con.execute(f"UPDATE obras SET {atribuicoes} WHERE doi = ?", [*campos.values(), doi])
        if not escalar(con, "SELECT COUNT(*) FROM orcamento_itens"):
            catalogo = (config.PASTA_EXEMPLO / "catalogo.csv").read_bytes()
            resultado["itens_orcamento"] = itens.importar_csv(con, catalogo)
        resultado["espacos"] = 1 if simulacao.carregar(con) else 0
    return resultado


def apagar(con: sqlite3.Connection) -> int:
    """Remove só os dados de exemplo: trabalhos "[EXEMPLO]...", itens ilustrativos e o espaço de exemplo."""
    with con:
        ids = [r[0] for r in con.execute("SELECT id FROM obras WHERE titulo LIKE '[EXEMPLO]%'")]
        for obra_id in ids:
            con.execute("DELETE FROM obras WHERE id = ?", (obra_id,))
            con.execute("DELETE FROM busca WHERE rowid = ?", (obra_id,))
        con.execute("DELETE FROM orcamento_itens WHERE fonte LIKE ?", (FONTE_EXEMPLO,))
        simulacao.apagar(con)
    return len(ids)
