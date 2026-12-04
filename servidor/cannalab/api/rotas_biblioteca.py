"""Rotas da Biblioteca: trabalhos, PDFs, anotações, nichos/etiquetas/coleções,
notas, Crossref, importação e exportação."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import AnotacaoEdicao, AnotacaoEntrada, NotaEntrada, ObraEntrada, TaxonomiaEntrada
from cannalab.biblioteca import anotacoes, crossref, importacao, obras, pdfs, referencias

rotas = APIRouter(prefix="/api", tags=["biblioteca"])
TIPOS_TAXONOMIA = {"nichos", "tags", "colecoes"}


def _obra_ou_404(con: sqlite3.Connection, obra_id: int) -> dict:
    obra = obras.obter_obra(con, obra_id)
    if obra is None:
        raise HTTPException(404, "Trabalho não encontrado")
    return obra


def _duplicada(erro: obras.ObraDuplicada) -> HTTPException:
    return HTTPException(409, {"mensagem": "Este trabalho já está na biblioteca", "obra_id": erro.obra_id})


# --- Trabalhos ---------------------------------------------------------------
@rotas.get("/obras")
def listar(
    busca: str = "", status: str | None = None, favorito: bool | None = None, nicho: int | None = None,
    tag: int | None = None, colecao: int | None = None, ano_min: int | None = None, ano_max: int | None = None,
    com_pdf: bool | None = None, ordem: str = "recentes", con: sqlite3.Connection = Depends(obter_con),
):
    return obras.listar_obras(con, busca, status, favorito, nicho, tag, colecao, ano_min, ano_max, com_pdf, ordem)


@rotas.post("/obras", status_code=201)
def criar(dados: ObraEntrada, con: sqlite3.Connection = Depends(obter_con)):
    campos = dados.model_dump(exclude_none=True)
    sha, nome = campos.pop("pdf_sha", None), campos.pop("pdf_nome", None)
    try:
        with con:
            obra_id = obras.criar_obra(con, campos)
            if sha:
                pdfs.anexar_guardado(con, obra_id, nome or "documento.pdf", sha)
    except obras.ObraDuplicada as erro:
        raise _duplicada(erro) from erro
    except (ValueError, pdfs.PdfInvalido) as erro:
        raise HTTPException(400, str(erro)) from erro
    return obras.obter_obra(con, obra_id)


@rotas.get("/obras/{obra_id}")
def obter(obra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    obra = _obra_ou_404(con, obra_id)
    obra["anotacoes"] = anotacoes.listar_da_obra(con, obra_id)
    return obra


@rotas.patch("/obras/{obra_id}")
def atualizar(obra_id: int, dados: ObraEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _obra_ou_404(con, obra_id)
    campos = dados.model_dump(exclude_unset=True)  # só o que foi enviado (inclusive null, para limpar)
    campos.pop("pdf_sha", None)
    campos.pop("pdf_nome", None)
    try:
        with con:
            obras.atualizar_obra(con, obra_id, campos)
    except obras.ObraDuplicada as erro:
        raise _duplicada(erro) from erro
    return obras.obter_obra(con, obra_id)


@rotas.get("/obras/{obra_id}/referencia/sugestao")
def sugerir_referencia(obra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Rascunho ABNT a partir dos dados do trabalho (não grava nada)."""
    texto = referencias.sugerir_para(con, obra_id)
    if texto is None:
        raise HTTPException(404, "Trabalho não encontrado")
    return {"texto": texto}


@rotas.get("/referencias")
def listar_referencias(ids: str | None = None, colecao_id: int | None = None,
                       con: sqlite3.Connection = Depends(obter_con)):
    """Referências de uma seleção (``ids=1,2,3``) ou coleção, em ordem alfabética."""
    if colecao_id is not None:
        if not referencias.colecao_existe(con, colecao_id):
            raise HTTPException(404, "Coleção não encontrada")
        return referencias.lista(con, colecao_id=colecao_id)
    try:
        lista_ids = [int(i) for i in (ids or "").split(",") if i.strip()]
    except ValueError as erro:
        raise HTTPException(422, "ids deve ser uma lista de números separados por vírgula") from erro
    return referencias.lista(con, ids=lista_ids)


@rotas.delete("/obras/{obra_id}")
def excluir(obra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Vai para a lixeira (com PDFs, notas e anotações). Devolve o id na lixeira, para "Desfazer"."""
    with con:
        return {"lixeira_id": obras.excluir_obra(con, obra_id)}


# --- PDFs --------------------------------------------------------------------
@rotas.post("/pdfs/analisar")
async def analisar_pdf(arquivo: UploadFile = File(...), consultar: bool = True):
    """Guarda o PDF e devolve metadados sugeridos (do PDF e, havendo DOI, do Crossref).

    O PDF fica guardado; ao criar o trabalho, a interface envia ``pdf_sha``.
    Se o cadastro for cancelado, a limpeza automática remove o arquivo depois.
    """
    conteudo = await arquivo.read()
    try:
        sha = pdfs.guardar(conteudo)
    except pdfs.PdfInvalido as erro:
        raise HTTPException(400, str(erro)) from erro
    meta = pdfs.ler_metadados(conteudo)
    sugestao = {"titulo": meta["titulo"], "autores": meta["autores"], "doi": meta["doi"]}
    if consultar and meta["doi"]:
        try:
            sugestao = crossref.buscar_doi(meta["doi"]) or sugestao
        except crossref.ErroConsulta:
            pass  # sem internet: fica só com o que veio do PDF
    if not sugestao.get("titulo"):
        sugestao["titulo"] = arquivo.filename.rsplit(".", 1)[0].replace("_", " ")
    return {"sha": sha, "nome": arquivo.filename, "paginas": meta["paginas"], "sugestao": sugestao}


@rotas.post("/obras/{obra_id}/arquivos", status_code=201)
async def anexar_pdf(obra_id: int, arquivo: UploadFile = File(...), con: sqlite3.Connection = Depends(obter_con)):
    _obra_ou_404(con, obra_id)
    try:
        with con:
            pdfs.anexar(con, obra_id, arquivo.filename or "documento.pdf", await arquivo.read())
    except pdfs.PdfInvalido as erro:
        raise HTTPException(400, str(erro)) from erro
    return obras.obter_obra(con, obra_id)


@rotas.get("/arquivos/{arquivo_id}/pdf")
def baixar_pdf(arquivo_id: int, con: sqlite3.Connection = Depends(obter_con)):
    arquivo = pdfs.obter(con, arquivo_id)
    if not arquivo or not pdfs.caminho(arquivo["sha256"]).exists():
        raise HTTPException(404, "PDF não encontrado")
    return FileResponse(pdfs.caminho(arquivo["sha256"]), media_type="application/pdf",
                        filename=arquivo["nome_original"], content_disposition_type="inline")


@rotas.delete("/arquivos/{arquivo_id}")
def excluir_pdf(arquivo_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": pdfs.excluir_arquivo(con, arquivo_id)}


# --- Anotações ---------------------------------------------------------------
@rotas.get("/arquivos/{arquivo_id}/anotacoes")
def listar_anotacoes(arquivo_id: int, con: sqlite3.Connection = Depends(obter_con)):
    return anotacoes.listar(con, arquivo_id)


@rotas.post("/arquivos/{arquivo_id}/anotacoes", status_code=201)
def criar_anotacao(arquivo_id: int, dados: AnotacaoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    if not pdfs.obter(con, arquivo_id):
        raise HTTPException(404, "PDF não encontrado")
    with con:
        return anotacoes.criar(con, arquivo_id, dados.model_dump())


@rotas.patch("/anotacoes/{anotacao_id}", status_code=204)
def editar_anotacao(anotacao_id: int, dados: AnotacaoEdicao, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        anotacoes.atualizar(con, anotacao_id, dados.model_dump(exclude_unset=True))


@rotas.delete("/anotacoes/{anotacao_id}")
def excluir_anotacao(anotacao_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": anotacoes.excluir(con, anotacao_id)}


# --- Notas -------------------------------------------------------------------
@rotas.post("/obras/{obra_id}/notas", status_code=201)
def criar_nota(obra_id: int, dados: NotaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _obra_ou_404(con, obra_id)
    with con:
        obras.criar_nota(con, obra_id, dados.texto)
    return obras.obter_obra(con, obra_id)["notas"]


@rotas.delete("/notas/{nota_id}")
def excluir_nota(nota_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": obras.excluir_nota(con, nota_id)}


# --- Nichos, etiquetas e coleções -------------------------------------------
@rotas.get("/taxonomias")
def listar_taxonomias(con: sqlite3.Connection = Depends(obter_con)):
    return obras.taxonomias(con)


def _validar_tipo(tipo: str) -> None:
    if tipo not in TIPOS_TAXONOMIA:
        raise HTTPException(404, "Tipo inválido")


@rotas.post("/taxonomias/{tipo}", status_code=201)
def criar_taxonomia(tipo: str, dados: TaxonomiaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _validar_tipo(tipo)
    try:
        with con:
            obras.criar_taxonomia(con, tipo, dados.nome or "", dados.cor)
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro
    return obras.taxonomias(con)


@rotas.patch("/taxonomias/{tipo}/{item_id}")
def editar_taxonomia(tipo: str, item_id: int, dados: TaxonomiaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _validar_tipo(tipo)
    try:
        with con:
            obras.atualizar_taxonomia(con, tipo, item_id, dados.nome, dados.cor)
    except ValueError as erro:
        raise HTTPException(409, str(erro)) from erro
    return obras.taxonomias(con)


@rotas.delete("/taxonomias/{tipo}/{item_id}")
def excluir_taxonomia(tipo: str, item_id: int, con: sqlite3.Connection = Depends(obter_con)):
    _validar_tipo(tipo)
    with con:
        obras.excluir_taxonomia(con, tipo, item_id)
        obras.reconstruir_indice(con)
    return obras.taxonomias(con)


# --- Crossref ----------------------------------------------------------------
@rotas.get("/crossref/doi")
def crossref_doi(doi: str):
    try:
        resultado = crossref.buscar_doi(doi)
    except crossref.ErroConsulta as erro:
        raise HTTPException(503, str(erro)) from erro
    if resultado is None:
        raise HTTPException(404, "DOI não encontrado no Crossref")
    return resultado


@rotas.get("/crossref/busca")
def crossref_busca(q: str = Query(min_length=3)):
    try:
        return crossref.buscar(q)
    except crossref.ErroConsulta as erro:
        raise HTTPException(503, str(erro)) from erro


# --- Importação e exportação -------------------------------------------------
@rotas.post("/importar")
async def importar(arquivo: UploadFile = File(...), con: sqlite3.Connection = Depends(obter_con)):
    try:
        return importacao.importar(con, arquivo.filename or "", await arquivo.read())
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro


@rotas.get("/exportar/bibtex", response_class=PlainTextResponse)
def exportar_bibtex(ids: str = "", con: sqlite3.Connection = Depends(obter_con)):
    lista = [int(i) for i in ids.split(",") if i.strip().isdigit()] or None
    return PlainTextResponse(obras.exportar_bibtex(con, lista), media_type="application/x-bibtex",
                             headers={"Content-Disposition": 'attachment; filename="cannalab.bib"'})
