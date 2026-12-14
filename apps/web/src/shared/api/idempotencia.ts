import { useCallback, useState } from 'react'

/**
 * UUID v4 pelo `crypto.getRandomValues`: o `crypto.randomUUID` só existe em contexto seguro
 * (HTTPS ou localhost), e a homologação também é acessada por HTTP.
 */
export function novaChaveDeIdempotencia() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * Chave de idempotência de uma operação com efeito em saldo (ADR-010): a mesma em toda nova
 * tentativa, e uma nova só depois que a operação for confirmada ou recusada pela API.
 */
export function useChaveDeIdempotencia() {
  const [chave, setChave] = useState(novaChaveDeIdempotencia)
  const renovar = useCallback(() => setChave(novaChaveDeIdempotencia()), [])
  return [chave, renovar] as const
}
