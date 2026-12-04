import { fileURLToPath } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rolldownOptions: {
      output: {
        // Separa as bibliotecas do código do app: o navegador mantém em cache o que muda pouco
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'interface', test: /node_modules[\\/](radix-ui|@radix-ui|lucide-react)/ },
            { name: 'bibliotecas', test: /node_modules/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    // A API fica na mesma origem do app: o cookie de refresh (SameSite=Strict, caminho /auth)
    // chega à API sem CORS, e o caminho dele é traduzido para o prefixo /api
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        rewrite: (caminho) => caminho.replace(/^\/api/, ''),
        cookiePathRewrite: { '/auth': '/api/auth' },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
