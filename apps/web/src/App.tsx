import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOutIcon, StoreIcon } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useState } from 'react'

import {
  mensagemDoErro,
  quandoPerderSessao,
  selecionarLoja,
  statusDoErro,
} from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { BarraLateral } from '@/shared/layout/BarraLateral'
import { gruposDoPapel, type Modulo } from '@/shared/layout/menu'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/shared/ui/breadcrumb'
import { Button } from '@/shared/ui/button'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Separator } from '@/shared/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/shared/ui/sidebar'
import { TooltipProvider } from '@/shared/ui/tooltip'

import { buscarPerfil, MENSAGEM_TROCAR_SENHA, type Perfil, sair } from './auth/api'
import { LoginPage } from './auth/LoginPage'
import { TrocarSenhaPage } from './auth/TrocarSenhaPage'
import { CaixaPage } from './cash-sessions/CaixaPage'
import { ProdutosPage } from './products/ProdutosPage'
import { EstoquePage } from './stock/EstoquePage'
import { ConfiguracaoDaLojaPage } from './stores/ConfiguracaoDaLojaPage'
import { NovaLoja } from './stores/NovaLoja'
import { UsuariosPage } from './users/UsuariosPage'

const CHAVE_PERFIL = ['auth', 'me']

function AreaDeTrabalho({
  perfil,
  loja,
  aoSair,
  seletorDeLoja,
}: {
  perfil: Perfil
  loja: { id: string; name: string } | undefined
  aoSair: () => void
  seletorDeLoja: ReactNode
}) {
  const storeId = loja?.id
  const grupos = gruposDoPapel(perfil.role)
  const [modulo, setModulo] = useState<Modulo>(grupos[0]!.itens[0]!.id)
  const grupoAtual =
    grupos.find((grupo) => grupo.itens.some((item) => item.id === modulo)) ?? grupos[0]!
  const atual = grupoAtual.itens.find((item) => item.id === modulo) ?? grupoAtual.itens[0]!

  let conteudo: ReactNode = (
    <p className="text-muted-foreground">{atual.nome}: nada por aqui ainda.</p>
  )
  if (atual.id === 'configuracoes' && storeId) {
    conteudo = (
      <div className="flex flex-col gap-6">
        <ConfiguracaoDaLojaPage key={storeId} storeId={storeId} />
        <div className="max-w-xl">
          <NovaLoja />
        </div>
      </div>
    )
  }
  if (atual.id === 'produtos' && storeId) {
    conteudo = <ProdutosPage key={storeId} storeId={storeId} papel={perfil.role} />
  }
  if (atual.id === 'caixa' && storeId) {
    conteudo = <CaixaPage key={storeId} storeId={storeId} papel={perfil.role} />
  }
  if (atual.id === 'estoque' && storeId) conteudo = <EstoquePage key={storeId} storeId={storeId} />
  if (atual.id === 'usuarios') conteudo = <UsuariosPage lojas={perfil.stores} />

  return (
    <SidebarProvider>
      <BarraLateral
        empresa={perfil.tenant.name}
        grupos={grupos}
        atual={atual.id}
        aoEscolher={setModulo}
        rodape={
          <div className="flex flex-col gap-3 p-2">
            {seletorDeLoja}
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{perfil.user.name}</span>
              <Button type="button" size="sm" variant="ghost" onClick={aoSair}>
                <LogOutIcon />
                Sair
              </Button>
            </div>
          </div>
        }
      />
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem className="hidden md:block">{grupoAtual.nome}</BreadcrumbItem>
              <BreadcrumbSeparator className="hidden md:block" />
              <BreadcrumbItem>
                <BreadcrumbPage>{atual.nome}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          {/* A loja decide os dados da tela (X-Store-Id): fica à vista mesmo com o menu fechado */}
          {loja && (
            <span className="ml-auto flex items-center gap-1.5 truncate text-sm text-muted-foreground">
              <StoreIcon className="size-4" />
              {loja.name}
            </span>
          )}
        </header>
        <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
          <h1 className="text-2xl font-semibold">{atual.nome}</h1>
          {conteudo}
        </div>
      </SidebarInset>
    </SidebarProvider>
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

  if (perfil.isPending) return <p className="p-6 text-muted-foreground">Carregando…</p>

  if (perfil.isError) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 bg-muted p-6">
        <div className="w-full max-w-sm">
          <Aviso texto={mensagemDoErro(perfil.error)} tipo="erro" />
        </div>
        <Button type="button" variant="ghost" onClick={voltarAoLogin}>
          Sair
        </Button>
      </main>
    )
  }

  const seletorDeLoja =
    lojas.length > 1 ? (
      <Campo rotulo="Loja">
        <NativeSelect
          size="sm"
          className="w-full"
          value={lojaAtual?.id}
          onChange={(evento) => setLojaId(evento.target.value)}
        >
          {lojas.map((loja) => (
            <NativeSelectOption key={loja.id} value={loja.id}>
              {loja.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Campo>
    ) : null

  return (
    <AreaDeTrabalho
      perfil={perfil.data}
      loja={lojaAtual}
      aoSair={voltarAoLogin}
      seletorDeLoja={seletorDeLoja}
    />
  )
}

export function App() {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Sessao />
      </TooltipProvider>
    </QueryClientProvider>
  )
}
