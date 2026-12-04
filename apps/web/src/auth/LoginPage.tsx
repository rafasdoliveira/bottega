import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '../shared/api/client'
import { entrar } from './api'

const esquema = z.object({
  email: z.email('Informe um e-mail válido'),
  password: z.string().min(1, 'Informe a senha'),
})

type Credenciais = z.infer<typeof esquema>

export function LoginPage({
  aoEntrar,
}: {
  aoEntrar: (resultado: { precisaTrocarSenha: boolean }) => void
}) {
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Credenciais>({ resolver: zodResolver(esquema) })

  async function enviar({ email, password }: Credenciais) {
    setErro(null)
    try {
      aoEntrar(await entrar(email, password))
    } catch (falha) {
      setErro(mensagemDoErro(falha))
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <form
        noValidate
        onSubmit={handleSubmit(enviar)}
        className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h1 className="text-2xl font-semibold text-slate-900">Bottega</h1>
        {erro && (
          <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
            {erro}
          </p>
        )}
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          E-mail
          <input
            type="email"
            autoComplete="username"
            className="rounded border border-slate-300 px-3 py-2"
            {...register('email')}
          />
          {errors.email && <span className="text-red-700">{errors.email.message}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Senha
          <input
            type="password"
            autoComplete="current-password"
            className="rounded border border-slate-300 px-3 py-2"
            {...register('password')}
          />
          {errors.password && <span className="text-red-700">{errors.password.message}</span>}
        </label>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-60"
        >
          Entrar
        </button>
      </form>
    </main>
  )
}
