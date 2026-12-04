// Avisos rápidos (toasts) e janela de confirmação, disponíveis em todo o app.
import clsx from 'clsx'
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import { type ReactNode, createContext, useCallback, useContext, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Botao, Modal } from './ui'

type Tom = 'sucesso' | 'erro' | 'info'
interface Aviso { id: number; texto: string; tom: Tom; acao?: { rotulo: string; fazer: () => void } }
interface Confirmacao { titulo: string; texto?: string; confirmar?: string; perigo?: boolean; resolver: (ok: boolean) => void }

interface Contexto {
  avisar: (texto: string, tom?: Tom, acao?: Aviso['acao']) => void
  erro: (e: unknown) => void
  confirmar: (opcoes: Omit<Confirmacao, 'resolver'>) => Promise<boolean>
}

const Ctx = createContext<Contexto | null>(null)
export const useAvisos = () => useContext(Ctx)!

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([])
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null)
  const proximo = useRef(1)

  const avisar = useCallback<Contexto['avisar']>((texto, tom = 'sucesso', acao) => {
    const id = proximo.current++
    setAvisos((a) => [...a.slice(-3), { id, texto, tom, acao }])
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), acao ? 6000 : 3200)
  }, [])
  const erro = useCallback((e: unknown) => avisar(e instanceof Error ? e.message : String(e), 'erro'), [avisar])
  const confirmar = useCallback((opcoes: Omit<Confirmacao, 'resolver'>) =>
    new Promise<boolean>((resolver) => setConfirmacao({ ...opcoes, resolver })), [])

  const fechar = (ok: boolean) => { confirmacao?.resolver(ok); setConfirmacao(null) }
  const icones: Record<Tom, ReactNode> = {
    sucesso: <CheckCircle2 size={16} className="text-verde" />,
    erro: <TriangleAlert size={16} className="text-vermelho" />,
    info: <Info size={16} className="text-azul" />,
  }

  return (
    <Ctx.Provider value={{ avisar, erro, confirmar }}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-[80] flex -translate-x-1/2 flex-col items-center gap-2">
          {avisos.map((a) => (
            <div key={a.id} className={clsx('anim-surgir pointer-events-auto flex items-center gap-2.5 rounded-xl border border-linha-forte bg-superficie-3/95 py-2.5 pl-3.5 pr-4 text-[0.9rem] shadow-2xl backdrop-blur-xl')}>
              {icones[a.tom]}
              <span>{a.texto}</span>
              {a.acao && (
                <button className="ml-2 font-medium text-destaque hover:underline" onClick={() => { a.acao!.fazer(); setAvisos((x) => x.filter((y) => y.id !== a.id)) }}>
                  {a.acao.rotulo}
                </button>
              )}
            </div>
          ))}
        </div>,
        document.body,
      )}
      <Modal aberto={!!confirmacao} aoFechar={() => fechar(false)} largura={420}
        rodape={<>
          <Botao variante="fantasma" onClick={() => fechar(false)}>Cancelar</Botao>
          <Botao data-foco variante={confirmacao?.perigo ? 'perigo' : 'primario'} onClick={() => fechar(true)}>{confirmacao?.confirmar ?? 'Confirmar'}</Botao>
        </>}>
        <p className="text-[1.02rem] font-semibold">{confirmacao?.titulo}</p>
        {confirmacao?.texto && <p className="mt-2 text-suave">{confirmacao.texto}</p>}
      </Modal>
    </Ctx.Provider>
  )
}
