// Abre o site publicado, cria uma sala e conecta um controle por PeerJS de verdade (sem ?rede=local).
import { chromium } from '@playwright/test';
const URL = process.argv[2] ?? 'https://gabrielseibel.github.io/marca-da-cal/';
const OUT = process.argv[3];
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const ctxTela = await b.newContext({ viewport: { width: 1280, height: 720 } });
const ctxCel = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const tela = await ctxTela.newPage();
const erros = [];
for (const p of [tela]) p.on('pageerror', (e) => erros.push(e.message));
await tela.goto(URL);
await tela.waitForFunction(() => !!window.__marca);
const t0 = Date.now();
await tela.evaluate(() => window.__marca.criarSala());
const { codigo, link } = await tela.evaluate(() => window.__marca.estado());
console.log(`sala ${codigo} criada em ${Date.now() - t0} ms · link ${link}`);
const cel = await ctxCel.newPage();
cel.on('pageerror', (e) => erros.push(e.message));
await cel.goto(link);
await cel.waitForFunction(() => !!window.__marca);
const t1 = Date.now();
await cel.evaluate(() => window.__marca.entrar('Teste'));
await cel.waitForFunction(() => ['ativar', 'erro'].includes(window.__marca.tela()), undefined, { timeout: 20000 });
const telaCel = await cel.evaluate(() => window.__marca.tela());
console.log(`controle: ${telaCel} em ${Date.now() - t1} ms`);
if (telaCel !== 'ativar') throw new Error('não conectou: ' + JSON.stringify(await cel.evaluate(() => window.__marca.estado())));
await cel.evaluate(() => window.__marca.ativar());
await cel.waitForFunction(() => window.__marca.tela() === 'menu', undefined, { timeout: 10000 });
await tela.waitForTimeout(4500);
const v = await tela.evaluate(() => window.__marca.estado().vagas[0]);
console.log(`na tela: ${v.nome} conectado=${v.conectado} latência ${v.latencia.toFixed(1)} ms`);
// Uma cobrança completa pela rede real
await cel.evaluate(() => window.__marca.menu('comecar'));
await cel.waitForFunction(() => window.__marca.tela() === 'mira', undefined, { timeout: 15000 });
await cel.evaluate(() => { window.__marca.mirar(2.8, 0.6); window.__marca.confirmarMira(); });
await cel.waitForFunction(() => window.__marca.tela() === 'contato');
await cel.evaluate(() => { window.__marca.contato(0, 0); window.__marca.confirmarContato(); });
await cel.waitForFunction(() => window.__marca.tela() === 'balance');
await cel.evaluate(() => window.__marca.balancar(0.7, 0));
await cel.waitForFunction(() => window.__marca.tela() === 'resultado', undefined, { timeout: 15000 });
const r = await tela.evaluate(() => window.__marca.estado().cobranca);
console.log(`cobrança: ${r.desfecho.resultado} · tempo ${r.resolvido.qualidade} (dt ${r.resolvido.dtMs.toFixed(0)} ms)`);
if (OUT) {
  await tela.screenshot({ path: OUT + '/publicado-tela.png' });
  await cel.screenshot({ path: OUT + '/publicado-controle.png' });
}
console.log('erros de página:', erros.length ? erros : 'nenhum');
await b.close();
