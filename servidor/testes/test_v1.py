"""v1.0: aviso de versão nova, pastas por sistema, referências, inventário e primeiro uso."""

from __future__ import annotations

import httpx
import pytest
from cannalab import __version__
from cannalab.nucleo import atualizacao, config


# --- Versão nova -------------------------------------------------------------------------
def test_aviso_de_versao_nova_usa_cache_e_compara_numeros(cliente, monkeypatch):
    chamadas = []

    def consultar():
        chamadas.append(1)
        return {"versao": "99.0.10", "url": "https://github.com/x/y/releases/tag/v99.0.10", "notas": "Novidades",
                "publicado_em": None}

    monkeypatch.setattr(atualizacao, "_consultar", consultar)
    r = cliente.get("/api/atualizacao").json()
    assert r["nova"] and r["ultima"] == "99.0.10" and r["atual"] == __version__
    cliente.get("/api/atualizacao")
    assert len(chamadas) == 1  # a segunda veio do cache
    cliente.get("/api/atualizacao", params={"forcar": True})
    assert len(chamadas) == 2

    # versão igual ou mais antiga não é "nova" (comparação numérica: 1.10 > 1.9)
    assert atualizacao._tupla("1.10.0") > atualizacao._tupla("1.9.9")
    monkeypatch.setattr(atualizacao, "_consultar", lambda: {"versao": __version__, "url": "u", "notas": ""})
    assert cliente.get("/api/atualizacao", params={"forcar": True}).json()["nova"] is False


def test_aviso_de_versao_desligado_ou_sem_internet(cliente, monkeypatch):
    def falhar():
        raise httpx.ConnectError("sem rede")

    monkeypatch.setattr(atualizacao, "_consultar", falhar)
    r = cliente.get("/api/atualizacao").json()
    assert r["erro"] and not r["nova"]
    cliente.patch("/api/configuracoes", json={"verificar_atualizacoes": False})
    monkeypatch.setattr(atualizacao, "_consultar", lambda: (_ for _ in ()).throw(AssertionError("não devia consultar")))
    assert cliente.get("/api/atualizacao").json() == {**r, "ligado": False, "erro": None}


def test_pasta_de_dados_do_sistema(monkeypatch, tmp_path):
    monkeypatch.setattr(config.sys, "platform", "win32")
    monkeypatch.setenv("APPDATA", str(tmp_path))
    assert config.pasta_dados_do_sistema() == tmp_path / "Cannalab" / "dados"
    monkeypatch.setattr(config.sys, "platform", "linux")
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
    assert config.pasta_dados_do_sistema() == tmp_path / "cannalab"


# --- Referências ---------------------------------------------------------------------------
def test_guia_de_primeiro_uso_so_aparece_com_banco_vazio(cliente):
    assert cliente.get("/api/primeiro-uso").json()["mostrar"] is True
    cliente.post("/api/simulacao/espacos", json={"nome": "Sala"})
    r = cliente.get("/api/primeiro-uso").json()
    assert r["mostrar"] is False and r["tem_espaco"] is True
    cliente.delete(f"/api/simulacao/espacos/{cliente.get('/api/simulacao/espacos').json()[0]['id']}")
    assert cliente.get("/api/primeiro-uso").json()["mostrar"] is True
    cliente.patch("/api/configuracoes", json={"boas_vindas_concluidas": True})
    assert cliente.get("/api/primeiro-uso").json()["mostrar"] is False


def test_rascunho_abnt_de_artigo_livro_e_sem_autor():
    from cannalab.biblioteca.referencias import autor_abnt, sugerir

    assert autor_abnt("Silva, Ana Maria da") == "SILVA, A. M."
    artigo = sugerir({"titulo": "Efeito do LED no cultivo indoor", "autores": ["Silva, Ana", "Costa, João Pedro"],
                      "ano": 2024, "periodico": "Revista Brasileira de Botânica", "doi": "10.1590/abc"})
    assert artigo == ("SILVA, A.; COSTA, J. P. Efeito do LED no cultivo indoor. **Revista Brasileira de Botânica**, "
                      "2024. DOI: 10.1590/abc.")
    livro = sugerir({"titulo": "Fisiologia vegetal", "autores": ["Taiz, Lincoln"], "ano": 2017,
                     "tipo_documento": "livro", "editora": "Artmed"})
    assert livro == "TAIZ, L. **Fisiologia vegetal**. [S.l.]: Artmed, 2017."
    muitos = sugerir({"titulo": "X", "autores": ["A, B", "C, D", "E, F", "G, H"], "ano": 2020})
    assert muitos.startswith("A, B. et al. X. 2020.")
    sem_autor = sugerir({"titulo": "Manual de cultivo", "url": "https://exemplo.org"})
    assert sem_autor == "MANUAL de cultivo. [s.d.]. Disponível em: https://exemplo.org."


def test_referencia_salva_e_lista_em_ordem_alfabetica(cliente):
    a = cliente.post("/api/obras", json={"titulo": "Zeta", "autores": ["Zeta, Ana"], "ano": 2020,
                                          "colecoes": ["Relatório"]}).json()
    b = cliente.post("/api/obras", json={"titulo": "Alfa", "autores": ["Moura, Bia"], "ano": 2021,
                                          "colecoes": ["Relatório"]}).json()
    sugestao = cliente.get(f"/api/obras/{a['id']}/referencia/sugestao").json()["texto"]
    assert sugestao.startswith("ZETA, A.")
    assert cliente.get(f"/api/obras/{a['id']}").json()["referencia"] is None  # sugerir não grava

    texto = "ABREU, A. Zeta revisada. **Revista**, 2020."
    assert cliente.patch(f"/api/obras/{a['id']}", json={"referencia": texto}).json()["referencia"] == texto

    lista = cliente.get("/api/referencias", params={"ids": f"{b['id']},{a['id']}"}).json()
    assert [i["obra_id"] for i in lista["itens"]] == [a["id"], b["id"]]  # ABREU antes de MOURA
    assert [i["sugerida"] for i in lista["itens"]] == [False, True] and lista["sem_referencia"] == 1

    colecao = next(c for c in a["colecoes"] if c["nome"] == "Relatório")
    por_colecao = cliente.get("/api/referencias", params={"colecao_id": colecao["id"]}).json()
    assert len(por_colecao["itens"]) == 2
    assert cliente.get("/api/referencias", params={"colecao_id": 999}).status_code == 404


# --- Inventário ----------------------------------------------------------------------------
def _espaco(cliente, nome="Sala A", fase="vegetativo", **extra):
    r = cliente.post("/api/simulacao/espacos", json={"nome": nome, "largura": 2, "comprimento": 2, "altura": 2.4,
                                                    "fase": fase, **extra})
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _vasos(cliente, espaco_id):
    objetos = cliente.get(f"/api/simulacao/espacos/{espaco_id}").json()["objetos"]
    return [o for o in objetos if o["tipo"].startswith("vaso")]


def test_plantio_ocupa_vasos_vazios_e_cria_os_que_faltam(cliente):
    a = _espaco(cliente)
    vaso = {"id": "v1", "tipo": "vaso_11", "x": 0.3, "y": 0.3, "largura": 0.25, "profundidade": 0.25, "altura": 0.25}
    cliente.put(f"/api/simulacao/espacos/{a}/objetos", json=[vaso])
    r = cliente.post("/api/inventario/plantas", json={"espaco_id": a, "quantidade": 3, "genetica": "CBD Kush"})
    assert r.status_code == 201, r.text
    plantas = r.json()
    assert [p["codigo"] for p in plantas] == ["P-001", "P-002", "P-003"]
    assert plantas[0]["objeto_id"] == "v1" and plantas[0]["fase"] == "vegetativo"
    vasos = _vasos(cliente, a)
    assert len(vasos) == 3 and all(v["planta_codigo"] for v in vasos)
    # novos vasos são do mesmo tipo, dentro da sala e sem encostar uns nos outros
    assert all(v["tipo"] == "vaso_11" for v in vasos)
    caixas = [(v["x"], v["y"]) for v in vasos]
    assert len(set(caixas)) == 3 and all(0 < x < 2 and 0 < y < 2 for x, y in caixas)

    resumo = cliente.get("/api/inventario").json()
    sala = next(e for e in resumo["espacos"] if e["espaco_id"] == a)
    assert sala["plantas"] == 3 and sala["por_fase"] == {"vegetativo": 3}
    assert [m["tipo"] for m in resumo["movimentos"]] == ["plantio"] * 3


def test_vaso_preenchido_na_simulacao_vira_planta_e_edicao_volta_para_o_vaso(cliente):
    a = _espaco(cliente, fase="floracao")
    vaso = {"id": "v1", "tipo": "vaso_20", "x": 0.5, "y": 0.5, "largura": 0.32, "profundidade": 0.32, "altura": 0.28,
            "planta_codigo": "Mãe 1", "planta_genetica": "Charlotte", "planta_inicio": "2027-01-10"}
    cliente.put(f"/api/simulacao/espacos/{a}/objetos", json=[vaso, {**vaso, "id": "v2", "x": 1.2, "planta_codigo": None,
                                                                    "planta_genetica": None, "planta_inicio": None}])
    plantas = cliente.get("/api/inventario/plantas").json()
    assert [(p["codigo"], p["genetica"], p["fase"]) for p in plantas] == [("Mãe 1", "Charlotte", "floracao")]
    pid = plantas[0]["id"]
    r = cliente.patch(f"/api/inventario/plantas/{pid}", json={"codigo": "M-01", "fase": "mae"})
    assert r.status_code == 200 and r.json()["fase"] == "mae"
    assert next(v for v in _vasos(cliente, a) if v["id"] == "v1")["planta_codigo"] == "M-01"
    # salvar a planta 2D de novo (como a interface faz) não duplica nem desfaz a edição
    objetos = cliente.get(f"/api/simulacao/espacos/{a}").json()["objetos"]
    cliente.put(f"/api/simulacao/espacos/{a}/objetos", json=objetos)
    assert [p["codigo"] for p in cliente.get("/api/inventario/plantas").json()] == ["M-01"]
    # código repetido é recusado
    cliente.post("/api/inventario/plantas", json={"espaco_id": a, "codigo": "X-1"})
    assert cliente.patch(f"/api/inventario/plantas/{pid}", json={"codigo": "X-1"}).status_code == 400


def test_clones_transferencia_e_fase_do_espaco(cliente):
    a = _espaco(cliente, "Mães", fase="vegetativo")
    b = _espaco(cliente, "Floração", fase="floracao")
    mae = cliente.post("/api/inventario/plantas", json={"espaco_id": a, "genetica": "Harlequin"}).json()[0]
    clones = cliente.post(f"/api/inventario/plantas/{mae['id']}/clones", json={"quantidade": 2}).json()
    assert [c["codigo"] for c in clones] == ["P-001.1", "P-001.2"]
    assert (clones[0]["origem"], clones[0]["mae_codigo"], clones[0]["genetica"]) == ("clone", "P-001", "Harlequin")
    assert clones[0]["fase"] == "muda"

    vaso_antigo = clones[0]["objeto_id"]
    t = cliente.post(f"/api/inventario/plantas/{clones[0]['id']}/transferir", json={"espaco_id": b})
    assert t.status_code == 200, t.text
    assert t.json()["espaco_id"] == b
    assert vaso_antigo not in [v["id"] for v in _vasos(cliente, a)]
    assert [v["planta_codigo"] for v in _vasos(cliente, b)] == ["P-001.1"]
    de_novo = cliente.post(f"/api/inventario/plantas/{clones[0]['id']}/transferir", json={"espaco_id": b})
    assert de_novo.status_code == 400

    r = cliente.post(f"/api/inventario/espacos/{a}/fase", json={"fase": "floracao"})
    assert r.json() == {"alteradas": 2}
    eventos = cliente.get("/api/diario", params={"espaco_id": b}).json()
    assert "chegou de Mães" in str(eventos)


def test_colheita_secagem_saidas_e_rendimento(cliente):
    a = _espaco(cliente)
    ids = [p["id"] for p in cliente.post("/api/inventario/plantas", json={"espaco_id": a, "quantidade": 4}).json()]
    descarte = cliente.post(f"/api/inventario/plantas/{ids[3]}/descartar", json={"motivo": "macho"}).json()
    assert descarte["estado"] == "descartada" and descarte["objeto_id"] is None
    morta = cliente.post("/api/inventario/colheitas", json={"planta_ids": [ids[3]], "peso_fresco": 10})
    assert morta.status_code == 400

    lote = cliente.post("/api/inventario/colheitas", json={"planta_ids": ids[:3], "peso_fresco": 600,
                                                           "data": "2027-05-12"}).json()
    assert lote["codigo"] == "L-001" and lote["etapa"] == "secando" and lote["saldo"] == 600
    assert lote["plantas"] == ["P-001", "P-002", "P-003"]
    assert all(not v["planta_codigo"] for v in _vasos(cliente, a))  # vasos ficam vazios para o próximo ciclo
    # a Simulação reenviando a planta 2D antiga (desfazer) não ressuscita as plantas colhidas
    antigos = [{**v, "planta_codigo": f"P-00{i + 1}"} for i, v in enumerate(_vasos(cliente, a))]
    cliente.put(f"/api/simulacao/espacos/{a}/objetos", json=antigos)
    assert cliente.get("/api/inventario/plantas").json() == []
    assert all(not v["planta_codigo"] for v in _vasos(cliente, a))

    assert cliente.post(f"/api/inventario/lotes/{lote['id']}/secagem", json={"peso_seco": 700}).status_code == 400
    seco = cliente.post(f"/api/inventario/lotes/{lote['id']}/secagem", json={"peso_seco": 150, "data": "2027-05-26"})
    assert seco.status_code == 200, seco.text
    seco = seco.json()
    assert (seco["etapa"], seco["saldo"], seco["rendimento"], seco["seco_por_planta"], seco["seco_por_m2"]) == \
        ("seco", 150, 25.0, 50.0, 37.5)

    r = cliente.post(f"/api/inventario/lotes/{lote['id']}/saidas",
                     json={"tipo": "amostra", "quantidade": 10, "detalhe": "Laboratório de cromatografia",
                           "data": "2027-06-02"})
    assert r.json()["saldo"] == 140, r.text
    assert cliente.post(f"/api/inventario/lotes/{lote['id']}/saidas",  # antes da secagem terminar
                        json={"tipo": "amostra", "quantidade": 1, "detalhe": "x",
                              "data": "2027-05-20"}).status_code == 400
    assert cliente.post(f"/api/inventario/lotes/{lote['id']}/saidas",
                        json={"tipo": "descarte", "quantidade": 500, "detalhe": "fungo",
                              "data": "2027-06-03"}).status_code == 400
    mov = cliente.get(f"/api/inventario/lotes/{lote['id']}").json()["movimentos"]
    assert [m["tipo"] for m in mov] == ["amostra", "secagem", "colheita"]
    assert cliente.delete(f"/api/inventario/movimentos/{mov[0]['id']}").status_code == 204
    assert cliente.delete(f"/api/inventario/movimentos/{mov[1]['id']}").status_code == 400  # secagem não se desfaz

    totais = cliente.get("/api/inventario").json()["totais"]
    assert totais["seco"] == 150 and totais["colhidas"] == 3 and totais["descartadas"] == 1 and totais["plantas"] == 0


def test_planta_excluida_vai_para_lixeira_e_volta(cliente):
    a = _espaco(cliente)
    p = cliente.post("/api/inventario/plantas", json={"espaco_id": a}).json()[0]
    lixeira_id = cliente.delete(f"/api/inventario/plantas/{p['id']}").json()["lixeira_id"]
    assert cliente.get("/api/inventario/plantas").json() == []
    assert cliente.post(f"/api/lixeira/{lixeira_id}/restaurar").status_code == 200
    assert [x["codigo"] for x in cliente.get("/api/inventario/plantas").json()] == ["P-001"]


def test_espaco_duplicado_nao_duplica_plantas_e_exemplo_traz_plantas(cliente):
    a = _espaco(cliente)
    cliente.post("/api/inventario/plantas", json={"espaco_id": a, "quantidade": 2})
    copia = cliente.post(f"/api/simulacao/espacos/{a}/duplicar").json()
    assert len(cliente.get("/api/inventario/plantas").json()) == 2
    assert all(not v["planta_codigo"] for v in _vasos(cliente, copia["id"]))

    cliente.post("/api/exemplo")
    n = len(cliente.get("/api/inventario/plantas").json())
    assert n > 2
    cliente.delete("/api/exemplo")
    assert len(cliente.get("/api/inventario/plantas").json()) == 2


# --- Escala --------------------------------------------------------------------------------
@pytest.mark.parametrize("por_intervalo", [False, True])
def test_serie_longa_vira_medias_por_intervalo_sem_perder_pontas(cliente, monkeypatch, por_intervalo):
    from cannalab.nucleo.banco import conectar
    from cannalab.simulacao import espacos

    if por_intervalo:  # o caminho de "um ano de sensor", com poucos dados
        monkeypatch.setattr(espacos, "MUITAS_LEITURAS", 1000)

    espaco = cliente.post("/api/simulacao/espacos", json={"nome": "Sensores"}).json()["id"]
    leituras = [(espaco, "temperatura", 20 + (m % 60) / 10,
                 f"2026-03-{1 + m // 1440:02d}T{m // 60 % 24:02d}:{m % 60:02d}") for m in range(3 * 1440)]
    con = conectar()
    with con:  # 3 dias, 1 leitura por minuto
        con.executemany("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, origem) "
                        "VALUES (?, ?, ?, ?, 'sensor')", leituras)
    con.close()
    rota = f"/api/simulacao/espacos/{espaco}/serie"
    serie = cliente.get(rota, params={"metrica": "temperatura", "pontos": 30}).json()
    assert 25 <= len(serie) <= 31
    assert serie[0]["data"] == "2026-03-01T00:00" and serie[0]["minimo"] == 20
    assert all(p["minimo"] <= p["valor"] <= p["maximo"] for p in serie)
    assert max(p["maximo"] for p in serie) == 25.9  # a última leitura (23:59 do 3º dia) entra
    assert [p["data"] for p in serie] == sorted(p["data"] for p in serie)
    curta = cliente.get(rota, params={"metrica": "temperatura", "desde": "2026-03-03T23:50"}).json()
    assert len(curta) == 10 and curta[-1]["data"] == "2026-03-03T23:59"  # poucas: vêm uma a uma

    analise = cliente.get(f"/api/simulacao/espacos/{espaco}/analise").json()
    temperatura = next(m for m in analise["metricas"] if m["chave"] == "temperatura")
    assert temperatura["medido_em"] == "2026-03-03T23:59" and temperatura["medicoes"] == 3 * 1440
