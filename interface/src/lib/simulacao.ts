// Simulação: tipos, consultas e utilitários compartilhados pela aba Simulação,
// pelo Painel e pelo Orçamento.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'

export type Fase = 'germinacao' | 'muda' | 'vegetativo' | 'floracao' | 'secagem'
export type Forma = 'caixa' | 'cilindro' | 'painel' | 'porta' | 'camera' | 'tenda' | 'rede'
export type StatusMetrica = 'ok' | 'abaixo' | 'acima' | 'sem_meta' | 'sem_dado'

export interface TipoObjeto {
  nome: string
  grupo: string
  categoria: string
  forma: Forma
  largura: number
  profundidade: number
  altura: number
  elevacao: number
  cor: string
  horas: number | 'luz' | 'clima' | null
  parametros: Record<string, number>
  parede?: boolean
  pendurado?: boolean
  superficie?: boolean
  apoio?: boolean
  planta?: boolean
  consumivel?: boolean
  acesso?: boolean
}

export interface Faixa { minimo: number | null; maximo: number | null; personalizada?: boolean }

export interface DefMetrica {
  chave: string
  grupo: string
  rotulo: string
  unidade: string
  casas: number
  estimavel: boolean
  explicacao: string
}

export interface Catalogo {
  grupos: Record<string, string>
  tipos: Record<string, TipoObjeto>
  parametros: Record<string, { rotulo: string; unidade: string; passo: number }>
  fases: Record<Fase, { rotulo: string; dias: number; fotoperiodo: number }>
  dias_ciclo: number
  grupos_metricas: Record<string, string>
  metricas: DefMetrica[]
  metas: Record<Fase, Record<string, Faixa>>
}

export interface Objeto {
  id: string
  tipo: string
  nome: string | null
  x: number
  y: number
  rotacao: number
  largura: number
  profundidade: number
  altura: number
  elevacao: number
  parametros: Record<string, number>
  item_id: number | null
  planta_codigo: string | null
  planta_genetica: string | null
  planta_inicio: string | null
  planta_notas: string | null
}

export interface EspacoResumo {
  id: number
  nome: string
  descricao: string | null
  largura: number
  comprimento: number
  altura: number
  fase: Fase
  objetos: number
  plantas: number | null
  atualizado_em: string
}

export interface Espaco extends Omit<EspacoResumo, 'objetos' | 'plantas'> {
  fotoperiodo: number | null
  inicio_ciclo: string | null
  temp_externa: number
  ur_externa: number
  co2_externo: number
  pm25_externo: number
  exemplo: number
  objetos: Objeto[]
  metas: Record<Fase, Record<string, Faixa>>
}

export interface Metrica extends DefMetrica {
  estimado: number | null
  medido: number | null
  medido_em: string | null
  medicoes: number
  valor: number | null
  origem: 'medicao' | 'estimativa' | null
  origem_medicao: OrigemMedicao | null
  meta: Faixa | null
  status: StatusMetrica
}

export interface Aviso { nivel: 'critico' | 'alerta' | 'info'; titulo: string; texto: string; sugestao: string | null }

export interface ItemCusto {
  objeto_id: string
  tipo: string
  nome: string
  grupo: string
  categoria: string
  item_id: number | null
  item: string | null
  preco: number
  consumivel: boolean
  mensal_insumo: number
  potencia_w: number
  horas_dia: number
  kwh_mes: number
  quantidade: number
  subtotal: number
  objetos: string[]
}

export interface Custos {
  itens: ItemCusto[]
  investimento: number
  investimento_por_categoria: { categoria: string; rotulo: string; valor: number }[]
  investimento_m2: number
  mensal: { energia: number; agua: number; insumos: number; manutencao: number; depreciacao: number; total: number }
  kwh_mes: number
  energia_por_grupo: { grupo: string; rotulo: string; kwh_mes: number }[]
  custo_ciclo: number
  meses_ciclo: number
  custo_grama: number | null
  custo_planta: number | null
  sem_item: number
  tarifa_kwh: number
}

export interface Analise {
  espaco: Omit<Espaco, 'objetos'>
  fase: { chave: Fase; rotulo: string; dias: number; fotoperiodo: number }
  grupos: Record<string, string>
  metricas: Metrica[]
  resumo: {
    area: number; volume: number; area_cultivo: number; plantas: number; objetos: number; ocupacao: number
    metas_ok: number; metas_total: number; potencia_luz_w: number; luz_w_m2: number; temperatura_escuro: number
    fotoperiodo: number
  }
  avisos: Aviso[]
  custos: Custos
}

export type OrigemMedicao = 'manual' | 'sensor' | 'csv' | 'diario'
export interface Medicao { id: number; metrica: string; valor: number; data: string; observacao: string | null; origem: OrigemMedicao; canal_id: number | null; registro_id: number | null }
export interface PontoSerieEspaco { data: string; valor: number; minimo: number; maximo: number; n?: number }
export const ROTULO_ORIGEM: Record<OrigemMedicao, string> = { manual: 'à mão', sensor: 'sensor', csv: 'CSV', diario: 'diário' }

export interface ComparacaoEspaco {
  id: number; nome: string; fase: string; area: number; plantas: number; metas_ok: number; metas_total: number
  ocupacao: number; investimento: number; mensal: number; kwh_mes: number; investimento_m2: number
  custo_grama: number | null; producao_total: number | null; avisos_criticos: number; avisos: number
}

// --- Consultas -----------------------------------------------------------------
export const useCatalogo = () =>
  useQuery({ queryKey: ['simulacao', 'catalogo'], queryFn: () => api.get<Catalogo>('/simulacao/catalogo'), staleTime: Infinity })

export const useEspacos = () =>
  useQuery({ queryKey: ['simulacao', 'espacos'], queryFn: () => api.get<EspacoResumo[]>('/simulacao/espacos') })

export const useEspaco = (id: number | null) =>
  useQuery({ queryKey: ['simulacao', 'espaco', id], queryFn: () => api.get<Espaco>(`/simulacao/espacos/${id}`), enabled: id != null })

export const useAnalise = (id: number | null) =>
  useQuery({
    queryKey: ['simulacao', 'analise', id], queryFn: () => api.get<Analise>(`/simulacao/espacos/${id}/analise`),
    enabled: id != null, placeholderData: (anterior) => anterior,
  })

export const useMedicoes = (id: number | null) =>
  useQuery({ queryKey: ['simulacao', 'medicoes', id], queryFn: () => api.get<Medicao[]>(`/simulacao/espacos/${id}/medicoes`), enabled: id != null })

/** Últimas medições de uma métrica (a lista do detalhe). */
export const useMedicoesMetrica = (id: number | null, metrica: string | null, limite = 200) =>
  useQuery({ queryKey: ['simulacao', 'medicoes', id, metrica, limite], queryFn: () => api.get<Medicao[]>(`/simulacao/espacos/${id}/medicoes`, { metrica: metrica!, limite }), enabled: id != null && !!metrica })

/** Série resumida para gráficos (médias por intervalo, com mínimo e máximo): leve mesmo com milhares de leituras de sensor. */
export const useSerie = (id: number | null, metrica: string | null | undefined, pontos = 300) =>
  useQuery({ queryKey: ['simulacao', 'medicoes', id, 'serie', metrica, pontos], queryFn: () => api.get<PontoSerieEspaco[]>(`/simulacao/espacos/${id}/serie`, { metrica: metrica!, pontos }), enabled: id != null && !!metrica })

/** Depois de mudar algo de um espaço: análise, listas, painel e orçamento. */
export function useInvalidarSimulacao() {
  const cliente = useQueryClient()
  return (opcoes?: { espaco?: boolean }) => {
    for (const chave of ['analise', 'espacos', 'medicoes', 'painel']) cliente.invalidateQueries({ queryKey: ['simulacao', chave] })
    if (opcoes?.espaco) cliente.invalidateQueries({ queryKey: ['simulacao', 'espaco'] })
    cliente.invalidateQueries({ queryKey: ['orcamento'] })
  }
}

// --- Utilitários ----------------------------------------------------------------
const formatos = new Map<number, Intl.NumberFormat>()
export function fmt(v: number | null | undefined, casas = 1): string {
  if (v == null || Number.isNaN(v)) return '—'
  if (!formatos.has(casas)) formatos.set(casas, new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }))
  return formatos.get(casas)!.format(v)
}

export function textoFaixa(meta: Faixa | null | undefined, casas = 1): string {
  if (!meta || (meta.minimo == null && meta.maximo == null)) return 'sem meta'
  if (meta.minimo == null) return `até ${fmt(meta.maximo, casas)}`
  if (meta.maximo == null) return `≥ ${fmt(meta.minimo, casas)}`
  if (meta.minimo === meta.maximo) return fmt(meta.minimo, casas)
  return `${fmt(meta.minimo, casas)}–${fmt(meta.maximo, casas)}`
}

export const COR_STATUS_METRICA: Record<StatusMetrica, string> = {
  ok: 'var(--verde)', abaixo: 'var(--azul)', acima: 'var(--pessego)', sem_meta: 'var(--fraco)', sem_dado: 'var(--fraco)',
}
export const TEXTO_STATUS: Record<StatusMetrica, string> = {
  ok: 'Na meta', abaixo: 'Abaixo da meta', acima: 'Acima da meta', sem_meta: 'Sem meta', sem_dado: 'Sem dado',
}

export function novoId(): string {
  return crypto.randomUUID().replaceAll('-', '')
}

/** Objeto novo a partir do catálogo, no ponto (x, y). */
export function criarObjeto(chave: string, tipo: TipoObjeto, x: number, y: number, alturaEspaco: number): Objeto {
  const altura = Math.min(tipo.altura, alturaEspaco) // nada passa do teto (ex.: porta numa estufa baixa)
  const elevacao = tipo.pendurado ? Math.max(0, alturaEspaco - 0.4 - altura) : tipo.elevacao
  return {
    id: novoId(), tipo: chave, nome: null, x, y, rotacao: 0, largura: tipo.largura, profundidade: tipo.profundidade,
    altura, elevacao: Math.min(elevacao, Math.max(0, alturaEspaco - altura)), parametros: {}, item_id: null,
    planta_codigo: null, planta_genetica: null, planta_inicio: null, planta_notas: null,
  }
}

/** Encaixa objetos de parede na parede mais próxima, virados para dentro. */
export function encaixarNaParede(o: Objeto, tipo: TipoObjeto, L: number, C: number): Objeto {
  const distancias = [
    { d: o.y, rot: 0 }, { d: C - o.y, rot: 180 }, { d: o.x, rot: 90 }, { d: L - o.x, rot: 270 },
  ]
  const { rot } = distancias.reduce((a, b) => (b.d < a.d ? b : a))
  // portas e janelas ficam no meio da parede; o resto encosta por dentro
  const recuo = tipo.forma === 'porta' ? 0 : o.profundidade / 2
  const meia = o.largura / 2
  const limitar = (v: number, max: number) => Math.min(Math.max(v, meia), Math.max(meia, max - meia))
  if (rot === 0) return { ...o, rotacao: 0, y: recuo, x: limitar(o.x, L) }
  if (rot === 180) return { ...o, rotacao: 180, y: C - recuo, x: limitar(o.x, L) }
  if (rot === 90) return { ...o, rotacao: 90, x: recuo, y: limitar(o.y, C) }
  return { ...o, rotacao: 270, x: L - recuo, y: limitar(o.y, C) }
}

/** Nome exibido do objeto (o personalizado ou o do catálogo). */
export const nomeObjeto = (o: Objeto, cat?: Catalogo) => o.nome || cat?.tipos[o.tipo]?.nome || o.tipo
