"""Inventário de plantas e material colhido.

- **Plantas**: código automático (P-001; clones P-001.1), fase própria, espaço e vaso.
  Cada planta viva ocupa um vaso da planta 2D da Simulação. Preencher a planta de um
  vaso na Simulação também cadastra a planta aqui (e vice-versa).
- **Lotes**: o que foi colhido junto. Fresco (na colheita) -> Secando -> Seco (ao pesar o
  seco). Rendimento = seco / fresco; também por planta e por m².
- **Movimentos**: tudo que entra e sai (plantio, clone, transferência, mudança de fase,
  colheita, secagem, descarte, amostra), que também aparece na linha do tempo do Diário.
"""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from datetime import date

from cannalab.nucleo.banco import escalar, linha, linhas
from cannalab.simulacao import catalogo
from cannalab.simulacao.referencias import FASES

FASES_PLANTA = {
    "germinacao": "Germinação",
    "muda": "Muda",
    "vegetativo": "Vegetativo",
    "floracao": "Floração",
    "mae": "Planta-mãe",
}
ORIGENS = {"semente": "Semente", "clone": "Clone", "muda": "Muda comprada"}
VASO_PADRAO = "vaso_20"
CAMPOS_PLANTA = ("codigo", "genetica", "fase", "inicio", "notas", "origem")


class ErroInventario(ValueError):
    pass


def _hoje() -> str:
    return date.today().isoformat()


def _fase_valida(fase: str) -> str:
    if fase not in FASES_PLANTA:
        raise ErroInventario(f"Fase desconhecida: {fase}")
    return fase


def _fase_do_espaco(con: sqlite3.Connection, espaco_id: int | None) -> str:
    fase = escalar(con, "SELECT fase FROM espacos WHERE id = ?", (espaco_id,)) if espaco_id else None
    return fase if fase in FASES_PLANTA else "vegetativo"


def _nome_espaco(con: sqlite3.Connection, espaco_id: int | None) -> str:
    return (escalar(con, "SELECT nome FROM espacos WHERE id = ?", (espaco_id,)) if espaco_id else None) or "sem espaço"


def _espaco_ou_erro(con: sqlite3.Connection, espaco_id: int) -> None:
    if not escalar(con, "SELECT 1 FROM espacos WHERE id = ?", (espaco_id,)):
        raise ErroInventario("Espaço não encontrado")


def _movimento(con: sqlite3.Connection, tipo: str, *, data: str | None = None, planta_id: int | None = None,
               lote_id: int | None = None, espaco_id: int | None = None, espaco_destino: int | None = None,
               quantidade: float | None = None, material: str | None = None, detalhe: str | None = None,
               notas: str | None = None, evento: str | None = None) -> int:
    data = data or _hoje()
    mid = int(con.execute(
        """INSERT INTO inventario_movimentos (data, tipo, planta_id, lote_id, espaco_id, espaco_destino, quantidade,
           material, detalhe, notas) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (data, tipo, planta_id, lote_id, espaco_id, espaco_destino, quantidade, material, detalhe, notas)).lastrowid)
    if evento and espaco_id:  # também na linha do tempo do Diário
        from cannalab.diario.registros import evento as registrar_evento

        registrar_evento(con, espaco_id, "inventario", evento, notas, data=data)
    return mid


def _g(valor: float | None) -> str:
    return f"{valor:,.0f} g".replace(",", ".") if valor is not None else "?"


# ---------------------------------------------------------------------------
# Códigos
# ---------------------------------------------------------------------------
def proximo_codigo(con: sqlite3.Connection, prefixo: str = "P") -> str:
    tabela = "plantas" if prefixo == "P" else "lotes"
    maior = 0
    for (codigo,) in con.execute(f"SELECT codigo FROM {tabela} WHERE codigo LIKE ?", (f"{prefixo}-%",)):
        achado = re.fullmatch(rf"{prefixo}-(\d+)", codigo)
        if achado:
            maior = max(maior, int(achado.group(1)))
    return f"{prefixo}-{maior + 1:03d}"


def _codigo_clone(con: sqlite3.Connection, mae_codigo: str) -> str:
    n = 1
    while escalar(con, "SELECT 1 FROM plantas WHERE codigo = ?", (f"{mae_codigo}.{n}",)):
        n += 1
    return f"{mae_codigo}.{n}"


def _codigo_livre(con: sqlite3.Connection, codigo: str | None, ignorar_id: int | None = None) -> str:
    codigo = (codigo or "").strip()
    if not codigo:
        return proximo_codigo(con)
    dono = escalar(con, "SELECT id FROM plantas WHERE codigo = ?", (codigo,))
    if dono is not None and dono != ignorar_id:
        raise ErroInventario(f"Já existe uma planta com o código {codigo}")
    return codigo


# ---------------------------------------------------------------------------
# Vasos da planta 2D
# ---------------------------------------------------------------------------
def _e_vaso(tipo: str) -> bool:
    return bool(catalogo.tipo(tipo).get("planta"))


def _caixa(o: dict) -> tuple[float, float, float, float]:
    w, d = o["largura"], o["profundidade"]
    if round(o.get("rotacao") or 0) % 180 == 90:
        w, d = d, w
    return o["x"] - w / 2, o["y"] - d / 2, o["x"] + w / 2, o["y"] + d / 2


def _sobrepoe(a: tuple, b: tuple, folga: float = 0.03) -> bool:
    return a[0] < b[2] + folga and b[0] < a[2] + folga and a[1] < b[3] + folga and b[1] < a[3] + folga


def lugar_livre(con: sqlite3.Connection, espaco_id: int, largura: float, profundidade: float) -> tuple[float, float]:
    """Um ponto onde cabe um vaso sem encostar em nada: primeiro dentro das estufas/bancadas, depois no piso."""
    e = linha(con, "SELECT largura, comprimento FROM espacos WHERE id = ?", (espaco_id,))
    objetos = linhas(con, "SELECT tipo, x, y, rotacao, largura, profundidade FROM espaco_objetos WHERE espaco_id = ?",
                     (espaco_id,))
    superficies = [o for o in objetos if catalogo.tipo(o["tipo"]).get("superficie")]
    obstaculos = [_caixa(o) for o in objetos if o not in superficies]
    areas = [_caixa(s) for s in superficies] + [(0.0, 0.0, e["largura"], e["comprimento"])]
    passo = 0.05
    for x0, y0, x1, y1 in areas:
        y = y0 + profundidade / 2 + 0.02
        while y + profundidade / 2 <= y1 + 1e-9:
            x = x0 + largura / 2 + 0.02
            while x + largura / 2 <= x1 + 1e-9:
                caixa = (x - largura / 2, y - profundidade / 2, x + largura / 2, y + profundidade / 2)
                if not any(_sobrepoe(caixa, ob) for ob in obstaculos):
                    return round(x, 3), round(y, 3)
                x += passo
            y += passo
    return round(e["largura"] / 2, 3), round(e["comprimento"] / 2, 3)  # sem espaço: no meio (você arruma)


def _tipo_de_vaso(con: sqlite3.Connection, espaco_id: int) -> str:
    """O vaso mais usado no espaço (ou o de 20 L)."""
    contagem: dict[str, int] = {}
    for (tipo,) in con.execute("SELECT tipo FROM espaco_objetos WHERE espaco_id = ?", (espaco_id,)):
        if _e_vaso(tipo):
            contagem[tipo] = contagem.get(tipo, 0) + 1
    return max(contagem, key=contagem.get) if contagem else VASO_PADRAO


def _criar_vaso(con: sqlite3.Connection, espaco_id: int, tipo: str | None = None, modelo: dict | None = None) -> str:
    tipo = (modelo or {}).get("tipo") or tipo or _tipo_de_vaso(con, espaco_id)
    padrao = catalogo.tipo(tipo)
    largura = (modelo or {}).get("largura") or padrao["largura"]
    profundidade = (modelo or {}).get("profundidade") or padrao["profundidade"]
    x, y = lugar_livre(con, espaco_id, largura, profundidade)
    oid = uuid.uuid4().hex
    ordem = (escalar(con, "SELECT MAX(ordem) FROM espaco_objetos WHERE espaco_id = ?", (espaco_id,)) or 0) + 1
    con.execute(
        """INSERT INTO espaco_objetos (id, espaco_id, tipo, nome, x, y, rotacao, largura, profundidade, altura,
           elevacao, parametros, item_id, ordem) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)""",
        (oid, espaco_id, tipo, (modelo or {}).get("nome"), x, y, largura, profundidade,
         (modelo or {}).get("altura") or padrao["altura"], (modelo or {}).get("elevacao") or 0,
         json.dumps((modelo or {}).get("parametros") or {}), (modelo or {}).get("item_id"), ordem))
    return oid


def _vaso_livre(con: sqlite3.Connection, espaco_id: int, usados: set[str]) -> str | None:
    """Um vaso do espaço sem planta viva."""
    for o in linhas(con, """SELECT o.id, o.tipo FROM espaco_objetos o WHERE o.espaco_id = ?
                            AND NOT EXISTS (SELECT 1 FROM plantas p WHERE p.objeto_id = o.id AND p.estado = 'viva')
                            ORDER BY o.ordem, o.rowid""", (espaco_id,)):
        if _e_vaso(o["tipo"]) and o["id"] not in usados:
            return o["id"]
    return None


def _espelhar_no_vaso(con: sqlite3.Connection, planta_id: int) -> None:
    """O painel do vaso na Simulação mostra o código, a genética e o início da planta."""
    p = linha(con, "SELECT codigo, genetica, inicio, notas, objeto_id FROM plantas WHERE id = ?", (planta_id,))
    if p and p["objeto_id"]:
        con.execute("""UPDATE espaco_objetos SET planta_codigo = ?, planta_genetica = ?, planta_inicio = ?,
                       planta_notas = ? WHERE id = ?""",
                    (p["codigo"], p["genetica"], p["inicio"], p["notas"], p["objeto_id"]))


def _esvaziar_vaso(con: sqlite3.Connection, objeto_id: str | None) -> None:
    if objeto_id:
        con.execute("""UPDATE espaco_objetos SET planta_codigo = NULL, planta_genetica = NULL, planta_inicio = NULL,
                       planta_notas = NULL WHERE id = ?""", (objeto_id,))


def sincronizar_vasos(con: sqlite3.Connection, espaco_id: int) -> None:
    """Depois de salvar a planta 2D: vaso com dados de planta = planta no inventário.

    - vaso já ligado a uma planta viva: os dados editados no vaso passam para a planta;
    - vaso novo com código, genética ou início preenchidos: cadastra a planta (plantio).
    Um vaso apagado da planta 2D não apaga a planta: ela fica "sem vaso" no inventário.
    """
    vasos = linhas(con, """SELECT id, tipo, planta_codigo, planta_genetica, planta_inicio, planta_notas
                           FROM espaco_objetos WHERE espaco_id = ?""", (espaco_id,))
    for v in vasos:
        if not _e_vaso(v["tipo"]):
            continue
        p = linha(con, "SELECT * FROM plantas WHERE objeto_id = ? AND estado = 'viva'", (v["id"],))
        if p:
            novos = {"genetica": v["planta_genetica"], "inicio": v["planta_inicio"], "notas": v["planta_notas"]}
            codigo = (v["planta_codigo"] or "").strip()
            if codigo and codigo != p["codigo"] and not escalar(con, "SELECT 1 FROM plantas WHERE codigo = ?",
                                                                 (codigo,)):
                novos["codigo"] = codigo
            mudou = {k: val for k, val in novos.items() if val != p[k] and (val is not None or k == "notas")}
            if mudou or p["espaco_id"] != espaco_id:
                mudou["espaco_id"] = espaco_id
                con.execute(f"UPDATE plantas SET {', '.join(f'{k} = ?' for k in mudou)} WHERE id = ?",
                            [*mudou.values(), p["id"]])
            _espelhar_no_vaso(con, p["id"])
        elif v["planta_codigo"] or v["planta_genetica"] or v["planta_inicio"]:
            codigo = (v["planta_codigo"] or "").strip()
            if codigo and escalar(con, "SELECT 1 FROM plantas WHERE codigo = ? AND estado != 'viva'", (codigo,)):
                _esvaziar_vaso(con, v["id"])  # cópia antiga (ex.: desfazer na Simulação) de uma planta que já saiu
                continue
            if not codigo or escalar(con, "SELECT 1 FROM plantas WHERE codigo = ?", (codigo,)):
                codigo = proximo_codigo(con)
            planta_id = int(con.execute(
                """INSERT INTO plantas (codigo, genetica, fase, espaco_id, objeto_id, inicio, notas)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (codigo, v["planta_genetica"], _fase_do_espaco(con, espaco_id), espaco_id, v["id"],
                 v["planta_inicio"] or _hoje(), v["planta_notas"])).lastrowid)
            _movimento(con, "plantio", data=v["planta_inicio"] or _hoje(), planta_id=planta_id, espaco_id=espaco_id,
                       detalhe="pela planta 2D")
            _espelhar_no_vaso(con, planta_id)


# ---------------------------------------------------------------------------
# Plantas
# ---------------------------------------------------------------------------
def obter_planta(con: sqlite3.Connection, planta_id: int) -> dict:
    p = linha(con, """SELECT p.*, e.nome AS espaco, m.codigo AS mae_codigo FROM plantas p
                      LEFT JOIN espacos e ON e.id = p.espaco_id LEFT JOIN plantas m ON m.id = p.mae_id
                      WHERE p.id = ?""", (planta_id,))
    if not p:
        raise KeyError(planta_id)
    p["dias"] = (date.today() - date.fromisoformat(p["inicio"][:10])).days if p["inicio"] else None
    return p


def listar_plantas(con: sqlite3.Connection, estado: str | None = "viva", espaco_id: int | None = None) -> list[dict]:
    onde, params = [], []
    if estado:
        onde.append("p.estado = ?")
        params.append(estado)
    if espaco_id is not None:
        onde.append("p.espaco_id = ?")
        params.append(espaco_id)
    lista = linhas(con, f"""SELECT p.*, e.nome AS espaco, m.codigo AS mae_codigo,
                                   (SELECT lp.lote_id FROM lote_plantas lp WHERE lp.planta_id = p.id LIMIT 1) AS lote_id
                            FROM plantas p LEFT JOIN espacos e ON e.id = p.espaco_id
                            LEFT JOIN plantas m ON m.id = p.mae_id
                            {'WHERE ' + ' AND '.join(onde) if onde else ''}
                            ORDER BY p.estado = 'viva' DESC, p.codigo COLLATE NOCASE""", params)
    hoje = date.today()
    for p in lista:
        p["dias"] = (hoje - date.fromisoformat(p["inicio"][:10])).days if p["inicio"] else None
    return lista


def plantar(con: sqlite3.Connection, espaco_id: int, quantidade: int = 1, *, genetica: str | None = None,
            origem: str = "semente", fase: str | None = None, data: str | None = None, codigo: str | None = None,
            notas: str | None = None, mae_id: int | None = None) -> list[int]:
    """Cadastra plantas novas: ocupam os vasos vazios do espaço e, se faltar vaso, ganham um vaso novo."""
    _espaco_ou_erro(con, espaco_id)
    if origem not in ORIGENS:
        raise ErroInventario(f"Origem desconhecida: {origem}")
    if not 1 <= quantidade <= 200:
        raise ErroInventario("Quantidade deve ser de 1 a 200")
    if codigo and quantidade > 1:
        raise ErroInventario("Código próprio só vale para uma planta por vez")
    fase = _fase_valida(fase) if fase else _fase_do_espaco(con, espaco_id)
    data = data or _hoje()
    mae = linha(con, "SELECT id, codigo FROM plantas WHERE id = ?", (mae_id,)) if mae_id else None
    ids, usados = [], set()
    for _ in range(quantidade):
        objeto = _vaso_livre(con, espaco_id, usados) or _criar_vaso(con, espaco_id)
        usados.add(objeto)
        cod = _codigo_clone(con, mae["codigo"]) if mae else _codigo_livre(con, codigo)
        pid = int(con.execute(
            """INSERT INTO plantas (codigo, genetica, origem, mae_id, fase, espaco_id, objeto_id, inicio, notas)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (cod, genetica, origem, mae["id"] if mae else None, fase, espaco_id, objeto, data, notas)).lastrowid)
        _espelhar_no_vaso(con, pid)
        ids.append(pid)
    nomes = ", ".join(escalar(con, "SELECT codigo FROM plantas WHERE id = ?", (i,)) for i in ids[:6])
    if len(ids) > 6:
        nomes += "…"
    tipo = "clone" if mae else "plantio"
    for pid in ids:
        _movimento(con, tipo, data=data, planta_id=pid, espaco_id=espaco_id,
                   detalhe=f"de {mae['codigo']}" if mae else ORIGENS[origem])
    titulo = (f"{len(ids)} clone(s) de {mae['codigo']}: {nomes}" if mae
              else f"Plantio: {len(ids)} planta(s) ({nomes})" + (f" · {genetica}" if genetica else ""))
    from cannalab.diario.registros import evento

    evento(con, espaco_id, "inventario", titulo, notas, data=data)
    return ids


def clonar(con: sqlite3.Connection, mae_id: int, quantidade: int = 1, *, espaco_id: int | None = None,
           data: str | None = None, fase: str = "muda") -> list[int]:
    mae = linha(con, "SELECT * FROM plantas WHERE id = ?", (mae_id,))
    if not mae:
        raise KeyError(mae_id)
    if mae["estado"] != "viva":
        raise ErroInventario("Só dá para tirar clones de uma planta viva")
    destino = espaco_id or mae["espaco_id"]
    if not destino:
        raise ErroInventario("Escolha o espaço onde os clones vão ficar")
    return plantar(con, destino, quantidade, genetica=mae["genetica"], origem="clone", fase=fase, data=data,
                   mae_id=mae_id)


def editar_planta(con: sqlite3.Connection, planta_id: int, dados: dict) -> dict:
    p = obter_planta(con, planta_id)
    campos = {c: dados[c] for c in CAMPOS_PLANTA if c in dados}
    if "codigo" in campos:
        campos["codigo"] = _codigo_livre(con, campos["codigo"], planta_id)
    if "fase" in campos:
        _fase_valida(campos["fase"])
    if "origem" in campos and campos["origem"] not in ORIGENS:
        raise ErroInventario(f"Origem desconhecida: {campos['origem']}")
    if campos:
        con.execute(f"UPDATE plantas SET {', '.join(f'{c} = ?' for c in campos)} WHERE id = ?",
                    [*campos.values(), planta_id])
    if "fase" in campos and campos["fase"] != p["fase"]:
        _movimento(con, "fase", data=dados.get("data"), planta_id=planta_id, espaco_id=p["espaco_id"],
                   detalhe=campos["fase"],
                   evento=f"{p['codigo']}: {FASES_PLANTA.get(p['fase'], p['fase'])} → {FASES_PLANTA[campos['fase']]}")
    _espelhar_no_vaso(con, planta_id)
    return obter_planta(con, planta_id)


def mudar_fase_do_espaco(con: sqlite3.Connection, espaco_id: int, fase: str, data: str | None = None) -> int:
    """Leva todas as plantas vivas do espaço para a fase (quando você muda a fase do ambiente)."""
    _fase_valida(fase)
    vivas = linhas(con, "SELECT id, fase FROM plantas WHERE espaco_id = ? AND estado = 'viva' AND fase != ?",
                   (espaco_id, fase))
    for p in vivas:
        con.execute("UPDATE plantas SET fase = ? WHERE id = ?", (fase, p["id"]))
        _movimento(con, "fase", data=data, planta_id=p["id"], espaco_id=espaco_id, detalhe=fase)
    if vivas:
        from cannalab.diario.registros import evento

        evento(con, espaco_id, "inventario", f"{len(vivas)} planta(s) passaram para {FASES_PLANTA[fase]}",
               data=data or _hoje())
    return len(vivas)


def transferir(con: sqlite3.Connection, planta_id: int, espaco_id: int, data: str | None = None) -> dict:
    """A planta muda de espaço levando o vaso (que aparece num lugar livre da planta 2D do novo espaço)."""
    p = obter_planta(con, planta_id)
    if p["estado"] != "viva":
        raise ErroInventario("Só plantas vivas podem ser transferidas")
    _espaco_ou_erro(con, espaco_id)
    if p["espaco_id"] == espaco_id:
        raise ErroInventario("A planta já está neste espaço")
    modelo = linha(con, "SELECT * FROM espaco_objetos WHERE id = ?", (p["objeto_id"],)) if p["objeto_id"] else None
    if modelo:
        modelo["parametros"] = json.loads(modelo["parametros"] or "{}")
        con.execute("DELETE FROM espaco_objetos WHERE id = ?", (modelo["id"],))
    novo = _vaso_livre(con, espaco_id, set()) if not modelo else None
    objeto = novo or _criar_vaso(con, espaco_id, modelo=modelo)
    con.execute("UPDATE plantas SET espaco_id = ?, objeto_id = ? WHERE id = ?", (espaco_id, objeto, planta_id))
    _espelhar_no_vaso(con, planta_id)
    origem = _nome_espaco(con, p["espaco_id"])
    destino = _nome_espaco(con, espaco_id)
    _movimento(con, "transferencia", data=data, planta_id=planta_id, espaco_id=p["espaco_id"],
               espaco_destino=espaco_id, evento=f"{p['codigo']} foi para {destino}")
    from cannalab.diario.registros import evento

    evento(con, espaco_id, "inventario", f"{p['codigo']} chegou de {origem}", data=data or _hoje())
    return obter_planta(con, planta_id)


def descartar_planta(con: sqlite3.Connection, planta_id: int, motivo: str, data: str | None = None,
                     notas: str | None = None) -> dict:
    p = obter_planta(con, planta_id)
    if p["estado"] != "viva":
        raise ErroInventario("Esta planta já saiu do inventário")
    motivo = (motivo or "").strip()
    if not motivo:
        raise ErroInventario("Informe o motivo do descarte")
    data = data or _hoje()
    con.execute("UPDATE plantas SET estado = 'descartada', fim = ?, objeto_id = NULL WHERE id = ?", (data, planta_id))
    _esvaziar_vaso(con, p["objeto_id"])
    _movimento(con, "descarte", data=data, planta_id=planta_id, espaco_id=p["espaco_id"], detalhe=motivo,
               notas=notas, evento=f"Descarte de {p['codigo']} ({motivo})")
    return obter_planta(con, planta_id)


# ---------------------------------------------------------------------------
# Colheita e lotes
# ---------------------------------------------------------------------------
def colher(con: sqlite3.Connection, planta_ids: list[int], peso_fresco: float, *, data: str | None = None,
           notas: str | None = None) -> int:
    """Colhe plantas vivas (do mesmo espaço) num lote novo, com o peso fresco total."""
    if not planta_ids:
        raise ErroInventario("Escolha as plantas colhidas")
    if peso_fresco is None or peso_fresco <= 0:
        raise ErroInventario("Informe o peso fresco (em gramas)")
    plantas = [obter_planta(con, i) for i in dict.fromkeys(planta_ids)]
    if any(p["estado"] != "viva" for p in plantas):
        raise ErroInventario("Só plantas vivas podem ser colhidas")
    espacos = {p["espaco_id"] for p in plantas}
    if len(espacos) > 1:
        raise ErroInventario("Colha um espaço por vez (cada lote é de um espaço)")
    espaco_id = espacos.pop()
    data = data or _hoje()
    codigo = proximo_codigo(con, "L")
    lote_id = int(con.execute(
        "INSERT INTO lotes (codigo, espaco_id, colhido_em, peso_fresco, notas) VALUES (?, ?, ?, ?, ?)",
        (codigo, espaco_id, data, peso_fresco, notas)).lastrowid)
    for p in plantas:
        con.execute("INSERT INTO lote_plantas (lote_id, planta_id) VALUES (?, ?)", (lote_id, p["id"]))
        con.execute("UPDATE plantas SET estado = 'colhida', fim = ?, objeto_id = NULL WHERE id = ?", (data, p["id"]))
        _esvaziar_vaso(con, p["objeto_id"])
    nomes = ", ".join(p["codigo"] for p in plantas[:6]) + ("…" if len(plantas) > 6 else "")
    _movimento(con, "colheita", data=data, lote_id=lote_id, espaco_id=espaco_id, quantidade=peso_fresco,
               material="fresco", detalhe=nomes, notas=notas,
               evento=f"Colheita {codigo}: {len(plantas)} planta(s), {_g(peso_fresco)} fresco")
    return lote_id


def _saidas(con: sqlite3.Connection, lote_id: int, material: str) -> float:
    return escalar(con, """SELECT COALESCE(SUM(quantidade), 0) FROM inventario_movimentos
                           WHERE lote_id = ? AND tipo IN ('descarte', 'amostra') AND material = ?""",
                   (lote_id, material)) or 0.0


def _completar_lote(con: sqlite3.Connection, lote: dict) -> dict:
    lote["plantas"] = [r["codigo"] for r in linhas(con, """SELECT p.codigo FROM lote_plantas lp
                                                         JOIN plantas p ON p.id = lp.planta_id
                                                         WHERE lp.lote_id = ? ORDER BY p.codigo""", (lote["id"],))]
    seco = lote["peso_seco"] is not None
    lote["etapa"] = "seco" if seco else "secando"
    material = "seco" if seco else "fresco"
    base = lote["peso_seco"] if seco else lote["peso_fresco"]
    lote["saldo"] = round(max(base - _saidas(con, lote["id"], material), 0), 2)
    lote["material"] = material
    lote["rendimento"] = round(lote["peso_seco"] / lote["peso_fresco"] * 100, 1) \
        if seco and lote["peso_fresco"] else None
    n = len(lote["plantas"])
    lote["seco_por_planta"] = round(lote["peso_seco"] / n, 1) if seco and n else None
    area = (lote.get("largura") or 0) * (lote.get("comprimento") or 0)
    lote["seco_por_m2"] = round(lote["peso_seco"] / area, 1) if seco and area else None
    lote.pop("largura", None)
    lote.pop("comprimento", None)
    return lote


def obter_lote(con: sqlite3.Connection, lote_id: int) -> dict:
    lote = linha(con, """SELECT l.*, e.nome AS espaco, e.largura, e.comprimento FROM lotes l
                         LEFT JOIN espacos e ON e.id = l.espaco_id WHERE l.id = ?""", (lote_id,))
    if not lote:
        raise KeyError(lote_id)
    return _completar_lote(con, lote)


def listar_lotes(con: sqlite3.Connection) -> list[dict]:
    return [_completar_lote(con, lote) for lote in linhas(
        con, """SELECT l.*, e.nome AS espaco, e.largura, e.comprimento FROM lotes l
                LEFT JOIN espacos e ON e.id = l.espaco_id ORDER BY l.colhido_em DESC, l.id DESC""")]


def registrar_secagem(con: sqlite3.Connection, lote_id: int, peso_seco: float, data: str | None = None,
                      notas: str | None = None) -> dict:
    lote = obter_lote(con, lote_id)
    if lote["peso_seco"] is not None:
        raise ErroInventario("A secagem deste lote já foi registrada")
    if peso_seco is None or peso_seco <= 0:
        raise ErroInventario("Informe o peso seco (em gramas)")
    disponivel = lote["saldo"]
    if peso_seco > disponivel:
        raise ErroInventario(f"O peso seco não pode passar do fresco disponível ({_g(disponivel)})")
    data = data or _hoje()
    if data < lote["colhido_em"][:10]:
        raise ErroInventario("A secagem não pode terminar antes da colheita")
    con.execute("UPDATE lotes SET peso_seco = ?, seco_em = ? WHERE id = ?", (peso_seco, data, lote_id))
    rendimento = round(peso_seco / lote["peso_fresco"] * 100)
    _movimento(con, "secagem", data=data, lote_id=lote_id, espaco_id=lote["espaco_id"], quantidade=peso_seco,
               material="seco", notas=notas,
               evento=f"Secagem {lote['codigo']}: {_g(peso_seco)} seco ({rendimento}% do fresco)")
    return obter_lote(con, lote_id)


def saida_do_lote(con: sqlite3.Connection, lote_id: int, tipo: str, quantidade: float, *, detalhe: str,
                  data: str | None = None, notas: str | None = None) -> dict:
    """Descarte (com motivo) ou amostra para análise (com destino), em gramas do material atual."""
    if tipo not in ("descarte", "amostra"):
        raise ErroInventario("Saída deve ser descarte ou amostra")
    lote = obter_lote(con, lote_id)
    if quantidade is None or quantidade <= 0:
        raise ErroInventario("Informe a quantidade (em gramas)")
    if quantidade > lote["saldo"] + 1e-9:
        raise ErroInventario(f"O lote só tem {_g(lote['saldo'])} {lote['material']}")
    detalhe = (detalhe or "").strip()
    if not detalhe:
        raise ErroInventario("Informe o motivo do descarte" if tipo == "descarte" else "Informe o destino da amostra")
    data = data or _hoje()
    inicio = lote["seco_em"] if lote["material"] == "seco" else lote["colhido_em"]
    if data < inicio[:10]:
        etapa = "a secagem" if lote["material"] == "seco" else "a colheita"
        raise ErroInventario(f"A data não pode ser antes de {etapa} ({inicio[:10]})")
    rotulo = "Descarte" if tipo == "descarte" else "Amostra"
    _movimento(con, tipo, data=data, lote_id=lote_id, espaco_id=lote["espaco_id"], quantidade=quantidade,
               material=lote["material"], detalhe=detalhe, notas=notas,
               evento=f"{rotulo} de {lote['codigo']}: {_g(quantidade)} {lote['material']} ({detalhe})")
    return obter_lote(con, lote_id)


def desfazer_saida(con: sqlite3.Connection, movimento_id: int) -> None:
    """Apaga uma saída de lote digitada errado (descarte ou amostra)."""
    m = linha(con, "SELECT tipo, lote_id FROM inventario_movimentos WHERE id = ?", (movimento_id,))
    if not m:
        raise KeyError(movimento_id)
    if m["tipo"] not in ("descarte", "amostra") or not m["lote_id"]:
        raise ErroInventario("Só saídas de lote (descarte ou amostra) podem ser desfeitas")
    con.execute("DELETE FROM inventario_movimentos WHERE id = ?", (movimento_id,))


# ---------------------------------------------------------------------------
# Visão geral
# ---------------------------------------------------------------------------
def movimentos(con: sqlite3.Connection, *, planta_id: int | None = None, lote_id: int | None = None,
               limite: int = 200) -> list[dict]:
    onde, params = [], []
    if planta_id is not None:
        onde.append("m.planta_id = ?")
        params.append(planta_id)
    if lote_id is not None:
        onde.append("m.lote_id = ?")
        params.append(lote_id)
    return linhas(con, f"""SELECT m.*, p.codigo AS planta, l.codigo AS lote, e.nome AS espaco, d.nome AS destino
                           FROM inventario_movimentos m
                           LEFT JOIN plantas p ON p.id = m.planta_id LEFT JOIN lotes l ON l.id = m.lote_id
                           LEFT JOIN espacos e ON e.id = m.espaco_id LEFT JOIN espacos d ON d.id = m.espaco_destino
                           {'WHERE ' + ' AND '.join(onde) if onde else ''}
                           ORDER BY m.data DESC, m.id DESC LIMIT ?""", [*params, limite])


def resumo(con: sqlite3.Connection) -> dict:
    """O que existe agora, por espaço: plantas vivas por fase e material em cada etapa."""
    espacos = linhas(con, "SELECT id, nome, fase, largura, comprimento FROM espacos ORDER BY nome COLLATE NOCASE")
    por_espaco = {e["id"]: {"espaco_id": e["id"], "nome": e["nome"], "fase_ambiente": e["fase"],
                            "area": round(e["largura"] * e["comprimento"], 2), "plantas": 0,
                            "por_fase": {}, "fresco": 0.0, "seco": 0.0, "lotes": 0, "sem_vaso": 0}
                  for e in espacos}
    sem_espaco = {"espaco_id": None, "nome": "Sem espaço", "fase_ambiente": None, "area": 0, "plantas": 0,
                  "por_fase": {}, "fresco": 0.0, "seco": 0.0, "lotes": 0, "sem_vaso": 0}
    for r in con.execute("""SELECT espaco_id, fase, COUNT(*) AS n, SUM(objeto_id IS NULL) AS sem_vaso FROM plantas
                            WHERE estado = 'viva' GROUP BY espaco_id, fase"""):
        alvo = por_espaco.get(r["espaco_id"], sem_espaco)
        alvo["plantas"] += r["n"]
        alvo["sem_vaso"] += r["sem_vaso"] or 0
        alvo["por_fase"][r["fase"]] = r["n"]
    lotes = listar_lotes(con)
    for lote in lotes:
        if lote["saldo"] <= 0:
            continue
        alvo = por_espaco.get(lote["espaco_id"], sem_espaco)
        alvo["lotes"] += 1
        alvo["fresco" if lote["material"] == "fresco" else "seco"] += lote["saldo"]
    linhas_espaco = [e for e in por_espaco.values()]
    if sem_espaco["plantas"] or sem_espaco["lotes"]:
        linhas_espaco.append(sem_espaco)
    for e in linhas_espaco:
        e["fresco"], e["seco"] = round(e["fresco"], 1), round(e["seco"], 1)
    totais = {
        "plantas": sum(e["plantas"] for e in linhas_espaco),
        "por_fase": {f: sum(e["por_fase"].get(f, 0) for e in linhas_espaco) for f in FASES_PLANTA},
        "secando": round(sum(e["fresco"] for e in linhas_espaco), 1),
        "seco": round(sum(e["seco"] for e in linhas_espaco), 1),
        "lotes_ativos": sum(1 for lote in lotes if lote["saldo"] > 0),
        "colhidas": escalar(con, "SELECT COUNT(*) FROM plantas WHERE estado = 'colhida'") or 0,
        "descartadas": escalar(con, "SELECT COUNT(*) FROM plantas WHERE estado = 'descartada'") or 0,
    }
    return {"espacos": linhas_espaco, "totais": totais, "fases": FASES_PLANTA, "origens": ORIGENS,
            "fases_ambiente": {k: v["rotulo"] for k, v in FASES.items()}}
