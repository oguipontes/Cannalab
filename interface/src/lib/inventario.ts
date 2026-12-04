// Inventário: plantas (fase própria, código P-001), lotes colhidos e entradas/saídas.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'

export type FasePlanta = 'germinacao' | 'muda' | 'vegetativo' | 'floracao' | 'mae'
export type Origem = 'semente' | 'clone' | 'muda'

export interface Planta {
  id: number
  codigo: string
  genetica: string | null
  origem: Origem
  mae_id: number | null
  mae_codigo: string | null
  fase: FasePlanta
  espaco_id: number | null
  espaco: string | null
  objeto_id: string | null
  estado: 'viva' | 'colhida' | 'descartada'
  inicio: string | null
  fim: string | null
  notas: string | null
  dias: number | null
  lote_id?: number | null
}

export interface Lote {
  id: number
  codigo: string
  espaco_id: number | null
  espaco: string | null
  colhido_em: string
  peso_fresco: number
  seco_em: string | null
  peso_seco: number | null
  notas: string | null
  plantas: string[]
  etapa: 'secando' | 'seco'
  material: 'fresco' | 'seco'
  saldo: number
  rendimento: number | null
  seco_por_planta: number | null
  seco_por_m2: number | null
}

export interface Movimento {
  id: number
  data: string
  tipo: 'plantio' | 'clone' | 'transferencia' | 'fase' | 'colheita' | 'secagem' | 'descarte' | 'amostra'
  planta: string | null
  lote: string | null
  lote_id: number | null
  espaco: string | null
  destino: string | null
  quantidade: number | null
  material: 'fresco' | 'seco' | null
  detalhe: string | null
  notas: string | null
}

export interface ResumoEspaco {
  espaco_id: number | null
  nome: string
  fase_ambiente: string | null
  area: number
  plantas: number
  por_fase: Partial<Record<FasePlanta, number>>
  fresco: number
  seco: number
  lotes: number
  sem_vaso: number
}

export interface Inventario {
  espacos: ResumoEspaco[]
  totais: { plantas: number; por_fase: Record<FasePlanta, number>; secando: number; seco: number; lotes_ativos: number; colhidas: number; descartadas: number }
  fases: Record<FasePlanta, string>
  origens: Record<Origem, string>
  fases_ambiente: Record<string, string>
  plantas: Planta[]
  lotes: Lote[]
  movimentos: Movimento[]
}

export const COR_FASE: Record<FasePlanta, string> = {
  germinacao: '#f6e3a1', muda: '#a8e0d8', vegetativo: '#9ed8b4', floracao: '#d7c4f0', mae: '#f8cfa9',
}

export const gramas = (g: number | null | undefined) =>
  g == null ? '—' : g >= 1000 ? `${(g / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg` : `${g.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g`

export const useInventario = () => useQuery({ queryKey: ['inventario'], queryFn: () => api.get<Inventario>('/inventario') })

export const usePlantas = (estado: string) =>
  useQuery({ queryKey: ['inventario', 'plantas', estado], queryFn: () => api.get<Planta[]>('/inventario/plantas', { estado }) })

/** Depois de mexer no inventário: ele, a Simulação (vasos) e o Diário (linha do tempo) mudam juntos. */
export function useAtualizarInventario() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['inventario'] })
    qc.invalidateQueries({ queryKey: ['simulacao'] })
    qc.invalidateQueries({ queryKey: ['diario'] })
  }
}
