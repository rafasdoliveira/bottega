import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { listarProdutos } from './api'

export type { Produto } from './api'

/** Produtos com o saldo da loja selecionada: cada loja tem a sua lista em cache. */
export function useProdutos(storeId: string, termo: string, soAtivos = false) {
  return useQuery({
    queryKey: ['produtos', storeId, termo, soAtivos],
    queryFn: () => listarProdutos(termo, soAtivos),
    placeholderData: keepPreviousData,
  })
}
