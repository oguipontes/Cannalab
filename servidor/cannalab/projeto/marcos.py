"""Marcos do projeto: a linha do tempo editável do dashboard."""

from __future__ import annotations

import sqlite3
from datetime import date

from cannalab.nucleo.banco import escalar, linhas

CAMPOS = ("titulo", "descricao", "data_inicio", "data_prevista", "progresso", "cor", "origem")

def listar(con: sqlite3.Connection) -> list[dict]:
    hoje = date.today()
    marcos = linhas(con, "SELECT * FROM marcos ORDER BY data_prevista IS NULL, data_prevista, id")
    for m in marcos:
        m["dias_restantes"] = (date.fromisoformat(m["data_prevista"]) - hoje).days if m["data_prevista"] else None
        m["atrasado"] = m["dias_restantes"] is not None and m["dias_restantes"] < 0 and m["progresso"] < 100
    return marcos


def resumo(con: sqlite3.Connection) -> dict:
    marcos = listar(con)
    pendentes = [m for m in marcos if m["progresso"] < 100]
    return {
        "marcos": marcos,
        "progresso_geral": round(sum(m["progresso"] for m in marcos) / len(marcos)) if marcos else 0,
        "concluidos": len(marcos) - len(pendentes),
        "proximo": pendentes[0] if pendentes else None,
    }


def salvar(con: sqlite3.Connection, dados: dict, marco_id: int | None = None) -> int:
    campos = {c: dados[c] for c in CAMPOS if c in dados}
    if marco_id is None:
        return int(con.execute(f"INSERT INTO marcos ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
                               list(campos.values())).lastrowid)
    con.execute(f"UPDATE marcos SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                [*campos.values(), marco_id])
    return marco_id


def excluir(con: sqlite3.Connection, marco_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    titulo = escalar(con, "SELECT titulo FROM marcos WHERE id = ?", (marco_id,))
    return lixeira.mover(con, "marcos", marco_id, "marco", titulo or "Marco", "Marco do projeto")
