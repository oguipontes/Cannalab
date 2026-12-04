"""Fotos do Diário, guardadas em dados/fotos/<sha256>.<ext> (como os PDFs).

O sha256 evita cópias repetidas; a extensão segue o tipo real do arquivo
(conferido pelos primeiros bytes, não pelo nome).
"""

from __future__ import annotations

import hashlib
import sqlite3
import time

from cannalab.nucleo import config

TAMANHO_MAXIMO = 40 * 1024 * 1024  # 40 MB por foto
ASSINATURAS = {b"\xff\xd8\xff": "jpg", b"\x89PNG": "png", b"GIF8": "gif"}
TIPOS_MIME = {"jpg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp"}


class FotoInvalida(ValueError):
    pass


def extensao_de(conteudo: bytes) -> str:
    if conteudo[:4] == b"RIFF" and conteudo[8:12] == b"WEBP":
        return "webp"
    for assinatura, ext in ASSINATURAS.items():
        if conteudo.startswith(assinatura):
            return ext
    raise FotoInvalida("Envie uma imagem JPG, PNG, WEBP ou GIF")


def caminho(sha: str, extensao: str):
    return config.pasta_fotos() / f"{sha}.{extensao}"


def guardar(conteudo: bytes) -> tuple[str, str]:
    if len(conteudo) > TAMANHO_MAXIMO:
        raise FotoInvalida("Foto maior que 40 MB")
    ext = extensao_de(conteudo)
    sha = hashlib.sha256(conteudo).hexdigest()
    destino = caminho(sha, ext)
    if not destino.exists():
        config.pasta_fotos().mkdir(parents=True, exist_ok=True)
        temporario = destino.with_suffix(".parcial")
        temporario.write_bytes(conteudo)
        temporario.replace(destino)
    return sha, ext


def limpar_residuos(con: sqlite3.Connection, idade_minima_s: float = 24 * 3600) -> int:
    """Apaga fotos que não pertencem a nenhum registro (nem a um registro na lixeira)."""
    from cannalab.nucleo import lixeira

    pasta = config.pasta_fotos()
    if not pasta.exists():
        return 0
    usados = {r[0] for r in con.execute("SELECT sha256 FROM diario_fotos")} | lixeira.arquivos_protegidos(con, "foto")
    agora, removidos = time.time(), 0
    for arquivo in pasta.iterdir():
        if arquivo.stem not in usados and agora - arquivo.stat().st_mtime > idade_minima_s:
            arquivo.unlink(missing_ok=True)
            removidos += 1
    return removidos
