import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { Button } from '@/shared/ui/button'
import { Card, CardContent } from '@/shared/ui/card'
import { Field, FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'

import { entrar } from './api'
import vitrine from './vitrine.svg'

const esquema = z.object({
  email: z.email('Informe um e-mail válido'),
  password: z.string().min(1, 'Informe a senha'),
})

type Credenciais = z.infer<typeof esquema>

// Bloco login-04 do shadcn/ui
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
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
      <div className="w-full max-w-sm md:max-w-4xl">
        <Card className="overflow-hidden p-0">
          <CardContent className="grid p-0 md:grid-cols-2">
            <form noValidate onSubmit={handleSubmit(enviar)} className="p-6 md:p-8">
              <FieldGroup>
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold">Bottega</h1>
                  <p className="text-balance text-muted-foreground">Entre na sua conta</p>
                </div>
                {erro && <Aviso texto={erro} tipo="erro" />}
                <Campo rotulo="E-mail" erro={errors.email?.message}>
                  <Input type="email" autoComplete="username" {...register('email')} />
                </Campo>
                <Campo rotulo="Senha" erro={errors.password?.message}>
                  <Input
                    type="password"
                    autoComplete="current-password"
                    {...register('password')}
                  />
                </Campo>
                <Field>
                  <Button type="submit" disabled={isSubmitting}>
                    Entrar
                  </Button>
                </Field>
              </FieldGroup>
            </form>
            <div className="relative hidden bg-muted md:block">
              <img src={vitrine} alt="" className="absolute inset-0 h-full w-full object-cover" />
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
