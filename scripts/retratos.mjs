// Retratos dos jogadores (GPU): câmera livre perto do batedor e do goleiro, e a visão do gol inteiro
// para conferir a altura deles em relação à trave.
//   node scripts/retratos.mjs <pasta>
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local');
await pg.waitForFunction(() => !!window.__marca, undefined, { timeout: 60000 });
await pg.addStyleTag({ content: '#hud, .painel, .tela-cheia { display:none !important }' });
await pg.evaluate(() => { __marca.semCelular(); __marca.semente(21); __marca.comecar(); });
await pg.waitForFunction(() => window.__marca.estado().fase === 'MIRA', undefined, { timeout: 30000 });
await pg.waitForTimeout(800);
// Trava a câmera num plano livre (o diretor de câmeras para de mexer nela)
const foto = async (nome, pos, olhar, fov = 35) => {
  await pg.evaluate(([pos, olhar, fov]) => {
    const { cena, cams } = window.__marca.depuracao();
    cams.atualizar = () => {};
    cena.camera.position.set(...pos);
    cena.camera.fov = fov;
    cena.camera.updateProjectionMatrix();
    cena.camera.lookAt(...olhar);
  }, [pos, olhar, fov]);
  await pg.waitForTimeout(250);
  await pg.screenshot({ path: `${OUT}/r-${nome}.png` });
};
const med = await pg.evaluate(() => {
  const { lance } = window.__marca.depuracao();
  const q = (a, n) => { const v = a.osso(n); return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; };
  return { batedor: q(lance.batedor, 'Hips'), cabecaBatedor: q(lance.batedor, 'Head'), goleiro: q(lance.goleiro, 'Hips'), cabecaGoleiro: q(lance.goleiro, 'Head') };
});
console.log(JSON.stringify(med));
const [bx, , bz] = med.batedor;
const [gx, , gz] = med.goleiro;
await foto('batedor-frente', [bx - 0.6, 1.3, bz - 3.2], [bx, 1.05, bz], 32);
await foto('batedor-rosto', [bx - 0.2, 1.65, bz - 1.1], [bx, 1.58, bz], 30);
await foto('batedor-costas', [bx + 0.5, 1.4, bz + 3.0], [bx, 1.0, bz], 32);
await foto('goleiro-frente', [gx + 0.4, 1.3, gz + 4.2], [gx, 0.95, gz], 32);
await foto('gol-inteiro', [0, 1.4, 16], [0, 1.1, 0], 34);
await b.close();
