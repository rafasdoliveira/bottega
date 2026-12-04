import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table'

import { alterarUsuario, criarUsuario, listarUsuarios, redefinirSenha, type Usuario } from './api'

const CHAVE_USUARIOS = ['usuarios']

const esquema = z.object({
  name: z.string().trim().min(1, 'Informe o nome'),
  email: z.email('Informe um e-mail válido'),
  role: z.enum(['admin', 'operator']),
  storeIds: z.array(z.string()),
})

type NovoUsuario = z.infer<typeof esquema>

/** A senha provisória aparece uma única vez: some ao fechar e não volta da API (ADR-007). */
function SenhaProvisoria({
  nome,
  senha,
  aoFechar,
}: {
  nome: string
  senha: string
  aoFechar: () => void
}) {
  const [copia, setCopia] = useState<'copiada' | 'falhou' | null>(null)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(senha)
      setCopia('copiada')
    } catch {
      setCopia('falhou')
    }
  }

  return (
    <section aria-label="Senha provisória">
      <Alert role="status">
        <AlertTitle>Senha provisória de {nome}</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          <p>
            Ela aparece só agora: copie e entregue à pessoa, que vai trocá-la no primeiro acesso.
          </p>
          <code className="rounded bg-muted px-2 py-1 text-lg font-semibold tracking-wider text-foreground">
            {senha}
          </code>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => void copiar()}>
              {copia === 'copiada' ? 'Senha copiada' : 'Copiar senha'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={aoFechar}>
              Fechar
            </Button>
          </div>
        </AlertDescription>
      </Alert>
      {copia === 'falhou' && (
        <Aviso texto="Não foi possível copiar. Selecione a senha e copie à mão." tipo="erro" />
      )}
    </section>
  )
}

function FormularioDeUsuario({
  lojas,
  aoCriar,
}: {
  lojas: { id: string; name: string }[]
  aoCriar: (nome: string, senha: string) => void
}) {
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NovoUsuario>({
    resolver: zodResolver(esquema),
    defaultValues: { name: '', email: '', role: 'operator', storeIds: [] },
  })

  const papel = useWatch({ control, name: 'role' })

  async function cadastrar(dados: NovoUsuario) {
    setErro(null)
    try {
      const criado = await criarUsuario({
        ...dados,
        storeIds: dados.role === 'admin' ? [] : dados.storeIds,
      })
      reset()
      aoCriar(criado.name, criado.temporaryPassword)
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError)) setErro(mensagemDoErro(falha))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Novo usuário</h2>
        </CardTitle>
        <CardDescription>
          A pessoa recebe uma senha provisória para o primeiro acesso.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(cadastrar)}>
          <FieldGroup>
            {erro && <Aviso texto={erro} tipo="erro" />}
            <Campo rotulo="Nome" erro={errors.name?.message}>
              <Input {...register('name')} />
            </Campo>
            <Campo rotulo="E-mail" erro={errors.email?.message}>
              <Input type="email" {...register('email')} />
            </Campo>
            <Campo rotulo="Papel" erro={errors.role?.message}>
              <NativeSelect className="w-full" {...register('role')}>
                <NativeSelectOption value="operator">Operador</NativeSelectOption>
                <NativeSelectOption value="admin">Administrador</NativeSelectOption>
              </NativeSelect>
            </Campo>
            {papel === 'operator' && (
              <Controller
                control={control}
                name="storeIds"
                render={({ field }) => (
                  <FieldSet>
                    <FieldLegend variant="label">Lojas</FieldLegend>
                    {lojas.map((loja) => (
                      <Field key={loja.id} orientation="horizontal">
                        <Checkbox
                          id={`loja-${loja.id}`}
                          checked={field.value.includes(loja.id)}
                          onBlur={field.onBlur}
                          onCheckedChange={(marcado) =>
                            field.onChange(
                              marcado === true
                                ? [...field.value, loja.id]
                                : field.value.filter((id) => id !== loja.id),
                            )
                          }
                        />
                        <FieldLabel htmlFor={`loja-${loja.id}`} className="font-normal">
                          {loja.name}
                        </FieldLabel>
                      </Field>
                    ))}
                    {errors.storeIds && <FieldError>{errors.storeIds.message}</FieldError>}
                  </FieldSet>
                )}
              />
            )}
            <Field>
              <Button type="submit" disabled={isSubmitting}>
                Cadastrar usuário
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function LinhaDoUsuario({
  usuario,
  aoAlterar,
  aoGerarSenha,
  aoFalhar,
}: {
  usuario: Usuario
  aoAlterar: (usuario: Usuario) => void
  aoGerarSenha: (nome: string, senha: string) => void
  aoFalhar: (mensagem: string) => void
}) {
  async function executar(acao: () => Promise<void>) {
    try {
      await acao()
    } catch (falha) {
      aoFalhar(mensagemDoErro(falha))
    }
  }

  return (
    <TableRow>
      <TableCell className="font-medium">{usuario.name}</TableCell>
      <TableCell>{usuario.email}</TableCell>
      <TableCell>{usuario.role === 'admin' ? 'Administrador' : 'Operador'}</TableCell>
      <TableCell>{usuario.stores.map((loja) => loja.name).join(', ') || '—'}</TableCell>
      <TableCell>
        <Badge variant={usuario.status === 'active' ? 'secondary' : 'outline'}>
          {usuario.status === 'active' ? 'Ativo' : 'Inativo'}
        </Badge>
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              void executar(async () =>
                aoAlterar(
                  await alterarUsuario(usuario.id, {
                    role: usuario.role === 'admin' ? 'operator' : 'admin',
                  }),
                ),
              )
            }
          >
            {usuario.role === 'admin'
              ? `Tornar ${usuario.name} operador`
              : `Tornar ${usuario.name} administrador`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              void executar(async () =>
                aoAlterar(
                  await alterarUsuario(usuario.id, {
                    status: usuario.status === 'active' ? 'inactive' : 'active',
                  }),
                ),
              )
            }
          >
            {usuario.status === 'active' ? `Inativar ${usuario.name}` : `Reativar ${usuario.name}`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              void executar(async () =>
                aoGerarSenha(usuario.name, (await redefinirSenha(usuario.id)).temporaryPassword),
              )
            }
          >
            Gerar nova senha para {usuario.name}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}

export function UsuariosPage({ lojas }: { lojas: { id: string; name: string }[] }) {
  const queryClient = useQueryClient()
  const usuarios = useQuery({ queryKey: CHAVE_USUARIOS, queryFn: listarUsuarios })
  const [senha, setSenha] = useState<{ nome: string; senha: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  function mostrarSenha(nome: string, senhaProvisoria: string) {
    setErro(null)
    setSenha({ nome, senha: senhaProvisoria })
    void queryClient.invalidateQueries({ queryKey: CHAVE_USUARIOS })
  }

  function atualizar(alterado: Usuario) {
    setErro(null)
    queryClient.setQueryData<Usuario[]>(CHAVE_USUARIOS, (lista) =>
      lista?.map((usuario) => (usuario.id === alterado.id ? alterado : usuario)),
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {senha && <SenhaProvisoria {...senha} aoFechar={() => setSenha(null)} />}
      {erro && <Aviso texto={erro} tipo="erro" />}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Usuários</h2>
          </CardTitle>
          <CardDescription>Quem acessa a empresa e em quais lojas.</CardDescription>
        </CardHeader>
        <CardContent>
          {usuarios.isPending && <p className="text-muted-foreground">Carregando…</p>}
          {usuarios.isError && <Aviso texto={mensagemDoErro(usuarios.error)} tipo="erro" />}
          {usuarios.data && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Papel</TableHead>
                  <TableHead>Lojas</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usuarios.data.map((usuario) => (
                  <LinhaDoUsuario
                    key={usuario.id}
                    usuario={usuario}
                    aoAlterar={atualizar}
                    aoGerarSenha={mostrarSenha}
                    aoFalhar={setErro}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <div className="max-w-xl">
        <FormularioDeUsuario lojas={lojas} aoCriar={mostrarSenha} />
      </div>
    </div>
  )
}
