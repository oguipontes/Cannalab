// Peças visuais reutilizadas em todo o app (botões, campos, modal, chips...).
import clsx from 'clsx'
import { Star, X } from 'lucide-react'
import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, forwardRef, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// --- Botões ------------------------------------------------------------------
type Variante = 'primario' | 'secundario' | 'fantasma' | 'perigo'
const VARIANTES: Record<Variante, string> = {
  primario: 'bg-destaque text-destaque-texto hover:brightness-110 font-medium shadow-[0_1px_0_rgb(255_255_255/0.25)_inset]',
  secundario: 'bg-superficie-3 text-texto hover:bg-[#303833] border border-linha',
  fantasma: 'text-suave hover:text-texto hover:bg-white/5',
  perigo: 'bg-vermelho/15 text-vermelho hover:bg-vermelho/25',
}

interface PropsBotao extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante
  icone?: ReactNode
  pequeno?: boolean
}

export const Botao = forwardRef<HTMLButtonElement, PropsBotao>(function Botao(
  { variante = 'secundario', icone, pequeno, className, children, ...resto }, ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-[10px] whitespace-nowrap transition-all duration-150 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none',
        pequeno ? 'h-7 px-2.5 text-[0.85rem]' : 'h-9 px-3.5 text-[0.93rem]',
        VARIANTES[variante], className,
      )}
      {...resto}
    >
      {icone}
      {children}
    </button>
  )
})

export function BotaoIcone({ titulo, className, ativo, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { titulo: string; ativo?: boolean }) {
  return (
    <button
      type="button"
      title={titulo}
      aria-label={titulo}
      className={clsx(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] transition-colors active:scale-95 disabled:opacity-30',
        ativo ? 'bg-destaque/15 text-destaque' : 'text-suave hover:bg-white/6 hover:text-texto',
        className,
      )}
      {...resto}
    />
  )
}

// --- Campos ------------------------------------------------------------------
const estiloCampo =
  'w-full rounded-[10px] bg-superficie-2 border border-linha px-3 text-texto placeholder:text-fraco transition-colors focus:border-destaque/60 focus:bg-superficie-3 focus:outline-none'

export function Rotulo({ texto, dica, children }: { texto: string; dica?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[0.8rem] font-medium text-suave">
        {texto}
        {dica && <span className="ml-1.5 font-normal text-fraco">{dica}</span>}
      </span>
      {children}
    </label>
  )
}

export const Campo = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Campo({ className, ...resto }, ref) {
  return <input ref={ref} className={clsx(estiloCampo, 'h-9', className)} {...resto} />
})

export function AreaTexto({ className, ...resto }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(estiloCampo, 'min-h-20 resize-y py-2 leading-relaxed', className)} {...resto} />
}

export function Seletor({ valor, aoMudar, opcoes, className }: {
  valor: string
  aoMudar: (v: string) => void
  opcoes: { valor: string; rotulo: string }[]
  className?: string
}) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} className={clsx(estiloCampo, 'h-9 appearance-none pr-8', className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23a3ada6' stroke-width='2.5'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center' }}>
      {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
    </select>
  )
}

/** Controle segmentado estilo macOS. */
export function Segmentado<T extends string>({ valor, aoMudar, opcoes, pequeno }: {
  valor: T
  aoMudar: (v: T) => void
  opcoes: { valor: T; rotulo: ReactNode; titulo?: string }[]
  pequeno?: boolean
}) {
  return (
    <div className="inline-flex rounded-[10px] bg-superficie-2 p-0.5 border border-linha">
      {opcoes.map((o) => (
        <button key={o.valor} type="button" title={o.titulo} onClick={() => aoMudar(o.valor)}
          className={clsx('rounded-[8px] px-3 transition-all inline-flex items-center gap-1.5', pequeno ? 'h-6 text-[0.8rem]' : 'h-7 text-[0.87rem]',
            valor === o.valor ? 'bg-superficie-3 text-texto shadow-sm' : 'text-suave hover:text-texto')}>
          {o.rotulo}
        </button>
      ))}
    </div>
  )
}

export function Interruptor({ ligado, aoMudar, rotulo }: { ligado: boolean; aoMudar: (v: boolean) => void; rotulo?: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} onClick={() => aoMudar(!ligado)}
      className={clsx('relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors', ligado ? 'bg-destaque' : 'bg-superficie-3 border border-linha-forte')}>
      <span className={clsx('absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all', ligado ? 'left-[18px]' : 'left-[2px]')} />
    </button>
  )
}

// --- Chips, estrelas, progresso ---------------------------------------------
export function Chip({ texto, cor, aoRemover, onClick, ativo, className }: {
  texto: ReactNode; cor?: string | null; aoRemover?: () => void; onClick?: () => void; ativo?: boolean; className?: string
}) {
  const c = cor ?? '#a3ada6'
  return (
    <span onClick={onClick}
      className={clsx('inline-flex h-[22px] max-w-full items-center gap-1 rounded-full px-2 text-[0.78rem] font-medium', onClick && 'cursor-pointer hover:brightness-125', ativo && 'ring-1 ring-current', className)}
      style={{ background: `color-mix(in srgb, ${c} 16%, transparent)`, color: c }}>
      <span className="truncate">{texto}</span>
      {aoRemover && (
        <button type="button" onClick={(e) => { e.stopPropagation(); aoRemover() }} className="-mr-1 rounded-full p-0.5 hover:bg-white/10" aria-label="Remover">
          <X size={11} />
        </button>
      )}
    </span>
  )
}

export function Ponto({ cor, tamanho = 8 }: { cor?: string | null; tamanho?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: tamanho, height: tamanho, background: cor ?? '#6d7871' }} />
}

export function Estrelas({ valor, aoMudar, tamanho = 14 }: { valor: number; aoMudar?: (v: number) => void; tamanho?: number }) {
  const [sobre, setSobre] = useState(0)
  const exibido = sobre || valor
  return (
    <div className="inline-flex" onMouseLeave={() => setSobre(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!aoMudar} onMouseEnter={() => aoMudar && setSobre(n)}
          onClick={() => aoMudar?.(n === valor ? 0 : n)} className="p-[1px] disabled:cursor-default" aria-label={`${n} estrelas`}>
          <Star size={tamanho} className={n <= exibido ? 'fill-amarelo text-amarelo' : 'text-fraco/50'} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  )
}

export function Progresso({ valor, cor, altura = 6, className }: { valor: number; cor?: string | null; altura?: number; className?: string }) {
  return (
    <div className={clsx('w-full overflow-hidden rounded-full bg-white/6', className)} style={{ height: altura }}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0, valor))}%`, background: cor ?? 'var(--destaque)' }} />
    </div>
  )
}

/** Anel de progresso (estilo Apple Watch). */
export function Anel({ valor, tamanho = 56, espessura = 6, cor, children }: { valor: number; tamanho?: number; espessura?: number; cor?: string; children?: ReactNode }) {
  const r = (tamanho - espessura) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: tamanho, height: tamanho }}>
      <svg width={tamanho} height={tamanho} className="-rotate-90">
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth={espessura} />
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={cor ?? 'var(--destaque)'} strokeWidth={espessura} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, valor) / 100)} style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  )
}

// --- Estrutura ---------------------------------------------------------------
export function Cartao({ titulo, subtitulo, acao, children, className, semPadding }: {
  titulo?: ReactNode; subtitulo?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string; semPadding?: boolean
}) {
  return (
    <section className={clsx('cartao flex flex-col', !semPadding && 'p-[calc(18px*var(--espaco))]', className)}>
      {(titulo || acao) && (
        <header className={clsx('mb-3 flex items-start justify-between gap-3', semPadding && 'px-[18px] pt-[18px]')}>
          <div className="min-w-0">
            {titulo && <h3 className="text-[0.95rem] font-semibold tracking-tight">{titulo}</h3>}
            {subtitulo && <p className="mt-0.5 text-[0.82rem] leading-snug text-fraco">{subtitulo}</p>}
          </div>
          {acao}
        </header>
      )}
      {children}
    </section>
  )
}

export function Cabecalho({ titulo, subtitulo, acoes }: { titulo: ReactNode; subtitulo?: ReactNode; acoes?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.02em]">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-suave">{subtitulo}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </header>
  )
}

export function Vazio({ icone, titulo, texto, acao }: { icone: ReactNode; titulo: string; texto?: string; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center anim-aparecer">
      <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-destaque/10 text-destaque">{icone}</div>
      <p className="font-semibold">{titulo}</p>
      {texto && <p className="max-w-sm text-[0.9rem] text-suave">{texto}</p>}
      {acao && <div className="mt-3">{acao}</div>}
    </div>
  )
}

export function Esqueleto({ className }: { className?: string }) {
  return <div className={clsx('esqueleto', className)} />
}

export function Atalho({ teclas }: { teclas: string }) {
  return (
    <span className="inline-flex gap-0.5">
      {teclas.split('+').map((t) => (
        <kbd key={t} className="min-w-[18px] rounded-[5px] border border-linha-forte bg-white/5 px-1 text-center font-sans text-[0.72rem] text-suave">{t}</kbd>
      ))}
    </span>
  )
}

// --- Modal -------------------------------------------------------------------
export function Modal({ aberto, aoFechar, titulo, children, rodape, largura = 560 }: {
  aberto: boolean; aoFechar: () => void; titulo?: ReactNode; children: ReactNode; rodape?: ReactNode; largura?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); aoFechar() } }
    window.addEventListener('keydown', tecla, true)
    const anterior = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('input:not([type=hidden]),textarea,select,button[data-foco]')?.focus())
    return () => { window.removeEventListener('keydown', tecla, true); anterior?.focus?.() }
  }, [aberto, aoFechar])
  if (!aberto) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 p-6 pt-[8vh] backdrop-blur-[3px] anim-aparecer" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div ref={ref} role="dialog" aria-modal className="anim-surgir flex max-h-[84vh] w-full flex-col rounded-[18px] border border-linha-forte bg-superficie shadow-[0_24px_80px_rgb(0_0_0/0.55)]" style={{ maxWidth: largura }}>
        {titulo && (
          <div className="flex items-center justify-between border-b border-linha px-5 py-3.5">
            <h2 className="text-[1.05rem] font-semibold tracking-tight">{titulo}</h2>
            <BotaoIcone titulo="Fechar (Esc)" onClick={aoFechar}><X size={16} /></BotaoIcone>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {rodape && <div className="flex items-center justify-end gap-2 border-t border-linha px-5 py-3">{rodape}</div>}
      </div>
    </div>,
    document.body,
  )
}

// --- Menu de contexto simples ------------------------------------------------
export function Menu({ gatilho, itens }: {
  gatilho: (abrir: () => void) => ReactNode
  itens: ({ rotulo: string; icone?: ReactNode; acao: () => void; perigo?: boolean } | 'separador')[]
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const ancora = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!pos) return
    const fechar = () => setPos(null)
    window.addEventListener('mousedown', fechar)
    window.addEventListener('blur', fechar)
    return () => { window.removeEventListener('mousedown', fechar); window.removeEventListener('blur', fechar) }
  }, [pos])
  const abrir = () => {
    const r = ancora.current!.getBoundingClientRect()
    setPos({ x: Math.min(r.right - 200, window.innerWidth - 210), y: r.bottom + 4 })
  }
  return (
    <span ref={ancora} className="inline-flex">
      {gatilho(abrir)}
      {pos && createPortal(
        <div className="anim-surgir fixed z-[60] w-[200px] rounded-xl border border-linha-forte bg-superficie-2/95 p-1 shadow-2xl backdrop-blur-xl" style={{ left: Math.max(8, pos.x), top: pos.y }} onMouseDown={(e) => e.stopPropagation()}>
          {itens.map((it, i) => it === 'separador'
            ? <div key={i} className="my-1 h-px bg-linha" />
            : (
              <button key={i} type="button" onClick={() => { setPos(null); it.acao() }}
                className={clsx('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.9rem]', it.perigo ? 'text-vermelho hover:bg-vermelho/12' : 'hover:bg-destaque/15')}>
                <span className="text-suave">{it.icone}</span>{it.rotulo}
              </button>
            ))}
        </div>,
        document.body,
      )}
    </span>
  )
}

// --- Entrada de chips (etiquetas, coleções, autores) -------------------------
export function EntradaChips({ valores, aoMudar, sugestoes = [], placeholder, cores }: {
  valores: string[]; aoMudar: (v: string[]) => void; sugestoes?: string[]; placeholder?: string; cores?: Record<string, string | null>
}) {
  const [texto, setTexto] = useState('')
  const id = useId()
  const adicionar = (v: string) => {
    const limpo = v.trim()
    if (limpo && !valores.some((x) => x.toLowerCase() === limpo.toLowerCase())) aoMudar([...valores, limpo])
    setTexto('')
  }
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1 rounded-[10px] border border-linha bg-superficie-2 px-2 py-1.5 focus-within:border-destaque/60">
      {valores.map((v) => <Chip key={v} texto={v} cor={cores?.[v.toLowerCase()] ?? undefined} aoRemover={() => aoMudar(valores.filter((x) => x !== v))} />)}
      <input list={id} value={texto} placeholder={valores.length ? '' : placeholder}
        onChange={(e) => {
          const v = e.target.value
          if (v.endsWith(',') || v.endsWith(';')) adicionar(v.slice(0, -1))
          else if (sugestoes.includes(v)) adicionar(v)
          else setTexto(v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && texto) { e.preventDefault(); adicionar(texto) }
          if (e.key === 'Backspace' && !texto && valores.length) aoMudar(valores.slice(0, -1))
        }}
        onBlur={() => texto && adicionar(texto)}
        className="h-6 min-w-[120px] flex-1 bg-transparent px-1 text-texto placeholder:text-fraco focus:outline-none" />
      <datalist id={id}>{sugestoes.filter((s) => !valores.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  )
}

export function SeletorCor({ valor, aoMudar, cores }: { valor: string | null; aoMudar: (c: string) => void; cores: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {cores.map((c) => (
        <button key={c} type="button" onClick={() => aoMudar(c)} aria-label={`Cor ${c}`}
          className={clsx('h-6 w-6 rounded-full transition-transform hover:scale-110', valor?.toLowerCase() === c.toLowerCase() && 'ring-2 ring-white/80 ring-offset-2 ring-offset-superficie')}
          style={{ background: c }} />
      ))}
    </div>
  )
}
