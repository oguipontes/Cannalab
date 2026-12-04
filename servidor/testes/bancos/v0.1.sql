BEGIN TRANSACTION;
PRAGMA user_version=3;
CREATE TABLE anotacoes (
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
CREATE TABLE arquivos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    obra_id        INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    nome_original  TEXT NOT NULL,
    sha256         TEXT NOT NULL,
    tamanho_bytes  INTEGER NOT NULL,
    paginas        INTEGER,
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (obra_id, sha256)
);
CREATE TABLE autores (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE
);
INSERT INTO "autores" VALUES(1,'Silva, João');
INSERT INTO "autores" VALUES(2,'Souza, Maria');
INSERT INTO "autores" VALUES(3,'Pereira, Ana');
INSERT INTO "autores" VALUES(4,'Lima, Carlos');
INSERT INTO "autores" VALUES(5,'Oliveira, Paula');
INSERT INTO "autores" VALUES(6,'Müller, Hans');
INSERT INTO "autores" VALUES(7,'Costa, Beatriz');
INSERT INTO "autores" VALUES(8,'Gonçalves, Rafael');
INSERT INTO "autores" VALUES(9,'Santos, Lúcia');
INSERT INTO "autores" VALUES(10,'Ferreira, André');
INSERT INTO "autores" VALUES(11,'Almeida, Fernanda');
INSERT INTO "autores" VALUES(12,'Rocha, Tiago');
INSERT INTO "autores" VALUES(13,'Martins, Júlia');
INSERT INTO "autores" VALUES(14,'Nakamura, Kenji');
INSERT INTO "autores" VALUES(15,'Barbosa, Rita');
INSERT INTO "autores" VALUES(16,'Teixeira, Bruno');
INSERT INTO "autores" VALUES(17,'Ribeiro, Marcos');
INSERT INTO "autores" VALUES(18,'Dias, Helena');
INSERT INTO "autores" VALUES(19,'Silva, Ana Maria');
INSERT INTO "autores" VALUES(20,'Souza, Bruno');
PRAGMA writable_schema=ON;
CREATE TABLE colecoes (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE,
    cor   TEXT NOT NULL DEFAULT '#d7c4f0'
);
INSERT INTO "colecoes" VALUES(1,'Revisão sistemática','#9ed8b4');
INSERT INTO "colecoes" VALUES(2,'Viabilidade','#b8d8f0');
INSERT INTO "colecoes" VALUES(3,'Revisão','#d7c4f0');
CREATE TABLE configuracoes (
    chave  TEXT PRIMARY KEY,
    valor  TEXT NOT NULL
);
INSERT INTO "configuracoes" VALUES('premissas_orcamento','{"tarifa_kwh": 0.85, "tarifa_agua_m3": 12.0, "agua_l_dia": 16.0, "insumos_mensal": 250.0, "manutencao_pct_capex_ano": 3.0, "mao_de_obra_mensal": 0.0}');
CREATE TABLE marcos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo         TEXT NOT NULL,
    descricao      TEXT,
    data_prevista  TEXT,
    progresso      INTEGER NOT NULL DEFAULT 0 CHECK (progresso BETWEEN 0 AND 100),
    cor            TEXT NOT NULL DEFAULT '#9ed8b4',
    criado_em      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "marcos" VALUES(1,'Início da bolsa','Plano de trabalho aprovado e ambiente pronto','2027-02-01',0,'#9ed8b4','2026-12-04 00:29:59');
INSERT INTO "marcos" VALUES(2,'Biblioteca organizada','Todas as referências cadastradas, com PDFs e etiquetas','2027-03-31',0,'#b8d8f0','2026-12-04 00:29:59');
INSERT INTO "marcos" VALUES(3,'Relatório parcial','Entrega do relatório parcial da IC','2027-07-31',0,'#f6e3a1','2026-12-04 00:29:59');
INSERT INTO "marcos" VALUES(4,'Orçamento de viabilidade','Cotações reais, cenários e sensibilidade','2027-09-30',0,'#f8cfa9','2026-12-04 00:29:59');
INSERT INTO "marcos" VALUES(5,'Relatório final','Entrega do relatório final da IC','2027-12-15',0,'#d7c4f0','2026-12-04 00:29:59');
INSERT INTO "marcos" VALUES(6,'Marco criado na versão antiga',NULL,NULL,0,'#9ed8b4','2026-12-04 00:29:59');
CREATE TABLE nichos (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE,
    cor   TEXT NOT NULL DEFAULT '#9ed8b4'
);
INSERT INTO "nichos" VALUES(1,'Condições ambientais','#9ed8b4');
INSERT INTO "nichos" VALUES(2,'Automação e controle','#b8d8f0');
INSERT INTO "nichos" VALUES(3,'Iluminação','#d7c4f0');
INSERT INTO "nichos" VALUES(4,'Estrutura e instalação','#f6e3a1');
INSERT INTO "nichos" VALUES(5,'Custos e viabilidade','#f5c2c7');
INSERT INTO "nichos" VALUES(6,'Marco regulatório','#a8e0d8');
INSERT INTO "nichos" VALUES(7,'Substrato e nutrição','#f8cfa9');
INSERT INTO "nichos" VALUES(8,'Cultivo','#c9e4a6');
CREATE TABLE notas (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    obra_id    INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    texto      TEXT NOT NULL,
    criado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "notas" VALUES(1,13,'Nota guardada antes da migração','2026-12-04 00:29:59');
CREATE TABLE obras (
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
    criado_em        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "obras" VALUES(1,'doi:10.0000/exemplo.001','[EXEMPLO] Efeito da temperatura e da umidade no crescimento vegetativo em ambiente controlado',2021,NULL,'10.0000/exemplo.001',NULL,'Revista Fictícia de Agronomia',NULL,'Registro sintético para demonstração. Avalia faixas de temperatura e umidade relativa nas fases vegetativa e de floração.','artigo','experimental','Brasil',NULL,1,'lido',1,5,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(2,'doi:10.0000/exemplo.002','[EXEMPLO] Revisão sobre condições ambientais para cultivo indoor',2020,NULL,'10.0000/exemplo.002',NULL,'Revista Fictícia de Revisões',NULL,'Registro sintético. Revisão de faixas recomendadas de temperatura, umidade e fotoperíodo.','artigo','revisao','Canadá',NULL,1,'lido',0,4,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(3,'doi:10.0000/exemplo.003','[EXEMPLO] Controle de umidade relativa em salas de cultivo',2022,NULL,'10.0000/exemplo.003',NULL,'Anais Fictícios de Engenharia Agrícola',NULL,'Registro sintético. Compara estratégias de desumidificação.','anais','experimental','Brasil',NULL,2,'lendo',0,0,3,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(4,'doi:10.0000/exemplo.004','[EXEMPLO] Intensidade luminosa e fotoperíodo em LED de espectro amplo',2023,NULL,'10.0000/exemplo.004',NULL,'Revista Fictícia de Fotobiologia',NULL,'Registro sintético. Relação entre PPFD, fotoperíodo e produtividade.','artigo','experimental','Alemanha',NULL,3,'lido',1,4,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(5,'doi:10.0000/exemplo.005','[EXEMPLO] Déficit de pressão de vapor como variável de controle',2021,NULL,'10.0000/exemplo.005',NULL,'Revista Fictícia de Climatização',NULL,'Registro sintético. Propõe faixas de VPD por fase.','artigo','modelagem','Estados Unidos',NULL,1,'lendo',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(6,'doi:10.0000/exemplo.006','[EXEMPLO] Cultivo em estufa no clima tropical brasileiro',2019,NULL,'10.0000/exemplo.006',NULL,'Revista Fictícia de Horticultura Tropical',NULL,'Registro sintético. Desafios térmicos em estufas no interior paulista.','artigo','experimental','Brasil',NULL,4,'a ler',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(7,'doi:10.0000/exemplo.007','[EXEMPLO] Custos operacionais de ambientes controlados para pesquisa',2024,NULL,'10.0000/exemplo.007',NULL,'Revista Fictícia de Economia Agrícola',NULL,'Registro sintético. Participação da energia no custo de operação.','artigo','estudo de caso','Brasil',NULL,5,'a ler',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(8,'doi:10.0000/exemplo.008','[EXEMPLO] Automação de baixo custo com microcontroladores para estufas',2023,NULL,'10.0000/exemplo.008',NULL,'Revista Fictícia de Automação',NULL,'Registro sintético. Controle on-off com histerese usando ESP32.','artigo','experimental','Brasil',NULL,2,'lido',0,3,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(9,'doi:10.0000/exemplo.009','[EXEMPLO] Enriquecimento de CO2 na fase de floração',2022,NULL,'10.0000/exemplo.009',NULL,'Revista Fictícia de Fisiologia Vegetal',NULL,'Registro sintético. Efeito do CO2 na produtividade.','artigo','experimental','Japão',NULL,1,'a ler',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(10,'tit:exemplo marco regulatorio para pesquisa com a especie no brasil|2024','[EXEMPLO] Marco regulatório para pesquisa com a espécie no Brasil',2024,NULL,NULL,NULL,'Cadernos Fictícios de Direito',NULL,'Registro sintético. Panorama de autorizações para pesquisa acadêmica.','artigo','revisao','Brasil',NULL,6,'a ler',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(11,'tit:exemplo substratos e nutricao em vasos|s/a','[EXEMPLO] Substratos e nutrição em vasos',NULL,NULL,NULL,NULL,'Boletim Fictício Técnico',NULL,'Registro sintético sem ano, para testar dados incompletos.','relatorio','revisao','Brasil',NULL,7,'a ler',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(12,'tit:exemplo simulacao termica de salas de cultivo com controle pid|2025','[EXEMPLO] Simulação térmica de salas de cultivo com controle PID',2025,NULL,NULL,NULL,'Anais Fictícios do Congresso de Controle e Automação',NULL,NULL,'anais',NULL,NULL,NULL,NULL,'a ler',0,0,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
INSERT INTO "obras" VALUES(13,'doi:10.1234/migracao.1','Efeito do fotoperíodo em cannabis',2021,NULL,'10.1234/migracao.1',NULL,'Revista de Cultivo',NULL,NULL,NULL,NULL,NULL,NULL,8,'lido',1,4,NULL,'2026-12-04 00:29:59','2026-12-04 00:29:59');
CREATE TABLE obras_autores (
    obra_id   INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    autor_id  INTEGER NOT NULL REFERENCES autores(id) ON DELETE CASCADE,
    ordem     INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (obra_id, autor_id)
);
INSERT INTO "obras_autores" VALUES(1,1,1);
INSERT INTO "obras_autores" VALUES(1,2,2);
INSERT INTO "obras_autores" VALUES(2,3,1);
INSERT INTO "obras_autores" VALUES(2,4,2);
INSERT INTO "obras_autores" VALUES(3,5,1);
INSERT INTO "obras_autores" VALUES(4,6,1);
INSERT INTO "obras_autores" VALUES(4,7,2);
INSERT INTO "obras_autores" VALUES(5,8,1);
INSERT INTO "obras_autores" VALUES(6,9,1);
INSERT INTO "obras_autores" VALUES(6,10,2);
INSERT INTO "obras_autores" VALUES(7,11,1);
INSERT INTO "obras_autores" VALUES(8,12,1);
INSERT INTO "obras_autores" VALUES(8,13,2);
INSERT INTO "obras_autores" VALUES(9,14,1);
INSERT INTO "obras_autores" VALUES(10,15,1);
INSERT INTO "obras_autores" VALUES(11,16,1);
INSERT INTO "obras_autores" VALUES(12,17,1);
INSERT INTO "obras_autores" VALUES(12,18,2);
INSERT INTO "obras_autores" VALUES(13,19,1);
INSERT INTO "obras_autores" VALUES(13,20,2);
CREATE TABLE obras_colecoes (
    obra_id     INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    colecao_id  INTEGER NOT NULL REFERENCES colecoes(id) ON DELETE CASCADE,
    PRIMARY KEY (obra_id, colecao_id)
);
INSERT INTO "obras_colecoes" VALUES(1,1);
INSERT INTO "obras_colecoes" VALUES(2,1);
INSERT INTO "obras_colecoes" VALUES(3,1);
INSERT INTO "obras_colecoes" VALUES(4,1);
INSERT INTO "obras_colecoes" VALUES(5,1);
INSERT INTO "obras_colecoes" VALUES(6,2);
INSERT INTO "obras_colecoes" VALUES(7,2);
INSERT INTO "obras_colecoes" VALUES(8,2);
INSERT INTO "obras_colecoes" VALUES(9,1);
INSERT INTO "obras_colecoes" VALUES(10,2);
INSERT INTO "obras_colecoes" VALUES(13,3);
CREATE TABLE obras_tags (
    obra_id  INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
    tag_id   INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (obra_id, tag_id)
);
INSERT INTO "obras_tags" VALUES(1,1);
INSERT INTO "obras_tags" VALUES(1,2);
INSERT INTO "obras_tags" VALUES(1,3);
INSERT INTO "obras_tags" VALUES(2,1);
INSERT INTO "obras_tags" VALUES(2,2);
INSERT INTO "obras_tags" VALUES(2,4);
INSERT INTO "obras_tags" VALUES(2,5);
INSERT INTO "obras_tags" VALUES(3,2);
INSERT INTO "obras_tags" VALUES(3,6);
INSERT INTO "obras_tags" VALUES(4,7);
INSERT INTO "obras_tags" VALUES(4,4);
INSERT INTO "obras_tags" VALUES(4,8);
INSERT INTO "obras_tags" VALUES(5,9);
INSERT INTO "obras_tags" VALUES(5,6);
INSERT INTO "obras_tags" VALUES(6,10);
INSERT INTO "obras_tags" VALUES(6,1);
INSERT INTO "obras_tags" VALUES(6,11);
INSERT INTO "obras_tags" VALUES(7,12);
INSERT INTO "obras_tags" VALUES(7,13);
INSERT INTO "obras_tags" VALUES(8,14);
INSERT INTO "obras_tags" VALUES(8,6);
INSERT INTO "obras_tags" VALUES(8,15);
INSERT INTO "obras_tags" VALUES(9,16);
INSERT INTO "obras_tags" VALUES(9,17);
INSERT INTO "obras_tags" VALUES(10,18);
INSERT INTO "obras_tags" VALUES(10,5);
INSERT INTO "obras_tags" VALUES(11,19);
INSERT INTO "obras_tags" VALUES(11,20);
INSERT INTO "obras_tags" VALUES(2,3);
INSERT INTO "obras_tags" VALUES(12,21);
INSERT INTO "obras_tags" VALUES(12,22);
INSERT INTO "obras_tags" VALUES(12,9);
INSERT INTO "obras_tags" VALUES(13,23);
CREATE TABLE orcamento_cenarios (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    nome            TEXT NOT NULL UNIQUE,
    descricao       TEXT,
    fator_precos    REAL NOT NULL DEFAULT 1,
    fator_energia   REAL NOT NULL DEFAULT 1,
    tarifa_kwh      REAL,                -- vazio = usa a premissa base
    tarifa_agua_m3  REAL,
    ordem           INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "orcamento_cenarios" VALUES(1,'Conservador','Preços altos e bandeira tarifária vermelha',1.15,1.1,1.05,NULL,0);
INSERT INTO "orcamento_cenarios" VALUES(2,'Base','Premissas de referência',1.0,1.0,NULL,NULL,1);
INSERT INTO "orcamento_cenarios" VALUES(3,'Otimista','Descontos, tarifa verde e equipamentos eficientes',0.9,0.9,0.75,NULL,2);
CREATE TABLE orcamento_itens (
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
INSERT INTO "orcamento_itens" VALUES(1,'Painel LED espectro amplo 400 W','iluminacao',4.0,'un',1800.0,'2026-12-02','Ilustrativo - substituir por cotação real',8.0,400.0,15.0,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(2,'Ar-condicionado split inverter 12.000 BTU (quente/frio)','climatizacao',1.0,'un',3200.0,'2026-12-02','Ilustrativo - substituir por cotação real',10.0,1100.0,10.0,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(3,'Instalação do ar-condicionado','mao_de_obra',1.0,'serviço',600.0,'2026-12-02','Ilustrativo - substituir por cotação real',10.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(4,'Desumidificador 48 L/dia','climatizacao',1.0,'un',2500.0,'2026-12-02','Ilustrativo - substituir por cotação real',7.0,600.0,6.0,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(5,'Exaustor em linha 150 mm','climatizacao',1.0,'un',450.0,'2026-12-02','Ilustrativo - substituir por cotação real',6.0,60.0,24.0,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(6,'Ventilador de circulação','climatizacao',2.0,'un',150.0,'2026-12-02','Ilustrativo - substituir por cotação real',4.0,40.0,24.0,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(7,'Isolamento térmico EPS 50 mm','estrutura',40.0,'m²',45.0,'2026-12-02','Ilustrativo - substituir por cotação real',15.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(8,'Bancada metálica','estrutura',2.0,'un',700.0,'2026-12-02','Ilustrativo - substituir por cotação real',15.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(9,'Adequação elétrica (quadro e circuitos)','mao_de_obra',1.0,'serviço',1500.0,'2026-12-02','Ilustrativo - substituir por cotação real',15.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(10,'Reservatório 200 L','irrigacao',1.0,'un',350.0,'2026-12-02','Ilustrativo - substituir por cotação real',10.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(11,'Kit gotejamento com bomba','irrigacao',1.0,'kit',600.0,'2026-12-02','Ilustrativo - substituir por cotação real',5.0,10.0,1.0,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(12,'Sensor de temperatura e umidade (SHT31)','sensores_automacao',3.0,'un',60.0,'2026-12-02','Ilustrativo - substituir por cotação real',3.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(13,'Placa ESP32','sensores_automacao',2.0,'un',55.0,'2026-12-02','Ilustrativo - substituir por cotação real',4.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(14,'Módulo de relés 4 canais','sensores_automacao',1.0,'un',40.0,'2026-12-02','Ilustrativo - substituir por cotação real',4.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(15,'Termo-higrômetro de referência (calibração)','sensores_automacao',1.0,'un',250.0,'2026-12-02','Ilustrativo - substituir por cotação real',5.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
INSERT INTO "orcamento_itens" VALUES(16,'Vasos de tecido 20 L','insumos',12.0,'un',25.0,'2026-12-02','Ilustrativo - substituir por cotação real',2.0,NULL,NULL,NULL,'2026-12-04 00:29:59');
CREATE TABLE tags (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    nome  TEXT NOT NULL UNIQUE,
    cor   TEXT NOT NULL DEFAULT '#b8d8f0'
);
INSERT INTO "tags" VALUES(1,'temperatura','#9ed8b4');
INSERT INTO "tags" VALUES(2,'umidade','#b8d8f0');
INSERT INTO "tags" VALUES(3,'indoor','#d7c4f0');
INSERT INTO "tags" VALUES(4,'fotoperíodo','#f6e3a1');
INSERT INTO "tags" VALUES(5,'revisão','#f5c2c7');
INSERT INTO "tags" VALUES(6,'controle','#a8e0d8');
INSERT INTO "tags" VALUES(7,'led','#f8cfa9');
INSERT INTO "tags" VALUES(8,'ppfd','#c9e4a6');
INSERT INTO "tags" VALUES(9,'vpd','#9ed8b4');
INSERT INTO "tags" VALUES(10,'estufa','#b8d8f0');
INSERT INTO "tags" VALUES(11,'clima tropical','#d7c4f0');
INSERT INTO "tags" VALUES(12,'custos','#f6e3a1');
INSERT INTO "tags" VALUES(13,'energia','#f5c2c7');
INSERT INTO "tags" VALUES(14,'esp32','#a8e0d8');
INSERT INTO "tags" VALUES(15,'sensores','#f8cfa9');
INSERT INTO "tags" VALUES(16,'co2','#c9e4a6');
INSERT INTO "tags" VALUES(17,'floração','#9ed8b4');
INSERT INTO "tags" VALUES(18,'legislação','#b8d8f0');
INSERT INTO "tags" VALUES(19,'substrato','#d7c4f0');
INSERT INTO "tags" VALUES(20,'nutrição','#f6e3a1');
INSERT INTO "tags" VALUES(21,'pid','#f5c2c7');
INSERT INTO "tags" VALUES(22,'simulacao','#a8e0d8');
INSERT INTO "tags" VALUES(23,'luz','#f8cfa9');
CREATE INDEX idx_obras_ano ON obras(ano);
CREATE INDEX idx_obras_nicho ON obras(nicho_id);
CREATE INDEX idx_arquivos_obra ON arquivos(obra_id);
CREATE INDEX idx_arquivos_sha ON arquivos(sha256);
CREATE INDEX idx_anotacoes_arquivo ON anotacoes(arquivo_id);
PRAGMA writable_schema=OFF;
DELETE FROM "sqlite_sequence";
INSERT INTO "sqlite_sequence" VALUES('orcamento_cenarios',3);
INSERT INTO "sqlite_sequence" VALUES('marcos',6);
INSERT INTO "sqlite_sequence" VALUES('nichos',8);
INSERT INTO "sqlite_sequence" VALUES('obras',13);
INSERT INTO "sqlite_sequence" VALUES('autores',20);
INSERT INTO "sqlite_sequence" VALUES('tags',23);
INSERT INTO "sqlite_sequence" VALUES('colecoes',3);
INSERT INTO "sqlite_sequence" VALUES('orcamento_itens',16);
INSERT INTO "sqlite_sequence" VALUES('notas',1);
COMMIT;
