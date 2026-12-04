import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createHashRouter } from 'react-router-dom'
import { ProvedorAvisos } from './componentes/avisos'
import { ErroPagina } from './componentes/ErroPagina'
import { Layout } from './componentes/Layout'
import { AplicarAparencia } from './lib/configuracoes'
import './index.css'

// Cada seção é carregada sob demanda: o app abre rápido e o leitor de PDF
// (a parte mais pesada) só é baixado quando um PDF é aberto.
const Inicio = lazy(() => import('./paginas/inicio/Inicio'))
const Projeto = lazy(() => import('./paginas/projeto/Projeto'))
const Biblioteca = lazy(() => import('./paginas/biblioteca/Biblioteca'))
const Leitor = lazy(() => import('./paginas/biblioteca/Leitor'))
const Simulacao = lazy(() => import('./paginas/simulacao/Simulacao'))
const Diario = lazy(() => import('./paginas/diario/Diario'))
const Inventario = lazy(() => import('./paginas/inventario/Inventario'))
const Sensores = lazy(() => import('./paginas/sensores/Sensores'))
const Lixeira = lazy(() => import('./paginas/lixeira/Lixeira'))
const Painel = lazy(() => import('./paginas/painel/Painel'))
const Orcamento = lazy(() => import('./paginas/orcamento/Orcamento'))
const Configuracoes = lazy(() => import('./paginas/configuracoes/Configuracoes'))

const cliente = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
})

// Rotas com "#" funcionam em qualquer servidor e dentro do Electron
const rotas = createHashRouter([
  {
    element: <Layout />,
    errorElement: <ErroPagina />,
    children: [{
      errorElement: <ErroPagina />, // erro numa seção aparece dentro do Layout, com o menu
      children: [
      { path: '/', element: <Inicio /> },
      { path: '/projeto', element: <Projeto /> },
      { path: '/biblioteca', element: <Biblioteca /> },
      { path: '/biblioteca/:obraId', element: <Biblioteca /> },
      { path: '/simulacao', element: <Simulacao /> },
      { path: '/diario', element: <Diario /> },
      { path: '/inventario', element: <Inventario /> },
      { path: '/sensores', element: <Sensores /> },
      { path: '/lixeira', element: <Lixeira /> },
      { path: '/painel', element: <Painel /> },
      { path: '/orcamento', element: <Orcamento /> },
      { path: '/configuracoes', element: <Configuracoes /> },
      ],
    }],
  },
  { path: '/leitor/:arquivoId', element: <Suspense fallback={null}><Leitor /></Suspense>, errorElement: <ErroPagina /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <ProvedorAvisos>
        <AplicarAparencia />
        <RouterProvider router={rotas} />
      </ProvedorAvisos>
    </QueryClientProvider>
  </StrictMode>,
)
