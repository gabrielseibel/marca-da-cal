// Capturas do estádio de vários ângulos, com e sem torcida (para ajustar a arte).
import { chromium } from '@playwright/test';
const OUT = process.argv[2];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
pg.on('console', (m) => m.type() === 'error' && console.log('ERRO:', m.text()));
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local');
await pg.waitForFunction(() => !!window.__marca, undefined, { timeout: 60000 });
await pg.addStyleTag({ content: '#hud{display:none!important}' });
const vistas = [
  ['aerea', [30, 45, -25], [0, 5, 30], true],
  ['atras-gol', [0, 3, 16], [0, 4, -10], false],
  ['atras-gol-torcida', [0, 3, 16], [0, 4, -10], true],
  ['lateral', [20, 2, 8], [-40, 6, 20], true],
];
for (const [nome, pos, alvo, torcida] of vistas) {
  await pg.evaluate(([pos, alvo, torcida]) => {
    const { cena, cams } = window.__marca.depuracao();
    cams.atualizar = () => {};
    cena.torcida.malha.visible = torcida;
    cena.camera.position.set(...pos);
    cena.camera.lookAt(...alvo);
  }, [pos, alvo, torcida]);
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: `${OUT}/est-${nome}.png` });
}
await b.close();
