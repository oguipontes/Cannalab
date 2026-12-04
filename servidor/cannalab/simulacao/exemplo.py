"""Espaço de demonstração da Simulação (fictício, marcado como exemplo)."""

from __future__ import annotations

import math
import sqlite3
from datetime import datetime, timedelta

from cannalab.simulacao import catalogo, espacos

# (tipo, x, y, rotação, elevação ou None = a do catálogo)
LAYOUT = [
    ("estufa_120", 0.75, 0.8, 0, None),
    ("vaso_20", 0.45, 0.5, 0, None), ("vaso_20", 1.05, 0.5, 0, None),
    ("vaso_20", 0.45, 1.1, 0, None), ("vaso_20", 1.05, 1.1, 0, None),
    ("led_650", 0.75, 0.8, 0, 1.8),
    ("exaustor_150", 1.2, 0.3, 0, 2.2), ("filtro_carvao", 0.35, 0.3, 90, 1.95),
    ("ventilador", 0.25, 1.4, 45, 1.0),
    ("ar_split", 1.9, 0.1, 0, None),
    ("desumidificador", 2.7, 1.2, 0, None),
    ("termohigrometro", 1.6, 0.02, 0, None),
    ("reservatorio_50", 2.65, 0.4, 0, None), ("bomba", 2.45, 0.7, 0, None),
    ("fertilizantes", 2.3, 2.3, 0, None), ("substrato", 1.75, 2.3, 0, None),
    ("medidor_ph_ec", 2.55, 1.9, 0, None),
    ("porta_digital", 2.45, 2.5, 0, None), ("camera", 0.08, 2.42, 135, None),
    ("extintor", 2.85, 2.3, 0, None),
]
GENETICAS = ["Variedade A (pesquisa)", "Variedade A (pesquisa)", "Variedade B (pesquisa)", "Variedade B (pesquisa)"]


def carregar(con: sqlite3.Connection) -> int | None:
    """Cria o espaço de exemplo (se ainda não existir). Retorna o id ou None."""
    if con.execute("SELECT 1 FROM espacos WHERE exemplo = 1").fetchone():
        return None
    espaco_id = espacos.criar(con, {
        "nome": "[EXEMPLO] Sala de floração", "largura": 3.0, "comprimento": 2.5, "altura": 2.6, "fase": "floracao",
        "descricao": "Estufa 120×120 com 4 plantas, LED de 650 W, exaustão com filtro e climatização.",
        "inicio_ciclo": (datetime.now() - timedelta(days=60)).date().isoformat(),
    })
    con.execute("UPDATE espacos SET exemplo = 1 WHERE id = ?", (espaco_id,))
    objetos, n_vaso = [], 0
    for tipo, x, y, rot, elev in LAYOUT:
        t = catalogo.tipo(tipo)
        o = {"tipo": tipo, "x": x, "y": y, "rotacao": rot, "largura": t["largura"],
             "profundidade": t["profundidade"], "altura": t["altura"],
             "elevacao": t["elevacao"] if elev is None else elev}
        if t.get("planta"):
            o.update(planta_codigo=f"P{n_vaso + 1:02d}", planta_genetica=GENETICAS[n_vaso],
                     planta_inicio=(datetime.now() - timedelta(days=95)).date().isoformat())
            n_vaso += 1
        objetos.append(o)
    espacos.salvar_objetos(con, espaco_id, objetos)

    # duas semanas de leituras do termo-higrômetro, duas vezes por dia
    agora = datetime.now().replace(minute=0, second=0, microsecond=0)
    for i in range(28):
        quando = agora - timedelta(hours=12 * (27 - i))
        onda = math.sin(i / 2.3)
        espacos.registrar_medicoes(con, espaco_id, quando.isoformat(timespec="minutes"), {
            "temperatura": round(24.5 + 1.4 * onda, 1), "umidade": round(52 + 5 * math.cos(i / 3.1), 0),
        })
    for i in range(5):
        quando = (agora - timedelta(days=3 * (4 - i))).isoformat(timespec="minutes")
        espacos.registrar_medicoes(con, espaco_id, quando, {
            "ph": round(6.1 + 0.15 * math.sin(i), 2), "ec": round(1.6 + 0.12 * i, 2), "temp_solucao": 20.5 + i * 0.3,
        }, "Medido no reservatório")
    return espaco_id


def apagar(con: sqlite3.Connection) -> int:
    # as plantas e lotes do espaço de exemplo saem junto (no inventário elas ficariam "sem espaço")
    filtro = "espaco_id IN (SELECT id FROM espacos WHERE exemplo = 1)"
    con.execute(f"DELETE FROM lotes WHERE {filtro}")
    con.execute(f"DELETE FROM plantas WHERE {filtro}")
    return con.execute("DELETE FROM espacos WHERE exemplo = 1").rowcount
