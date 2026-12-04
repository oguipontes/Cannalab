"""Análise de um trabalho pela IA: objetivo, pergunta, método, resultados,
conclusões, limitações, palavras-chave e trechos-chave com a página.

Modelos pequenos leem pouco texto de uma vez, então o app escolhe o que mandar:
as primeiras páginas (resumo e introdução) e as páginas com método, resultados e
conclusão pesam mais; as referências ficam de fora. Cada página vai marcada com
``[p. N]``. Os trechos que a IA devolve são conferidos contra o texto do PDF:
os que não aparecem nele (inventados) são descartados e os outros ganham a
página certa.
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
from collections.abc import Callable

from cannalab.biblioteca import textos
from cannalab.ia import ollama
from cannalab.nucleo.banco import linha

SISTEMA = (
    "Você é um assistente de pesquisa científica. Lê trabalhos acadêmicos (em qualquer idioma) e extrai, "
    "SEMPRE EM PORTUGUÊS DO BRASIL, o essencial de forma objetiva e fiel ao texto. Não invente nada: se o "
    "texto não diz, deixe o campo vazio. Trechos-chave devem ser cópias LITERAIS de frases do texto, no "
    "idioma original, com o número da página indicado pela marca [p. N] mais próxima antes deles."
)

ESQUEMA = {
    "type": "object",
    "properties": {
        "objetivo": {"type": "string"},
        "pergunta": {"type": "string"},
        "metodo": {"type": "string"},
        "resultados": {"type": "string"},
        "conclusoes": {"type": "string"},
        "limitacoes": {"type": "string"},
        "palavras_chave": {"type": "array", "items": {"type": "string"}},
        "trechos": {"type": "array", "items": {
            "type": "object",
            "properties": {"texto": {"type": "string"}, "pagina": {"type": "integer"}, "motivo": {"type": "string"}},
            "required": ["texto", "motivo"],
        }},
    },
    "required": ["objetivo", "pergunta", "metodo", "resultados", "conclusoes", "limitacoes", "palavras_chave",
                 "trechos"],
}

_SECOES = re.compile(r"\b(m[eé]todos?|methods?|materia(?:l|is)|resultados?|results?|discuss(?:[aã]o|ion)|"
                     r"conclus(?:[aã]o|[õo]es|ions?)|abstract|resumo)\b", re.IGNORECASE)
_REFERENCIAS = re.compile(r"^\s*(refer[eê]ncias(?: bibliogr[aá]ficas)?|references|bibliography|literature cited)\s*$",
                          re.IGNORECASE | re.MULTILINE)


def montar_texto(paginas: list[str], limite_caracteres: int) -> str:
    """Escolhe e corta as páginas para caberem em ``limite_caracteres``."""
    uteis: list[tuple[int, str]] = []
    for i, t in enumerate(paginas):
        corte = _REFERENCIAS.search(t)
        if corte and i > 1:  # daqui em diante são as referências
            if corte.start() > 200:
                uteis.append((i + 1, t[:corte.start()]))
            break
        if t.strip():
            uteis.append((i + 1, t))
    if not uteis:
        return ""
    pesos = [3.0 if n <= 2 else 2.0 if _SECOES.search(t) else 1.0 for n, t in uteis]
    if len(uteis) > 2:
        pesos[-1] = max(pesos[-1], 2.0)  # a última página útil costuma ter a conclusão
    total = sum(len(t) for _, t in uteis)
    if total <= limite_caracteres:
        cotas = [len(t) for _, t in uteis]
    else:
        # cota proporcional ao peso; páginas curtas devolvem o que sobra para as outras
        cotas = [0] * len(uteis)
        restante, abertas = limite_caracteres, list(range(len(uteis)))
        while abertas and restante > 50:
            soma = sum(pesos[i] for i in abertas)
            proximo = []
            sobra = 0
            for i in abertas:
                parte = int(restante * pesos[i] / soma)
                falta = len(uteis[i][1]) - cotas[i]
                if parte >= falta:
                    cotas[i] += falta
                    sobra += parte - falta
                else:
                    cotas[i] += parte
                    proximo.append(i)
            if sobra < 50 or proximo == abertas:
                break
            restante, abertas = sobra, proximo
    # pedaços muito curtos de uma página cortada não ajudam; páginas curtas inteiras ficam
    return "\n\n".join(f"[p. {n}]\n{t[:c].strip()}" for (n, t), c in zip(uteis, cotas, strict=True)
                       if c > 40 or (c and c == len(t)))


def _texto_curto(valor) -> str | None:
    if not isinstance(valor, str):
        return None
    valor = re.sub(r"\s+", " ", valor).strip()
    return valor or None


def conferir_trechos(trechos: list[dict], paginas: list[str], *, com_pagina: bool = True) -> list[dict]:
    """Fica só com trechos que existem no texto lido, com a página certa; tira repetidos.

    ``com_pagina=False`` quando o texto é só o resumo (não há página de PDF para citar)."""
    bons, vistos = [], set()
    for t in trechos:
        texto = _texto_curto(t.get("texto"))
        if not texto or len(texto) < 25:
            continue
        chave = textos.sem_acento(texto.lower())[:80]
        if chave in vistos:
            continue
        pagina, _nota = textos.achar_pagina(texto, paginas, minimo=0.7)
        if pagina is None:
            continue  # não está no texto: a IA inventou ou parafraseou demais
        if not com_pagina:
            pagina = None
        vistos.add(chave)
        bons.append({"texto": texto[:600], "pagina": pagina, "motivo": _texto_curto(t.get("motivo")) or ""})
    return bons[:8]


def analisar(con: sqlite3.Connection, obra_id: int, *, progresso: Callable[[float, str], None] | None = None,
             cancelar: threading.Event | None = None) -> dict:
    """Roda a análise e grava em ``obra_analises``. Devolve a análise."""
    obra = linha(con, "SELECT id, titulo, ano, resumo FROM obras WHERE id = ?", (obra_id,))
    if not obra:
        raise ValueError("Trabalho não encontrado")
    avisar = progresso or (lambda _p, _e: None)
    aj = ollama.ajustes(con)

    avisar(0.02, "Lendo o PDF")
    _sha, paginas = textos.da_obra(con, obra_id)
    # ~3,5 caracteres por token; metade do contexto para o texto, o resto para instruções e resposta
    limite = int(aj["contexto"] * 0.55 * 3.5)
    corpo = montar_texto(paginas, limite) if paginas else ""
    fonte = "pdf"
    if len(corpo) < 400:
        if not obra["resumo"]:
            raise ValueError("Este trabalho não tem PDF com texto nem resumo para a IA ler "
                             "(PDF escaneado? Adicione o resumo ou um PDF com texto).")
        corpo, fonte = f"[p. 1]\n{obra['resumo']}", "resumo"
        paginas = [obra["resumo"]]

    pedido = (f"Título: {obra['titulo']}" + (f" ({obra['ano']})" if obra["ano"] else "") +
              "\n\nTexto do trabalho:\n" + corpo +
              "\n\nExtraia: objetivo (1–2 frases), pergunta de pesquisa, método (desenho, amostra, condições, "
              "medições), resultados principais (com números quando houver), conclusões dos autores, limitações, "
              "5 a 8 palavras-chave em português e 3 a 6 trechos-chave literais (com página e por que importam)." +
              ("\n\nAtenção: você só tem o RESUMO. Deixe vazio o campo que o resumo não informa; "
               "não deduza método, números nem resultados que não estejam escritos nele." if fonte == "resumo" else ""))
    avisar(0.08, "A IA está lendo o trabalho")
    bruto = ollama.gerar_json(aj["endereco"], aj["modelo"], SISTEMA, pedido, ESQUEMA, contexto=aj["contexto"],
                              tokens_esperados=650, cancelar=cancelar,
                              progresso=lambda p: avisar(0.08 + 0.88 * p, "A IA está escrevendo"))
    avisar(0.97, "Conferindo os trechos no PDF")
    analise = {c: _texto_curto(bruto.get(c)) for c in
               ("objetivo", "pergunta", "metodo", "resultados", "conclusoes", "limitacoes")}
    chaves = [_texto_curto(p) for p in bruto.get("palavras_chave") or [] if isinstance(p, str)]
    analise["palavras_chave"] = list(dict.fromkeys(p.lower() for p in chaves if p))[:10]
    analise["trechos"] = conferir_trechos([t for t in bruto.get("trechos") or [] if isinstance(t, dict)], paginas,
                                         com_pagina=fonte == "pdf")
    with con:
        con.execute("""INSERT OR REPLACE INTO obra_analises
            (obra_id, modelo, fonte, objetivo, pergunta, metodo, resultados, conclusoes, limitacoes,
             palavras_chave, trechos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (obra_id, aj["modelo"], fonte, analise["objetivo"], analise["pergunta"], analise["metodo"],
                     analise["resultados"], analise["conclusoes"], analise["limitacoes"],
                     json.dumps(analise["palavras_chave"], ensure_ascii=False),
                     json.dumps(analise["trechos"], ensure_ascii=False)))
    return obter(con, obra_id)


def obter(con: sqlite3.Connection, obra_id: int) -> dict | None:
    a = linha(con, "SELECT * FROM obra_analises WHERE obra_id = ?", (obra_id,))
    if a:
        a["palavras_chave"] = json.loads(a["palavras_chave"])
        a["trechos"] = json.loads(a["trechos"])
    return a
