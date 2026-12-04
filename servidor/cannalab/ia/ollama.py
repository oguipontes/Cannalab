"""Conversa com o Ollama, que roda os modelos de IA no próprio computador.

Nada sai da máquina: o Ollama escuta em 127.0.0.1:11434. O app só pede para ele
gerar respostas em JSON (com o formato exigido), acompanha o progresso pelo
streaming e pode cancelar no meio.

Instalar o Ollama: https://ollama.com/download (no Linux, um comando).
"""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Callable, Iterator

import httpx

from cannalab.nucleo import configuracoes

PADRAO_ENDERECO = "http://127.0.0.1:11434"
PADRAO_MODELO = "qwen2.5:3b"

# Modelos sugeridos para um computador sem placa de vídeo (do mais leve ao mais capaz)
SUGERIDOS = [
    {"nome": "qwen2.5:3b", "tamanho": "1,9 GB", "texto": "Leve e bom em português. Recomendado para começar."},
    {"nome": "llama3.2:3b", "tamanho": "2,0 GB", "texto": "Leve; um pouco mais fraco em português."},
    {"nome": "gemma3:4b", "tamanho": "3,3 GB", "texto": "Equilibrado; resumos mais caprichados, mais lento."},
    {"nome": "qwen2.5:7b", "tamanho": "4,7 GB", "texto": "Melhor qualidade, mas lento e pesado com 8 a 9 GB de RAM."},
]


class IAIndisponivel(Exception):
    """Ollama desligado, não instalado ou sem o modelo escolhido."""


class Cancelado(Exception):
    pass


def ajustes(con: sqlite3.Connection) -> dict:
    cfg = configuracoes.obter(con)
    return {"endereco": (cfg.get("ia_endereco") or PADRAO_ENDERECO).rstrip("/"),
            "modelo": cfg.get("ia_modelo") or PADRAO_MODELO,
            "contexto": int(cfg.get("ia_contexto") or 8192)}


def estado(endereco: str, modelo: str) -> dict:
    """Ollama ligado? Quais modelos estão instalados? O escolhido existe?"""
    try:
        r = httpx.get(f"{endereco}/api/tags", timeout=3)
        r.raise_for_status()
    except httpx.HTTPError:
        return {"ligado": False, "versao": None, "modelos": [], "modelo_instalado": False}
    modelos = [{"nome": m["name"], "tamanho_bytes": m.get("size"),
                "parametros": (m.get("details") or {}).get("parameter_size")} for m in r.json().get("models", [])]
    versao = None
    try:
        versao = httpx.get(f"{endereco}/api/version", timeout=3).json().get("version")
    except (httpx.HTTPError, ValueError):
        pass
    nomes = {m["nome"] for m in modelos}
    instalado = modelo in nomes or f"{modelo}:latest" in nomes
    return {"ligado": True, "versao": versao, "modelos": modelos, "modelo_instalado": instalado}


def gerar_json(endereco: str, modelo: str, sistema: str, pedido: str, esquema: dict, *, contexto: int = 8192,
               tokens_esperados: int = 700, progresso: Callable[[float], None] | None = None,
               cancelar: threading.Event | None = None, temperatura: float = 0.2) -> dict:
    """Pede uma resposta no formato ``esquema`` (JSON Schema) e devolve o objeto.

    O progresso é estimado pelos tokens recebidos em relação a ``tokens_esperados``.
    """
    corpo = {
        "model": modelo, "stream": True, "format": esquema,
        "messages": [{"role": "system", "content": sistema}, {"role": "user", "content": pedido}],
        "options": {"temperature": temperatura, "num_ctx": contexto},
        "keep_alive": "10m",
    }
    partes: list[str] = []
    try:
        with httpx.stream("POST", f"{endereco}/api/chat", json=corpo, timeout=httpx.Timeout(30, read=600)) as r:
            if r.status_code == 404:
                raise IAIndisponivel(f"O modelo {modelo} não está instalado no Ollama")
            if r.status_code >= 400:
                r.read()
                raise IAIndisponivel(f"Ollama respondeu {r.status_code}: {r.text[:200]}")
            for linha in r.iter_lines():
                if cancelar is not None and cancelar.is_set():
                    raise Cancelado()
                if not linha:
                    continue
                pedaco = json.loads(linha)
                if pedaco.get("error"):
                    raise IAIndisponivel(pedaco["error"])
                partes.append((pedaco.get("message") or {}).get("content", ""))
                if progresso:
                    progresso(min(0.97, len(partes) / max(tokens_esperados, 1)))
                if pedaco.get("done"):
                    break
    except httpx.ConnectError as erro:
        raise IAIndisponivel("O Ollama não está rodando (abra o Ollama ou rode: ollama serve)") from erro
    except httpx.HTTPError as erro:
        raise IAIndisponivel(f"Falha ao falar com o Ollama: {erro}") from erro
    texto = "".join(partes).strip()
    try:
        return json.loads(texto)
    except ValueError as erro:
        raise IAIndisponivel("O modelo não devolveu um JSON válido; tente de novo ou use outro modelo") from erro


def baixar_modelo(endereco: str, modelo: str) -> Iterator[dict]:
    """Baixa um modelo pelo Ollama (do registro do próprio Ollama), devolvendo o progresso."""
    try:
        with httpx.stream("POST", f"{endereco}/api/pull", json={"model": modelo, "stream": True},
                          timeout=httpx.Timeout(30, read=None)) as r:
            for linha in r.iter_lines():
                if linha:
                    yield json.loads(linha)
    except httpx.ConnectError as erro:
        raise IAIndisponivel("O Ollama não está rodando") from erro
