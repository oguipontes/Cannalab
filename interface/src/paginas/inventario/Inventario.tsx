// Inventário: quantas plantas e quanto material existe em cada espaço, e tudo que entrou e saiu.
import clsx from 'clsx'
import { ArrowRightLeft, Boxes, FlaskConical, GitBranch, MoreHorizontal, Plus, Scale, Scissors, Sprout, Trash2, Undo2, Wind } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, BotaoIcone, Cabecalho, Campo, Cartao, Esqueleto, Menu, Modal, Ponto, Rotulo, Segmentado, Seletor, Vazio } from '../../componentes/ui'
import { api } from '../../lib/api'
import { dataCurta } from '../../lib/formato'
import { COR_FASE, type FasePlanta, gramas, type Inventario as Inv, type Lote, type Movimento, type Origem, type Planta, useAtualizarInventario, useInventario, usePlantas } from '../../lib/inventario'
import { useMoverParaLixeira } from '../../lib/lixeira'

type Aba = 'plantas' | 'lotes' | 'historico'
type Dialogo =
  | { tipo: 'plantar' } | { tipo: 'colher'; ids: number[] } | { tipo: 'clonar'; planta: Planta }
  | { tipo: 'transferir'; planta: Planta } | { tipo: 'descartar'; planta: Planta } | { tipo: 'editar'; planta: Planta }
  | { tipo: 'secagem'; lote: Lote } | { tipo: 'saida'; lote: Lote; saida: 'descarte' | 'amostra' }

const hoje = () => new Date().toLocaleDateString('sv-SE')

export default function Inventario() {
  const { data, isLoading } = useInventario()
  const [aba, setAba] = useState<Aba>('plantas')
  const [parametros, setParametros] = useSearchParams()
  const [dialogo, setDialogo] = useState<Dialogo | null>(() => (parametros.get('plantar') ? { tipo: 'plantar' } : null))
  const fechar = () => { setDialogo(null); if (parametros.get('plantar')) setParametros({}, { replace: true }) }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Cabecalho titulo="Inventário" subtitulo="Plantas vivas e material colhido em cada espaço, com tudo o que entrou e saiu."
          acoes={<>
            <Botao icone={<Scissors size={15} />} disabled={!data?.totais.plantas} onClick={() => setDialogo({ tipo: 'colher', ids: [] })}>Colher</Botao>
            <Botao variante="primario" icone={<Plus size={16} />} disabled={!data?.espacos.some((e) => e.espaco_id)} onClick={() => setDialogo({ tipo: 'plantar' })}>Plantar</Botao>
          </>} />

        {isLoading || !data ? <Esqueleto className="h-40 w-full" /> : !data.espacos.some((e) => e.espaco_id) ? (
          <Vazio icone={<Boxes size={24} />} titulo="Crie um espaço primeiro"
            texto="As plantas ficam nos vasos de um espaço de cultivo. Monte o espaço na Simulação e volte para plantar."
            acao={<Link to="/simulacao"><Botao variante="primario">Abrir a Simulação</Botao></Link>} />
        ) : (
          <>
            <Totais d={data} />
            <PorEspaco d={data} />
            <div className="mb-3 mt-8 flex items-center justify-between">
              <Segmentado<Aba> valor={aba} aoMudar={setAba} opcoes={[
                { valor: 'plantas', rotulo: `Plantas (${data.totais.plantas})` },
                { valor: 'lotes', rotulo: `Lotes (${data.lotes.length})` },
                { valor: 'historico', rotulo: 'Entradas e saídas' },
              ]} />
            </div>
            {aba === 'plantas' && <ListaPlantas d={data} abrir={setDialogo} />}
            {aba === 'lotes' && <ListaLotes d={data} abrir={setDialogo} />}
            {aba === 'historico' && <Historico movimentos={data.movimentos} />}
          </>
        )}
      </div>
      {data && dialogo && data.espacos.some((e) => e.espaco_id) && <Dialogos d={data} dialogo={dialogo} fechar={fechar} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Visão geral
// ---------------------------------------------------------------------------
function Numero({ icone, rotulo, valor, detalhe }: { icone: ReactNode; rotulo: string; valor: ReactNode; detalhe?: ReactNode }) {
  return (
    <div className="cartao p-4">
      <p className="flex items-center gap-2 text-[0.8rem] text-suave"><span className="text-destaque">{icone}</span>{rotulo}</p>
      <p className="mt-2 text-[1.6rem] font-semibold tabular-nums tracking-tight">{valor}</p>
      {detalhe && <div className="mt-1 text-[0.76rem] text-fraco">{detalhe}</div>}
    </div>
  )
}

function BarraFases({ por_fase, fases }: { por_fase: Partial<Record<FasePlanta, number>>; fases: Inv['fases'] }) {
  const total = Object.values(por_fase).reduce((a, b) => a + (b ?? 0), 0)
  if (!total) return <div className="h-2 rounded-full bg-white/[0.05]" />
  return (
    <div className="flex h-2 gap-[2px] overflow-hidden rounded-full">
      {(Object.keys(fases) as FasePlanta[]).filter((f) => por_fase[f]).map((f) => (
        <div key={f} title={`${fases[f]}: ${por_fase[f]}`} style={{ flex: por_fase[f], background: COR_FASE[f] }} />
      ))}
    </div>
  )
}

function Totais({ d }: { d: Inv }) {
  const t = d.totais
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Numero icone={<Sprout size={15} />} rotulo="Plantas vivas" valor={t.plantas}
        detalhe={<div className="flex flex-wrap gap-x-2.5">{(Object.keys(d.fases) as FasePlanta[]).filter((f) => t.por_fase[f]).map((f) => (
          <span key={f} className="flex items-center gap-1"><Ponto cor={COR_FASE[f]} tamanho={6} />{t.por_fase[f]} {d.fases[f].toLowerCase()}</span>
        ))}{!t.plantas && 'nenhuma agora'}</div>} />
      <Numero icone={<Wind size={15} />} rotulo="Secando (fresco)" valor={gramas(t.secando)} detalhe="lotes colhidos ainda sem peso seco" />
      <Numero icone={<Scale size={15} />} rotulo="Material seco" valor={gramas(t.seco)} detalhe={`${t.lotes_ativos} lote(s) com saldo`} />
      <Numero icone={<Scissors size={15} />} rotulo="Já saíram" valor={t.colhidas + t.descartadas} detalhe={`${t.colhidas} colhida(s) · ${t.descartadas} descartada(s)`} />
    </div>
  )
}

function PorEspaco({ d }: { d: Inv }) {
  return (
    <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      {d.espacos.map((e) => (
        <div key={e.espaco_id ?? 'sem'} className="cartao flex flex-col gap-2.5 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold">{e.nome}</p>
              <p className="text-[0.76rem] text-fraco">{e.fase_ambiente ? `Ambiente: ${d.fases_ambiente[e.fase_ambiente] ?? e.fase_ambiente}` : 'Espaço excluído ou não informado'}{e.area ? ` · ${e.area.toLocaleString('pt-BR')} m²` : ''}</p>
            </div>
            <p className="text-right text-[1.3rem] font-semibold tabular-nums leading-none">{e.plantas}<span className="block text-[0.7rem] font-normal text-fraco">planta(s)</span></p>
          </div>
          <BarraFases por_fase={e.por_fase} fases={d.fases} />
          <div className="flex justify-between text-[0.78rem] text-suave">
            <span>Secando: <b className="font-medium tabular-nums text-texto">{gramas(e.fresco)}</b></span>
            <span>Seco: <b className="font-medium tabular-nums text-texto">{gramas(e.seco)}</b></span>
          </div>
          {e.sem_vaso > 0 && <p className="text-[0.74rem] text-amarelo">{e.sem_vaso} planta(s) sem vaso na planta 2D (o vaso foi apagado na Simulação)</p>}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Plantas
// ---------------------------------------------------------------------------
function ListaPlantas({ d, abrir }: { d: Inv; abrir: (x: Dialogo) => void }) {
  const [estado, setEstado] = useState('viva')
  const [espaco, setEspaco] = useState('')
  const [marcadas, setMarcadas] = useState<number[]>([])
  const { data: todas } = usePlantas(estado)
  const atualizar = useAtualizarInventario()
  const { erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const lista = useMemo(() => (todas ?? []).filter((p) => !espaco || String(p.espaco_id) === espaco), [todas, espaco])
  const marcar = (id: number) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))

  const mudarFase = async (p: Planta, fase: FasePlanta) => {
    try { await api.patch(`/inventario/plantas/${p.id}`, { fase }); atualizar() } catch (e) { erro(e) }
  }

  return (
    <Cartao semPadding>
      <div className="flex flex-wrap items-center gap-2 border-b border-linha px-4 py-3">
        <Segmentado pequeno valor={estado} aoMudar={(v) => { setEstado(v); setMarcadas([]) }} opcoes={[
          { valor: 'viva', rotulo: 'Vivas' }, { valor: 'colhida', rotulo: 'Colhidas' }, { valor: 'descartada', rotulo: 'Descartadas' }, { valor: '', rotulo: 'Todas' },
        ]} />
        <Seletor valor={espaco} aoMudar={setEspaco} className="!h-8 !w-[200px]"
          opcoes={[{ valor: '', rotulo: 'Todos os espaços' }, ...d.espacos.filter((e) => e.espaco_id).map((e) => ({ valor: String(e.espaco_id), rotulo: e.nome }))]} />
        <div className="flex-1" />
        {marcadas.length > 0 && <Botao pequeno variante="primario" icone={<Scissors size={13} />} onClick={() => abrir({ tipo: 'colher', ids: marcadas })}>Colher {marcadas.length} selecionada(s)</Botao>}
      </div>
      {!lista.length ? (
        <p className="px-4 py-10 text-center text-[0.88rem] text-fraco">{estado === 'viva' ? 'Nenhuma planta viva. Use “Plantar” ou preencha a planta de um vaso na Simulação.' : 'Nada por aqui.'}</p>
      ) : (
        <table className="w-full text-[0.87rem]">
          <thead>
            <tr className="text-left text-[0.75rem] text-fraco">
              {estado === 'viva' && <th className="w-9 pl-4" />}
              <th className={clsx('py-2 font-medium', estado !== 'viva' && 'pl-4')}>Planta</th>
              <th className="px-2 py-2 font-medium">Fase</th>
              <th className="hidden px-2 py-2 font-medium md:table-cell">Espaço</th>
              <th className="px-2 py-2 text-right font-medium">Idade</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className={clsx('border-t border-linha/50 hover:bg-white/[0.025]', marcadas.includes(p.id) && 'bg-destaque/[0.06]')}>
                {estado === 'viva' && (
                  <td className="pl-4"><input type="checkbox" aria-label={`Selecionar ${p.codigo}`} checked={marcadas.includes(p.id)} onChange={() => marcar(p.id)} className="accent-[var(--destaque)]" /></td>
                )}
                <td className={clsx('py-2', estado !== 'viva' && 'pl-4')}>
                  <button type="button" className="text-left" onClick={() => abrir({ tipo: 'editar', planta: p })}>
                    <span className="font-medium">{p.codigo}</span>
                    <span className="block text-[0.75rem] text-fraco">{[p.genetica, p.origem === 'clone' && p.mae_codigo ? `clone de ${p.mae_codigo}` : d.origens[p.origem], p.estado !== 'viva' && `${p.estado} em ${dataCurta(p.fim)}`].filter(Boolean).join(' · ')}</span>
                  </button>
                </td>
                <td className="px-2">
                  {p.estado === 'viva' ? (
                    <select aria-label={`Fase de ${p.codigo}`} value={p.fase} onChange={(e) => mudarFase(p, e.target.value as FasePlanta)}
                      className="h-7 rounded-md border border-linha bg-superficie-2 px-1.5 text-[0.8rem]">
                      {(Object.keys(d.fases) as FasePlanta[]).map((f) => <option key={f} value={f}>{d.fases[f]}</option>)}
                    </select>
                  ) : <span className="flex items-center gap-1.5 text-suave"><Ponto cor={COR_FASE[p.fase]} tamanho={6} />{d.fases[p.fase]}</span>}
                </td>
                <td className="hidden px-2 text-suave md:table-cell">{p.espaco ?? '—'}{p.estado === 'viva' && !p.objeto_id && <span className="ml-1 text-[0.72rem] text-amarelo">(sem vaso)</span>}</td>
                <td className="px-2 text-right tabular-nums text-suave">{p.dias != null ? `${p.dias} d` : '—'}</td>
                <td className="pr-3 text-right">
                  <Menu gatilho={(abrirMenu) => <BotaoIcone titulo={`Ações de ${p.codigo}`} onClick={abrirMenu}><MoreHorizontal size={15} /></BotaoIcone>} itens={[
                    { rotulo: 'Editar', icone: <Sprout size={14} />, acao: () => abrir({ tipo: 'editar', planta: p }) },
                    ...(p.estado === 'viva' ? [
                      { rotulo: 'Tirar clones', icone: <GitBranch size={14} />, acao: () => abrir({ tipo: 'clonar', planta: p }) },
                      { rotulo: 'Transferir de espaço', icone: <ArrowRightLeft size={14} />, acao: () => abrir({ tipo: 'transferir', planta: p }) },
                      { rotulo: 'Colher', icone: <Scissors size={14} />, acao: () => abrir({ tipo: 'colher', ids: [p.id] }) },
                      { rotulo: 'Descartar', icone: <Trash2 size={14} />, acao: () => abrir({ tipo: 'descartar', planta: p }) },
                    ] : []),
                    'separador' as const,
                    { rotulo: 'Excluir (cadastro errado)', icone: <Trash2 size={14} />, perigo: true, acao: () => mover(`/inventario/plantas/${p.id}`, `A planta ${p.codigo}`) },
                  ]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Cartao>
  )
}

// ---------------------------------------------------------------------------
// Lotes
// ---------------------------------------------------------------------------
function ListaLotes({ d, abrir }: { d: Inv; abrir: (x: Dialogo) => void }) {
  const mover = useMoverParaLixeira()
  if (!d.lotes.length) {
    return <Cartao><p className="py-6 text-center text-[0.88rem] text-fraco">Nenhuma colheita ainda. Selecione plantas vivas e use “Colher”.</p></Cartao>
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {d.lotes.map((l) => (
        <Cartao key={l.id} titulo={<span className="flex items-center gap-2">{l.codigo}
          <span className={clsx('rounded-full px-2 py-0.5 text-[0.7rem] font-medium', l.etapa === 'seco' ? 'bg-destaque/15 text-destaque' : 'bg-amarelo/15 text-amarelo')}>{l.etapa === 'seco' ? 'Seco' : 'Secando'}</span></span>}
          subtitulo={`${l.espaco ?? 'sem espaço'} · colhido em ${dataCurta(l.colhido_em)} · ${l.plantas.length} planta(s): ${l.plantas.join(', ')}`}
          acao={<Menu gatilho={(a) => <BotaoIcone titulo={`Ações de ${l.codigo}`} onClick={a}><MoreHorizontal size={15} /></BotaoIcone>} itens={[
            ...(l.etapa === 'secando' ? [{ rotulo: 'Registrar peso seco', icone: <Scale size={14} />, acao: () => abrir({ tipo: 'secagem', lote: l }) }] : []),
            { rotulo: 'Amostra para análise', icone: <FlaskConical size={14} />, acao: () => abrir({ tipo: 'saida', lote: l, saida: 'amostra' }) },
            { rotulo: 'Descartar material', icone: <Trash2 size={14} />, acao: () => abrir({ tipo: 'saida', lote: l, saida: 'descarte' }) },
            'separador' as const,
            { rotulo: 'Excluir (lançado errado)', icone: <Trash2 size={14} />, perigo: true, acao: () => mover(`/inventario/lotes/${l.id}`, `O lote ${l.codigo}`) },
          ]} />}>
          <div className="grid grid-cols-3 gap-2 text-[0.82rem]">
            <div><p className="text-fraco">Fresco</p><p className="font-medium tabular-nums">{gramas(l.peso_fresco)}</p></div>
            <div><p className="text-fraco">Seco</p><p className="font-medium tabular-nums">{l.peso_seco != null ? gramas(l.peso_seco) : '—'}</p></div>
            <div><p className="text-fraco">Saldo</p><p className="font-semibold tabular-nums text-destaque">{gramas(l.saldo)} <span className="font-normal text-fraco">{l.material}</span></p></div>
          </div>
          {l.etapa === 'seco' ? (
            <p className="mt-3 text-[0.78rem] text-suave">Rendimento {l.rendimento}% do fresco · {gramas(l.seco_por_planta)} por planta{l.seco_por_m2 != null && ` · ${gramas(l.seco_por_m2)}/m²`}</p>
          ) : (
            <Botao pequeno className="mt-3" icone={<Scale size={13} />} onClick={() => abrir({ tipo: 'secagem', lote: l })}>Registrar peso seco</Botao>
          )}
        </Cartao>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Histórico
// ---------------------------------------------------------------------------
const ROTULO_MOV: Record<Movimento['tipo'], string> = {
  plantio: 'Plantio', clone: 'Clone', transferencia: 'Transferência', fase: 'Mudança de fase', colheita: 'Colheita',
  secagem: 'Secagem', descarte: 'Descarte', amostra: 'Amostra',
}
const ENTRADA = new Set(['plantio', 'clone', 'colheita'])
const SAIDA = new Set(['descarte', 'amostra'])

function Historico({ movimentos }: { movimentos: Movimento[] }) {
  const atualizar = useAtualizarInventario()
  const { avisar, erro, confirmar } = useAvisos()
  const desfazer = async (m: Movimento) => {
    if (!(await confirmar({ titulo: 'Desfazer esta saída?', texto: `${ROTULO_MOV[m.tipo]} de ${gramas(m.quantidade)} do lote ${m.lote} volta para o saldo.`, confirmar: 'Desfazer' }))) return
    try { await api.delete(`/inventario/movimentos/${m.id}`); atualizar(); avisar('Saída desfeita') } catch (e) { erro(e) }
  }
  if (!movimentos.length) return <Cartao><p className="py-6 text-center text-[0.88rem] text-fraco">Nada registrado ainda.</p></Cartao>
  return (
    <Cartao semPadding>
      <ul>
        {movimentos.map((m) => (
          <li key={m.id} className="group flex items-center gap-3 border-t border-linha/50 px-4 py-2.5 first:border-t-0">
            <span className={clsx('w-16 shrink-0 text-[0.75rem] tabular-nums text-fraco')}>{dataCurta(m.data).replace(/ \d{4}$/, '')}</span>
            <span className={clsx('w-28 shrink-0 text-[0.8rem] font-medium', ENTRADA.has(m.tipo) ? 'text-destaque' : SAIDA.has(m.tipo) ? 'text-vermelho' : 'text-suave')}>{ROTULO_MOV[m.tipo]}</span>
            <span className="min-w-0 flex-1 truncate text-[0.86rem]">
              {[m.planta ?? m.lote,
                m.tipo === 'transferencia' ? `${m.espaco ?? '?'} → ${m.destino ?? '?'}` : m.espaco,
                m.quantidade != null && `${gramas(m.quantidade)} ${m.material ?? ''}`,
                m.tipo !== 'fase' && m.detalhe].filter(Boolean).join(' · ')}
              {m.notas && <span className="text-fraco"> — {m.notas}</span>}
            </span>
            {SAIDA.has(m.tipo) && m.lote_id && (
              <BotaoIcone titulo="Desfazer (lançado errado)" className="opacity-0 group-hover:opacity-100" onClick={() => desfazer(m)}><Undo2 size={14} /></BotaoIcone>
            )}
          </li>
        ))}
      </ul>
    </Cartao>
  )
}

// ---------------------------------------------------------------------------
// Diálogos
// ---------------------------------------------------------------------------
function Dialogos({ d, dialogo, fechar }: { d: Inv; dialogo: Dialogo; fechar: () => void }) {
  const atualizar = useAtualizarInventario()
  const { avisar, erro } = useAvisos()
  const [ocupado, setOcupado] = useState(false)
  const espacos = d.espacos.filter((e) => e.espaco_id).map((e) => ({ valor: String(e.espaco_id), rotulo: e.nome }))
  const enviar = async (fazer: () => Promise<unknown>, mensagem: string) => {
    setOcupado(true)
    try { await fazer(); atualizar(); avisar(mensagem); fechar() } catch (e) { erro(e) } finally { setOcupado(false) }
  }
  const rodape = (rotulo: string, acao: () => void, desabilitar = false) => <>
    <Botao variante="fantasma" onClick={fechar}>Cancelar</Botao>
    <Botao variante="primario" onClick={acao} disabled={ocupado || desabilitar}>{rotulo}</Botao>
  </>

  switch (dialogo.tipo) {
    case 'plantar': return <Plantar d={d} espacos={espacos} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'colher': return <Colher d={d} inicial={dialogo.ids} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'clonar': return <Clonar planta={dialogo.planta} espacos={espacos} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'transferir': return <Transferir planta={dialogo.planta} espacos={espacos} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'descartar': return <Descartar planta={dialogo.planta} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'editar': return <Editar d={d} planta={dialogo.planta} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'secagem': return <Secagem lote={dialogo.lote} fechar={fechar} rodape={rodape} enviar={enviar} />
    case 'saida': return <Saida lote={dialogo.lote} saida={dialogo.saida} fechar={fechar} rodape={rodape} enviar={enviar} />
  }
}

interface PropsDialogo {
  fechar: () => void
  rodape: (rotulo: string, acao: () => void, desabilitar?: boolean) => ReactNode
  enviar: (fazer: () => Promise<unknown>, mensagem: string) => void
}
type Opcao = { valor: string; rotulo: string }

const CampoData = ({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) =>
  <Rotulo texto="Data"><Campo type="date" value={valor} max="2100-12-31" onChange={(e) => aoMudar(e.target.value)} /></Rotulo>
const CampoGramas = ({ texto, valor, aoMudar, dica }: { texto: string; valor: string; aoMudar: (v: string) => void; dica?: string }) =>
  <Rotulo texto={texto} dica={dica}><Campo type="number" min={0} step="0.1" inputMode="decimal" value={valor} onChange={(e) => aoMudar(e.target.value)} placeholder="gramas" autoFocus /></Rotulo>

function Plantar({ d, espacos, fechar, rodape, enviar }: PropsDialogo & { d: Inv; espacos: Opcao[] }) {
  const [f, setF] = useState({ espaco_id: espacos[0]?.valor ?? '', quantidade: '1', genetica: '', origem: 'semente' as Origem, fase: '', data: hoje(), notas: '' })
  const ambiente = d.espacos.find((e) => String(e.espaco_id) === f.espaco_id)?.fase_ambiente
  const salvar = () => enviar(() => api.post('/inventario/plantas', {
    espaco_id: Number(f.espaco_id), quantidade: Number(f.quantidade) || 1, genetica: f.genetica || null, origem: f.origem,
    fase: f.fase || null, data: f.data || null, notas: f.notas || null,
  }), `${f.quantidade} planta(s) cadastrada(s)`)
  return (
    <Modal aberto aoFechar={fechar} titulo="Plantar" rodape={rodape('Plantar', salvar, !f.espaco_id)}>
      <div className="grid grid-cols-2 gap-3">
        <Rotulo texto="Espaço"><Seletor valor={f.espaco_id} aoMudar={(v) => setF({ ...f, espaco_id: v })} opcoes={espacos} /></Rotulo>
        <Rotulo texto="Quantidade" dica="ocupam os vasos vazios; se faltar, o app cria vasos novos na planta 2D">
          <Campo type="number" min={1} max={200} value={f.quantidade} onChange={(e) => setF({ ...f, quantidade: e.target.value })} />
        </Rotulo>
        <Rotulo texto="Genética"><Campo value={f.genetica} onChange={(e) => setF({ ...f, genetica: e.target.value })} placeholder="ex.: Charlotte's Web" /></Rotulo>
        <Rotulo texto="Origem"><Seletor valor={f.origem} aoMudar={(v) => setF({ ...f, origem: v as Origem })} opcoes={[{ valor: 'semente', rotulo: 'Semente' }, { valor: 'muda', rotulo: 'Muda comprada' }]} /></Rotulo>
        <Rotulo texto="Fase" dica="vazio = a do ambiente do espaço">
          <Seletor valor={f.fase} aoMudar={(v) => setF({ ...f, fase: v })} opcoes={[
            { valor: '', rotulo: `A do espaço${ambiente ? ` (${d.fases[ambiente as FasePlanta] ?? d.fases_ambiente[ambiente]})` : ''}` },
            ...(Object.keys(d.fases) as FasePlanta[]).map((k) => ({ valor: k, rotulo: d.fases[k] })),
          ]} />
        </Rotulo>
        <CampoData valor={f.data} aoMudar={(v) => setF({ ...f, data: v })} />
      </div>
      <Rotulo texto="Notas"><AreaTexto rows={2} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} /></Rotulo>
      <p className="mt-2 text-[0.78rem] text-fraco">Cada planta ganha um código (P-001, P-002…) que você pode trocar depois.</p>
    </Modal>
  )
}

function Colher({ d, inicial, fechar, rodape, enviar }: PropsDialogo & { d: Inv; inicial: number[] }) {
  const vivas = d.plantas
  const espacoInicial = vivas.find((p) => p.id === inicial[0])?.espaco_id ?? vivas[0]?.espaco_id ?? null
  const [espaco, setEspaco] = useState<number | null>(espacoInicial)
  const [ids, setIds] = useState<number[]>(inicial.length ? inicial : vivas.filter((p) => p.espaco_id === espacoInicial).map((p) => p.id))
  const [peso, setPeso] = useState('')
  const [data, setData] = useState(hoje())
  const [notas, setNotas] = useState('')
  const doEspaco = vivas.filter((p) => p.espaco_id === espaco)
  const espacosComPlantas = d.espacos.filter((e) => e.espaco_id && e.plantas)
  const salvar = () => enviar(() => api.post('/inventario/colheitas', { planta_ids: ids, peso_fresco: Number(peso), data, notas: notas || null }),
    `Colheita registrada: ${ids.length} planta(s)`)
  return (
    <Modal aberto aoFechar={fechar} titulo="Colher" rodape={rodape('Registrar colheita', salvar, !ids.length || !(Number(peso) > 0))}>
      <Rotulo texto="Espaço" dica="cada colheita vira um lote de um espaço">
        <Seletor valor={String(espaco ?? '')} aoMudar={(v) => { setEspaco(Number(v)); setIds(vivas.filter((p) => p.espaco_id === Number(v)).map((p) => p.id)) }}
          opcoes={espacosComPlantas.map((e) => ({ valor: String(e.espaco_id), rotulo: `${e.nome} (${e.plantas})` }))} />
      </Rotulo>
      <p className="mb-1.5 mt-3 text-[0.8rem] font-medium text-suave">Plantas colhidas ({ids.length} de {doEspaco.length})</p>
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
        {doEspaco.map((p) => (
          <button key={p.id} type="button" onClick={() => setIds((x) => (x.includes(p.id) ? x.filter((i) => i !== p.id) : [...x, p.id]))}
            className={clsx('rounded-full border px-2.5 py-1 text-[0.8rem]', ids.includes(p.id) ? 'border-destaque/60 bg-destaque/15 text-destaque' : 'border-linha text-suave')}>{p.codigo}</button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <CampoGramas texto="Peso fresco total" valor={peso} aoMudar={setPeso} dica="tudo o que foi colhido destas plantas" />
        <CampoData valor={data} aoMudar={setData} />
      </div>
      <Rotulo texto="Notas"><AreaTexto rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} /></Rotulo>
      <p className="mt-2 text-[0.78rem] text-fraco">O lote fica “secando” até você registrar o peso seco. Os vasos ficam vazios para o próximo ciclo.</p>
    </Modal>
  )
}

function Clonar({ planta, espacos, fechar, rodape, enviar }: PropsDialogo & { planta: Planta; espacos: Opcao[] }) {
  const [n, setN] = useState('2')
  const [espaco, setEspaco] = useState(String(planta.espaco_id ?? espacos[0]?.valor ?? ''))
  const [data, setData] = useState(hoje())
  const salvar = () => enviar(() => api.post(`/inventario/plantas/${planta.id}/clones`, { quantidade: Number(n) || 1, espaco_id: Number(espaco), data }), `${n} clone(s) de ${planta.codigo}`)
  return (
    <Modal aberto aoFechar={fechar} titulo={`Tirar clones de ${planta.codigo}`} largura={460} rodape={rodape('Criar clones', salvar)}>
      <div className="grid grid-cols-2 gap-3">
        <Rotulo texto="Quantidade"><Campo type="number" min={1} max={100} value={n} onChange={(e) => setN(e.target.value)} autoFocus /></Rotulo>
        <CampoData valor={data} aoMudar={setData} />
      </div>
      <Rotulo texto="Para o espaço"><Seletor valor={espaco} aoMudar={setEspaco} opcoes={espacos} /></Rotulo>
      <p className="mt-2 text-[0.78rem] text-fraco">Os clones começam na fase Muda, com a genética da mãe e códigos {planta.codigo}.1, {planta.codigo}.2…</p>
    </Modal>
  )
}

function Transferir({ planta, espacos, fechar, rodape, enviar }: PropsDialogo & { planta: Planta; espacos: Opcao[] }) {
  const outros = espacos.filter((e) => e.valor !== String(planta.espaco_id))
  const [espaco, setEspaco] = useState(outros[0]?.valor ?? '')
  const [data, setData] = useState(hoje())
  const salvar = () => enviar(() => api.post(`/inventario/plantas/${planta.id}/transferir`, { espaco_id: Number(espaco), data }), `${planta.codigo} transferida`)
  return (
    <Modal aberto aoFechar={fechar} titulo={`Transferir ${planta.codigo}`} largura={460} rodape={rodape('Transferir', salvar, !espaco)}>
      {!outros.length ? <p className="text-suave">Crie outro espaço na Simulação para poder transferir.</p> : <>
        <Rotulo texto="Para o espaço"><Seletor valor={espaco} aoMudar={setEspaco} opcoes={outros} /></Rotulo>
        <CampoData valor={data} aoMudar={setData} />
        <p className="mt-2 text-[0.78rem] text-fraco">O vaso vai junto e aparece num lugar livre da planta 2D do novo espaço; arrume a posição depois.</p>
      </>}
    </Modal>
  )
}

const MOTIVOS = ['Macho', 'Hermafrodita', 'Praga', 'Doença ou fungo', 'Fim do experimento', 'Planta fraca']

function Descartar({ planta, fechar, rodape, enviar }: PropsDialogo & { planta: Planta }) {
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState(hoje())
  const [notas, setNotas] = useState('')
  const salvar = () => enviar(() => api.post(`/inventario/plantas/${planta.id}/descartar`, { motivo, data, notas: notas || null }), `${planta.codigo} descartada`)
  return (
    <Modal aberto aoFechar={fechar} titulo={`Descartar ${planta.codigo}`} largura={480} rodape={rodape('Descartar', salvar, !motivo.trim())}>
      <Rotulo texto="Motivo"><Campo value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="por que a planta saiu" autoFocus /></Rotulo>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{MOTIVOS.map((m) => <button key={m} type="button" onClick={() => setMotivo(m)} className="rounded-full border border-linha px-2 py-0.5 text-[0.75rem] text-suave hover:border-destaque/50">{m}</button>)}</div>
      <div className="mt-3"><CampoData valor={data} aoMudar={setData} /></div>
      <Rotulo texto="Como foi descartada (opcional)"><AreaTexto rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="ex.: triturada e misturada ao composto" /></Rotulo>
    </Modal>
  )
}

function Editar({ d, planta, fechar, rodape, enviar }: PropsDialogo & { d: Inv; planta: Planta }) {
  const [f, setF] = useState({ codigo: planta.codigo, genetica: planta.genetica ?? '', fase: planta.fase, inicio: planta.inicio ?? '', notas: planta.notas ?? '' })
  const salvar = () => enviar(() => api.patch(`/inventario/plantas/${planta.id}`, {
    codigo: f.codigo, genetica: f.genetica || null, inicio: f.inicio || null, notas: f.notas || null,
    ...(planta.estado === 'viva' ? { fase: f.fase } : {}),
  }), 'Planta salva')
  return (
    <Modal aberto aoFechar={fechar} titulo={`Planta ${planta.codigo}`} rodape={rodape('Salvar', salvar, !f.codigo.trim())}>
      <div className="grid grid-cols-2 gap-3">
        <Rotulo texto="Código"><Campo value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} /></Rotulo>
        <Rotulo texto="Genética"><Campo value={f.genetica} onChange={(e) => setF({ ...f, genetica: e.target.value })} /></Rotulo>
        {planta.estado === 'viva' && (
          <Rotulo texto="Fase"><Seletor valor={f.fase} aoMudar={(v) => setF({ ...f, fase: v as FasePlanta })} opcoes={(Object.keys(d.fases) as FasePlanta[]).map((k) => ({ valor: k, rotulo: d.fases[k] }))} /></Rotulo>
        )}
        <Rotulo texto="Início"><Campo type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></Rotulo>
      </div>
      <Rotulo texto="Notas"><AreaTexto rows={3} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} /></Rotulo>
      <p className="mt-2 text-[0.78rem] text-fraco">
        {[planta.espaco && `Em ${planta.espaco}`, d.origens[planta.origem], planta.mae_codigo && `mãe: ${planta.mae_codigo}`, planta.dias != null && `${planta.dias} dias`].filter(Boolean).join(' · ')}
      </p>
    </Modal>
  )
}

function Secagem({ lote, fechar, rodape, enviar }: PropsDialogo & { lote: Lote }) {
  const [peso, setPeso] = useState('')
  const [data, setData] = useState(hoje())
  const rendimento = Number(peso) > 0 ? Math.round((Number(peso) / lote.peso_fresco) * 100) : null
  const salvar = () => enviar(() => api.post(`/inventario/lotes/${lote.id}/secagem`, { peso_seco: Number(peso), data }), `${lote.codigo}: secagem registrada`)
  return (
    <Modal aberto aoFechar={fechar} titulo={`Peso seco de ${lote.codigo}`} largura={460} rodape={rodape('Registrar', salvar, !(Number(peso) > 0))}>
      <div className="grid grid-cols-2 gap-3">
        <CampoGramas texto="Peso seco" valor={peso} aoMudar={setPeso} dica={`fresco disponível: ${gramas(lote.saldo)}`} />
        <CampoData valor={data} aoMudar={setData} />
      </div>
      {rendimento != null && <p className="mt-2 text-[0.82rem] text-suave">Rendimento: <b className="text-texto">{rendimento}%</b> do fresco</p>}
    </Modal>
  )
}

function Saida({ lote, saida, fechar, rodape, enviar }: PropsDialogo & { lote: Lote; saida: 'descarte' | 'amostra' }) {
  const [qtd, setQtd] = useState('')
  const [detalhe, setDetalhe] = useState('')
  const [data, setData] = useState(hoje())
  const [notas, setNotas] = useState('')
  const amostra = saida === 'amostra'
  const salvar = () => enviar(() => api.post(`/inventario/lotes/${lote.id}/saidas`, { tipo: saida, quantidade: Number(qtd), detalhe, data, notas: notas || null }),
    amostra ? 'Amostra registrada' : 'Descarte registrado')
  return (
    <Modal aberto aoFechar={fechar} titulo={`${amostra ? 'Amostra' : 'Descarte'} de ${lote.codigo}`} largura={480}
      rodape={rodape('Registrar', salvar, !(Number(qtd) > 0) || !detalhe.trim())}>
      <div className="grid grid-cols-2 gap-3">
        <CampoGramas texto={`Quantidade (${lote.material})`} valor={qtd} aoMudar={setQtd} dica={`saldo: ${gramas(lote.saldo)}`} />
        <CampoData valor={data} aoMudar={setData} />
      </div>
      <Rotulo texto={amostra ? 'Destino' : 'Motivo'}>
        <Campo value={detalhe} onChange={(e) => setDetalhe(e.target.value)} placeholder={amostra ? 'ex.: laboratório de análise de canabinoides' : 'ex.: fungo, fim do experimento'} />
      </Rotulo>
      <Rotulo texto="Notas"><AreaTexto rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} /></Rotulo>
    </Modal>
  )
}
