// Capturas de treino, trave com replay e rede estufando (modo teclado).
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local');
await pg.waitForFunction(() => !!window.__marca);
const fase = (f) => pg.waitForFunction((f) => __marca.estado().fase === f, f, { timeout: 30000 });
const bater = async (x, y, forca, cx = 0, cy = 0) => {
  await fase('MIRA');
  await pg.evaluate(([x, y]) => __marca.teclado.mirar(x, y), [x, y]);
  await fase('CONTATO');
  await pg.evaluate(([cx, cy]) => __marca.teclado.contato(cx, cy), [cx, cy]);
  await fase('CORRIDA');
  await pg.evaluate((f) => __marca.teclado.chutar(f, 0), forca);
};
// Treino
await pg.evaluate(() => { __marca.semCelular(); __marca.menu('modo', 'treino'); __marca.comecar(); });
await bater(3.0, 1.95, 0.7);
await fase('BOLA_NO_AR');
await pg.waitForTimeout(330);
await pg.screenshot({ path: OUT + '/t1-treino-bola.png' });
await fase('RESULTADO');
await pg.waitForTimeout(150);
await pg.screenshot({ path: OUT + '/t2-treino-resultado.png' });
for (let i = 1; i < 10; i++) { await pg.evaluate(() => __marca.proxima()); await bater(i % 2 ? -3 : 3, 0.45, 0.7); await fase('RESULTADO'); }
await pg.evaluate(() => __marca.proxima());
await fase('FIM');
await pg.waitForTimeout(400);
await pg.screenshot({ path: OUT + '/t3-treino-fim.png' });
console.log('treino', JSON.stringify(await pg.evaluate(() => __marca.estado().treino)));
// Trave com replay
await pg.evaluate(() => __marca.menu('voltarMenu'));
await pg.evaluate(() => { __marca.menu('modo', 'solo'); __marca.comecar(); });
await pg.evaluate(() => __marca.forcarResultado('TRAVE'));
await bater(3.6, 1.0, 0.75);
await fase('RESULTADO');
await pg.waitForTimeout(200);
await pg.screenshot({ path: OUT + '/r1-trave.png' });
await fase('REPLAY');
await pg.waitForTimeout(1600);
await pg.screenshot({ path: OUT + '/r2-replay.png' });
await b.close();
