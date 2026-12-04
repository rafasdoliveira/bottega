import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '@/shared/api/client'
import { Aviso, type MensagemDeAviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'

import {
  alterarConfiguracoes,
  alterarLoja,
  buscarConfiguracoes,
  buscarLoja,
  type Configuracoes,
  type Loja,
} from './api'

const FUSOS = Intl.supportedValuesOf('timeZone')

const esquemaDaLoja = z.object({
  name: z.string().trim().min(1, 'Informe o nome da loja'),
  cnpj: z
    .string()
    .transform((valor) => valor.replace(/\D/g, ''))
    .refine((digitos) => digitos === '' || digitos.length === 14, 'CNPJ inválido'),
  address: z.string(),
  phone: z.string(),
})

const esquemaDasConfiguracoes = z.object({
  requireOpenCashSession: z.boolean(),
  allowNegativeStock: z.boolean(),
  operatorMaxDiscountPercent: z.coerce
    .number<string | number>()
    .int('Informe um percentual inteiro de 0 a 100')
    .min(0, 'Informe um percentual inteiro de 0 a 100')
    .max(100, 'Informe um percentual inteiro de 0 a 100'),
  timezone: z.string(),
})

type DadosDaLoja = z.input<typeof esquemaDaLoja>

function FormularioDaLoja({ loja }: { loja: Loja }) {
  const queryClient = useQueryClient()
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<DadosDaLoja, unknown, z.output<typeof esquemaDaLoja>>({
    resolver: zodResolver(esquemaDaLoja),
    defaultValues: {
      name: loja.name,
      cnpj: loja.cnpj ?? '',
      address: loja.address ?? '',
      phone: loja.phone ?? '',
    },
  })

  async function salvar(dados: z.output<typeof esquemaDaLoja>) {
    setAviso(null)
    try {
      const salva = await alterarLoja(loja.id, {
        name: dados.name,
        cnpj: dados.cnpj || null,
        address: dados.address.trim() || null,
        phone: dados.phone.trim() || null,
      })
      queryClient.setQueryData(['lojas', loja.id], salva)
      // O nome da loja no seletor vem do perfil
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      setAviso({ texto: 'Dados da loja salvos', tipo: 'ok' })
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError))
        setAviso({ texto: mensagemDoErro(falha), tipo: 'erro' })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Dados da loja</h2>
        </CardTitle>
        <CardDescription>Só o nome é obrigatório.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {aviso && <Aviso {...aviso} />}
            <Campo rotulo="Nome" erro={errors.name?.message}>
              <Input {...register('name')} />
            </Campo>
            <Campo rotulo="CNPJ" erro={errors.cnpj?.message}>
              <Input inputMode="numeric" {...register('cnpj')} />
            </Campo>
            <Campo rotulo="Endereço" erro={errors.address?.message}>
              <Input {...register('address')} />
            </Campo>
            <Campo rotulo="Telefone" erro={errors.phone?.message}>
              <Input type="tel" {...register('phone')} />
            </Campo>
            <Field>
              <Button type="submit" disabled={isSubmitting}>
                Salvar dados da loja
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function FormularioDasConfiguracoes({
  storeId,
  configuracoes,
}: {
  storeId: string
  configuracoes: Configuracoes
}) {
  const queryClient = useQueryClient()
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof esquemaDasConfiguracoes>, unknown, Configuracoes>({
    resolver: zodResolver(esquemaDasConfiguracoes),
    defaultValues: configuracoes,
  })

  async function salvar(dados: Configuracoes) {
    setAviso(null)
    try {
      queryClient.setQueryData(
        ['configuracoes', storeId],
        await alterarConfiguracoes(storeId, dados),
      )
      setAviso({ texto: 'Configurações salvas', tipo: 'ok' })
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError))
        setAviso({ texto: mensagemDoErro(falha), tipo: 'erro' })
    }
  }

  const opcoes = [
    { campo: 'requireOpenCashSession', rotulo: 'Exigir caixa aberto para vender' },
    { campo: 'allowNegativeStock', rotulo: 'Permitir estoque negativo' },
  ] as const

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Funcionamento</h2>
        </CardTitle>
        <CardDescription>Regras do caixa, do estoque e dos descontos desta loja.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {aviso && <Aviso {...aviso} />}
            {opcoes.map(({ campo, rotulo }) => (
              <Controller
                key={campo}
                control={control}
                name={campo}
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id={campo}
                      checked={field.value}
                      onCheckedChange={(marcado) => field.onChange(marcado === true)}
                      onBlur={field.onBlur}
                    />
                    <FieldLabel htmlFor={campo} className="font-normal">
                      {rotulo}
                    </FieldLabel>
                  </Field>
                )}
              />
            ))}
            <Campo
              rotulo="Desconto máximo do operador (%)"
              erro={errors.operatorMaxDiscountPercent?.message}
            >
              <Input
                type="number"
                inputMode="numeric"
                {...register('operatorMaxDiscountPercent')}
              />
            </Campo>
            <Campo rotulo="Fuso horário" erro={errors.timezone?.message}>
              <NativeSelect className="w-full" {...register('timezone')}>
                {FUSOS.map((fuso) => (
                  <NativeSelectOption key={fuso} value={fuso}>
                    {fuso}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Campo>
            <Field>
              <Button type="submit" disabled={isSubmitting}>
                Salvar configurações
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

export function ConfiguracaoDaLojaPage({ storeId }: { storeId: string }) {
  const loja = useQuery({ queryKey: ['lojas', storeId], queryFn: () => buscarLoja(storeId) })
  const configuracoes = useQuery({
    queryKey: ['configuracoes', storeId],
    queryFn: () => buscarConfiguracoes(storeId),
  })

  if (loja.isError || configuracoes.isError) {
    return <Aviso texto={mensagemDoErro(loja.error ?? configuracoes.error)} tipo="erro" />
  }
  if (!loja.data || !configuracoes.data) return <p className="text-muted-foreground">Carregando…</p>

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <FormularioDaLoja key={loja.data.id} loja={loja.data} />
      <FormularioDasConfiguracoes
        key={storeId}
        storeId={storeId}
        configuracoes={configuracoes.data}
      />
    </div>
  )
}
