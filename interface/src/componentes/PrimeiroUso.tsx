// Guia de boas-vindas: aparece só numa instalação nova (banco vazio) ou ao pedir "Rever guia"
// nas Configurações. Quatro passos, todos opcionais: projeto, primeiro espaço, IA local e exemplo.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Box, Check, FlaskConical, RefreshCw, Sparkles, Sprout } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ComoInstalar, OpcaoModelo } from '../paginas/configuracoes/SecaoIA'
import { api } from '../lib/api'
import { useConfiguracoes } from '../lib/configuracoes'
import { useSituacaoIA } from '../lib/ia'
import { useAvisos } from './avisos'
import { Botao, BotaoIcone, Campo, Rotulo, Segmentado } from './ui'

interface Situacao { mostrar: boolean; tem_espaco: boolean; tema: string }
const PASSOS = [
  { titulo: 'Seu projeto', icone: Sprout },
  { titulo: 'Primeiro espaço', icone: Box },
  { titulo: 'IA local', icone: Sparkles },
  { titulo: 'Para começar', icone: FlaskConical },
]
const FASES = [
  { valor: 'germinacao', rotulo: 'Germinação' }, { valor: 'muda', rotulo: 'Muda' },
  { valor: 'vegetativo', rotulo: 'Vegetativo' }, { valor: 'floracao', rotulo: 'Floração' },
]

export function PrimeiroUso() {
  const [parametros, setParametros] = useSearchParams()
  const pedido = parametros.get('guia') === '1'
  const { data } = useQuery({ queryKey: ['primeiro-uso'], queryFn: () => api.get<Situacao>('/primeiro-uso'), staleTime: Infinity })
  // Uma vez aberto, fica aberto: criar o espaço no passo 2 já deixaria o banco "não vazio".
  const [aberto, setAberto] = useState(false)
  const [jaMostrado, setJaMostrado] = useState(false)
  const [pedidoVisto, setPedidoVisto] = useState(false)
  if (data?.mostrar && !jaMostrado) { setJaMostrado(true); setAberto(true) }
  if (pedido !== pedidoVisto) { setPedidoVisto(pedido); if (pedido) setAberto(true) }
  if (!aberto) return null
  const fechar = () => {
    setAberto(false)
    if (pedido) { parametros.delete('guia'); setParametros(parametros, { replace: true }) }
  }
  return <Guia temEspaco={!!data?.tem_espaco} fechar={fechar} />
}

function Guia({ temEspaco, fechar }: { temEspaco: boolean; fechar: () => void }) {
  const [passo, setPasso] = useState(0)
  const { config } = useConfiguracoes()
  const qc = useQueryClient()
  const navegar = useNavigate()
  const { avisar, erro } = useAvisos()
  const [ocupado, setOcupado] = useState(false)
  const [projeto, setProjeto] = useState({
    nome_usuario: config?.nome_usuario ?? '', nome_projeto: config?.nome_projeto === 'Cannalab' ? '' : (config?.nome_projeto ?? ''),
    tema: config?.projeto_tema ?? '', inicio: config?.projeto_inicio ?? '', fim: config?.projeto_fim ?? '',
  })
  const [espaco, setEspaco] = useState({ nome: 'Sala 1', largura: '2', comprimento: '2', altura: '2.4', fase: 'vegetativo' })
  const [espacoCriado, setEspacoCriado] = useState(temEspaco)

  const avancar = () => setPasso((p) => Math.min(p + 1, PASSOS.length - 1))
  const executar = async (fazer: () => Promise<void>) => {
    setOcupado(true)
    try { await fazer(); avancar() } catch (e) { erro(e) } finally { setOcupado(false) }
  }

  const salvarProjeto = () => executar(async () => {
    await api.patch('/configuracoes', { nome_usuario: projeto.nome_usuario.trim() })
    await api.patch('/projeto', {
      ...(projeto.nome_projeto.trim() ? { nome_projeto: projeto.nome_projeto.trim() } : {}),
      projeto_tema: projeto.tema.trim(), projeto_inicio: projeto.inicio || null, projeto_fim: projeto.fim || null,
    })
    qc.invalidateQueries({ queryKey: ['configuracoes'] })
  })
  const criarEspaco = () => executar(async () => {
    const n = (v: string) => Number(v.replace(',', '.'))
    await api.post('/simulacao/espacos', { nome: espaco.nome.trim() || 'Sala 1', largura: n(espaco.largura), comprimento: n(espaco.comprimento), altura: n(espaco.altura), fase: espaco.fase })
    setEspacoCriado(true)
    qc.invalidateQueries({ queryKey: ['simulacao'] })
  })
  const concluir = async (exemplo: boolean) => {
    setOcupado(true)
    try {
      if (exemplo) {
        const r = await api.post<{ novos: number }>('/exemplo')
        avisar(`Exemplo carregado: ${r.novos} trabalhos, um espaço e itens de orçamento`)
      }
      await api.patch('/configuracoes', { boas_vindas_concluidas: true })
      qc.invalidateQueries()
      fechar()
      navegar('/')
    } catch (e) { erro(e) } finally { setOcupado(false) }
  }

  const datasInvalidas = !!(projeto.inicio && projeto.fim && projeto.fim < projeto.inicio)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm anim-aparecer" role="dialog" aria-modal aria-label="Boas-vindas ao Cannalab">
      <div className="flex max-h-full w-full max-w-[720px] flex-col overflow-hidden rounded-2xl border border-linha-forte bg-superficie shadow-2xl">
        <header className="border-b border-linha px-7 pb-4 pt-6">
          <p className="text-[0.8rem] text-fraco">Boas-vindas ao Cannalab</p>
          <h2 className="mt-0.5 text-[1.35rem] font-semibold tracking-tight">{['Vamos preparar o app para a sua pesquisa', 'Onde as plantas vão ficar', 'Resumos e planos com IA, sem internet', 'Tudo pronto'][passo]}</h2>
          <ol className="mt-4 flex gap-2">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="flex flex-1 flex-col gap-1.5">
                <span className={clsx('h-1 rounded-full', i <= passo ? 'bg-destaque' : 'bg-white/10')} />
                <span className={clsx('flex items-center gap-1.5 text-[0.75rem]', i === passo ? 'text-texto' : 'text-fraco')}>
                  {i < passo ? <Check size={12} className="text-destaque" /> : <p.icone size={12} />}{p.titulo}
                </span>
              </li>
            ))}
          </ol>
        </header>

        <div className="flex-1 overflow-y-auto px-7 py-5">
          {passo === 0 && (
            <div className="grid grid-cols-2 gap-3">
              <Rotulo texto="Seu nome"><Campo autoFocus value={projeto.nome_usuario} onChange={(e) => setProjeto({ ...projeto, nome_usuario: e.target.value })} placeholder="como o app vai te chamar" /></Rotulo>
              <Rotulo texto="Nome do projeto"><Campo value={projeto.nome_projeto} onChange={(e) => setProjeto({ ...projeto, nome_projeto: e.target.value })} placeholder="ex.: Iniciação científica 2027" /></Rotulo>
              <div className="col-span-2">
                <Rotulo texto="Tema da pesquisa" dica="a IA usa para sugerir leituras, tarefas e o plano do projeto">
                  <Campo value={projeto.tema} onChange={(e) => setProjeto({ ...projeto, tema: e.target.value })} placeholder="ex.: Efeito do fotoperíodo no cultivo indoor de cannabis medicinal" />
                </Rotulo>
              </div>
              <Rotulo texto="Início"><Campo type="date" value={projeto.inicio} onChange={(e) => setProjeto({ ...projeto, inicio: e.target.value })} /></Rotulo>
              <Rotulo texto="Fim previsto"><Campo type="date" value={projeto.fim} onChange={(e) => setProjeto({ ...projeto, fim: e.target.value })} /></Rotulo>
              {datasInvalidas && <p className="col-span-2 text-[0.8rem] text-vermelho">O fim não pode ser antes do início.</p>}
              <p className="col-span-2 text-[0.8rem] text-fraco">Tudo opcional e editável depois na página Projeto e nas Configurações.</p>
            </div>
          )}

          {passo === 1 && (espacoCriado ? (
            <div className="flex items-center gap-3 rounded-xl bg-destaque/[0.08] p-4 text-[0.9rem]">
              <Check size={18} className="text-destaque" /> Espaço pronto. Na Simulação você coloca estufas, luzes e vasos; no Inventário, as plantas.
            </div>
          ) : (
            <>
              <p className="mb-4 text-[0.9rem] text-suave">Um espaço é a sala, estufa ou armário onde as plantas ficam. Comece pelas medidas; o resto você monta depois na Simulação.</p>
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-4"><Rotulo texto="Nome"><Campo autoFocus value={espaco.nome} onChange={(e) => setEspaco({ ...espaco, nome: e.target.value })} /></Rotulo></div>
                <Rotulo texto="Largura (m)"><Campo inputMode="decimal" value={espaco.largura} onChange={(e) => setEspaco({ ...espaco, largura: e.target.value })} /></Rotulo>
                <Rotulo texto="Comprimento (m)"><Campo inputMode="decimal" value={espaco.comprimento} onChange={(e) => setEspaco({ ...espaco, comprimento: e.target.value })} /></Rotulo>
                <Rotulo texto="Altura (m)"><Campo inputMode="decimal" value={espaco.altura} onChange={(e) => setEspaco({ ...espaco, altura: e.target.value })} /></Rotulo>
                <div />
                <div className="col-span-4"><Rotulo texto="Fase do ambiente"><Segmentado pequeno valor={espaco.fase} aoMudar={(f) => setEspaco({ ...espaco, fase: f })} opcoes={FASES} /></Rotulo></div>
              </div>
            </>
          ))}

          {passo === 2 && <PassoIA />}

          {passo === 3 && (
            <div className="flex flex-col gap-3 text-[0.9rem] text-suave">
              <p>Quer explorar o app com <b className="text-texto">dados de exemplo</b> antes? São trabalhos fictícios marcados com [EXEMPLO], um espaço com plantas e itens de orçamento. Dá para apagar tudo de uma vez em Configurações → Dados, sem mexer no que é seu.</p>
              <p>Atalhos: <b className="text-texto">Ctrl+K</b> busca qualquer coisa, <b className="text-texto">Ctrl+1…9</b> troca de seção e <b className="text-texto">N</b> adiciona uma referência na Biblioteca.</p>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-linha px-7 py-4">
          {passo < 3 ? <Botao variante="fantasma" onClick={() => concluir(false)} disabled={ocupado}>Pular o guia</Botao> : <span />}
          <div className="flex gap-2">
            {passo > 0 && <Botao onClick={() => setPasso(passo - 1)} disabled={ocupado}>Voltar</Botao>}
            {passo === 0 && <Botao variante="primario" onClick={salvarProjeto} disabled={ocupado || datasInvalidas}>Continuar</Botao>}
            {passo === 1 && (espacoCriado
              ? <Botao variante="primario" onClick={avancar}>Continuar</Botao>
              : <><Botao onClick={avancar}>Agora não</Botao><Botao variante="primario" onClick={criarEspaco} disabled={ocupado}>Criar espaço</Botao></>)}
            {passo === 2 && <Botao variante="primario" onClick={avancar}>Continuar</Botao>}
            {passo === 3 && <>
              <Botao onClick={() => concluir(false)} disabled={ocupado}>Começar vazio</Botao>
              <Botao variante="primario" icone={<FlaskConical size={15} />} onClick={() => concluir(true)} disabled={ocupado}>Carregar exemplo</Botao>
            </>}
          </div>
        </footer>
      </div>
    </div>
  )
}

function PassoIA() {
  const { data: ia, refetch, isFetching } = useSituacaoIA()
  const { salvar } = useConfiguracoes()
  const qc = useQueryClient()
  const { avisar } = useAvisos()
  const copiar = () => { navigator.clipboard.writeText('curl -fsSL https://ollama.com/install.sh | sh'); avisar('Comando copiado') }
  const usar = (nome: string) => { salvar({ ia_modelo: nome }); qc.invalidateQueries({ queryKey: ['ia'] }) }
  if (!ia) return <p className="text-fraco">Procurando o Ollama…</p>
  return (
    <div className="flex flex-col gap-3 text-[0.9rem]">
      <p className="text-suave">O Cannalab usa o <b className="text-texto">Ollama</b>, que roda a IA no seu computador: nada dos seus trabalhos sai daqui. É opcional; sem ele o resto do app funciona igual.</p>
      <div className="flex items-center gap-2 rounded-xl border border-linha px-3 py-2.5">
        <span className={clsx('h-2 w-2 rounded-full', ia.ligado && ia.modelo_instalado ? 'bg-verde' : ia.ligado ? 'bg-amarelo' : 'bg-fraco')} />
        <span className="flex-1">{ia.ligado ? (ia.modelo_instalado ? `Pronto: Ollama ${ia.versao} com ${ia.modelo}` : `Ollama ${ia.versao} ligado, falta baixar um modelo`) : 'Ollama não encontrado'}</span>
        <BotaoIcone titulo="Procurar de novo" onClick={() => refetch()}><RefreshCw size={14} className={clsx(isFetching && 'animate-spin')} /></BotaoIcone>
      </div>
      {!ia.ligado && <ComoInstalar aoCopiar={copiar} />}
      {ia.ligado && !ia.modelo_instalado && ia.sugeridos[0] && (
        <OpcaoModelo nome={ia.sugeridos[0].nome} tamanho={ia.sugeridos[0].tamanho} texto={ia.sugeridos[0].texto} ia={ia} aoUsar={() => usar(ia.sugeridos[0].nome)} />
      )}
    </div>
  )
}
