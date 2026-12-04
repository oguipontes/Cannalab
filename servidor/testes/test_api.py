"""Testes de ponta a ponta da API (biblioteca, PDFs, orçamento, marcos e dados)."""

from __future__ import annotations

import io
import zipfile

from cannalab.biblioteca import obras
from cannalab.nucleo import banco, config
from conftest import pdf_minimo


def criar_obra(cliente, **campos):
    dados = {"titulo": "Cannabis indoor e LED", "autores": ["Silva, Ana"], "ano": 2021, **campos}
    resposta = cliente.post("/api/obras", json=dados)
    assert resposta.status_code == 201, resposta.text
    return resposta.json()


def test_saude_e_inicio_com_banco_novo(cliente):
    assert cliente.get("/api/saude").json() == {"ok": True}
    inicio = cliente.get("/api/inicio").json()
    assert inicio["trabalhos"]["total"] == 0
    assert inicio["marcos"]["marcos"] == [], "banco novo começa sem marcos (o primeiro uso guia o projeto)"
    assert inicio["orcamento"]["itens"] == 0


def test_crud_de_obra_com_taxonomias_e_busca(cliente):
    obra = criar_obra(cliente, doi="https://doi.org/10.1/ABC", nicho="Iluminação", tags=["LED", "led "],
                      colecoes=["Bolsa"])
    assert obra["doi"] == "10.1/abc"
    assert obra["nicho"]["nome"] == "Iluminação"
    assert [t["nome"] for t in obra["tags"]] == ["led"]

    # duplicata pelo DOI
    r = cliente.post("/api/obras", json={"titulo": "Outro", "doi": "10.1/abc"})
    assert r.status_code == 409 and r.json()["detail"]["obra_id"] == obra["id"]

    # edição parcial
    r = cliente.patch(f"/api/obras/{obra['id']}", json={"status_leitura": "lendo", "favorito": True, "avaliacao": 4})
    assert r.json()["status_leitura"] == "lendo" and r.json()["favorito"] is True
    assert cliente.patch(f"/api/obras/{obra['id']}", json={"avaliacao": 9}).status_code == 422

    # busca sem acento e por prefixo
    assert len(cliente.get("/api/obras", params={"busca": "ilumina"}).json()) == 1
    assert len(cliente.get("/api/obras", params={"busca": "iluminacao"}).json()) == 1
    assert len(cliente.get("/api/obras", params={"favorito": True}).json()) == 1
    assert cliente.get("/api/obras", params={"busca": "inexistente"}).json() == []

    tax = cliente.get("/api/taxonomias").json()
    assert tax["nichos"][0]["total"] == 1

    assert cliente.delete(f"/api/obras/{obra['id']}").json()["lixeira_id"]
    assert cliente.get(f"/api/obras/{obra['id']}").status_code == 404


def test_nicho_sem_etiquetas_busca_e_limpeza(cliente):
    obra = criar_obra(cliente, nicho="Hidroponia")
    assert len(cliente.get("/api/obras", params={"busca": "hidroponia"}).json()) == 1

    # editar outro campo não mexe no nicho; enviar nicho null remove
    r = cliente.patch(f"/api/obras/{obra['id']}", json={"avaliacao": 3})
    assert r.json()["nicho"]["nome"] == "Hidroponia"
    r = cliente.patch(f"/api/obras/{obra['id']}", json={"nicho": None})
    assert r.json()["nicho"] is None
    assert cliente.get("/api/obras", params={"busca": "hidroponia"}).json() == []


def test_migracao_refaz_indice_sem_recriar_padroes(tmp_path):
    caminho = tmp_path / "antigo.db"
    con = banco.conectar(caminho)
    with con:
        obras.criar_obra(con, {"titulo": "Estudo", "nicho": "Hidroponia"})
        con.execute("UPDATE busca SET etiquetas = NULL")  # como a versão 2 gravava
        con.execute("DELETE FROM marcos")  # apagados pelo usuário: não devem voltar
    con.execute("PRAGMA user_version = 2")
    con.close()
    banco._preparados.discard(str(caminho))

    con = banco.conectar(caminho)
    assert len(obras.listar_obras(con, busca="hidroponia")) == 1
    assert banco.escalar(con, "SELECT COUNT(*) FROM marcos") == 0
    con.close()


def test_pdf_analisar_anexar_ler_anotar_e_limpar(cliente):
    conteudo = pdf_minimo("Fotoperiodo em cannabis")
    r = cliente.post("/api/pdfs/analisar", params={"consultar": False},
                     files={"arquivo": ("artigo.pdf", conteudo, "application/pdf")})
    assert r.status_code == 200, r.text
    analise = r.json()
    assert analise["paginas"] == 2
    assert analise["sugestao"]["titulo"] == "Fotoperiodo em cannabis"

    obra = criar_obra(cliente, titulo=analise["sugestao"]["titulo"], pdf_sha=analise["sha"], pdf_nome="artigo.pdf")
    arquivo = obra["arquivos"][0]
    assert arquivo["paginas"] == 2

    pdf = cliente.get(f"/api/arquivos/{arquivo['id']}/pdf")
    assert pdf.status_code == 200 and pdf.content == conteudo

    nota = cliente.post(f"/api/arquivos/{arquivo['id']}/anotacoes", json={
        "pagina": 1, "tipo": "destaque", "cor": "#f6e58d", "texto": "trecho",
        "retangulos": [{"x": 0.1, "y": 0.2, "w": 0.3, "h": 0.02}],
    }).json()
    assert nota["retangulos"][0]["w"] == 0.3
    assert cliente.patch(f"/api/anotacoes/{nota['id']}", json={"comentario": "importante"}).status_code == 204
    assert cliente.get(f"/api/arquivos/{arquivo['id']}/anotacoes").json()[0]["comentario"] == "importante"

    caminho = config.pasta_pdfs() / f"{analise['sha']}.pdf"
    assert caminho.exists()
    lixeira_id = cliente.delete(f"/api/obras/{obra['id']}").json()["lixeira_id"]
    assert caminho.exists(), "enquanto o trabalho está na lixeira, o PDF fica no disco"
    restaurado = cliente.post(f"/api/lixeira/{lixeira_id}/restaurar")
    assert restaurado.status_code == 200, restaurado.text
    obra2 = cliente.get(f"/api/obras/{obra['id']}").json()
    assert obra2["arquivos"][0]["id"] == arquivo["id"], "volta com o mesmo id e o mesmo PDF"
    assert cliente.get(f"/api/arquivos/{arquivo['id']}/anotacoes").json()[0]["comentario"] == "importante"
    cliente.delete(f"/api/obras/{obra['id']}")
    assert cliente.delete("/api/lixeira").json()["apagados"] == 1
    assert not caminho.exists(), "esvaziar a lixeira remove o PDF sem dono"


def test_pdf_invalido(cliente):
    r = cliente.post("/api/pdfs/analisar", files={"arquivo": ("x.pdf", b"nao sou pdf", "application/pdf")})
    assert r.status_code == 400


def test_notas_e_bibtex(cliente):
    obra = criar_obra(cliente, doi="10.5/xyz", periodico="Plant Science")
    notas = cliente.post(f"/api/obras/{obra['id']}/notas", json={"texto": "Rever método"}).json()
    assert notas[0]["texto"] == "Rever método"
    bib = cliente.get("/api/exportar/bibtex").text
    assert "@article" in bib and "10.5/xyz" in bib


def test_exemplo_painel_e_apagar(cliente):
    r = cliente.post("/api/exemplo").json()
    assert r["novos"] > 5
    painel = cliente.get("/api/painel").json()
    assert painel["total"] == r["novos"]
    assert painel["por_ano"] and painel["insights"]
    orc = cliente.get("/api/orcamento").json()
    assert orc["capex_total"] > 0 and len(orc["cenarios"]) == 3
    assert orc["monte_carlo"]["p50"] > 0
    removidos = cliente.delete("/api/exemplo").json()["removidos"]
    assert removidos > 0
    assert cliente.get("/api/obras").json() == []


def test_orcamento_crud(cliente):
    novo = cliente.post("/api/orcamento/itens", json={
        "item": "Painel LED", "categoria": "iluminacao", "quantidade": 2, "preco_unitario": 1000,
        "potencia_w": 240, "horas_dia": 12, "vida_util_anos": 5,
    })
    assert novo.status_code == 201, novo.text
    item_id = novo.json()["id"]
    copia = cliente.post(f"/api/orcamento/itens/{item_id}/duplicar").json()["id"]
    cliente.patch(f"/api/orcamento/itens/{copia}", json={"quantidade": 1})
    orc = cliente.get("/api/orcamento").json()
    assert orc["capex_total"] == 3000
    assert orc["energia_kwh_mes"] > 0

    assert cliente.post("/api/orcamento/cenarios", json={"nome": "Base"}).status_code == 409
    cid = cliente.post("/api/orcamento/cenarios", json={"nome": "Crise", "fator_precos": 1.5}).json()["id"]
    assert any(c["nome"] == "Crise" for c in cliente.get("/api/orcamento").json()["cenarios"])
    cliente.delete(f"/api/orcamento/cenarios/{cid}")

    premissas = cliente.put("/api/orcamento/premissas", json={"tarifa_kwh": 1.1}).json()
    assert premissas["tarifa_kwh"] == 1.1

    csv = cliente.get("/api/orcamento/itens.csv").text
    assert "Painel LED" in csv
    assert "CAPEX" in cliente.get("/api/orcamento/relatorio.md").text
    cliente.delete(f"/api/orcamento/itens/{item_id}")
    assert len(cliente.get("/api/orcamento").json()["itens"]) == 1


def test_marcos_e_configuracoes(cliente):
    resumo = cliente.post("/api/marcos", json={"titulo": "Qualificação", "data_prevista": "2027-05-10"}).json()
    marco = next(m for m in resumo["marcos"] if m["titulo"] == "Qualificação")
    resumo = cliente.patch(f"/api/marcos/{marco['id']}", json={"progresso": 100}).json()
    assert resumo["concluidos"] >= 1
    assert cliente.patch(f"/api/marcos/{marco['id']}", json={"progresso": 150}).status_code == 422
    cliente.delete(f"/api/marcos/{marco['id']}")

    cfg = cliente.patch("/api/configuracoes", json={"nome_usuario": "Guilherme", "chave_estranha": 1}).json()
    assert cfg["nome_usuario"] == "Guilherme" and "chave_estranha" not in cfg


def test_importar_csv_e_backup(cliente):
    csv = "titulo,autores,ano,tags\nEstudo A,\"Souza, B; Lima, C\",2020,solo; rega\nEstudo A,,2020,\n"
    r = cliente.post("/api/importar", files={"arquivo": ("refs.csv", csv.encode(), "text/csv")}).json()
    assert r["novos"] == 1 and r["existentes"] == 1

    zipado = zipfile.ZipFile(io.BytesIO(cliente.get("/api/backup").content))
    assert "cannalab.db" in zipado.namelist()
