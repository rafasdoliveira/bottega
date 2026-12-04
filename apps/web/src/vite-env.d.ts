/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Endereço da API; sem ele, o Vite encaminha /api para a API local (vite.config.ts). */
  readonly VITE_API_URL?: string
}
