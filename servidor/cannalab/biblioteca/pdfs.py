"""Armazenamento seguro dos PDFs.

Cada PDF enviado é COPIADO para dados/pdfs/<sha256>.pdf. O sha256 é a
"impressão digital" do conteúdo: o mesmo arquivo enviado duas vezes vira uma
cópia só, e o nome nunca colide. Mesmo que o original seja apagado ou movido,
o Cannalab mantém a cópia dele.

Também lê metadados do PDF (nº de páginas, título, autor e um DOI encontrado no
texto das primeiras páginas) para pré-preencher o cadastro.
"""

from __future__ import annotations

import hashlib
import io
import re
import sqlite3
import time

from pypdf import PdfReader

from cannalab.nucleo import config
from cannalab.nucleo.banco import escalar, linha

PADRAO_DOI = re.compile(r"\b(10\.\d{4,9}/[^\s\"<>]+)", re.IGNORECASE)
TAMANHO_MAXIMO = 300 * 1024 * 1024  # 300 MB


class PdfInvalido(ValueError):
    pass


def caminho(sha256: str):
    return config.pasta_pdfs() / f"{sha256}.pdf"


def guardar(conteudo: bytes) -> str:
    """Valida e grava o PDF (se ainda não existir). Devolve o sha256."""
    if not conteudo.startswith(b"%PDF"):
        raise PdfInvalido("O arquivo não é um PDF válido")
    if len(conteudo) > TAMANHO_MAXIMO:
        raise PdfInvalido("PDF maior que 300 MB")
    sha = hashlib.sha256(conteudo).hexdigest()
    destino = caminho(sha)
    if not destino.exists():
        config.garantir_pastas()
        temporario = destino.with_suffix(".parcial")
        temporario.write_bytes(conteudo)
        temporario.replace(destino)  # troca atômica: nunca fica um PDF pela metade
    return sha


def ler_metadados(conteudo: bytes) -> dict:
    """Páginas, título, autor e DOI (se encontrados). Nunca falha: devolve o que conseguir."""
    dados: dict = {"paginas": None, "titulo": None, "autores": [], "doi": None}
    try:
        leitor = PdfReader(io.BytesIO(conteudo))
        dados["paginas"] = len(leitor.pages)
        meta = leitor.metadata or {}
        titulo = (meta.get("/Title") or "").strip()
        # Muitos PDFs trazem títulos inúteis como "Microsoft Word - doc1.docx"
        if titulo and not re.search(r"(\.docx?|\.pdf|untitled|microsoft word)", titulo, re.IGNORECASE):
            dados["titulo"] = titulo
        autor = (meta.get("/Author") or "").strip()
        if autor:
            dados["autores"] = [a.strip() for a in re.split(r";| and |,(?=\s*\w+\s+\w+)", autor) if a.strip()]
        for pagina in leitor.pages[:2]:
            achado = PADRAO_DOI.search(pagina.extract_text() or "")
            if achado:
                dados["doi"] = achado.group(1).rstrip(".,;)]")
                break
    except Exception:  # PDF protegido ou malformado: segue sem metadados
        pass
    return dados


def anexar(con: sqlite3.Connection, obra_id: int, nome_original: str, conteudo: bytes) -> int:
    """Guarda o PDF e o liga ao trabalho. Devolve o id do arquivo."""
    sha = guardar(conteudo)
    existente = escalar(con, "SELECT id FROM arquivos WHERE obra_id = ? AND sha256 = ?", (obra_id, sha))
    if existente:
        return int(existente)
    paginas = ler_metadados(conteudo)["paginas"]
    return int(con.execute(
        "INSERT INTO arquivos (obra_id, nome_original, sha256, tamanho_bytes, paginas) VALUES (?, ?, ?, ?, ?)",
        (obra_id, nome_original, sha, len(conteudo), paginas),
    ).lastrowid)


def anexar_guardado(con: sqlite3.Connection, obra_id: int, nome_original: str, sha: str) -> int:
    """Liga ao trabalho um PDF que já foi guardado antes (fluxo 'adicionar por PDF')."""
    arquivo = caminho(sha)
    if not re.fullmatch(r"[0-9a-f]{64}", sha) or not arquivo.exists():
        raise PdfInvalido("PDF temporário não encontrado; envie de novo")
    return anexar(con, obra_id, nome_original, arquivo.read_bytes())


def obter(con: sqlite3.Connection, arquivo_id: int) -> dict | None:
    return linha(con, "SELECT * FROM arquivos WHERE id = ?", (arquivo_id,))


def excluir_arquivo(con: sqlite3.Connection, arquivo_id: int) -> int | None:
    """O PDF (e suas anotações) vai para a lixeira; o arquivo fica no disco até ela o liberar."""
    from cannalab.nucleo import lixeira

    arquivo = obter(con, arquivo_id)
    if not arquivo:
        return None
    titulo = escalar(con, "SELECT titulo FROM obras WHERE id = ?", (arquivo["obra_id"],)) or ""
    return lixeira.mover(con, "arquivos", arquivo_id, "pdf", arquivo["nome_original"], f"PDF de “{titulo[:80]}”")


def limpar_residuos(con: sqlite3.Connection, idade_minima_s: float = 24 * 3600) -> int:
    """Remove PDFs enviados mas nunca ligados a um trabalho (ex.: cadastro cancelado)
    e arquivos .parcial de gravações interrompidas. Roda ao abrir o app."""
    pasta = config.pasta_pdfs()
    if not pasta.exists():
        return 0
    from cannalab.nucleo import lixeira

    usados = {r[0] for r in con.execute("SELECT sha256 FROM arquivos")} | lixeira.arquivos_protegidos(con, "pdf")
    agora, removidos = time.time(), 0
    for arquivo in pasta.iterdir():
        orfao = arquivo.suffix == ".parcial" or (arquivo.suffix == ".pdf" and arquivo.stem not in usados)
        if orfao and agora - arquivo.stat().st_mtime > idade_minima_s:
            arquivo.unlink(missing_ok=True)
            removidos += 1
    # texto extraído (para a IA) de PDFs que não existem mais
    marcas = ",".join("?" * len(usados)) or "NULL"
    with con:
        con.execute(f"DELETE FROM pdf_textos WHERE sha256 NOT IN ({marcas})", list(usados))
    return removidos
