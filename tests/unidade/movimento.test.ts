import { describe, expect, it } from 'vitest';
import { Apontador, DetectorMergulho, apontadorParaGol, paraTela, zonaDoVetor } from '../../src/controle/movimento';

/** Empurrão: acelera na direção (h, v) por 120 ms e depois freia ao contrário (como na mão de verdade). */
function empurrao(det: DetectorMergulho, h: number, v: number, giro = 0, t0 = 1000) {
  for (let t = t0 - 200; t < t0; t += 16) expect(det.alimentar(t, 0.3, -0.2, 0)).toBeNull(); // parado
  for (let t = t0; t <= t0 + 300; t += 16) {
    const fase = t - t0 < 120 ? 1 : -0.8;
    const m = det.alimentar(t, h * fase, v * fase, giro * fase);
    if (m) return m;
  }
  return null;
}

describe('goleiro por movimento', () => {
  it('jogar o celular para a esquerda = mergulho baixo à esquerda', () => {
    const m = empurrao(new DetectorMergulho(), -14, 1);
    expect(m?.zona).toBe('baixo-esq');
    expect(m?.instante).toBe(1000); // vale o começo do movimento, não o pico
  });

  it('para a direita e para cima na diagonal = mergulho alto à direita', () => {
    expect(empurrao(new DetectorMergulho(), 11, 11)?.zona).toBe('alto-dir');
  });

  it('para cima = pulo no meio; para baixo = firme no meio', () => {
    expect(empurrao(new DetectorMergulho(), 0.5, 14)?.zona).toBe('meio-alto');
    expect(empurrao(new DetectorMergulho(), 0, -14)?.zona).toBe('meio');
  });

  it('girar como volante também escolhe o lado', () => {
    // anti-horário (alpha > 0) = topo para a esquerda
    expect(empurrao(new DetectorMergulho(), 0, 0, 500)?.zona).toBe('baixo-esq');
    expect(empurrao(new DetectorMergulho(), 0, 0, -500)?.zona).toBe('baixo-dir');
  });

  it('mexida pequena não pula e só um pulo por cobrança', () => {
    expect(empurrao(new DetectorMergulho(), 3, 2)).toBeNull();
    const det = new DetectorMergulho();
    expect(empurrao(det, -14, 0)).not.toBeNull();
    expect(empurrao(det, 14, 0, 0, 3000)).toBeNull();
  });

  it('com a tela deitada, o eixo do aparelho é girado para o da tela', () => {
    // Celular girado 90° (topo para a esquerda): o "direita" da tela é o -y do aparelho.
    const p = paraTela(0, -10, 90);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(0);
    expect(zonaDoVetor(p.x, p.y)).toBe('baixo-dir');
  });
});

describe('mira por apontar', () => {
  it('em pé (tela para a pessoa): girar para a direita move o cursor para a direita', () => {
    const ap = new Apontador(34, 20);
    const cima = { x: 0, y: 1, z: 0 };
    // girar para a direita = sentido horário visto de cima = velocidade angular negativa no eixo vertical (gamma)
    for (let i = 0; i < 30; i++) ap.atualizar(1 / 60, { alpha: 0, beta: 0, gamma: -20 }, cima);
    expect(ap.x).toBeGreaterThan(0.5);
  });

  it('deitado na mão (como controle remoto): o giro vem do alpha', () => {
    const ap = new Apontador(34, 20);
    for (let i = 0; i < 30; i++) ap.atualizar(1 / 60, { alpha: 20, beta: 0, gamma: 0 }, { x: 0, y: 0, z: 1 });
    expect(ap.x).toBeLessThan(-0.5);
  });

  it('inclinar para cima sobe o cursor e ele não passa da borda', () => {
    const ap = new Apontador(34, 20);
    for (let i = 0; i < 120; i++) ap.atualizar(1 / 60, { alpha: 0, beta: 40, gamma: 0 }, { x: 0, y: 1, z: 0 });
    expect(ap.y).toBe(1);
    const p = apontadorParaGol(ap.x, ap.y);
    expect(p.y).toBeCloseTo(2.32);
  });

  it('no modo bola o cursor fica dentro do círculo', () => {
    const ap = new Apontador(26, 26, 'circulo');
    for (let i = 0; i < 120; i++) ap.atualizar(1 / 60, { alpha: 0, beta: 40, gamma: -40 }, { x: 0, y: 1, z: 0 });
    expect(Math.hypot(ap.x, ap.y)).toBeLessThanOrEqual(1.0001);
  });
});
