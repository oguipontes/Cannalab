#!/usr/bin/env bash
# =============================================================================
# Prepara o ambiente de desenvolvimento (uma vez, ou depois de mudar dependências).
#
#   bash scripts/preparar.sh
#
# 1. Ambiente Python (.venv) com o servidor e as ferramentas (pytest, ruff, pyinstaller)
# 2. Dependências da interface (React) e do aplicativo (Electron + electron-builder)
#
# Depois: bash scripts/desenvolver.sh (modo desenvolvimento) ou
#         bash instalacao/linux/gerar.sh (instaladores).
# Para usar o app no dia a dia, instale o .deb ou o AppImage.
# =============================================================================
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
command -v npm >/dev/null || { echo "npm não encontrado. Instale o Node.js 22 (nvm install 22)."; exit 1; }

echo "==> 1/2 Python"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -e ".[dev]"

echo "==> 2/2 Interface e aplicativo"
(cd interface && npm install --no-audit --no-fund --silent)
(cd aplicativo && npm install --no-audit --no-fund --silent)
echo "Pronto."
