import { useQuery } from '@tanstack/react-query'

import { listarCategorias } from './api'

export const CHAVE_CATEGORIAS = ['categorias']

export function useCategorias(habilitado = true) {
  return useQuery({ queryKey: CHAVE_CATEGORIAS, queryFn: listarCategorias, enabled: habilitado })
}
