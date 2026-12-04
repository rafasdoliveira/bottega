import swc from 'unplugin-swc'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // O esbuild do Vitest não emite os metadados de decorators de que a injeção do NestJS depende
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globalSetup: ['src/test/banco.global-setup.ts'],
  },
})
