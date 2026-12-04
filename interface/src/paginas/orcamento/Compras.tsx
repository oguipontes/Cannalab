// Compras: o que foi comprado de cada item, por quanto e para qual espaço.
// O preço pago (com frete) passa a valer nos custos dos espaços da Simulação.
import clsx from 'clsx'
import { Pencil, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, BotaoIcone, Campo, Cartao, Modal, Rotulo, Seletor, Vazio } from '../../componentes/ui'
import { api } from '../../lib/api'
import { useInvalidar } from '../../lib/consultas'
import { dataCurta, numero, reais } from '../../lib/formato'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { useEspacos } from '../../lib/simulacao'
import type { Compra, ItemOrcamento, Orcamento } from '../../lib/tipos'

const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD no fuso local

const useCompras = (filtro?: { item_id?: number; espaco_id?: number }) =>
  useQuery({ queryKey: ['orcamento', 'compras', filtro ?? {}], queryFn: () => api.get<Compra[]>('/orcamento/compras', filtro) })

/** Selo "comprado / 1 de 2 / a comprar" de um item. */
export function SituacaoItem({ i, onClick }: { i: ItemOrcamento; onClick?: () => void }) {
  const cor = i.situacao === 'comprado' ? 'bg-verde/15 text-verde' : i.situacao === 'parcial' ? 'bg-amarelo/15 text-amarelo' : 'bg-white/[0.05] text-fraco'
  const texto = i.situacao === 'comprado' ? 'Comprado' : i.situacao === 'parcial' ? `${numero(i.comprado)} de ${numero(i.quantidade)}` : 'A comprar'
  return (
    <button type="button" onClick={onClick} title={i.compras ? `${i.compras} compra(s) · pago ${reais(i.gasto)}` : 'Registrar compra'}
      className={clsx('inline-flex h-[18px] items-center gap-1 rounded-full px-1.5 text-[0.7rem] font-medium transition-opacity hover:opacity-80', cor)}>
      <ShoppingCart size={10} />{texto}
    </button>
  )
}

export function ModalCompra({ compra, itens, aoFechar }: { compra: Partial<Compra> | null; itens: ItemOrcamento[]; aoFechar: () => void }) {
  const [f, setF] = useState<Partial<Compra>>({})
  const { data: espacos } = useEspacos()
  const invalidar = useInvalidar()
  const { avisar, erro } = useAvisos()
  const item = itens.find((i) => i.id === f.item_id)
  useEffect(() => {
    if (!compra) return
    const it = itens.find((i) => i.id === compra.item_id)
    setF({ data: hoje(), quantidade: it ? Math.max(1, it.quantidade - it.comprado) : 1, preco_unitario: it?.preco_unitario, frete: 0, ...compra })
  }, [compra, itens])

  const n = (k: 'quantidade' | 'preco_unitario' | 'frete') => ({
    type: 'number', step: 'any', min: 0, value: f[k] ?? '',
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value === '' ? undefined : Number(e.target.value) }),
  })
  const total = (f.quantidade ?? 0) * (f.preco_unitario ?? 0) + (f.frete ?? 0)

  async function salvar() {
    const corpo = { item_id: f.item_id, espaco_id: f.espaco_id ?? null, data: f.data, loja: f.loja || null, quantidade: f.quantidade || 1,
      preco_unitario: f.preco_unitario ?? null, frete: f.frete ?? 0, observacoes: f.observacoes || null }
    try {
      if (f.id) await api.patch(`/orcamento/compras/${f.id}`, corpo); else await api.post('/orcamento/compras', corpo)
      invalidar.orcamento(); avisar(f.id ? 'Compra atualizada' : 'Compra registrada'); aoFechar()
    } catch (e) { erro(e) }
  }

  return (
    <Modal aberto={!!compra} aoFechar={aoFechar} titulo={f.id ? 'Editar compra' : 'Registrar compra'} largura={560}
      rodape={<>
        <span className="mr-auto text-[0.85rem] text-suave">Total pago: <b className="text-texto">{reais(total)}</b></span>
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={salvar} disabled={!f.item_id || !f.data}>{f.id ? 'Salvar' : 'Registrar'}</Botao>
      </>}>
      <div className="flex flex-col gap-4">
        <Rotulo texto="Item do Orçamento">
          <Seletor valor={String(f.item_id ?? '')} aoMudar={(v) => { const it = itens.find((i) => i.id === Number(v)); setF({ ...f, item_id: Number(v), preco_unitario: it?.preco_unitario, quantidade: it ? Math.max(1, it.quantidade - it.comprado) : 1 }) }}
            opcoes={[{ valor: '', rotulo: 'Escolha o item…' }, ...itens.map((i) => ({ valor: String(i.id), rotulo: `${i.item}${i.situacao === 'comprado' ? ' (já comprado)' : ''}` }))]} />
        </Rotulo>
        {item && <p className="-mt-2 text-[0.8rem] text-fraco">Cotado a {reais(item.preco_unitario, true)} · {numero(item.comprado)} de {numero(item.quantidade)} {item.unidade} já comprados</p>}
        <div className="grid grid-cols-[150px_1fr] gap-3">
          <Rotulo texto="Data"><Campo type="date" value={f.data?.slice(0, 10) ?? ''} onChange={(e) => setF({ ...f, data: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
          <Rotulo texto="Loja" dica="onde comprou"><Campo value={f.loja ?? ''} onChange={(e) => setF({ ...f, loja: e.target.value })} placeholder="Ex.: Mercado Livre, loja do bairro" /></Rotulo>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Rotulo texto="Quantidade"><Campo {...n('quantidade')} /></Rotulo>
          <Rotulo texto="Preço pago (R$/un.)"><Campo {...n('preco_unitario')} /></Rotulo>
          <Rotulo texto="Frete (R$)"><Campo {...n('frete')} /></Rotulo>
        </div>
        <Rotulo texto="Para qual espaço" dica="opcional — aparece no Diário dele">
          <Seletor valor={String(f.espaco_id ?? '')} aoMudar={(v) => setF({ ...f, espaco_id: v ? Number(v) : null })}
            opcoes={[{ valor: '', rotulo: 'Nenhum em especial' }, ...(espacos ?? []).map((e) => ({ valor: String(e.id), rotulo: e.nome }))]} />
        </Rotulo>
        <Rotulo texto="Observações"><AreaTexto rows={2} value={f.observacoes ?? ''} onChange={(e) => setF({ ...f, observacoes: e.target.value })} placeholder="Garantia, número do pedido…" /></Rotulo>
      </div>
    </Modal>
  )
}

/** Aba "Compras" do Orçamento. */
export function AbaCompras({ d }: { d: Orcamento }) {
  const { data: compras } = useCompras()
  const [editando, setEditando] = useState<Partial<Compra> | null>(null)
  const mover = useMoverParaLixeira()
  const porMes = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of compras ?? []) m.set(c.data.slice(0, 7), (m.get(c.data.slice(0, 7)) ?? 0) + c.total)
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [compras])
  const faltam = d.itens.filter((i) => i.situacao !== 'comprado')

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]">
      <Cartao titulo="Compras registradas" semPadding subtitulo="O preço pago (com frete) substitui o cotado nos custos dos espaços."
        acao={<Botao pequeno variante="primario" icone={<Plus size={14} />} onClick={() => setEditando({})} disabled={!d.itens.length}>Compra</Botao>}>
        {!compras?.length ? (
          <Vazio icone={<ShoppingCart size={22} />} titulo="Nenhuma compra registrada" texto={d.itens.length ? 'Quando comprar um item do orçamento, registre aqui o que pagou de verdade.' : 'Cadastre itens no orçamento primeiro.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[0.86rem]">
              <thead>
                <tr className="text-left text-[0.74rem] text-fraco">
                  <th className="px-[18px] py-2 font-medium">Data</th><th className="px-2 py-2 font-medium">Item</th>
                  <th className="px-2 py-2 text-right font-medium">Qtd.</th><th className="px-2 py-2 text-right font-medium">Preço un.</th>
                  <th className="px-2 py-2 text-right font-medium">Total</th><th className="w-[80px]" />
                </tr>
              </thead>
              <tbody>
                {compras.map((c) => (
                  <tr key={c.id} className="group border-t border-linha" onDoubleClick={() => setEditando(c)}>
                    <td className="px-[18px] py-2 tabular-nums text-suave">{dataCurta(c.data)}</td>
                    <td className="px-2 py-2">
                      <p>{c.item}</p>
                      <p className="text-[0.74rem] text-fraco">{[c.loja, c.espaco && `para ${c.espaco}`, c.frete ? `frete ${reais(c.frete)}` : null].filter(Boolean).join(' · ') || '—'}</p>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{numero(c.quantidade)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{reais(c.preco_unitario, true)}</td>
                    <td className="px-2 py-2 text-right font-medium tabular-nums">{reais(c.total)}</td>
                    <td className="pr-2">
                      <div className="flex justify-end opacity-40 group-hover:opacity-100">
                        <BotaoIcone titulo="Editar" onClick={() => setEditando(c)}><Pencil size={13} /></BotaoIcone>
                        <BotaoIcone titulo="Excluir" onClick={() => mover(`/orcamento/compras/${c.id}`, 'A compra')}><Trash2 size={13} /></BotaoIcone>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
      <div className="flex flex-col gap-4">
        <Cartao titulo="Andamento das compras">
          <div className="flex flex-col gap-2 text-[0.88rem]">
            <Linha rotulo="Já pago" valor={reais(d.compras.gasto)} />
            <Linha rotulo="Falta comprar (cotado)" valor={reais(d.compras.falta)} />
            <Linha rotulo="Itens comprados" valor={`${d.compras.itens_comprados} de ${d.itens.length}`} />
            {d.compras.economia !== 0 && <Linha rotulo={d.compras.economia > 0 ? 'Economia sobre a cotação' : 'Acima da cotação'} valor={reais(Math.abs(d.compras.economia))}
              cor={d.compras.economia > 0 ? 'text-verde' : 'text-pessego'} />}
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/[0.05]">
              <div className="h-full rounded-full bg-verde" style={{ width: `${(100 * d.compras.gasto) / ((d.compras.gasto + d.compras.falta) || 1)}%` }} />
            </div>
          </div>
        </Cartao>
        {porMes.length > 0 && (
          <Cartao titulo="Gasto por mês">
            <div className="flex flex-col gap-1.5 text-[0.85rem]">
              {porMes.map(([mes, v]) => <Linha key={mes} rotulo={new Date(`${mes}-15`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })} valor={reais(v)} />)}
            </div>
          </Cartao>
        )}
        {faltam.length > 0 && (
          <Cartao titulo="Falta comprar" subtitulo="Clique para registrar a compra.">
            <div className="flex flex-col">
              {faltam.slice(0, 12).map((i) => (
                <button key={i.id} type="button" onClick={() => setEditando({ item_id: i.id })}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[0.85rem] hover:bg-white/[0.04]">
                  <span className="truncate">{i.item}</span><span className="shrink-0 tabular-nums text-fraco">{reais(i.falta)}</span>
                </button>
              ))}
              {faltam.length > 12 && <p className="px-2 pt-1 text-[0.78rem] text-fraco">e mais {faltam.length - 12}…</p>}
            </div>
          </Cartao>
        )}
      </div>
      <ModalCompra compra={editando} itens={d.itens} aoFechar={() => setEditando(null)} />
    </div>
  )
}

function Linha({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return <div className="flex justify-between gap-3"><span className="text-suave first-letter:uppercase">{rotulo}</span><span className={clsx('tabular-nums font-medium', cor)}>{valor}</span></div>
}
