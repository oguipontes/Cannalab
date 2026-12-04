// Testes da interface (Playwright): abrem o app de verdade (Electron + servidor Python)
// com uma pasta de dados temporária e fazem os fluxos como um usuário faria.
//
//   npm run test:e2e        (compila a interface e roda tudo)
//   npx playwright test --headed --grep Diário   (só um, vendo a janela)
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // cada teste abre um app inteiro: um de cada vez
  retries: process.env.CI ? 1 : 0, // no GitHub (máquina mais lenta), uma segunda chance contra lentidão ocasional
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-relatorio' }]],
  outputDir: 'e2e-resultados',
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
})
