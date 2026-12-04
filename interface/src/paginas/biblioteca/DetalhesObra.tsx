// Painel lateral com tudo sobre um trabalho: leitura, PDFs, anotações e notas.
import clsx from 'clsx'
import { BookOpenText, Copy, ExternalLink, FileText, Heart, Highlighter, Loader2, MoreHorizontal, Network, Pencil, Plus, Quote, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, BotaoIcone, Chip, Esqueleto, Estrelas, Menu, Modal, Ponto, Progresso, Segmentado } from '../../componentes/ui'
import { api, baixar } from '../../lib/api'
import { useAlterarObra, useInvalidar, useObra } from '../../lib/consultas'
import { STATUS, TIPOS_DOCUMENTO, bytes, relativo } from '../../lib/formato'
import type { Obra, ObraForm, Status } from '../../lib/tipos'
import { FormularioObra, formDeObra, paraApi } from './FormularioObra'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { copiarDaLista, copiarReferencias, paraHtml } from '../../lib/referencias'
import { Relacionados } from './Relacionados'
import { ResumoIA } from './ResumoIA'

type Aba = 'sobre' | 'ia' | 'relacionados'

/** Citação no estilo ABNT simplificado (para copiar e colar). */
export function DetalhesObra({ id, aoFechar }: { id: number; aoFechar: () => void }) {
  const { data: obra, isLoading } = useObra(id)
  const alterar = useAlterarObra()
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()
  const navegar = useNavigate()
  const [editando, setEditando] = useState<ObraForm | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [aba, setAba] = useState<Aba>('sobre')
  const entradaPdf = useRef<HTMLInputElement>(null)
  // hooks sempre antes do "return" de carregamento (a ordem não pode mudar entre renderizações)
  const mover = useMoverParaLixeira()

  if (isLoading || !obra) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <Esqueleto className="h-6 w-3/4" /><Esqueleto className="h-4 w-1/2" /><Esqueleto className="mt-4 h-24 w-full" />
      </div>
    )
  }

  const mudar = (campos: Partial<Obra>) => alterar(obra.id, campos).catch(erro)
  const principal = obra.arquivos[0]
  const abrirLeitor = (arquivoId = principal?.id, pagina?: number) =>
    arquivoId && navegar(`/leitor/${arquivoId}?obra=${obra.id}${pagina ? `&pagina=${pagina}` : ''}`)

  async function anexar(arquivo: File) {
    setEnviando(true)
    try {
      await api.enviar(`/obras/${obra!.id}/arquivos`, arquivo)
      invalidar.biblioteca()
      avisar('PDF anexado e guardado')
    } catch (e) { erro(e) } finally { setEnviando(false) }
  }

  async function excluir() {
    await mover(`/obras/${obra!.id}`, 'O trabalho', aoFechar)
  }

  async function salvarEdicao() {
    try {
      await api.patch(`/obras/${obra!.id}`, paraApi(editando!))
      invalidar.biblioteca()
      setEditando(null)
      avisar('Alterações salvas')
    } catch (e) { erro(e) }
  }

  return (
    <div className="flex h-full flex-col anim-deslizar"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const f = e.dataTransfer.files[0]; if (f) anexar(f) }}>
      {/* Barra superior */}
      <div className="flex items-center gap-1 border-b border-linha px-3 py-2">
        <BotaoIcone titulo="Fechar (Esc)" onClick={aoFechar}><X size={16} /></BotaoIcone>
        <div className="flex-1" />
        <BotaoIcone titulo={obra.favorito ? 'Remover dos favoritos' : 'Favoritar'} ativo={obra.favorito} onClick={() => mudar({ favorito: !obra.favorito })}>
          <Heart size={16} className={obra.favorito ? 'fill-current' : ''} />
        </BotaoIcone>
        <BotaoIcone titulo="Editar (E)" onClick={() => setEditando(formDeObra(obra))}><Pencil size={15} /></BotaoIcone>
        <Menu gatilho={(abrir) => <BotaoIcone titulo="Mais ações" onClick={abrir}><MoreHorizontal size={16} /></BotaoIcone>} itens={[
          { rotulo: 'Copiar referência', icone: <Quote size={14} />, acao: () => copiarDaLista([obra.id]).then((l) => avisar(l.sem_referencia ? 'Copiado o rascunho ABNT (confira antes de usar)' : 'Referência copiada')) },
          ...(obra.doi ? [{ rotulo: 'Copiar DOI', icone: <Copy size={14} />, acao: () => { navigator.clipboard.writeText(obra.doi!); avisar('DOI copiado') } }] : []),
          { rotulo: 'Exportar BibTeX', icone: <FileText size={14} />, acao: () => baixar('/exportar/bibtex', { ids: obra.id }) },
          'separador',
          { rotulo: 'Excluir trabalho', icone: <Trash2 size={14} />, acao: excluir, perigo: true },
        ]} />
      </div>

      <div className="selecionavel flex-1 overflow-y-auto px-5 pb-8 pt-4">
        {obra.nicho && <Chip texto={obra.nicho.nome} cor={obra.nicho.cor} className="mb-2" />}
        <h2 className="text-[1.25rem] font-semibold leading-snug tracking-tight">{obra.titulo}</h2>
        <p className="mt-1.5 text-[0.9rem] text-suave">{obra.autores.join(' · ') || 'Autor desconhecido'}</p>
        <p className="mt-0.5 text-[0.85rem] text-fraco">{[obra.periodico, obra.ano].filter(Boolean).join(' · ')}</p>

        {/* Ação principal: ler */}
        <div className="mt-4 flex gap-2">
          {principal ? (
            <Botao variante="primario" className="flex-1" icone={<BookOpenText size={16} />} onClick={() => abrirLeitor()}>
              {obra.ultima_pagina && obra.ultima_pagina > 1 ? `Continuar na página ${obra.ultima_pagina}` : 'Ler PDF'}
            </Botao>
          ) : (
            <Botao variante="primario" className="flex-1" icone={enviando ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} onClick={() => entradaPdf.current?.click()}>
              Anexar PDF
            </Botao>
          )}
          {obra.doi && (
            <a href={`https://doi.org/${obra.doi}`} target="_blank" rel="noreferrer">
              <Botao icone={<ExternalLink size={14} />}>DOI</Botao>
            </a>
          )}
        </div>
        {obra.progresso != null && obra.progresso > 0 && (
          <div className="mt-2.5 flex items-center gap-2 text-[0.78rem] text-fraco">
            <Progresso valor={obra.progresso} altura={4} /> {obra.progresso}%
          </div>
        )}

        <div className="mt-5">
          <Segmentado<Aba> valor={aba} aoMudar={setAba} opcoes={[
            { valor: 'sobre', rotulo: 'Sobre' },
            { valor: 'ia', rotulo: <><Sparkles size={13} /> Resumo IA</>, titulo: 'Objetivo, método, resultados e trechos-chave' },
            { valor: 'relacionados', rotulo: <><Network size={13} /> Relacionados</>, titulo: 'Obras e autores do mesmo tema' },
          ]} />
        </div>

        {aba === 'ia' && <ResumoIA obra={obra} abrirPagina={(p) => abrirLeitor(principal?.id, p)} />}
        {aba === 'relacionados' && <Relacionados obraId={obra.id} compacto />}
        {aba === 'sobre' && <>
        <Bloco titulo="Leitura">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmentado<Status> pequeno valor={obra.status_leitura} aoMudar={(s) => mudar({ status_leitura: s })}
              opcoes={(Object.keys(STATUS) as Status[]).map((s) => ({ valor: s, rotulo: <><Ponto cor={STATUS[s].cor} tamanho={6} />{STATUS[s].rotulo}</> }))} />
            <Estrelas valor={obra.avaliacao} aoMudar={(v) => mudar({ avaliacao: v })} tamanho={16} />
          </div>
        </Bloco>

        {obra.resumo && (
          <Bloco titulo="Resumo"><Recolhivel texto={obra.resumo} /></Bloco>
        )}

        <CaixaReferencia obra={obra} />

        <Bloco titulo="Informações">
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-[0.87rem]">
            <Info rotulo="Tipo" valor={TIPOS_DOCUMENTO[obra.tipo_documento ?? ''] ?? obra.tipo_documento} />
            <Info rotulo="Estudo" valor={obra.tipo_estudo} />
            <Info rotulo="País" valor={obra.pais} />
            <Info rotulo="Idioma" valor={obra.idioma} />
            <Info rotulo="Editora" valor={obra.editora} />
            <Info rotulo="DOI" valor={obra.doi} />
            <Info rotulo="Adicionado" valor={relativo(obra.criado_em)} />
          </dl>
        </Bloco>

        {(obra.tags.length > 0 || obra.colecoes.length > 0) && (
          <Bloco titulo="Etiquetas e coleções">
            <div className="flex flex-wrap gap-1.5">
              {obra.tags.map((t) => <Chip key={t.id} texto={`#${t.nome}`} cor={t.cor} />)}
              {obra.colecoes.map((c) => <Chip key={c.id} texto={c.nome} cor={c.cor ?? '#b8d8f0'} />)}
            </div>
          </Bloco>
        )}

        <Bloco titulo={`PDFs (${obra.arquivos.length})`} acao={
          <BotaoIcone titulo="Anexar outro PDF" onClick={() => entradaPdf.current?.click()}><Plus size={15} /></BotaoIcone>
        }>
          {obra.arquivos.length === 0 && <p className="text-[0.85rem] text-fraco">Arraste um PDF para cá ou use “Anexar PDF”.</p>}
          {obra.arquivos.map((a) => (
            <div key={a.id} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/[0.04]">
              <div className="flex h-9 w-8 items-center justify-center rounded-md bg-vermelho/12 text-[0.62rem] font-bold text-vermelho">PDF</div>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => abrirLeitor(a.id)}>
                <p className="truncate text-[0.88rem]">{a.nome_original}</p>
                <p className="text-[0.75rem] text-fraco">{a.paginas ?? '?'} págs · {bytes(a.tamanho_bytes)}{a.n_anotacoes ? ` · ${a.n_anotacoes} anotações` : ''}</p>
              </button>
              <BotaoIcone titulo="Remover PDF (vai para a Lixeira com as anotações)" className="opacity-0 group-hover:opacity-100"
                onClick={() => mover(`/arquivos/${a.id}`, 'O PDF')}><Trash2 size={14} /></BotaoIcone>
            </div>
          ))}
          <input ref={entradaPdf} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) anexar(f); e.target.value = '' }} />
        </Bloco>

        {obra.anotacoes && obra.anotacoes.length > 0 && (
          <Bloco titulo={`Destaques (${obra.anotacoes.length})`}>
            <div className="flex flex-col gap-1.5">
              {obra.anotacoes.slice(0, 8).map((a) => (
                <button key={a.id} type="button" onClick={() => abrirLeitor(a.arquivo_id, a.pagina)}
                  className="rounded-lg border-l-[3px] bg-white/[0.03] py-1.5 pl-2.5 pr-2 text-left hover:bg-white/[0.06]" style={{ borderColor: a.cor ?? '#f6e3a1' }}>
                  <p className="line-clamp-2 text-[0.84rem] italic leading-snug">{a.texto || a.comentario}</p>
                  <p className="mt-0.5 text-[0.72rem] text-fraco">p. {a.pagina}{a.comentario && a.texto ? ` · ${a.comentario}` : ''}</p>
                </button>
              ))}
            </div>
          </Bloco>
        )}

        <Notas obra={obra} />
        </>}
      </div>

      <Modal aberto={!!editando} aoFechar={() => setEditando(null)} titulo="Editar referência" largura={680}
        rodape={<><Botao variante="fantasma" onClick={() => setEditando(null)}>Cancelar</Botao><Botao variante="primario" onClick={salvarEdicao}>Salvar alterações</Botao></>}>
        {editando && <FormularioObra form={editando} mudar={setEditando} />}
      </Modal>
      <AtalhoEditar aoEditar={() => setEditando(formDeObra(obra))} ativo={!editando} />
    </div>
  )
}

function AtalhoEditar({ aoEditar, ativo }: { aoEditar: () => void; ativo: boolean }) {
  useEffect(() => {
    if (!ativo) return
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (e.key === 'e' && !e.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)) { e.preventDefault(); aoEditar() }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [aoEditar, ativo])
  return null
}

function Notas({ obra }: { obra: Obra }) {
  const [texto, setTexto] = useState('')
  const invalidar = useInvalidar()
  const { erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const adicionar = async () => {
    if (!texto.trim()) return
    try { await api.post(`/obras/${obra.id}/notas`, { texto: texto.trim() }); setTexto(''); invalidar.biblioteca() } catch (e) { erro(e) }
  }
  return (
    <Bloco titulo={`Notas (${obra.notas.length})`}>
      <AreaTexto value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} className="min-h-14 text-[0.88rem]" placeholder="Escreva uma nota… (Ctrl+Enter salva)"
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) adicionar() }} />
      {texto.trim() && <div className="mt-2 flex justify-end"><Botao pequeno variante="primario" onClick={adicionar}>Salvar nota</Botao></div>}
      <div className="mt-3 flex flex-col gap-2">
        {obra.notas.map((n) => (
          <div key={n.id} className="group relative rounded-xl bg-amarelo/[0.07] px-3 py-2.5">
            <p className="whitespace-pre-wrap text-[0.87rem] leading-relaxed">{n.texto}</p>
            <p className="mt-1 text-[0.72rem] text-fraco">{relativo(n.criado_em)}</p>
            <button type="button" className="absolute right-2 top-2 rounded p-1 text-fraco opacity-0 hover:text-vermelho group-hover:opacity-100" aria-label="Excluir nota"
              onClick={() => mover(`/notas/${n.id}`, 'A nota')}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
      {obra.n_anotacoes === 0 && obra.notas.length === 0 && <p className="mt-2 flex items-center gap-1.5 text-[0.78rem] text-fraco"><Highlighter size={12} /> Dica: selecione um trecho no leitor para destacar.</p>}
    </Bloco>
  )
}

/** A referência do trabalho, escrita por você. Salva sozinha ao sair da caixa; "Sugerir ABNT" só preenche um rascunho. */
function CaixaReferencia({ obra }: { obra: Obra }) {
  const alterar = useAlterarObra()
  const { avisar, erro } = useAvisos()
  const [texto, setTexto] = useState(obra.referencia ?? '')
  const [sugerindo, setSugerindo] = useState(false)
  const salvo = (obra.referencia ?? '') === texto.trim()

  const salvar = async (valor = texto) => {
    const limpo = valor.trim()
    if (limpo === (obra.referencia ?? '')) return
    try { await alterar(obra.id, { referencia: limpo || null }) } catch (e) { erro(e) }
  }
  const sugerir = async () => {
    if (texto.trim() && !confirm('Trocar o texto da caixa pelo rascunho ABNT?')) return
    setSugerindo(true)
    try {
      const { texto: rascunho } = await api.get<{ texto: string }>(`/obras/${obra.id}/referencia/sugestao`)
      setTexto(rascunho)
      await salvar(rascunho)
      avisar('Rascunho ABNT salvo: confira volume, número, páginas e local')
    } catch (e) { erro(e) } finally { setSugerindo(false) }
  }

  return (
    <Bloco titulo="Referência" acao={
      <div className="flex items-center gap-1">
        <Botao pequeno variante="fantasma" icone={sugerindo ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} onClick={sugerir} disabled={sugerindo}>Sugerir ABNT</Botao>
        <BotaoIcone titulo="Copiar (formatado)" disabled={!texto.trim()} onClick={() => copiarReferencias([texto.trim()]).then(() => avisar('Referência copiada'))}><Copy size={14} /></BotaoIcone>
      </div>
    }>
      <AreaTexto value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => salvar()} rows={3}
        aria-label="Referência" placeholder="Escreva ou cole a referência (ex.: ABNT). Use **texto** para negrito."
        className="text-[0.86rem]" />
      <div className="mt-1 flex items-start justify-between gap-3 text-[0.74rem] text-fraco">
        {texto.includes('**')
          ? <p className="min-w-0 flex-1 leading-relaxed" dangerouslySetInnerHTML={{ __html: `Prévia: ${paraHtml(texto)}` }} />
          : <span>Copiar leva o texto com formatação para o Word ou Docs.</span>}
        <span className={clsx('shrink-0', salvo ? 'text-destaque' : '')}>{salvo ? (texto.trim() ? 'salvo ✓' : '') : 'salva ao sair da caixa'}</span>
      </div>
    </Bloco>
  )
}

function Bloco({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  )
}

function Info({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  if (!valor) return null
  return <><dt className="text-fraco">{rotulo}</dt><dd className="min-w-0 break-words">{valor}</dd></>
}

function Recolhivel({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false)
  const longo = texto.length > 320
  return (
    <div>
      <p className={clsx('text-[0.88rem] leading-relaxed text-suave', !aberto && longo && 'line-clamp-5')}>{texto}</p>
      {longo && <button type="button" className="mt-1 text-[0.82rem] text-destaque hover:underline" onClick={() => setAberto(!aberto)}>{aberto ? 'Mostrar menos' : 'Mostrar tudo'}</button>}
    </div>
  )
}
