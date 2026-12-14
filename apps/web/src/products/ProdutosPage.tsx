import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDeferredValue, useState } from 'react'

import type { Perfil } from '../auth/api'
import { CategoriasCard } from '../categories/CategoriasCard'
import { useCategorias } from '../categories/useCategorias'
import { mensagemDoErro } from '@/shared/api/client'
import { Aviso, type MensagemDeAviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/ui/alert-dialog'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'

import { alterarProduto, excluirProduto, listarProdutos, type Produto } from './api'
import { FormularioDeProduto } from './FormularioDeProduto'

type Edicao = { modo: 'novo' } | { modo: 'editar'; produto: Produto } | null

function AcoesDoProduto({
  produto,
  aoEditar,
  aoConcluir,
  aoFalhar,
}: {
  produto: Produto
  aoEditar: () => void
  aoConcluir: (mensagem: string) => void
  aoFalhar: (mensagem: string) => void
}) {
  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    try {
      await acao()
      aoConcluir(mensagem)
    } catch (falha) {
      aoFalhar(mensagemDoErro(falha))
    }
  }

  const ativo = produto.status === 'active'
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Editar ${produto.name}`}
        onClick={aoEditar}
      >
        Editar
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`${ativo ? 'Inativar' : 'Reativar'} ${produto.name}`}
        onClick={() =>
          void executar(
            () => alterarProduto(produto.id, { status: ativo ? 'inactive' : 'active' }),
            ativo ? 'Produto inativado' : 'Produto reativado',
          )
        }
      >
        {ativo ? 'Inativar' : 'Reativar'}
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" size="sm" variant="outline" aria-label={`Excluir ${produto.name}`}>
            Excluir
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {produto.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              O cadastro sai de todas as lojas. Produto com vendas não pode ser excluído: inative-o.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => void executar(() => excluirProduto(produto.id), 'Produto excluído')}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export function ProdutosPage({ storeId, papel }: { storeId: string; papel: Perfil['role'] }) {
  const queryClient = useQueryClient()
  const admin = papel === 'admin'
  const [busca, setBusca] = useState('')
  const termo = useDeferredValue(busca.trim())
  // O saldo vem da loja selecionada: cada loja tem a sua lista em cache
  const produtos = useQuery({
    queryKey: ['produtos', storeId, termo, admin],
    // O operador consulta só os ativos (SPEC-002, "Quem usa"); o administrador gerencia todos
    queryFn: () => listarProdutos(termo, !admin),
    placeholderData: keepPreviousData,
  })
  const categorias = useCategorias(admin)
  const [edicao, setEdicao] = useState<Edicao>(null)
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)

  function concluir(mensagem: string) {
    setEdicao(null)
    setAviso({ texto: mensagem, tipo: 'ok' })
    void queryClient.invalidateQueries({ queryKey: ['produtos'] })
  }

  function abrir(nova: Edicao) {
    setAviso(null)
    setEdicao(nova)
  }

  const vazio = produtos.data?.length === 0 && termo === ''
  const botaoCadastrar = admin && (
    <Button type="button" onClick={() => abrir({ modo: 'novo' })}>
      Cadastrar produto
    </Button>
  )

  return (
    <div className="flex flex-col gap-6">
      {aviso && <Aviso {...aviso} />}
      {edicao && (
        <FormularioDeProduto
          key={edicao.modo === 'editar' ? edicao.produto.id : 'novo'}
          produto={edicao.modo === 'editar' ? edicao.produto : undefined}
          categorias={categorias.data ?? []}
          aoSalvar={() => concluir('Produto salvo')}
          aoCancelar={() => setEdicao(null)}
        />
      )}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Catálogo</h2>
          </CardTitle>
          <CardDescription>Produtos da empresa, com o saldo desta loja.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-64 flex-1">
              <Campo rotulo="Buscar produto">
                <Input
                  type="search"
                  placeholder="Nome, SKU ou código de barras"
                  value={busca}
                  onChange={(evento) => setBusca(evento.target.value)}
                />
              </Campo>
            </div>
            {!produtos.isPending && !vazio && !edicao && botaoCadastrar}
          </div>
          {produtos.isPending && <p className="text-muted-foreground">Carregando…</p>}
          {produtos.isError && <Aviso texto={mensagemDoErro(produtos.error)} tipo="erro" />}
          {vazio && (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
              <p className="font-medium">Nenhum produto cadastrado</p>
              {!edicao && botaoCadastrar}
            </div>
          )}
          {produtos.data?.length === 0 && termo !== '' && (
            <p className="text-muted-foreground">Nenhum produto encontrado</p>
          )}
          {produtos.data && produtos.data.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead className="text-right">Preço</TableHead>
                  <TableHead className="text-right">Estoque</TableHead>
                  <TableHead>Situação</TableHead>
                  {admin && <TableHead>Ações</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {produtos.data.map((produto) => (
                  <TableRow key={produto.id}>
                    <TableCell className="font-medium">{produto.name}</TableCell>
                    <TableCell>{produto.sku}</TableCell>
                    <TableCell>{produto.category?.name ?? '—'}</TableCell>
                    <TableCell className="text-right">{produto.salePriceFormatted}</TableCell>
                    <TableCell className="text-right">{produto.quantityFormatted}</TableCell>
                    <TableCell>
                      <Badge variant={produto.status === 'active' ? 'secondary' : 'outline'}>
                        {produto.status === 'active' ? 'Ativo' : 'Inativo'}
                      </Badge>
                    </TableCell>
                    {admin && (
                      <TableCell>
                        <AcoesDoProduto
                          produto={produto}
                          aoEditar={() => abrir({ modo: 'editar', produto })}
                          aoConcluir={concluir}
                          aoFalhar={(texto) => setAviso({ texto, tipo: 'erro' })}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {admin && (
        <div className="max-w-xl">
          <CategoriasCard />
        </div>
      )}
    </div>
  )
}
