"""Recomendações de trabalhos e autores parecidos com um trabalho (ou com o tema do projeto).

Fontes:
- OpenAlex: trabalhos relacionados, os que este cita e os que citam este (base aberta, sem chave;
  com a chave gratuita opcional a cota diária é maior);
- Semantic Scholar: recomendações por semelhança de conteúdo;
- SciELO: trabalhos do SciELO Brasil (DOI 10.1590), buscados pelo OpenAlex com as palavras-chave;
- sua biblioteca: trabalhos que você já tem com as mesmas palavras (funciona sem internet).

Só vão para a internet o DOI, o título e as palavras-chave do trabalho. As respostas
ficam guardadas por 7 dias (``cache_web``) para não repetir consultas.
"""

from __future__ import annotations

import json
import math
import sqlite3
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import httpx

from cannalab import __version__
from cannalab.biblioteca import textos
from cannalab.nucleo import configuracoes
from cannalab.nucleo.banco import conectar, linha, linhas
from cannalab.nucleo.normalizacao import normalizar_doi

OPENALEX = "https://api.openalex.org"
SEMANTIC = "https://api.semanticscholar.org"
CABECALHOS = {"User-Agent": f"Cannalab/{__version__} (aplicativo de pesquisa academica)"}
VALIDADE = timedelta(days=7)
FONTES = ("openalex", "semantic", "scielo", "biblioteca")
_CAMPOS_OA = "id,doi,title,publication_year,authorships,primary_location,cited_by_count,abstract_inverted_index"


class ErroFonte(Exception):
    pass


def _agora_utc() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)  # mesmo formato do CURRENT_TIMESTAMP do SQLite


# ---------------------------------------------------------------------------
# Acesso à internet (com cache)
# ---------------------------------------------------------------------------
def _get_json(con: sqlite3.Connection, url: str, params: dict | None = None, *, nome: str) -> dict:
    chave = url + "?" + json.dumps(params or {}, sort_keys=True)
    guardado = linha(con, "SELECT resposta, criado_em FROM cache_web WHERE chave = ?", (chave,))
    if guardado and datetime.fromisoformat(guardado["criado_em"]) > _agora_utc() - VALIDADE:
        return json.loads(guardado["resposta"])
    try:
        r = httpx.get(url, params=params, headers=CABECALHOS, timeout=15, follow_redirects=True)
    except httpx.HTTPError as erro:
        raise ErroFonte(f"Sem acesso ao {nome} (verifique a internet)") from erro
    if r.status_code == 429:
        raise ErroFonte(f"O {nome} pediu para esperar (muitas consultas). Tente de novo em alguns minutos.")
    if r.status_code == 404:
        dados: dict = {}
    elif r.status_code >= 400:
        raise ErroFonte(f"O {nome} respondeu {r.status_code}")
    else:
        dados = r.json()
    with con:
        con.execute("INSERT OR REPLACE INTO cache_web (chave, resposta, criado_em) VALUES (?, ?, ?)",
                    (chave, json.dumps(dados), _agora_utc().isoformat(timespec="seconds")))
    return dados


def limpar_cache(con: sqlite3.Connection) -> int:
    limite = (_agora_utc() - VALIDADE).isoformat(timespec="seconds")
    with con:
        return con.execute("DELETE FROM cache_web WHERE criado_em < ?", (limite,)).rowcount


# ---------------------------------------------------------------------------
# OpenAlex e SciELO
# ---------------------------------------------------------------------------
def _params_oa(con: sqlite3.Connection, extra: dict) -> dict:
    chave = (configuracoes.obter(con).get("openalex_chave") or "").strip()
    return {**extra, **({"api_key": chave} if chave else {})}


def _resumo_oa(indice: dict | None) -> str | None:
    if not indice:
        return None
    posicoes = [(p, palavra) for palavra, ps in indice.items() for p in ps]
    return " ".join(p for _, p in sorted(posicoes))[:1500] or None


def _de_openalex(w: dict, fonte: str, motivo: str) -> dict:
    local = w.get("primary_location") or {}
    autores = [{"nome": (a.get("author") or {}).get("display_name"), "id": (a.get("author") or {}).get("id"),
                "instituicao": ((a.get("institutions") or [{}])[0] or {}).get("display_name")}
               for a in w.get("authorships") or [] if (a.get("author") or {}).get("display_name")]
    return {
        "titulo": w.get("title") or "", "ano": w.get("publication_year"), "doi": normalizar_doi(w.get("doi")),
        "autores": autores, "periodico": ((local.get("source") or {}).get("display_name")),
        "resumo": _resumo_oa(w.get("abstract_inverted_index")), "citacoes": w.get("cited_by_count") or 0,
        "url": w.get("doi") or local.get("landing_page_url") or w.get("id"), "fonte": fonte, "motivo": motivo,
        "acesso_aberto": bool(local.get("is_oa")), "pdf": local.get("pdf_url"),
    }


def _obra_openalex(con: sqlite3.Connection, doi: str | None, titulo: str) -> dict | None:
    if doi:
        w = _get_json(con, f"{OPENALEX}/works/doi:{doi}", _params_oa(con, {}), nome="OpenAlex")
        if w.get("id"):
            return w
    if titulo:
        r = _get_json(con, f"{OPENALEX}/works", _params_oa(con, {"search": titulo[:250], "per_page": 1}),
                      nome="OpenAlex")
        for w in r.get("results") or []:
            alvo, achado = set(textos.palavras(titulo)), set(textos.palavras(w.get("title") or ""))
            if alvo and len(alvo & achado) / len(alvo) >= 0.7:
                return w
    return None


def _lote_openalex(con: sqlite3.Connection, ids: list[str], fonte: str, motivo: str) -> list[dict]:
    ids = [i.rsplit("/", 1)[-1] for i in ids if i][:25]
    if not ids:
        return []
    r = _get_json(con, f"{OPENALEX}/works", _params_oa(con, {
        "filter": "openalex_id:" + "|".join(ids), "per_page": len(ids), "select": _CAMPOS_OA}), nome="OpenAlex")
    return [_de_openalex(w, fonte, motivo) for w in r.get("results") or [] if w.get("title")]


def via_openalex(con: sqlite3.Connection, doi: str | None, titulo: str) -> list[dict]:
    w = _obra_openalex(con, doi, titulo)
    if not w:
        return []
    saida = _lote_openalex(con, w.get("related_works") or [], "openalex", "parecido")
    saida += _lote_openalex(con, (w.get("referenced_works") or [])[:15], "openalex", "citado por este")
    citam = _get_json(con, f"{OPENALEX}/works", _params_oa(con, {
        "filter": f"cites:{w['id'].rsplit('/', 1)[-1]}", "sort": "cited_by_count:desc", "per_page": 10,
        "select": _CAMPOS_OA}), nome="OpenAlex")
    saida += [_de_openalex(x, "openalex", "cita este") for x in citam.get("results") or [] if x.get("title")]
    return saida


def via_scielo(con: sqlite3.Connection, termos: str) -> list[dict]:
    if not termos.strip():
        return []
    r = _get_json(con, f"{OPENALEX}/works", _params_oa(con, {
        "search": termos[:250], "filter": "doi_starts_with:10.1590", "per_page": 10, "select": _CAMPOS_OA}),
        nome="OpenAlex (SciELO)")
    return [_de_openalex(w, "scielo", "mesmo tema") for w in r.get("results") or [] if w.get("title")]


def busca_openalex(con: sqlite3.Connection, termos: str, limite: int = 12) -> list[dict]:
    """Trabalhos mais citados sobre um tema (usado para o tema do projeto)."""
    r = _get_json(con, f"{OPENALEX}/works", _params_oa(con, {
        "search": termos[:250], "per_page": limite, "select": _CAMPOS_OA}), nome="OpenAlex")
    return [_de_openalex(w, "openalex", "mesmo tema") for w in r.get("results") or [] if w.get("title")]


# ---------------------------------------------------------------------------
# Semantic Scholar
# ---------------------------------------------------------------------------
_CAMPOS_S2 = "title,year,externalIds,authors,citationCount,venue,abstract,url,openAccessPdf"


def _de_semantic(p: dict, motivo: str) -> dict:
    doi = normalizar_doi((p.get("externalIds") or {}).get("DOI"))
    return {
        "titulo": p.get("title") or "", "ano": p.get("year"), "doi": doi,
        "autores": [{"nome": a.get("name"), "id": a.get("authorId"), "instituicao": None}
                    for a in p.get("authors") or [] if a.get("name")],
        "periodico": p.get("venue") or None, "resumo": (p.get("abstract") or None),
        "citacoes": p.get("citationCount") or 0, "url": (f"https://doi.org/{doi}" if doi else p.get("url")),
        "fonte": "semantic", "motivo": motivo, "acesso_aberto": bool(p.get("openAccessPdf")),
        "pdf": (p.get("openAccessPdf") or {}).get("url"),
    }


def via_semantic(con: sqlite3.Connection, doi: str | None, titulo: str) -> list[dict]:
    alvo = f"DOI:{doi}" if doi else None
    if not alvo and titulo:
        r = _get_json(con, f"{SEMANTIC}/graph/v1/paper/search", {"query": titulo[:250], "limit": 1, "fields": "title"},
                      nome="Semantic Scholar")
        achados = r.get("data") or []
        if achados and set(textos.palavras(titulo)) and len(
                set(textos.palavras(titulo)) & set(textos.palavras(achados[0].get("title") or ""))) / len(
                set(textos.palavras(titulo))) >= 0.7:
            alvo = achados[0]["paperId"]
    if not alvo:
        return []
    r = _get_json(con, f"{SEMANTIC}/recommendations/v1/papers/forpaper/{alvo}",
                  {"limit": 12, "fields": _CAMPOS_S2}, nome="Semantic Scholar")
    return [_de_semantic(p, "parecido") for p in r.get("recommendedPapers") or [] if p.get("title")]


def busca_semantic(con: sqlite3.Connection, termos: str, limite: int = 10) -> list[dict]:
    r = _get_json(con, f"{SEMANTIC}/graph/v1/paper/search", {"query": termos[:250], "limit": limite,
                                                             "fields": _CAMPOS_S2}, nome="Semantic Scholar")
    return [_de_semantic(p, "mesmo tema") for p in r.get("data") or [] if p.get("title")]


# ---------------------------------------------------------------------------
# Sua biblioteca (sem internet): semelhança de palavras (TF-IDF)
# ---------------------------------------------------------------------------
def _documentos(con: sqlite3.Connection) -> dict[int, list[str]]:
    docs: dict[int, list[str]] = {}
    for o in linhas(con, """SELECT o.id, o.titulo, o.resumo, n.nome AS nicho,
            (SELECT group_concat(t.nome, ' ') FROM obras_tags ot JOIN tags t ON t.id = ot.tag_id
             WHERE ot.obra_id = o.id)
                AS tags,
            a.palavras_chave, a.objetivo, a.resultados
            FROM obras o LEFT JOIN nichos n ON n.id = o.nicho_id LEFT JOIN obra_analises a ON a.obra_id = o.id"""):
        chaves = " ".join(json.loads(o["palavras_chave"] or "[]"))
        texto = " ".join(filter(None, [o["titulo"], o["titulo"], o["resumo"], o["nicho"], o["tags"], chaves, chaves,
                                       o["objetivo"], o["resultados"]]))
        docs[o["id"]] = textos.palavras(texto)
    return docs


def _vetores(docs: dict[int, list[str]]) -> dict[int, dict[str, float]]:
    n = len(docs)
    df = Counter(p for ps in docs.values() for p in set(ps))
    vetores = {}
    for i, ps in docs.items():
        tf = Counter(ps)
        v = {p: (1 + math.log(c)) * math.log((n + 1) / (df[p] + 0.5)) for p, c in tf.items()}
        norma = math.sqrt(sum(x * x for x in v.values())) or 1
        vetores[i] = {p: x / norma for p, x in v.items()}
    return vetores


def _cosseno(a: dict[str, float], b: dict[str, float]) -> float:
    if len(a) > len(b):
        a, b = b, a
    return sum(x * b.get(p, 0) for p, x in a.items())


def via_biblioteca(con: sqlite3.Connection, obra_id: int | None = None, texto: str | None = None,
                   limite: int = 8) -> list[dict]:
    docs = _documentos(con)
    if obra_id is not None and obra_id not in docs:
        return []
    if texto:
        docs[-1] = textos.palavras(texto)
    vetores = _vetores(docs)
    alvo = vetores[-1 if texto else obra_id]
    notas = sorted(((_cosseno(alvo, v), i) for i, v in vetores.items() if i not in (obra_id, -1)), reverse=True)
    ids = [i for nota, i in notas[:limite] if nota >= 0.08]
    if not ids:
        return []
    por_id = {o["id"]: o for o in linhas(con, f"""SELECT o.id, o.titulo, o.ano, o.doi, o.periodico, o.status_leitura,
        (SELECT group_concat(a.nome, '; ') FROM obras_autores oa JOIN autores a ON a.id = oa.autor_id
         WHERE oa.obra_id = o.id) AS autores FROM obras o WHERE o.id IN ({','.join('?' * len(ids))})""", ids)}
    nota_de = dict((i, n) for n, i in notas)
    return [{"titulo": por_id[i]["titulo"], "ano": por_id[i]["ano"], "doi": por_id[i]["doi"],
             "autores": [{"nome": a, "id": None, "instituicao": None} for a in (por_id[i]["autores"] or "").split("; ")
                         if a],
             "periodico": por_id[i]["periodico"], "resumo": None, "citacoes": None, "url": None,
             "fonte": "biblioteca", "motivo": "na sua biblioteca", "obra_id": i, "status_leitura":
             por_id[i]["status_leitura"], "semelhanca": round(nota_de[i], 3)} for i in ids if i in por_id]


# ---------------------------------------------------------------------------
# Juntando tudo
# ---------------------------------------------------------------------------
def _termos(con: sqlite3.Connection, obra: dict) -> str:
    analise = linha(con, "SELECT palavras_chave FROM obra_analises WHERE obra_id = ?", (obra["id"],))
    chaves = json.loads(analise["palavras_chave"]) if analise else []
    if chaves:
        return " ".join(chaves[:5])
    contagem = Counter(textos.palavras(obra["titulo"]))
    return " ".join(p for p, _ in contagem.most_common(6))


def _juntar(listas: list[list[dict]], meus_dois: dict[str, int], meus_titulos: dict[str, int]) -> list[dict]:
    """Tira repetidos (mesmo DOI ou título), soma os motivos e marca o que você já tem."""
    por_chave: dict[str, dict] = {}
    for lista in listas:
        for r in lista:
            chave = r["doi"] or textos.sem_acento(r["titulo"].lower())[:90]
            if chave in por_chave:
                existente = por_chave[chave]
                existente["fontes"] = sorted(set(existente["fontes"]) | {r["fonte"]})
                existente["motivos"] = sorted(set(existente["motivos"]) | {r["motivo"]})
                existente["citacoes"] = max(existente["citacoes"] or 0, r["citacoes"] or 0)
                existente["resumo"] = existente["resumo"] or r["resumo"]
                continue
            r = {**r, "fontes": [r["fonte"]], "motivos": [r["motivo"]]}
            if r["fonte"] != "biblioteca":
                r["obra_id"] = (meus_dois.get(r["doi"]) if r["doi"] else None) or meus_titulos.get(
                    textos.sem_acento(r["titulo"].lower())[:90])
            por_chave[chave] = r
    saida = list(por_chave.values())
    # mais fontes concordando + mais citado primeiro; o que já está na biblioteca vai para o fim
    saida.sort(key=lambda r: (r["fonte"] != "biblioteca" and r.get("obra_id") is not None,
                              -len(r["fontes"]) - len(r["motivos"]), -(r["citacoes"] or 0)))
    return saida


def _autores(recs: list[dict], ignorar: set[str]) -> list[dict]:
    """Autores que mais aparecem nas recomendações (quem pesquisa o mesmo tema)."""
    contagem: dict[str, dict] = {}
    for r in recs:
        if r["fonte"] == "biblioteca":
            continue
        for a in r["autores"][:6]:
            nome = a["nome"]
            if not nome or textos.sem_acento(nome.lower()) in ignorar:
                continue
            c = contagem.setdefault(nome, {"nome": nome, "id": a.get("id"), "instituicao": a.get("instituicao"),
                                           "trabalhos": 0, "citacoes": 0, "exemplos": []})
            c["trabalhos"] += 1
            c["citacoes"] += r["citacoes"] or 0
            c["instituicao"] = c["instituicao"] or a.get("instituicao")
            if len(c["exemplos"]) < 3:
                c["exemplos"].append(r["titulo"])
    return sorted((a for a in contagem.values() if a["trabalhos"] >= 2),
                  key=lambda a: (-a["trabalhos"], -a["citacoes"]))[:10]


def _meus(con: sqlite3.Connection) -> tuple[dict[str, int], dict[str, int]]:
    obras = linhas(con, "SELECT id, doi, titulo FROM obras")
    return ({o["doi"]: o["id"] for o in obras if o["doi"]},
            {textos.sem_acento(o["titulo"].lower())[:90]: o["id"] for o in obras})


def _rodar(tarefas: dict) -> tuple[dict[str, list], dict[str, str]]:
    """Consulta as fontes em paralelo, cada uma com a sua conexão."""
    resultados, erros = {}, {}

    def uma(nome, funcao):
        con = conectar()
        try:
            return nome, funcao(con), None
        except ErroFonte as erro:
            return nome, [], str(erro)
        except (httpx.HTTPError, ValueError, KeyError) as erro:
            return nome, [], f"Falha no {nome}: {erro}"
        finally:
            con.close()

    with ThreadPoolExecutor(max_workers=4) as ex:
        for nome, lista, erro in ex.map(lambda item: uma(*item), tarefas.items()):
            resultados[nome] = lista
            if erro:
                erros[nome] = erro
    return resultados, erros


def para_obra(con: sqlite3.Connection, obra_id: int, fontes: list[str] | None = None) -> dict:
    obra = linha(con, "SELECT id, titulo, doi FROM obras WHERE id = ?", (obra_id,))
    if not obra:
        raise KeyError(obra_id)
    fontes = [f for f in (fontes or FONTES) if f in FONTES]
    termos = _termos(con, obra)
    tarefas = {}
    if "openalex" in fontes:
        tarefas["openalex"] = lambda c: via_openalex(c, obra["doi"], obra["titulo"])
    if "semantic" in fontes:
        tarefas["semantic"] = lambda c: via_semantic(c, obra["doi"], obra["titulo"])
    if "scielo" in fontes:
        tarefas["scielo"] = lambda c: via_scielo(c, termos)
    if "biblioteca" in fontes:
        tarefas["biblioteca"] = lambda c: via_biblioteca(c, obra_id)
    resultados, erros = _rodar(tarefas)
    meus_doi, meus_titulos = _meus(con)
    if obra["doi"]:
        meus_doi.pop(obra["doi"], None)
    juntos = [r for r in _juntar([resultados.get(f, []) for f in FONTES], meus_doi, meus_titulos)
              if r.get("obra_id") != obra_id and (not obra["doi"] or r["doi"] != obra["doi"])]
    proprios = {textos.sem_acento(a["nome"].lower()) for a in linhas(con, """SELECT a.nome FROM obras_autores oa
        JOIN autores a ON a.id = oa.autor_id WHERE oa.obra_id = ?""", (obra_id,))}
    return {"obras": juntos[:40], "autores": _autores(juntos, proprios), "erros": erros, "termos": termos,
            "contagem": {f: len(resultados.get(f, [])) for f in fontes}}


def para_tema(con: sqlite3.Connection, texto: str, fontes: list[str] | None = None) -> dict:
    """Recomendações para um tema (o do projeto, ou o que você digitar)."""
    fontes = [f for f in (fontes or FONTES) if f in FONTES]
    tarefas = {}
    if "openalex" in fontes:
        tarefas["openalex"] = lambda c: busca_openalex(c, texto)
    if "semantic" in fontes:
        tarefas["semantic"] = lambda c: busca_semantic(c, texto)
    if "scielo" in fontes:
        tarefas["scielo"] = lambda c: via_scielo(c, texto)
    if "biblioteca" in fontes:
        tarefas["biblioteca"] = lambda c: via_biblioteca(c, texto=texto)
    resultados, erros = _rodar(tarefas)
    meus_doi, meus_titulos = _meus(con)
    juntos = _juntar([resultados.get(f, []) for f in FONTES], meus_doi, meus_titulos)
    return {"obras": juntos[:40], "autores": _autores(juntos, set()), "erros": erros, "termos": texto,
            "contagem": {f: len(resultados.get(f, [])) for f in fontes}}
