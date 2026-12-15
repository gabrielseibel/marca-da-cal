// Mede fps da tela com GPU real (Chrome instalado), sem e com CPU 4x mais lenta.
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1300,800'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local');
await pg.waitForFunction(() => !!window.__marca);
await pg.evaluate(() => { __marca.semCelular(); __marca.comecar(); });
const medir = async (rotulo) => {
  await pg.waitForTimeout(6000);
  const e = await pg.evaluate(() => __marca.estado());
  console.log(`${rotulo}: ${e.fps.toFixed(0)} fps · quadro ${e.quadroMs.toFixed(1)} ms · qualidade ${e.qualidade}`);
};
await medir('normal');
const cdp = await pg.context().newCDPSession(pg);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await medir('CPU 4x lenta');
await medir('CPU 4x lenta (depois de ajustar)');
await b.close();
