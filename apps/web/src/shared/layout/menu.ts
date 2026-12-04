import type { Perfil } from '../../auth/api'

export type Modulo =
  'pdv' | 'caixa' | 'produtos' | 'vendas' | 'estoque' | 'relatorios' | 'configuracoes' | 'usuarios'

// Tabela de papéis da SPEC-008; a API recusa com 403 o que o menu esconde
const MODULOS: { id: Modulo; nome: string; soAdmin: boolean }[] = [
  { id: 'pdv', nome: 'PDV', soAdmin: false },
  { id: 'caixa', nome: 'Caixa', soAdmin: false },
  { id: 'produtos', nome: 'Produtos', soAdmin: false },
  { id: 'vendas', nome: 'Vendas', soAdmin: false },
  { id: 'estoque', nome: 'Estoque', soAdmin: true },
  { id: 'relatorios', nome: 'Relatórios', soAdmin: true },
  { id: 'configuracoes', nome: 'Configurações', soAdmin: true },
  { id: 'usuarios', nome: 'Usuários', soAdmin: true },
]

export function modulosDoPapel(papel: Perfil['role']) {
  return MODULOS.filter((modulo) => papel === 'admin' || !modulo.soAdmin)
}
