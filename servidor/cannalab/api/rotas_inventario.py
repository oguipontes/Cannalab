"""Rotas do Inventário: plantas, colheitas, lotes e movimentos."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import (
    ClonesEntrada,
    ColheitaEntrada,
    FaseEspacoEntrada,
    PlantaEdicao,
    PlantioEntrada,
    SaidaLoteEntrada,
    SaidaPlantaEntrada,
    SecagemEntrada,
    TransferenciaEntrada,
)
from cannalab.inventario import servico as inv

rotas = APIRouter(prefix="/api/inventario", tags=["inventario"])


def _executar(con: sqlite3.Connection, funcao, *args, **kwargs):
    """Roda numa transação; erros de regra viram 400 e o que não existe vira 404."""
    try:
        with con:
            return funcao(con, *args, **kwargs)
    except inv.ErroInventario as erro:
        raise HTTPException(400, str(erro)) from erro
    except KeyError as erro:
        raise HTTPException(404, "Não encontrado") from erro


@rotas.get("")
def visao_geral(con: sqlite3.Connection = Depends(obter_con)):
    return {**inv.resumo(con), "plantas": inv.listar_plantas(con, estado="viva"), "lotes": inv.listar_lotes(con),
            "movimentos": inv.movimentos(con, limite=60)}


@rotas.get("/plantas")
def plantas(estado: str | None = "viva", espaco_id: int | None = None, con: sqlite3.Connection = Depends(obter_con)):
    return inv.listar_plantas(con, estado=estado or None, espaco_id=espaco_id)


@rotas.post("/plantas", status_code=201)
def plantar(dados: PlantioEntrada, con: sqlite3.Connection = Depends(obter_con)):
    ids = _executar(con, inv.plantar, dados.espaco_id, dados.quantidade, genetica=dados.genetica,
                    origem=dados.origem, fase=dados.fase, data=dados.data, codigo=dados.codigo, notas=dados.notas)
    return [inv.obter_planta(con, i) for i in ids]


@rotas.get("/plantas/{planta_id}")
def planta(planta_id: int, con: sqlite3.Connection = Depends(obter_con)):
    p = _executar(con, inv.obter_planta, planta_id)
    return {**p, "movimentos": inv.movimentos(con, planta_id=planta_id)}


@rotas.patch("/plantas/{planta_id}")
def editar_planta(planta_id: int, dados: PlantaEdicao, con: sqlite3.Connection = Depends(obter_con)):
    return _executar(con, inv.editar_planta, planta_id, dados.model_dump(exclude_unset=True))


@rotas.post("/plantas/{planta_id}/clones", status_code=201)
def clonar(planta_id: int, dados: ClonesEntrada, con: sqlite3.Connection = Depends(obter_con)):
    ids = _executar(con, inv.clonar, planta_id, dados.quantidade, espaco_id=dados.espaco_id, data=dados.data,
                    fase=dados.fase)
    return [inv.obter_planta(con, i) for i in ids]


@rotas.post("/plantas/{planta_id}/transferir")
def transferir(planta_id: int, dados: TransferenciaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    return _executar(con, inv.transferir, planta_id, dados.espaco_id, dados.data)


@rotas.post("/plantas/{planta_id}/descartar")
def descartar(planta_id: int, dados: SaidaPlantaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    return _executar(con, inv.descartar_planta, planta_id, dados.motivo, dados.data, dados.notas)


@rotas.delete("/plantas/{planta_id}")
def excluir_planta(planta_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Cadastro feito por engano: vai para a Lixeira (com o histórico dela)."""
    from cannalab.nucleo import lixeira

    p = _executar(con, inv.obter_planta, planta_id)
    with con:
        inv._esvaziar_vaso(con, p["objeto_id"])
        return {"lixeira_id": lixeira.mover(con, "plantas", planta_id, "planta", p["codigo"], "Planta do Inventário")}


@rotas.post("/espacos/{espaco_id}/fase")
def fase_do_espaco(espaco_id: int, dados: FaseEspacoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    """Leva as plantas vivas do espaço para a fase (depois de mudar a fase do ambiente)."""
    return {"alteradas": _executar(con, inv.mudar_fase_do_espaco, espaco_id, dados.fase, dados.data)}


@rotas.post("/colheitas", status_code=201)
def colher(dados: ColheitaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    lote_id = _executar(con, inv.colher, dados.planta_ids, dados.peso_fresco, data=dados.data, notas=dados.notas)
    return inv.obter_lote(con, lote_id)


@rotas.get("/lotes/{lote_id}")
def lote(lote_id: int, con: sqlite3.Connection = Depends(obter_con)):
    return {**_executar(con, inv.obter_lote, lote_id), "movimentos": inv.movimentos(con, lote_id=lote_id)}


@rotas.post("/lotes/{lote_id}/secagem")
def secagem(lote_id: int, dados: SecagemEntrada, con: sqlite3.Connection = Depends(obter_con)):
    return _executar(con, inv.registrar_secagem, lote_id, dados.peso_seco, dados.data, dados.notas)


@rotas.post("/lotes/{lote_id}/saidas")
def saida(lote_id: int, dados: SaidaLoteEntrada, con: sqlite3.Connection = Depends(obter_con)):
    return _executar(con, inv.saida_do_lote, lote_id, dados.tipo, dados.quantidade, detalhe=dados.detalhe,
                     data=dados.data, notas=dados.notas)


@rotas.delete("/lotes/{lote_id}")
def excluir_lote(lote_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Lote lançado por engano: vai para a Lixeira (as plantas continuam marcadas como colhidas)."""
    from cannalab.nucleo import lixeira

    lote_ = _executar(con, inv.obter_lote, lote_id)
    with con:
        return {"lixeira_id": lixeira.mover(con, "lotes", lote_id, "lote", lote_["codigo"], "Lote do Inventário")}


@rotas.delete("/movimentos/{movimento_id}", status_code=204)
def desfazer(movimento_id: int, con: sqlite3.Connection = Depends(obter_con)):
    _executar(con, inv.desfazer_saida, movimento_id)
