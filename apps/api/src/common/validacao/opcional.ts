import { ValidateIf } from 'class-validator'

/** Campo que pode faltar, mas não vir `null`: o `@IsOptional()` aceita os dois, e a coluna é NOT NULL. */
export function PodeFaltar() {
  return ValidateIf((_objeto, valor) => valor !== undefined)
}

/** Filtro da query string: `?status=` chega como texto vazio, que vale como filtro ausente. */
export function FiltroOpcional() {
  return ValidateIf((_objeto, valor) => valor !== undefined && valor !== null && valor !== '')
}
