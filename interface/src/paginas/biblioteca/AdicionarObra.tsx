// Adicionar referência: por DOI, busca de título (Crossref), PDF ou manual.
// Qualquer caminho termina no mesmo formulário, já preenchido, para revisar.
import clsx from 'clsx'
import { ArrowLeft, FileUp, Fingerprint, Loader2, PenLine, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { Botao, Campo, Modal } from '../../componentes/ui'
import { ErroApi, api } from '../../lib/api'
import { useInvalidar } from '../../lib/consultas'
import { autoresCurto } from '../../lib/formato'
import type { AnalisePdf, Obra, ObraForm } from '../../lib/tipos'
import { FORM_VAZIO, FormularioObra, mesclarSugestao, paraApi } from './FormularioObra'

type Metodo = 'doi' | 'busca' | 'pdf' | 'manual'
type Sugestao = AnalisePdf['sugestao']

const METODOS: { id: Metodo; rotulo: string; icone: typeof Search; dica: string }[] = [
  { id: 'doi', rotulo: 'DOI', icone: Fingerprint, dica: 'Cole o DOI e os dados são preenchidos sozinhos' },
  { id: 'busca', rotulo: 'Buscar título', icone: Search, dica: 'Procure pelo título ou autor no Crossref' },
  { id: 'pdf', rotulo: 'PDF', icone: FileUp, dica: 'Envie o arquivo: título e DOI são lidos dele' },
  { id: 'manual', rotulo: 'Manual', icone: PenLine, dica: 'Preencha você mesmo' },
]

export function AdicionarObra({ aberto, aoFechar, arquivoInicial }: { aberto: boolean; aoFechar: () => void; arquivoInicial?: File | null }) {
  const [metodo, setMetodo] = useState<Metodo>('doi')
  const [form, setForm] = useState<ObraForm | null>(null)
  const [pdf, setPdf] = useState<AnalisePdf | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const { avisar, erro } = useAvisos()
  const invalidar = useInvalidar()
  const navegar = useNavigate()

  useEffect(() => {
    if (!aberto) return
    setForm(null); setPdf(null); setMetodo('doi')
    if (arquivoInicial) { setMetodo('pdf'); analisar(arquivoInicial) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, arquivoInicial])

  const preencher = (s: Sugestao | null) => setForm(mesclarSugestao(FORM_VAZIO, s ?? {}))

  async function analisar(arquivo: File) {
    setOcupado(true)
    try {
      const r = await api.enviar<AnalisePdf>('/pdfs/analisar', arquivo)
      setPdf(r)
      preencher(r.sugestao)
    } catch (e) { erro(e) } finally { setOcupado(false) }
  }

  async function salvar() {
    if (!form?.titulo.trim()) { avisar('Informe o título', 'erro'); return }
    setOcupado(true)
    try {
      const obra = await api.post<Obra>('/obras', { ...paraApi(form), pdf_sha: pdf?.sha, pdf_nome: pdf?.nome })
      invalidar.biblioteca()
      avisar('Referência adicionada')
      aoFechar()
      navegar(`/biblioteca/${obra.id}`)
    } catch (e) {
      if (e instanceof ErroApi && e.status === 409) {
        const id = (e.detalhe as { obra_id: number }).obra_id
        avisar('Este trabalho já está na biblioteca', 'info', { rotulo: 'Abrir', fazer: () => { aoFechar(); navegar(`/biblioteca/${id}`) } })
      } else erro(e)
    } finally { setOcupado(false) }
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} largura={form ? 680 : 600}
      titulo={form ? (
        <span className="flex items-center gap-2">
          <button type="button" onClick={() => { setForm(null); setPdf(null) }} className="rounded-md p-1 text-suave hover:bg-white/5 hover:text-texto" aria-label="Voltar"><ArrowLeft size={16} /></button>
          Revisar e salvar
        </span>
      ) : 'Adicionar referência'}
      rodape={form && <>
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={salvar} disabled={ocupado} icone={ocupado ? <Loader2 size={15} className="animate-spin" /> : undefined}>Adicionar à biblioteca</Botao>
      </>}>
      {form ? <FormularioObra form={form} mudar={setForm} pdf={pdf} /> : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-4 gap-2">
            {METODOS.map((m) => (
              <button key={m.id} type="button" onClick={() => setMetodo(m.id)}
                className={clsx('flex flex-col items-center gap-2 rounded-xl border px-2 py-3.5 text-[0.88rem] transition-all',
                  metodo === m.id ? 'border-destaque/50 bg-destaque/10 text-texto' : 'border-linha text-suave hover:border-linha-forte hover:text-texto')}>
                <m.icone size={20} className={metodo === m.id ? 'text-destaque' : ''} />{m.rotulo}
              </button>
            ))}
          </div>
          <p className="-mt-2 text-center text-[0.85rem] text-fraco">{METODOS.find((m) => m.id === metodo)!.dica}</p>
          {metodo === 'doi' && <PorDoi aoEncontrar={preencher} />}
          {metodo === 'busca' && <PorBusca aoEscolher={preencher} />}
          {metodo === 'pdf' && <PorPdf ocupado={ocupado} aoEscolher={analisar} />}
          {metodo === 'manual' && <div className="flex justify-center"><Botao variante="primario" onClick={() => preencher(null)}>Abrir formulário em branco</Botao></div>}
        </div>
      )}
    </Modal>
  )
}

function PorDoi({ aoEncontrar }: { aoEncontrar: (s: Sugestao) => void }) {
  const [doi, setDoi] = useState('')
  const [estado, setEstado] = useState<'' | 'buscando' | string>('')
  const buscar = async () => {
    if (!doi.trim()) return
    setEstado('buscando')
    try { aoEncontrar(await api.get<Sugestao>('/crossref/doi', { doi: doi.trim() })) } catch (e) {
      setEstado(e instanceof Error ? e.message : 'Erro')
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Campo autoFocus value={doi} onChange={(e) => setDoi(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscar()} placeholder="10.1016/j.indcrop.2021.113… ou https://doi.org/…" />
        <Botao variante="primario" onClick={buscar} disabled={estado === 'buscando'}>{estado === 'buscando' ? <Loader2 size={15} className="animate-spin" /> : 'Buscar'}</Botao>
      </div>
      {estado && estado !== 'buscando' && (
        <p className="text-[0.85rem] text-vermelho">{estado}. <button className="underline" onClick={() => aoEncontrar({ doi })}>Continuar manualmente</button></p>
      )}
    </div>
  )
}

function PorBusca({ aoEscolher }: { aoEscolher: (s: Sugestao) => void }) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<Sugestao[] | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erroMsg, setErroMsg] = useState('')
  const buscar = async () => {
    if (texto.trim().length < 3) return
    setCarregando(true); setErroMsg('')
    try { setResultados(await api.get<Sugestao[]>('/crossref/busca', { q: texto.trim() })) } catch (e) {
      setErroMsg(e instanceof Error ? e.message : 'Erro')
    } finally { setCarregando(false) }
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Campo autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscar()} placeholder="Ex.: cannabis indoor LED yield" />
        <Botao variante="primario" onClick={buscar} disabled={carregando}>{carregando ? <Loader2 size={15} className="animate-spin" /> : 'Buscar'}</Botao>
      </div>
      {erroMsg && <p className="text-[0.85rem] text-vermelho">{erroMsg}</p>}
      {resultados && (
        <div className="-mx-1 flex max-h-[42vh] flex-col overflow-y-auto">
          {resultados.length === 0 && <p className="py-6 text-center text-suave">Nenhum resultado.</p>}
          {resultados.map((r, i) => (
            <button key={i} type="button" onClick={() => aoEscolher(r)} className="rounded-xl px-3 py-2.5 text-left hover:bg-white/5">
              <p className="line-clamp-2 font-medium leading-snug">{r.titulo}</p>
              <p className="mt-0.5 truncate text-[0.82rem] text-fraco">{autoresCurto(r.autores ?? [])}{r.ano ? ` · ${r.ano}` : ''}{r.periodico ? ` · ${r.periodico}` : ''}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function PorPdf({ ocupado, aoEscolher }: { ocupado: boolean; aoEscolher: (f: File) => void }) {
  const entrada = useRef<HTMLInputElement>(null)
  const [sobre, setSobre] = useState(false)
  return (
    <button type="button" onClick={() => entrada.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setSobre(true) }} onDragLeave={() => setSobre(false)}
      onDrop={(e) => { e.preventDefault(); setSobre(false); const f = e.dataTransfer.files[0]; if (f) aoEscolher(f) }}
      className={clsx('flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 transition-colors',
        sobre ? 'border-destaque bg-destaque/8' : 'border-linha-forte hover:border-destaque/50')}>
      {ocupado ? <Loader2 size={26} className="animate-spin text-destaque" /> : <FileUp size={26} className="text-destaque" />}
      <span className="font-medium">{ocupado ? 'Lendo o PDF…' : 'Arraste o PDF aqui ou clique para escolher'}</span>
      <span className="text-[0.82rem] text-fraco">O arquivo é copiado para a pasta do Cannalab e não se perde</span>
      <input ref={entrada} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) aoEscolher(f); e.target.value = '' }} />
    </button>
  )
}
