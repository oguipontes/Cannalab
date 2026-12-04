"""Testes da 0.3: lixeira, compras, cenários relativos, diário, sensores, CSV, backups e migração."""

from __future__ import annotations

import io
import json
import sqlite3
import zipfile
from pathlib import Path

import pytest
from cannalab.nucleo import config
from cannalab.sensores import csv_leituras, protocolo

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")


def espaco(cliente, **campos) -> dict:
    r = cliente.post("/api/simulacao/espacos", json={"nome": "Estufa", "largura": 1.2, "comprimento": 1.2,
                                                      "altura": 2, "fase": "vegetativo", **campos})
    assert r.status_code == 201, r.text
    return r.json()


def item(cliente, **campos) -> int:
    r = cliente.post("/api/orcamento/itens", json={"item": "LED 300 W", "categoria": "iluminacao",
                                                    "preco_unitario": 1000, "quantidade": 2, **campos})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def vaso(oid: str, x: float, item_id: int | None = None) -> dict:
    return {"id": oid, "tipo": "vaso_20", "x": x, "y": 0.6, "largura": 0.3, "profundidade": 0.3, "altura": 0.3,
            "item_id": item_id, "planta_codigo": oid.upper()}


# --- Lixeira -----------------------------------------------------------------
def test_lixeira_espaco_e_item_voltam_com_ligacoes(cliente):
    e = espaco(cliente)
    i = item(cliente, item="Vaso 20 L", categoria="estrutura", preco_unitario=30)
    cliente.put(f"/api/simulacao/espacos/{e['id']}/objetos", json=[vaso("v1", 0.3, i), vaso("v2", 0.9, i)])
    cliente.post(f"/api/simulacao/espacos/{e['id']}/medicoes", json={"data": "2027-03-01T10:00",
                                                                       "valores": {"temperatura": 25}})

    # excluir o item desliga os objetos; restaurar religa
    lx_item = cliente.delete(f"/api/orcamento/itens/{i}").json()["lixeira_id"]
    objs = cliente.get(f"/api/simulacao/espacos/{e['id']}").json()["objetos"]
    assert all(o["item_id"] is None for o in objs)
    assert cliente.post(f"/api/lixeira/{lx_item}/restaurar").status_code == 200
    objs = cliente.get(f"/api/simulacao/espacos/{e['id']}").json()["objetos"]
    assert all(o["item_id"] == i for o in objs)

    # espaço inteiro: objetos, medições e eventos voltam
    lx = cliente.delete(f"/api/simulacao/espacos/{e['id']}").json()["lixeira_id"]
    assert cliente.get(f"/api/simulacao/espacos/{e['id']}").status_code == 404
    lista = cliente.get("/api/lixeira").json()["itens"]
    assert lista[0]["tipo"] == "espaco" and lista[0]["titulo"] == "Estufa" and lista[0]["expira_em"]
    assert cliente.post(f"/api/lixeira/{lx}/restaurar").json()["id"] == e["id"]
    volta = cliente.get(f"/api/simulacao/espacos/{e['id']}").json()
    assert len(volta["objetos"]) == 2 and volta["objetos"][0]["item_id"] == i
    assert len(cliente.get(f"/api/simulacao/espacos/{e['id']}/medicoes").json()) == 1
    assert cliente.get("/api/lixeira").json()["itens"] == []


def test_lixeira_conflito_e_expiracao(cliente):
    criar = cliente.post("/api/orcamento/cenarios", json={"nome": "Pessimista"})
    lx = cliente.delete(f"/api/orcamento/cenarios/{criar.json()['id']}").json()["lixeira_id"]
    cliente.post("/api/orcamento/cenarios", json={"nome": "Pessimista"})  # outro com o mesmo nome
    r = cliente.post(f"/api/lixeira/{lx}/restaurar")
    assert r.status_code == 409 and "Já existe" in r.json()["detail"]

    from cannalab.nucleo import lixeira
    from cannalab.nucleo.banco import conectar

    con = conectar()
    con.execute("UPDATE lixeira SET excluido_em = datetime('now', '-31 days')")
    con.commit()
    assert lixeira.expirar(con) == 1
    con.close()


def test_lixeira_registro_do_diario_com_foto(cliente):
    e = espaco(cliente)
    reg = cliente.post("/api/diario/registros", json={"espaco_id": e["id"], "tipo": "praga", "titulo": "Ácaros",
                                                      "gravidade": "moderada"}).json()
    cliente.post(f"/api/diario/registros/{reg['id']}/fotos", files={"arquivo": ("f.png", PNG, "image/png")})
    foto = cliente.get(f"/api/diario/registros/{reg['id']}").json()["fotos"][0]
    arquivo = config.pasta_fotos() / f"{foto['sha256']}.png"
    lx = cliente.delete(f"/api/diario/registros/{reg['id']}").json()["lixeira_id"]
    assert arquivo.exists()
    cliente.post(f"/api/lixeira/{lx}/restaurar")
    assert cliente.get(f"/api/diario/fotos/{foto['id']}").content == PNG
    cliente.delete(f"/api/diario/registros/{reg['id']}")
    cliente.delete("/api/lixeira")
    assert not arquivo.exists()


# --- Compras e cenários --------------------------------------------------------
def test_compras_preco_pago_e_custos_do_espaco(cliente):
    i = item(cliente)
    e = espaco(cliente)
    led = {"id": "led", "tipo": "led_650", "x": 0.6, "y": 0.6, "largura": 1, "profundidade": 1, "altura": 0.1,
           "elevacao": 1.6, "item_id": i}
    cliente.put(f"/api/simulacao/espacos/{e['id']}/objetos", json=[led])
    r = cliente.post("/api/orcamento/compras", json={"item_id": i, "data": "2027-02-10", "loja": "Loja X",
                                                     "quantidade": 1, "preco_unitario": 800, "frete": 50})
    assert r.status_code == 201, r.text
    orc = cliente.get("/api/orcamento").json()
    it = next(x for x in orc["itens"] if x["id"] == i)
    assert it["comprado"] == 1 and it["situacao"] == "parcial" and it["preco_pago"] == 850
    assert orc["compras"]["gasto"] == 850 and orc["compras"]["falta"] == 1000
    custos = cliente.get(f"/api/simulacao/espacos/{e['id']}/analise").json()["custos"]
    assert custos["itens"][0]["preco"] == 850, "o espaço usa o preço pago"
    # a compra aparece na linha do tempo do espaço (o item é usado nele)
    tempo = cliente.get("/api/diario", params={"espaco_id": e["id"]}).json()
    assert any(x["tipo_item"] == "compra" and x["loja"] == "Loja X" for x in tempo)


def test_cenarios_acompanham_a_tarifa_base(cliente):
    item(cliente, potencia_w=300, horas_dia=12, quantidade=1)
    antes = {c["nome"]: c for c in cliente.get("/api/orcamento").json()["cenarios"]}
    assert antes["Conservador"]["ajuste_tarifa_kwh"] == 25
    assert antes["Conservador"]["tarifa_kwh_efetiva"] == pytest.approx(0.85 * 1.25)
    cliente.put("/api/orcamento/premissas", json={"tarifa_kwh": 1.0})
    depois = {c["nome"]: c for c in cliente.get("/api/orcamento").json()["cenarios"]}
    assert depois["Conservador"]["tarifa_kwh_efetiva"] == pytest.approx(1.25)
    assert depois["Otimista"]["tarifa_kwh_efetiva"] == pytest.approx(0.88)


def test_migracao_converte_tarifas_fixas(tmp_path, monkeypatch):
    """Um banco da 0.2 (esquema 4) com tarifas em R$ vira ajuste em %."""
    monkeypatch.setenv("CANNALAB_DADOS", str(tmp_path))
    from cannalab.nucleo import banco

    caminho = tmp_path / "cannalab.db"
    con = banco.conectar(caminho)
    con.execute("ALTER TABLE orcamento_cenarios DROP COLUMN ajuste_tarifa_kwh")
    con.execute("UPDATE orcamento_cenarios SET tarifa_kwh = 1.02 WHERE nome = 'Conservador'")
    con.execute("PRAGMA user_version = 4")
    con.commit()
    con.close()
    banco.esquecer(caminho)
    con = banco.conectar(caminho)
    c = dict(con.execute("SELECT * FROM orcamento_cenarios WHERE nome = 'Conservador'").fetchone())
    assert c["ajuste_tarifa_kwh"] == pytest.approx(20.0) and c["tarifa_kwh"] is None
    assert con.execute("PRAGMA user_version").fetchone()[0] == banco.VERSAO_ESQUEMA
    con.close()


def test_ano_recente_ajustavel(cliente):
    for ano in (2015, 2019, 2022):
        cliente.post("/api/obras", json={"titulo": f"Trabalho {ano}", "ano": ano})
    assert cliente.get("/api/painel").json()["recentes"] == 1
    assert cliente.get("/api/painel", params={"ano_recente": 2018}).json()["recentes"] == 2
    cliente.patch("/api/configuracoes", json={"ano_recente": 2010})
    p = cliente.get("/api/painel").json()
    assert p["ano_recente"] == 2010 and "2010 em diante" in json.dumps(p["insights"], ensure_ascii=False)


# --- Diário ----------------------------------------------------------------------
def test_diario_registro_plantas_medicoes_e_linha_do_tempo(cliente):
    e = espaco(cliente)
    cliente.put(f"/api/simulacao/espacos/{e['id']}/objetos", json=[vaso("v1", 0.3), vaso("v2", 0.9)])
    r = cliente.post("/api/diario/registros", json={
        "espaco_id": e["id"], "data": "2027-03-02T09:30", "tipo": "rega", "texto": "1,5 L por vaso",
        "plantas": ["v1"], "medicoes": {"ph": 6.1, "ec": 1.4}})
    assert r.status_code == 201, r.text
    reg = r.json()
    assert reg["plantas"][0]["rotulo"] == "V1" and reg["medicoes"] == {"ph": 6.1, "ec": 1.4}
    analise = cliente.get(f"/api/simulacao/espacos/{e['id']}/analise").json()
    ph = next(m for m in analise["metricas"] if m["chave"] == "ph")
    assert ph["medido"] == 6.1 and ph["origem_medicao"] == "diario"

    cliente.patch(f"/api/simulacao/espacos/{e['id']}", json={"fase": "floracao"})
    tempo = cliente.get("/api/diario", params={"espaco_id": e["id"]}).json()
    eventos = [x["titulo"] for x in tempo if x["tipo_item"] == "evento"]
    assert "Fase: Vegetativo → Floração" in eventos and any("criado" in t for t in eventos)
    so_planta = cliente.get("/api/diario", params={"espaco_id": e["id"], "objeto_id": "v1"}).json()
    assert [x["id"] for x in so_planta] == [reg["id"]]
    assert cliente.get("/api/diario", params={"objeto_id": "v2"}).json() == []

    editado = cliente.patch(f"/api/diario/registros/{reg['id']}", json={"medicoes": {"ph": 5.9}}).json()
    assert editado["medicoes"] == {"ph": 5.9}
    assert cliente.post("/api/diario/registros", json={"espaco_id": e["id"], "tipo": "xyz"}).status_code == 400


def test_foto_invalida(cliente):
    e = espaco(cliente)
    reg = cliente.post("/api/diario/registros", json={"espaco_id": e["id"]}).json()
    r = cliente.post(f"/api/diario/registros/{reg['id']}/fotos", files={"arquivo": ("x.png", b"oi", "image/png")})
    assert r.status_code == 400


# --- Sensores ----------------------------------------------------------------------
@pytest.mark.parametrize("linha,esperado", [
    ('{"placa": "estufa", "t": 24.5, "ur": "58", "rssi": -60}', ("estufa", {"t": 24.5, "ur": 58.0})),
    ("t=24,5; ur=58 co2:812", (None, {"t": 24.5, "ur": 58.0, "co2": 812.0})),
    ("Iniciando sensores...", (None, {})),
    ('{"placa": "a", "leituras": {"Temperatura": 20}}', ("a", {"temperatura": 20.0})),
])
def test_protocolo(linha, esperado):
    assert protocolo.interpretar(linha) == esperado


def test_sugestoes_de_metrica():
    assert protocolo.sugerir("t")["metrica"] == "temperatura"
    assert protocolo.sugerir("hum2")["metrica"] == "umidade"
    assert protocolo.sugerir("lux")["fator"] == pytest.approx(0.0185)
    assert protocolo.sugerir("xyz")["metrica"] is None


def test_receber_leituras_gravar_media_e_avisar_meta(cliente):
    from cannalab.sensores.servico import Gerenciador

    e = espaco(cliente)  # vegetativo: temperatura 22–28 °C
    placa = cliente.post("/api/sensores/placas", json={"nome": "Arduino estufa", "conexao": "usb"}).json()
    g = Gerenciador()
    assert g.receber(placa["id"], {"t": 30, "ur": 60}) == 2
    canais = cliente.get("/api/sensores").json()["placas"][0]["canais"]
    t = next(c for c in canais if c["chave"] == "t")
    assert t["metrica"] == "temperatura"
    assert g.gravar_medias() == 0  # canais ainda sem espaço: nada vira medição
    ligar = cliente.patch(f"/api/sensores/canais/{t['id']}", json={"espaco_id": e["id"], "ajuste": -1})
    assert ligar.status_code == 204
    g.receber(placa["id"], {"t": 31})
    g.receber(placa["id"], {"t": 33})
    assert g.gravar_medias() == 1  # só o canal ligado a um espaço vira medição
    med = cliente.get(f"/api/simulacao/espacos/{e['id']}/medicoes").json()
    assert med[-1]["valor"] == 31 and med[-1]["origem"] == "sensor"  # média de 30 e 32 (ajuste -1)
    tempo = cliente.get("/api/diario", params={"espaco_id": e["id"]}).json()
    assert any(x.get("evento") == "fora_meta" and "acima da meta" in x["titulo"] for x in tempo)
    g.receber(placa["id"], {"t": 25})
    g.gravar_medias()
    tempo = cliente.get("/api/diario", params={"espaco_id": e["id"]}).json()
    assert any(x.get("evento") == "na_meta" for x in tempo)
    assert g.situacao()["ao_vivo"][t["id"]][-1][1] == 24


def test_receber_pela_rede_exige_chave(cliente):
    from cannalab.sensores.servico import Gerenciador, _ReceptorRede

    g = Gerenciador()
    g.token = "segredo"
    g._iniciar_rede(0)  # porta livre qualquer
    porta = g.servidor_rede.server_address[1]
    try:
        import httpx

        ruim = httpx.post(f"http://127.0.0.1:{porta}/leituras", json={"placa": "esp", "t": 20, "chave": "x"})
        assert ruim.status_code == 403
        bom = httpx.post(f"http://127.0.0.1:{porta}/leituras", json={"placa": "esp", "t": 20, "chave": "segredo"})
        assert bom.status_code == 200 and bom.json()["valores"] == 1
    finally:
        g._parar_rede()
    placas = cliente.get("/api/sensores").json()["placas"]
    assert placas[0]["identificador"] == "esp" and placas[0]["conexao"] == "rede"
    assert _ReceptorRede  # importável


def test_csv_analisar_e_importar(cliente):
    e = espaco(cliente)
    csv = ("Data;Hora;Temperatura (°C);Umidade %;obs\n"
           "10/03/2027;14:30;24,5;61;ok\n10/03/2027;14:40;25,1;60;\n;;;;\n11/03/2027;08:00;22,0;;nada\n").encode()
    a = cliente.post("/api/sensores/csv/analisar", files={"arquivo": ("log.csv", csv, "text/csv")}).json()
    assert a["separador"] == ";"
    sug = {c["nome"]: c["sugestao"] for c in a["colunas"]}
    assert sug["Data"] == "data" and sug["Hora"] == "hora" and sug["Temperatura (°C)"] == "temperatura"
    assert sug["Umidade %"] == "umidade"
    r = cliente.post("/api/sensores/csv/importar", files={"arquivo": ("log.csv", csv, "text/csv")}, data={
        "espaco_id": e["id"], "coluna_data": 0, "coluna_hora": 1,
        "mapeamento": json.dumps({"2": {"metrica": "temperatura"}, "3": {"metrica": "umidade"}})})
    assert r.status_code == 200, r.text
    assert r.json()["importadas"] == 5 and r.json()["de"] == "2027-03-10T14:30:00"
    med = cliente.get(f"/api/simulacao/espacos/{e['id']}/medicoes", params={"metrica": "temperatura"}).json()
    assert [m["valor"] for m in med] == [24.5, 25.1, 22.0] and med[0]["origem"] == "csv"
    serie = cliente.get(f"/api/simulacao/espacos/{e['id']}/serie", params={"metrica": "temperatura"}).json()
    assert len(serie) == 3


def test_csv_datas_e_numeros():
    assert csv_leituras.data("2027-03-10T14:30:15.123Z") == "2027-03-10T14:30:15"
    assert csv_leituras.data("1800000000") == csv_leituras.data("1800000000000")
    assert csv_leituras.numero("1.234,5") == 1234.5 and csv_leituras.numero("1,234.5") == 1234.5
    assert csv_leituras.data("ontem") is None


# --- Backups -------------------------------------------------------------------------
def test_backup_automatico_restaurar_e_limite(cliente):
    cliente.patch("/api/configuracoes", json={"backups_manter": 2})
    cliente.post("/api/obras", json={"titulo": "Antes"})
    b1 = cliente.post("/api/backups/automatico", params={"forcar": True}).json()
    assert b1["feito"]
    cliente.post("/api/obras", json={"titulo": "Depois"})
    assert len(cliente.get("/api/obras").json()) == 2

    r = cliente.post(f"/api/backups/{b1['nome']}/restaurar")
    assert r.status_code == 200, r.text
    assert [o["titulo"] for o in cliente.get("/api/obras").json()] == ["Antes"]
    nomes = [b["nome"] for b in cliente.get("/api/backups").json()]
    assert r.json()["backup_anterior"] in nomes and len(nomes) == 2

    # dá para voltar ao estado anterior à restauração
    cliente.post(f"/api/backups/{r.json()['backup_anterior']}/restaurar")
    assert len(cliente.get("/api/obras").json()) == 2
    cliente.patch("/api/configuracoes", json={"backup_ao_fechar": False})
    assert cliente.post("/api/backups/automatico").json() == {"feito": False}


def test_backup_zip_ida_e_volta(cliente):
    from conftest import pdf_minimo

    obra = cliente.post("/api/obras", json={"titulo": "Com PDF"}).json()
    cliente.post(f"/api/obras/{obra['id']}/arquivos", files={"arquivo": ("a.pdf", pdf_minimo(), "application/pdf")})
    zipado = cliente.get("/api/backup").content
    nomes = zipfile.ZipFile(io.BytesIO(zipado)).namelist()
    assert "cannalab.db" in nomes and any(n.startswith("pdfs/") for n in nomes)

    cliente.delete(f"/api/obras/{obra['id']}")
    cliente.delete("/api/lixeira")
    assert not list(config.pasta_pdfs().glob("*.pdf"))
    r = cliente.post("/api/backup/restaurar", files={"arquivo": ("b.zip", zipado, "application/zip")})
    assert r.status_code == 200, r.text and r.json()["arquivos_devolvidos"] == 1
    arquivo = cliente.get(f"/api/obras/{obra['id']}").json()["arquivos"][0]
    assert cliente.get(f"/api/arquivos/{arquivo['id']}/pdf").status_code == 200

    ruim = cliente.post("/api/backup/restaurar", files={"arquivo": ("x.zip", b"nada", "application/zip")})
    assert ruim.status_code == 400
    falso = io.BytesIO()
    with zipfile.ZipFile(falso, "w") as z:
        z.writestr("cannalab.db", b"nao sou um banco")
    assert cliente.post("/api/backup/restaurar", files={"arquivo": ("f.zip", falso.getvalue())}).status_code == 400


def test_backup_antigo_e_migrado(cliente, tmp_path):
    """Um backup de uma versão anterior (sem as tabelas novas) é migrado ao restaurar."""
    antigo = tmp_path / "antigo.db"  # banco de verdade da 0.2 (esquema 4), ver test_migracao.py
    con = sqlite3.connect(antigo)
    con.executescript((Path(__file__).parent / "bancos" / "v0.2.sql").read_text(encoding="utf-8"))
    con.execute("INSERT INTO obras (chave, titulo) VALUES ('tit:velho|', 'Velho')")
    con.commit()
    con.close()
    falso = io.BytesIO()
    with zipfile.ZipFile(falso, "w") as z:
        z.write(antigo, "cannalab.db")
    r = cliente.post("/api/backup/restaurar", files={"arquivo": ("v.zip", falso.getvalue())})
    assert r.status_code == 200, r.text
    assert cliente.get("/api/lixeira").status_code == 200  # tabela nova criada pela migração
    assert cliente.get("/api/diario").json() == []
    assert "Velho" in [o["titulo"] for o in cliente.get("/api/obras").json()]
