// Capturas das telas do celular COM sensor (simulado): mira apontando para a TV, efeito na bola,
// balanço e goleiro por movimento. Também mostra a TV durante a mira (cursor amarelo).
//   node scripts/capturas-controle.mjs <pasta>
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const ctx = await b.newContext();
// Sensor falso: gravidade para cima e um giro lento (para o cursor andar)
await ctx.addInitScript(() => {
  let t = 0;
  setInterval(() => {
    t += 1 / 60;
    const ev = new Event('devicemotion');
    Object.assign(ev, {
      acceleration: { x: 0, y: 0, z: 0 },
      accelerationIncludingGravity: { x: 0, y: 9.81, z: 0 },
      rotationRate: { alpha: 0, beta: Math.sin(t) * 6, gamma: -12 },
      interval: 16,
    });
    window.dispatchEvent(ev);
  }, 16);
});
const tela = await ctx.newPage();
await tela.setViewportSize({ width: 1280, height: 720 });
await tela.goto('http://localhost:5190/marca-da-cal/?rede=local');
await tela.waitForFunction(() => !!window.__marca, undefined, { timeout: 60000 });
await tela.evaluate(() => window.__marca.criarSala());
const codigo = await tela.evaluate(() => window.__marca.estado().codigo);
const cel = await ctx.newPage();
await cel.setViewportSize({ width: 390, height: 844 });
await cel.goto(`http://localhost:5190/marca-da-cal/controle.html?sala=${codigo}&rede=local`);
await cel.waitForFunction(() => !!window.__marca);
await cel.evaluate(() => window.__marca.entrar('Ana'));
await cel.waitForFunction(() => window.__marca.tela() === 'ativar');
await cel.evaluate(() => window.__marca.ativar());
await cel.waitForFunction(() => ['calibracao', 'menu'].includes(window.__marca.tela()), undefined, { timeout: 10000 });
await cel.screenshot({ path: `${OUT}/cel-calibracao.png` });
await cel.evaluate(() => window.__marca.pularCalibracao());
await cel.waitForTimeout(200);
await cel.screenshot({ path: `${OUT}/cel-calibracao2.png` });
await cel.evaluate(() => window.__marca.pularCalibracao());
await cel.waitForTimeout(200);
await cel.screenshot({ path: `${OUT}/cel-calibracao3.png` });
await cel.evaluate(() => window.__marca.pularCalibracao());
await cel.waitForFunction(() => window.__marca.tela() === 'menu');
await cel.evaluate(() => window.__marca.menu('comecar'));
await cel.waitForFunction(() => window.__marca.tela() === 'mira', undefined, { timeout: 15000 });
await cel.waitForTimeout(1200);
await cel.screenshot({ path: `${OUT}/cel-mira-apontar.png` });
await tela.screenshot({ path: `${OUT}/tv-mira-apontar.png` });
await cel.evaluate(() => window.__marca.confirmarMira());
// Com sensor, o efeito vem do giro do pulso: a TV pula a etapa de tocar na bola
await cel.waitForFunction(() => window.__marca.tela() === 'balance', undefined, { timeout: 15000 });
await cel.waitForTimeout(300);
await cel.screenshot({ path: `${OUT}/cel-balance.png` });
await cel.evaluate(() => window.__marca.paradinha(500));
await cel.waitForTimeout(150);
await cel.screenshot({ path: `${OUT}/cel-paradinha.png` });
await tela.screenshot({ path: `${OUT}/tv-paradinha.png` });
await cel.waitForFunction(() => { const t = window.__marca.estado().telaPc; return t && t.nome === 'balance'; });
await cel.waitForTimeout(700);
await cel.evaluate(() => window.__marca.balancar(0.7, 0, { cx: 0.8, cy: 0 }));
await cel.waitForFunction(() => window.__marca.tela() === 'resultado', undefined, { timeout: 15000 });
await cel.evaluate(() => window.__marca.proxima());
await cel.waitForFunction(() => window.__marca.tela() === 'goleiro', undefined, { timeout: 20000 });
await cel.waitForTimeout(300);
await cel.screenshot({ path: `${OUT}/cel-goleiro.png` });
await cel.evaluate(() => window.__marca.simularMergulho(-14, 0));
await cel.waitForTimeout(300);
await cel.screenshot({ path: `${OUT}/cel-goleiro-pulou.png` });
const m = await tela.evaluate(() => window.__marca.estado().cobranca.mergulho);
console.log('mergulho recebido pela TV:', JSON.stringify(m));
await b.close();
