import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '../shared/api/client'
import { Campo, classeDoBotao, classeDoInput } from '../shared/formularios/Campo'
import { aplicarErrosDoServidor } from '../shared/formularios/erros-do-servidor'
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

function Aviso({ texto, tipo }: { texto: string; tipo: 'erro' | 'ok' }) {
  return tipo === 'erro' ? (
    <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
      {texto}
    </p>
  ) : (
    <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-800">
      {texto}
    </p>
  )
}

function FormularioDaLoja({ loja }: { loja: Loja }) {
  const queryClient = useQueryClient()
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'erro' | 'ok' } | null>(null)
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
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      setAviso({ texto: 'Dados da loja salvos', tipo: 'ok' })
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError))
        setAviso({ texto: mensagemDoErro(falha), tipo: 'erro' })
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(salvar)}
      className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6"
    >
      <h2 className="text-lg font-semibold">Dados da loja</h2>
      {aviso && <Aviso {...aviso} />}
      <Campo rotulo="Nome" erro={errors.name?.message}>
        <input className={classeDoInput} {...register('name')} />
      </Campo>
      <Campo rotulo="CNPJ" erro={errors.cnpj?.message}>
        <input inputMode="numeric" className={classeDoInput} {...register('cnpj')} />
      </Campo>
      <Campo rotulo="Endereço" erro={errors.address?.message}>
        <input className={classeDoInput} {...register('address')} />
      </Campo>
      <Campo rotulo="Telefone" erro={errors.phone?.message}>
        <input type="tel" className={classeDoInput} {...register('phone')} />
      </Campo>
      <button type="submit" disabled={isSubmitting} className={classeDoBotao}>
        Salvar dados da loja
      </button>
    </form>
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
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'erro' | 'ok' } | null>(null)
  const {
    register,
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

  return (
    <form
      noValidate
      onSubmit={handleSubmit(salvar)}
      className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6"
    >
      <h2 className="text-lg font-semibold">Funcionamento</h2>
      {aviso && <Aviso {...aviso} />}
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" {...register('requireOpenCashSession')} />
        Exigir caixa aberto para vender
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" {...register('allowNegativeStock')} />
        Permitir estoque negativo
      </label>
      <Campo
        rotulo="Desconto máximo do operador (%)"
        erro={errors.operatorMaxDiscountPercent?.message}
      >
        <input
          type="number"
          inputMode="numeric"
          className={classeDoInput}
          {...register('operatorMaxDiscountPercent')}
        />
      </Campo>
      <Campo rotulo="Fuso horário" erro={errors.timezone?.message}>
        <select className={classeDoInput} {...register('timezone')}>
          {FUSOS.map((fuso) => (
            <option key={fuso} value={fuso}>
              {fuso}
            </option>
          ))}
        </select>
      </Campo>
      <button type="submit" disabled={isSubmitting} className={classeDoBotao}>
        Salvar configurações
      </button>
    </form>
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
  if (!loja.data || !configuracoes.data) return <p className="text-slate-600">Carregando…</p>

  return (
    <div className="grid max-w-4xl gap-6 md:grid-cols-2">
      <FormularioDaLoja key={loja.data.id} loja={loja.data} />
      <FormularioDasConfiguracoes
        key={storeId}
        storeId={storeId}
        configuracoes={configuracoes.data}
      />
    </div>
  )
}
