"""Busca de metadados no Crossref (base pública e gratuita de DOIs).

Usada no botão "Adicionar referência": cole um DOI, ou digite título/autor,
e o app preenche título, autores, ano, periódico e resumo. É a ÚNICA parte do
app que acessa a internet, e só quando você pede.
"""

from __future__ import annotations

import re

import httpx

from cannalab import __version__
from cannalab.nucleo.normalizacao import normalizar_doi

API = "https://api.crossref.org/works"
CABECALHOS = {"User-Agent": f"Cannalab/{__version__} (aplicativo de pesquisa academica)"}
TIPOS = {
    "journal-article": "artigo", "proceedings-article": "anais", "book": "livro",
    "book-chapter": "capitulo", "dissertation": "tese", "report": "relatorio",
    "posted-content": "preprint", "monograph": "livro",
}


class ErroConsulta(Exception):
    """Sem internet ou Crossref indisponível."""


def _data(item: dict) -> tuple[int | None, str | None]:
    for campo in ("published-print", "published-online", "issued", "created"):
        partes = (item.get(campo) or {}).get("date-parts") or [[]]
        if partes and partes[0] and partes[0][0]:
            p = partes[0]
            data = "-".join(f"{v:02d}" if i else str(v) for i, v in enumerate(p))
            return int(p[0]), data
    return None, None


def converter(item: dict) -> dict:
    """Converte um registro do Crossref para os campos do Cannalab."""
    ano, data = _data(item)
    resumo = item.get("abstract")
    if resumo:  # o Crossref manda o resumo em XML (JATS): tira as tags
        resumo = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", resumo)).strip()
        resumo = re.sub(r"^(Abstract|Resumo)\s+", "", resumo, flags=re.IGNORECASE)
    autores = []
    for a in item.get("author") or []:
        if a.get("family"):
            autores.append(f"{a['family']}, {a.get('given', '')}".strip(", "))
        elif a.get("name"):
            autores.append(a["name"])
    return {
        "titulo": (item.get("title") or [""])[0],
        "autores": autores,
        "ano": ano,
        "data_publicacao": data,
        "doi": normalizar_doi(item.get("DOI")),
        "periodico": (item.get("container-title") or [None])[0],
        "editora": item.get("publisher"),
        "resumo": resumo,
        "tipo_documento": TIPOS.get(item.get("type", ""), "outro"),
        "url": item.get("URL"),
        "idioma": item.get("language"),
    }


def _get(url: str, params: dict | None = None) -> httpx.Response:
    try:
        with httpx.Client(timeout=12, headers=CABECALHOS, follow_redirects=True) as cliente:
            return cliente.get(url, params=params)
    except httpx.HTTPError as erro:
        raise ErroConsulta("Não foi possível acessar o Crossref (verifique a internet)") from erro


def buscar_doi(doi: str) -> dict | None:
    doi = normalizar_doi(doi)
    if not doi:
        return None
    resposta = _get(f"{API}/{doi}")
    if resposta.status_code == 404:
        return None
    if resposta.status_code != 200:
        raise ErroConsulta(f"Crossref respondeu {resposta.status_code}")
    return converter(resposta.json()["message"])


def buscar(texto: str, limite: int = 8) -> list[dict]:
    """Busca por título, autor ou palavras-chave; devolve os mais relevantes."""
    if not texto.strip():
        return []
    resposta = _get(API, {
        "query.bibliographic": texto, "rows": limite,
        "select": "DOI,title,author,issued,published-print,published-online,container-title,type,publisher,URL",
    })
    if resposta.status_code != 200:
        raise ErroConsulta(f"Crossref respondeu {resposta.status_code}")
    return [converter(item) for item in resposta.json()["message"]["items"] if item.get("title")]
