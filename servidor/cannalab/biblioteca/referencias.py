"""Referências bibliográficas: o texto que você escreve em cada trabalho e um rascunho ABNT.

O texto salvo em ``obras.referencia`` é o que vale: o rascunho (NBR 6023) só é
gerado quando você pede, a partir dos dados do trabalho, e serve de ponto de
partida. O destaque (título do periódico ou do livro) vai entre ``**`` e vira
negrito ao copiar para o Word/Docs.
"""

from __future__ import annotations

import json
import re
import sqlite3
import unicodedata

from cannalab.nucleo.banco import linha, linhas

_MINUSCULAS = {"da", "de", "do", "das", "dos", "e"}
_LIVROS = {"livro", "capitulo", "capítulo", "tese", "dissertacao", "dissertação", "monografia", "relatorio",
           "relatório"}


def _iniciais(prenomes: str) -> str:
    return " ".join(f"{p[0].upper()}." for p in re.split(r"[\s-]+", prenomes) if p and p.lower() not in _MINUSCULAS)


def autor_abnt(nome: str) -> str:
    """'Silva, Ana Maria' -> 'SILVA, A. M.'"""
    sobrenome, _, prenomes = nome.partition(",")
    ini = _iniciais(prenomes.strip())
    return f"{sobrenome.strip().upper()}, {ini}" if ini else sobrenome.strip().upper()


def _autores(autores: list[str]) -> str:
    if not autores:
        return ""
    if len(autores) > 3:
        return f"{autor_abnt(autores[0])} et al."
    return "; ".join(autor_abnt(a) for a in autores)


def _frase(texto: str) -> str:
    texto = texto.strip()
    return texto if texto.endswith((".", "?", "!")) else texto + "."


def sugerir(obra: dict) -> str:
    """Rascunho ABNT a partir dos campos do trabalho (o que faltar, você completa)."""
    titulo = re.sub(r"\s+", " ", obra.get("titulo") or "").strip().rstrip(".")
    autores = _autores(list(obra.get("autores") or []))
    livro = str(obra.get("tipo_documento") or "").lower() in _LIVROS
    ano = str(obra.get("ano") or "[s.d.]")
    partes: list[str] = []
    if autores:
        partes.append(_frase(autores))
    elif titulo:  # sem autor: entra pelo título, com a primeira palavra em maiúsculas
        primeira, _, resto = titulo.partition(" ")
        titulo = f"{primeira.upper()} {resto}".strip()
    if livro:
        partes.append(f"**{titulo}**.")
        editora = (obra.get("editora") or "").strip()
        partes.append(f"[S.l.]: {editora}, {ano}." if editora else f"{ano}.")
    else:
        partes.append(_frase(titulo))
        periodico = (obra.get("periodico") or obra.get("editora") or "").strip()
        partes.append(f"**{periodico}**, {ano}." if periodico else f"{ano}.")
    if obra.get("doi"):
        partes.append(f"DOI: {obra['doi']}.")
    elif obra.get("url"):
        partes.append(f"Disponível em: {obra['url']}.")
    return " ".join(partes)


def chave_ordem(texto: str) -> str:
    """Ordem alfabética da lista de referências: sem destaque, acentos e maiúsculas."""
    sem = unicodedata.normalize("NFKD", texto.replace("**", "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9 ]", "", sem.lower()).strip()


def _dados(con: sqlite3.Connection, ids: list[int]) -> list[dict]:
    marcas = ",".join("?" * len(ids))
    obras = linhas(con, f"""SELECT o.id, o.titulo, o.ano, o.doi, o.url, o.periodico, o.editora, o.tipo_documento,
                                    o.referencia,
                                    (SELECT json_group_array(nome) FROM (SELECT a.nome FROM obras_autores oa
                                       JOIN autores a ON a.id = oa.autor_id WHERE oa.obra_id = o.id
                                       ORDER BY oa.ordem)) AS autores
                             FROM obras o WHERE o.id IN ({marcas})""", ids)
    for o in obras:
        o["autores"] = json.loads(o["autores"] or "[]")
    return obras


def sugerir_para(con: sqlite3.Connection, obra_id: int) -> str | None:
    obras = _dados(con, [obra_id])
    return sugerir(obras[0]) if obras else None


def lista(con: sqlite3.Connection, *, ids: list[int] | None = None, colecao_id: int | None = None) -> dict:
    """Referências de uma seleção ou coleção, em ordem alfabética.

    Trabalhos sem referência escrita entram com o rascunho ABNT e vêm marcados
    (``sugerida``), para você conferir antes de usar.
    """
    if colecao_id is not None:
        ids = [r["obra_id"] for r in linhas(con, "SELECT obra_id FROM obras_colecoes WHERE colecao_id = ?",
                                            (colecao_id,))]
    if not ids:
        return {"itens": [], "sem_referencia": 0}
    itens = []
    for o in _dados(con, ids):
        escrita = (o["referencia"] or "").strip()
        itens.append({"obra_id": o["id"], "titulo": o["titulo"], "texto": escrita or sugerir(o),
                      "sugerida": not escrita})
    itens.sort(key=lambda i: chave_ordem(i["texto"]))
    return {"itens": itens, "sem_referencia": sum(i["sugerida"] for i in itens)}


def colecao_existe(con: sqlite3.Connection, colecao_id: int) -> bool:
    return linha(con, "SELECT 1 FROM colecoes WHERE id = ?", (colecao_id,)) is not None
