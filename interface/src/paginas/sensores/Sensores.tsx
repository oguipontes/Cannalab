// Sensores: placas Arduino/ESP pela USB ou pela rede, leituras ao vivo, histórico,
// calibração e ligação de cada canal a um espaço (e métrica) da Simulação.
import clsx from 'clsx'
import {
  Activity, Cable, ChevronDown, Copy, Cpu, Download, FileSpreadsheet, Link2, Plus, RefreshCw, Terminal, Trash2,
  Usb, Wifi,
} from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { Botao, BotaoIcone, Cabecalho, Campo, Esqueleto, Interruptor, Modal, Rotulo, Segmentado, Seletor, Vazio } from '../../componentes/ui'
import { api, baixar, WINDOWS } from '../../lib/api'
import { relativo } from '../../lib/formato'
import { dica, eixo, grade } from '../../lib/graficos'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { type Canal, COR_ESTADO, type Placa, type PontoSerie, type PortaSerial, TEXTO_ESTADO, type VisaoSensores, useAoVivo, useSensores } from '../../lib/sensores'
import { fmt, useEspacos } from '../../lib/simulacao'
import { ImportarCSV } from './ImportarCSV'

export default function Sensores() {
  const { data, isLoading } = useSensores()
  const { data: vivo } = useAoVivo()
  const [params, setParams] = useSearchParams()
  const [criando, setCriando] = useState(false)
  const [csv, setCsv] = useState(false)
  const selecionada = Number(params.get('placa')) || data?.placas[0]?.id || null
  const placa = data?.placas.find((p) => p.id === selecionada) ?? data?.placas[0]

  useEffect(() => { if (params.get('csv')) { setCsv(true); setParams({}, { replace: true }) } }, [params, setParams])

  if (isLoading || !data) return <div className="p-8"><Esqueleto className="h-10 w-64" /><Esqueleto className="mt-6 h-[50vh] w-full !rounded-2xl" /></div>

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Cabecalho titulo="Sensores" subtitulo="Leituras automáticas de placas Arduino e ESP, pela USB ou pela rede. Cada sensor alimenta o espaço que você escolher."
          acoes={<>
            <Botao icone={<FileSpreadsheet size={15} />} onClick={() => setCsv(true)}>Importar CSV</Botao>
            <Botao variante="primario" icone={<Plus size={16} />} onClick={() => setCriando(true)}>Nova placa</Botao>
          </>} />

        {!data.placas.length ? <Comecar aoCriar={() => setCriando(true)} aoCsv={() => setCsv(true)} config={data.config} /> : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[250px_1fr]">
            <div className="flex flex-col gap-2">
              {data.placas.map((p) => {
                const estado = vivo?.estados[p.id]?.estado ?? p.estado
                return (
                  <button key={p.id} type="button" onClick={() => setParams({ placa: String(p.id) }, { replace: true })}
                    className={clsx('cartao flex items-center gap-3 px-3.5 py-3 text-left transition-colors', placa?.id === p.id ? '!border-destaque/50 bg-destaque/[0.06]' : 'hover:border-linha-forte')}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-suave">{p.conexao === 'usb' ? <Usb size={16} /> : <Wifi size={16} />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.nome}</p>
                      <p className="flex items-center gap-1.5 text-[0.76rem] text-fraco">
                        <span className={clsx('h-1.5 w-1.5 rounded-full', estado === 'conectada' && 'animate-pulse')} style={{ background: COR_ESTADO[estado] }} />
                        {TEXTO_ESTADO[estado]} · {p.canais.length} {p.canais.length === 1 ? 'canal' : 'canais'}
                      </p>
                    </div>
                  </button>
                )
              })}
              <Rede config={data.config} />
            </div>
            {placa && <DetalhePlaca key={placa.id} p={placa} visao={data} />}
          </div>
        )}
      </div>
      <NovaPlaca aberto={criando} aoFechar={() => setCriando(false)} aoCriar={(id) => setParams({ placa: String(id) }, { replace: true })} />
      <ImportarCSV aberto={csv} aoFechar={() => setCsv(false)} />
    </div>
  )
}

// --- Primeiros passos -------------------------------------------------------------
function Comecar({ aoCriar, aoCsv, config }: { aoCriar: () => void; aoCsv: () => void; config: VisaoSensores['config'] }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="cartao">
        <Vazio icone={<Cpu size={24} />} titulo="Nenhuma placa ainda" texto="Ligue um Arduino na USB (ou um ESP32 na rede), grave o sketch do Cannalab e crie a placa aqui. Os sensores aparecem sozinhos quando chegam as primeiras leituras."
          acao={<div className="flex gap-2">
            <Botao variante="primario" icone={<Plus size={15} />} onClick={aoCriar}>Nova placa</Botao>
            <Botao icone={<FileSpreadsheet size={15} />} onClick={aoCsv}>Importar CSV</Botao>
          </div>} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Passo n={1} titulo="Grave o sketch" texto="Baixe o sketch, ative os sensores que você tem (DHT22, MH-Z19, solo, BH1750…) e grave pela Arduino IDE.">
          <Botao pequeno icone={<Download size={13} />} onClick={() => baixar('/sensores/firmware.ino')}>cannalab_sensores.ino</Botao>
        </Passo>
        <Passo n={2} titulo="Crie a placa" texto="USB: escolha a porta (Linux: /dev/ttyACM0 · Windows: COM3). Rede: ligue a recepção e copie IP, porta e chave para o sketch." />
        <Passo n={3} titulo="Ligue os canais" texto="Cada valor enviado (t, ur, co2…) vira um canal. Escolha o espaço: as médias entram nas medições, na Análise e no Diário." />
      </div>
      <Rede config={config} />
    </div>
  )
}

function Passo({ n, titulo, texto, children }: { n: number; titulo: string; texto: string; children?: ReactNode }) {
  return (
    <div className="cartao p-4">
      <p className="flex items-center gap-2 font-semibold"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-destaque/15 text-[0.8rem] text-destaque">{n}</span>{titulo}</p>
      <p className="mt-1.5 text-[0.84rem] text-suave">{texto}</p>
      {children && <div className="mt-2.5">{children}</div>}
    </div>
  )
}

// --- Recepção pela rede ------------------------------------------------------------
function Rede({ config }: { config: VisaoSensores['config'] }) {
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  const [aberto, setAberto] = useState(config.rede_ativa)
  const salvar = async (dados: Record<string, unknown>) => {
    try { cliente.setQueryData(['sensores'], await api.patch('/sensores/config', dados)) } catch (e) { erro(e) }
  }
  const copiar = (t: string) => { navigator.clipboard.writeText(t); avisar('Copiado') }
  return (
    <div className="cartao p-3.5 text-[0.84rem]">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center gap-2 font-medium">
        <Wifi size={14} className={config.rede.ativa ? 'text-verde' : 'text-fraco'} />Recepção pela rede
        <span className="ml-auto text-[0.75rem] font-normal text-fraco">{config.rede.ativa ? `porta ${config.rede.porta}` : 'desligada'}</span>
        <ChevronDown size={14} className={clsx('text-fraco transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && (
        <div className="mt-3 flex flex-col gap-2.5">
          <label className="flex items-center justify-between gap-2"><span className="text-suave">Receber de placas Wi-Fi</span>
            <Interruptor ligado={config.rede_ativa} aoMudar={(v) => salvar({ rede_ativa: v })} rotulo="Receber pela rede" /></label>
          {config.rede.erro && <p className="rounded-lg bg-vermelho/10 px-2 py-1.5 text-[0.78rem] text-vermelho">{config.rede.erro}</p>}
          <Info rotulo="IP deste computador" valor={config.ip_local ?? '—'} aoCopiar={config.ip_local ? () => copiar(config.ip_local!) : undefined} />
          <label className="flex items-center justify-between gap-2"><span className="text-suave">Porta</span>
            <input type="number" defaultValue={config.rede_porta} onBlur={(e) => Number(e.target.value) !== config.rede_porta && salvar({ rede_porta: Number(e.target.value) })}
              className="h-7 w-20 rounded-md border border-linha bg-superficie-2 px-2 text-right tabular-nums focus:outline-none" /></label>
          <Info rotulo="Chave" valor={config.rede_token} aoCopiar={() => copiar(config.rede_token)} />
          <button type="button" onClick={() => salvar({ novo_token: true })} className="self-start text-[0.75rem] text-fraco hover:text-texto">Gerar nova chave</button>
          <p className="text-[0.74rem] leading-snug text-fraco">Só escuta enquanto o app está aberto e só aceita quem envia a chave. A placa faz POST em http://IP:porta/leituras.</p>
          <label className="flex items-center justify-between gap-2 border-t border-linha pt-2.5"><span className="text-suave" title="As leituras ao vivo chegam a cada poucos segundos; o histórico guarda a média deste intervalo">Gravar média a cada</span>
            <Seletor valor={String(config.intervalo_s)} aoMudar={(v) => salvar({ intervalo_s: Number(v) })} className="!h-7 !w-24 text-[0.8rem]"
              opcoes={[['15', '15 s'], ['30', '30 s'], ['60', '1 min'], ['300', '5 min'], ['600', '10 min'], ['1800', '30 min']].map(([valor, rotulo]) => ({ valor, rotulo }))} /></label>
        </div>
      )}
    </div>
  )
}

function Info({ rotulo, valor, aoCopiar }: { rotulo: string; valor: string; aoCopiar?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-suave">{rotulo}</span>
      <span className="flex min-w-0 items-center gap-1"><code className="truncate rounded bg-white/[0.05] px-1.5 py-0.5 text-[0.78rem]">{valor}</code>
        {aoCopiar && <button type="button" onClick={aoCopiar} className="p-0.5 text-fraco hover:text-texto" title="Copiar"><Copy size={12} /></button>}</span>
    </div>
  )
}

// --- Detalhe de uma placa ---------------------------------------------------------
function DetalhePlaca({ p, visao }: { p: Placa; visao: VisaoSensores }) {
  const { data: vivo } = useAoVivo()
  const cliente = useQueryClient()
  const { erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const [monitor, setMonitor] = useState(false)
  const estado = vivo?.estados[p.id] ?? { estado: p.estado, mensagem: p.mensagem }
  const contato = vivo?.contatos[p.id] ?? p.ultimo_contato

  const editar = async (campos: Partial<Placa>) => {
    try { await api.patch(`/sensores/placas/${p.id}`, campos); cliente.invalidateQueries({ queryKey: ['sensores'] }) } catch (e) { erro(e) }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="cartao p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input defaultValue={p.nome} onBlur={(e) => e.target.value.trim() && e.target.value !== p.nome && editar({ nome: e.target.value.trim() })}
            className="min-w-0 flex-1 rounded-md bg-transparent px-1 text-[1.15rem] font-semibold tracking-tight hover:bg-white/[0.03] focus:bg-superficie-2 focus:outline-none" />
          <Seletor valor={p.modelo} aoMudar={(v) => editar({ modelo: v as Placa['modelo'] })} className="!h-8 !w-32 text-[0.85rem]"
            opcoes={[{ valor: 'arduino', rotulo: 'Arduino' }, { valor: 'esp32', rotulo: 'ESP32' }, { valor: 'esp8266', rotulo: 'ESP8266' }, { valor: 'outro', rotulo: 'Outra' }]} />
          <label className="flex items-center gap-2 text-[0.84rem] text-suave"><Interruptor ligado={!!p.ativa} aoMudar={(v) => editar({ ativa: v ? 1 : 0 })} rotulo="Placa ativa" />Ativa</label>
          <BotaoIcone titulo="Excluir placa (vai para a Lixeira)" onClick={() => mover(`/sensores/placas/${p.id}`, `“${p.nome}”`)}><Trash2 size={15} /></BotaoIcone>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.82rem]">
          <span className="flex items-center gap-1.5"><span className={clsx('h-2 w-2 rounded-full', estado.estado === 'conectada' && 'animate-pulse')} style={{ background: COR_ESTADO[estado.estado] }} />{TEXTO_ESTADO[estado.estado]}</span>
          {estado.mensagem && <span className={clsx(estado.estado === 'erro' ? 'text-vermelho' : 'text-fraco')}>{estado.mensagem}</span>}
          {contato && <span className="text-fraco">último dado {relativo(contato)}</span>}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-linha pt-3">
          <Segmentado pequeno valor={p.conexao} aoMudar={(v) => editar({ conexao: v })} opcoes={[{ valor: 'usb', rotulo: <><Usb size={12} />USB</> }, { valor: 'rede', rotulo: <><Wifi size={12} />Rede</> }]} />
          {p.conexao === 'usb' ? <ConfigUsb p={p} aoEditar={editar} /> : (
            <label className="flex items-center gap-2 text-[0.82rem] text-suave">Identificador
              <input defaultValue={p.identificador ?? ''} onBlur={(e) => e.target.value !== (p.identificador ?? '') && editar({ identificador: e.target.value || null })}
                className="h-7 w-40 rounded-md border border-linha bg-superficie-2 px-2 text-texto focus:outline-none" placeholder="estufa-1" />
              <span className="text-fraco">= o PLACA_ID do sketch</span>
            </label>
          )}
        </div>
      </div>

      {!p.canais.length ? (
        <div className="cartao"><Vazio icone={<Activity size={22} />} titulo="Esperando as primeiras leituras" texto={p.conexao === 'usb' ? 'Assim que a placa enviar uma linha como {"t":24.5,"ur":60}, cada valor vira um canal aqui.' : 'Quando a placa fizer o primeiro POST com a chave certa, os canais aparecem aqui.'} /></div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {p.canais.map((c) => <CartaoCanal key={c.id} c={c} visao={visao} pontos={vivo?.ao_vivo[c.id] ?? []} />)}
        </div>
      )}

      <div className="cartao overflow-hidden">
        <button type="button" onClick={() => setMonitor(!monitor)} className="flex w-full items-center gap-2 px-4 py-3 text-[0.88rem] font-medium">
          <Terminal size={14} className="text-fraco" />Monitor <span className="font-normal text-fraco">— o que a placa enviou por último</span>
          <ChevronDown size={14} className={clsx('ml-auto text-fraco transition-transform', monitor && 'rotate-180')} />
        </button>
        {monitor && (
          <pre className="max-h-64 overflow-auto border-t border-linha bg-black/20 px-4 py-3 font-mono text-[0.76rem] leading-relaxed text-suave">
            {(vivo?.monitor[p.id] ?? []).map(([t, l], i) => <div key={i}><span className="text-fraco">{t.slice(11)} </span>{l}</div>)}
            {!(vivo?.monitor[p.id] ?? []).length && <span className="text-fraco">Nada recebido desde que o app abriu.</span>}
          </pre>
        )}
      </div>
    </div>
  )
}

function ConfigUsb({ p, aoEditar }: { p: Placa; aoEditar: (c: Partial<Placa>) => void }) {
  const { data: portas, refetch, isFetching } = useQuery({ queryKey: ['sensores', 'portas'], queryFn: () => api.get<PortaSerial[]>('/sensores/portas') })
  const opcoes = [...(portas ?? [])]
  if (p.porta && !opcoes.some((x) => x.porta === p.porta)) opcoes.unshift({ porta: p.porta, descricao: 'não encontrada agora', fabricante: null, provavel: false })
  return (
    <>
      <label className="flex items-center gap-2 text-[0.82rem] text-suave">Porta
        <Seletor valor={p.porta ?? ''} aoMudar={(v) => aoEditar({ porta: v || null })} className="!h-7 !w-64 text-[0.8rem]"
          opcoes={[{ valor: '', rotulo: opcoes.length ? 'Escolha…' : 'Nenhuma porta encontrada' }, ...opcoes.map((x) => ({ valor: x.porta, rotulo: `${x.porta} · ${x.descricao}${x.provavel ? ' ★' : ''}` }))]} />
        <BotaoIcone titulo="Procurar portas de novo" onClick={() => refetch()} className="!h-7 !w-7"><RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} /></BotaoIcone>
      </label>
      <label className="flex items-center gap-2 text-[0.82rem] text-suave">Velocidade
        <Seletor valor={String(p.baud)} aoMudar={(v) => aoEditar({ baud: Number(v) })} className="!h-7 !w-28 text-[0.8rem]"
          opcoes={['9600', '19200', '38400', '57600', '115200'].map((v) => ({ valor: v, rotulo: `${v} baud` }))} />
      </label>
    </>
  )
}

// --- Canal ---------------------------------------------------------------------------
function CartaoCanal({ c, visao, pontos }: { c: Canal; visao: VisaoSensores; pontos: [number, number][] }) {
  const { data: espacos } = useEspacos()
  const cliente = useQueryClient()
  const { erro } = useAvisos()
  const [ajustes, setAjustes] = useState(false)
  const [historico, setHistorico] = useState(false)
  const metrica = visao.metricas.find((m) => m.chave === c.metrica)
  const atual = pontos.at(-1)?.[1] ?? c.ultimo_valor
  const recente = pontos.length > 0 && Date.now() / 1000 - pontos.at(-1)![0] < 120

  const editar = async (campos: Partial<Canal>) => {
    try { await api.patch(`/sensores/canais/${c.id}`, campos); cliente.invalidateQueries({ queryKey: ['sensores'] }); if ('espaco_id' in campos) cliente.invalidateQueries({ queryKey: ['diario'] }) } catch (e) { erro(e) }
  }

  return (
    <div className={clsx('cartao p-3.5', !c.ativo && 'opacity-60')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <input defaultValue={c.nome ?? c.chave} onBlur={(e) => e.target.value.trim() && e.target.value !== c.nome && editar({ nome: e.target.value.trim() })}
            className="w-full rounded bg-transparent px-0.5 text-[0.9rem] font-medium hover:bg-white/[0.03] focus:bg-superficie-2 focus:outline-none" />
          <p className="px-0.5 text-[0.74rem] text-fraco">chave “{c.chave}”{c.ultima_leitura && ` · gravado ${relativo(c.ultima_leitura)}`}</p>
        </div>
        <div className="text-right">
          <p className={clsx('text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight', !recente && 'text-suave')}>
            {atual == null ? '—' : fmt(atual, metrica?.casas ?? 1)}<span className="ml-1 text-[0.8rem] font-normal text-fraco">{metrica?.unidade}</span>
          </p>
          {c.estado && c.estado !== 'ok' && c.espaco_id && <p className="mt-1 text-[0.72rem] text-pessego">{c.estado === 'acima' ? 'acima' : 'abaixo'} da meta</p>}
          {c.estado === 'ok' && c.espaco_id && <p className="mt-1 text-[0.72rem] text-verde">na meta</p>}
        </div>
      </div>
      <Faisca pontos={pontos} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Seletor valor={c.metrica ?? ''} aoMudar={(v) => editar({ metrica: v || null })} className="!h-7 text-[0.8rem]"
          opcoes={[{ valor: '', rotulo: 'Métrica…' }, ...visao.metricas.map((m) => ({ valor: m.chave, rotulo: `${m.rotulo}${m.unidade ? ` (${m.unidade})` : ''}` }))]} />
        <Seletor valor={String(c.espaco_id ?? '')} aoMudar={(v) => editar({ espaco_id: v ? Number(v) : null })} className="!h-7 text-[0.8rem]"
          opcoes={[{ valor: '', rotulo: 'Sem espaço (não grava)' }, ...(espacos ?? []).map((e) => ({ valor: String(e.id), rotulo: e.nome }))]} />
      </div>
      <div className="mt-2 flex items-center gap-3 text-[0.78rem]">
        <button type="button" onClick={() => setAjustes(!ajustes)} className="text-fraco hover:text-texto">Calibração{(c.fator !== 1 || c.ajuste !== 0) && ' •'}</button>
        <button type="button" onClick={() => setHistorico(!historico)} className="text-fraco hover:text-texto" disabled={!c.espaco_id}>Histórico</button>
        {c.espaco_id && <Link to={`/simulacao?espaco=${c.espaco_id}`} className="flex items-center gap-1 text-fraco hover:text-texto"><Link2 size={11} />{c.espaco}</Link>}
        <label className="ml-auto flex items-center gap-1.5 text-fraco"><Interruptor ligado={!!c.ativo} aoMudar={(v) => editar({ ativo: v ? 1 : 0 })} rotulo="Canal ativo" /></label>
      </div>
      {ajustes && (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-white/[0.03] p-2.5">
          <Rotulo texto="Multiplicar por" dica="ex.: lux → PPFD 0,0185"><Campo type="number" step="any" defaultValue={c.fator} className="!h-7" onBlur={(e) => Number(e.target.value) !== c.fator && editar({ fator: Number(e.target.value) || 1 })} /></Rotulo>
          <Rotulo texto="Somar" dica="correção, ex.: −0,5 °C"><Campo type="number" step="any" defaultValue={c.ajuste} className="!h-7" onBlur={(e) => Number(e.target.value) !== c.ajuste && editar({ ajuste: Number(e.target.value) || 0 })} /></Rotulo>
          <p className="col-span-2 text-[0.74rem] text-fraco">Valor gravado = valor da placa × fator + ajuste. Compare com um medidor confiável para calibrar.</p>
        </div>
      )}
      {historico && c.espaco_id && <Historico canal={c} unidade={metrica?.unidade ?? ''} casas={metrica?.casas ?? 1} />}
    </div>
  )
}

/** Mini gráfico dos últimos minutos (ao vivo). */
function Faisca({ pontos }: { pontos: [number, number][] }) {
  const caminho = useMemo(() => {
    if (pontos.length < 2) return null
    const ts = pontos.map((p) => p[0]); const vs = pontos.map((p) => p[1])
    const [t0, t1] = [Math.min(...ts), Math.max(...ts)]; const [v0, v1] = [Math.min(...vs), Math.max(...vs)]
    return pontos.map(([t, v], i) => `${i ? 'L' : 'M'}${(((t - t0) / (t1 - t0 || 1)) * 300).toFixed(1)},${(34 - ((v - v0) / (v1 - v0 || 1)) * 30).toFixed(1)}`).join(' ')
  }, [pontos])
  return (
    <svg viewBox="0 0 300 36" preserveAspectRatio="none" className="mt-2 h-9 w-full" aria-hidden>
      {caminho ? <path d={caminho} fill="none" stroke="var(--destaque)" strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        : <line x1={0} x2={300} y1={18} y2={18} stroke="var(--linha-forte)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
    </svg>
  )
}

function Historico({ canal, unidade, casas }: { canal: Canal; unidade: string; casas: number }) {
  const [periodo, setPeriodo] = useState<'1' | '7' | '30'>('1')
  const desde = useMemo(() => new Date(Date.now() - Number(periodo) * 86_400_000).toISOString().slice(0, 16), [periodo])
  const { data } = useQuery({ queryKey: ['sensores', 'serie', canal.id, periodo], queryFn: () => api.get<PontoSerie[]>(`/sensores/canais/${canal.id}/serie`, { desde, pontos: 240 }) })
  const dados = (data ?? []).map((p) => ({ t: new Date(p.data).getTime(), valor: p.valor, faixa: [p.minimo, p.maximo] }))
  return (
    <div className="mt-3 border-t border-linha pt-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[0.78rem] text-fraco">Médias gravadas{data?.length ? ` · ${data.length} pontos` : ''}</span>
        <Segmentado pequeno valor={periodo} aoMudar={setPeriodo} opcoes={[{ valor: '1', rotulo: '24 h' }, { valor: '7', rotulo: '7 dias' }, { valor: '30', rotulo: '30 dias' }]} />
      </div>
      {!dados.length ? <p className="py-6 text-center text-[0.82rem] text-fraco">Sem dados gravados neste período.</p> : (
        <div className="h-[150px]">
          <ResponsiveContainer>
            <AreaChart data={dados} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
              <CartesianGrid {...grade} />
              <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" {...eixo}
                tickFormatter={(t) => new Date(t).toLocaleString('pt-BR', periodo === '1' ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit' })} />
              <YAxis {...eixo} domain={['auto', 'auto']} />
              <Tooltip {...dica} labelFormatter={(t) => new Date(Number(t)).toLocaleString('pt-BR')} formatter={(v, nome) => (nome === 'faixa' ? [(v as number[]).map((x) => fmt(x, casas)).join(' – '), 'mín–máx'] : [`${fmt(Number(v), casas)} ${unidade}`, 'média'])} />
              <Area dataKey="faixa" stroke="none" fill="var(--destaque)" fillOpacity={0.12} isAnimationActive={false} />
              <Area dataKey="valor" stroke="var(--destaque)" strokeWidth={2} fill="none" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

// --- Nova placa ------------------------------------------------------------------------
function NovaPlaca({ aberto, aoFechar, aoCriar }: { aberto: boolean; aoFechar: () => void; aoCriar: (id: number) => void }) {
  const [f, setF] = useState<{ nome: string; modelo: string; conexao: 'usb' | 'rede'; porta: string; baud: number; identificador: string }>(
    { nome: '', modelo: 'arduino', conexao: 'usb', porta: '', baud: 9600, identificador: '' })
  const { data: portas, refetch } = useQuery({ queryKey: ['sensores', 'portas'], queryFn: () => api.get<PortaSerial[]>('/sensores/portas'), enabled: aberto })
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  useEffect(() => { if (aberto) { refetch(); setF((x) => ({ ...x, nome: '', porta: '' })) } }, [aberto, refetch])
  useEffect(() => { if (aberto && !f.porta && portas?.[0]?.provavel) setF((x) => ({ ...x, porta: portas[0].porta })) }, [portas, aberto, f.porta])

  const criar = async () => {
    try {
      const p = await api.post<Placa>('/sensores/placas', {
        nome: f.nome.trim() || (f.conexao === 'usb' ? 'Arduino' : 'ESP32'), modelo: f.modelo, conexao: f.conexao,
        porta: f.conexao === 'usb' ? f.porta || null : null, baud: f.baud, identificador: f.conexao === 'rede' ? f.identificador.trim() || null : null,
      })
      cliente.invalidateQueries({ queryKey: ['sensores'] }); aoCriar(p.id); avisar('Placa criada'); aoFechar()
    } catch (e) { erro(e) }
  }
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Nova placa de sensores" largura={520}
      rodape={<><Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao><Botao variante="primario" onClick={criar}>Criar placa</Botao></>}>
      <div className="flex flex-col gap-4">
        <Segmentado valor={f.conexao} aoMudar={(v) => setF({ ...f, conexao: v, modelo: v === 'rede' ? 'esp32' : f.modelo })}
          opcoes={[{ valor: 'usb', rotulo: <><Cable size={13} />Cabo USB</> }, { valor: 'rede', rotulo: <><Wifi size={13} />Rede (Wi-Fi)</> }]} />
        <div className="grid grid-cols-[1fr_150px] gap-3">
          <Rotulo texto="Nome"><Campo value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value, identificador: f.identificador || '' })} placeholder="Ex.: Arduino da estufa" autoFocus /></Rotulo>
          <Rotulo texto="Placa"><Seletor valor={f.modelo} aoMudar={(v) => setF({ ...f, modelo: v })} opcoes={[{ valor: 'arduino', rotulo: 'Arduino' }, { valor: 'esp32', rotulo: 'ESP32' }, { valor: 'esp8266', rotulo: 'ESP8266' }, { valor: 'outro', rotulo: 'Outra' }]} /></Rotulo>
        </div>
        {f.conexao === 'usb' ? (
          <div className="grid grid-cols-[1fr_150px] gap-3">
            <Rotulo texto="Porta" dica="★ = parece Arduino/ESP">
              <Seletor valor={f.porta} aoMudar={(v) => setF({ ...f, porta: v })}
                opcoes={[{ valor: '', rotulo: portas?.length ? 'Escolha…' : 'Nenhuma encontrada — ligue a placa' }, ...(portas ?? []).map((x) => ({ valor: x.porta, rotulo: `${x.porta} · ${x.descricao}${x.provavel ? ' ★' : ''}` }))]} />
            </Rotulo>
            <Rotulo texto="Velocidade"><Seletor valor={String(f.baud)} aoMudar={(v) => setF({ ...f, baud: Number(v) })} opcoes={['9600', '19200', '38400', '57600', '115200'].map((v) => ({ valor: v, rotulo: `${v} baud` }))} /></Rotulo>
          </div>
        ) : (
          <Rotulo texto="Identificador" dica="o PLACA_ID do sketch"><Campo value={f.identificador} onChange={(e) => setF({ ...f, identificador: e.target.value })} placeholder="estufa-1" /></Rotulo>
        )}
        <p className="text-[0.8rem] text-fraco">
          {f.conexao === 'usb' ? (WINDOWS ? 'Porta ocupada? Feche o Monitor Serial da IDE do Arduino antes de conectar.' : 'Sem permissão para abrir a porta? No terminal: sudo usermod -aG dialout $USER e entre de novo na sessão.')
            : 'Placas de rede também podem ser criadas sozinhas: basta enviar a primeira leitura com a chave certa.'}
          {' '}<button type="button" className="text-destaque hover:underline" onClick={() => baixar('/sensores/firmware.ino')}>Baixar o sketch</button>
        </p>
      </div>
    </Modal>
  )
}
