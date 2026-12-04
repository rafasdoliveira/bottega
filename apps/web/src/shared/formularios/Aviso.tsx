import { Alert, AlertDescription } from '@/shared/ui/alert'

export interface MensagemDeAviso {
  texto: string
  tipo: 'erro' | 'ok'
}

export function Aviso({ texto, tipo }: MensagemDeAviso) {
  return (
    <Alert
      variant={tipo === 'erro' ? 'destructive' : 'default'}
      role={tipo === 'erro' ? 'alert' : 'status'}
    >
      <AlertDescription>{texto}</AlertDescription>
    </Alert>
  )
}
