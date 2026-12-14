import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Field, FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'

import { type Categoria, criarCategoria, renomearCategoria } from './api'
import { CHAVE_CATEGORIAS, useCategorias } from './useCategorias'

const esquema = z.object({ name: z.string().trim().min(1, 'Informe o nome da categoria') })

type DadosDaCategoria = z.infer<typeof esquema>

export function CategoriasCard() {
  const queryClient = useQueryClient()
  const categorias = useCategorias()
  const [emEdicao, setEmEdicao] = useState<Categoria | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DadosDaCategoria>({ resolver: zodResolver(esquema), defaultValues: { name: '' } })

  function editar(categoria: Categoria | null) {
    setErro(null)
    setEmEdicao(categoria)
    reset({ name: categoria?.name ?? '' })
  }

  async function salvar({ name }: DadosDaCategoria) {
    setErro(null)
    try {
      if (emEdicao) await renomearCategoria(emEdicao.id, name)
      else await criarCategoria(name)
      editar(null)
      // Os produtos mostram o nome da categoria
      void queryClient.invalidateQueries({ queryKey: CHAVE_CATEGORIAS })
      void queryClient.invalidateQueries({ queryKey: ['produtos'] })
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError)) setErro(mensagemDoErro(falha))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Categorias</h2>
        </CardTitle>
        <CardDescription>Organizam os produtos de todas as lojas da empresa.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {categorias.isError && <Aviso texto={mensagemDoErro(categorias.error)} tipo="erro" />}
        {categorias.data?.length === 0 && (
          <p className="text-muted-foreground">Nenhuma categoria cadastrada</p>
        )}
        {categorias.data && categorias.data.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {categorias.data.map((categoria) => (
              <li key={categoria.id} className="flex items-center gap-1">
                <Badge variant="secondary">{categoria.name}</Badge>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  aria-label={`Renomear ${categoria.name}`}
                  onClick={() => editar(categoria)}
                >
                  Renomear
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {erro && <Aviso texto={erro} tipo="erro" />}
            <Campo rotulo="Nome da categoria" erro={errors.name?.message}>
              <Input {...register('name')} />
            </Campo>
            <Field orientation="horizontal">
              <Button type="submit" disabled={isSubmitting}>
                {emEdicao ? 'Salvar categoria' : 'Adicionar categoria'}
              </Button>
              {emEdicao && (
                <Button type="button" variant="ghost" onClick={() => editar(null)}>
                  Cancelar
                </Button>
              )}
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
