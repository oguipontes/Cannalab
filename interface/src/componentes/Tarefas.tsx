// Tarefas: linha da lista, campo rápido e o editor completo (prazo, prioridade,
// repetição, ligação com trabalho/espaço/marco e passos). Usado no Hoje e no Projeto.
import clsx from 'clsx'
import { BookOpen, Box, CalendarDays, Check, Flag, GripVertical, ListChecks, Plus, Repeat, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAvisos } from './avisos'
import { AreaTexto, Botao, Campo, Modal, Rotulo, Segmentado, Seletor } from './ui'
import { api } from '../lib/api'
import { useObras } from '../lib/consultas'
import { dataCurta, prazo as textoPrazo } from '../lib/formato'
import { useMoverParaLixeira } from '../lib/lixeira'
import { useEspacos } from '../lib/simulacao'
import {
  PRIORIDADES, type Prioridade, type Repetir, type Tarefa, type TarefaForm, diaISO, paraApiTarefa, textoRepetir, useAtualizarTarefas,
} from '../lib/tarefas'
import type { ResumoMarcos } from '../lib/tipos'

/** Concluir/desfazer com aviso (e "Desfazer"). */
function useConcluir() {
  const atualizar = useAtualizarTarefas()
  const { avisar, erro } = useAvisos()
  return async (t: Tarefa, feita = !t.feita) => {
    try {
      const r = await api.post<{ proxima: Tarefa | null }>(`/tarefas/${t.id}/concluir`, undefined, { feita })
      atualizar()
      if (feita) {
        avisar(r.proxima ? `Feito! Próxima: ${dataCurta(r.proxima.prazo)}` : 'Tarefa concluída', 'sucesso', {
          rotulo: 'Desfazer',
          fazer: async () => {
            await api.post(`/tarefas/${t.id}/concluir`, undefined, { feita: false })
            if (r.proxima) await api.delete(`/tarefas/${r.proxima.id}`)
            atualizar()
          },
        })
      }
    } catch (e) { erro(e) }
  }
}

function Caixa({ marcada, cor, onClick, titulo }: { marcada: boolean; cor?: string; onClick: () => void; titulo: string }) {
  return (
    <button type="button" title={titulo} aria-label={titulo} onClick={(e) => { e.stopPropagation(); onClick() }}
      className={clsx('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.8px] transition-all hover:scale-110',
        marcada ? 'border-transparent bg-destaque' : 'hover:bg-white/5')}
      style={{ borderColor: marcada ? undefined : cor ?? 'var(--linha-forte)' }}>
      {marcada && <Check size={11} strokeWidth={3} className="text-destaque-texto" />}
    </button>
  )
}

export function LinhaTarefa({ tarefa: t, aoAbrir, semMarco }: { tarefa: Tarefa; aoAbrir: (t: Tarefa) => void; semMarco?: boolean }) {
  const concluir = useConcluir()
  const navegar = useNavigate()
  const feita = !!t.feita
  const ligacoes = [
    t.obra_id && { icone: <BookOpen size={11} />, texto: t.obra, para: `/biblioteca/${t.obra_id}` },
    t.espaco_id && { icone: <Box size={11} />, texto: t.espaco, para: `/simulacao?espaco=${t.espaco_id}` },
    !semMarco && t.marco_id && { icone: <Flag size={11} />, texto: t.marco, para: '/projeto' },
  ].filter(Boolean) as { icone: React.ReactNode; texto: string | null; para: string }[]

  return (
    <div role="button" tabIndex={0} onClick={() => aoAbrir(t)} onKeyDown={(e) => e.key === 'Enter' && aoAbrir(t)}
      className="group -mx-2 flex cursor-default items-start gap-3 rounded-xl px-2 py-2 hover:bg-white/[0.04]">
      <span className="mt-[3px]"><Caixa marcada={feita} cor={t.prioridade === 'alta' ? PRIORIDADES.alta.cor : undefined} titulo={feita ? 'Desmarcar' : 'Concluir'}
        onClick={() => concluir(t)} /></span>
      <div className="min-w-0 flex-1">
        <p className={clsx('text-[0.92rem] leading-snug', feita && 'text-fraco line-through decoration-fraco')}>{t.titulo}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[0.75rem] text-fraco">
          {t.prazo && (
            <span className={clsx('inline-flex items-center gap-1', t.atrasada && 'text-vermelho', t.dias === 0 && !feita && 'text-destaque')}>
              <CalendarDays size={11} />{t.dias != null && Math.abs(t.dias) <= 7 ? textoPrazo(t.dias) : dataCurta(t.prazo)}
            </span>
          )}
          {t.prioridade !== 'media' && !feita && (
            <span className="inline-flex items-center gap-1" style={{ color: PRIORIDADES[t.prioridade].cor }}><Flag size={11} />{PRIORIDADES[t.prioridade].rotulo}</span>
          )}
          {t.repetir && <span className="inline-flex items-center gap-1"><Repeat size={11} />{textoRepetir(t.repetir, t.intervalo)}</span>}
          {t.passos_total > 0 && <span className="inline-flex items-center gap-1"><ListChecks size={11} />{t.passos_feitos}/{t.passos_total}</span>}
          {ligacoes.map((l) => (
            <button key={l.para} type="button" onClick={(e) => { e.stopPropagation(); navegar(l.para) }}
              className="inline-flex max-w-[220px] items-center gap-1 rounded-md hover:text-texto">
              {l.icone}<span className="truncate">{l.texto}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Campo "Nova tarefa" com escolha rápida do prazo. Enter salva. */
export function NovaTarefa({ padrao, marcoId, placeholder = 'Nova tarefa… (Enter para salvar)' }: { padrao?: string | null; marcoId?: number; placeholder?: string }) {
  const [titulo, setTitulo] = useState('')
  const [quando, setQuando] = useState<string | null>(padrao === undefined ? diaISO() : padrao)
  const atualizar = useAtualizarTarefas()
  const { erro } = useAvisos()
  async function salvar() {
    if (!titulo.trim()) return
    try {
      await api.post('/tarefas', { titulo: titulo.trim(), prazo: quando, marco_id: marcoId ?? null })
      setTitulo('')
      atualizar()
    } catch (e) { erro(e) }
  }
  const opcoes: [string, string | null][] = [['Hoje', diaISO()], ['Amanhã', diaISO(1)], ['Em 7 dias', diaISO(7)], ['Sem prazo', null]]
  return (
    <div className="rounded-xl border border-linha bg-superficie-2 focus-within:border-destaque/60">
      <div className="flex items-center gap-2 px-3">
        <Plus size={15} className="shrink-0 text-fraco" />
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={placeholder} data-nova-tarefa
          onKeyDown={(e) => { if (e.key === 'Enter') salvar() }}
          className="h-10 min-w-0 flex-1 bg-transparent text-[0.92rem] placeholder:text-fraco focus:outline-none" />
      </div>
      {titulo.trim() && (
        <div className="flex flex-wrap items-center gap-1 border-t border-linha px-2.5 py-1.5">
          {opcoes.map(([rot, v]) => (
            <button key={rot} type="button" onClick={() => setQuando(v)}
              className={clsx('rounded-full px-2.5 py-0.5 text-[0.76rem]', quando === v ? 'bg-destaque/15 text-texto' : 'text-fraco hover:text-suave')}>{rot}</button>
          ))}
          <input type="date" value={quando ?? ''} onChange={(e) => setQuando(e.target.value || null)} className="ml-1 h-6 rounded-md bg-transparent px-1 text-[0.76rem] text-suave [color-scheme:dark]" />
          <Botao pequeno variante="primario" className="ml-auto" onClick={salvar}>Adicionar</Botao>
        </div>
      )}
    </div>
  )
}

/** Editor completo de uma tarefa (nova ou existente). */
export function EditorTarefa({ tarefa, aoFechar }: { tarefa: TarefaForm | null; aoFechar: () => void }) {
  return (
    <Modal aberto={!!tarefa} aoFechar={aoFechar} titulo={tarefa?.id ? 'Tarefa' : 'Nova tarefa'} largura={560}>
      {tarefa && <FormTarefa key={tarefa.id ?? 'nova'} inicial={tarefa} aoFechar={aoFechar} />}
    </Modal>
  )
}

function FormTarefa({ inicial, aoFechar }: { inicial: TarefaForm; aoFechar: () => void }) {
  const [t, setT] = useState<TarefaForm>({ prioridade: 'media', passos: [], ...inicial })
  const [passo, setPasso] = useState('')
  const atualizar = useAtualizarTarefas()
  const { erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const { data: obras } = useObras({ ordem: 'titulo' })
  const { data: espacos } = useEspacos()
  const { data: marcos } = useQuery({ queryKey: ['marcos'], queryFn: () => api.get<ResumoMarcos>('/marcos') })
  const mudar = (campos: Partial<TarefaForm>) => setT((x) => ({ ...x, ...campos }))
  const passos = t.passos ?? []

  async function salvar() {
    if (!t.titulo.trim()) return
    const corpo = paraApiTarefa({ ...t, passos: passo.trim() ? [...passos, { titulo: passo, feito: false }] : passos })
    try {
      await (t.id ? api.patch(`/tarefas/${t.id}`, corpo) : api.post('/tarefas', corpo))
      atualizar()
      aoFechar()
    } catch (e) { erro(e) }
  }
  async function excluir() {
    await mover(`/tarefas/${t.id}`, 'A tarefa', () => { atualizar(); aoFechar() })
  }
  const addPasso = () => { if (passo.trim()) { mudar({ passos: [...passos, { titulo: passo.trim(), feito: false }] }); setPasso('') } }

  return (
    <div className="flex flex-col gap-4" onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) salvar() }}>
      <Campo value={t.titulo} onChange={(e) => mudar({ titulo: e.target.value })} placeholder="O que precisa ser feito?" className="!h-10 text-[1rem] font-medium" />

      <div className="grid grid-cols-2 gap-3">
        <Rotulo texto="Prazo">
          <div className="flex gap-1.5">
            <Campo type="date" value={t.prazo ?? ''} onChange={(e) => mudar({ prazo: e.target.value || null })} className="[color-scheme:dark]" />
            {t.prazo && <button type="button" className="text-fraco hover:text-texto" title="Sem prazo" onClick={() => mudar({ prazo: null })}><X size={14} /></button>}
          </div>
        </Rotulo>
        {/* div (não label): dentro de um label, o 1º botão herdaria o texto do grupo como nome */}
        <div role="group" aria-label="Prioridade" className="flex flex-col gap-1.5">
          <span className="text-[0.8rem] font-medium text-suave">Prioridade</span>
          <Segmentado<Prioridade> valor={t.prioridade ?? 'media'} aoMudar={(p) => mudar({ prioridade: p })}
            opcoes={(['alta', 'media', 'baixa'] as Prioridade[]).map((p) => ({ valor: p, rotulo: <><Flag size={12} style={{ color: PRIORIDADES[p].cor }} />{PRIORIDADES[p].rotulo}</> }))} />
        </div>
      </div>

      <Rotulo texto="Repetir" dica="ao concluir, a próxima aparece sozinha">
        <div className="flex items-center gap-2">
          <Seletor valor={t.repetir ?? ''} aoMudar={(v) => mudar({ repetir: (v || null) as Repetir | null, prazo: t.prazo ?? (v ? diaISO() : null) })} className="!w-[150px]"
            opcoes={[{ valor: '', rotulo: 'Não repete' }, { valor: 'dia', rotulo: 'Diariamente' }, { valor: 'semana', rotulo: 'Semanalmente' }, { valor: 'mes', rotulo: 'Mensalmente' }]} />
          {t.repetir && <>
            <span className="text-[0.85rem] text-suave">a cada</span>
            <Campo type="number" min={1} max={365} value={t.intervalo ?? 1} onChange={(e) => mudar({ intervalo: Math.max(1, Number(e.target.value) || 1) })} className="!w-[70px]" />
            <span className="text-[0.85rem] text-suave">{textoRepetir(t.repetir, t.intervalo ?? 1)}</span>
          </>}
        </div>
      </Rotulo>

      <div>
        <p className="mb-1.5 text-[0.8rem] font-medium text-suave">Ligada a <span className="font-normal text-fraco">(abre com um clique)</span></p>
        <div className="grid grid-cols-3 gap-2">
          <Seletor valor={String(t.obra_id ?? '')} aoMudar={(v) => mudar({ obra_id: v ? Number(v) : null })}
            opcoes={[{ valor: '', rotulo: 'Trabalho…' }, ...(obras ?? []).map((o) => ({ valor: String(o.id), rotulo: o.titulo.slice(0, 70) }))]} />
          <Seletor valor={String(t.espaco_id ?? '')} aoMudar={(v) => mudar({ espaco_id: v ? Number(v) : null })}
            opcoes={[{ valor: '', rotulo: 'Espaço…' }, ...(espacos ?? []).map((e) => ({ valor: String(e.id), rotulo: e.nome }))]} />
          <Seletor valor={String(t.marco_id ?? '')} aoMudar={(v) => mudar({ marco_id: v ? Number(v) : null })}
            opcoes={[{ valor: '', rotulo: 'Marco…' }, ...(marcos?.marcos ?? []).map((m) => ({ valor: String(m.id), rotulo: m.titulo }))]} />
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[0.8rem] font-medium text-suave">Passos {passos.length > 0 && <span className="font-normal text-fraco">{passos.filter((p) => p.feito).length}/{passos.length}</span>}</p>
        <div className="flex flex-col gap-0.5">
          {passos.map((p, i) => (
            <div key={p.id ?? `n${i}`} className="group flex items-center gap-2.5 rounded-lg px-1 py-1 hover:bg-white/[0.03]">
              <GripVertical size={12} className="text-fraco/40" />
              <Caixa marcada={!!p.feito} titulo="Marcar passo" onClick={() => mudar({ passos: passos.map((x, j) => (j === i ? { ...x, feito: !x.feito } : x)) })} />
              <input value={p.titulo} onChange={(e) => mudar({ passos: passos.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)) })}
                className={clsx('min-w-0 flex-1 bg-transparent text-[0.9rem] focus:outline-none', p.feito && 'text-fraco line-through')} />
              <button type="button" className="text-fraco opacity-0 hover:text-vermelho group-hover:opacity-100" aria-label="Remover passo"
                onClick={() => mudar({ passos: passos.filter((_, j) => j !== i) })}><X size={13} /></button>
            </div>
          ))}
          <div className="flex items-center gap-2.5 px-1 py-1">
            <Plus size={13} className="ml-[18px] text-fraco" />
            <input value={passo} onChange={(e) => setPasso(e.target.value)} placeholder="Adicionar passo (Enter)"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); addPasso() } }}
              className="min-w-0 flex-1 bg-transparent text-[0.9rem] placeholder:text-fraco focus:outline-none" />
          </div>
        </div>
      </div>

      <Rotulo texto="Notas">
        <AreaTexto value={t.notas ?? ''} onChange={(e) => mudar({ notas: e.target.value })} rows={2} className="min-h-14 text-[0.88rem]" placeholder="Opcional" />
      </Rotulo>

      <div className="-mx-5 -mb-5 mt-1 flex items-center gap-2 border-t border-linha px-5 py-3">
        {t.id && <Botao variante="perigo" icone={<Trash2 size={14} />} onClick={excluir}>Excluir</Botao>}
        <div className="flex-1" />
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={salvar} disabled={!t.titulo.trim()}>Salvar</Botao>
      </div>
    </div>
  )
}
