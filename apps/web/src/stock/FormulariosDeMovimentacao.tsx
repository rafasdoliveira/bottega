import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro, statusDoErro } from '@/shared/api/client'
import { useChaveDeIdempotencia } from '@/shared/api/idempotencia'
import { paraCentavos, paraMilesimos } from '@/shared/formatacao/valores'
import { Aviso, type MensagemDeAviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card'
import { FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'

import { registrarAjuste, registrarEntrada } from './api'

// As mensagens seguem as da API (SPEC-003)
const MENSAGEM_QUANTIDADE = 'Informe uma quantidade maior que zero'
const quantidade = z
  .string()
  .refine((texto) => (paraMilesimos(texto) ?? 0) > 0, MENSAGEM_QUANTIDADE)

const esquemaDaEntrada = z.object({
  quantity: quantidade,
  totalCost: z
    .string()
    .refine(
      (texto) => texto.trim() !== '' && paraCentavos(texto) !== null,
      'Informe um custo total igual ou maior que zero',
    ),
})

const esquemaDoAjuste = z.object({
  operacao: z.enum(['somar', 'tirar']),
  quantity: quantidade,
  reason: z.string().trim().min(1, 'Informe o motivo do ajuste'),
})

type Entrada = z.infer<typeof esquemaDaEntrada>
type Ajuste = z.infer<typeof esquemaDoAjuste>

interface Props {
  productId: string
  aoRegistrar: () => void
}

// Na recusa (422), a API não gravou nada com esta chave, ou já gravou outra operação com ela:
// nos dois casos, a próxima operação precisa de uma chave nova, e o saldo exibido pode ter mudado
function foiRecusada(falha: unknown) {
  return statusDoErro(falha) === 422
}

/** Envia a operação e trata o resultado; a chave só muda depois de uma operação confirmada. */
function useEnvio(aoRegistrar: () => void) {
  const [chave, renovarChave] = useChaveDeIdempotencia()
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)

  async function enviar(
    operacao: (chave: string) => Promise<unknown>,
    sucesso: string,
    aoFalhar: (falha: unknown) => boolean,
  ) {
    setAviso(null)
    try {
      await operacao(chave)
      renovarChave()
      setAviso({ texto: sucesso, tipo: 'ok' })
      return true
    } catch (falha) {
      if (foiRecusada(falha)) {
        renovarChave()
        aoRegistrar()
      }
      if (!aoFalhar(falha)) setAviso({ texto: mensagemDoErro(falha), tipo: 'erro' })
      return false
    }
  }

  return { aviso, enviar }
}

export function FormularioDeEntrada({ productId, aoRegistrar }: Props) {
  const { aviso, enviar } = useEnvio(aoRegistrar)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Entrada>({
    resolver: zodResolver(esquemaDaEntrada),
    defaultValues: { quantity: '', totalCost: '' },
  })

  async function salvar(dados: Entrada) {
    const registrada = await enviar(
      (chave) =>
        registrarEntrada(
          {
            productId,
            quantity: paraMilesimos(dados.quantity)!,
            totalCost: paraCentavos(dados.totalCost)!,
          },
          chave,
        ),
      'Entrada registrada',
      (falha) => aplicarErrosDoServidor(falha, setError),
    )
    if (registrada) {
      reset()
      aoRegistrar()
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>Registrar entrada</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {aviso && <Aviso {...aviso} />}
            <Campo rotulo="Quantidade da entrada" erro={errors.quantity?.message}>
              <Input inputMode="decimal" placeholder="0" {...register('quantity')} />
            </Campo>
            <Campo rotulo="Custo total (R$)" erro={errors.totalCost?.message}>
              <Input inputMode="decimal" placeholder="0,00" {...register('totalCost')} />
            </Campo>
            <Button type="submit" disabled={isSubmitting}>
              Registrar entrada
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

export function FormularioDeAjuste({ productId, aoRegistrar }: Props) {
  const { aviso, enviar } = useEnvio(aoRegistrar)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Ajuste>({
    resolver: zodResolver(esquemaDoAjuste),
    defaultValues: { operacao: 'somar', quantity: '', reason: '' },
  })

  async function salvar(dados: Ajuste) {
    const milesimos = paraMilesimos(dados.quantity)!
    const registrado = await enviar(
      (chave) =>
        registrarAjuste(
          {
            productId,
            quantity: dados.operacao === 'tirar' ? -milesimos : milesimos,
            reason: dados.reason.trim(),
          },
          chave,
        ),
      'Ajuste registrado',
      (falha) => aplicarErrosDoServidor(falha, setError),
    )
    if (registrado) {
      reset()
      aoRegistrar()
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>Registrar ajuste</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {aviso && <Aviso {...aviso} />}
            <Campo rotulo="Operação" erro={errors.operacao?.message}>
              <NativeSelect className="w-full" {...register('operacao')}>
                <NativeSelectOption value="somar">Somar ao saldo</NativeSelectOption>
                <NativeSelectOption value="tirar">Tirar do saldo</NativeSelectOption>
              </NativeSelect>
            </Campo>
            <Campo rotulo="Quantidade do ajuste" erro={errors.quantity?.message}>
              <Input inputMode="decimal" placeholder="0" {...register('quantity')} />
            </Campo>
            <Campo rotulo="Motivo" erro={errors.reason?.message}>
              <Input placeholder="Ex.: avaria, contagem" {...register('reason')} />
            </Campo>
            <Button type="submit" disabled={isSubmitting}>
              Registrar ajuste
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
