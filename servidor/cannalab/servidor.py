"""Liga o servidor do Cannalab.

    python -m cannalab.servidor --porta 8765

Normalmente quem chama é o Electron (aplicativo/main.cjs), que escolhe uma porta
livre, espera o /api/saude responder e abre a janela do app. Só escuta em
127.0.0.1: nada fica acessível pela rede.
"""

from __future__ import annotations

import argparse

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Servidor local do Cannalab")
    parser.add_argument("--porta", type=int, default=8765)
    parser.add_argument("--recarregar", action="store_true", help="reinicia ao editar o código (desenvolvimento)")
    args = parser.parse_args()
    if args.recarregar:
        uvicorn.run("cannalab.api.app:app", host="127.0.0.1", port=args.porta, reload=True, log_level="warning")
        return
    # Importa direto (e não por texto) para funcionar também no executável do .deb (PyInstaller)
    from cannalab.api.app import app

    uvicorn.run(app, host="127.0.0.1", port=args.porta, log_level="warning")


if __name__ == "__main__":
    main()
