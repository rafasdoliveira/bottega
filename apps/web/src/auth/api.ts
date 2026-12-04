import { definirTokenDeAcesso, http } from '../shared/api/client'

export interface Perfil {
  user: { id: string; name: string; email: string; mustChangePassword: boolean }
  tenant: { id: string; name: string }
  role: 'admin' | 'operator'
  stores: { id: string; name: string }[]
}

export const MENSAGEM_TROCAR_SENHA = 'Troque a senha provisória para continuar'

export async function entrar(email: string, password: string) {
  const { data } = await http.post<{ accessToken: string; mustChangePassword?: boolean }>(
    '/auth/login',
    { email, password },
  )
  definirTokenDeAcesso(data.accessToken)
  return { precisaTrocarSenha: data.mustChangePassword === true }
}

export async function trocarSenha(currentPassword: string, newPassword: string) {
  await http.post('/auth/change-password', { currentPassword, newPassword })
}

export async function sair() {
  await http.post('/auth/logout').finally(() => definirTokenDeAcesso(null))
}

export async function buscarPerfil() {
  const { data } = await http.get<Perfil>('/auth/me')
  return data
}
