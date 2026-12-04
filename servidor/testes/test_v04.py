"""v0.4: IA local (com um Ollama falso), recomendações (com respostas falsas), tarefas, Hoje e plano."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from cannalab.ia import analise, fila, ollama, plano
from cannalab.nucleo.banco import conectar
from cannalab.projeto import tarefas
from conftest import pdf_com_texto

PAGINAS = [
    "Effect of LED light on indoor cannabis growth\nAbstract\nThis study evaluates how LED intensity changes yield.",
    "Methods\nPlants were grown in four tents under different photosynthetic photon flux densities for ten weeks.",
    "Results\nYield increased by twenty percent under the highest light intensity tested in the experiment.",
    "Conclusions\nHigher light intensity improves yield but raises energy costs for indoor growers.",
    "References\nSmith J. Light and plants. 2019.",
]


def criar_obra_com_pdf(cliente, titulo="Effect of LED light on indoor cannabis growth"):
    r = cliente.post("/api/pdfs/analisar", params={"consultar": False},
                     files={"arquivo": ("led.pdf", pdf_com_texto(PAGINAS), "application/pdf")})
    assert r.status_code == 200, r.text
    obra = cliente.post("/api/obras", json={"titulo": titulo, "ano": 2022, "pdf_sha": r.json()["sha"],
                                            "pdf_nome": "led.pdf"})
    assert obra.status_code == 201, obra.text
    return obra.json()


def rodar_fila():
    """Processa a fila da IA como a thread faria."""
    con = conectar()
    try:
        while t := con.execute("SELECT * FROM ia_trabalhos WHERE estado = 'fila' ORDER BY id LIMIT 1").fetchone():
            fila.executar(con, dict(t))
    finally:
        con.close()


@pytest.fixture
def ia_falsa(monkeypatch):
    """Substitui o Ollama: guarda os pedidos e responde o que o teste mandar."""
    pedidos = []
    respostas = {}

    def gerar_json(endereco, modelo, sistema, pedido, esquema, **kw):
        pedidos.append({"sistema": sistema, "pedido": pedido, "modelo": modelo})
        if kw.get("progresso"):
            kw["progresso"](0.5)
        chave = "plano" if "marcos" in esquema["properties"] else "sugestoes" if "sugestoes" in esquema[
            "properties"] else "analise"
        resposta = respostas.get(chave)
        if isinstance(resposta, Exception):
            raise resposta
        return resposta

    monkeypatch.setattr(ollama, "gerar_json", gerar_json)
    return pedidos, respostas


# --- Análise ---------------------------------------------------------------------------
def test_analise_le_o_pdf_confere_trechos_e_grava(cliente, ia_falsa):
    pedidos, respostas = ia_falsa
    obra = criar_obra_com_pdf(cliente)
    respostas["analise"] = {
        "objetivo": "Avaliar o efeito da intensidade do LED na produção.", "pergunta": "A luz aumenta a produção?",
        "metodo": "Quatro estufas, dez semanas.", "resultados": "Produção 20% maior.", "conclusoes": "Mais luz ajuda.",
        "limitacoes": "", "palavras_chave": ["LED", "Produção", "led"],
        "trechos": [
            {"texto": "Yield increased by twenty percent under the highest light intensity tested", "pagina": 1,
             "motivo": "resultado principal"},
            {"texto": "A frase que não existe em lugar nenhum do texto do artigo inventada", "motivo": "x"},
        ],
    }
    assert cliente.get(f"/api/obras/{obra['id']}/analise").json() == {"analise": None, "pedido": None}
    pedido = cliente.post(f"/api/obras/{obra['id']}/analise")
    assert pedido.status_code == 202 and pedido.json()["estado"] == "fila"
    # pedir de novo não duplica
    assert cliente.post(f"/api/obras/{obra['id']}/analise").json()["id"] == pedido.json()["id"]
    rodar_fila()

    r = cliente.get(f"/api/obras/{obra['id']}/analise").json()
    a = r["analise"]
    assert r["pedido"]["estado"] == "pronto"
    assert a["fonte"] == "pdf" and a["objetivo"].startswith("Avaliar") and a["limitacoes"] is None
    assert a["palavras_chave"] == ["led", "produção"]
    assert len(a["trechos"]) == 1 and a["trechos"][0]["pagina"] == 3  # página corrigida; o inventado saiu
    # o texto foi com as marcas de página e sem as referências
    assert "[p. 3]" in pedidos[0]["pedido"] and "Smith J." not in pedidos[0]["pedido"]


def test_analise_sem_pdf_usa_o_resumo_e_erros_ficam_no_pedido(cliente, ia_falsa):
    pedidos, respostas = ia_falsa
    sem_nada = cliente.post("/api/obras", json={"titulo": "Sem PDF nem resumo"}).json()
    cliente.post(f"/api/obras/{sem_nada['id']}/analise")
    rodar_fila()
    pedido = cliente.get(f"/api/obras/{sem_nada['id']}/analise").json()["pedido"]
    assert pedido["estado"] == "erro" and "resumo" in pedido["erro"]

    resumo = "Avaliamos o crescimento vegetativo sob luz LED em sala fechada. " * 8
    com_resumo = cliente.post("/api/obras", json={"titulo": "Com resumo", "resumo": resumo}).json()
    respostas["analise"] = ollama.IAIndisponivel("O Ollama não está rodando")
    cliente.post(f"/api/obras/{com_resumo['id']}/analise")
    rodar_fila()
    assert "não está rodando" in cliente.get(f"/api/obras/{com_resumo['id']}/analise").json()["pedido"]["erro"]

    respostas["analise"] = {"objetivo": "x", "pergunta": "", "metodo": "", "resultados": "", "conclusoes": "",
                            "limitacoes": "", "palavras_chave": [], "trechos": [
        {"texto": "Avaliamos o crescimento vegetativo sob luz LED", "pagina": 3, "motivo": "real"},
        {"texto": "As plantas cresceram mais rápido sob LED azul intenso", "motivo": "inventado"}]}
    cliente.post(f"/api/obras/{com_resumo['id']}/analise")
    rodar_fila()
    feita = cliente.get(f"/api/obras/{com_resumo['id']}/analise").json()["analise"]
    assert feita["fonte"] == "resumo"
    # só fica o trecho que está no resumo, e sem página (não há PDF)
    assert [(t["motivo"], t["pagina"]) for t in feita["trechos"]] == [("real", None)]
    assert "só tem o RESUMO" in pedidos[-1]["pedido"]


def test_montar_texto_respeita_o_limite_e_prioriza_paginas():
    paginas = ["Abstract " + "a" * 3000, "meio " * 800, "Results " + "r" * 3000, "Conclusion " + "c" * 3000]
    texto = analise.montar_texto(paginas, 4000)
    assert len(texto) <= 4200
    assert all(f"[p. {n}]" in texto for n in (1, 3, 4))
    assert analise.montar_texto(["curto"], 4000) == "[p. 1]\ncurto"


def test_cancelar_pedido_na_fila(cliente, ia_falsa):
    obra = criar_obra_com_pdf(cliente)
    pedido = cliente.post(f"/api/obras/{obra['id']}/analise").json()
    assert cliente.post(f"/api/ia/trabalhos/{pedido['id']}/cancelar").status_code == 204
    assert cliente.get(f"/api/ia/trabalhos/{pedido['id']}").json()["estado"] == "cancelado"


def test_situacao_da_ia_sem_ollama(cliente, monkeypatch):
    monkeypatch.setattr(ollama, "estado", lambda e, m: {"ligado": False, "versao": None, "modelos": [],
                                                       "modelo_instalado": False})
    r = cliente.get("/api/ia").json()
    assert r["ligado"] is False and r["modelo"] == ollama.PADRAO_MODELO and r["sugeridos"]
    r = cliente.patch("/api/ia/config", json={"ia_modelo": "gemma3:4b", "openalex_chave": "abc"}).json()
    assert r["modelo"] == "gemma3:4b" and r["openalex_chave"] is True


# --- Recomendações ----------------------------------------------------------------------
def test_recomendacoes_juntam_fontes_tiram_repetidos_e_marcam_o_que_ja_tenho(cliente, monkeypatch):
    from cannalab.biblioteca import recomendacoes as rec

    minha = cliente.post("/api/obras", json={"titulo": "LED light and cannabis yield in tents", "doi": "10.1/alvo",
                                             "resumo": "LED intensity yield cannabis tents photoperiod"}).json()
    ja_tenho = cliente.post("/api/obras", json={"titulo": "Photoperiod and LED for cannabis", "doi": "10.1/tenho",
                                                "resumo": "LED cannabis photoperiod yield"}).json()
    cliente.post("/api/obras", json={"titulo": "Orçamento de laboratório", "resumo": "custos planilha"})

    def w(n, doi, titulo, autores, citacoes=5):
        return {"id": f"https://openalex.org/W{n}", "doi": f"https://doi.org/{doi}", "title": titulo,
                "publication_year": 2020, "cited_by_count": citacoes,
                "authorships": [{"author": {"display_name": a, "id": f"A{a}"}, "institutions": []} for a in autores],
                "primary_location": {"source": {"display_name": "Revista"}, "is_oa": True},
                "abstract_inverted_index": {"Light": [0], "matters": [1]}}

    def falso(con, url, params=None, *, nome):
        params = params or {}
        if url.endswith("/works/doi:10.1/alvo"):
            return {**w(1, "10.1/alvo", "LED light and cannabis yield in tents", ["Ana"]),
                    "related_works": ["https://openalex.org/W2", "https://openalex.org/W3"], "referenced_works": []}
        if "openalex_id:" in params.get("filter", ""):
            return {"results": [w(2, "10.1/x", "Light recipes for cannabis", ["Bia", "Caio"], 40),
                                w(3, "10.1/tenho", "Photoperiod and LED for cannabis", ["Bia"], 10)]}
        if params.get("filter", "").startswith("cites:"):
            return {"results": [w(4, "10.1/y", "Cannabis under LED: a follow-up", ["Bia", "Caio"], 3)]}
        if "doi_starts_with" in params.get("filter", ""):
            return {"results": [w(5, "10.1590/z", "Cultivo de cannabis no Brasil", ["Davi"])]}
        if "recommendations" in url:
            return {"recommendedPapers": [{"title": "Light recipes for cannabis", "year": 2020,
                                           "externalIds": {"DOI": "10.1/x"}, "authors": [{"name": "Bia"}],
                                           "citationCount": 41}]}
        raise AssertionError(url)

    monkeypatch.setattr(rec, "_get_json", falso)
    r = cliente.get(f"/api/obras/{minha['id']}/recomendacoes").json()
    titulos = [o["titulo"] for o in r["obras"]]
    assert r["erros"] == {}
    assert titulos.count("Light recipes for cannabis") == 1  # OpenAlex + Semantic Scholar juntos
    junto = next(o for o in r["obras"] if o["titulo"] == "Light recipes for cannabis")
    assert set(junto["fontes"]) == {"openalex", "semantic"} and junto["citacoes"] == 41
    tenho = next(o for o in r["obras"] if o["doi"] == "10.1/tenho")
    assert tenho["obra_id"] == ja_tenho["id"]
    assert any(o["fonte"] == "scielo" for o in r["obras"])
    assert "biblioteca" in tenho["fontes"]
    assert all(o.get("obra_id") != minha["id"] for o in r["obras"])  # nunca recomenda ele mesmo
    assert r["autores"][0]["nome"] == "Bia" and r["autores"][0]["trabalhos"] >= 2

    # uma fonte com problema não derruba as outras
    def com_erro(con, url, params=None, *, nome):
        if "semanticscholar" in url:
            raise rec.ErroFonte("O Semantic Scholar pediu para esperar")
        return falso(con, url, params, nome=nome)

    monkeypatch.setattr(rec, "_get_json", com_erro)
    r = cliente.get(f"/api/obras/{minha['id']}/recomendacoes", params={"fontes": "openalex,semantic"}).json()
    assert "semantic" in r["erros"] and r["obras"]


def test_cache_web_guarda_respostas(cliente, monkeypatch):
    from cannalab.biblioteca import recomendacoes as rec

    chamadas = []

    class Resposta:
        status_code = 200

        def json(self):
            return {"results": []}

    monkeypatch.setattr(rec.httpx, "get", lambda *a, **k: chamadas.append(1) or Resposta())
    con = conectar()
    try:
        rec._get_json(con, "https://api.openalex.org/works", {"search": "x"}, nome="OpenAlex")
        rec._get_json(con, "https://api.openalex.org/works", {"search": "x"}, nome="OpenAlex")
    finally:
        con.close()
    assert len(chamadas) == 1


# --- Tarefas ------------------------------------------------------------------------------
def test_tarefas_passos_ligacoes_repeticao_e_lixeira(cliente):
    obra = cliente.post("/api/obras", json={"titulo": "Um trabalho"}).json()
    ontem = (date.today() - timedelta(days=1)).isoformat()
    t = cliente.post("/api/tarefas", json={"titulo": "Ler a introdução", "prazo": ontem, "prioridade": "alta",
                                           "obra_id": obra["id"], "passos": [{"titulo": "p1"}, {"titulo": "p2"}]})
    assert t.status_code == 201
    t = t.json()
    assert t["atrasada"] and t["obra"] == "Um trabalho" and [p["titulo"] for p in t["passos"]] == ["p1", "p2"]

    t = cliente.post(f"/api/tarefas/{t['id']}/passos/{t['passos'][0]['id']}").json()
    assert t["passos_feitos"] == 1
    t = cliente.patch(f"/api/tarefas/{t['id']}", json={"passos": [{"id": t["passos"][1]["id"], "titulo": "p2 novo"}]})
    assert [p["titulo"] for p in t.json()["passos"]] == ["p2 novo"]

    # a interface manda nulos para campos sem valor (sem repetição, sem ligação)
    r = cliente.patch(f"/api/tarefas/{t.json()['id']}", json={"repetir": None, "intervalo": None, "prioridade": None,
                                                           "obra_id": None})
    assert r.status_code == 200 and r.json()["intervalo"] == 1 and r.json()["prioridade"] == "alta"
    assert r.json()["obra_id"] is None and r.json()["prazo"] == ontem

    regar = cliente.post("/api/tarefas", json={"titulo": "Regar", "prazo": date.today().isoformat(),
                                               "repetir": "dia"}).json()
    r = cliente.post(f"/api/tarefas/{regar['id']}/concluir").json()
    assert r["tarefa"]["feita"] == 1
    assert r["proxima"]["prazo"] == (date.today() + timedelta(days=1)).isoformat()

    h = cliente.get("/api/hoje").json()
    assert [x["titulo"] for x in h["tarefas"]["atrasadas"]] == ["Ler a introdução"]
    assert [x["titulo"] for x in h["feitas_hoje"]] == ["Regar"]
    assert h["resumo_tarefas"]["atrasadas"] == 1

    lixo = cliente.delete(f"/api/tarefas/{t.json()['id']}").json()["lixeira_id"]
    assert not cliente.get("/api/tarefas").json()[0]["titulo"] == "Ler a introdução"
    cliente.post(f"/api/lixeira/{lixo}/restaurar")
    assert any(x["titulo"] == "Ler a introdução" for x in cliente.get("/api/tarefas").json())


def test_proximo_prazo_mensal_e_sem_acumular_atraso():
    assert tarefas.proximo_prazo("2026-01-31", "mes", 1, hoje=date(2026, 1, 31)) == "2026-02-28"
    assert tarefas.proximo_prazo("2026-01-01", "semana", 1, hoje=date(2026, 3, 1)) >= "2026-03-01"
    assert tarefas.proximo_prazo(None, "dia", 2, hoje=date(2026, 5, 1)) == "2026-05-03"


# --- Projeto e plano ---------------------------------------------------------------------
def test_projeto_plano_rascunho_ajustado_e_aceito(cliente, ia_falsa):
    pedidos, respostas = ia_falsa
    assert cliente.post("/api/projeto/plano").status_code == 400  # sem tema
    p = cliente.patch("/api/projeto", json={"projeto_tema": "LED no cultivo indoor", "projeto_objetivos":
                                            ["Revisar a literatura", " ", "Medir produção"],
                                            "projeto_inicio": "2027-02-01", "projeto_fim": "2027-12-15"}).json()
    assert p["objetivos"] == ["Revisar a literatura", "Medir produção"]
    respostas["plano"] = {"resumo": "Plano", "marcos": [
        {"titulo": "Escrita", "inicio": "2027-10-01", "fim": "2027-12-10",
         "tarefas": [{"titulo": "Escrever relatório final", "prioridade": "alta"}]},
        {"titulo": "Revisão da literatura", "inicio": "2020-01-01", "fim": "data ruim",
         "tarefas": [{"titulo": "Buscar artigos"}, {"titulo": ""}, {"titulo": "Fichar 10 trabalhos",
                                                                    "prioridade": "urgente"}]},
        {"titulo": "", "inicio": "2027-03-01", "fim": "2027-04-01", "tarefas": []},
    ]}
    cliente.post("/api/projeto/plano")
    rodar_fila()
    rascunho = cliente.get("/api/projeto").json()["rascunho"]
    assert rascunho["estado"] == "pronto"
    marcos = rascunho["resultado"]["marcos"]
    assert [m["titulo"] for m in marcos] == ["Revisão da literatura", "Escrita"]  # em ordem; o vazio saiu
    assert marcos[0]["inicio"] == "2027-02-01" and marcos[0]["fim"] > marcos[0]["inicio"]  # datas ajustadas
    assert [t["titulo"] for t in marcos[0]["tarefas"]] == ["Buscar artigos", "Fichar 10 trabalhos"]
    assert marcos[0]["tarefas"][1]["prioridade"] == "media"

    criado = cliente.post("/api/projeto/plano/aceitar", json={"marcos": marcos}).json()
    assert criado == {"marcos": 2, "tarefas": 3}
    projeto = cliente.get("/api/projeto").json()
    assert projeto["rascunho"]["estado"] == "cancelado" and projeto["rascunho"]["etapa"] == "aceito"
    escrita = next(m for m in projeto["marcos"] if m["titulo"] == "Escrita")
    assert escrita["data_inicio"] == "2027-10-01" and escrita["origem"] == "plano"
    assert escrita["tarefas"][0]["prazo"] == "2027-12-10"


def test_ajustar_plano_divide_o_periodo_quando_faltam_datas():
    p = plano.ajustar_plano({"marcos": [{"titulo": "A", "tarefas": []}, {"titulo": "B", "tarefas": ["t1"]}]},
                            date(2027, 1, 1), date(2027, 12, 31))
    assert p["marcos"][0]["inicio"] == "2027-01-01" and p["marcos"][1]["inicio"] > p["marcos"][0]["inicio"]
    assert p["marcos"][1]["tarefas"] == [{"titulo": "t1", "prioridade": "media"}]


def test_ajustar_plano_tira_datas_coladas_no_titulo():
    bruto = {"marcos": [{"titulo": "Montagem da sala (2027-02-01 - 2027-03-31)", "tarefas": []},
                        {"titulo": "Relatório [nov/2027]", "tarefas": []},
                        {"titulo": "Ensaio (fase 2)", "tarefas": []}]}
    titulos = [m["titulo"] for m in plano.ajustar_plano(bruto, date(2027, 1, 1), date(2027, 12, 31))["marcos"]]
    assert titulos == ["Montagem da sala", "Relatório", "Ensaio (fase 2)"]


def test_sugestoes_da_ia_e_recomendacoes_do_hoje(cliente, ia_falsa):
    pedidos, respostas = ia_falsa
    cliente.patch("/api/projeto", json={"projeto_tema": "LED"})
    cliente.post("/api/tarefas", json={"titulo": "Comprar sensor"})
    respostas["sugestoes"] = {"sugestoes": [{"titulo": "Ler 2 artigos sobre LED", "motivo": "base teórica"},
                                            {"titulo": "", "motivo": "vazio"}]}
    assert cliente.post("/api/hoje/sugestoes").status_code == 202
    rodar_fila()
    h = cliente.get("/api/hoje").json()
    assert [s["titulo"] for s in h["sugestoes_ia"]["resultado"]["sugestoes"]] == ["Ler 2 artigos sobre LED"]
    assert "Comprar sensor" in pedidos[-1]["pedido"] and "Tema: LED" in pedidos[-1]["pedido"]

    # recomendação de prazo: marco em poucos dias
    em5 = (date.today() + timedelta(days=5)).isoformat()
    cliente.post("/api/marcos", json={"titulo": "Entrega parcial", "data_prevista": em5})
    h = cliente.get("/api/hoje").json()
    assert any("Entrega parcial" in r["titulo"] for r in h["recomendacoes"]["prazos"])


def test_migracao_da_05_acrescenta_colunas_e_tabelas(tmp_path, monkeypatch):
    """Um banco da 0.3 (esquema 5) ganha as colunas novas dos marcos e as tabelas da IA e das tarefas."""
    monkeypatch.setenv("CANNALAB_DADOS", str(tmp_path))
    from cannalab.nucleo import banco

    caminho = tmp_path / "cannalab.db"
    con = banco.conectar(caminho)
    con.execute("ALTER TABLE marcos DROP COLUMN data_inicio")
    con.execute("ALTER TABLE marcos DROP COLUMN origem")
    for tabela in ("tarefa_passos", "tarefas", "ia_trabalhos", "obra_analises", "pdf_textos", "cache_web"):
        con.execute(f"DROP TABLE {tabela}")
    con.execute("INSERT INTO marcos (titulo) VALUES ('Antigo')")
    con.execute("PRAGMA user_version = 5")
    con.commit()
    con.close()
    banco.esquecer(caminho)
    con = banco.conectar(caminho)
    m = dict(con.execute("SELECT * FROM marcos WHERE titulo = 'Antigo'").fetchone())
    assert m["origem"] == "manual" and m["data_inicio"] is None
    assert con.execute("SELECT COUNT(*) FROM tarefas").fetchone()[0] == 0
    assert con.execute("PRAGMA user_version").fetchone()[0] == banco.VERSAO_ESQUEMA
    con.close()
