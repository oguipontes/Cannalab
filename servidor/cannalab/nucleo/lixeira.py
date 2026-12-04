"""Lixeira: tudo o que é excluído pode ser recuperado por 30 dias.

Ao excluir, guardamos uma cópia da linha e de tudo o que dependia dela (as
tabelas filhas com ON DELETE CASCADE, descobertas pelas chaves estrangeiras do
próprio banco) e das ligações que seriam desfeitas (ON DELETE SET NULL, ex.: o
objeto da Simulação que apontava para um item do Orçamento). Só então a linha é
apagada de verdade. Restaurar reinsere tudo com os MESMOS ids (o AUTOINCREMENT
nunca reaproveita ids), então links, URLs e ligações voltam a funcionar.

PDFs e fotos de itens na lixeira ficam no disco até a lixeira os liberar.
"""

from __future__ import annotations

import json
import sqlite3
import zlib
from datetime import datetime, timedelta

from cannalab.nucleo.banco import escalar, linhas

DIAS = 30


class ErroRestauracao(ValueError):
    pass


# ---------------------------------------------------------------------------
# Grafo de chaves estrangeiras
# ---------------------------------------------------------------------------
def _tabelas(con: sqlite3.Connection) -> list[str]:
    return [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' "
        "AND sql NOT LIKE 'CREATE VIRTUAL%' AND name NOT LIKE 'busca_%'")]


def _dependentes(con: sqlite3.Connection, tabela: str) -> list[dict]:
    """Quem aponta para ``tabela``: [{tabela, coluna, alvo, acao}]."""
    resultado = []
    for t in _tabelas(con):
        for fk in con.execute(f"PRAGMA foreign_key_list({t})").fetchall():
            if fk["table"] == tabela:
                resultado.append({"tabela": t, "coluna": fk["from"], "alvo": fk["to"] or "id",
                                  "acao": fk["on_delete"].upper()})
    return resultado


def _chaves(con: sqlite3.Connection, tabela: str) -> list[dict]:
    """Para onde ``tabela`` aponta: [{coluna, tabela, alvo, acao}]."""
    return [{"coluna": fk["from"], "tabela": fk["table"], "alvo": fk["to"] or "id", "acao": fk["on_delete"].upper()}
            for fk in con.execute(f"PRAGMA foreign_key_list({tabela})").fetchall()]


def _coletar(con: sqlite3.Connection, tabela: str, onde: str, params: list, copia: dict, religar: list) -> None:
    """Copia as linhas de ``tabela`` que satisfazem ``onde`` e, recursivamente, as que dependem delas."""
    ja = {r["_rowid"] for r in copia.get(tabela, [])}
    registros = [dict(r) for r in con.execute(f"SELECT rowid AS _rowid, * FROM {tabela} WHERE {onde}", params)
                 if r["_rowid"] not in ja]
    if not registros:
        return
    copia.setdefault(tabela, []).extend(registros)
    for d in _dependentes(con, tabela):
        valores = [r[d["alvo"]] for r in registros]
        for i in range(0, len(valores), 500):
            parte = valores[i:i + 500]
            marcadores = ", ".join("?" * len(parte))
            if d["acao"] == "CASCADE":
                _coletar(con, d["tabela"], f"{d['coluna']} IN ({marcadores})", parte, copia, religar)
            elif d["acao"] == "SET NULL":
                for r in con.execute(f"SELECT rowid, {d['coluna']} FROM {d['tabela']} "
                                     f"WHERE {d['coluna']} IN ({marcadores})", parte):
                    religar.append({"tabela": d["tabela"], "rowid": r[0], "coluna": d["coluna"], "valor": r[1]})


def _ordem_topologica(con: sqlite3.Connection, tabelas: list[str]) -> list[str]:
    """Pais antes dos filhos (ex.: diario_registros antes das medições que apontam para eles)."""
    ordem: list[str] = []

    def visitar(t: str, caminho: set[str]) -> None:
        if t in ordem or t in caminho:
            return
        for fk in _chaves(con, t):
            if fk["tabela"] in tabelas and fk["tabela"] != t:
                visitar(fk["tabela"], caminho | {t})
        ordem.append(t)

    for t in tabelas:
        visitar(t, set())
    return ordem


def _arquivos(copia: dict) -> list[dict]:
    lista = [{"tipo": "pdf", "sha": r["sha256"]} for r in copia.get("arquivos", [])]
    lista += [{"tipo": "foto", "sha": r["sha256"], "extensao": r["extensao"]} for r in copia.get("diario_fotos", [])]
    return lista


# ---------------------------------------------------------------------------
# Mover, listar, restaurar, apagar
# ---------------------------------------------------------------------------
def mover(con: sqlite3.Connection, tabela: str, chave, tipo: str, titulo: str, detalhe: str | None = None,
          coluna: str = "id") -> int | None:
    """Guarda a linha (e dependentes) na lixeira e a apaga. Devolve o id na lixeira (None se não existia)."""
    copia: dict[str, list[dict]] = {}
    religar: list[dict] = []
    _coletar(con, tabela, f"{coluna} = ?", [chave], copia, religar)
    if not copia:
        return None
    dados = {"tabela": tabela, "coluna": coluna, "chave": chave, "linhas": copia, "religar": religar}
    lixeira_id = int(con.execute(
        "INSERT INTO lixeira (tipo, titulo, detalhe, dados, arquivos) VALUES (?, ?, ?, ?, ?)",
        (tipo, titulo[:300], detalhe, zlib.compress(json.dumps(dados, default=str).encode()),
         json.dumps(_arquivos(copia)))).lastrowid)
    con.execute(f"DELETE FROM {tabela} WHERE {coluna} = ?", (chave,))
    if tabela == "obras":
        con.execute("DELETE FROM busca WHERE rowid = ?", (chave,))
    return lixeira_id


def listar(con: sqlite3.Connection) -> list[dict]:
    expirar(con)
    itens = linhas(con, "SELECT id, tipo, titulo, detalhe, excluido_em, length(dados) AS tamanho FROM lixeira "
                        "ORDER BY excluido_em DESC, id DESC")
    for i in itens:
        excluido = datetime.fromisoformat(i["excluido_em"])
        i["expira_em"] = (excluido + timedelta(days=DIAS)).isoformat(sep=" ", timespec="seconds")
    return itens


def restaurar(con: sqlite3.Connection, lixeira_id: int) -> dict:
    """Reinsere tudo. Linhas cujo "pai" não existe mais são puladas (ex.: etiqueta que também foi excluída)."""
    bruto = escalar(con, "SELECT dados FROM lixeira WHERE id = ?", (lixeira_id,))
    if bruto is None:
        raise KeyError(lixeira_id)
    tipo = escalar(con, "SELECT tipo FROM lixeira WHERE id = ?", (lixeira_id,))
    dados = json.loads(zlib.decompress(bruto))
    principal = dados["tabela"]
    for tabela in _ordem_topologica(con, list(dados["linhas"])):
        colunas_validas = {r[1] for r in con.execute(f"PRAGMA table_info({tabela})")}
        chaves = _chaves(con, tabela)
        for r in dados["linhas"][tabela]:
            r = {k: v for k, v in r.items() if k in colunas_validas}
            pular = False
            for fk in chaves:
                valor = r.get(fk["coluna"])
                if valor is None or escalar(con, f"SELECT 1 FROM {fk['tabela']} WHERE {fk['alvo']} = ?", (valor,)):
                    continue
                if fk["acao"] != "CASCADE":
                    r[fk["coluna"]] = None  # ligação opcional cujo alvo sumiu: fica sem
                elif tabela == principal:
                    raise ErroRestauracao("O item ao qual isto pertencia não existe mais. "
                                          "Restaure-o primeiro (se ainda estiver na lixeira).")
                else:
                    pular = True  # ex.: etiqueta de um trabalho que também foi excluída
                    break
            if pular:
                continue
            try:
                con.execute(f"INSERT INTO {tabela} ({', '.join(r)}) VALUES ({', '.join('?' * len(r))})",
                            list(r.values()))
            except sqlite3.IntegrityError as erro:
                if tabela == principal:
                    raise ErroRestauracao("Já existe um item igual (mesmo nome, DOI ou código). "
                                          "Renomeie ou exclua o atual antes de restaurar.") from erro
    for ligacao in dados["religar"]:
        con.execute(f"UPDATE {ligacao['tabela']} SET {ligacao['coluna']} = ? WHERE rowid = ? AND {ligacao['coluna']} "
                    "IS NULL", (ligacao["valor"], ligacao["rowid"]))
    # índice de busca dos trabalhos restaurados (ou ligados a uma etiqueta/nicho restaurado)
    from cannalab.biblioteca import obras

    ids_obras = {r["id"] for r in dados["linhas"].get("obras", [])}
    ids_obras |= {r["obra_id"] for t in ("obras_tags", "obras_colecoes") for r in dados["linhas"].get(t, [])}
    ids_obras |= {lg["rowid"] for lg in dados["religar"] if lg["tabela"] == "obras"}
    for obra_id in ids_obras:
        obras.atualizar_indice(con, obra_id)
    con.execute("DELETE FROM lixeira WHERE id = ?", (lixeira_id,))
    return {"tipo": tipo, "tabela": principal, "id": dados["chave"]}


def arquivos_protegidos(con: sqlite3.Connection, tipo: str) -> set[str]:
    """sha256 dos PDFs (ou fotos) de itens na lixeira: não podem ser apagados do disco."""
    protegidos = set()
    for (texto,) in con.execute("SELECT arquivos FROM lixeira"):
        protegidos |= {a["sha"] for a in json.loads(texto) if a["tipo"] == tipo}
    return protegidos


def _liberar_arquivos(con: sqlite3.Connection) -> None:
    from cannalab.biblioteca import pdfs
    from cannalab.diario import fotos

    pdfs.limpar_residuos(con, idade_minima_s=0)
    fotos.limpar_residuos(con, idade_minima_s=0)


def apagar(con: sqlite3.Connection, lixeira_id: int) -> None:
    con.execute("DELETE FROM lixeira WHERE id = ?", (lixeira_id,))
    _liberar_arquivos(con)


def esvaziar(con: sqlite3.Connection) -> int:
    n = con.execute("DELETE FROM lixeira").rowcount
    _liberar_arquivos(con)
    return n


def expirar(con: sqlite3.Connection) -> int:
    """Apaga de vez o que está na lixeira há mais de 30 dias."""
    with con:
        n = con.execute("DELETE FROM lixeira WHERE excluido_em < datetime('now', ?)", (f"-{DIAS} days",)).rowcount
    if n:
        _liberar_arquivos(con)
    return n
