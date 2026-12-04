// Consultas e alterações compartilhadas (react-query guarda em cache e
// atualiza as telas que dependem do mesmo dado).
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import type { Obra, ObraResumo, Taxonomias } from './tipos'

export interface Filtros {
  busca?: string
  status?: string
  favorito?: boolean
  nicho?: number
  tag?: number
  colecao?: number
  com_pdf?: boolean
  ordem?: string
}

export const useObras = (filtros: Filtros) =>
  useQuery({
    queryKey: ['obras', filtros],
    queryFn: () => api.get<ObraResumo[]>('/obras', filtros as Record<string, string | number | boolean>),
    placeholderData: (anterior) => anterior,
  })

export const useObra = (id: number | null) =>
  useQuery({ queryKey: ['obra', id], queryFn: () => api.get<Obra>(`/obras/${id}`), enabled: id != null })

export const useTaxonomias = () => useQuery({ queryKey: ['taxonomias'], queryFn: () => api.get<Taxonomias>('/taxonomias') })

/** Depois de mudar algo da biblioteca, atualiza tudo o que mostra esses dados. */
function invalidarBiblioteca(cliente: QueryClient) {
  for (const chave of ['obras', 'obra', 'taxonomias', 'inicio', 'painel']) cliente.invalidateQueries({ queryKey: [chave] })
}

export function useInvalidar() {
  const cliente = useQueryClient()
  return {
    biblioteca: () => invalidarBiblioteca(cliente),
    orcamento: () => {
      cliente.invalidateQueries({ queryKey: ['orcamento'] })
      cliente.invalidateQueries({ queryKey: ['inicio'] })
      cliente.invalidateQueries({ queryKey: ['simulacao'] }) // preços e potências dos itens entram nos espaços
    },
    marcos: () => { for (const k of ['inicio', 'hoje', 'projeto', 'marcos']) cliente.invalidateQueries({ queryKey: [k] }) },
    tudo: () => cliente.invalidateQueries(),
  }
}

/** Atualização rápida de um campo da obra (status, favorito, estrelas...). */
export function useAlterarObra() {
  const cliente = useQueryClient()
  return async (id: number, campos: Partial<Obra>) => {
    // otimista: a tela responde na hora
    cliente.setQueryData<Obra>(['obra', id], (o) => (o ? { ...o, ...campos } : o))
    cliente.setQueriesData<ObraResumo[]>({ queryKey: ['obras'] }, (lista) => lista?.map((o) => (o.id === id ? { ...o, ...campos } : o)))
    try {
      await api.patch(`/obras/${id}`, campos)
    } finally {
      invalidarBiblioteca(cliente)
    }
  }
}
