// Painel: o que a biblioteca diz. Cada gráfico tem uma frase de "como ler"
// e o topo traz interpretações automáticas dos números.
import clsx from 'clsx'
import { BookOpen, CheckCircle2, Info, Lightbulb, TriangleAlert } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Botao, Cabecalho, Cartao, Chip, Esqueleto, Segmentado, Vazio } from '../../componentes/ui'
import { api } from '../../lib/api'
import { useConfiguracoes } from '../../lib/configuracoes'
import { COR_STATUS, dica, eixo, grade } from '../../lib/graficos'
import { STATUS } from '../../lib/formato'
import type { Contagem, Painel as DadosPainel, Status } from '../../lib/tipos'
import { PainelEspacos } from './PainelEspacos'

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0)

type Visao = 'biblioteca' | 'espacos'

export default function Painel() {
  const [visao, setVisao] = useState<Visao>(() => (localStorage.getItem('painel-visao') as Visao) || 'biblioteca')
  const mudar = (v: Visao) => { setVisao(v); localStorage.setItem('painel-visao', v) }
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Cabecalho titulo="Painel"
          subtitulo={visao === 'biblioteca' ? 'O que a sua biblioteca revela: volume, atualidade, foco e lacunas.' : 'Como estão os espaços de cultivo: metas, medições, uso da área e custos.'}
          acoes={<Segmentado<Visao> valor={visao} aoMudar={mudar} opcoes={[{ valor: 'biblioteca', rotulo: 'Biblioteca' }, { valor: 'espacos', rotulo: 'Espaços de cultivo' }]} />} />
        {visao === 'biblioteca' ? <PainelBiblioteca /> : <PainelEspacos />}
      </div>
    </div>
  )
}

function PainelBiblioteca() {
  const { data, isLoading } = useQuery({ queryKey: ['painel'], queryFn: () => api.get<DadosPainel>('/painel') })
  return (
    <>
        {isLoading || !data ? (
          <div className="grid grid-cols-3 gap-4">{[1, 2, 3, 4, 5, 6].map((i) => <Esqueleto key={i} className="h-40 !rounded-2xl" />)}</div>
        ) : data.total === 0 ? (
          <div className="cartao"><Vazio icone={<BookOpen size={24} />} titulo="Ainda não há dados" texto="O painel ganha vida quando você adicionar trabalhos à biblioteca (ou carregar os dados de exemplo em Configurações)."
            acao={<Link to="/biblioteca?novo=1"><Botao variante="primario">Adicionar referência</Botao></Link>} /></div>
        ) : <Conteudo d={data} />}
    </>
  )
}

/** "Recente a partir de [2020]": salvo nas Configurações, muda os textos e as cores do Painel. */
function AnoRecente({ ano, min, max }: { ano: number; min: number | null; max: number | null }) {
  const { salvar } = useConfiguracoes()
  const cliente = useQueryClient()
  const [v, setV] = useState(String(ano))
  const aplicar = () => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1500 || n > 2200 || n === ano) { setV(String(ano)); return }
    salvar({ ano_recente: n }, { onSettled: () => cliente.invalidateQueries({ queryKey: ['painel'] }) })
  }
  return (
    <label className="flex items-center gap-1.5 text-[0.78rem] text-fraco" title="A partir de que ano um trabalho conta como recente">
      Recente desde
      <input type="number" value={v} min={min ?? 1900} max={max ?? 2100} onChange={(e) => setV(e.target.value)} onBlur={aplicar}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="h-7 w-[70px] rounded-md border border-linha bg-superficie-2 px-2 text-[0.82rem] tabular-nums text-texto focus:border-destaque/50 focus:outline-none" />
    </label>
  )
}

function Conteudo({ d }: { d: DadosPainel }) {
  return (
    <div className="flex flex-col gap-4">
      {/* Números-chave */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Numero rotulo="Trabalhos" valor={d.total} />
        <Numero rotulo="Lidos" valor={`${pct(d.status.lido, d.total)}%`} detalhe={`${d.status.lido} de ${d.total}`} />
        <Numero rotulo="Com PDF" valor={`${pct(d.com_pdf, d.total)}%`} detalhe={`${d.com_pdf} ${d.com_pdf === 1 ? 'trabalho' : 'trabalhos'}`} />
        <Numero rotulo="Anotações" valor={d.anotacoes} />
        <Numero rotulo="Autores" valor={d.autores} detalhe={`${d.periodicos} periódicos`} />
        <Numero rotulo="Período" valor={d.ano_min ? `${d.ano_min}–${String(d.ano_max).slice(2)}` : '—'} detalhe="anos de publicação" />
      </div>

      {/* Interpretações */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {d.insights.map((i) => (
          <div key={i.titulo} className="cartao flex gap-3 p-4 anim-surgir">
            <span className={clsx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
              i.tom === 'bom' ? 'bg-verde/12 text-verde' : i.tom === 'alerta' ? 'bg-amarelo/12 text-amarelo' : 'bg-azul/12 text-azul')}>
              {i.tom === 'bom' ? <CheckCircle2 size={15} /> : i.tom === 'alerta' ? <TriangleAlert size={15} /> : <Info size={15} />}
            </span>
            <div>
              <p className="text-[0.9rem] font-semibold">{i.titulo}</p>
              <p className="mt-0.5 text-[0.85rem] leading-snug text-suave">{i.texto}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Cartao titulo="Publicações por ano" subtitulo={`Altura = nº de trabalhos publicados no ano. Em verde forte, os de ${d.ano_recente} em diante (contam como recentes).`}
          acao={<AnoRecente ano={d.ano_recente} min={d.ano_min} max={d.ano_max} />}>
          <div className="h-[220px]">
            <ResponsiveContainer>
              <BarChart data={d.por_ano} margin={{ top: 6, right: 4, left: -22, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid {...grade} />
                <XAxis dataKey="ano" {...eixo} interval="preserveStartEnd" minTickGap={18} />
                <YAxis allowDecimals={false} {...eixo} />
                <Tooltip {...dica} formatter={(v) => [`${v} trabalhos`, '']} labelFormatter={(l) => `Ano ${l}`} />
                <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {d.por_ano.map((a) => <Cell key={a.ano} fill={a.ano >= d.ano_recente ? '#4fb57f' : '#2f5a43'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Cartao>

        <Cartao titulo="Status de leitura" subtitulo="Quanto da biblioteca já foi lido, está em leitura ou aguarda na fila.">
          <BarraEmpilhada total={d.total} partes={(['lido', 'lendo', 'a ler'] as Status[]).map((s) => ({ rotulo: STATUS[s].rotulo, valor: d.status[s], cor: COR_STATUS[s] }))} />
          <div className="mt-6 grid grid-cols-3 gap-2 text-center">
            {(['lido', 'lendo', 'a ler'] as Status[]).map((s) => (
              <div key={s} className="rounded-xl bg-white/[0.03] py-2.5">
                <p className="text-[1.3rem] font-semibold tabular-nums">{d.status[s]}</p>
                <p className="flex items-center justify-center gap-1.5 text-[0.75rem] text-fraco"><span className="h-2 w-2 rounded-full" style={{ background: COR_STATUS[s] }} />{STATUS[s].rotulo}</p>
              </div>
            ))}
          </div>
        </Cartao>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Cartao titulo="Nichos" subtitulo="Temas com mais trabalhos concentram a sua evidência; barras curtas são temas pouco explorados.">
          <Ranking itens={d.por_nicho} total={d.total} comPonto />
        </Cartao>
        <Cartao titulo="Tipos de estudo" subtitulo="Equilíbrio entre experimentos, revisões e modelagens na base.">
          <Ranking itens={d.por_tipo_estudo} total={d.total} />
        </Cartao>
      </div>

      <MapaLacunas d={d} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Cartao titulo="Autores mais frequentes" subtitulo="Grupos de pesquisa que aparecem mais vezes.">
          <Ranking itens={d.top_autores} total={d.top_autores[0]?.total ?? 1} relativo />
        </Cartao>
        <Cartao titulo="Periódicos" subtitulo="Onde a sua literatura é publicada.">
          {d.top_periodicos.length ? <Ranking itens={d.top_periodicos} total={d.top_periodicos[0]?.total ?? 1} relativo /> : <p className="text-[0.85rem] text-fraco">Sem periódicos informados.</p>}
        </Cartao>
        <Cartao titulo="Países" subtitulo="Origem dos estudos (quando informada).">
          <Ranking itens={d.por_pais} total={d.total} />
        </Cartao>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Cartao titulo="Etiquetas" subtitulo="Tamanho proporcional ao uso. Clique para filtrar na biblioteca.">
          <div className="flex flex-wrap items-center gap-1.5">
            {d.top_tags.map((t) => {
              const max = d.top_tags[0].total
              return <Chip key={t.nome} texto={`#${t.nome} · ${t.total}`} cor={t.cor} className={clsx(t.total / max > 0.66 ? '!h-7 !text-[0.9rem]' : t.total / max > 0.33 ? '!h-6 !text-[0.82rem]' : '')} />
            })}
            {!d.top_tags.length && <p className="text-[0.85rem] text-fraco">Nenhuma etiqueta ainda.</p>}
          </div>
        </Cartao>
        <Cartao titulo="Ritmo de cadastro" subtitulo="Trabalhos adicionados por mês — mostra a constância da revisão.">
          <div className="h-[160px]">
            <ResponsiveContainer>
              <BarChart data={d.atividade.map((a) => ({ ...a, rotulo: new Date(`${a.mes}-15`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('. de ', '/').replace('.', '') }))} margin={{ top: 6, right: 4, left: -22, bottom: 0 }}>
                <CartesianGrid {...grade} />
                <XAxis dataKey="rotulo" {...eixo} />
                <YAxis allowDecimals={false} {...eixo} />
                <Tooltip {...dica} formatter={(v) => [`${v} trabalhos`, '']} />
                <Bar dataKey="total" fill="#4b8fdb" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Cartao>
      </div>
    </div>
  )
}

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: ReactNode; detalhe?: string }) {
  return (
    <div className="cartao px-4 py-3.5 anim-surgir">
      <p className="text-[0.78rem] text-fraco">{rotulo}</p>
      <p className="mt-1 text-[1.45rem] font-semibold tabular-nums tracking-tight">{valor}</p>
      {detalhe && <p className="text-[0.75rem] text-fraco">{detalhe}</p>}
    </div>
  )
}

function BarraEmpilhada({ partes, total }: { partes: { rotulo: string; valor: number; cor: string }[]; total: number }) {
  return (
    <div className="mt-2 flex h-4 w-full gap-[2px] overflow-hidden rounded-full">
      {partes.filter((p) => p.valor).map((p) => (
        <div key={p.rotulo} title={`${p.rotulo}: ${p.valor} (${pct(p.valor, total)}%)`} className="h-full transition-all hover:brightness-125" style={{ width: `${pct(p.valor, total)}%`, background: p.cor }} />
      ))}
    </div>
  )
}

/** Lista ranqueada com barra horizontal: rótulo sempre visível, sem depender de cor. */
function Ranking({ itens, total, comPonto, relativo }: { itens: Contagem[]; total: number; comPonto?: boolean; relativo?: boolean }) {
  return (
    <div className="flex flex-col gap-2.5">
      {itens.map((i) => {
        const largura = relativo ? (100 * i.total) / total : pct(i.total, total)
        return (
          <div key={i.nome} className="group" title={`${i.nome}: ${i.total}`}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-[0.85rem]">
              <span className="flex min-w-0 items-center gap-2">
                {comPonto && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: i.cor ?? '#6d7871' }} />}
                <span className="truncate first-letter:uppercase">{i.nome}</span>
              </span>
              <span className="shrink-0 tabular-nums text-fraco">{i.total}{!relativo && <span className="ml-1.5 text-[0.75rem]">{pct(i.total, total)}%</span>}</span>
            </div>
            <div className="h-[6px] w-full rounded-full bg-white/[0.05]">
              <div className="h-full rounded-full bg-[#4fb57f] transition-[width] duration-700 group-hover:brightness-125" style={{ width: `${Math.max(largura, 2)}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Matriz nicho × tipo de estudo: células vazias são lacunas de pesquisa. */
function MapaLacunas({ d }: { d: DadosPainel }) {
  const { nichos, tipos, celulas, lacunas } = d.mapa
  const valor = (n: string, t: string) => celulas.find((c) => c.nicho === n && c.tipo === t)?.total ?? 0
  const max = Math.max(1, ...celulas.map((c) => c.total))
  if (nichos.length < 2 || tipos.length < 2) return null
  return (
    <Cartao titulo={<span className="flex items-center gap-2"><Lightbulb size={16} className="text-amarelo" /> Mapa de lacunas</span>}
      subtitulo={`Cruzamento entre nichos e tipos de estudo. Quanto mais escuro o verde, mais trabalhos; células tracejadas (${lacunas.length}) são combinações sem nenhum estudo — oportunidades para buscar ou pesquisar.`}>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-[3px] text-[0.8rem]">
          <thead>
            <tr>
              <th />
              {tipos.map((t) => <th key={t} className="px-1 pb-1 text-center font-medium text-fraco first-letter:uppercase">{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {nichos.map((n) => (
              <tr key={n}>
                <th className="whitespace-nowrap pr-3 text-left font-normal text-suave">{n}</th>
                {tipos.map((t) => {
                  const v = valor(n, t)
                  return (
                    <td key={t} title={`${n} × ${t}: ${v} ${v === 1 ? 'trabalho' : 'trabalhos'}`}
                      className={clsx('h-9 min-w-[64px] rounded-lg text-center tabular-nums', v ? 'font-medium' : 'border border-dashed border-linha-forte text-fraco')}
                      style={v ? { background: `color-mix(in srgb, #4fb57f ${18 + (62 * v) / max}%, transparent)`, color: v / max > 0.5 ? '#0f1a13' : 'var(--texto)' } : undefined}>
                      {v || '·'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Cartao>
  )
}
