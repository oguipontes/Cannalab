// Preferências do usuário: lidas uma vez, aplicadas como variáveis CSS e
// salvas no banco a cada mudança (com atualização otimista: a tela muda na hora).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from './api'
import type { Configuracoes } from './tipos'

const TAMANHOS = { pequena: '13px', normal: '14px', grande: '15.5px' }

/** Texto escuro ou claro sobre a cor de destaque, conforme o brilho dela. */
function textoSobre(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const luz = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return luz > 0.6 ? '#0f1a13' : '#ffffff'
}

export function useConfiguracoes() {
  const cliente = useQueryClient()
  const consulta = useQuery({ queryKey: ['configuracoes'], queryFn: () => api.get<Configuracoes>('/configuracoes'), staleTime: Infinity })
  const mutacao = useMutation({
    mutationFn: (dados: Partial<Configuracoes>) => api.patch<Configuracoes>('/configuracoes', dados),
    onMutate: (dados) => {
      const anterior = cliente.getQueryData<Configuracoes>(['configuracoes'])
      if (anterior) cliente.setQueryData(['configuracoes'], { ...anterior, ...dados })
      return { anterior }
    },
    onError: (_e, _d, ctx) => ctx?.anterior && cliente.setQueryData(['configuracoes'], ctx.anterior),
    onSuccess: (dados) => cliente.setQueryData(['configuracoes'], dados),
  })
  return { config: consulta.data, salvar: mutacao.mutate, carregando: consulta.isLoading }
}

/** Aplica cor, fonte, densidade e animações no documento. */
export function AplicarAparencia() {
  const { config } = useConfiguracoes()
  useEffect(() => {
    if (!config) return
    const raiz = document.documentElement
    raiz.style.setProperty('--destaque', config.cor_destaque)
    raiz.style.setProperty('--destaque-texto', textoSobre(config.cor_destaque))
    raiz.style.setProperty('--fonte-base', TAMANHOS[config.tamanho_fonte] ?? '14px')
    raiz.classList.toggle('compacta', config.densidade === 'compacta')
    raiz.classList.toggle('sem-animacoes', !config.animacoes)
    document.title = config.nome_projeto || 'Cannalab'
  }, [config])
  return null
}
