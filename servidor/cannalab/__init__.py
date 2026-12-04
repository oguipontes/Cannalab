"""Cannalab — servidor do aplicativo (Python + FastAPI).

Guarda os dados (SQLite + PDFs e fotos na pasta de dados) e oferece uma API HTTP
local que a interface consome. Nada sai do computador, exceto as consultas
opcionais ao Crossref para preencher referências pelo DOI ou título. A recepção
de sensores pela rede local só liga se você ativar (aba Sensores).

Organização por setor:
- ``nucleo/``      config (pastas), banco (SQLite + esquema.sql), normalizacao, configuracoes,
                   lixeira (recuperar excluídos), backups (zip, automáticos, restaurar)
- ``biblioteca/``  obras (trabalhos, etiquetas, nichos, coleções, notas), pdfs, anotacoes,
                   crossref, importacao (CSV/BibTeX)
- ``orcamento/``   itens (itens, compras, cenários, premissas, CSV) e calculos (CAPEX, OPEX, risco, relatório)
- ``simulacao/``   catalogo (objetos), referencias (fases e metas), espacos, estimativas, analise (custos e avisos)
- ``diario/``      registros (diário de cultivo e linha do tempo) e fotos
- ``sensores/``    protocolo (o que a placa envia), servico (USB e rede), csv_leituras, firmware/ (sketch)
- ``projeto/``     inicio (dashboard), painel (estatísticas), marcos, exemplo (dados fictícios)
- ``api/``         rotas HTTP que a interface usa
- ``servidor.py``  liga o servidor (chamado pela janela do aplicativo)
"""

__version__ = "1.0.0"
