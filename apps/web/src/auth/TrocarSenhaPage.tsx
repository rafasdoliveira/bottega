import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Field, FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'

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
    <main className="flex min-h-svh items-center justify-center bg-muted p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>Troque a senha provisória</h1>
          </CardTitle>
          <CardDescription>Escolha uma senha só sua para continuar.</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={handleSubmit(enviar)}>
            <FieldGroup>
              {erro && <Aviso texto={erro} tipo="erro" />}
              <Campo rotulo="Senha atual" erro={errors.currentPassword?.message}>
                <Input
                  type="password"
                  autoComplete="current-password"
                  {...register('currentPassword')}
                />
              </Campo>
              <Campo rotulo="Nova senha" erro={errors.newPassword?.message}>
                <Input type="password" autoComplete="new-password" {...register('newPassword')} />
              </Campo>
              <Field>
                <Button type="submit" disabled={isSubmitting}>
                  Trocar senha
                </Button>
                <Button type="button" variant="ghost" onClick={aoSair}>
                  Sair
                </Button>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
