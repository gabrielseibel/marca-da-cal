import { describe, expect, it } from 'vitest';
import { criarAleatorio } from '../../src/jogo/aleatorio';
import { classificarEfeito, resolverChute, resolverDefesa, fatorTempoGoleiro, distanciaMoldura } from '../../src/jogo/chute';
import { montarTrajetoria, posicaoEm } from '../../src/jogo/trajetoria';

// "Ângulo" superior direito (visto pelo batedor) = lado esquerdo do goleiro.
const ANGULO = { x: 3.2, y: 2.05 };
const CENTRO = { cx: 0, cy: 0 };
const SEMENTES = Array.from({ length: 40 }, (_, i) => i + 1);

describe('resolução do chute', () => {
  it('ângulo, tempo perfeito, força 0,7, goleiro no lado errado = GOL', () => {
    for (const s of SEMENTES) {
      const ch = resolverChute({ alvo: ANGULO, contato: CENTRO, forca: 0.7, dtMs: 0 }, criarAleatorio(s));
      const d = resolverDefesa(ch, { zona: 'alto-dir', dtMs: -200 });
      expect(d.resultado, `semente ${s}`).toBe('GOL');
    }
  });

  it('mesmo alvo, força 0,4, goleiro no lado certo no tempo ideal = DEFESA', () => {
    for (const s of SEMENTES) {
      const ch = resolverChute({ alvo: ANGULO, contato: CENTRO, forca: 0.4, dtMs: 0 }, criarAleatorio(s));
      const d = resolverDefesa(ch, { zona: 'alto-esq', dtMs: -200 });
      expect(d.resultado, `semente ${s}`).toBe('DEFESA');
    }
  });

  it('força 1,1 batendo embaixo da bola = isolou (FORA por cima)', () => {
    for (const s of SEMENTES) {
      const ch = resolverChute({ alvo: ANGULO, contato: { cx: 0, cy: -0.8 }, forca: 1.1, dtMs: 0 }, criarAleatorio(s));
      const d = resolverDefesa(ch, { zona: 'meio', dtMs: -100 });
      expect(d.resultado, `semente ${s}`).toBe('FORA');
      expect(ch.cruzamento.y).toBeGreaterThan(2.44);
    }
  });

  it('tempo ruim espalha mais a bola que tempo perfeito', () => {
    const bom = resolverChute({ alvo: { x: 0, y: 1 }, contato: CENTRO, forca: 0.7, dtMs: 0 }, criarAleatorio(3));
    const ruim = resolverChute({ alvo: { x: 0, y: 1 }, contato: CENTRO, forca: 0.7, dtMs: 290 }, criarAleatorio(3));
    expect(ruim.desvioM).toBeGreaterThan(bom.desvioM * 5);
  });

  it('força baixa deixa a bola mais lenta', () => {
    const fraco = resolverChute({ alvo: { x: 2, y: 1 }, contato: CENTRO, forca: 0.35, dtMs: 0 }, criarAleatorio(1));
    const forte = resolverChute({ alvo: { x: 2, y: 1 }, contato: CENTRO, forca: 0.85, dtMs: 0 }, criarAleatorio(1));
    expect(fraco.velKmh).toBeLessThan(forte.velKmh - 20);
    expect(forte.velKmh).toBeLessThanOrEqual(115 * 1.06);
  });

  it('classifica o efeito pelo ponto tocado', () => {
    expect(classificarEfeito({ cx: 0, cy: 0 }, 0.7)).toBe('reto');
    expect(classificarEfeito({ cx: 0.8, cy: 0.1 }, 0.7)).toBe('curva');
    expect(classificarEfeito({ cx: 0, cy: 0.8 }, 0.7)).toBe('rasteira');
    expect(classificarEfeito({ cx: 0, cy: -0.8 }, 0.7)).toBe('alta');
    expect(classificarEfeito({ cx: 0, cy: -0.8 }, 0.35)).toBe('cavadinha');
  });

  it('curva leva a bola para o lado oposto ao toque', () => {
    const ch = resolverChute({ alvo: { x: 0, y: 1 }, contato: { cx: 0.9, cy: 0 }, forca: 0.7, dtMs: 0 }, criarAleatorio(9));
    expect(ch.curva).toBeLessThan(0);
    expect(ch.cruzamento.x).toBeLessThan(0);
  });

  it('chute mascado sai fraco e rasteiro', () => {
    const ch = resolverChute({ alvo: { x: 2, y: 1.5 }, contato: CENTRO, forca: 0, dtMs: 400, mascado: true }, criarAleatorio(2));
    expect(ch.velKmh).toBeLessThan(60);
    expect(ch.qualidade).toBe('mascado');
  });

  it('a trajetória sai da marca e cruza a linha do gol no ponto resolvido', () => {
    const ch = resolverChute({ alvo: { x: -2.5, y: 1.2 }, contato: { cx: -0.7, cy: 0 }, forca: 0.7, dtMs: 30 }, criarAleatorio(5));
    const tr = montarTrajetoria(ch);
    const p0 = posicaoEm(tr, 0);
    const p1 = posicaoEm(tr, tr.T);
    expect(p0.z).toBeCloseTo(11);
    expect(p1.z).toBeCloseTo(0);
    expect(p1.x).toBeCloseTo(ch.cruzamento.x);
    expect(p1.y).toBeCloseTo(ch.cruzamento.y);
  });
});

describe('defesa', () => {
  const chuteEm = (x: number, y: number, vel = 90) =>
    ({ alvo: { x, y }, cruzamento: { x, y }, velKmh: vel, efeito: 'reto', curva: 0, forcaEfetiva: 0.6, tempoVooMs: 400, desvioM: 0, mascado: false, qualidade: 'perfeito', dtMs: 0 }) as const;

  it('janela do goleiro: adiantado, ideal, atrasado e parado', () => {
    expect(fatorTempoGoleiro(-800).adiantado).toBe(true);
    expect(fatorTempoGoleiro(-300)).toMatchObject({ fator: 1, adiantado: false });
    expect(fatorTempoGoleiro(80)).toMatchObject({ fator: 0.6, atrasado: true });
    expect(fatorTempoGoleiro(200).parado).toBe(true);
  });

  it('mergulho atrasado (60% do alcance) não chega numa bola que o ideal pegaria', () => {
    const ch = chuteEm(-3.1, 0.4);
    expect(resolverDefesa({ ...ch }, { zona: 'baixo-dir', dtMs: -100 }).resultado).toBe('DEFESA');
    expect(resolverDefesa({ ...ch }, { zona: 'baixo-dir', dtMs: 100 }).resultado).toBe('GOL');
  });

  it('bola forte reduz o alcance efetivo', () => {
    const lento = resolverDefesa({ ...chuteEm(-3.3, 0.5, 72) }, { zona: 'baixo-dir', dtMs: -100 });
    const rapido = resolverDefesa({ ...chuteEm(-3.3, 0.5, 112) }, { zona: 'baixo-dir', dtMs: -100 });
    expect(lento.resultado).toBe('DEFESA');
    expect(rapido.resultado).toBe('GOL');
  });

  it('goleiro parado pega bola no meio', () => {
    const d = resolverDefesa({ ...chuteEm(0.2, 0.9) }, { zona: null, dtMs: null });
    expect(d.resultado).toBe('DEFESA');
    expect(d.tipoDefesa).toBe('agarrou');
  });

  it('trave: bate e sai por fora, bate e entra por dentro', () => {
    expect(distanciaMoldura({ x: 3.72, y: 1 }).qual).toBe('poste-esq');
    expect(resolverDefesa({ ...chuteEm(3.75, 1.0) }, { zona: 'baixo-dir', dtMs: -100 }).resultado).toBe('TRAVE');
    expect(resolverDefesa({ ...chuteEm(3.6, 1.0) }, { zona: 'baixo-dir', dtMs: -100 }).resultado).toBe('TRAVE_E_ENTRA');
    expect(resolverDefesa({ ...chuteEm(0, 2.5) }, { zona: 'baixo-dir', dtMs: -100 }).moldura).toBe('travessao');
  });

  it('bola longe da moldura e fora do gol = FORA', () => {
    expect(resolverDefesa({ ...chuteEm(4.5, 1) }, { zona: 'meio', dtMs: 0 }).resultado).toBe('FORA');
  });
});
