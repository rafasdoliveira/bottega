import { http } from '../shared/api/client'

export type Papel = 'admin' | 'operator'

export interface Usuario {
  id: string
  name: string
  email: string
  role: Papel
  status: 'active' | 'inactive'
  stores: { id: string; name: string }[]
}

export interface NovoUsuario {
  name: string
  email: string
  role: Papel
  storeIds: string[]
}

export async function listarUsuarios() {
  return (await http.get<Usuario[]>('/users')).data
}

export async function criarUsuario(dados: NovoUsuario) {
  return (await http.post<Usuario & { temporaryPassword: string }>('/users', dados)).data
}

export async function alterarUsuario(
  id: string,
  dados: Partial<{ role: Papel; status: Usuario['status']; storeIds: string[] }>,
) {
  return (await http.patch<Usuario>(`/users/${id}`, dados)).data
}

export async function redefinirSenha(id: string) {
  return (await http.post<{ temporaryPassword: string }>(`/users/${id}/reset-password`)).data
}
