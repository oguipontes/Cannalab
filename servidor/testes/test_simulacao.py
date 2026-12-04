"""Testes da Simulação: espaços, planta, estimativas, metas, medições, custos e exemplo."""

from __future__ import annotations

import pytest
from cannalab.simulacao import estimativas


def criar_espaco(cliente, **campos):
    r = cliente.post("/api/simulacao/espacos", json={"nome": "Sala", "largura": 3, "comprimento": 2.5,
                                                      "altura": 2.6, "fase": "floracao", **campos})
    assert r.status_code == 201, r.text
    return r.json()


def objeto(cat, oid, tipo, x, y, **extra):
    t = cat["tipos"][tipo]
    return {"id": oid, "tipo": tipo, "x": x, "y": y, "largura": t["largura"], "profundidade": t["profundidade"],
            "altura": t["altura"], "elevacao": t["elevacao"], **extra}


def montar(cliente, espaco_id, cat):
    objetos = [objeto(cat, "estufa", "estufa_120", 0.8, 0.8), objeto(cat, "led", "led_650", 0.8, 0.8, elevacao=1.8),
               objeto(cat, "exaustor", "exaustor_150", 0.8, 0.2, elevacao=2.2)]
    objetos += [objeto(cat, f"v{i}", "vaso_20", 0.5 + 0.6 * (i % 2), 0.5 + 0.6 * (i // 2)) for i in range(4)]
    r = cliente.put(f"/api/simulacao/espacos/{espaco_id}/objetos", json=objetos)
    assert r.status_code == 200, r.text
    return r.json()


def metrica(analise, chave):
    return next(m for m in analise["metricas"] if m["chave"] == chave)


def test_psicrometria():
    w = estimativas.razao_mistura(25, 60)
    assert estimativas.ur_de(25, w) == pytest.approx(60, abs=0.01)
    assert estimativas.psat(25) == pytest.approx(3.17, abs=0.01)


def test_espaco_planta_e_estimativas(cliente):
    cat = cliente.get("/api/simulacao/catalogo").json()
    assert "vaso_20" in cat["tipos"] and cat["metas"]["floracao"]["umidade"] == {"minimo": 40, "maximo": 55}
    e = criar_espaco(cliente)
    assert len(montar(cliente, e["id"], cat)) == 7
    assert cliente.get("/api/simulacao/espacos").json()[0]["plantas"] == 4

    a = cliente.get(f"/api/simulacao/espacos/{e['id']}/analise").json()
    assert a["resumo"]["plantas"] == 4 and a["resumo"]["area"] == pytest.approx(7.5)
    # 1750 µmol/s × 0,9 na estufa de 1,44 m²
    assert metrica(a, "ppfd")["estimado"] == pytest.approx(1750 * 0.9 / 1.44)
    assert metrica(a, "fotoperiodo")["valor"] == 12
    assert metrica(a, "cobertura_luz")["valor"] == 100
    assert metrica(a, "ph")["estimado"] is None and metrica(a, "ph")["status"] == "sem_dado"
    titulos = {x["titulo"] for x in a["avisos"]}
    assert "Sem câmera de segurança" in titulos and "Sem iluminação" not in titulos
    assert a["custos"]["investimento"] == pytest.approx(1100 + 4200 + 450 + 4 * 22)
    assert a["custos"]["kwh_mes"] == pytest.approx(650 * 12 * 30 / 1000 + 60 * 24 * 30 / 1000)

    # mais luz e calor sem climatizador -> mais quente; um split traz para o ponto de ajuste
    sem_ar = metrica(a, "temperatura")["estimado"]
    objetos = cliente.get(f"/api/simulacao/espacos/{e['id']}").json()["objetos"]
    cliente.put(f"/api/simulacao/espacos/{e['id']}/objetos",
                json=[*objetos, objeto(cat, "ar", "ar_split", 2, 0.1)])
    com_ar = metrica(cliente.get(f"/api/simulacao/espacos/{e['id']}/analise").json(), "temperatura")["estimado"]
    assert com_ar < sem_ar and com_ar >= 24 - 1e-6

    # remover objetos: o que não vem na lista sai
    assert len(cliente.put(f"/api/simulacao/espacos/{e['id']}/objetos", json=objetos[:2]).json()) == 2


def test_metas_medicoes_e_status(cliente):
    cat = cliente.get("/api/simulacao/catalogo").json()
    e = criar_espaco(cliente)
    montar(cliente, e["id"], cat)
    base = f"/api/simulacao/espacos/{e['id']}"

    r = cliente.put(f"{base}/metas", json={"fase": "floracao", "metas": {"umidade": {"minimo": 45, "maximo": 50}}})
    assert r.status_code == 204
    assert cliente.get(base).json()["metas"]["floracao"]["umidade"]["personalizada"] is True

    r = cliente.post(f"{base}/medicoes", json={"data": "2027-03-10T10:00", "valores": {"umidade": 70, "ph": 6.2}})
    assert r.json()["registradas"] == 2
    cliente.post(f"{base}/medicoes", json={"data": "2027-03-11T10:00", "valores": {"umidade": 48}})
    a = cliente.get(f"{base}/analise").json()
    u = metrica(a, "umidade")
    assert u["origem"] == "medicao" and u["valor"] == 48 and u["status"] == "ok" and u["medicoes"] == 2
    assert metrica(a, "ph")["status"] == "ok"

    # voltar à meta de referência
    cliente.put(f"{base}/metas", json={"fase": "floracao", "metas": {"umidade": None}})
    assert cliente.get(base).json()["metas"]["floracao"]["umidade"]["maximo"] == 55
    assert cliente.post(f"{base}/medicoes", json={"data": "2027-03-11", "valores": {"xyz": 1}}).status_code == 400

    medicoes = cliente.get(f"{base}/medicoes", params={"metrica": "umidade"}).json()
    assert [m["valor"] for m in medicoes] == [70, 48]
    cliente.delete(f"{base}/medicoes/{medicoes[0]['id']}")
    assert len(cliente.get(f"{base}/medicoes").json()) == 2


def test_ligar_ao_orcamento_duplicar_e_excluir(cliente):
    cat = cliente.get("/api/simulacao/catalogo").json()
    e = criar_espaco(cliente)
    montar(cliente, e["id"], cat)
    base = f"/api/simulacao/espacos/{e['id']}"

    item_id = cliente.post(f"{base}/objetos/v0/item").json()["item_id"]
    objetos = cliente.get(base).json()["objetos"]
    assert sum(1 for o in objetos if o["item_id"] == item_id) == 4  # os 4 vasos iguais
    cliente.patch(f"/api/orcamento/itens/{item_id}", json={"preco_unitario": 50})
    a = cliente.get(f"{base}/analise").json()
    assert a["custos"]["investimento"] == pytest.approx(1100 + 4200 + 450 + 4 * 50)
    assert a["custos"]["sem_item"] == 3

    # excluir o item do orçamento desliga os objetos (o preço de referência volta)
    cliente.delete(f"/api/orcamento/itens/{item_id}")
    assert all(o["item_id"] is None for o in cliente.get(base).json()["objetos"])

    copia = cliente.post(f"{base}/duplicar").json()["id"]
    assert len(cliente.get(f"/api/simulacao/espacos/{copia}").json()["objetos"]) == 7
    assert cliente.get(f"/api/simulacao/espacos/{copia}/relatorio.md").text.startswith("# Sala (cópia)")
    assert len(cliente.get("/api/simulacao/painel").json()["espacos"]) == 2

    cliente.delete(base)
    assert cliente.get(base).status_code == 404
    assert cliente.patch(base, json={"nome": "x"}).status_code == 404


def test_exemplo_cria_e_apaga_espaco(cliente):
    assert cliente.post("/api/exemplo").json()["espacos"] == 1
    espacos = cliente.get("/api/simulacao/espacos").json()
    assert len(espacos) == 1 and espacos[0]["plantas"] == 4
    a = cliente.get(f"/api/simulacao/espacos/{espacos[0]['id']}/analise").json()
    assert metrica(a, "temperatura")["origem"] == "medicao"
    cliente.delete("/api/exemplo")
    assert cliente.get("/api/simulacao/espacos").json() == []
