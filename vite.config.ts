import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { fileURLToPath } from 'node:url';

const raiz = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Duas páginas: a tela do jogo (PC/TV) e o controle do celular.
// `npm run dev:celular` liga HTTPS (sensores do celular exigem contexto seguro).
export default defineConfig(({ mode }) => ({
  base: '/marca-da-cal/',
  plugins: mode === 'https' ? [basicSsl()] : [],
  server: { port: 5190, strictPort: true },
  preview: { port: 4190, strictPort: true },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: {
        index: raiz('./index.html'),
        controle: raiz('./controle.html'),
      },
    },
  },
}));
