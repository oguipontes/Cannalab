"""Simulação — cadastro: espaços, objetos (planta salva inteira), metas e medições."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timedelta

from cannalab.nucleo.banco import escalar, linha, linhas
from cannalab.orcamento import itens as orcamento
from cannalab.simulacao import catalogo
from cannalab.simulacao.referencias import FASES, METAS, METRICAS

CAMPOS_ESPACO = ("nome", "descricao", "largura", "comprimento", "altura", "fase", "fotoperiodo", "inicio_ciclo",
                 "temp_externa", "ur_externa", "co2_externo", "pm25_externo")
CAMPOS_OBJETO = ("tipo", "nome", "x", "y", "rotacao", "largura", "profundidade", "altura", "elevacao", "item_id",
                 "planta_codigo", "planta_genetica", "planta_inicio", "planta_notas")


# ---------------------------------------------------------------------------
# Espaços
# ---------------------------------------------------------------------------
def listar(con: sqlite3.Connection) -> list[dict]:
    return linhas(con, """
        SELECT e.*, COUNT(o.id) AS objetos,
               SUM(CASE WHEN o.tipo LIKE 'vaso%' THEN 1 ELSE 0 END) AS plantas
        FROM espacos e LEFT JOIN espaco_objetos o ON o.espaco_id = e.id
        GROUP BY e.id ORDER BY e.nome COLLATE NOCASE""")


def obter(con: sqlite3.Connection, espaco_id: int) -> dict:
    espaco = linha(con, "SELECT * FROM espacos WHERE id = ?", (espaco_id,))
    if not espaco:
        raise KeyError(espaco_id)
    espaco["objetos"] = objetos(con, espaco_id)
    espaco["metas"] = metas(con, espaco_id)
    return espaco


def objetos(con: sqlite3.Connection, espaco_id: int) -> list[dict]:
    lista = linhas(con, "SELECT * FROM espaco_objetos WHERE espaco_id = ? ORDER BY ordem, rowid", (espaco_id,))
    for o in lista:
        o["parametros"] = json.loads(o["parametros"] or "{}")
    return lista


def _validar_fase(dados: dict) -> None:
    if "fase" in dados and dados["fase"] not in FASES:
        raise ValueError(f"Fase desconhecida: {dados['fase']}")


def criar(con: sqlite3.Connection, dados: dict) -> int:
    _validar_fase(dados)
    campos = {c: dados[c] for c in CAMPOS_ESPACO if dados.get(c) is not None}
    campos.setdefault("nome", "Novo espaço")
    espaco_id = int(con.execute(f"INSERT INTO espacos ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
                                list(campos.values())).lastrowid)
    fase = FASES[campos.get("fase", "vegetativo")]["rotulo"]
    _evento(con, espaco_id, "criado", f"Espaço criado ({fase})")
    return espaco_id


def _evento(con: sqlite3.Connection, espaco_id: int, tipo: str, titulo: str, texto: str | None = None) -> None:
    from cannalab.diario.registros import evento  # import local: o diário também importa a simulação

    evento(con, espaco_id, tipo, titulo, texto)


def editar(con: sqlite3.Connection, espaco_id: int, dados: dict) -> None:
    _validar_fase(dados)
    campos = {c: dados[c] for c in CAMPOS_ESPACO if c in dados}
    fase_antes = escalar(con, "SELECT fase FROM espacos WHERE id = ?", (espaco_id,))
    if campos.get("fase") and fase_antes and campos["fase"] != fase_antes:
        _evento(con, espaco_id, "fase", f"Fase: {FASES[fase_antes]['rotulo']} → {FASES[campos['fase']]['rotulo']}")
    if campos:
        con.execute(f"UPDATE espacos SET {', '.join(f'{c} = ?' for c in campos)}, atualizado_em = CURRENT_TIMESTAMP "
                    "WHERE id = ?", [*campos.values(), espaco_id])


def excluir(con: sqlite3.Connection, espaco_id: int) -> int | None:
    """Vai para a lixeira com objetos, metas, medições, diário e eventos."""
    from cannalab.nucleo import lixeira

    nome = escalar(con, "SELECT nome FROM espacos WHERE id = ?", (espaco_id,))
    return lixeira.mover(con, "espacos", espaco_id, "espaco", nome or "Espaço", "Espaço da Simulação")


def duplicar(con: sqlite3.Connection, espaco_id: int) -> int:
    original = obter(con, espaco_id)
    novo = criar(con, {**original, "nome": f"{original['nome']} (cópia)"})
    # a cópia leva os vasos vazios: as plantas continuam só no espaço original
    sem_planta = {"planta_codigo": None, "planta_genetica": None, "planta_inicio": None, "planta_notas": None}
    salvar_objetos(con, novo, [{**o, **sem_planta, "id": None} for o in original["objetos"]])
    con.execute("INSERT INTO espaco_metas SELECT ?, fase, metrica, minimo, maximo FROM espaco_metas "
                "WHERE espaco_id = ?", (novo, espaco_id))
    return novo


# ---------------------------------------------------------------------------
# Objetos: a interface manda a planta inteira; o que não veio é removido
# ---------------------------------------------------------------------------
def salvar_objetos(con: sqlite3.Connection, espaco_id: int, lista: list[dict]) -> list[dict]:
    if not escalar(con, "SELECT 1 FROM espacos WHERE id = ?", (espaco_id,)):
        raise KeyError(espaco_id)
    ids = []
    for ordem, o in enumerate(lista):
        oid = o.get("id") or uuid.uuid4().hex
        # um id que pertence a outro espaço vira objeto novo (ex.: colado de outro espaço)
        dono = escalar(con, "SELECT espaco_id FROM espaco_objetos WHERE id = ?", (oid,))
        if dono is not None and dono != espaco_id:
            oid = uuid.uuid4().hex
        padrao = catalogo.tipo(o.get("tipo") or "generico")
        campos = {c: o.get(c) for c in CAMPOS_OBJETO}
        campos["tipo"] = o.get("tipo") or "generico"
        for medida in ("largura", "profundidade", "altura"):
            campos[medida] = max(0.01, float(o.get(medida) or padrao[medida]))
        for c in ("x", "y", "rotacao", "elevacao"):
            campos[c] = float(o.get(c) or 0)
        campos["parametros"] = json.dumps(o.get("parametros") or {})
        campos["ordem"] = ordem
        con.execute(
            f"INSERT INTO espaco_objetos (id, espaco_id, {', '.join(campos)}) "
            f"VALUES (?, ?, {', '.join('?' * len(campos))}) "
            f"ON CONFLICT(id) DO UPDATE SET {', '.join(f'{c} = excluded.{c}' for c in campos)}",
            [oid, espaco_id, *campos.values()])
        ids.append(oid)
    marcadores = ", ".join("?" * len(ids))
    con.execute(f"DELETE FROM espaco_objetos WHERE espaco_id = ? AND id NOT IN ({marcadores or 'NULL'})",
                [espaco_id, *ids])
    con.execute("UPDATE espacos SET atualizado_em = CURRENT_TIMESTAMP WHERE id = ?", (espaco_id,))
    from cannalab.inventario.servico import sincronizar_vasos  # import local: o inventário usa a simulação

    sincronizar_vasos(con, espaco_id)
    return objetos(con, espaco_id)


def criar_item_do_objeto(con: sqlite3.Connection, espaco_id: int, objeto_id: str, todos_iguais: bool = True) -> int:
    """Cria no Orçamento um item a partir do objeto e liga a ele (e aos objetos iguais sem item, se pedido)."""
    o = linha(con, "SELECT * FROM espaco_objetos WHERE id = ? AND espaco_id = ?", (objeto_id, espaco_id))
    if not o:
        raise KeyError(objeto_id)
    o["parametros"] = json.loads(o["parametros"] or "{}")
    t = catalogo.tipo(o["tipo"])
    p = catalogo.parametros_efetivos(o)
    horas = p.get("horas_dia", t["horas"] if isinstance(t["horas"], (int, float)) else None)
    item_id = orcamento.salvar_item(con, {
        "item": o["nome"] or t["nome"], "categoria": t["categoria"], "quantidade": 1, "unidade": "un",
        "preco_unitario": p.get("preco", 0), "vida_util_anos": p.get("vida_util"), "potencia_w": p.get("potencia_w"),
        "horas_dia": horas, "fonte": "Preço de referência da Simulação",
        "observacoes": "Criado a partir de um objeto da Simulação",
    })
    if todos_iguais:
        con.execute("UPDATE espaco_objetos SET item_id = ? WHERE espaco_id = ? AND tipo = ? AND item_id IS NULL "
                    "AND COALESCE(nome, '') = COALESCE(?, '')", (item_id, espaco_id, o["tipo"], o["nome"]))
    con.execute("UPDATE espaco_objetos SET item_id = ? WHERE id = ?", (item_id, objeto_id))
    return item_id


def vincular_item(con: sqlite3.Connection, espaco_id: int, objeto_ids: list[str], item_id: int | None) -> int:
    """Liga (ou desliga, com ``None``) vários objetos a um item do Orçamento."""
    if item_id is not None and not escalar(con, "SELECT 1 FROM orcamento_itens WHERE id = ?", (item_id,)):
        raise KeyError(item_id)
    marcadores = ", ".join("?" * len(objeto_ids)) or "NULL"
    return con.execute(f"UPDATE espaco_objetos SET item_id = ? WHERE espaco_id = ? AND id IN ({marcadores})",
                       [item_id, espaco_id, *objeto_ids]).rowcount


# ---------------------------------------------------------------------------
# Metas: referência da fase + o que o usuário escreveu
# ---------------------------------------------------------------------------
def metas(con: sqlite3.Connection, espaco_id: int) -> dict:
    """{fase: {metrica: {minimo, maximo, personalizada}}} já combinando referência e personalizações."""
    resultado = {fase: {m: {"minimo": a, "maximo": b, "personalizada": False} for m, (a, b) in METAS[fase].items()}
                 for fase in FASES}
    for r in linhas(con, "SELECT * FROM espaco_metas WHERE espaco_id = ?", (espaco_id,)):
        if r["fase"] in resultado:
            resultado[r["fase"]][r["metrica"]] = {"minimo": r["minimo"], "maximo": r["maximo"], "personalizada": True}
    return resultado


def salvar_metas(con: sqlite3.Connection, espaco_id: int, fase: str, novas: dict[str, dict | None]) -> None:
    """``{"umidade": {"minimo": 50, "maximo": 60}}``; ``None`` volta à meta de referência."""
    if fase not in FASES:
        raise ValueError(f"Fase desconhecida: {fase}")
    for metrica, faixa in novas.items():
        if metrica not in METRICAS:
            raise ValueError(f"Métrica desconhecida: {metrica}")
        if faixa is None:
            con.execute("DELETE FROM espaco_metas WHERE espaco_id = ? AND fase = ? AND metrica = ?",
                        (espaco_id, fase, metrica))
        else:
            con.execute("INSERT OR REPLACE INTO espaco_metas VALUES (?, ?, ?, ?, ?)",
                        (espaco_id, fase, metrica, faixa.get("minimo"), faixa.get("maximo")))


# ---------------------------------------------------------------------------
# Medições
# ---------------------------------------------------------------------------
def medicoes(con: sqlite3.Connection, espaco_id: int, metrica: str | None = None, desde: str | None = None,
             origem: str | None = None, limite: int = 5000) -> list[dict]:
    """Histórico em ordem de data. Com sensores ligados podem ser milhares: devolve as ``limite`` mais recentes."""
    sql = "SELECT * FROM espaco_medicoes WHERE espaco_id = ?"
    params: list = [espaco_id]
    for coluna, valor, op in (("metrica", metrica, "="), ("data", desde, ">="), ("origem", origem, "=")):
        if valor:
            sql += f" AND {coluna} {op} ?"
            params.append(valor)
    # "ORDER BY data" sem o id: assim o SQLite usa o índice (espaco_id, metrica, data) e não varre a tabela
    return linhas(con, f"SELECT * FROM ({sql} ORDER BY data DESC LIMIT ?) ORDER BY data, id",
                  [*params, limite])


LIMITE_CONTAGEM = 10_000  # acima disso a tela mostra "mais de 10.000" (contar milhões de leituras custa caro)
MUITAS_LEITURAS = 50_000  # acima disso a série é montada intervalo por intervalo


def serie(con: sqlite3.Connection, espaco_id: int, metrica: str, desde: str | None = None,
          pontos: int = 300, canal_id: int | None = None) -> list[dict]:
    """Série para gráfico: médias por intervalo (no máximo ``pontos`` pontos), com mínimo e máximo.

    Com muitas leituras (um ano de sensor são ~500 mil por métrica), cada intervalo vira uma consulta
    curta no índice (espaco_id, metrica, data, valor): bem mais rápido que agrupar tudo de uma vez.
    """
    if canal_id is not None:
        filtro, params, origem = "canal_id = ?", [canal_id], "'sensor'"
    else:
        filtro, params, origem = "espaco_id = ? AND metrica = ?", [espaco_id, metrica], "origem"
    if desde:
        filtro += " AND data >= ?"
        params.append(desde)
    n = escalar(con, f"SELECT COUNT(*) FROM (SELECT 1 FROM espaco_medicoes WHERE {filtro} LIMIT ?)",
                [*params, MUITAS_LEITURAS + 1])
    if n <= pontos:
        return linhas(con, f"SELECT data, valor, valor AS minimo, valor AS maximo, {origem} AS origem "
                           f"FROM espaco_medicoes WHERE {filtro} ORDER BY data", params)
    colunas = (f"strftime('%Y-%m-%dT%H:%M', MIN(data)) AS data, AVG(valor) AS valor, MIN(valor) AS minimo, "
               f"MAX(valor) AS maximo, MAX({origem}) AS origem")
    if n <= MUITAS_LEITURAS:  # até algumas semanas de sensor: agrupar tudo numa consulta só é rápido
        limites = linha(con, f"SELECT MIN(julianday(data)) AS a, MAX(julianday(data)) AS b "
                             f"FROM espaco_medicoes WHERE {filtro}", params)
        passo = max((limites["b"] - limites["a"]) / pontos, 1 / 86400)
        return linhas(con, f"SELECT {colunas} FROM espaco_medicoes WHERE {filtro} "
                           f"GROUP BY CAST((julianday(data) - ?) / ? AS INTEGER) ORDER BY 1",
                      [*params, limites["a"], passo])
    primeira = escalar(con, f"SELECT data FROM espaco_medicoes WHERE {filtro} ORDER BY data LIMIT 1", params)
    ultima = escalar(con, f"SELECT data FROM espaco_medicoes WHERE {filtro} ORDER BY data DESC LIMIT 1", params)
    inicio, fim = datetime.fromisoformat(primeira), datetime.fromisoformat(ultima)
    passo = max((fim - inicio) / pontos, timedelta(seconds=1))
    consulta = f"SELECT {colunas} FROM espaco_medicoes WHERE {filtro} AND data >= ? AND data < ?"
    resultado = []
    for i in range(pontos + 1):
        de = (inicio + passo * i).isoformat(timespec="seconds") if i else "0000"
        ate = (inicio + passo * (i + 1)).isoformat(timespec="seconds") if i < pontos else "9999"
        ponto = linha(con, consulta, [*params, de, ate])
        if ponto and ponto["data"] is not None:
            resultado.append(ponto)
    return resultado


def ultimas_medicoes(con: sqlite3.Connection, espaco_id: int) -> tuple[dict[str, dict], dict[str, int]]:
    """A medição mais recente de cada métrica e quantas existem (até ``LIMITE_CONTAGEM`` + 1).

    Uma busca no índice por métrica: rápido mesmo com milhões de leituras.
    """
    ultimas, contagem = {}, {}
    for metrica in METRICAS:
        ultima = linha(con, "SELECT * FROM espaco_medicoes WHERE espaco_id = ? AND metrica = ? "
                            "ORDER BY data DESC LIMIT 1", (espaco_id, metrica))
        if ultima:
            ultimas[metrica] = ultima
            contagem[metrica] = escalar(con, "SELECT COUNT(*) FROM (SELECT 1 FROM espaco_medicoes "
                                             "WHERE espaco_id = ? AND metrica = ? LIMIT ?)",
                                        (espaco_id, metrica, LIMITE_CONTAGEM + 1))
    return ultimas, contagem


def registrar_medicoes(con: sqlite3.Connection, espaco_id: int, data: str, valores: dict[str, float],
                       observacao: str | None = None) -> int:
    """Várias métricas lidas no mesmo momento (ex.: temperatura e umidade do termo-higrômetro)."""
    n = 0
    for metrica, valor in valores.items():
        if metrica not in METRICAS:
            raise ValueError(f"Métrica desconhecida: {metrica}")
        if valor is None:
            continue
        con.execute("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, observacao, origem) "
                    "VALUES (?, ?, ?, ?, ?, 'manual')", (espaco_id, metrica, float(valor), data, observacao))
        n += 1
    return n


def excluir_medicao(con: sqlite3.Connection, espaco_id: int, medicao_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    m = linha(con, "SELECT * FROM espaco_medicoes WHERE id = ? AND espaco_id = ?", (medicao_id, espaco_id))
    if not m:
        return None
    rotulo = METRICAS.get(m["metrica"], ("", m["metrica"]))[1]
    return lixeira.mover(con, "espaco_medicoes", medicao_id, "medicao", f"{rotulo}: {m['valor']:g}",
                         f"Medição de {m['data'][:16].replace('T', ' ')}")
