import { test, expect } from '@playwright/test';
import { Ponte, abrirTela, novoContextoCelular, abrirControle, pilotar, pastaCapturas } from './ajuda';

test('versus com dois celulares: papéis alternam e o alvo do batedor nunca aparece na tela', async ({ browser }) => {
  const dir = pastaCapturas('versus');
  const ponte = new Ponte();
  const { tela, erros } = await abrirTela(browser, ponte);
  await tela.evaluate(() => tel().criarSala());
  const codigo = await tela.evaluate(() => tel().estado().codigo);

  const c1 = await abrirControle(await novoContextoCelular(browser, ponte), codigo, 'Ana');
  const c2 = await abrirControle(await novoContextoCelular(browser, ponte), codigo, 'Bia');
  await expect.poll(() => tela.evaluate(() => tel().estado().vagas.filter((v) => v?.conectado).length)).toBe(2);
  expect(await c1.pagina.evaluate(() => ctrl().estado().vaga)).toBe(0);
  expect(await c2.pagina.evaluate(() => ctrl().estado().vaga)).toBe(1);
  // Cores diferentes para cada time
  expect(await c1.pagina.evaluate(() => ctrl().estado().cor)).not.toBe(await c2.pagina.evaluate(() => ctrl().estado().cor));

  await c2.pagina.evaluate(() => ctrl().menu('cor', 'roxo'));
  await c1.pagina.evaluate(() => ctrl().menu('modo', 'versus'));
  await tela.screenshot({ path: `${dir}/00-tela-sala-versus.png` });
  await c2.pagina.screenshot({ path: `${dir}/01-controle2-menu.png` });
  await tela.evaluate(() => tel().semente(7));
  await c1.pagina.evaluate(() => ctrl().menu('comecar'));
  await expect.poll(() => tela.evaluate(() => tel().estado().estado)).toBe('jogo');

  const papeis: string[] = [];
  const fim = await pilotar(tela, [c1.pagina, c2.pagina], {
    capturas: dir,
    alvo: (n) => [n % 2 ? 3.1 : -2.4, n % 2 ? 1.9 : 0.5],
    forca: (n) => (n % 3 === 2 ? 0.4 : 0.7),
    zonaGoleiro: (n) => (n % 2 ? 'alto-esq' : 'baixo-dir'),
    aoMudarTela: async (i, t) => {
      if (t === 'mira' || t === 'goleiro') papeis.push(`${i}:${t}`);
      // Para a morte súbita não se arrastar no teste (o piloto do goleiro pula sempre no canto certo):
      // depois de 10 cobranças o jogador 1 converte e o jogador 2 erra.
      if (t === 'mira') {
        const n = await tela.evaluate(() => (tel().estado() as unknown as { cobrancas: unknown[][] }).cobrancas.flat().length);
        if (n >= 10) await tela.evaluate((r) => (window as unknown as { __marca: { forcarResultado(r: string): void } }).__marca.forcarResultado(r), i === 0 ? 'GOL' : 'FORA');
      }
      if (t === 'mira') {
        // Com o alvo escolhido no celular, a tela do PC não pode mostrar nada dele.
        await new Promise((r) => setTimeout(r, 150));
        expect(await tela.evaluate(() => tel().estado().alvoVisivel)).toBe(false);
      }
    },
  });
  expect(fim.fase).toBe('FIM');
  expect(fim.alvoApareceuNoVersus).toBe(false);
  // Os dois bateram e os dois defenderam
  expect(papeis).toContain('0:mira');
  expect(papeis).toContain('1:mira');
  expect(papeis).toContain('0:goleiro');
  expect(papeis).toContain('1:goleiro');
  await tela.screenshot({ path: `${dir}/90-tela-fim.png` });
  await c2.pagina.screenshot({ path: `${dir}/91-controle2-fim.png` });
  expect(erros).toEqual([]);
});
