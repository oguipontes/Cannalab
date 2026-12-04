// Paleta de comandos (Ctrl+K), inspirada no Spotlight/Raycast/Linear:
// digite para achar um trabalho, ir a uma seção ou executar uma ação.
import clsx from 'clsx'
import { ArrowRight, FileText, Plus, Search, Star } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useObras } from '../lib/consultas'
import { autoresCurto } from '../lib/formato'
import { LIXEIRA, NAVEGACAO } from './Layout'

interface Comando { id: string; rotulo: ReactNode; detalhe?: string; icone: ReactNode; grupo: string; fazer: () => void }

export function PaletaComandos({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const [texto, setTexto] = useState('')
  const [ativo, setAtivo] = useState(0)
  const navegar = useNavigate()
  const entrada = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const { data: obras = [] } = useObras({ busca: texto.trim().length >= 2 ? texto.trim() : undefined, ordem: 'atualizados' })

  useEffect(() => {
    if (aberta) { setTexto(''); setAtivo(0); requestAnimationFrame(() => entrada.current?.focus()) }
  }, [aberta])

  const comandos = useMemo<Comando[]>(() => {
    const ir = (para: string) => () => { navegar(para); aoFechar() }
    const termo = texto.trim().toLowerCase()
    const acoes: Comando[] = [
      { id: 'nova', rotulo: 'Adicionar referência', detalhe: 'DOI, título, PDF ou manual', icone: <Plus size={16} />, grupo: 'Ações', fazer: ir('/biblioteca?novo=1') },
      { id: 'tarefa', rotulo: 'Nova tarefa', detalhe: 'no Início', icone: <Plus size={16} />, grupo: 'Ações', fazer: () => {
        ir('/')(); setTimeout(() => document.querySelector<HTMLInputElement>('[data-nova-tarefa]')?.focus(), 250)
      } },
      { id: 'descobrir', rotulo: 'Descobrir trabalhos e autores', detalhe: 'por tema', icone: <Search size={16} />, grupo: 'Ações', fazer: ir('/biblioteca?descobrir=1') },
      { id: 'item', rotulo: 'Novo item no orçamento', icone: <Plus size={16} />, grupo: 'Ações', fazer: ir('/orcamento?novo=1') },
      { id: 'diario', rotulo: 'Novo registro no diário', detalhe: 'foto, ocorrência ou medição', icone: <Plus size={16} />, grupo: 'Ações', fazer: ir('/diario?novo=1') },
      { id: 'plantar', rotulo: 'Plantar', detalhe: 'cadastrar plantas no Inventário', icone: <Plus size={16} />, grupo: 'Ações', fazer: ir('/inventario?plantar=1') },
      { id: 'csv', rotulo: 'Importar leituras de CSV', icone: <Plus size={16} />, grupo: 'Ações', fazer: ir('/sensores?csv=1') },
      { id: 'favs', rotulo: 'Ver favoritos', icone: <Star size={16} />, grupo: 'Ações', fazer: ir('/biblioteca?favoritos=1') },
      ...[...NAVEGACAO, LIXEIRA].map((n) => ({ id: n.para, rotulo: `Ir para ${n.rotulo}`, detalhe: n.tecla ? `Ctrl+${n.tecla}` : undefined, icone: <n.icone size={16} />, grupo: 'Navegação', fazer: ir(n.para) })),
    ].filter((c) => !termo || String(c.rotulo).toLowerCase().includes(termo))
    const trabalhos: Comando[] = obras.slice(0, termo ? 8 : 5).map((o) => ({
      id: `obra-${o.id}`, rotulo: o.titulo, detalhe: `${autoresCurto(o.autores)}${o.ano ? ` · ${o.ano}` : ''}`,
      icone: <FileText size={16} />, grupo: termo ? 'Trabalhos' : 'Recentes', fazer: ir(`/biblioteca/${o.id}`),
    }))
    return termo ? [...trabalhos, ...acoes] : [...acoes.slice(0, 3), ...trabalhos, ...acoes.slice(3)]
  }, [texto, obras, navegar, aoFechar])

  useEffect(() => setAtivo(0), [texto])
  useEffect(() => lista.current?.querySelector(`[data-i="${ativo}"]`)?.scrollIntoView({ block: 'nearest' }), [ativo])

  if (!aberta) return null
  let grupoAnterior = ''
  return createPortal(
    <div className="fixed inset-0 z-[70] flex justify-center bg-black/45 pt-[14vh] backdrop-blur-[2px] anim-aparecer" onMouseDown={aoFechar}>
      <div className="anim-surgir flex h-fit max-h-[60vh] w-full max-w-[620px] flex-col overflow-hidden rounded-[18px] border border-linha-forte bg-superficie-2/95 shadow-[0_30px_90px_rgb(0_0_0/0.6)] backdrop-blur-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-linha px-4">
          <Search size={18} className="text-fraco" />
          <input ref={entrada} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar trabalhos, seções ou ações…"
            className="h-14 flex-1 bg-transparent text-[1.05rem] placeholder:text-fraco focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === 'Escape') aoFechar()
              if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((a) => Math.min(a + 1, comandos.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((a) => Math.max(a - 1, 0)) }
              if (e.key === 'Enter') comandos[ativo]?.fazer()
            }} />
        </div>
        <div ref={lista} className="overflow-y-auto p-2">
          {comandos.length === 0 && <p className="px-3 py-8 text-center text-suave">Nada encontrado para “{texto}”.</p>}
          {comandos.map((c, i) => {
            const cabecalho = c.grupo !== grupoAnterior ? c.grupo : null
            grupoAnterior = c.grupo
            return (
              <div key={c.id}>
                {cabecalho && <p className="px-3 pt-2.5 pb-1 text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">{cabecalho}</p>}
                <button type="button" data-i={i} onMouseMove={() => setAtivo(i)} onClick={c.fazer}
                  className={clsx('flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left', i === ativo ? 'bg-destaque/16' : '')}>
                  <span className={i === ativo ? 'text-destaque' : 'text-fraco'}>{c.icone}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{c.rotulo}</span>
                    {c.detalhe && <span className="block truncate text-[0.8rem] text-fraco">{c.detalhe}</span>}
                  </span>
                  {i === ativo && <ArrowRight size={14} className="text-suave" />}
                </button>
              </div>
            )
          })}
        </div>
        <div className="flex gap-4 border-t border-linha px-4 py-2 text-[0.75rem] text-fraco">
          <span>↑↓ navegar</span><span>↵ abrir</span><span>Esc fechar</span>
        </div>
      </div>
    </div>,
    document.body,
  )
}
