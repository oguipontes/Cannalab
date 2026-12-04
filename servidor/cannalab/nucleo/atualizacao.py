"""Aviso de versão nova: consulta o último lançamento publicado no GitHub.

Só lê a página pública de lançamentos (nenhum dado seu é enviado) e guarda a
resposta por 12 horas. Pode ser desligado nas Configurações.

Ao refazer o repositório no GitHub com outro nome, troque REPOSITORIO.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
from datetime import UTC, datetime, timedelta

import httpx

from cannalab import __version__
from cannalab.nucleo import configuracoes
from cannalab.nucleo.banco import linha

REPOSITORIO = "oguipontes/Cannalab"
PAGINA = f"https://github.com/{REPOSITORIO}/releases"
_CHAVE = "github:ultimo-lancamento"
_VALIDADE = timedelta(hours=12)


def _tupla(versao: str) -> tuple[int, ...]:
    return tuple(int(n) for n in re.findall(r"\d+", versao)[:3])


def _agora() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _consultar() -> dict:
    r = httpx.get(f"https://api.github.com/repos/{REPOSITORIO}/releases/latest", timeout=8,
                  headers={"Accept": "application/vnd.github+json", "User-Agent": f"Cannalab/{__version__}"})
    if r.status_code == 404:  # ainda sem lançamentos publicados
        return {}
    r.raise_for_status()
    d = r.json()
    return {"versao": str(d.get("tag_name") or "").lstrip("v"), "url": d.get("html_url") or PAGINA,
            "notas": str(d.get("body") or "")[:2000], "publicado_em": d.get("published_at")}


def verificar(con: sqlite3.Connection, *, forcar: bool = False) -> dict:
    base = {"atual": __version__, "ligado": bool(configuracoes.obter(con)["verificar_atualizacoes"]),
            "nova": False, "ultima": None, "url": PAGINA, "notas": "", "erro": None}
    if os.getenv("CANNALAB_SEM_ATUALIZACAO"):  # testes da interface: nunca consultar a internet
        return {**base, "ligado": False}
    if not base["ligado"] and not forcar:
        return base
    guardado = linha(con, "SELECT resposta, criado_em FROM cache_web WHERE chave = ?", (_CHAVE,))
    if guardado and not forcar and datetime.fromisoformat(guardado["criado_em"]) > _agora() - _VALIDADE:
        dados = json.loads(guardado["resposta"])
    else:
        try:
            dados = _consultar()
        except (httpx.HTTPError, ValueError):
            return {**base, "erro": "Sem acesso ao GitHub agora (verifique a internet)."}
        with con:
            con.execute("INSERT OR REPLACE INTO cache_web (chave, resposta, criado_em) VALUES (?, ?, ?)",
                        (_CHAVE, json.dumps(dados), _agora().isoformat(timespec="seconds")))
    if not dados.get("versao"):
        return base
    return {**base, "ultima": dados["versao"], "url": dados["url"], "notas": dados["notas"],
            "nova": _tupla(dados["versao"]) > _tupla(__version__)}
