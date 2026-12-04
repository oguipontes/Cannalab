// Sensores: tipos e consultas (aba Sensores, Simulação e Painel).
import { useQuery } from '@tanstack/react-query'
import { api } from './api'

export type EstadoPlaca = 'conectada' | 'aguardando' | 'erro' | 'desligada' | 'sem_porta'

export interface Canal {
  id: number
  placa_id: number
  chave: string
  nome: string | null
  metrica: string | null
  espaco_id: number | null
  espaco: string | null
  fator: number
  ajuste: number
  ativo: number
  estado: 'ok' | 'abaixo' | 'acima' | null
  ultimo_valor: number | null
  ultima_leitura: string | null
}

export interface Placa {
  id: number
  nome: string
  modelo: 'arduino' | 'esp32' | 'esp8266' | 'outro'
  conexao: 'usb' | 'rede'
  porta: string | null
  baud: number
  identificador: string | null
  ativa: number
  ultimo_contato: string | null
  estado: EstadoPlaca
  mensagem: string | null
  canais: Canal[]
}

export interface VisaoSensores {
  placas: Placa[]
  config: {
    rede_ativa: boolean; rede_porta: number; rede_token: string; intervalo_s: number; ip_local: string | null
    rede: { ativa: boolean; porta: number | null; erro: string | null }
  }
  metricas: { chave: string; rotulo: string; unidade: string; casas: number; grupo: string }[]
}

export interface AoVivo {
  estados: Record<string, { estado: EstadoPlaca; mensagem: string | null }>
  monitor: Record<string, [string, string][]>
  ao_vivo: Record<string, [number, number][]>
  rede: { ativa: boolean; porta: number | null; erro: string | null }
  intervalo_s: number
  contatos: Record<string, string | null>
}

export interface PortaSerial { porta: string; descricao: string; fabricante: string | null; provavel: boolean }
export interface PontoSerie { data: string; valor: number; minimo: number; maximo: number; origem: string }

export const useSensores = () => useQuery({ queryKey: ['sensores'], queryFn: () => api.get<VisaoSensores>('/sensores') })

/** Leituras ao vivo: atualiza a cada 2 s enquanto a tela está aberta. */
export const useAoVivo = (ligado = true) =>
  useQuery({ queryKey: ['sensores', 'ao-vivo'], queryFn: () => api.get<AoVivo>('/sensores/ao-vivo'), refetchInterval: ligado ? 2000 : false, enabled: ligado })

export const COR_ESTADO: Record<EstadoPlaca, string> = {
  conectada: 'var(--verde)', aguardando: 'var(--amarelo)', erro: 'var(--vermelho)', desligada: 'var(--fraco)', sem_porta: 'var(--fraco)',
}
export const TEXTO_ESTADO: Record<EstadoPlaca, string> = {
  conectada: 'Recebendo', aguardando: 'Aguardando', erro: 'Erro', desligada: 'Desligada', sem_porta: 'Escolha a porta',
}
