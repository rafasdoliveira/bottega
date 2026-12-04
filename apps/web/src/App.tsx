import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { buscarPerfil, sair } from './auth/api'
import { LoginPage } from './auth/LoginPage'
import {
  mensagemDoErro,
  quandoPerderSessao,
  selecionarLoja,
  statusDoErro,
} from './shared/api/client'

const CHAVE_PERFIL = ['auth', 'me']

function Sessao() {
  const queryClient = useQueryClient()
  const [lojaId, setLojaId] = useState<string | null>(null)
  const [sessaoPerdida, setSessaoPerdida] = useState(false)
  const perfil = useQuery({
    queryKey: CHAVE_PERFIL,
    queryFn: buscarPerfil,
    retry: false,
    enabled: !sessaoPerdida,
  })

  // Nada da sessão anterior (perfil em cache, loja selecionada) pode passar para quem entrar depois
  const encerrarSessao = useCallback(() => {
    selecionarLoja(null)
    setLojaId(null)
    queryClient.removeQueries({ queryKey: CHAVE_PERFIL })
    setSessaoPerdida(true)
  }, [queryClient])

  useEffect(() => {
    quandoPerderSessao(encerrarSessao)
  }, [encerrarSessao])

  const lojas = perfil.data?.stores ?? []
  const lojaAtual = lojas.find((loja) => loja.id === lojaId) ?? lojas[0]
  useEffect(() => {
    selecionarLoja(lojaAtual?.id ?? null)
  }, [lojaAtual?.id])

  function voltarAoLogin() {
    void sair()
      .catch(() => undefined)
      .finally(encerrarSessao)
  }

  function aoEntrar() {
    setSessaoPerdida(false)
    void queryClient.invalidateQueries({ queryKey: CHAVE_PERFIL })
  }

  if (sessaoPerdida || statusDoErro(perfil.error) === 401) return <LoginPage aoEntrar={aoEntrar} />

  if (perfil.isPending) return <p className="p-6 text-slate-600">Carregando…</p>

  if (perfil.isError) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <p role="alert" className="rounded bg-red-50 p-4 text-red-700">
          {mensagemDoErro(perfil.error)}
        </p>
        <button type="button" className="text-sm text-slate-700 underline" onClick={voltarAoLogin}>
          Sair
        </button>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{perfil.data.tenant.name}</h1>
        <div className="flex items-center gap-4">
          {lojas.length > 1 ? (
            <label className="flex items-center gap-2 text-sm">
              Loja
              <select
                value={lojaAtual?.id}
                onChange={(evento) => setLojaId(evento.target.value)}
                className="rounded border border-slate-300 px-2 py-1"
              >
                {lojas.map((loja) => (
                  <option key={loja.id} value={loja.id}>
                    {loja.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="text-sm">{lojaAtual?.name}</span>
          )}
          <button type="button" className="text-sm underline" onClick={voltarAoLogin}>
            Sair
          </button>
        </div>
      </header>
    </main>
  )
}

export function App() {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <Sessao />
    </QueryClientProvider>
  )
}
