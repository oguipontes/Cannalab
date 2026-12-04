"""Rotas dos Sensores: placas, canais, leituras ao vivo, histórico e importação de CSV."""

from __future__ import annotations

import json
import socket
import sqlite3
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse

from cannalab.api.dependencias import obter_con
from cannalab.api.esquemas import CanalEntrada, PlacaEntrada, SensoresConfigEntrada
from cannalab.diario.registros import evento
from cannalab.nucleo import lixeira
from cannalab.nucleo.banco import escalar, linha, linhas
from cannalab.sensores import csv_leituras, protocolo, servico
from cannalab.simulacao import espacos
from cannalab.simulacao.referencias import METRICAS

rotas = APIRouter(prefix="/api/sensores", tags=["sensores"])
FIRMWARE = Path(__file__).resolve().parents[1] / "sensores" / "firmware" / "cannalab_sensores" / "cannalab_sensores.ino"


def _ip_local() -> str | None:
    """IP deste computador na rede local (o que a placa Wi-Fi precisa saber). Não envia nada."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


def _placa_ou_404(con: sqlite3.Connection, placa_id: int) -> dict:
    p = linha(con, "SELECT * FROM sensores_placas WHERE id = ?", (placa_id,))
    if not p:
        raise HTTPException(404, "Placa não encontrada")
    return p


@rotas.get("")
def visao_geral(con: sqlite3.Connection = Depends(obter_con)):
    """Placas, canais, configuração da rede e o estado de cada conexão."""
    cfg = servico.configuracao(con)
    sit = servico.gerenciador.situacao(0)
    placas = linhas(con, "SELECT * FROM sensores_placas ORDER BY nome COLLATE NOCASE")
    canais = linhas(con, """SELECT c.*, e.nome AS espaco FROM sensores_canais c
                            LEFT JOIN espacos e ON e.id = c.espaco_id ORDER BY c.placa_id, c.id""")
    for p in placas:
        p["canais"] = [c for c in canais if c["placa_id"] == p["id"]]
        estado = sit["estados"].get(p["id"])
        if not estado:
            estado = {"estado": "desligada" if not p["ativa"] else
                      ("aguardando" if p["conexao"] == "rede" else "sem_porta" if not p["porta"] else "aguardando"),
                      "mensagem": None}
        p.update(estado)
    return {
        "placas": placas,
        "config": {**cfg, "ip_local": _ip_local(), "rede": sit["rede"]},
        "metricas": [{"chave": k, "rotulo": r, "unidade": u, "casas": c, "grupo": g}
                     for k, (g, r, u, c, *_x) in METRICAS.items()],
    }


@rotas.get("/ao-vivo")
def ao_vivo(segundos: int = 600, con: sqlite3.Connection = Depends(obter_con)):
    """Valores recentes de cada canal (memória) e últimas linhas recebidas de cada placa."""
    sit = servico.gerenciador.situacao(min(max(segundos, 10), 3600))
    contatos = {r["id"]: r["ultimo_contato"] for r in linhas(con, "SELECT id, ultimo_contato FROM sensores_placas")}
    return {**sit, "contatos": contatos}


@rotas.get("/portas")
def portas():
    return servico.listar_portas()


@rotas.patch("/config")
def salvar_config(dados: SensoresConfigEntrada, con: sqlite3.Connection = Depends(obter_con)):
    with con:
        servico.salvar_configuracao(con, dados.model_dump(exclude_none=True))
    servico.gerenciador.recarregar()
    return visao_geral(con)


# --- Placas --------------------------------------------------------------------
@rotas.post("/placas", status_code=201)
def criar_placa(dados: PlacaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    campos = dados.model_dump(exclude_none=True)
    campos.setdefault("nome", "Nova placa")
    if campos.get("conexao") == "rede" and not campos.get("identificador"):
        campos["identificador"] = protocolo.normalizar(campos["nome"]) or "placa"
    try:
        with con:
            placa_id = con.execute(
                f"INSERT INTO sensores_placas ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
                list(campos.values())).lastrowid
    except sqlite3.IntegrityError as erro:
        raise HTTPException(409, "Já existe uma placa com esse identificador") from erro
    servico.gerenciador.recarregar()
    return _placa_ou_404(con, placa_id)


@rotas.patch("/placas/{placa_id}", status_code=204)
def editar_placa(placa_id: int, dados: PlacaEntrada, con: sqlite3.Connection = Depends(obter_con)):
    _placa_ou_404(con, placa_id)
    campos = dados.model_dump(exclude_unset=True)
    if campos:
        try:
            with con:
                con.execute(f"UPDATE sensores_placas SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                            [*campos.values(), placa_id])
        except sqlite3.IntegrityError as erro:
            raise HTTPException(409, "Já existe uma placa com esse identificador") from erro
    servico.gerenciador.recarregar()


@rotas.delete("/placas/{placa_id}")
def excluir_placa(placa_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """A placa e os canais vão para a lixeira. As medições já gravadas continuam nos espaços."""
    p = _placa_ou_404(con, placa_id)
    with con:
        lixeira_id = lixeira.mover(con, "sensores_placas", placa_id, "placa", p["nome"], "Placa de sensores")
    servico.gerenciador.recarregar()
    return {"lixeira_id": lixeira_id}


# --- Canais --------------------------------------------------------------------
@rotas.patch("/canais/{canal_id}", status_code=204)
def editar_canal(canal_id: int, dados: CanalEntrada, con: sqlite3.Connection = Depends(obter_con)):
    campos = dados.model_dump(exclude_unset=True)
    if campos.get("metrica") and campos["metrica"] not in METRICAS:
        raise HTTPException(400, "Métrica desconhecida")
    if campos.get("espaco_id") and not escalar(con, "SELECT 1 FROM espacos WHERE id = ?", (campos["espaco_id"],)):
        raise HTTPException(404, "Espaço não encontrado")
    if not escalar(con, "SELECT 1 FROM sensores_canais WHERE id = ?", (canal_id,)):
        raise HTTPException(404, "Canal não encontrado")
    if campos:
        if {"metrica", "espaco_id"} & set(campos):
            campos["estado"] = None  # recomeça a comparação com a meta
        with con:
            con.execute(f"UPDATE sensores_canais SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                        [*campos.values(), canal_id])
            if campos.get("espaco_id"):
                c = linha(con, "SELECT c.*, p.nome AS placa FROM sensores_canais c JOIN sensores_placas p "
                               "ON p.id = c.placa_id WHERE c.id = ?", (canal_id,))
                evento(con, campos["espaco_id"], "sensor", f"Sensor ligado: {c['nome'] or c['chave']}",
                       f"Placa {c['placa']} · {METRICAS.get(c['metrica'], ('', c['metrica'] or 'sem métrica'))[1]}")
    if {"fator", "ajuste", "ativo"} & set(campos):
        servico.gerenciador.esquecer_canal(canal_id)


@rotas.delete("/canais/{canal_id}", status_code=204)
def excluir_canal(canal_id: int, con: sqlite3.Connection = Depends(obter_con)):
    """Um canal some só da configuração; volta sozinho se a placa enviar a chave de novo."""
    with con:
        con.execute("DELETE FROM sensores_canais WHERE id = ?", (canal_id,))
    servico.gerenciador.esquecer_canal(canal_id)


@rotas.get("/canais/{canal_id}/serie")
def serie_canal(canal_id: int, desde: str | None = None, pontos: int = 300,
                con: sqlite3.Connection = Depends(obter_con)):
    c = linha(con, "SELECT * FROM sensores_canais WHERE id = ?", (canal_id,))
    if not c:
        raise HTTPException(404, "Canal não encontrado")
    return espacos.serie(con, c["espaco_id"] or 0, c["metrica"] or "", desde, min(max(pontos, 10), 2000), canal_id)


@rotas.post("/testar")
def testar_linha(dados: dict):
    """Mostra como o app entende uma linha enviada pela placa (ajuda a escrever o sketch)."""
    placa, valores = protocolo.interpretar(str(dados.get("linha") or ""))
    return {"placa": placa, "valores": [{"chave": k, "valor": v, **protocolo.sugerir(k)} for k, v in valores.items()]}


@rotas.get("/firmware.ino", response_class=PlainTextResponse)
def firmware():
    return PlainTextResponse(FIRMWARE.read_text(encoding="utf-8"), media_type="text/plain",
                             headers={"Content-Disposition": 'attachment; filename="cannalab_sensores.ino"'})


# --- Importar CSV ----------------------------------------------------------------
@rotas.post("/csv/analisar")
async def analisar_csv(arquivo: UploadFile = File(...)):
    try:
        return csv_leituras.analisar(await arquivo.read())
    except ValueError as erro:
        raise HTTPException(400, str(erro)) from erro


@rotas.post("/csv/importar")
async def importar_csv(arquivo: UploadFile = File(...), espaco_id: int = Form(...), coluna_data: int = Form(...),
                       mapeamento: str = Form(...), coluna_hora: int | None = Form(None),
                       con: sqlite3.Connection = Depends(obter_con)):
    """``mapeamento``: JSON {"indice da coluna": {"metrica": "temperatura", "fator": 1, "ajuste": 0}}."""
    if not escalar(con, "SELECT 1 FROM espacos WHERE id = ?", (espaco_id,)):
        raise HTTPException(404, "Espaço não encontrado")
    try:
        mapa = {int(k): v for k, v in json.loads(mapeamento).items() if v and v.get("metrica")}
        if not mapa:
            raise ValueError("Escolha ao menos uma coluna de valores")
        r = csv_leituras.importar(await arquivo.read(), coluna_data, mapa, coluna_hora)
    except (ValueError, TypeError) as erro:
        raise HTTPException(400, str(erro)) from erro
    if not r["medicoes"]:
        raise HTTPException(400, "Nenhuma leitura válida encontrada (confira a coluna de data e as de valores)")
    with con:
        con.executemany("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, origem, observacao) "
                        "VALUES (?, ?, ?, ?, 'csv', ?)",
                        [(espaco_id, m, v, d, arquivo.filename) for m, v, d in r["medicoes"]])
        datas = sorted(d for _m, _v, d in r["medicoes"])
        metricas = sorted({METRICAS[m][1] for m, _v, _d in r["medicoes"]})
        evento(con, espaco_id, "csv", f"{len(r['medicoes'])} leituras importadas de {arquivo.filename}",
               f"{', '.join(metricas)} · de {datas[0][:16].replace('T', ' ')} a {datas[-1][:16].replace('T', ' ')}")
    return {"importadas": len(r["medicoes"]), "ignoradas": r["ignoradas"], "de": datas[0], "ate": datas[-1]}
