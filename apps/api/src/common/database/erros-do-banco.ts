interface ErroDoPostgres {
  code?: string
  constraint?: string
}

/** Violação de índice único (23505); com `indice`, só a daquele índice. */
export function violouUnicidade(erro: unknown, indice?: string) {
  if (typeof erro !== 'object' || erro === null) return false
  const { code, constraint } = erro as ErroDoPostgres
  return code === '23505' && (indice === undefined || constraint === indice)
}

/** Violação de chave estrangeira (23503) daquela restrição: a linha ainda é referenciada. */
export function violouChaveEstrangeira(erro: unknown, restricao: string) {
  if (typeof erro !== 'object' || erro === null) return false
  const { code, constraint } = erro as ErroDoPostgres
  return code === '23503' && constraint === restricao
}
