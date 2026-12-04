import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import pacote from './package.json' with { type: 'json' }

// Em desenvolvimento (npm run dev) a interface roda em :5173 e repassa /api
// para o servidor Python em :8765. No app final, o próprio Python serve o dist/.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __VERSAO__: JSON.stringify(pacote.version) },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8765' },
  },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 1500,
  },
})
