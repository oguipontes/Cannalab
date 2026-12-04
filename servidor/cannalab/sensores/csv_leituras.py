"""Importar leituras de sensores de um CSV qualquer.

1. ``analisar``: descobre o separador (vírgula, ponto e vírgula, tab), as colunas,
   uma amostra das linhas e sugere o que é cada coluna (data, temperatura...).
2. ``importar``: com o mapeamento escolhido por você (coluna → métrica), grava
   tudo como medições do espaço (origem "csv") e registra na linha do tempo.

Datas aceitas: 2027-03-10 14:30[:00], 2027-03-10T14:30, 10/03/2027 14:30[:00],
10/03/27, data e hora em colunas separadas, ou segundos desde 1970 (Unix).
Números com vírgula ou ponto decimal.
"""

from __future__ import annotations

import csv
import io
import re
from datetime import datetime

from cannalab.sensores import protocolo
from cannalab.simulacao.referencias import METRICAS

FORMATOS_DATA = ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d",
                 "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y", "%d/%m/%y %H:%M:%S", "%d/%m/%y %H:%M",
                 "%d/%m/%y", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d %H:%M", "%d-%m-%Y %H:%M:%S", "%d-%m-%Y %H:%M",
                 "%d.%m.%Y %H:%M:%S", "%d.%m.%Y %H:%M")
NOMES_DATA = re.compile(r"(data|date|hora|time|timestamp|quando|dia|datetime)", re.I)
NOMES_HORA = re.compile(r"^(hora|time|horario)$", re.I)


def _texto(conteudo: bytes) -> str:
    for codificacao in ("utf-8-sig", "latin-1"):
        try:
            return conteudo.decode(codificacao)
        except UnicodeDecodeError:
            continue
    raise ValueError("Não consegui ler o arquivo como texto")


def _separador(texto: str) -> str:
    amostra = "\n".join(texto.splitlines()[:20])
    try:
        return csv.Sniffer().sniff(amostra, delimiters=",;\t|").delimiter
    except csv.Error:
        return ";" if amostra.count(";") > amostra.count(",") else ","


def _linhas(conteudo: bytes) -> tuple[list[str], list[list[str]], str]:
    texto = _texto(conteudo)
    sep = _separador(texto)
    leitor = [r for r in csv.reader(io.StringIO(texto), delimiter=sep) if any(c.strip() for c in r)]
    if len(leitor) < 2:
        raise ValueError("O arquivo precisa de uma linha de cabeçalho e ao menos uma linha de dados")
    cabecalho = [c.strip() or f"coluna {i + 1}" for i, c in enumerate(leitor[0])]
    return cabecalho, leitor[1:], sep


def numero(texto: str) -> float | None:
    t = (texto or "").strip().replace(" ", "")
    if not t:
        return None
    if "," in t and "." in t:  # 1.234,5 ou 1,234.5
        t = t.replace(".", "").replace(",", ".") if t.rfind(",") > t.rfind(".") else t.replace(",", "")
    else:
        t = t.replace(",", ".")
    try:
        return float(t)
    except ValueError:
        return None


def data(texto: str, hora: str | None = None) -> str | None:
    t = (texto or "").strip()
    if hora:
        t = f"{t} {hora.strip()}"
    if not t:
        return None
    if re.fullmatch(r"\d{9,13}(\.\d+)?", t):  # Unix (segundos ou milissegundos)
        v = float(t)
        return datetime.fromtimestamp(v / 1000 if v > 1e11 else v).isoformat(timespec="seconds")
    t = t.replace("Z", "").split("+")[0].split(".")[0] if "T" in t else t
    for formato in FORMATOS_DATA:
        try:
            return datetime.strptime(t, formato).isoformat(timespec="seconds")
        except ValueError:
            continue
    return None


def analisar(conteudo: bytes) -> dict:
    cabecalho, dados, sep = _linhas(conteudo)
    colunas = []
    for i, nome in enumerate(cabecalho):
        valores = [r[i] for r in dados[:50] if i < len(r) and r[i].strip()]
        sugestao = None
        if valores and NOMES_HORA.match(nome):
            sugestao = "hora"
        elif valores and (NOMES_DATA.search(nome) or sum(1 for v in valores if data(v)) >= len(valores) * 0.8):
            sugestao = "data"
        elif valores and sum(1 for v in valores if numero(v) is not None) >= len(valores) * 0.8:
            s = protocolo.sugerir(protocolo.normalizar(nome))
            sugestao = s["metrica"]
            if sugestao is None:  # nomes por extenso: "Temperatura (°C)", "Umidade %"...
                n = protocolo.normalizar(nome)
                for chave, (_g, rotulo, *_r) in METRICAS.items():
                    if protocolo.normalizar(rotulo) in n or chave in n:
                        sugestao = chave
                        break
        colunas.append({"indice": i, "nome": nome, "amostra": valores[:3], "sugestao": sugestao,
                        "fator": protocolo.sugerir(protocolo.normalizar(nome))["fator"] if sugestao else 1})
    return {"separador": sep, "colunas": colunas, "linhas": len(dados), "amostra": dados[:8]}


def importar(conteudo: bytes, coluna_data: int, mapeamento: dict[int, dict], coluna_hora: int | None = None) -> dict:
    """``mapeamento`` = {indice: {"metrica": "temperatura", "fator": 1, "ajuste": 0}}. Devolve as medições prontas."""
    for m in mapeamento.values():
        if m.get("metrica") not in METRICAS:
            raise ValueError(f"Métrica desconhecida: {m.get('metrica')}")
    _cabecalho, dados, _sep = _linhas(conteudo)
    medicoes, ignoradas = [], 0
    for r in dados:
        if coluna_data >= len(r):
            ignoradas += 1
            continue
        quando = data(r[coluna_data], r[coluna_hora] if coluna_hora is not None and coluna_hora < len(r) else None)
        if not quando:
            ignoradas += 1
            continue
        for indice, m in mapeamento.items():
            v = numero(r[indice]) if indice < len(r) else None
            if v is not None:
                medicoes.append((m["metrica"], v * float(m.get("fator") or 1) + float(m.get("ajuste") or 0), quando))
    return {"medicoes": medicoes, "ignoradas": ignoradas}
