// Altura do pé direito do batedor ao longo da corrida (amostrada direto da animação, sem depender
// do ritmo das capturas). Serve para pegar "chute no ar" antes do contato.
//   node scripts/pes-batedor.mjs
import { chromium } from '@playwright/test';
const b = await chromium.launch();
const pg = await b.newPage();
await pg.goto('http://localhost:5190/marca-da-cal/?rede=local&qualidade=0&teste=1');
await pg.waitForFunction(() => !!window.__marca, undefined, { timeout: 60000 });
const r = await pg.evaluate(() => {
  const { lance } = window.__marca.depuracao();
  const dur = 1400;
  const c = { duracaoCorrida: dur, inicioCorrida: 0, ideal: dur, tSaida: dur, paradinha: null, desfecho: null, repetir: false };
  const out = [];
  let pico = 0;
  for (let t = -200; t <= dur + 100; t += 20) {
    lance.animarBatedor(c, { t, tReal: 0, fase: 'CORRIDA', tResultado: null, replay: false });
    lance.batedor.raiz.updateMatrixWorld(true);
    const pe = lance.batedor.osso('RightToeBase');
    const q = lance.batedor.osso('Hips');
    if (t < dur - 250) pico = Math.max(pico, pe.y);
    out.push(`${t}: pé ${pe.y.toFixed(2)} quadril z ${q.z.toFixed(2)}`);
  }
  return { out, pico };
});
console.log(r.out.join('\n'));
console.log('maior altura do pé direito antes de armar o chute:', r.pico.toFixed(2));
await b.close();
