import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'

import { camposDoErro } from '../api/client'

/** Leva o `fields` do erro 400 da API (ADR-011) para os campos do formulário; devolve se havia algum. */
export function aplicarErrosDoServidor<T extends FieldValues>(
  erro: unknown,
  setError: UseFormSetError<T>,
) {
  const campos = camposDoErro(erro)
  if (!campos) return false
  for (const [campo, mensagem] of Object.entries(campos)) {
    setError(campo as Path<T>, { type: 'server', message: mensagem })
  }
  return true
}
