import { SetMetadata } from '@nestjs/common'

import type { Papel } from './sessao.js'

export const PAPEIS = 'papeis'
export const ACEITA_SENHA_PROVISORIA = 'aceitaSenhaProvisoria'

// Tabela de papéis da SPEC-008: rota sem @Papeis vale para admin e operador
export const Papeis = (...papeis: Papel[]) => SetMetadata(PAPEIS, papeis)

// Única saída de quem ainda está com a senha provisória (SPEC-008 CA-12)
export const AceitaSenhaProvisoria = () => SetMetadata(ACEITA_SENHA_PROVISORIA, true)
