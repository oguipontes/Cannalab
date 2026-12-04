// Início = Hoje: suas tarefas e as recomendações do dia no topo; abaixo, o
// andamento do projeto (números, marcos, leitura, atividade e orçamento).
import clsx from 'clsx'
import { ArrowUpRight, BookOpen, CalendarClock, Check, FileText, Highlighter, Map as Mapa, Pencil, Plus, Trash2, Wallet, Zap } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { Anel, Botao, BotaoIcone, Campo, Cartao, Esqueleto, Modal, Progresso, Rotulo, SeletorCor } from '../../componentes/ui'
import { api } from '../../lib/api'
import { useConfiguracoes } from '../../lib/configuracoes'
import { useInvalidar } from '../../lib/consultas'
import { PALETA, STATUS, autoresCurto, dataCurta, numero, prazo, reais, relativo, saudacao } from '../../lib/formato'
import type { Inicio as DadosInicio, Marco } from '../../lib/tipos'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { useHoje } from '../../lib/tarefas'
import { Recomendacoes, Tarefas } from './Hoje'

export default function Inicio() {
  const { data, isLoading } = useQuery({ queryKey: ['inicio'], queryFn: () => api.get<DadosInicio>('/inicio') })
  const { data: hoje } = useHoje()
  const { config } = useConfiguracoes()
  const visiveis = new Set(config?.cartoes_inicio ?? ['numeros', 'marcos', 'continuar', 'atividade', 'orcamento', 'recentes'])
  const dataHoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  const r = hoje?.resumo_tarefas

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <header className="mb-7 flex items-end justify-between gap-4 anim-surgir">
          <div>
            <p className="text-[0.85rem] text-fraco first-letter:uppercase">{dataHoje}</p>
            <h1 className="mt-0.5 text-[1.9rem] font-semibold tracking-[-0.02em]">
              {saudacao()}{config?.nome_usuario ? `, ${config.nome_usuario.split(' ')[0]}` : ''}
            </h1>
            {r && (
              <p className="mt-1 text-[0.9rem] text-suave">
                {r.hoje + r.atrasadas === 0 ? (r.feitas_hoje ? `Tudo em dia: ${r.feitas_hoje} feita${r.feitas_hoje > 1 ? 's' : ''} hoje.` : 'Nada marcado para hoje.')
                  : `${r.hoje} para hoje${r.atrasadas ? `, ${r.atrasadas} atrasada${r.atrasadas > 1 ? 's' : ''}` : ''}${r.feitas_hoje ? ` · ${r.feitas_hoje} feita${r.feitas_hoje > 1 ? 's' : ''}` : ''}.`}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Link to="/projeto"><Botao icone={<Mapa size={15} />}>Projeto</Botao></Link>
            <Link to="/biblioteca?novo=1"><Botao variante="primario" icone={<Plus size={16} />}>Adicionar referência</Botao></Link>
          </div>
        </header>

        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
          <Tarefas dados={hoje} />
          <Recomendacoes dados={hoje} />
        </div>

        {isLoading || !data ? <EsqueletoInicio /> : (
          <div className="flex flex-col gap-4">
            {visiveis.has('numeros') && <Numeros dados={data} />}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
              {visiveis.has('marcos') && <Marcos dados={data.marcos} />}
              <div className="flex flex-col gap-4">
                {visiveis.has('continuar') && <ContinuarLendo dados={data} />}
                {visiveis.has('atividade') && <Atividade dados={data} />}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.35fr]">
              {visiveis.has('orcamento') && <ResumoOrcamento dados={data} />}
              {visiveis.has('recentes') && <Recentes dados={data} />}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function EsqueletoInicio() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Esqueleto key={i} className="h-[118px] !rounded-2xl" />)}</div>
      <div className="grid grid-cols-[1.35fr_1fr] gap-4"><Esqueleto className="h-72 !rounded-2xl" /><Esqueleto className="h-72 !rounded-2xl" /></div>
    </div>
  )
}

// --- Números principais -------------------------------------------------------
function Numeros({ dados }: { dados: DadosInicio }) {
  const t = dados.trabalhos
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Kpi para="/biblioteca" rotulo="Trabalhos salvos" valor={t.total} cor="var(--verde)" icone={<BookOpen size={15} />}
        rodape={t.novos_semana ? <span className="text-verde">+{t.novos_semana} nesta semana</span> : `${t.favoritos} favoritos`} />
      <Kpi para="/painel" rotulo="Leitura concluída" cor="var(--azul)" icone={<Check size={15} />}
        valor={<span className="flex items-center gap-3">{t.pct_lidos}%<Anel valor={t.pct_lidos} tamanho={34} espessura={4} cor="var(--azul)" /></span>}
        rodape={`${t.lidos} lidos · ${t.lendo} em andamento`} />
      <Kpi para="/biblioteca" rotulo="PDFs e anotações" cor="var(--lilas)" icone={<Highlighter size={15} />}
        valor={t.pdfs} rodape={`${t.anotacoes} destaques e notas`} />
      <Kpi para="/orcamento" rotulo="Orçamento (CAPEX)" cor="var(--pessego)" icone={<Wallet size={15} />}
        valor={reais(dados.orcamento.capex)} rodape={`${reais(dados.orcamento.opex_mensal)}/mês de operação`} />
    </div>
  )
}

function Kpi({ rotulo, valor, rodape, icone, cor, para }: { rotulo: string; valor: ReactNode; rodape: ReactNode; icone: ReactNode; cor: string; para: string }) {
  return (
    <Link to={para} className="cartao group relative flex flex-col overflow-hidden p-[calc(18px*var(--espaco))] transition-all hover:-translate-y-0.5 hover:border-linha-forte anim-surgir">
      <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full opacity-[0.09] blur-2xl" style={{ background: cor }} />
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[0.82rem] font-medium text-suave">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}>{icone}</span>
          {rotulo}
        </span>
        <ArrowUpRight size={14} className="text-fraco opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      <div className="mt-3 text-[1.75rem] font-semibold tabular-nums tracking-tight">{valor}</div>
      <div className="mt-1 text-[0.8rem] text-fraco">{rodape}</div>
    </Link>
  )
}

// --- Marcos (editáveis) -------------------------------------------------------
function Marcos({ dados }: { dados: DadosInicio['marcos'] }) {
  const [editando, setEditando] = useState<Partial<Marco> | null>(null)
  const invalidar = useInvalidar()
  const { erro } = useAvisos()

  async function salvar() {
    if (!editando) return
    const { id, titulo, descricao, data_prevista, progresso, cor } = editando
    const corpo = { titulo, descricao: descricao || null, data_prevista: data_prevista || null, progresso, cor }
    try {
      await (id ? api.patch(`/marcos/${id}`, corpo) : api.post('/marcos', corpo))
      invalidar.marcos(); setEditando(null)
    } catch (e) { erro(e) }
  }

  const mover = useMoverParaLixeira()
  async function excluir() {
    if (!editando?.id) return
    await mover(`/marcos/${editando.id}`, `O marco “${editando.titulo}”`, () => setEditando(null))
  }

  const progresso = async (m: Marco, valor: number) => { await api.patch(`/marcos/${m.id}`, { progresso: valor }); invalidar.marcos() }

  return (
    <Cartao titulo="Andamento do projeto" subtitulo={`${dados.concluidos} de ${dados.marcos.length} marcos concluídos`} className="anim-surgir"
      acao={<BotaoIcone titulo="Novo marco" onClick={() => setEditando({ titulo: '', progresso: 0, cor: PALETA[dados.marcos.length % PALETA.length] })}><Plus size={16} /></BotaoIcone>}>
      <div className="mb-5 flex items-center gap-4">
        <Anel valor={dados.progresso_geral} tamanho={64} espessura={7}><span className="text-[0.95rem] font-semibold tabular-nums">{dados.progresso_geral}%</span></Anel>
        <div className="min-w-0 flex-1">
          {dados.proximo ? (
            <>
              <p className="text-[0.78rem] uppercase tracking-wider text-fraco">Próximo marco</p>
              <p className="truncate font-semibold">{dados.proximo.titulo}</p>
              <p className={clsx('flex items-center gap-1.5 text-[0.85rem]', dados.proximo.atrasado ? 'text-vermelho' : 'text-suave')}>
                <CalendarClock size={13} /> {dataCurta(dados.proximo.data_prevista)} · {prazo(dados.proximo.dias_restantes)}
              </p>
            </>
          ) : dados.marcos.length ? <p className="text-suave">Todos os marcos concluídos. 🎉</p> : (
            <p className="text-[0.88rem] text-suave">Nenhum marco ainda. Crie um com <b>+</b> ou peça à IA um plano na página <Link to="/projeto" className="text-destaque hover:underline">Projeto</Link>.</p>
          )}
        </div>
      </div>

      <ol className="relative flex flex-col">
        {dados.marcos.map((m, i) => (
          <li key={m.id} className="group relative flex gap-3.5 pb-4 last:pb-0">
            {i < dados.marcos.length - 1 && <span className="absolute left-[9px] top-6 h-[calc(100%-18px)] w-px bg-linha-forte" />}
            <button type="button" title={m.progresso >= 100 ? 'Marcar como pendente' : 'Marcar como concluído'} onClick={() => progresso(m, m.progresso >= 100 ? 0 : 100)}
              className="relative z-[1] mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-2 transition-colors"
              style={{ borderColor: m.cor ?? 'var(--destaque)', background: m.progresso >= 100 ? (m.cor ?? 'var(--destaque)') : 'var(--superficie)' }}>
              {m.progresso >= 100 && <Check size={11} strokeWidth={3} className="text-black/70" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={clsx('truncate font-medium leading-tight', m.progresso >= 100 && 'text-suave line-through decoration-fraco')}>{m.titulo}</p>
                  <p className={clsx('mt-0.5 text-[0.78rem]', m.atrasado ? 'text-vermelho' : 'text-fraco')}>
                    {dataCurta(m.data_prevista)}{m.progresso < 100 && m.dias_restantes != null ? ` · ${prazo(m.dias_restantes)}` : ''}
                  </p>
                </div>
                <BotaoIcone titulo="Editar marco" className="!h-6 !w-6 opacity-0 group-hover:opacity-100" onClick={() => setEditando(m)}><Pencil size={12} /></BotaoIcone>
              </div>
              {m.progresso > 0 && m.progresso < 100 && <div className="mt-1.5 flex items-center gap-2"><Progresso valor={m.progresso} cor={m.cor} altura={4} /><span className="text-[0.72rem] tabular-nums text-fraco">{m.progresso}%</span></div>}
            </div>
          </li>
        ))}
      </ol>

      <Modal aberto={!!editando} aoFechar={() => setEditando(null)} titulo={editando?.id ? 'Editar marco' : 'Novo marco'} largura={460}
        rodape={<>
          {editando?.id && <Botao variante="perigo" icone={<Trash2 size={14} />} onClick={excluir} className="mr-auto">Excluir</Botao>}
          <Botao variante="fantasma" onClick={() => setEditando(null)}>Cancelar</Botao>
          <Botao variante="primario" onClick={salvar} disabled={!editando?.titulo?.trim()}>Salvar</Botao>
        </>}>
        {editando && (
          <div className="flex flex-col gap-4">
            <Rotulo texto="Título"><Campo value={editando.titulo ?? ''} onChange={(e) => setEditando({ ...editando, titulo: e.target.value })} placeholder="Ex.: Qualificação" /></Rotulo>
            <Rotulo texto="Descrição"><Campo value={editando.descricao ?? ''} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} placeholder="Opcional" /></Rotulo>
            <Rotulo texto="Data prevista"><Campo type="date" value={editando.data_prevista ?? ''} onChange={(e) => setEditando({ ...editando, data_prevista: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
            <Rotulo texto={`Progresso: ${editando.progresso ?? 0}%`}>
              <input type="range" min={0} max={100} step={5} value={editando.progresso ?? 0} onChange={(e) => setEditando({ ...editando, progresso: Number(e.target.value) })} className="accent-[var(--destaque)]" />
            </Rotulo>
            <Rotulo texto="Cor"><SeletorCor valor={editando.cor ?? null} aoMudar={(cor) => setEditando({ ...editando, cor })} cores={PALETA} /></Rotulo>
          </div>
        )}
      </Modal>
    </Cartao>
  )
}

// --- Continuar lendo ----------------------------------------------------------
function ContinuarLendo({ dados }: { dados: DadosInicio }) {
  const navegar = useNavigate()
  return (
    <Cartao titulo="Continuar lendo" className="anim-surgir" acao={<Link to="/biblioteca" className="text-[0.82rem] text-destaque hover:underline">Biblioteca</Link>}>
      {dados.continuar_lendo.length === 0 ? (
        <p className="py-3 text-[0.88rem] text-fraco">Nenhuma leitura em andamento. Abra um PDF na biblioteca para começar.</p>
      ) : (
        <div className="flex flex-col gap-1">
          {dados.continuar_lendo.map((o) => (
            <button key={o.id} type="button" onClick={() => navegar(`/biblioteca/${o.id}`)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[0.04]">
              <Anel valor={o.progresso ?? 0} tamanho={34} espessura={3.5} cor={STATUS.lendo.cor}><FileText size={13} className="text-suave" /></Anel>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.9rem] font-medium">{o.titulo}</p>
                <p className="truncate text-[0.78rem] text-fraco">{autoresCurto(o.autores)}{o.progresso != null ? ` · ${o.progresso}%` : ''}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </Cartao>
  )
}

// --- Atividade (8 semanas) ----------------------------------------------------
function Atividade({ dados }: { dados: DadosInicio }) {
  const max = Math.max(1, ...dados.atividade.map((a) => a.total))
  const soma = dados.atividade.reduce((s, a) => s + a.total, 0)
  return (
    <Cartao titulo="Ritmo" subtitulo={`${soma} trabalhos adicionados nas últimas 8 semanas`} className="anim-surgir">
      <div className="flex h-[74px] items-end gap-2">
        {dados.atividade.map((a) => (
          <div key={a.semana} className="group relative flex flex-1 flex-col items-center gap-1.5" title={`${a.total} ${a.semana === 0 ? 'nesta semana' : `há ${a.semana} sem.`}`}>
            <div className="w-full rounded-md transition-all group-hover:brightness-125"
              style={{ height: `${Math.max(6, (a.total / max) * 58)}px`, background: a.total ? (a.semana === 0 ? 'var(--destaque)' : 'color-mix(in srgb, var(--destaque) 45%, transparent)') : 'rgb(255 255 255 / 0.06)' }} />
            <span className="text-[0.65rem] text-fraco">{a.semana === 0 ? 'hoje' : `-${a.semana}s`}</span>
          </div>
        ))}
      </div>
    </Cartao>
  )
}

// --- Orçamento ----------------------------------------------------------------
function ResumoOrcamento({ dados }: { dados: DadosInicio }) {
  const o = dados.orcamento
  return (
    <Cartao titulo="Orçamento" subtitulo={`${o.itens} itens cotados`} className="anim-surgir" acao={<Link to="/orcamento" className="text-[0.82rem] text-destaque hover:underline">Abrir</Link>}>
      <div className="grid grid-cols-2 gap-3">
        <Mini rotulo="Investimento" valor={reais(o.capex)} />
        <Mini rotulo="Operação / mês" valor={reais(o.opex_mensal)} />
        <Mini rotulo="Custo anual" valor={reais(o.opex_mensal * 12)} />
        <Mini rotulo="Energia / mês" valor={<span className="flex items-center gap-1"><Zap size={14} className="text-amarelo" />{numero(o.energia_kwh_mes)} kWh</span>} />
      </div>
    </Cartao>
  )
}

function Mini({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5">
      <p className="text-[0.75rem] text-fraco">{rotulo}</p>
      <p className="mt-0.5 font-semibold tabular-nums">{valor}</p>
    </div>
  )
}

// --- Recentes -----------------------------------------------------------------
function Recentes({ dados }: { dados: DadosInicio }) {
  return (
    <Cartao titulo="Atualizados recentemente" className="anim-surgir">
      {dados.recentes.length === 0 ? (
        <p className="py-3 text-[0.88rem] text-fraco">Quando você adicionar trabalhos, eles aparecem aqui.</p>
      ) : (
        <div className="flex flex-col">
          {dados.recentes.map((o) => (
            <Link key={o.id} to={`/biblioteca/${o.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/[0.04]">
              <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: o.nicho?.cor ?? 'var(--superficie-3)' }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.9rem] font-medium">{o.titulo}</p>
                <p className="truncate text-[0.78rem] text-fraco">{autoresCurto(o.autores)}{o.ano ? ` · ${o.ano}` : ''}</p>
              </div>
              <span className="shrink-0 text-[0.75rem] text-fraco">{relativo(o.atualizado_em)}</span>
            </Link>
          ))}
        </div>
      )}
    </Cartao>
  )
}
