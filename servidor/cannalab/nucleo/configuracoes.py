"""Preferências do usuário, guardadas no banco (tabela configuracoes).

A interface lê tudo ao abrir e aplica: cor de destaque, densidade, tamanho
da fonte, cartões visíveis no dashboard etc.
"""

from __future__ import annotations

import json
import sqlite3

PADROES = {
    "nome_usuario": "",
    "nome_projeto": "Cannalab",
    "descricao_projeto": "",
    "cor_destaque": "#9ed8b4",          # verde pastel
    "densidade": "confortavel",          # confortavel | compacta
    "tamanho_fonte": "normal",           # pequena | normal | grande
    "animacoes": True,
    "visualizacao_biblioteca": "lista",  # lista | cartoes
    "cartoes_inicio": ["numeros", "marcos", "continuar", "atividade", "orcamento", "recentes"],
    "boas_vindas_concluidas": False,
    "ano_recente": 2020,                 # Painel: a partir de que ano um trabalho conta como recente
    "backup_ao_fechar": True,            # backup automático ao fechar o app
    "backups_manter": 5,                 # quantos backups automáticos guardar
    "verificar_atualizacoes": True,      # avisar quando sair versão nova no GitHub
    # IA local (Ollama) e bases científicas
    "ia_endereco": "http://127.0.0.1:11434",
    "ia_modelo": "qwen2.5:3b",
    "ia_contexto": 8192,                 # tokens que o modelo lê de uma vez (mais = mais lento)
    "openalex_chave": "",                # opcional: chave gratuita do OpenAlex (cota diária maior)
    # Projeto: tema e objetivos (a IA usa para o plano e as sugestões)
    "projeto_tema": "",
    "projeto_descricao": "",
    "projeto_objetivos": [],
    "projeto_inicio": None,
    "projeto_fim": None,
}


def obter(con: sqlite3.Connection) -> dict:
    salvas = {r["chave"]: json.loads(r["valor"]) for r in con.execute("SELECT chave, valor FROM configuracoes")}
    return {**PADROES, **{k: v for k, v in salvas.items() if k in PADROES}}


def atualizar(con: sqlite3.Connection, dados: dict) -> dict:
    """Grava só chaves conhecidas (ignora o resto)."""
    con.executemany("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES (?, ?)",
                    [(k, json.dumps(v)) for k, v in dados.items() if k in PADROES])
    return obter(con)
