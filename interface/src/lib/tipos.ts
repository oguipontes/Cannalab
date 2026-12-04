// Formatos dos dados que a API devolve (espelham os módulos Python).

export type Status = 'a ler' | 'lendo' | 'lido'

export interface Rotulo { id: number; nome: string; cor: string | null; total?: number }

export interface ObraResumo {
  id: number
  titulo: string
  ano: number | null
  doi: string | null
  periodico: string | null
  tipo_documento: string | null
  tipo_estudo: string | null
  pais: string | null
  status_leitura: Status
  favorito: boolean
  avaliacao: number
  ultima_pagina: number | null
  criado_em: string
  atualizado_em: string
  nicho_id: number | null
  nicho: Rotulo | null
  autores: string[]
  tags: Rotulo[]
  n_pdfs: number
  total_paginas: number | null
  n_anotacoes: number
  progresso: number | null
}

export interface Arquivo {
  id: number
  nome_original: string
  tamanho_bytes: number
  paginas: number | null
  criado_em: string
  n_anotacoes: number
}

export interface Nota { id: number; texto: string; criado_em: string }

export interface Retangulo { x: number; y: number; w: number; h: number }

export interface Anotacao {
  id: number
  arquivo_id: number
  pagina: number
  tipo: 'destaque' | 'nota'
  cor: string | null
  texto: string | null
  comentario: string | null
  retangulos: Retangulo[]
  criado_em: string
}

export interface Obra extends ObraResumo {
  data_publicacao: string | null
  url: string | null
  editora: string | null
  resumo: string | null
  idioma: string | null
  referencia: string | null
  colecoes: Rotulo[]
  arquivos: Arquivo[]
  notas: Nota[]
  anotacoes?: Anotacao[]
}

/** Campos editáveis (o que o formulário envia). */
export interface ObraForm {
  titulo: string
  autores: string[]
  ano: number | null
  doi: string
  url: string
  periodico: string
  editora: string
  resumo: string
  tipo_documento: string
  tipo_estudo: string
  pais: string
  idioma: string
  nicho: string
  tags: string[]
  colecoes: string[]
  status_leitura: Status
  favorito: boolean
  avaliacao: number
  pdf_sha?: string
  pdf_nome?: string
}

export interface Taxonomias { nichos: Rotulo[]; tags: Rotulo[]; colecoes: Rotulo[]; autores: number }

export interface Marco {
  id: number
  titulo: string
  descricao: string | null
  data_prevista: string | null
  progresso: number
  cor: string | null
  dias_restantes: number | null
  atrasado: boolean
}

export interface ResumoMarcos { marcos: Marco[]; progresso_geral: number; concluidos: number; proximo: Marco | null }

export interface Inicio {
  trabalhos: { total: number; novos_semana: number; lidos: number; lendo: number; pct_lidos: number; favoritos: number; pdfs: number; anotacoes: number }
  orcamento: { capex: number; opex_mensal: number; itens: number; energia_kwh_mes: number }
  marcos: ResumoMarcos
  continuar_lendo: ObraResumo[]
  recentes: ObraResumo[]
  atividade: { semana: number; total: number }[]
}

export interface Contagem { nome: string; total: number; cor?: string | null }
export interface Insight { titulo: string; texto: string; tom: 'bom' | 'neutro' | 'alerta' }

export interface Painel {
  total: number
  ano_recente: number
  recentes: number
  status: Record<Status, number>
  com_pdf: number
  anotacoes: number
  autores: number
  periodicos: number
  favoritos: number
  ano_min: number | null
  ano_max: number | null
  por_ano: { ano: number; total: number }[]
  por_nicho: Contagem[]
  por_tipo_estudo: Contagem[]
  por_pais: Contagem[]
  top_tags: Contagem[]
  top_autores: Contagem[]
  top_periodicos: Contagem[]
  mapa: { nichos: string[]; tipos: string[]; celulas: { nicho: string; tipo: string; total: number }[]; lacunas: { nicho: string; tipo: string }[] }
  atividade: { mes: string; total: number }[]
  insights: Insight[]
}

export interface ItemOrcamento {
  id: number
  item: string
  categoria: string
  quantidade: number
  unidade: string | null
  preco_unitario: number
  data_cotacao: string | null
  fonte: string | null
  vida_util_anos: number | null
  potencia_w: number | null
  horas_dia: number | null
  observacoes: string | null
  subtotal: number
  kwh_mes: number
  comprado: number
  gasto: number
  compras: number
  ultima_compra: string | null
  preco_pago: number | null
  falta: number
  situacao: 'comprado' | 'parcial' | 'a comprar'
}

export interface Compra {
  id: number
  item_id: number
  espaco_id: number | null
  data: string
  loja: string | null
  quantidade: number
  preco_unitario: number
  frete: number
  observacoes: string | null
  item: string
  categoria: string
  unidade: string | null
  espaco: string | null
  total: number
}

export interface ComponentesOpex { energia: number; agua: number; insumos: number; manutencao: number; mao_de_obra: number; depreciacao: number; total: number }

export interface Cenario {
  id: number
  nome: string
  descricao: string | null
  fator_precos: number
  fator_energia: number
  ajuste_tarifa_kwh: number
  ajuste_tarifa_agua: number
  tarifa_kwh_efetiva: number
  tarifa_agua_efetiva: number
  capex: number
  opex_mensal: number
  custo_anual: number
  componentes: ComponentesOpex
}

export interface Orcamento {
  itens: ItemOrcamento[]
  premissas: Record<string, number>
  categorias: Record<string, string>
  capex_total: number
  compras: { gasto: number; falta: number; itens_comprados: number; itens_parciais: number; economia: number }
  capex_por_categoria: { categoria: string; rotulo: string; valor: number }[]
  energia_kwh_mes: number
  opex: ComponentesOpex
  custo_anual: number
  cenarios: Cenario[]
  variacao: number
  tornado: { parametro: string; rotulo: string; base: number; baixo: number; alto: number; amplitude: number }[]
  monte_carlo: { p5: number; p50: number; p95: number; amostras: number; histograma: { de: number; ate: number; n: number }[] }
}

export interface Configuracoes {
  nome_usuario: string
  nome_projeto: string
  descricao_projeto: string
  cor_destaque: string
  densidade: 'confortavel' | 'compacta'
  tamanho_fonte: 'pequena' | 'normal' | 'grande'
  animacoes: boolean
  visualizacao_biblioteca: 'lista' | 'cartoes'
  cartoes_inicio: string[]
  boas_vindas_concluidas: boolean
  ano_recente: number
  backup_ao_fechar: boolean
  backups_manter: number
  verificar_atualizacoes: boolean
  ia_endereco: string
  ia_modelo: string
  ia_contexto: number
  projeto_tema: string
  projeto_descricao: string
  projeto_objetivos: string[]
  projeto_inicio: string | null
  projeto_fim: string | null
}

export interface AnalisePdf {
  sha: string
  nome: string
  paginas: number | null
  sugestao: Partial<{ titulo: string; autores: string[]; doi: string; ano: number; periodico: string; resumo: string; tipo_documento: string; editora: string; url: string }>
}
