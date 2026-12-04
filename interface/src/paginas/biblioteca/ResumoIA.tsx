// Aba "Resumo IA" do trabalho: objetivo, método, resultados e trechos-chave com a página.
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, BookOpenText, Loader2, RotateCcw, Settings, Sparkles, Trash2, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { Botao, BotaoIcone, Esqueleto, Progresso } from '../../componentes/ui'
import { api } from '../../lib/api'
import { relativo } from '../../lib/formato'
import { type AnaliseObra, type PedidoIA, ativo, etapaPedido, useAnalise, useSituacaoIA } from '../../lib/ia'
import type { Obra } from '../../lib/tipos'

const SECOES: { chave: keyof AnaliseObra; titulo: string }[] = [
  { chave: 'objetivo', titulo: 'Objetivo' },
  { chave: 'pergunta', titulo: 'Pergunta de pesquisa' },
  { chave: 'metodo', titulo: 'Método' },
  { chave: 'resultados', titulo: 'Resultados' },
  { chave: 'conclusoes', titulo: 'Conclusões' },
  { chave: 'limitacoes', titulo: 'Limitações' },
]

export function ResumoIA({ obra, abrirPagina }: { obra: Obra; abrirPagina: (pagina?: number) => void }) {
  const { data, isLoading } = useAnalise(obra.id)
  const { data: ia } = useSituacaoIA()
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  const [pedindo, setPedindo] = useState(false)

  if (isLoading || !data) return <div className="flex flex-col gap-2 pt-4"><Esqueleto className="h-4 w-2/3" /><Esqueleto className="h-20 w-full" /></div>
  const { analise, pedido } = data
  const atualizar = () => cliente.invalidateQueries({ queryKey: ['analise', obra.id] })

  async function pedir() {
    setPedindo(true)
    try {
      await api.post(`/obras/${obra.id}/analise`)
      await atualizar()
      cliente.invalidateQueries({ queryKey: ['ia'] })
    } catch (e) { erro(e) } finally { setPedindo(false) }
  }
  async function cancelar(p: PedidoIA) {
    try { await api.post(`/ia/trabalhos/${p.id}/cancelar`); await atualizar() } catch (e) { erro(e) }
  }
  async function apagar() {
    try { await api.delete(`/obras/${obra.id}/analise`); await atualizar(); avisar('Resumo da IA apagado') } catch (e) { erro(e) }
  }

  const rodando = ativo(pedido)
  const falhou = pedido?.estado === 'erro' && (!analise || pedido.criado_em > analise.criado_em)
  const semFonte = obra.arquivos.length === 0 && !obra.resumo

  return (
    <div className="pt-4">
      {ia && !ia.ligado && !rodando && (
        <Aviso icone={<Settings size={14} />}>
          A IA local (Ollama) não está rodando. <Link to="/configuracoes#ia" className="text-destaque hover:underline">Ver como ligar</Link>
        </Aviso>
      )}
      {ia?.ligado && !ia.modelo_instalado && !rodando && (
        <Aviso icone={<Settings size={14} />}>
          O modelo <b>{ia.modelo}</b> ainda não foi baixado. <Link to="/configuracoes#ia" className="text-destaque hover:underline">Baixar nas Configurações</Link>
        </Aviso>
      )}

      {rodando && pedido && (
        <div className="rounded-xl border border-linha bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-2 text-[0.88rem]">
            <Loader2 size={15} className="animate-spin text-destaque" />
            <span className="flex-1">{pedido.estado === 'fila' ? 'Esperando a vez na fila da IA' : 'A IA está lendo o trabalho'}</span>
            <BotaoIcone titulo="Cancelar" onClick={() => cancelar(pedido)}><X size={14} /></BotaoIcone>
          </div>
          <Progresso valor={pedido.progresso * 100} altura={4} className="mt-2.5" />
          <p className="mt-1.5 text-[0.75rem] text-fraco">{etapaPedido(pedido)} · no processador pode levar alguns minutos; pode continuar usando o app.</p>
        </div>
      )}

      {falhou && pedido && !rodando && (
        <Aviso icone={<AlertTriangle size={14} />} cor="vermelho">{pedido.erro}</Aviso>
      )}

      {!analise && !rodando && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-linha px-5 py-7 text-center">
          <Sparkles size={22} className="text-destaque" />
          <div>
            <p className="font-medium">Entenda o trabalho em um minuto</p>
            <p className="mt-1 text-[0.84rem] leading-relaxed text-suave">
              A IA lê {obra.arquivos.length ? 'o PDF' : 'o resumo'} e separa objetivo, método, resultados, conclusões e os trechos mais
              importantes com a página. Roda no seu computador, nada sai dele.
            </p>
          </div>
          <Botao variante="primario" icone={pedindo ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            disabled={pedindo || semFonte} onClick={pedir}>Analisar com IA</Botao>
          {semFonte && <p className="text-[0.78rem] text-fraco">Anexe o PDF ou preencha o resumo para analisar.</p>}
        </div>
      )}

      {analise && (
        <div className={rodando ? 'pointer-events-none opacity-50' : ''}>
          {analise.palavras_chave.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {analise.palavras_chave.map((p) => (
                <span key={p} className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[0.76rem] text-suave">{p}</span>
              ))}
            </div>
          )}
          {SECOES.map(({ chave, titulo }) => {
            const texto = analise[chave] as string | null
            if (!texto) return null
            return (
              <section key={chave} className="mb-3.5">
                <h4 className="text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">{titulo}</h4>
                <p className="mt-1 text-[0.88rem] leading-relaxed">{texto}</p>
              </section>
            )
          })}

          {analise.trechos.length > 0 && (
            <section className="mt-5">
              <h4 className="mb-2 text-[0.72rem] font-semibold uppercase tracking-wider text-fraco">Trechos-chave</h4>
              <div className="flex flex-col gap-1.5">
                {analise.trechos.map((t, i) => (
                  <button key={i} type="button" disabled={!t.pagina || !obra.arquivos.length} onClick={() => abrirPagina(t.pagina ?? undefined)}
                    className="group rounded-lg border-l-[3px] border-destaque/60 bg-white/[0.03] py-2 pl-2.5 pr-2 text-left enabled:hover:bg-white/[0.06]">
                    <p className="text-[0.85rem] italic leading-snug">“{t.texto}”</p>
                    <p className="mt-1 flex items-center gap-1.5 text-[0.72rem] text-fraco">
                      {t.pagina && <span className="inline-flex items-center gap-1 group-enabled:group-hover:text-destaque"><BookOpenText size={11} />p. {t.pagina}</span>}
                      {t.pagina && t.motivo && '·'} {t.motivo}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="mt-5 flex items-center gap-1 border-t border-linha pt-3 text-[0.74rem] text-fraco">
            <span className="flex-1">
              {analise.modelo} · a partir {analise.fonte === 'pdf' ? 'do PDF' : 'do resumo'} · {relativo(analise.criado_em)}
              <br />Confira no texto antes de citar: a IA pode errar.
            </span>
            <BotaoIcone titulo="Analisar de novo" onClick={pedir} disabled={rodando || pedindo}><RotateCcw size={14} /></BotaoIcone>
            <BotaoIcone titulo="Apagar este resumo" onClick={apagar}><Trash2 size={14} /></BotaoIcone>
          </div>
        </div>
      )}
    </div>
  )
}

function Aviso({ icone, cor = 'amarelo', children }: { icone: ReactNode; cor?: 'amarelo' | 'vermelho'; children: ReactNode }) {
  return (
    <div className={`mb-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[0.84rem] leading-snug ${cor === 'vermelho' ? 'bg-vermelho/10 text-vermelho' : 'bg-amarelo/10 text-amarelo'}`}>
      <span className="mt-0.5 shrink-0">{icone}</span><span className="text-texto/90">{children}</span>
    </div>
  )
}
