// Sequência de quadros da corrida do batedor (GPU), para conferir a animação antes do chute.
//   node scripts/sequencia-corrida.mjs <pasta> [passoMs]
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const PASSO = Number(process.argv[3] ?? 120);
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const pg = await b.newPage({ viewport: { width: 960, height: 540 } });
pg.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local');
await pg.waitForFunction(() => !!window.__marca, undefined, { timeout: 60000 });
await pg.addStyleTag({ content: '#hud .placar, #hud .instrucao, #hud .resultado, #hud .cantos { display:none !important }' });
const fase = (f) => pg.waitForFunction((f) => window.__marca.estado().fase === f, f, { timeout: 30000 });
await pg.evaluate(() => { __marca.semCelular(); __marca.semente(21); __marca.comecar(); });
await fase('MIRA');
await pg.evaluate(() => __marca.teclado.mirar(2.9, 1.7));
await fase('CONTATO');
await pg.evaluate(() => __marca.teclado.contato(0, 0));
await fase('CORRIDA');
const t0 = Date.now();
let i = 0;
let chutou = false;
while (Date.now() - t0 < 4200) {
  const e = await pg.evaluate(() => { const s = window.__marca.estado(); return { f: s.fase, ideal: s.cobranca.ideal, agora: performance.now() }; });
  if (!chutou && e.ideal - e.agora < 30 && e.f === 'CORRIDA') { await pg.evaluate(() => __marca.teclado.chutar(0.72, 0)); chutou = true; }
  await pg.screenshot({ path: `${OUT}/q${String(i++).padStart(2, '0')}.png` });
  await pg.waitForTimeout(PASSO);
}
console.log('quadros', i);
await b.close();
