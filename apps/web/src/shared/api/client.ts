import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'

/** Corpo de erro da API (ADR-011). */
export interface ErroDaApi {
  statusCode: number
  message: string
  fields?: Record<string, string>
}

// O token de acesso fica só em memória, nunca em localStorage (ADR-007)
let tokenDeAcesso: string | null = null
let lojaSelecionada: string | null = null
let aoPerderSessao: () => void = () => undefined
let renovacaoEmAndamento: Promise<string> | null = null

export const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  withCredentials: true,
})

export function definirTokenDeAcesso(token: string | null) {
  tokenDeAcesso = token
}

export function selecionarLoja(storeId: string | null) {
  lojaSelecionada = storeId
}

export function quandoPerderSessao(callback: () => void) {
  aoPerderSessao = callback
}

export function mensagemDoErro(erro: unknown) {
  if (erro instanceof AxiosError) {
    const corpo = erro.response?.data as Partial<ErroDaApi> | undefined
    if (corpo?.message) return corpo.message
  }
  return 'Não foi possível falar com o servidor. Tente novamente.'
}

/** Mensagem de cada campo recusado, no `fields` do erro 400 (ADR-011). */
export function camposDoErro(erro: unknown) {
  if (!(erro instanceof AxiosError)) return undefined
  return (erro.response?.data as Partial<ErroDaApi> | undefined)?.fields
}

export function statusDoErro(erro: unknown) {
  return erro instanceof AxiosError ? erro.response?.status : undefined
}

async function renovarToken() {
  // Várias chamadas recebendo 401 juntas renovam uma vez só: o refresh token é trocado a cada uso
  renovacaoEmAndamento ??= http
    .post<{ accessToken: string }>('/auth/refresh')
    .then(({ data }) => data.accessToken)
    .finally(() => {
      renovacaoEmAndamento = null
    })
  return renovacaoEmAndamento
}

const ROTAS_SEM_RENOVACAO = ['/auth/login', '/auth/refresh', '/auth/logout']

interface ConfigComRepeticao extends InternalAxiosRequestConfig {
  _repetida?: boolean
}

http.interceptors.request.use((config) => {
  if (tokenDeAcesso) config.headers.set('Authorization', `Bearer ${tokenDeAcesso}`)
  if (lojaSelecionada) config.headers.set('X-Store-Id', lojaSelecionada)
  return config
})

http.interceptors.response.use(undefined, async (erro: unknown) => {
  if (!(erro instanceof AxiosError) || erro.response?.status !== 401 || !erro.config) throw erro
  const config = erro.config as ConfigComRepeticao
  if (config._repetida || ROTAS_SEM_RENOVACAO.includes(config.url ?? '')) throw erro

  try {
    definirTokenDeAcesso(await renovarToken())
  } catch {
    definirTokenDeAcesso(null)
    aoPerderSessao()
    throw erro
  }
  config._repetida = true
  return http.request(config)
})
