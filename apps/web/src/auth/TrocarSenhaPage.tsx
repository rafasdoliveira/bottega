import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '../shared/api/client'
import { Campo, classeDoBotao, classeDoInput } from '../shared/formularios/Campo'
import { aplicarErrosDoServidor } from '../shared/formularios/erros-do-servidor'
import { trocarSenha } from './api'

export const MENSAGEM_POLITICA_DE_SENHA =
  'A senha deve ter no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial'

const esquema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual'),
  newPassword: z
    .string()
    .refine(
      (senha) =>
        senha.length >= 8 &&
        /[A-Z]/.test(senha) &&
        /[a-z]/.test(senha) &&
        /[^A-Za-z0-9]/.test(senha),
      MENSAGEM_POLITICA_DE_SENHA,
    ),
})

type Senhas = z.infer<typeof esquema>

export function TrocarSenhaPage({
  aoTrocar,
  aoSair,
}: {
  aoTrocar: () => void
  aoSair: () => void
}) {
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Senhas>({ resolver: zodResolver(esquema) })

  async function enviar({ currentPassword, newPassword }: Senhas) {
    setErro(null)
    try {
      await trocarSenha(currentPassword, newPassword)
      aoTrocar()
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError)) setErro(mensagemDoErro(falha))
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <form
        noValidate
        onSubmit={handleSubmit(enviar)}
        className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h1 className="text-xl font-semibold text-slate-900">Troque a senha provisória</h1>
        {erro && (
          <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
            {erro}
          </p>
        )}
        <Campo rotulo="Senha atual" erro={errors.currentPassword?.message}>
          <input
            type="password"
            autoComplete="current-password"
            className={classeDoInput}
            {...register('currentPassword')}
          />
        </Campo>
        <Campo rotulo="Nova senha" erro={errors.newPassword?.message}>
          <input
            type="password"
            autoComplete="new-password"
            className={classeDoInput}
            {...register('newPassword')}
          />
        </Campo>
        <button type="submit" disabled={isSubmitting} className={classeDoBotao}>
          Trocar senha
        </button>
        <button type="button" className="text-sm text-slate-700 underline" onClick={aoSair}>
          Sair
        </button>
      </form>
    </main>
  )
}
