import { defineConfig } from '@playwright/test';

// Testes de ponta a ponta: sobem o Vite e jogam com a tela e os controles em contextos separados,
// ligados por uma ponte que imita o BroadcastChannel (?rede=local) entre contextos.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5190/marca-da-cal/',
    launchOptions: {
      args: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required',
        // A tela e os celulares rodam em abas ao mesmo tempo: sem isso o Chrome segura os timers das abas de trás (1 por segundo)
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    },
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' }, testIgnore: /desempenho/ },
    // Desempenho com a placa de vídeo de verdade (Chrome instalado); WebGL por software não diz nada sobre fps.
    {
      name: 'gpu',
      testMatch: /desempenho/,
      use: { browserName: 'chromium', channel: 'chrome', launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] } },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5190/marca-da-cal/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
