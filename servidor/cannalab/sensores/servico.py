"""Recebe leituras dos sensores enquanto o app está aberto.

- USB: uma linha de leitura por placa ativa (Arduino ou ESP no cabo), com
  reconexão automática se o cabo sair;
- rede: um pequeno servidor HTTP (desligado por padrão) que recebe POSTs de
  placas com Wi-Fi (ESP32/ESP8266). Exige a chave mostrada na aba Sensores.

Cada valor recebido atualiza a leitura "ao vivo" na hora. Para o histórico, o
app guarda a MÉDIA de cada canal a cada intervalo (padrão: 1 minuto) como
medição do espaço ligado ao canal — é o que a Análise, o Diário e o Painel usam.
Quando um canal sai da meta da fase (ou volta), a linha do tempo registra.
"""

from __future__ import annotations

import json
import os
import secrets
import sqlite3
import sys
import threading
import time
from collections import deque
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

from cannalab.nucleo.banco import conectar, escalar, linha, linhas
from cannalab.sensores import protocolo

PORTA_REDE_PADRAO = 8777
INTERVALO_PADRAO = 60
HISTORICO_AO_VIVO = 600      # últimos valores brutos guardados em memória por canal (≈10 min a 1/s)
MONITOR = 80                 # últimas linhas brutas recebidas por placa (para conferir a ligação)
SEM_PERMISSAO = (
    "A porta está ocupada ou sem acesso. Feche o Monitor Serial da IDE do Arduino (ou outro programa usando a placa)."
    if sys.platform == "win32" else
    "Sem permissão para abrir a porta. No terminal: sudo usermod -aG dialout $USER  (e entre de novo na sessão)"
)
PROVAVEIS_ARDUINO = ("2341", "2a03", "1a86", "10c4", "0403", "303a", "239a")  # Arduino, CH340, CP210x, FTDI, ESP


def configuracao(con: sqlite3.Connection) -> dict:
    def ler(chave, padrao):
        v = escalar(con, "SELECT valor FROM configuracoes WHERE chave = ?", (chave,))
        return json.loads(v) if v is not None else padrao

    token = ler("sensores_rede_token", None)
    if not token:
        token = secrets.token_urlsafe(12)
        con.execute("INSERT OR REPLACE INTO configuracoes VALUES ('sensores_rede_token', ?)", (json.dumps(token),))
        con.commit()
    return {
        "rede_ativa": bool(ler("sensores_rede_ativa", False)),
        "rede_porta": int(ler("sensores_rede_porta", PORTA_REDE_PADRAO)),
        "rede_token": token,
        "intervalo_s": max(5, int(ler("sensores_intervalo_s", INTERVALO_PADRAO))),
    }


def salvar_configuracao(con: sqlite3.Connection, dados: dict) -> None:
    for campo in ("rede_ativa", "rede_porta", "intervalo_s"):
        if campo in dados and dados[campo] is not None:
            con.execute("INSERT OR REPLACE INTO configuracoes VALUES (?, ?)",
                        (f"sensores_{campo}", json.dumps(dados[campo])))
    if dados.get("novo_token"):
        con.execute("INSERT OR REPLACE INTO configuracoes VALUES ('sensores_rede_token', ?)",
                    (json.dumps(secrets.token_urlsafe(12)),))


def listar_portas() -> list[dict]:
    """Portas seriais do computador; as de chips usados em Arduino/ESP aparecem primeiro."""
    try:
        from serial.tools import list_ports
    except ImportError:
        return []
    portas = []
    for p in list_ports.comports():
        # /dev/ttyS0..31 são portas seriais "da placa-mãe" que quase nunca existem de verdade
        if p.vid is None and (p.description in (None, "", "n/a")) and p.device.startswith("/dev/ttyS"):
            continue
        vid = f"{p.vid:04x}" if p.vid is not None else ""
        portas.append({"porta": p.device, "descricao": p.description or p.device, "fabricante": p.manufacturer,
                       "provavel": vid in PROVAVEIS_ARDUINO or "ACM" in p.device or "USB" in p.device})
    return sorted(portas, key=lambda p: (not p["provavel"], p["porta"]))


class _Leitor(threading.Thread):
    """Lê a porta serial de uma placa e entrega as linhas ao gerenciador. Reconecta sozinho."""

    def __init__(self, gerenciador: Gerenciador, placa: dict):
        super().__init__(daemon=True, name=f"sensor-usb-{placa['id']}")
        self.g, self.placa, self.parar = gerenciador, placa, threading.Event()

    def run(self) -> None:
        espera = 1.0
        while not self.parar.is_set():
            try:
                import serial
            except ImportError:
                self.g.estado(self.placa["id"], "erro", "Biblioteca pyserial não instalada")
                return
            try:
                with serial.Serial(self.placa["porta"], self.placa["baud"] or 9600, timeout=1) as porta:
                    self.g.estado(self.placa["id"], "conectada", f"{self.placa['porta']} a {self.placa['baud']} baud")
                    espera = 1.0
                    while not self.parar.is_set():
                        bruto = porta.readline()
                        if bruto:
                            self.g.receber_linha(self.placa["id"], bruto.decode("utf-8", "replace"))
            except PermissionError:
                self.g.estado(self.placa["id"], "erro", SEM_PERMISSAO)
            except Exception as erro:  # cabo solto, porta inexistente...
                texto = str(erro)
                if "Permission denied" in texto or "PermissionError" in texto or "Acesso negado" in texto:
                    texto = SEM_PERMISSAO
                elif "No such file" in texto or "could not open port" in texto:
                    texto = f"Placa não encontrada em {self.placa['porta']}. Confira o cabo e a porta."
                self.g.estado(self.placa["id"], "aguardando", texto)
            self.parar.wait(espera)
            espera = min(espera * 2, 15)


class _ReceptorRede(BaseHTTPRequestHandler):
    gerenciador: Gerenciador

    def log_message(self, *_args) -> None:  # silencioso
        pass

    def _responder(self, codigo: int, corpo: dict) -> None:
        dados = json.dumps(corpo).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self) -> None:
        self._responder(200, {"cannalab": True, "envie": "POST /leituras"})

    def do_POST(self) -> None:
        if self.path.split("?")[0].rstrip("/") not in ("/leituras", ""):
            self._responder(404, {"erro": "use /leituras"})
            return
        tamanho = min(int(self.headers.get("Content-Length") or 0), 64 * 1024)
        corpo = self.rfile.read(tamanho)
        try:
            dados = json.loads(corpo or b"{}")
        except ValueError:
            dados = corpo.decode("utf-8", "replace")
        chave = (dados.get("chave") or dados.get("token")) if isinstance(dados, dict) else None
        chave = chave or self.headers.get("X-Cannalab-Chave")
        if not secrets.compare_digest(str(chave or ""), self.gerenciador.token or "-"):
            self._responder(403, {"erro": "chave inválida"})
            return
        placa, valores = protocolo.interpretar(dados)
        if not placa:  # também aceita /leituras?placa=estufa-1 (texto simples no corpo)
            consulta = parse_qs(self.path.partition("?")[2])
            placa = (consulta.get("placa") or consulta.get("id") or [None])[0]
        if not placa:
            self._responder(400, {"erro": "informe \"placa\" (um nome para esta placa)"})
            return
        n = self.gerenciador.receber(placa, valores, conexao="rede", origem_ip=self.client_address[0])
        self._responder(200, {"ok": True, "valores": n})


class Gerenciador:
    def __init__(self) -> None:
        self.trava = threading.RLock()
        self.leitores: dict[int, _Leitor] = {}
        self.estados: dict[int, dict] = {}
        self.monitor: dict[int, deque] = {}
        self.ao_vivo: dict[int, deque] = {}         # canal_id -> deque[(timestamp, valor)]
        self.acumulado: dict[int, list[float]] = {}  # canal_id -> valores desde a última gravação
        self.servidor_rede: ThreadingHTTPServer | None = None
        self.rede_info: dict = {"ativa": False, "porta": None, "erro": None}
        self.token: str | None = None
        self.intervalo = INTERVALO_PADRAO
        self._parar = threading.Event()
        self._relogio: threading.Thread | None = None
        self._ultima_gravacao = time.time()

    # --- ciclo de vida ----------------------------------------------------
    def iniciar(self) -> None:
        if os.getenv("CANNALAB_SEM_SENSORES"):
            return
        self._parar.clear()
        self.recarregar()
        self._relogio = threading.Thread(target=self._laco, daemon=True, name="sensores-relogio")
        self._relogio.start()

    def parar(self) -> None:
        self._parar.set()
        self.gravar_medias()
        with self.trava:
            for leitor in self.leitores.values():
                leitor.parar.set()
            self.leitores.clear()
            self._parar_rede()

    def recarregar(self) -> None:
        """Chamada sempre que placas ou configurações mudam: liga e desliga leitores conforme o banco."""
        if os.getenv("CANNALAB_SEM_SENSORES"):
            return
        con = conectar()
        try:
            cfg = configuracao(con)
            placas = linhas(con, "SELECT * FROM sensores_placas WHERE ativa = 1 AND conexao = 'usb' "
                                 "AND porta IS NOT NULL")
        finally:
            con.close()
        with self.trava:
            self.token, self.intervalo = cfg["rede_token"], cfg["intervalo_s"]
            desejados = {p["id"]: p for p in placas}
            for pid, leitor in list(self.leitores.items()):
                p = desejados.get(pid)
                if not p or p["porta"] != leitor.placa["porta"] or p["baud"] != leitor.placa["baud"]:
                    leitor.parar.set()
                    del self.leitores[pid]
                    self.estados.pop(pid, None)
            for pid, p in desejados.items():
                if pid not in self.leitores:
                    self.estados[pid] = {"estado": "aguardando", "mensagem": "Conectando…"}
                    self.leitores[pid] = _Leitor(self, p)
                    self.leitores[pid].start()
            if cfg["rede_ativa"] and (not self.servidor_rede or self.rede_info["porta"] != cfg["rede_porta"]):
                self._parar_rede()
                self._iniciar_rede(cfg["rede_porta"])
            elif not cfg["rede_ativa"]:
                self._parar_rede()

    def _iniciar_rede(self, porta: int) -> None:
        manipulador = type("Receptor", (_ReceptorRede,), {"gerenciador": self})
        try:
            self.servidor_rede = ThreadingHTTPServer(("0.0.0.0", porta), manipulador)
        except OSError as erro:
            self.rede_info = {"ativa": False, "porta": porta, "erro": f"Porta {porta} indisponível: {erro.strerror}"}
            return
        threading.Thread(target=self.servidor_rede.serve_forever, daemon=True, name="sensores-rede").start()
        self.rede_info = {"ativa": True, "porta": porta, "erro": None}

    def _parar_rede(self) -> None:
        if self.servidor_rede:
            self.servidor_rede.shutdown()
            self.servidor_rede.server_close()
            self.servidor_rede = None
        self.rede_info = {"ativa": False, "porta": None, "erro": None}

    def _laco(self) -> None:
        while not self._parar.wait(1):
            if time.time() - self._ultima_gravacao >= self.intervalo:
                try:
                    self.gravar_medias()
                except Exception:  # banco ocupado: tenta no próximo ciclo
                    pass

    # --- recepção ---------------------------------------------------------
    def estado(self, placa_id: int, estado: str, mensagem: str | None = None) -> None:
        with self.trava:
            self.estados[placa_id] = {"estado": estado, "mensagem": mensagem}

    def receber_linha(self, placa_id: int, texto: str) -> None:
        with self.trava:
            self.monitor.setdefault(placa_id, deque(maxlen=MONITOR)).append(
                (datetime.now().isoformat(timespec="seconds"), texto.strip()[:300]))
        _placa, valores = protocolo.interpretar(texto)
        if valores:
            self.receber(placa_id, valores)

    def receber(self, placa: int | str, valores: dict[str, float], conexao: str = "usb",
                origem_ip: str | None = None) -> int:
        """Aplica calibração, atualiza o ao vivo e acumula para a média. Cria placa/canais novos se preciso."""
        agora = time.time()
        con = conectar()
        try:
            with con:
                if isinstance(placa, str):  # pela rede: identifica pelo nome que a placa envia
                    placa_id = escalar(con, "SELECT id FROM sensores_placas WHERE identificador = ?", (placa,))
                    if placa_id is None:
                        placa_id = con.execute(
                            "INSERT INTO sensores_placas (nome, modelo, conexao, identificador) VALUES (?, 'esp32', "
                            "'rede', ?)", (placa, placa)).lastrowid
                    if not escalar(con, "SELECT ativa FROM sensores_placas WHERE id = ?", (placa_id,)):
                        return 0
                    self.estado(placa_id, "conectada", f"Pela rede ({origem_ip})" if origem_ip else "Pela rede")
                    with self.trava:
                        self.monitor.setdefault(placa_id, deque(maxlen=MONITOR)).append(
                            (datetime.now().isoformat(timespec="seconds"), json.dumps(valores)[:300]))
                else:
                    placa_id = placa
                con.execute("UPDATE sensores_placas SET ultimo_contato = ? WHERE id = ?",
                            (datetime.now().isoformat(timespec="seconds"), placa_id))
                n = 0
                for chave, bruto in valores.items():
                    canal = linha(con, "SELECT * FROM sensores_canais WHERE placa_id = ? AND chave = ?",
                                  (placa_id, chave))
                    if canal is None:
                        s = protocolo.sugerir(chave)
                        canal_id = con.execute(
                            "INSERT INTO sensores_canais (placa_id, chave, nome, metrica, fator) "
                            "VALUES (?, ?, ?, ?, ?)",
                            (placa_id, chave, s["nome"], s["metrica"], s["fator"])).lastrowid
                        canal = {"id": canal_id, "fator": s["fator"], "ajuste": 0, "ativo": 1}
                    if not canal["ativo"]:
                        continue
                    valor = bruto * canal["fator"] + canal["ajuste"]
                    with self.trava:
                        self.ao_vivo.setdefault(canal["id"], deque(maxlen=HISTORICO_AO_VIVO)).append((agora, valor))
                        self.acumulado.setdefault(canal["id"], []).append(valor)
                    n += 1
                return n
        finally:
            con.close()

    # --- gravação periódica ----------------------------------------------------
    def gravar_medias(self) -> int:
        """Grava a média de cada canal desde a última vez como medição do espaço ligado."""
        with self.trava:
            acumulado, self.acumulado = self.acumulado, {}
            self._ultima_gravacao = time.time()
        if not acumulado:
            return 0
        from cannalab.diario.registros import evento
        from cannalab.simulacao import espacos
        from cannalab.simulacao.referencias import METRICAS

        data = datetime.now().isoformat(timespec="seconds")
        con = conectar()
        gravadas = 0
        try:
            with con:
                for canal_id, valores in acumulado.items():
                    media = sum(valores) / len(valores)
                    canal = linha(con, """SELECT c.*, p.nome AS placa, e.fase FROM sensores_canais c
                        JOIN sensores_placas p ON p.id = c.placa_id LEFT JOIN espacos e ON e.id = c.espaco_id
                        WHERE c.id = ?""", (canal_id,))
                    if not canal:
                        continue
                    con.execute("UPDATE sensores_canais SET ultimo_valor = ?, ultima_leitura = ? WHERE id = ?",
                                (media, data, canal_id))
                    if not canal["espaco_id"] or canal["metrica"] not in METRICAS:
                        continue
                    con.execute("INSERT INTO espaco_medicoes (espaco_id, metrica, valor, data, origem, canal_id) "
                                "VALUES (?, ?, ?, ?, 'sensor', ?)",
                                (canal["espaco_id"], canal["metrica"], media, data, canal_id))
                    gravadas += 1
                    # meta da fase atual: avisa na linha do tempo só quando o estado MUDA
                    meta = espacos.metas(con, canal["espaco_id"])[canal["fase"]].get(canal["metrica"]) or {}
                    novo = ("abaixo" if meta.get("minimo") is not None and media < meta["minimo"]
                            else "acima" if meta.get("maximo") is not None and media > meta["maximo"] else "ok")
                    if novo != (canal["estado"] or "ok"):
                        _g, rotulo, unidade, casas, *_ = METRICAS[canal["metrica"]]
                        valor_txt = f"{media:.{casas}f}".replace(".", ",") + (f" {unidade}" if unidade else "")
                        faixa = "–".join("" if v is None else f"{v:g}".replace(".", ",")
                                         for v in (meta.get("minimo"), meta.get("maximo")))
                        if novo == "ok":
                            evento(con, canal["espaco_id"], "na_meta", f"{rotulo} voltou à meta: {valor_txt}",
                                   f"Sensor {canal['nome'] or canal['chave']} ({canal['placa']})", data[:16])
                        else:
                            evento(con, canal["espaco_id"], "fora_meta",
                                   f"{rotulo} {'abaixo' if novo == 'abaixo' else 'acima'} da meta: {valor_txt}",
                                   f"Meta {faixa} · sensor {canal['nome'] or canal['chave']} ({canal['placa']})",
                                   data[:16])
                    con.execute("UPDATE sensores_canais SET estado = ? WHERE id = ?", (novo, canal_id))
        finally:
            con.close()
        return gravadas

    # --- consulta ------------------------------------------------------------
    def situacao(self, segundos: int = 600) -> dict:
        limite = time.time() - segundos
        with self.trava:
            return {
                "estados": {pid: dict(e) for pid, e in self.estados.items()},
                "monitor": {pid: list(m)[-30:] for pid, m in self.monitor.items()},
                "ao_vivo": {cid: [(round(t, 1), v) for t, v in d if t >= limite] for cid, d in self.ao_vivo.items()},
                "rede": dict(self.rede_info),
                "intervalo_s": self.intervalo,
            }

    def esquecer_canal(self, canal_id: int) -> None:
        with self.trava:
            self.ao_vivo.pop(canal_id, None)
            self.acumulado.pop(canal_id, None)


gerenciador = Gerenciador()
