"""Plano do projeto e sugestões do dia, feitos pela IA a partir do tema e dos objetivos.

- ``gerar_plano``: propõe marcos (com início e fim) e tarefas para cada um. É só um
  RASCUNHO: a interface mostra, você edita e só então ``aceitar_plano`` grava.
- ``gerar_sugestoes``: olha o plano, as tarefas, a leitura e o cultivo e sugere
  os próximos passos (cada um vira tarefa com um clique).

Modelos pequenos erram datas; por isso as datas são conferidas e ajustadas ao
período do projeto depois da resposta.
"""

from __future__ import annotations

import re
import sqlite3
import threading
from collections.abc import Callable
from datetime import date, timedelta

from cannalab.ia import ollama
from cannalab.nucleo import configuracoes
from cannalab.nucleo.banco import escalar, linhas
from cannalab.projeto import marcos, tarefas

CORES = ["#9ed8b4", "#b8d8f0", "#f6e3a1", "#f8cfa9", "#d7c4f0", "#f2b8c6", "#a8e6cf", "#c9d6a3"]

SISTEMA_PLANO = (
    "Você é um orientador de iniciação científica experiente. Planeja projetos de pesquisa de forma realista, "
    "em português do Brasil, dividindo o trabalho em etapas (marcos) com datas e tarefas pequenas e concretas "
    "(cada tarefa cabe em poucos dias). Use as datas no formato AAAA-MM-DD dentro do período do projeto."
)

ESQUEMA_PLANO = {
    "type": "object",
    "properties": {
        "resumo": {"type": "string"},
        "marcos": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "titulo": {"type": "string"}, "descricao": {"type": "string"},
                "inicio": {"type": "string"}, "fim": {"type": "string"},
                "tarefas": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"titulo": {"type": "string"}, "prioridade": {"type": "string",
                                                                              "enum": ["alta", "media", "baixa"]}},
                    "required": ["titulo"],
                }},
            },
            "required": ["titulo", "inicio", "fim", "tarefas"],
        }},
    },
    "required": ["resumo", "marcos"],
}

SISTEMA_SUGESTOES = (
    "Você é um orientador de pesquisa atento e prático. Com base na situação do projeto, sugere de 3 a 5 "
    "próximos passos concretos para os próximos dias, em português do Brasil, cada um com o motivo em uma frase. "
    "Não repita tarefas que já existem."
)

ESQUEMA_SUGESTOES = {
    "type": "object",
    "properties": {"sugestoes": {"type": "array", "items": {
        "type": "object",
        "properties": {"titulo": {"type": "string"}, "motivo": {"type": "string"},
                       "prioridade": {"type": "string", "enum": ["alta", "media", "baixa"]}},
        "required": ["titulo", "motivo"],
    }}},
    "required": ["sugestoes"],
}


def projeto(con: sqlite3.Connection) -> dict:
    cfg = configuracoes.obter(con)
    hoje = date.today()
    inicio = cfg.get("projeto_inicio") or hoje.isoformat()
    fim = cfg.get("projeto_fim") or (date.fromisoformat(inicio) + timedelta(days=365)).isoformat()
    return {"tema": (cfg.get("projeto_tema") or "").strip(), "descricao": (cfg.get("projeto_descricao") or "").strip(),
            "objetivos": [o for o in cfg.get("projeto_objetivos") or [] if str(o).strip()],
            "inicio": inicio, "fim": fim, "nome": cfg.get("nome_projeto")}


def _contexto_biblioteca(con: sqlite3.Connection) -> str:
    total = escalar(con, "SELECT COUNT(*) FROM obras") or 0
    nichos = linhas(con, """SELECT n.nome, COUNT(*) AS n FROM obras o JOIN nichos n ON n.id = o.nicho_id
                            GROUP BY n.id ORDER BY n DESC LIMIT 6""")
    lidos = escalar(con, "SELECT COUNT(*) FROM obras WHERE status_leitura = 'lido'") or 0
    partes = [f"{total} trabalhos na biblioteca ({lidos} lidos)"]
    if nichos:
        partes.append("temas: " + ", ".join(f"{n['nome']} ({n['n']})" for n in nichos))
    return "; ".join(partes)


def _data(valor, padrao: date, minimo: date, maximo: date) -> date:
    try:
        d = date.fromisoformat(str(valor)[:10])
    except (TypeError, ValueError):
        d = padrao
    return min(max(d, minimo), maximo)


# "(2026-12-01 - 2027-01-31)", "[dez/2026 a jan/2027]" etc. que modelos pequenos colam no título
_DATAS_NO_TITULO = re.compile(r"\s*[\(\[][^\)\]]*\d{4}[^\)\]]*[\)\]]\s*$")


def _titulo_limpo(texto: object) -> str:
    return _DATAS_NO_TITULO.sub("", str(texto).strip()).strip() or str(texto).strip()


def ajustar_plano(bruto: dict, inicio: date, fim: date) -> dict:
    """Corrige o que modelos pequenos erram: datas fora do período, fim antes do início, ordem."""
    itens = [m for m in bruto.get("marcos") or [] if isinstance(m, dict) and str(m.get("titulo") or "").strip()]
    n = max(len(itens), 1)
    passo = max((fim - inicio).days // n, 1)
    saida = []
    for i, m in enumerate(itens):
        padrao_ini = inicio + timedelta(days=passo * i)
        padrao_fim = min(inicio + timedelta(days=passo * (i + 1)), fim)
        ini = _data(m.get("inicio"), padrao_ini, inicio, fim)
        fim_m = _data(m.get("fim"), padrao_fim, inicio, fim)
        if fim_m <= ini:
            fim_m = min(ini + timedelta(days=max(passo - 1, 7)), fim)
        tarefas_m = []
        for t in m.get("tarefas") or []:
            titulo = str((t or {}).get("titulo") or "").strip() if isinstance(t, dict) else str(t).strip()
            if titulo:
                prio = (t or {}).get("prioridade") if isinstance(t, dict) else None
                tarefas_m.append({"titulo": titulo[:200], "prioridade": prio if prio in tarefas.PESO else "media"})
        saida.append({"titulo": _titulo_limpo(m["titulo"])[:120], "descricao": str(m.get("descricao") or "").strip(),
                      "inicio": ini.isoformat(), "fim": fim_m.isoformat(), "tarefas": tarefas_m[:12]})
    saida.sort(key=lambda m: (m["inicio"], m["fim"]))
    return {"resumo": str(bruto.get("resumo") or "").strip(), "marcos": saida[:10]}


def gerar_plano(con: sqlite3.Connection, *, progresso: Callable[[float, str], None] | None = None,
                cancelar: threading.Event | None = None) -> dict:
    p = projeto(con)
    if not p["tema"]:
        raise ValueError("Cadastre o tema do projeto antes de gerar o plano")
    avisar = progresso or (lambda _p, _e: None)
    aj = ollama.ajustes(con)
    existentes = marcos.listar(con)
    pedido = "\n".join([
        f"Tema do projeto: {p['tema']}",
        f"Descrição: {p['descricao']}" if p["descricao"] else "",
        "Objetivos:\n" + "\n".join(f"- {o}" for o in p["objetivos"]) if p["objetivos"] else "",
        f"Período: de {p['inicio']} a {p['fim']} (hoje é {date.today().isoformat()}).",
        f"Situação atual: {_contexto_biblioteca(con)}.",
        ("Marcos que já existem (não repita; o plano deve complementá-los):\n" +
         "\n".join(f"- {m['titulo']} (até {m['data_prevista'] or 'sem data'})" for m in existentes)) if existentes
        else "",
        "\nMonte um plano com 4 a 7 marcos em ordem, cobrindo todo o período (revisão da literatura, "
        "planejamento, execução/experimentos, análise, escrita e entregas), cada um com 3 a 6 tarefas pequenas.",
    ])
    avisar(0.05, "A IA está montando o plano")
    bruto = ollama.gerar_json(aj["endereco"], aj["modelo"], SISTEMA_PLANO, pedido, ESQUEMA_PLANO,
                              contexto=aj["contexto"], tokens_esperados=900, cancelar=cancelar, temperatura=0.4,
                              progresso=lambda x: avisar(0.05 + 0.9 * x, "A IA está montando o plano"))
    plano = ajustar_plano(bruto, date.fromisoformat(p["inicio"]), date.fromisoformat(p["fim"]))
    if not plano["marcos"]:
        raise ValueError("A IA não devolveu nenhum marco; tente de novo (ou use um modelo maior)")
    return plano


def aceitar_plano(con: sqlite3.Connection, plano: dict) -> dict:
    """Grava o rascunho (já editado) como marcos e tarefas. Os marcos existentes ficam."""
    criados_m, criadas_t = 0, 0
    usadas = escalar(con, "SELECT COUNT(*) FROM marcos") or 0
    for i, m in enumerate(plano.get("marcos") or []):
        titulo = str(m.get("titulo") or "").strip()
        if not titulo:
            continue
        marco_id = marcos.salvar(con, {
            "titulo": titulo, "descricao": m.get("descricao") or None, "data_inicio": m.get("inicio") or None,
            "data_prevista": m.get("fim") or None, "cor": m.get("cor") or CORES[(usadas + i) % len(CORES)],
            "origem": "plano"})
        criados_m += 1
        for t in m.get("tarefas") or []:
            if str(t.get("titulo") or "").strip():
                tarefas.salvar(con, {"titulo": t["titulo"], "prioridade": t.get("prioridade") or "media",
                                     "prazo": t.get("prazo") or m.get("fim") or None, "marco_id": marco_id,
                                     "origem": "plano"})
                criadas_t += 1
    return {"marcos": criados_m, "tarefas": criadas_t}


def situacao(con: sqlite3.Connection) -> str:
    """Um retrato curto do projeto para a IA sugerir os próximos passos."""
    p = projeto(con)
    hoje = date.today()
    linhas_txt = [f"Hoje: {hoje.isoformat()}."]
    if p["tema"]:
        linhas_txt.append(f"Tema: {p['tema']}.")
    if p["objetivos"]:
        linhas_txt.append("Objetivos: " + "; ".join(p["objetivos"]) + ".")
    pendentes = [m for m in marcos.listar(con) if m["progresso"] < 100]
    if pendentes:
        linhas_txt.append("Marcos pendentes: " + "; ".join(
            f"{m['titulo']} (até {m['data_prevista'] or '?'}, {m['progresso']}%)" for m in pendentes[:5]) + ".")
    abertas = tarefas.listar(con, limite=12)
    if abertas:
        linhas_txt.append("Tarefas em aberto: " + "; ".join(
            t["titulo"] + (f" (prazo {t['prazo']})" if t["prazo"] else "") for t in abertas) + ".")
    feitas = tarefas.listar(con, feitas=True, limite=6)
    if feitas:
        linhas_txt.append("Feitas recentemente: " + "; ".join(t["titulo"] for t in feitas) + ".")
    linhas_txt.append(f"Biblioteca: {_contexto_biblioteca(con)}.")
    sem_analise = escalar(con, """SELECT COUNT(*) FROM obras o
                                  WHERE EXISTS (SELECT 1 FROM arquivos a WHERE a.obra_id = o.id)
                                  AND NOT EXISTS (SELECT 1 FROM obra_analises x WHERE x.obra_id = o.id)""") or 0
    if sem_analise:
        linhas_txt.append(f"{sem_analise} trabalhos com PDF ainda sem resumo da IA.")
    espacos = linhas(con, "SELECT nome, fase FROM espacos ORDER BY atualizado_em DESC LIMIT 3")
    if espacos:
        linhas_txt.append("Espaços de cultivo: " + "; ".join(f"{e['nome']} ({e['fase']})" for e in espacos) + ".")
    return "\n".join(linhas_txt)


def gerar_sugestoes(con: sqlite3.Connection, *, progresso: Callable[[float, str], None] | None = None,
                    cancelar: threading.Event | None = None) -> dict:
    avisar = progresso or (lambda _p, _e: None)
    aj = ollama.ajustes(con)
    avisar(0.05, "A IA está pensando nos próximos passos")
    bruto = ollama.gerar_json(aj["endereco"], aj["modelo"], SISTEMA_SUGESTOES, situacao(con), ESQUEMA_SUGESTOES,
                              contexto=min(aj["contexto"], 4096), tokens_esperados=300, cancelar=cancelar,
                              temperatura=0.5, progresso=lambda x: avisar(0.05 + 0.9 * x, "A IA está escrevendo"))
    sugestoes = []
    for s in bruto.get("sugestoes") or []:
        if isinstance(s, dict) and str(s.get("titulo") or "").strip():
            sugestoes.append({"titulo": str(s["titulo"]).strip()[:160], "motivo": str(s.get("motivo") or "").strip(),
                              "prioridade": s.get("prioridade") if s.get("prioridade") in tarefas.PESO else "media"})
    return {"sugestoes": sugestoes[:5], "data": date.today().isoformat()}
