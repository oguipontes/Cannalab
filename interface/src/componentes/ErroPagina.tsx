// Quando uma tela quebra por um erro inesperado: em vez da tela técnica do React Router,
// uma mensagem com "Recarregar". Dentro do Layout, o menu continua funcionando.
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useRouteError } from 'react-router-dom'
import { Botao } from './ui'

export function ErroPagina() {
  const erro = useRouteError()
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? 'Erro desconhecido')
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <AlertTriangle size={28} className="text-amarelo" />
      <h1 className="text-[1.15rem] font-semibold">Esta tela encontrou um erro</h1>
      <p className="max-w-[460px] text-[0.88rem] text-suave">Seus dados estão salvos. Recarregue a tela ou use o menu para ir a outra seção.</p>
      <Botao variante="primario" icone={<RefreshCw size={15} />} onClick={() => location.reload()}>Recarregar</Botao>
      <details className="mt-2 max-w-[560px] text-left text-[0.75rem] text-fraco">
        <summary className="cursor-pointer">Detalhes do erro</summary>
        <pre className="mt-2 whitespace-pre-wrap break-words">{mensagem}</pre>
      </details>
    </div>
  )
}
