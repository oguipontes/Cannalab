// Diário de cultivo: linha do tempo de cada espaço — seus registros (com fotos,
// plantas e medições) junto com o que o app registra sozinho (fase, sensores fora
// da meta, importações) e as compras feitas para o espaço.
import clsx from 'clsx'
import {
  ArrowRightLeft, Box, CalendarPlus, Camera, Cpu, FileSpreadsheet, Filter, NotebookPen, Pencil, Plus, Search,
  ShoppingCart, Sprout, ThermometerSun, Trash2, TriangleAlert, X,
} from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Botao, BotaoIcone, Cabecalho, Campo, Esqueleto, Interruptor, Seletor, Vazio } from '../../componentes/ui'
import { numero, reais } from '../../lib/formato'
import {
  COR_GRAVIDADE, COR_TIPO, type EventoDiario, type FotoDiario, type ItemLinha, type RegistroDiario, urlFoto,
  useLinhaDoTempo, useTiposDiario,
} from '../../lib/diario'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { fmt, useCatalogo, useEspaco, useEspacos } from '../../lib/simulacao'
import { FormRegistro, Galeria } from './FormRegistro'

const ICONE_EVENTO: Record<string, ReactNode> = {
  criado: <Box size={13} />, fase: <ArrowRightLeft size={13} />, fora_meta: <TriangleAlert size={13} />,
  na_meta: <ThermometerSun size={13} />, csv: <FileSpreadsheet size={13} />, sensor: <Cpu size={13} />,
  inventario: <Sprout size={13} />,
}
const COR_EVENTO: Record<string, string> = { fora_meta: 'text-pessego', na_meta: 'text-verde', fase: 'text-destaque' }

const diaLongo = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const hora = (iso: string) => (iso.length > 10 ? iso.slice(11, 16) : '')

export default function Diario() {
  const [params, setParams] = useSearchParams()
  const { data: espacos, isLoading } = useEspacos()
  const { data: tipos } = useTiposDiario()
  const espacoId = Number(params.get('espaco')) || null
  const planta = params.get('planta')
  const [filtroTipos, setFiltroTipos] = useState<string[]>([])
  const [busca, setBusca] = useState('')
  const [automaticos, setAutomaticos] = useState(() => localStorage.getItem('diario-automaticos') !== '0')
  const [editando, setEditando] = useState<Partial<RegistroDiario> | null>(null)
  const [foto, setFoto] = useState<{ fotos: FotoDiario[]; indice: number } | null>(null)
  const { data: espaco } = useEspaco(espacoId)
  const { data: cat } = useCatalogo()
  const mover = useMoverParaLixeira()

  const { data: itens, isFetching } = useLinhaDoTempo({
    espaco_id: espacoId, objeto_id: planta, tipos: filtroTipos.join(',') || undefined, busca: busca.trim() || undefined, automaticos,
  })
  useEffect(() => localStorage.setItem('diario-automaticos', automaticos ? '1' : '0'), [automaticos])

  const mudar = (chave: string, valor: string | null) => {
    const p = new URLSearchParams(params)
    if (valor) p.set(chave, valor); else p.delete(chave)
    if (chave === 'espaco') p.delete('planta')
    setParams(p, { replace: true })
  }
  const novo = () => setEditando({ espaco_id: espacoId ?? espacos?.[0]?.id, plantas: planta ? [{ objeto_id: planta, rotulo: null, existe: 1 }] : [] })

  // ?novo=1 (paleta de comandos, outras abas) abre o formulário direto
  useEffect(() => {
    if (params.get('novo') && espacos) { mudar('novo', null); novo() }
  }) // eslint-disable-line react-hooks/exhaustive-deps

  // N = novo registro (fora de campos de texto)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !editando && !['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)) { e.preventDefault(); novo() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const plantas = useMemo(() => (espaco?.objetos ?? []).filter((o) => cat?.tipos[o.tipo]?.planta), [espaco, cat])
  const grupos = useMemo(() => {
    const m = new Map<string, ItemLinha[]>()
    for (const i of itens ?? []) {
      const dia = i.data.slice(0, 10)
      m.set(dia, [...(m.get(dia) ?? []), i])
    }
    return [...m.entries()]
  }, [itens])
  const fotosRecentes = useMemo(() => (itens ?? []).flatMap((i) => (i.tipo_item === 'registro' ? i.fotos : [])).slice(0, 12), [itens])
  const contagem = useMemo(() => {
    const c = new Map<string, number>()
    for (const i of itens ?? []) if (i.tipo_item === 'registro') c.set(i.tipo, (c.get(i.tipo) ?? 0) + 1)
    return c
  }, [itens])

  if (isLoading) return <div className="p-8"><Esqueleto className="h-10 w-64" /><Esqueleto className="mt-6 h-[50vh] w-full !rounded-2xl" /></div>
  if (!espacos?.length) {
    return (
      <div className="mx-auto max-w-[900px] px-8 py-8">
        <Cabecalho titulo="Diário de cultivo" subtitulo="Registros datados de cada espaço, com fotos, ocorrências e medições." />
        <div className="cartao"><Vazio icone={<NotebookPen size={24} />} titulo="Crie um espaço primeiro" texto="Cada registro do diário pertence a um espaço da Simulação (e, se quiser, a plantas dele)."
          acao={<Link to="/simulacao"><Botao variante="primario">Abrir a Simulação</Botao></Link>} /></div>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Cabecalho titulo="Diário de cultivo" subtitulo="Seus registros e tudo o que acontece em cada espaço, em ordem de data."
          acoes={<>
            {espacoId && <Link to={`/simulacao?espaco=${espacoId}`}><Botao icone={<Box size={15} />}>Ver espaço</Botao></Link>}
            <Botao variante="primario" icone={<Plus size={16} />} onClick={novo} title="Novo registro (N)">Novo registro</Botao>
          </>} />

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Seletor valor={String(espacoId ?? '')} aoMudar={(v) => mudar('espaco', v || null)} className="!h-8 max-w-[240px]"
            opcoes={[{ valor: '', rotulo: 'Todos os espaços' }, ...espacos.map((e) => ({ valor: String(e.id), rotulo: e.nome }))]} />
          {espacoId && plantas.length > 0 && (
            <Seletor valor={planta ?? ''} aoMudar={(v) => mudar('planta', v || null)} className="!h-8 max-w-[200px]"
              opcoes={[{ valor: '', rotulo: 'Todas as plantas' }, ...plantas.map((p) => ({ valor: p.id, rotulo: p.planta_codigo || p.nome || cat?.tipos[p.tipo]?.nome || 'Planta' }))]} />
          )}
          <div className="relative min-w-[180px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fraco" />
            <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nos registros…" className="!h-8 pl-8" />
          </div>
          <label className="flex items-center gap-2 text-[0.82rem] text-suave" title="Mudanças de fase, sensores fora da meta, importações e compras">
            <Interruptor ligado={automaticos} aoMudar={setAutomaticos} rotulo="Mostrar eventos automáticos" />Automáticos
          </label>
        </div>

        <div className="mb-5 flex flex-wrap gap-1.5">
          <Filter size={13} className="mr-0.5 mt-1.5 text-fraco" />
          {tipos?.tipos.map((t) => {
            const ativo = filtroTipos.includes(t.chave)
            return (
              <button key={t.chave} type="button" onClick={() => setFiltroTipos(ativo ? filtroTipos.filter((x) => x !== t.chave) : [...filtroTipos, t.chave])}
                className={clsx('flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[0.78rem] transition-colors', ativo ? 'border-transparent text-[#101412]' : 'border-linha text-suave hover:border-linha-forte')}
                style={ativo ? { background: COR_TIPO[t.chave] } : undefined}>
                {!ativo && <span className="h-2 w-2 rounded-full" style={{ background: COR_TIPO[t.chave] }} />}
                {t.rotulo}{contagem.get(t.chave) ? <span className="opacity-60">{contagem.get(t.chave)}</span> : null}
              </button>
            )
          })}
          {filtroTipos.length > 0 && <button type="button" onClick={() => setFiltroTipos([])} className="flex h-7 items-center gap-1 px-2 text-[0.78rem] text-fraco hover:text-texto"><X size={12} />limpar</button>}
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_280px]">
          <div className={clsx('transition-opacity', isFetching && 'opacity-70')}>
            {!itens?.length ? (
              <div className="cartao"><Vazio icone={<NotebookPen size={24} />} titulo="Nada registrado ainda" texto="Anote regas, podas, pragas e o que observar. Fotos e medições entram junto."
                acao={<Botao variante="primario" icone={<CalendarPlus size={15} />} onClick={novo}>Primeiro registro</Botao>} /></div>
            ) : grupos.map(([dia, lista]) => (
              <section key={dia} className="mb-5">
                <h3 className="sticky top-0 z-10 -mx-1 mb-2 bg-fundo/90 px-1 py-1.5 text-[0.8rem] font-semibold capitalize text-suave backdrop-blur">{diaLongo(dia)}</h3>
                <div className="relative flex flex-col gap-2 border-l border-linha pl-5">
                  {lista.map((i) => i.tipo_item === 'registro'
                    ? <CartaoRegistro key={`r${i.id}`} r={i} mostrarEspaco={!espacoId} aoEditar={() => setEditando(i)}
                        aoExcluir={() => mover(`/diario/registros/${i.id}`, 'O registro')} aoFoto={(indice) => setFoto({ fotos: i.fotos, indice })}
                        aoPlanta={(oid) => setParams({ espaco: String(i.espaco_id), planta: oid }, { replace: true })} />
                    : i.tipo_item === 'evento' ? <LinhaEvento key={`e${i.id}`} e={i} mostrarEspaco={!espacoId} />
                    : (
                      <div key={`c${i.id}`} className="relative flex items-center gap-2 py-1 text-[0.84rem] text-suave">
                        <Marcador cor="#f6e3a1" />
                        <ShoppingCart size={13} className="text-amarelo" />
                        <span className="text-texto">Compra: {i.item}</span>
                        <span className="text-fraco">· {numero(i.quantidade)} {i.unidade} · {reais(i.total)}{i.loja && ` · ${i.loja}`}{!espacoId && i.espaco && ` · ${i.espaco}`}</span>
                        <Link to="/orcamento?aba=compras" className="ml-auto text-[0.75rem] text-fraco hover:text-texto">Orçamento →</Link>
                      </div>
                    ))}
                </div>
              </section>
            ))}
          </div>

          <aside className="flex flex-col gap-4">
            {espacoId && plantas.length > 0 && (
              <div className="cartao p-4">
                <p className="mb-2 flex items-center gap-1.5 text-[0.85rem] font-semibold"><Sprout size={14} className="text-verde" />Plantas</p>
                <div className="flex flex-wrap gap-1.5">
                  {plantas.map((p) => (
                    <button key={p.id} type="button" onClick={() => mudar('planta', planta === p.id ? null : p.id)}
                      className={clsx('rounded-lg border px-2 py-1 text-[0.78rem]', planta === p.id ? 'border-verde/50 bg-verde/15' : 'border-linha text-suave hover:border-linha-forte')}
                      title={p.planta_genetica ?? undefined}>
                      {p.planta_codigo || p.nome || cat?.tipos[p.tipo]?.nome}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {fotosRecentes.length > 0 && (
              <div className="cartao p-4">
                <p className="mb-2 flex items-center gap-1.5 text-[0.85rem] font-semibold"><Camera size={14} className="text-azul" />Fotos recentes</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {fotosRecentes.map((f, n) => (
                    <button key={f.id} type="button" onClick={() => setFoto({ fotos: fotosRecentes, indice: n })} className="aspect-square overflow-hidden rounded-lg bg-white/[0.04]">
                      <img src={urlFoto(f)} alt={f.legenda ?? ''} loading="lazy" className="h-full w-full object-cover transition-transform hover:scale-105" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="cartao p-4 text-[0.82rem] text-suave">
              <p className="mb-1 font-semibold text-texto">Como tudo se conversa</p>
              <p>Medições anotadas aqui entram no histórico do espaço e na Análise. Sensores fora da meta, mudanças de fase, importações de CSV e compras aparecem sozinhos.</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Link to="/sensores"><Botao pequeno icone={<Cpu size={13} />}>Sensores</Botao></Link>
                <Link to="/orcamento?aba=compras"><Botao pequeno icone={<ShoppingCart size={13} />}>Compras</Botao></Link>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <FormRegistro registro={editando} aoFechar={() => setEditando(null)} />
      {foto && <Galeria fotos={foto.fotos} inicio={foto.indice} aoFechar={() => setFoto(null)} />}
    </div>
  )
}

function Marcador({ cor }: { cor: string }) {
  return <span className="absolute -left-[25px] top-1/2 h-[9px] w-[9px] -translate-y-1/2 rounded-full border-2 border-fundo" style={{ background: cor }} />
}

function LinhaEvento({ e, mostrarEspaco }: { e: EventoDiario; mostrarEspaco: boolean }) {
  return (
    <div className="relative flex items-center gap-2 py-1 text-[0.84rem] text-suave" title={e.texto ?? undefined}>
      <Marcador cor={e.evento === 'fora_meta' ? '#f08c7a' : e.evento === 'na_meta' ? '#9ed8b4' : '#5b6560'} />
      <span className={clsx('flex items-center', COR_EVENTO[e.evento] ?? 'text-fraco')}>{ICONE_EVENTO[e.evento]}</span>
      <span className="text-texto">{e.titulo}</span>
      {e.texto && <span className="truncate text-fraco">· {e.texto}</span>}
      <span className="ml-auto shrink-0 text-[0.75rem] tabular-nums text-fraco">{mostrarEspaco && `${e.espaco} · `}{hora(e.data)}</span>
    </div>
  )
}

function CartaoRegistro({ r, mostrarEspaco, aoEditar, aoExcluir, aoFoto, aoPlanta }: {
  r: RegistroDiario; mostrarEspaco: boolean; aoEditar: () => void; aoExcluir: () => void; aoFoto: (i: number) => void; aoPlanta: (oid: string) => void
}) {
  const { data: cat } = useCatalogo()
  const metricas = useMemo(() => new Map(cat?.metricas.map((m) => [m.chave, m])), [cat])
  return (
    <article className="cartao group relative p-3.5 anim-surgir" onDoubleClick={aoEditar}>
      <Marcador cor={COR_TIPO[r.tipo] ?? '#a3ada6'} />
      <header className="flex items-start gap-2">
        <span className="mt-0.5 rounded-md px-1.5 py-0.5 text-[0.72rem] font-semibold text-[#101412]" style={{ background: COR_TIPO[r.tipo] ?? '#a3ada6' }}>{r.rotulo_tipo}</span>
        {r.gravidade && <span className="mt-0.5 rounded-md px-1.5 py-0.5 text-[0.72rem] font-medium" style={{ color: COR_GRAVIDADE[r.gravidade], background: `${COR_GRAVIDADE[r.gravidade]}22` }}>{r.gravidade}</span>}
        <h4 className="min-w-0 flex-1 font-semibold leading-snug">{r.titulo}</h4>
        <span className="shrink-0 text-[0.75rem] tabular-nums text-fraco">{mostrarEspaco && `${r.espaco} · `}{hora(r.data)}</span>
        <div className="-my-1 flex opacity-0 transition-opacity group-hover:opacity-100">
          <BotaoIcone titulo="Editar" onClick={aoEditar} className="!h-7 !w-7"><Pencil size={13} /></BotaoIcone>
          <BotaoIcone titulo="Excluir (vai para a Lixeira)" onClick={aoExcluir} className="!h-7 !w-7"><Trash2 size={13} /></BotaoIcone>
        </div>
      </header>
      {r.texto && <p className="mt-1.5 whitespace-pre-wrap text-[0.88rem] leading-relaxed text-suave">{r.texto}</p>}
      {(r.plantas.length > 0 || Object.keys(r.medicoes).length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {r.plantas.map((p) => (
            <button key={p.objeto_id} type="button" onClick={() => aoPlanta(p.objeto_id)} title={p.existe ? 'Ver o diário desta planta' : 'Este vaso não está mais na planta do espaço'}
              className={clsx('flex items-center gap-1 rounded-md bg-verde/10 px-1.5 py-0.5 text-[0.75rem] text-verde hover:bg-verde/20', !p.existe && 'opacity-60')}>
              <Sprout size={11} />{p.rotulo || 'planta'}
            </button>
          ))}
          {Object.entries(r.medicoes).map(([k, v]) => {
            const m = metricas.get(k)
            return <span key={k} className="rounded-md bg-azul/10 px-1.5 py-0.5 text-[0.75rem] text-azul">{m?.rotulo ?? k}: {fmt(v, m?.casas ?? 1)}{m?.unidade && ` ${m.unidade}`}</span>
          })}
        </div>
      )}
      {r.fotos.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {r.fotos.map((f, n) => (
            <button key={f.id} type="button" onClick={() => aoFoto(n)} className="h-20 w-20 overflow-hidden rounded-lg bg-white/[0.04]" title={f.legenda ?? undefined}>
              <img src={urlFoto(f)} alt={f.legenda ?? ''} loading="lazy" className="h-full w-full object-cover transition-transform hover:scale-105" />
            </button>
          ))}
        </div>
      )}
    </article>
  )
}
