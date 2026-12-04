"""Monta a aplicação FastAPI: API em /api e a interface React em /.

Ao iniciar: prepara pastas e banco, esvazia da lixeira o que passou de 30 dias,
limpa resíduos (PDFs e fotos enviados mas nunca ligados a nada) e começa a
receber leituras dos sensores. Ao encerrar, grava as últimas médias dos
sensores. Em desenvolvimento, a interface roda no Vite
(porta 5173) e a API aceita pedidos dela (CORS).
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from cannalab import __version__
from cannalab.api import (
    rotas_biblioteca,
    rotas_diario,
    rotas_gerais,
    rotas_ia,
    rotas_inventario,
    rotas_orcamento,
    rotas_projeto,
    rotas_sensores,
    rotas_simulacao,
)
from cannalab.biblioteca import pdfs, recomendacoes
from cannalab.diario import fotos
from cannalab.nucleo import config, lixeira
from cannalab.nucleo.banco import conectar


@asynccontextmanager
async def ciclo_de_vida(_app: FastAPI):
    config.garantir_pastas()
    con = conectar()
    try:
        lixeira.expirar(con)
        pdfs.limpar_residuos(con)
        fotos.limpar_residuos(con)
        recomendacoes.limpar_cache(con)
    finally:
        con.close()
    from cannalab.ia.fila import trabalhador
    from cannalab.sensores.servico import gerenciador

    gerenciador.iniciar()
    trabalhador.iniciar()
    try:
        yield
    finally:
        trabalhador.parar()
        gerenciador.parar()


def criar_app() -> FastAPI:
    app = FastAPI(title="Cannalab", version=__version__, docs_url="/api/docs", openapi_url="/api/openapi.json",
                  lifespan=ciclo_de_vida)
    app.add_middleware(GZipMiddleware, minimum_size=2000)  # respostas JSON grandes viajam comprimidas
    app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                       allow_methods=["*"], allow_headers=["*"])
    for modulo in (rotas_biblioteca, rotas_ia, rotas_projeto, rotas_orcamento, rotas_simulacao, rotas_diario,
                   rotas_inventario, rotas_sensores, rotas_gerais):
        app.include_router(modulo.rotas)

    # Interface compilada: arquivos estáticos + "fallback" para as rotas do React
    if config.INTERFACE_DIST.exists():
        app.mount("/assets", StaticFiles(directory=config.INTERFACE_DIST / "assets"), name="assets")

        @app.get("/{caminho:path}", include_in_schema=False)
        def interface(caminho: str):
            arquivo = config.INTERFACE_DIST / caminho
            if caminho and arquivo.is_file() and config.INTERFACE_DIST in arquivo.resolve().parents:
                return FileResponse(arquivo)
            return FileResponse(config.INTERFACE_DIST / "index.html")

    return app


app = criar_app()
