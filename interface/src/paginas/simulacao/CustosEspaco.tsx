// Custos de um espaço: investimento, custo mensal, por ciclo, por grama e por
// planta, itens alocados (ligados ou não ao Orçamento) e o que ainda falta.
// Usado na aba Custos da Simulação e na aba "Por espaço" do Orçamento.
import { Plus, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { Botao, Cartao, Seletor } from '../../componentes/ui'
import { api } from '../../lib/api'
import { reais } from '../../lib/formato'
import { CORES_GRAFICO } from '../../lib/graficos'
import { type Analise, type Catalogo, type ItemCusto, fmt, useInvalidarSimulacao } from '../../lib/simulacao'
import type { Orcamento } from '../../lib/tipos'
import { Avisos } from './Analise'

const COMPONENTES: [keyof Analise['custos']['mensal'], string][] = [
  ['energia', 'Energia'], ['agua', 'Água'], ['insumos', 'Insumos'], ['manutencao', 'Manutenção'], ['depreciacao', 'Depreciação'],
]

function Kpi({ rotulo, valor, detalhe }: { rotulo: string; valor: ReactNode; detalhe?: string }) {
  return (
    <div className="cartao px-4 py-3 anim-surgir">
      <p className="text-[0.76rem] text-fraco">{rotulo}</p>
      <p className="mt-0.5 text-[1.3rem] font-semibold tabular-nums tracking-tight">{valor}</p>
      {detalhe && <p className="truncate text-[0.73rem] text-fraco">{detalhe}</p>}
    </div>
  )
}

/** Barras horizontais com rótulo e valor sempre visíveis. */
function Barras({ itens, formato }: { itens: { rotulo: string; valor: number; cor: string }[]; formato: (v: number) => string }) {
  const max = Math.max(...itens.map((i) => i.valor), 1)
  const total = itens.reduce((s, i) => s + i.valor, 0) || 1
  return (
    <div className="flex flex-col gap-2.5">
      {itens.map((i) => (
        <div key={i.rotulo} title={`${i.rotulo}: ${formato(i.valor)} (${Math.round((100 * i.valor) / total)}%)`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[0.85rem]">
            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: i.cor }} />{i.rotulo}</span>
            <span className="tabular-nums text-suave">{formato(i.valor)}<span className="ml-1.5 text-[0.74rem] text-fraco">{Math.round((100 * i.valor) / total)}%</span></span>
          </div>
          <div className="h-[6px] w-full rounded-full bg-white/[0.05]"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max((100 * i.valor) / max, i.valor ? 2 : 0)}%`, background: i.cor }} /></div>
        </div>
      ))}
    </div>
  )
}

export function CustosEspaco({ analise, cat, aoSugestao }: { analise: Analise; cat: Catalogo; aoSugestao?: (tipo: string) => void }) {
  const c = analise.custos
  const id = analise.espaco.id
  const { data: orcamento } = useQuery({ queryKey: ['orcamento', 0.2], queryFn: () => api.get<Orcamento>('/orcamento', { variacao: 0.2 }) })
  const invalidar = useInvalidarSimulacao()
  const { avisar, erro } = useAvisos()
  const faltando = analise.avisos.filter((a) => a.sugestao)

  const vincular = async (g: ItemCusto, itemId: number | null) => {
    try {
      await api.post(`/simulacao/espacos/${id}/vincular`, { objetos: g.objetos, item_id: itemId })
      invalidar({ espaco: true })
    } catch (e) { erro(e) }
  }
  const criarItem = async (g: ItemCusto) => {
    try {
      await api.post(`/simulacao/espacos/${id}/objetos/${g.objetos[0]}/item`)
      invalidar({ espaco: true }); avisar(`“${g.nome}” agora é um item do Orçamento`)
    } catch (e) { erro(e) }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi rotulo="Investimento" valor={reais(c.investimento)} detalhe={`${reais(c.investimento_m2)} por m²`} />
        <Kpi rotulo="Custo mensal" valor={reais(c.mensal.total)} detalhe="energia, água, insumos…" />
        <Kpi rotulo="Custo por ciclo" valor={reais(c.custo_ciclo)} detalhe={`${fmt(c.meses_ciclo, 1)} meses de cultivo`} />
        <Kpi rotulo="Custo por grama" valor={c.custo_grama ? reais(c.custo_grama, true) : '—'} detalhe="pela produção estimada" />
        <Kpi rotulo="Custo por planta" valor={c.custo_planta ? reais(c.custo_planta) : '—'} detalhe={`${analise.resumo.plantas} plantas no ciclo`} />
        <Kpi rotulo="Energia" valor={<span className="flex items-center gap-1"><Zap size={16} className="text-amarelo" />{fmt(c.kwh_mes, 0)} kWh</span>} detalhe={`por mês · ${reais(c.tarifa_kwh, true)}/kWh`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Cartao titulo="Custo mensal" subtitulo="Para manter o espaço funcionando. Depreciação = investimento diluído na vida útil.">
          <Barras formato={(v) => reais(v)} itens={COMPONENTES.map(([k, rotulo], i) => ({ rotulo, valor: c.mensal[k], cor: CORES_GRAFICO[i] }))} />
        </Cartao>
        <Cartao titulo="Investimento por categoria" subtitulo="Onde está o dinheiro da montagem (consumíveis ficam no custo mensal).">
          {c.investimento_por_categoria.length
            ? <Barras formato={(v) => reais(v)} itens={c.investimento_por_categoria.map((x, i) => ({ rotulo: x.rotulo, valor: x.valor, cor: CORES_GRAFICO[i % CORES_GRAFICO.length] }))} />
            : <p className="text-[0.85rem] text-fraco">Nenhum equipamento na planta.</p>}
        </Cartao>
        <Cartao titulo="Energia por grupo" subtitulo="kWh por mês: luz pelo fotoperíodo; clima pelo quanto precisa trabalhar.">
          {c.energia_por_grupo.length
            ? <Barras formato={(v) => `${fmt(v, 0)} kWh`} itens={c.energia_por_grupo.map((x, i) => ({ rotulo: x.rotulo, valor: x.kwh_mes, cor: CORES_GRAFICO[i % CORES_GRAFICO.length] }))} />
            : <p className="text-[0.85rem] text-fraco">Nenhum equipamento elétrico.</p>}
        </Cartao>
      </div>

      <Cartao titulo="Itens alocados no espaço" semPadding
        subtitulo={!c.itens.length ? undefined : c.sem_item ? `${c.sem_item} ${c.sem_item === 1 ? 'objeto usa' : 'objetos usam'} preço de referência. Ligue-os a itens do Orçamento para usar os seus preços cotados.` : 'Todos os objetos estão ligados a itens do Orçamento.'}>
        {c.itens.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[0.86rem]">
              <thead>
                <tr className="text-left text-[0.74rem] text-fraco">
                  <th className="px-[18px] py-2 font-medium">Objeto</th>
                  <th className="px-2 py-2 text-right font-medium">Qtd.</th>
                  <th className="px-2 py-2 font-medium">Item do Orçamento</th>
                  <th className="px-2 py-2 text-right font-medium">Preço un.</th>
                  <th className="px-2 py-2 text-right font-medium">Subtotal</th>
                  <th className="px-[18px] py-2 text-right font-medium">kWh/mês</th>
                </tr>
              </thead>
              <tbody>
                {c.itens.map((g) => (
                  <tr key={g.objetos[0]} className="border-t border-linha">
                    <td className="px-[18px] py-2">
                      <p>{g.nome}</p>
                      <p className="text-[0.74rem] text-fraco">{cat.grupos[g.grupo]}{g.consumivel && ' · consumível (custo mensal)'}</p>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{g.quantidade}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1.5">
                        <Seletor valor={String(g.item_id ?? '')} aoMudar={(v) => vincular(g, v ? Number(v) : null)} className="!h-7 min-w-[180px] max-w-[260px] text-[0.8rem]"
                          opcoes={[{ valor: '', rotulo: 'Preço de referência' }, ...(orcamento?.itens ?? []).map((i) => ({ valor: String(i.id), rotulo: `${i.item} · ${reais(i.preco_unitario)}` }))]} />
                        {!g.item_id && <Botao pequeno variante="fantasma" icone={<Plus size={12} />} title="Criar um item no Orçamento com este preço" onClick={() => criarItem(g)}>Item</Botao>}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{reais(g.preco)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{g.consumivel ? <span className="text-fraco">{reais(g.mensal_insumo * g.quantidade)}/mês</span> : reais(g.subtotal)}</td>
                    <td className="px-[18px] py-2 text-right tabular-nums text-suave">{g.kwh_mes ? fmt(g.kwh_mes, 0) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="px-[18px] pb-4 text-[0.85rem] text-fraco">Coloque objetos na planta para ver os custos.</p>}
      </Cartao>

      {faltando.length > 0 && <Avisos avisos={faltando} cat={cat} aoSugestao={aoSugestao} titulo="Itens faltando" />}
    </div>
  )
}
