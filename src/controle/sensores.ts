// Sensores do celular: detecção do balanço de pulso (DeviceMotion) e permissão no iPhone.

import { CONFIG } from '../jogo/config';

const S = CONFIG.sensor;

export interface Balanco {
  /** Instante do pico (performance.now() do celular). */
  instante: number;
  pico: number;
  /** Força normalizada pela calibração (0 a 1,2). */
  forca: number;
}

/**
 * Detector puro: recebe (t, intensidade) e devolve um balanço quando acha um.
 * Passou do limiar (40% do pico da calibração) → procura o pico nos 250 ms seguintes.
 * Para não atrasar o chute, encerra antes se a intensidade já caiu pela metade depois do pico.
 */
export class DetectorBalanco {
  private estado: 'ocioso' | 'janela' | 'refratario' = 'ocioso';
  private tInicio = 0;
  private tMax = 0;
  private vMax = 0;
  private tFimRefratario = 0;

  constructor(public picoCalibrado: number = S.picoPadrao) {}

  get limiar() {
    return this.picoCalibrado * S.limiarFracao;
  }

  forcaDe(pico: number) {
    return Math.min(S.forcaMax, Math.max(0, (S.forcaDoBalancoCalibrado * pico) / this.picoCalibrado));
  }

  reiniciar() {
    this.estado = 'ocioso';
  }

  alimentar(t: number, intensidade: number): Balanco | null {
    if (this.estado === 'refratario') {
      if (t < this.tFimRefratario) return null;
      this.estado = 'ocioso';
    }
    if (this.estado === 'ocioso') {
      if (intensidade < this.limiar) return null;
      this.estado = 'janela';
      this.tInicio = t;
      this.tMax = t;
      this.vMax = intensidade;
      return null;
    }
    // janela
    if (intensidade > this.vMax) {
      this.vMax = intensidade;
      this.tMax = t;
    }
    const passouPico = intensidade < this.vMax * 0.5 && t - this.tMax >= 30;
    if (t - this.tInicio >= S.janelaPicoMs || passouPico) {
      this.estado = 'refratario';
      this.tFimRefratario = t + S.refratarioMs;
      return { instante: this.tMax, pico: this.vMax, forca: this.forcaDe(this.vMax) };
    }
    return null;
  }
}

/** Filtro passa-alta simples para tirar a gravidade de accelerationIncludingGravity. */
export class PassaAlta {
  private g = { x: 0, y: 0, z: 0 };
  private iniciado = false;
  constructor(private alfa = 0.9) {}
  filtrar(x: number, y: number, z: number) {
    if (!this.iniciado) {
      this.g = { x, y, z };
      this.iniciado = true;
    }
    const a = this.alfa;
    this.g.x = a * this.g.x + (1 - a) * x;
    this.g.y = a * this.g.y + (1 - a) * y;
    this.g.z = a * this.g.z + (1 - a) * z;
    return { x: x - this.g.x, y: y - this.g.y, z: z - this.g.z };
  }
}

/** Intensidade do movimento: aceleração linear + rotação do pulso. */
export function intensidade(ax: number, ay: number, az: number, gx: number, gy: number, gz: number) {
  return Math.hypot(ax, ay, az) + Math.hypot(gx, gy, gz) * S.pesoRotacao;
}

type DME = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export const precisaPermissao = () => typeof DeviceMotionEvent !== 'undefined' && typeof (DeviceMotionEvent as DME).requestPermission === 'function';

/** Precisa ser chamado dentro de um toque (iPhone). */
export async function pedirPermissao(): Promise<boolean> {
  if (typeof DeviceMotionEvent === 'undefined') return false;
  const D = DeviceMotionEvent as DME;
  if (typeof D.requestPermission !== 'function') return true;
  try {
    return (await D.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** Escuta o DeviceMotion e entrega (t, intensidade). Devolve uma função para parar. */
export function ouvirMovimento(cb: (t: number, i: number) => void): () => void {
  const hp = new PassaAlta();
  const h = (ev: DeviceMotionEvent) => {
    const t = performance.now();
    let ax = 0,
      ay = 0,
      az = 0;
    const a = ev.acceleration;
    if (a && a.x !== null && a.y !== null && a.z !== null) {
      ax = a.x;
      ay = a.y;
      az = a.z;
    } else {
      const g = ev.accelerationIncludingGravity;
      if (!g || g.x === null || g.y === null || g.z === null) return;
      ({ x: ax, y: ay, z: az } = hp.filtrar(g.x, g.y, g.z));
    }
    const r = ev.rotationRate;
    cb(t, intensidade(ax, ay, az, r?.alpha ?? 0, r?.beta ?? 0, r?.gamma ?? 0));
  };
  window.addEventListener('devicemotion', h);
  return () => window.removeEventListener('devicemotion', h);
}

/** Confere se o aparelho manda dados de movimento de verdade (PC de mesa costuma não mandar). */
export function temSensor(esperaMs = 1200): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof DeviceMotionEvent === 'undefined') return resolve(false);
    let ok = false;
    const h = (ev: DeviceMotionEvent) => {
      const a = ev.acceleration ?? ev.accelerationIncludingGravity;
      if (a && a.x !== null) ok = true;
    };
    window.addEventListener('devicemotion', h);
    setTimeout(() => {
      window.removeEventListener('devicemotion', h);
      resolve(ok);
    }, esperaMs);
  });
}

export function vibrar(padrao: number | number[]) {
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(padrao);
  } catch {
    /* iPhone não vibra pelo navegador: tudo bem */
  }
}
