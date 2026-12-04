"""Cada teste usa uma pasta de dados temporária: nada toca em dados/."""

from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def cliente(tmp_path, monkeypatch):
    monkeypatch.setenv("CANNALAB_DADOS", str(tmp_path))
    monkeypatch.setenv("CANNALAB_SEM_FILA_IA", "1")  # os testes rodam a fila da IA na mão
    from cannalab.api.app import criar_app

    with TestClient(criar_app()) as c:
        yield c


def pdf_minimo(texto: str = "Teste") -> bytes:
    """Gera um PDF de 2 páginas com pypdf (sem depender de arquivos externos)."""
    from pypdf import PdfWriter

    escritor = PdfWriter()
    escritor.add_blank_page(612, 792)
    escritor.add_blank_page(612, 792)
    escritor.add_metadata({"/Title": texto})
    saida = io.BytesIO()
    escritor.write(saida)
    return saida.getvalue()


def pdf_com_texto(paginas: list[str]) -> bytes:
    """PDF simples com texto de verdade em cada página (o pypdf consegue extrair)."""
    objetos: list[bytes] = []
    n = len(paginas)
    # 1: catálogo, 2: páginas, 3: fonte, depois (página, conteúdo) para cada página
    kids = " ".join(f"{4 + 2 * i} 0 R" for i in range(n))
    objetos.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objetos.append(f"<< /Type /Pages /Kids [{kids}] /Count {n} >>".encode())
    objetos.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    for i, texto in enumerate(paginas):
        linhas = []
        for j, linha in enumerate(texto.split("\n")):
            seguro = linha.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            linhas.append(f"BT /F1 10 Tf 40 {760 - 14 * j} Td ({seguro}) Tj ET")
        fluxo = "\n".join(linhas).encode("latin-1", "replace")
        objetos.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> "
                       f"/Contents {5 + 2 * i} 0 R >>".encode())
        objetos.append(b"<< /Length " + str(len(fluxo)).encode() + b" >>\nstream\n" + fluxo + b"\nendstream")
    saida = io.BytesIO()
    saida.write(b"%PDF-1.4\n")
    posicoes = []
    for i, obj in enumerate(objetos, start=1):
        posicoes.append(saida.tell())
        saida.write(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = saida.tell()
    saida.write(f"xref\n0 {len(objetos) + 1}\n0000000000 65535 f \n".encode())
    for p in posicoes:
        saida.write(f"{p:010d} 00000 n \n".encode())
    saida.write(f"trailer\n<< /Size {len(objetos) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode())
    return saida.getvalue()
