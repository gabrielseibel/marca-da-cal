// Gerador aleatório com semente (mulberry32): a mesma semente repete a mesma partida.

export interface Aleatorio {
  (): number;
  semente: number;
}

export function criarAleatorio(semente = Date.now() >>> 0): Aleatorio {
  let a = semente >>> 0;
  const f = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Aleatorio;
  f.semente = semente;
  return f;
}

export const entre = (r: () => number, min: number, max: number) => min + (max - min) * r();

/** Escolhe uma chave com probabilidade proporcional ao peso. */
export function sortearPeso<K extends string>(r: () => number, pesos: Partial<Record<K, number>>): K {
  const itens = Object.entries(pesos) as [K, number][];
  const total = itens.reduce((s, [, p]) => s + p, 0);
  let x = r() * total;
  for (const [k, p] of itens) {
    x -= p;
    if (x <= 0) return k;
  }
  return itens[itens.length - 1][0];
}

/** Ponto uniforme num disco de raio 1. */
export function noDisco(r: () => number): { x: number; y: number } {
  const ang = r() * Math.PI * 2;
  const rad = Math.sqrt(r());
  return { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad };
}

export function escolher<T>(r: () => number, lista: readonly T[]): T {
  return lista[Math.floor(r() * lista.length) % lista.length];
}
