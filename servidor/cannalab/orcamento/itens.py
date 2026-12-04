"""Orçamento — cadastro: itens, cenários e premissas, mais importação/exportação CSV.

Os cálculos (CAPEX, OPEX, sensibilidade) ficam em ``calculos.py``.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3

from cannalab.nucleo.banco import escalar, linha, linhas

CATEGORIAS = {
    "estrutura": "Estrutura", "climatizacao": "Climatização", "iluminacao": "Iluminação",
    "irrigacao": "Irrigação", "sensores_automacao": "Sensores e automação",
    "insumos": "Insumos", "mao_de_obra": "Mão de obra", "outros": "Outros",
}
PREMISSAS_PADRAO = {
    "tarifa_kwh": 0.85,              # R$/kWh com impostos (exemplo)
    "tarifa_agua_m3": 12.0,          # R$/m³ água + esgoto (exemplo)
    "agua_l_dia": 16.0,              # irrigação
    "insumos_mensal": 250.0,         # R$/mês
    "manutencao_pct_capex_ano": 3.0, # % do CAPEX por ano
    "mao_de_obra_mensal": 0.0,       # 0 = bolsistas/voluntários
}
ROTULOS_PREMISSAS = {
    "tarifa_kwh": "Tarifa de energia", "fator_energia": "Consumo de energia",
    "fator_precos": "Preços dos itens", "insumos_mensal": "Insumos", "tarifa_agua_m3": "Tarifa de água",
    "agua_l_dia": "Consumo de água", "manutencao_pct_capex_ano": "Manutenção",
    "mao_de_obra_mensal": "Mão de obra",
}
CAMPOS_ITEM = ("item", "categoria", "quantidade", "unidade", "preco_unitario", "data_cotacao", "fonte",
               "vida_util_anos", "potencia_w", "horas_dia", "observacoes")
CAMPOS_CENARIO = ("nome", "descricao", "fator_precos", "fator_energia", "ajuste_tarifa_kwh", "ajuste_tarifa_agua",
                  "ordem")
CAMPOS_COMPRA = ("item_id", "espaco_id", "data", "loja", "quantidade", "preco_unitario", "frete", "observacoes")


# ---------------------------------------------------------------------------
# Padrões, premissas, itens e cenários
# ---------------------------------------------------------------------------
def criar_padroes(con: sqlite3.Connection) -> None:
    """Cenários e premissas iniciais (só num banco novo)."""
    if not escalar(con, "SELECT COUNT(*) FROM orcamento_cenarios"):
        con.executemany(
            "INSERT INTO orcamento_cenarios (nome, descricao, fator_precos, fator_energia, ajuste_tarifa_kwh, ordem) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            [("Conservador", "Preços altos e bandeira tarifária vermelha", 1.15, 1.10, 25, 0),
             ("Base", "Premissas de referência", 1.0, 1.0, 0, 1),
             ("Otimista", "Descontos, tarifa verde e equipamentos eficientes", 0.90, 0.90, -12, 2)],
        )
    con.execute("INSERT OR IGNORE INTO configuracoes VALUES ('premissas_orcamento', ?)",
                (json.dumps(PREMISSAS_PADRAO),))


def premissas(con: sqlite3.Connection) -> dict:
    valor = escalar(con, "SELECT valor FROM configuracoes WHERE chave = 'premissas_orcamento'")
    return {**PREMISSAS_PADRAO, **(json.loads(valor) if valor else {})}


def salvar_premissas(con: sqlite3.Connection, dados: dict) -> dict:
    novas = {**premissas(con), **{k: float(v) for k, v in dados.items() if k in PREMISSAS_PADRAO}}
    con.execute("INSERT OR REPLACE INTO configuracoes VALUES ('premissas_orcamento', ?)", (json.dumps(novas),))
    return novas


def listar_itens(con: sqlite3.Connection) -> list[dict]:
    """Itens com subtotal, consumo e o resumo das compras.

    comprado = quantidade já comprada · gasto = o que foi pago (com frete)
    preco_pago = preço médio pago por unidade (frete incluído), usado nos custos dos espaços
    falta = o que ainda falta comprar, pelo preço cotado
    """
    itens = linhas(con, """
        SELECT i.*, COALESCE(c.comprado, 0) AS comprado, COALESCE(c.gasto, 0) AS gasto, c.compras, c.ultima_compra
        FROM orcamento_itens i LEFT JOIN (
            SELECT item_id, SUM(quantidade) AS comprado, SUM(quantidade * preco_unitario + frete) AS gasto,
                   COUNT(*) AS compras, MAX(data) AS ultima_compra
            FROM orcamento_compras GROUP BY item_id) c ON c.item_id = i.id
        ORDER BY i.categoria, i.item COLLATE NOCASE""")
    for i in itens:
        i["compras"] = i["compras"] or 0
        i["subtotal"] = i["quantidade"] * i["preco_unitario"]
        i["kwh_mes"] = (i["potencia_w"] or 0) * i["quantidade"] * (i["horas_dia"] or 0) * 30 / 1000
        i["preco_pago"] = i["gasto"] / i["comprado"] if i["comprado"] else None
        i["falta"] = max(0.0, i["quantidade"] - i["comprado"]) * i["preco_unitario"]
        i["situacao"] = ("comprado" if i["comprado"] >= i["quantidade"] - 1e-9
                         else "parcial" if i["comprado"] else "a comprar")
    return itens


def por_id(con: sqlite3.Connection) -> dict[int, dict]:
    return {i["id"]: i for i in listar_itens(con)}


def salvar_item(con: sqlite3.Connection, dados: dict, item_id: int | None = None) -> int:
    campos = {c: dados.get(c) for c in CAMPOS_ITEM if c in dados}
    if item_id is None:
        nomes = ", ".join(campos)
        return int(con.execute(f"INSERT INTO orcamento_itens ({nomes}) VALUES ({', '.join('?' * len(campos))})",
                               list(campos.values())).lastrowid)
    con.execute(f"UPDATE orcamento_itens SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                [*campos.values(), item_id])
    return item_id


def duplicar_item(con: sqlite3.Connection, item_id: int) -> int:
    original = linha(con, "SELECT * FROM orcamento_itens WHERE id = ?", (item_id,))
    if not original:
        raise KeyError(item_id)
    original["item"] = f"{original['item']} (cópia)"
    return salvar_item(con, original)


# ---------------------------------------------------------------------------
# Compras
# ---------------------------------------------------------------------------
def listar_compras(con: sqlite3.Connection, item_id: int | None = None, espaco_id: int | None = None) -> list[dict]:
    """Compras (mais recentes primeiro). Filtrar por espaço inclui as compras de itens usados nele."""
    sql = """SELECT c.*, i.item, i.categoria, i.unidade, e.nome AS espaco,
                    c.quantidade * c.preco_unitario + c.frete AS total
             FROM orcamento_compras c JOIN orcamento_itens i ON i.id = c.item_id
             LEFT JOIN espacos e ON e.id = c.espaco_id WHERE 1 = 1"""
    params: list = []
    if item_id is not None:
        sql += " AND c.item_id = ?"
        params.append(item_id)
    if espaco_id is not None:
        sql += """ AND (c.espaco_id = ? OR (c.espaco_id IS NULL AND c.item_id IN (
                    SELECT item_id FROM espaco_objetos WHERE espaco_id = ? AND item_id IS NOT NULL)))"""
        params += [espaco_id, espaco_id]
    return linhas(con, sql + " ORDER BY c.data DESC, c.id DESC", params)


def salvar_compra(con: sqlite3.Connection, dados: dict, compra_id: int | None = None) -> int:
    campos = {c: dados.get(c) for c in CAMPOS_COMPRA if c in dados}
    if compra_id is None:
        if not escalar(con, "SELECT 1 FROM orcamento_itens WHERE id = ?", (campos.get("item_id"),)):
            raise KeyError("item")
        if campos.get("preco_unitario") is None:  # sem preço: usa o cotado
            campos["preco_unitario"] = escalar(con, "SELECT preco_unitario FROM orcamento_itens WHERE id = ?",
                                               (campos["item_id"],))
        return int(con.execute(
            f"INSERT INTO orcamento_compras ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
            list(campos.values())).lastrowid)
    if campos:
        con.execute(f"UPDATE orcamento_compras SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                    [*campos.values(), compra_id])
    return compra_id


def excluir_item(con: sqlite3.Connection, item_id: int) -> int | None:
    """Vai para a lixeira com as compras; os objetos da Simulação ligados a ele voltam a apontar se restaurar."""
    from cannalab.nucleo import lixeira

    nome = escalar(con, "SELECT item FROM orcamento_itens WHERE id = ?", (item_id,))
    return lixeira.mover(con, "orcamento_itens", item_id, "item", nome or "Item", "Item do Orçamento")


def excluir_compra(con: sqlite3.Connection, compra_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    c = linha(con, "SELECT c.*, i.item FROM orcamento_compras c JOIN orcamento_itens i ON i.id = c.item_id "
                   "WHERE c.id = ?", (compra_id,))
    if not c:
        return None
    return lixeira.mover(con, "orcamento_compras", compra_id, "compra", f"Compra de {c['item']}",
                         f"{c['quantidade']:g} un. em {c['data'][:10]}{' · ' + c['loja'] if c['loja'] else ''}")


def listar_cenarios(con: sqlite3.Connection) -> list[dict]:
    return linhas(con, "SELECT * FROM orcamento_cenarios ORDER BY ordem, id")


def salvar_cenario(con: sqlite3.Connection, dados: dict, cenario_id: int | None = None) -> int:
    campos = {c: dados.get(c) for c in CAMPOS_CENARIO if c in dados}
    if cenario_id is None:
        campos.setdefault("ordem", (escalar(con, "SELECT MAX(ordem) FROM orcamento_cenarios") or 0) + 1)
        return int(con.execute(
            f"INSERT INTO orcamento_cenarios ({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
            list(campos.values())).lastrowid)
    con.execute(f"UPDATE orcamento_cenarios SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                [*campos.values(), cenario_id])
    return cenario_id


def excluir_cenario(con: sqlite3.Connection, cenario_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    nome = escalar(con, "SELECT nome FROM orcamento_cenarios WHERE id = ?", (cenario_id,))
    return lixeira.mover(con, "orcamento_cenarios", cenario_id, "cenario", nome or "Cenário", "Cenário do Orçamento")


# ---------------------------------------------------------------------------
# Importação e exportação (planilha CSV)
# ---------------------------------------------------------------------------
def _num(valor):
    try:
        return float(str(valor).replace(",", ".")) if str(valor).strip() else None
    except ValueError:
        return None


def importar_csv(con: sqlite3.Connection, conteudo: bytes) -> int:
    """Importa itens de uma planilha (mesmas colunas do exportar)."""
    leitor = csv.DictReader(io.StringIO(conteudo.decode("utf-8-sig")))
    n = 0
    with con:
        for r in leitor:
            if not (r.get("item") or "").strip():
                continue
            salvar_item(con, {
                "item": r["item"].strip(), "categoria": (r.get("categoria") or "outros").strip(),
                "quantidade": _num(r.get("quantidade")) or 1, "unidade": r.get("unidade") or "un",
                "preco_unitario": _num(r.get("preco_unitario")) or 0, "data_cotacao": r.get("data_cotacao") or None,
                "fonte": r.get("fonte") or None, "vida_util_anos": _num(r.get("vida_util_anos")),
                "potencia_w": _num(r.get("potencia_w")),
                "horas_dia": _num(r.get("horas_dia") or r.get("horas_dia_estimadas")),
                "observacoes": r.get("observacoes") or None,
            })
            n += 1
    return n


def exportar_csv(con: sqlite3.Connection) -> str:
    saida = io.StringIO()
    escritor = csv.DictWriter(saida, fieldnames=CAMPOS_ITEM, extrasaction="ignore")
    escritor.writeheader()
    escritor.writerows(listar_itens(con))
    return saida.getvalue()
