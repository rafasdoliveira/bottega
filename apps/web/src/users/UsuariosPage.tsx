import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { mensagemDoErro } from '../shared/api/client'
import { Campo, classeDoBotao, classeDoInput } from '../shared/formularios/Campo'
import { aplicarErrosDoServidor } from '../shared/formularios/erros-do-servidor'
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
    <section
      aria-label="Senha provisória"
      className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
    >
      <p className="text-sm text-amber-900">
        Senha provisória de {nome}. Ela aparece só agora: copie e entregue à pessoa, que vai
        trocá-la no primeiro acesso.
      </p>
      <code className="text-lg font-semibold tracking-wider">{senha}</code>
      <div className="flex gap-3">
        <button type="button" className={classeDoBotao} onClick={() => void copiar()}>
          {copia === 'copiada' ? 'Senha copiada' : 'Copiar senha'}
        </button>
        <button type="button" className="text-sm underline" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      {copia === 'falhou' && (
        <p role="alert" className="text-sm text-red-700">
          Não foi possível copiar. Selecione a senha e copie à mão.
        </p>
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
    handleSubmit,
    setError,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<NovoUsuario>({
    resolver: zodResolver(esquema),
    defaultValues: { name: '', email: '', role: 'operator', storeIds: [] },
  })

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
    <form
      noValidate
      onSubmit={handleSubmit(cadastrar)}
      className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6"
    >
      <h2 className="text-lg font-semibold">Novo usuário</h2>
      {erro && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {erro}
        </p>
      )}
      <Campo rotulo="Nome" erro={errors.name?.message}>
        <input className={classeDoInput} {...register('name')} />
      </Campo>
      <Campo rotulo="E-mail" erro={errors.email?.message}>
        <input type="email" className={classeDoInput} {...register('email')} />
      </Campo>
      <Campo rotulo="Papel" erro={errors.role?.message}>
        <select className={classeDoInput} {...register('role')}>
          <option value="operator">Operador</option>
          <option value="admin">Administrador</option>
        </select>
      </Campo>
      {watch('role') === 'operator' && (
        <fieldset className="flex flex-col gap-2 text-sm text-slate-700">
          <legend>Lojas</legend>
          {lojas.map((loja) => (
            <label key={loja.id} className="flex items-center gap-2">
              <input type="checkbox" value={loja.id} {...register('storeIds')} />
              {loja.name}
            </label>
          ))}
          {errors.storeIds && <span className="text-red-700">{errors.storeIds.message}</span>}
        </fieldset>
      )}
      <button type="submit" disabled={isSubmitting} className={classeDoBotao}>
        Cadastrar usuário
      </button>
    </form>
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
    <tr className="border-t border-slate-200">
      <td className="py-2">{usuario.name}</td>
      <td>{usuario.email}</td>
      <td>{usuario.role === 'admin' ? 'Administrador' : 'Operador'}</td>
      <td>{usuario.stores.map((loja) => loja.name).join(', ') || '—'}</td>
      <td>{usuario.status === 'active' ? 'Ativo' : 'Inativo'}</td>
      <td className="flex flex-wrap gap-3 py-2 text-sm">
        <button
          type="button"
          className="underline"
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
        </button>
        <button
          type="button"
          className="underline"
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
        </button>
        <button
          type="button"
          className="underline"
          onClick={() =>
            void executar(async () =>
              aoGerarSenha(usuario.name, (await redefinirSenha(usuario.id)).temporaryPassword),
            )
          }
        >
          Gerar nova senha para {usuario.name}
        </button>
      </td>
    </tr>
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
    <div className="flex max-w-5xl flex-col gap-6">
      {senha && <SenhaProvisoria {...senha} aoFechar={() => setSenha(null)} />}
      {erro && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {erro}
        </p>
      )}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold">Usuários</h2>
        {usuarios.isPending && <p className="text-slate-600">Carregando…</p>}
        {usuarios.isError && <p role="alert">{mensagemDoErro(usuarios.error)}</p>}
        {usuarios.data && (
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Papel</th>
                <th>Lojas</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {usuarios.data.map((usuario) => (
                <LinhaDoUsuario
                  key={usuario.id}
                  usuario={usuario}
                  aoAlterar={atualizar}
                  aoGerarSenha={mostrarSenha}
                  aoFalhar={setErro}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
      <FormularioDeUsuario lojas={lojas} aoCriar={mostrarSenha} />
    </div>
  )
}
