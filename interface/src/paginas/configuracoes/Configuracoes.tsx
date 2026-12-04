// Configurações: perfil, IA local, aparência, início, organização da biblioteca e dados.
// Tudo é salvo na hora (sem botão "salvar"), como nos Ajustes do macOS.
import { Archive, BookMarked, Database, Download, FlaskConical, Hash, History, Keyboard, LayoutGrid, Palette, Shapes, Sparkles, Trash2, Undo2, Upload, User } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { Atalho, Botao, Cabecalho, Campo, Interruptor, Ponto, Segmentado, SeletorCor } from '../../componentes/ui'
import { api, baixar } from '../../lib/api'
import { type Atualizacao, useAtualizacao, VERSAO } from '../../lib/atualizacao'
import { useConfiguracoes } from '../../lib/configuracoes'
import { useInvalidar, useTaxonomias } from '../../lib/consultas'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { PALETA, bytes } from '../../lib/formato'
import { SecaoIA } from './SecaoIA'
import type { Configuracoes as Cfg, Rotulo as RotuloTax } from '../../lib/tipos'

const DESTAQUES = ['#9ed8b4', '#a8e6cf', '#7fc49b', '#b8d8f0', '#d7c4f0', '#f6e3a1', '#f8cfa9', '#f2b8c6']
const CARTOES: { id: string; rotulo: string }[] = [
  { id: 'numeros', rotulo: 'Números principais' }, { id: 'marcos', rotulo: 'Andamento (marcos)' },
  { id: 'continuar', rotulo: 'Continuar lendo' }, { id: 'atividade', rotulo: 'Ritmo semanal' },
  { id: 'orcamento', rotulo: 'Resumo do orçamento' }, { id: 'recentes', rotulo: 'Atualizados recentemente' },
]

export default function Configuracoes() {
  const { config, salvar } = useConfiguracoes()
  if (!config) return null
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[780px] px-8 py-8">
        <Cabecalho titulo="Configurações" subtitulo="Deixe o Cannalab do seu jeito. As mudanças são salvas automaticamente." />
        <div className="flex flex-col gap-5">
          <Perfil config={config} salvar={salvar} />
          <SecaoIA Secao={Secao} Linha={Linha} />
          <Aparencia config={config} salvar={salvar} />
          <Secao icone={<LayoutGrid size={16} />} titulo="Início" descricao="Escolha os cartões que aparecem no dashboard.">
            {CARTOES.map((c) => (
              <Linha key={c.id} rotulo={c.rotulo}>
                <Interruptor ligado={config.cartoes_inicio.includes(c.id)} rotulo={c.rotulo}
                  aoMudar={(v) => salvar({ cartoes_inicio: v ? [...config.cartoes_inicio, c.id] : config.cartoes_inicio.filter((x) => x !== c.id) })} />
              </Linha>
            ))}
          </Secao>
          <Organizacao />
          <Dados config={config} salvar={salvar} />
          <Secao icone={<Keyboard size={16} />} titulo="Atalhos de teclado">
            {[
              ['Buscar e comandos', 'Ctrl+K'], ['Ir para seções', 'Ctrl+1…9'], ['Configurações', 'Ctrl+,'], ['Recolher barra lateral', 'Ctrl+B'],
              ['Biblioteca: buscar', '/'], ['Biblioteca: nova referência', 'N'], ['Biblioteca: navegar', '↑+↓'], ['Biblioteca: editar selecionado', 'E'],
              ['Simulação: desfazer', 'Ctrl+Z'], ['Simulação: duplicar', 'Ctrl+D'], ['Simulação: excluir objeto', 'Del'], ['Simulação: girar 90°', 'R'], ['Simulação: mover 5 cm', '↑+↓+←+→'],
              ['Diário: novo registro', 'N'], ['Leitor: zoom', 'Ctrl+=/−'], ['Leitor: página seguinte/anterior', '→+←'], ['Fechar / voltar', 'Esc'],
            ].map(([r, t]) => <Linha key={r} rotulo={r}><Atalho teclas={t} /></Linha>)}
          </Secao>
        </div>
      </div>
    </div>
  )
}

function Secao({ icone, titulo, descricao, children }: { icone: ReactNode; titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <section className="cartao overflow-hidden">
      <header className="flex items-center gap-3 px-5 pt-4 pb-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-destaque/14 text-destaque">{icone}</span>
        <div>
          <h2 className="font-semibold">{titulo}</h2>
          {descricao && <p className="text-[0.8rem] text-fraco">{descricao}</p>}
        </div>
      </header>
      <div className="flex flex-col px-5 pb-3">{children}</div>
    </section>
  )
}

function Linha({ rotulo, dica, children }: { rotulo: string; dica?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 border-b border-linha py-2 last:border-0">
      <div className="min-w-0">
        <p className="text-[0.92rem]">{rotulo}</p>
        {dica && <p className="text-[0.78rem] text-fraco">{dica}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

/** Campo de texto que salva ao sair (sem gravar a cada tecla). */
function TextoSalvo({ valor, aoSalvar, placeholder, largura = 280 }: { valor: string; aoSalvar: (v: string) => void; placeholder?: string; largura?: number }) {
  const [v, setV] = useState(valor)
  useEffect(() => setV(valor), [valor])
  return <Campo value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== valor && aoSalvar(v)}
    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} style={{ width: largura }} />
}

type PropsCfg = { config: Cfg; salvar: (d: Partial<Cfg>) => void }

function Perfil({ config, salvar }: PropsCfg) {
  return (
    <Secao icone={<User size={16} />} titulo="Perfil e projeto">
      <Linha rotulo="Seu nome" dica="Usado na saudação do Início"><TextoSalvo valor={config.nome_usuario} aoSalvar={(v) => salvar({ nome_usuario: v })} placeholder="Como quer ser chamado" /></Linha>
      <Linha rotulo="Nome do projeto"><TextoSalvo valor={config.nome_projeto} aoSalvar={(v) => salvar({ nome_projeto: v || 'Cannalab' })} /></Linha>
      <Linha rotulo="Descrição curta" dica="Aparece abaixo do nome, na barra lateral"><TextoSalvo valor={config.descricao_projeto} aoSalvar={(v) => salvar({ descricao_projeto: v })} /></Linha>
    </Secao>
  )
}

function Aparencia({ config, salvar }: PropsCfg) {
  return (
    <Secao icone={<Palette size={16} />} titulo="Aparência">
      <Linha rotulo="Cor de destaque"><SeletorCor valor={config.cor_destaque} aoMudar={(c) => salvar({ cor_destaque: c })} cores={DESTAQUES} /></Linha>
      <Linha rotulo="Tamanho do texto">
        <Segmentado pequeno valor={config.tamanho_fonte} aoMudar={(v) => salvar({ tamanho_fonte: v })}
          opcoes={[{ valor: 'pequena', rotulo: 'Pequeno' }, { valor: 'normal', rotulo: 'Normal' }, { valor: 'grande', rotulo: 'Grande' }]} />
      </Linha>
      <Linha rotulo="Densidade" dica="Compacta mostra mais informação por tela">
        <Segmentado pequeno valor={config.densidade} aoMudar={(v) => salvar({ densidade: v })} opcoes={[{ valor: 'confortavel', rotulo: 'Confortável' }, { valor: 'compacta', rotulo: 'Compacta' }]} />
      </Linha>
      <Linha rotulo="Animações"><Interruptor ligado={config.animacoes} aoMudar={(v) => salvar({ animacoes: v })} rotulo="Animações" /></Linha>
      <Linha rotulo="Biblioteca em">
        <Segmentado pequeno valor={config.visualizacao_biblioteca} aoMudar={(v) => salvar({ visualizacao_biblioteca: v })} opcoes={[{ valor: 'lista', rotulo: 'Lista' }, { valor: 'cartoes', rotulo: 'Cartões' }]} />
      </Linha>
    </Secao>
  )
}

// --- Nichos, coleções e etiquetas ---------------------------------------------
function Organizacao() {
  const { data: tax } = useTaxonomias()
  const [tipo, setTipo] = useState<'nichos' | 'colecoes' | 'tags'>('nichos')
  const [novo, setNovo] = useState('')
  const invalidar = useInvalidar()
  const { erro, confirmar } = useAvisos()
  const mover = useMoverParaLixeira()
  const itens: RotuloTax[] = tax?.[tipo] ?? []

  const criar = async () => {
    if (!novo.trim()) return
    try { await api.post(`/taxonomias/${tipo}`, { nome: novo.trim(), cor: PALETA[itens.length % PALETA.length] }); setNovo(''); invalidar.biblioteca() } catch (e) { erro(e) }
  }
  const editar = async (item: RotuloTax, campos: { nome?: string; cor?: string }) => {
    try { await api.patch(`/taxonomias/${tipo}/${item.id}`, campos); invalidar.biblioteca() } catch (e) { erro(e) }
  }
  const excluir = async (item: RotuloTax) => {
    if (!item.total || await confirmar({ titulo: `Excluir “${item.nome}”?`, texto: `Será removido de ${item.total} trabalho(s). Os trabalhos continuam na biblioteca, e você pode restaurar pela Lixeira.`, confirmar: 'Excluir', perigo: true })) {
      await mover(`/taxonomias/${tipo}/${item.id}`, `“${item.nome}”`)
    }
  }

  return (
    <Secao icone={<Shapes size={16} />} titulo="Organização da biblioteca" descricao="Renomeie, recolora ou exclua nichos, coleções e etiquetas.">
      <div className="mb-3 flex items-center justify-between gap-3">
        <Segmentado pequeno valor={tipo} aoMudar={setTipo} opcoes={[
          { valor: 'nichos', rotulo: <><Shapes size={12} />Nichos</> }, { valor: 'colecoes', rotulo: <><BookMarked size={12} />Coleções</> }, { valor: 'tags', rotulo: <><Hash size={12} />Etiquetas</> },
        ]} />
        <div className="flex gap-2">
          <Campo value={novo} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && criar()} placeholder="Novo…" className="!h-8 !w-44" />
          <Botao pequeno variante="primario" onClick={criar} disabled={!novo.trim()}>Criar</Botao>
        </div>
      </div>
      {itens.length === 0 && <p className="py-4 text-center text-[0.88rem] text-fraco">Nada aqui ainda.</p>}
      {itens.map((item) => <LinhaTaxonomia key={item.id} item={item} aoEditar={(c) => editar(item, c)} aoExcluir={() => excluir(item)} />)}
    </Secao>
  )
}

function LinhaTaxonomia({ item, aoEditar, aoExcluir }: { item: RotuloTax; aoEditar: (c: { nome?: string; cor?: string }) => void; aoExcluir: () => void }) {
  const [cores, setCores] = useState(false)
  return (
    <div className="group flex items-center gap-3 border-b border-linha py-2 last:border-0">
      <button type="button" onClick={() => setCores(!cores)} title="Mudar cor" className="rounded-full p-1 hover:bg-white/5"><Ponto cor={item.cor} tamanho={12} /></button>
      {cores ? <SeletorCor valor={item.cor} cores={PALETA} aoMudar={(cor) => { aoEditar({ cor }); setCores(false) }} /> : (
        <>
          <input defaultValue={item.nome} onBlur={(e) => e.target.value.trim() && e.target.value !== item.nome && aoEditar({ nome: e.target.value.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 hover:bg-white/[0.03] focus:bg-superficie-2 focus:outline-none" />
          <span className="text-[0.78rem] tabular-nums text-fraco">{item.total} {item.total === 1 ? 'trabalho' : 'trabalhos'}</span>
          <button type="button" onClick={aoExcluir} className="rounded p-1 text-fraco opacity-0 hover:text-vermelho group-hover:opacity-100" aria-label="Excluir"><Trash2 size={14} /></button>
        </>
      )}
    </div>
  )
}

// --- Dados e backups -------------------------------------------------------------
interface Sistema { pasta_dados: string; tamanho_banco: number; tamanho_pdfs: number; tamanho_fotos: number; versao: string; empacotado: boolean; sistema: 'linux' | 'windows' }
interface BackupAuto { nome: string; criado_em: string; motivo: string | null; versao_app: string | null; tamanho_banco: number; arquivos: number }

function Dados({ config, salvar }: PropsCfg) {
  const { data: sis } = useQuery({ queryKey: ['sistema'], queryFn: () => api.get<Sistema>('/sistema') })
  const invalidar = useInvalidar()
  const { avisar, erro, confirmar } = useAvisos()
  const [ocupado, setOcupado] = useState(false)

  const carregar = async () => {
    setOcupado(true)
    try { const r = await api.post<{ novos: number }>('/exemplo'); invalidar.tudo(); avisar(`${r.novos} trabalhos de exemplo carregados`) } catch (e) { erro(e) } finally { setOcupado(false) }
  }
  const apagar = async () => {
    if (!(await confirmar({ titulo: 'Apagar os dados de exemplo?', texto: 'Remove apenas os trabalhos marcados com [EXEMPLO], os itens ilustrativos do orçamento e o espaço de exemplo da Simulação. Seus dados ficam intactos.', confirmar: 'Apagar exemplo', perigo: true }))) return
    const r = await api.delete<{ removidos: number }>('/exemplo'); invalidar.tudo(); avisar(`${r.removidos} trabalhos de exemplo removidos`)
  }

  return (
    <>
      <Secao icone={<Database size={16} />} titulo="Dados" descricao="Tudo fica guardado neste computador.">
        <Linha rotulo="Pasta de dados" dica={sis?.pasta_dados}>
          <span className="text-[0.82rem] tabular-nums text-fraco">{sis ? `${bytes(sis.tamanho_banco)} banco · ${bytes(sis.tamanho_pdfs)} PDFs · ${bytes(sis.tamanho_fotos)} fotos` : '…'}</span>
        </Linha>
        <Linha rotulo="Lixeira" dica="Itens excluídos ficam 30 dias antes de sumir de vez">
          <Link to="/lixeira"><Botao pequeno icone={<Trash2 size={14} />}>Abrir Lixeira</Botao></Link>
        </Linha>
        <Linha rotulo="Dados de exemplo" dica="Trabalhos, orçamento e um espaço da Simulação fictícios para explorar o app">
          <div className="flex gap-2">
            <Botao pequeno icone={<FlaskConical size={14} />} onClick={carregar} disabled={ocupado}>Carregar</Botao>
            <Botao pequeno variante="perigo" onClick={apagar}>Apagar</Botao>
          </div>
        </Linha>
      </Secao>
      <Backups config={config} salvar={salvar} />
      <Versoes config={config} salvar={salvar} empacotado={sis?.empacotado} />
    </>
  )
}

function Versoes({ config, salvar, empacotado }: PropsCfg & { empacotado?: boolean }) {
  const { data, refetch, isFetching } = useAtualizacao()
  const qc = useQueryClient()
  const verificar = async () => qc.setQueryData(['atualizacao'], await api.get<Atualizacao>('/atualizacao', { forcar: true }))
  const situacao = !data ? '…'
    : data.erro ? data.erro
      : data.nova ? `Versão ${data.ultima} disponível`
        : data.ultima ? 'Você está na versão mais recente' : 'Nenhuma versão publicada ainda'
  return (
    <Secao icone={<Sparkles size={16} />} titulo="Versão" descricao={`Cannalab ${VERSAO}${empacotado === false ? ' · modo desenvolvimento' : ''}`}>
      <Linha rotulo="Avisar quando sair versão nova" dica="Consulta a página de lançamentos do GitHub no máximo a cada 12 horas. Nenhum dado seu é enviado.">
        <Interruptor ligado={config.verificar_atualizacoes} aoMudar={async (v) => { await salvar({ verificar_atualizacoes: v }); refetch() }} rotulo="Avisar versão nova" />
      </Linha>
      <Linha rotulo={situacao} dica={data?.nova ? 'Baixe o instalador na página do lançamento; seus dados continuam onde estão.' : undefined}>
        <div className="flex gap-2">
          {data?.nova && <a href={data.url} target="_blank" rel="noreferrer"><Botao pequeno variante="primario" icone={<Download size={14} />}>Baixar {data.ultima}</Botao></a>}
          <Botao pequeno onClick={verificar} disabled={isFetching}>Verificar agora</Botao>
        </div>
      </Linha>
      <Linha rotulo="Guia de boas-vindas" dica="Os passos do primeiro uso: projeto, primeiro espaço, IA local e dados de exemplo.">
        <Link to="/?guia=1"><Botao pequeno>Rever guia</Botao></Link>
      </Linha>
    </Secao>
  )
}

function Backups({ config, salvar }: PropsCfg) {
  const { data: lista } = useQuery({ queryKey: ['backups'], queryFn: () => api.get<BackupAuto[]>('/backups') })
  const cliente = useQueryClient()
  const { avisar, erro, confirmar } = useAvisos()
  const entrada = useRef<HTMLInputElement>(null)
  const [ocupado, setOcupado] = useState(false)

  const depois = (r: { backup_anterior: string; arquivos_devolvidos: number }) => {
    cliente.invalidateQueries()
    avisar(`Backup restaurado. O estado anterior foi guardado como “${dataHora(r.backup_anterior)}”.`)
  }
  const restaurarArquivo = async (f: File) => {
    if (!(await confirmar({ titulo: `Restaurar “${f.name}”?`, texto: 'Os dados atuais serão substituídos pelos do backup. Antes, o app guarda uma cópia do estado atual nos backups automáticos, para você poder voltar.', confirmar: 'Restaurar', perigo: true }))) return
    setOcupado(true)
    try { depois(await api.enviar('/backup/restaurar', f)) } catch (e) { erro(e) } finally { setOcupado(false) }
  }
  const restaurar = async (b: BackupAuto) => {
    if (!(await confirmar({ titulo: `Voltar ao backup de ${dataHora(b.nome)}?`, texto: 'Os dados atuais serão substituídos. O estado atual também é guardado antes, para você poder voltar.', confirmar: 'Restaurar', perigo: true }))) return
    setOcupado(true)
    try { depois(await api.post(`/backups/${b.nome}/restaurar`)) } catch (e) { erro(e) } finally { setOcupado(false) }
  }
  const agora = async () => {
    try { await api.post('/backups/automatico', undefined, { motivo: 'manual', forcar: true }); cliente.invalidateQueries({ queryKey: ['backups'] }); avisar('Backup guardado') } catch (e) { erro(e) }
  }
  const excluir = async (b: BackupAuto) => {
    await api.delete(`/backups/${b.nome}`).catch(erro); cliente.invalidateQueries({ queryKey: ['backups'] })
  }

  return (
    <Secao icone={<Archive size={16} />} titulo="Backups" descricao="Cópias de segurança do banco, dos PDFs e das fotos.">
      <Linha rotulo="Baixar um backup" dica="Um arquivo .zip para guardar em outro lugar (pen drive, nuvem)">
        <Botao pequeno icone={<Download size={14} />} onClick={() => baixar('/backup')}>Fazer backup</Botao>
      </Linha>
      <Linha rotulo="Restaurar de um arquivo" dica="Escolha um .zip feito em “Fazer backup”">
        <Botao pequeno icone={<Upload size={14} />} disabled={ocupado} onClick={() => entrada.current?.click()}>Escolher .zip…</Botao>
        <input ref={entrada} type="file" accept=".zip" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restaurarArquivo(f); e.target.value = '' }} />
      </Linha>
      <Linha rotulo="Backup automático ao fechar" dica="Guarda uma cópia sempre que você fecha o app (quase não ocupa espaço: PDFs e fotos não são duplicados)">
        <Interruptor ligado={config.backup_ao_fechar} aoMudar={(v) => salvar({ backup_ao_fechar: v })} rotulo="Backup automático" />
      </Linha>
      <Linha rotulo="Quantos guardar" dica="Os mais antigos saem quando entra um novo">
        <Segmentado pequeno valor={String(config.backups_manter)} aoMudar={(v) => salvar({ backups_manter: Number(v) })}
          opcoes={['3', '5', '10', '20'].map((v) => ({ valor: v, rotulo: v }))} />
      </Linha>
      <div className="py-2">
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-[0.82rem] font-medium text-suave">Backups guardados</p>
          <Botao pequeno variante="fantasma" icone={<Archive size={13} />} onClick={agora}>Guardar agora</Botao>
        </div>
        {!lista?.length && <p className="py-2 text-[0.84rem] text-fraco">Nenhum ainda. O primeiro é feito quando você fechar o app.</p>}
        {lista?.map((b) => (
          <div key={b.nome} className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
            <History size={14} className="shrink-0 text-fraco" />
            <div className="min-w-0 flex-1">
              <p className="text-[0.88rem]">{dataHora(b.nome)}</p>
              <p className="text-[0.74rem] text-fraco">{[b.motivo, b.versao_app && `v${b.versao_app}`, `${bytes(b.tamanho_banco)} banco`, `${b.arquivos} arquivos`].filter(Boolean).join(' · ')}</p>
            </div>
            <Botao pequeno disabled={ocupado} icone={<Undo2 size={13} />} onClick={() => restaurar(b)}>Restaurar</Botao>
            <button type="button" title="Apagar este backup" onClick={() => excluir(b)} className="rounded p-1 text-fraco opacity-0 hover:text-vermelho group-hover:opacity-100"><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
    </Secao>
  )
}

/** "auto-20271203-153012" → "03/12/2027 15:30" */
function dataHora(nome: string): string {
  const m = nome.match(/(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : nome
}
