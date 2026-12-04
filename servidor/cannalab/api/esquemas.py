"""Formatos dos dados recebidos pela API (validados pelo pydantic).

Se a interface mandar algo inválido (ex.: avaliação 7), a API responde com
erro 422 explicando o campo, e nada é gravado.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

StatusLeitura = Literal["a ler", "lendo", "lido"]


class ObraEntrada(BaseModel):
    """Campos de um trabalho. Em atualizações, só os campos enviados mudam."""
    titulo: str | None = None
    autores: list[str] | None = None
    ano: int | None = Field(default=None, ge=1500, le=2200)
    data_publicacao: str | None = None
    doi: str | None = None
    url: str | None = None
    periodico: str | None = None
    editora: str | None = None
    resumo: str | None = None
    tipo_documento: str | None = None
    tipo_estudo: str | None = None
    pais: str | None = None
    idioma: str | None = None
    nicho: str | None = None              # pelo nome (cria se não existir)
    nicho_id: int | None = None
    tags: list[str] | None = None
    colecoes: list[str] | None = None
    status_leitura: StatusLeitura | None = None
    favorito: bool | None = None
    avaliacao: int | None = Field(default=None, ge=0, le=5)
    ultima_pagina: int | None = Field(default=None, ge=1)
    referencia: str | None = Field(default=None, max_length=4000)
    pdf_sha: str | None = None            # PDF já enviado em /api/pdfs/analisar
    pdf_nome: str | None = None


class TaxonomiaEntrada(BaseModel):
    nome: str | None = None
    cor: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class NotaEntrada(BaseModel):
    texto: str = Field(min_length=1)


class Retangulo(BaseModel):
    x: float
    y: float
    w: float
    h: float


class AnotacaoEntrada(BaseModel):
    pagina: int = Field(ge=1)
    tipo: Literal["destaque", "nota"]
    cor: str | None = None
    texto: str | None = None
    comentario: str | None = None
    retangulos: list[Retangulo] = []


class AnotacaoEdicao(BaseModel):
    cor: str | None = None
    comentario: str | None = None


class MarcoEntrada(BaseModel):
    titulo: str | None = None
    descricao: str | None = None
    data_inicio: str | None = None
    data_prevista: str | None = None
    progresso: int | None = Field(default=None, ge=0, le=100)
    cor: str | None = None


class ItemEntrada(BaseModel):
    item: str | None = None
    categoria: str | None = None
    quantidade: float | None = Field(default=None, gt=0)
    unidade: str | None = None
    preco_unitario: float | None = Field(default=None, ge=0)
    data_cotacao: str | None = None
    fonte: str | None = None
    vida_util_anos: float | None = Field(default=None, gt=0)
    potencia_w: float | None = Field(default=None, ge=0)
    horas_dia: float | None = Field(default=None, ge=0, le=24)
    observacoes: str | None = None


class CenarioEntrada(BaseModel):
    nome: str | None = None
    descricao: str | None = None
    fator_precos: float | None = Field(default=None, gt=0)
    fator_energia: float | None = Field(default=None, gt=0)
    ajuste_tarifa_kwh: float | None = Field(default=None, ge=-95, le=500)    # % sobre a tarifa base
    ajuste_tarifa_agua: float | None = Field(default=None, ge=-95, le=500)


class CompraEntrada(BaseModel):
    item_id: int | None = None
    espaco_id: int | None = None
    data: str | None = Field(default=None, min_length=10)
    loja: str | None = None
    quantidade: float | None = Field(default=None, gt=0)
    preco_unitario: float | None = Field(default=None, ge=0)   # vazio = o preço cotado do item
    frete: float | None = Field(default=None, ge=0)
    observacoes: str | None = None


# --- Simulação -----------------------------------------------------------------
FaseCultivo = Literal["germinacao", "muda", "vegetativo", "floracao", "secagem"]


class EspacoEntrada(BaseModel):
    nome: str | None = Field(default=None, min_length=1)
    descricao: str | None = None
    largura: float | None = Field(default=None, gt=0, le=200)
    comprimento: float | None = Field(default=None, gt=0, le=200)
    altura: float | None = Field(default=None, gt=0, le=20)
    fase: FaseCultivo | None = None
    fotoperiodo: float | None = Field(default=None, ge=0, le=24)
    inicio_ciclo: str | None = None
    temp_externa: float | None = Field(default=None, ge=-30, le=60)
    ur_externa: float | None = Field(default=None, ge=0, le=100)
    co2_externo: float | None = Field(default=None, ge=0, le=5000)
    pm25_externo: float | None = Field(default=None, ge=0, le=1000)


class ObjetoEntrada(BaseModel):
    id: str | None = Field(default=None, max_length=64)
    tipo: str
    nome: str | None = None
    x: float = 0
    y: float = 0
    rotacao: float = 0
    largura: float = Field(gt=0, le=200)
    profundidade: float = Field(gt=0, le=200)
    altura: float = Field(gt=0, le=20)
    elevacao: float = Field(default=0, ge=0, le=20)
    parametros: dict[str, float] = {}
    item_id: int | None = None
    planta_codigo: str | None = None
    planta_genetica: str | None = None
    planta_inicio: str | None = None
    planta_notas: str | None = None


class FaixaMeta(BaseModel):
    minimo: float | None = None
    maximo: float | None = None


class MetasEntrada(BaseModel):
    fase: FaseCultivo
    metas: dict[str, FaixaMeta | None]


class MedicoesEntrada(BaseModel):
    data: str = Field(min_length=10)
    valores: dict[str, float | None]
    observacao: str | None = None


class VinculoEntrada(BaseModel):
    objetos: list[str]
    item_id: int | None = None


# --- Diário ----------------------------------------------------------------------
class RegistroEntrada(BaseModel):
    espaco_id: int | None = None
    data: str | None = Field(default=None, min_length=10)
    tipo: str | None = None
    titulo: str | None = None
    texto: str | None = None
    gravidade: Literal["leve", "moderada", "grave"] | None = None
    plantas: list[str] | None = None                 # ids dos vasos da planta do espaço
    medicoes: dict[str, float | None] | None = None  # medições anotadas junto (entram no histórico)


class LegendaEntrada(BaseModel):
    legenda: str | None = None


# --- Sensores --------------------------------------------------------------------
class PlacaEntrada(BaseModel):
    nome: str | None = Field(default=None, min_length=1)
    modelo: Literal["arduino", "esp32", "esp8266", "outro"] | None = None
    conexao: Literal["usb", "rede"] | None = None
    porta: str | None = None
    baud: int | None = Field(default=None, ge=300, le=2_000_000)
    identificador: str | None = None
    ativa: bool | None = None


class CanalEntrada(BaseModel):
    nome: str | None = None
    metrica: str | None = None
    espaco_id: int | None = None
    fator: float | None = None
    ajuste: float | None = None
    ativo: bool | None = None


class SensoresConfigEntrada(BaseModel):
    rede_ativa: bool | None = None
    rede_porta: int | None = Field(default=None, ge=1024, le=65535)
    intervalo_s: int | None = Field(default=None, ge=5, le=3600)
    novo_token: bool | None = None


# --- v0.4: IA, tarefas e plano ------------------------------------------------
class PassoEntrada(BaseModel):
    id: int | None = None
    titulo: str = Field(max_length=300)
    feito: bool = False


class TarefaEntrada(BaseModel):
    titulo: str | None = Field(default=None, max_length=300)
    notas: str | None = None
    prazo: str | None = None
    prioridade: Literal["alta", "media", "baixa"] | None = None
    repetir: Literal["dia", "semana", "mes"] | None = None
    intervalo: int | None = Field(default=None, ge=1, le=365)
    obra_id: int | None = None
    espaco_id: int | None = None
    marco_id: int | None = None
    origem: str | None = None
    passos: list[PassoEntrada] | None = None


class ProjetoEntrada(BaseModel):
    nome_projeto: str | None = None
    projeto_tema: str | None = None
    projeto_descricao: str | None = None
    projeto_objetivos: list[str] | None = None
    projeto_inicio: str | None = None
    projeto_fim: str | None = None


class TarefaPlano(BaseModel):
    titulo: str
    prioridade: Literal["alta", "media", "baixa"] = "media"
    prazo: str | None = None


class MarcoPlano(BaseModel):
    titulo: str
    descricao: str | None = None
    inicio: str | None = None
    fim: str | None = None
    cor: str | None = None
    tarefas: list[TarefaPlano] = []


class PlanoEntrada(BaseModel):
    marcos: list[MarcoPlano]


class IAConfigEntrada(BaseModel):
    ia_endereco: str | None = None
    ia_modelo: str | None = None
    ia_contexto: int | None = Field(default=None, ge=2048, le=131072)
    openalex_chave: str | None = None


# --- Inventário ----------------------------------------------------------------------------
Data = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}")


class PlantioEntrada(BaseModel):
    espaco_id: int
    quantidade: int = Field(default=1, ge=1, le=200)
    genetica: str | None = Field(default=None, max_length=120)
    origem: str = "semente"
    fase: str | None = None
    data: str | None = Data
    codigo: str | None = Field(default=None, max_length=40)
    notas: str | None = Field(default=None, max_length=2000)


class PlantaEdicao(BaseModel):
    codigo: str | None = Field(default=None, min_length=1, max_length=40)
    genetica: str | None = Field(default=None, max_length=120)
    fase: str | None = None
    origem: str | None = None
    inicio: str | None = Data
    notas: str | None = Field(default=None, max_length=2000)
    data: str | None = Data           # quando a fase mudou (padrão: hoje)


class ClonesEntrada(BaseModel):
    quantidade: int = Field(default=1, ge=1, le=100)
    espaco_id: int | None = None
    fase: str = "muda"
    data: str | None = Data


class TransferenciaEntrada(BaseModel):
    espaco_id: int
    data: str | None = Data


class SaidaPlantaEntrada(BaseModel):
    motivo: str = Field(min_length=1, max_length=300)
    data: str | None = Data
    notas: str | None = Field(default=None, max_length=2000)


class FaseEspacoEntrada(BaseModel):
    fase: str
    data: str | None = Data


class ColheitaEntrada(BaseModel):
    planta_ids: list[int] = Field(min_length=1)
    peso_fresco: float = Field(gt=0)
    data: str | None = Data
    notas: str | None = Field(default=None, max_length=2000)


class SecagemEntrada(BaseModel):
    peso_seco: float = Field(gt=0)
    data: str | None = Data
    notas: str | None = Field(default=None, max_length=2000)


class SaidaLoteEntrada(BaseModel):
    tipo: str = Field(pattern="^(descarte|amostra)$")
    quantidade: float = Field(gt=0)
    detalhe: str = Field(min_length=1, max_length=300)   # motivo do descarte ou destino da amostra
    data: str | None = Data
    notas: str | None = Field(default=None, max_length=2000)
