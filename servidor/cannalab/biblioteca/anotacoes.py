"""Anotações feitas no leitor de PDF.

- destaque: trecho selecionado, com cor, texto copiado e comentário opcional;
- nota: comentário preso a um ponto da página.

Os retângulos ficam em frações da página (x, y, largura, altura entre 0 e 1),
então o destaque continua no lugar certo com qualquer zoom.
"""

from __future__ import annotations

import json
import sqlite3

from cannalab.nucleo.banco import linhas

CAMPOS_EDITAVEIS = ("cor", "comentario", "texto")


def _formatar(a: dict) -> dict:
    a["retangulos"] = json.loads(a["retangulos"] or "[]")
    return a


def listar(con: sqlite3.Connection, arquivo_id: int) -> list[dict]:
    return [_formatar(a) for a in linhas(
        con, "SELECT * FROM anotacoes WHERE arquivo_id = ? ORDER BY pagina, criado_em", (arquivo_id,))]


def listar_da_obra(con: sqlite3.Connection, obra_id: int) -> list[dict]:
    return [_formatar(a) for a in linhas(con, """SELECT an.* FROM anotacoes an
        JOIN arquivos ar ON ar.id = an.arquivo_id WHERE ar.obra_id = ? ORDER BY an.pagina, an.criado_em""",
        (obra_id,))]


def criar(con: sqlite3.Connection, arquivo_id: int, dados: dict) -> dict:
    cursor = con.execute(
        "INSERT INTO anotacoes (arquivo_id, pagina, tipo, cor, texto, comentario, retangulos) VALUES (?,?,?,?,?,?,?)",
        (arquivo_id, dados["pagina"], dados["tipo"], dados.get("cor") or "#f6e3a1", dados.get("texto"),
         dados.get("comentario"), json.dumps(dados.get("retangulos") or [])),
    )
    return _formatar(linhas(con, "SELECT * FROM anotacoes WHERE id = ?", (cursor.lastrowid,))[0])


def atualizar(con: sqlite3.Connection, anotacao_id: int, dados: dict) -> None:
    campos = {c: dados[c] for c in CAMPOS_EDITAVEIS if c in dados}
    if campos:
        atribuicoes = ", ".join(f"{c} = ?" for c in campos)
        con.execute(f"UPDATE anotacoes SET {atribuicoes}, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?",
                    [*campos.values(), anotacao_id])


def excluir(con: sqlite3.Connection, anotacao_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    a = con.execute("SELECT tipo, texto, comentario, pagina FROM anotacoes WHERE id = ?", (anotacao_id,)).fetchone()
    if not a:
        return None
    titulo = (a["texto"] or a["comentario"] or ("Destaque" if a["tipo"] == "destaque" else "Nota"))[:120]
    return lixeira.mover(con, "anotacoes", anotacao_id, "anotacao", titulo, f"Anotação na página {a['pagina']}")
