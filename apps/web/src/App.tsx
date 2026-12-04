import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { buscarPerfil, MENSAGEM_TROCAR_SENHA, type Perfil, sair } from './auth/api'
import { LoginPage } from './auth/LoginPage'
import { TrocarSenhaPage } from './auth/TrocarSenhaPage'
import {
  mensagemDoErro,
  quandoPerderSessao,
  selecionarLoja,
  statusDoErro,
} from './shared/api/client'
import { type Modulo, modulosDoPapel } from './shared/layout/menu'
import { ConfiguracaoDaLojaPage } from './stores/ConfiguracaoDaLojaPage'
import { NovaLoja } from './stores/NovaLoja'
import { UsuariosPage } from './users/UsuariosPage'

const CHAVE_PERFIL = ['auth', 'me']

function AreaDeTrabalho({
  perfil,
  storeId,
  aoSair,
  seletorDeLoja,
}: {
  perfil: Perfil
  storeId: string | undefined
  aoSair: () => void
  seletorDeLoja: React.ReactNode
}) {
  const modulos = modulosDoPapel(perfil.role)
  const [modulo, setModulo] = useState<Modulo>(modulos[0]!.id)
  const atual = modulos.find((item) => item.id === modulo) ?? modulos[0]!

  let conteudo: React.ReactNode = (
    <p className="text-slate-600">{atual.nome}: nada por aqui ainda.</p>
  )
  if (atual.id === 'configuracoes' && storeId) {
    conteudo = (
      <div className="flex flex-col gap-6">
        <ConfiguracaoDaLojaPage key={storeId} storeId={storeId} />
        <div className="max-w-md">
          <NovaLoja />
        </div>
      </div>
    )
  }
  if (atual.id === 'usuarios') conteudo = <UsuariosPage lojas={perfil.stores} />

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4">
        <h1 className="text-2xl font-semibold">{perfil.tenant.name}</h1>
        <div className="flex items-center gap-4">
          {seletorDeLoja}
          <button type="button" className="text-sm underline" onClick={aoSair}>
            Sair
          </button>
        </div>
      </header>
      <div className="flex flex-col md:flex-row">
        <nav
          aria-label="Módulos"
          className="border-b border-slate-200 bg-white p-4 md:min-h-screen md:w-52 md:border-r md:border-b-0"
        >
          <ul className="flex flex-wrap gap-2 md:flex-col">
            {modulos.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={item.id === atual.id ? 'page' : undefined}
                  onClick={() => setModulo(item.id)}
                  className={`w-full rounded px-3 py-2 text-left text-sm ${
                    item.id === atual.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'
                  }`}
                >
                  {item.nome}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <main className="flex-1 p-6">{conteudo}</main>
      </div>
    </div>
  )
}

function Sessao() {
  const queryClient = useQueryClient()
  const [lojaId, setLojaId] = useState<string | null>(null)
  const [sessaoPerdida, setSessaoPerdida] = useState(false)
  const [trocandoSenha, setTrocandoSenha] = useState(false)
  const perfil = useQuery({
    queryKey: CHAVE_PERFIL,
    queryFn: buscarPerfil,
    retry: false,
    enabled: !sessaoPerdida && !trocandoSenha,
  })

  // Nada da sessão anterior (perfil em cache, loja selecionada) pode passar para quem entrar depois
  const encerrarSessao = useCallback(() => {
    selecionarLoja(null)
    setLojaId(null)
    setTrocandoSenha(false)
    queryClient.removeQueries()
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

  function aoEntrar({ precisaTrocarSenha }: { precisaTrocarSenha: boolean }) {
    setSessaoPerdida(false)
    setTrocandoSenha(precisaTrocarSenha)
    void queryClient.invalidateQueries({ queryKey: CHAVE_PERFIL })
  }

  function aoTrocarSenha() {
    setTrocandoSenha(false)
    void queryClient.invalidateQueries({ queryKey: CHAVE_PERFIL })
  }

  if (sessaoPerdida || statusDoErro(perfil.error) === 401) return <LoginPage aoEntrar={aoEntrar} />

  if (trocandoSenha || (perfil.isError && mensagemDoErro(perfil.error) === MENSAGEM_TROCAR_SENHA)) {
    return <TrocarSenhaPage aoTrocar={aoTrocarSenha} aoSair={voltarAoLogin} />
  }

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

  const seletorDeLoja =
    lojas.length > 1 ? (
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
    )

  return (
    <AreaDeTrabalho
      perfil={perfil.data}
      storeId={lojaAtual?.id}
      aoSair={voltarAoLogin}
      seletorDeLoja={seletorDeLoja}
    />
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
