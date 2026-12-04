"""Rotas da IA local (Ollama), da análise dos trabalhos e das recomendações."""

from __future__ import annotations

import json
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import IAConfigEntrada
from cannalab.biblioteca import recomendacoes
from cannalab.ia import analise, fila, ollama
from cannalab.nucleo import configuracoes
from cannalab.nucleo.banco import escalar

rotas = APIRouter(prefix="/api", tags=["ia"])


# --- Ollama --------------------------------------------------------------------
@rotas.get("/ia")
def situacao(con: sqlite3.Connection = Depends(obter_con)):
    """Ollama ligado? Modelos instalados, modelo escolhido, fila e sugestões de modelos."""
    aj = ollama.ajustes(con)
    cfg = configuracoes.obter(con)
    return {**ollama.estado(aj["endereco"], aj["modelo"]), "endereco": aj["endereco"], "modelo": aj["modelo"],
            "contexto": aj["contexto"], "sugeridos": ollama.SUGERIDOS, "fila": fila.listar(con),
            "openalex_chave": bool((cfg.get("openalex_chave") or "").strip())}


@rotas.patch("/ia/config")
def configurar(dados: IAConfigEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        configuracoes.atualizar(con, dados.model_dump(exclude_none=True))
    return situacao(con)


@rotas.post("/ia/modelos/baixar")
def baixar_modelo(modelo: str = Query(min_length=2, max_length=120), con: sqlite3.Connection = Depends(obter_con)):
    """Baixa um modelo pelo Ollama. Devolve o progresso linha a linha (JSON por linha)."""
    endereco = ollama.ajustes(con)["endereco"]

    def gerar():
        try:
            for passo in ollama.baixar_modelo(endereco, modelo):
                yield json.dumps(passo) + "\n"
        except ollama.IAIndisponivel as erro:
            yield json.dumps({"error": str(erro)}) + "\n"

    return StreamingResponse(gerar(), media_type="application/x-ndjson")


# --- Fila ------------------------------------------------------------------------
@rotas.get("/ia/fila")
def ver_fila(con: sqlite3.Connection = Depends(obter_con)):
    return fila.listar(con)


@rotas.get("/ia/trabalhos/{trabalho_id}")
def ver_trabalho(trabalho_id: int, con: sqlite3.Connection = Depends(obter_con)):
    t = fila.obter(con, trabalho_id)
    if not t:
        raise HTTPException(404, "Pedido não encontrado")
    return t


@rotas.post("/ia/trabalhos/{trabalho_id}/cancelar", status_code=204)
def cancelar(trabalho_id: int, con: sqlite3.Connection = Depends(obter_con)):
    fila.cancelar(con, trabalho_id)


# --- Análise de um trabalho ----------------------------------------------------------
@rotas.get("/obras/{obra_id}/analise")
def ver_analise(obra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """A análise pronta (se houver) e o pedido mais recente na fila (andamento ou erro)."""
    if not escalar(con, "SELECT 1 FROM obras WHERE id = ?", (obra_id,)):
        raise HTTPException(404, "Trabalho não encontrado")
    pedido = fila.ultimo(con, "analise", obra_id)
    if pedido:
        pedido.pop("resultado", None)
    return {"analise": analise.obter(con, obra_id), "pedido": pedido}


@rotas.post("/obras/{obra_id}/analise", status_code=202)
def pedir_analise(obra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    if not escalar(con, "SELECT 1 FROM obras WHERE id = ?", (obra_id,)):
        raise HTTPException(404, "Trabalho não encontrado")
    pedido = fila.enfileirar(con, "analise", obra_id)
    pedido.pop("resultado", None)
    return pedido


@rotas.delete("/obras/{obra_id}/analise", status_code=204)
def apagar_analise(obra_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        con.execute("DELETE FROM obra_analises WHERE obra_id = ?", (obra_id,))


# --- Recomendações -------------------------------------------------------------------
def _fontes(fontes: str | None) -> list[str] | None:
    return [f.strip() for f in fontes.split(",") if f.strip()] if fontes else None


@rotas.get("/obras/{obra_id}/recomendacoes")
def recomendar(obra_id: int, fontes: str | None = None, con: sqlite3.Connection = Depends(obter_con)):
    try:
        return recomendacoes.para_obra(con, obra_id, _fontes(fontes))
    except KeyError as erro:
        raise HTTPException(404, "Trabalho não encontrado") from erro


@rotas.get("/recomendacoes")
def recomendar_tema(texto: str = Query(min_length=3, max_length=300), fontes: str | None = None,
                    con: sqlite3.Connection = Depends(obter_con)):
    return recomendacoes.para_tema(con, texto, _fontes(fontes))
