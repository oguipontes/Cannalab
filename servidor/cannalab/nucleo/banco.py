"""Conexão com o SQLite e pequenos utilitários de consulta.

Otimizações:
- o esquema é aplicado UMA vez por arquivo de banco em cada execução do app;
- modo WAL: leituras não esperam escritas terminarem (interface sem travar);
- synchronous=NORMAL: seguro com WAL e bem mais rápido para gravar;
- ``PRAGMA user_version`` marca a versão do esquema para migrações futuras.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from cannalab.nucleo import config

ARQUIVO_ESQUEMA = Path(__file__).with_name("esquema.sql")
VERSAO_ESQUEMA = 7  # 4: Simulação · 5: compras, diário, sensores, lixeira · 6: IA, tarefas e plano · 7: inventário
#                    7 (v1.0): referência por trabalho, inventário (plantas, lotes, movimentos)
_preparados: set[str] = set()

# Colunas novas em tabelas que já existiam (o CREATE TABLE IF NOT EXISTS não as acrescenta)
COLUNAS_NOVAS = {
    "obras": {"referencia": "TEXT"},
    "orcamento_cenarios": {"ajuste_tarifa_kwh": "REAL NOT NULL DEFAULT 0",
                           "ajuste_tarifa_agua": "REAL NOT NULL DEFAULT 0"},
    "marcos": {"data_inicio": "TEXT", "origem": "TEXT NOT NULL DEFAULT 'manual'"},
    "espaco_medicoes": {"origem": "TEXT NOT NULL DEFAULT 'manual'", "canal_id": "INTEGER",
                        "registro_id": "INTEGER REFERENCES diario_registros(id) ON DELETE CASCADE"},
}


def _acrescentar_colunas(con: sqlite3.Connection) -> None:
    for tabela, colunas in COLUNAS_NOVAS.items():
        existentes = {r[1] for r in con.execute(f"PRAGMA table_info({tabela})")}
        if not existentes:
            continue  # tabela ainda não existe: o esquema.sql cria já completa
        for coluna, definicao in colunas.items():
            if coluna not in existentes:
                con.execute(f"ALTER TABLE {tabela} ADD COLUMN {coluna} {definicao}")


def _cenarios_relativos(con: sqlite3.Connection) -> None:
    """Até a 0.2 os cenários guardavam tarifas fixas em R$; agora guardam % sobre a tarifa base."""
    from cannalab.orcamento import itens

    p = itens.premissas(con)
    for c in con.execute("SELECT id, tarifa_kwh, tarifa_agua_m3 FROM orcamento_cenarios").fetchall():
        for antiga, nova, base in (("tarifa_kwh", "ajuste_tarifa_kwh", p["tarifa_kwh"]),
                                   ("tarifa_agua_m3", "ajuste_tarifa_agua", p["tarifa_agua_m3"])):
            if c[antiga] is not None and base:
                con.execute(f"UPDATE orcamento_cenarios SET {nova} = ?, {antiga} = NULL WHERE id = ?",
                            (round((c[antiga] / base - 1) * 100, 1), c["id"]))


def _inicializar(con: sqlite3.Connection) -> None:
    """Cria tabelas que faltam e, num banco novo, os dados padrão (cenários e premissas do orçamento)."""
    con.execute("PRAGMA journal_mode = WAL")
    versao = con.execute("PRAGMA user_version").fetchone()[0]
    _acrescentar_colunas(con)
    con.executescript(ARQUIVO_ESQUEMA.read_text(encoding="utf-8"))
    if versao < VERSAO_ESQUEMA:
        # import local: evita importação circular
        from cannalab.biblioteca import obras
        from cannalab.orcamento import itens

        with con:
            if versao < 2:
                itens.criar_padroes(con)
            if 2 <= versao < 5:
                _cenarios_relativos(con)
            if 4 <= versao < 7:  # v1.0: vasos com planta preenchida viram plantas do inventário
                from cannalab.inventario.servico import sincronizar_vasos

                for (espaco_id,) in con.execute("SELECT id FROM espacos").fetchall():
                    sincronizar_vasos(con, espaco_id)
            obras.reconstruir_indice(con)
        con.execute(f"PRAGMA user_version = {VERSAO_ESQUEMA}")


def esquecer(caminho: str | Path | None = None) -> None:
    """Faz a próxima conexão reaplicar o esquema (depois de restaurar um backup antigo)."""
    _preparados.discard(str(caminho or config.caminho_banco()))


def conectar(caminho: str | Path | None = None) -> sqlite3.Connection:
    """Abre o banco pronto para uso. ``":memory:"`` = banco temporário (testes)."""
    caminho = str(caminho or config.caminho_banco())
    if caminho != ":memory:":
        Path(caminho).parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(caminho, check_same_thread=False, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA synchronous = NORMAL")
    if caminho == ":memory:" or caminho not in _preparados:
        _inicializar(con)
        _preparados.add(caminho)
    return con


@contextmanager
def transacao(con: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    """``with transacao(con):`` grava tudo no fim, ou desfaz tudo se der erro."""
    with con:
        yield con


def linhas(con: sqlite3.Connection, sql: str, parametros=()) -> list[dict]:
    """Executa uma consulta e devolve lista de dicionários (fácil de virar JSON)."""
    return [dict(r) for r in con.execute(sql, parametros)]


def linha(con: sqlite3.Connection, sql: str, parametros=()) -> dict | None:
    r = con.execute(sql, parametros).fetchone()
    return dict(r) if r else None


def escalar(con: sqlite3.Connection, sql: str, parametros=()):
    """Primeiro valor da primeira linha (ex.: SELECT COUNT(*))."""
    r = con.execute(sql, parametros).fetchone()
    return r[0] if r else None
