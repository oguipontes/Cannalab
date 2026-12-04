// O que liga um espaço às outras abas: últimos registros do Diário, problemas recentes,
// sensores ligados (com o valor ao vivo) e atalhos para registrar, importar e abrir.
import { Camera, Cpu, FileSpreadsheet, NotebookPen, Plus, ShoppingCart, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { COR_TIPO, type ItemLinha, useResumoDiario } from '../lib/diario'
import { relativo } from '../lib/formato'
import { COR_ESTADO, useAoVivo, useSensores } from '../lib/sensores'
import { fmt } from '../lib/simulacao'
import { ImportarCSV } from '../paginas/sensores/ImportarCSV'
import { Botao } from './ui'

export function ConexoesEspaco({ espacoId }: { espacoId: number }) {
  const { data: resumo } = useResumoDiario(espacoId)
  const { data: sensores } = useSensores()
  const canais = (sensores?.placas ?? []).flatMap((p) => p.canais.filter((c) => c.espaco_id === espacoId && c.ativo).map((c) => ({ ...c, placa: p })))
  const { data: vivo } = useAoVivo(canais.length > 0)
  const [csv, setCsv] = useState(false)

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
      <div className="cartao p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <NotebookPen size={15} className="text-fraco" />
          <h3 className="font-semibold">Diário</h3>
          {resumo && <span className="text-[0.8rem] text-fraco">{resumo.registros} {resumo.registros === 1 ? 'registro' : 'registros'} · {resumo.fotos} {resumo.fotos === 1 ? 'foto' : 'fotos'}</span>}
          <div className="ml-auto flex gap-2">
            <Link to={`/diario?espaco=${espacoId}&novo=1`}><Botao pequeno icone={<Plus size={13} />}>Registrar</Botao></Link>
            <Link to={`/diario?espaco=${espacoId}`}><Botao pequeno variante="fantasma">Abrir</Botao></Link>
          </div>
        </div>
        {resumo?.problemas_14d.length ? (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {resumo.problemas_14d.map((p) => (
              <span key={p.tipo} className="rounded-full px-2 py-0.5 text-[0.76rem] font-medium" style={{ background: `${COR_TIPO[p.tipo] ?? '#a3ada6'}22`, color: COR_TIPO[p.tipo] }}
                title={`último ${relativo(p.ultima)}`}>{p.rotulo} ×{p.n} nos últimos 14 dias</span>
            ))}
          </div>
        ) : null}
        {!resumo?.recentes.length ? <p className="py-3 text-[0.85rem] text-fraco">Nada registrado ainda. Fotos, regas, podas, pragas e medições feitas à mão ficam no Diário, ligadas a este espaço.</p> : (
          <ul className="flex flex-col">
            {resumo.recentes.slice(0, 5).map((i) => <LinhaRecente key={`${i.tipo_item}-${i.id}`} i={i} />)}
          </ul>
        )}
      </div>

      <div className="cartao p-4">
        <div className="mb-3 flex items-center gap-2">
          <Cpu size={15} className="text-fraco" />
          <h3 className="font-semibold">Sensores</h3>
          <div className="ml-auto flex gap-2">
            <Botao pequeno icone={<FileSpreadsheet size={13} />} onClick={() => setCsv(true)}>CSV</Botao>
            <Link to="/sensores"><Botao pequeno variante="fantasma">Abrir</Botao></Link>
          </div>
        </div>
        {!canais.length ? <p className="py-3 text-[0.85rem] text-fraco">Nenhum sensor ligado a este espaço. Na aba Sensores, escolha este espaço num canal e as leituras entram aqui sozinhas.</p> : (
          <ul className="flex flex-col gap-1.5">
            {canais.map((c) => {
              const m = sensores?.metricas.find((x) => x.chave === c.metrica)
              const v = vivo?.ao_vivo[c.id]?.at(-1)?.[1] ?? c.ultimo_valor
              const estado = vivo?.estados[c.placa.id]?.estado ?? c.placa.estado
              return (
                <li key={c.id} className="flex items-center gap-2 text-[0.86rem]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: COR_ESTADO[estado] }} title={c.placa.nome} />
                  <span className="min-w-0 flex-1 truncate">{c.nome ?? c.chave} <span className="text-fraco">· {c.placa.nome}</span></span>
                  <span className="font-semibold tabular-nums">{v == null ? '—' : fmt(v, m?.casas ?? 1)}</span>
                  <span className="w-10 text-[0.75rem] text-fraco">{m?.unidade}</span>
                  {c.estado && c.estado !== 'ok' && <span className="text-[0.72rem] text-pessego">{c.estado}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <ImportarCSV aberto={csv} aoFechar={() => setCsv(false)} espacoInicial={espacoId} />
    </div>
  )
}

function LinhaRecente({ i }: { i: ItemLinha }) {
  const quando = <span className="shrink-0 text-[0.76rem] text-fraco">{relativo(i.data)}</span>
  if (i.tipo_item === 'registro') {
    return (
      <li className="flex items-center gap-2 border-t border-linha py-1.5 text-[0.86rem] first:border-0">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: COR_TIPO[i.tipo] }} />
        <span className="shrink-0 text-suave">{i.rotulo_tipo}</span>
        <span className="min-w-0 flex-1 truncate">{i.titulo || i.texto || ''}</span>
        {i.fotos.length > 0 && <span className="flex items-center gap-0.5 text-[0.75rem] text-fraco"><Camera size={11} />{i.fotos.length}</span>}
        {quando}
      </li>
    )
  }
  const icone = i.tipo_item === 'compra' ? <ShoppingCart size={12} /> : <Zap size={12} />
  return (
    <li className="flex items-center gap-2 border-t border-linha py-1.5 text-[0.84rem] text-suave first:border-0">
      <span className="shrink-0 text-fraco">{icone}</span>
      <span className="min-w-0 flex-1 truncate">{i.tipo_item === 'compra' ? `Compra: ${i.item}` : i.titulo}</span>
      {quando}
    </li>
  )
}
