import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'

import { http } from '../shared/api/client'

type Resposta = { status: number; data?: unknown }
type Rota = (config: InternalAxiosRequestConfig) => Resposta

/**
 * Troca o transporte do cliente HTTP por respostas fixas, chaveadas por "MÉTODO /caminho".
 * Devolve as requisições recebidas, para o teste conferir cabeçalhos.
 */
export function simularApi(rotas: Record<string, Rota | Resposta | Resposta[]>) {
  const recebidas: InternalAxiosRequestConfig[] = []
  const filas = new Map<string, Resposta[]>()
  const adaptador: AxiosAdapter = async (config) => {
    recebidas.push(config)
    const chave = `${config.method?.toUpperCase()} ${config.url}`
    const rota = rotas[chave]
    let resposta: Resposta
    if (rota === undefined)
      resposta = { status: 404, data: { statusCode: 404, message: 'Rota não simulada' } }
    else if (typeof rota === 'function') resposta = rota(config)
    else if (Array.isArray(rota)) {
      const fila = filas.get(chave) ?? [...rota]
      filas.set(chave, fila)
      resposta = fila.length > 1 ? fila.shift()! : fila[0]!
    } else resposta = rota
    const completa = { ...resposta, statusText: '', headers: {}, config, data: resposta.data }
    if (resposta.status >= 400) {
      throw new AxiosError(
        `HTTP ${resposta.status}`,
        AxiosError.ERR_BAD_REQUEST,
        config,
        null,
        completa,
      )
    }
    return completa
  }
  http.defaults.adapter = adaptador
  return recebidas
}
