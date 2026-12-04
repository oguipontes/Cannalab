"""Rotas gerais: início, painel, marcos, configurações, exemplo, backups e lixeira."""

from __future__ import annotations

import sqlite3
import sys
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from cannalab import __version__
from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import MarcoEntrada
from cannalab.biblioteca import pdfs
from cannalab.diario import fotos
from cannalab.nucleo import backups, config, configuracoes, lixeira
from cannalab.nucleo.atualizacao import verificar as verificar_atualizacao
from cannalab.nucleo.banco import escalar
from cannalab.projeto import exemplo, inicio, marcos, painel

rotas = APIRouter(prefix="/api", tags=["geral"])


@rotas.get("/saude")
def saude():
    """Usada pelo Electron para saber quando o servidor está pronto."""
    return {"ok": True}


@rotas.get("/inicio")
def dashboard(con: sqlite3.Connection = Depends(obter_con)):
    return inicio.resumo(con)


@rotas.get("/painel")
def estatisticas(ano_recente: int | None = None, con: sqlite3.Connection = Depends(obter_con)):
    return painel.estatisticas(con, ano_recente)


# --- Marcos ------------------------------------------------------------------
@rotas.get("/marcos")
def listar_marcos(con: sqlite3.Connection = Depends(obter_con)):
    return marcos.resumo(con)


@rotas.post("/marcos", status_code=201)
def criar_marco(dados: MarcoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        marcos.salvar(con, {"titulo": "Novo marco", **dados.model_dump(exclude_none=True)})
    return marcos.resumo(con)


@rotas.patch("/marcos/{marco_id}")
def editar_marco(marco_id: int, dados: MarcoEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        marcos.salvar(con, dados.model_dump(exclude_unset=True), marco_id)
    return marcos.resumo(con)


@rotas.delete("/marcos/{marco_id}")
def excluir_marco(marco_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        lixeira_id = marcos.excluir(con, marco_id)
    return {**marcos.resumo(con), "lixeira_id": lixeira_id}


# --- Configurações -----------------------------------------------------------
@rotas.get("/configuracoes")
def obter_configuracoes(con: sqlite3.Connection = Depends(obter_con)):
    return configuracoes.obter(con)


@rotas.patch("/configuracoes")
def salvar_configuracoes(dados: dict, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return configuracoes.atualizar(con, dados)


# --- Dados de exemplo, backup e informações ----------------------------------
@rotas.post("/exemplo")
def carregar_exemplo(con: sqlite3.Connection = Depends(obter_con)):
    return exemplo.carregar(con)


@rotas.delete("/exemplo")
def apagar_exemplo(con: sqlite3.Connection = Depends(obter_con)):
    n = exemplo.apagar(con)
    pdfs.limpar_residuos(con, idade_minima_s=0)
    fotos.limpar_residuos(con, idade_minima_s=0)
    return {"removidos": n}


@rotas.get("/sistema")
def sistema():
    pasta = config.pasta_dados()
    tamanho_pdfs = sum(f.stat().st_size for f in config.pasta_pdfs().glob("*.pdf"))
    fotos_ = config.pasta_fotos()
    tamanho_fotos = sum(f.stat().st_size for f in fotos_.glob("*.*")) if fotos_.exists() else 0
    banco = config.caminho_banco()
    return {
        "pasta_dados": str(pasta),
        "tamanho_banco": banco.stat().st_size if banco.exists() else 0,
        "tamanho_pdfs": tamanho_pdfs,
        "tamanho_fotos": tamanho_fotos,
        "versao": __version__,
        "empacotado": config.EMPACOTADO,
        "sistema": "windows" if sys.platform == "win32" else "linux",
    }


@rotas.get("/primeiro-uso")
def primeiro_uso(con: sqlite3.Connection = Depends(obter_con)):
    """O guia de boas-vindas aparece só numa instalação nova: banco vazio e guia ainda não concluído."""
    cfg = configuracoes.obter(con)
    contagens = {t: escalar(con, f"SELECT COUNT(*) FROM {t}") for t in ("obras", "espacos", "tarefas", "marcos")}
    return {"mostrar": not cfg["boas_vindas_concluidas"] and not any(contagens.values()),
            "tem_espaco": bool(contagens["espacos"]), "tema": cfg["projeto_tema"]}


@rotas.get("/atualizacao")
def atualizacao(forcar: bool = False, con: sqlite3.Connection = Depends(obter_con)):
    """Há versão nova publicada? (consulta o GitHub no máximo a cada 12 h, ou na hora com forcar=true)"""
    return verificar_atualizacao(con, forcar=forcar)


@rotas.get("/backup")
def backup(con: sqlite3.Connection = Depends(obter_con)):
    """Um .zip com o banco (cópia consistente, mesmo com o app aberto), os PDFs e as fotos."""
    nome = f"cannalab-backup-{datetime.now():%Y%m%d-%H%M}.zip"
    caminho = backups.zip_completo(con)
    return FileResponse(caminho, media_type="application/zip", filename=nome,
                        background=BackgroundTask(caminho.unlink, missing_ok=True))


@rotas.get("/backups")
def listar_backups():
    """Backups automáticos guardados na pasta de dados (os mais novos primeiro)."""
    return backups.listar()


@rotas.post("/backups/automatico", status_code=201)
def backup_automatico(motivo: str = "ao fechar", forcar: bool = False, con: sqlite3.Connection = Depends(obter_con)):
    """Chamado pelo Electron ao fechar o app (se a opção estiver ligada)."""
    if not forcar and not configuracoes.obter(con).get("backup_ao_fechar", True):
        return {"feito": False}
    return {"feito": True, **backups.automatico(con, motivo[:40])}


@rotas.post("/backups/{nome}/restaurar")
def restaurar_automatico(nome: str, con: sqlite3.Connection = Depends(obter_con)):
    try:
        return backups.restaurar_automatico(con, nome)
    except backups.BackupInvalido as erro:
        raise HTTPException(400, str(erro)) from erro


@rotas.delete("/backups/{nome}", status_code=204)
def apagar_backup(nome: str):
    try:
        backups.apagar(nome)
    except backups.BackupInvalido as erro:
        raise HTTPException(404, str(erro)) from erro


@rotas.post("/backup/restaurar")
async def restaurar_zip(arquivo: UploadFile = File(...), con: sqlite3.Connection = Depends(obter_con)):
    """Restaura um .zip feito em "Fazer backup". Antes, guarda o estado atual como backup automático."""
    try:
        return backups.restaurar_zip(con, await arquivo.read())
    except backups.BackupInvalido as erro:
        raise HTTPException(400, str(erro)) from erro


# --- Lixeira -----------------------------------------------------------------
@rotas.get("/lixeira")
def listar_lixeira(con: sqlite3.Connection = Depends(obter_con)):
    return {"itens": lixeira.listar(con), "dias": lixeira.DIAS}


@rotas.post("/lixeira/{lixeira_id}/restaurar")
def restaurar_da_lixeira(lixeira_id: int, con: sqlite3.Connection = Depends(obter_con)):
    try:
        with con:
            resultado = lixeira.restaurar(con, lixeira_id)
    except KeyError as erro:
        raise HTTPException(404, "Item não está mais na lixeira") from erro
    except lixeira.ErroRestauracao as erro:
        raise HTTPException(409, str(erro)) from erro
    if resultado["tabela"] == "sensores_placas":
        from cannalab.sensores import servico

        servico.gerenciador.recarregar()
    return resultado


@rotas.delete("/lixeira/{lixeira_id}", status_code=204)
def apagar_da_lixeira(lixeira_id: int, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        lixeira.apagar(con, lixeira_id)


@rotas.delete("/lixeira")
def esvaziar_lixeira(con: sqlite3.Connection = Depends(obter_con)):
    with con:
        return {"apagados": lixeira.esvaziar(con)}
