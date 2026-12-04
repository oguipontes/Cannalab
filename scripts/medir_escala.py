"""Mede o Cannalab com um ano de uso pesado: 1000 trabalhos, 100 PDFs e 1 ano de leituras de sensores.

Uso (da raiz do repositório):

    .venv/bin/python scripts/medir_escala.py            # cria os dados numa pasta temporária e mede
    .venv/bin/python scripts/medir_escala.py --manter   # guarda a pasta para abrir no app depois

Nada toca em dados/: tudo vai para uma pasta temporária (CANNALAB_DADOS).
As leituras simulam 3 sensores (temperatura, umidade, CO₂) gravando a cada minuto, como o app faz.
"""

from __future__ import annotations

import argparse
import math
import os
import random
import shutil
import statistics
import sys
import tempfile
import time
from datetime import datetime, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(RAIZ / "servidor"), str(RAIZ / "servidor" / "testes")]

PALAVRAS = ("cannabis canabidiol THC CBD fotoperíodo indoor LED estufa cultivo floração vegetativo umidade "
            "temperatura VPD terpenos tricomas rendimento secagem cura substrato fertirrigação genética clone "
            "semente epilepsia dor crônica ansiedade extração óleo cromatografia ensaio clínico revisão").split()
SOBRENOMES = "Silva Souza Oliveira Santos Pereira Costa Almeida Lima Gomes Ribeiro Carvalho Rocha Smith Chen Müller".split()
NOMES = "Ana Bruno Carla Diego Elisa Felipe Gabriela Hugo Iris João Karen Lucas Maria Nuno Olga Paulo".split()


def frase(rng: random.Random, n: int) -> str:
    return " ".join(rng.choice(PALAVRAS) for _ in range(n))


def criar_dados(c, rng: random.Random, n_obras: int, n_pdfs: int, dias: int) -> dict:
    from conftest import pdf_com_texto

    from cannalab.nucleo.banco import conectar

    t = time.perf_counter()
    ids = []
    for i in range(n_obras):
        corpo = {
            "titulo": f"{frase(rng, rng.randint(5, 12)).capitalize()} ({i})",
            "autores": [f"{rng.choice(SOBRENOMES)}, {rng.choice(NOMES)}" for _ in range(rng.randint(1, 6))],
            "ano": rng.randint(1995, 2026), "periodico": f"Journal of {rng.choice(PALAVRAS).title()}",
            "resumo": frase(rng, 150), "doi": f"10.9999/escala.{i}",
            "tags": rng.sample(PALAVRAS[:12], rng.randint(0, 3)), "nicho": rng.choice(["Cultivo", "Clínica", "Química", None]),
            "colecoes": ["Revisão"] if i % 7 == 0 else [],
            "status_leitura": rng.choice(["a ler", "lendo", "lido"]), "favorito": i % 11 == 0,
        }
        ids.append(c.post("/api/obras", json=corpo).raise_for_status().json()["id"])
    print(f"  {n_obras} trabalhos em {time.perf_counter() - t:.1f} s")

    t = time.perf_counter()
    for obra_id in ids[:n_pdfs]:
        paginas = ["\n".join(frase(rng, 12) for _ in range(45)) for _ in range(rng.randint(8, 30))]
        c.post(f"/api/obras/{obra_id}/arquivos",
               files={"arquivo": (f"artigo-{obra_id}.pdf", pdf_com_texto(paginas), "application/pdf")}).raise_for_status()
    print(f"  {n_pdfs} PDFs em {time.perf_counter() - t:.1f} s")

    espaco = c.post("/api/simulacao/espacos", json={"nome": "Sala de escala", "fase": "floracao"}).json()["id"]
    c.post("/api/inventario/plantas", json={"espaco_id": espaco, "quantidade": 12, "genetica": "Teste"}).raise_for_status()

    t = time.perf_counter()
    con = conectar()
    with con:
        placa = con.execute("INSERT INTO sensores_placas (nome, porta, ativa) VALUES ('Arduino', '/dev/null', 0)").lastrowid
        canais = {}
        for chave, metrica in (("t", "temperatura"), ("ur", "umidade"), ("co2", "co2")):
            canais[metrica] = con.execute("INSERT INTO sensores_canais (placa_id, chave, metrica, espaco_id) VALUES (?, ?, ?, ?)",
                                          (placa, chave, metrica, espaco)).lastrowid
        inicio = datetime.now().replace(second=0, microsecond=0) - timedelta(days=dias)
        lote = []
        for minuto in range(dias * 24 * 60):
            quando = (inicio + timedelta(minutes=minuto)).strftime("%Y-%m-%dT%H:%M")
            dia = math.sin(2 * math.pi * (minuto % 1440) / 1440)
            for metrica, (base, amp) in (("temperatura", (25, 3)), ("umidade", (55, 8)), ("co2", (800, 150))):
                lote.append((espaco, metrica, round(base + amp * dia + rng.gauss(0, amp / 6), 2), quando, canais[metrica]))
            if len(lote) >= 30000:
                con.executemany("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, origem, canal_id) "
                                "VALUES (?, ?, ?, ?, 'sensor', ?)", lote)
                lote.clear()
        con.executemany("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, origem, canal_id) "
                        "VALUES (?, ?, ?, ?, 'sensor', ?)", lote)
    n = con.execute("SELECT COUNT(*) FROM espaco_medicoes").fetchone()[0]
    con.close()
    print(f"  {n:,} leituras".replace(",", ".") + f" ({dias} dias × 3 sensores, 1 por minuto) em {time.perf_counter() - t:.1f} s")
    return {"obras": ids, "espaco": espaco, "canal": canais["temperatura"]}


def medir(c, rotas: list[tuple[str, str]], repeticoes: int) -> list[tuple[str, float, float]]:
    resultados = []
    for nome, rota in rotas:
        tempos = []
        for _ in range(repeticoes):
            t = time.perf_counter()
            r = c.get(rota)
            tempos.append((time.perf_counter() - t) * 1000)
            if r.status_code >= 400:
                raise SystemExit(f"{rota} respondeu {r.status_code}: {r.text[:200]}")
        resultados.append((nome, statistics.median(tempos), len(r.content) / 1024))
    return resultados


def main() -> None:
    argumentos = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    argumentos.add_argument("--obras", type=int, default=1000)
    argumentos.add_argument("--pdfs", type=int, default=100)
    argumentos.add_argument("--dias", type=int, default=365)
    argumentos.add_argument("--repeticoes", type=int, default=5)
    argumentos.add_argument("--manter", action="store_true", help="não apaga a pasta de dados no fim")
    opcoes = argumentos.parse_args()

    pasta = Path(tempfile.mkdtemp(prefix="cannalab-escala-"))
    os.environ.update(CANNALAB_DADOS=str(pasta), CANNALAB_SEM_FILA_IA="1", CANNALAB_SEM_SENSORES="1",
                      CANNALAB_SEM_ATUALIZACAO="1")
    from fastapi.testclient import TestClient

    from cannalab.api.app import criar_app

    rng = random.Random(42)
    print(f"Gerando dados em {pasta}")
    with TestClient(criar_app()) as c:
        ref = criar_dados(c, rng, opcoes.obras, opcoes.pdfs, opcoes.dias)
    tamanho = sum(f.stat().st_size for f in pasta.rglob("*") if f.is_file()) / 2**20
    print(f"  pasta de dados: {tamanho:.0f} MB")

    t = time.perf_counter()
    with TestClient(criar_app()) as c:
        print(f"\nAbrir o app (servidor + banco): {(time.perf_counter() - t) * 1000:.0f} ms")
        e, canal, obra = ref["espaco"], ref["canal"], ref["obras"][0]
        semana = (datetime.now() - timedelta(days=7)).strftime("%Y-%m-%d")
        rotas = [
            ("Início", "/api/inicio"), ("Hoje", "/api/hoje"), ("Painel", "/api/painel"),
            ("Biblioteca (lista)", "/api/obras"), ("Biblioteca (busca)", "/api/obras?busca=floração"),
            ("Biblioteca (com PDF, por título)", "/api/obras?com_pdf=true&ordem=titulo"),
            ("Trabalho aberto", f"/api/obras/{obra}"), ("Taxonomias", "/api/taxonomias"),
            ("Referências da coleção", "/api/referencias?colecao_id=1"),
            ("Exportar BibTeX", "/api/exportar/bibtex"),
            ("Simulação (lista)", "/api/simulacao/espacos"), ("Espaço aberto", f"/api/simulacao/espacos/{e}"),
            ("Análise do espaço", f"/api/simulacao/espacos/{e}/analise"),
            ("Gráfico 1 ano", f"/api/simulacao/espacos/{e}/serie?metrica=temperatura"),
            ("Gráfico 7 dias", f"/api/simulacao/espacos/{e}/serie?metrica=temperatura&desde={semana}"),
            ("Medições recentes", f"/api/simulacao/espacos/{e}/medicoes?limite=2000"),
            ("Sensores", "/api/sensores"), ("Canal (gráfico)", f"/api/sensores/canais/{canal}/serie"),
            ("Diário", "/api/diario"), ("Resumo do espaço (Diário)", f"/api/diario/espacos/{e}/resumo"),
            ("Inventário", "/api/inventario"), ("Orçamento", "/api/orcamento"), ("Lixeira", "/api/lixeira"),
        ]
        resultados = medir(c, rotas, opcoes.repeticoes)
        t = time.perf_counter()
        backup = c.get("/api/backup")
        tempo_backup = (time.perf_counter() - t) * 1000

    largura = max(len(n) for n, *_ in resultados)
    print(f"\n{'Tela / rota'.ljust(largura)}   mediana   resposta")
    for nome, ms, kb in resultados:
        aviso = "  ← lento" if ms > 300 else ""
        print(f"{nome.ljust(largura)}  {ms:7.0f} ms  {kb:7.0f} KB{aviso}")
    print(f"{'Backup completo (.zip)'.ljust(largura)}  {tempo_backup:7.0f} ms  {len(backup.content) / 1024:7.0f} KB")

    if opcoes.manter:
        print(f"\nDados mantidos em {pasta} (abra com CANNALAB_DADOS={pasta})")
    else:
        shutil.rmtree(pasta, ignore_errors=True)


if __name__ == "__main__":
    main()
