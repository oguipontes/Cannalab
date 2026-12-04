// Simulação: monte espaços de cultivo indoor (planta 2D + vista 3D), veja as
// estimativas do ambiente contra as metas de cada fase e quanto o espaço custa.
// Tudo é salvo sozinho; dá para ter quantos espaços quiser.
import clsx from 'clsx'
import { BarChart3, Box, Check, ChevronDown, Columns2, Copy, Download, FileText, LayoutPanelLeft, Loader2, NotebookPen, Pencil, Plus, Redo2, Settings2, Square, Trash2, TriangleAlert, Undo2, Wallet } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, BotaoIcone, Campo, Esqueleto, Menu, Modal, Rotulo, Segmentado, Vazio } from '../../componentes/ui'
import { api, baixar } from '../../lib/api'
import { reais } from '../../lib/formato'
import {
  type Catalogo, type Espaco, type Fase, type Objeto, COR_STATUS_METRICA, criarObjeto, encaixarNaParede, fmt, novoId,
  useAnalise, useCatalogo, useEspaco, useEspacos, useInvalidarSimulacao,
} from '../../lib/simulacao'
import { AnaliseEspaco } from './Analise'
import { CustosEspaco } from './CustosEspaco'
import { Editor2D } from './Editor2D'
import { PainelCatalogo } from './PainelCatalogo'
import { CampoNumero, Propriedades } from './Propriedades'
import { Vista3D } from './Vista3D'
import type { Planta } from '../../lib/inventario'
import { useMoverParaLixeira } from '../../lib/lixeira'

type Aba = 'planta' | 'analise' | 'custos'
type Modo = '2d' | 'dividido' | '3d'

export default function Simulacao() {
  const [params, setParams] = useSearchParams()
  const { data: espacos, isLoading } = useEspacos()
  const { data: cat } = useCatalogo()
  const [criando, setCriando] = useState(false)
  const idUrl = Number(params.get('espaco')) || null
  const id = idUrl ?? (espacos?.length ? Number(localStorage.getItem('simulacao-espaco')) || espacos[0].id : null)
  const idValido = espacos?.some((e) => e.id === id) ? id : espacos?.[0]?.id ?? null

  useEffect(() => { if (idValido) localStorage.setItem('simulacao-espaco', String(idValido)) }, [idValido])
  const abrir = (novo: number) => setParams({ espaco: String(novo) }, { replace: true })

  if (isLoading || !cat) return <div className="p-8"><Esqueleto className="h-10 w-64" /><Esqueleto className="mt-6 h-[60vh] w-full !rounded-2xl" /></div>

  if (!espacos?.length || !idValido) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto max-w-[900px] px-8 py-16">
          <div className="cartao">
            <Vazio icone={<Box size={24} />} titulo="Monte o seu primeiro espaço de cultivo"
              texto="Informe as medidas do lugar e coloque vasos, luzes, climatização e segurança. O app estima o ambiente para cada fase e mostra quanto o espaço custa."
              acao={<Botao variante="primario" icone={<Plus size={15} />} onClick={() => setCriando(true)}>Novo espaço</Botao>} />
          </div>
        </div>
        <NovoEspaco aberto={criando} aoFechar={() => setCriando(false)} aoCriar={abrir} />
      </div>
    )
  }
  return <Area key={idValido} id={idValido} cat={cat} aoAbrir={abrir} aoNovo={() => setCriando(true)} criando={criando} fecharCriacao={() => setCriando(false)} />
}

function Area({ id, cat, aoAbrir, aoNovo, criando, fecharCriacao }: {
  id: number; cat: Catalogo; aoAbrir: (id: number) => void; aoNovo: () => void; criando: boolean; fecharCriacao: () => void
}) {
  const { data: espaco } = useEspaco(id)
  const { data: analise } = useAnalise(id)
  const { data: espacos } = useEspacos()
  const invalidar = useInvalidarSimulacao()
  const { avisar, erro, confirmar } = useAvisos()
  const navegar = useNavigate()
  const [aba, setAba] = useState<Aba>(() => (localStorage.getItem('simulacao-aba') as Aba) || 'planta')
  const [modo, setModo] = useState<Modo>(() => (localStorage.getItem('simulacao-modo') as Modo) || 'dividido')
  const [editando, setEditando] = useState(false)
  useEffect(() => localStorage.setItem('simulacao-aba', aba), [aba])
  useEffect(() => localStorage.setItem('simulacao-modo', modo), [modo])

  // --- estado da planta, histórico (Ctrl+Z) e salvamento automático -------------
  const [objetos, setObjetos] = useState<Objeto[] | null>(null)
  const [selecionados, setSelecionados] = useState<string[]>([])
  const passado = useRef<Objeto[][]>([])
  const futuro = useRef<Objeto[][]>([])
  const sujo = useRef(false)
  const [salvando, setSalvando] = useState<'salvo' | 'pendente' | 'salvando'>('salvo')
  const temporizador = useRef<number | undefined>(undefined)
  const atual = useRef<Objeto[] | null>(null)
  atual.current = objetos

  useEffect(() => { if (espaco && !sujo.current) setObjetos(espaco.objetos) }, [espaco])

  const salvarAgora = useCallback(async () => {
    window.clearTimeout(temporizador.current)
    if (!sujo.current || !atual.current) return
    sujo.current = false
    setSalvando('salvando')
    try {
      await api.put(`/simulacao/espacos/${id}/objetos`, atual.current)
      setSalvando(sujo.current ? 'pendente' : 'salvo')
      invalidar()
    } catch (e) {
      sujo.current = true
      setSalvando('pendente')
      erro(e)
    }
  }, [id, invalidar, erro])

  useEffect(() => () => { void salvarAgora() }, [salvarAgora]) // ao sair, grava o que faltou

  const aplicar = useCallback((novos: Objeto[], historico = true) => {
    if (historico && atual.current) {
      passado.current = [...passado.current.slice(-80), atual.current]
      futuro.current = []
    }
    setObjetos(novos)
    sujo.current = true
    setSalvando('pendente')
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => void salvarAgora(), 600)
  }, [salvarAgora])

  const desfazer = useCallback(() => {
    const anterior = passado.current.pop()
    if (!anterior || !atual.current) return
    futuro.current.push(atual.current)
    aplicar(anterior, false)
  }, [aplicar])
  const refazer = useCallback(() => {
    const proximo = futuro.current.pop()
    if (!proximo || !atual.current) return
    passado.current.push(atual.current)
    aplicar(proximo, false)
  }, [aplicar])

  const L = espaco?.largura ?? 3, C = espaco?.comprimento ?? 3, H = espaco?.altura ?? 2.6

  const adicionar = useCallback((tipo: string, x?: number, y?: number) => {
    const t = cat.tipos[tipo]
    if (!t || !atual.current) return
    // sem posição: centro, deslocado se já houver algo ali
    let px = x ?? L / 2, py = y ?? C / 2
    if (x == null) {
      for (let i = 0; i < 12 && atual.current.some((o) => Math.abs(o.x - px) < 0.05 && Math.abs(o.y - py) < 0.05); i++) { px += 0.3; py += 0.2 }
      px = Math.min(px, L); py = Math.min(py, C)
    }
    let novo = criarObjeto(tipo, t, Math.round(px * 20) / 20, Math.round(py * 20) / 20, H)
    if (t.parede) novo = encaixarNaParede(novo, t, L, C)
    if (t.planta) {
      const n = atual.current.filter((o) => cat.tipos[o.tipo]?.planta).length + 1
      novo.planta_codigo = `P${String(n).padStart(2, '0')}`
    }
    aplicar([...atual.current, novo])
    setSelecionados([novo.id])
  }, [cat, L, C, H, aplicar])

  const alterar = useCallback((oid: string, campos: Partial<Objeto>) => {
    if (!atual.current) return
    aplicar(atual.current.map((o) => (o.id === oid ? { ...o, ...campos } : o)))
  }, [aplicar])

  const excluirSelecionados = useCallback(() => {
    if (!atual.current || !selecionados.length) return
    aplicar(atual.current.filter((o) => !selecionados.includes(o.id)))
    setSelecionados([])
  }, [aplicar, selecionados])

  const duplicarSelecionados = useCallback(() => {
    if (!atual.current || !selecionados.length) return
    const copias = atual.current.filter((o) => selecionados.includes(o.id)).map((o) => ({
      ...o, id: novoId(), x: Math.min(o.x + 0.3, L), y: Math.min(o.y + 0.3, C),
      planta_codigo: o.planta_codigo ? null : o.planta_codigo,
    }))
    aplicar([...atual.current, ...copias])
    setSelecionados(copias.map((c) => c.id))
  }, [aplicar, selecionados, L, C])

  const copiados = useRef<Objeto[]>([])

  // atalhos da planta
  useEffect(() => {
    if (aba !== 'planta') return
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName) || alvo.isContentEditable || document.querySelector('[role=dialog]')) return
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); desfazer() }
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); refazer() }
      else if (ctrl && k === 'd') { e.preventDefault(); duplicarSelecionados() }
      else if (ctrl && k === 'a') { e.preventDefault(); setSelecionados(atual.current?.map((o) => o.id) ?? []) }
      else if (ctrl && k === 'c') { copiados.current = atual.current?.filter((o) => selecionados.includes(o.id)) ?? [] }
      else if (ctrl && k === 'v' && copiados.current.length && atual.current) {
        e.preventDefault()
        const novos = copiados.current.map((o) => ({ ...o, id: novoId(), x: Math.min(o.x + 0.25, L), y: Math.min(o.y + 0.25, C), planta_codigo: null }))
        aplicar([...atual.current, ...novos]); setSelecionados(novos.map((o) => o.id))
      }
      else if ((k === 'delete' || k === 'backspace') && selecionados.length) { e.preventDefault(); excluirSelecionados() }
      else if (k === 'escape') setSelecionados([])
      else if (k === 'r' && !ctrl && selecionados.length && atual.current) {
        aplicar(atual.current.map((o) => (selecionados.includes(o.id) ? { ...o, rotacao: (o.rotacao + (e.shiftKey ? 270 : 90)) % 360 } : o)))
      }
      else if (k.startsWith('arrow') && selecionados.length && atual.current) {
        e.preventDefault()
        const passo = e.shiftKey ? 0.5 : 0.05
        const dx = k === 'arrowleft' ? -passo : k === 'arrowright' ? passo : 0
        const dy = k === 'arrowup' ? -passo : k === 'arrowdown' ? passo : 0
        aplicar(atual.current.map((o) => (selecionados.includes(o.id)
          ? { ...o, x: Math.min(Math.max(Math.round((o.x + dx) * 1000) / 1000, 0), L), y: Math.min(Math.max(Math.round((o.y + dy) * 1000) / 1000, 0), C) } : o)))
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [aba, desfazer, refazer, duplicarSelecionados, excluirSelecionados, selecionados, aplicar, L, C])

  const criarItem = async (o: Objeto) => {
    await salvarAgora()
    try {
      await api.post(`/simulacao/espacos/${id}/objetos/${o.id}/item`)
      invalidar({ espaco: true })
      avisar('Item criado no Orçamento e ligado aos objetos iguais')
    } catch (e) { erro(e) }
  }

  const mudarEspaco = async (campos: Partial<Espaco>) => {
    try {
      await api.patch(`/simulacao/espacos/${id}`, campos)
      invalidar({ espaco: true })
    } catch (e) { erro(e) }
  }

  /** Muda a fase do ambiente e pergunta se as plantas vivas do espaço vão junto (a fase é de cada planta). */
  const mudarFase = async (fase: Fase) => {
    await mudarEspaco({ fase })
    if (fase === 'secagem') return
    try {
      const vivas = await api.get<Planta[]>('/inventario/plantas', { estado: 'viva', espaco_id: id })
      const outras = vivas.filter((p) => p.fase !== fase)
      if (!outras.length) return
      const rotulo = cat?.fases[fase]?.rotulo ?? fase
      if (await confirmar({ titulo: `Mudar as plantas para ${rotulo}?`, confirmar: 'Mudar as plantas',
        texto: `${outras.length} planta(s) viva(s) deste espaço estão em outra fase (${[...new Set(outras.map((p) => p.codigo))].slice(0, 6).join(', ')}${outras.length > 6 ? '…' : ''}). A fase do ambiente já mudou; quer levar as plantas junto? Dá para ajustar uma a uma no Inventário.` })) {
        const r = await api.post<{ alteradas: number }>(`/inventario/espacos/${id}/fase`, { fase })
        invalidar({ espaco: true })
        avisar(`${r.alteradas} planta(s) agora em ${rotulo}`)
      }
    } catch (e) { erro(e) }
  }

  const duplicarEspaco = async () => {
    await salvarAgora()
    const r = await api.post<{ id: number }>(`/simulacao/espacos/${id}/duplicar`)
    invalidar(); aoAbrir(r.id); avisar('Espaço duplicado')
  }
  const mover = useMoverParaLixeira()
  const excluirEspaco = async () => {
    if (!espaco) return
    if (await confirmar({ titulo: `Excluir “${espaco.nome}”?`, texto: 'O espaço vai para a Lixeira com a planta, as metas, as medições e o diário, e pode ser restaurado por 30 dias. Os itens do Orçamento continuam.', confirmar: 'Mover para a Lixeira', perigo: true })) {
      sujo.current = false
      await mover(`/simulacao/espacos/${id}`, `“${espaco.nome}”`, () => {
        localStorage.removeItem('simulacao-espaco')
        navegar('/simulacao', { replace: true })
      })
    }
  }

  const adicionarSugestao = (tipo: string) => { adicionar(tipo); setAba('planta'); avisar(`${cat.tipos[tipo]?.nome ?? 'Objeto'} adicionado à planta`) }

  if (!espaco || !objetos) return <div className="p-8"><Esqueleto className="h-10 w-64" /><Esqueleto className="mt-6 h-[60vh] w-full !rounded-2xl" /></div>

  return (
    <div className="flex h-full flex-col">
      {/* cabeçalho */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-linha px-6 py-3">
        <div className="flex min-w-0 items-center gap-1">
          <Menu gatilho={(abrirMenu) => (
            <button type="button" onClick={abrirMenu} className="flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[1.3rem] font-semibold tracking-tight hover:bg-white/5">
              <span className="truncate">{espaco.nome}</span><ChevronDown size={17} className="shrink-0 text-fraco" />
            </button>
          )} itens={[
            ...(espacos ?? []).map((e) => ({ rotulo: e.nome, icone: e.id === id ? <Check size={14} /> : <Square size={14} className="opacity-0" />, acao: () => { void salvarAgora(); aoAbrir(e.id) } })),
            'separador' as const,
            { rotulo: 'Novo espaço', icone: <Plus size={14} />, acao: aoNovo },
            { rotulo: 'Duplicar este', icone: <Copy size={14} />, acao: duplicarEspaco },
            { rotulo: 'Excluir este', icone: <Trash2 size={14} />, acao: excluirEspaco, perigo: true },
          ]} />
          <BotaoIcone titulo="Medidas e condições do espaço" onClick={() => setEditando(true)}><Settings2 size={16} /></BotaoIcone>
        </div>
        <p className="text-[0.84rem] text-fraco tabular-nums">{fmt(espaco.largura, 2)} × {fmt(espaco.comprimento, 2)} × {fmt(espaco.altura, 2)} m · {fmt(espaco.largura * espaco.comprimento, 1)} m²</p>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmentado<Fase> pequeno valor={espaco.fase} aoMudar={mudarFase}
            opcoes={(Object.keys(cat.fases) as Fase[]).map((f) => ({ valor: f, rotulo: cat.fases[f].rotulo, titulo: `${cat.fases[f].dias} dias · ${cat.fases[f].fotoperiodo} h de luz` }))} />
          <Segmentado<Aba> valor={aba} aoMudar={setAba} opcoes={[
            { valor: 'planta', rotulo: <><LayoutPanelLeft size={14} />Planta</> },
            { valor: 'analise', rotulo: <><BarChart3 size={14} />Análise</> },
            { valor: 'custos', rotulo: <><Wallet size={14} />Custos</> },
          ]} />
          <BotaoIcone titulo="Diário deste espaço" onClick={() => navegar(`/diario?espaco=${id}`)}><NotebookPen size={16} /></BotaoIcone>
          <Menu gatilho={(abrirMenu) => <BotaoIcone titulo="Exportar" onClick={abrirMenu}><Download size={16} /></BotaoIcone>} itens={[
            { rotulo: 'Relatório do espaço (Markdown)', icone: <FileText size={14} />, acao: async () => { await salvarAgora(); baixar(`/simulacao/espacos/${id}/relatorio.md`) } },
          ]} />
        </div>
      </header>

      {aba === 'planta' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <TiraIndicadores analise={analise} aoAbrir={() => setAba('analise')} />
          <div className="grid min-h-0 flex-1 grid-cols-[220px_1fr_270px] max-[1100px]:grid-cols-[190px_1fr_240px]">
            <aside className="min-h-0 border-r border-linha bg-lateral/40"><PainelCatalogo cat={cat} aoAdicionar={(t) => adicionar(t)} /></aside>
            <div className="flex min-h-0 min-w-0 flex-col gap-2 p-3">
              <div className="flex items-center gap-2">
                <Segmentado<Modo> pequeno valor={modo} aoMudar={setModo} opcoes={[
                  { valor: '2d', rotulo: <><Square size={12} />2D</>, titulo: 'Só a planta' },
                  { valor: 'dividido', rotulo: <><Columns2 size={12} />2D + 3D</>, titulo: 'Planta e 3D lado a lado' },
                  { valor: '3d', rotulo: <><Box size={12} />3D</>, titulo: 'Só o 3D' },
                ]} />
                <BotaoIcone titulo="Desfazer (Ctrl+Z)" onClick={desfazer} disabled={!passado.current.length}><Undo2 size={15} /></BotaoIcone>
                <BotaoIcone titulo="Refazer (Ctrl+Shift+Z)" onClick={refazer} disabled={!futuro.current.length}><Redo2 size={15} /></BotaoIcone>
                <span className="ml-auto flex items-center gap-1.5 text-[0.75rem] text-fraco">
                  {salvando === 'salvo' ? <><Check size={12} className="text-verde" />Salvo</> : salvando === 'salvando' ? <><Loader2 size={12} className="animate-spin" />Salvando…</> : <>Alterações pendentes</>}
                  <span className="text-fraco/60">·</span>{objetos.length} {objetos.length === 1 ? 'objeto' : 'objetos'}
                </span>
              </div>
              <div className={clsx('grid min-h-0 flex-1 gap-2', modo === 'dividido' ? 'grid-cols-2 max-[1250px]:grid-cols-1 max-[1250px]:grid-rows-2' : 'grid-cols-1')}>
                {modo !== '3d' && <Editor2D L={L} C={C} objetos={objetos} cat={cat} selecionados={selecionados} aoSelecionar={setSelecionados} aoMudar={aplicar} aoSoltarTipo={(t, x, y) => adicionar(t, x, y)} />}
                {modo !== '2d' && <Vista3D L={L} C={C} H={H} objetos={objetos} cat={cat} selecionados={selecionados} aoSelecionar={setSelecionados} />}
              </div>
            </div>
            <aside className="min-h-0 overflow-y-auto border-l border-linha bg-lateral/40">
              <Propriedades cat={cat} objetos={objetos} selecionados={selecionados} alturaEspaco={H} aoAlterar={alterar}
                aoExcluir={excluirSelecionados} aoDuplicar={duplicarSelecionados} aoCriarItem={criarItem} espacoId={id ?? undefined} />
            </aside>
          </div>
        </div>
      )}

      {aba === 'analise' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1180px] px-8 py-6">
            {analise ? <AnaliseEspaco analise={analise} cat={cat} espaco={espaco} aoSugestao={adicionarSugestao} /> : <Esqueleto className="h-80 !rounded-2xl" />}
          </div>
        </div>
      )}

      {aba === 'custos' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1180px] px-8 py-6">
            {analise ? <CustosEspaco analise={analise} cat={cat} aoSugestao={adicionarSugestao} /> : <Esqueleto className="h-80 !rounded-2xl" />}
          </div>
        </div>
      )}

      <EditarEspaco espaco={espaco} cat={cat} aberto={editando} aoFechar={() => setEditando(false)} aoSalvar={async (c) => { await mudarEspaco(c); setEditando(false) }} />
      <NovoEspaco aberto={criando} aoFechar={fecharCriacao} aoCriar={(n) => { void salvarAgora(); aoAbrir(n) }} />
    </div>
  )
}

/** Faixa com os números principais enquanto a planta é editada. */
function TiraIndicadores({ analise, aoAbrir }: { analise?: ReturnType<typeof useAnalise>['data']; aoAbrir: () => void }) {
  if (!analise) return <div className="h-[52px] border-b border-linha" />
  const m = (k: string) => analise.metricas.find((x) => x.chave === k)!
  const itens: [string, ReactNode, string | undefined][] = ['temperatura', 'umidade', 'vpd', 'ppfd', 'dli', 'co2'].map((k) => {
    const x = m(k)
    return [x.rotulo, <>{fmt(x.valor, x.casas)}<span className="ml-0.5 text-[0.7rem] font-normal text-fraco">{x.unidade}</span></>, COR_STATUS_METRICA[x.status]]
  })
  const graves = analise.avisos.filter((a) => a.nivel !== 'info').length
  return (
    <button type="button" onClick={aoAbrir} title="Abrir a análise completa"
      className="flex h-[52px] shrink-0 items-center gap-5 overflow-x-auto border-b border-linha px-6 text-left hover:bg-white/[0.015]">
      {itens.map(([rotulo, valor, cor]) => (
        <div key={rotulo} className="shrink-0">
          <p className="flex items-center gap-1.5 text-[0.7rem] text-fraco"><span className="h-1.5 w-1.5 rounded-full" style={{ background: cor }} />{rotulo}</p>
          <p className="text-[0.95rem] font-semibold tabular-nums">{valor}</p>
        </div>
      ))}
      <div className="h-7 w-px shrink-0 bg-linha" />
      <div className="shrink-0"><p className="text-[0.7rem] text-fraco">Plantas</p><p className="text-[0.95rem] font-semibold tabular-nums">{analise.resumo.plantas}</p></div>
      <div className="shrink-0"><p className="text-[0.7rem] text-fraco">Custo/mês</p><p className="text-[0.95rem] font-semibold tabular-nums">{reais(analise.custos.mensal.total)}</p></div>
      <div className="shrink-0"><p className="text-[0.7rem] text-fraco">Metas</p><p className="text-[0.95rem] font-semibold tabular-nums">{analise.resumo.metas_ok}/{analise.resumo.metas_total}</p></div>
      {graves > 0 && <span className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full bg-amarelo/12 px-2.5 py-1 text-[0.78rem] text-amarelo"><TriangleAlert size={13} />{graves} {graves === 1 ? 'ponto de atenção' : 'pontos de atenção'}</span>}
    </button>
  )
}

function NovoEspaco({ aberto, aoFechar, aoCriar }: { aberto: boolean; aoFechar: () => void; aoCriar: (id: number) => void }) {
  const [nome, setNome] = useState('')
  const [medidas, setMedidas] = useState({ largura: 3, comprimento: 3, altura: 2.6 })
  const { erro } = useAvisos()
  const invalidar = useInvalidarSimulacao()
  const MODELOS = [
    { rotulo: 'Estufa 60×60', largura: 0.6, comprimento: 0.6, altura: 1.6 },
    { rotulo: 'Estufa 120×120', largura: 1.2, comprimento: 1.2, altura: 2.0 },
    { rotulo: 'Quarto 3×3', largura: 3, comprimento: 3, altura: 2.6 },
    { rotulo: 'Sala 4×5', largura: 4, comprimento: 5, altura: 2.8 },
  ]
  const criar = async () => {
    try {
      const e = await api.post<Espaco>('/simulacao/espacos', { nome: nome.trim() || 'Novo espaço', ...medidas })
      invalidar(); aoFechar(); setNome(''); aoCriar(e.id)
    } catch (e) { erro(e) }
  }
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Novo espaço" largura={480}
      rodape={<><Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao><Botao variante="primario" onClick={criar}>Criar espaço</Botao></>}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void criar() }}>
        <Rotulo texto="Nome"><Campo value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Sala de cultivo do laboratório" /></Rotulo>
        <div>
          <p className="mb-1.5 text-[0.8rem] font-medium text-suave">Começar de um tamanho comum</p>
          <div className="flex flex-wrap gap-1.5">
            {MODELOS.map((m) => (
              <button key={m.rotulo} type="button" onClick={() => setMedidas({ largura: m.largura, comprimento: m.comprimento, altura: m.altura })}
                className={clsx('rounded-lg border px-2.5 py-1 text-[0.82rem]', medidas.largura === m.largura && medidas.comprimento === m.comprimento ? 'border-destaque/60 bg-destaque/10 text-texto' : 'border-linha text-suave hover:border-linha-forte')}>
                {m.rotulo}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Rotulo texto="Largura"><CampoNumero valor={medidas.largura} aoMudar={(v) => setMedidas({ ...medidas, largura: v ?? 1 })} min={0.3} max={200} sufixo="m" /></Rotulo>
          <Rotulo texto="Comprimento"><CampoNumero valor={medidas.comprimento} aoMudar={(v) => setMedidas({ ...medidas, comprimento: v ?? 1 })} min={0.3} max={200} sufixo="m" /></Rotulo>
          <Rotulo texto="Pé-direito"><CampoNumero valor={medidas.altura} aoMudar={(v) => setMedidas({ ...medidas, altura: v ?? 2.6 })} min={0.5} max={20} sufixo="m" /></Rotulo>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

function EditarEspaco({ espaco, cat, aberto, aoFechar, aoSalvar }: {
  espaco: Espaco; cat: Catalogo; aberto: boolean; aoFechar: () => void; aoSalvar: (c: Partial<Espaco>) => void
}) {
  const [d, setD] = useState<Partial<Espaco>>({})
  useEffect(() => { if (aberto) setD({}) }, [aberto])
  const v = { ...espaco, ...d }
  const campo = (k: keyof Espaco) => (n: number | null) => setD((x) => ({ ...x, [k]: n }))
  const fotoPadrao = cat.fases[v.fase].fotoperiodo
  const resumoFases = useMemo(() => Object.values(cat.fases).map((f) => `${f.rotulo} ${f.dias} d`).join(' · '), [cat])
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Espaço" largura={560}
      rodape={<><Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao><Botao variante="primario" icone={<Pencil size={14} />} onClick={() => aoSalvar(d)} disabled={!Object.keys(d).length}>Salvar</Botao></>}>
      <div className="flex flex-col gap-4">
        <Rotulo texto="Nome"><Campo value={v.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} /></Rotulo>
        <Rotulo texto="Descrição"><AreaTexto value={v.descricao ?? ''} onChange={(e) => setD({ ...d, descricao: e.target.value || null })} className="!min-h-14" /></Rotulo>
        <div className="grid grid-cols-3 gap-3">
          <Rotulo texto="Largura (x)"><CampoNumero valor={v.largura} aoMudar={campo('largura')} min={0.3} max={200} sufixo="m" /></Rotulo>
          <Rotulo texto="Comprimento (y)"><CampoNumero valor={v.comprimento} aoMudar={campo('comprimento')} min={0.3} max={200} sufixo="m" /></Rotulo>
          <Rotulo texto="Pé-direito"><CampoNumero valor={v.altura} aoMudar={campo('altura')} min={0.5} max={20} sufixo="m" /></Rotulo>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Rotulo texto="Fotoperíodo" dica={`vazio = ${fotoPadrao} h (padrão da fase)`}><CampoNumero valor={v.fotoperiodo} aoMudar={campo('fotoperiodo')} min={0} max={24} passo={1} sufixo="h" vazio /></Rotulo>
          <Rotulo texto="Início do ciclo"><Campo type="date" value={v.inicio_ciclo ?? ''} onChange={(e) => setD({ ...d, inicio_ciclo: e.target.value || null })} /></Rotulo>
        </div>
        <div>
          <p className="mb-1 text-[0.8rem] font-medium text-suave">Ar do lado de fora <span className="font-normal text-fraco">(base das estimativas)</span></p>
          <div className="grid grid-cols-4 gap-3">
            <Rotulo texto="Temperatura"><CampoNumero valor={v.temp_externa} aoMudar={campo('temp_externa')} passo={0.5} sufixo="°C" /></Rotulo>
            <Rotulo texto="Umidade"><CampoNumero valor={v.ur_externa} aoMudar={campo('ur_externa')} min={0} max={100} passo={1} sufixo="%" /></Rotulo>
            <Rotulo texto="CO₂"><CampoNumero valor={v.co2_externo} aoMudar={campo('co2_externo')} min={0} passo={10} sufixo="ppm" /></Rotulo>
            <Rotulo texto="PM2.5"><CampoNumero valor={v.pm25_externo} aoMudar={campo('pm25_externo')} min={0} passo={1} /></Rotulo>
          </div>
        </div>
        <p className="text-[0.78rem] text-fraco">Ciclo de referência: {resumoFases} ({cat.dias_ciclo} dias).</p>
      </div>
    </Modal>
  )
}
