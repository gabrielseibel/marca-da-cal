import { describe, expect, it } from 'vitest';
import { DetectorBalanco, PassaAlta, intensidade } from '../../src/controle/sensores';
import { zonaDoDeslize, forcaDoDeslize } from '../../src/controle/gestos';

/** Curva de balanço: sino com pico `pico` no instante `tPico`, amostrada a 60 Hz. */
function balanco(det: DetectorBalanco, tPico: number, pico: number, ruido = 3) {
  const achados = [];
  for (let t = tPico - 400; t <= tPico + 400; t += 16) {
    const v = ruido + pico * Math.exp(-(((t - tPico) / 45) ** 2));
    const b = det.alimentar(t, v);
    if (b) achados.push(b);
  }
  return achados;
}

describe('detector de balanço', () => {
  it('acha o pico e o instante do balanço', () => {
    const det = new DetectorBalanco(40);
    const [b] = balanco(det, 1000, 40, 0);
    expect(b).toBeDefined();
    expect(Math.abs(b.instante - 1000)).toBeLessThanOrEqual(16);
    expect(b.forca).toBeCloseTo(0.75, 1); // igual ao da calibração = 0,75
  });

  it('balanço mais forte que a calibração dá mais força, limitada a 1,2', () => {
    expect(balanco(new DetectorBalanco(40), 1000, 56, 0)[0].forca).toBeCloseTo(1.05, 1);
    expect(balanco(new DetectorBalanco(40), 1000, 200)[0].forca).toBe(1.2);
  });

  it('ignora movimento abaixo do limiar (40% do pico da calibração)', () => {
    expect(balanco(new DetectorBalanco(40), 1000, 12)).toHaveLength(0);
  });

  it('um balanço gera um chute só (período refratário)', () => {
    const det = new DetectorBalanco(40);
    expect(balanco(det, 1000, 40)).toHaveLength(1);
  });

  it('avisa logo depois do pico, sem esperar a janela inteira de 250 ms', () => {
    const det = new DetectorBalanco(40);
    let quando = 0;
    for (let t = 600; t <= 1400; t += 16) {
      const b = det.alimentar(t, 3 + 40 * Math.exp(-(((t - 1000) / 45) ** 2)));
      if (b) {
        quando = t;
        break;
      }
    }
    expect(quando - 1000).toBeLessThan(120);
  });

  it('passa-alta tira a gravidade parada', () => {
    const f = new PassaAlta();
    let ultimo = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 200; i++) ultimo = f.filtrar(0, 9.81, 0);
    expect(Math.abs(ultimo.y)).toBeLessThan(0.01);
    expect(intensidade(3, 4, 0, 0, 0, 0)).toBe(5);
  });
});

describe('gestos', () => {
  it('deslizes viram as 6 zonas de defesa', () => {
    expect(zonaDoDeslize(-120, 0)).toBe('baixo-esq');
    expect(zonaDoDeslize(120, 5)).toBe('baixo-dir');
    expect(zonaDoDeslize(-90, -90)).toBe('alto-esq');
    expect(zonaDoDeslize(90, -90)).toBe('alto-dir');
    expect(zonaDoDeslize(0, -120)).toBe('meio-alto');
    expect(zonaDoDeslize(5, 5)).toBe('meio'); // toque rápido
    expect(zonaDoDeslize(0, 120)).toBe('meio'); // para baixo: firme
  });

  it('deslize mais rápido para cima = chute mais forte', () => {
    const lento = forcaDoDeslize(200, 400);
    const rapido = forcaDoDeslize(300, 100);
    expect(rapido).toBeGreaterThan(lento);
    expect(forcaDoDeslize(10, 100)).toBe(0);
    expect(forcaDoDeslize(2000, 50)).toBe(1.2);
  });
});
