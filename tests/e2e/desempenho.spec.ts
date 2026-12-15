import { test, expect } from '@playwright/test';
import { pastaCapturas } from './ajuda';

test('com a CPU 4x mais lenta o jogo continua jogável e o tempo do chute continua justo', async ({ page }) => {
  test.setTimeout(180_000);
  const dir = pastaCapturas('desempenho');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('?rede=local');
  await page.waitForFunction(() => !!(window as any).__marca);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const m = () => page.evaluate(() => (window as any).__marca.estado());
  await page.evaluate(() => {
    const j = (window as any).__marca;
    j.semCelular();
    j.semente(3);
    j.comecar();
  });
  const qualidades: string[] = [];
  const amostras: number[] = [];
  for (let k = 0; k < 4; k++) {
    await page.waitForFunction(() => ['MIRA'].includes((window as any).__marca.estado().fase), undefined, { timeout: 30_000 });
    const bat = (await m()).cobranca.batedor;
    if (bat === 0) {
      await page.evaluate(() => (window as any).__marca.teclado.mirar(-2.8, 0.5));
      await page.waitForFunction(() => (window as any).__marca.estado().fase === 'CONTATO');
      await page.evaluate(() => (window as any).__marca.teclado.contato(0, 0));
      await page.waitForFunction(() => (window as any).__marca.estado().fase === 'CORRIDA');
      await page.evaluate(() => (window as any).__marca.teclado.chutar(0.7, 0));
    } else {
      await page.waitForFunction(() => (window as any).__marca.estado().fase === 'CORRIDA', undefined, { timeout: 30_000 });
      await page.evaluate(() => (window as any).__marca.teclado.mergulhar('baixo-esq', -200));
    }
    await page.waitForFunction(() => (window as any).__marca.estado().fase === 'RESULTADO', undefined, { timeout: 30_000 });
    const e = await m();
    if (bat === 0) qualidades.push(e.cobranca.resolvido.qualidade);
    amostras.push(e.fps);
    if (k === 1) await page.screenshot({ path: `${dir}/resultado-cpu-lenta.png` });
    await page.evaluate(() => (window as any).__marca.proxima());
  }
  const e = await m();
  console.log(`fps com CPU 4x lenta (GPU real): ${amostras.map((f) => f.toFixed(1)).join(', ')} · qualidade final ${e.qualidade} · quadro médio ${e.quadroMs.toFixed(0)} ms`);
  // O tempo do chute é medido no relógio do jogo, não depende dos quadros: continua "perfeito".
  expect(qualidades.every((q) => q === 'perfeito')).toBe(true);
  // Jogável: pelo menos 30 quadros por segundo mesmo com a CPU 4x mais lenta
  expect(Math.min(...amostras.slice(1))).toBeGreaterThan(30);
  await page.screenshot({ path: `${dir}/final.png` });
});
