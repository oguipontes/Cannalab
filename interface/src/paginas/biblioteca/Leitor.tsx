// Leitor de PDF em tela cheia (pdf.js): rolagem contínua, zoom, destaques
// coloridos com comentários, notas por página e "continuar de onde parou".
// Rolagem lisa: só as páginas perto da tela são desenhadas, as últimas desenhadas
// ficam guardadas (voltar não redesenha), cada página só se atualiza quando algo
// dela muda e a camada de texto (seleção) existe apenas nas páginas visíveis.
import clsx from 'clsx'
import { ArrowLeft, Highlighter, Loader2, MessageSquarePlus, Minus, PanelRightClose, PanelRightOpen, Plus, StickyNote, Trash2 } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/TextLayer.css'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, BotaoIcone } from '../../componentes/ui'
import { api, url } from '../../lib/api'
import { useInvalidar, useObra } from '../../lib/consultas'
import type { Anotacao, Retangulo } from '../../lib/tipos'
import { useMoverParaLixeira } from '../../lib/lixeira'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const CORES = [
  { cor: '#f6e3a1', nome: 'Amarelo' },
  { cor: '#9ed8b4', nome: 'Verde' },
  { cor: '#b8d8f0', nome: 'Azul' },
  { cor: '#f2b8c6', nome: 'Rosa' },
  { cor: '#d7c4f0', nome: 'Lilás' },
]
const ESPACO = 16 // px entre páginas
const GUARDADAS = 14 // páginas desenhadas que continuam na memória
const SEM_ANOTACOES: Anotacao[] = []
// Telas de alta densidade: mais que 2× deixa o desenho lento sem ganho visível
const DPR = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2)
const ZOOMS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5]

interface Selecao { pagina: number; texto: string; retangulos: Retangulo[]; x: number; y: number }

export default function Leitor() {
  const { arquivoId } = useParams()
  const [params] = useSearchParams()
  const obraId = Number(params.get('obra')) || null
  const id = Number(arquivoId)
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const invalidar = useInvalidar()
  const mover = useMoverParaLixeira()
  const { erro } = useAvisos()
  const { data: obra } = useObra(obraId)
  const chaveAnot = ['anotacoes', id]
  const { data: anotacoes = [] } = useQuery({ queryKey: chaveAnot, queryFn: () => api.get<Anotacao[]>(`/arquivos/${id}/anotacoes`) })

  const area = useRef<HTMLDivElement>(null)
  const [total, setTotal] = useState(0)
  const [proporcao, setProporcao] = useState(1.294) // altura/largura (A4 ≈ 1.414, carta ≈ 1.294)
  const [larguraArea, setLarguraArea] = useState(900)
  const [zoom, setZoom] = useState(() => Number(localStorage.getItem('leitor-zoom')) || 1)
  const [atual, setAtual] = useState(1)
  const [painel, setPainel] = useState(() => localStorage.getItem('leitor-painel') !== '0')
  const [selecao, setSelecao] = useState<Selecao | null>(null)
  const [ativa, setAtiva] = useState<number | null>(null)
  const [comentando, setComentando] = useState(false)
  const [comentario, setComentario] = useState('')
  const posicionado = useRef(false)

  const larguraPagina = Math.round(Math.min(larguraArea - 64, 920) * zoom)
  const alturaPagina = Math.round(larguraPagina * proporcao)
  const passo = alturaPagina + ESPACO

  useEffect(() => localStorage.setItem('leitor-zoom', String(zoom)), [zoom])
  useEffect(() => localStorage.setItem('leitor-painel', painel ? '1' : '0'), [painel])

  // Largura disponível (muda ao redimensionar a janela ou abrir o painel)
  useEffect(() => {
    const el = area.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setLarguraArea(e.contentRect.width))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  // Página atual e faixa visível pela rolagem (no máximo uma vez por quadro)
  const [visiveis, setVisiveis] = useState<[number, number]>([1, 2])
  const quadro = useRef(0)
  const medir = useCallback(() => {
    quadro.current = 0
    const el = area.current
    if (!el || !total) return
    const topo = el.scrollTop - 16
    setAtual(Math.min(total, Math.max(1, Math.floor((topo + el.clientHeight * 0.35) / passo) + 1)))
    const a = Math.min(total, Math.max(1, Math.floor(topo / passo) + 1))
    const b = Math.min(total, Math.max(a, Math.floor((topo + el.clientHeight) / passo) + 1))
    setVisiveis((v) => (v[0] === a && v[1] === b ? v : [a, b]))
  }, [passo, total])
  const aoRolar = useCallback(() => {
    if (!quadro.current) quadro.current = requestAnimationFrame(medir)
  }, [medir])
  useEffect(() => { medir() }, [medir, larguraArea])
  useEffect(() => () => cancelAnimationFrame(quadro.current), [])

  // Páginas desenhadas: as visíveis, 1 acima e 2 abaixo, mais as últimas vistas
  const [vivas, setVivas] = useState<number[]>([])
  const larguraDesenhada = useRef(0)
  useEffect(() => {
    if (!total) return
    const perto: number[] = []
    for (let n = Math.max(1, visiveis[0] - 1); n <= Math.min(total, visiveis[1] + 2); n++) perto.push(n)
    const mudouZoom = larguraDesenhada.current !== larguraPagina
    larguraDesenhada.current = larguraPagina
    setVivas((v) => [...perto, ...(mudouZoom ? [] : v.filter((n) => !perto.includes(n)))].slice(0, Math.max(GUARDADAS, perto.length)))
  }, [visiveis, total, larguraPagina])
  const desenhar = useMemo(() => new Set(vivas), [vivas])

  const irPara = useCallback((pagina: number, suave = true) => {
    area.current?.scrollTo({ top: (pagina - 1) * passo + 8, behavior: suave ? 'smooth' : 'auto' })
  }, [passo])

  // Abre na página pedida (?pagina=) ou onde parou; marca como "lendo"
  useEffect(() => {
    if (posicionado.current || !total || !obra) return
    posicionado.current = true
    const inicial = Number(params.get('pagina')) || obra.ultima_pagina || 1
    requestAnimationFrame(() => irPara(Math.min(inicial, total), false))
    if (obra.status_leitura === 'a ler') api.patch(`/obras/${obra.id}`, { status_leitura: 'lendo' }).then(invalidar.biblioteca)
  }, [total, obra, params, irPara, invalidar])

  // Mantém a página ao mudar o zoom
  const zoomAnterior = useRef(zoom)
  useEffect(() => {
    if (zoomAnterior.current !== zoom) { irPara(atual, false); zoomAnterior.current = zoom }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom])

  // Salva a última página lida (com atraso, para não gravar a cada rolagem)
  useEffect(() => {
    if (!obraId || !posicionado.current) return
    const t = setTimeout(() => api.patch(`/obras/${obraId}`, { ultima_pagina: atual }).then(() => cliente.invalidateQueries({ queryKey: ['obras'] })), 1200)
    return () => clearTimeout(t)
  }, [atual, obraId, cliente])

  const mudarZoom = useCallback((direcao: 1 | -1) => setZoom((z) => {
    const i = ZOOMS.findIndex((v) => v >= z - 0.001)
    return ZOOMS[Math.min(Math.max(i + direcao, 0), ZOOMS.length - 1)]
  }), [])

  const voltar = useCallback(() => navegar(obraId ? `/biblioteca/${obraId}` : '/biblioteca'), [navegar, obraId])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const digitando = ['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); mudarZoom(1) }
      else if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); mudarZoom(-1) }
      else if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); setZoom(1) }
      else if (e.key === 'Escape' && !digitando) { if (selecao) setSelecao(null); else voltar() }
      else if (!digitando && (e.key === 'ArrowRight' || e.key === 'PageDown')) { e.preventDefault(); irPara(Math.min(atual + 1, total)) }
      else if (!digitando && (e.key === 'ArrowLeft' || e.key === 'PageUp')) { e.preventDefault(); irPara(Math.max(atual - 1, 1)) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [mudarZoom, voltar, selecao, atual, total, irPara])

  // Seleção de texto → barra flutuante de destaque
  function aoSoltarMouse() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.toString().trim()) { setSelecao(null); return }
    const intervalo = sel.getRangeAt(0)
    const paginaEl = (intervalo.startContainer.parentElement as HTMLElement | null)?.closest<HTMLElement>('[data-pagina]')
    if (!paginaEl) return
    const caixa = paginaEl.getBoundingClientRect()
    const linhas: Retangulo[] = []
    for (const r of Array.from(intervalo.getClientRects())) {
      if (r.width < 1 || r.height < 1) continue
      const n = { x: (r.left - caixa.left) / caixa.width, y: (r.top - caixa.top) / caixa.height, w: r.width / caixa.width, h: r.height / caixa.height }
      // junta pedaços da mesma linha (o pdf.js quebra o texto em vários spans)
      const mesma = linhas.find((l) => Math.abs(l.y - n.y) < n.h * 0.5 && n.x <= l.x + l.w + 0.01)
      if (mesma) { const fim = Math.max(mesma.x + mesma.w, n.x + n.w); mesma.x = Math.min(mesma.x, n.x); mesma.w = fim - mesma.x; mesma.h = Math.max(mesma.h, n.h) }
      else linhas.push(n)
    }
    const ultimo = intervalo.getBoundingClientRect()
    const raiz = area.current!.getBoundingClientRect()
    setComentando(false); setComentario('')
    setSelecao({
      pagina: Number(paginaEl.dataset.pagina), texto: sel.toString().replace(/\s+/g, ' ').trim(), retangulos: linhas,
      x: Math.min(Math.max(ultimo.left + ultimo.width / 2 - raiz.left, 120), raiz.width - 120), y: ultimo.top - raiz.top + area.current!.scrollTop,
    })
  }

  async function criarAnotacao(dados: Partial<Anotacao> & { pagina: number; tipo: 'destaque' | 'nota' }) {
    try {
      const nova = await api.post<Anotacao>(`/arquivos/${id}/anotacoes`, { retangulos: [], ...dados })
      cliente.setQueryData<Anotacao[]>(chaveAnot, (a) => [...(a ?? []), nova])
      invalidar.biblioteca()
      return nova
    } catch (e) { erro(e) }
  }

  async function destacar(cor: string, comComentario?: string) {
    if (!selecao) return
    const nova = await criarAnotacao({ pagina: selecao.pagina, tipo: 'destaque', cor, texto: selecao.texto, retangulos: selecao.retangulos, comentario: comComentario || null })
    window.getSelection()?.removeAllRanges()
    setSelecao(null)
    if (nova) setAtiva(nova.id)
  }

  async function editar(a: Anotacao, campos: Partial<Anotacao>) {
    cliente.setQueryData<Anotacao[]>(chaveAnot, (lista) => lista?.map((x) => (x.id === a.id ? { ...x, ...campos } : x)))
    await api.patch(`/anotacoes/${a.id}`, campos).catch(erro)
  }

  async function remover(a: Anotacao) {
    cliente.setQueryData<Anotacao[]>(chaveAnot, (lista) => lista?.filter((x) => x.id !== a.id))
    await mover(`/anotacoes/${a.id}`, a.tipo === 'destaque' ? 'O destaque' : 'A nota')
  }

  const porPagina = useMemo(() => {
    const m = new Map<number, Anotacao[]>()
    for (const a of anotacoes) m.set(a.pagina, [...(m.get(a.pagina) ?? []), a])
    return m
  }, [anotacoes])
  const paginaDaAtiva = ativa != null ? anotacoes.find((a) => a.id === ativa)?.pagina : undefined

  const abrirAnotacao = useCallback((anotId: number) => { setAtiva(anotId); setPainel(true) }, [setAtiva])
  const paginas = useMemo(() => Array.from({ length: total }, (_, i) => i + 1), [total])

  const arquivo = obra?.arquivos.find((a) => a.id === id)

  return (
    <div className="flex h-screen w-screen flex-col bg-[#0c0f0d]">
      {/* Barra de ferramentas */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-linha bg-lateral px-3">
        <BotaoIcone titulo="Voltar à biblioteca (Esc)" onClick={voltar}><ArrowLeft size={17} /></BotaoIcone>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-[0.92rem] font-medium">{obra?.titulo ?? arquivo?.nome_original ?? 'Documento'}</p>
        </div>
        <div className="flex items-center gap-1.5 text-[0.87rem] text-suave">
          <input value={atual} onChange={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= total) irPara(n) }}
            className="h-7 w-11 rounded-md border border-linha bg-superficie-2 text-center tabular-nums focus:border-destaque/60 focus:outline-none" aria-label="Página" />
          <span className="tabular-nums">de {total || '…'}</span>
        </div>
        <div className="mx-2 h-5 w-px bg-linha" />
        <BotaoIcone titulo="Diminuir (Ctrl −)" onClick={() => mudarZoom(-1)}><Minus size={15} /></BotaoIcone>
        <button type="button" onClick={() => setZoom(1)} title="Ajustar à largura (Ctrl 0)" className="w-12 text-center text-[0.82rem] tabular-nums text-suave hover:text-texto">{Math.round(zoom * 100)}%</button>
        <BotaoIcone titulo="Aumentar (Ctrl +)" onClick={() => mudarZoom(1)}><Plus size={15} /></BotaoIcone>
        <div className="mx-2 h-5 w-px bg-linha" />
        <BotaoIcone titulo={painel ? 'Esconder anotações' : 'Mostrar anotações'} ativo={painel} onClick={() => setPainel(!painel)}>
          {painel ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
        </BotaoIcone>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Páginas */}
        <div ref={area} onScroll={aoRolar} onMouseUp={aoSoltarMouse} className="relative min-w-0 flex-1 overflow-auto">
          <Document file={url(`/arquivos/${id}/pdf`)} loading={<Carregando />} error={<p className="p-10 text-center text-vermelho">Não foi possível abrir este PDF.</p>}
            onLoadSuccess={async (pdf) => {
              setTotal(pdf.numPages)
              const v = (await pdf.getPage(1)).getViewport({ scale: 1 })
              setProporcao(v.height / v.width)
            }}>
            <div className="flex flex-col items-center py-4" style={{ gap: ESPACO, minWidth: larguraPagina + 32 }}>
              {paginas.map((n) => (
                <PaginaPdf key={n} n={n} largura={larguraPagina} altura={alturaPagina} desenhar={desenhar.has(n)}
                  texto={n >= visiveis[0] && n <= visiveis[1]} anotacoes={porPagina.get(n) ?? SEM_ANOTACOES}
                  ativa={paginaDaAtiva === n ? ativa : null} aoAbrir={abrirAnotacao} />
              ))}
            </div>
          </Document>

          {/* Barra flutuante ao selecionar texto */}
          {selecao && (
            <div className="anim-surgir absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-xl border border-linha-forte bg-superficie-2/95 p-1.5 shadow-2xl backdrop-blur-xl"
              style={{ left: selecao.x, top: selecao.y }} onMouseUp={(e) => e.stopPropagation()} onMouseDown={(e) => e.preventDefault()}>
              {comentando ? (
                <div className="flex w-[280px] flex-col gap-2 p-1">
                  <AreaTexto autoFocus value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} placeholder="Seu comentário sobre o trecho…"
                    onMouseDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) destacar(CORES[0].cor, comentario) }} />
                  <div className="flex justify-end gap-1.5">
                    <Botao pequeno variante="fantasma" onClick={() => setComentando(false)}>Voltar</Botao>
                    <Botao pequeno variante="primario" onClick={() => destacar(CORES[0].cor, comentario)}>Salvar</Botao>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  <Highlighter size={14} className="mx-1 text-fraco" />
                  {CORES.map((c) => (
                    <button key={c.cor} type="button" title={`Destacar em ${c.nome}`} onClick={() => destacar(c.cor)}
                      className="h-6 w-6 rounded-full border-2 border-transparent transition-transform hover:scale-115 hover:border-white/60" style={{ background: c.cor }} />
                  ))}
                  <div className="mx-1 h-5 w-px bg-linha" />
                  <button type="button" onClick={() => setComentando(true)} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[0.85rem] text-suave hover:bg-white/5 hover:text-texto">
                    <MessageSquarePlus size={14} /> Comentar
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {painel && (
          <PainelAnotacoes anotacoes={anotacoes} ativa={ativa} pagina={atual}
            aoIr={(a) => { setAtiva(a.id); irPara(a.pagina) }} aoEditar={editar} aoRemover={remover}
            aoNota={(texto) => criarAnotacao({ pagina: atual, tipo: 'nota', comentario: texto, cor: '#f6e3a1' })} />
        )}
      </div>
    </div>
  )
}

/** Uma página. Só se redesenha quando o tamanho, as anotações dela ou o destaque ativo mudam. */
const PaginaPdf = memo(function PaginaPdf({ n, largura, altura, desenhar, texto, anotacoes, ativa, aoAbrir }: {
  n: number; largura: number; altura: number; desenhar: boolean; texto: boolean
  anotacoes: Anotacao[]; ativa: number | null; aoAbrir: (id: number) => void
}) {
  const nota = anotacoes.find((a) => a.tipo === 'nota')
  return (
    <div data-pagina={n} className="relative shrink-0 overflow-hidden rounded-[3px] bg-white shadow-[0_2px_18px_rgb(0_0_0/0.45)]"
      style={{ width: largura, height: altura, contain: 'strict', contentVisibility: desenhar ? 'visible' : 'auto', containIntrinsicSize: `${largura}px ${altura}px` }}>
      {desenhar ? (
        <Page pageNumber={n} width={largura} devicePixelRatio={DPR} renderAnnotationLayer={false} renderTextLayer={texto} loading={null} />
      ) : <span className="absolute inset-0 flex items-center justify-center text-sm text-black/25">{n}</span>}
      {/* Destaques desta página */}
      {anotacoes.map((a) => a.retangulos.map((r, j) => (
        <div key={`${a.id}-${j}`} onClick={() => aoAbrir(a.id)}
          className={clsx('destaque-pdf absolute cursor-pointer', ativa === a.id && 'outline outline-2 outline-offset-1')}
          style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, background: a.cor ?? '#f6e3a1', opacity: 0.55, outlineColor: a.cor ?? undefined }} />
      )))}
      {nota && (
        <button type="button" onClick={() => aoAbrir(nota.id)}
          className="absolute right-2 top-2 z-[3] rounded-md bg-amarelo p-1 text-black/70 shadow" title="Esta página tem notas"><StickyNote size={14} /></button>
      )}
    </div>
  )
})

function Carregando() {
  return <div className="flex h-[60vh] items-center justify-center gap-2 text-suave"><Loader2 size={18} className="animate-spin" /> Abrindo PDF…</div>
}

function PainelAnotacoes({ anotacoes, ativa, pagina, aoIr, aoEditar, aoRemover, aoNota }: {
  anotacoes: Anotacao[]; ativa: number | null; pagina: number
  aoIr: (a: Anotacao) => void; aoEditar: (a: Anotacao, c: Partial<Anotacao>) => void; aoRemover: (a: Anotacao) => void; aoNota: (t: string) => void
}) {
  const [nota, setNota] = useState('')
  const ordenadas = [...anotacoes].sort((a, b) => a.pagina - b.pagina || (a.retangulos[0]?.y ?? 0) - (b.retangulos[0]?.y ?? 0))
  useEffect(() => { if (ativa) document.getElementById(`anot-${ativa}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [ativa])
  return (
    <aside className="flex w-[320px] shrink-0 flex-col border-l border-linha bg-lateral anim-deslizar">
      <div className="border-b border-linha p-3">
        <AreaTexto value={nota} onChange={(e) => setNota(e.target.value)} rows={2} className="min-h-12 text-[0.87rem]" placeholder={`Nota na página ${pagina}…`}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && nota.trim()) { aoNota(nota.trim()); setNota('') } }} />
        {nota.trim() && <div className="mt-2 flex justify-end"><Botao pequeno variante="primario" onClick={() => { aoNota(nota.trim()); setNota('') }}>Adicionar nota</Botao></div>}
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <p className="mb-2 px-1 text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">{anotacoes.length} {anotacoes.length === 1 ? "anotação" : "anotações"}</p>
        {anotacoes.length === 0 && (
          <p className="px-1 text-[0.85rem] leading-relaxed text-fraco">Selecione um trecho do texto para destacá-lo com uma cor ou comentar. Os destaques ficam salvos aqui.</p>
        )}
        <div className="flex flex-col gap-2">
          {ordenadas.map((a) => (
            <div key={a.id} id={`anot-${a.id}`} onClick={() => aoIr(a)}
              className={clsx('group cursor-pointer rounded-xl border bg-superficie p-2.5 transition-colors', ativa === a.id ? 'border-destaque/50' : 'border-linha hover:border-linha-forte')}>
              <div className="mb-1 flex items-center justify-between text-[0.72rem] text-fraco">
                <span className="flex items-center gap-1.5">{a.tipo === 'nota' ? <StickyNote size={11} /> : <Highlighter size={11} />} página {a.pagina}</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); aoRemover(a) }} className="rounded p-0.5 opacity-0 hover:text-vermelho group-hover:opacity-100" aria-label="Excluir"><Trash2 size={12} /></button>
              </div>
              {a.texto && <p className="selecionavel border-l-[3px] pl-2 text-[0.85rem] italic leading-snug" style={{ borderColor: a.cor ?? '#f6e3a1' }}>{a.texto}</p>}
              {ativa === a.id ? (
                <div className="mt-2 flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
                  <AreaTexto defaultValue={a.comentario ?? ''} rows={2} className="min-h-12 text-[0.85rem]" placeholder="Comentário…"
                    onBlur={(e) => e.target.value !== (a.comentario ?? '') && aoEditar(a, { comentario: e.target.value || null })} />
                  {a.tipo === 'destaque' && (
                    <div className="flex gap-1.5">
                      {CORES.map((c) => (
                        <button key={c.cor} type="button" title={c.nome} onClick={() => aoEditar(a, { cor: c.cor })}
                          className={clsx('h-4 w-4 rounded-full', a.cor === c.cor && 'ring-2 ring-white/70 ring-offset-1 ring-offset-superficie')} style={{ background: c.cor }} />
                      ))}
                    </div>
                  )}
                </div>
              ) : a.comentario && <p className="mt-1.5 text-[0.84rem] text-suave">{a.comentario}</p>}
            </div>
          ))}
        </div>
      </div>
    </aside>
  )
}
