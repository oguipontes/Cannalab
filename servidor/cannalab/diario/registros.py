"""Diário de cultivo: registros, plantas citadas, medições anotadas e a linha do tempo.

A linha do tempo de um espaço junta, em ordem de data:
- os registros que você escreve (com fotos, plantas e medições);
- os eventos automáticos (espaço criado, mudança de fase, leitura fora da meta,
  importação de CSV) gravados em ``espaco_eventos``;
- as compras do Orçamento feitas para o espaço (ou de itens usados nele).
"""

from __future__ import annotations

import sqlite3
from datetime import datetime

from cannalab.nucleo.banco import escalar, linha, linhas
from cannalab.orcamento import itens as orcamento
from cannalab.simulacao.referencias import METRICAS

# chave: (rótulo, é um problema?)
TIPOS = {
    "observacao": ("Observação", False), "rega": ("Rega", False), "nutricao": ("Nutrição / fertilização", False),
    "poda": ("Poda", False), "treinamento": ("Treinamento (LST, SCROG…)", False),
    "transplante": ("Transplante", False), "germinacao": ("Germinação / plantio", False),
    "praga": ("Praga", True), "doenca": ("Doença", True), "deficiencia": ("Deficiência / excesso", True),
    "estresse": ("Estresse (luz, calor…)", True), "manutencao": ("Manutenção de equipamento", False),
    "colheita": ("Colheita", False), "secagem": ("Secagem e cura", False), "outro": ("Outro", False),
}
GRAVIDADES = ("leve", "moderada", "grave")
TIPOS_EVENTO = {"criado": "Espaço criado", "fase": "Mudança de fase", "fora_meta": "Fora da meta",
                "na_meta": "De volta à meta", "csv": "Importação de leituras", "sensor": "Sensor",
                "inventario": "Inventário"}
CAMPOS = ("espaco_id", "data", "tipo", "titulo", "texto", "gravidade")


def agora() -> str:
    return datetime.now().isoformat(timespec="minutes")


def evento(con: sqlite3.Connection, espaco_id: int, tipo: str, titulo: str, texto: str | None = None,
           data: str | None = None) -> None:
    """Grava um acontecimento automático na linha do tempo do espaço."""
    con.execute("INSERT INTO espaco_eventos (espaco_id, data, tipo, titulo, texto) VALUES (?, ?, ?, ?, ?)",
                (espaco_id, data or agora(), tipo, titulo, texto))


# ---------------------------------------------------------------------------
# Registros
# ---------------------------------------------------------------------------
def _validar(d: dict) -> None:
    if "tipo" in d and d["tipo"] not in TIPOS:
        raise ValueError(f"Tipo de registro desconhecido: {d['tipo']}")
    if d.get("gravidade") and d["gravidade"] not in GRAVIDADES:
        raise ValueError("Gravidade deve ser leve, moderada ou grave")
    for metrica in (d.get("medicoes") or {}):
        if metrica not in METRICAS:
            raise ValueError(f"Métrica desconhecida: {metrica}")


def _completar(con: sqlite3.Connection, registros: list[dict]) -> list[dict]:
    if not registros:
        return registros
    ids = [r["id"] for r in registros]
    marcadores = ", ".join("?" * len(ids))
    plantas: dict[int, list] = {}
    for p in linhas(con, f"""SELECT dp.registro_id, dp.objeto_id, o.id IS NOT NULL AS existe,
                                    COALESCE(o.planta_codigo, o.nome, dp.rotulo) AS rotulo
                             FROM diario_plantas dp LEFT JOIN espaco_objetos o ON o.id = dp.objeto_id
                             WHERE dp.registro_id IN ({marcadores})""", ids):
        plantas.setdefault(p.pop("registro_id"), []).append(p)
    fotos: dict[int, list] = {}
    for f in linhas(con, f"SELECT * FROM diario_fotos WHERE registro_id IN ({marcadores}) ORDER BY ordem, id", ids):
        fotos.setdefault(f["registro_id"], []).append(f)
    medicoes: dict[int, dict] = {}
    for m in linhas(con, f"SELECT registro_id, metrica, valor FROM espaco_medicoes WHERE registro_id IN ({marcadores})",
                    ids):
        medicoes.setdefault(m["registro_id"], {})[m["metrica"]] = m["valor"]
    for r in registros:
        r["plantas"] = plantas.get(r["id"], [])
        r["fotos"] = fotos.get(r["id"], [])
        r["medicoes"] = medicoes.get(r["id"], {})
        r["rotulo_tipo"], r["problema"] = TIPOS.get(r["tipo"], (r["tipo"], False))
    return registros


def obter(con: sqlite3.Connection, registro_id: int) -> dict:
    r = linha(con, "SELECT r.*, e.nome AS espaco FROM diario_registros r JOIN espacos e ON e.id = r.espaco_id "
                   "WHERE r.id = ?", (registro_id,))
    if not r:
        raise KeyError(registro_id)
    return _completar(con, [r])[0]


def _gravar_relacoes(con: sqlite3.Connection, registro_id: int, espaco_id: int, data: str, d: dict) -> None:
    if "plantas" in d:
        con.execute("DELETE FROM diario_plantas WHERE registro_id = ?", (registro_id,))
        for objeto_id in d["plantas"] or []:
            rotulo = escalar(con, "SELECT COALESCE(planta_codigo, nome) FROM espaco_objetos WHERE id = ?",
                             (objeto_id,))
            con.execute("INSERT OR IGNORE INTO diario_plantas VALUES (?, ?, ?)", (registro_id, objeto_id, rotulo))
    if "medicoes" in d:
        con.execute("DELETE FROM espaco_medicoes WHERE registro_id = ?", (registro_id,))
        for metrica, valor in (d["medicoes"] or {}).items():
            if valor is not None:
                con.execute("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, origem, registro_id) "
                            "VALUES (?, ?, ?, ?, 'diario', ?)", (espaco_id, metrica, float(valor), data, registro_id))
    else:  # mudou a data ou o espaço: as medições do registro acompanham
        con.execute("UPDATE espaco_medicoes SET data = ?, espaco_id = ? WHERE registro_id = ?",
                    (data, espaco_id, registro_id))


def criar(con: sqlite3.Connection, d: dict) -> int:
    _validar(d)
    if not escalar(con, "SELECT 1 FROM espacos WHERE id = ?", (d.get("espaco_id"),)):
        raise KeyError("espaco")
    campos = {c: d.get(c) for c in CAMPOS if d.get(c) is not None}
    campos.setdefault("data", agora())
    campos.setdefault("tipo", "observacao")
    registro_id = int(con.execute(
        f"INSERT INTO diario_registros ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
        list(campos.values())).lastrowid)
    _gravar_relacoes(con, registro_id, campos["espaco_id"], campos["data"], {"plantas": [], "medicoes": {}, **d})
    return registro_id


def editar(con: sqlite3.Connection, registro_id: int, d: dict) -> None:
    _validar(d)
    atual = linha(con, "SELECT * FROM diario_registros WHERE id = ?", (registro_id,))
    if not atual:
        raise KeyError(registro_id)
    campos = {c: d[c] for c in CAMPOS if c in d}
    if campos:
        con.execute(f"UPDATE diario_registros SET {', '.join(f'{c} = ?' for c in campos)}, "
                    "atualizado_em = CURRENT_TIMESTAMP WHERE id = ?", [*campos.values(), registro_id])
    novo = {**atual, **campos}
    _gravar_relacoes(con, registro_id, novo["espaco_id"], novo["data"], d)


def adicionar_foto(con: sqlite3.Connection, registro_id: int, nome: str, conteudo: bytes,
                   legenda: str | None = None) -> int:
    from cannalab.diario import fotos

    if not escalar(con, "SELECT 1 FROM diario_registros WHERE id = ?", (registro_id,)):
        raise KeyError(registro_id)
    sha, ext = fotos.guardar(conteudo)
    ordem = (escalar(con, "SELECT MAX(ordem) FROM diario_fotos WHERE registro_id = ?", (registro_id,)) or 0) + 1
    return int(con.execute(
        "INSERT INTO diario_fotos (registro_id, sha256, extensao, nome_original, tamanho_bytes, legenda, ordem) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)", (registro_id, sha, ext, nome, len(conteudo), legenda, ordem)).lastrowid)


# ---------------------------------------------------------------------------
# Linha do tempo
# ---------------------------------------------------------------------------
def linha_do_tempo(con: sqlite3.Connection, espaco_id: int | None = None, objeto_id: str | None = None,
                   tipos: list[str] | None = None, busca: str | None = None, de: str | None = None,
                   ate: str | None = None, limite: int = 300, automaticos: bool = True) -> list[dict]:
    """Registros + eventos + compras, do mais novo para o mais antigo.

    ``tipos`` filtra os registros (e esconde o resto); ``objeto_id`` mostra só o que cita aquela planta.
    """
    filtros, params = [], []
    if espaco_id is not None:
        filtros.append("r.espaco_id = ?")
        params.append(espaco_id)
    if objeto_id:
        filtros.append("r.id IN (SELECT registro_id FROM diario_plantas WHERE objeto_id = ?)")
        params.append(objeto_id)
    if tipos:
        filtros.append(f"r.tipo IN ({', '.join('?' * len(tipos))})")
        params += tipos
    if busca:
        filtros.append("(r.titulo LIKE ? OR r.texto LIKE ?)")
        params += [f"%{busca}%"] * 2
    for campo, valor, op in (("r.data", de, ">="), ("r.data", ate, "<=")):
        if valor:
            filtros.append(f"substr({campo}, 1, 10) {op} ?")
            params.append(valor[:10])
    onde = " AND ".join(filtros) or "1 = 1"
    registros = _completar(con, linhas(con, f"""SELECT r.*, e.nome AS espaco FROM diario_registros r
        JOIN espacos e ON e.id = r.espaco_id WHERE {onde} ORDER BY r.data DESC, r.id DESC LIMIT ?""",
                                       [*params, limite]))
    itens = [{"tipo_item": "registro", **r} for r in registros]

    if automaticos and not tipos and not objeto_id and not busca:
        f2, p2 = [], []
        if espaco_id is not None:
            f2.append("ev.espaco_id = ?")
            p2.append(espaco_id)
        for valor, op in ((de, ">="), (ate, "<=")):
            if valor:
                f2.append(f"substr(ev.data, 1, 10) {op} ?")
                p2.append(valor[:10])
        onde2 = " AND ".join(f2) or "1 = 1"
        for ev in linhas(con, f"""SELECT ev.*, e.nome AS espaco FROM espaco_eventos ev JOIN espacos e
                ON e.id = ev.espaco_id WHERE {onde2} ORDER BY ev.data DESC, ev.id DESC LIMIT ?""", [*p2, limite]):
            ev["evento"] = ev.pop("tipo")
            ev["rotulo_tipo"] = TIPOS_EVENTO.get(ev["evento"], ev["evento"])
            itens.append({"tipo_item": "evento", **ev})
        compras = orcamento.listar_compras(con, espaco_id=espaco_id) if espaco_id is not None \
            else orcamento.listar_compras(con)
        for c in compras[:limite]:
            if (de and c["data"][:10] < de[:10]) or (ate and c["data"][:10] > ate[:10]):
                continue
            if espaco_id is None and c["espaco_id"] is None:
                continue  # sem espaço definido: só aparece na linha do tempo de um espaço que usa o item
            itens.append({"tipo_item": "compra", **c})
    itens.sort(key=lambda i: (i["data"], i["id"]), reverse=True)
    return itens[:limite]


def resumo_espaco(con: sqlite3.Connection, espaco_id: int) -> dict:
    """Para a Análise e o Painel: últimos acontecimentos e problemas em aberto."""
    recentes = linha_do_tempo(con, espaco_id, limite=6)
    problemas = linhas(con, f"""SELECT tipo, COUNT(*) AS n, MAX(data) AS ultima FROM diario_registros
        WHERE espaco_id = ? AND tipo IN ({', '.join('?' * sum(1 for t in TIPOS.values() if t[1]))})
        AND data >= date('now', '-14 days') GROUP BY tipo""",
                       [espaco_id, *[k for k, (_r, p) in TIPOS.items() if p]])
    for p in problemas:
        p["rotulo"] = TIPOS[p["tipo"]][0]
    return {
        "recentes": recentes,
        "registros": escalar(con, "SELECT COUNT(*) FROM diario_registros WHERE espaco_id = ?", (espaco_id,)) or 0,
        "fotos": escalar(con, "SELECT COUNT(*) FROM diario_fotos f JOIN diario_registros r ON r.id = f.registro_id "
                              "WHERE r.espaco_id = ?", (espaco_id,)) or 0,
        "problemas_14d": problemas,
    }
