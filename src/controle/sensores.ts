// Sensores do celular: detecção do balanço de pulso (DeviceMotion) e permissão no iPhone.

import { CONFIG } from '../jogo/config';

const S = CONFIG.sensor;

export interface Balanco {
  /** Instante do pico (performance.now() do celular). */
  instante: number;
  pico: number;
  /** Força normalizada pela calibração (0 a 1,2). */
  forca: number;
  /** Giro do pulso durante o balanço, em graus (+ = para a esquerda). */
  torcao: number;
  /** Componente vertical média do balanço (m/s², + = de baixo para cima). */
  subida: number;
}

/** Dados extras de cada amostra para medir o efeito do balanço. */
export interface ExtraBalanco {
  /** Velocidade de giro em torno do eixo comprido do celular (graus/s, já com o sinal calibrado). */
  giro: number;
  /** Aceleração vertical na tela (m/s²). */
  vertical: number;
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
  /** Últimas amostras (para integrar o giro desde um pouco antes do limiar). */
  private hist: { t: number; giro: number; vertical: number }[] = [];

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

  alimentar(t: number, intensidade: number, extra?: ExtraBalanco): Balanco | null {
    this.hist.push({ t, giro: extra?.giro ?? 0, vertical: extra?.vertical ?? 0 });
    while (this.hist.length && this.hist[0].t < t - 600) this.hist.shift();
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
      // Giro e direção vertical do começo do movimento até agora
      let torcao = 0;
      let vSoma = 0;
      let n = 0;
      const desde = this.tInicio - 120;
      for (let i = 1; i < this.hist.length; i++) {
        const h = this.hist[i];
        if (h.t < desde) continue;
        torcao += h.giro * ((h.t - this.hist[i - 1].t) / 1000);
        if (h.t <= this.tMax) {
          vSoma += h.vertical;
          n++;
        }
      }
      return { instante: this.tMax, pico: this.vMax, forca: this.forcaDe(this.vMax), torcao, subida: n ? vSoma / n : 0 };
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

export interface AmostraMovimento {
  t: number;
  /** Intensidade para o detector de balanço. */
  intensidade: number;
  /** Aceleração sem a gravidade, no referencial do aparelho (m/s²). */
  lin: { x: number; y: number; z: number };
  /** Aceleração com a gravidade (para saber onde é "cima"), se o aparelho mandar. */
  comGravidade: { x: number; y: number; z: number } | null;
  /** Velocidade angular em graus/s. */
  giro: { alpha: number; beta: number; gamma: number };
}

/**
 * Sinal da aceleração. A especificação diz que parado e deitado o z vale +9,8; o Safari do iPhone
 * costuma mandar o contrário. Começa pelo palpite do aparelho e a calibração do goleiro confirma.
 */
export const ajusteSinal = { inverter: /iPhone|iPad|iPod/.test(navigator.userAgent), giro: 1 };

/** Escuta o DeviceMotion e entrega amostras completas. Devolve uma função para parar. */
export function ouvirMovimento(cb: (a: AmostraMovimento) => void): () => void {
  const hp = new PassaAlta();
  const h = (ev: DeviceMotionEvent) => {
    const t = performance.now();
    const k = ajusteSinal.inverter ? -1 : 1;
    let lin: { x: number; y: number; z: number };
    const a = ev.acceleration;
    const g = ev.accelerationIncludingGravity;
    const temG = !!g && g.x !== null && g.y !== null && g.z !== null;
    if (a && a.x !== null && a.y !== null && a.z !== null) lin = { x: a.x * k, y: a.y * k, z: a.z * k };
    else if (temG) {
      const f = hp.filtrar(g!.x!, g!.y!, g!.z!);
      lin = { x: f.x * k, y: f.y * k, z: f.z * k };
    } else return;
    const r = ev.rotationRate;
    const giro = { alpha: r?.alpha ?? 0, beta: r?.beta ?? 0, gamma: r?.gamma ?? 0 };
    cb({
      t,
      intensidade: intensidade(lin.x, lin.y, lin.z, giro.alpha, giro.beta, giro.gamma),
      lin,
      comGravidade: temG ? { x: g!.x! * k, y: g!.y! * k, z: g!.z! * k } : null,
      giro,
    });
  };
  window.addEventListener('devicemotion', h);
  return () => window.removeEventListener('devicemotion', h);
}

/** Ângulo da tela (0 em pé; 90/270 deitada). */
export function anguloTela(): number {
  const o = screen.orientation?.angle;
  if (typeof o === 'number') return o;
  const w = (window as unknown as { orientation?: number }).orientation;
  return typeof w === 'number' ? w : 0;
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
