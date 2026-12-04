// Abre o Cannalab (Electron) para um teste, com dados e perfil temporários.
// Nada toca a sua pasta dados/ de verdade.
import { type ElectronApplication, type Page, test as base, _electron as electron, expect } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Desde o Electron 45 o programa não vem no "npm ci": é baixado na primeira vez que alguém pede o
// caminho dele (require('electron')). Pedir assim funciona numa máquina nova, como a do GitHub Actions.
const ELECTRON = createRequire(path.join(RAIZ, 'aplicativo', 'package.json'))('electron') as unknown as string

interface Cannalab { app: ElectronApplication; page: Page; dados: string; guia: boolean; sem3D: boolean }

export const test = base.extend<Cannalab>({
  // Banco vazio = o guia de primeiro uso abre. Por padrão os testes o pulam; test.use({ guia: true }) o mantém.
  guia: [false, { option: true }],
  // Simula um computador sem aceleração 3D (como a máquina do GitHub Actions): test.use({ sem3D: true })
  sem3D: [false, { option: true }],
  // eslint-disable-next-line no-empty-pattern
  dados: async ({}, usar) => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cannalab-e2e-'))
    await usar(pasta)
    fs.rmSync(pasta, { recursive: true, force: true })
  },
  app: async ({ dados, sem3D }, usar) => {
    if (!fs.existsSync(path.join(RAIZ, 'interface', 'dist', 'index.html'))) throw new Error('Rode "npm run build" na pasta interface antes.')
    const app = await electron.launch({
      executablePath: ELECTRON,
      args: [...(sem3D ? ['--disable-gpu', '--disable-software-rasterizer'] : []), path.join(RAIZ, 'aplicativo')],
      env: {
        ...process.env,
        CANNALAB_DADOS: path.join(dados, 'dados'),
        CANNALAB_PERFIL: path.join(dados, 'perfil'),
        CANNALAB_SEM_SENSORES: '1',
        CANNALAB_SEM_ATUALIZACAO: '1',
      },
    })
    await usar(app)
    await app.close().catch(() => {})
  },
  page: async ({ app, guia }, usar) => {
    const page = await app.firstWindow()
    await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+/, { timeout: 40_000 })
    await expect(page.getByRole('navigation')).toBeVisible()
    const boasVindas = page.getByRole('dialog', { name: 'Boas-vindas ao Cannalab' })
    await expect(boasVindas).toBeVisible()
    if (!guia) {
      await boasVindas.getByRole('button', { name: 'Pular o guia' }).click()
      await expect(boasVindas).toBeHidden()
    }
    await usar(page)
  },
})

export { expect }

/** Vai para uma seção pela barra lateral. */
export async function irPara(page: Page, secao: string) {
  await page.getByRole('navigation').getByRole('link', { name: secao }).click()
}

/** O modal aberto (há no máximo um). */
export const modal = (page: Page) => page.getByRole('dialog')
