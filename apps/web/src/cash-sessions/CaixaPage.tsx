import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import type { Perfil } from '../auth/api'
import { useFusoDaLoja } from '../stores/useFusoDaLoja'
import { camposDoErro, mensagemDoErro, statusDoErro } from '@/shared/api/client'
import { Aviso, type MensagemDeAviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'

import { abrirCaixa, buscarCaixaAtual, listarCaixas, type SessaoDeCaixa } from './api'
import { Fechamento, FormularioDeAbertura, FormularioDeMovimentacao } from './FormulariosDoCaixa'
import { type Periodo, periodoCompleto, ultimos30Dias } from './periodo'

function Historico({
  caixas,
  admin,
  aoFechar,
}: {
  caixas: SessaoDeCaixa[]
  admin: boolean
  aoFechar: (caixa: SessaoDeCaixa) => void
}) {
  if (caixas.length === 0) {
    return <p className="text-muted-foreground">Nenhum caixa neste período</p>
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Operador</TableHead>
          <TableHead>Abertura</TableHead>
          <TableHead>Fechamento</TableHead>
          <TableHead className="text-right">Valor inicial</TableHead>
          <TableHead className="text-right">Esperado</TableHead>
          <TableHead className="text-right">Contado</TableHead>
          <TableHead className="text-right">Diferença</TableHead>
          <TableHead>Situação</TableHead>
          {admin && <TableHead>Ações</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {caixas.map((caixa) => (
          <TableRow key={caixa.id}>
            <TableCell className="font-medium">{caixa.user.name}</TableCell>
            <TableCell>{caixa.openedAtFormatted}</TableCell>
            <TableCell>
              {caixa.closedAtFormatted
                ? `${caixa.closedAtFormatted}, por ${caixa.closedBy?.name ?? '—'}`
                : '—'}
            </TableCell>
            <TableCell className="text-right">{caixa.openingAmountFormatted}</TableCell>
            <TableCell className="text-right">{caixa.expectedAmountFormatted ?? '—'}</TableCell>
            <TableCell className="text-right">{caixa.countedAmountFormatted ?? '—'}</TableCell>
            <TableCell className="text-right">{caixa.differenceFormatted ?? '—'}</TableCell>
            <TableCell>
              <Badge variant={caixa.status === 'open' ? 'secondary' : 'outline'}>
                {caixa.status === 'open' ? 'Aberto' : 'Fechado'}
              </Badge>
            </TableCell>
            {admin && (
              <TableCell>
                {caixa.status === 'open' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Fechar caixa de ${caixa.user.name}`}
                    onClick={() => aoFechar(caixa)}
                  >
                    Fechar
                  </Button>
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function CaixaPage({ storeId, papel }: { storeId: string; papel: Perfil['role'] }) {
  const queryClient = useQueryClient()
  const admin = papel === 'admin'
  const atual = useQuery({ queryKey: ['caixa', storeId, 'atual'], queryFn: buscarCaixaAtual })
  const fuso = useFusoDaLoja(storeId)
  const [escolhido, setEscolhido] = useState<Periodo | null>(null)
  // Recalculado enquanto ninguém escolhe as datas: a tela fica aberta de um dia para o outro.
  // Se a loja não responder o fuso, vale o fuso do aparelho, para o histórico não ficar inacessível
  const periodo = escolhido ?? ultimos30Dias(fuso.data)
  const completo = periodoCompleto(periodo)
  const historico = useQuery({
    queryKey: ['caixa', storeId, 'historico', periodo],
    queryFn: () => listarCaixas(periodo),
    enabled: completo && fuso.isFetched,
    // Período recusado não muda numa nova tentativa: a mensagem aparece na hora
    retry: (falhas, falha) => statusDoErro(falha) !== 400 && falhas < 3,
  })
  const errosDoPeriodo = camposDoErro(historico.error)
  const [fechando, setFechando] = useState<SessaoDeCaixa | null>(null)
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)

  function atualizar() {
    void queryClient.invalidateQueries({ queryKey: ['caixa'] })
  }

  async function abrir(valorInicial: number) {
    try {
      await abrirCaixa(valorInicial)
    } catch (falha) {
      // Caixa aberto em outra aba (CA-2): a tela passa a mostrá-lo, junto com a mensagem
      if (statusDoErro(falha) === 409) atualizar()
      throw falha
    }
    setAviso(null)
    atualizar()
  }

  function aoJaFechado(mensagem: string) {
    setFechando(null)
    setAviso({ texto: mensagem, tipo: 'erro' })
    atualizar()
  }

  function aoFechar(fechado: SessaoDeCaixa) {
    setFechando(null)
    setAviso({ texto: `Caixa fechado. Diferença: ${fechado.differenceFormatted}`, tipo: 'ok' })
    atualizar()
  }

  const caixa = atual.data
  return (
    <div className="flex flex-col gap-6">
      {aviso && <Aviso {...aviso} />}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Seu caixa</h2>
          </CardTitle>
          <CardDescription>O caixa é seu, nesta loja: só você o movimenta.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {atual.isPending && <p className="text-muted-foreground">Carregando…</p>}
          {atual.isError && <Aviso texto={mensagemDoErro(atual.error)} tipo="erro" />}
          {caixa === null && (
            <>
              <p className="font-medium">Nenhum caixa aberto</p>
              <FormularioDeAbertura abrir={abrir} />
            </>
          )}
          {caixa && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="font-medium">
                {/* Caixa esquecido de outro dia: não fecha sozinho, a tela avisa (SPEC-005 CA-13) */}
                {caixa.openedOnAnotherDay
                  ? `Você tem um caixa aberto desde ${caixa.openedAtFormatted}`
                  : `Caixa aberto em ${caixa.openedAtFormatted}, com ${caixa.openingAmountFormatted}`}
              </p>
              {fechando?.id !== caixa.id && (
                <Button type="button" onClick={() => setFechando(caixa)}>
                  Fechar caixa
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      {fechando && (
        <Fechamento
          key={fechando.id}
          caixa={fechando}
          aoFechar={aoFechar}
          aoJaFechado={aoJaFechado}
          aoCancelar={() => setFechando(null)}
        />
      )}
      {caixa && fechando?.id !== caixa.id && (
        <div className="max-w-xl">
          <FormularioDeMovimentacao key={caixa.id} caixaId={caixa.id} aoRegistrar={atualizar} />
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Histórico</h2>
          </CardTitle>
          <CardDescription>
            {admin ? 'Caixas desta loja.' : 'Seus caixas nesta loja.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {fuso.isFetched && (
            <div className="grid max-w-md gap-4 sm:grid-cols-2">
              <Campo rotulo="De" erro={errosDoPeriodo?.from}>
                <Input
                  type="date"
                  value={periodo.from}
                  onChange={(evento) => setEscolhido({ ...periodo, from: evento.target.value })}
                />
              </Campo>
              <Campo rotulo="Até" erro={errosDoPeriodo?.to}>
                <Input
                  type="date"
                  value={periodo.to}
                  onChange={(evento) => setEscolhido({ ...periodo, to: evento.target.value })}
                />
              </Campo>
            </div>
          )}
          {!completo && <p className="text-muted-foreground">Informe as duas datas do período</p>}
          {completo && historico.isPending && <p className="text-muted-foreground">Carregando…</p>}
          {historico.isError && !errosDoPeriodo && (
            <Aviso texto={mensagemDoErro(historico.error)} tipo="erro" />
          )}
          {historico.data && (
            <Historico
              caixas={historico.data}
              admin={admin}
              aoFechar={(caixaDoOperador) => {
                setAviso(null)
                setFechando(caixaDoOperador)
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
