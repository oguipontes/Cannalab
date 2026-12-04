// Referências bibliográficas: copiar para o Word/Docs com o destaque (**negrito**) formatado.
import { api } from './api'

export interface ItemReferencia { obra_id: number; titulo: string; texto: string; sugerida: boolean }
export interface ListaReferencias { itens: ItemReferencia[]; sem_referencia: number }

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** "**Revista**" -> "<b>Revista</b>" (o resto fica como texto). */
export const paraHtml = (texto: string) => escapar(texto).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
export const semMarcas = (texto: string) => texto.replace(/\*\*(.+?)\*\*/g, '$1')

/** Copia como texto formatado (Word/Docs) e, para o bloco de notas, como texto simples. */
export async function copiarReferencias(textos: string[]) {
  const html = textos.map((t) => `<p style="text-align:left">${paraHtml(t)}</p>`).join('')
  const simples = textos.map(semMarcas).join('\n\n')
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([simples], { type: 'text/plain' }),
    })])
  } catch {
    await navigator.clipboard.writeText(simples)
  }
}

/** Busca as referências dos trabalhos (em ordem alfabética) e copia. */
export async function copiarDaLista(ids: number[]) {
  const lista = await api.get<ListaReferencias>('/referencias', { ids: ids.join(',') })
  await copiarReferencias(lista.itens.map((i) => i.texto))
  return lista
}
