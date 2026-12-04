"""Rotas do Diário de cultivo: registros, fotos e a linha do tempo."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import LegendaEntrada, RegistroEntrada
from cannalab.diario import fotos, registros
from cannalab.nucleo import lixeira
from cannalab.nucleo.banco import escalar, linha

rotas = APIRouter(prefix="/api/diario", tags=["diario"])


@rotas.get("/tipos")
def tipos():
    return {
        "tipos": [{"chave": k, "rotulo": r, "problema": p} for k, (r, p) in registros.TIPOS.items()],
        "gravidades": list(registros.GRAVIDADES), "eventos": registros.TIPOS_EVENTO,
    }


@rotas.get("")
def linha_do_tempo(espaco_id: int | None = None, objeto_id: str | None = None, tipos: str | None = None,
                   busca: str | None = None, de: str | None = None, ate: str | None = None, limite: int = 300,
                   automaticos: bool = True, con: sqlite3.Connection = Depends(obter_con)):
    """Registros + eventos automáticos + compras, do mais novo ao mais antigo."""
    lista = [t for t in (tipos or "").split(",") if t]
    return registros.linha_do_tempo(con, espaco_id, objeto_id, lista or None, busca, de, ate,
                                    min(max(limite, 1), 2000), automaticos)


@rotas.get("/espacos/{espaco_id}/resumo")
def resumo(espaco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    return registros.resumo_espaco(con, espaco_id)


@rotas.post("/registros", status_code=201)
def criar(dados: RegistroEntrada, con: sqlite3.Connection = Depends(obter_con)):
    if dados.espaco_id is None:
        raise HTTPException(400, "Escolha o espaço do registro")
    try:
        with con:
            registro_id = registros.criar(con, dados.model_dump(exclude_none=True))
    except KeyError as erro:
        raise HTTPException(404, "Espaço não encontrado") from erro
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro
    return registros.obter(con, registro_id)


@rotas.get("/registros/{registro_id}")
def obter(registro_id: int, con: sqlite3.Connection = Depends(obter_con)):
    try:
        return registros.obter(con, registro_id)
    except KeyError as erro:
        raise HTTPException(404, "Registro não encontrado") from erro


@rotas.patch("/registros/{registro_id}")
def editar(registro_id: int, dados: RegistroEntrada, con: sqlite3.Connection = Depends(obter_con)):
    try:
        with con:
            registros.editar(con, registro_id, dados.model_dump(exclude_unset=True))
    except KeyError as erro:
        raise HTTPException(404, "Registro não encontrado") from erro
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro
    return registros.obter(con, registro_id)


@rotas.delete("/registros/{registro_id}")
def excluir(registro_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Vai para a lixeira com as fotos e as medições anotadas."""
    r = linha(con, "SELECT r.*, e.nome AS espaco FROM diario_registros r JOIN espacos e ON e.id = r.espaco_id "
                   "WHERE r.id = ?", (registro_id,))
    if not r:
        raise HTTPException(404, "Registro não encontrado")
    titulo = r["titulo"] or registros.TIPOS.get(r["tipo"], (r["tipo"],))[0]
    with con:
        return {"lixeira_id": lixeira.mover(con, "diario_registros", registro_id, "registro", titulo,
                                            f"Diário · {r['espaco']} · {r['data'][:10]}")}


# --- Fotos -------------------------------------------------------------------
@rotas.post("/registros/{registro_id}/fotos", status_code=201)
async def enviar_foto(registro_id: int, arquivo: UploadFile = File(...), legenda: str | None = Form(None),
                      con: sqlite3.Connection = Depends(obter_con)):
    try:
        with con:
            registros.adicionar_foto(con, registro_id, arquivo.filename or "foto", await arquivo.read(), legenda)
    except KeyError as erro:
        raise HTTPException(404, "Registro não encontrado") from erro
    except fotos.FotoInvalida as erro:
        raise HTTPException(400, str(erro)) from erro
    return registros.obter(con, registro_id)


@rotas.get("/fotos/{foto_id}")
def ver_foto(foto_id: int, con: sqlite3.Connection = Depends(obter_con)):
    f = linha(con, "SELECT * FROM diario_fotos WHERE id = ?", (foto_id,))
    if not f or not fotos.caminho(f["sha256"], f["extensao"]).exists():
        raise HTTPException(404, "Foto não encontrada")
    # o conteúdo de uma foto nunca muda (nome = sha256): pode ficar em cache
    return FileResponse(fotos.caminho(f["sha256"], f["extensao"]), media_type=fotos.TIPOS_MIME[f["extensao"]],
                        headers={"Cache-Control": "private, max-age=31536000, immutable"})


@rotas.patch("/fotos/{foto_id}", status_code=204)
def legendar(foto_id: int, dados: LegendaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        con.execute("UPDATE diario_fotos SET legenda = ? WHERE id = ?", (dados.legenda, foto_id))


@rotas.delete("/fotos/{foto_id}")
def excluir_foto(foto_id: int, con: sqlite3.Connection = Depends(obter_con)):
    nome = escalar(con, "SELECT COALESCE(legenda, nome_original, 'Foto') FROM diario_fotos WHERE id = ?", (foto_id,))
    with con:
        return {"lixeira_id": lixeira.mover(con, "diario_fotos", foto_id, "foto", nome or "Foto", "Foto do Diário")}
