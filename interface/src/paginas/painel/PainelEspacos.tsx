// Painel › Espaços: compara os espaços da Simulação e detalha um deles
// (metas, evolução das medições, uso da área e energia), com leituras automáticas.
import clsx from 'clsx'
import { Box, CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Anel, Botao, Cartao, Esqueleto, Seletor, Vazio } from '../../componentes/ui'
import { api } from '../../lib/api'
import { reais } from '../../lib/formato'
import { CORES_GRAFICO, dica, eixo, grade } from '../../lib/graficos'
import { type Analise, type ComparacaoEspaco, type Medicao, fmt, textoFaixa, useAnalise, useMedicoes, useSerie } from '../../lib/simulacao'
import { ConexoesEspaco } from '../../componentes/ConexoesEspaco'

export function PainelEspacos() {
  const { data } = useQuery({ queryKey: ['simulacao', 'painel'], queryFn: () => api.get<{ espacos: ComparacaoEspaco[] }>('/simulacao/painel') })
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const espacos = data?.espacos ?? []
  const id = espacos.some((e) => e.id === escolhido) ? escolhido : espacos[0]?.id ?? null
  const { data: analise } = useAnalise(id)
  const { data: medicoes } = useMedicoes(id)

  if (!data) return <div className="grid grid-cols-3 gap-4">{[1, 2, 3].map((i) => <Esqueleto key={i} className="h-40 !rounded-2xl" />)}</div>
  if (!espacos.length) {
    return (
      <div className="cartao">
        <Vazio icone={<Box size={24} />} titulo="Nenhum espaço para analisar" texto="Monte um espaço na Simulação para ver aqui as metas atingidas, a evolução das medições e os custos."
          acao={<Link to="/simulacao"><Botao variante="primario">Abrir a Simulação</Botao></Link>} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {espacos.length > 1 && <Comparacao espacos={espacos} aoEscolher={setEscolhido} escolhido={id} />}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[1.1rem] font-semibold tracking-tight">Relatório do espaço</h2>
        {espacos.length > 1 && <Seletor valor={String(id)} aoMudar={(v) => setEscolhido(Number(v))} opcoes={espacos.map((e) => ({ valor: String(e.id), rotulo: e.nome }))} className="!h-8 max-w-[280px]" />}
        <Link to={`/simulacao?espaco=${id}`} className="ml-auto"><Botao pequeno>Abrir na Simulação</Botao></Link>
      </div>
      {analise && analise.espaco.id === id ? <Detalhe a={analise} medicoes={medicoes ?? []} /> : <Esqueleto className="h-60 !rounded-2xl" />}
    </div>
  )
}

function Comparacao({ espacos, escolhido, aoEscolher }: { espacos: ComparacaoEspaco[]; escolhido: number | null; aoEscolher: (id: number) => void }) {
  const graficos: { titulo: string; subtitulo: string; chave: keyof ComparacaoEspaco; formato: (v: number) => string }[] = [
    { titulo: 'Custo por grama', subtitulo: 'Custo do ciclo ÷ produção estimada. Menor é melhor.', chave: 'custo_grama', formato: (v) => reais(v, true) },
    { titulo: 'Produção estimada', subtitulo: 'Flores secas por ciclo, em gramas.', chave: 'producao_total', formato: (v) => `${fmt(v, 0)} g` },
    { titulo: 'Custo mensal', subtitulo: 'Energia, água, insumos, manutenção e depreciação.', chave: 'mensal', formato: (v) => reais(v) },
  ]
  return (
    <>
      <Cartao titulo="Comparação entre espaços" subtitulo="Clique numa linha para ver o relatório completo do espaço." semPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-[0.86rem]">
            <thead>
              <tr className="text-left text-[0.74rem] text-fraco">
                {['Espaço', 'Fase', 'Área', 'Plantas', 'Metas', 'Investimento', 'R$/m²', 'Mensal', 'kWh/mês', 'Produção', 'R$/g', 'Atenção'].map((c, i) => (
                  <th key={c} className={clsx('py-2 font-medium', i === 0 ? 'px-[18px]' : 'px-2', i > 1 && 'text-right', i === 11 && 'pr-[18px]')}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {espacos.map((e) => (
                <tr key={e.id} onClick={() => aoEscolher(e.id)} className={clsx('cursor-pointer border-t border-linha tabular-nums hover:bg-white/[0.02]', e.id === escolhido && 'bg-destaque/[0.05]')}>
                  <td className="px-[18px] py-2 font-medium">{e.nome}</td>
                  <td className="px-2 py-2 text-suave">{e.fase}</td>
                  <td className="px-2 py-2 text-right">{fmt(e.area, 1)} m²</td>
                  <td className="px-2 py-2 text-right">{e.plantas}</td>
                  <td className="px-2 py-2 text-right">{e.metas_ok}/{e.metas_total}</td>
                  <td className="px-2 py-2 text-right">{reais(e.investimento)}</td>
                  <td className="px-2 py-2 text-right text-suave">{reais(e.investimento_m2)}</td>
                  <td className="px-2 py-2 text-right">{reais(e.mensal)}</td>
                  <td className="px-2 py-2 text-right text-suave">{fmt(e.kwh_mes, 0)}</td>
                  <td className="px-2 py-2 text-right">{e.producao_total ? `${fmt(e.producao_total, 0)} g` : '—'}</td>
                  <td className="px-2 py-2 text-right">{e.custo_grama ? reais(e.custo_grama, true) : '—'}</td>
                  <td className="px-2 py-2 pr-[18px] text-right">{e.avisos_criticos ? <span className="text-vermelho">{e.avisos_criticos} grave{e.avisos_criticos > 1 && 's'}</span> : <span className="text-fraco">{e.avisos}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Cartao>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {graficos.map((g) => {
          const dados = espacos.filter((e) => e[g.chave] != null).map((e) => ({ nome: e.nome, valor: Number(e[g.chave]), id: e.id }))
          return (
            <Cartao key={g.titulo} titulo={g.titulo} subtitulo={g.subtitulo}>
              {dados.length ? (
                <div style={{ height: Math.max(90, dados.length * 34) }}>
                  <ResponsiveContainer>
                    <BarChart data={dados} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }} barCategoryGap={6}>
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="nome" {...eixo} width={110} tickFormatter={(n: string) => (n.length > 15 ? `${n.slice(0, 14)}…` : n)} />
                      <Tooltip {...dica} formatter={(v) => [g.formato(Number(v)), g.titulo]} />
                      <Bar dataKey="valor" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
                        {dados.map((d) => <Cell key={d.id} fill={d.id === escolhido ? '#4fb57f' : '#3d5a48'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="text-[0.85rem] text-fraco">Sem dados suficientes.</p>}
            </Cartao>
          )
        })}
      </div>
    </>
  )
}

/** Frases automáticas sobre o espaço (o mesmo estilo das interpretações da biblioteca). */
function leituras(a: Analise, medicoes: Medicao[]): { tom: 'bom' | 'alerta' | 'info'; titulo: string; texto: string }[] {
  const r = a.resumo, c = a.custos
  const lista: { tom: 'bom' | 'alerta' | 'info'; titulo: string; texto: string }[] = []
  const fora = a.metricas.filter((m) => m.status === 'abaixo' || m.status === 'acima')
  if (r.metas_total) {
    lista.push(fora.length
      ? { tom: 'alerta', titulo: `${fora.length} ${fora.length === 1 ? 'métrica fora' : 'métricas fora'} da meta`, texto: fora.slice(0, 4).map((m) => `${m.rotulo} (${m.status === 'acima' ? 'acima' : 'abaixo'})`).join(', ') + '.' }
      : { tom: 'bom', titulo: 'Todas as métricas na meta', texto: `As ${r.metas_total} métricas com meta estão dentro da faixa da fase de ${a.fase.rotulo.toLowerCase()}.` })
  }
  const maior = Object.entries(c.mensal).filter(([k]) => k !== 'total').sort((x, y) => y[1] - x[1])[0]
  if (maior && c.mensal.total) {
    const nomes: Record<string, string> = { energia: 'Energia', agua: 'Água', insumos: 'Insumos', manutencao: 'Manutenção', depreciacao: 'Depreciação' }
    lista.push({ tom: 'info', titulo: `${nomes[maior[0]]} é o maior gasto`, texto: `${Math.round((100 * maior[1]) / c.mensal.total)}% do custo mensal de ${reais(c.mensal.total)}.` })
  }
  // medições fora da meta (com a meta atual da fase)
  const porMetrica = new Map<string, Medicao[]>()
  for (const m of medicoes) porMetrica.set(m.metrica, [...(porMetrica.get(m.metrica) ?? []), m])
  for (const [k, ms] of porMetrica) {
    const def = a.metricas.find((m) => m.chave === k)
    if (!def?.meta || ms.length < 3) continue
    const ruins = ms.filter((m) => (def.meta!.minimo != null && m.valor < def.meta!.minimo) || (def.meta!.maximo != null && m.valor > def.meta!.maximo)).length
    if (ruins / ms.length >= 0.25) lista.push({ tom: 'alerta', titulo: `${def.rotulo}: ${ruins} de ${ms.length} leituras fora da meta`, texto: `A meta da fase é ${textoFaixa(def.meta, def.casas)} ${def.unidade}.` })
    else lista.push({ tom: 'bom', titulo: `${def.rotulo} estável`, texto: `${ms.length - ruins} de ${ms.length} leituras dentro da meta.` })
  }
  if (r.plantas && c.custo_grama) lista.push({ tom: 'info', titulo: `${reais(c.custo_grama, true)} por grama estimada`, texto: `Ciclo de ${fmt(c.meses_ciclo, 1)} meses custando ${reais(c.custo_ciclo)} para ${r.plantas} plantas.` })
  return lista.slice(0, 6)
}

function Detalhe({ a, medicoes }: { a: Analise; medicoes: Medicao[] }) {
  const r = a.resumo, c = a.custos
  const comMedicao = useMemo(() => a.metricas.filter((m) => medicoes.some((x) => x.metrica === m.chave)), [a, medicoes])
  const [metrica, setMetrica] = useState<string | null>(null)
  const atual = comMedicao.find((m) => m.chave === metrica) ?? comMedicao[0]
  const { data: pontos } = useSerie(a.espaco.id, atual?.chave)
  const serie = (pontos ?? []).map((x) => ({ t: new Date(x.data).getTime(), valor: x.valor }))
  const porGrupo = Object.entries(a.grupos).map(([g, rotulo]) => {
    const ms = a.metricas.filter((m) => m.grupo === g)
    return { rotulo, ok: ms.filter((m) => m.status === 'ok').length, fora: ms.filter((m) => m.status === 'abaixo' || m.status === 'acima').length, sem: ms.filter((m) => m.status === 'sem_dado' || m.status === 'sem_meta').length }
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {leituras(a, medicoes).map((i) => (
          <div key={i.titulo} className="cartao flex gap-3 p-4 anim-surgir">
            <span className={clsx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', i.tom === 'bom' ? 'bg-verde/12 text-verde' : i.tom === 'alerta' ? 'bg-amarelo/12 text-amarelo' : 'bg-azul/12 text-azul')}>
              {i.tom === 'bom' ? <CheckCircle2 size={15} /> : i.tom === 'alerta' ? <TriangleAlert size={15} /> : <Info size={15} />}
            </span>
            <div><p className="text-[0.9rem] font-semibold">{i.titulo}</p><p className="mt-0.5 text-[0.85rem] leading-snug text-suave">{i.texto}</p></div>
          </div>
        ))}
      </div>

      <ConexoesEspaco espacoId={a.espaco.id} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.6fr]">
        <Cartao titulo="Metas da fase" subtitulo={`${a.fase.rotulo}: verde = na meta, laranja = fora, cinza = sem dado ou sem meta.`}>
          <div className="flex items-center gap-5">
            <Anel valor={r.metas_total ? (100 * r.metas_ok) / r.metas_total : 0} tamanho={92} espessura={9}>
              <div className="text-center"><p className="text-[1.2rem] font-semibold tabular-nums">{r.metas_ok}/{r.metas_total}</p><p className="text-[0.68rem] text-fraco">na meta</p></div>
            </Anel>
            <div className="flex flex-1 flex-col gap-2">
              {porGrupo.map((g) => {
                const total = g.ok + g.fora + g.sem || 1
                return (
                  <div key={g.rotulo} title={`${g.ok} na meta, ${g.fora} fora, ${g.sem} sem dado`}>
                    <div className="mb-1 flex justify-between text-[0.8rem]"><span>{g.rotulo}</span><span className="tabular-nums text-fraco">{g.ok}/{g.ok + g.fora}</span></div>
                    <div className="flex h-[6px] gap-[2px] overflow-hidden rounded-full">
                      {g.ok > 0 && <div style={{ width: `${(100 * g.ok) / total}%` }} className="bg-[#4fb57f]" />}
                      {g.fora > 0 && <div style={{ width: `${(100 * g.fora) / total}%` }} className="bg-[#d6803f]" />}
                      {g.sem > 0 && <div style={{ width: `${(100 * g.sem) / total}%` }} className="bg-white/10" />}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </Cartao>

        <Cartao titulo="Evolução das medições" subtitulo={atual ? `Faixa verde = meta da fase (${textoFaixa(atual.meta, atual.casas)} ${atual.unidade}).` : 'Registre medições na aba Análise da Simulação.'}
          acao={comMedicao.length > 1 ? <Seletor valor={atual?.chave ?? ''} aoMudar={setMetrica} opcoes={comMedicao.map((m) => ({ valor: m.chave, rotulo: m.rotulo }))} className="!h-7 w-44 text-[0.8rem]" /> : undefined}>
          {atual && serie.length ? (
            <div className="h-[190px]">
              <ResponsiveContainer>
                <LineChart data={serie} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid {...grade} />
                  {atual.meta && (atual.meta.minimo != null || atual.meta.maximo != null) && <ReferenceArea y1={atual.meta.minimo ?? undefined} y2={atual.meta.maximo ?? undefined} fill="#4fb57f" fillOpacity={0.12} stroke="none" ifOverflow="extendDomain" />}
                  <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} {...eixo} minTickGap={30} tickFormatter={(t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} />
                  <YAxis {...eixo} domain={['auto', 'auto']} width={48} tickFormatter={(v) => fmt(v, atual.casas)} />
                  <Tooltip {...dica} labelFormatter={(t) => new Date(Number(t)).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} formatter={(v) => [`${fmt(Number(v), atual.casas)} ${atual.unidade}`, atual.rotulo]} />
                  <Line dataKey="valor" stroke="#4b8fdb" strokeWidth={2} dot={serie.length < 40 ? { r: 2.5, strokeWidth: 0, fill: '#4b8fdb' } : false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="py-10 text-center text-[0.85rem] text-fraco">Nenhuma medição registrada ainda.</p>}
        </Cartao>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Cartao titulo="Uso da área" subtitulo="Quanto do espaço vira cultivo.">
          <div className="grid grid-cols-2 gap-2">
            <Bloco rotulo="Área de cultivo" valor={`${fmt((100 * r.area_cultivo) / r.area, 0)}%`} detalhe={`${fmt(r.area_cultivo, 2)} de ${fmt(r.area, 1)} m²`} />
            <Bloco rotulo="Ocupação do piso" valor={`${fmt(r.ocupacao, 0)}%`} detalhe={`${r.objetos} objetos`} />
            <Bloco rotulo="Plantas por m²" valor={r.plantas ? fmt(r.plantas / r.area_cultivo, 1) : '—'} detalhe={`${r.plantas} plantas`} />
            <Bloco rotulo="Luz por m²" valor={`${fmt(r.luz_w_m2, 0)} W`} detalhe={`${fmt(r.potencia_luz_w, 0)} W instalados`} />
          </div>
        </Cartao>
        <Cartao titulo="Produção estimada" subtitulo="Pela luz na floração e pelo volume dos vasos.">
          <div className="grid grid-cols-2 gap-2">
            {['producao_total', 'producao_m2', 'producao_w', 'dli'].map((k) => {
              const m = a.metricas.find((x) => x.chave === k)!
              return <Bloco key={k} rotulo={m.rotulo} valor={`${fmt(m.valor, m.casas)} ${m.unidade}`} detalhe={m.meta ? `meta ${textoFaixa(m.meta, m.casas)}` : undefined} />
            })}
          </div>
        </Cartao>
        <Cartao titulo="Energia por grupo" subtitulo={`${fmt(c.kwh_mes, 0)} kWh/mês · ${reais(c.mensal.energia)}`}>
          {c.energia_por_grupo.length ? (
            <div style={{ height: Math.max(100, c.energia_por_grupo.length * 30) }}>
              <ResponsiveContainer>
                <BarChart data={c.energia_por_grupo} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="rotulo" {...eixo} width={100} />
                  <Tooltip {...dica} formatter={(v) => [`${fmt(Number(v), 0)} kWh/mês`, '']} />
                  <Bar dataKey="kwh_mes" radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
                    {c.energia_por_grupo.map((g, i) => <Cell key={g.grupo} fill={CORES_GRAFICO[i % CORES_GRAFICO.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-[0.85rem] text-fraco">Nenhum equipamento elétrico.</p>}
        </Cartao>
      </div>
    </div>
  )
}

function Bloco({ rotulo, valor, detalhe }: { rotulo: string; valor: ReactNode; detalhe?: string }) {
  return (
    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5">
      <p className="truncate text-[0.74rem] text-fraco">{rotulo}</p>
      <p className="text-[1.05rem] font-semibold tabular-nums">{valor}</p>
      {detalhe && <p className="truncate text-[0.72rem] text-fraco">{detalhe}</p>}
    </div>
  )
}
