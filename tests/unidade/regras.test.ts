import { describe, expect, it } from 'vitest';
import { Disputa, type Lado } from '../../src/jogo/regras';
import type { ResultadoCobranca } from '../../src/jogo/tipos';

/** Joga uma sequência alternada a partir do lado 0. */
function jogar(seq: ResultadoCobranca[]) {
  const d = new Disputa();
  for (const r of seq) d.registrar(d.proximoLado as Lado, r);
  return d;
}
const G: ResultadoCobranca = 'GOL';
const X: ResultadoCobranca = 'DEFESA';

describe('Disputa', () => {
  it('alterna os lados começando pelo 0', () => {
    const d = new Disputa();
    expect(d.proximoLado).toBe(0);
    d.registrar(0, G);
    expect(d.proximoLado).toBe(1);
  });

  it('encerra antes quando um lado não alcança mais o outro (3 x 0 depois de 3 cobranças de cada)', () => {
    // A: G G G, B: X X X → 3 x 0 com 2 restantes para B: B no máximo 2 → acabou
    const d = jogar([G, X, G, X, G, X]);
    expect(d.encerrada).toBe(true);
    expect(d.vencedor).toBe(0);
  });

  it('encerra no meio da rodada se o segundo a bater já não alcança', () => {
    // A: G G G G, B: G X X → 4 x 1 e B só tem mais 2 → acabou antes de B bater a 4ª
    const d = jogar([G, G, G, X, G, X, G]);
    expect(d.encerrada).toBe(true);
    expect(d.cobrancas[1]).toHaveLength(3);
  });

  it('não encerra enquanto der para empatar', () => {
    const d = jogar([G, X, G, X]);
    expect(d.encerrada).toBe(false);
  });

  it('vai para a morte súbita no empate depois de 5 e decide com o mesmo número de cobranças', () => {
    const d = jogar([G, G, G, G, X, X, G, G, G, G]); // 4 x 4
    expect(d.encerrada).toBe(false);
    expect(d.morteSubita).toBe(true);
    d.registrar(0, G);
    expect(d.encerrada).toBe(false); // B ainda bate
    expect(d.bolinhas(0)).toHaveLength(6);
    d.registrar(1, X);
    expect(d.encerrada).toBe(true);
    expect(d.vencedor).toBe(0);
    expect(d.placarTexto()).toBe('5 x 4');
  });

  it('morte súbita continua enquanto os dois convertem', () => {
    const d = jogar([G, G, G, G, G, G, G, G, G, G, G, G, G, G]);
    expect(d.encerrada).toBe(false);
    expect(d.bolinhas(0)).toHaveLength(8);
    expect(d.bolinhas(0).at(-1)).toBe('pendente');
  });

  it('trave e entra conta como gol', () => {
    const d = jogar(['TRAVE_E_ENTRA', 'TRAVE']);
    expect(d.gols(0)).toBe(1);
    expect(d.gols(1)).toBe(0);
    expect(d.bolinhas(1)[0]).toBe('perdeu');
  });

  it('recusa cobrança fora de ordem ou depois do fim', () => {
    const d = new Disputa();
    expect(() => d.registrar(1, G)).toThrow();
    const fim = jogar([G, X, G, X, G, X]);
    expect(() => fim.registrar(1, G)).toThrow();
  });
});
