// Gestos na tela do celular: deslize do goleiro e chute por toque (sem sensor). Lógica pura.

import type { Zona } from '../jogo/tipos';

export const DIST_MIN_DESLIZE = 40; // px

/**
 * Converte um deslize em zona de defesa. dx > 0 = para a direita, dy > 0 = para baixo (coordenadas de tela).
 * Esquerda/direita na tela = esquerda/direita do goleiro (a câmera do PC fica atrás dele).
 */
export function zonaDoDeslize(dx: number, dy: number): Zona {
  const dist = Math.hypot(dx, dy);
  if (dist < DIST_MIN_DESLIZE) return 'meio';
  const ang = (Math.atan2(-dy, dx) * 180) / Math.PI; // 0 = direita, 90 = cima
  if (ang < -30 && ang > -150) return 'meio'; // para baixo: fica firme no meio
  if (ang >= 70 && ang <= 110) return 'meio-alto';
  if (ang > 25 && ang < 70) return 'alto-dir';
  if (ang > 110 && ang < 155) return 'alto-esq';
  return dx > 0 ? 'baixo-dir' : 'baixo-esq';
}

export const SETA_ZONA: Record<Zona, string> = {
  'baixo-esq': '←',
  'alto-esq': '↖',
  meio: '•',
  'meio-alto': '↑',
  'alto-dir': '↗',
  'baixo-dir': '→',
};

export const NOME_ZONA: Record<Zona, string> = {
  'baixo-esq': 'Mergulho baixo à esquerda',
  'alto-esq': 'Mergulho alto à esquerda',
  meio: 'Firme no meio',
  'meio-alto': 'Pulo no meio',
  'alto-dir': 'Mergulho alto à direita',
  'baixo-dir': 'Mergulho baixo à direita',
};

/** Chute por toque: velocidade do deslize para cima (px/ms) → força (0 a 1,2). */
export function forcaDoDeslize(dyParaCima: number, dtMs: number): number {
  if (dyParaCima < DIST_MIN_DESLIZE || dtMs <= 0) return 0;
  const v = dyParaCima / dtMs;
  return Math.min(1.2, Math.max(0.15, 0.2 + (v - 0.5) * 0.37));
}
