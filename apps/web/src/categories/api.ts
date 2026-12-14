import { http } from '../shared/api/client'

export interface Categoria {
  id: string
  name: string
}

export async function listarCategorias() {
  return (await http.get<Categoria[]>('/categories')).data
}

export async function criarCategoria(name: string) {
  return (await http.post<Categoria>('/categories', { name })).data
}

export async function renomearCategoria(id: string, name: string) {
  return (await http.patch<Categoria>(`/categories/${id}`, { name })).data
}
