import { http } from '../shared/api/client'

export type Unidade = 'un' | 'kg' | 'L' | 'm'

export interface Produto {
  id: string
  name: string
  sku: string
  barcode: string | null
  unit: Unidade
  salePrice: number
  salePriceFormatted: string
  status: 'active' | 'inactive'
  category: { id: string; name: string } | null
  currentStock: number
  quantityFormatted: string
  minStock: number
  minStockFormatted: string
}

export interface DadosDoProduto {
  name: string
  sku: string | null
  barcode: string | null
  unit: Unidade
  salePrice: number
  categoryId: string | null
  minStock: number
}

export async function listarProdutos(search: string, soAtivos = false) {
  const params = {
    ...(search.trim() && { search: search.trim() }),
    ...(soAtivos && { status: 'active' }),
  }
  return (await http.get<Produto[]>('/products', { params })).data
}

export async function criarProduto(dados: DadosDoProduto) {
  return (await http.post<Produto>('/products', dados)).data
}

export async function alterarProduto(
  id: string,
  dados: Partial<DadosDoProduto> & { status?: Produto['status'] },
) {
  return (await http.patch<Produto>(`/products/${id}`, dados)).data
}

export async function excluirProduto(id: string) {
  await http.delete(`/products/${id}`)
}
