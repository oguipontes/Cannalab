// Planta baixa 2D: onde o espaço é montado. Arrastar move (com encaixe de 5 cm;
// segure Alt para mover livre), a alça redonda gira, a quadrada redimensiona.
// Roda do mouse aproxima; arrastar o fundo move a vista.
import { Maximize } from 'lucide-react'
import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { BotaoIcone } from '../../componentes/ui'
import { type Catalogo, type Objeto, encaixarNaParede, fmt, nomeObjeto } from '../../lib/simulacao'

const GRADE = 0.05 // encaixe, em metros
const MARGEM = 44

interface Props {
  L: number
  C: number
  objetos: Objeto[]
  cat: Catalogo
  selecionados: string[]
  aoSelecionar: (ids: string[]) => void
  /** historico=true: guarda o estado anterior para o Ctrl+Z */
  aoMudar: (objetos: Objeto[], historico: boolean) => void
  aoSoltarTipo: (tipo: string, x: number, y: number) => void
}

type Arraste =
  | { modo: 'mover'; inicio: { x: number; y: number }; originais: Map<string, Objeto>; mudou: boolean }
  | { modo: 'girar' | 'redimensionar'; id: string; original: Objeto; mudou: boolean }
  | { modo: 'vista'; inicio: { x: number; y: number }; pan: { x: number; y: number } }

const encaixar = (v: number, livre: boolean) => (livre ? Math.round(v * 1000) / 1000 : Math.round(v / GRADE) * GRADE)
const limitar = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

/** Ponto (x, y) está sob o objeto? (no referencial girado do objeto) */
function sob(px: number, py: number, o: Objeto, folga = 0) {
  const a = (-o.rotacao * Math.PI) / 180
  const dx = px - o.x, dy = py - o.y
  const lx = dx * Math.cos(a) - dy * Math.sin(a)
  const ly = dx * Math.sin(a) + dy * Math.cos(a)
  return Math.abs(lx) <= o.largura / 2 + folga && Math.abs(ly) <= o.profundidade / 2 + folga
}

export function Editor2D({ L, C, objetos, cat, selecionados, aoSelecionar, aoMudar, aoSoltarTipo }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const [tamanho, setTamanho] = useState({ w: 600, h: 400 })
  const [vista, setVista] = useState({ zoom: 1, x: 0, y: 0 })
  const [arraste, setArraste] = useState<Arraste | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setTamanho({ w: e.contentRect.width, h: e.contentRect.height }))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const base = Math.max(10, Math.min((tamanho.w - 2 * MARGEM) / L, (tamanho.h - 2 * MARGEM) / C))
  const escala = base * vista.zoom
  const origem = { x: (tamanho.w - L * escala) / 2 + vista.x, y: (tamanho.h - C * escala) / 2 + vista.y }
  const px = (x: number) => origem.x + x * escala
  const py = (y: number) => origem.y + y * escala

  const paraMetros = (e: { clientX: number; clientY: number }) => {
    const r = caixa.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - origem.x) / escala, y: (e.clientY - r.top - origem.y) / escala }
  }

  // roda do mouse: zoom em torno do cursor
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const roda = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const cx = e.clientX - r.left, cy = e.clientY - r.top
      setVista((v) => {
        const zoom = limitar(v.zoom * Math.exp(-e.deltaY * 0.0015), 0.4, 8)
        const k = zoom / v.zoom
        const ox = (tamanho.w - L * base * v.zoom) / 2 + v.x
        const oy = (tamanho.h - C * base * v.zoom) / 2 + v.y
        const novoOx = cx - (cx - ox) * k, novoOy = cy - (cy - oy) * k
        return { zoom, x: novoOx - (tamanho.w - L * base * zoom) / 2, y: novoOy - (tamanho.h - C * base * zoom) / 2 }
      })
    }
    el.addEventListener('wheel', roda, { passive: false })
    return () => el.removeEventListener('wheel', roda)
  }, [tamanho, L, C, base])

  const luzes = useMemo(() => objetos.filter((o) => cat.tipos[o.tipo]?.parametros.ppf), [objetos, cat])
  // desenha do chão para o teto: o que está pendurado aparece por cima
  const ordenados = useMemo(() => [...objetos].sort((a, b) => a.elevacao - b.elevacao), [objetos])
  const selecionado = selecionados.length === 1 ? objetos.find((o) => o.id === selecionados[0]) : undefined

  const iniciarObjeto = (e: ReactPointerEvent, o: Objeto) => {
    e.stopPropagation()
    if (e.button !== 0) return
    let ids = selecionados
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      ids = selecionados.includes(o.id) ? selecionados.filter((s) => s !== o.id) : [...selecionados, o.id]
      aoSelecionar(ids)
    } else if (!selecionados.includes(o.id)) {
      ids = [o.id]
      aoSelecionar(ids)
    }
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    setArraste({ modo: 'mover', inicio: paraMetros(e), originais: new Map(objetos.filter((x) => ids.includes(x.id)).map((x) => [x.id, x])), mudou: false })
  }

  const iniciarAlca = (e: ReactPointerEvent, modo: 'girar' | 'redimensionar', o: Objeto) => {
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    setArraste({ modo, id: o.id, original: o, mudou: false })
  }

  const mover = (e: ReactPointerEvent) => {
    if (!arraste) return
    if (arraste.modo === 'vista') {
      setVista((v) => ({ ...v, x: arraste.pan.x + e.clientX - arraste.inicio.x, y: arraste.pan.y + e.clientY - arraste.inicio.y }))
      return
    }
    const p = paraMetros(e)
    const livre = e.altKey
    let novos: Objeto[]
    if (arraste.modo === 'mover') {
      const dx = p.x - arraste.inicio.x, dy = p.y - arraste.inicio.y
      if (!arraste.mudou && Math.hypot(dx, dy) * escala < 3) return
      novos = objetos.map((o) => {
        const orig = arraste.originais.get(o.id)
        if (!orig) return o
        const movido = { ...o, x: limitar(encaixar(orig.x + dx, livre), 0, L), y: limitar(encaixar(orig.y + dy, livre), 0, C) }
        const t = cat.tipos[o.tipo]
        return t?.parede && arraste.originais.size === 1 ? encaixarNaParede(movido, t, L, C) : movido
      })
    } else if (arraste.modo === 'girar') {
      const o = arraste.original
      let ang = (Math.atan2(p.y - o.y, p.x - o.x) * 180) / Math.PI + 90
      ang = livre ? Math.round(ang) : Math.round(ang / 15) * 15
      novos = objetos.map((x) => (x.id === o.id ? { ...x, rotacao: ((ang % 360) + 360) % 360 } : x))
    } else {
      const o = arraste.original
      const a = (-o.rotacao * Math.PI) / 180
      const dx = p.x - o.x, dy = p.y - o.y
      let lx = Math.max(0.05, encaixar(2 * Math.abs(dx * Math.cos(a) - dy * Math.sin(a)), livre))
      let ly = Math.max(0.05, encaixar(2 * Math.abs(dx * Math.sin(a) + dy * Math.cos(a)), livre))
      if (cat.tipos[o.tipo]?.forma === 'cilindro') lx = ly = Math.max(lx, ly)
      novos = objetos.map((x) => (x.id === o.id ? { ...x, largura: lx, profundidade: ly } : x))
    }
    aoMudar(novos, !arraste.mudou)
    if (!arraste.mudou) setArraste({ ...arraste, mudou: true })
  }

  const soltar = () => setArraste(null)

  const ajustar = () => setVista({ zoom: 1, x: 0, y: 0 })
  const passoGrade = escala * 0.5 < 14 ? 1 : 0.5

  return (
    <div ref={caixa} className="relative h-full w-full overflow-hidden rounded-xl bg-[#121613]"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-cannalab-tipo')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDrop={(e) => {
        const tipo = e.dataTransfer.getData('application/x-cannalab-tipo')
        if (!tipo) return
        e.preventDefault()
        const p = paraMetros(e)
        aoSoltarTipo(tipo, limitar(encaixar(p.x, false), 0, L), limitar(encaixar(p.y, false), 0, C))
      }}>
      <svg width={tamanho.w} height={tamanho.h} className="absolute inset-0 block touch-none select-none"
        onPointerDown={(e) => {
          if (e.button !== 0 && e.button !== 1) return
          if (e.button === 0 && !e.shiftKey) aoSelecionar([])
          ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
          setArraste({ modo: 'vista', inicio: { x: e.clientX, y: e.clientY }, pan: { x: vista.x, y: vista.y } })
        }}
        onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
        style={{ cursor: arraste?.modo === 'vista' ? 'grabbing' : 'default' }}>
        <defs>
          <pattern id="grade" width={passoGrade * escala} height={passoGrade * escala} patternUnits="userSpaceOnUse" x={origem.x} y={origem.y}>
            <path d={`M ${passoGrade * escala} 0 L 0 0 0 ${passoGrade * escala}`} fill="none" stroke="rgb(255 255 255 / 0.05)" strokeWidth={1} />
          </pattern>
        </defs>

        {/* piso, grade e paredes */}
        <rect x={px(0)} y={py(0)} width={L * escala} height={C * escala} fill="#171c18" />
        <rect x={px(0)} y={py(0)} width={L * escala} height={C * escala} fill="url(#grade)" />
        <rect x={px(0)} y={py(0)} width={L * escala} height={C * escala} fill="none" stroke="#a3ada6" strokeWidth={4} rx={2} />

        {/* cotas */}
        <g className="text-[11px]" fill="#8b958e">
          <line x1={px(0)} x2={px(L)} y1={py(0) - 18} y2={py(0) - 18} stroke="#4a534d" />
          <text x={px(L / 2)} y={py(0) - 23} textAnchor="middle">{fmt(L, 2)} m</text>
          <line x1={px(0) - 18} x2={px(0) - 18} y1={py(0)} y2={py(C)} stroke="#4a534d" />
          <text x={px(0) - 23} y={py(C / 2)} textAnchor="middle" transform={`rotate(-90 ${px(0) - 23} ${py(C / 2)})`}>{fmt(C, 2)} m</text>
        </g>

        {ordenados.map((o) => {
          const t = cat.tipos[o.tipo]
          const sel = selecionados.includes(o.id)
          const w = o.largura * escala, h = o.profundidade * escala
          const alto = o.elevacao >= 1.2
          const semLuz = t?.planta && luzes.length > 0 && !luzes.some((l) => sob(o.x, o.y, l, 0.15))
          const cor = t?.cor ?? '#8b958e'
          const contorno = sel ? 'var(--destaque)' : semLuz ? 'var(--amarelo)' : cor
          const comum = {
            onPointerDown: (e: ReactPointerEvent) => iniciarObjeto(e, o),
            onPointerEnter: () => setSobre(o.id), onPointerLeave: () => setSobre(null),
            style: { cursor: 'move' },
          }
          let forma
          if (t?.forma === 'cilindro') {
            forma = <ellipse cx={0} cy={0} rx={w / 2} ry={h / 2} fill={cor} fillOpacity={alto ? 0.12 : 0.28} stroke={contorno} strokeWidth={sel ? 2 : 1.2} strokeDasharray={semLuz && !sel ? '3 2' : undefined} {...comum} />
          } else if (t?.forma === 'camera') {
            const r = Math.max(5, w / 2)
            forma = <g {...comum}>
              <path d={`M 0 0 L ${-1.2 * escala * Math.sin(Math.PI / 6)} ${1.2 * escala * Math.cos(Math.PI / 6)} A ${1.2 * escala} ${1.2 * escala} 0 0 0 ${1.2 * escala * Math.sin(Math.PI / 6)} ${1.2 * escala * Math.cos(Math.PI / 6)} Z`} fill={cor} fillOpacity={0.08} stroke="none" />
              <circle r={r} fill={cor} fillOpacity={0.5} stroke={contorno} strokeWidth={sel ? 2 : 1.2} />
            </g>
          } else {
            const tenda = t?.forma === 'tenda'
            forma = <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={t?.forma === 'painel' ? 3 : 2}
              fill={cor} fillOpacity={tenda ? 0.06 : t?.forma === 'rede' ? 0.04 : alto ? 0.14 : 0.3}
              stroke={contorno} strokeWidth={sel ? 2 : tenda ? 1.5 : 1.2} strokeDasharray={tenda || t?.forma === 'rede' ? '6 4' : alto && !sel ? '4 3' : undefined} {...comum} />
          }
          const rotulo = o.planta_codigo || nomeObjeto(o, cat)
          // estufas: rótulo no canto; objetos pendurados só mostram o nome quando selecionados
          const tenda = t?.forma === 'tenda' || t?.forma === 'rede'
          const mostrarRotulo = t?.planta || (!alto || sel) && ((w > 46 && h > 16) || sel)
          return (
            <g key={o.id} transform={`translate(${px(o.x)} ${py(o.y)}) rotate(${o.rotacao})`}>
              {/* área iluminada (com folga) */}
              {t?.parametros.ppf && <rect x={-w / 2 - 0.15 * escala} y={-h / 2 - 0.15 * escala} width={w + 0.3 * escala} height={h + 0.3 * escala} rx={6} fill="none" stroke={cor} strokeOpacity={0.35} strokeDasharray="2 4" pointerEvents="none" />}
              {/* abertura da porta */}
              {t?.forma === 'porta' && o.tipo !== 'janela' && <path d={`M ${w / 2} 0 A ${w} ${w} 0 0 1 ${-w / 2} ${w} L ${-w / 2} 0`} fill="none" stroke={cor} strokeOpacity={0.4} strokeDasharray="3 3" pointerEvents="none" />}
              {forma}
              {mostrarRotulo && (
                <text x={tenda ? -w / 2 + 6 : 0} y={t?.planta ? 3.5 : tenda ? -h / 2 + 13 : h / 2 > 14 ? 4 : h / 2 + 12} textAnchor={tenda ? 'start' : 'middle'} pointerEvents="none"
                  className="text-[10px]" fill={t?.planta ? '#d7efe0' : '#a3ada6'} transform={tenda ? undefined : `rotate(${-o.rotacao})`}>
                  {rotulo.length > 18 ? `${rotulo.slice(0, 17)}…` : rotulo}
                </text>
              )}
            </g>
          )
        })}

        {/* alças do objeto selecionado */}
        {selecionado && (() => {
          const o = selecionado
          const w = o.largura * escala, h = o.profundidade * escala
          return (
            <g transform={`translate(${px(o.x)} ${py(o.y)}) rotate(${o.rotacao})`}>
              <line x1={0} y1={-h / 2} x2={0} y2={-h / 2 - 18} stroke="var(--destaque)" strokeWidth={1.2} />
              <circle cx={0} cy={-h / 2 - 22} r={6} fill="var(--fundo)" stroke="var(--destaque)" strokeWidth={1.5}
                style={{ cursor: 'grab' }} onPointerDown={(e) => iniciarAlca(e, 'girar', o)}><title>Girar (Alt: sem encaixe de 15°)</title></circle>
              <rect x={w / 2 - 5} y={h / 2 - 5} width={10} height={10} rx={2} fill="var(--fundo)" stroke="var(--destaque)" strokeWidth={1.5}
                style={{ cursor: 'nwse-resize' }} onPointerDown={(e) => iniciarAlca(e, 'redimensionar', o)}><title>Redimensionar</title></rect>
            </g>
          )
        })()}
      </svg>

      {/* dica do objeto sob o mouse */}
      {sobre && !arraste && (() => {
        const o = objetos.find((x) => x.id === sobre)
        if (!o) return null
        return (
          <div className="pointer-events-none absolute left-3 bottom-3 rounded-lg border border-linha-forte bg-superficie-2/95 px-2.5 py-1.5 text-[0.78rem] shadow-lg anim-aparecer">
            <p className="font-medium">{nomeObjeto(o, cat)}{o.planta_codigo && ` · ${o.planta_codigo}`}</p>
            <p className="text-fraco">{fmt(o.largura, 2)} × {fmt(o.profundidade, 2)} × {fmt(o.altura, 2)} m{o.elevacao > 0 && ` · a ${fmt(o.elevacao, 2)} m do piso`}</p>
          </div>
        )
      })()}

      <div className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-superficie-2/80 px-1.5 text-[0.75rem] text-fraco backdrop-blur">
        <span className="tabular-nums">{Math.round(vista.zoom * 100)}%</span>
        <BotaoIcone titulo="Ajustar à tela" onClick={ajustar} className="!h-7 !w-7"><Maximize size={13} /></BotaoIcone>
      </div>
    </div>
  )
}
