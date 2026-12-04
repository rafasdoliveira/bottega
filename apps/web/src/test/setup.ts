import '@testing-library/jest-dom/vitest'

import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Sem os globals do Vitest, o Testing Library não registra a limpeza do DOM entre os testes
afterEach(cleanup)

// O jsdom não tem matchMedia, que a barra lateral do shadcn usa para saber se a tela é estreita
if (!window.matchMedia) {
  window.matchMedia = (consulta: string) =>
    ({
      matches: false,
      media: consulta,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList
}

// Nem ResizeObserver, que a caixa de seleção do Radix usa para medir o controle
if (typeof window.ResizeObserver === 'undefined') {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
