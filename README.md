<div align="center">

<img src="aplicativo/icone.png" alt="Ícone do Cannalab" width="96">

# Cannalab

Aplicativo de organização para pesquisa científica voltada ao cultivo indoor de Cannabis Sativa L.

`versão 1.0.1` · `Linux` · `Windows`· `Pesquisa`

</div>

---

## 🌱 O que o Cannalab faz?

É uma plataforma desenvolvida para reunir, em um só lugar, as principais ferramentas necessárias para a realização de uma pesquisa científica, desde a revisão da literatura até o planejamento e gerenciamento do projeto. Seu principal objetivo é evitar o uso de diferentes programas, integrando recursos de organização, produtividade e simulação em um único ambiente, tornando o trabalho mais prático e eficiente.

Na seção de Bibliografia você pode guardar artigos, junto com os seus PDFs e marcar anotações. Além disso, cada trabalho tem um espaço para a referência bibliográfica no formato ABNT, podendo copiar uma coleção inteira, em ordem alfabética, para colar no editor de texto.

A área de cultivo começa pela Simulação, onde você desenha a sala ou a estufa, posiciona os equipamentos e vê uma estimativa de temperatura, umidade, luz e gasto mensal. As plantas ficam no Inventário, cada uma com um código e a fase em que está; quando chega a hora da colheita, o material vira um lote, e o app acompanha a secagem até mostrar quanto cada planta rendeu. O Diário guarda o dia a dia do cultivo e os sensores Arduino ou ESP mandam as leituras sozinhos.

Para a triagem de marcos e objetivos, a tela inicial mostra o que precisa ser feito no dia. A seção Projeto organiza os marcos ao longo do tempo e o Orçamento controla o que já foi comprado e o que falta. Na primeira vez que o app é aberto, um guia rápido ajuda a configurar tudo. Os dados ficam no seu computador, com backup automático, e o programa avisa quando sai uma versão nova.

---

## 📂 Instalar

Baixe o instalador da [página de lançamentos](https://github.com/oguipontes/Cannalab/releases/latest).

| Sistema | Arquivo | Como instalar |
|---|---|---|
| **Ubuntu, Debian, Mint** | `cannalab_1.0.1_amd64.deb` | `sudo apt install ./cannalab_1.0.1_amd64.deb` |
| **Outras distribuições Linux** | `Cannalab_1.0.1_x86_64.AppImage` | `chmod +x Cannalab_*.AppImage` e abra o arquivo |
| **Windows 10 e 11** | `Cannalab_1.0.1_instalador.exe` | Abra e siga os passos (não pede administrador) |

O aplicativo avisa quando sai uma versão nova (dá para desligar em **Configurações → Versão**). 

Para atualizar, instale a versão nova por cima: os dados continuam onde estão.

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


## 📄 Licença

[MIT](LICENSE) © 2026 Guilherme Pontes
