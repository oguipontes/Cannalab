// Obras e autores do mesmo tema: OpenAlex, Semantic Scholar, SciELO e a sua biblioteca.
// Serve para um trabalho (aba "Relacionados") e para um tema livre (Descobrir).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { AlertTriangle, BookMarked, Check, ExternalLink, FileDown, Loader2, Plus, RefreshCw, Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { Botao, BotaoIcone, Esqueleto, Segmentado } from '../../componentes/ui'
import { ErroApi, api } from '../../lib/api'
import { useInvalidar } from '../../lib/consultas'
import { numero } from '../../lib/formato'
import { FONTES, type Fonte, type Recomendacao, type Recomendacoes, paraObra } from '../../lib/ia'
import type { Obra } from '../../lib/tipos'

const ROTULO: Record<Fonte, string> = { openalex: 'OpenAlex', semantic: 'Semantic Scholar', scielo: 'SciELO', biblioteca: 'Biblioteca' }

export function Relacionados({ obraId, texto, compacto }: { obraId?: number; texto?: string; compacto?: boolean }) {
  const [fontes, setFontes] = useState<Fonte[]>(FONTES.map((f) => f.id))
  const [vista, setVista] = useState<'obras' | 'autores'>('obras')
  const chave = ['recomendacoes', obraId ?? texto, fontes.join(',')]
  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: chave,
    queryFn: () => obraId != null
      ? api.get<Recomendacoes>(`/obras/${obraId}/recomendacoes`, { fontes: fontes.join(',') })
      : api.get<Recomendacoes>('/recomendacoes', { texto, fontes: fontes.join(',') }),
    enabled: fontes.length > 0 && (obraId != null || (texto ?? '').trim().length >= 3),
    staleTime: 10 * 60_000,
  })
  const alternar = (f: Fonte) => setFontes((atual) => (atual.includes(f) ? atual.filter((x) => x !== f) : [...atual, f]))

  return (
    <div className={compacto ? 'pt-4' : ''}>
      <div className="flex flex-wrap items-center gap-1.5">
        {FONTES.map((f) => (
          <button key={f.id} type="button" title={f.dica} onClick={() => alternar(f.id)}
            className={clsx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.76rem] transition-colors',
              fontes.includes(f.id) ? 'border-destaque/50 bg-destaque/12 text-texto' : 'border-linha text-fraco hover:text-suave')}>
            {fontes.includes(f.id) && <Check size={11} />}{f.rotulo}
            {data?.contagem[f.id] != null && fontes.includes(f.id) && <span className="text-fraco">{data.contagem[f.id]}</span>}
          </button>
        ))}
        <div className="flex-1" />
        <BotaoIcone titulo="Buscar de novo" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} />
        </BotaoIcone>
      </div>

      {data?.termos && <p className="mt-2 text-[0.74rem] text-fraco">Termos usados: {data.termos}</p>}
      {data && Object.entries(data.erros).map(([f, msg]) => (
        <p key={f} className="mt-2 flex items-start gap-1.5 text-[0.78rem] text-amarelo">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />{ROTULO[f as Fonte]}: {msg}
        </p>
      ))}
      {isError && <p className="mt-3 text-[0.85rem] text-vermelho">{(error as Error).message}</p>}

      {!data && isFetching && (
        <div className="mt-4 flex flex-col gap-3">
          <p className="flex items-center gap-2 text-[0.82rem] text-fraco"><Loader2 size={13} className="animate-spin" /> Consultando as bases…</p>
          {[0, 1, 2].map((i) => <Esqueleto key={i} className="h-16 w-full" />)}
        </div>
      )}

      {data && (
        <>
          <div className="mt-3">
            <Segmentado pequeno valor={vista} aoMudar={setVista} opcoes={[
              { valor: 'obras', rotulo: <><BookMarked size={12} /> Trabalhos ({data.obras.length})</> },
              { valor: 'autores', rotulo: <><Users size={12} /> Autores ({data.autores.length})</> },
            ]} />
          </div>
          {vista === 'obras' ? (
            <div className={clsx('mt-3 flex flex-col gap-2', isFetching && 'opacity-60')}>
              {data.obras.length === 0 && <p className="py-6 text-center text-[0.85rem] text-fraco">Nada encontrado com essas fontes.</p>}
              {data.obras.map((r) => <CartaoRec key={`${r.doi ?? r.titulo}`} rec={r} chave={chave} />)}
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {data.autores.length === 0 && (
                <p className="py-6 text-center text-[0.85rem] text-fraco">Nenhum autor aparece em mais de um trabalho recomendado.</p>
              )}
              {data.autores.map((a) => (
                <div key={a.nome} className="rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.9rem] font-medium">{a.nome}</p>
                      {a.instituicao && <p className="text-[0.76rem] text-fraco">{a.instituicao}</p>}
                    </div>
                    <span className="shrink-0 text-[0.76rem] text-suave">{a.trabalhos} trabalhos · {numero(a.citacoes)} cit.</span>
                    {a.id?.startsWith('https://openalex.org/') && (
                      <a href={a.id} target="_blank" rel="noreferrer" title="Ver no OpenAlex" className="text-fraco hover:text-texto"><ExternalLink size={13} /></a>
                    )}
                  </div>
                  <ul className="mt-1.5 list-disc pl-4 text-[0.78rem] text-suave">
                    {a.exemplos.map((e) => <li key={e} className="line-clamp-1">{e}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function CartaoRec({ rec, chave }: { rec: Recomendacao; chave: unknown[] }) {
  const [aberto, setAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()
  const autores = rec.autores.map((a) => a.nome)
  const link = rec.doi ? `https://doi.org/${rec.doi}` : rec.url

  const marcar = (id: number) => cliente.setQueryData<Recomendacoes>(chave, (d) => d && {
    ...d, obras: d.obras.map((o) => (o === rec || (o.doi && o.doi === rec.doi) || o.titulo === rec.titulo ? { ...o, obra_id: id } : o)),
  })

  async function adicionar() {
    setSalvando(true)
    try {
      const obra = await api.post<Obra>('/obras', paraObra(rec))
      marcar(obra.id)
      invalidar.biblioteca()
      avisar('Adicionado à biblioteca como “A ler”', 'sucesso', { rotulo: 'Abrir', fazer: () => navegar(`/biblioteca/${obra.id}`) })
    } catch (e) {
      if (e instanceof ErroApi && e.status === 409) marcar((e.detalhe as { obra_id: number }).obra_id)
      else erro(e)
    } finally { setSalvando(false) }
  }

  return (
    <article className="rounded-xl bg-white/[0.03] px-3 py-2.5">
      <button type="button" className="w-full text-left" onClick={() => setAberto(!aberto)}>
        <p className="text-[0.88rem] font-medium leading-snug">{rec.titulo}</p>
        <p className="mt-0.5 line-clamp-1 text-[0.76rem] text-suave">
          {autores.slice(0, 3).join(', ')}{autores.length > 3 ? ' et al.' : ''}
        </p>
        <p className="mt-0.5 text-[0.74rem] text-fraco">
          {[rec.ano, rec.periodico, rec.citacoes != null && `${numero(rec.citacoes)} citações`].filter(Boolean).join(' · ')}
        </p>
      </button>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {rec.motivos.slice(0, 2).map((m) => <span key={m} className="rounded-full bg-destaque/10 px-2 py-px text-[0.7rem] text-destaque">{m}</span>)}
        {rec.fontes.map((f) => <span key={f} className="rounded-full bg-white/[0.06] px-2 py-px text-[0.7rem] text-fraco">{ROTULO[f]}</span>)}
        {rec.acesso_aberto && <span className="rounded-full bg-verde/12 px-2 py-px text-[0.7rem] text-verde">acesso aberto</span>}
      </div>
      {aberto && rec.resumo && <p className="mt-2 text-[0.8rem] leading-relaxed text-suave">{rec.resumo}</p>}
      <div className="mt-2 flex items-center gap-1.5">
        {rec.obra_id != null ? (
          <Botao pequeno icone={<Check size={13} />} onClick={() => navegar(`/biblioteca/${rec.obra_id}`)}>Na biblioteca</Botao>
        ) : (
          <Botao pequeno variante="primario" icone={salvando ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            disabled={salvando} onClick={adicionar}>Adicionar</Botao>
        )}
        {link && <a href={link} target="_blank" rel="noreferrer"><Botao pequeno variante="fantasma" icone={<ExternalLink size={12} />}>Abrir</Botao></a>}
        {rec.pdf && <a href={rec.pdf} target="_blank" rel="noreferrer"><Botao pequeno variante="fantasma" icone={<FileDown size={12} />}>PDF</Botao></a>}
      </div>
    </article>
  )
}
