// Formulário de um trabalho (usado para adicionar e para editar).
import { FileText } from 'lucide-react'
import type { ReactNode } from 'react'
import { AreaTexto, Campo, EntradaChips, Estrelas, Interruptor, Rotulo, Segmentado, Seletor } from '../../componentes/ui'
import { useTaxonomias } from '../../lib/consultas'
import { STATUS, TIPOS_DOCUMENTO, TIPOS_ESTUDO } from '../../lib/formato'
import type { AnalisePdf, Obra, ObraForm, Status } from '../../lib/tipos'

export const FORM_VAZIO: ObraForm = {
  titulo: '', autores: [], ano: null, doi: '', url: '', periodico: '', editora: '', resumo: '',
  tipo_documento: 'artigo', tipo_estudo: '', pais: '', idioma: '', nicho: '', tags: [], colecoes: [],
  status_leitura: 'a ler', favorito: false, avaliacao: 0,
}

export function formDeObra(o: Obra): ObraForm {
  return {
    titulo: o.titulo, autores: o.autores, ano: o.ano, doi: o.doi ?? '', url: o.url ?? '', periodico: o.periodico ?? '',
    editora: o.editora ?? '', resumo: o.resumo ?? '', tipo_documento: o.tipo_documento ?? '', tipo_estudo: o.tipo_estudo ?? '',
    pais: o.pais ?? '', idioma: o.idioma ?? '', nicho: o.nicho?.nome ?? '', tags: o.tags.map((t) => t.nome),
    colecoes: o.colecoes.map((c) => c.nome), status_leitura: o.status_leitura, favorito: o.favorito, avaliacao: o.avaliacao,
  }
}

/** Mescla uma sugestão (Crossref ou PDF) no formulário, sem apagar o que já foi digitado. */
export function mesclarSugestao(form: ObraForm, s: AnalisePdf['sugestao'] | Record<string, unknown>): ObraForm {
  const novo = { ...form }
  for (const [k, v] of Object.entries(s)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue
    if (k in novo) (novo as Record<string, unknown>)[k] = v
  }
  return novo
}

/** Converte para o formato da API (texto vazio vira null). */
export function paraApi(form: ObraForm): Record<string, unknown> {
  const saida: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(form)) saida[k] = typeof v === 'string' ? v.trim() || null : v
  return saida
}

export function FormularioObra({ form, mudar, pdf }: { form: ObraForm; mudar: (f: ObraForm) => void; pdf?: AnalisePdf | null }) {
  const { data: tax } = useTaxonomias()
  const campo = <K extends keyof ObraForm>(k: K) => (v: ObraForm[K]) => mudar({ ...form, [k]: v })
  const texto = (k: keyof ObraForm) => ({
    value: (form[k] as string) ?? '',
    onChange: (e: { target: { value: string } }) => mudar({ ...form, [k]: e.target.value }),
  })
  const coresTags = Object.fromEntries((tax?.tags ?? []).map((t) => [t.nome, t.cor]))

  return (
    <div className="flex flex-col gap-5">
      {pdf && (
        <div className="flex items-center gap-3 rounded-xl border border-destaque/25 bg-destaque/8 px-3.5 py-2.5">
          <FileText size={18} className="text-destaque" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.9rem] font-medium">{pdf.nome}</p>
            <p className="text-[0.78rem] text-suave">{pdf.paginas ?? '?'} páginas · será guardado na biblioteca</p>
          </div>
        </div>
      )}

      <Secao titulo="Identificação">
        <Rotulo texto="Título">
          <AreaTexto {...texto('titulo')} rows={2} className="min-h-0 text-[1rem] font-medium" placeholder="Título do trabalho" />
        </Rotulo>
        <Rotulo texto="Autores" dica="Enter ou vírgula-e-ponto (;) para separar · formato “Sobrenome, Nome”">
          <EntradaChips valores={form.autores} aoMudar={campo('autores')} placeholder="Silva, Ana" />
        </Rotulo>
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <Rotulo texto="Ano">
            <Campo type="number" value={form.ano ?? ''} onChange={(e) => campo('ano')(e.target.value ? Number(e.target.value) : null)} placeholder="2024" />
          </Rotulo>
          <Rotulo texto="Periódico / evento"><Campo {...texto('periodico')} placeholder="Ex.: Industrial Crops and Products" /></Rotulo>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Rotulo texto="DOI"><Campo {...texto('doi')} placeholder="10.xxxx/xxxxx" /></Rotulo>
          <Rotulo texto="Link"><Campo {...texto('url')} placeholder="https://…" /></Rotulo>
        </div>
      </Secao>

      <Secao titulo="Organização">
        <div className="grid grid-cols-2 gap-3">
          <Rotulo texto="Nicho" dica="tema principal">
            <Campo {...texto('nicho')} list="lista-nichos" placeholder="Ex.: Iluminação" />
            <datalist id="lista-nichos">{tax?.nichos.map((n) => <option key={n.id} value={n.nome} />)}</datalist>
          </Rotulo>
          <Rotulo texto="Tipo de documento">
            <Seletor valor={form.tipo_documento} aoMudar={campo('tipo_documento')}
              opcoes={[{ valor: '', rotulo: '—' }, ...Object.entries(TIPOS_DOCUMENTO).map(([valor, rotulo]) => ({ valor, rotulo }))]} />
          </Rotulo>
        </div>
        <Rotulo texto="Etiquetas">
          <EntradaChips valores={form.tags} aoMudar={campo('tags')} sugestoes={tax?.tags.map((t) => t.nome)} cores={coresTags} placeholder="led, fotoperíodo…" />
        </Rotulo>
        <Rotulo texto="Coleções" dica="ex.: capítulo 2, relatório parcial">
          <EntradaChips valores={form.colecoes} aoMudar={campo('colecoes')} sugestoes={tax?.colecoes.map((c) => c.nome)} placeholder="Adicionar a uma coleção…" />
        </Rotulo>
        <div className="grid grid-cols-3 gap-3">
          <Rotulo texto="Tipo de estudo">
            <Campo {...texto('tipo_estudo')} list="lista-estudos" placeholder="experimental" />
            <datalist id="lista-estudos">{TIPOS_ESTUDO.map((t) => <option key={t} value={t} />)}</datalist>
          </Rotulo>
          <Rotulo texto="País"><Campo {...texto('pais')} placeholder="Brasil" /></Rotulo>
          <Rotulo texto="Idioma"><Campo {...texto('idioma')} placeholder="pt" /></Rotulo>
        </div>
      </Secao>

      <Secao titulo="Leitura">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Segmentado<Status> valor={form.status_leitura} aoMudar={campo('status_leitura')}
            opcoes={(Object.keys(STATUS) as Status[]).map((s) => ({ valor: s, rotulo: STATUS[s].rotulo }))} />
          <Estrelas valor={form.avaliacao} aoMudar={campo('avaliacao')} tamanho={17} />
          <label className="flex items-center gap-2 text-[0.9rem] text-suave">
            <Interruptor ligado={form.favorito} aoMudar={campo('favorito')} rotulo="Favorito" /> Favorito
          </label>
        </div>
        <Rotulo texto="Resumo">
          <AreaTexto {...texto('resumo')} rows={4} placeholder="Resumo / abstract" />
        </Rotulo>
      </Secao>
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">{titulo}</legend>
      {children}
    </fieldset>
  )
}
