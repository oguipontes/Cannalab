"""Pastas usadas pelo app.

Tudo que você cria fica na pasta de dados:
    cannalab.db   banco de dados (trabalhos, anotações, orçamento, espaços, diário...)
    pdfs/         cópias dos PDFs enviados (nomeadas pela impressão digital sha256)
    fotos/        fotos do Diário de cultivo (também pelo sha256)
    backups/      backups automáticos feitos ao fechar o app

Onde fica a pasta de dados:
- app instalado (.deb, AppImage ou instalador do Windows): a pasta de dados do
  sistema (ver ``pasta_dados_do_sistema``). O Electron avisa pela variável
  ``CANNALAB_DADOS``, que os testes também usam;
- desenvolvimento (rodando pelo código): ``dados/`` dentro do projeto.

``CANNALAB_INTERFACE`` e ``CANNALAB_EXEMPLO`` apontam a interface compilada e os
dados de exemplo quando o app roda empacotado (fora da pasta do projeto).
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]       # <raiz>/servidor/cannalab/nucleo/config.py
EMPACOTADO = getattr(sys, "frozen", False)        # rodando pelo executável empacotado (PyInstaller)
PASTA_EXEMPLO = Path(os.getenv("CANNALAB_EXEMPLO") or RAIZ / "dados" / "exemplo")
INTERFACE_DIST = Path(os.getenv("CANNALAB_INTERFACE") or RAIZ / "interface" / "dist")  # npm run build


def pasta_dados_do_sistema() -> Path:
    """Linux: ~/.local/share/cannalab · Windows: %APPDATA%\\Cannalab\\dados (a mesma que o Electron usa)."""
    if sys.platform == "win32":
        return Path(os.getenv("APPDATA") or Path.home() / "AppData" / "Roaming") / "Cannalab" / "dados"
    return Path(os.getenv("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "cannalab"


def pasta_dados() -> Path:
    """Lida a cada chamada para os testes poderem trocá-la pela variável de ambiente."""
    if os.getenv("CANNALAB_DADOS"):
        return Path(os.environ["CANNALAB_DADOS"])
    if EMPACOTADO:  # executável empacotado rodado sem o Electron
        return pasta_dados_do_sistema()
    return RAIZ / "dados"


def caminho_banco() -> Path:
    return pasta_dados() / "cannalab.db"


def pasta_pdfs() -> Path:
    return pasta_dados() / "pdfs"


def pasta_fotos() -> Path:
    return pasta_dados() / "fotos"


def pasta_backups() -> Path:
    return pasta_dados() / "backups"


def garantir_pastas() -> None:
    for pasta in (pasta_pdfs(), pasta_fotos(), pasta_backups()):
        pasta.mkdir(parents=True, exist_ok=True)
