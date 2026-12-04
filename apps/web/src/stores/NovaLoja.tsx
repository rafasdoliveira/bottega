import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '@/shared/api/client'
import { Aviso, type MensagemDeAviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Field, FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'

import { criarLoja } from './api'

const esquema = z.object({ name: z.string().trim().min(1, 'Informe o nome da loja') })

type NovaLojaDados = z.infer<typeof esquema>

export function NovaLoja() {
  const queryClient = useQueryClient()
  const [aviso, setAviso] = useState<MensagemDeAviso | null>(null)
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
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Nova loja</h2>
        </CardTitle>
        <CardDescription>A loja criada aparece na seleção de lojas.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(criar)}>
          <FieldGroup>
            {aviso && <Aviso {...aviso} />}
            <Campo rotulo="Nome da nova loja" erro={errors.name?.message}>
              <Input {...register('name')} />
            </Campo>
            <Field>
              <Button type="submit" disabled={isSubmitting}>
                Criar loja
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
