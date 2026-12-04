// Diário de cultivo: tipos e consultas compartilhados (página Diário, Simulação, Painel).
import { useQuery } from '@tanstack/react-query'
import { api } from './api'

export interface FotoDiario { id: number; registro_id: number; sha256: string; extensao: string; nome_original: string | null; legenda: string | null; tamanho_bytes: number }
export interface PlantaCitada { objeto_id: string; rotulo: string | null; existe: number }

export interface RegistroDiario {
  tipo_item: 'registro'
  id: number
  espaco_id: number
  espaco: string
  data: string
  tipo: string
  rotulo_tipo: string
  problema: boolean
  titulo: string | null
  texto: string | null
  gravidade: 'leve' | 'moderada' | 'grave' | null
  plantas: PlantaCitada[]
  fotos: FotoDiario[]
  medicoes: Record<string, number>
}

export interface EventoDiario { tipo_item: 'evento'; id: number; espaco_id: number; espaco: string; data: string; evento: string; rotulo_tipo: string; titulo: string; texto: string | null }
export interface CompraDiario {
  tipo_item: 'compra'; id: number; item_id: number; espaco_id: number | null; espaco: string | null; data: string; item: string
  loja: string | null; quantidade: number; preco_unitario: number; frete: number; total: number; unidade: string | null
}
export type ItemLinha = RegistroDiario | EventoDiario | CompraDiario

export interface TiposDiario { tipos: { chave: string; rotulo: string; problema: boolean }[]; gravidades: string[]; eventos: Record<string, string> }

export interface ResumoDiario {
  recentes: ItemLinha[]
  registros: number
  fotos: number
  problemas_14d: { tipo: string; rotulo: string; n: number; ultima: string }[]
}

export interface FiltrosDiario { espaco_id?: number | null; objeto_id?: string | null; tipos?: string; busca?: string; de?: string; ate?: string; automaticos?: boolean }

export const useTiposDiario = () =>
  useQuery({ queryKey: ['diario', 'tipos'], queryFn: () => api.get<TiposDiario>('/diario/tipos'), staleTime: Infinity })

export const useLinhaDoTempo = (f: FiltrosDiario) =>
  useQuery({
    queryKey: ['diario', 'linha', f],
    queryFn: () => api.get<ItemLinha[]>('/diario', { ...f, limite: 500 } as Record<string, string | number | boolean>),
    placeholderData: (anterior) => anterior,
  })

export const useResumoDiario = (espacoId: number | null) =>
  useQuery({ queryKey: ['diario', 'resumo', espacoId], queryFn: () => api.get<ResumoDiario>(`/diario/espacos/${espacoId}/resumo`), enabled: espacoId != null })

export const urlFoto = (f: { id: number }) => `/api/diario/fotos/${f.id}`

/** Cor de cada tipo de registro (os problemas em tons quentes). */
export const COR_TIPO: Record<string, string> = {
  observacao: '#8fb8e8', rega: '#6cc3d5', nutricao: '#9ed8b4', poda: '#c7b6ef', treinamento: '#d7c4f0',
  transplante: '#b5d99c', germinacao: '#a8e6cf', praga: '#f08c7a', doenca: '#f2a3a3', deficiencia: '#f6c177',
  estresse: '#f8cfa9', manutencao: '#a3ada6', colheita: '#f6e3a1', secagem: '#d9c08a', outro: '#a3ada6',
}
export const COR_GRAVIDADE: Record<string, string> = { leve: '#f6e3a1', moderada: '#f8b878', grave: '#f08c7a' }
