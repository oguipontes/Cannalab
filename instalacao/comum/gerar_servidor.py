"""Congela o servidor Python num executável (PyInstaller), com o Python embutido.

    python instalacao/comum/gerar_servidor.py

Roda igual no Linux e no Windows. Resultado em construcao/servidor/
(cannalab-servidor ou cannalab-servidor.exe + a pasta _internal), que os
instaladores copiam para resources/servidor.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

import PyInstaller.__main__

RAIZ = Path(__file__).resolve().parents[2]
CONS = RAIZ / "construcao"


def main() -> None:
    trabalho = CONS / "pyinstaller"
    shutil.rmtree(trabalho, ignore_errors=True)
    shutil.rmtree(CONS / "servidor", ignore_errors=True)
    PyInstaller.__main__.run([
        "--noconfirm", "--clean", "--log-level", "WARN",
        "--name", "cannalab-servidor", "--onedir", "--console",
        "--distpath", str(trabalho / "dist"), "--workpath", str(trabalho / "trabalho"), "--specpath", str(trabalho),
        "--paths", str(RAIZ / "servidor"),
        "--collect-submodules", "cannalab", "--collect-data", "cannalab",
        "--collect-submodules", "uvicorn", "--collect-submodules", "serial",
        "--hidden-import", "multipart", "--hidden-import", "python_multipart",
        str(RAIZ / "instalacao" / "comum" / "servidor_entrada.py"),
    ])
    shutil.move(trabalho / "dist" / "cannalab-servidor", CONS / "servidor")
    shutil.rmtree(trabalho, ignore_errors=True)
    exe = CONS / "servidor" / ("cannalab-servidor.exe" if sys.platform == "win32" else "cannalab-servidor")
    if not exe.exists():
        sys.exit(f"Executável não encontrado: {exe}")
    print(f"Servidor pronto em {exe.parent}")


if __name__ == "__main__":
    main()
