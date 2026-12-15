import { describe, expect, it } from 'vitest';
import { Partida, type OpcoesPartida } from '../../src/jogo/partida';
import { CONFIG } from '../../src/jogo/config';
import { efeitoDoBalanco, fatorTempoGoleiro, classificarEfeito } from '../../src/jogo/chute';

const opcoes = (dificuldade: 'facil' | 'medio' | 'dificil', semente = 5): OpcoesPartida => ({
  modo: 'solo',
  dificuldade,
  semente,
  jogadores: [
    { nome: 'Ana', cor: 'coral', cpu: false },
    { nome: 'CPU', cor: 'anil', cpu: true },
  ],
});

function ate(p: Partida, cond: () => boolean, limiteMs = 20000) {
  const fim = p.t + limiteMs;
  while (!cond() && p.t < fim) p.atualizar(p.t + 10);
  if (!cond()) throw new Error(`não chegou; fase ${p.fase}`);
}

function prepararChute(p: Partida) {
  ate(p, () => p.fase === 'MIRA');
  p.definirMira({ x: -2.8, y: 0.5 }, p.t);
  p.pularContato(p.t);
  expect(p.fase).toBe('CORRIDA');
}

describe('paradinha', () => {
  it('segurar empurra o momento ideal pelo tempo parado', () => {
    const p = new Partida(opcoes('medio'), 0);
    prepararChute(p);
    const ideal0 = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal0 - 800);
    expect(p.iniciarParadinha(p.t)).toBe(true);
    const inicio = p.t;
    ate(p, () => p.t >= inicio + 600);
    p.terminarParadinha(p.t);
    expect(p.cobranca.ideal! - ideal0).toBeCloseTo(600, -1);
  });

  it('não dá para fazer paradinha no último passo', () => {
    const p = new Partida(opcoes('medio'), 0);
    prepararChute(p);
    const ideal = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal - CONFIG.paradinha.ateAntesDoIdealMs + 50);
    expect(p.iniciarParadinha(p.t)).toBe(false);
  });

  it('segurar demais solta sozinho no limite', () => {
    const p = new Partida(opcoes('medio'), 0);
    prepararChute(p);
    const ideal0 = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal0 - 900);
    p.iniciarParadinha(p.t);
    ate(p, () => p.cobranca.paradinha!.fim !== null, 3000);
    expect(p.cobranca.ideal! - ideal0).toBeCloseTo(CONFIG.paradinha.maxMs, -1);
  });

  it('goleiro CPU que cai na paradinha pula cedo demais e alcança menos', () => {
    // Procura uma semente em que o goleiro foi enganado
    for (let s = 1; s < 60; s++) {
      const p = new Partida(opcoes('facil', s), 0);
      prepararChute(p);
      const ideal0 = p.cobranca.ideal!;
      ate(p, () => p.t >= ideal0 - 700);
      p.iniciarParadinha(p.t);
      if (!p.cobranca.paradinha!.goleiroEnganado) continue;
      const inicio = p.t;
      ate(p, () => p.t >= inicio + 1000);
      p.terminarParadinha(p.t);
      const ideal = p.cobranca.ideal!;
      ate(p, () => p.t >= ideal);
      p.chutar(ideal, 0.7);
      ate(p, () => p.fase === 'RESULTADO');
      const c = p.cobranca;
      expect(c.mergulho!.instante).toBeLessThan(c.tContato! - CONFIG.goleiro.caiuAntesMs);
      expect(c.desfecho!.adiantado).toBe(true);
      return;
    }
    throw new Error('nenhuma semente enganou o goleiro');
  });

  it('goleiro CPU que não cai espera o batedor voltar a correr', () => {
    for (let s = 1; s < 60; s++) {
      const p = new Partida(opcoes('dificil', s), 0);
      prepararChute(p);
      const ideal0 = p.cobranca.ideal!;
      ate(p, () => p.t >= ideal0 - 700);
      p.iniciarParadinha(p.t);
      if (p.cobranca.paradinha!.goleiroEnganado) continue;
      const plano0 = p.cobranca.planoCpuGoleiro!.instante;
      const inicio = p.t;
      ate(p, () => p.t >= inicio + 800);
      expect(p.cobranca.mergulho).toBeNull();
      p.terminarParadinha(p.t);
      expect(p.cobranca.planoCpuGoleiro!.instante - plano0).toBeCloseTo(800, -1);
      return;
    }
    throw new Error('o goleiro caiu em todas');
  });

  it('balançar segurando a paradinha encerra a paradinha e chuta', () => {
    const p = new Partida(opcoes('medio'), 0);
    prepararChute(p);
    const ideal0 = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal0 - 800);
    p.iniciarParadinha(p.t);
    ate(p, () => p.t >= ideal0 - 300);
    expect(p.chutar(p.t, 0.7)).toBe(true);
    expect(p.cobranca.paradinha!.fim).not.toBeNull();
  });
});

describe('efeito pelo giro do pulso', () => {
  it('girar para a esquerda faz curva (toque do lado direito da bola)', () => {
    const e = efeitoDoBalanco(30, 0);
    expect(e.cx).toBeGreaterThan(0.5);
    expect(classificarEfeito(e, 0.7)).toBe('curva');
  });

  it('balanço de baixo para cima = por baixo da bola; fraco vira cavadinha', () => {
    const e = efeitoDoBalanco(0, 11);
    expect(e.cy).toBeLessThan(-0.5);
    expect(classificarEfeito(e, 0.35)).toBe('cavadinha');
    expect(classificarEfeito(e, 0.75)).toBe('alta');
  });

  it('balanço reto não tem efeito (zona morta)', () => {
    expect(efeitoDoBalanco(4, -2)).toEqual({ cx: 0, cy: 0 });
  });

  it('o efeito do balanço substitui o ponto tocado', () => {
    const p = new Partida(opcoes('medio'), 0);
    prepararChute(p);
    const ideal = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal);
    p.chutar(ideal, 0.7, false, { cx: 0.9, cy: 0 });
    ate(p, () => p.fase === 'BOLA_NO_AR');
    expect(p.cobranca.resolvido!.efeito).toBe('curva');
  });

  it('goleiro que pula muito cedo alcança bem menos', () => {
    expect(fatorTempoGoleiro(-1200).fator).toBeLessThan(0.5);
    expect(fatorTempoGoleiro(-700).fator).toBe(1);
  });
});
