// Projeto: tema, objetivos e período; a IA propõe um plano (marcos + tarefas) que você
// revisa antes de aceitar; a linha do tempo mostra os marcos e, ao clicar, as tarefas.
import { useQueryClient } from '@tanstack/react-query'
import { Check, Flag, Loader2, Pencil, Plus, Settings, Sparkles, Target, Trash2, Wand2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { EditorTarefa, LinhaTarefa, NovaTarefa } from '../../componentes/Tarefas'
import { AreaTexto, Botao, BotaoIcone, Cabecalho, Campo, Cartao, Esqueleto, Modal, Progresso, Rotulo, SeletorCor } from '../../componentes/ui'
import { api } from '../../lib/api'
import { useInvalidar } from '../../lib/consultas'
import { PALETA, dataCurta, prazo } from '../../lib/formato'
import { ativo, etapaPedido, useSituacaoIA } from '../../lib/ia'
import { useMoverParaLixeira } from '../../lib/lixeira'
import {
  type DadosProjeto, type MarcoPlano, type MarcoProjeto, PRIORIDADES, type Plano, type Prioridade, type TarefaForm, useAtualizarTarefas, useProjeto,
} from '../../lib/tarefas'
import { LinhaDoTempo } from './LinhaDoTempo'

export default function Projeto() {
  const { data, isLoading } = useProjeto()
  const [editarTema, setEditarTema] = useState(false)

  if (isLoading || !data) {
    return <div className="mx-auto max-w-[1180px] px-8 py-8"><Esqueleto className="mb-4 h-10 w-60" /><Esqueleto className="h-48 !rounded-2xl" /></div>
  }
  const semTema = !data.tema
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Cabecalho titulo="Projeto" subtitulo="Do tema às tarefas da semana: o caminho inteiro em um lugar." />
        <div className="flex flex-col gap-4">
          {semTema || editarTema
            ? <FormTema dados={data} aoTerminar={semTema ? undefined : () => setEditarTema(false)} />
            : <ResumoTema dados={data} aoEditar={() => setEditarTema(true)} />}
          <PlanoIA dados={data} />
          <Cronograma dados={data} />
        </div>
      </div>
    </div>
  )
}

// --- Tema, objetivos e período -----------------------------------------------------------
function ResumoTema({ dados, aoEditar }: { dados: DadosProjeto; aoEditar: () => void }) {
  return (
    <Cartao className="anim-surgir">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-destaque/12 text-destaque"><Target size={19} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">Tema</p>
          <h2 className="text-[1.15rem] font-semibold leading-snug">{dados.tema}</h2>
          {dados.descricao && <p className="mt-1 text-[0.88rem] leading-relaxed text-suave">{dados.descricao}</p>}
          {dados.objetivos.length > 0 && (
            <ol className="mt-3 flex flex-col gap-1">
              {dados.objetivos.map((o, i) => (
                <li key={i} className="flex gap-2 text-[0.88rem]"><span className="w-4 shrink-0 tabular-nums text-fraco">{i + 1}.</span>{o}</li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-[0.8rem] text-fraco">{dataCurta(dados.inicio)} → {dataCurta(dados.fim)}</p>
        </div>
        <Botao pequeno icone={<Pencil size={13} />} onClick={aoEditar}>Editar</Botao>
      </div>
    </Cartao>
  )
}

function FormTema({ dados, aoTerminar }: { dados: DadosProjeto; aoTerminar?: () => void }) {
  const [f, setF] = useState({ tema: dados.tema, descricao: dados.descricao, objetivos: dados.objetivos.length ? dados.objetivos : [''], inicio: dados.inicio, fim: dados.fim })
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  async function salvar() {
    try {
      const r = await api.patch<DadosProjeto>('/projeto', {
        projeto_tema: f.tema.trim(), projeto_descricao: f.descricao.trim(), projeto_objetivos: f.objetivos.filter((o) => o.trim()),
        projeto_inicio: f.inicio || null, projeto_fim: f.fim || null,
      })
      cliente.setQueryData(['projeto'], r)
      cliente.invalidateQueries({ queryKey: ['configuracoes'] })
      cliente.invalidateQueries({ queryKey: ['hoje'] })
      avisar('Projeto salvo')
      aoTerminar?.()
    } catch (e) { erro(e) }
  }
  const objetivo = (i: number, v: string) => setF({ ...f, objetivos: f.objetivos.map((o, j) => (j === i ? v : o)) })
  // Enter num objetivo cria o próximo e leva o cursor para ele
  const [focar, setFocar] = useState<number | null>(null)
  useEffect(() => {
    if (focar == null) return
    document.querySelector<HTMLInputElement>(`[data-objetivo="${focar}"]`)?.focus()
    setFocar(null)
  }, [focar])
  return (
    <Cartao titulo={aoTerminar ? 'Editar tema e objetivos' : 'Comece pelo tema'} subtitulo={aoTerminar ? undefined : 'Com o tema e os objetivos, a IA quebra o trabalho em marcos e tarefas.'} className="anim-surgir">
      <div className="flex flex-col gap-4">
        <Rotulo texto="Tema"><Campo value={f.tema} onChange={(e) => setF({ ...f, tema: e.target.value })} placeholder="Ex.: Viabilidade do cultivo indoor de cannabis medicinal com LED" /></Rotulo>
        <Rotulo texto="Descrição" dica="opcional: o que você quer descobrir, para quem, com quais limites">
          <AreaTexto value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} rows={3} />
        </Rotulo>
        <div>
          <p className="mb-1.5 text-[0.8rem] font-medium text-suave">Objetivos</p>
          <div className="flex flex-col gap-1.5">
            {f.objetivos.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-4 text-right text-[0.82rem] tabular-nums text-fraco">{i + 1}.</span>
                <Campo data-objetivo={i} value={o} onChange={(e) => objetivo(i, e.target.value)} placeholder={i === 0 ? 'Ex.: Revisar a literatura sobre espectro de luz' : 'Outro objetivo'}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setF({ ...f, objetivos: [...f.objetivos.slice(0, i + 1), '', ...f.objetivos.slice(i + 1)] }); setFocar(i + 1) } }} />
                {f.objetivos.length > 1 && <BotaoIcone titulo="Remover" onClick={() => setF({ ...f, objetivos: f.objetivos.filter((_, j) => j !== i) })}><X size={14} /></BotaoIcone>}
              </div>
            ))}
            <button type="button" className="ml-6 self-start text-[0.82rem] text-destaque hover:underline" onClick={() => { setF({ ...f, objetivos: [...f.objetivos, ''] }); setFocar(f.objetivos.length) }}>+ Objetivo</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Rotulo texto="Início"><Campo type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
          <Rotulo texto="Entrega final"><Campo type="date" value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
        </div>
        <div className="flex justify-end gap-2">
          {aoTerminar && <Botao variante="fantasma" onClick={aoTerminar}>Cancelar</Botao>}
          <Botao variante="primario" onClick={salvar} disabled={!f.tema.trim()}>Salvar</Botao>
        </div>
      </div>
    </Cartao>
  )
}

// --- Plano gerado pela IA -----------------------------------------------------------------
function PlanoIA({ dados }: { dados: DadosProjeto }) {
  const r = dados.rascunho
  const cliente = useQueryClient()
  const { data: ia } = useSituacaoIA()
  const { erro } = useAvisos()
  const atualizar = () => cliente.invalidateQueries({ queryKey: ['projeto'] })

  async function gerar() {
    try { await api.post('/projeto/plano'); atualizar() } catch (e) { erro(e) }
  }
  async function cancelar() {
    if (r) try { await api.post(`/ia/trabalhos/${r.id}/cancelar`); atualizar() } catch (e) { erro(e) }
  }

  if (r?.estado === 'pronto' && r.resultado) return <RevisarPlano plano={r.resultado} dados={dados} />

  return (
    <Cartao className="anim-surgir">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lilas/15 text-lilas"><Wand2 size={19} /></div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Plano com IA</p>
          <p className="text-[0.85rem] leading-snug text-suave">
            {ativo(r) ? etapaPedido(r!) : 'A IA quebra o tema em marcos e tarefas dentro do seu período. Você revisa e edita antes de aceitar; os marcos atuais continuam.'}
          </p>
          {ativo(r) && <Progresso valor={(r!.progresso ?? 0) * 100} altura={4} className="mt-2 max-w-md" />}
          {r?.estado === 'erro' && <p className="mt-1 text-[0.82rem] text-vermelho">{r.erro}</p>}
          {ia && !ia.ligado && !ativo(r) && (
            <p className="mt-1 flex items-center gap-1 text-[0.82rem] text-amarelo"><Settings size={12} />
              A IA local não está rodando. <Link to="/configuracoes#ia" className="text-destaque hover:underline">Ver como ligar</Link></p>
          )}
        </div>
        {ativo(r)
          ? <Botao icone={<X size={14} />} onClick={cancelar}>Cancelar</Botao>
          : <Botao variante="primario" icone={<Sparkles size={15} />} onClick={gerar} disabled={!dados.tema || (ia ? !ia.ligado : false)}>
              {dados.marcos.length ? 'Gerar novo plano' : 'Gerar plano'}
            </Botao>}
      </div>
    </Cartao>
  )
}

function RevisarPlano({ plano, dados }: { plano: Plano; dados: DadosProjeto }) {
  const [marcos, setMarcos] = useState<MarcoPlano[]>(plano.marcos)
  const [salvando, setSalvando] = useState(false)
  const cliente = useQueryClient()
  const atualizar = useAtualizarTarefas()
  const { avisar, erro } = useAvisos()
  useEffect(() => setMarcos(plano.marcos), [plano])
  const mudar = (i: number, campos: Partial<MarcoPlano>) => setMarcos((ms) => ms.map((m, j) => (j === i ? { ...m, ...campos } : m)))
  const total = marcos.reduce((s, m) => s + m.tarefas.length, 0)

  async function aceitar() {
    setSalvando(true)
    try {
      const r = await api.post<{ marcos: number; tarefas: number }>('/projeto/plano/aceitar', {
        marcos: marcos.filter((m) => m.titulo.trim()).map((m, i) => ({ ...m, cor: m.cor ?? PALETA[i % PALETA.length], tarefas: m.tarefas.filter((t) => t.titulo.trim()) })),
      })
      atualizar()
      cliente.invalidateQueries({ queryKey: ['marcos'] })
      avisar(`Plano aceito: ${r.marcos} marcos e ${r.tarefas} tarefas`)
    } catch (e) { erro(e) } finally { setSalvando(false) }
  }
  async function descartar() {
    try { await api.delete('/projeto/plano'); cliente.invalidateQueries({ queryKey: ['projeto'] }) } catch (e) { erro(e) }
  }

  return (
    <Cartao titulo={<span className="flex items-center gap-2"><Sparkles size={15} className="text-lilas" />Rascunho do plano</span>}
      subtitulo={`${marcos.length} marcos e ${total} tarefas. Edite o que quiser; nada muda até você aceitar.`} className="anim-surgir border-lilas/30"
      acao={<div className="flex gap-2"><Botao variante="fantasma" onClick={descartar}>Descartar</Botao>
        <Botao variante="primario" icone={salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />} disabled={salvando || !marcos.length} onClick={aceitar}>Aceitar plano</Botao></div>}>
      {plano.resumo && <p className="mb-4 text-[0.88rem] leading-relaxed text-suave">{plano.resumo}</p>}
      <div className="mb-5 rounded-xl bg-white/[0.02] p-3">
        <LinhaDoTempo inicio={dados.inicio} fim={dados.fim}
          faixas={marcos.map((m, i) => ({ chave: i, titulo: m.titulo || 'Sem título', inicio: m.inicio, fim: m.fim, cor: m.cor ?? PALETA[i % PALETA.length], detalhe: `${m.tarefas.length} tarefas` }))} />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {marcos.map((m, i) => (
          <div key={i} className="rounded-xl border border-linha p-3">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: m.cor ?? PALETA[i % PALETA.length] }} />
              <input value={m.titulo} onChange={(e) => mudar(i, { titulo: e.target.value })} className="min-w-0 flex-1 bg-transparent font-medium focus:outline-none" />
              <BotaoIcone titulo="Tirar este marco" className="!h-6 !w-6" onClick={() => setMarcos(marcos.filter((_, j) => j !== i))}><Trash2 size={12} /></BotaoIcone>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[0.78rem]">
              <input type="date" value={m.inicio ?? ''} onChange={(e) => mudar(i, { inicio: e.target.value || null })} className="rounded-md bg-superficie-2 px-1.5 py-0.5 text-suave [color-scheme:dark]" />
              <span className="text-fraco">→</span>
              <input type="date" value={m.fim ?? ''} onChange={(e) => mudar(i, { fim: e.target.value || null })} className="rounded-md bg-superficie-2 px-1.5 py-0.5 text-suave [color-scheme:dark]" />
            </div>
            <ul className="mt-2 flex flex-col gap-0.5">
              {m.tarefas.map((t, k) => (
                <li key={k} className="group flex items-center gap-2">
                  <button type="button" title={`Prioridade ${PRIORIDADES[t.prioridade].rotulo}. Clique para trocar`}
                    onClick={() => mudar(i, { tarefas: m.tarefas.map((x, z) => (z === k ? { ...x, prioridade: ({ alta: 'media', media: 'baixa', baixa: 'alta' } as Record<Prioridade, Prioridade>)[x.prioridade] } : x)) })}>
                    <Flag size={11} style={{ color: PRIORIDADES[t.prioridade].cor }} />
                  </button>
                  <input value={t.titulo} onChange={(e) => mudar(i, { tarefas: m.tarefas.map((x, z) => (z === k ? { ...x, titulo: e.target.value } : x)) })}
                    className="min-w-0 flex-1 bg-transparent text-[0.85rem] focus:outline-none" />
                  <button type="button" className="text-fraco opacity-0 hover:text-vermelho group-hover:opacity-100" aria-label="Tirar tarefa"
                    onClick={() => mudar(i, { tarefas: m.tarefas.filter((_, z) => z !== k) })}><X size={12} /></button>
                </li>
              ))}
              <li>
                <button type="button" className="ml-5 text-[0.8rem] text-destaque hover:underline"
                  onClick={() => mudar(i, { tarefas: [...m.tarefas, { titulo: '', prioridade: 'media' }] })}>+ Tarefa</button>
              </li>
            </ul>
          </div>
        ))}
      </div>
    </Cartao>
  )
}

// --- Linha do tempo com os marcos reais ----------------------------------------------------
function Cronograma({ dados }: { dados: DadosProjeto }) {
  const [aberto, setAberto] = useState<number | null>(null)
  const [editando, setEditando] = useState<Partial<MarcoProjeto> | null>(null)
  const [tarefa, setTarefa] = useState<TarefaForm | null>(null)
  const marco = dados.marcos.find((m) => m.id === aberto)

  const extra = marco && (
    <div className="mb-2 ml-2 mt-1 rounded-xl border border-linha bg-superficie/60 p-3 anim-surgir">
      <div className="mb-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[0.82rem] text-suave">
            {dataCurta(marco.data_inicio)} → {dataCurta(marco.data_prevista)}{marco.dias_restantes != null && marco.progresso < 100 ? ` · ${prazo(marco.dias_restantes)}` : ''}
          </p>
          {marco.descricao && <p className="text-[0.82rem] text-fraco">{marco.descricao}</p>}
        </div>
        <Botao pequeno icone={<Pencil size={12} />} onClick={() => setEditando(marco)}>Editar marco</Botao>
      </div>
      {marco.tarefas.map((t) => <LinhaTarefa key={t.id} tarefa={t} semMarco aoAbrir={(x) => setTarefa({ ...x })} />)}
      {marco.tarefas.length === 0 && <p className="py-1 text-[0.82rem] text-fraco">Nenhuma tarefa neste marco.</p>}
      <div className="mt-2"><NovaTarefa padrao={marco.data_prevista} marcoId={marco.id} placeholder={`Nova tarefa em “${marco.titulo}”…`} /></div>
    </div>
  )

  return (
    <Cartao titulo="Linha do tempo" subtitulo={dados.marcos.length ? 'Clique num marco para ver e editar as tarefas. Bordas tracejadas = datas estimadas.' : undefined} className="anim-surgir"
      acao={<Botao pequeno icone={<Plus size={13} />} onClick={() => setEditando({ titulo: '', progresso: 0, cor: PALETA[dados.marcos.length % PALETA.length] })}>Marco</Botao>}>
      {dados.marcos.length === 0 ? (
        <p className="py-6 text-center text-[0.88rem] text-fraco">Sem marcos ainda. Gere um plano com a IA ou crie o primeiro marco.</p>
      ) : (
        <LinhaDoTempo inicio={dados.inicio} fim={dados.fim} selecionada={aberto} aoClicar={(k) => setAberto(aberto === k ? null : Number(k))} extra={extra}
          faixas={dados.marcos.map((m) => {
            const feitas = m.tarefas.filter((t) => t.feita).length
            return {
              chave: m.id, titulo: m.titulo, inicio: m.data_inicio, fim: m.data_prevista, cor: m.cor, progresso: m.progresso, atrasado: m.atrasado,
              detalhe: m.tarefas.length ? `${feitas}/${m.tarefas.length} tarefas` : undefined,
            }
          })} />
      )}
      {dados.sem_marco.length > 0 && (
        <div className="mt-5 border-t border-linha pt-3">
          <p className="mb-1 text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">Tarefas sem marco</p>
          {dados.sem_marco.map((t) => <LinhaTarefa key={t.id} tarefa={t} aoAbrir={(x) => setTarefa({ ...x })} />)}
        </div>
      )}
      <EditorMarco marco={editando} aoFechar={() => setEditando(null)} />
      <EditorTarefa tarefa={tarefa} aoFechar={() => setTarefa(null)} />
    </Cartao>
  )
}

function EditorMarco({ marco, aoFechar }: { marco: Partial<MarcoProjeto> | null; aoFechar: () => void }) {
  const [m, setM] = useState<Partial<MarcoProjeto> | null>(marco)
  const invalidar = useInvalidar()
  const { erro } = useAvisos()
  const mover = useMoverParaLixeira()
  useEffect(() => setM(marco), [marco])
  async function salvar() {
    if (!m?.titulo?.trim()) return
    const corpo = { titulo: m.titulo.trim(), descricao: m.descricao || null, data_inicio: m.data_inicio || null, data_prevista: m.data_prevista || null, progresso: m.progresso ?? 0, cor: m.cor }
    try {
      await (m.id ? api.patch(`/marcos/${m.id}`, corpo) : api.post('/marcos', corpo))
      invalidar.marcos()
      aoFechar()
    } catch (e) { erro(e) }
  }
  return (
    <Modal aberto={!!m} aoFechar={aoFechar} titulo={m?.id ? 'Editar marco' : 'Novo marco'} largura={480}
      rodape={<>
        {m?.id && <Botao variante="perigo" icone={<Trash2 size={14} />} className="mr-auto" onClick={() => mover(`/marcos/${m.id}`, `O marco “${m.titulo}”`, aoFechar)}>Excluir</Botao>}
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={salvar} disabled={!m?.titulo?.trim()}>Salvar</Botao>
      </>}>
      {m && (
        <div className="flex flex-col gap-4">
          <Rotulo texto="Título"><Campo value={m.titulo ?? ''} onChange={(e) => setM({ ...m, titulo: e.target.value })} placeholder="Ex.: Revisão da literatura" /></Rotulo>
          <Rotulo texto="Descrição"><Campo value={m.descricao ?? ''} onChange={(e) => setM({ ...m, descricao: e.target.value })} placeholder="Opcional" /></Rotulo>
          <div className="grid grid-cols-2 gap-3">
            <Rotulo texto="Início"><Campo type="date" value={m.data_inicio ?? ''} onChange={(e) => setM({ ...m, data_inicio: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
            <Rotulo texto="Prazo"><Campo type="date" value={m.data_prevista ?? ''} onChange={(e) => setM({ ...m, data_prevista: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
          </div>
          <Rotulo texto={`Progresso: ${m.progresso ?? 0}%`}>
            <input type="range" min={0} max={100} step={5} value={m.progresso ?? 0} onChange={(e) => setM({ ...m, progresso: Number(e.target.value) })} className="accent-[var(--destaque)]" />
          </Rotulo>
          <Rotulo texto="Cor"><SeletorCor valor={m.cor ?? null} aoMudar={(cor) => setM({ ...m, cor })} cores={PALETA} /></Rotulo>
        </div>
      )}
    </Modal>
  )
}
