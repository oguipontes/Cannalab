"""Tela Hoje: suas tarefas e as recomendações do dia, reunidas numa chamada.

As recomendações são regras simples (rápidas, sem IA): prazos de marcos e
tarefas, leitura (trabalhos parados, sem resumo da IA, ligados à etapa atual)
e cultivo (métricas fora da meta medidas de verdade, placas sem dados, espaço
sem registro no Diário). As sugestões da IA vêm à parte (fila da IA).
"""

from __future__ import annotations

import sqlite3
from datetime import date, datetime, timedelta

from cannalab.ia import fila, plano
from cannalab.nucleo.banco import escalar, linhas
from cannalab.projeto import marcos, tarefas


def _rec(tipo: str, nivel: str, titulo: str, texto: str, link: str | None = None, acao: str | None = None,
         chave: str | None = None) -> dict:
    """nivel: alerta | atencao | info. ``acao`` = rótulo do botão; ``link`` = rota da interface."""
    return {"tipo": tipo, "nivel": nivel, "titulo": titulo, "texto": texto, "link": link, "acao": acao,
            "chave": chave or f"{tipo}:{titulo}"}


def _prazos(con: sqlite3.Connection, hoje: date) -> list[dict]:
    recs = []
    for m in marcos.listar(con):
        if m["progresso"] >= 100 or m["dias_restantes"] is None:
            continue
        abertas = escalar(con, "SELECT COUNT(*) FROM tarefas WHERE marco_id = ? AND feita = 0", (m["id"],)) or 0
        extra = f" Faltam {abertas} tarefa{'s' if abertas != 1 else ''} dele." if abertas else ""
        if m["dias_restantes"] < 0:
            recs.append(_rec("prazos", "alerta", f"Marco atrasado: {m['titulo']}",
                             f"Era para {m['data_prevista']} ({-m['dias_restantes']} dias atrás), "
                             f"está em {m['progresso']}%.{extra}", "/projeto", "Ver plano", f"marco:{m['id']}"))
        elif m["dias_restantes"] <= 14:
            recs.append(_rec("prazos", "atencao", f"{m['titulo']} em {m['dias_restantes']} dias",
                             f"Prazo {m['data_prevista']}, progresso {m['progresso']}%.{extra}", "/projeto",
                             "Ver plano", f"marco:{m['id']}"))
    atrasadas = escalar(con, "SELECT COUNT(*) FROM tarefas WHERE feita = 0 AND prazo < ?", (hoje.isoformat(),)) or 0
    if atrasadas:
        recs.append(_rec("prazos", "alerta", f"{atrasadas} tarefa{'s' if atrasadas > 1 else ''} atrasada"
                         f"{'s' if atrasadas > 1 else ''}", "Reagende ou conclua para o plano não escorregar.",
                         chave="tarefas-atrasadas"))
    return recs


def _leitura(con: sqlite3.Connection, hoje: date) -> list[dict]:
    recs = []
    parados = linhas(con, """SELECT id, titulo, ultima_pagina, atualizado_em FROM obras WHERE status_leitura = 'lendo'
                             AND julianday('now') - julianday(atualizado_em) > 7 ORDER BY atualizado_em LIMIT 2""")
    for o in parados:
        dias = (hoje - datetime.fromisoformat(o["atualizado_em"]).date()).days
        recs.append(_rec("leitura", "info", f"Retomar: {o['titulo']}",
                         f"Parado há {dias} dias" + (f", na página {o['ultima_pagina']}." if o["ultima_pagina"]
                                                     else "."), f"/biblioteca/{o['id']}", "Abrir", f"parado:{o['id']}"))
    sem = linhas(con, """SELECT o.id, o.titulo FROM obras o
        WHERE EXISTS (SELECT 1 FROM arquivos a WHERE a.obra_id = o.id)
          AND NOT EXISTS (SELECT 1 FROM obra_analises x WHERE x.obra_id = o.id)
        ORDER BY o.favorito DESC, o.status_leitura = 'lendo' DESC, o.criado_em DESC LIMIT 3""")
    total_sem = escalar(con, """SELECT COUNT(*) FROM obras o
        WHERE EXISTS (SELECT 1 FROM arquivos a WHERE a.obra_id = o.id)
        AND NOT EXISTS (SELECT 1 FROM obra_analises x WHERE x.obra_id = o.id)""") or 0
    if sem:
        plural = "s" if total_sem > 1 else ""
        recs.append(_rec("leitura", "info", f"{total_sem} trabalho{plural} com PDF sem resumo da IA",
                         "Comece por: " + "; ".join(o["titulo"] for o in sem[:2]) + ".", f"/biblioteca/{sem[0]['id']}",
                         "Analisar", "sem-analise"))
    # Etapa atual do plano: trabalhos da biblioteca que combinam com o marco em andamento
    atual = next((m for m in marcos.listar(con) if m["progresso"] < 100 and (
        not m["data_inicio"] or m["data_inicio"] <= hoje.isoformat())), None)
    if atual:
        from cannalab.biblioteca import recomendacoes

        texto = " ".join(filter(None, [atual["titulo"], atual["descricao"]] + [
            t["titulo"] for t in tarefas.listar(con, marco_id=atual["id"], limite=10)]))
        ligados = [r for r in recomendacoes.via_biblioteca(con, texto=texto, limite=6)
                   if r.get("status_leitura") != "lido"][:3]
        if ligados:
            recs.append(_rec("leitura", "info", f"Para a etapa “{atual['titulo']}”",
                             "Da sua biblioteca: " + "; ".join(r["titulo"] for r in ligados) + ".",
                             f"/biblioteca/{ligados[0]['obra_id']}", "Abrir", f"etapa:{atual['id']}"))
    return recs


def _cultivo(con: sqlite3.Connection, hoje: date) -> list[dict]:
    recs = []
    # canais de sensor fora da meta agora
    for c in linhas(con, """SELECT c.id, c.nome, c.chave, c.estado, c.ultimo_valor, e.id AS espaco_id, e.nome AS espaco
                            FROM sensores_canais c JOIN espacos e ON e.id = c.espaco_id
                            WHERE c.ativo = 1 AND c.estado IN ('acima', 'abaixo')"""):
        recs.append(_rec("cultivo", "alerta", f"{c['nome'] or c['chave']} {c['estado']} da meta em {c['espaco']}",
                         f"Última leitura: {c['ultimo_valor']:g}." if c["ultimo_valor"] is not None else "",
                         f"/simulacao?espaco={c['espaco_id']}", "Ver espaço", f"canal:{c['id']}"))
    # placas ativas sem dados há mais de 1 hora
    for p in linhas(con, """SELECT id, nome, ultimo_contato FROM sensores_placas
                            WHERE ativa = 1 AND ultimo_contato IS NOT NULL
                            AND julianday('now', 'localtime') - julianday(ultimo_contato) > 1.0 / 24"""):
        recs.append(_rec("cultivo", "atencao", f"Placa “{p['nome']}” sem dados",
                         f"Último contato em {p['ultimo_contato'][:16].replace('T', ' ')}. Confira o cabo ou o Wi-Fi.",
                         f"/sensores?placa={p['id']}", "Abrir Sensores", f"placa:{p['id']}"))
    # espaços em cultivo sem registro no diário há 3+ dias
    for e in linhas(con, """SELECT e.id, e.nome,
                            (SELECT MAX(data) FROM diario_registros r WHERE r.espaco_id = e.id) AS ultimo
                            FROM espacos e WHERE e.fase IN ('germinacao', 'muda', 'vegetativo', 'floracao')
                            AND EXISTS (SELECT 1 FROM diario_registros r WHERE r.espaco_id = e.id)"""):
        dias = (hoje - datetime.fromisoformat(e["ultimo"]).date()).days if e["ultimo"] else None
        if dias is not None and dias >= 3:
            recs.append(_rec("cultivo", "info", f"Registrar no Diário: {e['nome']}",
                             f"O último registro foi há {dias} dias.", f"/diario?espaco={e['id']}&novo=1", "Registrar",
                             f"diario:{e['id']}"))
    # métricas medidas (não estimadas) fora da meta, de espaços com medição nas últimas 48 h
    limite = (datetime.now() - timedelta(hours=48)).isoformat(timespec="minutes")
    recentes = linhas(con, """SELECT id AS espaco_id FROM espacos e WHERE EXISTS (
                              SELECT 1 FROM espaco_medicoes m WHERE m.espaco_id = e.id AND m.data >= ?)""", (limite,))
    if recentes:
        from cannalab.simulacao import analise

        for r in recentes[:4]:
            a = analise.analisar(con, r["espaco_id"])
            fora = [m for m in a["metricas"] if m["origem"] == "medicao" and m["status"] in ("acima", "abaixo")]
            ja = {x["titulo"] for x in recs}
            fora = [m for m in fora if not any(m["rotulo"].lower() in t.lower() for t in ja)]
            if fora:
                recs.append(_rec("cultivo", "atencao", f"{a['espaco']['nome']}: {len(fora)} medição(ões) fora da meta",
                                 "; ".join(f"{m['rotulo']} {m['status']} ({m['valor']:g} {m['unidade']})"
                                           for m in fora[:3]) + ".",
                                 f"/simulacao?espaco={r['espaco_id']}", "Ver análise", f"metas:{r['espaco_id']}"))
    return recs


def montar(con: sqlite3.Connection) -> dict:
    hoje = date.today()
    pendentes = tarefas.listar(con)
    hoje_txt, fim_semana = hoje.isoformat(), (hoje + timedelta(days=7)).isoformat()
    grupos = {
        "atrasadas": [t for t in pendentes if t["prazo"] and t["prazo"] < hoje_txt],
        "hoje": [t for t in pendentes if t["prazo"] == hoje_txt],
        "semana": [t for t in pendentes if t["prazo"] and hoje_txt < t["prazo"] <= fim_semana],
        "depois": [t for t in pendentes if t["prazo"] and t["prazo"] > fim_semana],
        "sem_prazo": [t for t in pendentes if not t["prazo"]],
    }
    feitas_hoje = [t for t in tarefas.listar(con, feitas=True, limite=30) if (t["feita_em"] or "")[:10] == hoje_txt]
    sugestoes = fila.ultimo(con, "sugestoes", None)
    return {
        "data": hoje_txt,
        "tarefas": grupos,
        "feitas_hoje": feitas_hoje,
        "resumo_tarefas": tarefas.resumo(con),
        "recomendacoes": {"prazos": _prazos(con, hoje), "leitura": _leitura(con, hoje), "cultivo": _cultivo(con, hoje)},
        "sugestoes_ia": sugestoes,
        "projeto": plano.projeto(con),
    }
