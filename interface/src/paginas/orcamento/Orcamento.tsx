// Orçamento: itens (criar, editar, duplicar, excluir), compras, custos por espaço,
// cenários, sensibilidade (tornado + Monte Carlo) e premissas. Tudo recalcula na hora.
import clsx from 'clsx'
import { Copy, Download, FileText, Pencil, Plus, Search, ShoppingCart, Trash2, Upload, Wallet, Zap } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, BotaoIcone, Cabecalho, Campo, Cartao, Esqueleto, Menu, Modal, Rotulo, Segmentado, Seletor, Vazio } from '../../componentes/ui'
import { api, baixar } from '../../lib/api'
import { useInvalidar } from '../../lib/consultas'
import { dataCurta, numero, reais, reaisCompacto } from '../../lib/formato'
import { CORES_GRAFICO, dica, eixo, grade } from '../../lib/graficos'
import { useMoverParaLixeira } from '../../lib/lixeira'
import type { Cenario, Compra, ItemOrcamento, Orcamento as DadosOrcamento } from '../../lib/tipos'
import { AbaCompras, ModalCompra, SituacaoItem } from './Compras'
import { PorEspaco } from './PorEspaco'

type Aba = 'itens' | 'compras' | 'espacos' | 'cenarios' | 'sensibilidade' | 'premissas'

const PREMISSAS: { chave: string; rotulo: string; unidade: string; passo: number }[] = [
  { chave: 'tarifa_kwh', rotulo: 'Tarifa de energia', unidade: 'R$/kWh', passo: 0.01 },
  { chave: 'tarifa_agua_m3', rotulo: 'Tarifa de água e esgoto', unidade: 'R$/m³', passo: 0.5 },
  { chave: 'agua_l_dia', rotulo: 'Consumo de água (irrigação)', unidade: 'L/dia', passo: 1 },
  { chave: 'insumos_mensal', rotulo: 'Insumos (substrato, nutrientes…)', unidade: 'R$/mês', passo: 10 },
  { chave: 'manutencao_pct_capex_ano', rotulo: 'Manutenção', unidade: '% do CAPEX/ano', passo: 0.5 },
  { chave: 'mao_de_obra_mensal', rotulo: 'Mão de obra', unidade: 'R$/mês', passo: 50 },
]
const COMPONENTES: Record<string, string> = {
  energia: 'Energia', agua: 'Água', insumos: 'Insumos', manutencao: 'Manutenção', mao_de_obra: 'Mão de obra', depreciacao: 'Depreciação',
}

export default function Orcamento() {
  const [aba, setAba] = useState<Aba>('itens')
  const [variacao, setVariacao] = useState(0.2)
  const [itemEditado, setItemEditado] = useState<Partial<ItemOrcamento> | null>(null)
  const [compra, setCompra] = useState<Partial<Compra> | null>(null)
  const [params, setParams] = useSearchParams()
  const { data, isLoading } = useQuery({
    queryKey: ['orcamento', variacao], queryFn: () => api.get<DadosOrcamento>('/orcamento', { variacao }), placeholderData: keepPreviousData,
  })

  useEffect(() => {
    const a = params.get('aba')
    if (a === 'espacos' || a === 'compras') { setAba(a); setParams({}, { replace: true }) }
    if (params.get('novo')) { setAba('itens'); setItemEditado({ quantidade: 1, unidade: 'un', categoria: 'estrutura' }); setParams({}, { replace: true }) }
  }, [params, setParams])

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-8 py-8">
        <Cabecalho titulo="Orçamento" subtitulo="Investimento, custo de operação e riscos do cultivo indoor."
          acoes={<>
            <Menu gatilho={(abrir) => <Botao icone={<Download size={15} />} onClick={abrir}>Exportar</Botao>} itens={[
              { rotulo: 'Relatório (Markdown)', icone: <FileText size={14} />, acao: () => baixar('/orcamento/relatorio.md') },
              { rotulo: 'Planilha de itens (CSV)', icone: <Download size={14} />, acao: () => baixar('/orcamento/itens.csv') },
            ]} />
            <Botao variante="primario" icone={<Plus size={16} />} onClick={() => { setAba('itens'); setItemEditado({ quantidade: 1, unidade: 'un', categoria: 'estrutura' }) }}>Novo item</Botao>
          </>} />

        {isLoading || !data ? <Esqueleto className="h-80 !rounded-2xl" /> : (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
              <Kpi rotulo="Investimento inicial (CAPEX)" valor={reais(data.capex_total)} detalhe={`${data.itens.length} itens`} />
              <Kpi rotulo="Operação por mês (OPEX)" valor={reais(data.opex.total)} detalhe="energia, água, insumos, manutenção…" />
              <Kpi rotulo="Custo anual de operação" valor={reais(data.custo_anual)} detalhe={`faixa provável ${reaisCompacto(data.monte_carlo.p5)}–${reaisCompacto(data.monte_carlo.p95)}`} />
              <Kpi rotulo="Energia" valor={<span className="flex items-center gap-1.5"><Zap size={18} className="text-amarelo" />{numero(data.energia_kwh_mes)} kWh</span>} detalhe="por mês" />
              <Kpi rotulo="Já comprado" valor={reais(data.compras.gasto)} detalhe={data.compras.falta ? `falta ${reais(data.compras.falta)}` : data.itens.length ? 'tudo comprado' : 'nenhum item'} />
            </div>

            <div className="flex">
              <Segmentado<Aba> valor={aba} aoMudar={setAba} opcoes={[
                { valor: 'itens', rotulo: 'Itens' }, { valor: 'compras', rotulo: 'Compras' }, { valor: 'espacos', rotulo: 'Por espaço' }, { valor: 'cenarios', rotulo: 'Cenários' },
                { valor: 'sensibilidade', rotulo: 'Sensibilidade e risco' }, { valor: 'premissas', rotulo: 'Premissas' },
              ]} />
            </div>

            {aba === 'itens' && <Itens d={data} aoEditar={setItemEditado} aoComprar={(i) => setCompra({ item_id: i.id })} />}
            {aba === 'compras' && <AbaCompras d={data} />}
            {aba === 'espacos' && <PorEspaco />}
            {aba === 'cenarios' && <Cenarios d={data} />}
            {aba === 'sensibilidade' && <Sensibilidade d={data} variacao={variacao} setVariacao={setVariacao} />}
            {aba === 'premissas' && <Premissas d={data} />}
          </div>
        )}
      </div>
      {data && <FormItem item={itemEditado} categorias={data.categorias} aoFechar={() => setItemEditado(null)} />}
      {data && <ModalCompra compra={compra} itens={data.itens} aoFechar={() => setCompra(null)} />}
    </div>
  )
}

function Kpi({ rotulo, valor, detalhe }: { rotulo: string; valor: ReactNode; detalhe: string }) {
  return (
    <div className="cartao px-4 py-3.5 anim-surgir">
      <p className="text-[0.78rem] text-fraco">{rotulo}</p>
      <p className="mt-1 text-[1.45rem] font-semibold tabular-nums tracking-tight">{valor}</p>
      <p className="truncate text-[0.75rem] text-fraco">{detalhe}</p>
    </div>
  )
}

// --- Itens --------------------------------------------------------------------
function Itens({ d, aoEditar, aoComprar }: { d: DadosOrcamento; aoEditar: (i: Partial<ItemOrcamento>) => void; aoComprar: (i: ItemOrcamento) => void }) {
  const [busca, setBusca] = useState('')
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const entrada = useRef<HTMLInputElement>(null)

  const grupos = useMemo(() => {
    const termo = busca.toLowerCase()
    const filtrados = d.itens.filter((i) => !termo || `${i.item} ${i.fonte ?? ''} ${i.observacoes ?? ''}`.toLowerCase().includes(termo))
    return d.capex_por_categoria.map((c) => ({ ...c, itens: filtrados.filter((i) => i.categoria === c.categoria) })).filter((g) => g.itens.length)
  }, [d, busca])

  const duplicar = async (i: ItemOrcamento) => { await api.post(`/orcamento/itens/${i.id}/duplicar`); invalidar.orcamento(); avisar('Item duplicado') }
  const excluir = (i: ItemOrcamento) => mover(`/orcamento/itens/${i.id}`, `“${i.item}”`)
  const importar = async (f: File) => {
    try { const r = await api.enviar<{ importados: number }>('/orcamento/importar', f); invalidar.orcamento(); avisar(`${r.importados} itens importados`) } catch (e) { erro(e) }
  }

  if (!d.itens.length) {
    return (
      <div className="cartao">
        <Vazio icone={<Wallet size={24} />} titulo="Nenhum item ainda" texto="Cadastre equipamentos e insumos com preço e consumo — o custo de operação é calculado sozinho."
          acao={<div className="flex gap-2"><Botao variante="primario" icone={<Plus size={15} />} onClick={() => aoEditar({ quantidade: 1, unidade: 'un', categoria: 'estrutura' })}>Novo item</Botao>
            <Botao icone={<Upload size={15} />} onClick={() => entrada.current?.click()}>Importar CSV</Botao></div>} />
        <input ref={entrada} type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = '' }} />
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_300px]">
      <div className="cartao overflow-hidden">
        <div className="flex items-center gap-2 border-b border-linha p-3">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fraco" />
            <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar itens…" className="!h-8 pl-8" />
          </div>
          <Botao pequeno icone={<Upload size={13} />} onClick={() => entrada.current?.click()}>Importar</Botao>
          <Botao pequeno variante="primario" icone={<Plus size={14} />} onClick={() => aoEditar({ quantidade: 1, unidade: 'un', categoria: 'estrutura' })}>Item</Botao>
          <input ref={entrada} type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = '' }} />
        </div>
        <table className="w-full text-[0.87rem]">
          <thead>
            <tr className="text-left text-[0.75rem] text-fraco">
              <th className="px-4 py-2 font-medium">Item</th>
              <th className="px-2 py-2 text-right font-medium">Qtd.</th>
              <th className="hidden px-2 py-2 text-right font-medium md:table-cell">Preço un.</th>
              <th className="px-2 py-2 text-right font-medium">Subtotal</th>
              <th className="hidden px-2 py-2 text-right font-medium lg:table-cell">kWh/mês</th>
              <th className="w-[124px]" />
            </tr>
          </thead>
          {grupos.map((g) => (
            <tbody key={g.categoria}>
              <tr>
                <td colSpan={6} className="border-t border-linha bg-white/[0.02] px-4 py-1.5">
                  <div className="flex items-center justify-between text-[0.78rem]">
                    <span className="font-semibold uppercase tracking-wider text-suave">{g.rotulo}</span>
                    <span className="tabular-nums text-fraco">{reais(g.valor)} · {Math.round((100 * g.valor) / (d.capex_total || 1))}%</span>
                  </div>
                </td>
              </tr>
              {g.itens.map((i) => (
                <tr key={i.id} onDoubleClick={() => aoEditar(i)} className="group border-t border-linha/50 hover:bg-white/[0.025]">
                  <td className="px-4 py-2">
                    <p className="flex items-center gap-2 font-medium">{i.item}<SituacaoItem i={i} onClick={() => aoComprar(i)} /></p>
                    <p className="line-clamp-1 text-[0.75rem] text-fraco">{[i.fonte, i.data_cotacao && `cotado em ${dataCurta(i.data_cotacao)}`, i.preco_pago != null && `pago ${reais(i.preco_pago, true)}/un.`].filter(Boolean).join(' · ') || 'sem fonte de cotação'}</p>
                  </td>
                  <td className="px-2 text-right tabular-nums">{numero(i.quantidade)} <span className="text-fraco">{i.unidade}</span></td>
                  <td className="hidden px-2 text-right tabular-nums md:table-cell">{reais(i.preco_unitario, true)}</td>
                  <td className="px-2 text-right font-medium tabular-nums">{reais(i.subtotal)}</td>
                  <td className="hidden px-2 text-right tabular-nums text-suave lg:table-cell">{i.kwh_mes ? numero(i.kwh_mes) : '—'}</td>
                  <td className="pr-2">
                    <div className="flex justify-end opacity-40 transition-opacity group-hover:opacity-100">
                      <BotaoIcone titulo="Registrar compra" onClick={() => aoComprar(i)}><ShoppingCart size={14} /></BotaoIcone>
                      <BotaoIcone titulo="Editar" onClick={() => aoEditar(i)}><Pencil size={14} /></BotaoIcone>
                      <BotaoIcone titulo="Duplicar" onClick={() => duplicar(i)}><Copy size={14} /></BotaoIcone>
                      <BotaoIcone titulo="Excluir" onClick={() => excluir(i)}><Trash2 size={14} /></BotaoIcone>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr className="border-t border-linha-forte">
              <td className="px-4 py-3 font-semibold" colSpan={2}>Total</td>
              <td className="hidden md:table-cell" />
              <td className="px-2 text-right font-semibold tabular-nums">{reais(d.capex_total)}</td>
              <td className="hidden px-2 text-right tabular-nums text-suave lg:table-cell">{numero(d.energia_kwh_mes)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-col gap-4">
        <Cartao titulo="Onde vai o investimento" subtitulo="Participação de cada categoria no CAPEX.">
          <Barras itens={d.capex_por_categoria.map((c) => ({ rotulo: c.rotulo, valor: c.valor }))} total={d.capex_total} />
        </Cartao>
        <Cartao titulo="Custo mensal de operação" subtitulo="De onde vem o OPEX de cada mês.">
          <Barras itens={Object.entries(COMPONENTES).map(([k, rotulo]) => ({ rotulo, valor: d.opex[k as keyof typeof d.opex] })).filter((c) => c.valor > 0).sort((a, b) => b.valor - a.valor)} total={d.opex.total} />
        </Cartao>
      </div>
    </div>
  )
}

function Barras({ itens, total }: { itens: { rotulo: string; valor: number }[]; total: number }) {
  return (
    <div className="flex flex-col gap-2.5">
      {itens.map((i) => (
        <div key={i.rotulo} title={`${i.rotulo}: ${reais(i.valor)}`}>
          <div className="mb-1 flex justify-between text-[0.82rem]"><span>{i.rotulo}</span><span className="tabular-nums text-fraco">{reais(i.valor)}</span></div>
          <div className="h-[6px] rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-[#d6803f]" style={{ width: `${Math.max(2, (100 * i.valor) / (total || 1))}%` }} /></div>
        </div>
      ))}
    </div>
  )
}

function FormItem({ item, categorias, aoFechar }: { item: Partial<ItemOrcamento> | null; categorias: Record<string, string>; aoFechar: () => void }) {
  const [f, setF] = useState<Partial<ItemOrcamento>>({})
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()
  useEffect(() => { if (item) setF(item) }, [item])
  const num = (k: keyof ItemOrcamento) => ({
    type: 'number', step: 'any', value: (f[k] as number | null | undefined) ?? '',
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value === '' ? null : Number(e.target.value) }),
  })
  const txt = (k: keyof ItemOrcamento) => ({ value: (f[k] as string | null | undefined) ?? '', onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })

  async function salvar() {
    const corpo = {
      item: f.item?.trim(), categoria: f.categoria, quantidade: f.quantidade || 1, unidade: f.unidade || 'un', preco_unitario: f.preco_unitario ?? 0,
      data_cotacao: f.data_cotacao || null, fonte: f.fonte || null, vida_util_anos: f.vida_util_anos || null,
      potencia_w: f.potencia_w || null, horas_dia: f.horas_dia ?? null, observacoes: f.observacoes || null,
    }
    try {
      if (f.id) await api.patch(`/orcamento/itens/${f.id}`, corpo); else await api.post('/orcamento/itens', corpo)
      invalidar.orcamento(); avisar(f.id ? 'Item atualizado' : 'Item criado'); aoFechar()
    } catch (e) { erro(e) }
  }

  const subtotal = (f.quantidade ?? 0) * (f.preco_unitario ?? 0)
  return (
    <Modal aberto={!!item} aoFechar={aoFechar} titulo={f.id ? 'Editar item' : 'Novo item'} largura={600}
      rodape={<>
        <span className="mr-auto text-[0.85rem] text-suave">Subtotal: <b className="text-texto">{reais(subtotal)}</b></span>
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={salvar} disabled={!f.item?.trim()}>{f.id ? 'Salvar' : 'Criar item'}</Botao>
      </>}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-[1fr_200px] gap-3">
          <Rotulo texto="Item"><Campo {...txt('item')} placeholder="Ex.: Painel LED 240 W" /></Rotulo>
          <Rotulo texto="Categoria"><Seletor valor={f.categoria ?? 'outros'} aoMudar={(v) => setF({ ...f, categoria: v })} opcoes={Object.entries(categorias).map(([valor, rotulo]) => ({ valor, rotulo }))} /></Rotulo>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Rotulo texto="Quantidade"><Campo {...num('quantidade')} min={0} /></Rotulo>
          <Rotulo texto="Unidade"><Campo {...txt('unidade')} placeholder="un, m², kg" /></Rotulo>
          <Rotulo texto="Preço unitário (R$)"><Campo {...num('preco_unitario')} min={0} /></Rotulo>
        </div>
        <div className="grid grid-cols-[160px_1fr] gap-3">
          <Rotulo texto="Data da cotação"><Campo type="date" {...txt('data_cotacao')} className="[color-scheme:dark]" /></Rotulo>
          <Rotulo texto="Fonte" dica="loja, link ou fornecedor"><Campo {...txt('fonte')} /></Rotulo>
        </div>
        <fieldset className="rounded-xl border border-linha p-3.5">
          <legend className="px-1.5 text-[0.75rem] font-medium text-fraco">Consumo e depreciação (opcional)</legend>
          <div className="grid grid-cols-3 gap-3">
            <Rotulo texto="Potência (W)"><Campo {...num('potencia_w')} min={0} /></Rotulo>
            <Rotulo texto="Horas por dia"><Campo {...num('horas_dia')} min={0} max={24} /></Rotulo>
            <Rotulo texto="Vida útil (anos)"><Campo {...num('vida_util_anos')} min={0} /></Rotulo>
          </div>
        </fieldset>
        <Rotulo texto="Observações"><AreaTexto {...txt('observacoes')} rows={2} /></Rotulo>
      </div>
    </Modal>
  )
}

// --- Cenários -----------------------------------------------------------------
function Cenarios({ d }: { d: DadosOrcamento }) {
  const [editando, setEditando] = useState<Partial<Cenario> | null>(null)
  const invalidar = useInvalidar()
  const { erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const base = d.cenarios.find((c) => c.nome === 'Base') ?? d.cenarios[0]
  const tarifa = d.premissas.tarifa_kwh
  const tarifaAgua = d.premissas.tarifa_agua_m3

  async function salvar() {
    const { id, nome, descricao, fator_precos, fator_energia, ajuste_tarifa_kwh, ajuste_tarifa_agua } = editando!
    const corpo = { nome, descricao: descricao || null, fator_precos: fator_precos || 1, fator_energia: fator_energia || 1,
      ajuste_tarifa_kwh: ajuste_tarifa_kwh ?? 0, ajuste_tarifa_agua: ajuste_tarifa_agua ?? 0 }
    try { await (id ? api.patch(`/orcamento/cenarios/${id}`, corpo) : api.post('/orcamento/cenarios', corpo)); invalidar.orcamento(); setEditando(null) } catch (e) { erro(e) }
  }
  const excluir = (c: Cenario) => mover(`/orcamento/cenarios/${c.id}`, `O cenário “${c.nome}”`)
  const pct = (v: number) => `${v > 0 ? '+' : ''}${numero(v)}%`
  const n = (k: keyof Cenario) => ({ type: 'number', step: 'any', value: (editando?.[k] as number | null) ?? '', onChange: (e: { target: { value: string } }) => setEditando({ ...editando, [k]: e.target.value === '' ? null : Number(e.target.value) }) })

  return (
    <div className="flex flex-col gap-4">
      <Cartao titulo="Custo anual de operação por cenário" subtitulo="Compare o mesmo projeto sob condições diferentes de preços e consumo."
        acao={<Botao pequeno variante="primario" icone={<Plus size={14} />} onClick={() => setEditando({ fator_precos: 1, fator_energia: 1 })}>Cenário</Botao>}>
        <div className="h-[200px]">
          <ResponsiveContainer>
            <BarChart data={d.cenarios} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }} barCategoryGap={8}>
              <CartesianGrid {...grade} vertical horizontal={false} />
              <XAxis type="number" {...eixo} tickFormatter={(v) => reaisCompacto(v)} />
              <YAxis type="category" dataKey="nome" {...eixo} width={100} tick={{ fill: '#e9eeea', fontSize: 12.5 }} />
              <Tooltip {...dica} formatter={(v) => [reais(Number(v)), 'Custo anual']} />
              <Bar dataKey="custo_anual" fill="#4b8fdb" radius={[0, 4, 4, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Cartao>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {d.cenarios.map((c) => {
          const dif = base && c.id !== base.id ? ((c.custo_anual - base.custo_anual) / (base.custo_anual || 1)) * 100 : null
          return (
            <div key={c.id} className="cartao group p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold">{c.nome}</p>
                  <p className="text-[0.8rem] text-fraco">{c.descricao || `preços ×${c.fator_precos} · energia ×${c.fator_energia}`}</p>
                  <p className="mt-0.5 text-[0.76rem] text-fraco">Tarifa {c.ajuste_tarifa_kwh ? pct(c.ajuste_tarifa_kwh) : 'base'} · {reais(c.tarifa_kwh_efetiva, true)}/kWh</p>
                </div>
                <div className="flex opacity-40 group-hover:opacity-100">
                  <BotaoIcone titulo="Editar" onClick={() => setEditando(c)}><Pencil size={13} /></BotaoIcone>
                  <BotaoIcone titulo="Excluir" onClick={() => excluir(c)}><Trash2 size={13} /></BotaoIcone>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[0.82rem]">
                <div><p className="text-fraco">CAPEX</p><p className="font-medium tabular-nums">{reais(c.capex)}</p></div>
                <div><p className="text-fraco">OPEX/mês</p><p className="font-medium tabular-nums">{reais(c.opex_mensal)}</p></div>
              </div>
              <p className="mt-3 text-[1.2rem] font-semibold tabular-nums">{reais(c.custo_anual)}<span className="ml-1 text-[0.78rem] font-normal text-fraco">/ano</span></p>
              {dif != null && <p className={clsx('text-[0.78rem]', dif > 0 ? 'text-pessego' : 'text-verde')}>{dif > 0 ? '+' : ''}{dif.toFixed(0)}% em relação ao Base</p>}
            </div>
          )
        })}
      </div>
      <Modal aberto={!!editando} aoFechar={() => setEditando(null)} titulo={editando?.id ? 'Editar cenário' : 'Novo cenário'} largura={500}
        rodape={<><Botao variante="fantasma" onClick={() => setEditando(null)}>Cancelar</Botao><Botao variante="primario" disabled={!editando?.nome?.trim()} onClick={salvar}>Salvar</Botao></>}>
        {editando && (
          <div className="flex flex-col gap-4">
            <Rotulo texto="Nome"><Campo value={editando.nome ?? ''} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} placeholder="Ex.: Tarifa alta" /></Rotulo>
            <Rotulo texto="Descrição"><Campo value={editando.descricao ?? ''} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} /></Rotulo>
            <div className="grid grid-cols-2 gap-3">
              <Rotulo texto="Fator de preços" dica="1 = igual; 1,2 = +20%"><Campo {...n('fator_precos')} /></Rotulo>
              <Rotulo texto="Fator de energia" dica="consumo"><Campo {...n('fator_energia')} /></Rotulo>
              <Rotulo texto="Tarifa de energia (%)" dica={`sobre a base · ${reais(tarifa * (1 + (editando.ajuste_tarifa_kwh ?? 0) / 100), true)}/kWh`}><Campo {...n('ajuste_tarifa_kwh')} placeholder="0" /></Rotulo>
              <Rotulo texto="Tarifa de água (%)" dica={`sobre a base · ${reais(tarifaAgua * (1 + (editando.ajuste_tarifa_agua ?? 0) / 100), true)}/m³`}><Campo {...n('ajuste_tarifa_agua')} placeholder="0" /></Rotulo>
            </div>
            <p className="text-[0.8rem] text-fraco">As tarifas acompanham a premissa base: se a conta de luz mudar, todos os cenários mudam junto. Use +20 para 20% mais cara, −15 para 15% mais barata.</p>
          </div>
        )}
      </Modal>
    </div>
  )
}

// --- Sensibilidade ------------------------------------------------------------
function Sensibilidade({ d, variacao, setVariacao }: { d: DadosOrcamento; variacao: number; setVariacao: (v: number) => void }) {
  const base = d.custo_anual
  const maxDesvio = Math.max(1, ...d.tornado.map((t) => Math.max(Math.abs(t.alto - base), Math.abs(t.baixo - base))))
  const mc = d.monte_carlo
  const hist = mc.histograma.map((h) => ({ ...h, meio: (h.de + h.ate) / 2 }))
  return (
    <div className="flex flex-col gap-4">
      <div className="cartao flex flex-wrap items-center gap-4 px-5 py-4">
        <div className="flex-1">
          <p className="font-semibold">Incerteza das premissas: ±{Math.round(variacao * 100)}%</p>
          <p className="text-[0.83rem] text-fraco">Quanto cada premissa pode variar para mais ou para menos. Arraste para testar.</p>
        </div>
        <input type="range" min={0.05} max={0.5} step={0.05} value={variacao} onChange={(e) => setVariacao(Number(e.target.value))} className="w-64 accent-[var(--destaque)]" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Cartao titulo="O que mais pesa no custo (tornado)" subtitulo={`Cada barra mostra o custo anual se só aquela premissa variar ±${Math.round(variacao * 100)}%. As do topo merecem as cotações mais cuidadosas.`}>
          <div className="mt-1 flex flex-col gap-3">
            {d.tornado.map((t) => {
              const esq = (Math.min(t.baixo, t.alto) - base) / maxDesvio
              const dir = (Math.max(t.baixo, t.alto) - base) / maxDesvio
              return (
                <div key={t.parametro} title={`${t.rotulo}: ${reais(t.baixo)} a ${reais(t.alto)}`}>
                  <div className="mb-1 flex justify-between text-[0.82rem]"><span>{t.rotulo}</span><span className="tabular-nums text-fraco">± {reais(t.amplitude / 2)}</span></div>
                  <div className="relative h-3.5 rounded bg-white/[0.04]">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-linha-forte" />
                    <div className="absolute inset-y-0 rounded-l bg-[#4b8fdb]" style={{ right: '50%', width: `${Math.abs(esq) * 50}%` }} />
                    <div className="absolute inset-y-0 rounded-r bg-[#d6803f]" style={{ left: '50%', width: `${dir * 50}%` }} />
                  </div>
                </div>
              )
            })}
            <div className="mt-1 flex justify-center gap-4 text-[0.75rem] text-fraco">
              <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-[#4b8fdb]" />premissa menor</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-3 rounded-sm bg-[#d6803f]" />premissa maior</span>
              <span>centro = {reais(base)}</span>
            </div>
          </div>
        </Cartao>

        <Cartao titulo="Simulação de risco (Monte Carlo)" subtitulo={`${mc.amostras.toLocaleString('pt-BR')} combinações aleatórias de todas as premissas juntas. Em 90% delas o custo anual ficou entre ${reais(mc.p5)} e ${reais(mc.p95)}.`}>
          <div className="h-[220px]">
            <ResponsiveContainer>
              <BarChart data={hist} margin={{ top: 18, right: 8, left: -18, bottom: 0 }} barCategoryGap={1}>
                <CartesianGrid {...grade} />
                <XAxis dataKey="meio" type="number" domain={['dataMin', 'dataMax']} {...eixo} tickFormatter={(v) => reaisCompacto(v)} />
                <YAxis {...eixo} />
                <Tooltip {...dica} labelFormatter={(_, p) => p?.[0] ? `${reais(p[0].payload.de)} – ${reais(p[0].payload.ate)}` : ''} formatter={(v) => [`${v} simulações`, '']} />
                <Bar dataKey="n" fill={CORES_GRAFICO[4]} radius={[3, 3, 0, 0]} />
                <ReferenceLine x={mc.p5} stroke="#a3ada6" strokeDasharray="3 3" label={{ value: 'P5', fill: '#a3ada6', fontSize: 11, position: 'top' }} />
                <ReferenceLine x={mc.p50} stroke="#e9eeea" label={{ value: 'mediana', fill: '#e9eeea', fontSize: 11, position: 'top' }} />
                <ReferenceLine x={mc.p95} stroke="#a3ada6" strokeDasharray="3 3" label={{ value: 'P95', fill: '#a3ada6', fontSize: 11, position: 'top' }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[0.8rem]">
            <div className="rounded-xl bg-white/[0.03] py-2"><p className="text-fraco">Otimista (P5)</p><p className="font-semibold tabular-nums">{reais(mc.p5)}</p></div>
            <div className="rounded-xl bg-white/[0.03] py-2"><p className="text-fraco">Provável</p><p className="font-semibold tabular-nums">{reais(mc.p50)}</p></div>
            <div className="rounded-xl bg-white/[0.03] py-2"><p className="text-fraco">Pessimista (P95)</p><p className="font-semibold tabular-nums">{reais(mc.p95)}</p></div>
          </div>
        </Cartao>
      </div>
    </div>
  )
}

// --- Premissas ----------------------------------------------------------------
function Premissas({ d }: { d: DadosOrcamento }) {
  const [valores, setValores] = useState(d.premissas)
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()
  const alterado = PREMISSAS.some((p) => valores[p.chave] !== d.premissas[p.chave])
  const salvar = async () => {
    try { await api.put('/orcamento/premissas', valores); invalidar.orcamento(); avisar('Premissas salvas') } catch (e) { erro(e) }
  }
  return (
    <Cartao titulo="Premissas de operação" subtitulo="Valores usados no cálculo do custo mensal. Substitua os exemplos por dados reais (conta de luz, SABESP/concessionária local, cotações)."
      acao={<Botao variante="primario" disabled={!alterado} onClick={salvar}>Salvar premissas</Botao>}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
        {PREMISSAS.map((p) => (
          <Rotulo key={p.chave} texto={p.rotulo} dica={p.unidade}>
            <Campo type="number" step={p.passo} min={0} value={valores[p.chave] ?? 0} onChange={(e) => setValores({ ...valores, [p.chave]: Number(e.target.value) })} />
          </Rotulo>
        ))}
      </div>
    </Cartao>
  )
}
