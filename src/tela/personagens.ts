// Personagens feitos de primitivas, com articulações para animação procedural.
// O boneco olha para +z no espaço local; a esquerda dele fica em +x.

import * as THREE from 'three';
import { toon } from './cena';

export interface Pose {
  inclinaX: number; // tronco para frente (+) / trás
  troncoZ: number; // tronco de lado
  troncoY: number; // giro do tronco
  cabecaX: number;
  bracoEX: number;
  bracoEZ: number;
  bracoDX: number;
  bracoDZ: number;
  cotoveloE: number;
  cotoveloD: number;
  pernaEX: number;
  pernaDX: number;
  pernaEZ: number;
  pernaDZ: number;
  joelhoE: number;
  joelhoD: number;
}

export const POSE_ZERO: Pose = {
  inclinaX: 0,
  troncoZ: 0,
  troncoY: 0,
  cabecaX: 0,
  bracoEX: 0,
  bracoEZ: 0.15,
  bracoDX: 0,
  bracoDZ: -0.15,
  cotoveloE: 0.2,
  cotoveloD: 0.2,
  pernaEX: 0,
  pernaDX: 0,
  pernaEZ: 0.03,
  pernaDZ: -0.03,
  joelhoE: 0.05,
  joelhoD: 0.05,
};

export function misturar(a: Pose, b: Pose, t: number): Pose {
  const o = { ...a };
  for (const k of Object.keys(a) as (keyof Pose)[]) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}

const PELES = ['#f1c7a3', '#c98e62', '#8d5a3b', '#e0ac82', '#5e3a24'];
const CABELOS = ['#2b1d14', '#111111', '#6b4423', '#d8b25a', '#3a2a20'];

export interface Visual {
  camisa: string;
  calcao: string;
  meiao: string;
  goleiro?: boolean;
  pele?: number;
  cabelo?: number;
}

export class Boneco {
  /** Posição dos quadris no mundo; girar este grupo gira o corpo inteiro (mergulho). */
  readonly raiz = new THREE.Group();
  private tronco = new THREE.Group();
  private cabeca = new THREE.Group();
  private ombroE = new THREE.Group();
  private ombroD = new THREE.Group();
  private cotE = new THREE.Group();
  private cotD = new THREE.Group();
  private coxaE = new THREE.Group();
  private coxaD = new THREE.Group();
  private joeE = new THREE.Group();
  private joeD = new THREE.Group();
  readonly maoE = new THREE.Object3D();
  readonly maoD = new THREE.Object3D();
  private mats: Record<'camisa' | 'calcao' | 'meiao' | 'pele' | 'cabelo' | 'chuteira' | 'luva', THREE.MeshToonMaterial>;

  constructor(v: Visual) {
    this.mats = {
      camisa: toon(v.camisa),
      calcao: toon(v.calcao),
      meiao: toon(v.meiao),
      pele: toon(PELES[v.pele ?? 0]),
      cabelo: toon(CABELOS[v.cabelo ?? 0]),
      chuteira: toon('#1d1d1f'),
      luva: toon(v.goleiro ? '#f4f4f4' : PELES[v.pele ?? 0]),
    };
    const m = this.mats;
    const malha = (geo: THREE.BufferGeometry, mat: THREE.Material, pai: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.castShadow = true;
      pai.add(o);
      return o;
    };
    this.raiz.add(this.tronco);
    // Tronco e quadril
    malha(new THREE.CapsuleGeometry(0.21, 0.12, 3, 8), m.calcao, this.tronco, 0, 0.02, 0).scale.set(1.05, 1, 0.8);
    malha(new THREE.CapsuleGeometry(0.22, 0.3, 3, 8), m.camisa, this.tronco, 0, 0.34, 0).scale.set(1.1, 1, 0.78);
    // número nas costas (faixa clara)
    malha(new THREE.BoxGeometry(0.16, 0.18, 0.02), toon('#ffffff'), this.tronco, 0, 0.38, -0.175);
    // Cabeça
    this.cabeca.position.set(0, 0.66, 0);
    this.tronco.add(this.cabeca);
    malha(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6), m.pele, this.cabeca, 0, 0.02, 0);
    malha(new THREE.IcosahedronGeometry(0.17, 1), m.pele, this.cabeca, 0, 0.18, 0.01);
    malha(new THREE.SphereGeometry(0.175, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m.cabelo, this.cabeca, 0, 0.2, -0.01);
    const olho = new THREE.SphereGeometry(0.025, 6, 4);
    const preto = toon('#141414');
    malha(olho, preto, this.cabeca, 0.06, 0.2, 0.155);
    malha(olho, preto, this.cabeca, -0.06, 0.2, 0.155);
    // Braços (ombro → cotovelo → mão)
    const braco = (ombro: THREE.Group, cot: THREE.Group, mao: THREE.Object3D, s: number) => {
      ombro.position.set(s * 0.27, 0.52, 0);
      this.tronco.add(ombro);
      malha(new THREE.CapsuleGeometry(0.065, 0.2, 2, 6), v.goleiro ? m.camisa : m.camisa, ombro, 0, -0.14, 0);
      cot.position.set(0, -0.3, 0);
      ombro.add(cot);
      malha(new THREE.CapsuleGeometry(0.055, 0.18, 2, 6), v.goleiro ? m.camisa : m.pele, cot, 0, -0.12, 0);
      malha(new THREE.IcosahedronGeometry(v.goleiro ? 0.085 : 0.06, 0), m.luva, cot, 0, -0.27, 0);
      mao.position.set(0, -0.28, 0);
      cot.add(mao);
    };
    braco(this.ombroE, this.cotE, this.maoE, 1);
    braco(this.ombroD, this.cotD, this.maoD, -1);
    // Pernas (quadril → joelho → pé)
    const perna = (coxa: THREE.Group, joe: THREE.Group, s: number) => {
      coxa.position.set(s * 0.11, -0.04, 0);
      this.raiz.add(coxa);
      malha(new THREE.CapsuleGeometry(0.085, 0.24, 2, 6), m.calcao, coxa, 0, -0.17, 0).scale.set(1, 0.55, 1);
      malha(new THREE.CapsuleGeometry(0.075, 0.22, 2, 6), m.pele, coxa, 0, -0.3, 0);
      joe.position.set(0, -0.44, 0);
      coxa.add(joe);
      malha(new THREE.CapsuleGeometry(0.07, 0.26, 2, 6), m.meiao, joe, 0, -0.2, 0);
      malha(new THREE.BoxGeometry(0.11, 0.08, 0.24), m.chuteira, joe, 0, -0.44, 0.05);
    };
    perna(this.coxaE, this.joeE, 1);
    perna(this.coxaD, this.joeD, -1);
    this.raiz.position.y = 0.92;
    this.aplicar(POSE_ZERO);
  }

  setVisual(v: Partial<Visual>) {
    if (v.camisa) this.mats.camisa.color.set(v.camisa);
    if (v.calcao) this.mats.calcao.color.set(v.calcao);
    if (v.meiao) this.mats.meiao.color.set(v.meiao);
  }

  aplicar(p: Pose) {
    this.tronco.rotation.set(p.inclinaX, p.troncoY, p.troncoZ);
    this.cabeca.rotation.x = p.cabecaX;
    this.ombroE.rotation.set(p.bracoEX, 0, p.bracoEZ);
    this.ombroD.rotation.set(p.bracoDX, 0, p.bracoDZ);
    this.cotE.rotation.x = -p.cotoveloE;
    this.cotD.rotation.x = -p.cotoveloD;
    this.coxaE.rotation.set(p.pernaEX, 0, p.pernaEZ);
    this.coxaD.rotation.set(p.pernaDX, 0, p.pernaDZ);
    this.joeE.rotation.x = p.joelhoE;
    this.joeD.rotation.x = p.joelhoD;
  }

  /** Posição de uma mão no mundo. */
  mao(lado: 'E' | 'D', alvo = new THREE.Vector3()) {
    return (lado === 'E' ? this.maoE : this.maoD).getWorldPosition(alvo);
  }
}

// ------------------------------------------------------------------ poses prontas

const S = Math.sin;

export function poseParado(t: number): Pose {
  const r = S(t * 2.2) * 0.03;
  return { ...POSE_ZERO, inclinaX: 0.04 + r, bracoEZ: 0.18 + r, bracoDZ: -0.18 - r };
}

/** Ciclo de corrida: fase em radianos, intensidade 0–1. */
export function poseCorrida(fase: number, k: number): Pose {
  const a = S(fase) * 0.85 * k;
  return {
    ...POSE_ZERO,
    inclinaX: 0.22 * k,
    troncoY: S(fase) * 0.12 * k,
    pernaEX: -a,
    pernaDX: a,
    joelhoE: 0.3 + Math.max(0, S(fase + 1.4)) * 1.3 * k,
    joelhoD: 0.3 + Math.max(0, S(fase + Math.PI + 1.4)) * 1.3 * k,
    bracoEX: a * 0.9,
    bracoDX: -a * 0.9,
    bracoEZ: 0.15,
    bracoDZ: -0.15,
    cotoveloE: 1.3,
    cotoveloD: 1.3,
  };
}

/** Chute de perna direita. s: 0 = começo da preparação, 0,5 = contato, 1 = fim do movimento. */
export function poseChute(s: number): Pose {
  const prep = { ...POSE_ZERO, inclinaX: 0.15, pernaDX: 1.0, joelhoD: 1.6, pernaEX: -0.25, joelhoE: 0.45, bracoEZ: 0.9, bracoDZ: -0.5, bracoEX: -0.3, troncoY: 0.35 };
  const contato = { ...POSE_ZERO, inclinaX: -0.05, pernaDX: -0.7, joelhoD: 0.15, pernaEX: -0.15, joelhoE: 0.35, bracoEZ: 1.2, bracoDZ: -0.7, bracoDX: 0.4, troncoY: -0.1 };
  const fim = { ...POSE_ZERO, inclinaX: -0.18, pernaDX: -1.45, joelhoD: 0.3, pernaEX: 0.1, joelhoE: 0.2, bracoEZ: 1.0, bracoDZ: -0.9, bracoDX: 0.6, troncoY: -0.3, cabecaX: 0.1 };
  if (s < 0.5) return misturar(prep, contato, Math.pow(s / 0.5, 2));
  return misturar(contato, fim, Math.min(1, (s - 0.5) / 0.5));
}

export function poseGoleiroPronto(t: number): Pose {
  const b = S(t * 5) * 0.05;
  return {
    ...POSE_ZERO,
    inclinaX: 0.35,
    pernaEX: -0.55,
    pernaDX: -0.55,
    pernaEZ: 0.18,
    pernaDZ: -0.18,
    joelhoE: 1.0 + b,
    joelhoD: 1.0 - b,
    bracoEZ: 0.95,
    bracoDZ: -0.95,
    bracoEX: -0.45,
    bracoDX: -0.45,
    cotoveloE: 0.6,
    cotoveloD: 0.6,
    cabecaX: -0.25,
  };
}

/** Corpo esticado no mergulho: braços acima da cabeça. */
export function poseMergulho(alto: boolean): Pose {
  return {
    ...POSE_ZERO,
    inclinaX: 0.05,
    bracoEZ: 2.85,
    bracoDZ: -2.85,
    bracoEX: alto ? -0.2 : -0.35,
    bracoDX: alto ? -0.2 : -0.35,
    cotoveloE: 0.1,
    cotoveloD: 0.1,
    pernaEX: 0.2,
    pernaDX: -0.15,
    joelhoE: 0.5,
    joelhoD: 0.2,
    pernaEZ: 0.3,
    pernaDZ: -0.1,
  };
}

export function posePuloMeio(): Pose {
  return { ...POSE_ZERO, bracoEZ: 2.7, bracoDZ: -2.7, bracoEX: -0.3, bracoDX: -0.3, cotoveloE: 0.15, cotoveloD: 0.15, joelhoE: 0.6, joelhoD: 0.6, pernaEX: -0.2, pernaDX: -0.2 };
}

export function poseFirmeMeio(): Pose {
  return { ...poseGoleiroPronto(0), bracoEX: -1.1, bracoDX: -1.1, bracoEZ: 0.35, bracoDZ: -0.35, joelhoE: 1.2, joelhoD: 1.2, inclinaX: 0.45 };
}

export function poseComemora(t: number): Pose {
  const b = S(t * 9);
  return {
    ...POSE_ZERO,
    inclinaX: -0.15,
    bracoEZ: 2.6 + b * 0.25,
    bracoDZ: -2.6 - b * 0.25,
    cotoveloE: 0.3 + Math.max(0, b) * 0.6,
    cotoveloD: 0.3 + Math.max(0, -b) * 0.6,
    joelhoE: 0.2 + Math.max(0, b) * 0.5,
    joelhoD: 0.2 + Math.max(0, -b) * 0.5,
    pernaEX: -Math.max(0, b) * 0.4,
    pernaDX: -Math.max(0, -b) * 0.4,
    cabecaX: -0.25,
  };
}

export function poseLamenta(t: number): Pose {
  const r = S(t * 1.3) * 0.05;
  return {
    ...POSE_ZERO,
    inclinaX: 0.25 + r,
    cabecaX: 0.5,
    bracoEZ: 2.3,
    bracoDZ: -2.3,
    bracoEX: -0.9,
    bracoDX: -0.9,
    cotoveloE: 2.2,
    cotoveloD: 2.2,
    joelhoE: 0.15,
    joelhoD: 0.15,
  };
}

/** Tom de pele e cabelo variados, sorteados por lado (fixos na partida). */
export function visualAleatorio(semente: number) {
  return { pele: semente % PELES.length, cabelo: (semente * 7 + 3) % CABELOS.length };
}

/** Escurece/clareia uma cor (para o uniforme do goleiro). */
export function variarCor(hex: string, fator: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL((hsl.h + 0.5) % 1, Math.min(1, hsl.s * 0.9), Math.max(0.2, Math.min(0.75, hsl.l * fator)));
  return '#' + c.getHexString();
}
