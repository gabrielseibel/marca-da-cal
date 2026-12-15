import { describe, expect, it } from 'vitest';
import { Partida, type OpcoesPartida } from '../../src/jogo/partida';
import { CONFIG } from '../../src/jogo/config';

const humanoVsCpu = (semente = 7): OpcoesPartida => ({
  modo: 'solo',
  dificuldade: 'medio',
  semente,
  jogadores: [
    { nome: 'Ana', cor: 'coral', cpu: false },
    { nome: 'CPU', cor: 'anil', cpu: true },
  ],
});

const versus = (): OpcoesPartida => ({
  modo: 'versus',
  dificuldade: 'medio',
  semente: 3,
  jogadores: [
    { nome: 'Ana', cor: 'coral', cpu: false },
    { nome: 'Bia', cor: 'anil', cpu: false },
  ],
});

/** Avança o relógio em passos de 16 ms até a condição ou o limite. */
function ate(p: Partida, cond: () => boolean, limiteMs = 20000) {
  const fim = p.t + limiteMs;
  while (!cond() && p.t < fim) p.atualizar(p.t + 16);
  if (!cond()) throw new Error(`Condição não atingida; fase ${p.fase}`);
}

describe('Partida (máquina de estados)', () => {
  it('passa por PREPARANDO → MIRA → CONTATO → CORRIDA → BOLA_NO_AR → RESULTADO', () => {
    const p = new Partida(humanoVsCpu(), 0);
    const fases: string[] = [p.fase];
    ate(p, () => p.fase === 'MIRA');
    fases.push(p.fase);
    p.definirMira({ x: -2.8, y: 0.5 }, p.t);
    fases.push(p.fase);
    p.definirContato({ cx: 0, cy: 0 }, p.t);
    fases.push(p.fase);
    const ideal = p.cobranca.ideal!;
    expect(ideal - p.t).toBe(CONFIG.chute.duracaoCorridaMs);
    ate(p, () => p.t >= ideal - 20);
    p.chutar(ideal, 0.7);
    ate(p, () => p.fase === 'BOLA_NO_AR');
    fases.push(p.fase);
    ate(p, () => p.fase === 'RESULTADO');
    fases.push(p.fase);
    expect(fases).toEqual(['PREPARANDO', 'MIRA', 'CONTATO', 'CORRIDA', 'BOLA_NO_AR', 'RESULTADO']);
    expect(p.disputa.cobrancas[0]).toHaveLength(1);
  });

  it('sem balanço sai chute mascado', () => {
    const p = new Partida(humanoVsCpu(), 0);
    ate(p, () => p.fase === 'MIRA');
    p.definirMira({ x: 1, y: 1 }, p.t);
    p.definirContato({ cx: 0, cy: 0 }, p.t);
    ate(p, () => p.fase === 'BOLA_NO_AR');
    expect(p.cobranca.chute?.mascado).toBe(true);
    expect(p.cobranca.resolvido?.qualidade).toBe('mascado');
  });

  it('balanço antes do apito é ignorado', () => {
    const p = new Partida(humanoVsCpu(), 0);
    ate(p, () => p.fase === 'MIRA');
    p.definirMira({ x: 1, y: 1 }, p.t);
    p.definirContato({ cx: 0, cy: 0 }, p.t);
    expect(p.chutar(p.cobranca.inicioCorrida! - 50, 0.7)).toBe(false);
  });

  it('goleiro adiantado que defende gera repetição — no máximo uma vez', () => {
    const p = new Partida(versus(), 0);
    let repeticoes = 0;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      ate(p, () => p.fase === 'MIRA');
      // Bola fraca no canto baixo esquerdo do goleiro (x+); ele pula muito cedo pro lado certo.
      p.definirMira({ x: 2.0, y: 0.45 }, p.t);
      p.definirContato({ cx: 0, cy: 0 }, p.t);
      const ideal = p.cobranca.ideal!;
      ate(p, () => p.t >= ideal - 1000);
      p.mergulhar('baixo-esq', p.t); // 1 s antes: fora da janela
      ate(p, () => p.t >= ideal);
      p.chutar(ideal, 0.4);
      ate(p, () => p.fase === 'RESULTADO');
      expect(p.cobranca.desfecho!.resultado).toBe('DEFESA');
      expect(p.cobranca.desfecho!.adiantado).toBe(true);
      if (p.cobranca.repetir) repeticoes++;
      p.avancar(p.t);
    }
    expect(repeticoes).toBe(1);
    // A segunda defesa adiantada valeu: a cobrança foi registrada como DEFESA.
    expect(p.disputa.cobrancas[0]).toEqual(['DEFESA']);
    expect(p.disputa.proximoLado).toBe(1);
  });

  it('goleiro dentro da janela que defende não repete', () => {
    const p = new Partida(versus(), 0);
    ate(p, () => p.fase === 'MIRA');
    p.definirMira({ x: 2.0, y: 0.45 }, p.t);
    p.definirContato({ cx: 0, cy: 0 }, p.t);
    const ideal = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal - 300);
    p.mergulhar('baixo-esq', p.t);
    ate(p, () => p.t >= ideal);
    p.chutar(ideal, 0.4);
    ate(p, () => p.fase === 'RESULTADO');
    expect(p.cobranca.desfecho!.resultado).toBe('DEFESA');
    expect(p.cobranca.repetir).toBe(false);
  });

  it('mergulho atrasado ainda chega até 0,12 s depois do contato', () => {
    const p = new Partida(versus(), 0);
    ate(p, () => p.fase === 'MIRA');
    p.definirMira({ x: 1.0, y: 0.5 }, p.t);
    p.definirContato({ cx: 0, cy: 0 }, p.t);
    const ideal = p.cobranca.ideal!;
    ate(p, () => p.t >= ideal);
    p.chutar(ideal, 0.6);
    p.atualizar(ideal + 10);
    expect(p.fase).toBe('BOLA_NO_AR');
    expect(p.cobranca.desfecho).toBeNull(); // esperando o goleiro
    p.mergulhar('baixo-esq', ideal + 80);
    p.atualizar(ideal + 90);
    expect(p.cobranca.desfecho?.atrasado).toBe(true);
  });

  it('uma disputa inteira contra a CPU termina com vencedor', () => {
    const p = new Partida(humanoVsCpu(11), 0);
    let guarda = 0;
    while (p.fase !== 'FIM' && guarda++ < 60) {
      ate(p, () => p.fase === 'MIRA' || p.fase === 'CORRIDA' || p.fase === 'FIM', 30000);
      if ((p.fase as string) === 'FIM') break;
      if (p.batedor === 0 && p.fase === 'MIRA') {
        p.definirMira({ x: guarda % 2 ? 2.9 : -2.9, y: 0.5 }, p.t);
        p.definirContato({ cx: 0, cy: 0 }, p.t);
        const ideal = p.cobranca.ideal!;
        ate(p, () => p.t >= ideal);
        p.chutar(ideal + 20, 0.72);
      } else if (p.batedor === 1) {
        ate(p, () => p.fase === 'CORRIDA');
        const ideal = p.cobranca.ideal!;
        ate(p, () => p.t >= ideal - 250);
        p.mergulhar(guarda % 3 ? 'baixo-esq' : 'baixo-dir', p.t);
      }
      ate(p, () => p.fase === 'RESULTADO' || p.fase === 'FIM');
      p.avancar(p.t);
    }
    expect(p.fase).toBe('FIM');
    expect(p.disputa.vencedor).not.toBeNull();
  });

  it('treino conta pontos e termina depois de 10 chutes', () => {
    const p = new Partida({ ...humanoVsCpu(), modo: 'treino' }, 0);
    for (let i = 0; i < CONFIG.partida.chutesTreino; i++) {
      ate(p, () => p.fase === 'MIRA');
      p.definirMira({ x: 3.0, y: 1.95 }, p.t);
      p.definirContato({ cx: 0, cy: 0 }, p.t);
      const ideal = p.cobranca.ideal!;
      ate(p, () => p.t >= ideal);
      p.chutar(ideal, 0.7);
      ate(p, () => p.fase === 'RESULTADO');
      p.avancar(p.t);
    }
    expect(p.fase).toBe('FIM');
    expect(p.treino.pontos).toBeGreaterThan(15);
  });

  it('resultado forçado (para testes)', () => {
    const p = new Partida(humanoVsCpu(), 0);
    p.resultadoForcado = 'TRAVE';
    ate(p, () => p.fase === 'MIRA');
    p.definirMira({ x: 0, y: 1 }, p.t);
    p.definirContato({ cx: 0, cy: 0 }, p.t);
    p.chutar(p.cobranca.ideal!, 0.7);
    ate(p, () => p.fase === 'RESULTADO');
    expect(p.cobranca.desfecho!.resultado).toBe('TRAVE');
    expect(p.cobranca.replay).toBe(true);
  });
});
