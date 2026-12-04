# =============================================================================
# Gera o instalador do Windows (.exe). Normalmente quem roda é o GitHub Actions
# (.github/workflows/lancamento.yml); este script é para gerar num PC Windows.
#
#   powershell -ExecutionPolicy Bypass -File instalacao\windows\gerar.ps1
#
# Precisa de Python 3.12 e Node.js 22 instalados.
# Resultado: construcao\instaladores\Cannalab_<versão>_instalador.exe
# Os dados ficam em %APPDATA%\Cannalab\dados e nunca são apagados ao desinstalar.
# =============================================================================
$ErrorActionPreference = 'Stop'
$Raiz = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $Raiz

if (-not (Test-Path .venv\Scripts\python.exe)) {
    Write-Host '==> Ambiente Python'
    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -q --upgrade pip
    .venv\Scripts\python.exe -m pip install -q -e '.[dev]'
}
Write-Host '==> 1/3 Interface'
Push-Location interface; npm ci --no-audit --no-fund; npm run build; Pop-Location
Write-Host '==> 2/3 Servidor (Python embutido)'
.venv\Scripts\python.exe instalacao\comum\gerar_servidor.py
Write-Host '==> 3/3 Instalador'
Push-Location aplicativo; npm ci --no-audit --no-fund
npx electron-builder --config ..\instalacao\comum\electron-builder.yml --win nsis
Pop-Location
Get-ChildItem construcao\instaladores\*.exe
