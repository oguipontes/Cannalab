"""Bancos criados pelas versões antigas (0.1 a 0.4) abrem na versão atual sem perder nada.

Os arquivos em ``bancos/`` são o SQL de bancos de verdade, gerados rodando o código de cada versão
(exemplo carregado + um trabalho com autores, tags, coleção e nota, um marco, e, conforme a versão,
um espaço com vasos, medições, registro no diário e uma tarefa).
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BANCOS = Path(__file__).parent / "bancos"
VERSOES = sorted(p.stem for p in BANCOS.glob("v*.sql"))
ROTAS = ["/api/inicio", "/api/hoje", "/api/painel", "/api/projeto", "/api/obras", "/api/taxonomias",
         "/api/simulacao/espacos", "/api/diario", "/api/inventario", "/api/sensores", "/api/orcamento",
         "/api/lixeira", "/api/configuracoes", "/api/backups", "/api/exportar/bibtex"]


def _contagens(caminho: Path) -> dict[str, int]:
    con = sqlite3.connect(caminho)
    try:
        tabelas = [t for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type = 'table' "
                                             "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'busca%'")]
        return {t: con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in tabelas}
    finally:
        con.close()


@pytest.fixture
def banco_antigo(request, tmp_path, monkeypatch):
    caminho = tmp_path / "cannalab.db"
    con = sqlite3.connect(caminho)
    con.executescript((BANCOS / f"{request.param}.sql").read_text(encoding="utf-8"))
    con.close()
    monkeypatch.setenv("CANNALAB_DADOS", str(tmp_path))
    monkeypatch.setenv("CANNALAB_SEM_FILA_IA", "1")
    monkeypatch.setenv("CANNALAB_SEM_ATUALIZACAO", "1")
    return caminho


def test_ha_um_banco_de_cada_versao_antiga():
    assert VERSOES == ["v0.1", "v0.2", "v0.3", "v0.4"]


@pytest.mark.parametrize("banco_antigo", VERSOES, indirect=True)
def test_banco_antigo_migra_sem_perder_dados(banco_antigo):
    from cannalab.api.app import criar_app
    from cannalab.nucleo import banco

    antes = _contagens(banco_antigo)
    with TestClient(criar_app()) as c:
        for rota in ROTAS:
            assert c.get(rota).status_code == 200, rota

        obras = c.get("/api/obras").json()
        assert len(obras) == antes["obras"]
        minha = next(o for o in obras if o["titulo"] == "Efeito do fotoperíodo em cannabis")
        detalhe = c.get(f"/api/obras/{minha['id']}").json()
        assert [a["nome"] if isinstance(a, dict) else a for a in detalhe["autores"]][:1] == ["Silva, Ana Maria"]
        assert detalhe["favorito"] and detalhe["avaliacao"] == 4 and detalhe["status_leitura"] == "lido"
        assert "Nota guardada antes da migração" in str(detalhe["notas"])
        assert detalhe["referencia"] is None  # campo novo da v1, vazio
        assert c.get(f"/api/obras/{minha['id']}/referencia/sugestao").json()["texto"].startswith("SILVA, A. M.")
        assert c.get("/api/obras", params={"busca": "fotoperíodo"}).json()  # índice de busca refeito

        assert "Marco criado na versão antiga" in str(c.get("/api/marcos").json())

        if "espacos" in antes:
            espacos = c.get("/api/simulacao/espacos").json()
            estufa = next(e for e in espacos if e["nome"] == "Estufa antiga")
            medicoes = c.get(f"/api/simulacao/espacos/{estufa['id']}/medicoes").json()
            assert {m["metrica"] for m in medicoes} >= {"temperatura", "umidade"}
            # o vaso com planta preenchida vira planta do inventário, com o mesmo código
            plantas = c.get("/api/inventario/plantas", params={"estado": "viva"}).json()
            antiga = next(p for p in plantas if p["genetica"] == "Antiga")
            assert antiga["codigo"] == "A1" and antiga["espaco_id"] == estufa["id"] and antiga["inicio"] == "2026-05-01"

        if "diario_registros" in antes:
            linha = c.get("/api/diario").json()
            assert "Rega antes da migração" in str(linha)

        if "tarefas" in antes:
            assert "Tarefa antiga" in str(c.get("/api/tarefas").json())

    depois = _contagens(banco_antigo)
    perdas = {t: (n, depois.get(t)) for t, n in antes.items() if depois.get(t, 0) < n}
    assert not perdas, f"linhas sumiram na migração: {perdas}"
    con = sqlite3.connect(banco_antigo)
    assert con.execute("PRAGMA user_version").fetchone()[0] == banco.VERSAO_ESQUEMA
    con.close()

    # abrir de novo não muda nada (a migração só roda uma vez)
    banco.esquecer(banco_antigo)
    with TestClient(criar_app()) as c:
        assert c.get("/api/inicio").status_code == 200
    assert _contagens(banco_antigo) == depois
