// Biblioteca de referências — a "alma" do app.
// Três colunas, como Mail/Finder: filtros | lista | detalhes do trabalho.
import clsx from 'clsx'
import { BookMarked, BookOpen, CheckCircle2, Clock, Compass, Download, FileText, FileUp, Heart, Inbox, LayoutGrid, List, ListFilter, Paperclip, Plus, Quote, Search, Upload, X } from 'lucide-react'
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { Anel, Atalho, Botao, BotaoIcone, Chip, Esqueleto, Estrelas, Menu, Ponto, Seletor, Vazio } from '../../componentes/ui'
import { api, baixar } from '../../lib/api'
import { useConfiguracoes } from '../../lib/configuracoes'
import { copiarDaLista } from '../../lib/referencias'
import { type Filtros, useAlterarObra, useInvalidar, useObras, useTaxonomias } from '../../lib/consultas'
import { STATUS, autoresCurto } from '../../lib/formato'
import type { ObraResumo, Status } from '../../lib/tipos'
import { AdicionarObra } from './AdicionarObra'
import { DetalhesObra } from './DetalhesObra'
import { Descobrir } from './Descobrir'

type Fonte =
  | { tipo: 'todos' } | { tipo: 'favoritos' } | { tipo: 'pdf' }
  | { tipo: 'status'; valor: Status } | { tipo: 'nicho'; id: number } | { tipo: 'colecao'; id: number }

const ORDENS = [
  { valor: 'recentes', rotulo: 'Adicionados recentemente' },
  { valor: 'atualizados', rotulo: 'Atualizados recentemente' },
  { valor: 'titulo', rotulo: 'Título (A–Z)' },
  { valor: 'ano', rotulo: 'Ano (mais novo)' },
  { valor: 'avaliacao', rotulo: 'Avaliação' },
]
const PROXIMO_STATUS: Record<Status, Status> = { 'a ler': 'lendo', lendo: 'lido', lido: 'a ler' }

export default function Biblioteca() {
  const { obraId } = useParams()
  const selecionada = obraId ? Number(obraId) : null
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const { config, salvar } = useConfiguracoes()
  const { data: tax } = useTaxonomias()
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()

  const [fonte, setFonte] = useState<Fonte>({ tipo: 'todos' })
  const [tag, setTag] = useState<number | null>(null)
  const [busca, setBusca] = useState('')
  const [buscaAtiva, setBuscaAtiva] = useState('')
  const [ordem, setOrdem] = useState('recentes')
  const [adicionando, setAdicionando] = useState(false)
  const [descobrindo, setDescobrindo] = useState(false)
  const [arquivoSolto, setArquivoSolto] = useState<File | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const [filtrosAbertos, setFiltrosAbertos] = useState(false) // só em janelas estreitas
  const campoBusca = useRef<HTMLInputElement>(null)
  const entradaImportar = useRef<HTMLInputElement>(null)
  const visualizacao = config?.visualizacao_biblioteca ?? 'lista'

  // Busca com um pequeno atraso (não consulta a cada tecla)
  useEffect(() => { const t = setTimeout(() => setBuscaAtiva(busca), 180); return () => clearTimeout(t) }, [busca])

  // Ações vindas da paleta de comandos (?novo=1, ?favoritos=1, ?descobrir=1)
  useEffect(() => {
    if (params.get('novo')) { setArquivoSolto(null); setAdicionando(true) }
    if (params.get('favoritos')) setFonte({ tipo: 'favoritos' })
    if (params.get('descobrir')) setDescobrindo(true)
    if (params.size) setParams({}, { replace: true })
  }, [params, setParams])

  const filtros: Filtros = useMemo(() => ({
    busca: buscaAtiva || undefined, ordem, tag: tag ?? undefined,
    favorito: fonte.tipo === 'favoritos' ? true : undefined,
    com_pdf: fonte.tipo === 'pdf' ? true : undefined,
    status: fonte.tipo === 'status' ? fonte.valor : undefined,
    nicho: fonte.tipo === 'nicho' ? fonte.id : undefined,
    colecao: fonte.tipo === 'colecao' ? fonte.id : undefined,
  }), [buscaAtiva, ordem, tag, fonte])
  const { data: obras, isLoading } = useObras(filtros)
  const { data: todas } = useObras({})
  const lista = obras ?? []

  const abrir = useCallback((id: number | null) => navegar(id ? `/biblioteca/${id}` : '/biblioteca'), [navegar])

  // Teclado: / busca · N nova · ↑↓ navega · Esc fecha
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const digitando = ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)
      if (document.querySelector('[role=dialog]')) return
      if (e.key === 'Escape' && digitando && alvo === campoBusca.current) { setBusca(''); alvo.blur(); return }
      if (digitando || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') { e.preventDefault(); campoBusca.current?.focus() }
      else if (e.key.toLowerCase() === 'n') { e.preventDefault(); setArquivoSolto(null); setAdicionando(true) }
      else if (e.key === 'Escape' && selecionada) abrir(null)
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const i = lista.findIndex((o) => o.id === selecionada)
        const proximo = lista[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), lista.length - 1)]
        if (proximo) abrir(proximo.id)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  useEffect(() => {
    document.querySelector(`[data-obra="${selecionada}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selecionada])

  async function importar(arquivo: File) {
    try {
      const r = await api.enviar<{ lidos: number; novos: number; existentes: number }>('/importar', arquivo)
      invalidar.biblioteca()
      avisar(`${r.novos} novas referências importadas${r.existentes ? ` · ${r.existentes} já existiam` : ''}`)
    } catch (e) { erro(e) }
  }

  function soltar(e: React.DragEvent) {
    e.preventDefault()
    setArrastando(false)
    const f = e.dataTransfer.files[0]
    if (!f) return
    if (/\.pdf$/i.test(f.name)) { setArquivoSolto(f); setAdicionando(true) } else if (/\.(csv|bib)$/i.test(f.name)) importar(f)
    else avisar('Solte um PDF, CSV ou BibTeX', 'erro')
  }

  const contagem = (todas ?? []).reduce((c, o) => {
    c[o.status_leitura] = (c[o.status_leitura] ?? 0) + 1
    if (o.favorito) c.favoritos = (c.favoritos ?? 0) + 1
    if (o.n_pdfs) c.pdf = (c.pdf ?? 0) + 1
    return c
  }, {} as Record<string, number>)
  const tituloFonte = (() => {
    switch (fonte.tipo) {
      case 'favoritos': return 'Favoritos'
      case 'pdf': return 'Com PDF'
      case 'status': return STATUS[fonte.valor].rotulo
      case 'nicho': return tax?.nichos.find((n) => n.id === fonte.id)?.nome ?? 'Nicho'
      case 'colecao': return tax?.colecoes.find((c) => c.id === fonte.id)?.nome ?? 'Coleção'
      default: return 'Todos os trabalhos'
    }
  })()
  const igual = (f: Fonte) => JSON.stringify(f) === JSON.stringify(fonte)
  const tagAtiva = tax?.tags.find((t) => t.id === tag)

  return (
    <div className="relative flex h-full" onDragEnter={(e) => { if (e.dataTransfer.types.includes('Files')) setArrastando(true) }}>
      {/* Coluna 1: fontes e filtros */}
      {filtrosAbertos && <div className="absolute inset-0 z-20 bg-black/40 min-[1100px]:hidden" onClick={() => setFiltrosAbertos(false)} />}
      <aside onClick={(e) => { if ((e.target as HTMLElement).closest('button')) setFiltrosAbertos(false) }}
        className={clsx('w-[212px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-linha bg-lateral px-2.5 py-4 min-[1100px]:flex min-[1100px]:bg-transparent',
          filtrosAbertos ? 'absolute inset-y-0 left-0 z-30 flex shadow-2xl anim-deslizar' : 'hidden')}>
        <Grupo titulo="Biblioteca">
          <ItemFonte icone={<Inbox size={15} />} rotulo="Todos" n={todas?.length} ativo={igual({ tipo: 'todos' })} onClick={() => setFonte({ tipo: 'todos' })} />
          <ItemFonte icone={<Heart size={15} />} rotulo="Favoritos" n={contagem.favoritos} ativo={igual({ tipo: 'favoritos' })} onClick={() => setFonte({ tipo: 'favoritos' })} />
          <ItemFonte icone={<Clock size={15} />} rotulo="A ler" n={contagem['a ler']} ativo={igual({ tipo: 'status', valor: 'a ler' })} onClick={() => setFonte({ tipo: 'status', valor: 'a ler' })} />
          <ItemFonte icone={<BookOpen size={15} />} rotulo="Lendo" n={contagem.lendo} ativo={igual({ tipo: 'status', valor: 'lendo' })} onClick={() => setFonte({ tipo: 'status', valor: 'lendo' })} />
          <ItemFonte icone={<CheckCircle2 size={15} />} rotulo="Lidos" n={contagem.lido} ativo={igual({ tipo: 'status', valor: 'lido' })} onClick={() => setFonte({ tipo: 'status', valor: 'lido' })} />
          <ItemFonte icone={<Paperclip size={15} />} rotulo="Com PDF" n={contagem.pdf} ativo={igual({ tipo: 'pdf' })} onClick={() => setFonte({ tipo: 'pdf' })} />
        </Grupo>
        {!!tax?.nichos.length && (
          <Grupo titulo="Nichos">
            {tax.nichos.map((n) => (
              <ItemFonte key={n.id} icone={<Ponto cor={n.cor} />} rotulo={n.nome} n={n.total} ativo={igual({ tipo: 'nicho', id: n.id })} onClick={() => setFonte({ tipo: 'nicho', id: n.id })} />
            ))}
          </Grupo>
        )}
        {!!tax?.colecoes.length && (
          <Grupo titulo="Coleções">
            {tax.colecoes.map((c) => (
              <ItemFonte key={c.id} icone={<BookMarked size={14} style={{ color: c.cor ?? undefined }} />} rotulo={c.nome} n={c.total} ativo={igual({ tipo: 'colecao', id: c.id })} onClick={() => setFonte({ tipo: 'colecao', id: c.id })} />
            ))}
          </Grupo>
        )}
        {!!tax?.tags.length && (
          <Grupo titulo="Etiquetas">
            <div className="flex flex-wrap gap-1 px-1.5">
              {tax.tags.filter((t) => t.total).map((t) => (
                <Chip key={t.id} texto={`#${t.nome}`} cor={t.cor} ativo={tag === t.id} onClick={() => setTag(tag === t.id ? null : t.id)} />
              ))}
            </div>
          </Grupo>
        )}
      </aside>

      {/* Coluna 2: lista */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-col gap-3 border-b border-linha px-5 pb-3 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <BotaoIcone titulo="Filtros" className="min-[1100px]:hidden" onClick={() => setFiltrosAbertos(true)}><ListFilter size={17} /></BotaoIcone>
              <div className="min-w-0">
              <h1 className="truncate text-[1.35rem] font-semibold tracking-tight">{tituloFonte}</h1>
              <p className="text-[0.82rem] text-fraco">{lista.length} {lista.length === 1 ? 'trabalho' : 'trabalhos'}{buscaAtiva && ` para “${buscaAtiva}”`}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Menu gatilho={(abrirMenu) => <BotaoIcone titulo="Importar e exportar" onClick={abrirMenu}><Download size={16} /></BotaoIcone>} itens={[
                { rotulo: 'Importar CSV ou BibTeX', icone: <Upload size={14} />, acao: () => entradaImportar.current?.click() },
                { rotulo: 'Exportar lista (BibTeX)', icone: <FileText size={14} />, acao: () => baixar('/exportar/bibtex', { ids: lista.map((o) => o.id).join(',') }) },
                { rotulo: `Copiar referências desta lista (${lista.length})`, icone: <Quote size={14} />, acao: () => copiarDaLista(lista.map((o) => o.id)).then((l) => avisar(l.sem_referencia ? `${l.itens.length} referências copiadas em ordem alfabética · ${l.sem_referencia} sem texto seu (foi o rascunho ABNT)` : `${l.itens.length} referências copiadas em ordem alfabética`)).catch(erro) },
              ]} />
              <BotaoIcone titulo={visualizacao === 'lista' ? 'Ver em cartões' : 'Ver em lista'} onClick={() => salvar({ visualizacao_biblioteca: visualizacao === 'lista' ? 'cartoes' : 'lista' })}>
                {visualizacao === 'lista' ? <LayoutGrid size={16} /> : <List size={16} />}
              </BotaoIcone>
              <Botao icone={<Compass size={15} />} onClick={() => setDescobrindo(true)} title="Achar trabalhos e autores sobre um tema">Descobrir</Botao>
              <Botao variante="primario" icone={<Plus size={16} />} onClick={() => { setArquivoSolto(null); setAdicionando(true) }} title="Adicionar referência (N)">Adicionar</Botao>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fraco" />
              <input ref={campoBusca} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por título, autor, resumo, etiqueta…"
                className="h-9 w-full rounded-[10px] border border-linha bg-superficie-2 pl-9 pr-16 placeholder:text-fraco focus:border-destaque/60 focus:outline-none" />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
                {busca ? <button onClick={() => setBusca('')} className="rounded p-0.5 text-fraco hover:text-texto" aria-label="Limpar"><X size={14} /></button> : <Atalho teclas="/" />}
              </span>
            </div>
            <Seletor valor={ordem} aoMudar={setOrdem} opcoes={ORDENS} className="!w-[190px] max-[700px]:hidden" />
          </div>
          {tagAtiva && <div className="flex items-center gap-2 text-[0.82rem] text-fraco">Filtrando por <Chip texto={`#${tagAtiva.nome}`} cor={tagAtiva.cor} aoRemover={() => setTag(null)} /></div>}
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex flex-col gap-2 p-5">{[1, 2, 3, 4].map((i) => <Esqueleto key={i} className="h-16" />)}</div>
          ) : lista.length === 0 ? (
            (todas?.length ?? 0) === 0 ? (
              <Vazio icone={<BookOpen size={24} />} titulo="Sua biblioteca está vazia"
                texto="Adicione o primeiro trabalho por DOI, título ou PDF — ou arraste arquivos para esta janela."
                acao={<Botao variante="primario" icone={<Plus size={16} />} onClick={() => setAdicionando(true)}>Adicionar referência</Botao>} />
            ) : (
              <Vazio icone={<Search size={24} />} titulo="Nada encontrado" texto="Tente outra busca ou limpe os filtros."
                acao={<Botao onClick={() => { setBusca(''); setTag(null); setFonte({ tipo: 'todos' }) }}>Limpar filtros</Botao>} />
            )
          ) : (
            <ListaObras key={JSON.stringify(filtros)} lista={lista} selecionada={selecionada} grade={visualizacao !== 'lista'} aoAbrir={abrir} />
          )}
        </div>
      </section>

      {/* Coluna 3: detalhes */}
      {selecionada && (
        <aside className="w-[400px] max-w-full shrink-0 border-l border-linha bg-lateral max-[1240px]:absolute max-[1240px]:inset-y-0 max-[1240px]:right-0 max-[1240px]:z-30 max-[1240px]:shadow-[-20px_0_60px_rgb(0_0_0/0.45)]">
          <DetalhesObra key={selecionada} id={selecionada} aoFechar={() => abrir(null)} />
        </aside>
      )}

      {arrastando && (
        <div className="absolute inset-3 z-40 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-destaque bg-fundo/85 backdrop-blur-sm anim-aparecer"
          onDragOver={(e) => e.preventDefault()} onDragLeave={(e) => { if (e.currentTarget === e.target) setArrastando(false) }} onDrop={soltar}>
          <FileUp size={36} className="pointer-events-none text-destaque" />
          <p className="pointer-events-none text-lg font-semibold">Solte para adicionar</p>
          <p className="pointer-events-none text-suave">PDF vira uma nova referência · CSV/BibTeX são importados</p>
        </div>
      )}

      <input ref={entradaImportar} type="file" accept=".csv,.bib" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = '' }} />
      <Descobrir aberto={descobrindo} aoFechar={() => setDescobrindo(false)} />
      <AdicionarObra aberto={adicionando} aoFechar={() => setAdicionando(false)} arquivoInicial={arquivoSolto} />
    </div>
  )
}

// Com 1000+ trabalhos, desenhar tudo de uma vez trava a digitação: a lista mostra um pedaço e
// acrescenta mais conforme a rolagem chega perto do fim. memo: digitar na busca não a redesenha.
const PEDACO = 120
const ListaObras = memo(function ListaObras({ lista, selecionada, grade, aoAbrir }: {
  lista: ObraResumo[]; selecionada: number | null; grade: boolean; aoAbrir: (id: number | null) => void
}) {
  const [limite, setLimite] = useState(PEDACO)
  const fim = useRef<HTMLDivElement>(null)
  const indice = selecionada ? lista.findIndex((o) => o.id === selecionada) : -1
  const visiveis = lista.slice(0, Math.max(limite, indice + 20))
  const faltam = lista.length - visiveis.length
  useEffect(() => {
    if (!fim.current || faltam <= 0) return
    const observador = new IntersectionObserver(([e]) => { if (e.isIntersecting) setLimite((l) => l + PEDACO * 2) }, { rootMargin: '600px' })
    observador.observe(fim.current)
    return () => observador.disconnect()
  }, [faltam])
  const clique = (id: number) => () => aoAbrir(id === selecionada ? null : id)
  return (
    <>
      {grade ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3 p-5">
          {visiveis.map((o) => <CartaoObra key={o.id} obra={o} ativa={o.id === selecionada} onClick={clique(o.id)} />)}
        </div>
      ) : (
        <div className="flex flex-col px-2.5 py-2">
          {visiveis.map((o) => <LinhaObra key={o.id} obra={o} ativa={o.id === selecionada} onClick={clique(o.id)} />)}
        </div>
      )}
      {faltam > 0 && <div ref={fim} className="py-4 text-center text-[0.8rem] text-fraco">Carregando mais {Math.min(faltam, PEDACO * 2)} de {faltam}…</div>}
    </>
  )
})

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="mb-1 px-2 text-[0.7rem] font-semibold uppercase tracking-wider text-fraco">{titulo}</p>
      {children}
    </div>
  )
}

function ItemFonte({ icone, rotulo, n, ativo, onClick }: { icone: ReactNode; rotulo: string; n?: number; ativo: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={clsx('flex h-8 items-center gap-2.5 rounded-[8px] px-2 text-left text-[0.89rem] transition-colors',
        ativo ? 'bg-destaque/14 font-medium text-texto' : 'text-suave hover:bg-white/[0.04] hover:text-texto')}>
      <span className={clsx('flex w-4 justify-center', ativo && 'text-destaque')}>{icone}</span>
      <span className="flex-1 truncate">{rotulo}</span>
      {!!n && <span className="text-[0.75rem] tabular-nums text-fraco">{n}</span>}
    </button>
  )
}

function IndicadorPdf({ obra }: { obra: ObraResumo }) {
  if (!obra.n_pdfs) return <span className="w-7" />
  return (
    <span title={obra.progresso ? `${obra.progresso}% lido` : 'PDF anexado'} className="flex w-7 justify-center">
      <Anel valor={obra.progresso ?? 0} tamanho={22} espessura={2.5}>
        <FileText size={10} className="text-suave" />
      </Anel>
    </span>
  )
}

function BotaoStatus({ obra }: { obra: ObraResumo }) {
  const alterar = useAlterarObra()
  const s = STATUS[obra.status_leitura]
  return (
    <button type="button" title="Clique para mudar o status"
      onClick={(e) => { e.stopPropagation(); alterar(obra.id, { status_leitura: PROXIMO_STATUS[obra.status_leitura] }) }}
      className="inline-flex h-[22px] w-[64px] items-center justify-center gap-1.5 rounded-full text-[0.75rem] font-medium transition-all hover:brightness-125"
      style={{ background: `color-mix(in srgb, ${s.cor} 14%, transparent)`, color: s.cor }}>
      {s.rotulo}
    </button>
  )
}

function LinhaObra({ obra, ativa, onClick }: { obra: ObraResumo; ativa: boolean; onClick: () => void }) {
  const alterar = useAlterarObra()
  return (
    <div data-obra={obra.id} onClick={onClick} role="button" tabIndex={-1}
      className={clsx('group flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 transition-colors', ativa ? 'bg-destaque/12' : 'hover:bg-white/[0.035]')}>
      <button type="button" onClick={(e) => { e.stopPropagation(); alterar(obra.id, { favorito: !obra.favorito }) }}
        className={clsx('shrink-0 transition-opacity', obra.favorito ? 'text-rosa' : 'text-fraco opacity-0 group-hover:opacity-100')} aria-label="Favoritar">
        <Heart size={15} className={obra.favorito ? 'fill-current' : ''} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium leading-snug">{obra.titulo}</p>
        <div className="mt-0.5 flex items-center gap-2 text-[0.82rem] text-fraco">
          <span className="truncate">{autoresCurto(obra.autores)}{obra.ano ? ` · ${obra.ano}` : ''}{obra.periodico ? ` · ${obra.periodico}` : ''}</span>
        </div>
      </div>
      <div className="hidden shrink-0 items-center gap-1 xl:flex">
        {obra.nicho && <Chip texto={obra.nicho.nome} cor={obra.nicho.cor} className="max-w-[150px]" />}
      </div>
      {obra.avaliacao > 0 && <span className="hidden shrink-0 lg:block"><Estrelas valor={obra.avaliacao} tamanho={11} /></span>}
      <IndicadorPdf obra={obra} />
      <BotaoStatus obra={obra} />
    </div>
  )
}

function CartaoObra({ obra, ativa, onClick }: { obra: ObraResumo; ativa: boolean; onClick: () => void }) {
  return (
    <div data-obra={obra.id} onClick={onClick} role="button" tabIndex={-1}
      className={clsx('cartao group flex cursor-default flex-col overflow-hidden transition-all hover:-translate-y-0.5 hover:border-linha-forte', ativa && '!border-destaque/50')}>
      <div className="h-1.5" style={{ background: obra.nicho?.cor ?? 'var(--superficie-3)' }} />
      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="truncate text-[0.75rem] text-fraco">{obra.nicho?.nome ?? 'Sem nicho'}</span>
          {obra.favorito && <Heart size={13} className="shrink-0 fill-rosa text-rosa" />}
        </div>
        <p className="line-clamp-3 font-medium leading-snug">{obra.titulo}</p>
        <p className="mt-1.5 truncate text-[0.82rem] text-fraco">{autoresCurto(obra.autores)}{obra.ano ? ` · ${obra.ano}` : ''}</p>
        <div className="mt-auto flex items-center justify-between pt-4">
          <BotaoStatus obra={obra} />
          <div className="flex items-center gap-1">
            {obra.avaliacao > 0 && <Estrelas valor={obra.avaliacao} tamanho={10} />}
            <IndicadorPdf obra={obra} />
          </div>
        </div>
      </div>
    </div>
  )
}
