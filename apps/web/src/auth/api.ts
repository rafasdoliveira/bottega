import { definirTokenDeAcesso, http } from '../shared/api/client'

export interface Perfil {
  user: { id: string; name: string; email: string; mustChangePassword: boolean }
  tenant: { id: string; name: string }
  role: 'admin' | 'operator'
  stores: { id: string; name: string }[]
}

export async function entrar(email: string, password: string) {
  const { data } = await http.post<{ accessToken: string }>('/auth/login', { email, password })
  definirTokenDeAcesso(data.accessToken)
}

export async function sair() {
  await http.post('/auth/logout').finally(() => definirTokenDeAcesso(null))
}

export async function buscarPerfil() {
  const { data } = await http.get<Perfil>('/auth/me')
  return data
}
