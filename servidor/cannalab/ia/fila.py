"""Fila da IA: um trabalho de cada vez, em segundo plano.

Rodando só no processador, o modelo leva minutos por pedido; por isso tudo passa
por esta fila (tabela ``ia_trabalhos``): a interface pede, acompanha o progresso
e pode cancelar. Se o app fechar no meio, o que estava rodando volta para a fila.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from datetime import datetime

from cannalab.ia import ollama
from cannalab.nucleo.banco import conectar, linha, linhas

TIPOS = ("analise", "plano", "sugestoes")


def _agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def enfileirar(con: sqlite3.Connection, tipo: str, alvo_id: int | None = None) -> dict:
    """Põe na fila (ou devolve o que já está esperando/rodando para o mesmo alvo)."""
    if tipo not in TIPOS:
        raise ValueError(f"Tipo desconhecido: {tipo}")
    existente = linha(con, """SELECT * FROM ia_trabalhos
                              WHERE tipo = ? AND alvo_id IS ? AND estado IN ('fila', 'rodando')
                              ORDER BY id LIMIT 1""", (tipo, alvo_id))
    if existente:
        return _formatar(existente)
    with con:
        novo = con.execute("INSERT INTO ia_trabalhos (tipo, alvo_id) VALUES (?, ?)", (tipo, alvo_id)).lastrowid
    trabalhador.acordar()
    return obter(con, novo)


def _formatar(t: dict) -> dict:
    t["resultado"] = json.loads(t["resultado"]) if t.get("resultado") else None
    return t


def obter(con: sqlite3.Connection, trabalho_id: int) -> dict | None:
    t = linha(con, "SELECT * FROM ia_trabalhos WHERE id = ?", (trabalho_id,))
    return _formatar(t) if t else None


def ultimo(con: sqlite3.Connection, tipo: str, alvo_id: int | None = None, so_prontos: bool = False) -> dict | None:
    filtro = " AND estado = 'pronto'" if so_prontos else ""
    t = linha(con, f"SELECT * FROM ia_trabalhos WHERE tipo = ? AND alvo_id IS ?{filtro} ORDER BY id DESC LIMIT 1",
              (tipo, alvo_id))
    return _formatar(t) if t else None


def listar(con: sqlite3.Connection) -> list[dict]:
    """Fila atual + os últimos concluídos (para a interface mostrar o andamento)."""
    ativos = linhas(con, """SELECT t.*, o.titulo AS obra FROM ia_trabalhos t LEFT JOIN obras o
                            ON t.tipo = 'analise' AND o.id = t.alvo_id
                            WHERE t.estado IN ('fila', 'rodando') ORDER BY t.id""")
    recentes = linhas(con, """SELECT t.*, o.titulo AS obra FROM ia_trabalhos t LEFT JOIN obras o
                              ON t.tipo = 'analise' AND o.id = t.alvo_id
                              WHERE t.estado NOT IN ('fila', 'rodando') ORDER BY t.id DESC LIMIT 8""")
    for t in ativos + recentes:
        t.pop("resultado", None)
    return ativos + recentes


def cancelar(con: sqlite3.Connection, trabalho_id: int) -> None:
    with con:
        con.execute("UPDATE ia_trabalhos SET estado = 'cancelado', concluido_em = ? WHERE id = ? AND estado = 'fila'",
                    (_agora(), trabalho_id))
    trabalhador.cancelar(trabalho_id)


def executar(con: sqlite3.Connection, t: dict, cancelar_evento: threading.Event | None = None) -> dict | None:
    """Roda um trabalho da fila (usado pela thread e pelos testes)."""
    from cannalab.ia import analise, plano

    ultimo_aviso = [0.0]

    def progresso(p: float, etapa: str) -> None:
        if time.monotonic() - ultimo_aviso[0] < 0.7 and p < 0.99:
            return
        ultimo_aviso[0] = time.monotonic()
        with con:
            con.execute("UPDATE ia_trabalhos SET progresso = ?, etapa = ? WHERE id = ?", (round(p, 3), etapa, t["id"]))

    with con:
        con.execute("UPDATE ia_trabalhos SET estado = 'rodando', progresso = 0, etapa = 'Começando', erro = NULL "
                    "WHERE id = ?", (t["id"],))
    try:
        if t["tipo"] == "analise":
            resultado = analise.analisar(con, t["alvo_id"], progresso=progresso, cancelar=cancelar_evento)
        elif t["tipo"] == "plano":
            resultado = plano.gerar_plano(con, progresso=progresso, cancelar=cancelar_evento)
        else:
            resultado = plano.gerar_sugestoes(con, progresso=progresso, cancelar=cancelar_evento)
    except ollama.Cancelado:
        with con:
            con.execute("UPDATE ia_trabalhos SET estado = 'cancelado', concluido_em = ? WHERE id = ?",
                        (_agora(), t["id"]))
        return None
    except (ollama.IAIndisponivel, ValueError) as erro:
        with con:
            con.execute("UPDATE ia_trabalhos SET estado = 'erro', erro = ?, concluido_em = ? WHERE id = ?",
                        (str(erro), _agora(), t["id"]))
        return None
    except Exception as erro:  # nunca derrubar a fila
        with con:
            con.execute("UPDATE ia_trabalhos SET estado = 'erro', erro = ?, concluido_em = ? WHERE id = ?",
                        (f"Erro inesperado: {erro}", _agora(), t["id"]))
        return None
    with con:
        con.execute("""UPDATE ia_trabalhos SET estado = 'pronto', progresso = 1, etapa = NULL, resultado = ?,
                       concluido_em = ? WHERE id = ?""",
                    (json.dumps(resultado, ensure_ascii=False, default=str), _agora(), t["id"]))
    return resultado


class Trabalhador:
    """Thread que esvazia a fila. Dorme até alguém enfileirar."""

    def __init__(self) -> None:
        self._acordar = threading.Event()
        self._parar = threading.Event()
        self._thread: threading.Thread | None = None
        self._cancelar: dict[int, threading.Event] = {}
        self._trava = threading.Lock()

    def iniciar(self) -> None:
        if os.getenv("CANNALAB_SEM_FILA_IA") or (self._thread and self._thread.is_alive()):
            return
        self._parar.clear()
        con = conectar()
        try:
            with con:  # o app fechou no meio de algo: volta para a fila
                con.execute("UPDATE ia_trabalhos SET estado = 'fila', progresso = 0 WHERE estado = 'rodando'")
        finally:
            con.close()
        self._thread = threading.Thread(target=self._laco, daemon=True, name="fila-ia")
        self._thread.start()
        self._acordar.set()

    def parar(self) -> None:
        self._parar.set()
        self._acordar.set()
        with self._trava:
            for ev in self._cancelar.values():
                ev.set()

    def acordar(self) -> None:
        self._acordar.set()

    def cancelar(self, trabalho_id: int) -> None:
        with self._trava:
            ev = self._cancelar.get(trabalho_id)
        if ev:
            ev.set()

    def _laco(self) -> None:
        while not self._parar.is_set():
            self._acordar.wait(timeout=30)
            self._acordar.clear()
            while not self._parar.is_set():
                con = conectar()
                try:
                    t = linha(con, "SELECT * FROM ia_trabalhos WHERE estado = 'fila' ORDER BY id LIMIT 1")
                    if not t:
                        break
                    ev = threading.Event()
                    with self._trava:
                        self._cancelar[t["id"]] = ev
                    try:
                        executar(con, t, ev)
                    finally:
                        with self._trava:
                            self._cancelar.pop(t["id"], None)
                finally:
                    con.close()


trabalhador = Trabalhador()
