// Formulário de um registro do Diário (novo ou edição) e a galeria de fotos.
import clsx from 'clsx'
import { ChevronLeft, ChevronRight, ImagePlus, Ruler, Sprout, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../../componentes/avisos'
import { AreaTexto, Botao, Campo, Modal, Rotulo, Segmentado, Seletor } from '../../componentes/ui'
import { api } from '../../lib/api'
import { COR_TIPO, type FotoDiario, type RegistroDiario, urlFoto, useTiposDiario } from '../../lib/diario'
import { useMoverParaLixeira } from '../../lib/lixeira'
import { useCatalogo, useEspaco, useEspacos } from '../../lib/simulacao'

// medições que costumam ser anotadas à mão no dia a dia
const MEDICOES_RAPIDAS = ['temperatura', 'umidade', 'ph', 'ec', 'umidade_substrato', 'temp_solucao', 'co2', 'ppfd']

const agoraLocal = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

interface Form {
  id?: number
  espaco_id?: number
  data: string
  tipo: string
  titulo: string
  texto: string
  gravidade: string | null
  plantas: string[]
  medicoes: Record<string, string>
}

export function FormRegistro({ registro, aoFechar }: { registro: Partial<RegistroDiario> | null; aoFechar: () => void }) {
  const [f, setF] = useState<Form>({ data: agoraLocal(), tipo: 'observacao', titulo: '', texto: '', gravidade: null, plantas: [], medicoes: {} })
  const [novasFotos, setNovasFotos] = useState<File[]>([])
  const [fotos, setFotos] = useState<FotoDiario[]>([])
  const [verMedicoes, setVerMedicoes] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const { data: tipos } = useTiposDiario()
  const { data: espacos } = useEspacos()
  const { data: espaco } = useEspaco(f.espaco_id ?? null)
  const { data: cat } = useCatalogo()
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  const mover = useMoverParaLixeira()
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!registro) return
    setF({
      id: registro.id, espaco_id: registro.espaco_id, data: registro.data?.slice(0, 16) ?? agoraLocal(), tipo: registro.tipo ?? 'observacao',
      titulo: registro.titulo ?? '', texto: registro.texto ?? '', gravidade: registro.gravidade ?? null,
      plantas: (registro.plantas ?? []).map((p) => p.objeto_id),
      medicoes: Object.fromEntries(Object.entries(registro.medicoes ?? {}).map(([k, v]) => [k, String(v).replace('.', ',')])),
    })
    setFotos(registro.fotos ?? [])
    setNovasFotos([])
    setVerMedicoes(Object.keys(registro.medicoes ?? {}).length > 0)
  }, [registro])

  const tipo = tipos?.tipos.find((t) => t.chave === f.tipo)
  const plantas = useMemo(() => (espaco?.objetos ?? []).filter((o) => cat?.tipos[o.tipo]?.planta), [espaco, cat])
  const metricas = useMemo(() => (cat?.metricas ?? []).filter((m) => MEDICOES_RAPIDAS.includes(m.chave)), [cat])
  const previews = useMemo(() => novasFotos.map((arq) => ({ arq, url: URL.createObjectURL(arq) })), [novasFotos])
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews])

  async function salvar() {
    if (!f.espaco_id) return
    setSalvando(true)
    const medicoes = Object.fromEntries(Object.entries(f.medicoes).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, Number(v.replace(',', '.'))]))
    if (Object.values(medicoes).some((v) => Number.isNaN(v))) { erro('Há uma medição com número inválido'); setSalvando(false); return }
    const corpo = { espaco_id: f.espaco_id, data: f.data, tipo: f.tipo, titulo: f.titulo.trim() || null, texto: f.texto.trim() || null,
      gravidade: tipo?.problema ? f.gravidade : null, plantas: f.plantas, medicoes }
    try {
      const r = f.id ? await api.patch<RegistroDiario>(`/diario/registros/${f.id}`, corpo) : await api.post<RegistroDiario>('/diario/registros', corpo)
      for (const arq of novasFotos) await api.enviar(`/diario/registros/${r.id}/fotos`, arq)
      cliente.invalidateQueries({ queryKey: ['diario'] })
      cliente.invalidateQueries({ queryKey: ['simulacao'] })
      avisar(f.id ? 'Registro atualizado' : 'Registro salvo no diário')
      aoFechar()
    } catch (e) { erro(e) } finally { setSalvando(false) }
  }

  const adicionarFotos = (lista: FileList | File[]) => setNovasFotos((a) => [...a, ...[...lista].filter((x) => x.type.startsWith('image/'))])
  const removerFoto = async (foto: FotoDiario) => {
    if (await mover(`/diario/fotos/${foto.id}`, 'A foto')) setFotos((l) => l.filter((x) => x.id !== foto.id))
  }

  return (
    <Modal aberto={!!registro} aoFechar={aoFechar} titulo={f.id ? 'Editar registro' : 'Novo registro no diário'} largura={680}
      rodape={<>
        <Botao variante="fantasma" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primario" onClick={salvar} disabled={!f.espaco_id || salvando}>{salvando ? 'Salvando…' : f.id ? 'Salvar' : 'Registrar'}</Botao>
      </>}>
      <div className="flex flex-col gap-4"
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); adicionarFotos(e.dataTransfer.files) } }}>
        <div className="grid grid-cols-[1fr_200px] gap-3">
          <Rotulo texto="Espaço">
            <Seletor valor={String(f.espaco_id ?? '')} aoMudar={(v) => setF({ ...f, espaco_id: Number(v), plantas: [] })}
              opcoes={(espacos ?? []).map((e) => ({ valor: String(e.id), rotulo: e.nome }))} />
          </Rotulo>
          <Rotulo texto="Data e hora"><Campo type="datetime-local" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} className="[color-scheme:dark]" /></Rotulo>
        </div>

        <div>
          <p className="mb-1.5 text-[0.8rem] font-medium text-suave">O que aconteceu</p>
          <div className="flex flex-wrap gap-1.5">
            {tipos?.tipos.map((t) => (
              <button key={t.chave} type="button" onClick={() => setF({ ...f, tipo: t.chave })}
                className={clsx('flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[0.8rem] transition-colors',
                  f.tipo === t.chave ? 'border-transparent font-medium text-[#101412]' : 'border-linha text-suave hover:border-linha-forte')}
                style={f.tipo === t.chave ? { background: COR_TIPO[t.chave] } : undefined}>
                {f.tipo !== t.chave && <span className="h-2 w-2 rounded-full" style={{ background: COR_TIPO[t.chave] }} />}{t.rotulo}
              </button>
            ))}
          </div>
        </div>

        {tipo?.problema && (
          <div className="flex items-center gap-3">
            <span className="text-[0.8rem] font-medium text-suave">Gravidade</span>
            <Segmentado pequeno valor={(f.gravidade ?? '') as string} aoMudar={(v) => setF({ ...f, gravidade: v || null })}
              opcoes={[{ valor: '', rotulo: '—' }, { valor: 'leve', rotulo: 'Leve' }, { valor: 'moderada', rotulo: 'Moderada' }, { valor: 'grave', rotulo: 'Grave' }]} />
          </div>
        )}

        <Rotulo texto="Título" dica="opcional"><Campo value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder={tipo ? `Ex.: ${exemplo(f.tipo)}` : ''} /></Rotulo>
        <Rotulo texto="Anotação"><AreaTexto rows={4} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} placeholder="O que você fez ou observou, quantidades, produtos usados…" /></Rotulo>

        {plantas.length > 0 && (
          <div>
            <p className="mb-1.5 text-[0.8rem] font-medium text-suave">Plantas <span className="font-normal text-fraco">— vazio = o espaço todo</span></p>
            <div className="flex flex-wrap gap-1.5">
              {plantas.map((p) => {
                const marcada = f.plantas.includes(p.id)
                return (
                  <button key={p.id} type="button" onClick={() => setF({ ...f, plantas: marcada ? f.plantas.filter((x) => x !== p.id) : [...f.plantas, p.id] })}
                    className={clsx('flex items-center gap-1 rounded-lg border px-2 py-1 text-[0.8rem]', marcada ? 'border-verde/50 bg-verde/15 text-verde' : 'border-linha text-suave hover:border-linha-forte')}>
                    <Sprout size={12} />{p.planta_codigo || p.nome || cat?.tipos[p.tipo]?.nome}
                  </button>
                )
              })}
              {plantas.length > 1 && <button type="button" className="px-1.5 text-[0.75rem] text-fraco hover:text-texto" onClick={() => setF({ ...f, plantas: f.plantas.length === plantas.length ? [] : plantas.map((p) => p.id) })}>{f.plantas.length === plantas.length ? 'nenhuma' : 'todas'}</button>}
            </div>
          </div>
        )}

        <div>
          <button type="button" onClick={() => setVerMedicoes(!verMedicoes)} className="flex items-center gap-1.5 text-[0.82rem] font-medium text-suave hover:text-texto">
            <Ruler size={13} />{verMedicoes ? 'Medições' : 'Anotar medições (pH, EC, temperatura…)'}
          </button>
          {verMedicoes && (
            <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {metricas.map((m) => (
                <Rotulo key={m.chave} texto={m.rotulo} dica={m.unidade}>
                  <Campo inputMode="decimal" value={f.medicoes[m.chave] ?? ''} onChange={(e) => setF({ ...f, medicoes: { ...f.medicoes, [m.chave]: e.target.value } })} className="!h-8" />
                </Rotulo>
              ))}
            </div>
          )}
          {verMedicoes && <p className="mt-1.5 text-[0.75rem] text-fraco">Entram no histórico de medições do espaço e na Análise da Simulação.</p>}
        </div>

        <div>
          <p className="mb-1.5 text-[0.8rem] font-medium text-suave">Fotos <span className="font-normal text-fraco">— arraste para cá ou escolha</span></p>
          <div className="flex flex-wrap gap-2">
            {fotos.map((foto) => (
              <div key={foto.id} className="group relative h-20 w-20 overflow-hidden rounded-lg bg-white/[0.04]">
                <img src={urlFoto(foto)} alt="" className="h-full w-full object-cover" />
                <button type="button" title="Remover foto" onClick={() => removerFoto(foto)} className="absolute right-1 top-1 rounded-md bg-black/60 p-1 text-white opacity-0 group-hover:opacity-100"><Trash2 size={12} /></button>
              </div>
            ))}
            {previews.map((p, i) => (
              <div key={p.url} className="group relative h-20 w-20 overflow-hidden rounded-lg bg-white/[0.04] ring-1 ring-destaque/40">
                <img src={p.url} alt="" className="h-full w-full object-cover" />
                <button type="button" title="Tirar" onClick={() => setNovasFotos((a) => a.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-md bg-black/60 p-1 text-white opacity-0 group-hover:opacity-100"><X size={12} /></button>
              </div>
            ))}
            <button type="button" onClick={() => entrada.current?.click()} className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-linha-forte text-[0.72rem] text-fraco hover:border-destaque/50 hover:text-texto">
              <ImagePlus size={18} />Adicionar
            </button>
            <input ref={entrada} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { if (e.target.files) adicionarFotos(e.target.files); e.target.value = '' }} />
          </div>
        </div>
      </div>
    </Modal>
  )
}

function exemplo(tipo: string): string {
  return ({
    rega: '1,5 L por vaso, runoff 15%', nutricao: 'Fertilizante de floração, EC 1,6', poda: 'Desfolha das folhas baixas',
    treinamento: 'LST nos galhos laterais', praga: 'Ácaros na face de baixo das folhas', doenca: 'Oídio nas folhas de cima',
    deficiencia: 'Folhas amarelando por baixo (N?)', colheita: 'Colheita: 92 g úmidos', transplante: 'Do copo para o vaso de 20 L',
  } as Record<string, string>)[tipo] ?? 'Primeiros pistilos aparecendo'
}

/** Fotos em tela cheia, com setas (← →) e Esc para fechar. */
export function Galeria({ fotos, inicio, aoFechar }: { fotos: FotoDiario[]; inicio: number; aoFechar: () => void }) {
  const [i, setI] = useState(inicio)
  const foto = fotos[i]
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar()
      if (e.key === 'ArrowRight') setI((x) => Math.min(fotos.length - 1, x + 1))
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [fotos.length, aoFechar])
  if (!foto) return null
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 backdrop-blur-sm anim-surgir" onClick={aoFechar}>
      <img src={urlFoto(foto)} alt={foto.legenda ?? ''} className="max-h-[88vh] max-w-[90vw] rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <button type="button" onClick={aoFechar} className="absolute right-5 top-5 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Fechar"><X size={18} /></button>
      {i > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); setI(i - 1) }} className="absolute left-5 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20" aria-label="Anterior"><ChevronLeft size={20} /></button>}
      {i < fotos.length - 1 && <button type="button" onClick={(e) => { e.stopPropagation(); setI(i + 1) }} className="absolute right-5 rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20" aria-label="Próxima"><ChevronRight size={20} /></button>}
      <p className="absolute bottom-5 text-[0.85rem] text-white/70">{foto.legenda || foto.nome_original} · {i + 1} de {fotos.length}</p>
    </div>,
    document.body,
  )
}
