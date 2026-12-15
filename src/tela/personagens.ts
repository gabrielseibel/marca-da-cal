// Personagens: modelo do Blender com esqueleto, animado por poses procedurais.
// O boneco olha para +z no espaço local; a esquerda dele fica em +x.

import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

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
const ESTILOS_CABELO = ['cabelo_curto', 'cabelo_volume', 'cabelo_raspado'];

export interface Visual {
  camisa: string;
  calcao: string;
  meiao: string;
  goleiro?: boolean;
  pele?: number;
  cabelo?: number;
  estilo?: number;
}

/** Altura dos quadris no modelo do Blender. */
const QUADRIL = 0.92;

interface Repouso {
  osso: THREE.Object3D;
  local: THREE.Quaternion;
  mundo: THREE.Quaternion;
  inv: THREE.Quaternion;
}

/**
 * Jogador do Blender (malha com esqueleto). As poses do jogo são escritas como se cada articulação
 * tivesse os eixos do corpo (x = esquerda, y = cima, z = frente); aqui convertemos para o referencial
 * de repouso de cada osso: q = local · (W⁻¹ · R · W).
 */
export class Boneco {
  /** Posição dos quadris no mundo; girar este grupo gira o corpo inteiro (mergulho). */
  readonly raiz = new THREE.Group();
  readonly maoE = new THREE.Object3D();
  readonly maoD = new THREE.Object3D();
  private ossos = new Map<string, Repouso>();
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private qR = new THREE.Quaternion();
  private qT = new THREE.Quaternion();
  private eR = new THREE.Euler();

  constructor(modelo: GLTF, v: Visual) {
    const cena = cloneSkeleton(modelo.scene);
    cena.position.y = -QUADRIL;
    this.raiz.add(cena);
    const estilo = ESTILOS_CABELO[(v.estilo ?? 0) % ESTILOS_CABELO.length];
    cena.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.frustumCulled = false;
        const trocar = (mat: THREE.Material) => {
          const c = (mat as THREE.MeshStandardMaterial).clone();
          c.envMapIntensity = 0.7;
          this.mats.set(c.name, c);
          return c;
        };
        m.material = Array.isArray(m.material) ? m.material.map(trocar) : trocar(m.material);
        if (o.name.startsWith('cabelo_')) o.visible = o.name === estilo;
      }
    });
    this.raiz.updateMatrixWorld(true);
    const qRaiz = this.raiz.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const nome of ['tronco', 'cabeca', 'ombroE', 'ombroD', 'cotE', 'cotD', 'coxaE', 'coxaD', 'joeE', 'joeD']) {
      const osso = cena.getObjectByName(nome);
      if (!osso) throw new Error(`Osso ${nome} não encontrado no modelo`);
      const mundo = qRaiz.clone().multiply(osso.getWorldQuaternion(new THREE.Quaternion()));
      this.ossos.set(nome, { osso, local: osso.quaternion.clone(), mundo, inv: mundo.clone().invert() });
    }
    // Pontos das mãos (para a bola encaixar no "agarrou")
    for (const [lado, s, mao] of [
      ['E', 1, this.maoE],
      ['D', -1, this.maoD],
    ] as const) {
      const cot = this.ossos.get(`cot${lado}`)!.osso;
      const p = new THREE.Vector3(s * 0.3, 0.82, 0.02);
      cena.localToWorld(p);
      cot.worldToLocal(p);
      mao.position.copy(p);
      cot.add(mao);
    }
    this.setVisual({ ...v, pele: v.pele ?? 1, cabelo: v.cabelo ?? 0 } as Visual);
    this.aplicar(POSE_ZERO);
  }

  setVisual(v: Partial<Visual>) {
    const cor = (nome: string, hex: string) => this.mats.get(nome)?.color.set(hex);
    if (v.camisa) cor('camisa', v.camisa);
    if (v.calcao) cor('calcao', v.calcao);
    if (v.meiao) cor('meiao', v.meiao);
    if (v.pele !== undefined) cor('pele', PELES[v.pele % PELES.length]);
    if (v.cabelo !== undefined) {
      cor('cabelo', CABELOS[v.cabelo % CABELOS.length]);
    }
  }

  private girar(nome: string, x: number, y: number, z: number) {
    const r = this.ossos.get(nome)!;
    this.qR.setFromEuler(this.eR.set(x, y, z));
    // W⁻¹ · R · W, depois aplicado sobre a rotação local de repouso
    this.qT.copy(r.inv).multiply(this.qR).multiply(r.mundo);
    r.osso.quaternion.copy(r.local).multiply(this.qT);
  }

  aplicar(p: Pose) {
    this.girar('tronco', p.inclinaX, p.troncoY, p.troncoZ);
    this.girar('cabeca', p.cabecaX, 0, 0);
    this.girar('ombroE', p.bracoEX, 0, p.bracoEZ - 0.1);
    this.girar('ombroD', p.bracoDX, 0, p.bracoDZ + 0.1);
    this.girar('cotE', -p.cotoveloE, 0, 0);
    this.girar('cotD', -p.cotoveloD, 0, 0);
    this.girar('coxaE', p.pernaEX, 0, p.pernaEZ);
    this.girar('coxaD', p.pernaDX, 0, p.pernaDZ);
    this.girar('joeE', p.joelhoE, 0, 0);
    this.girar('joeD', p.joelhoD, 0, 0);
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
  return { pele: semente % PELES.length, cabelo: (semente * 7 + 3) % CABELOS.length, estilo: semente % 3 };
}

/** Escurece/clareia uma cor (para o uniforme do goleiro). */
export function variarCor(hex: string, fator: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL((hsl.h + 0.5) % 1, Math.min(1, hsl.s * 0.9), Math.max(0.2, Math.min(0.75, hsl.l * fator)));
  return '#' + c.getHexString();
}
