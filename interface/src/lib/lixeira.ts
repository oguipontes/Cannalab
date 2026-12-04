// Excluir = mover para a Lixeira (30 dias). O aviso traz "Desfazer", que restaura na hora.
import { useQueryClient } from '@tanstack/react-query'
import { useAvisos } from '../componentes/avisos'
import { api } from './api'

export interface ItemLixeira { id: number; tipo: string; titulo: string; detalhe: string | null; excluido_em: string; expira_em: string; tamanho: number }

export function useMoverParaLixeira() {
  const cliente = useQueryClient()
  const { avisar, erro } = useAvisos()
  /** Exclui pelo endpoint e mostra "… foi para a Lixeira · Desfazer". Devolve true se excluiu. */
  return async (caminho: string, rotulo: string, depois?: () => void): Promise<boolean> => {
    try {
      const r = await api.delete<{ lixeira_id?: number | null } | undefined>(caminho)
      depois?.()
      cliente.invalidateQueries()
      const id = r && typeof r === 'object' ? r.lixeira_id : null
      avisar(`${rotulo} foi para a Lixeira`, 'sucesso', id ? {
        rotulo: 'Desfazer',
        fazer: async () => {
          try { await api.post(`/lixeira/${id}/restaurar`); cliente.invalidateQueries(); avisar('Restaurado') } catch (e) { erro(e) }
        },
      } : undefined)
      return true
    } catch (e) { erro(e); return false }
  }
}
