// Painel de propriedades do objeto selecionado: medidas, dados técnicos,
// item do Orçamento e (nos vasos) a planta.
import { Copy, Link2, NotebookPen, Plus, RotateCcw, Sprout, Trash2 } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AreaTexto, Atalho, Botao, Campo, Rotulo, Seletor } from '../../componentes/ui'
import { api } from '../../lib/api'
import { reais } from '../../lib/formato'
import { type Catalogo, type Objeto, fmt, nomeObjeto } from '../../lib/simulacao'
import type { Orcamento } from '../../lib/tipos'

/** Campo numérico que aceita vírgula e só grava ao sair (ou Enter). */
export function CampoNumero({ valor, aoMudar, passo = 0.05, min, max, sufixo, placeholder, vazio }: {
  valor: number | null | undefined; aoMudar: (v: number | null) => void; passo?: number; min?: number; max?: number
  sufixo?: string; placeholder?: string; vazio?: boolean
}) {
  const [texto, setTexto] = useState('')
  const formatar = (v: number | null | undefined) => (v == null ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','))
  useEffect(() => setTexto(formatar(valor)), [valor])
  const gravar = () => {
    const limpo = texto.trim().replace(',', '.')
    if (!limpo) { if (vazio) aoMudar(null); else setTexto(formatar(valor)); return }
    let v = Number(limpo)
    if (Number.isNaN(v)) { setTexto(formatar(valor)); return }
    if (min != null) v = Math.max(min, v)
    if (max != null) v = Math.min(max, v)
    if (v !== valor) aoMudar(v)
    setTexto(formatar(v))
  }
  return (
    <div className="relative">
      <Campo value={texto} placeholder={placeholder} inputMode="decimal" onChange={(e) => setTexto(e.target.value)} onBlur={gravar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const atual = Number(texto.replace(',', '.')) || 0
            let v = Math.round((atual + (e.key === 'ArrowUp' ? 1 : -1) * passo * (e.shiftKey ? 10 : 1)) * 1000) / 1000
            if (min != null) v = Math.max(min, v)
            if (max != null) v = Math.min(max, v)
            setTexto(formatar(v)); aoMudar(v)
          }
        }}
        className={`!h-8 tabular-nums text-[0.87rem] ${sufixo ? 'pr-9' : ''}`} />
      {sufixo && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[0.75rem] text-fraco">{sufixo}</span>}
    </div>
  )
}

function Secao({ titulo, children, acao }: { titulo: string; children: ReactNode; acao?: ReactNode }) {
  return (
    <section className="border-b border-linha px-3.5 py-3">
      <div className="mb-2 flex items-center justify-between"><h4 className="text-[0.75rem] font-semibold uppercase tracking-wide text-fraco">{titulo}</h4>{acao}</div>
      {children}
    </section>
  )
}

interface Props {
  cat: Catalogo
  objetos: Objeto[]
  selecionados: string[]
  alturaEspaco: number
  aoAlterar: (id: string, campos: Partial<Objeto>) => void
  aoExcluir: () => void
  aoDuplicar: () => void
  aoCriarItem: (o: Objeto) => void
  espacoId?: number
}

export function Propriedades({ cat, objetos, selecionados, alturaEspaco, aoAlterar, aoExcluir, aoDuplicar, aoCriarItem, espacoId }: Props) {
  const { data: orcamento } = useQuery({ queryKey: ['orcamento', 0.2], queryFn: () => api.get<Orcamento>('/orcamento', { variacao: 0.2 }) })
  const sel = objetos.filter((o) => selecionados.includes(o.id))

  if (!sel.length) {
    return (
      <div className="flex flex-col gap-3 p-4 text-[0.84rem] text-suave">
        <p className="font-medium text-texto">Nenhum objeto selecionado</p>
        <p>Clique num item do catálogo (ou arraste-o) para colocá-lo na planta. Clique num objeto para editar.</p>
        <ul className="flex flex-col gap-1.5 text-[0.8rem]">
          {[['Arrastar', 'mover (encaixe de 5 cm)'], ['Alt', 'mover sem encaixe'], ['R', 'girar 90°'], ['Setas', 'empurrar 5 cm (Shift: 50 cm)'],
            ['Ctrl+D', 'duplicar'], ['Del', 'excluir'], ['Ctrl+Z', 'desfazer'], ['Shift+clique', 'selecionar vários']].map(([t, d]) => (
            <li key={t} className="flex items-center justify-between gap-2"><Atalho teclas={t} /><span className="text-right text-fraco">{d}</span></li>
          ))}
        </ul>
      </div>
    )
  }

  if (sel.length > 1) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <p className="font-medium">{sel.length} objetos selecionados</p>
        <p className="text-[0.84rem] text-suave">Arraste qualquer um deles para mover todos juntos.</p>
        <div className="flex gap-2">
          <Botao pequeno icone={<Copy size={13} />} onClick={aoDuplicar}>Duplicar</Botao>
          <Botao pequeno variante="perigo" icone={<Trash2 size={13} />} onClick={aoExcluir}>Excluir</Botao>
        </div>
      </div>
    )
  }

  const o = sel[0]
  const t = cat.tipos[o.tipo]
  const mudar = (campos: Partial<Objeto>) => aoAlterar(o.id, campos)
  const param = (chave: string, v: number | null) => {
    const p = { ...o.parametros }
    if (v == null) delete p[chave]
    else p[chave] = v
    mudar({ parametros: p })
  }
  const item = orcamento?.itens.find((i) => i.id === o.item_id)
  const chavesParam = Object.keys(t?.parametros ?? {}).filter((k) => !(item && ['preco', 'vida_util', 'potencia_w'].includes(k)))
  if (typeof t?.horas === 'number' && !item && !chavesParam.includes('horas_dia')) chavesParam.push('horas_dia')

  return (
    <div className="flex flex-col">
      <div className="px-3.5 pt-3.5 pb-3 border-b border-linha">
        <Campo value={o.nome ?? ''} placeholder={t?.nome ?? o.tipo} onChange={(e) => mudar({ nome: e.target.value || null })} className="!h-8 font-medium" />
        <p className="mt-1.5 text-[0.75rem] text-fraco">{t ? `${cat.grupos[t.grupo]} · ${t.nome}` : o.tipo}</p>
      </div>

      <Secao titulo="Posição e medidas">
        <div className="grid grid-cols-2 gap-2">
          <Rotulo texto="X"><CampoNumero valor={o.x} aoMudar={(v) => mudar({ x: v ?? 0 })} min={0} sufixo="m" /></Rotulo>
          <Rotulo texto="Y"><CampoNumero valor={o.y} aoMudar={(v) => mudar({ y: v ?? 0 })} min={0} sufixo="m" /></Rotulo>
          <Rotulo texto="Largura"><CampoNumero valor={o.largura} aoMudar={(v) => mudar({ largura: v ?? o.largura })} min={0.01} sufixo="m" /></Rotulo>
          <Rotulo texto="Profund."><CampoNumero valor={o.profundidade} aoMudar={(v) => mudar({ profundidade: v ?? o.profundidade })} min={0.01} sufixo="m" /></Rotulo>
          <Rotulo texto="Altura"><CampoNumero valor={o.altura} aoMudar={(v) => mudar({ altura: v ?? o.altura })} min={0.01} max={alturaEspaco} sufixo="m" /></Rotulo>
          <Rotulo texto="Do piso"><CampoNumero valor={o.elevacao} aoMudar={(v) => mudar({ elevacao: v ?? 0 })} min={0} max={alturaEspaco} sufixo="m" /></Rotulo>
          <Rotulo texto="Rotação"><CampoNumero valor={o.rotacao} aoMudar={(v) => mudar({ rotacao: (((v ?? 0) % 360) + 360) % 360 })} passo={15} sufixo="°" /></Rotulo>
        </div>
      </Secao>

      {t?.planta && (
        <Secao titulo="Planta" acao={<Sprout size={14} className="text-verde" />}>
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <Rotulo texto="Código"><Campo value={o.planta_codigo ?? ''} placeholder="P01" onChange={(e) => mudar({ planta_codigo: e.target.value || null })} className="!h-8" /></Rotulo>
              <Rotulo texto="Início"><Campo type="date" value={o.planta_inicio ?? ''} onChange={(e) => mudar({ planta_inicio: e.target.value || null })} className="!h-8 text-[0.85rem]" /></Rotulo>
            </div>
            <Rotulo texto="Genética / variedade"><Campo value={o.planta_genetica ?? ''} onChange={(e) => mudar({ planta_genetica: e.target.value || null })} className="!h-8" /></Rotulo>
            <Rotulo texto="Notas"><AreaTexto value={o.planta_notas ?? ''} onChange={(e) => mudar({ planta_notas: e.target.value || null })} className="!min-h-14 text-[0.85rem]" /></Rotulo>
            {espacoId && <Link to={`/diario?espaco=${espacoId}&planta=${encodeURIComponent(o.id)}`} className="flex items-center gap-1.5 text-[0.82rem] text-destaque hover:underline">
              <NotebookPen size={13} />Diário desta planta</Link>}
          </div>
        </Secao>
      )}

      {chavesParam.length > 0 && (
        <Secao titulo="Dados técnicos">
          <div className="flex flex-col gap-2">
            {chavesParam.map((k) => {
              const def = cat.parametros[k]
              const padrao = k === 'horas_dia' ? (t?.horas as number) : t?.parametros[k]
              const editado = o.parametros[k] != null
              return (
                <div key={k} className="grid grid-cols-[1fr_110px] items-center gap-2">
                  <span className="flex items-center gap-1 text-[0.8rem] text-suave">
                    {def?.rotulo ?? k}
                    {editado && <button type="button" title={`Voltar ao padrão (${fmt(padrao, 0)})`} onClick={() => param(k, null)} className="text-fraco hover:text-texto"><RotateCcw size={11} /></button>}
                  </span>
                  <CampoNumero valor={o.parametros[k] ?? padrao} aoMudar={(v) => param(k, v)} passo={def?.passo ?? 1} min={0} sufixo={def?.unidade === 'R$' ? undefined : def?.unidade} placeholder={padrao != null ? String(padrao) : ''} vazio />
                </div>
              )
            })}
          </div>
        </Secao>
      )}

      <Secao titulo="Orçamento" acao={<Link2 size={13} className="text-fraco" />}>
        <Seletor valor={String(o.item_id ?? '')} aoMudar={(v) => mudar({ item_id: v ? Number(v) : null })}
          opcoes={[{ valor: '', rotulo: 'Preço de referência (sem item)' }, ...(orcamento?.itens ?? []).map((i) => ({ valor: String(i.id), rotulo: `${i.item} · ${reais(i.preco_unitario)}` }))]}
          className="!h-8 text-[0.85rem]" />
        <p className="mt-1.5 text-[0.78rem] leading-snug text-fraco">
          {item ? `Preço, potência e vida útil vêm do item “${item.item}”.` : `Usando ${reais(t?.parametros.preco ?? 0)} de referência.`}
        </p>
        {!item && <Botao pequeno className="mt-2" icone={<Plus size={13} />} onClick={() => aoCriarItem(o)}>Criar item no Orçamento</Botao>}
      </Secao>

      <div className="flex gap-2 p-3.5">
        <Botao pequeno icone={<Copy size={13} />} onClick={aoDuplicar}>Duplicar</Botao>
        <Botao pequeno variante="perigo" icone={<Trash2 size={13} />} onClick={aoExcluir}>Excluir</Botao>
      </div>
      <p className="px-3.5 pb-4 text-[0.72rem] text-fraco">{nomeObjeto(o, cat)} · {fmt(o.largura * o.profundidade, 2)} m² de área</p>
    </div>
  )
}
