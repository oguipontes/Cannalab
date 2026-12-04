// IA local (Ollama), análise dos trabalhos e recomendações: tipos e consultas.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'

export type EstadoPedido = 'fila' | 'rodando' | 'pronto' | 'erro' | 'cancelado'

export interface PedidoIA {
  id: number
  tipo: 'analise' | 'plano' | 'sugestoes'
  alvo_id: number | null
  estado: EstadoPedido
  progresso: number
  etapa: string | null
  erro: string | null
  criado_em: string
  concluido_em: string | null
  obra?: string | null
}

export interface Trecho { texto: string; pagina: number | null; motivo: string | null }

export interface AnaliseObra {
  obra_id: number
  modelo: string
  fonte: 'pdf' | 'resumo'
  objetivo: string | null
  pergunta: string | null
  metodo: string | null
  resultados: string | null
  conclusoes: string | null
  limitacoes: string | null
  palavras_chave: string[]
  trechos: Trecho[]
  criado_em: string
}

export interface SituacaoIA {
  ligado: boolean
  versao: string | null
  modelos: { nome: string; tamanho_bytes: number | null }[]
  modelo_instalado: boolean
  endereco: string
  modelo: string
  contexto: number
  sugeridos: { nome: string; tamanho: string; texto: string }[]
  fila: PedidoIA[]
  openalex_chave: boolean
}

export type Fonte = 'openalex' | 'semantic' | 'scielo' | 'biblioteca'
export const FONTES: { id: Fonte; rotulo: string; dica: string }[] = [
  { id: 'openalex', rotulo: 'OpenAlex', dica: 'Relacionados, referências e quem cita este trabalho' },
  { id: 'semantic', rotulo: 'Semantic Scholar', dica: 'Recomendações do Semantic Scholar' },
  { id: 'scielo', rotulo: 'SciELO', dica: 'Trabalhos de periódicos da SciELO sobre o mesmo tema' },
  { id: 'biblioteca', rotulo: 'Minha biblioteca', dica: 'O que você já tem e combina com este trabalho' },
]

export interface AutorRec { nome: string; id: string | null; instituicao: string | null }

export interface Recomendacao {
  titulo: string
  ano: number | null
  doi: string | null
  autores: AutorRec[]
  periodico: string | null
  resumo: string | null
  citacoes: number | null
  url: string | null
  fonte: Fonte
  fontes: Fonte[]
  motivo: string
  motivos: string[]
  acesso_aberto?: boolean
  pdf?: string | null
  obra_id: number | null
  status_leitura?: string | null
  semelhanca?: number
}

export interface AutorFrequente extends AutorRec { trabalhos: number; citacoes: number; exemplos: string[] }

export interface Recomendacoes {
  obras: Recomendacao[]
  autores: AutorFrequente[]
  erros: Partial<Record<Fonte, string>>
  termos: string
  contagem: Partial<Record<Fonte, number>>
}

export const ativo = (p?: PedidoIA | null) => !!p && (p.estado === 'fila' || p.estado === 'rodando')

export const useSituacaoIA = (vigiar = false) =>
  useQuery({
    queryKey: ['ia'],
    queryFn: () => api.get<SituacaoIA>('/ia'),
    refetchInterval: (q) => (vigiar || q.state.data?.fila.some(ativo) ? 2000 : false),
  })

/** Análise de um trabalho; acompanha o pedido enquanto ele roda. */
export function useAnalise(obraId: number) {
  const cliente = useQueryClient()
  return useQuery({
    queryKey: ['analise', obraId],
    queryFn: async () => {
      const r = await api.get<{ analise: AnaliseObra | null; pedido: PedidoIA | null }>(`/obras/${obraId}/analise`)
      if (r.pedido?.estado === 'pronto') cliente.invalidateQueries({ queryKey: ['hoje'] })
      return r
    },
    refetchInterval: (q) => (ativo(q.state.data?.pedido) ? 1500 : false),
  })
}

/** O resultado da obra para enviar a POST /obras. */
export const paraObra = (r: Recomendacao) => ({
  titulo: r.titulo,
  autores: r.autores.map((a) => a.nome).filter(Boolean),
  ano: r.ano ?? undefined,
  doi: r.doi ?? undefined,
  periodico: r.periodico ?? undefined,
  resumo: r.resumo ?? undefined,
  url: r.url ?? undefined,
  status_leitura: 'a ler' as const,
})

/** Tempo aproximado restante em texto curto. */
export function etapaPedido(p: PedidoIA): string {
  if (p.estado === 'fila') return 'Na fila…'
  return `${p.etapa ?? 'Pensando'} · ${Math.round(p.progresso * 100)}%`
}
