#!/usr/bin/env bash
# =============================================================================
# Modo desenvolvimento, com os dados de teste em dados/ (não os do app instalado).
#
#   bash scripts/desenvolver.sh          servidor (porta 8765) + Vite em http://localhost:5173,
#                                        os dois recarregando ao salvar. Ctrl+C encerra.
#   bash scripts/desenvolver.sh janela   abre a janela do Electron com a interface compilada
# =============================================================================
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

if [ "${1:-}" = "janela" ]; then
  (cd "$RAIZ/interface" && npm run build --silent)
  cd "$RAIZ/aplicativo" && exec npx electron .
fi
"$RAIZ/.venv/bin/python" -m cannalab.servidor --porta 8765 --recarregar &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
cd "$RAIZ/interface" && npm run dev
