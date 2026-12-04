// Lixeira: tudo o que foi excluído nos últimos 30 dias, para restaurar ou apagar de vez.
import clsx from 'clsx'
import {
  BookMarked, BookOpen, Box, Cpu, FileText, Flag, Hash, Highlighter, Image, ListChecks, NotebookPen, Ruler, Scale, Search, Shapes,
  ShoppingCart, SlidersHorizontal, Sprout, StickyNote, Trash2, Undo2, Wallet,
} from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { Botao, Cabecalho, Campo, Esqueleto, Vazio } from '../../componentes/ui'
import { api } from '../../lib/api'
import { relativo } from '../../lib/formato'
import type { ItemLixeira } from '../../lib/lixeira'

const TIPOS: Record<string, { rotulo: string; icone: ReactNode; rota?: (id: number) => string }> = {
  obra: { rotulo: 'Trabalho', icone: <BookOpen size={15} />, rota: (id) => `/biblioteca/${id}` },
  pdf: { rotulo: 'PDF', icone: <FileText size={15} /> },
  anotacao: { rotulo: 'Anotação', icone: <Highlighter size={15} /> },
  nota: { rotulo: 'Nota', icone: <StickyNote size={15} /> },
  nicho: { rotulo: 'Nicho', icone: <Shapes size={15} /> },
  etiqueta: { rotulo: 'Etiqueta', icone: <Hash size={15} /> },
  colecao: { rotulo: 'Coleção', icone: <BookMarked size={15} /> },
  marco: { rotulo: 'Marco', icone: <Flag size={15} />, rota: () => '/projeto' },
  tarefa: { rotulo: 'Tarefa', icone: <ListChecks size={15} />, rota: () => '/' },
  item: { rotulo: 'Item do orçamento', icone: <Wallet size={15} />, rota: () => '/orcamento' },
  compra: { rotulo: 'Compra', icone: <ShoppingCart size={15} />, rota: () => '/orcamento?aba=compras' },
  cenario: { rotulo: 'Cenário', icone: <SlidersHorizontal size={15} />, rota: () => '/orcamento' },
  espaco: { rotulo: 'Espaço', icone: <Box size={15} />, rota: (id) => `/simulacao?espaco=${id}` },
  planta: { rotulo: 'Planta', icone: <Sprout size={15} />, rota: () => '/inventario' },
  lote: { rotulo: 'Lote colhido', icone: <Scale size={15} />, rota: () => '/inventario' },
  medicao: { rotulo: 'Medição', icone: <Ruler size={15} /> },
  registro: { rotulo: 'Registro do diário', icone: <NotebookPen size={15} />, rota: () => '/diario' },
  foto: { rotulo: 'Foto', icone: <Image size={15} />, rota: () => '/diario' },
  placa: { rotulo: 'Placa de sensores', icone: <Cpu size={15} />, rota: () => '/sensores' },
}

/** "excluido_em" vem do SQLite em UTC, sem fuso. */
const utc = (s: string) => new Date(`${s.replace(' ', 'T')}Z`)

export default function Lixeira() {
  const { data, isLoading } = useQuery({ queryKey: ['lixeira'], queryFn: () => api.get<{ itens: ItemLixeira[]; dias: number }>('/lixeira') })
  const [busca, setBusca] = useState('')
  const [tipo, setTipo] = useState<string | null>(null)
  const cliente = useQueryClient()
  const navegar = useNavigate()
  const { avisar, erro, confirmar } = useAvisos()

  const itens = useMemo(() => (data?.itens ?? []).filter((i) => (!tipo || i.tipo === tipo)
    && (!busca || `${i.titulo} ${i.detalhe ?? ''}`.toLowerCase().includes(busca.toLowerCase()))), [data, busca, tipo])
  const tipos = useMemo(() => [...new Set((data?.itens ?? []).map((i) => i.tipo))], [data])

  const restaurar = async (i: ItemLixeira) => {
    try {
      const r = await api.post<{ tipo: string; id: number }>(`/lixeira/${i.id}/restaurar`)
      cliente.invalidateQueries()
      const rota = TIPOS[r.tipo]?.rota?.(r.id)
      avisar(`“${i.titulo}” restaurado`, 'sucesso', rota ? { rotulo: 'Abrir', fazer: () => navegar(rota) } : undefined)
    } catch (e) { erro(e) }
  }
  const apagar = async (i: ItemLixeira) => {
    if (!(await confirmar({ titulo: `Apagar “${i.titulo}” de vez?`, texto: 'Não será mais possível recuperar.', confirmar: 'Apagar de vez', perigo: true }))) return
    await api.delete(`/lixeira/${i.id}`).catch(erro); cliente.invalidateQueries({ queryKey: ['lixeira'] })
  }
  const esvaziar = async () => {
    if (!(await confirmar({ titulo: 'Esvaziar a Lixeira?', texto: `${data?.itens.length} itens serão apagados de vez, com seus PDFs e fotos. Não dá para desfazer.`, confirmar: 'Esvaziar', perigo: true }))) return
    const r = await api.delete<{ apagados: number }>('/lixeira'); cliente.invalidateQueries({ queryKey: ['lixeira'] }); avisar(`${r.apagados} itens apagados`)
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[900px] px-8 py-8">
        <Cabecalho titulo="Lixeira" subtitulo={`O que você exclui fica aqui por ${data?.dias ?? 30} dias. Restaurar devolve tudo como estava, com as ligações.`}
          acoes={data?.itens.length ? <Botao variante="perigo" icone={<Trash2 size={15} />} onClick={esvaziar}>Esvaziar</Botao> : undefined} />
        {isLoading ? <Esqueleto className="h-60 !rounded-2xl" /> : !data?.itens.length ? (
          <div className="cartao"><Vazio icone={<Trash2 size={24} />} titulo="A Lixeira está vazia" texto="Trabalhos, espaços, registros, itens e o que mais você excluir aparece aqui." /></div>
        ) : (
          <div className="cartao overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-linha p-3">
              <div className="relative min-w-[200px] flex-1">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fraco" />
                <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar na lixeira…" className="!h-8 pl-8" />
              </div>
              <div className="flex flex-wrap gap-1">
                <Filtro ativo={!tipo} onClick={() => setTipo(null)}>Tudo · {data.itens.length}</Filtro>
                {tipos.map((t) => <Filtro key={t} ativo={tipo === t} onClick={() => setTipo(tipo === t ? null : t)}>{TIPOS[t]?.rotulo ?? t}</Filtro>)}
              </div>
            </div>
            {itens.map((i) => {
              const restam = Math.max(0, Math.ceil((utc(i.expira_em).getTime() - Date.now()) / 86_400_000))
              return (
                <div key={i.id} className="group flex items-center gap-3 border-b border-linha px-4 py-2.5 last:border-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-suave">{TIPOS[i.tipo]?.icone ?? <Trash2 size={15} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.92rem]">{i.titulo}</p>
                    <p className="truncate text-[0.76rem] text-fraco">
                      {TIPOS[i.tipo]?.rotulo ?? i.tipo}{i.detalhe && ` · ${i.detalhe}`} · excluído {relativo(utc(i.excluido_em).toISOString())}
                    </p>
                  </div>
                  <span className={clsx('shrink-0 text-[0.75rem] tabular-nums', restam <= 3 ? 'text-pessego' : 'text-fraco')} title={`Apagado de vez em ${utc(i.expira_em).toLocaleDateString('pt-BR')}`}>
                    {restam === 0 ? 'hoje' : `${restam} ${restam === 1 ? 'dia' : 'dias'}`}
                  </span>
                  <Botao pequeno icone={<Undo2 size={13} />} onClick={() => restaurar(i)}>Restaurar</Botao>
                  <button type="button" onClick={() => apagar(i)} title="Apagar de vez" className="rounded-md p-1.5 text-fraco opacity-40 hover:text-vermelho group-hover:opacity-100"><Trash2 size={14} /></button>
                </div>
              )
            })}
            {!itens.length && <p className="p-6 text-center text-[0.88rem] text-fraco">Nada encontrado com esse filtro.</p>}
          </div>
        )}
      </div>
    </div>
  )
}

function Filtro({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={clsx('h-7 rounded-full border px-2.5 text-[0.78rem] transition-colors',
      ativo ? 'border-destaque/40 bg-destaque/14 text-texto' : 'border-linha text-suave hover:border-linha-forte')}>{children}</button>
  )
}
