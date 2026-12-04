// Acesso à API local. Tudo passa por aqui: erros viram mensagens legíveis.

/** O app está rodando no Windows (mensagens sobre portas USB, atalhos etc.). */
export const WINDOWS = navigator.userAgent.includes('Windows')

export class ErroApi extends Error {
  status: number
  detalhe: unknown
  constructor(status: number, mensagem: string, detalhe?: unknown) {
    super(mensagem)
    this.status = status
    this.detalhe = detalhe
  }
}

function mensagemDe(detalhe: unknown, status: number): string {
  if (typeof detalhe === 'string') return detalhe
  if (detalhe && typeof detalhe === 'object' && 'mensagem' in detalhe) return String((detalhe as { mensagem: string }).mensagem)
  if (Array.isArray(detalhe) && detalhe[0]?.msg) {
    const campo = detalhe[0].loc?.at(-1)
    return `Valor inválido${campo ? ` em "${campo}"` : ''}: ${detalhe[0].msg}`
  }
  if (status === 503) return 'Sem conexão com a internet'
  return `Erro ${status}`
}

async function tratar<T>(resposta: Response): Promise<T> {
  if (!resposta.ok) {
    let detalhe: unknown
    try { detalhe = (await resposta.json()).detail } catch { /* corpo vazio */ }
    throw new ErroApi(resposta.status, mensagemDe(detalhe, resposta.status), detalhe)
  }
  if (resposta.status === 204) return undefined as T
  const tipo = resposta.headers.get('content-type') ?? ''
  return (tipo.includes('json') ? resposta.json() : resposta.text()) as Promise<T>
}

type Parametros = Record<string, string | number | boolean | null | undefined>

export function url(caminho: string, params?: Parametros): string {
  const busca = new URLSearchParams()
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v !== undefined && v !== null && v !== '') busca.set(k, String(v))
  }
  const qs = busca.toString()
  return `/api${caminho}${qs ? `?${qs}` : ''}`
}

export const api = {
  get: <T>(caminho: string, params?: Parametros) => fetch(url(caminho, params)).then(tratar<T>),
  post: <T>(caminho: string, corpo?: unknown, params?: Parametros) =>
    fetch(url(caminho, params), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo ?? {}) }).then(tratar<T>),
  patch: <T>(caminho: string, corpo: unknown) =>
    fetch(url(caminho), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(tratar<T>),
  put: <T>(caminho: string, corpo: unknown) =>
    fetch(url(caminho), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(tratar<T>),
  delete: <T = void>(caminho: string) => fetch(url(caminho), { method: 'DELETE' }).then(tratar<T>),
  enviar: <T>(caminho: string, arquivo: File, params?: Parametros, campos?: Record<string, string>) => {
    const dados = new FormData()
    dados.append('arquivo', arquivo)
    for (const [k, v] of Object.entries(campos ?? {})) dados.append(k, v)
    return fetch(url(caminho, params), { method: 'POST', body: dados }).then(tratar<T>)
  },
}

/** Dispara o download de um endpoint (o Electron abre a janela "Salvar como"). */
export function baixar(caminho: string, params?: Parametros) {
  const a = document.createElement('a')
  a.href = url(caminho, params)
  a.download = ''
  document.body.appendChild(a)
  a.click()
  a.remove()
}
