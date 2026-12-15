import { describe, expect, it } from 'vitest';
import { Relogio } from '../../src/rede/relogio';
import { criarAleatorio } from '../../src/jogo/aleatorio';

/**
 * Simula a troca de pings: relógio do celular = relógio da tela − OFFSET_REAL.
 * Latência de ida e de volta com variação e picos ocasionais (fila no Wi-Fi).
 */
function simular(offsetReal: number, latBase: number, jitter: number, picos: number, n = 20, semente = 1) {
  const r = criarAleatorio(semente);
  const rel = new Relogio();
  let t = 1000;
  for (let i = 0; i < n; i++) {
    const ida = latBase + r() * jitter + (r() < picos ? 150 + r() * 200 : 0);
    const volta = latBase + r() * jitter + (r() < picos ? 150 + r() * 200 : 0);
    const t0 = t;
    const tCel = t0 + ida - offsetReal;
    const t1 = t0 + ida + volta;
    rel.adicionar(t0, tCel, t1);
    t += 2000;
  }
  return rel;
}

describe('sincronização de relógio', () => {
  it('rede estável: offset estimado com erro de poucos ms', () => {
    const rel = simular(123456, 20, 6, 0);
    expect(Math.abs(rel.offset - 123456)).toBeLessThan(4);
    expect(rel.latencia).toBeGreaterThan(18);
    expect(rel.latencia).toBeLessThan(30);
  });

  it('rede com picos: as amostras de menor latência mantêm o erro baixo', () => {
    for (let s = 1; s <= 10; s++) {
      const rel = simular(-98765, 35, 25, 0.3, 20, s);
      expect(Math.abs(rel.offset - -98765), `semente ${s}`).toBeLessThan(15);
    }
  });

  it('converte instantes do celular para a tela e de volta', () => {
    const rel = simular(5000, 10, 0, 0);
    expect(rel.paraLocal(100)).toBeCloseTo(5100, 0);
    expect(rel.paraRemoto(5100)).toBeCloseTo(100, 0);
  });

  it('sem amostras o offset é zero', () => {
    const rel = new Relogio();
    expect(rel.pronto).toBe(false);
    expect(rel.offset).toBe(0);
  });
});
