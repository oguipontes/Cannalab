// Análise do espaço: cada métrica com o valor atual (medido ou estimado), a meta
// da fase e onde o valor está em relação a ela; avisos do que falta; medições.
import clsx from 'clsx'
import { AlertOctagon, CheckCircle2, ClipboardPlus, Info, Plus, RotateCcw, Target, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAvisos } from '../../componentes/avisos'
import { Botao, BotaoIcone, Campo, Cartao, Modal, Rotulo, Segmentado } from '../../componentes/ui'
import { api } from '../../lib/api'
import { dica, eixo, grade } from '../../lib/graficos'
import {
  type Analise, type Aviso, type Catalogo, type Espaco, type Faixa, type Fase, type Medicao, type Metrica,
  COR_STATUS_METRICA, ROTULO_ORIGEM, TEXTO_STATUS, fmt, textoFaixa, useInvalidarSimulacao, useMedicoesMetrica, useSerie,
} from '../../lib/simulacao'
import { ConexoesEspaco } from '../../componentes/ConexoesEspaco'
import { CampoNumero } from './Propriedades'
import { useMoverParaLixeira } from '../../lib/lixeira'

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const agoraLocal = () => {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

export function AnaliseEspaco({ analise, cat, espaco, aoSugestao }: { analise: Analise; cat: Catalogo; espaco: Espaco; aoSugestao: (tipo: string) => void }) {
  const [detalhe, setDetalhe] = useState<Metrica | null>(null)
  const [registrando, setRegistrando] = useState<string[] | null>(null)
  const [metas, setMetas] = useState(false)
  const r = analise.resumo

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[1.2rem] font-semibold tracking-tight">Ambiente na fase de {analise.fase.rotulo.toLowerCase()}</h2>
          <p className="mt-0.5 text-[0.87rem] text-suave">
            {r.metas_ok} de {r.metas_total} métricas dentro da meta. Valores com <span className="text-texto">medição</span> usam a leitura mais recente; os demais são estimados pelos objetos da planta.
          </p>
        </div>
        <div className="flex gap-2">
          <Botao icone={<Target size={15} />} onClick={() => setMetas(true)}>Metas</Botao>
          <Botao variante="primario" icone={<ClipboardPlus size={15} />} onClick={() => setRegistrando([])}>Registrar medição</Botao>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Numero rotulo="Área" valor={`${fmt(r.area, 1)} m²`} detalhe={`${fmt(r.volume, 1)} m³ de ar`} />
        <Numero rotulo="Área de cultivo" valor={`${fmt(r.area_cultivo, 2)} m²`} detalhe="estufas e bancadas" />
        <Numero rotulo="Plantas" valor={r.plantas} detalhe={r.plantas ? `${fmt(r.plantas / r.area_cultivo, 1)} por m² de cultivo` : 'nenhum vaso'} />
        <Numero rotulo="Ocupação do piso" valor={`${fmt(r.ocupacao, 0)}%`} detalhe={`${r.objetos} objetos`} />
        <Numero rotulo="Luz instalada" valor={`${fmt(r.potencia_luz_w, 0)} W`} detalhe={`${fmt(r.luz_w_m2, 0)} W/m² de cultivo`} />
        <Numero rotulo="Luzes apagadas" valor={`${fmt(r.temperatura_escuro, 1)} °C`} detalhe={`com ${fmt(r.fotoperiodo, 0)} h de luz por dia`} />
      </div>

      {analise.avisos.length > 0 && <Avisos avisos={analise.avisos} cat={cat} aoSugestao={aoSugestao} />}

      <ConexoesEspaco espacoId={espaco.id} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Object.entries(analise.grupos).map(([g, rotulo]) => (
          <Cartao key={g} titulo={rotulo} semPadding>
            <div className="flex flex-col pb-2">
              {analise.metricas.filter((m) => m.grupo === g).map((m) => <LinhaMetrica key={m.chave} m={m} aoAbrir={() => setDetalhe(m)} />)}
            </div>
          </Cartao>
        ))}
      </div>
      <p className="text-[0.78rem] leading-relaxed text-fraco">
        As estimativas vêm de um modelo simplificado (equilíbrio de calor, umidade e CO₂ com as luzes acesas), que usa as medidas do espaço, os objetos e o ar externo
        (ajustável em ⚙ ao lado do nome). Servem para comparar montagens e achar o que falta; registre medições para acompanhar o cultivo real.
      </p>

      <DetalheMetrica metrica={detalhe} espacoId={espaco.id} aoFechar={() => setDetalhe(null)} aoRegistrar={(k) => { setDetalhe(null); setRegistrando([k]) }} />
      <RegistrarMedicoes espacoId={espaco.id} metricas={analise.metricas} destaque={registrando} aoFechar={() => setRegistrando(null)} />
      <EditarMetas aberto={metas} aoFechar={() => setMetas(false)} espaco={espaco} cat={cat} />
    </div>
  )
}

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: React.ReactNode; detalhe?: string }) {
  return (
    <div className="cartao px-4 py-3 anim-surgir">
      <p className="text-[0.76rem] text-fraco">{rotulo}</p>
      <p className="mt-0.5 text-[1.3rem] font-semibold tabular-nums tracking-tight">{valor}</p>
      {detalhe && <p className="truncate text-[0.73rem] text-fraco">{detalhe}</p>}
    </div>
  )
}

const ICONE_NIVEL = { critico: AlertOctagon, alerta: TriangleAlert, info: Info }
const COR_NIVEL = { critico: 'text-vermelho bg-vermelho/12', alerta: 'text-amarelo bg-amarelo/12', info: 'text-azul bg-azul/12' }

export function Avisos({ avisos, cat, aoSugestao, titulo = 'Pontos de atenção e itens faltando' }: { avisos: Aviso[]; cat: Catalogo; aoSugestao?: (tipo: string) => void; titulo?: string }) {
  const [todos, setTodos] = useState(false)
  const visiveis = todos ? avisos : avisos.slice(0, 6)
  return (
    <Cartao titulo={titulo} subtitulo="Do mais grave ao mais leve. O botão + coloca o item sugerido na planta."
      acao={avisos.length > 6 ? <Botao pequeno variante="fantasma" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver todos (${avisos.length})`}</Botao> : undefined}>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {visiveis.map((a) => {
          const Icone = ICONE_NIVEL[a.nivel]
          return (
            <div key={a.titulo} className="flex items-start gap-2.5 rounded-xl bg-white/[0.025] p-2.5">
              <span className={clsx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg', COR_NIVEL[a.nivel])}><Icone size={13} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.87rem] font-medium">{a.titulo}</p>
                <p className="text-[0.8rem] leading-snug text-suave">{a.texto}</p>
              </div>
              {a.sugestao && aoSugestao && cat.tipos[a.sugestao] && (
                <BotaoIcone titulo={`Adicionar ${cat.tipos[a.sugestao].nome} à planta`} onClick={() => aoSugestao(a.sugestao!)}><Plus size={15} /></BotaoIcone>
              )}
            </div>
          )
        })}
      </div>
    </Cartao>
  )
}

/** Barra com a faixa da meta (verde) e a posição do valor. */
function Medidor({ valor, meta, estimado }: { valor: number | null; meta: Faixa | null; estimado?: number | null }) {
  if (valor == null && estimado == null) return <div className="h-1.5 w-full rounded-full bg-white/[0.05]" />
  const pontos = [valor, estimado, meta?.minimo, meta?.maximo].filter((v): v is number => v != null)
  let min = Math.min(...pontos), max = Math.max(...pontos)
  const folga = (max - min || Math.abs(max) || 1) * 0.35
  min -= folga; max += folga
  if (min < 0 && Math.min(...pontos) >= 0) min = 0
  const pos = (v: number) => `${((v - min) / (max - min)) * 100}%`
  const temMeta = meta && (meta.minimo != null || meta.maximo != null)
  return (
    <div className="relative h-1.5 w-full rounded-full bg-white/[0.06]">
      {temMeta && <div className="absolute inset-y-0 rounded-full bg-verde/35" style={{ left: pos(meta!.minimo ?? min), right: `calc(100% - ${pos(meta!.maximo ?? max)})` }} />}
      {estimado != null && valor !== estimado && <span title={`Estimado: ${fmt(estimado, 2)}`} className="absolute top-1/2 h-2.5 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded bg-suave/60" style={{ left: pos(estimado) }} />}
      {valor != null && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-superficie" style={{ left: pos(valor), background: COR_STATUS_METRICA[temMeta ? (valor < (meta!.minimo ?? -Infinity) ? 'abaixo' : valor > (meta!.maximo ?? Infinity) ? 'acima' : 'ok') : 'sem_meta'] }} />}
    </div>
  )
}

function LinhaMetrica({ m, aoAbrir }: { m: Metrica; aoAbrir: () => void }) {
  return (
    <button type="button" onClick={aoAbrir} title={m.explicacao}
      className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_110px] items-center gap-4 border-t border-linha px-[18px] py-2.5 text-left first:border-t-0 hover:bg-white/[0.02]">
      <div className="min-w-0">
        <p className="truncate text-[0.88rem]">{m.rotulo}</p>
        <p className="truncate text-[0.74rem] text-fraco">
          {m.origem === 'medicao' && m.origem_medicao && m.origem_medicao !== 'manual' && <SeloOrigem origem={m.origem_medicao} />}
          {m.origem === 'medicao' ? `medido ${dataHora(m.medido_em!)}${m.estimado != null ? ` · estimado ${fmt(m.estimado, m.casas)}` : ''}`
            : m.origem === 'estimativa' ? 'estimado' : m.estimavel ? 'sem dados na planta' : 'registre medições'}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-[1.05rem] font-semibold tabular-nums">{fmt(m.valor, m.casas)}<span className="ml-1 text-[0.74rem] font-normal text-fraco">{m.unidade}</span></p>
        <Medidor valor={m.valor} meta={m.meta} estimado={m.origem === 'medicao' ? m.estimado : null} />
      </div>
      <div className="text-right">
        <p className="text-[0.78rem] font-medium" style={{ color: COR_STATUS_METRICA[m.status] }}>{TEXTO_STATUS[m.status]}</p>
        <p className="text-[0.74rem] tabular-nums text-fraco">meta {textoFaixa(m.meta, m.casas)}</p>
      </div>
    </button>
  )
}

function SeloOrigem({ origem }: { origem: Medicao['origem'] }) {
  const cor = { sensor: 'text-verde bg-verde/10', csv: 'text-azul bg-azul/10', diario: 'text-pessego bg-pessego/10', manual: 'text-fraco bg-white/5' }[origem]
  return <span className={clsx('mr-1.5 rounded px-1 py-px text-[0.68rem] font-medium', cor)}>{ROTULO_ORIGEM[origem]}</span>
}

function DetalheMetrica({ metrica: m, espacoId, aoFechar, aoRegistrar }: { metrica: Metrica | null; espacoId: number; aoFechar: () => void; aoRegistrar: (k: string) => void }) {
  const { data: lista } = useMedicoesMetrica(m ? espacoId : null, m?.chave ?? null)
  const { data: pontos } = useSerie(m ? espacoId : null, m?.chave)
  const mover = useMoverParaLixeira()
  const serie = lista ?? []
  if (!m) return null
  const excluir = (x: Medicao) => mover(`/simulacao/espacos/${espacoId}/medicoes/${x.id}`, 'A medição')
  const dados = (pontos ?? []).map((x) => ({ t: new Date(x.data).getTime(), valor: x.valor }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo={m.rotulo} largura={680}
      rodape={<Botao variante="primario" icone={<ClipboardPlus size={15} />} onClick={() => aoRegistrar(m.chave)}>Registrar medição</Botao>}>
      <div className="flex flex-col gap-4">
        <p className="text-[0.88rem] leading-relaxed text-suave">{m.explicacao}</p>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[0.75rem] text-fraco">Estimado</p><p className="text-[1.2rem] font-semibold tabular-nums">{fmt(m.estimado, m.casas)} <span className="text-[0.75rem] font-normal text-fraco">{m.unidade}</span></p></div>
          <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[0.75rem] text-fraco">Última medição</p><p className="text-[1.2rem] font-semibold tabular-nums">{fmt(m.medido, m.casas)} <span className="text-[0.75rem] font-normal text-fraco">{m.unidade}</span></p></div>
          <div className="rounded-xl bg-white/[0.03] p-3"><p className="text-[0.75rem] text-fraco">Meta da fase</p><p className="text-[1.2rem] font-semibold tabular-nums">{textoFaixa(m.meta, m.casas)}</p></div>
        </div>
        {dados.length > 1 ? (
          <div className="h-[200px]">
            <ResponsiveContainer>
              <LineChart data={dados} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid {...grade} />
                {m.meta && (m.meta.minimo != null || m.meta.maximo != null) && <ReferenceArea y1={m.meta.minimo ?? undefined} y2={m.meta.maximo ?? undefined} fill="#4fb57f" fillOpacity={0.12} stroke="none" ifOverflow="extendDomain" />}
                <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} {...eixo} tickFormatter={(t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} minTickGap={30} />
                <YAxis {...eixo} domain={['auto', 'auto']} width={48} tickFormatter={(v) => fmt(v, m.casas)} />
                <Tooltip {...dica} labelFormatter={(t) => dataHora(new Date(Number(t)).toISOString())} formatter={(v) => [`${fmt(Number(v), m.casas)} ${m.unidade}`, m.rotulo]} />
                <Line dataKey="valor" stroke="#4b8fdb" strokeWidth={2} dot={dados.length > 60 ? false : { r: 3, strokeWidth: 0, fill: '#4b8fdb' }} activeDot={{ r: 5 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="rounded-xl border border-dashed border-linha-forte p-4 text-center text-[0.85rem] text-fraco">{dados.length ? 'Registre mais uma medição para ver a evolução.' : 'Nenhuma medição registrada ainda.'} A faixa verde do gráfico é a meta.</p>}
        {m.medicoes > serie.length && <p className="-mb-2 text-[0.78rem] text-fraco">{m.medicoes > 10000 ? 'Mais de 10.000' : m.medicoes.toLocaleString('pt-BR')} medições ao todo; abaixo, as {serie.length} mais recentes.</p>}
        {serie.length > 0 && (
          <div className="max-h-48 overflow-y-auto rounded-xl border border-linha">
            {[...serie].reverse().map((x) => (
              <div key={x.id} className="group flex items-center gap-3 border-b border-linha px-3 py-1.5 text-[0.85rem] last:border-0">
                <span className="w-28 tabular-nums text-fraco">{dataHora(x.data)}</span>
                <span className="font-medium tabular-nums">{fmt(x.valor, m.casas)} {m.unidade}</span>
                {x.origem !== 'manual' && <SeloOrigem origem={x.origem} />}
                <span className="min-w-0 flex-1 truncate text-fraco">{x.observacao}</span>
                <BotaoIcone titulo="Excluir medição" onClick={() => excluir(x)} className="!h-6 !w-6 opacity-0 group-hover:opacity-100"><Trash2 size={12} /></BotaoIcone>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

function RegistrarMedicoes({ espacoId, metricas, destaque, aoFechar }: { espacoId: number; metricas: Metrica[]; destaque: string[] | null; aoFechar: () => void }) {
  const [data, setData] = useState(agoraLocal)
  const [valores, setValores] = useState<Record<string, number | null>>({})
  const [obs, setObs] = useState('')
  const { avisar, erro } = useAvisos()
  const invalidar = useInvalidarSimulacao()
  useEffect(() => { if (destaque) { setData(agoraLocal()); setValores({}); setObs('') } }, [destaque])
  if (!destaque) return null
  // as mais comuns primeiro (ou a métrica de onde o usuário veio)
  const principais = destaque.length ? destaque : ['temperatura', 'umidade', 'co2', 'ph', 'ec', 'temp_solucao', 'ppfd', 'pm25']
  const lista = [...metricas.filter((m) => principais.includes(m.chave)), ...metricas.filter((m) => !principais.includes(m.chave))]
  const salvar = async () => {
    try {
      const r = await api.post<{ registradas: number }>(`/simulacao/espacos/${espacoId}/medicoes`, { data, valores, observacao: obs || null })
      invalidar(); aoFechar(); avisar(`${r.registradas} ${r.registradas === 1 ? 'medição registrada' : 'medições registradas'}`)
    } catch (e) { erro(e) }
  }
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Registrar medição" largura={620}
      rodape={<><Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao><Botao variante="primario" onClick={salvar} disabled={!Object.values(valores).some((v) => v != null)}>Registrar</Botao></>}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-[200px_1fr] gap-3">
          <Rotulo texto="Data e hora"><Campo type="datetime-local" value={data} onChange={(e) => setData(e.target.value)} /></Rotulo>
          <Rotulo texto="Observação" dica="opcional"><Campo value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: medido no centro da estufa" /></Rotulo>
        </div>
        <p className="text-[0.8rem] text-fraco">Preencha só o que você mediu; o resto fica em branco.</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
          {lista.map((m) => (
            <Rotulo key={m.chave} texto={m.rotulo}>
              <CampoNumero valor={valores[m.chave]} aoMudar={(v) => setValores((x) => ({ ...x, [m.chave]: v }))} passo={m.casas ? 0.1 : 1} sufixo={m.unidade.length <= 6 ? m.unidade : undefined} placeholder={m.valor != null ? fmt(m.valor, m.casas) : ''} vazio />
            </Rotulo>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function EditarMetas({ aberto, aoFechar, espaco, cat }: { aberto: boolean; aoFechar: () => void; espaco: Espaco; cat: Catalogo }) {
  const [fase, setFase] = useState<Fase>(espaco.fase)
  const [mudancas, setMudancas] = useState<Record<string, Faixa | null>>({})
  const { avisar, erro } = useAvisos()
  const invalidar = useInvalidarSimulacao()
  useEffect(() => { if (aberto) { setFase(espaco.fase); setMudancas({}) } }, [aberto, espaco.fase])
  useEffect(() => setMudancas({}), [fase])
  const atuais = espaco.metas[fase]
  const valor = (k: string): Faixa | null => (k in mudancas ? mudancas[k] ?? cat.metas[fase][k] ?? null : atuais[k] ?? null)
  const mudar = (k: string, lado: 'minimo' | 'maximo', v: number | null) => {
    const f = valor(k) ?? { minimo: null, maximo: null }
    setMudancas((m) => ({ ...m, [k]: { minimo: f.minimo, maximo: f.maximo, [lado]: v, personalizada: true } }))
  }
  const salvar = async () => {
    try {
      await api.put(`/simulacao/espacos/${espaco.id}/metas`, { fase, metas: Object.fromEntries(Object.entries(mudancas).map(([k, f]) => [k, f ? { minimo: f.minimo, maximo: f.maximo } : null])) })
      invalidar({ espaco: true }); aoFechar(); avisar('Metas salvas')
    } catch (e) { erro(e) }
  }
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Metas do espaço" largura={720}
      rodape={<><Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao><Botao variante="primario" onClick={salvar} disabled={!Object.keys(mudancas).length}>Salvar metas</Botao></>}>
      <div className="flex flex-col gap-4">
        <p className="text-[0.85rem] text-suave">As metas já vêm com faixas de referência para <i>Cannabis sativa</i> L. indoor em cada fase. Escreva as suas para este espaço; deixe um lado vazio para “sem limite”.</p>
        <Segmentado<Fase> pequeno valor={fase} aoMudar={setFase} opcoes={(Object.keys(cat.fases) as Fase[]).map((f) => ({ valor: f, rotulo: cat.fases[f].rotulo }))} />
        {Object.entries(cat.grupos_metricas).map(([g, rotulo]) => (
          <div key={g}>
            <p className="mb-1.5 text-[0.75rem] font-semibold uppercase tracking-wide text-fraco">{rotulo}</p>
            <div className="flex flex-col gap-1.5">
              {cat.metricas.filter((m) => m.grupo === g).map((m) => {
                const f = valor(m.chave)
                const personalizada = m.chave in mudancas ? mudancas[m.chave] !== null : atuais[m.chave]?.personalizada
                const ref = cat.metas[fase][m.chave]
                return (
                  <div key={m.chave} className="grid grid-cols-[1fr_110px_110px_28px] items-center gap-2">
                    <span className="text-[0.86rem]">{m.rotulo} <span className="text-[0.75rem] text-fraco">{m.unidade}</span>
                      {personalizada && <span className="ml-1.5 rounded bg-destaque/15 px-1 text-[0.7rem] text-destaque">sua</span>}</span>
                    <CampoNumero valor={f?.minimo} aoMudar={(v) => mudar(m.chave, 'minimo', v)} passo={m.casas ? 0.1 : 1} placeholder="mín." vazio />
                    <CampoNumero valor={f?.maximo} aoMudar={(v) => mudar(m.chave, 'maximo', v)} passo={m.casas ? 0.1 : 1} placeholder="máx." vazio />
                    {personalizada
                      ? <BotaoIcone titulo={`Voltar à referência (${textoFaixa(ref ?? null, m.casas)})`} className="!h-7 !w-7" onClick={() => setMudancas((x) => ({ ...x, [m.chave]: null }))}><RotateCcw size={12} /></BotaoIcone>
                      : <span title="Meta de referência" className="flex justify-center text-fraco"><CheckCircle2 size={12} /></span>}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
