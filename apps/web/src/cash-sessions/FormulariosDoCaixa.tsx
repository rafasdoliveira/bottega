import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro, statusDoErro } from '@/shared/api/client'
import { useChaveDeIdempotencia } from '@/shared/api/idempotencia'
import { paraCentavos } from '@/shared/formatacao/valores'
import { Aviso, type MensagemDeAviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card'
import { Field, FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'

import { buscarResumo, fecharCaixa, movimentarCaixa, type SessaoDeCaixa } from './api'

// As mensagens seguem as da API (SPEC-005)
const valorPositivo = (mensagem: string) =>
  z.string().refine((texto) => (paraCentavos(texto) ?? 0) > 0, mensagem)
const valorNaoNegativo = (mensagem: string) =>
  z.string().refine((texto) => texto.trim() !== '' && paraCentavos(texto) !== null, mensagem)

const esquemaDaAbertura = z.object({
  openingAmount: valorNaoNegativo('Informe um valor inicial igual ou maior que zero'),
})

const esquemaDaMovimentacao = z.object({
  type: z.enum(['entry', 'withdrawal']),
  amount: valorPositivo('Informe um valor maior que zero'),
  description: z.string().trim().min(1, 'Informe a descrição'),
})

const esquemaDoFechamento = z.object({
  countedAmount: valorNaoNegativo('Informe o valor contado em dinheiro, igual ou maior que zero'),
})

export function FormularioDeAbertura({
  abrir,
}: {
  abrir: (valorInicial: number) => Promise<unknown>
}) {
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof esquemaDaAbertura>>({
    resolver: zodResolver(esquemaDaAbertura),
    defaultValues: { openingAmount: '' },
  })

  async function salvar(dados: z.infer<typeof esquemaDaAbertura>) {
    setErro(null)
    try {
      await abrir(paraCentavos(dados.openingAmount)!)
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError)) setErro(mensagemDoErro(falha))
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(salvar)} className="max-w-sm">
      <FieldGroup>
        {erro && <Aviso texto={erro} tipo="erro" />}
        <Campo rotulo="Valor inicial (R$)" erro={errors.openingAmount?.message}>
          <Input inputMode="decimal" placeholder="0,00" {...register('openingAmount')} />
        </Campo>
        <Field orientation="horizontal">
          <Button type="submit" disabled={isSubmitting}>
            Abrir caixa
          </Button>
        </Field>
      </FieldGroup>
    </form>
  )
}

export function FormularioDeMovimentacao({
  caixaId,
  aoRegistrar,
}: {
  caixaId: string
  aoRegistrar: () => void
}) {
  const [chave, renovarChave] = useChaveDeIdempotencia()
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof esquemaDaMovimentacao>>({
    resolver: zodResolver(esquemaDaMovimentacao),
    defaultValues: { type: 'entry', amount: '', description: '' },
  })

  async function salvar(dados: z.infer<typeof esquemaDaMovimentacao>) {
    setAviso(null)
    try {
      await movimentarCaixa(
        caixaId,
        {
          type: dados.type,
          amount: paraCentavos(dados.amount)!,
          description: dados.description.trim(),
        },
        chave,
      )
      renovarChave()
      reset()
      setAviso({ texto: 'Movimentação registrada', tipo: 'ok' })
      aoRegistrar()
    } catch (falha) {
      // Na recusa (422), a chave não serve mais para outra operação, e o caixa pode ter mudado
      if (statusDoErro(falha) === 422) {
        renovarChave()
        aoRegistrar()
      }
      if (!aplicarErrosDoServidor(falha, setError)) {
        setAviso({ texto: mensagemDoErro(falha), tipo: 'erro' })
      }
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>Entrada ou saída de dinheiro</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {aviso && <Aviso {...aviso} />}
            <Campo rotulo="Tipo" erro={errors.type?.message}>
              <NativeSelect className="w-full" {...register('type')}>
                <NativeSelectOption value="entry">Entrada</NativeSelectOption>
                <NativeSelectOption value="withdrawal">Saída</NativeSelectOption>
              </NativeSelect>
            </Campo>
            <Campo rotulo="Valor (R$)" erro={errors.amount?.message}>
              <Input inputMode="decimal" placeholder="0,00" {...register('amount')} />
            </Campo>
            <Campo rotulo="Descrição" erro={errors.description?.message}>
              <Input placeholder="Ex.: troco, depósito no banco" {...register('description')} />
            </Campo>
            <Field orientation="horizontal">
              <Button type="submit" disabled={isSubmitting}>
                Registrar movimentação
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="font-medium">{valor}</dd>
    </div>
  )
}

export function Fechamento({
  caixa,
  aoFechar,
  aoJaFechado,
  aoCancelar,
}: {
  caixa: SessaoDeCaixa
  aoFechar: (fechado: SessaoDeCaixa) => void
  /** Outra pessoa fechou este caixa antes (409): a tela precisa sair do fechamento. */
  aoJaFechado: (mensagem: string) => void
  aoCancelar: () => void
}) {
  const resumo = useQuery({
    queryKey: ['caixa', 'resumo', caixa.id],
    queryFn: () => buscarResumo(caixa.id),
  })
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof esquemaDoFechamento>>({
    resolver: zodResolver(esquemaDoFechamento),
    defaultValues: { countedAmount: '' },
  })

  async function confirmar(dados: z.infer<typeof esquemaDoFechamento>) {
    setErro(null)
    try {
      aoFechar(await fecharCaixa(caixa.id, paraCentavos(dados.countedAmount)!))
    } catch (falha) {
      if (statusDoErro(falha) === 409) aoJaFechado(mensagemDoErro(falha))
      else if (!aplicarErrosDoServidor(falha, setError)) setErro(mensagemDoErro(falha))
    }
  }

  return (
    <section aria-label="Fechamento do caixa">
      <Card>
        <CardHeader>
          <CardTitle>
            <h3>Fechamento do caixa de {caixa.user.name}</h3>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {resumo.isPending && <p className="text-muted-foreground">Carregando…</p>}
          {resumo.isError && <Aviso texto={mensagemDoErro(resumo.error)} tipo="erro" />}
          {resumo.data && (
            <dl className="flex max-w-sm flex-col gap-2">
              <Linha rotulo="Valor inicial" valor={resumo.data.openingAmountFormatted} />
              <Linha rotulo="Vendas em dinheiro" valor={resumo.data.cashSalesFormatted} />
              <Linha rotulo="Entradas" valor={resumo.data.manualEntriesFormatted} />
              <Linha rotulo="Saídas" valor={resumo.data.manualWithdrawalsFormatted} />
              <Linha rotulo="Estornos em dinheiro" valor={resumo.data.cashRefundsFormatted} />
              <Linha rotulo="Dinheiro esperado" valor={resumo.data.expectedCashFormatted} />
              <Linha rotulo="PIX" valor={resumo.data.pixSalesFormatted} />
              <Linha rotulo="Cartão de crédito" valor={resumo.data.creditCardSalesFormatted} />
              <Linha rotulo="Cartão de débito" valor={resumo.data.debitCardSalesFormatted} />
            </dl>
          )}
          <form noValidate onSubmit={handleSubmit(confirmar)} className="max-w-sm">
            <FieldGroup>
              {erro && <Aviso texto={erro} tipo="erro" />}
              <Campo rotulo="Valor contado em dinheiro (R$)" erro={errors.countedAmount?.message}>
                <Input inputMode="decimal" placeholder="0,00" {...register('countedAmount')} />
              </Campo>
              <Field orientation="horizontal">
                <Button type="submit" disabled={isSubmitting}>
                  Confirmar fechamento
                </Button>
                <Button type="button" variant="ghost" onClick={aoCancelar}>
                  Cancelar
                </Button>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
