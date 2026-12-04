// Importar leituras de um CSV qualquer: analisa o arquivo, sugere o que é cada coluna
// e grava as medições no espaço escolhido (origem "csv").
import clsx from 'clsx'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { Botao, Campo, Modal, Rotulo, Seletor } from '../../componentes/ui'
import { api } from '../../lib/api'
import { useSensores } from '../../lib/sensores'
import { useEspacos } from '../../lib/simulacao'

interface ColunaCSV { indice: number; nome: string; amostra: string[]; sugestao: string | null; fator: number }
interface AnaliseCSV { separador: string; colunas: ColunaCSV[]; linhas: number; amostra: string[][] }
interface Mapa { papel: string; fator: number; ajuste: number }

export function ImportarCSV({ aberto, aoFechar, espacoInicial }: { aberto: boolean; aoFechar: () => void; espacoInicial?: number | null }) {
  const { data: espacos } = useEspacos()
  const { data: sensores } = useSensores()
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  const entrada = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [analise, setAnalise] = useState<AnaliseCSV | null>(null)
  const [mapa, setMapa] = useState<Record<number, Mapa>>({})
  const [espaco, setEspaco] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [arrastando, setArrastando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    setArquivo(null); setAnalise(null); setMapa({})
    setEspaco(espacoInicial ? String(espacoInicial) : '')
  }, [aberto, espacoInicial])

  const metricas = sensores?.metricas ?? []

  const escolher = async (f: File | undefined) => {
    if (!f) return
    try {
      const a = await api.enviar<AnaliseCSV>('/sensores/csv/analisar', f)
      setArquivo(f); setAnalise(a)
      setMapa(Object.fromEntries(a.colunas.map((c) => [c.indice, { papel: c.sugestao ?? '', fator: c.fator ?? 1, ajuste: 0 }])))
    } catch (e) { erro(e) }
  }

  const colData = Object.entries(mapa).find(([, m]) => m.papel === 'data')?.[0]
  const colHora = Object.entries(mapa).find(([, m]) => m.papel === 'hora')?.[0]
  const valores = Object.entries(mapa).filter(([, m]) => m.papel && m.papel !== 'data' && m.papel !== 'hora')
  const pronto = !!arquivo && colData != null && valores.length > 0 && !!espaco

  const mudarPapel = (i: number, papel: string) => setMapa((atual) => {
    const novo = { ...atual }
    // data e hora são únicas: escolher em outra coluna libera a anterior
    if (papel === 'data' || papel === 'hora') for (const k of Object.keys(novo)) if (novo[+k].papel === papel) novo[+k] = { ...novo[+k], papel: '' }
    novo[i] = { ...novo[i], papel }
    return novo
  })

  const importar = async () => {
    if (!pronto || !arquivo) return
    setEnviando(true)
    try {
      const corpo: Record<string, string> = {
        espaco_id: espaco, coluna_data: colData!,
        mapeamento: JSON.stringify(Object.fromEntries(valores.map(([i, m]) => [i, { metrica: m.papel, fator: m.fator, ajuste: m.ajuste }]))),
      }
      if (colHora != null) corpo.coluna_hora = colHora
      const r = await api.enviar<{ importadas: number; ignoradas: number }>('/sensores/csv/importar', arquivo, undefined, corpo)
      cliente.invalidateQueries({ queryKey: ['simulacao'] }); cliente.invalidateQueries({ queryKey: ['diario'] })
      avisar(`${r.importadas.toLocaleString('pt-BR')} leituras importadas${r.ignoradas ? ` · ${r.ignoradas} linhas ignoradas` : ''}`)
      aoFechar()
    } catch (e) { erro(e) } finally { setEnviando(false) }
  }

  const opcoesPapel = [
    { valor: '', rotulo: 'Ignorar' }, { valor: 'data', rotulo: 'Data (ou data e hora)' }, { valor: 'hora', rotulo: 'Hora (coluna separada)' },
    ...metricas.map((m) => ({ valor: m.chave, rotulo: `${m.rotulo}${m.unidade ? ` (${m.unidade})` : ''}` })),
  ]

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Importar leituras de CSV" largura={analise ? 760 : 520}
      rodape={<>
        {analise && <span className="mr-auto text-[0.8rem] text-fraco">{analise.linhas.toLocaleString('pt-BR')} linhas · separador “{analise.separador === '\t' ? 'tab' : analise.separador}”</span>}
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={importar} disabled={!pronto || enviando}>{enviando ? 'Importando…' : 'Importar'}</Botao>
      </>}>
      <input ref={entrada} type="file" accept=".csv,.txt,.tsv,text/csv" className="hidden" onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = '' }} />
      {!analise ? (
        <button type="button" onClick={() => entrada.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setArrastando(true) }} onDragLeave={() => setArrastando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastando(false); escolher(e.dataTransfer.files[0]) }}
          className={clsx('flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center transition-colors',
            arrastando ? 'border-destaque bg-destaque/[0.06]' : 'border-linha-forte hover:border-destaque/60')}>
          <Upload size={22} className="text-fraco" />
          <span className="font-medium">Escolha ou arraste um arquivo CSV</span>
          <span className="max-w-sm text-[0.82rem] text-fraco">De um datalogger, do cartão SD do Arduino, de uma planilha exportada… Qualquer separador (vírgula, ponto e vírgula, tab) e datas no formato brasileiro ou ISO.</span>
        </button>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet size={18} className="text-fraco" />
            <span className="min-w-0 flex-1 truncate font-medium">{arquivo?.name}</span>
            <Botao pequeno variante="fantasma" onClick={() => entrada.current?.click()}>Trocar arquivo</Botao>
          </div>
          <Rotulo texto="Gravar no espaço">
            <Seletor valor={espaco} aoMudar={setEspaco} opcoes={[{ valor: '', rotulo: 'Escolha o espaço…' }, ...(espacos ?? []).map((e) => ({ valor: String(e.id), rotulo: e.nome }))]} />
          </Rotulo>
          <div>
            <p className="mb-2 text-[0.84rem] text-suave">O que é cada coluna? <span className="text-fraco">(já sugerimos pelo nome)</span></p>
            <div className="overflow-hidden rounded-xl border border-linha">
              <table className="w-full text-[0.84rem]">
                <thead className="bg-white/[0.03] text-left text-[0.76rem] text-fraco">
                  <tr><th className="px-3 py-2 font-medium">Coluna</th><th className="px-3 py-2 font-medium">Exemplos</th><th className="px-3 py-2 font-medium">É…</th><th className="px-3 py-2 font-medium" title="Valor gravado = valor × fator + ajuste">× fator / + ajuste</th></tr>
                </thead>
                <tbody>
                  {analise.colunas.map((c) => {
                    const m = mapa[c.indice] ?? { papel: '', fator: 1, ajuste: 0 }
                    const ehValor = m.papel && m.papel !== 'data' && m.papel !== 'hora'
                    return (
                      <tr key={c.indice} className={clsx('border-t border-linha', !m.papel && 'text-fraco')}>
                        <td className="max-w-[160px] truncate px-3 py-1.5 font-medium" title={c.nome}>{c.nome || `coluna ${c.indice + 1}`}</td>
                        <td className="max-w-[180px] truncate px-3 py-1.5 font-mono text-[0.76rem] text-fraco">{c.amostra.join(' · ')}</td>
                        <td className="px-3 py-1.5"><Seletor valor={m.papel} aoMudar={(v) => mudarPapel(c.indice, v)} opcoes={opcoesPapel} className="!h-7 text-[0.8rem]" /></td>
                        <td className="px-3 py-1.5">
                          {ehValor && <div className="flex gap-1.5">
                            <Campo type="number" step="any" value={m.fator} onChange={(e) => setMapa({ ...mapa, [c.indice]: { ...m, fator: Number(e.target.value) } })} className="!h-7 !w-20" aria-label="Fator" />
                            <Campo type="number" step="any" value={m.ajuste} onChange={(e) => setMapa({ ...mapa, [c.indice]: { ...m, ajuste: Number(e.target.value) } })} className="!h-7 !w-20" aria-label="Ajuste" />
                          </div>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {colData == null && <p className="mt-2 text-[0.8rem] text-pessego">Marque qual coluna tem a data.</p>}
            {colData != null && !valores.length && <p className="mt-2 text-[0.8rem] text-pessego">Marque ao menos uma coluna de valores (temperatura, umidade…).</p>}
          </div>
        </div>
      )}
    </Modal>
  )
}
