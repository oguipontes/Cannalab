"""API HTTP do Cannalab (FastAPI).

- ``app.py``            : monta a aplicação, serve a interface e prepara o banco
- ``dependencias.py``   : conexão com o banco por requisição
- ``esquemas.py``       : formatos (validados) dos dados que chegam da interface
- ``rotas_biblioteca``  : trabalhos, PDFs, anotações, etiquetas, Crossref, importação
- ``rotas_orcamento``   : itens, cenários, premissas, cálculos e relatório
- ``rotas_gerais``      : início, painel, marcos, configurações, exemplo e backup

Documentação interativa (com o app aberto): http://127.0.0.1:<porta>/api/docs
"""
