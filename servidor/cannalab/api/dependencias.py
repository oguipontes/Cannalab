"""Dependências injetadas nas rotas pelo FastAPI."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator

from cannalab.nucleo.banco import conectar


def obter_con() -> Iterator[sqlite3.Connection]:
    """Uma conexão por requisição, fechada ao final (o SQLite abre em microssegundos)."""
    con = conectar()
    try:
        yield con
    finally:
        con.close()
