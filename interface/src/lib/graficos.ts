// Cores e estilos dos gráficos.
// A paleta foi validada para o fundo escuro (#181d1a): legível, com contraste
// >= 3:1 e separação suficiente para daltonismo (deuteranopia/protanopia).
// Use as cores sempre nesta ordem; nunca gere cores novas.
export const CORES_GRAFICO = ['#4fb57f', '#4b8fdb', '#d6803f', '#9a7be0', '#3ab0b2', '#b8922a', '#d9668f', '#7d9a3a']

export const COR_STATUS = { lido: '#4fb57f', lendo: '#b8922a', 'a ler': '#4b8fdb' } as const

export const eixo = { stroke: 'transparent', tick: { fill: '#8b958e', fontSize: 11.5 }, tickLine: false, axisLine: false }
export const grade = { stroke: 'rgb(255 255 255 / 0.06)', vertical: false }
export const dica = {
  contentStyle: { background: 'rgb(31 37 33 / 0.97)', border: '1px solid rgb(255 255 255 / 0.12)', borderRadius: 10, fontSize: 12.5, padding: '8px 10px', boxShadow: '0 10px 30px rgb(0 0 0 / .4)' },
  labelStyle: { color: '#a3ada6', marginBottom: 2 },
  itemStyle: { color: '#e9eeea', padding: 0 },
  cursor: { fill: 'rgb(255 255 255 / 0.04)' },
}
