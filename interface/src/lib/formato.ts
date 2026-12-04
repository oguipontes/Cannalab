// Formatação em português do Brasil.

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const moedaCentavos = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const numeroFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

export const reais = (v: number | null | undefined, centavos = false) =>
  v == null ? '—' : (centavos ? moedaCentavos : moeda).format(v)
export const reaisCompacto = (v: number) => `R$ ${compacto.format(v)}`
export const numero = (v: number | null | undefined) => (v == null ? '—' : numeroFmt.format(v))

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

/** "2027-03-31" → "31 mar 2027" */
export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso.replace(' ', 'T'))
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '').replace(/ de /g, ' ')
}

/** Datas do SQLite (UTC) → "há 3 dias" */
export function relativo(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`)
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return 'agora'
  if (s < 3600) return `há ${Math.floor(s / 60)} min`
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`
  if (s < 86400 * 30) return `há ${Math.floor(s / 86400)} dia${s >= 172800 ? 's' : ''}`
  return dataCurta(d.toISOString())
}

export function prazo(dias: number | null): string {
  if (dias == null) return 'sem data'
  if (dias === 0) return 'hoje'
  if (dias === 1) return 'amanhã'
  if (dias > 0) return dias > 60 ? `em ${Math.round(dias / 30)} meses` : `em ${dias} dias`
  return `${Math.abs(dias)} dias atrás`
}

/** "Silva, Ana; Souza, B" → "Silva, Souza" (resumo para listas) */
export function autoresCurto(autores: string[], max = 2): string {
  if (!autores.length) return 'Autor desconhecido'
  const sobrenomes = autores.map((a) => a.split(',')[0].trim())
  return sobrenomes.length > max ? `${sobrenomes.slice(0, max).join(', ')} et al.` : sobrenomes.join(', ')
}

export function saudacao(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

export const PALETA = ['#9ed8b4', '#b8d8f0', '#f6e3a1', '#f8cfa9', '#d7c4f0', '#f2b8c6', '#a8e6cf', '#c9d6a3']

export const STATUS = {
  'a ler': { rotulo: 'A ler', cor: '#b8d8f0' },
  lendo: { rotulo: 'Lendo', cor: '#f6e3a1' },
  lido: { rotulo: 'Lido', cor: '#9ed8b4' },
} as const

export const TIPOS_DOCUMENTO: Record<string, string> = {
  artigo: 'Artigo', preprint: 'Preprint', tese: 'Tese', dissertacao: 'Dissertação', livro: 'Livro',
  capitulo: 'Capítulo', anais: 'Anais de evento', relatorio: 'Relatório', norma: 'Norma/legislação', outro: 'Outro',
}

export const TIPOS_ESTUDO = ['experimental', 'revisao', 'meta-análise', 'modelagem', 'estudo de caso', 'observacional', 'técnico']
