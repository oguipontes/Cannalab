"""Biblioteca: a "alma" do Cannalab.

Trabalhos (obras) com autores, nicho, etiquetas, coleções, status de leitura,
favoritos, avaliação e notas. As rotas da API chamam estas funções; nenhuma
outra parte do app escreve SQL sobre obras.

Busca: índice FTS5 (texto completo) com prefixos e sem acentos, então digitar
"ilum led" encontra "Iluminação com LEDs" instantaneamente, mesmo com milhares
de trabalhos.
"""

from __future__ import annotations

import json
import re
import sqlite3

from cannalab.nucleo.banco import escalar, linha, linhas
from cannalab.nucleo.normalizacao import (
    converter_ano,
    gerar_chave,
    normalizar_autor,
    normalizar_doi,
    normalizar_etiqueta,
)

# Paleta pastel usada para dar cor automática a novos nichos, etiquetas e coleções
PALETA = ["#9ed8b4", "#b8d8f0", "#d7c4f0", "#f6e3a1", "#f5c2c7", "#a8e0d8", "#f8cfa9", "#c9e4a6"]

# Campos simples da tabela obras que podem ser gravados diretamente
CAMPOS_OBRA = (
    "titulo", "ano", "data_publicacao", "doi", "url", "periodico", "editora", "resumo",
    "tipo_documento", "tipo_estudo", "pais", "idioma", "nicho_id",
    "status_leitura", "favorito", "avaliacao", "ultima_pagina", "referencia",
)
TAXONOMIAS = {"nichos": "nichos", "tags": "tags", "colecoes": "colecoes"}
ORDENACOES = {
    "recentes": "o.criado_em DESC, o.id DESC",
    "atualizados": "o.atualizado_em DESC",
    "titulo": "o.titulo COLLATE NOCASE",
    "ano": "o.ano IS NULL, o.ano DESC",
    "avaliacao": "o.avaliacao DESC, o.titulo COLLATE NOCASE",
}


class ObraDuplicada(Exception):
    """Já existe um trabalho com o mesmo DOI (ou mesmo título e ano)."""

    def __init__(self, obra_id: int):
        super().__init__(f"Trabalho já existe na biblioteca (id {obra_id})")
        self.obra_id = obra_id


# ---------------------------------------------------------------------------
# Nomes com cor (nichos, etiquetas, coleções) e autores
# ---------------------------------------------------------------------------
def _cor_automatica(con: sqlite3.Connection, tabela: str) -> str:
    return PALETA[escalar(con, f"SELECT COUNT(*) FROM {tabela}") % len(PALETA)]


def obter_ou_criar(con: sqlite3.Connection, tabela: str, nome: str) -> int:
    """Id de um nome (autores/tags/nichos/colecoes), criando se não existir."""
    existente = escalar(con, f"SELECT id FROM {tabela} WHERE nome = ? COLLATE NOCASE", (nome,))
    if existente:
        return int(existente)
    if tabela == "autores":
        return int(con.execute("INSERT INTO autores (nome) VALUES (?)", (nome,)).lastrowid)
    cor = _cor_automatica(con, tabela)
    return int(con.execute(f"INSERT INTO {tabela} (nome, cor) VALUES (?, ?)", (nome, cor)).lastrowid)


# ---------------------------------------------------------------------------
# Preparação dos dados recebidos
# ---------------------------------------------------------------------------
def preparar(dados: dict) -> dict:
    """Normaliza o que veio da interface ou da importação antes de gravar."""
    d = {k: v for k, v in dados.items() if v is not None}
    for k, v in list(d.items()):
        if isinstance(v, str):
            d[k] = v.strip() or None
    if "titulo" in d and d["titulo"]:
        d["titulo"] = " ".join(d["titulo"].split())
    if "doi" in d:
        d["doi"] = normalizar_doi(d["doi"])
    if not d.get("ano") and d.get("data_publicacao"):
        d["ano"] = converter_ano(d["data_publicacao"])
    if "autores" in d:
        d["autores"] = [a for a in (normalizar_autor(x) for x in d["autores"]) if a]
    if "tags" in d:
        d["tags"] = list(dict.fromkeys(normalizar_etiqueta(t) for t in d["tags"] if str(t).strip()))
    if "colecoes" in d:
        d["colecoes"] = list(dict.fromkeys(c.strip() for c in d["colecoes"] if str(c).strip()))
    if "favorito" in d:
        d["favorito"] = int(bool(d["favorito"]))
    return d


def _resolver_nicho(con: sqlite3.Connection, d: dict) -> None:
    """Aceita 'nicho' por nome (cria se preciso) ou 'nicho_id' direto."""
    if "nicho" in d:
        nome = d.pop("nicho")
        d["nicho_id"] = obter_ou_criar(con, "nichos", nome) if nome else None


def _definir_relacoes(con: sqlite3.Connection, obra_id: int, d: dict, substituir: bool) -> None:
    """Grava autores, etiquetas e coleções. ``substituir`` troca a lista inteira."""
    if "autores" in d:
        if substituir:
            con.execute("DELETE FROM obras_autores WHERE obra_id = ?", (obra_id,))
        for ordem, nome in enumerate(d["autores"], start=1):
            con.execute("INSERT OR IGNORE INTO obras_autores VALUES (?, ?, ?)",
                        (obra_id, obter_ou_criar(con, "autores", nome), ordem))
    for chave, tabela, ligacao, coluna in (("tags", "tags", "obras_tags", "tag_id"),
                                           ("colecoes", "colecoes", "obras_colecoes", "colecao_id")):
        if chave in d:
            if substituir:
                con.execute(f"DELETE FROM {ligacao} WHERE obra_id = ?", (obra_id,))
            for nome in d[chave]:
                con.execute(f"INSERT OR IGNORE INTO {ligacao} (obra_id, {coluna}) VALUES (?, ?)",
                            (obra_id, obter_ou_criar(con, tabela, nome)))


def atualizar_indice(con: sqlite3.Connection, obra_id: int) -> None:
    """Reescreve a linha do trabalho no índice de busca (rowid = id da obra)."""
    con.execute("DELETE FROM busca WHERE rowid = ?", (obra_id,))
    dados = linha(con, """
        SELECT o.titulo, o.resumo, o.periodico,
          (SELECT group_concat(a.nome, ' ') FROM obras_autores oa JOIN autores a ON a.id = oa.autor_id
            WHERE oa.obra_id = o.id) AS autores,
          COALESCE((SELECT group_concat(t.nome, ' ') FROM obras_tags ot JOIN tags t ON t.id = ot.tag_id
            WHERE ot.obra_id = o.id), '') || ' ' || COALESCE(n.nome, '') AS etiquetas
        FROM obras o LEFT JOIN nichos n ON n.id = o.nicho_id WHERE o.id = ?""", (obra_id,))
    if dados:
        con.execute("INSERT INTO busca (rowid, titulo, autores, resumo, periodico, etiquetas) VALUES (?,?,?,?,?,?)",
                    (obra_id, dados["titulo"], dados["autores"], dados["resumo"], dados["periodico"],
                     dados["etiquetas"]))


def reconstruir_indice(con: sqlite3.Connection) -> None:
    con.execute("DELETE FROM busca")
    for (obra_id,) in con.execute("SELECT id FROM obras").fetchall():
        atualizar_indice(con, obra_id)


# ---------------------------------------------------------------------------
# Criar, atualizar, mesclar, excluir
# ---------------------------------------------------------------------------
def criar_obra(con: sqlite3.Connection, dados: dict) -> int:
    """Cria um trabalho. Levanta ObraDuplicada se o DOI/título+ano já existir."""
    d = preparar(dados)
    if not d.get("titulo"):
        raise ValueError("O título é obrigatório")
    _resolver_nicho(con, d)
    chave = gerar_chave(d.get("doi"), d["titulo"], d.get("ano"))
    existente = escalar(con, "SELECT id FROM obras WHERE chave = ?", (chave,))
    if existente:
        raise ObraDuplicada(int(existente))
    campos = [c for c in CAMPOS_OBRA if c in d]
    obra_id = int(con.execute(
        f"INSERT INTO obras (chave, {', '.join(campos)}) VALUES (?{', ?' * len(campos)})",
        [chave, *(d[c] for c in campos)],
    ).lastrowid)
    _definir_relacoes(con, obra_id, d, substituir=True)
    atualizar_indice(con, obra_id)
    return obra_id


def atualizar_obra(con: sqlite3.Connection, obra_id: int, dados: dict) -> None:
    """Atualiza só os campos enviados. Listas enviadas substituem as anteriores.

    Campos enviados como null são limpos (ex.: apagar o DOI).
    """
    nulos = {k for k, v in dados.items() if v is None and k in CAMPOS_OBRA and k != "titulo"}
    if "nicho" in dados and dados["nicho"] is None and dados.get("nicho_id") is None:
        nulos.add("nicho_id")  # a interface limpa o nicho pelo nome, não pelo id
    d = preparar(dados)
    _resolver_nicho(con, d)
    atual = linha(con, "SELECT titulo, doi, ano FROM obras WHERE id = ?", (obra_id,))
    if atual is None:
        raise KeyError(obra_id)
    novo = {**atual, **{k: d.get(k) for k in ("titulo", "doi", "ano") if k in d or k in nulos}}
    chave = gerar_chave(novo["doi"], novo["titulo"], novo["ano"])
    outro = escalar(con, "SELECT id FROM obras WHERE chave = ? AND id != ?", (chave, obra_id))
    if outro:
        raise ObraDuplicada(int(outro))
    valores = {c: d[c] for c in CAMPOS_OBRA if c in d} | {c: None for c in nulos}
    atribuicoes = ", ".join(f"{c} = ?" for c in valores)
    con.execute(
        f"UPDATE obras SET chave = ?, {atribuicoes + ', ' if atribuicoes else ''}"
        "atualizado_em = CURRENT_TIMESTAMP WHERE id = ?",
        [chave, *valores.values(), obra_id],
    )
    _definir_relacoes(con, obra_id, d, substituir=True)
    atualizar_indice(con, obra_id)


def mesclar_obra(con: sqlite3.Connection, dados: dict) -> tuple[int, bool]:
    """Usado na importação em lote: cria, ou completa um trabalho existente sem apagar nada.

    Returns: (id, True se foi criado agora)
    """
    d = preparar(dados)
    chave = gerar_chave(d.get("doi"), d.get("titulo", ""), d.get("ano"))
    existente = escalar(con, "SELECT id FROM obras WHERE chave = ?", (chave,))
    if existente is None:
        return criar_obra(con, dados), True
    obra_id = int(existente)
    _resolver_nicho(con, d)
    campos = [c for c in CAMPOS_OBRA if c in d and c not in ("status_leitura", "favorito", "avaliacao")]
    if campos:  # COALESCE: só preenche o que estava vazio
        con.execute(f"UPDATE obras SET {', '.join(f'{c} = COALESCE({c}, ?)' for c in campos)} WHERE id = ?",
                    [*(d[c] for c in campos), obra_id])
    _definir_relacoes(con, obra_id, d, substituir=False)
    atualizar_indice(con, obra_id)
    return obra_id, False


def excluir_obra(con: sqlite3.Connection, obra_id: int) -> int | None:
    """Vai para a lixeira com PDFs, anotações, notas e ligações (etiquetas, coleções, autores)."""
    from cannalab.nucleo import lixeira

    titulo = escalar(con, "SELECT titulo FROM obras WHERE id = ?", (obra_id,))
    return lixeira.mover(con, "obras", obra_id, "obra", titulo or "Trabalho", "Trabalho da Biblioteca")


# ---------------------------------------------------------------------------
# Leitura
# ---------------------------------------------------------------------------
_SELECT_RESUMO = """
SELECT o.id, o.titulo, o.ano, o.doi, o.periodico, o.tipo_documento, o.tipo_estudo, o.pais,
       o.status_leitura, o.favorito, o.avaliacao, o.ultima_pagina, o.criado_em, o.atualizado_em,
       o.nicho_id, n.nome AS nicho_nome, n.cor AS nicho_cor,
       (SELECT group_concat(nome, '; ') FROM (
            SELECT a.nome FROM obras_autores oa JOIN autores a ON a.id = oa.autor_id
            WHERE oa.obra_id = o.id ORDER BY oa.ordem)) AS autores,
       (SELECT json_group_array(json_object('id', t.id, 'nome', t.nome, 'cor', t.cor))
            FROM obras_tags ot JOIN tags t ON t.id = ot.tag_id WHERE ot.obra_id = o.id) AS tags_json,
       (SELECT COUNT(*) FROM arquivos ar WHERE ar.obra_id = o.id) AS n_pdfs,
       (SELECT MAX(paginas) FROM arquivos ar WHERE ar.obra_id = o.id) AS total_paginas,
       (SELECT COUNT(*) FROM anotacoes an JOIN arquivos ar ON ar.id = an.arquivo_id
            WHERE ar.obra_id = o.id) AS n_anotacoes
FROM obras o LEFT JOIN nichos n ON n.id = o.nicho_id
"""


def _consulta_busca(texto: str) -> str:
    """'ilum. LED' -> 'ilum* led*' (cada palavra vira um prefixo; todas obrigatórias)."""
    palavras = re.findall(r"\w+", texto, flags=re.UNICODE)
    return " ".join(f'"{p}"*' for p in palavras)


def _formatar_resumo(r: dict) -> dict:
    r["tags"] = [t for t in json.loads(r.pop("tags_json") or "[]") if t.get("id")]
    r["autores"] = [a for a in (r["autores"] or "").split("; ") if a]
    r["favorito"] = bool(r["favorito"])
    nome_nicho, cor_nicho = r.pop("nicho_nome"), r.pop("nicho_cor")
    r["nicho"] = {"id": r["nicho_id"], "nome": nome_nicho, "cor": cor_nicho} if r["nicho_id"] else None
    paginas = r["total_paginas"]
    r["progresso"] = round(100 * min(r["ultima_pagina"] or 0, paginas) / paginas) if paginas else None
    if r["status_leitura"] == "lido":
        r["progresso"] = 100
    return r


def listar_obras(
    con: sqlite3.Connection,
    busca: str = "",
    status: str | None = None,
    favorito: bool | None = None,
    nicho_id: int | None = None,
    tag_id: int | None = None,
    colecao_id: int | None = None,
    ano_min: int | None = None,
    ano_max: int | None = None,
    com_pdf: bool | None = None,
    ordem: str = "recentes",
) -> list[dict]:
    """Lista resumida de trabalhos com filtros combináveis."""
    condicoes, params = [], []
    consulta = _consulta_busca(busca) if busca else ""
    if consulta:
        condicoes.append("o.id IN (SELECT rowid FROM busca WHERE busca MATCH ?)")
        params.append(consulta)
    if status:
        condicoes.append("o.status_leitura = ?")
        params.append(status)
    if favorito:
        condicoes.append("o.favorito = 1")
    if nicho_id:
        condicoes.append("o.nicho_id = ?")
        params.append(nicho_id)
    if tag_id:
        condicoes.append("EXISTS (SELECT 1 FROM obras_tags x WHERE x.obra_id = o.id AND x.tag_id = ?)")
        params.append(tag_id)
    if colecao_id:
        condicoes.append("EXISTS (SELECT 1 FROM obras_colecoes x WHERE x.obra_id = o.id AND x.colecao_id = ?)")
        params.append(colecao_id)
    if ano_min:
        condicoes.append("o.ano >= ?")
        params.append(ano_min)
    if ano_max:
        condicoes.append("o.ano <= ?")
        params.append(ano_max)
    if com_pdf is not None:
        condicoes.append(f"{'' if com_pdf else 'NOT '}EXISTS (SELECT 1 FROM arquivos x WHERE x.obra_id = o.id)")
    where = f"WHERE {' AND '.join(condicoes)}" if condicoes else ""
    sql = f"{_SELECT_RESUMO} {where} ORDER BY {ORDENACOES.get(ordem, ORDENACOES['recentes'])}"
    return [_formatar_resumo(r) for r in linhas(con, sql, params)]


def obter_obra(con: sqlite3.Connection, obra_id: int) -> dict | None:
    """Trabalho completo: campos, relações, PDFs e notas."""
    resumo = linhas(con, f"{_SELECT_RESUMO} WHERE o.id = ?", (obra_id,))
    if not resumo:
        return None
    obra = _formatar_resumo(resumo[0])
    obra.update(linha(con, "SELECT data_publicacao, url, editora, resumo, idioma, referencia FROM obras WHERE id = ?",
                      (obra_id,)))
    obra["colecoes"] = linhas(con, """SELECT c.id, c.nome, c.cor FROM obras_colecoes oc
        JOIN colecoes c ON c.id = oc.colecao_id WHERE oc.obra_id = ? ORDER BY c.nome""", (obra_id,))
    obra["arquivos"] = linhas(con, """SELECT a.id, a.nome_original, a.tamanho_bytes, a.paginas, a.criado_em,
        (SELECT COUNT(*) FROM anotacoes x WHERE x.arquivo_id = a.id) AS n_anotacoes
        FROM arquivos a WHERE a.obra_id = ? ORDER BY a.criado_em""", (obra_id,))
    obra["notas"] = linhas(con, "SELECT id, texto, criado_em FROM notas WHERE obra_id = ? ORDER BY criado_em DESC",
                           (obra_id,))
    return obra


# ---------------------------------------------------------------------------
# Nichos, etiquetas e coleções
# ---------------------------------------------------------------------------
def taxonomias(con: sqlite3.Connection) -> dict:
    """Todas as listas com a contagem de trabalhos em cada item."""
    return {
        "nichos": linhas(con, """SELECT n.id, n.nome, n.cor, COUNT(o.id) AS total FROM nichos n
            LEFT JOIN obras o ON o.nicho_id = n.id GROUP BY n.id ORDER BY n.nome COLLATE NOCASE"""),
        "tags": linhas(con, """SELECT t.id, t.nome, t.cor, COUNT(ot.obra_id) AS total FROM tags t
            LEFT JOIN obras_tags ot ON ot.tag_id = t.id GROUP BY t.id ORDER BY t.nome COLLATE NOCASE"""),
        "colecoes": linhas(con, """SELECT c.id, c.nome, c.cor, COUNT(oc.obra_id) AS total FROM colecoes c
            LEFT JOIN obras_colecoes oc ON oc.colecao_id = c.id GROUP BY c.id ORDER BY c.nome COLLATE NOCASE"""),
        "autores": escalar(con, "SELECT COUNT(*) FROM autores"),
    }


def criar_taxonomia(con: sqlite3.Connection, tipo: str, nome: str, cor: str | None = None) -> int:
    tabela = TAXONOMIAS[tipo]
    nome = normalizar_etiqueta(nome) if tipo == "tags" else nome.strip()
    if not nome:
        raise ValueError("Nome obrigatório")
    item_id = obter_ou_criar(con, tabela, nome)
    if cor:
        con.execute(f"UPDATE {tabela} SET cor = ? WHERE id = ?", (cor, item_id))
    return item_id


def atualizar_taxonomia(con: sqlite3.Connection, tipo: str, item_id: int, nome: str | None, cor: str | None) -> None:
    tabela = TAXONOMIAS[tipo]
    if nome:
        conflito = escalar(con, f"SELECT id FROM {tabela} WHERE nome = ? COLLATE NOCASE AND id != ?",
                           (nome.strip(), item_id))
        if conflito:
            raise ValueError(f"Já existe '{nome}'")
        con.execute(f"UPDATE {tabela} SET nome = ? WHERE id = ?", (nome.strip(), item_id))
    if cor:
        con.execute(f"UPDATE {tabela} SET cor = ? WHERE id = ?", (cor, item_id))
    # O nome aparece no índice de busca dos trabalhos ligados a ele
    if tipo == "nichos":
        ids = [r[0] for r in con.execute("SELECT id FROM obras WHERE nicho_id = ?", (item_id,))]
    elif tipo == "tags":
        ids = [r[0] for r in con.execute("SELECT obra_id FROM obras_tags WHERE tag_id = ?", (item_id,))]
    else:
        ids = []
    for obra_id in ids:
        atualizar_indice(con, obra_id)


def excluir_taxonomia(con: sqlite3.Connection, tipo: str, item_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    nome = escalar(con, f"SELECT nome FROM {TAXONOMIAS[tipo]} WHERE id = ?", (item_id,))
    rotulos = {"nichos": ("nicho", "Nicho"), "tags": ("etiqueta", "Etiqueta"), "colecoes": ("colecao", "Coleção")}
    t, rotulo = rotulos.get(tipo, (tipo, tipo))
    return lixeira.mover(con, TAXONOMIAS[tipo], item_id, t, nome or rotulo, f"{rotulo} da Biblioteca")


# ---------------------------------------------------------------------------
# Notas
# ---------------------------------------------------------------------------
def criar_nota(con: sqlite3.Connection, obra_id: int, texto: str) -> int:
    if not texto.strip():
        raise ValueError("Nota vazia")
    return int(con.execute("INSERT INTO notas (obra_id, texto) VALUES (?, ?)", (obra_id, texto.strip())).lastrowid)


def excluir_nota(con: sqlite3.Connection, nota_id: int) -> int | None:
    from cannalab.nucleo import lixeira

    n = linha(con, "SELECT n.texto, o.titulo FROM notas n JOIN obras o ON o.id = n.obra_id WHERE n.id = ?", (nota_id,))
    if not n:
        return None
    return lixeira.mover(con, "notas", nota_id, "nota", n["texto"][:120], f"Nota de “{n['titulo'][:80]}”")


# ---------------------------------------------------------------------------
# Exportação BibTeX (para o Overleaf)
# ---------------------------------------------------------------------------
def _chave_citacao(obra: dict, usadas: set[str]) -> str:
    sobrenome = (obra["autores"][0].split(",")[0] if obra["autores"] else "anonimo")
    base = re.sub(r"[^a-z]", "", sobrenome.lower()) + str(obra["ano"] or "sd")
    chave, sufixo = base, ord("a")
    while chave in usadas:
        chave, sufixo = base + chr(sufixo), sufixo + 1
    usadas.add(chave)
    return chave


def exportar_bibtex(con: sqlite3.Connection, ids: list[int] | None = None) -> str:
    obras = listar_obras(con, ordem="titulo")
    if ids:
        escolhidos = set(ids)
        obras = [o for o in obras if o["id"] in escolhidos]
    tipos = {"artigo": "article", "tese": "phdthesis", "dissertacao": "mastersthesis", "livro": "book",
             "anais": "inproceedings", "capitulo": "incollection", "relatorio": "techreport"}
    usadas: set[str] = set()
    entradas = []
    for o in obras:
        campos = {"title": o["titulo"], "author": " and ".join(o["autores"]), "year": o["ano"],
                  "journal": o["periodico"], "doi": o["doi"],
                  "keywords": ", ".join(t["nome"] for t in o["tags"])}
        corpo = ",\n".join(f"  {k} = {{{v}}}" for k, v in campos.items() if v)
        tipo = tipos.get(o["tipo_documento"] or "", "article" if o["periodico"] else "misc")
        entradas.append(f"@{tipo}{{{_chave_citacao(o, usadas)},\n{corpo}\n}}")
    return "\n\n".join(entradas) + "\n"
