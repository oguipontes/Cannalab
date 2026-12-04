// Catálogo de objetos: clique para colocar no centro, ou arraste para a planta.
import clsx from 'clsx'
import { ChevronRight, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Campo } from '../../componentes/ui'
import { reais } from '../../lib/formato'
import type { Catalogo } from '../../lib/simulacao'

export function PainelCatalogo({ cat, aoAdicionar }: { cat: Catalogo; aoAdicionar: (tipo: string) => void }) {
  const [busca, setBusca] = useState('')
  const [fechados, setFechados] = useState<Set<string>>(() => new Set(['nutricao', 'monitoramento', 'outros']))

  const grupos = useMemo(() => {
    const termo = busca.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
    return Object.entries(cat.grupos).map(([chave, rotulo]) => ({
      chave, rotulo,
      tipos: Object.entries(cat.tipos).filter(([, t]) => t.grupo === chave
        && (!termo || t.nome.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').includes(termo))),
    })).filter((g) => g.tipos.length)
  }, [cat, busca])

  return (
    <div className="flex h-full flex-col">
      <div className="relative p-2.5 pb-2">
        <Search size={13} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-fraco" />
        <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar objeto…" className="!h-8 pl-7 text-[0.85rem]" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
        {grupos.map((g) => {
          const aberto = busca || !fechados.has(g.chave)
          return (
            <div key={g.chave} className="mb-1">
              <button type="button" onClick={() => setFechados((f) => { const n = new Set(f); if (n.has(g.chave)) n.delete(g.chave); else n.add(g.chave); return n })}
                className="flex w-full items-center gap-1 rounded-md px-1.5 py-1 text-[0.75rem] font-semibold uppercase tracking-wide text-fraco hover:text-suave">
                <ChevronRight size={12} className={clsx('transition-transform', aberto && 'rotate-90')} />{g.rotulo}
                <span className="ml-auto font-normal normal-case tracking-normal">{g.tipos.length}</span>
              </button>
              {aberto && g.tipos.map(([chave, t]) => (
                <button key={chave} type="button" draggable onClick={() => aoAdicionar(chave)}
                  onDragStart={(e) => { e.dataTransfer.setData('application/x-cannalab-tipo', chave); e.dataTransfer.effectAllowed = 'copy' }}
                  title={`${t.nome}\n${t.largura} × ${t.profundidade} × ${t.altura} m · ${reais(t.parametros.preco)}\nClique para adicionar ou arraste para a planta`}
                  className="group flex w-full cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.84rem] text-suave hover:bg-white/[0.05] hover:text-texto active:cursor-grabbing">
                  <span className={clsx('h-3 w-3 shrink-0 border', t.forma === 'cilindro' || t.forma === 'camera' ? 'rounded-full' : 'rounded-[3px]')}
                    style={{ background: `color-mix(in srgb, ${t.cor} 35%, transparent)`, borderColor: t.cor }} />
                  <span className="min-w-0 flex-1 truncate">{t.nome}</span>
                  <span className="text-[0.7rem] text-fraco opacity-0 group-hover:opacity-100">+</span>
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
