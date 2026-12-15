import { test, expect } from '@playwright/test';
import { Ponte, abrirTela, novoContextoCelular, abrirControle, pastaCapturas } from './ajuda';

test('paradinha segurando o dedo e efeito vindo do balanço chegam à TV', async ({ browser }) => {
  test.setTimeout(180_000);
  const dir = pastaCapturas('chute');
  const ponte = new Ponte();
  const { tela, erros } = await abrirTela(browser, ponte);
  await tela.evaluate(() => tel().criarSala());
  const codigo = await tela.evaluate(() => tel().estado().codigo);
  const c = await abrirControle(await novoContextoCelular(browser, ponte), codigo, 'Ana');
  await tela.evaluate(() => tel().semente(9));
  await c.pagina.evaluate(() => ctrl().menu('comecar'));

  await c.pagina.waitForFunction(() => ctrl().tela() === 'mira', undefined, { timeout: 30_000 });
  await c.pagina.evaluate(() => {
    ctrl().mirar(-2.6, 0.6);
    ctrl().confirmarMira();
  });
  await c.pagina.waitForFunction(() => ctrl().tela() === 'contato', undefined, { timeout: 20_000 });
  await c.pagina.evaluate(() => {
    ctrl().contato(0, 0);
    ctrl().confirmarContato();
  });
  await c.pagina.waitForFunction(() => ctrl().tela() === 'balance', undefined, { timeout: 20_000 });
  // Paradinha de 600 ms logo no começo da corrida
  const idealAntes = await c.pagina.evaluate(() => (ctrl().estado().telaPc as unknown as { idealCel: number }).idealCel);
  // Ao soltar, a TV manda o novo momento ideal (empurrado pela paradinha). Dentro da página do celular,
  // assim que ele chega, balança no tempo certo com giro do pulso (curva).
  await c.pagina.evaluate((antes) => {
    const id = setInterval(() => {
      const tp = ctrl().estado().telaPc as unknown as { nome: string; idealCel?: number };
      if (tp?.nome === 'balance' && tp.idealCel !== antes) {
        clearInterval(id);
        (window as unknown as { __idealDepois: number }).__idealDepois = tp.idealCel!;
        ctrl().balancar(0.7, 0, { cx: 0.9, cy: 0 });
      }
    }, 10);
  }, idealAntes);
  await c.pagina.evaluate(() => ctrl().paradinha(600));
  await expect.poll(() => tela.evaluate(() => !!(tel().estado().cobranca as unknown as { paradinha: unknown }).paradinha)).toBe(true);
  await c.pagina.screenshot({ path: `${dir}/controle-paradinha.png` });
  await tela.screenshot({ path: `${dir}/tela-paradinha.png` });
  await tela.waitForFunction(() => tel().estado().fase === 'RESULTADO', undefined, { timeout: 30_000 });
  const cob = (await tela.evaluate(() => tel().estado().cobranca)) as unknown as {
    paradinha: { inicio: number; fim: number };
    resolvido: { efeito: string; qualidade: string };
  };
  const idealDepois = await c.pagina.evaluate(() => (window as unknown as { __idealDepois: number }).__idealDepois);
  expect(idealDepois - idealAntes).toBeGreaterThan(400);
  expect(cob.paradinha.fim - cob.paradinha.inicio).toBeGreaterThan(400);
  expect(cob.resolvido.efeito).toBe('curva');
  // O tempo continua justo mesmo depois da paradinha (o ideal foi empurrado)
  expect(['perfeito', 'bom']).toContain(cob.resolvido.qualidade);
  await tela.screenshot({ path: `${dir}/tela-resultado.png` });
  expect(erros).toEqual([]);
});
