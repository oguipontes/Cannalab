// Cannalab — janela de aplicativo (Electron).
//
// 1. Escolhe uma porta livre e liga o servidor só em 127.0.0.1
// 2. Mostra uma tela de abertura enquanto o servidor sobe (/api/saude)
// 3. Carrega a interface; links externos (DOI etc.) abrem no navegador padrão
// 4. Ao fechar: guarda um backup automático (se ligado) e desliga o servidor
//
// Dois modos:
// - Instalado (.deb, AppImage ou instalador do Windows): servidor empacotado em resources/,
//   dados na pasta do sistema (Linux ~/.local/share/cannalab · Windows %APPDATA%\Cannalab\dados)
// - Desenvolvimento (npm start nesta pasta): servidor do .venv, dados em <projeto>/dados
const { app, BrowserWindow, shell, dialog, Menu } = require('electron')
const { spawn } = require('node:child_process')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs')

const WINDOWS = process.platform === 'win32'
const INSTALADO = app.isPackaged
const RECURSOS = INSTALADO ? process.resourcesPath : path.resolve(__dirname, '..')
const SERVIDOR_EMPACOTADO = path.join(RECURSOS, 'servidor', WINDOWS ? 'cannalab-servidor.exe' : 'cannalab-servidor')
const PYTHON = path.join(RECURSOS, '.venv', ...(WINDOWS ? ['Scripts', 'python.exe'] : ['bin', 'python']))
const ICONE = path.join(__dirname, 'icone.png')
const DADOS_SISTEMA = WINDOWS
  ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Cannalab', 'dados')
  : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'cannalab')

let servidor = null
let janela = null
let endereco = null
let encerrando = false

function portaLivre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.unref()
    s.on('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
}

async function esperarServidor(porta, limiteMs = 30000) {
  const inicio = Date.now()
  while (Date.now() - inicio < limiteMs) {
    if (servidor?.exitCode != null) throw new Error('O servidor Python encerrou ao iniciar.')
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/saude`)
      if (r.ok) return
    } catch { /* ainda subindo */ }
    await new Promise((ok) => setTimeout(ok, 150))
  }
  throw new Error('O servidor não respondeu a tempo.')
}

const TELA_ABERTURA = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#101412;color:#a3ada6;font:14px system-ui,sans-serif">
<svg width="72" height="72" viewBox="0 0 64 64" style="animation:p 1.6s ease-in-out infinite"><rect width="64" height="64" rx="15" fill="#18201b"/><path d="M32 12c6 7 9 15 9 22 0 7-4 12-9 14-5-2-9-7-9-14 0-7 3-15 9-22z" fill="#9ed8b4"/><path d="M32 22v30" stroke="#18201b" stroke-width="2.5" stroke-linecap="round"/><path d="M14 30c7 0 13 4 16 10-6 2-13 0-16-10zM50 30c-7 0-13 4-16 10 6 2 13 0 16-10z" fill="#7fc49b"/></svg>
<p style="margin-top:18px;letter-spacing:.02em">Abrindo o Cannalab…</p>
<style>@keyframes p{50%{transform:scale(.94);opacity:.7}}</style></body></html>`)}`

async function iniciar() {
  if (!INSTALADO && !fs.existsSync(PYTHON)) {
    dialog.showErrorBox('Cannalab', `Ambiente Python não encontrado em:\n${PYTHON}\n\nVeja "Desenvolvimento" no README.`)
    app.quit()
    return
  }

  janela = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    title: 'Cannalab', icon: ICONE, backgroundColor: '#101412', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: true },
  })
  janela.once('ready-to-show', () => janela.show())
  janela.on('closed', () => { janela = null })
  janela.loadURL(TELA_ABERTURA)

  const porta = await portaLivre()
  endereco = `http://127.0.0.1:${porta}`
  const ambiente = { ...process.env, PYTHONUNBUFFERED: '1' }
  if (INSTALADO) {
    Object.assign(ambiente, {
      CANNALAB_DADOS: process.env.CANNALAB_DADOS || DADOS_SISTEMA,
      CANNALAB_INTERFACE: path.join(RECURSOS, 'interface'),
      CANNALAB_EXEMPLO: path.join(RECURSOS, 'exemplo'),
    })
  }
  const opcoes = { cwd: RECURSOS, env: ambiente, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true }
  servidor = INSTALADO
    ? spawn(SERVIDOR_EMPACOTADO, ['--porta', String(porta)], opcoes)
    : spawn(PYTHON, ['-m', 'cannalab.servidor', '--porta', String(porta)], { ...opcoes, cwd: path.join(RECURSOS, 'servidor') })

  try {
    await esperarServidor(porta)
  } catch (erro) {
    dialog.showErrorBox('Cannalab', `Não foi possível iniciar o servidor.\n\n${erro.message}`)
    app.quit()
    return
  }

  // Links externos no navegador do sistema; o app nunca navega para fora
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(endereco)) shell.openExternal(url)
    return { action: 'deny' }
  })
  janela.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(endereco)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url) }
  })

  await janela.loadURL(endereco)

  // Teste automatizado: CANNALAB_CAPTURA=/caminho.png salva um print da janela e fecha
  if (process.env.CANNALAB_CAPTURA) {
    setTimeout(async () => {
      fs.writeFileSync(process.env.CANNALAB_CAPTURA, (await janela.webContents.capturePage()).toPNG())
      app.quit()
    }, 2500)
  }
}

/** Backup automático ao fechar (o servidor decide se a opção está ligada). Nunca segura o app por mais de 15 s. */
async function backupAoFechar() {
  if (!endereco || !servidor || servidor.exitCode != null) return
  try {
    await fetch(`${endereco}/api/backups/automatico?motivo=${encodeURIComponent('ao fechar')}`, { method: 'POST', signal: AbortSignal.timeout(15000) })
  } catch (erro) {
    console.error('Backup ao fechar falhou:', erro.message)
  }
}

function desligarServidor() {
  if (servidor && servidor.exitCode == null) {
    servidor.kill('SIGTERM')
    setTimeout(() => servidor.exitCode == null && servidor.kill('SIGKILL'), 3000).unref()
  }
}

// Perfil do Electron (janela, cache). O modo desenvolvimento usa um perfil próprio: assim ele e o
// app instalado podem ficar abertos ao mesmo tempo (a trava de "uma janela só" é por perfil).
if (process.env.CANNALAB_PERFIL) app.setPath('userData', process.env.CANNALAB_PERFIL)
else if (!INSTALADO) app.setPath('userData', `${app.getPath('userData')}-dev`)

// Uma janela só: abrir o atalho de novo traz a existente para frente
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (janela) { if (janela.isMinimized()) janela.restore(); janela.show(); janela.focus() }
  })
  app.setName('Cannalab')
  Menu.setApplicationMenu(null)
  app.whenReady().then(iniciar)
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (e) => {
    if (encerrando) return
    encerrando = true
    e.preventDefault()
    // Ao fechar pelo X a janela já foi destruída: escondê-la daria erro e o app ficaria preso,
    // aberto sem janela (e a trava impediria abrir de novo).
    if (janela && !janela.isDestroyed()) janela.hide()
    // Garantia: aconteça o que acontecer, o app termina em até 20 s
    setTimeout(() => { desligarServidor(); app.exit(0) }, 20000).unref()
    backupAoFechar().finally(() => { desligarServidor(); app.quit() })
  })
  process.on('exit', desligarServidor)
}
