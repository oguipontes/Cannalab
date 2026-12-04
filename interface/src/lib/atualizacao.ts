// Versão do app e aviso de versão nova (o servidor consulta o GitHub no máximo a cada 12 h).
import { useQuery } from '@tanstack/react-query'
import { api } from './api'

export const VERSAO = __VERSAO__

export interface Atualizacao {
  atual: string
  ligado: boolean
  nova: boolean
  ultima: string | null
  url: string
  notas: string
  erro: string | null
}

export const useAtualizacao = () =>
  useQuery({
    queryKey: ['atualizacao'],
    queryFn: () => api.get<Atualizacao>('/atualizacao'),
    staleTime: 6 * 3600_000,
    retry: false,
  })
