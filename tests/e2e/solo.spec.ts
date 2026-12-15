import { test, expect } from '@playwright/test';
import { Ponte, abrirTela, novoContextoCelular, abrirControle, pilotar, pastaCapturas } from './ajuda';

test('disputa solo contra a CPU, do QR ao fim, com tela e celular em contextos separados', async ({ browser }) => {
  const dir = pastaCapturas('solo');
  const ponte = new Ponte();
  const { tela, erros } = await abrirTela(browser, ponte);
  await tela.screenshot({ path: `${dir}/00-tela-inicio.png` });
  await tela.evaluate(() => tel().criarSala());
  const codigo = await tela.evaluate(() => tel().estado().codigo);
  expect(codigo).toMatch(/^[A-HJ-NP-Z]{4}$/);
  await tela.screenshot({ path: `${dir}/01-tela-sala.png` });

  const celular = await novoContextoCelular(browser, ponte);
  const c = await abrirControle(celular, codigo, 'Ana');
  await c.pagina.screenshot({ path: `${dir}/02-controle-menu.png` });

  // A tela mostra o jogador conectado e a latência
  await expect.poll(() => tela.evaluate(() => tel().estado().vagas[0]?.conectado)).toBe(true);
  await expect.poll(() => c.pagina.evaluate(() => ctrl().estado().rtt)).toBeGreaterThan(0);
  await tela.screenshot({ path: `${dir}/03-tela-sala-conectado.png` });

  await tela.evaluate(() => tel().semente(42));
  await c.pagina.evaluate(() => {
    ctrl().menu('modo', 'solo');
    ctrl().menu('dificuldade', 'medio');
    ctrl().menu('comecar');
  });
  await expect.poll(() => tela.evaluate(() => tel().estado().estado)).toBe('jogo');

  const fim = await pilotar(tela, [c.pagina], { capturas: dir, zonaGoleiro: (n) => (n % 2 ? 'baixo-dir' : 'alto-esq') });
  expect(fim.fase).toBe('FIM');
  expect(fim.vencedor === 0 || fim.vencedor === 1).toBe(true);
  await expect.poll(() => c.pagina.evaluate(() => ctrl().tela())).toBe('fim');
  await c.pagina.screenshot({ path: `${dir}/90-controle-fim.png` });
  await tela.screenshot({ path: `${dir}/91-tela-fim.png` });

  // Revanche pelo celular começa outra partida
  await c.pagina.evaluate(() => ctrl().menu('revanche'));
  await expect.poll(() => tela.evaluate(() => tel().estado().fase)).not.toBe('FIM');
  expect(erros).toEqual([]);
  expect(c.erros).toEqual([]);
});
