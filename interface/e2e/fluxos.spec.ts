// Fluxos completos, do jeito que se usa o app: cada teste começa com um Cannalab vazio.
import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { expect, irPara, modal, test } from './app'

async function criarEspaco(page: Page, nome: string) {
  await irPara(page, 'Simulação')
  await page.getByRole('button', { name: 'Novo espaço' }).first().click()
  await modal(page).getByLabel('Nome').fill(nome)
  await modal(page).getByRole('button', { name: 'Criar espaço' }).click()
  await expect(modal(page)).toBeHidden()
}

test('abre todas as seções sem erro', async ({ page }) => {
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(e.message))
  for (const [secao, titulo] of [
    ['Projeto', 'Projeto'], ['Biblioteca', 'Todos os trabalhos'], ['Simulação', null], ['Diário', 'Diário de cultivo'], ['Inventário', 'Inventário'],
    ['Sensores', 'Sensores'],
    ['Painel', 'Painel'], ['Orçamento', 'Orçamento'], ['Lixeira', 'Lixeira'], ['Configurações', 'Configurações'], ['Início', null],
  ] as const) {
    await irPara(page, secao)
    if (titulo) await expect(page.getByRole('heading', { name: titulo, exact: true }).first()).toBeVisible()
  }
  // atalhos Ctrl+número
  await page.keyboard.press('Control+5')
  await expect(page.getByRole('heading', { name: 'Diário de cultivo' })).toBeVisible()
  await page.keyboard.press('Control+6')
  await expect(page.getByRole('heading', { name: 'Inventário', exact: true })).toBeVisible()
  expect(erros).toEqual([])
})

test('Simulação: cria espaço, coloca um vaso e vê os custos', async ({ page }) => {
  await criarEspaco(page, 'Sala de teste')
  await expect(page.getByText('Sala de teste').first()).toBeVisible()
  await page.getByPlaceholder('Buscar objeto…').fill('Vaso de tecido 20')
  await page.getByRole('button', { name: /Vaso de tecido 20 L/ }).click()
  await page.getByRole('button', { name: 'Custos' }).click()
  await expect(page.getByText('Investimento').first()).toBeVisible()
  await expect(page.getByText('Vaso de tecido 20 L').first()).toBeVisible()
  await page.getByRole('button', { name: 'Análise' }).click()
  await expect(page.getByRole('heading', { name: /Ambiente na fase/ })).toBeVisible()
})

test('Orçamento: cria item, registra a compra e vê na aba Compras', async ({ page }) => {
  await irPara(page, 'Orçamento')
  await page.getByRole('button', { name: 'Novo item' }).first().click()
  await modal(page).getByLabel('Item', { exact: true }).fill('Painel LED de teste')
  await modal(page).getByLabel('Quantidade').fill('2')
  await modal(page).getByLabel('Preço unitário (R$)').fill('500')
  await modal(page).getByRole('button', { name: 'Criar item' }).click()
  await expect(page.getByText('Painel LED de teste')).toBeVisible()
  await expect(page.getByRole('button', { name: /A comprar/ })).toBeVisible()

  await page.getByRole('button', { name: 'Registrar compra' }).first().click()
  await modal(page).getByLabel('Loja').fill('Loja do bairro')
  await modal(page).getByLabel('Quantidade').fill('2')
  await modal(page).getByLabel('Preço pago (R$/un.)').fill('450')
  await modal(page).getByRole('button', { name: 'Registrar' }).click()
  await expect(modal(page)).toBeHidden()
  await expect(page.getByRole('button', { name: /Comprado/ })).toBeVisible()

  await page.getByRole('button', { name: 'Compras', exact: true }).click()
  await expect(page.getByText('Loja do bairro')).toBeVisible()
})

test('Diário: registra, exclui (vai para a Lixeira) e desfaz', async ({ page }) => {
  await criarEspaco(page, 'Estufa do diário')
  await irPara(page, 'Diário')
  await page.getByRole('button', { name: 'Novo registro' }).click()
  await modal(page).getByRole('button', { name: 'Poda' }).click()
  await modal(page).getByLabel('Título').fill('Desfolha leve')
  await modal(page).getByLabel('Anotação').fill('Tirei as folhas de baixo')
  await modal(page).getByRole('button', { name: 'Registrar' }).click()
  await expect(modal(page)).toBeHidden()
  await expect(page.getByText('Desfolha leve')).toBeVisible()

  await page.getByRole('button', { name: 'Excluir (vai para a Lixeira)' }).click()
  await expect(page.getByText('Desfolha leve')).toBeHidden()
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(page.getByText('Desfolha leve')).toBeVisible()
})

test('Lixeira: espaço excluído volta com Restaurar', async ({ page }) => {
  await criarEspaco(page, 'Espaço descartável')
  await page.getByRole('button', { name: 'Espaço descartável' }).first().click() // o nome abre o menu do espaço
  await page.getByRole('button', { name: 'Excluir este' }).click()
  await page.getByRole('button', { name: 'Mover para a Lixeira' }).click()
  await irPara(page, 'Lixeira')
  await expect(page.getByText('Espaço descartável')).toBeVisible()
  await page.getByRole('button', { name: 'Restaurar' }).click()
  await expect(page.getByText(/restaurado/)).toBeVisible()
  await irPara(page, 'Simulação')
  await expect(page.getByText('Espaço descartável').first()).toBeVisible()
})

test('Sensores: cria placa USB e importa leituras de um CSV', async ({ page, dados }) => {
  await criarEspaco(page, 'Estufa com sensores')
  await irPara(page, 'Sensores')
  await page.getByRole('button', { name: 'Nova placa' }).first().click()
  await modal(page).getByLabel('Nome').fill('Arduino de teste')
  await modal(page).getByRole('button', { name: 'Criar placa' }).click()
  await expect(page.getByText('Arduino de teste').first()).toBeVisible()
  await expect(page.getByText('Esperando as primeiras leituras')).toBeVisible()

  const csv = path.join(dados, 'logger.csv')
  fs.writeFileSync(csv, 'Data;Hora;Temperatura (°C);Umidade %\n01/12/2026;10:00;24,5;61\n01/12/2026;11:00;25,1;59\n')
  await page.getByRole('button', { name: 'Importar CSV' }).click()
  await modal(page).locator('input[type=file]').setInputFiles(csv)
  await expect(modal(page).getByText('logger.csv')).toBeVisible()
  await modal(page).getByLabel('Gravar no espaço').selectOption({ label: 'Estufa com sensores' })
  await modal(page).getByRole('button', { name: 'Importar' }).click()
  await expect(page.getByText('4 leituras importadas')).toBeVisible()

  // a importação aparece na linha do tempo do Diário
  await irPara(page, 'Diário')
  await expect(page.getByText(/4 leituras importadas de logger\.csv/)).toBeVisible()
})

test('Início: cria tarefa com passos, conclui e desfaz', async ({ page }) => {
  await irPara(page, 'Início')
  const nova = page.getByPlaceholder('Nova tarefa… (Enter para salvar)')
  await nova.fill('Ler o artigo de LED')
  await nova.press('Enter')
  await expect(page.getByText('Ler o artigo de LED')).toBeVisible()

  // editor completo: prioridade e passos
  await page.getByText('Ler o artigo de LED').click()
  await modal(page).getByRole('button', { name: 'Alta' }).click()
  const passo = modal(page).getByPlaceholder('Adicionar passo (Enter)')
  await passo.fill('Introdução')
  await passo.press('Enter')
  await passo.fill('Métodos')
  await passo.press('Enter')
  await modal(page).getByRole('button', { name: 'Salvar' }).click()
  await expect(modal(page)).toBeHidden()
  await expect(page.getByText('0/2')).toBeVisible()

  await page.getByRole('button', { name: 'Concluir', exact: true }).click()
  await expect(page.getByText('Tarefa concluída')).toBeVisible()
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(page.getByRole('heading', { name: /Hoje/ })).toBeVisible()
})

test('Projeto: cadastra o tema e cria um marco com tarefa', async ({ page }) => {
  await irPara(page, 'Projeto')
  await page.getByPlaceholder(/Viabilidade do cultivo/).fill('Cultivo indoor com LED')
  await page.getByPlaceholder(/Revisar a literatura/).fill('Revisar a literatura')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Cultivo indoor com LED' })).toBeVisible()

  await page.getByRole('button', { name: 'Marco', exact: true }).click()
  await modal(page).getByPlaceholder('Ex.: Revisão da literatura').fill('Etapa de teste')
  await modal(page).getByRole('button', { name: 'Salvar' }).click()
  await expect(modal(page)).toBeHidden()
  await page.getByText('Etapa de teste', { exact: true }).click()
  const nova = page.getByPlaceholder(/Nova tarefa em “Etapa de teste”/)
  await nova.fill('Tarefa do marco')
  await nova.press('Enter')
  await expect(page.getByText('Tarefa do marco')).toBeVisible()
  await expect(page.getByText('0/1 tarefas')).toBeVisible()
})

test('fechar o app guarda um backup automático', async ({ app, page, dados }) => {
  await criarEspaco(page, 'Para o backup')
  await app.close()
  const pasta = path.join(dados, 'dados', 'backups')
  expect(fs.readdirSync(pasta).some((n) => n.startsWith('auto-'))).toBe(true)
})

test.describe('primeiro uso', () => {
  test.use({ guia: true })

  test('guia: projeto, primeiro espaço e exemplo; não volta a abrir', async ({ page }) => {
    const guia = page.getByRole('dialog', { name: 'Boas-vindas ao Cannalab' })
    await guia.getByLabel('Seu nome').fill('Ana')
    await guia.getByLabel('Tema da pesquisa').fill('Fotoperíodo no cultivo indoor')
    await guia.getByRole('button', { name: 'Continuar' }).click()
    await expect(guia.getByRole('heading', { name: 'Onde as plantas vão ficar' })).toBeVisible()
    await guia.getByLabel('Nome', { exact: true }).fill('Estufa do guia')
    await guia.getByRole('button', { name: 'Criar espaço' }).click()
    await expect(guia.getByRole('heading', { name: /Resumos e planos com IA/ })).toBeVisible()
    await guia.getByRole('button', { name: 'Voltar' }).click() // o espaço já existe: não cria outro
    await expect(guia.getByText('Espaço pronto')).toBeVisible()
    await guia.getByRole('button', { name: 'Continuar' }).click()
    await guia.getByRole('button', { name: 'Continuar' }).click() // IA local (opcional)
    await guia.getByRole('button', { name: 'Carregar exemplo' }).click()
    await expect(guia).toBeHidden()
    await expect(page.getByRole('heading', { name: /Ana/ })).toBeVisible()
    await expect(page.getByText('Fotoperíodo no cultivo indoor').first()).toBeVisible() // barra lateral

    const espacos = await page.evaluate(async () => (await (await fetch('/api/simulacao/espacos')).json()).map((e: { nome: string }) => e.nome))
    expect(espacos).toContain('Estufa do guia') // criado uma vez só, mesmo voltando ao passo
    expect(espacos.filter((n: string) => n === 'Estufa do guia')).toHaveLength(1)
    await page.reload()
    await expect(page.getByRole('navigation')).toBeVisible()
    await page.waitForTimeout(1000)
    await expect(guia).toBeHidden()

    // e dá para rever pelas Configurações
    await irPara(page, 'Configurações')
    await page.getByRole('button', { name: 'Rever guia' }).click()
    await expect(guia).toBeVisible()
    await guia.getByRole('button', { name: 'Pular o guia' }).click()
    await expect(guia).toBeHidden()
  })
})

test('Inventário: planta, colhe, registra o peso seco e vê o rendimento', async ({ page }) => {
  await criarEspaco(page, 'Sala do inventário')
  await irPara(page, 'Inventário')
  await page.getByRole('button', { name: 'Plantar' }).click()
  await modal(page).getByLabel('Quantidade').fill('3')
  await modal(page).getByLabel('Genética').fill('Genética de teste')
  await modal(page).getByRole('button', { name: 'Plantar' }).click()
  await expect(modal(page)).toBeHidden()
  for (const codigo of ['P-001', 'P-002', 'P-003']) await expect(page.getByText(codigo, { exact: true }).first()).toBeVisible()

  // as plantas ocupam vasos na planta 2D do espaço
  const vasos = await page.evaluate(async () => {
    const [espaco] = await (await fetch('/api/simulacao/espacos')).json()
    const completo = await (await fetch(`/api/simulacao/espacos/${espaco.id}`)).json()
    return completo.objetos.filter((o: { planta_codigo?: string }) => o.planta_codigo).length
  })
  expect(vasos).toBe(3)

  await page.getByRole('button', { name: 'Colher', exact: true }).click()
  await modal(page).getByLabel(/Peso fresco total/).fill('300')
  await modal(page).getByRole('button', { name: 'Registrar colheita' }).click()
  await expect(modal(page)).toBeHidden()
  await page.getByRole('button', { name: /Lotes/ }).click()
  await page.getByRole('button', { name: 'Registrar peso seco' }).first().click()
  await modal(page).getByLabel(/Peso seco/).fill('75')
  await modal(page).getByRole('button', { name: 'Registrar' }).click()
  await expect(modal(page)).toBeHidden()
  await expect(page.getByText('25%').first()).toBeVisible() // 75 g de 300 g
  await expect(page.getByText('Seco', { exact: true }).first()).toBeVisible()
})

test('Biblioteca: referência com rascunho ABNT fica salva', async ({ page }) => {
  const id = await page.evaluate(async () => {
    const r = await fetch('/api/obras', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titulo: 'Efeito do fotoperíodo', autores: ['Silva, Ana Maria'], ano: 2021, periodico: 'Revista de Cultivo' }),
    })
    return (await r.json()).id as number
  })
  await page.evaluate((i) => { location.hash = `#/biblioteca/${i}` }, id)
  await page.getByRole('button', { name: 'Sugerir ABNT' }).click()
  const caixa = page.getByLabel('Referência', { exact: true })
  await expect(caixa).toHaveValue(/^SILVA, A\. M\. Efeito do fotoperíodo\. \*\*Revista de Cultivo\*\*, 2021\./)
  await expect(page.getByText(/Prévia:/)).toBeVisible()

  await caixa.fill('SILVA, A. M. Texto meu. **Revista**, 2021.')
  await caixa.blur()
  await expect(page.getByText('salvo ✓')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Referência', { exact: true })).toHaveValue('SILVA, A. M. Texto meu. **Revista**, 2021.')
})

test('fechar a janela pelo X encerra o app de verdade (e guarda o backup)', async ({ app, page, dados }) => {
  await criarEspaco(page, 'Para fechar')
  const processo = app.process()
  const saiu = new Promise<number | null>((ok) => processo.once('exit', (codigo) => ok(codigo)))
  await page.close() // como clicar no X: a janela é destruída antes de o app encerrar
  expect(await Promise.race([saiu, new Promise((ok) => setTimeout(() => ok('preso'), 25_000))])).toBe(0)
  const pasta = path.join(dados, 'dados', 'backups')
  expect(fs.readdirSync(pasta).some((n) => n.startsWith('auto-'))).toBe(true)
})

test.describe('computador sem aceleração 3D', () => {
  test.use({ sem3D: true })

  test('Simulação funciona sem a vista 3D', async ({ page }) => {
    const erros: string[] = []
    page.on('pageerror', (e) => erros.push(e.message))
    await criarEspaco(page, 'Sala sem 3D')
    await expect(page.getByText('Vista 3D indisponível neste computador')).toBeVisible()
    await page.getByPlaceholder('Buscar objeto…').fill('Vaso de tecido 20')
    await page.getByRole('button', { name: /Vaso de tecido 20 L/ }).click()
    await page.getByRole('button', { name: 'Custos' }).click()
    await expect(page.getByText('Vaso de tecido 20 L').first()).toBeVisible()
    await irPara(page, 'Inventário') // o menu continua funcionando
    await expect(page.getByRole('heading', { name: 'Inventário', exact: true })).toBeVisible()
    expect(erros).toEqual([])
  })
})
