BEGIN TRANSACTION;
PRAGMA user_version=6;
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
CREATE TABLE cache_web (
    chave      TEXT PRIMARY KEY,
    resposta   TEXT NOT NULL,
    criado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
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
CREATE TABLE diario_fotos (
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
CREATE TABLE diario_plantas (
    registro_id  INTEGER NOT NULL REFERENCES diario_registros(id) ON DELETE CASCADE,
    objeto_id    TEXT NOT NULL,
    rotulo       TEXT,             -- nome da planta na época (o vaso pode sair da planta depois)
    PRIMARY KEY (registro_id, objeto_id)
);
CREATE TABLE diario_registros (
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
INSERT INTO "diario_registros" VALUES(1,2,'2026-06-01','rega',NULL,'Rega antes da migração',NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
CREATE TABLE espaco_eventos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    espaco_id  INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    data       TEXT NOT NULL,
    tipo       TEXT NOT NULL,      -- criado | fase | fora_meta | na_meta | csv | sensor
    titulo     TEXT NOT NULL,
    texto      TEXT,
    criado_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "espaco_eventos" VALUES(1,1,'2026-12-03T21:30','criado','Espaço criado (Floração)',NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_eventos" VALUES(2,2,'2026-12-03T21:30','criado','Espaço criado (Floração)',NULL,'2026-12-04 00:30:02');
CREATE TABLE espaco_medicoes (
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
INSERT INTO "espaco_medicoes" VALUES(1,1,'temperatura',24.5,'2026-11-20T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(2,1,'umidade',57.0,'2026-11-20T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(3,1,'temperatura',25.1,'2026-11-20T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(4,1,'umidade',57.0,'2026-11-20T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(5,1,'temperatura',25.6,'2026-11-21T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(6,1,'umidade',56.0,'2026-11-21T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(7,1,'temperatura',25.9,'2026-11-21T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(8,1,'umidade',55.0,'2026-11-21T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(9,1,'temperatura',25.9,'2026-11-22T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(10,1,'umidade',53.0,'2026-11-22T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(11,1,'temperatura',25.7,'2026-11-22T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(12,1,'umidade',52.0,'2026-11-22T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(13,1,'temperatura',25.2,'2026-11-23T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(14,1,'umidade',50.0,'2026-11-23T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(15,1,'temperatura',24.6,'2026-11-23T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(16,1,'umidade',49.0,'2026-11-23T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(17,1,'temperatura',24.0,'2026-11-24T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(18,1,'umidade',48.0,'2026-11-24T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(19,1,'temperatura',23.5,'2026-11-24T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(20,1,'umidade',47.0,'2026-11-24T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(21,1,'temperatura',23.2,'2026-11-25T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(22,1,'umidade',47.0,'2026-11-25T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(23,1,'temperatura',23.1,'2026-11-25T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(24,1,'umidade',47.0,'2026-11-25T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(25,1,'temperatura',23.3,'2026-11-26T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(26,1,'umidade',48.0,'2026-11-26T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(27,1,'temperatura',23.7,'2026-11-26T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(28,1,'umidade',50.0,'2026-11-26T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(29,1,'temperatura',24.2,'2026-11-27T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(30,1,'umidade',51.0,'2026-11-27T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(31,1,'temperatura',24.8,'2026-11-27T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(32,1,'umidade',53.0,'2026-11-27T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(33,1,'temperatura',25.4,'2026-11-28T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(34,1,'umidade',54.0,'2026-11-28T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(35,1,'temperatura',25.8,'2026-11-28T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(36,1,'umidade',55.0,'2026-11-28T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(37,1,'temperatura',25.9,'2026-11-29T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(38,1,'umidade',56.0,'2026-11-29T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(39,1,'temperatura',25.8,'2026-11-29T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(40,1,'umidade',57.0,'2026-11-29T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(41,1,'temperatura',25.4,'2026-11-30T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(42,1,'umidade',57.0,'2026-11-30T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(43,1,'temperatura',24.9,'2026-11-30T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(44,1,'umidade',56.0,'2026-11-30T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(45,1,'temperatura',24.3,'2026-12-01T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(46,1,'umidade',55.0,'2026-12-01T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(47,1,'temperatura',23.7,'2026-12-01T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(48,1,'umidade',54.0,'2026-12-01T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(49,1,'temperatura',23.3,'2026-12-02T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(50,1,'umidade',53.0,'2026-12-02T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(51,1,'temperatura',23.1,'2026-12-02T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(52,1,'umidade',51.0,'2026-12-02T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(53,1,'temperatura',23.2,'2026-12-03T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(54,1,'umidade',49.0,'2026-12-03T09:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(55,1,'temperatura',23.5,'2026-12-03T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(56,1,'umidade',48.0,'2026-12-03T21:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(57,1,'ph',6.1,'2026-11-21T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(58,1,'ec',1.6,'2026-11-21T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(59,1,'temp_solucao',20.5,'2026-11-21T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(60,1,'ph',6.23,'2026-11-24T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(61,1,'ec',1.72,'2026-11-24T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(62,1,'temp_solucao',20.8,'2026-11-24T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(63,1,'ph',6.24,'2026-11-27T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(64,1,'ec',1.84,'2026-11-27T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(65,1,'temp_solucao',21.1,'2026-11-27T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(66,1,'ph',6.12,'2026-11-30T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(67,1,'ec',1.96,'2026-11-30T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(68,1,'temp_solucao',21.4,'2026-11-30T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(69,1,'ph',5.99,'2026-12-03T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(70,1,'ec',2.08,'2026-12-03T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(71,1,'temp_solucao',21.7,'2026-12-03T21:00','Medido no reservatório','manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(72,2,'temperatura',24.5,'2026-06-01T10:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "espaco_medicoes" VALUES(73,2,'umidade',60.0,'2026-06-01T10:00',NULL,'manual',NULL,NULL,'2026-12-04 00:30:02');
CREATE TABLE espaco_metas (
    espaco_id  INTEGER NOT NULL REFERENCES espacos(id) ON DELETE CASCADE,
    fase       TEXT NOT NULL,
    metrica    TEXT NOT NULL,
    minimo     REAL,
    maximo     REAL,
    PRIMARY KEY (espaco_id, fase, metrica)
);
CREATE TABLE espaco_objetos (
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
INSERT INTO "espaco_objetos" VALUES('f177c7289a174c00b0de2373fe4a60dc',1,'estufa_120',NULL,0.75,0.8,0.0,1.2,1.2,2.0,0.0,'{}',NULL,NULL,NULL,NULL,NULL,0);
INSERT INTO "espaco_objetos" VALUES('3fb28cdfb30d4236830170bbd3dbead0',1,'vaso_20',NULL,0.45,0.5,0.0,0.32,0.32,0.28,0.0,'{}',NULL,'P01','Variedade A (pesquisa)','2026-08-30',NULL,1);
INSERT INTO "espaco_objetos" VALUES('a18d14ed20e04880ab2abddc8a63b15a',1,'vaso_20',NULL,1.05,0.5,0.0,0.32,0.32,0.28,0.0,'{}',NULL,'P02','Variedade A (pesquisa)','2026-08-30',NULL,2);
INSERT INTO "espaco_objetos" VALUES('7088fe9825024d74b97dcfcfed418079',1,'vaso_20',NULL,0.45,1.1,0.0,0.32,0.32,0.28,0.0,'{}',NULL,'P03','Variedade B (pesquisa)','2026-08-30',NULL,3);
INSERT INTO "espaco_objetos" VALUES('16cff8d2320142ea98086fb527755dc3',1,'vaso_20',NULL,1.05,1.1,0.0,0.32,0.32,0.28,0.0,'{}',NULL,'P04','Variedade B (pesquisa)','2026-08-30',NULL,4);
INSERT INTO "espaco_objetos" VALUES('40795bef724c4560bc37dd74decca6c7',1,'led_650',NULL,0.75,0.8,0.0,1.1,1.1,0.06,1.8,'{}',NULL,NULL,NULL,NULL,NULL,5);
INSERT INTO "espaco_objetos" VALUES('affc5407d7ad464e9e56eca43ab0e748',1,'exaustor_150',NULL,1.2,0.3,0.0,0.35,0.2,0.2,2.2,'{}',NULL,NULL,NULL,NULL,NULL,6);
INSERT INTO "espaco_objetos" VALUES('5013e58f5eac4b61a940ae8161a4a217',1,'filtro_carvao',NULL,0.35,0.3,90.0,0.25,0.25,0.5,1.95,'{}',NULL,NULL,NULL,NULL,NULL,7);
INSERT INTO "espaco_objetos" VALUES('9c026c1613cd4013a1bf55d6015a5227',1,'ventilador',NULL,0.25,1.4,45.0,0.25,0.15,0.3,1.0,'{}',NULL,NULL,NULL,NULL,NULL,8);
INSERT INTO "espaco_objetos" VALUES('26049985a18f45e989b53bdd674dae24',1,'ar_split',NULL,1.9,0.1,0.0,0.8,0.2,0.3,1.9,'{}',NULL,NULL,NULL,NULL,NULL,9);
INSERT INTO "espaco_objetos" VALUES('e14fc46eb15c40f5a483760696efecf1',1,'desumidificador',NULL,2.7,1.2,0.0,0.35,0.25,0.55,0.0,'{}',NULL,NULL,NULL,NULL,NULL,10);
INSERT INTO "espaco_objetos" VALUES('81384290b0494c1aa59b8b01817b5dcf',1,'termohigrometro',NULL,1.6,0.02,0.0,0.1,0.03,0.1,1.2,'{}',NULL,NULL,NULL,NULL,NULL,11);
INSERT INTO "espaco_objetos" VALUES('08fe585f38094101bbcfe44392bf6c7f',1,'reservatorio_50',NULL,2.65,0.4,0.0,0.45,0.35,0.4,0.0,'{}',NULL,NULL,NULL,NULL,NULL,12);
INSERT INTO "espaco_objetos" VALUES('b217616cdb2e4aa6a50cd7d3449ab751',1,'bomba',NULL,2.45,0.7,0.0,0.12,0.1,0.1,0.0,'{}',NULL,NULL,NULL,NULL,NULL,13);
INSERT INTO "espaco_objetos" VALUES('d5a73cb4e10e41c38fec0de8fd6f3d16',1,'fertilizantes',NULL,2.3,2.3,0.0,0.3,0.2,0.25,0.0,'{}',NULL,NULL,NULL,NULL,NULL,14);
INSERT INTO "espaco_objetos" VALUES('4f849a2042a64841bc340df17d468f70',1,'substrato',NULL,1.75,2.3,0.0,0.5,0.35,0.15,0.0,'{}',NULL,NULL,NULL,NULL,NULL,15);
INSERT INTO "espaco_objetos" VALUES('28b3b5e140b04aa09edd4352f545ae25',1,'medidor_ph_ec',NULL,2.55,1.9,0.0,0.05,0.03,0.18,0.0,'{}',NULL,NULL,NULL,NULL,NULL,16);
INSERT INTO "espaco_objetos" VALUES('b13782a15b1b4d36b4c079445b26cd84',1,'porta_digital',NULL,2.45,2.5,0.0,0.9,0.06,2.1,0.0,'{}',NULL,NULL,NULL,NULL,NULL,17);
INSERT INTO "espaco_objetos" VALUES('671b7287822a4f66a25e040876a3afbb',1,'camera',NULL,0.08,2.42,135.0,0.12,0.12,0.12,2.2,'{}',NULL,NULL,NULL,NULL,NULL,18);
INSERT INTO "espaco_objetos" VALUES('c4d34b33be9a4f13b7ab83bc8a5df7ab',1,'extintor',NULL,2.85,2.3,0.0,0.2,0.2,0.6,0.0,'{}',NULL,NULL,NULL,NULL,NULL,19);
INSERT INTO "espaco_objetos" VALUES('v1',2,'vaso_20',NULL,0.3,0.3,0.0,0.3,0.3,0.3,0.0,'{}',NULL,'A1','Antiga','2026-05-01',NULL,0);
INSERT INTO "espaco_objetos" VALUES('v2',2,'vaso_20',NULL,0.7,0.3,0.0,0.3,0.3,0.3,0.0,'{}',NULL,NULL,NULL,NULL,NULL,1);
CREATE TABLE espacos (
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
INSERT INTO "espacos" VALUES(1,'[EXEMPLO] Sala de floração','Estufa 120×120 com 4 plantas, LED de 650 W, exaustão com filtro e climatização.',3.0,2.5,2.6,'floracao',NULL,'2026-10-04',25.0,60.0,420.0,15.0,1,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "espacos" VALUES(2,'Estufa antiga',NULL,1.2,1.2,2.0,'floracao',NULL,NULL,25.0,60.0,420.0,15.0,0,'2026-12-04 00:30:02','2026-12-04 00:30:02');
CREATE TABLE ia_trabalhos (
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
CREATE TABLE lixeira (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo         TEXT NOT NULL,
    titulo       TEXT NOT NULL,
    detalhe      TEXT,
    dados        BLOB NOT NULL,             -- JSON comprimido: linhas e ligações para restaurar
    arquivos     TEXT NOT NULL DEFAULT '[]',-- PDFs e fotos que não podem ser apagados do disco ainda
    excluido_em  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE marcos (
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
INSERT INTO "marcos" VALUES(1,'Início da bolsa','Plano de trabalho aprovado e ambiente pronto',NULL,'2027-02-01',0,'#9ed8b4','manual','2026-12-04 00:30:02');
INSERT INTO "marcos" VALUES(2,'Biblioteca organizada','Todas as referências cadastradas, com PDFs e etiquetas',NULL,'2027-03-31',0,'#b8d8f0','manual','2026-12-04 00:30:02');
INSERT INTO "marcos" VALUES(3,'Relatório parcial','Entrega do relatório parcial da IC',NULL,'2027-07-31',0,'#f6e3a1','manual','2026-12-04 00:30:02');
INSERT INTO "marcos" VALUES(4,'Orçamento de viabilidade','Cotações reais, cenários e sensibilidade',NULL,'2027-09-30',0,'#f8cfa9','manual','2026-12-04 00:30:02');
INSERT INTO "marcos" VALUES(5,'Relatório final','Entrega do relatório final da IC',NULL,'2027-12-15',0,'#d7c4f0','manual','2026-12-04 00:30:02');
INSERT INTO "marcos" VALUES(6,'Marco criado na versão antiga',NULL,NULL,NULL,0,'#9ed8b4','manual','2026-12-04 00:30:02');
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
INSERT INTO "notas" VALUES(1,13,'Nota guardada antes da migração','2026-12-04 00:30:02');
CREATE TABLE obra_analises (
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
INSERT INTO "obras" VALUES(1,'doi:10.0000/exemplo.001','[EXEMPLO] Efeito da temperatura e da umidade no crescimento vegetativo em ambiente controlado',2021,NULL,'10.0000/exemplo.001',NULL,'Revista Fictícia de Agronomia',NULL,'Registro sintético para demonstração. Avalia faixas de temperatura e umidade relativa nas fases vegetativa e de floração.','artigo','experimental','Brasil',NULL,1,'lido',1,5,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(2,'doi:10.0000/exemplo.002','[EXEMPLO] Revisão sobre condições ambientais para cultivo indoor',2020,NULL,'10.0000/exemplo.002',NULL,'Revista Fictícia de Revisões',NULL,'Registro sintético. Revisão de faixas recomendadas de temperatura, umidade e fotoperíodo.','artigo','revisao','Canadá',NULL,1,'lido',0,4,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(3,'doi:10.0000/exemplo.003','[EXEMPLO] Controle de umidade relativa em salas de cultivo',2022,NULL,'10.0000/exemplo.003',NULL,'Anais Fictícios de Engenharia Agrícola',NULL,'Registro sintético. Compara estratégias de desumidificação.','anais','experimental','Brasil',NULL,2,'lendo',0,0,3,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(4,'doi:10.0000/exemplo.004','[EXEMPLO] Intensidade luminosa e fotoperíodo em LED de espectro amplo',2023,NULL,'10.0000/exemplo.004',NULL,'Revista Fictícia de Fotobiologia',NULL,'Registro sintético. Relação entre PPFD, fotoperíodo e produtividade.','artigo','experimental','Alemanha',NULL,3,'lido',1,4,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(5,'doi:10.0000/exemplo.005','[EXEMPLO] Déficit de pressão de vapor como variável de controle',2021,NULL,'10.0000/exemplo.005',NULL,'Revista Fictícia de Climatização',NULL,'Registro sintético. Propõe faixas de VPD por fase.','artigo','modelagem','Estados Unidos',NULL,1,'lendo',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(6,'doi:10.0000/exemplo.006','[EXEMPLO] Cultivo em estufa no clima tropical brasileiro',2019,NULL,'10.0000/exemplo.006',NULL,'Revista Fictícia de Horticultura Tropical',NULL,'Registro sintético. Desafios térmicos em estufas no interior paulista.','artigo','experimental','Brasil',NULL,4,'a ler',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(7,'doi:10.0000/exemplo.007','[EXEMPLO] Custos operacionais de ambientes controlados para pesquisa',2024,NULL,'10.0000/exemplo.007',NULL,'Revista Fictícia de Economia Agrícola',NULL,'Registro sintético. Participação da energia no custo de operação.','artigo','estudo de caso','Brasil',NULL,5,'a ler',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(8,'doi:10.0000/exemplo.008','[EXEMPLO] Automação de baixo custo com microcontroladores para estufas',2023,NULL,'10.0000/exemplo.008',NULL,'Revista Fictícia de Automação',NULL,'Registro sintético. Controle on-off com histerese usando ESP32.','artigo','experimental','Brasil',NULL,2,'lido',0,3,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(9,'doi:10.0000/exemplo.009','[EXEMPLO] Enriquecimento de CO2 na fase de floração',2022,NULL,'10.0000/exemplo.009',NULL,'Revista Fictícia de Fisiologia Vegetal',NULL,'Registro sintético. Efeito do CO2 na produtividade.','artigo','experimental','Japão',NULL,1,'a ler',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(10,'tit:exemplo marco regulatorio para pesquisa com a especie no brasil|2024','[EXEMPLO] Marco regulatório para pesquisa com a espécie no Brasil',2024,NULL,NULL,NULL,'Cadernos Fictícios de Direito',NULL,'Registro sintético. Panorama de autorizações para pesquisa acadêmica.','artigo','revisao','Brasil',NULL,6,'a ler',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(11,'tit:exemplo substratos e nutricao em vasos|s/a','[EXEMPLO] Substratos e nutrição em vasos',NULL,NULL,NULL,NULL,'Boletim Fictício Técnico',NULL,'Registro sintético sem ano, para testar dados incompletos.','relatorio','revisao','Brasil',NULL,7,'a ler',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(12,'tit:exemplo simulacao termica de salas de cultivo com controle pid|2025','[EXEMPLO] Simulação térmica de salas de cultivo com controle PID',2025,NULL,NULL,NULL,'Anais Fictícios do Congresso de Controle e Automação',NULL,NULL,'anais',NULL,NULL,NULL,NULL,'a ler',0,0,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
INSERT INTO "obras" VALUES(13,'doi:10.1234/migracao.1','Efeito do fotoperíodo em cannabis',2021,NULL,'10.1234/migracao.1',NULL,'Revista de Cultivo',NULL,NULL,NULL,NULL,NULL,NULL,8,'lido',1,4,NULL,'2026-12-04 00:30:02','2026-12-04 00:30:02');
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
    tarifa_kwh      REAL,                -- legado (até a 0.2): tarifa fixa; a 0.3 converte em ajuste %
    tarifa_agua_m3  REAL,
    ajuste_tarifa_kwh   REAL NOT NULL DEFAULT 0,   -- % sobre a tarifa base (ex.: +25 ou -12)
    ajuste_tarifa_agua  REAL NOT NULL DEFAULT 0,
    ordem           INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "orcamento_cenarios" VALUES(1,'Conservador','Preços altos e bandeira tarifária vermelha',1.15,1.1,NULL,NULL,25.0,0.0,0);
INSERT INTO "orcamento_cenarios" VALUES(2,'Base','Premissas de referência',1.0,1.0,NULL,NULL,0.0,0.0,1);
INSERT INTO "orcamento_cenarios" VALUES(3,'Otimista','Descontos, tarifa verde e equipamentos eficientes',0.9,0.9,NULL,NULL,-12.0,0.0,2);
CREATE TABLE orcamento_compras (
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
INSERT INTO "orcamento_itens" VALUES(1,'Painel LED espectro amplo 400 W','iluminacao',4.0,'un',1800.0,'2026-12-02','Ilustrativo - substituir por cotação real',8.0,400.0,15.0,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(2,'Ar-condicionado split inverter 12.000 BTU (quente/frio)','climatizacao',1.0,'un',3200.0,'2026-12-02','Ilustrativo - substituir por cotação real',10.0,1100.0,10.0,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(3,'Instalação do ar-condicionado','mao_de_obra',1.0,'serviço',600.0,'2026-12-02','Ilustrativo - substituir por cotação real',10.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(4,'Desumidificador 48 L/dia','climatizacao',1.0,'un',2500.0,'2026-12-02','Ilustrativo - substituir por cotação real',7.0,600.0,6.0,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(5,'Exaustor em linha 150 mm','climatizacao',1.0,'un',450.0,'2026-12-02','Ilustrativo - substituir por cotação real',6.0,60.0,24.0,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(6,'Ventilador de circulação','climatizacao',2.0,'un',150.0,'2026-12-02','Ilustrativo - substituir por cotação real',4.0,40.0,24.0,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(7,'Isolamento térmico EPS 50 mm','estrutura',40.0,'m²',45.0,'2026-12-02','Ilustrativo - substituir por cotação real',15.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(8,'Bancada metálica','estrutura',2.0,'un',700.0,'2026-12-02','Ilustrativo - substituir por cotação real',15.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(9,'Adequação elétrica (quadro e circuitos)','mao_de_obra',1.0,'serviço',1500.0,'2026-12-02','Ilustrativo - substituir por cotação real',15.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(10,'Reservatório 200 L','irrigacao',1.0,'un',350.0,'2026-12-02','Ilustrativo - substituir por cotação real',10.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(11,'Kit gotejamento com bomba','irrigacao',1.0,'kit',600.0,'2026-12-02','Ilustrativo - substituir por cotação real',5.0,10.0,1.0,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(12,'Sensor de temperatura e umidade (SHT31)','sensores_automacao',3.0,'un',60.0,'2026-12-02','Ilustrativo - substituir por cotação real',3.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(13,'Placa ESP32','sensores_automacao',2.0,'un',55.0,'2026-12-02','Ilustrativo - substituir por cotação real',4.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(14,'Módulo de relés 4 canais','sensores_automacao',1.0,'un',40.0,'2026-12-02','Ilustrativo - substituir por cotação real',4.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(15,'Termo-higrômetro de referência (calibração)','sensores_automacao',1.0,'un',250.0,'2026-12-02','Ilustrativo - substituir por cotação real',5.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
INSERT INTO "orcamento_itens" VALUES(16,'Vasos de tecido 20 L','insumos',12.0,'un',25.0,'2026-12-02','Ilustrativo - substituir por cotação real',2.0,NULL,NULL,NULL,'2026-12-04 00:30:02');
CREATE TABLE pdf_textos (
    sha256  TEXT NOT NULL,
    pagina  INTEGER NOT NULL,
    texto   TEXT NOT NULL,
    PRIMARY KEY (sha256, pagina)
);
CREATE TABLE sensores_canais (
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
CREATE TABLE sensores_placas (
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
CREATE TABLE tarefa_passos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    tarefa_id  INTEGER NOT NULL REFERENCES tarefas(id) ON DELETE CASCADE,
    titulo     TEXT NOT NULL,
    feito      INTEGER NOT NULL DEFAULT 0,
    ordem      INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tarefas (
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
INSERT INTO "tarefas" VALUES(1,'Tarefa antiga',NULL,'2026-12-20','media',0,NULL,NULL,1,NULL,NULL,NULL,'manual','2026-12-04 00:30:02');
CREATE INDEX idx_tarefas_prazo ON tarefas(feita, prazo);
CREATE INDEX idx_tarefas_marco ON tarefas(marco_id);
CREATE INDEX idx_passos_tarefa ON tarefa_passos(tarefa_id);
CREATE INDEX idx_ia_estado ON ia_trabalhos(estado, id);
CREATE INDEX idx_obras_ano ON obras(ano);
CREATE INDEX idx_obras_nicho ON obras(nicho_id);
CREATE INDEX idx_arquivos_obra ON arquivos(obra_id);
CREATE INDEX idx_arquivos_sha ON arquivos(sha256);
CREATE INDEX idx_anotacoes_arquivo ON anotacoes(arquivo_id);
CREATE INDEX idx_objetos_espaco ON espaco_objetos(espaco_id);
CREATE INDEX idx_objetos_item ON espaco_objetos(item_id);
CREATE INDEX idx_medicoes_espaco ON espaco_medicoes(espaco_id, metrica, data);
CREATE INDEX idx_medicoes_canal ON espaco_medicoes(canal_id, data);
CREATE INDEX idx_medicoes_registro ON espaco_medicoes(registro_id);
CREATE INDEX idx_compras_item ON orcamento_compras(item_id);
CREATE INDEX idx_compras_espaco ON orcamento_compras(espaco_id);
CREATE INDEX idx_eventos_espaco ON espaco_eventos(espaco_id, data);
CREATE INDEX idx_diario_espaco ON diario_registros(espaco_id, data);
CREATE INDEX idx_fotos_registro ON diario_fotos(registro_id);
CREATE INDEX idx_canais_espaco ON sensores_canais(espaco_id);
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
INSERT INTO "sqlite_sequence" VALUES('espacos',2);
INSERT INTO "sqlite_sequence" VALUES('espaco_eventos',2);
INSERT INTO "sqlite_sequence" VALUES('espaco_medicoes',73);
INSERT INTO "sqlite_sequence" VALUES('notas',1);
INSERT INTO "sqlite_sequence" VALUES('diario_registros',1);
INSERT INTO "sqlite_sequence" VALUES('tarefas',1);
COMMIT;
