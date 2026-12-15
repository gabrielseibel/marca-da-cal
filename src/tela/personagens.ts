// Personagens: corpo próprio no esqueleto do Mixamo, animado pelos clipes do Mixamo (e poses procedurais por cima).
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

/** Uma camada de animação: clipe, tempo (s) e peso. */
export interface Camada {
  clipe: string;
  t: number;
  peso: number;
}

/** Nomes dos ossos do Mixamo (o carregador do three tira o ":" de "mixamorig:Hips"). */
const O = (n: string) => 'mixamorig' + n;

interface Repouso {
  osso: THREE.Object3D;
  local: THREE.Quaternion;
  mundo: THREE.Quaternion;
  inv: THREE.Quaternion;
}

/**
 * Atleta do Blender (malha com o esqueleto do Mixamo) animado pelos clipes do Mixamo.
 * O tempo de cada clipe é dado pelo jogo (não corre sozinho): assim o replay desenha o mesmo lance.
 * O espaço do clipe: o atleta olha para +z e a esquerda dele é +x. `raiz` posiciona/gira esse espaço no mundo.
 */
export class Atleta {
  readonly raiz = new THREE.Group();
  private modelo: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private acoes = new Map<string, THREE.AnimationAction>();
  readonly clipes = new Map<string, THREE.AnimationClip>();
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private ossos = new Map<string, Repouso>();
  /** Todos os ossos com a transformação de repouso (pose T), para montar clipes de pose. */
  private repouso: { osso: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[] = [];
  /** Matriz que leva deslocamentos do espaço do clipe para o espaço local do quadril (cm do Mixamo). */
  private paraLocalQuadril = new THREE.Matrix3();
  private qR = new THREE.Quaternion();
  private qT = new THREE.Quaternion();
  private eR = new THREE.Euler();

  constructor(gltf: GLTF, v: Visual) {
    this.modelo = cloneSkeleton(gltf.scene);
    this.raiz.add(this.modelo);
    const corpo = v.goleiro ? 'goleiro_corpo' : 'jogador_corpo';
    const estilo = ESTILOS_CABELO[(v.estilo ?? 0) % ESTILOS_CABELO.length];
    this.modelo.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.frustumCulled = false;
      // O nome do corpo fica no grupo pai (uma malha por material)
      const dono = [o.name, o.parent?.name ?? ''].find((n) => n.startsWith('jogador_corpo') || n.startsWith('goleiro_corpo') || n.startsWith('cabelo_'));
      if (dono?.startsWith('cabelo_')) o.visible = dono.startsWith(estilo);
      else if (dono) o.visible = dono.startsWith(corpo);
      if (!o.visible) return;
      const trocar = (mat: THREE.Material) => {
        const c = (mat as THREE.MeshStandardMaterial).clone();
        c.envMapIntensity = 0.6;
        this.mats.set(c.name, c);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(trocar) : trocar(m.material);
    });
    this.modelo.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.repouso.push({ osso: o, q: o.quaternion.clone(), p: o.position.clone() });
    });
    this.mixer = new THREE.AnimationMixer(this.modelo);
    for (const c of gltf.animations) this.registrarClipe(c);

    // Repouso dos ossos usados nas poses procedurais (comemoração/lamento)
    this.raiz.updateMatrixWorld(true);
    for (const n of ['Spine1', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'Hips', 'LeftHand', 'RightHand', 'RightToeBase']) {
      const osso = this.modelo.getObjectByName(O(n));
      if (!osso) throw new Error(`osso ${n} não encontrado`);
      const mundo = osso.getWorldQuaternion(new THREE.Quaternion());
      this.ossos.set(n, { osso, local: osso.quaternion.clone(), mundo, inv: mundo.clone().invert() });
    }
    const quadril = this.ossos.get('Hips')!.osso;
    const m = new THREE.Matrix4().copy(quadril.parent!.matrixWorld).invert();
    this.paraLocalQuadril.setFromMatrix4(m);
    this.setVisual({ ...v, pele: v.pele ?? 1, cabelo: v.cabelo ?? 0 });
  }

  /** Registra (ou substitui) um clipe e cria a ação dele. */
  registrarClipe(c: THREE.AnimationClip) {
    this.clipes.set(c.name, c);
    const a = this.mixer.clipAction(c);
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.enabled = false;
    a.play();
    this.acoes.set(c.name, a);
  }

  duracao(clipe: string) {
    return this.clipes.get(clipe)!.duration;
  }

  setVisual(v: Partial<Visual>) {
    const cor = (nome: string, hex: string) => this.mats.get(nome)?.color.set(hex);
    if (v.camisa) cor('camisa', v.camisa);
    if (v.calcao) cor('calcao', v.calcao);
    if (v.meiao) cor('meiao', v.meiao);
    if (v.pele !== undefined) cor('pele', PELES[v.pele % PELES.length]);
    if (v.cabelo !== undefined) cor('cabelo', CABELOS[v.cabelo % CABELOS.length]);
  }

  /** Aplica as camadas de animação (pesos somando 1) no tempo dado. */
  amostrar(camadas: Camada[]) {
    for (const a of this.acoes.values()) a.enabled = false;
    for (const c of camadas) {
      const a = this.acoes.get(c.clipe);
      if (!a || c.peso <= 0.001) continue;
      a.enabled = true;
      a.setEffectiveWeight(c.peso);
      a.time = Math.max(0, Math.min(c.t, this.duracao(c.clipe)));
    }
    this.mixer.update(0);
  }

  /** Posição de um osso no mundo (Hips, LeftHand, RightHand, RightToeBase…). */
  osso(nome: string, alvo = new THREE.Vector3()) {
    return this.ossos.get(nome)!.osso.getWorldPosition(alvo);
  }

  mao(lado: 'E' | 'D', alvo = new THREE.Vector3()) {
    return this.osso(lado === 'E' ? 'LeftHand' : 'RightHand', alvo);
  }

  /**
   * Cria uma cópia do clipe com o quadril deslocado (em metros, no espaço do clipe) e/ou com o avanço
   * para a frente (z) escalado — para emendar clipes sem "pulo" e segurar o goleiro perto da linha.
   */
  derivarClipe(base: string, nome: string, deslocamento: THREE.Vector3, escalaZ = 1) {
    const c = this.clipes.get(base)!.clone();
    c.name = nome;
    const trilha = c.tracks.find((t) => t.name.endsWith('Hips.position'));
    if (trilha) {
      const v = trilha.values;
      const d = deslocamento.clone().applyMatrix3(this.paraLocalQuadril);
      // eixo "para a frente" do clipe no espaço local do quadril
      const frente = new THREE.Vector3(0, 0, 1).applyMatrix3(this.paraLocalQuadril).normalize();
      const z0 = new THREE.Vector3(v[0], v[1], v[2]).dot(frente);
      for (let i = 0; i < v.length; i += 3) {
        const p = new THREE.Vector3(v[i], v[i + 1], v[i + 2]);
        if (escalaZ !== 1) {
          const z = p.dot(frente);
          p.addScaledVector(frente, (z - z0) * (escalaZ - 1));
        }
        p.add(d);
        v[i] = p.x;
        v[i + 1] = p.y;
        v[i + 2] = p.z;
      }
    }
    this.registrarClipe(c);
    return c;
  }

  /**
   * Cria um clipe parado com uma pose procedural sobre o repouso (pernas retas da pose T, braços baixados
   * pela pose). Serve de pose de espera e se mistura com os clipes do Mixamo como qualquer outro.
   */
  criarClipePose(nome: string, p: Pose) {
    for (const r of this.repouso) {
      r.osso.quaternion.copy(r.q);
      r.osso.position.copy(r.p);
    }
    this.sobrepor(p, 1);
    const trilhas: THREE.KeyframeTrack[] = [];
    for (const r of this.repouso) {
      const n = THREE.PropertyBinding.sanitizeNodeName(r.osso.name);
      const q = r.osso.quaternion;
      trilhas.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, [0, 1], [q.x, q.y, q.z, q.w, q.x, q.y, q.z, q.w]));
      if (r.osso.name === O('Hips')) {
        const v = r.osso.position;
        trilhas.push(new THREE.VectorKeyframeTrack(`${n}.position`, [0, 1], [v.x, v.y, v.z, v.x, v.y, v.z]));
      }
    }
    const c = new THREE.AnimationClip(nome, 1, trilhas);
    this.registrarClipe(c);
    return c;
  }

  /**
   * Amostra um clipe "a seco" (sem mexer na raiz) e devolve a posição de ossos no espaço do clipe.
   * Usado para medir onde ficam o quadril, as mãos e o pé em quadros-chave.
   */
  medir(clipe: string, t: number, ossos: string[]): THREE.Vector3[] {
    const pos = this.raiz.position.clone();
    const rot = this.raiz.quaternion.clone();
    const esc = this.raiz.scale.clone();
    this.raiz.position.set(0, 0, 0);
    this.raiz.quaternion.identity();
    this.raiz.scale.set(1, 1, 1);
    this.amostrar([{ clipe, t, peso: 1 }]);
    this.raiz.updateMatrixWorld(true);
    const out = ossos.map((n) => this.osso(n));
    this.raiz.position.copy(pos);
    this.raiz.quaternion.copy(rot);
    this.raiz.scale.copy(esc);
    this.raiz.updateMatrixWorld(true);
    return out;
  }

  private girar(nome: string, R: THREE.Quaternion, peso: number) {
    const r = this.ossos.get(nome)!;
    // W⁻¹ · R · W sobre a rotação local de repouso; depois mistura com o que a animação já pôs
    this.qT.copy(r.inv).multiply(R).multiply(r.mundo);
    const alvo = r.local.clone().multiply(this.qT);
    r.osso.quaternion.slerp(alvo, peso);
  }

  /** Pose procedural (comemorar, lamentar) por cima da animação, com peso 0–1. Só tronco, cabeça e braços. */
  sobrepor(p: Pose, peso: number) {
    if (peso <= 0.001) return;
    const q = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(this.eR.set(x, y, z));
    this.girar('Spine1', q(p.inclinaX, p.troncoY, p.troncoZ), peso);
    this.girar('Head', q(p.cabecaX, 0, 0), peso);
    // Na pose T os braços estão na horizontal: primeiro baixa o braço, depois aplica a pose
    const baixaE = q(0, 0, -Math.PI / 2);
    const baixaD = q(0, 0, Math.PI / 2);
    this.girar('LeftArm', q(p.bracoEX, 0, p.bracoEZ).multiply(baixaE), peso);
    this.girar('RightArm', q(p.bracoDX, 0, p.bracoDZ).multiply(baixaD), peso);
    this.girar('LeftForeArm', q(0, -p.cotoveloE, 0), peso);
    this.girar('RightForeArm', q(0, p.cotoveloD, 0), peso);
    this.qR.identity();
  }
}

// ------------------------------------------------------------------ poses prontas (usadas por cima da animação)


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
