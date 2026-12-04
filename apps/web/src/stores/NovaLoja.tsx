import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '../shared/api/client'
import { Campo, classeDoBotao, classeDoInput } from '../shared/formularios/Campo'
import { aplicarErrosDoServidor } from '../shared/formularios/erros-do-servidor'
import { criarLoja } from './api'

const esquema = z.object({ name: z.string().trim().min(1, 'Informe o nome da loja') })

type NovaLojaDados = z.infer<typeof esquema>

export function NovaLoja() {
  const queryClient = useQueryClient()
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'erro' | 'ok' } | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NovaLojaDados>({ resolver: zodResolver(esquema), defaultValues: { name: '' } })

  async function criar({ name }: NovaLojaDados) {
    setAviso(null)
    try {
      const loja = await criarLoja(name)
      reset()
      // A seleção de lojas do cabeçalho vem do perfil
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      setAviso({ texto: `Loja ${loja.name} criada`, tipo: 'ok' })
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError))
        setAviso({ texto: mensagemDoErro(falha), tipo: 'erro' })
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(criar)}
      className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6"
    >
      <h2 className="text-lg font-semibold">Nova loja</h2>
      {aviso && (
        <p
          role={aviso.tipo === 'erro' ? 'alert' : 'status'}
          className={`rounded p-3 text-sm ${aviso.tipo === 'erro' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}
        >
          {aviso.texto}
        </p>
      )}
      <Campo rotulo="Nome da nova loja" erro={errors.name?.message}>
        <input className={classeDoInput} {...register('name')} />
      </Campo>
      <button type="submit" disabled={isSubmitting} className={classeDoBotao}>
        Criar loja
      </button>
    </form>
  )
}
