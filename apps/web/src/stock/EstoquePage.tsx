import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useDeferredValue, useState } from 'react'

import { type Produto, useProdutos } from '../products/useProdutos'
import { mensagemDoErro } from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'

import { listarMovimentacoes } from './api'
import { FormularioDeAjuste, FormularioDeEntrada } from './FormulariosDeMovimentacao'

const TIPOS = { entry: 'Entrada', adjustment: 'Ajuste', sale: 'Venda' } as const

const dataEHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function Historico({ storeId, productId }: { storeId: string; productId: string }) {
  const movimentacoes = useQuery({
    queryKey: ['movimentacoes', storeId, productId],
    queryFn: () => listarMovimentacoes(productId),
  })

  if (movimentacoes.isPending) return <p className="text-muted-foreground">Carregando…</p>
  if (movimentacoes.isError) {
    return <Aviso texto={mensagemDoErro(movimentacoes.error)} tipo="erro" />
  }
  if (movimentacoes.data.length === 0) {
    return <p className="text-muted-foreground">Nenhuma movimentação encontrada</p>
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Data</TableHead>
          <TableHead>Tipo</TableHead>
          <TableHead className="text-right">Quantidade</TableHead>
          <TableHead className="text-right">Custo total</TableHead>
          <TableHead className="text-right">Saldo depois</TableHead>
          <TableHead className="text-right">Custo médio</TableHead>
          <TableHead>Motivo</TableHead>
          <TableHead>Usuário</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {movimentacoes.data.map((movimentacao) => (
          <TableRow key={movimentacao.id}>
            <TableCell>{dataEHora.format(new Date(movimentacao.createdAt))}</TableCell>
            <TableCell>{TIPOS[movimentacao.type]}</TableCell>
            <TableCell className="text-right">{movimentacao.quantityFormatted}</TableCell>
            <TableCell className="text-right">{movimentacao.totalCostFormatted ?? '—'}</TableCell>
            <TableCell className="text-right">{movimentacao.stockAfterFormatted}</TableCell>
            <TableCell className="text-right">{movimentacao.averageCostFormatted}</TableCell>
            <TableCell>{movimentacao.reason ?? '—'}</TableCell>
            <TableCell>{movimentacao.user.name}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function MovimentarProduto({ storeId, produto }: { storeId: string; produto: Produto }) {
  const queryClient = useQueryClient()

  function atualizar() {
    void queryClient.invalidateQueries({ queryKey: ['produtos'] })
    void queryClient.invalidateQueries({ queryKey: ['movimentacoes', storeId, produto.id] })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <FormularioDeEntrada productId={produto.id} aoRegistrar={atualizar} />
        <FormularioDeAjuste productId={produto.id} aoRegistrar={atualizar} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>
            <h3>Histórico de {produto.name}</h3>
          </CardTitle>
          <CardDescription>
            Movimentações desta loja, da mais recente para a mais antiga.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Historico storeId={storeId} productId={produto.id} />
        </CardContent>
      </Card>
    </div>
  )
}

export function EstoquePage({ storeId }: { storeId: string }) {
  const [busca, setBusca] = useState('')
  const termo = useDeferredValue(busca.trim())
  const produtos = useProdutos(storeId, termo)
  // Guarda o produto, e não só o id: se a busca o tirar da lista, os formulários continuam
  // montados, com a chave de idempotência de uma tentativa que pode ter falhado (ADR-010)
  const [selecionado, setSelecionado] = useState<Produto | null>(null)
  const selecionadoId = selecionado?.id

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Estoque</h2>
          </CardTitle>
          <CardDescription>Saldo dos produtos nesta loja, com entradas e ajustes.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="max-w-md">
            <Campo rotulo="Buscar produto">
              <Input
                type="search"
                placeholder="Nome, SKU ou código de barras"
                value={busca}
                onChange={(evento) => setBusca(evento.target.value)}
              />
            </Campo>
          </div>
          {produtos.isPending && <p className="text-muted-foreground">Carregando…</p>}
          {produtos.isError && <Aviso texto={mensagemDoErro(produtos.error)} tipo="erro" />}
          {produtos.data?.length === 0 && (
            <p className="text-muted-foreground">
              {termo === '' ? 'Nenhum produto cadastrado' : 'Nenhum produto encontrado'}
            </p>
          )}
          {produtos.data && produtos.data.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead>Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {produtos.data.map((produto) => (
                  <TableRow key={produto.id}>
                    <TableCell className="font-medium">{produto.name}</TableCell>
                    <TableCell>{produto.sku}</TableCell>
                    <TableCell className="text-right">{produto.quantityFormatted}</TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant={produto.id === selecionadoId ? 'secondary' : 'outline'}
                        aria-label={`Movimentar ${produto.name}`}
                        onClick={() => setSelecionado(produto)}
                      >
                        Movimentar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {selecionado && (
        <MovimentarProduto key={selecionado.id} storeId={storeId} produto={selecionado} />
      )}
    </div>
  )
}
