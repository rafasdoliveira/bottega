import type { Perfil } from '../../auth/api'

export type Modulo =
  'pdv' | 'caixa' | 'produtos' | 'vendas' | 'estoque' | 'relatorios' | 'configuracoes' | 'usuarios'

export interface ItemDoMenu {
  id: Modulo
  nome: string
  soAdmin: boolean
}

export interface GrupoDoMenu {
  nome: string
  itens: ItemDoMenu[]
}

// Tabela de papéis da SPEC-008; a API recusa com 403 o que o menu esconde
const GRUPOS: GrupoDoMenu[] = [
  {
    nome: 'Operação',
    itens: [
      { id: 'pdv', nome: 'PDV', soAdmin: false },
      { id: 'vendas', nome: 'Vendas', soAdmin: false },
      { id: 'caixa', nome: 'Caixa', soAdmin: false },
    ],
  },
  {
    nome: 'Catálogo',
    itens: [
      { id: 'produtos', nome: 'Produtos', soAdmin: false },
      { id: 'estoque', nome: 'Estoque', soAdmin: true },
    ],
  },
  { nome: 'Gestão', itens: [{ id: 'relatorios', nome: 'Relatórios', soAdmin: true }] },
  {
    nome: 'Administração',
    itens: [
      { id: 'configuracoes', nome: 'Configurações', soAdmin: true },
      { id: 'usuarios', nome: 'Usuários', soAdmin: true },
    ],
  },
]

export function gruposDoPapel(papel: Perfil['role']) {
  return GRUPOS.map((grupo) => ({
    ...grupo,
    itens: grupo.itens.filter((item) => papel === 'admin' || !item.soAdmin),
  })).filter((grupo) => grupo.itens.length > 0)
}
