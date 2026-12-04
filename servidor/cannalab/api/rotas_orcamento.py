"""Rotas do Orçamento: itens, cenários, premissas, cálculos e relatório."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import CenarioEntrada, CompraEntrada, ItemEntrada
from cannalab.orcamento import calculos, itens

rotas = APIRouter(prefix="/api/orcamento", tags=["orcamento"])


@rotas.get("")
def resumo(variacao: float = 0.2, con: sqlite3.Connection = Depends(obter_con)):
    """Itens, CAPEX, OPEX, cenários, tornado e Monte Carlo numa resposta só."""
    return calculos.calcular(con, min(max(variacao, 0.01), 0.9))


@rotas.post("/itens", status_code=201)
def criar_item(dados: ItemEntrada, con: sqlite3.Connection = Depends(obter_con)):
    campos = dados.model_dump(exclude_none=True)
    if not campos.get("item") or not campos.get("categoria"):
        raise HTTPException(400, "Informe o nome do item e a categoria")
    with con:
        return {"id": itens.salvar_item(con, campos)}


@rotas.patch("/itens/{item_id}", status_code=204)
def editar_item(item_id: int, dados: ItemEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        itens.salvar_item(con, dados.model_dump(exclude_unset=True), item_id)


@rotas.post("/itens/{item_id}/duplicar", status_code=201)
def duplicar_item(item_id: int, con: sqlite3.Connection = Depends(obter_con)):
    try:
        with con:
            return {"id": itens.duplicar_item(con, item_id)}
    except KeyError as erro:
        raise HTTPException(404, "Item não encontrado") from erro


@rotas.delete("/itens/{item_id}")
def excluir_item(item_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": itens.excluir_item(con, item_id)}


# --- Compras -----------------------------------------------------------------
@rotas.get("/compras")
def listar_compras(item_id: int | None = None, espaco_id: int | None = None,
                   con: sqlite3.Connection = Depends(obter_con)):
    return itens.listar_compras(con, item_id, espaco_id)


@rotas.post("/compras", status_code=201)
def registrar_compra(dados: CompraEntrada, con: sqlite3.Connection = Depends(obter_con)):
    campos = dados.model_dump(exclude_none=True)
    try:
        with con:
            return {"id": itens.salvar_compra(con, campos)}
    except KeyError as erro:
        raise HTTPException(404, "Item não encontrado") from erro


@rotas.patch("/compras/{compra_id}", status_code=204)
def editar_compra(compra_id: int, dados: CompraEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        itens.salvar_compra(con, dados.model_dump(exclude_unset=True), compra_id)


@rotas.delete("/compras/{compra_id}")
def excluir_compra(compra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": itens.excluir_compra(con, compra_id)}


@rotas.post("/cenarios", status_code=201)
def criar_cenario(dados: CenarioEntrada, con: sqlite3.Connection = Depends(obter_con)):
    campos = dados.model_dump(exclude_none=True)
    if not campos.get("nome"):
        raise HTTPException(400, "Informe o nome do cenário")
    try:
        with con:
            return {"id": itens.salvar_cenario(con, campos)}
    except sqlite3.IntegrityError as erro:
        raise HTTPException(409, "Já existe um cenário com esse nome") from erro


@rotas.patch("/cenarios/{cenario_id}", status_code=204)
def editar_cenario(cenario_id: int, dados: CenarioEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        itens.salvar_cenario(con, dados.model_dump(exclude_unset=True), cenario_id)


@rotas.delete("/cenarios/{cenario_id}")
def excluir_cenario(cenario_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": itens.excluir_cenario(con, cenario_id)}


@rotas.put("/premissas")
def salvar_premissas(dados: dict[str, float], con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return itens.salvar_premissas(con, dados)


@rotas.post("/importar")
async def importar(arquivo: UploadFile = File(...), con: sqlite3.Connection = Depends(obter_con)):
    try:
        return {"importados": itens.importar_csv(con, await arquivo.read())}
    except (ValueError, KeyError, UnicodeDecodeError) as erro:
        raise HTTPException(400, f"Planilha inválida: {erro}") from erro


@rotas.get("/itens.csv", response_class=PlainTextResponse)
def exportar(con: sqlite3.Connection = Depends(obter_con)):
    return PlainTextResponse(itens.exportar_csv(con), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="orcamento_itens.csv"'})


@rotas.get("/relatorio.md", response_class=PlainTextResponse)
def relatorio(con: sqlite3.Connection = Depends(obter_con)):
    return PlainTextResponse(calculos.relatorio_markdown(con), media_type="text/markdown",
                             headers={"Content-Disposition": 'attachment; filename="relatorio_orcamento.md"'})
