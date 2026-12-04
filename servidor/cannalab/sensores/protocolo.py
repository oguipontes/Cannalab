"""O que a placa manda e como o Cannalab entende.

Cada leitura é UMA LINHA de texto (pela USB) ou um JSON (pela rede). Formatos aceitos:

    {"placa": "estufa-1", "t": 24.6, "ur": 58, "co2": 812}     JSON (o "placa" é opcional na USB)
    t=24.6, ur=58, co2=812                                     chave=valor
    t:24.6 ur:58 co2:812                                       chave:valor
    t=24,6; ur=58                                              vírgula decimal também vale

Linhas que não seguem nenhum formato (mensagens de depuração do sketch) são
ignoradas. Os nomes das chaves são livres: o app sugere a métrica pelo nome
(t, temp, temperatura → Temperatura; ur, hum, rh → Umidade...) e você confirma
ou troca na aba Sensores.
"""

from __future__ import annotations

import json
import re
import unicodedata

PAR = re.compile(r"([A-Za-z_][\w.\-]*)\s*[=:]\s*(-?\d+(?:[.,]\d+)?)")

# métrica sugerida pelo nome da chave → (métrica, fator de conversão, nome amigável)
SUGESTOES: list[tuple[re.Pattern, str, float, str]] = [
    (re.compile(r"^(t|temp|temperatura|temperature|tar|t_ar|air_?temp)\d*$"), "temperatura", 1, "Temperatura"),
    (re.compile(r"^(ur|rh|h|hum|umid|umidade|humidity)\d*$"), "umidade", 1, "Umidade do ar"),
    (re.compile(r"^co2\d*$"), "co2", 1, "CO₂"),
    (re.compile(r"^(solo|substrato|soil|umid_?solo|moisture|us)\d*$"), "umidade_substrato", 1, "Umidade do substrato"),
    (re.compile(r"^(ppfd|par)\d*$"), "ppfd", 1, "PPFD"),
    (re.compile(r"^(lux|luz|light|bh1750)\d*$"), "ppfd", 0.0185, "Luz (lux → PPFD)"),
    (re.compile(r"^ph\d*$"), "ph", 1, "pH"),
    (re.compile(r"^(ec|condutividade)\d*$"), "ec", 1, "EC"),
    (re.compile(r"^(tsol|t_?agua|t_?solucao|water_?temp|tw)\d*$"), "temp_solucao", 1, "Temperatura da solução"),
    (re.compile(r"^(vpd)\d*$"), "vpd", 1, "VPD"),
    (re.compile(r"^(pm25|pm2_?5)\d*$"), "pm25", 1, "PM2.5"),
]
CHAVES_PLACA = ("placa", "board", "id", "dispositivo", "device")
CHAVES_IGNORADAS = {"chave", "token", "ms", "millis", "uptime", "rssi", "seq"}


def normalizar(chave: str) -> str:
    sem_acento = unicodedata.normalize("NFKD", chave).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9_]+", "_", sem_acento.lower()).strip("_")[:40]


def sugerir(chave: str) -> dict:
    """{"metrica", "fator", "nome"} pelo nome da chave (ou métrica vazia, se não reconhecer)."""
    for padrao, metrica, fator, nome in SUGESTOES:
        if padrao.match(chave):
            return {"metrica": metrica, "fator": fator, "nome": nome}
    return {"metrica": None, "fator": 1, "nome": chave}


def _numero(v) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v) if v == v and abs(v) != float("inf") else None
    try:
        return float(str(v).strip().replace(",", "."))
    except ValueError:
        return None


def interpretar(texto: str | bytes | dict) -> tuple[str | None, dict[str, float]]:
    """Devolve (identificador da placa ou None, {chave: valor}). Linha inválida → (None, {})."""
    if isinstance(texto, bytes):
        texto = texto.decode("utf-8", "replace")
    dados = texto
    if isinstance(texto, str):
        texto = texto.strip()
        if not texto:
            return None, {}
        if texto.startswith("{"):
            try:
                dados = json.loads(texto)
            except ValueError:
                return None, {}
        else:
            return None, {normalizar(k): float(v.replace(",", ".")) for k, v in PAR.findall(texto)
                          if normalizar(k) not in CHAVES_IGNORADAS}
    if not isinstance(dados, dict):
        return None, {}
    placa = next((str(dados[k]) for k in CHAVES_PLACA if dados.get(k) not in (None, "")), None)
    if isinstance(dados.get("leituras"), dict):
        dados = dados["leituras"]
    valores = {}
    for k, v in dados.items():
        chave = normalizar(str(k))
        if chave in CHAVES_PLACA or chave in CHAVES_IGNORADAS:
            continue
        numero = _numero(v)
        if numero is not None:
            valores[chave] = numero
    return placa, valores
