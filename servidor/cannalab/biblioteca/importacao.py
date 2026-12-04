"""Importação em lote de referências: planilha CSV ou arquivo BibTeX (.bib).

CSV (separado por vírgula, UTF-8), colunas reconhecidas (só "titulo" é obrigatória):
    titulo, autores, ano, doi, periodico, resumo, tipo_documento, tipo_estudo,
    pais, nicho, tags, colecoes, url
Listas (autores, tags, colecoes) usam ponto e vírgula: "Silva, João; Souza, Maria".

BibTeX: o formato exportado por Google Scholar, Periódicos CAPES, Scopus, Zotero.
Importar o mesmo arquivo duas vezes não duplica nada.
"""

from __future__ import annotations

import csv
import io
import re
import sqlite3

from cannalab.biblioteca.obras import mesclar_obra
from cannalab.nucleo.normalizacao import converter_ano, dividir_lista

# ---------------------------------------------------------------------------
# CSV
# ---------------------------------------------------------------------------
COLUNAS_TEXTO = ("titulo", "doi", "periodico", "resumo", "tipo_documento", "tipo_estudo", "pais", "nicho", "url")


def ler_csv(texto: str) -> list[dict]:
    leitor = csv.DictReader(io.StringIO(texto))
    if not leitor.fieldnames or "titulo" not in [c.strip().lower() for c in leitor.fieldnames]:
        raise ValueError("O CSV precisa de uma coluna 'titulo'")
    registros = []
    for bruto in leitor:
        r = {(k or "").strip().lower(): (v or "").strip() for k, v in bruto.items()}
        registro = {c: r.get(c) or None for c in COLUNAS_TEXTO}
        registro["ano"] = converter_ano(r.get("ano"))
        registro["autores"] = dividir_lista(r.get("autores"))
        registro["tags"] = dividir_lista(r.get("tags"))
        registro["colecoes"] = dividir_lista(r.get("colecoes"))
        registros.append(registro)
    return registros


# ---------------------------------------------------------------------------
# BibTeX (leitor simples, sem dependências)
# ---------------------------------------------------------------------------
_ACENTOS_LATEX = {
    r"\'a": "á", r"\'e": "é", r"\'i": "í", r"\'o": "ó", r"\'u": "ú", r"\'\i": "í",
    r"\'A": "Á", r"\'E": "É", r"\'I": "Í", r"\'O": "Ó", r"\'U": "Ú",
    r"\~a": "ã", r"\~o": "õ", r"\~n": "ñ", r"\~A": "Ã", r"\~O": "Õ",
    r"\^a": "â", r"\^e": "ê", r"\^o": "ô", r"\^A": "Â", r"\^E": "Ê", r"\^O": "Ô",
    r"\`a": "à", r"\c{c}": "ç", r"\c c": "ç", r"\c{C}": "Ç", r'\"u': "ü", r'\"o': "ö",
}
_TIPOS_BIB = {"article": "artigo", "inproceedings": "anais", "conference": "anais", "book": "livro",
              "incollection": "capitulo", "inbook": "capitulo", "phdthesis": "tese",
              "mastersthesis": "dissertacao", "techreport": "relatorio"}


def _limpar_latex(texto: str) -> str:
    texto = re.sub(r"\{(\\[^{}]+)\}", r"\1", texto)
    for latex, unicode_ in _ACENTOS_LATEX.items():
        texto = texto.replace(latex, unicode_)
    return re.sub(r"\s+", " ", texto.replace("{", "").replace("}", "")).strip()


def _ler_valor(texto: str, i: int) -> tuple[str, int]:
    """Lê {valor com {chaves}}, "valor" ou número a partir da posição i."""
    if texto[i] == "{":
        profundidade, inicio = 0, i
        for j in range(i, len(texto)):
            profundidade += {"{": 1, "}": -1}.get(texto[j], 0)
            if profundidade == 0:
                return texto[inicio + 1:j], j + 1
        raise ValueError("Chave '{' sem fechamento no BibTeX")
    if texto[i] == '"':
        fim = texto.index('"', i + 1)
        return texto[i + 1:fim], fim + 1
    achado = re.match(r"[^,}\s]+", texto[i:])
    valor = achado.group(0) if achado else ""
    return valor, i + len(valor)


def ler_bibtex(texto: str) -> list[dict]:
    registros = []
    padrao_campo = re.compile(r"\s*,?\s*([A-Za-z_\-]+)\s*=\s*")
    for inicio in re.finditer(r"@(\w+)\s*\{", texto):
        tipo = inicio.group(1).lower()
        if tipo in {"comment", "preamble", "string"}:
            continue
        corpo, _ = _ler_valor(texto, inicio.end() - 1)
        corpo = corpo.split(",", 1)[1] if "," in corpo else ""
        campos, i = {}, 0
        while (achado := padrao_campo.match(corpo, i)):
            valor, i = _ler_valor(corpo, achado.end())
            campos[achado.group(1).lower()] = _limpar_latex(valor)
        if not campos.get("title"):
            continue
        registros.append({
            "titulo": campos["title"],
            "autores": [a.strip() for a in campos.get("author", "").split(" and ") if a.strip()],
            "ano": converter_ano(campos.get("year") or campos.get("date")),
            "doi": campos.get("doi"),
            "periodico": campos.get("journal") or campos.get("booktitle"),
            "resumo": campos.get("abstract"),
            "tipo_documento": _TIPOS_BIB.get(tipo, "outro"),
            "url": campos.get("url"),
            "tags": [p.strip() for p in re.split(r"[;,]", campos.get("keywords", "")) if p.strip()],
        })
    return registros


# ---------------------------------------------------------------------------
# Importação
# ---------------------------------------------------------------------------
def importar(con: sqlite3.Connection, nome_arquivo: str, conteudo: bytes) -> dict:
    """Detecta o formato pela extensão e importa tudo numa única transação."""
    texto = conteudo.decode("utf-8-sig", errors="replace")
    if nome_arquivo.lower().endswith(".csv"):
        registros = ler_csv(texto)
    elif nome_arquivo.lower().endswith((".bib", ".bibtex")):
        registros = ler_bibtex(texto)
    else:
        raise ValueError("Formato não suportado: use .csv ou .bib")
    resultado = {"lidos": len(registros), "novos": 0, "existentes": 0, "ignorados": []}
    with con:
        for n, registro in enumerate(registros, start=1):
            if not registro.get("titulo"):
                resultado["ignorados"].append(f"registro {n}: sem título")
                continue
            _, criado = mesclar_obra(con, registro)
            resultado["novos" if criado else "existentes"] += 1
    return resultado
