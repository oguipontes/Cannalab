// Configurações → IA local: Ollama, modelo, tamanho do contexto, chave do OpenAlex e fila.
import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Check, Copy, Download, ExternalLink, Loader2, RefreshCw, Sparkles, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAvisos } from '../../componentes/avisos'
import { Botao, BotaoIcone, Campo, Progresso, Segmentado } from '../../componentes/ui'
import { api, url, WINDOWS } from '../../lib/api'
import { bytes, relativo } from '../../lib/formato'
import { type PedidoIA, type SituacaoIA, ativo, useSituacaoIA } from '../../lib/ia'

const INSTALAR = 'curl -fsSL https://ollama.com/install.sh | sh'
const TIPO: Record<PedidoIA['tipo'], string> = { analise: 'Resumo', plano: 'Plano do projeto', sugestoes: 'Sugestões do dia' }
const ESTADO: Record<PedidoIA['estado'], string> = { fila: 'na fila', rodando: 'rodando', pronto: 'pronto', erro: 'erro', cancelado: 'cancelado' }

export function SecaoIA({ Secao, Linha }: {
  Secao: (p: { icone: ReactNode; titulo: string; descricao?: string; children: ReactNode }) => ReactNode
  Linha: (p: { rotulo: string; dica?: string; children: ReactNode }) => ReactNode
}) {
  const { data: ia, refetch, isFetching } = useSituacaoIA()
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  const local = useLocation()
  const ancora = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (local.hash === '#ia') ancora.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [local.hash])

  async function configurar(campos: Record<string, unknown>) {
    try {
      const r = await api.patch<SituacaoIA>('/ia/config', campos)
      cliente.setQueryData(['ia'], r)
      cliente.invalidateQueries({ queryKey: ['configuracoes'] })
    } catch (e) { erro(e) }
  }

  return (
    <div ref={ancora} className="scroll-mt-6">
      <Secao icone={<Sparkles size={16} />} titulo="IA local" descricao="Resumos dos trabalhos, plano do projeto e sugestões. Roda no seu computador com o Ollama: nada sai dele.">
        <Linha rotulo="Ollama" dica={ia?.ligado ? `Rodando em ${ia.endereco}` : 'Não encontrado neste computador'}>
          <div className="flex items-center gap-2">
            {ia && (
              <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.8rem]', ia.ligado ? 'bg-verde/12 text-verde' : 'bg-vermelho/12 text-vermelho')}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />{ia.ligado ? `Ligado${ia.versao ? ` · v${ia.versao}` : ''}` : 'Desligado'}
              </span>
            )}
            <BotaoIcone titulo="Verificar de novo" onClick={() => refetch()}><RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} /></BotaoIcone>
          </div>
        </Linha>

        {ia && !ia.ligado && <ComoInstalar aoCopiar={() => { navigator.clipboard.writeText(INSTALAR); avisar('Comando copiado') }} />}

        {ia && (
          <div className="border-b border-linha py-3">
            <p className="text-[0.92rem]">Modelo</p>
            <p className="mb-2.5 text-[0.78rem] text-fraco">Com 8 a 9 GB de RAM e sem placa de vídeo dedicada, prefira os de 3 a 4 bilhões de parâmetros.</p>
            <div className="flex flex-col gap-1.5">
              {ia.sugeridos.map((s) => (
                <OpcaoModelo key={s.nome} nome={s.nome} tamanho={s.tamanho} texto={s.texto} ia={ia}
                  aoUsar={() => configurar({ ia_modelo: s.nome })} />
              ))}
              {ia.modelos.filter((m) => !ia.sugeridos.some((s) => s.nome === m.nome)).map((m) => (
                <OpcaoModelo key={m.nome} nome={m.nome} tamanho={m.tamanho_bytes ? bytes(m.tamanho_bytes) : ''} texto="Instalado no Ollama" ia={ia}
                  aoUsar={() => configurar({ ia_modelo: m.nome })} />
              ))}
            </div>
          </div>
        )}

        {ia && (
          <Linha rotulo="Quanto do texto a IA lê" dica="Mais = resumos mais completos, porém mais lentos e com mais memória">
            <Segmentado pequeno valor={String(ia.contexto)} aoMudar={(v) => configurar({ ia_contexto: Number(v) })}
              opcoes={[{ valor: '4096', rotulo: 'Pouco' }, { valor: '8192', rotulo: 'Médio' }, { valor: '16384', rotulo: 'Muito' }]} />
          </Linha>
        )}
        {ia && (
          <Linha rotulo="Endereço do Ollama" dica="Só mude se o Ollama roda em outra máquina">
            <CampoSalvo valor={ia.endereco} aoSalvar={(v) => configurar({ ia_endereco: v })} />
          </Linha>
        )}
        {ia && (
          <Linha rotulo="Chave do OpenAlex" dica={ia.openalex_chave ? 'Configurada. As recomendações usam a sua cota.' : 'Opcional. Sem chave, a cota diária é pequena e dividida com todos.'}>
            <div className="flex items-center gap-1.5">
              <CampoSalvo valor="" senha placeholder={ia.openalex_chave ? '••••••••  (trocar)' : 'Colar a chave'} aoSalvar={(v) => configurar({ openalex_chave: v.trim() })} />
              {ia.openalex_chave && <BotaoIcone titulo="Remover a chave" onClick={() => configurar({ openalex_chave: '' })}><X size={14} /></BotaoIcone>}
              <a href="https://openalex.org" target="_blank" rel="noreferrer" title="A chave é grátis: crie uma conta no site do OpenAlex" className="text-fraco hover:text-texto"><ExternalLink size={14} /></a>
            </div>
          </Linha>
        )}
        {ia && ia.fila.length > 0 && <Fila fila={ia.fila} />}
      </Secao>
    </div>
  )
}

export function ComoInstalar({ aoCopiar }: { aoCopiar: () => void }) {
  if (WINDOWS) {
    return (
      <div className="my-2 rounded-xl bg-white/[0.03] p-3.5 text-[0.85rem] leading-relaxed">
        <p className="font-medium">Como ligar a IA</p>
        <ol className="mt-1.5 list-decimal pl-5 text-suave">
          <li>Baixe e instale o Ollama para Windows (instalador oficial, gratuito).</li>
          <li>Ele fica rodando sozinho perto do relógio. Clique em ↻ para o Cannalab encontrar.</li>
          <li>Baixe um modelo (o qwen2.5:3b é o recomendado).</li>
        </ol>
        <a href="https://ollama.com/download/windows" target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-destaque hover:underline">
          Baixar o Ollama para Windows <ExternalLink size={12} />
        </a>
      </div>
    )
  }
  return (
    <div className="my-2 rounded-xl bg-white/[0.03] p-3.5 text-[0.85rem] leading-relaxed">
      <p className="font-medium">Como ligar a IA</p>
      <ol className="mt-1.5 list-decimal pl-5 text-suave">
        <li>Instale o Ollama. No terminal (pede a sua senha):</li>
      </ol>
      <div className="my-2 flex items-center gap-2 rounded-lg bg-fundo px-3 py-2 font-mono text-[0.8rem]">
        <span className="flex-1 select-all">{INSTALAR}</span>
        <BotaoIcone titulo="Copiar comando" className="!h-6 !w-6" onClick={aoCopiar}><Copy size={13} /></BotaoIcone>
      </div>
      <ol start={2} className="list-decimal pl-5 text-suave">
        <li>O Ollama fica rodando sozinho em segundo plano. Clique em ↻ acima para o Cannalab encontrar.</li>
        <li>Baixe um modelo aqui embaixo (o qwen2.5:3b é o recomendado).</li>
      </ol>
      <a href="https://ollama.com/download" target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-destaque hover:underline">
        Página oficial do Ollama <ExternalLink size={12} />
      </a>
    </div>
  )
}

export function OpcaoModelo({ nome, tamanho, texto, ia, aoUsar }: { nome: string; tamanho: string; texto: string; ia: SituacaoIA; aoUsar: () => void }) {
  const instalado = ia.modelos.some((m) => m.nome === nome || m.nome === `${nome}:latest`)
  const escolhido = ia.modelo === nome
  const [baixando, setBaixando] = useState<{ pct: number; status: string } | null>(null)
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()

  async function baixar() {
    setBaixando({ pct: 0, status: 'Começando' })
    try {
      const r = await fetch(url('/ia/modelos/baixar', { modelo: nome }), { method: 'POST' })
      const leitor = r.body!.getReader()
      const dec = new TextDecoder()
      let resto = ''
      for (;;) {
        const { value, done } = await leitor.read()
        if (done) break
        resto += dec.decode(value, { stream: true })
        const linhas = resto.split('\n')
        resto = linhas.pop() ?? ''
        for (const l of linhas) {
          if (!l.trim()) continue
          const p = JSON.parse(l) as { status?: string; total?: number; completed?: number; error?: string }
          if (p.error) throw new Error(p.error)
          setBaixando({ pct: p.total ? (p.completed ?? 0) / p.total : 0, status: p.status ?? '' })
        }
      }
      avisar(`Modelo ${nome} baixado`)
      if (!ia.modelo_instalado || escolhido) aoUsar()
    } catch (e) { erro(e) } finally {
      setBaixando(null)
      cliente.invalidateQueries({ queryKey: ['ia'] })
    }
  }

  return (
    <div className={clsx('flex items-center gap-3 rounded-xl border px-3 py-2', escolhido ? 'border-destaque/50 bg-destaque/[0.06]' : 'border-linha')}>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[0.9rem] font-medium">
          {nome}{tamanho && <span className="text-[0.76rem] font-normal text-fraco">{tamanho}</span>}
          {escolhido && <span className="rounded-full bg-destaque/15 px-2 text-[0.7rem] font-normal text-destaque">em uso</span>}
        </p>
        <p className="text-[0.78rem] text-fraco">{texto}</p>
        {baixando && (
          <div className="mt-1.5 flex items-center gap-2 text-[0.74rem] text-fraco">
            <Progresso valor={baixando.pct * 100} altura={4} /><span className="shrink-0 tabular-nums">{Math.round(baixando.pct * 100)}%</span>
          </div>
        )}
      </div>
      {instalado ? (
        escolhido ? <Check size={16} className="text-destaque" /> : <Botao pequeno onClick={aoUsar}>Usar</Botao>
      ) : (
        <Botao pequeno icone={baixando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} disabled={!ia.ligado || !!baixando} onClick={baixar}>
          {baixando ? 'Baixando' : 'Baixar'}
        </Botao>
      )}
    </div>
  )
}

function Fila({ fila }: { fila: PedidoIA[] }) {
  const cliente = useQueryClient()
  const { erro } = useAvisos()
  async function cancelar(p: PedidoIA) {
    try { await api.post(`/ia/trabalhos/${p.id}/cancelar`); cliente.invalidateQueries({ queryKey: ['ia'] }) } catch (e) { erro(e) }
  }
  return (
    <div className="py-3">
      <p className="mb-1.5 text-[0.92rem]">Pedidos recentes</p>
      {fila.map((p) => (
        <div key={p.id} className="flex items-center gap-3 border-b border-linha py-1.5 text-[0.84rem] last:border-0">
          <span className="w-[120px] shrink-0 text-suave">{TIPO[p.tipo]}</span>
          <span className="min-w-0 flex-1 truncate">{p.obra ?? ''}</span>
          {ativo(p) && <span className="w-24"><Progresso valor={p.progresso * 100} altura={4} /></span>}
          <span className={clsx('shrink-0 text-[0.78rem]', p.estado === 'erro' ? 'text-vermelho' : p.estado === 'pronto' || p.etapa === 'aceito' ? 'text-verde' : 'text-fraco')} title={p.erro ?? undefined}>
            {p.estado === 'cancelado' && (p.etapa === 'aceito' || p.etapa === 'descartado') ? p.etapa : ESTADO[p.estado]}{!ativo(p) && p.concluido_em ? ` · ${relativo(p.concluido_em)}` : ''}
          </span>
          {ativo(p) && <BotaoIcone titulo="Cancelar" className="!h-6 !w-6" onClick={() => cancelar(p)}><X size={12} /></BotaoIcone>}
        </div>
      ))}
    </div>
  )
}

function CampoSalvo({ valor, aoSalvar, placeholder, senha }: { valor: string; aoSalvar: (v: string) => void; placeholder?: string; senha?: boolean }) {
  const [v, setV] = useState(valor)
  useEffect(() => setV(valor), [valor])
  return (
    <Campo value={v} type={senha ? 'password' : 'text'} placeholder={placeholder} autoComplete="off" style={{ width: 230 }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v !== valor) { aoSalvar(v); if (senha) setV('') } }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  )
}
