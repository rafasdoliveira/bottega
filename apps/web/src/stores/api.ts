import { http } from '../shared/api/client'

export interface Loja {
  id: string
  name: string
  cnpj: string | null
  address: string | null
  phone: string | null
}

export interface Configuracoes {
  requireOpenCashSession: boolean
  allowNegativeStock: boolean
  operatorMaxDiscountPercent: number
  timezone: string
}

export async function buscarLoja(id: string) {
  return (await http.get<Loja>(`/stores/${id}`)).data
}

export async function alterarLoja(id: string, dados: Omit<Loja, 'id'>) {
  return (await http.patch<Loja>(`/stores/${id}`, dados)).data
}

export async function buscarConfiguracoes(id: string) {
  return (await http.get<Configuracoes>(`/stores/${id}/settings`)).data
}

export async function alterarConfiguracoes(id: string, dados: Configuracoes) {
  return (await http.patch<Configuracoes>(`/stores/${id}/settings`, dados)).data
}

export async function criarLoja(name: string) {
  return (await http.post<Loja>('/stores', { name })).data
}
