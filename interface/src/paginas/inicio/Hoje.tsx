// Topo do Início: tarefas do dia e recomendações (prazos, leitura, cultivo e IA).
import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { AlertTriangle, BookOpen, CalendarClock, ChevronDown, CircleAlert, EyeOff, Info, Loader2, Plus, Sparkles, Sprout, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { EditorTarefa, LinhaTarefa, NovaTarefa } from '../../componentes/Tarefas'
import { Botao, BotaoIcone, Cartao, Esqueleto, Progresso } from '../../componentes/ui'
import { api } from '../../lib/api'
import { ativo, etapaPedido, useSituacaoIA } from '../../lib/ia'
import { type DadosHoje, type Recomendacao, type Sugestao, type Tarefa, type TarefaForm, useAtualizarTarefas } from '../../lib/tarefas'

const GRUPOS: { chave: keyof DadosHoje['tarefas']; titulo: string; cor?: string }[] = [
  { chave: 'atrasadas', titulo: 'Atrasadas', cor: 'text-vermelho' },
  { chave: 'hoje', titulo: 'Hoje', cor: 'text-destaque' },
  { chave: 'semana', titulo: 'Próximos 7 dias' },
  { chave: 'depois', titulo: 'Mais adiante' },
  { chave: 'sem_prazo', titulo: 'Sem prazo' },
]

export function Tarefas({ dados }: { dados?: DadosHoje }) {
  const [editando, setEditando] = useState<TarefaForm | null>(null)
  const [verFeitas, setVerFeitas] = useState(false)
  const [verDepois, setVerDepois] = useState(false)
  const abrir = (t: Tarefa) => setEditando({ ...t })
  const total = dados ? GRUPOS.reduce((s, g) => s + dados.tarefas[g.chave].length, 0) : 0

  return (
    <Cartao titulo="Tarefas" subtitulo={dados ? `${dados.resumo_tarefas.pendentes} pendentes` : undefined} className="anim-surgir"
      acao={<BotaoIcone titulo="Nova tarefa com detalhes" onClick={() => setEditando({ titulo: '', prazo: null })}><Plus size={16} /></BotaoIcone>}>
      <NovaTarefa />
      {!dados ? (
        <div className="mt-4 flex flex-col gap-2">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-9" />)}</div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {total === 0 && dados.feitas_hoje.length === 0 && (
            <p className="py-4 text-center text-[0.86rem] text-fraco">Sem tarefas. Escreva acima o que precisa fazer, ou gere um plano na página Projeto.</p>
          )}
          {GRUPOS.map((g) => {
            const lista = dados.tarefas[g.chave]
            if (!lista.length) return null
            const recolher = (g.chave === 'depois' || g.chave === 'sem_prazo') && !verDepois && lista.length > 3
            return (
              <section key={g.chave}>
                <h4 className={clsx('mb-0.5 text-[0.72rem] font-semibold uppercase tracking-wider', g.cor ?? 'text-fraco')}>
                  {g.titulo} <span className="font-normal text-fraco">{lista.length}</span>
                </h4>
                {(recolher ? lista.slice(0, 3) : lista).map((t) => <LinhaTarefa key={t.id} tarefa={t} aoAbrir={abrir} />)}
                {recolher && <button type="button" className="ml-7 text-[0.8rem] text-destaque hover:underline" onClick={() => setVerDepois(true)}>Mostrar mais {lista.length - 3}</button>}
              </section>
            )
          })}
          {dados.feitas_hoje.length > 0 && (
            <section>
              <button type="button" onClick={() => setVerFeitas(!verFeitas)} className="flex items-center gap-1 text-[0.72rem] font-semibold uppercase tracking-wider text-fraco hover:text-suave">
                <ChevronDown size={13} className={clsx('transition-transform', !verFeitas && '-rotate-90')} />Feitas hoje <span className="font-normal">{dados.feitas_hoje.length}</span>
              </button>
              {verFeitas && dados.feitas_hoje.map((t) => <LinhaTarefa key={t.id} tarefa={t} aoAbrir={abrir} />)}
            </section>
          )}
        </div>
      )}
      <EditorTarefa tarefa={editando} aoFechar={() => setEditando(null)} />
    </Cartao>
  )
}

// --- Recomendações ----------------------------------------------------------------------
type Aba = 'tudo' | Recomendacao['tipo'] | 'ia'
const ABAS: { id: Aba; rotulo: string; icone: ReactNode }[] = [
  { id: 'tudo', rotulo: 'Tudo', icone: null },
  { id: 'prazos', rotulo: 'Prazos', icone: <CalendarClock size={12} /> },
  { id: 'leitura', rotulo: 'Leitura', icone: <BookOpen size={12} /> },
  { id: 'cultivo', rotulo: 'Cultivo', icone: <Sprout size={12} /> },
  { id: 'ia', rotulo: 'IA', icone: <Sparkles size={12} /> },
]
const NIVEL = {
  alerta: { icone: <CircleAlert size={15} />, cor: 'text-vermelho' },
  atencao: { icone: <AlertTriangle size={15} />, cor: 'text-amarelo' },
  info: { icone: <Info size={15} />, cor: 'text-azul' },
}

/** Recomendações dispensadas somem até o dia seguinte. */
function useDispensadas(data?: string) {
  const chave = `cannalab:dispensadas:${data}`
  const [lista, setLista] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(chave) ?? '[]') } catch { return [] } })
  const dispensar = (k: string) => {
    const nova = [...lista, k]
    setLista(nova)
    for (const x of Object.keys(localStorage)) if (x.startsWith('cannalab:dispensadas:') && x !== chave) localStorage.removeItem(x)
    localStorage.setItem(chave, JSON.stringify(nova))
  }
  return { dispensadas: new Set(lista), dispensar }
}

export function Recomendacoes({ dados }: { dados?: DadosHoje }) {
  const [aba, setAba] = useState<Aba>('tudo')
  const navegar = useNavigate()
  const { dispensadas, dispensar } = useDispensadas(dados?.data)
  const todas = dados ? [...dados.recomendacoes.prazos, ...dados.recomendacoes.leitura, ...dados.recomendacoes.cultivo].filter((r) => !dispensadas.has(r.chave)) : []
  const visiveis = aba === 'tudo' ? todas : todas.filter((r) => r.tipo === aba)
  const contagem = (a: Aba) => (a === 'tudo' ? todas.length : a === 'ia' ? (dados?.sugestoes_ia?.resultado?.sugestoes.length ?? 0) : todas.filter((r) => r.tipo === a).length)

  return (
    <Cartao titulo="Recomendações" subtitulo="O que merece atenção hoje" className="anim-surgir">
      <div className="mb-3 flex flex-wrap gap-1">
        {ABAS.map((a) => (
          <button key={a.id} type="button" onClick={() => setAba(a.id)}
            className={clsx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.78rem] transition-colors',
              aba === a.id ? 'bg-destaque/15 text-texto' : 'text-fraco hover:bg-white/[0.04] hover:text-suave')}>
            {a.icone}{a.rotulo}{contagem(a.id) > 0 && <span className="text-fraco">{contagem(a.id)}</span>}
          </button>
        ))}
      </div>
      {!dados ? <Esqueleto className="h-24" /> : aba === 'ia' ? <SugestoesIA dados={dados} /> : (
        <div className="flex flex-col gap-1">
          {visiveis.length === 0 && <p className="py-4 text-center text-[0.86rem] text-fraco">Nada pendente aqui. 🌱</p>}
          {visiveis.map((r) => (
            <div key={r.chave} className="group -mx-2 flex items-start gap-2.5 rounded-xl px-2 py-2 hover:bg-white/[0.03]">
              <span className={clsx('mt-0.5 shrink-0', NIVEL[r.nivel].cor)}>{NIVEL[r.nivel].icone}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.88rem] font-medium leading-snug">{r.titulo}</p>
                {r.texto && <p className="mt-0.5 text-[0.8rem] leading-snug text-suave">{r.texto}</p>}
                {r.link && <button type="button" onClick={() => navegar(r.link!)} className="mt-1 text-[0.8rem] text-destaque hover:underline">{r.acao ?? 'Abrir'} →</button>}
              </div>
              <BotaoIcone titulo="Dispensar até amanhã" className="!h-6 !w-6 opacity-0 group-hover:opacity-100" onClick={() => dispensar(r.chave)}><EyeOff size={12} /></BotaoIcone>
            </div>
          ))}
          {aba === 'tudo' && <BlocoIA dados={dados} aoVer={() => setAba('ia')} />}
        </div>
      )}
    </Cartao>
  )
}

/** Chamada para as sugestões da IA dentro de "Tudo". */
function BlocoIA({ dados, aoVer }: { dados: DadosHoje; aoVer: () => void }) {
  const s = dados.sugestoes_ia
  const n = s?.estado === 'pronto' ? s.resultado?.sugestoes.length ?? 0 : 0
  return (
    <button type="button" onClick={aoVer} className="-mx-2 mt-1 flex items-center gap-2.5 rounded-xl border border-dashed border-linha px-3 py-2.5 text-left text-[0.84rem] text-suave hover:border-destaque/40 hover:text-texto">
      <Sparkles size={15} className="shrink-0 text-destaque" />
      <span className="flex-1">{ativo(s) ? 'A IA está pensando nos próximos passos…' : n ? `${n} sugestões da IA para o seu projeto` : 'Pedir à IA sugestões de próximos passos'}</span>
      {ativo(s) && <Loader2 size={13} className="animate-spin" />}
    </button>
  )
}

function SugestoesIA({ dados }: { dados: DadosHoje }) {
  const s = dados.sugestoes_ia
  const cliente = useQueryClient()
  const atualizar = useAtualizarTarefas()
  const { data: ia } = useSituacaoIA()
  const { avisar, erro } = useAvisos()
  const [viradas, setViradas] = useState<string[]>([])

  async function pedir() {
    try { await api.post('/hoje/sugestoes'); cliente.invalidateQueries({ queryKey: ['hoje'] }) } catch (e) { erro(e) }
  }
  async function cancelar() {
    if (!s) return
    try { await api.post(`/ia/trabalhos/${s.id}/cancelar`); cliente.invalidateQueries({ queryKey: ['hoje'] }) } catch (e) { erro(e) }
  }
  async function virarTarefa(x: Sugestao) {
    try {
      await api.post('/tarefas', { titulo: x.titulo, prioridade: x.prioridade, notas: x.motivo || null, origem: 'ia' })
      setViradas((v) => [...v, x.titulo])
      atualizar()
      avisar('Virou tarefa')
    } catch (e) { erro(e) }
  }

  if (ativo(s)) {
    return (
      <div className="rounded-xl bg-white/[0.03] p-3.5">
        <div className="flex items-center gap-2 text-[0.88rem]">
          <Loader2 size={14} className="animate-spin text-destaque" /><span className="flex-1">A IA está olhando seu projeto</span>
          <BotaoIcone titulo="Cancelar" onClick={cancelar}><X size={14} /></BotaoIcone>
        </div>
        <Progresso valor={(s!.progresso ?? 0) * 100} altura={4} className="mt-2" />
        <p className="mt-1.5 text-[0.75rem] text-fraco">{etapaPedido(s!)}</p>
      </div>
    )
  }
  const lista = s?.estado === 'pronto' ? s.resultado?.sugestoes ?? [] : []
  return (
    <div className="flex flex-col gap-2">
      {ia && !ia.ligado && (
        <p className="rounded-xl bg-amarelo/10 px-3 py-2 text-[0.82rem] text-texto/90">
          A IA local não está rodando. <Link to="/configuracoes#ia" className="text-destaque hover:underline">Ver como ligar</Link>
        </p>
      )}
      {s?.estado === 'erro' && <p className="rounded-xl bg-vermelho/10 px-3 py-2 text-[0.82rem] text-vermelho">{s.erro}</p>}
      {lista.map((x) => (
        <div key={x.titulo} className="rounded-xl bg-white/[0.03] px-3 py-2.5">
          <p className="text-[0.88rem] font-medium leading-snug">{x.titulo}</p>
          {x.motivo && <p className="mt-0.5 text-[0.8rem] leading-snug text-suave">{x.motivo}</p>}
          <div className="mt-1.5">
            {viradas.includes(x.titulo)
              ? <span className="text-[0.78rem] text-verde">✓ Está nas suas tarefas</span>
              : <Botao pequeno icone={<Plus size={13} />} onClick={() => virarTarefa(x)}>Virar tarefa</Botao>}
          </div>
        </div>
      ))}
      {lista.length === 0 && s?.estado !== 'erro' && (
        <p className="py-2 text-[0.84rem] leading-relaxed text-suave">
          A IA lê seu tema, objetivos, marcos, tarefas e o que já está na biblioteca, e sugere até 5 próximos passos. Leva um ou dois minutos.
        </p>
      )}
      <div className="flex items-center gap-2">
        <Botao variante={lista.length ? 'secundario' : 'primario'} icone={<Sparkles size={14} />} onClick={pedir} disabled={ia ? !ia.ligado : false}>
          {lista.length ? 'Sugerir de novo' : 'Pedir sugestões'}
        </Botao>
        {s?.resultado?.data && <span className="text-[0.75rem] text-fraco">de {new Date(`${s.resultado.data}T12:00`).toLocaleDateString('pt-BR')}</span>}
      </div>
    </div>
  )
}
