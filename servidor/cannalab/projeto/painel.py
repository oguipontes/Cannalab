"""Painel: estatísticas da biblioteca e textos que EXPLICAM os números.

Cada bloco devolve os dados do gráfico e uma frase de interpretação calculada
a partir deles (ex.: "68% dos trabalhos são de 2020 em diante"; o ano é ajustável), para o painel
contar o que os dados dizem, não só mostrá-los.
"""

from __future__ import annotations

import sqlite3

from cannalab.nucleo.banco import escalar, linhas


def _pct(parte: float, total: float) -> int:
    return round(100 * parte / total) if total else 0


def _contagem(con: sqlite3.Connection, coluna: str, limite: int = 12) -> list[dict]:
    return linhas(con, f"""SELECT COALESCE(NULLIF(TRIM({coluna}), ''), 'não informado') AS nome, COUNT(*) AS total
        FROM obras GROUP BY 1 ORDER BY total DESC LIMIT ?""", (limite,))


def estatisticas(con: sqlite3.Connection, ano_recente: int | None = None) -> dict:
    """``ano_recente``: a partir de que ano um trabalho conta como recente (padrão: o das Configurações)."""
    if ano_recente is None:
        from cannalab.nucleo import configuracoes

        ano_recente = int(configuracoes.obter(con)["ano_recente"])
    total = escalar(con, "SELECT COUNT(*) FROM obras") or 0
    if total == 0:
        return {"total": 0, "ano_recente": ano_recente}

    status = {r["status_leitura"]: r["n"] for r in linhas(
        con, "SELECT status_leitura, COUNT(*) AS n FROM obras GROUP BY 1")}
    com_pdf = escalar(con, "SELECT COUNT(DISTINCT obra_id) FROM arquivos") or 0
    anotacoes = escalar(con, "SELECT COUNT(*) FROM anotacoes") or 0

    # Linha do tempo de publicação, sem buracos entre o primeiro e o último ano
    por_ano_bruto = {r["ano"]: r["total"] for r in linhas(
        con, "SELECT ano, COUNT(*) AS total FROM obras WHERE ano IS NOT NULL GROUP BY ano")}
    por_ano = [{"ano": a, "total": por_ano_bruto.get(a, 0)}
               for a in range(min(por_ano_bruto), max(por_ano_bruto) + 1)] if por_ano_bruto else []
    recentes = sum(v for a, v in por_ano_bruto.items() if a >= ano_recente)
    com_ano = sum(por_ano_bruto.values())
    mediana_ano = sorted(a for a, v in por_ano_bruto.items() for _ in range(v))[com_ano // 2] if com_ano else None

    por_nicho = linhas(con, """SELECT COALESCE(n.nome, 'Sem nicho') AS nome, COALESCE(n.cor, '#5b6560') AS cor,
        COUNT(*) AS total FROM obras o LEFT JOIN nichos n ON n.id = o.nicho_id GROUP BY 1, 2 ORDER BY total DESC""")
    por_tipo_estudo = _contagem(con, "tipo_estudo")
    por_pais = _contagem(con, "pais", 8)
    top_tags = linhas(con, """SELECT t.nome, t.cor, COUNT(*) AS total FROM obras_tags ot JOIN tags t ON t.id = ot.tag_id
        GROUP BY t.id ORDER BY total DESC LIMIT 12""")
    top_autores = linhas(con, """SELECT a.nome, COUNT(*) AS total
        FROM obras_autores oa JOIN autores a ON a.id = oa.autor_id
        GROUP BY a.id HAVING total > 0 ORDER BY total DESC, a.nome LIMIT 8""")
    top_periodicos = linhas(con, """SELECT periodico AS nome, COUNT(*) AS total FROM obras
        WHERE periodico IS NOT NULL AND periodico != '' GROUP BY periodico ORDER BY total DESC LIMIT 6""")

    # Mapa de lacunas: nicho x tipo de estudo
    celulas = linhas(con, """SELECT COALESCE(n.nome, 'Sem nicho') AS nicho,
        COALESCE(NULLIF(o.tipo_estudo, ''), 'não informado') AS tipo, COUNT(*) AS total
        FROM obras o LEFT JOIN nichos n ON n.id = o.nicho_id GROUP BY 1, 2""")
    nichos_mapa = sorted({c["nicho"] for c in celulas})
    tipos_mapa = sorted({c["tipo"] for c in celulas})
    lacunas = [{"nicho": n, "tipo": t} for n in nichos_mapa for t in tipos_mapa
               if not any(c["nicho"] == n and c["tipo"] == t for c in celulas)]

    # Atividade: trabalhos adicionados por mês (últimos 12 meses com registro)
    atividade = linhas(con, """SELECT strftime('%Y-%m', criado_em) AS mes, COUNT(*) AS total FROM obras
        GROUP BY mes ORDER BY mes DESC LIMIT 12""")[::-1]

    # ---- interpretações ----------------------------------------------------
    lidos = status.get("lido", 0)
    insights = [{
        "titulo": "Progresso de leitura",
        "texto": f"{_pct(lidos, total)}% dos {total} trabalhos já foram lidos; "
                 f"{status.get('lendo', 0)} em andamento e {status.get('a ler', 0)} na fila.",
        "tom": "bom" if _pct(lidos, total) >= 50 else "neutro",
    }]
    if com_ano:
        insights.append({
            "titulo": "Atualidade da base",
            "texto": f"{_pct(recentes, com_ano)}% dos trabalhos são de {ano_recente} em diante "
                     f"(ano mediano: {mediana_ano}). "
                     + ("Sua base é recente." if _pct(recentes, com_ano) >= 50
                        else "Vale buscar estudos mais recentes."),
            "tom": "bom" if _pct(recentes, com_ano) >= 50 else "alerta",
        })
    if por_nicho:
        maior = por_nicho[0]
        insights.append({
            "titulo": "Foco temático",
            "texto": f"'{maior['nome']}' concentra {_pct(maior['total'], total)}% da biblioteca "
                     f"({maior['total']} trabalhos).",
            "tom": "neutro",
        })
        fracos = [n["nome"] for n in por_nicho if n["total"] == 1 and n["nome"] != "Sem nicho"]
        if fracos:
            insights.append({
                "titulo": "Pouca evidência",
                "texto": f"{len(fracos)} {'nichos' if len(fracos) > 1 else 'nicho'} com um único trabalho: "
                         f"{', '.join(fracos[:3])}{' e outros' if len(fracos) > 3 else ''}. "
                         "Bons alvos para novas buscas.",
                "tom": "alerta",
            })
    if por_pais and por_pais[0]["nome"] != "não informado":
        insights.append({
            "titulo": "Origem dos estudos",
            "texto": f"{por_pais[0]['nome']} lidera com {_pct(por_pais[0]['total'], total)}% dos trabalhos.",
            "tom": "neutro",
        })
    insights.append({
        "titulo": "PDFs e anotações",
        "texto": f"{_pct(com_pdf, total)}% dos trabalhos têm PDF anexado; {anotacoes} "
                 f"{'anotação feita' if anotacoes == 1 else 'anotações feitas'} até agora.",
        "tom": "bom" if _pct(com_pdf, total) >= 70 else "alerta",
    })

    return {
        "total": total,
        "ano_recente": ano_recente,
        "recentes": recentes,
        "status": {"lido": lidos, "lendo": status.get("lendo", 0), "a ler": status.get("a ler", 0)},
        "com_pdf": com_pdf,
        "anotacoes": anotacoes,
        "autores": escalar(con, "SELECT COUNT(*) FROM autores"),
        "periodicos": escalar(con, "SELECT COUNT(DISTINCT periodico) FROM obras WHERE periodico IS NOT NULL"),
        "favoritos": escalar(con, "SELECT COUNT(*) FROM obras WHERE favorito = 1"),
        "ano_min": min(por_ano_bruto) if por_ano_bruto else None,
        "ano_max": max(por_ano_bruto) if por_ano_bruto else None,
        "por_ano": por_ano,
        "por_nicho": por_nicho,
        "por_tipo_estudo": por_tipo_estudo,
        "por_pais": por_pais,
        "top_tags": top_tags,
        "top_autores": top_autores,
        "top_periodicos": top_periodicos,
        "mapa": {"nichos": nichos_mapa, "tipos": tipos_mapa, "celulas": celulas, "lacunas": lacunas},
        "atividade": atividade,
        "insights": insights,
    }
