import { cloneElement, type ReactElement, useId } from 'react'

import { Field, FieldError, FieldLabel } from '@/shared/ui/field'

type Controle = ReactElement<{
  id?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}>

// O cloneElement leva o id ao controle, para o htmlFor do rótulo, sem cada tela criar ids
export function Campo({
  rotulo,
  erro,
  children,
}: {
  rotulo: string
  erro?: string
  children: Controle
}) {
  const id = useId()
  const idDoErro = `${id}-erro`
  return (
    <Field data-invalid={erro ? true : undefined}>
      <FieldLabel htmlFor={id}>{rotulo}</FieldLabel>
      {cloneElement(children, {
        id,
        'aria-invalid': erro ? true : undefined,
        'aria-describedby': erro ? idDoErro : undefined,
      })}
      {/* O erro fica ligado ao campo; role="alert" em cada um anunciaria vários alertas de uma vez */}
      {erro && (
        <FieldError id={idDoErro} role={undefined}>
          {erro}
        </FieldError>
      )}
    </Field>
  )
}
