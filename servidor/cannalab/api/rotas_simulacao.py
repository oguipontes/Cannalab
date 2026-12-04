"""Rotas da Simulação: espaços, planta (objetos), metas, medições, análise e relatório."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import EspacoEntrada, MedicoesEntrada, MetasEntrada, ObjetoEntrada, VinculoEntrada
from cannalab.simulacao import analise, catalogo, espacos
from cannalab.simulacao.referencias import DIAS_CICLO, FASES, GRUPOS_METRICAS, lista_metricas, metas_referencia

rotas = APIRouter(prefix="/api/simulacao", tags=["simulacao"])


def _existe(con: sqlite3.Connection, espaco_id: int) -> None:
    if not con.execute("SELECT 1 FROM espacos WHERE id = ?", (espaco_id,)).fetchone():
        raise HTTPException(404, "Espaço não encontrado")


@rotas.get("/catalogo")
def obter_catalogo():
    """Tudo o que a interface precisa saber e não muda: objetos, parâmetros, fases, métricas e metas."""
    return {
        "grupos": catalogo.GRUPOS, "tipos": catalogo.TIPOS,
        "parametros": {k: {"rotulo": r, "unidade": u, "passo": p} for k, (r, u, p) in catalogo.PARAMETROS.items()},
        "fases": FASES, "dias_ciclo": DIAS_CICLO, "grupos_metricas": GRUPOS_METRICAS,
        "metricas": lista_metricas(), "metas": metas_referencia(),
    }


@rotas.get("/espacos")
def listar(con: sqlite3.Connection = Depends(obter_con)):
    return espacos.listar(con)


@rotas.post("/espacos", status_code=201)
def criar(dados: EspacoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return espacos.obter(con, espacos.criar(con, dados.model_dump(exclude_none=True)))


@rotas.get("/espacos/{espaco_id}")
def obter(espaco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    try:
        return espacos.obter(con, espaco_id)
    except KeyError as erro:
        raise HTTPException(404, "Espaço não encontrado") from erro


@rotas.patch("/espacos/{espaco_id}", status_code=204)
def editar(espaco_id: int, dados: EspacoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _existe(con, espaco_id)
    campos = dados.model_dump(exclude_unset=True)
    if "nome" in campos and not campos["nome"]:
        raise HTTPException(400, "Informe o nome do espaço")
    with con:
        espacos.editar(con, espaco_id, campos)


@rotas.delete("/espacos/{espaco_id}")
def excluir(espaco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Vai para a lixeira com a planta, metas, medições e o diário do espaço."""
    with con:
        return {"lixeira_id": espacos.excluir(con, espaco_id)}


@rotas.post("/espacos/{espaco_id}/duplicar", status_code=201)
def duplicar(espaco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    _existe(con, espaco_id)
    with con:
        return {"id": espacos.duplicar(con, espaco_id)}


@rotas.put("/espacos/{espaco_id}/objetos")
def salvar_objetos(espaco_id: int, objetos: list[ObjetoEntrada], con: sqlite3.Connection = Depends(obter_con)):
    """Salva a planta inteira: cria, atualiza e remove objetos de uma vez."""
    _existe(con, espaco_id)
    with con:
        return espacos.salvar_objetos(con, espaco_id, [o.model_dump() for o in objetos])


@rotas.post("/espacos/{espaco_id}/objetos/{objeto_id}/item", status_code=201)
def criar_item(espaco_id: int, objeto_id: str, todos_iguais: bool = True,
               con: sqlite3.Connection = Depends(obter_con)):
    """Cria um item no Orçamento a partir do objeto (e liga os objetos iguais a ele)."""
    try:
        with con:
            return {"item_id": espacos.criar_item_do_objeto(con, espaco_id, objeto_id, todos_iguais)}
    except KeyError as erro:
        raise HTTPException(404, "Objeto não encontrado") from erro


@rotas.post("/espacos/{espaco_id}/vincular")
def vincular(espaco_id: int, dados: VinculoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    """Liga objetos a um item do Orçamento (``item_id`` vazio = desligar)."""
    _existe(con, espaco_id)
    try:
        with con:
            return {"alterados": espacos.vincular_item(con, espaco_id, dados.objetos, dados.item_id)}
    except KeyError as erro:
        raise HTTPException(404, "Item não encontrado") from erro


@rotas.get("/espacos/{espaco_id}/analise")
def analisar(espaco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    _existe(con, espaco_id)
    return analise.analisar(con, espaco_id)


@rotas.put("/espacos/{espaco_id}/metas", status_code=204)
def salvar_metas(espaco_id: int, dados: MetasEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _existe(con, espaco_id)
    try:
        with con:
            espacos.salvar_metas(con, espaco_id, dados.fase,
                                 {k: (v.model_dump() if v else None) for k, v in dados.metas.items()})
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro


@rotas.get("/espacos/{espaco_id}/medicoes")
def listar_medicoes(espaco_id: int, metrica: str | None = None, desde: str | None = None, origem: str | None = None,
                    limite: int = 2000, con: sqlite3.Connection = Depends(obter_con)):
    """As mais recentes (até ``limite``), em ordem de data."""
    _existe(con, espaco_id)
    return espacos.medicoes(con, espaco_id, metrica, desde, origem, min(max(limite, 1), 20000))


@rotas.get("/espacos/{espaco_id}/serie")
def serie(espaco_id: int, metrica: str, desde: str | None = None, pontos: int = 300,
          con: sqlite3.Connection = Depends(obter_con)):
    """Série de uma métrica para gráfico (médias por intervalo, com mínimo e máximo)."""
    _existe(con, espaco_id)
    return espacos.serie(con, espaco_id, metrica, desde, min(max(pontos, 10), 2000))


@rotas.post("/espacos/{espaco_id}/medicoes", status_code=201)
def registrar_medicoes(espaco_id: int, dados: MedicoesEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _existe(con, espaco_id)
    try:
        with con:
            n = espacos.registrar_medicoes(con, espaco_id, dados.data, dados.valores, dados.observacao)
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro
    if not n:
        raise HTTPException(400, "Informe ao menos um valor")
    return {"registradas": n}


@rotas.delete("/espacos/{espaco_id}/medicoes/{medicao_id}")
def excluir_medicao(espaco_id: int, medicao_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"lixeira_id": espacos.excluir_medicao(con, espaco_id, medicao_id)}


@rotas.get("/painel")
def painel(con: sqlite3.Connection = Depends(obter_con)):
    return analise.painel(con)


@rotas.get("/espacos/{espaco_id}/relatorio.md", response_class=PlainTextResponse)
def relatorio(espaco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    _existe(con, espaco_id)
    return PlainTextResponse(analise.relatorio_markdown(con, espaco_id), media_type="text/markdown",
                             headers={"Content-Disposition": 'attachment; filename="relatorio_espaco.md"'})
