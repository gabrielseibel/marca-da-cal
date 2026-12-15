// Movimento do celular além do balanço: mergulho do goleiro (jogar o celular para o lado)
// e mira por apontar (o celular vira um "controle de TV" e o cursor aparece na tela do PC).
// As classes aqui são puras; o DOM fica em sensores.ts / main.ts.

import { CONFIG } from '../jogo/config';
import type { Zona } from '../jogo/tipos';

const S = CONFIG.sensor;

export interface V3 {
  x: number;
  y: number;
  z: number;
}

/** Velocidade angular do DeviceMotion em graus/s: alpha em torno de z, beta de x, gamma de y. */
export interface Giro {
  alpha: number;
  beta: number;
  gamma: number;
}

/** Gira um vetor (x, y) do aparelho para as coordenadas da tela, conforme a orientação da tela. */
export function paraTela(x: number, y: number, anguloGraus: number) {
  const a = (anguloGraus * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

/** Direção do empurrão (x para a direita, y para cima) → zona de defesa. Esquerda na tela = esquerda do goleiro. */
export function zonaDoVetor(h: number, v: number): Zona {
  const ang = (Math.atan2(v, h) * 180) / Math.PI;
  if (ang < -35 && ang > -145) return 'meio'; // empurrou para baixo: fica firme
  if (ang >= 70 && ang <= 110) return 'meio-alto';
  if (ang > 28 && ang < 70) return 'alto-dir';
  if (ang > 110 && ang < 152) return 'alto-esq';
  return h > 0 ? 'baixo-dir' : 'baixo-esq';
}

export interface Mergulho {
  /** Instante em que o movimento começou (é o que vale para o tempo do pulo). */
  instante: number;
  zona: Zona;
}

/**
 * Detecta o "pulo" do goleiro: quando a aceleração no plano da tela passa do limiar, faz a média
 * do empurrão nos primeiros ~90 ms (o começo do movimento aponta para onde a pessoa jogou o celular;
 * o fim é a freada, que aponta ao contrário). Girar o celular como volante soma para o mesmo lado.
 */
export class DetectorMergulho {
  private estado: 'ocioso' | 'coletando' | 'feito' = 'ocioso';
  private t0 = 0;
  private soma = { x: 0, y: 0, giro: 0, n: 0 };

  constructor(
    public limiar: number = S.limiarMergulho,
    private janela: number = S.janelaDirecaoMs,
  ) {}

  reiniciar() {
    this.estado = 'ocioso';
  }

  /** x, y = aceleração linear já nas coordenadas da tela (m/s²); giroZ = alpha (graus/s). */
  alimentar(t: number, x: number, y: number, giroZ: number): Mergulho | null {
    if (this.estado === 'feito') return null;
    const forca = Math.hypot(x, y) + Math.abs(giroZ) * S.pesoGiroMergulho * 0.5;
    if (this.estado === 'ocioso') {
      if (forca < this.limiar) return null;
      this.estado = 'coletando';
      this.t0 = t;
      this.soma = { x: 0, y: 0, giro: 0, n: 0 };
    }
    this.soma.x += x;
    this.soma.y += y;
    this.soma.giro += giroZ;
    this.soma.n++;
    if (t - this.t0 < this.janela) return null;
    this.estado = 'feito';
    const n = this.soma.n;
    // Volante: girar no sentido anti-horário (alpha > 0) inclina o topo para a esquerda.
    const h = this.soma.x / n - (this.soma.giro / n) * S.pesoGiroMergulho;
    const v = this.soma.y / n;
    return { instante: this.t0, zona: zonaDoVetor(h, v) };
  }
}

/**
 * Cursor por apontar, como um controle remoto: integra a velocidade angular.
 * Giro em torno do eixo vertical do mundo (velocidade angular projetada na gravidade) move na horizontal;
 * inclinar para cima/baixo (beta) move na vertical. Funciona com o celular em pé ou deitado na mão.
 */
export class Apontador {
  /** Posição normalizada: x e y de -1 a 1. */
  x = 0;
  y = 0;

  constructor(
    private grausX: number,
    private grausY: number,
    public raio: 'retangulo' | 'circulo' = 'retangulo',
  ) {}

  centralizar(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  /** dt em segundos; cima = vetor "para cima" (unitário) no referencial do aparelho. */
  atualizar(dt: number, g: Giro, cima: V3) {
    const yaw = g.beta * cima.x + g.gamma * cima.y + g.alpha * cima.z;
    const pitch = g.beta;
    this.x -= ((yaw * dt) / this.grausX) * 2;
    this.y += ((pitch * dt) / this.grausY) * 2;
    if (this.raio === 'circulo') {
      const d = Math.hypot(this.x, this.y);
      if (d > 1) {
        this.x /= d;
        this.y /= d;
      }
    } else {
      this.x = Math.max(-1, Math.min(1, this.x));
      this.y = Math.max(-1, Math.min(1, this.y));
    }
  }
}

/** Cursor normalizado → ponto no gol (metros), com folga das traves. */
export function apontadorParaGol(x: number, y: number) {
  const meia = CONFIG.campo.larguraGol / 2 - 0.12;
  const alt = CONFIG.campo.alturaGol;
  return { x: x * meia, y: 0.12 + ((y + 1) / 2) * (alt - 0.24) };
}

/** Filtro passa-baixa do vetor da gravidade (para saber onde é "cima" no aparelho). */
export class Gravidade {
  private g: V3 | null = null;
  constructor(private alfa = 0.85) {}
  filtrar(x: number, y: number, z: number): V3 {
    if (!this.g) this.g = { x, y, z };
    const a = this.alfa;
    this.g = { x: a * this.g.x + (1 - a) * x, y: a * this.g.y + (1 - a) * y, z: a * this.g.z + (1 - a) * z };
    return this.g;
  }
  get unitario(): V3 {
    const g = this.g ?? { x: 0, y: 1, z: 0 };
    const m = Math.hypot(g.x, g.y, g.z) || 1;
    return { x: g.x / m, y: g.y / m, z: g.z / m };
  }
}
