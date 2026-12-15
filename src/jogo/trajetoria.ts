// Trajetória da bola: balística com gravidade mais uma aceleração lateral constante (a curva).
// Sistema de coordenadas: gol na linha z = 0, marca do pênalti em z = 11, y para cima.

import { CONFIG } from './config';
import type { ChuteResolvido } from './chute';

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export interface Trajetoria {
  p0: V3;
  v0: V3;
  a: V3;
  /** Tempo (s) até cruzar a linha do gol. */
  T: number;
}

export const GRAVIDADE = 9.81;
const ACEL_CURVA = 20; // m/s² com efeito máximo

export function montarTrajetoria(ch: ChuteResolvido): Trajetoria {
  const p0 = { x: 0, y: CONFIG.campo.raioBola, z: CONFIG.campo.distanciaMarca };
  const T = ch.tempoVooMs / 1000;
  const a = { x: ch.curva * ACEL_CURVA, y: -GRAVIDADE, z: 0 };
  const alvo = { x: ch.cruzamento.x, y: ch.cruzamento.y, z: 0 };
  const v0 = {
    x: (alvo.x - p0.x - 0.5 * a.x * T * T) / T,
    y: (alvo.y - p0.y - 0.5 * a.y * T * T) / T,
    z: (alvo.z - p0.z) / T,
  };
  return { p0, v0, a, T };
}

export function posicaoEm(tr: Trajetoria, t: number): V3 {
  return {
    x: tr.p0.x + tr.v0.x * t + 0.5 * tr.a.x * t * t,
    y: tr.p0.y + tr.v0.y * t + 0.5 * tr.a.y * t * t,
    z: tr.p0.z + tr.v0.z * t + 0.5 * tr.a.z * t * t,
  };
}

export function velocidadeEm(tr: Trajetoria, t: number): V3 {
  return { x: tr.v0.x + tr.a.x * t, y: tr.v0.y + tr.a.y * t, z: tr.v0.z + tr.a.z * t };
}

/** Instante em que a bola passa por um plano z (antes da linha do gol z > 0). */
export function tempoNoPlanoZ(tr: Trajetoria, z: number) {
  return (z - tr.p0.z) / tr.v0.z;
}
