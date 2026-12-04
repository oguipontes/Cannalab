# Registro de mudanças


## [1.0.1] - 2026-12-04
Pequenas correções.

- Em computadores sem aceleração 3D (placa de vídeo antiga, driver com problema, máquina virtual), abrir a Simulação derrubava o app. Agora a vista 3D mostra um aviso e a planta 2D, a análise e os custos funcionam normalmente.
- Um erro inesperado numa tela aparece dentro do app, com o menu e o botão Recarregar.

## [1.0.0] - 2026-12-03
Primeira versão pública do aplicativo Cannalab, para Linux e Windows.

### Biblioteca
- Cadastro por DOI, título ou PDF, com nichos, etiquetas e coleções; importa e exporta BibTeX.
- Leitor de PDF com destaques, notas por página e retomada de onde parou.
- Resumo IA de cada trabalho, pelo Ollama, sem sair do computador.
- Relacionados e Descobrir: obras e autores do mesmo tema pelo OpenAlex, Semantic Scholar e SciELO.
- Caixa de Referência em cada trabalho, com botão para sugerir um rascunho ABNT
- Copiar referências de uma coleção ou de qualquer lista filtrada, em ordem alfabética.

### Cultivo
- Simulação do espaço em 2D e 3D, com estimativas de clima, luz e custo comparadas às metas de cada fase.
- Inventário: plantas com fase própria e código automático, plantio, clonagem, transferência entre espaços e descarte. Colheita em lotes, secagem e saídas, com rendimento por planta e por m².
- Diário por espaço ou planta, com fotos e medições.
- Sensores Arduino e ESP pela USB ou pela rede, e importação de CSV.

### Projeto
- Tela Início com tarefas, prazos e recomendações.
- Página Projeto: tema, objetivos, período e marcos; a IA pode propor um plano, que você revisa antes de aceitar.
- Painel e Orçamento (itens, compras, cenários e riscos).

### App
- Instaladores `.deb`, AppImage e `.exe` (Windows), gerados pelo GitHub Actions.
- Aviso de versão nova pela página de lançamentos do GitHub (pode ser desligado).
- Guia de primeiro uso: projeto, primeiro espaço, IA local e dados de exemplo. Dá para rever em Configurações.
- Backups automáticos, backup completo em `.zip` e lixeira de 30 dias.
- Testado com 1000 trabalhos, 100 PDFs e um ano de leituras de 3 sensores por minuto.
