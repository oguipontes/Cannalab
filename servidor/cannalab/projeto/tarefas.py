"""Tarefas da tela Hoje: prazo, prioridade, passos, repetição e ligação com o app.

Uma tarefa pode apontar para um trabalho, um espaço ou um marco (abre com um
clique). Tarefas que se repetem, ao serem concluídas, criam a próxima ocorrência
com o novo prazo (a concluída fica no histórico).
"""

from __future__ import annotations

import calendar
import sqlite3
from datetime import date, datetime, timedelta

from cannalab.nucleo.banco import escalar, linha, linhas

CAMPOS = ("titulo", "notas", "prazo", "prioridade", "repetir", "intervalo", "obra_id", "espaco_id", "marco_id",
          "origem")
PESO = {"alta": 0, "media": 1, "baixa": 2}

_SELECT = """SELECT t.*, o.titulo AS obra, e.nome AS espaco, m.titulo AS marco,
    (SELECT COUNT(*) FROM tarefa_passos p WHERE p.tarefa_id = t.id) AS passos_total,
    (SELECT COUNT(*) FROM tarefa_passos p WHERE p.tarefa_id = t.id AND p.feito = 1) AS passos_feitos
    FROM tarefas t LEFT JOIN obras o ON o.id = t.obra_id LEFT JOIN espacos e ON e.id = t.espaco_id
    LEFT JOIN marcos m ON m.id = t.marco_id"""


def _formatar(t: dict, hoje: date) -> dict:
    t["dias"] = (date.fromisoformat(t["prazo"]) - hoje).days if t["prazo"] else None
    t["atrasada"] = not t["feita"] and t["dias"] is not None and t["dias"] < 0
    return t


def listar(con: sqlite3.Connection, *, feitas: bool | None = False, marco_id: int | None = None,
           limite: int = 500) -> list[dict]:
    """Pendentes em ordem de prazo e prioridade (sem prazo no fim). ``feitas=None`` = todas."""
    onde, params = [], []
    if feitas is not None:
        onde.append("t.feita = ?")
        params.append(int(feitas))
    if marco_id is not None:
        onde.append("t.marco_id = ?")
        params.append(marco_id)
    sql = _SELECT + (f" WHERE {' AND '.join(onde)}" if onde else "")
    sql += (" ORDER BY t.feita_em DESC" if feitas else
            " ORDER BY t.feita, t.prazo IS NULL, t.prazo, CASE t.prioridade WHEN 'alta' THEN 0 WHEN 'media' THEN 1"
            " ELSE 2 END, t.id")
    hoje = date.today()
    tarefas = [_formatar(t, hoje) for t in linhas(con, f"{sql} LIMIT ?", [*params, limite])]
    if tarefas:
        ids = [t["id"] for t in tarefas]
        passos: dict[int, list] = {}
        for p in linhas(con, f"SELECT * FROM tarefa_passos WHERE tarefa_id IN ({','.join('?' * len(ids))}) "
                             "ORDER BY ordem, id", ids):
            passos.setdefault(p["tarefa_id"], []).append(p)
        for t in tarefas:
            t["passos"] = passos.get(t["id"], [])
    return tarefas


def obter(con: sqlite3.Connection, tarefa_id: int) -> dict | None:
    t = linha(con, f"{_SELECT} WHERE t.id = ?", (tarefa_id,))
    if not t:
        return None
    t = _formatar(t, date.today())
    t["passos"] = linhas(con, "SELECT * FROM tarefa_passos WHERE tarefa_id = ? ORDER BY ordem, id", (tarefa_id,))
    return t


def salvar(con: sqlite3.Connection, dados: dict, tarefa_id: int | None = None) -> int:
    campos = {c: dados[c] for c in CAMPOS if c in dados}
    for obrigatorio in ("prioridade", "intervalo", "origem"):  # NOT NULL: nulo = manter/padrão
        if obrigatorio in campos and campos[obrigatorio] is None:
            del campos[obrigatorio]
    if "titulo" in campos:
        campos["titulo"] = (campos["titulo"] or "").strip() or "Tarefa"
    if tarefa_id is None:
        tarefa_id = int(con.execute(
            f"INSERT INTO tarefas ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
            list(campos.values())).lastrowid)
    elif campos:
        con.execute(f"UPDATE tarefas SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                    [*campos.values(), tarefa_id])
    if "passos" in dados and dados["passos"] is not None:
        _definir_passos(con, tarefa_id, dados["passos"])
    return tarefa_id


def _definir_passos(con: sqlite3.Connection, tarefa_id: int, passos: list[dict]) -> None:
    """Substitui a lista de passos (mantém os ids dos que continuam)."""
    manter = [p["id"] for p in passos if p.get("id")]
    marcas = ",".join("?" * len(manter)) or "NULL"
    con.execute(f"DELETE FROM tarefa_passos WHERE tarefa_id = ? AND id NOT IN ({marcas})",
                [tarefa_id, *manter])
    for ordem, p in enumerate(passos):
        titulo = (p.get("titulo") or "").strip()
        if not titulo:
            continue
        if p.get("id"):
            con.execute("UPDATE tarefa_passos SET titulo = ?, feito = ?, ordem = ? WHERE id = ? AND tarefa_id = ?",
                        (titulo, int(bool(p.get("feito"))), ordem, p["id"], tarefa_id))
        else:
            con.execute("INSERT INTO tarefa_passos (tarefa_id, titulo, feito, ordem) VALUES (?, ?, ?, ?)",
                        (tarefa_id, titulo, int(bool(p.get("feito"))), ordem))


def proximo_prazo(prazo: str | None, repetir: str, intervalo: int = 1, hoje: date | None = None) -> str:
    """Próxima data de uma tarefa que se repete (a partir do prazo, ou de hoje se não houver)."""
    base = date.fromisoformat(prazo) if prazo else (hoje or date.today())
    n = max(1, intervalo or 1)
    if repetir == "dia":
        nova = base + timedelta(days=n)
    elif repetir == "semana":
        nova = base + timedelta(weeks=n)
    else:
        mes = base.month - 1 + n
        ano, mes = base.year + mes // 12, mes % 12 + 1
        nova = date(ano, mes, min(base.day, calendar.monthrange(ano, mes)[1]))
    # se estava muito atrasada, não acumula: pula para a próxima data a partir de hoje
    hoje = hoje or date.today()
    while nova < hoje:
        nova = date.fromisoformat(proximo_prazo(nova.isoformat(), repetir, intervalo, hoje=nova))
    return nova.isoformat()


def concluir(con: sqlite3.Connection, tarefa_id: int, feita: bool = True) -> int | None:
    """Marca como feita (ou desfaz). Se repete, cria a próxima. Devolve o id da próxima, se houver."""
    t = obter(con, tarefa_id)
    if not t:
        raise KeyError(tarefa_id)
    agora = datetime.now().isoformat(timespec="seconds")
    con.execute("UPDATE tarefas SET feita = ?, feita_em = ? WHERE id = ?",
                (int(feita), agora if feita else None, tarefa_id))
    if not feita or not t["repetir"] or t["feita"]:
        return None
    nova = salvar(con, {**{c: t[c] for c in CAMPOS}, "prazo": proximo_prazo(t["prazo"], t["repetir"], t["intervalo"]),
                        "passos": [{"titulo": p["titulo"]} for p in t["passos"]]})
    return nova


def excluir(con: sqlite3.Connection, tarefa_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    titulo = escalar(con, "SELECT titulo FROM tarefas WHERE id = ?", (tarefa_id,))
    return lixeira.mover(con, "tarefas", tarefa_id, "tarefa", titulo or "Tarefa", "Tarefa")


def resumo(con: sqlite3.Connection) -> dict:
    hoje = date.today().isoformat()
    return {
        "pendentes": escalar(con, "SELECT COUNT(*) FROM tarefas WHERE feita = 0") or 0,
        "hoje": escalar(con, "SELECT COUNT(*) FROM tarefas WHERE feita = 0 AND prazo = ?", (hoje,)) or 0,
        "atrasadas": escalar(con, "SELECT COUNT(*) FROM tarefas WHERE feita = 0 AND prazo < ?", (hoje,)) or 0,
        "feitas_hoje": escalar(con, "SELECT COUNT(*) FROM tarefas WHERE feita = 1 AND substr(feita_em, 1, 10) = ?",
                               (hoje,)) or 0,
    }
