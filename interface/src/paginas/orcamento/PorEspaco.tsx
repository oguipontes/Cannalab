// Orçamento › Por espaço: quanto cada espaço da Simulação custa para montar e manter.
import clsx from 'clsx'
import { Box, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Botao, Esqueleto, Vazio } from '../../componentes/ui'
import { api } from '../../lib/api'
import { reais } from '../../lib/formato'
import { type ComparacaoEspaco, useAnalise, useCatalogo } from '../../lib/simulacao'
import { CustosEspaco } from '../simulacao/CustosEspaco'

export function PorEspaco() {
  const { data } = useQuery({ queryKey: ['simulacao', 'painel'], queryFn: () => api.get<{ espacos: ComparacaoEspaco[] }>('/simulacao/painel') })
  const { data: cat } = useCatalogo()
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const espacos = data?.espacos ?? []
  const id = espacos.some((e) => e.id === escolhido) ? escolhido : espacos[0]?.id ?? null
  const { data: analise } = useAnalise(id)

  if (!data || !cat) return <Esqueleto className="h-60 !rounded-2xl" />
  if (!espacos.length) {
    return (
      <div className="cartao">
        <Vazio icone={<Box size={24} />} titulo="Nenhum espaço simulado" texto="Monte um espaço na Simulação: os objetos colocados nele aparecem aqui com o custo de montagem e de operação."
          acao={<Link to="/simulacao"><Botao variante="primario">Abrir a Simulação</Botao></Link>} />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {espacos.map((e) => (
          <button key={e.id} type="button" onClick={() => setEscolhido(e.id)}
            className={clsx('cartao min-w-[210px] shrink-0 px-4 py-3 text-left transition-colors', e.id === id ? '!border-destaque/50 bg-destaque/[0.06]' : 'hover:!border-linha-forte')}>
            <p className="truncate font-medium">{e.nome}</p>
            <p className="text-[0.75rem] text-fraco">{e.fase} · {e.plantas} plantas</p>
            <p className="mt-1.5 text-[0.85rem] tabular-nums">{reais(e.investimento)} <span className="text-fraco">+ {reais(e.mensal)}/mês</span></p>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <p className="text-[0.85rem] text-suave">Preços dos itens ligados vêm desta lista; os demais usam o preço de referência da Simulação. Tarifas e manutenção vêm das Premissas.</p>
        {id && <Link to={`/simulacao?espaco=${id}`}><Botao pequeno icone={<ExternalLink size={13} />}>Abrir na Simulação</Botao></Link>}
      </div>
      {analise && analise.espaco.id === id ? <CustosEspaco analise={analise} cat={cat} /> : <Esqueleto className="h-60 !rounded-2xl" />}
    </div>
  )
}
