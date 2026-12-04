// Linha do tempo (estilo Gantt) dos marcos: uma barra por marco, do início ao prazo,
// preenchida conforme o progresso, com a linha de "hoje". Serve ao plano real e ao rascunho.
import clsx from 'clsx'
import { type ReactNode, useMemo, useState } from 'react'
import { dataCurta } from '../../lib/formato'

export interface FaixaTempo {
  chave: string | number
  titulo: string
  inicio: string | null
  fim: string | null
  cor: string | null
  progresso?: number
  detalhe?: string
  atrasado?: boolean
}

const DIA = 86_400_000
const ms = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).getTime()
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Completa as datas que faltam: início = fim do anterior (ou início do projeto); fim = início + 30 dias. */
function completar(faixas: FaixaTempo[], inicioProjeto: string): (FaixaTempo & { a: number; b: number; estimado: boolean })[] {
  let cursor = ms(inicioProjeto)
  return faixas.map((f) => {
    const b0 = f.fim ? ms(f.fim) : null
    let a = f.inicio ? ms(f.inicio) : Math.min(cursor, b0 ?? cursor)
    let b = b0 ?? a + 30 * DIA
    if (b - a < 3 * DIA) a = b - 3 * DIA
    if (b < a) [a, b] = [b, a]
    cursor = Math.max(cursor, b)
    return { ...f, a, b, estimado: !f.inicio || !f.fim }
  })
}

export function LinhaDoTempo({ faixas, inicio, fim, aoClicar, selecionada, extra }: {
  faixas: FaixaTempo[]
  inicio: string
  fim: string
  aoClicar?: (chave: FaixaTempo['chave']) => void
  selecionada?: FaixaTempo['chave'] | null
  /** Conteúdo mostrado logo abaixo da faixa selecionada (ex.: as tarefas do marco). */
  extra?: ReactNode
}) {
  const [sobre, setSobre] = useState<FaixaTempo['chave'] | null>(null)
  const linhas = useMemo(() => completar(faixas, inicio), [faixas, inicio])
  const min = Math.min(ms(inicio), ...linhas.map((l) => l.a))
  const max = Math.max(ms(fim), ...linhas.map((l) => l.b), min + 60 * DIA)
  const pos = (t: number) => ((t - min) / (max - min)) * 100
  const hoje = Date.now()

  const marcas = useMemo(() => {
    const lista: { t: number; rotulo: string; ano: boolean }[] = []
    const d = new Date(min)
    d.setDate(1); d.setHours(12)
    d.setMonth(d.getMonth() + 1)
    const meses = (max - min) / (30 * DIA)
    const passo = meses > 18 ? 3 : meses > 9 ? 2 : 1
    while (d.getTime() < max) {
      if (d.getMonth() % passo === 0) lista.push({ t: d.getTime(), rotulo: MESES[d.getMonth()], ano: d.getMonth() === 0 })
      d.setMonth(d.getMonth() + 1)
    }
    return lista
  }, [min, max])

  if (!faixas.length) return null
  return (
    <div className="select-none">
      {/* eixo dos meses */}
      <div className="grid grid-cols-[minmax(140px,220px)_1fr] gap-3">
        <div />
        <div className="relative h-5 text-[0.7rem] text-fraco">
          {marcas.map((m) => (
            <span key={m.t} className={clsx('absolute -translate-x-1/2 tabular-nums', m.ano && 'font-semibold text-suave')} style={{ left: `${pos(m.t)}%` }}>
              {m.ano ? new Date(m.t).getFullYear() : m.rotulo}
            </span>
          ))}
          {hoje > min && hoje < max && (
            <span className="absolute top-0 -translate-x-1/2 rounded bg-destaque px-1 text-[0.62rem] font-semibold leading-4 text-destaque-texto" style={{ left: `${pos(hoje)}%` }}>hoje</span>
          )}
        </div>
      </div>

      <div className="relative">
        {linhas.map((l) => {
          const cor = l.cor ?? 'var(--destaque)'
          const ativa = selecionada === l.chave
          return (
            <div key={l.chave}>
              <div role={aoClicar ? 'button' : undefined} tabIndex={aoClicar ? 0 : undefined}
                onClick={() => aoClicar?.(l.chave)} onKeyDown={(e) => e.key === 'Enter' && aoClicar?.(l.chave)}
                onMouseEnter={() => setSobre(l.chave)} onMouseLeave={() => setSobre(null)}
                className={clsx('group grid grid-cols-[minmax(140px,220px)_1fr] items-center gap-3 rounded-lg py-1', aoClicar && 'cursor-pointer', ativa ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]')}>
                <div className="min-w-0 pl-2">
                  <p className={clsx('truncate text-[0.86rem]', (l.progresso ?? 0) >= 100 && 'text-fraco line-through')}>{l.titulo}</p>
                  {l.detalhe && <p className="truncate text-[0.72rem] text-fraco">{l.detalhe}</p>}
                </div>
                <div className="relative h-7">
                  {marcas.map((m) => <span key={m.t} className="absolute inset-y-[-4px] w-px bg-white/[0.04]" style={{ left: `${pos(m.t)}%` }} />)}
                  {hoje > min && hoje < max && <span className="absolute inset-y-[-4px] w-px bg-destaque/60" style={{ left: `${pos(hoje)}%` }} />}
                  <div className={clsx('absolute top-1/2 h-[14px] -translate-y-1/2 overflow-hidden rounded-[4px] transition-[filter]', l.estimado && 'border border-dashed', 'group-hover:brightness-110')}
                    style={{
                      left: `${pos(l.a)}%`, width: `max(6px, ${pos(l.b) - pos(l.a)}%)`,
                      background: `color-mix(in srgb, ${cor} 28%, transparent)`, borderColor: l.estimado ? cor : undefined,
                    }}>
                    <div className="h-full" style={{ width: `${l.progresso ?? 0}%`, background: cor }} />
                  </div>
                  {l.atrasado && <span className="absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-vermelho ring-2 ring-superficie" style={{ left: `calc(${pos(l.b)}% + 6px)` }} />}
                  {sobre === l.chave && (
                    <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-linha-forte bg-superficie-3 px-2.5 py-1.5 text-[0.75rem] shadow-xl"
                      style={{ left: `clamp(0px, ${pos(l.a)}%, calc(100% - 220px))` }}>
                      <p className="font-medium">{l.titulo}</p>
                      <p className="text-suave">{dataCurta(new Date(l.a).toISOString())} → {dataCurta(new Date(l.b).toISOString())}
                        {l.progresso != null && ` · ${l.progresso}%`}{l.estimado && ' · datas estimadas'}</p>
                    </div>
                  )}
                </div>
              </div>
              {ativa && extra}
            </div>
          )
        })}
      </div>
    </div>
  )
}
