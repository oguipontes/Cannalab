// Tarefas, tela Hoje e projeto (tema, objetivos, plano): tipos e consultas.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import { type PedidoIA, ativo } from './ia'
import type { Marco } from './tipos'

export type Prioridade = 'alta' | 'media' | 'baixa'
export type Repetir = 'dia' | 'semana' | 'mes'

export interface Passo { id?: number; titulo: string; feito: number | boolean }

export interface Tarefa {
  id: number
  titulo: string
  notas: string | null
  prazo: string | null
  feita: number
  feita_em: string | null
  prioridade: Prioridade
  repetir: Repetir | null
  intervalo: number | null
  obra_id: number | null
  espaco_id: number | null
  marco_id: number | null
  origem: string
  obra: string | null
  espaco: string | null
  marco: string | null
  passos: Passo[]
  passos_total: number
  passos_feitos: number
  dias: number | null
  atrasada: boolean
}

export type TarefaForm = Partial<Omit<Tarefa, 'id'>> & { id?: number; titulo: string }

export interface Recomendacao {
  tipo: 'prazos' | 'leitura' | 'cultivo'
  nivel: 'alerta' | 'atencao' | 'info'
  titulo: string
  texto: string
  link: string | null
  acao: string | null
  chave: string
}

export interface Sugestao { titulo: string; motivo: string; prioridade: Prioridade }

export interface Projeto {
  tema: string
  descricao: string
  objetivos: string[]
  inicio: string
  fim: string
  nome: string | null
}

export interface DadosHoje {
  data: string
  tarefas: { atrasadas: Tarefa[]; hoje: Tarefa[]; semana: Tarefa[]; depois: Tarefa[]; sem_prazo: Tarefa[] }
  feitas_hoje: Tarefa[]
  resumo_tarefas: { pendentes: number; hoje: number; atrasadas: number; feitas_hoje: number }
  recomendacoes: Record<Recomendacao['tipo'], Recomendacao[]>
  sugestoes_ia: (PedidoIA & { resultado: { sugestoes: Sugestao[]; data: string } | null }) | null
  projeto: Projeto
}

export interface MarcoPlano { titulo: string; descricao?: string | null; inicio: string | null; fim: string | null; cor?: string | null; tarefas: { titulo: string; prioridade: Prioridade; prazo?: string | null }[] }
export interface Plano { resumo?: string; marcos: MarcoPlano[] }

export type MarcoProjeto = Marco & { data_inicio: string | null; origem: string; tarefas: Tarefa[] }

export interface DadosProjeto extends Projeto {
  marcos: MarcoProjeto[]
  rascunho: (PedidoIA & { resultado: Plano | null }) | null
  sem_marco: Tarefa[]
}

export const PRIORIDADES: Record<Prioridade, { rotulo: string; cor: string }> = {
  alta: { rotulo: 'Alta', cor: 'var(--vermelho)' },
  media: { rotulo: 'Média', cor: 'var(--amarelo)' },
  baixa: { rotulo: 'Baixa', cor: 'var(--azul)' },
}
const REPETICOES: Record<Repetir, [string, string]> = { dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'] }

export function textoRepetir(r: Repetir | null, n: number | null): string {
  if (!r) return ''
  const k = n ?? 1
  if (k > 1) return `A cada ${k} ${REPETICOES[r][1]}`
  return { dia: 'Todo dia', semana: 'Toda semana', mes: 'Todo mês' }[r]
}

/** Data local de hoje (+dias) em AAAA-MM-DD. */
export function diaISO(dias = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const useHoje = () =>
  useQuery({
    queryKey: ['hoje'],
    queryFn: () => api.get<DadosHoje>('/hoje'),
    refetchInterval: (q) => (ativo(q.state.data?.sugestoes_ia) ? 2000 : 60_000),
  })

export const useProjeto = () =>
  useQuery({
    queryKey: ['projeto'],
    queryFn: () => api.get<DadosProjeto>('/projeto'),
    refetchInterval: (q) => (ativo(q.state.data?.rascunho) ? 2000 : false),
  })

/** Depois de mexer em tarefas ou marcos: Hoje, Projeto e Início se atualizam. */
export function useAtualizarTarefas() {
  const cliente = useQueryClient()
  return () => {
    for (const chave of ['hoje', 'projeto', 'inicio', 'tarefas']) cliente.invalidateQueries({ queryKey: [chave] })
  }
}

/** Corpo para a API (só o que a API aceita). */
export function paraApiTarefa(t: TarefaForm) {
  return {
    titulo: t.titulo,
    notas: t.notas || null,
    prazo: t.prazo || null,
    prioridade: t.prioridade ?? 'media',
    repetir: t.repetir || null,
    intervalo: t.repetir ? (t.intervalo || 1) : null,
    obra_id: t.obra_id ?? null,
    espaco_id: t.espaco_id ?? null,
    marco_id: t.marco_id ?? null,
    passos: (t.passos ?? []).filter((p) => p.titulo.trim()).map((p) => ({ id: p.id, titulo: p.titulo.trim(), feito: !!p.feito })),
  }
}
