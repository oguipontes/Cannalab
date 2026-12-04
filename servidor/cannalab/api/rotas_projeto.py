"""Rotas da tela Hoje, das tarefas, do tema/objetivos do projeto e do plano gerado pela IA."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import PlanoEntrada, ProjetoEntrada, TarefaEntrada
from cannalab.ia import fila, plano
from cannalab.nucleo import configuracoes
from cannalab.projeto import hoje, marcos, tarefas

rotas = APIRouter(prefix="/api", tags=["projeto"])


@rotas.get("/hoje")
def tela_hoje(con: sqlite3.Connection = Depends(obter_con)):
    return hoje.montar(con)


# --- Tarefas -------------------------------------------------------------------------
def _tarefa_ou_404(con: sqlite3.Connection, tarefa_id: int) -> dict:
    t = tarefas.obter(con, tarefa_id)
    if not t:
        raise HTTPException(404, "Tarefa não encontrada")
    return t


@rotas.get("/tarefas")
def listar_tarefas(feitas: bool | None = False, marco_id: int | None = None,
                   con: sqlite3.Connection = Depends(obter_con)):
    return tarefas.listar(con, feitas=feitas, marco_id=marco_id)


@rotas.post("/tarefas", status_code=201)
def criar_tarefa(dados: TarefaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    corpo = dados.model_dump(exclude_unset=True)
    corpo["passos"] = [p.model_dump() for p in dados.passos] if dados.passos is not None else None
    with con:
        tarefa_id = tarefas.salvar(con, {"titulo": "Tarefa", **corpo})
    return tarefas.obter(con, tarefa_id)


@rotas.patch("/tarefas/{tarefa_id}")
def editar_tarefa(tarefa_id: int, dados: TarefaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _tarefa_ou_404(con, tarefa_id)
    corpo = dados.model_dump(exclude_unset=True)
    if dados.passos is not None:
        corpo["passos"] = [p.model_dump() for p in dados.passos]
    with con:
        tarefas.salvar(con, corpo, tarefa_id)
    return tarefas.obter(con, tarefa_id)


@rotas.post("/tarefas/{tarefa_id}/concluir")
def concluir_tarefa(tarefa_id: int, feita: bool = True, con: sqlite3.Connection = Depends(obter_con)):
    _tarefa_ou_404(con, tarefa_id)
    with con:
        proxima = tarefas.concluir(con, tarefa_id, feita)
    return {"tarefa": tarefas.obter(con, tarefa_id), "proxima": tarefas.obter(con, proxima) if proxima else None}


@rotas.post("/tarefas/{tarefa_id}/passos/{passo_id}")
def marcar_passo(tarefa_id: int, passo_id: int, feito: bool = True, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        n = con.execute("UPDATE tarefa_passos SET feito = ? WHERE id = ? AND tarefa_id = ?",
                        (int(feito), passo_id, tarefa_id)).rowcount
    if not n:
        raise HTTPException(404, "Passo não encontrado")
    return tarefas.obter(con, tarefa_id)


@rotas.delete("/tarefas/{tarefa_id}")
def excluir_tarefa(tarefa_id: int, con: sqlite3.Connection = Depends(obter_con)):
    _tarefa_ou_404(con, tarefa_id)
    with con:
        return {"lixeira_id": tarefas.excluir(con, tarefa_id)}


# --- Projeto: tema, objetivos e plano ---------------------------------------------------
@rotas.get("/projeto")
def ver_projeto(con: sqlite3.Connection = Depends(obter_con)):
    """Tema, objetivos, período, marcos (com as tarefas de cada um) e o último rascunho de plano."""
    lista = marcos.listar(con)
    todas = tarefas.listar(con, feitas=None, limite=2000)
    for m in lista:
        m["tarefas"] = [t for t in todas if t["marco_id"] == m["id"]]
    rascunho = fila.ultimo(con, "plano", None)
    return {**plano.projeto(con), "marcos": lista, "rascunho": rascunho,
            "sem_marco": [t for t in todas if not t["marco_id"] and not t["feita"]]}


@rotas.patch("/projeto")
def editar_projeto(dados: ProjetoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    corpo = dados.model_dump(exclude_unset=True)
    if "projeto_objetivos" in corpo and corpo["projeto_objetivos"] is not None:
        corpo["projeto_objetivos"] = [o.strip() for o in corpo["projeto_objetivos"] if o.strip()]
    with con:
        configuracoes.atualizar(con, corpo)
    return ver_projeto(con)


@rotas.post("/projeto/plano", status_code=202)
def gerar_plano(con: sqlite3.Connection = Depends(obter_con)):
    if not plano.projeto(con)["tema"]:
        raise HTTPException(400, "Cadastre o tema do projeto antes de gerar o plano")
    return fila.enfileirar(con, "plano")


@rotas.post("/projeto/plano/aceitar")
def aceitar_plano(dados: PlanoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    if not dados.marcos:
        raise HTTPException(400, "O plano está vazio")
    with con:
        criado = plano.aceitar_plano(con, dados.model_dump())
        # o rascunho já foi usado: some da tela
        con.execute("UPDATE ia_trabalhos SET estado = 'cancelado', etapa = 'aceito' "
                    "WHERE tipo = 'plano' AND estado = 'pronto'")
    return criado


@rotas.delete("/projeto/plano", status_code=204)
def descartar_rascunho(con: sqlite3.Connection = Depends(obter_con)):
    with con:
        con.execute("UPDATE ia_trabalhos SET estado = 'cancelado', etapa = 'descartado' "
                    "WHERE tipo = 'plano' AND estado = 'pronto'")


@rotas.post("/hoje/sugestoes", status_code=202)
def pedir_sugestoes(con: sqlite3.Connection = Depends(obter_con)):
    return fila.enfileirar(con, "sugestoes")
