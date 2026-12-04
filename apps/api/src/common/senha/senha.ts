import { randomInt } from 'node:crypto'

export const MENSAGEM_POLITICA_DE_SENHA =
  'A senha deve ter no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial'

// ADR-007: no mínimo 8 caracteres, com maiúscula, minúscula e um caractere que não é letra nem dígito
export function atendePoliticaDeSenha(senha: string) {
  return (
    senha.length >= 8 && /[A-Z]/.test(senha) && /[a-z]/.test(senha) && /[^A-Za-z0-9]/.test(senha)
  )
}

const MAIUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const MINUSCULAS = 'abcdefghijkmnopqrstuvwxyz'
const DIGITOS = '23456789'
const ESPECIAIS = '@#$%&*!?'

function sortear(alfabeto: string) {
  return alfabeto[randomInt(alfabeto.length)]!
}

// Sem caracteres que se confundem na leitura (0/O, 1/l/I): a senha é copiada da tela
export function gerarSenhaProvisoria() {
  const todos = MAIUSCULAS + MINUSCULAS + DIGITOS + ESPECIAIS
  const caracteres = [
    sortear(MAIUSCULAS),
    sortear(MINUSCULAS),
    sortear(DIGITOS),
    sortear(ESPECIAIS),
  ]
  while (caracteres.length < 12) caracteres.push(sortear(todos))
  for (let i = caracteres.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[caracteres[i], caracteres[j]] = [caracteres[j]!, caracteres[i]!]
  }
  return caracteres.join('')
}
