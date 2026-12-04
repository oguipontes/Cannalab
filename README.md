<div align="center">

<img src="aplicativo/icone.png" alt="Ícone do Cannalab" width="96">

# Cannalab

Aplicativo de organização para pesquisa científica voltada ao cultivo indoor de Cannabis Sativa L.

`versão 1.0.0` · `Linux` · `Windows`

</div>

---

## 🌱 O que o Cannalab faz?

### 1. Bibliografia

| Seção | Objetivo |
|---|---|
| **Biblioteca** | Cadastra trabalhos e organiza por nichos, etiquetas e coleções. |
| **Resumo IA** | Separa objetivo, método, resultados e trechos-chave (com a página) de cada trabalho. |
| **Relacionados** | Recomenda obras e autores do mesmo tema (OpenAlex, Semantic Scholar, SciELO e a sua biblioteca). |
| **Leitor de PDF** | Destaca, comenta, anota por página e continua de onde parou. |
| **Referências** | Guarda a referência de cada trabalho (com rascunho ABNT) e copia as de uma lista em ordem alfabética. |

### 2. Cultivo

| Seção | Objetivo |
|---|---|
| **Simulação** | Monta o espaço em 2D, mostra em 3D e compara as estimativas com as metas. |
| **Diário** | Registra por espaço ou por planta, numa linha do tempo. |
| **Inventário** | Plantas por fase (P-001, clones P-001.1), colheitas em lotes, secagem e saídas, com rendimento. |
| **Sensores** | Recebe leituras de Arduino ou ESP e importa arquivos CSV. |

### 3. Acompanhamento

| Seção | Objetivo |
|---|---|
| **Início** | Tarefas do dia e recomendações (prazos, leitura, cultivo e sugestões da IA). |
| **Projeto** | Tema e objetivos; a IA propõe marcos e tarefas numa linha do tempo. |
| **Painel** | Aponta lacunas na bibliografia e compara os espaços de cultivo. |
| **Orçamento** | Planeja itens, registra compras, testa cenários e analisa riscos. |

### 4. Sistema

| Seção | Objetivo |
|---|---|
| **Lixeira** | Recupera o que foi excluído nos últimos 30 dias. |
| **Configurações** | Ajusta aparência e categorias, faz e restaura backups. |

---

## 📂 Instalar

Baixe o instalador da [página de lançamentos](https://github.com/oguipontes/Cannalab/releases/latest).

| Sistema | Arquivo | Como instalar |
|---|---|---|
| **Ubuntu, Debian, Mint** | `cannalab_1.0.0_amd64.deb` | `sudo apt install ./cannalab_1.0.0_amd64.deb` |
| **Outras distribuições Linux** | `Cannalab_1.0.0_x86_64.AppImage` | `chmod +x Cannalab_*.AppImage` e abra o arquivo |
| **Windows 10 e 11** | `Cannalab_1.0.0_instalador.exe` | Abra e siga os passos (não pede administrador) |

O app avisa quando sai uma versão nova (dá para desligar em **Configurações → Versão**). Para atualizar, instale a versão nova por cima: os dados continuam onde estão.

| Sistema | Onde ficam os seus dados |
|---|---|
| Linux | `~/.local/share/cannalab` |
| Windows | `%APPDATA%\Cannalab\dados` |

Desinstalar o app não apaga essa pasta. Para levar tudo a outro computador, use **Configurações → Backup**.

### IA local (opcional)

Os resumos, o plano do projeto e as sugestões usam o [Ollama](https://ollama.com), que roda no próprio computador.

```bash
curl -fsSL https://ollama.com/install.sh | sh
```

No Windows, baixe o instalador em [ollama.com/download/windows](https://ollama.com/download/windows).

Depois, em **Configurações → IA local**, baixe um modelo (o `qwen2.5:3b` é o recomendado para 8 GB de RAM).

---

## 🛠️ Desenvolvimento

Precisa de **Python 3.11+** e **Node.js 22**.

```bash
bash scripts/preparar.sh       # uma vez: .venv, interface e Electron
bash scripts/desenvolver.sh    # servidor + interface em http://localhost:5173
```

| Pasta | Conteúdo |
|---|---|
| `servidor/` | API em FastAPI + SQLite (`servidor/testes`: testes, incluindo bancos das versões antigas) |
| `interface/` | React + Vite |
| `aplicativo/` | Janela do Electron |
| `instalacao/linux`, `instalacao/windows` | Scripts que geram os instaladores (`gerar.sh`, `gerar.ps1`) |
| `instalacao/comum` | Configuração do electron-builder e empacotamento do servidor (PyInstaller) |

Os instaladores das três versões são gerados pelo GitHub Actions ao publicar uma tag `v*` (`.github/workflows/lancamento.yml`) e ficam como rascunho na página de lançamentos. `scripts/medir_escala.py` mede o app com 1000 trabalhos, 100 PDFs e um ano de leituras de sensores.

---

## 📄 Licença

[MIT](LICENSE) © 2026 Guilherme Pontes
