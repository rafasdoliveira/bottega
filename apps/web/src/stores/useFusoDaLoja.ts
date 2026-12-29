import { useQuery } from '@tanstack/react-query'

import { buscarConfiguracoes } from './api'

// Chave própria: o formulário de configurações não pode abrir com valores antigos deste cache
export function useFusoDaLoja(storeId: string) {
  return useQuery({
    queryKey: ['fuso-da-loja', storeId],
    queryFn: async () => (await buscarConfiguracoes(storeId)).timezone,
    // Quem usa tem o fuso do aparelho como alternativa: insistir só atrasaria a tela
    retry: false,
    // Redesenha a cada nova consulta, mesmo com o fuso igual: "hoje" pode ter mudado
    notifyOnChangeProps: 'all',
  })
}
