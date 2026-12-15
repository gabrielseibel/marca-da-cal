import { test, expect } from '@playwright/test';
import { Ponte, abrirTela, novoContextoCelular, abrirControle, pastaCapturas } from './ajuda';

test('controle cai no meio da partida: a tela pausa e o celular volta na mesma vaga', async ({ browser }) => {
  test.setTimeout(180_000);
  const dir = pastaCapturas('desconexao');
  const ponte = new Ponte();
  const { tela, erros } = await abrirTela(browser, ponte);
  await tela.evaluate(() => tel().criarSala());
  const codigo = await tela.evaluate(() => tel().estado().codigo);
  const celular = await novoContextoCelular(browser, ponte);
  const c = await abrirControle(celular, codigo, 'Ana');
  await c.pagina.evaluate(() => ctrl().menu('comecar'));
  await expect.poll(() => c.pagina.evaluate(() => ctrl().tela())).toBe('mira');

  // 1) Fecha a aba do controle: a tela pausa na hora (o controle avisa ao sair)
  await c.pagina.close();
  await expect.poll(() => tela.evaluate(() => tel().estado().pausado)).toBe(true);
  await expect.poll(() => tela.evaluate(() => tel().estado().painel)).toBe('pausa');
  await tela.screenshot({ path: `${dir}/01-tela-pausada.png` });

  // Reabre o link (aba nova, sem a sessão guardada): assume a mesma vaga e o jogo continua
  const c2 = await abrirControle(celular, codigo, 'Ana');
  expect(await c2.pagina.evaluate(() => ctrl().estado().vaga)).toBe(0);
  await expect.poll(() => tela.evaluate(() => tel().estado().pausado)).toBe(false);
  await expect.poll(() => c2.pagina.evaluate(() => ctrl().tela())).toBe('mira');
  await c2.pagina.screenshot({ path: `${dir}/02-controle-voltou.png` });

  // 2) Rede cai sem aviso (tela bloqueada): o batimento detecta em 6 s e pausa
  await c2.pagina.evaluate(() => ctrl().congelar());
  await expect.poll(() => tela.evaluate(() => tel().estado().pausado), { timeout: 12_000 }).toBe(true);
  expect(await tela.evaluate(() => tel().estado().vagas[0]?.conectado)).toBe(false);
  // A rede volta: o celular percebe que ficou sem notícias, reconecta sozinho na mesma vaga
  await c2.pagina.evaluate(() => ctrl().descongelar());
  await expect.poll(() => tela.evaluate(() => tel().estado().pausado), { timeout: 20_000 }).toBe(false);
  expect(await c2.pagina.evaluate(() => ctrl().estado().vaga)).toBe(0);
  await expect.poll(() => c2.pagina.evaluate(() => ctrl().tela())).toBe('mira');

  // 3) Recarregar a aba no meio do jogo também volta para a mesma vaga (sessionStorage)
  await c2.pagina.reload();
  await c2.pagina.waitForFunction(() => ctrl().tela() === 'ativar', undefined, { timeout: 15_000 });
  await c2.pagina.evaluate(() => ctrl().ativar());
  await expect.poll(() => c2.pagina.evaluate(() => ctrl().tela())).toBe('mira');
  expect(await c2.pagina.evaluate(() => ctrl().estado().vaga)).toBe(0);
  expect(await tela.evaluate(() => tel().estado().vagas.filter(Boolean).length)).toBe(1);
  expect(erros).toEqual([]);
});
