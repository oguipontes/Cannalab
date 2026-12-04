"""Backups: o .zip que você baixa, os automáticos ao fechar e a restauração.

Backup manual (.zip): banco (cópia consistente, mesmo com o app aberto) + PDFs + fotos.

Backup automático (ao fechar o app): uma PASTA em backups/ com o banco e os PDFs e
fotos como "links físicos" dos originais. Como PDFs e fotos nunca mudam (o nome é
o sha256 do conteúdo), o link guarda o arquivo sem ocupar espaço extra: cada
backup automático custa só o tamanho do banco. Ficam os últimos N (padrão 5).

Restaurar: antes de tudo é feito um backup automático do estado atual
("antes de restaurar"), então dá para voltar atrás. O banco do backup é copiado
por cima do atual pela API de backup do SQLite (seguro com o app aberto) e os
PDFs/fotos que faltam são devolvidos à pasta de dados.
"""

from __future__ import annotations

import io
import json
import os
import re
import shutil
import sqlite3
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from cannalab.nucleo import banco, config

PREFIXO_AUTO = "auto-"
MANTER_PADRAO = 5


class BackupInvalido(ValueError):
    pass


def _copiar_banco(con: sqlite3.Connection, caminho: Path) -> None:
    """Cópia consistente do banco (API de backup do SQLite), direto para o disco."""
    destino = sqlite3.connect(caminho)
    try:
        con.backup(destino)
    finally:
        destino.close()


def _arquivos_de_dados() -> list[tuple[Path, str]]:
    """(arquivo, caminho dentro do backup) de todos os PDFs e fotos."""
    lista = []
    for pasta, nome in ((config.pasta_pdfs(), "pdfs"), (config.pasta_fotos(), "fotos")):
        if pasta.exists():
            lista += [(f, f"{nome}/{f.name}") for f in pasta.iterdir() if f.is_file() and f.suffix != ".parcial"]
    return lista


def zip_completo(con: sqlite3.Connection) -> Path:
    """Monta o .zip num arquivo temporário (quem chama apaga depois): com muitos PDFs, não cabe bem na memória."""
    fd, caminho = tempfile.mkstemp(prefix="cannalab-backup-", suffix=".zip")
    os.close(fd)
    with tempfile.TemporaryDirectory() as temporaria:
        copia = Path(temporaria) / "cannalab.db"
        _copiar_banco(con, copia)
        with zipfile.ZipFile(caminho, "w", zipfile.ZIP_DEFLATED) as zipado:
            zipado.write(copia, "cannalab.db", compresslevel=1)  # nível 1: ~3× mais rápido, quase o mesmo tamanho
            for arquivo, nome in _arquivos_de_dados():
                # PDFs e fotos já são comprimidos: guardar sem recomprimir é bem mais rápido
                zipado.write(arquivo, nome, compress_type=zipfile.ZIP_STORED)
            zipado.writestr("cannalab-backup.json", json.dumps(_manifesto()))
    return Path(caminho)


def _manifesto(motivo: str = "manual") -> dict:
    from cannalab import __version__

    return {"versao_app": __version__, "esquema": banco.VERSAO_ESQUEMA, "criado_em": datetime.now().isoformat(),
            "motivo": motivo}


def manter(con: sqlite3.Connection) -> int:
    from cannalab.nucleo import configuracoes

    return max(1, int(configuracoes.obter(con).get("backups_manter") or MANTER_PADRAO))


def automatico(con: sqlite3.Connection, motivo: str = "ao fechar", proteger: str | None = None) -> dict:
    """Cria backups/auto-AAAAMMDD-HHMMSS/ e apaga os automáticos mais antigos além do limite."""
    pasta = config.pasta_backups()
    pasta.mkdir(parents=True, exist_ok=True)
    nome = base = f"{PREFIXO_AUTO}{datetime.now():%Y%m%d-%H%M%S}"
    n = 1
    while (pasta / nome).exists():  # dois backups no mesmo segundo
        n += 1
        nome = f"{base}-{n}"
    temporaria = pasta / f".{nome}.parcial"
    shutil.rmtree(temporaria, ignore_errors=True)
    temporaria.mkdir()
    _copiar_banco(con, temporaria / "cannalab.db")
    for arquivo, relativo in _arquivos_de_dados():
        destino = temporaria / relativo
        destino.parent.mkdir(exist_ok=True)
        try:
            os.link(arquivo, destino)  # sem custo de espaço
        except OSError:
            shutil.copy2(arquivo, destino)  # outro sistema de arquivos: copia
    (temporaria / "cannalab-backup.json").write_text(json.dumps(_manifesto(motivo)), encoding="utf-8")
    temporaria.rename(pasta / nome)
    limite = manter(con)
    for antigo in [b["nome"] for b in listar() if b["nome"] != proteger][limite:]:
        shutil.rmtree(pasta / antigo, ignore_errors=True)
    return next(b for b in listar() if b["nome"] == nome)


def listar() -> list[dict]:
    pasta = config.pasta_backups()
    if not pasta.exists():
        return []
    lista = []
    for d in pasta.iterdir():
        if not (d.is_dir() and d.name.startswith(PREFIXO_AUTO) and (d / "cannalab.db").exists()):
            continue
        try:
            manifesto = json.loads((d / "cannalab-backup.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            manifesto = {}
        lista.append({"nome": d.name, "criado_em": manifesto.get("criado_em") or datetime.fromtimestamp(
            d.stat().st_mtime).isoformat(), "motivo": manifesto.get("motivo"),
            "versao_app": manifesto.get("versao_app"), "tamanho_banco": (d / "cannalab.db").stat().st_size,
            "arquivos": sum(1 for sub in ("pdfs", "fotos") if (d / sub).exists() for _ in (d / sub).iterdir())})
    return sorted(lista, key=lambda b: b["nome"], reverse=True)


def _validar_banco(caminho: Path) -> None:
    try:
        teste = sqlite3.connect(f"file:{caminho}?mode=ro", uri=True)
        try:
            tabelas = {r[0] for r in teste.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if teste.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise BackupInvalido("O banco dentro do backup está corrompido")
        finally:
            teste.close()
    except sqlite3.DatabaseError as erro:
        raise BackupInvalido("O arquivo não contém um banco do Cannalab válido") from erro
    if not {"obras", "configuracoes"} <= tabelas:
        raise BackupInvalido("O arquivo não é um backup do Cannalab")


def _restaurar_pasta(con: sqlite3.Connection, origem: Path) -> dict:
    banco_backup = origem / "cannalab.db"
    _validar_banco(banco_backup)
    antes = automatico(con, "antes de restaurar", proteger=origem.name)
    fonte = sqlite3.connect(banco_backup)
    try:
        fonte.backup(con)  # substitui o conteúdo do banco em uso
    finally:
        fonte.close()
    devolvidos = 0
    for sub, destino in (("pdfs", config.pasta_pdfs()), ("fotos", config.pasta_fotos())):
        if not (origem / sub).exists():
            continue
        destino.mkdir(parents=True, exist_ok=True)
        for arquivo in (origem / sub).iterdir():
            alvo = destino / arquivo.name
            if not alvo.exists() and re.fullmatch(r"[0-9a-f]{64}\.\w+", arquivo.name):
                try:
                    os.link(arquivo, alvo)
                except OSError:
                    shutil.copy2(arquivo, alvo)
                devolvidos += 1
    # o backup pode ser de uma versão anterior: reaplica o esquema e as migrações
    banco.esquecer()
    banco.conectar().close()
    return {"backup_anterior": antes["nome"], "arquivos_devolvidos": devolvidos}


def restaurar_automatico(con: sqlite3.Connection, nome: str) -> dict:
    if not re.fullmatch(rf"{PREFIXO_AUTO}[\d-]+", nome) or not (config.pasta_backups() / nome).is_dir():
        raise BackupInvalido("Backup não encontrado")
    return _restaurar_pasta(con, config.pasta_backups() / nome)


def restaurar_zip(con: sqlite3.Connection, conteudo: bytes) -> dict:
    try:
        zipado = zipfile.ZipFile(io.BytesIO(conteudo))
    except zipfile.BadZipFile as erro:
        raise BackupInvalido("O arquivo não é um .zip de backup do Cannalab") from erro
    nomes = set(zipado.namelist())
    if "cannalab.db" not in nomes:
        raise BackupInvalido("O .zip não contém cannalab.db: não é um backup do Cannalab")
    with tempfile.TemporaryDirectory(dir=config.pasta_dados()) as temp:
        pasta = Path(temp)
        for nome in nomes:
            # só o que um backup do Cannalab tem (evita caminhos maliciosos como ../../)
            if nome == "cannalab.db" or re.fullmatch(r"(pdfs|fotos)/[0-9a-f]{64}\.\w+", nome):
                destino = pasta / nome
                destino.parent.mkdir(exist_ok=True)
                with zipado.open(nome) as entrada, open(destino, "wb") as saida:
                    shutil.copyfileobj(entrada, saida)
        return _restaurar_pasta(con, pasta)


def apagar(nome: str) -> None:
    if not re.fullmatch(rf"{PREFIXO_AUTO}[\d-]+", nome):
        raise BackupInvalido("Backup não encontrado")
    shutil.rmtree(config.pasta_backups() / nome, ignore_errors=True)
