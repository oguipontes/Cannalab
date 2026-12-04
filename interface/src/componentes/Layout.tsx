// Estrutura principal: barra lateral (estilo Finder/Notas do macOS) + conteúdo.
import clsx from 'clsx'
import { BookOpen, Box, ChartPie, Cpu, Download, LayoutGrid, Map as Mapa, NotebookPen, Trash2, PanelLeftClose, PanelLeftOpen, Search, Settings, Sprout, Wallet } from 'lucide-react'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAtualizacao, VERSAO } from '../lib/atualizacao'
import { useConfiguracoes } from '../lib/configuracoes'
import { PaletaComandos } from './PaletaComandos'
import { PrimeiroUso } from './PrimeiroUso'
import { Atalho, Esqueleto } from './ui'

export const NAVEGACAO = [
  { para: '/', rotulo: 'Início', icone: LayoutGrid, tecla: '1' },
  { para: '/projeto', rotulo: 'Projeto', icone: Mapa, tecla: '2' },
  { para: '/biblioteca', rotulo: 'Biblioteca', icone: BookOpen, tecla: '3' },
  { para: '/simulacao', rotulo: 'Simulação', icone: Box, tecla: '4' },
  { para: '/diario', rotulo: 'Diário', icone: NotebookPen, tecla: '5' },
  { para: '/inventario', rotulo: 'Inventário', icone: Sprout, tecla: '6' },
  { para: '/sensores', rotulo: 'Sensores', icone: Cpu, tecla: '7' },
  { para: '/painel', rotulo: 'Painel', icone: ChartPie, tecla: '8' },
  { para: '/orcamento', rotulo: 'Orçamento', icone: Wallet, tecla: '9' },
  { para: '/configuracoes', rotulo: 'Configurações', icone: Settings, tecla: ',' },
]
/** Fora dos atalhos numéricos: fica no rodapé da barra, acima das Configurações. */
export const LIXEIRA = { para: '/lixeira', rotulo: 'Lixeira', icone: Trash2, tecla: '' }

function Logo({ tamanho = 28 }: { tamanho?: number }) {
  return <img src="/favicon.svg" alt="" width={tamanho} height={tamanho} className="shrink-0 rounded-[8px]" draggable={false} />
}

export function Layout() {
  const { config } = useConfiguracoes()
  const navegar = useNavigate()
  const [preferencia, setRecolhida] = useState(() => localStorage.getItem('lateral-recolhida') === '1')
  const [estreita, setEstreita] = useState(() => window.innerWidth < 1000)
  const recolhida = preferencia || estreita // em janelas pequenas, recolhe sozinha
  const alternar = useCallback(() => {
    if (recolhida) { setEstreita(false); setRecolhida(false) } else setRecolhida(true)
  }, [recolhida])
  const [paleta, setPaleta] = useState(false)

  useEffect(() => localStorage.setItem('lateral-recolhida', preferencia ? '1' : '0'), [preferencia])
  useEffect(() => {
    const medir = () => setEstreita(window.innerWidth < 1000)
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])

  // Atalhos globais: Ctrl+K (comandos), Ctrl+1..9 (seções), Ctrl+B (barra lateral)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); setPaleta((p) => !p) }
      if (e.key.toLowerCase() === 'b') { e.preventDefault(); alternar() }
      const item = (e.key >= '1' && e.key <= '9') || e.key === ',' ? NAVEGACAO.find((n) => n.tecla === e.key) : undefined
      if (item) { e.preventDefault(); navegar(item.para) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [navegar, alternar])

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-fundo">
      <aside className={clsx('flex shrink-0 flex-col border-r border-linha bg-lateral transition-[width] duration-200', recolhida ? 'w-[60px]' : 'w-[224px]')}>
        <div className={clsx('flex items-center gap-2.5 px-3.5 pt-4 pb-3', recolhida && 'justify-center px-0')}>
          <Logo />
          {!recolhida && (
            <div className="min-w-0">
              <p className="truncate text-[0.98rem] font-semibold tracking-tight">{config?.nome_projeto || 'Cannalab'}</p>
              <p className="truncate text-[0.75rem] text-fraco">{config?.descricao_projeto || config?.projeto_tema}</p>
            </div>
          )}
        </div>

        <button type="button" onClick={() => setPaleta(true)} title="Buscar e comandos (Ctrl+K)"
          className={clsx('mx-2.5 mb-3 flex h-8 items-center gap-2 rounded-[9px] border border-linha bg-white/[0.03] text-fraco transition-colors hover:border-linha-forte hover:text-suave', recolhida ? 'justify-center' : 'px-2.5')}>
          <Search size={14} />
          {!recolhida && <><span className="flex-1 text-left text-[0.87rem]">Buscar…</span><Atalho teclas="Ctrl+K" /></>}
        </button>

        <nav className="flex flex-1 flex-col gap-0.5 px-2.5">
          {NAVEGACAO.slice(0, -1).map((n) => <ItemNav key={n.para} {...n} recolhida={recolhida} />)}
          <div className="flex-1" />
          <ItemNav {...LIXEIRA} recolhida={recolhida} />
          <ItemNav {...NAVEGACAO[NAVEGACAO.length - 1]} recolhida={recolhida} />
        </nav>

        <div className={clsx('flex items-center p-2.5', recolhida ? 'justify-center' : 'justify-between')}>
          {!recolhida && <Versao />}
          <button type="button" onClick={alternar} title="Recolher barra lateral (Ctrl+B)"
            className="rounded-lg p-1.5 text-fraco hover:bg-white/5 hover:text-suave">
            {recolhida ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>
      </aside>

      <main className="relative min-w-0 flex-1 overflow-hidden">
        <Suspense fallback={<div className="p-8"><Esqueleto className="h-10 w-64" /><Esqueleto className="mt-6 h-40 w-full" /></div>}>
          <Outlet />
        </Suspense>
      </main>

      <PaletaComandos aberta={paleta} aoFechar={() => setPaleta(false)} />
      <PrimeiroUso />
    </div>
  )
}

function ItemNav({ para, rotulo, icone: Icone, tecla, recolhida }: (typeof NAVEGACAO)[number] & { recolhida: boolean }) {
  return (
    <NavLink to={para} end={para === '/'} title={recolhida ? (tecla ? `${rotulo} (Ctrl+${tecla})` : rotulo) : undefined}
      className={({ isActive }) => clsx(
        'group flex h-9 items-center gap-2.5 rounded-[9px] text-[0.93rem] transition-colors',
        recolhida ? 'justify-center' : 'px-2.5',
        isActive ? 'bg-destaque/14 text-texto font-medium' : 'text-suave hover:bg-white/[0.04] hover:text-texto',
      )}>
      {({ isActive }) => <>
        <Icone size={17} className={isActive ? 'text-destaque' : ''} strokeWidth={isActive ? 2.2 : 1.8} />
        {!recolhida && <><span className="flex-1">{rotulo}</span>{tecla && <span className="text-[0.72rem] text-fraco opacity-0 transition-opacity group-hover:opacity-100">^{tecla}</span>}</>}
      </>}
    </NavLink>
  )
}

/** Versão no rodapé da barra lateral; vira um aviso verde quando há versão nova. */
function Versao() {
  const { data } = useAtualizacao()
  if (data?.nova) {
    return (
      <a href={data.url} target="_blank" rel="noreferrer" title={`Você tem a ${VERSAO}. Abrir a página para baixar a ${data.ultima}.`}
        className="flex items-center gap-1.5 rounded-full bg-destaque/15 px-2 py-0.5 text-[0.72rem] font-medium text-destaque hover:bg-destaque/25">
        <Download size={12} /> v{data.ultima} disponível
      </a>
    )
  }
  return <span className="pl-1 text-[0.72rem] text-fraco">v{VERSAO}</span>
}
