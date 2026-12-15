// Capturas dos momentos de animação (GPU): corrida, contato, mergulho do goleiro CPU, replay, visão do goleiro humano.
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local');
await pg.waitForFunction(() => !!window.__marca, undefined, { timeout: 60000 });
await pg.addStyleTag({ content: '#hud .placar, #hud .instrucao, #hud .resultado, #hud .cantos { display:none !important }' });
const est = () => pg.evaluate(() => window.__marca.estado());
const fase = (f) => pg.waitForFunction((f) => window.__marca.estado().fase === f, f, { timeout: 30000 });
await pg.evaluate(() => { __marca.semCelular(); __marca.semente(21); __marca.comecar(); });
await fase('MIRA');
await pg.evaluate(() => __marca.teclado.mirar(2.9, 1.7));
await fase('CONTATO');
await pg.evaluate(() => __marca.teclado.contato(0, 0));
await fase('CORRIDA');
const ideal = (await est()).cobranca.ideal;
await pg.evaluate(() => __marca.teclado.chutar(0.72, 0));
const tirarEm = async (nome, ms) => {
  await pg.waitForFunction((alvo) => { const j = window.__marca; return j.depuracao && j.estado().fase !== null && (window.__tj ?? 0) >= 0; }, null);
  await pg.waitForTimeout(ms);
  await pg.screenshot({ path: `${OUT}/m-${nome}.png` });
};
await tirarEm('corrida', 500);
await tirarEm('contato', 640);
await tirarEm('bola-voando', 160);
await tirarEm('defesa', 200);
await fase('RESULTADO');
await pg.waitForTimeout(1500);
await pg.screenshot({ path: `${OUT}/m-comemora.png` });
const r = await est();
console.log('resultado', r.cobranca.desfecho.resultado, r.cobranca.desfecho.zona, r.cobranca.resolvido.cruzamento);
if (r.cobranca.desfecho && (await pg.evaluate(() => window.__marca.estado().fase)) === 'RESULTADO') {
  await pg.waitForFunction(() => ['REPLAY', 'PREPARANDO', 'MIRA'].includes(window.__marca.estado().fase), undefined, { timeout: 10000 });
  if ((await est()).fase === 'REPLAY') { await pg.waitForTimeout(1700); await pg.screenshot({ path: `${OUT}/m-replay.png` }); }
}
await pg.evaluate(() => __marca.proxima());
await fase('CORRIDA');
await pg.evaluate(() => __marca.teclado.mergulhar('baixo-esq', -250));
const c2 = (await est()).cobranca.ideal;
await pg.waitForTimeout(1250);
await pg.screenshot({ path: `${OUT}/m-goleiro-mergulho.png` });
await pg.waitForTimeout(500);
await pg.screenshot({ path: `${OUT}/m-goleiro-fim.png` });
await b.close();
