"""Normalização: o mesmo dado sempre no mesmo formato, venha de onde vier.

Sem isso, "Silva, João", "JOÃO SILVA" e "Silva, Joao" virariam três autores e
o mesmo artigo poderia entrar duas vezes. Funções puras, fáceis de testar.
"""

from __future__ import annotations

import re
import unicodedata

PARTICULAS = {"da", "de", "do", "das", "dos", "e", "van", "von", "der", "di", "del", "la", "le"}


def remover_acentos(texto: str) -> str:
    """'Iluminação' -> 'Iluminacao'."""
    return "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c))


def normalizar_titulo(titulo: str | None) -> str:
    """Forma canônica para COMPARAR títulos: minúsculas, sem acento e sem pontuação."""
    if not titulo:
        return ""
    texto = re.sub(r"[^a-z0-9 ]+", " ", remover_acentos(str(titulo).lower()))
    return re.sub(r"\s+", " ", texto).strip()


def normalizar_doi(doi: str | None) -> str | None:
    """Remove 'https://doi.org/' e 'doi:' e põe em minúsculas (DOIs ignoram caixa)."""
    if not doi or not str(doi).strip():
        return None
    texto = str(doi).strip().lower()
    texto = re.sub(r"^(https?://)?(dx\.)?doi\.org/", "", texto)
    texto = re.sub(r"^doi:\s*", "", texto)
    return texto or None


def _capitalizar(palavra: str, primeira: bool) -> str:
    if palavra.lower() in PARTICULAS and not primeira:
        return palavra.lower()
    if palavra.isupper() or palavra.islower():  # preserva grafias como "McDonald"
        return "-".join(p[:1].upper() + p[1:].lower() for p in palavra.split("-"))
    return palavra


def normalizar_autor(nome: str) -> str:
    """Padroniza para 'Sobrenome, Prenomes'. Ex.: 'JOÃO DA SILVA' -> 'Silva, João da'."""
    nome = re.sub(r"\s+", " ", str(nome)).strip().strip(",")
    if not nome:
        return ""
    if "," in nome:
        sobrenome, prenomes = (p.strip() for p in nome.split(",", 1))
    else:
        partes = nome.split(" ")
        sobrenome, prenomes = partes[-1], " ".join(partes[:-1])
    sobrenome = " ".join(_capitalizar(p, i == 0) for i, p in enumerate(sobrenome.split(" ")))
    prenomes = " ".join(_capitalizar(p, i == 0) for i, p in enumerate(prenomes.split(" ")) if p)
    return f"{sobrenome}, {prenomes}" if prenomes else sobrenome


def normalizar_etiqueta(texto: str) -> str:
    """Etiquetas em minúsculas e com espaços simples (acentos são mantidos para leitura)."""
    return re.sub(r"\s+", " ", str(texto).strip().lower())


def converter_ano(valor) -> int | None:
    """Extrai um ano plausível de textos como '2021', '2021a' ou '05/2021'."""
    if valor is None:
        return None
    achado = re.search(r"(18|19|20|21)\d{2}", str(valor))
    return int(achado.group(0)) if achado else None


def dividir_lista(texto: str | None, separador: str = ";") -> list[str]:
    if not texto:
        return []
    return [p.strip() for p in str(texto).split(separador) if p.strip()]


def gerar_chave(doi: str | None, titulo: str, ano: int | None) -> str:
    """Identidade do trabalho: DOI; sem DOI, título normalizado + ano."""
    doi = normalizar_doi(doi)
    if doi:
        return f"doi:{doi}"
    return f"tit:{normalizar_titulo(titulo)}|{ano if ano else 's/a'}"
