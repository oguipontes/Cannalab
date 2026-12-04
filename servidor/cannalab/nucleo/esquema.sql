-- =============================================================================
-- esquema.sql — estrutura do banco SQLite do Cannalab (versão 5).
-- "IF NOT EXISTS" permite rodar sempre que o app abre, sem apagar nada.
-- ON DELETE CASCADE: apagar um trabalho apaga junto seus PDFs, notas e anotações.
-- =============================================================================

-- Nicho = área temática principal do trabalho (um por trabalho), com cor própria.
CREATE TABLE IF NOT EXISTS nichos (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE,
    cor   TEXT NOT NULL DEFAULT '#9ed8b4'
);

-- Trabalhos (artigos, teses, livros...). "chave" identifica duplicatas:
-- "doi:<doi>" quando há DOI, senão "tit:<título normalizado>|<ano>".
CREATE TABLE IF NOT EXISTS obras (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    chave            TEXT NOT NULL UNIQUE,
    titulo           TEXT NOT NULL,
    ano              INTEGER,
    data_publicacao  TEXT,                 -- AAAA-MM-DD quando conhecida
    doi              TEXT,
    url              TEXT,
    periodico        TEXT,
    editora          TEXT,
    resumo           TEXT,
    tipo_documento   TEXT,                 -- artigo, tese, livro, anais...
    tipo_estudo      TEXT,                 -- revisao, experimental, modelagem...
    pais             TEXT,
    idioma           TEXT,
    nicho_id         INTEGER REFERENCES nichos(id) ON DELETE SET NULL,
    status_leitura   TEXT NOT NULL DEFAULT 'a ler' CHECK (status_leitura IN ('a ler', 'lendo', 'lido')),
    favorito         INTEGER NOT NULL DEFAULT 0,
    avaliacao        INTEGER NOT NULL DEFAULT 0 CHECK (avaliacao BETWEEN 0 AND 5),
    ultima_pagina    INTEGER,              -- onde você parou no leitor
    referencia       TEXT,                 -- referência escrita por você (ABNT etc.); **negrito**
    criado_em        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS autores (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS obras_autores (
    obra_id   INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    autor_id  INTEGER NOT NULL REFERENCES autores(id) ON DELETE CASCADE,
    ordem     INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (obra_id, autor_id)
);

-- Etiquetas livres (várias por trabalho), cada uma com cor.
CREATE TABLE IF NOT EXISTS tags (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE,
    cor   TEXT NOT NULL DEFAULT '#b8d8f0'
);

CREATE TABLE IF NOT EXISTS obras_tags (
    obra_id  INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    tag_id   INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (obra_id, tag_id)
);

-- Coleções = pastas para agrupar trabalhos (um trabalho pode estar em várias).
CREATE TABLE IF NOT EXISTS colecoes (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE,
    cor   TEXT NOT NULL DEFAULT '#d7c4f0'
);

CREATE TABLE IF NOT EXISTS obras_colecoes (
    obra_id     INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    colecao_id  INTEGER NOT NULL REFERENCES colecoes(id) ON DELETE CASCADE,
    PRIMARY KEY (obra_id, colecao_id)
);

-- PDFs guardados em dados/pdfs/<sha256>.pdf. O sha256 (impressão digital do
-- conteúdo) evita guardar duas cópias do mesmo arquivo.
CREATE TABLE IF NOT EXISTS arquivos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    obra_id        INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    nome_original  TEXT NOT NULL,
    sha256         TEXT NOT NULL,
    tamanho_bytes  INTEGER NOT NULL,
    paginas        INTEGER,
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (obra_id, sha256)
);

-- Anotações no leitor: "destaque" (trecho marcado) ou "nota" (comentário solto).
-- retangulos = JSON com as áreas marcadas, em frações da página (0 a 1), para
-- o destaque aparecer no lugar certo em qualquer zoom.
CREATE TABLE IF NOT EXISTS anotacoes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    arquivo_id     INTEGER NOT NULL REFERENCES arquivos(id) ON DELETE CASCADE,
    pagina         INTEGER NOT NULL,
    tipo           TEXT NOT NULL CHECK (tipo IN ('destaque', 'nota')),
    cor            TEXT NOT NULL DEFAULT '#f6e3a1',
    texto          TEXT,                  -- trecho selecionado
    comentario     TEXT,
    retangulos     TEXT NOT NULL DEFAULT '[]',
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Notas livres sobre o trabalho (fora do PDF)
CREATE TABLE IF NOT EXISTS notas (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    obra_id    INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    texto      TEXT NOT NULL,
    criado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Marcos do projeto (linha do tempo do dashboard)
CREATE TABLE IF NOT EXISTS marcos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo         TEXT NOT NULL,
    descricao      TEXT,
    data_inicio    TEXT,                 -- início na linha do tempo do plano (opcional)
    data_prevista  TEXT,
    progresso      INTEGER NOT NULL DEFAULT 0 CHECK (progresso BETWEEN 0 AND 100),
    cor            TEXT NOT NULL DEFAULT '#9ed8b4',
    origem         TEXT NOT NULL DEFAULT 'manual',  -- manual | plano
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Orçamento: itens com preço rastreável (fonte e data da cotação)
CREATE TABLE IF NOT EXISTS orcamento_itens (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    item            TEXT NOT NULL,
    categoria       TEXT NOT NULL,
    quantidade      REAL NOT NULL DEFAULT 1 CHECK (quantidade > 0),
    unidade         TEXT NOT NULL DEFAULT 'un',
    preco_unitario  REAL NOT NULL DEFAULT 0 CHECK (preco_unitario >= 0),
    data_cotacao    TEXT,
    fonte           TEXT,
    vida_util_anos  REAL,                -- vazio = não deprecia (serviço, consumível)
    potencia_w      REAL,                -- para estimar o consumo de energia
    horas_dia       REAL,
    observacoes     TEXT,
    criado_em       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Cenários: multiplicadores e tarifas alternativas sobre as premissas base
CREATE TABLE IF NOT EXISTS orcamento_cenarios (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    nome            TEXT NOT NULL UNIQUE,
    descricao       TEXT,
    fator_precos    REAL NOT NULL DEFAULT 1,
    fator_energia   REAL NOT NULL DEFAULT 1,
    tarifa_kwh      REAL,                -- legado (até a 0.2): tarifa fixa; a 0.3 converte em ajuste %
    tarifa_agua_m3  REAL,
    ajuste_tarifa_kwh   REAL NOT NULL DEFAULT 0,   -- % sobre a tarifa base (ex.: +25 ou -12)
    ajuste_tarifa_agua  REAL NOT NULL DEFAULT 0,
    ordem           INTEGER NOT NULL DEFAULT 0
);

-- Compras de um item do Orçamento (o que foi pago de verdade)
CREATE TABLE IF NOT EXISTS orcamento_compras (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id         INTEGER NOT NULL REFERENCES orcamento_itens(id) ON DELETE CASCADE,
    espaco_id       INTEGER REFERENCES espacos(id) ON DELETE SET NULL,  -- para qual espaço (opcional)
    data            TEXT NOT NULL,
    loja            TEXT,
    quantidade      REAL NOT NULL DEFAULT 1 CHECK (quantidade > 0),
    preco_unitario  REAL NOT NULL DEFAULT 0 CHECK (preco_unitario >= 0),
    frete           REAL NOT NULL DEFAULT 0 CHECK (frete >= 0),
    observacoes     TEXT,
    criado_em       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Simulação: espaços de cultivo indoor (retângulo + pé-direito), em metros
CREATE TABLE IF NOT EXISTS espacos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    nome           TEXT NOT NULL,
    descricao      TEXT,
    largura        REAL NOT NULL DEFAULT 3 CHECK (largura > 0),       -- eixo x
    comprimento    REAL NOT NULL DEFAULT 3 CHECK (comprimento > 0),   -- eixo y
    altura         REAL NOT NULL DEFAULT 2.6 CHECK (altura > 0),
    fase           TEXT NOT NULL DEFAULT 'vegetativo',
    fotoperiodo    REAL,                -- vazio = o padrão da fase
    inicio_ciclo   TEXT,
    temp_externa   REAL NOT NULL DEFAULT 25,
    ur_externa     REAL NOT NULL DEFAULT 60,
    co2_externo    REAL NOT NULL DEFAULT 420,
    pm25_externo   REAL NOT NULL DEFAULT 15,
    exemplo        INTEGER NOT NULL DEFAULT 0,
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Objetos colocados no espaço. id gerado pela interface (permite salvar a planta inteira de uma vez)
CREATE TABLE IF NOT EXISTS espaco_objetos (
    id               TEXT PRIMARY KEY,
    espaco_id        INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    tipo             TEXT NOT NULL,
    nome             TEXT,
    x                REAL NOT NULL DEFAULT 0,     -- centro, em metros a partir do canto
    y                REAL NOT NULL DEFAULT 0,
    rotacao          REAL NOT NULL DEFAULT 0,     -- graus
    largura          REAL NOT NULL,
    profundidade     REAL NOT NULL,
    altura           REAL NOT NULL,
    elevacao         REAL NOT NULL DEFAULT 0,     -- altura da base em relação ao piso
    parametros       TEXT NOT NULL DEFAULT '{}',  -- JSON: valores técnicos editados
    item_id          INTEGER REFERENCES orcamento_itens(id) ON DELETE SET NULL,
    planta_codigo    TEXT,
    planta_genetica  TEXT,
    planta_inicio    TEXT,
    planta_notas     TEXT,
    ordem            INTEGER NOT NULL DEFAULT 0
);

-- Metas escritas pelo usuário (substituem as de referência daquela fase)
CREATE TABLE IF NOT EXISTS espaco_metas (
    espaco_id  INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    fase       TEXT NOT NULL,
    metrica    TEXT NOT NULL,
    minimo     REAL,
    maximo     REAL,
    PRIMARY KEY (espaco_id, fase, metrica)
);

-- Medições: digitadas, de sensores (média por intervalo), de CSV ou do Diário
CREATE TABLE IF NOT EXISTS espaco_medicoes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    espaco_id    INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    metrica      TEXT NOT NULL,
    valor        REAL NOT NULL,
    data         TEXT NOT NULL,              -- ISO: 2027-03-10T14:30
    observacao   TEXT,
    origem       TEXT NOT NULL DEFAULT 'manual',  -- manual | sensor | csv | diario
    canal_id     INTEGER,                          -- canal do sensor que mediu
    registro_id  INTEGER REFERENCES diario_registros(id) ON DELETE CASCADE,
    criado_em    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Acontecimentos automáticos do espaço (linha do tempo do Diário)
CREATE TABLE IF NOT EXISTS espaco_eventos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    espaco_id  INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    data       TEXT NOT NULL,
    tipo       TEXT NOT NULL,      -- criado | fase | fora_meta | na_meta | csv | sensor
    titulo     TEXT NOT NULL,
    texto      TEXT,
    criado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Diário de cultivo: registros datados de um espaço
CREATE TABLE IF NOT EXISTS diario_registros (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    espaco_id      INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    data           TEXT NOT NULL,
    tipo           TEXT NOT NULL DEFAULT 'observacao',
    titulo         TEXT,
    texto          TEXT,
    gravidade      TEXT,            -- leve | moderada | grave (pragas, doenças...)
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Plantas (vasos da planta do espaço) citadas num registro
CREATE TABLE IF NOT EXISTS diario_plantas (
    registro_id  INTEGER NOT NULL REFERENCES diario_registros(id) ON DELETE CASCADE,
    objeto_id    TEXT NOT NULL,
    rotulo       TEXT,             -- nome da planta na época (o vaso pode sair da planta depois)
    PRIMARY KEY (registro_id, objeto_id)
);

-- Fotos em dados/fotos/<sha256>.<ext>
CREATE TABLE IF NOT EXISTS diario_fotos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    registro_id    INTEGER NOT NULL REFERENCES diario_registros(id) ON DELETE CASCADE,
    sha256         TEXT NOT NULL,
    extensao       TEXT NOT NULL,
    nome_original  TEXT,
    tamanho_bytes  INTEGER NOT NULL DEFAULT 0,
    legenda        TEXT,
    ordem          INTEGER NOT NULL DEFAULT 0,
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Sensores: placas (Arduino, ESP32...) e seus canais (cada valor que a placa envia)
CREATE TABLE IF NOT EXISTS sensores_placas (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    nome            TEXT NOT NULL,
    modelo          TEXT NOT NULL DEFAULT 'arduino',   -- arduino | esp32 | esp8266 | outro
    conexao         TEXT NOT NULL DEFAULT 'usb' CHECK (conexao IN ('usb', 'rede')),
    porta           TEXT,                               -- USB: /dev/ttyACM0
    baud            INTEGER NOT NULL DEFAULT 9600,
    identificador   TEXT UNIQUE,                        -- rede: o "placa" que ela envia
    ativa           INTEGER NOT NULL DEFAULT 1,
    ultimo_contato  TEXT,
    criado_em       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sensores_canais (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    placa_id        INTEGER NOT NULL REFERENCES sensores_placas(id) ON DELETE CASCADE,
    chave           TEXT NOT NULL,          -- como a placa chama o valor: "t", "ur", "co2"...
    nome            TEXT,
    metrica         TEXT,                   -- métrica da Simulação (temperatura, umidade...)
    espaco_id       INTEGER REFERENCES espacos(id) ON DELETE SET NULL,
    fator           REAL NOT NULL DEFAULT 1,   -- calibração: valor × fator + ajuste
    ajuste          REAL NOT NULL DEFAULT 0,
    ativo           INTEGER NOT NULL DEFAULT 1,
    estado          TEXT,                   -- ok | abaixo | acima (para avisar só na mudança)
    ultimo_valor    REAL,
    ultima_leitura  TEXT,
    UNIQUE (placa_id, chave)
);

-- ---------------------------------------------------------------------------
-- v0.4: IA local, recomendações, tarefas e plano do projeto
-- ---------------------------------------------------------------------------

-- Texto de cada página dos PDFs (extraído uma vez; usado pela IA e pelos trechos-chave)
CREATE TABLE IF NOT EXISTS pdf_textos (
    sha256  TEXT NOT NULL,
    pagina  INTEGER NOT NULL,
    texto   TEXT NOT NULL,
    PRIMARY KEY (sha256, pagina)
);

-- O que a IA tirou de cada trabalho (uma análise por trabalho; refazer substitui)
CREATE TABLE IF NOT EXISTS obra_analises (
    obra_id        INTEGER PRIMARY KEY REFERENCES obras(id) ON DELETE CASCADE,
    modelo         TEXT,
    fonte          TEXT,                 -- pdf | resumo
    objetivo       TEXT,
    pergunta       TEXT,
    metodo         TEXT,
    resultados     TEXT,
    conclusoes     TEXT,
    limitacoes     TEXT,
    palavras_chave TEXT NOT NULL DEFAULT '[]',   -- JSON
    trechos        TEXT NOT NULL DEFAULT '[]',   -- JSON [{texto, pagina, motivo}]
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Fila da IA: análises de trabalhos, planos e sugestões (uma de cada vez, em segundo plano)
CREATE TABLE IF NOT EXISTS ia_trabalhos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo        TEXT NOT NULL CHECK (tipo IN ('analise', 'plano', 'sugestoes')),
    alvo_id     INTEGER,               -- obra_id nas análises
    estado      TEXT NOT NULL DEFAULT 'fila' CHECK (estado IN ('fila', 'rodando', 'pronto', 'erro', 'cancelado')),
    progresso   REAL NOT NULL DEFAULT 0,
    etapa       TEXT,
    resultado   TEXT,                  -- JSON
    erro        TEXT,
    criado_em   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    concluido_em TEXT
);

-- Respostas de bases externas (OpenAlex, Semantic Scholar), para não repetir consultas
CREATE TABLE IF NOT EXISTS cache_web (
    chave      TEXT PRIMARY KEY,
    resposta   TEXT NOT NULL,
    criado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Tarefas da tela Hoje
CREATE TABLE IF NOT EXISTS tarefas (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo      TEXT NOT NULL,
    notas       TEXT,
    prazo       TEXT,                  -- AAAA-MM-DD
    prioridade  TEXT NOT NULL DEFAULT 'media' CHECK (prioridade IN ('alta', 'media', 'baixa')),
    feita       INTEGER NOT NULL DEFAULT 0,
    feita_em    TEXT,
    repetir     TEXT CHECK (repetir IN ('dia', 'semana', 'mes')),
    intervalo   INTEGER NOT NULL DEFAULT 1,
    obra_id     INTEGER REFERENCES obras(id) ON DELETE SET NULL,
    espaco_id   INTEGER REFERENCES espacos(id) ON DELETE SET NULL,
    marco_id    INTEGER REFERENCES marcos(id) ON DELETE SET NULL,
    origem      TEXT NOT NULL DEFAULT 'manual',   -- manual | plano | sugestao
    criado_em   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tarefa_passos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    tarefa_id  INTEGER NOT NULL REFERENCES tarefas(id) ON DELETE CASCADE,
    titulo     TEXT NOT NULL,
    feito      INTEGER NOT NULL DEFAULT 0,
    ordem      INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_tarefas_prazo ON tarefas(feita, prazo);
CREATE INDEX IF NOT EXISTS idx_tarefas_marco ON tarefas(marco_id);
CREATE INDEX IF NOT EXISTS idx_passos_tarefa ON tarefa_passos(tarefa_id);
CREATE INDEX IF NOT EXISTS idx_ia_estado ON ia_trabalhos(estado, id);



-- Lixeira: cópia de tudo o que foi excluído (e do que dependia dele), por 30 dias
CREATE TABLE IF NOT EXISTS lixeira (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo         TEXT NOT NULL,
    titulo       TEXT NOT NULL,
    detalhe      TEXT,
    dados        BLOB NOT NULL,             -- JSON comprimido: linhas e ligações para restaurar
    arquivos     TEXT NOT NULL DEFAULT '[]',-- PDFs e fotos que não podem ser apagados do disco ainda
    excluido_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Preferências do app (chave -> valor em JSON)
CREATE TABLE IF NOT EXISTS configuracoes (
    chave  TEXT PRIMARY KEY,
    valor  TEXT NOT NULL
);

-- Índice de busca de texto completo. remove_diacritics: "iluminacao" acha "iluminação".
CREATE VIRTUAL TABLE IF NOT EXISTS busca USING fts5(
    titulo, autores, resumo, periodico, etiquetas,
    tokenize = 'unicode61 remove_diacritics 2'
);

CREATE INDEX IF NOT EXISTS idx_obras_ano ON obras(ano);
CREATE INDEX IF NOT EXISTS idx_obras_nicho ON obras(nicho_id);
CREATE INDEX IF NOT EXISTS idx_arquivos_obra ON arquivos(obra_id);
CREATE INDEX IF NOT EXISTS idx_arquivos_sha ON arquivos(sha256);
CREATE INDEX IF NOT EXISTS idx_anotacoes_arquivo ON anotacoes(arquivo_id);
CREATE INDEX IF NOT EXISTS idx_objetos_espaco ON espaco_objetos(espaco_id);
CREATE INDEX IF NOT EXISTS idx_objetos_item ON espaco_objetos(item_id);
-- v1.0: índices que já trazem o valor (gráficos de um ano de sensores sem ler a tabela inteira)
DROP INDEX IF EXISTS idx_medicoes_espaco;
DROP INDEX IF EXISTS idx_medicoes_canal;
CREATE INDEX IF NOT EXISTS idx_medicoes_metrica ON espaco_medicoes(espaco_id, metrica, data, valor, origem);
CREATE INDEX IF NOT EXISTS idx_medicoes_data ON espaco_medicoes(espaco_id, data);
CREATE INDEX IF NOT EXISTS idx_medicoes_sensor ON espaco_medicoes(canal_id, data, valor);
CREATE INDEX IF NOT EXISTS idx_medicoes_registro ON espaco_medicoes(registro_id);
CREATE INDEX IF NOT EXISTS idx_compras_item ON orcamento_compras(item_id);
CREATE INDEX IF NOT EXISTS idx_compras_espaco ON orcamento_compras(espaco_id);
CREATE INDEX IF NOT EXISTS idx_eventos_espaco ON espaco_eventos(espaco_id, data);
CREATE INDEX IF NOT EXISTS idx_diario_espaco ON diario_registros(espaco_id, data);
CREATE INDEX IF NOT EXISTS idx_fotos_registro ON diario_fotos(registro_id);
CREATE INDEX IF NOT EXISTS idx_canais_espaco ON sensores_canais(espaco_id);

-- Inventário (v1.0): plantas com fase própria, lotes colhidos e o registro de entradas e saídas.
-- Cada planta viva ocupa um vaso da planta 2D (objeto_id); a fase do espaço é a "fase do ambiente".
CREATE TABLE IF NOT EXISTS plantas (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo      TEXT NOT NULL UNIQUE,           -- P-001, clones P-001.1
    genetica    TEXT,
    origem      TEXT NOT NULL DEFAULT 'semente' CHECK (origem IN ('semente', 'clone', 'muda')),
    mae_id      INTEGER REFERENCES plantas(id) ON DELETE SET NULL,
    fase        TEXT NOT NULL DEFAULT 'vegetativo',
    espaco_id   INTEGER REFERENCES espacos(id) ON DELETE SET NULL,
    objeto_id   TEXT REFERENCES espaco_objetos(id) ON DELETE SET NULL,
    estado      TEXT NOT NULL DEFAULT 'viva' CHECK (estado IN ('viva', 'colhida', 'descartada')),
    inicio      TEXT,                           -- data do plantio (ou do clone)
    fim         TEXT,                           -- colheita ou descarte
    notas       TEXT,
    criado_em   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS plantas_espaco ON plantas(espaco_id, estado);
CREATE INDEX IF NOT EXISTS plantas_objeto ON plantas(objeto_id);

-- Material colhido: Fresco -> Secando -> Seco (pesos em gramas)
CREATE TABLE IF NOT EXISTS lotes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo       TEXT NOT NULL UNIQUE,          -- L-001
    espaco_id    INTEGER REFERENCES espacos(id) ON DELETE SET NULL,
    colhido_em   TEXT NOT NULL,
    peso_fresco  REAL NOT NULL CHECK (peso_fresco >= 0),
    seco_em      TEXT,
    peso_seco    REAL CHECK (peso_seco >= 0),
    notas        TEXT,
    criado_em    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lote_plantas (
    lote_id    INTEGER NOT NULL REFERENCES lotes(id) ON DELETE CASCADE,
    planta_id  INTEGER NOT NULL REFERENCES plantas(id) ON DELETE CASCADE,
    PRIMARY KEY (lote_id, planta_id)
);

-- Entradas e saídas (o histórico do inventário)
CREATE TABLE IF NOT EXISTS inventario_movimentos (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    data            TEXT NOT NULL,
    tipo            TEXT NOT NULL CHECK (tipo IN ('plantio', 'clone', 'transferencia', 'fase', 'colheita',
                                                  'secagem', 'descarte', 'amostra')),
    planta_id       INTEGER REFERENCES plantas(id) ON DELETE CASCADE,
    lote_id         INTEGER REFERENCES lotes(id) ON DELETE CASCADE,
    espaco_id       INTEGER REFERENCES espacos(id) ON DELETE SET NULL,   -- onde aconteceu
    espaco_destino  INTEGER REFERENCES espacos(id) ON DELETE SET NULL,   -- transferência
    quantidade      REAL,                       -- gramas (material)
    material        TEXT CHECK (material IN ('fresco', 'seco')),
    detalhe         TEXT,                       -- fase nova, motivo do descarte, destino da amostra...
    notas           TEXT,
    criado_em       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS movimentos_data ON inventario_movimentos(data DESC, id DESC);
