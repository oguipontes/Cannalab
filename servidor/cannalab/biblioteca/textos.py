"""Texto das páginas dos PDFs, extraído uma vez e guardado no banco.

Serve à IA (o que ela lê de cada trabalho), aos trechos-chave (achar a página de
uma frase) e às recomendações da própria biblioteca (palavras de cada trabalho).
"""

from __future__ import annotations

import re
import sqlite3
import unicodedata

from pypdf import PdfReader

from cannalab.biblioteca import pdfs
from cannalab.nucleo.banco import escalar, linhas


def _limpar(texto: str) -> str:
    texto = texto.replace("­", "")                  # hífen invisível
    texto = re.sub(r"-\n(\w)", r"\1", texto)             # palavra quebrada no fim da linha
    texto = re.sub(r"[ \t]+", " ", texto)
    return re.sub(r"\n{3,}", "\n\n", texto).strip()


def paginas(con: sqlite3.Connection, sha256: str) -> list[str]:
    """Texto de cada página (índice 0 = página 1). Extrai e guarda na primeira vez."""
    guardadas = linhas(con, "SELECT pagina, texto FROM pdf_textos WHERE sha256 = ? ORDER BY pagina", (sha256,))
    if guardadas:
        return [g["texto"] for g in guardadas]
    arquivo = pdfs.caminho(sha256)
    if not arquivo.exists():
        return []
    try:
        leitor = PdfReader(str(arquivo))
        textos = []
        for pagina in leitor.pages:
            try:
                textos.append(_limpar(pagina.extract_text() or ""))
            except Exception:  # página com fonte estranha: segue sem ela
                textos.append("")
    except Exception:
        return []
    with con:
        con.executemany("INSERT OR REPLACE INTO pdf_textos (sha256, pagina, texto) VALUES (?, ?, ?)",
                        [(sha256, i + 1, t) for i, t in enumerate(textos)])
    return textos


def da_obra(con: sqlite3.Connection, obra_id: int) -> tuple[str | None, list[str]]:
    """O PDF principal do trabalho (o maior) e o texto das páginas dele."""
    sha = escalar(con, "SELECT sha256 FROM arquivos WHERE obra_id = ? "
                       "ORDER BY paginas DESC, tamanho_bytes DESC LIMIT 1",
                  (obra_id,))
    return (sha, paginas(con, sha)) if sha else (None, [])


# ---------------------------------------------------------------------------
# Palavras (para comparar textos sem IA)
# ---------------------------------------------------------------------------
PARADAS = set("""
a o e é de da do das dos em no na nos nas um uma uns umas por para com sem sob sobre entre que se ao aos à às
como mais menos muito muita também foi foram ser são está estão era eram ter tem têm há isso este esta estes
estas esse essa esses essas aquele aquela seu sua seus suas pelo pela pelos pelas ou não sim já quando onde
the of and in to for on with by from at as is are was were be been this that these those an or not it its
which their than into using use used between can may also our we study results et al fig table
""".split())


def sem_acento(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn")


def palavras(texto: str) -> list[str]:
    """Palavras relevantes, em minúsculas e sem acento (ignora números e palavras curtas)."""
    return [p for p in re.findall(r"[a-z][a-z\-]{2,}", sem_acento(texto.lower())) if p not in PARADAS]


def achar_pagina(trecho: str, textos: list[str], minimo: float = 0.6) -> tuple[int | None, float]:
    """Em que página está um trecho (comparando palavras). Devolve (página, semelhança 0–1)."""
    alvo = set(palavras(trecho))
    if len(alvo) < 3:
        return None, 0.0
    melhor, nota = None, 0.0
    for i, t in enumerate(textos):
        if not t:
            continue
        p = set(palavras(t))
        n = len(alvo & p) / len(alvo)
        if n > nota:
            melhor, nota = i + 1, n
    return (melhor, nota) if nota >= minimo else (None, nota)
