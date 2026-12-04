#!/usr/bin/env bash
# =============================================================================
# Gera os instaladores do Linux: .deb e AppImage.
#
#   bash instalacao/linux/gerar.sh
#
# Resultado em construcao/instaladores/:
#   cannalab_<versão>_amd64.deb     sudo apt install ./cannalab_<versão>_amd64.deb
#   Cannalab_<versão>_x86_64.AppImage   chmod +x e dois cliques (não precisa instalar)
#
# Antes, prepare o ambiente uma vez: bash scripts/preparar.sh
# Os dados ficam em ~/.local/share/cannalab e nunca são apagados ao desinstalar.
# =============================================================================
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$RAIZ"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
[ -x .venv/bin/python ] || { echo "Rode antes: bash scripts/preparar.sh"; exit 1; }

echo "==> 1/3 Interface"
(cd interface && npm run build --silent)
echo "==> 2/3 Servidor (Python embutido)"
.venv/bin/python instalacao/comum/gerar_servidor.py
echo "==> 3/3 Instaladores (.deb e AppImage)"
(cd aplicativo && npx electron-builder --config ../instalacao/comum/electron-builder.yml --linux deb AppImage)
echo
ls -1sh construcao/instaladores/*.deb construcao/instaladores/*.AppImage
