"""Fases do cultivo indoor de Cannabis sativa L., métricas analisadas e metas de referência.

As metas são faixas usuais da literatura técnica de cultivo indoor (ponto de
partida, não regra): cada espaço pode reescrever qualquer uma delas, por fase.
``None`` num limite = sem limite daquele lado; ``None`` na faixa = sem meta.
"""

from __future__ import annotations

FASES = {
    "germinacao": {"rotulo": "Germinação", "dias": 7, "fotoperiodo": 18},
    "muda": {"rotulo": "Muda", "dias": 14, "fotoperiodo": 18},
    "vegetativo": {"rotulo": "Vegetativo", "dias": 28, "fotoperiodo": 18},
    "floracao": {"rotulo": "Floração", "dias": 63, "fotoperiodo": 12},
    "secagem": {"rotulo": "Secagem e cura", "dias": 12, "fotoperiodo": 0},
}
DIAS_CICLO = sum(f["dias"] for f in FASES.values())

GRUPOS_METRICAS = {
    "clima": "Clima", "ar": "Ar", "iluminacao": "Iluminação", "irrigacao": "Irrigação e solução",
    "producao": "Produção",
}

# chave: (grupo, rótulo, unidade, casas decimais, estimável, explicação)
METRICAS: dict[str, tuple] = {
    "temperatura": ("clima", "Temperatura", "°C", 1, True,
                    "Temperatura do ar com as luzes acesas: calor dos equipamentos menos o que a exaustão e o "
                    "climatizador retiram."),
    "umidade": ("clima", "Umidade relativa", "%", 0, True,
                "Vapor da transpiração das plantas, menos o que exaustão, ar-condicionado e desumidificador "
                "retiram."),
    "vpd": ("clima", "VPD", "kPa", 2, True,
            "Déficit de pressão de vapor (folha 1 °C abaixo do ar): o quanto o ar ‘puxa’ água da planta. "
            "Junta temperatura e umidade num só número."),
    "co2": ("ar", "CO₂", "ppm", 0, True,
            "CO₂ do ar externo, menos o consumo das plantas na luz, mais a injeção do cilindro (se houver)."),
    "renovacoes": ("ar", "Renovações de ar", "trocas/h", 0, True,
                   "Quantas vezes por hora o volume de ar do espaço é trocado pela exaustão (com o filtro de "
                   "carvão, a vazão cai ~20%)."),
    "pm25": ("ar", "Qualidade do ar (PM2.5)", "µg/m³", 0, True,
             "Partículas finas: o que entra com o ar externo, reduzido por purificadores HEPA."),
    "ppfd": ("iluminacao", "PPFD médio", "µmol/m²/s", 0, True,
             "Luz útil para a fotossíntese que chega à área de cultivo (estufas e bancadas; sem elas, o piso "
             "todo), com 10% de perdas."),
    "dli": ("iluminacao", "DLI", "mol/m²/dia", 1, True,
            "Luz acumulada no dia: PPFD × horas de luz. É o que a planta ‘recebe’ por dia."),
    "fotoperiodo": ("iluminacao", "Fotoperíodo", "h de luz", 0, True,
                    "Horas de luz por dia. 18 h mantém o vegetativo; 12 h induz a floração."),
    "cobertura_luz": ("iluminacao", "Vasos sob a luz", "%", 0, True,
                      "Parte dos vasos que está debaixo de alguma luminária (com 15 cm de folga)."),
    "agua_dia": ("irrigacao", "Água por dia", "L/dia", 1, True,
                 "Consumo das plantas pelo volume dos vasos e pela fase (mais água no vegetativo e na floração)."),
    "autonomia": ("irrigacao", "Autonomia do reservatório", "dias", 1, True,
                  "Por quantos dias os reservatórios dão conta da irrigação."),
    "ph": ("irrigacao", "pH da solução", "", 1, False,
           "Acidez da água ou solução nutritiva. Não dá para estimar: registre medições."),
    "ec": ("irrigacao", "EC da solução", "mS/cm", 1, False,
           "Condutividade elétrica: indica a concentração de nutrientes. Registre medições."),
    "umidade_substrato": ("irrigacao", "Umidade do substrato", "%", 0, False,
                          "Água disponível no vaso (sensor capacitivo). Seco demais estressa; encharcado "
                          "sufoca as raízes. Registre medições ou ligue um sensor."),
    "temp_solucao": ("irrigacao", "Temperatura da solução", "°C", 1, False,
                     "Água fria demais trava as raízes; quente demais tem pouco oxigênio. Registre medições."),
    "densidade": ("producao", "Plantas por m²", "plantas/m²", 1, True,
                  "Número de vasos dividido pela área de cultivo."),
    "producao_m2": ("producao", "Produção por área", "g/m²", 0, True,
                    "Flores secas por ciclo: ~0,45 g/m² para cada µmol/m²/s de PPFD na floração, limitado pelo "
                    "volume dos vasos."),
    "producao_total": ("producao", "Produção do ciclo", "g", 0, True,
                       "Produção estimada de flores secas no ciclo inteiro."),
    "producao_w": ("producao", "Eficiência da luz", "g/W", 2, True,
                   "Gramas por watt de iluminação: compara a eficiência entre espaços."),
}

_PADRAO = {"pm25": (None, 15), "cobertura_luz": (90, None), "autonomia": (3, None), "temp_solucao": (18, 22),
           "ph": (5.8, 6.5), "umidade_substrato": (40, 70)}
METAS: dict[str, dict[str, tuple]] = {
    "germinacao": {**_PADRAO, "temperatura": (22, 26), "umidade": (70, 90), "vpd": (0.4, 0.8), "co2": (400, 800),
                   "renovacoes": (5, 30), "ppfd": (100, 250), "dli": (6, 15), "fotoperiodo": (18, 20),
                   "ec": (0.0, 0.6)},
    "muda": {**_PADRAO, "temperatura": (22, 26), "umidade": (65, 75), "vpd": (0.6, 1.0), "co2": (400, 800),
             "renovacoes": (15, 45), "ppfd": (200, 400), "dli": (12, 25), "fotoperiodo": (18, 20), "ec": (0.6, 1.2)},
    "vegetativo": {**_PADRAO, "temperatura": (22, 28), "umidade": (55, 70), "vpd": (0.8, 1.2), "co2": (600, 1200),
                   "renovacoes": (20, 60), "ppfd": (400, 700), "dli": (25, 40), "fotoperiodo": (16, 20),
                   "ec": (1.0, 1.8), "densidade": (1, 9)},
    "floracao": {**_PADRAO, "temperatura": (20, 26), "umidade": (40, 55), "vpd": (1.0, 1.5), "co2": (800, 1200),
                 "renovacoes": (20, 60), "ppfd": (600, 1000), "dli": (30, 45), "fotoperiodo": (12, 12),
                 "ph": (6.0, 6.5), "ec": (1.4, 2.2), "densidade": (1, 9), "producao_m2": (300, None),
                 "producao_w": (0.8, None)},
    "secagem": {"temperatura": (18, 21), "umidade": (55, 62), "renovacoes": (5, 20), "pm25": (None, 15),
                "ppfd": (None, 5), "fotoperiodo": (0, 0)},
}

# Água consumida por dia, como fração do volume do vaso
FRACAO_AGUA = {"germinacao": 0.02, "muda": 0.05, "vegetativo": 0.10, "floracao": 0.15, "secagem": 0.0}


def lista_metricas() -> list[dict]:
    return [{"chave": k, "grupo": g, "rotulo": r, "unidade": u, "casas": c, "estimavel": e, "explicacao": x}
            for k, (g, r, u, c, e, x) in METRICAS.items()]


def metas_referencia() -> dict:
    return {fase: {m: {"minimo": a, "maximo": b} for m, (a, b) in metas.items()} for fase, metas in METAS.items()}
