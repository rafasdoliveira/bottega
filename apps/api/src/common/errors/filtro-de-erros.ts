import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
  type ValidationError,
} from '@nestjs/common'
import type { Response } from 'express'

interface CorpoDeErro {
  statusCode: number
  message: string
  fields?: Record<string, string>
}

/** Mensagem do campo ou, em listas e objetos, a do primeiro campo inválido dentro dele. */
function primeiraMensagem(erro: ValidationError): string | undefined {
  const propria = Object.values(erro.constraints ?? {})[0]
  if (propria) return propria
  for (const filho of erro.children ?? []) {
    const mensagem = primeiraMensagem(filho)
    if (mensagem) return mensagem
  }
  return undefined
}

/** Erro 400 com a mensagem de cada campo inválido (ADR-011). */
export function erroDeValidacao(erros: ValidationError[]) {
  const fields: Record<string, string> = {}
  for (const erro of erros) {
    const mensagem = primeiraMensagem(erro)
    if (mensagem) fields[erro.property] = mensagem
  }
  return new BadRequestException({ message: 'Confira os campos destacados', fields })
}

/** Corpo de erro no formato do ADR-011; erro inesperado vira 500 genérico e só o stack vai ao log. */
@Catch()
export class FiltroDeErros implements ExceptionFilter {
  private readonly logger = new Logger(FiltroDeErros.name)

  catch(erro: unknown, host: ArgumentsHost) {
    const resposta = host.switchToHttp().getResponse<Response>()
    if (erro instanceof HttpException) {
      const status = erro.getStatus()
      const conteudo = erro.getResponse()
      const corpo: CorpoDeErro = { statusCode: status, message: erro.message }
      if (typeof conteudo === 'object' && conteudo !== null) {
        const { message, fields } = conteudo as {
          message?: unknown
          fields?: Record<string, string>
        }
        if (typeof message === 'string') corpo.message = message
        if (fields) corpo.fields = fields
      }
      resposta.status(status).json(corpo)
      return
    }
    this.logger.error(erro instanceof Error ? erro.stack : 'Erro sem stack')
    resposta.status(500).json({ statusCode: 500, message: 'Erro inesperado. Tente novamente.' })
  }
}

/** Erro 400 de um campo conferido fora do DTO, no mesmo formato da validação (ADR-011). */
export function erroNoCampo(campo: string, mensagem: string) {
  return new BadRequestException({
    message: 'Confira os campos destacados',
    fields: { [campo]: mensagem },
  })
}
