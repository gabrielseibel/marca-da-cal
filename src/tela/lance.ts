// Anima um lance inteiro como função do tempo: batedor, goleiro e bola.
// Por ser função do tempo, o mesmo código desenha o lance ao vivo e o replay em câmera lenta.

import * as THREE from 'three';
import { CONFIG } from '../jogo/config';
import { centroZona, alcanceZona, ladoZona } from '../jogo/chute';
import { montarTrajetoria, posicaoEm, velocidadeEm, tempoNoPlanoZ, GRAVIDADE, type Trajetoria, type V3 } from '../jogo/trajetoria';
import type { Cobranca } from '../jogo/partida';
import { ehGol } from '../jogo/tipos';
import {
  Boneco,
  misturar,
  poseChute,
  poseComemora,
  poseCorrida,
  poseFirmeMeio,
  poseGoleiroPronto,
  poseLamenta,
  poseMergulho,
  poseParado,
  posePuloMeio,
  type Pose,
} from './personagens';
import { PROF_REDE_CHAO, PROF_REDE_TOPO } from './cena';

const MEIA = CONFIG.campo.larguraGol / 2;
const ALT = CONFIG.campo.alturaGol;
const RB = CONFIG.campo.raioBola;
const MARCA = CONFIG.campo.distanciaMarca;
const Z_GOLEIRO = 0.35;
const DUR_MERGULHO = 430;

export const INICIO_BATEDOR = new THREE.Vector3(-1.75, 0, MARCA + 3.5);
export const CONTATO_BATEDOR = new THREE.Vector3(-0.16, 0, MARCA + 0.52);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const suave = (t: number) => t * t * (3 - 2 * t);
const saida = (t: number) => 1 - (1 - t) * (1 - t);

// ------------------------------------------------------------------ física simples depois do evento

interface EstadoBola {
  p: V3;
  v: V3;
}

/** Profundidade (z negativo) da rede de trás numa altura y. */
const zFundoRede = (y: number) => -(PROF_REDE_TOPO + (PROF_REDE_CHAO - PROF_REDE_TOPO) * (1 - clamp(y / ALT, 0, 1)));

interface ResultadoSim {
  p: V3;
  /** Instante (s, desde a saída) em que a bola bateu na rede de trás, se bateu. */
  tRede: number | null;
  pRede: V3 | null;
}

/** Integra a bola a partir de um estado até `dur` segundos: gravidade, quique, rede e placas. */
function simular(ini: EstadoBola, t0: number, dur: number, dentroDoGol: boolean): ResultadoSim {
  const p = { ...ini.p };
  const v = { ...ini.v };
  const h = 1 / 240;
  let tRede: number | null = null;
  let pRede: V3 | null = null;
  let parada = false;
  for (let t = 0; t < dur; t += h) {
    if (parada) break;
    v.y -= GRAVIDADE * h;
    p.x += v.x * h;
    p.y += v.y * h;
    p.z += v.z * h;
    // chão
    if (p.y < RB) {
      p.y = RB;
      if (v.y < 0) v.y = -v.y * 0.45;
      v.x *= 0.82;
      v.z *= 0.82;
      if (Math.abs(v.y) < 0.4) v.y = 0;
    }
    // atrito rolando
    if (p.y <= RB + 1e-3) {
      v.x *= 1 - 1.6 * h;
      v.z *= 1 - 1.6 * h;
    }
    if (dentroDoGol && p.z < 0) {
      // rede de trás
      const zf = zFundoRede(p.y) + RB;
      if (p.z < zf) {
        p.z = zf;
        if (tRede === null) {
          tRede = t0 + t;
          pRede = { ...p };
        }
        v.z = Math.abs(v.z) * 0.08;
        v.x *= 0.25;
        v.y = Math.min(v.y, 0) * 0.3;
      }
      // laterais e teto
      if (Math.abs(p.x) > MEIA - RB) {
        p.x = Math.sign(p.x) * (MEIA - RB);
        v.x = -v.x * 0.2;
      }
      if (p.y > ALT - RB) {
        p.y = ALT - RB;
        v.y = -Math.abs(v.y) * 0.2;
      }
    }
    // placas de publicidade atrás do gol
    if (!dentroDoGol && p.z < -4.4 && p.y < 1.0 && Math.abs(p.x) < 40) {
      p.z = -4.4;
      v.z = Math.abs(v.z) * 0.3;
    }
    if (!dentroDoGol && p.z < -6) parada = true; // foi para a arquibancada
  }
  return { p, tRede, pRede };
}

// ------------------------------------------------------------------ o lance

export interface Momento {
  /** Tempo do lance (relógio do jogo; no replay, o tempo reconstituído). */
  t: number;
  /** Tempo da animação de repouso, em segundos (sempre corre, mesmo pausado). */
  tReal: number;
  fase: string;
  /** Quando a fase de resultado começou, no relógio do jogo (ms), para as comemorações. */
  tResultado: number | null;
  replay: boolean;
}

export class Lance {
  readonly batedor: Boneco;
  readonly goleiro: Boneco;
  readonly bola: THREE.Mesh;
  private traj: Trajetoria | null = null;
  private trajDe: Cobranca | null = null;
  private redeDisparada = new WeakSet<Cobranca>();
  aoEstufarRede: (x: number, y: number, forca: number) => void = () => {};
  aoBaterTrave: () => void = () => {};
  private traveDisparada = new WeakSet<Cobranca>();
  private giro = 0;
  private ultimoP = new THREE.Vector3();

  constructor(cena: THREE.Scene) {
    this.batedor = new Boneco({ camisa: '#ff5a4e', calcao: '#ffffff', meiao: '#ff5a4e' });
    this.goleiro = new Boneco({ camisa: '#222', calcao: '#111', meiao: '#222', goleiro: true, pele: 2, cabelo: 1 });
    const tex = (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 64;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 128, 64);
      g.fillStyle = '#1f2a33';
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        const x = (i * 128) / 6 + 10,
          y = i % 2 ? 18 : 46;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
        }
        g.fill();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    this.bola = new THREE.Mesh(new THREE.IcosahedronGeometry(RB, 2), new THREE.MeshLambertMaterial({ map: tex, flatShading: true }));
    this.bola.castShadow = true;
    cena.add(this.batedor.raiz, this.goleiro.raiz, this.bola);
  }

  /** Trajetória da cobrança (guardada para não recalcular). */
  trajetoria(c: Cobranca): Trajetoria | null {
    if (!c.resolvido) return null;
    if (this.trajDe !== c) {
      this.traj = montarTrajetoria(c.resolvido);
      this.trajDe = c;
    }
    return this.traj;
  }

  /** Esquece disparos de som/rede (para o replay tocar de novo). */
  rearmar(c: Cobranca) {
    this.redeDisparada.delete(c);
    this.traveDisparada.delete(c);
  }

  atualizar(c: Cobranca | null, m: Momento, semGoleiro: boolean) {
    this.goleiro.raiz.visible = !semGoleiro;
    this.animarBatedor(c, m);
    if (!semGoleiro) this.animarGoleiro(c, m);
    this.animarBola(c, m);
  }

  // ---------------------------------------------------------- batedor

  private animarBatedor(c: Cobranca | null, m: Momento) {
    const b = this.batedor;
    const ini = INICIO_BATEDOR;
    const fim = CONTATO_BATEDOR;
    // Olha para o gol a partir da posição inicial
    const olhar = (de: THREE.Vector3, para: THREE.Vector3) => Math.atan2(para.x - de.x, para.z - de.z);
    if (!c || c.inicioCorrida === null || m.t < c.inicioCorrida) {
      b.raiz.position.set(ini.x, 0.92, ini.z);
      b.raiz.rotation.set(0, olhar(ini, new THREE.Vector3(0, 0, MARCA)), 0);
      b.aplicar(poseParado(m.tReal));
      return;
    }
    const tAlvo = c.tSaida ?? c.ideal ?? c.inicioCorrida + c.duracaoCorrida;
    const dur = Math.max(1, tAlvo - c.inicioCorrida);
    let p = (m.t - c.inicioCorrida) / dur;
    if (c.tSaida === null) p = Math.min(p, 0.93); // espera o balanço chegar
    const yaw = olhar(ini, new THREE.Vector3(0.1, 0, MARCA - 0.6));
    if (p < 1) {
      const pp = clamp(p, 0, 1);
      const pos = ini.clone().lerp(fim, pp * 0.65 + suave(pp) * 0.35);
      b.raiz.position.set(pos.x, 0.92 - Math.abs(Math.sin(pp * 14)) * 0.05, pos.z);
      b.raiz.rotation.set(0, yaw, 0);
      const corrida = poseCorrida(pp * 14, Math.min(1, pp * 4));
      const kChute = clamp((pp - 0.74) / 0.26, 0, 1);
      b.aplicar(kChute > 0 ? misturar(corrida, poseChute(kChute * 0.5), Math.min(1, kChute * 2.5)) : corrida);
      return;
    }
    // Depois do contato
    const dt = m.t - (c.tSaida ?? tAlvo);
    b.raiz.rotation.set(0, yaw, 0);
    const s = 0.5 + clamp(dt / 450, 0, 1) * 0.5;
    let pose: Pose = poseChute(s);
    const pos = fim.clone();
    if (dt > 500) pose = misturar(pose, poseParado(m.tReal), clamp((dt - 500) / 400, 0, 1));
    if (m.tResultado !== null && m.t >= m.tResultado && c.desfecho && !c.repetir) {
      const tr = m.t - m.tResultado;
      const k = clamp(tr / 300, 0, 1);
      if (ehGol(c.desfecho.resultado)) {
        pose = misturar(pose, poseComemora(m.tReal), k);
        const corre = clamp(tr / 2500, 0, 1);
        pos.add(new THREE.Vector3(-corre * 2.5, 0, corre * 1.5));
        b.raiz.position.y = 0.92 + Math.max(0, Math.sin(m.tReal * 9)) * 0.12 * k;
        b.raiz.rotation.y = yaw + Math.PI * 0.8 * corre;
      } else {
        pose = misturar(pose, poseLamenta(m.tReal), k);
        b.raiz.position.y = 0.92;
      }
    } else b.raiz.position.y = 0.92;
    b.raiz.position.x = pos.x;
    b.raiz.position.z = pos.z;
    b.aplicar(pose);
  }

  // ---------------------------------------------------------- goleiro

  /** Para onde as mãos do goleiro vão no fim do mergulho. */
  private alvoMaos(c: Cobranca): { x: number; y: number } {
    const zona = c.desfecho?.zona ?? c.mergulho?.zona ?? 'meio';
    const centro = centroZona(zona);
    const d = c.desfecho;
    if (d && c.resolvido && (d.resultado === 'DEFESA' || d.tipoDefesa === 'tocouEntrou')) {
      const p = c.resolvido.cruzamento;
      return { x: clamp(p.x, -MEIA + 0.2, MEIA - 0.2), y: clamp(p.y, 0.2, ALT) };
    }
    const lado = ladoZona(zona);
    if (lado === 0) return { x: centro.x, y: centro.y + 0.6 };
    return { x: centro.x + lado * alcanceZona(zona) * 0.45, y: centro.y + 0.1 };
  }

  private animarGoleiro(c: Cobranca | null, m: Momento) {
    const g = this.goleiro;
    g.raiz.rotation.set(0, 0, 0);
    const base = new THREE.Vector3(0, 0.78, Z_GOLEIRO);
    const mergulho = c?.mergulho;
    const parado = !mergulho || (c?.desfecho?.parado ?? false);
    if (!c || parado || m.t < mergulho!.instante) {
      // Pronto, balançando de um lado para o outro
      const sway = c && c.inicioCorrida !== null && m.t > c.inicioCorrida ? Math.sin(m.tReal * 3) * 0.12 : Math.sin(m.tReal * 1.4) * 0.2;
      let pose = poseGoleiroPronto(m.tReal);
      let y = base.y;
      if (c?.desfecho && c.tSaida !== null && m.t > c.tSaida) {
        // Ficou parado: se a bola veio nele, agarra firme.
        pose = misturar(pose, poseFirmeMeio(), clamp((m.t - c.tSaida) / 200, 0, 1));
      }
      if (m.tResultado !== null && m.t >= m.tResultado && c?.desfecho && !c.repetir) {
        const k = clamp((m.t - m.tResultado) / 300, 0, 1);
        const defendeu = !ehGol(c.desfecho.resultado);
        pose = misturar(pose, defendeu ? poseComemora(m.tReal) : poseLamenta(m.tReal), k);
        if (defendeu) y = 0.92 + Math.max(0, Math.sin(m.tReal * 9)) * 0.1 * k;
        else y = 0.92;
      }
      g.raiz.position.set(sway, y, base.z);
      g.aplicar(pose);
      return;
    }
    const z = c.desfecho?.zona ?? mergulho!.zona;
    const tm = m.t - mergulho!.instante;
    const s = saida(clamp(tm / DUR_MERGULHO, 0, 1));
    if (z === 'meio' || z === 'meio-alto') {
      const alto = z === 'meio-alto';
      const pulo = alto ? Math.sin(Math.PI * clamp(tm / 700, 0, 1)) * 0.55 : 0;
      g.raiz.position.set(0, (alto ? 0.92 : 0.7) + pulo, base.z);
      let pose = misturar(poseGoleiroPronto(m.tReal), alto ? posePuloMeio() : poseFirmeMeio(), s);
      pose = this.reacaoGoleiro(c, m, pose, g);
      g.aplicar(pose);
      return;
    }
    // Mergulho lateral
    const maos = this.alvoMaos(c);
    const dir = new THREE.Vector2(maos.x, maos.y - 0.9);
    const alcanceCorpo = 1.05;
    const centro = new THREE.Vector2(maos.x, maos.y).sub(dir.clone().normalize().multiplyScalar(alcanceCorpo));
    centro.y = Math.max(0.32, centro.y);
    const rz = Math.atan2(-(maos.x - centro.x), maos.y - centro.y);
    const queda = clamp((tm - DUR_MERGULHO) / 420, 0, 1);
    const agarrou = c.desfecho?.tipoDefesa === 'agarrou';
    const yQueda = 0.3;
    const x = centro.x * s;
    let y = base.y + (centro.y - base.y) * s + Math.sin(Math.PI * s) * 0.15;
    y = y + (yQueda - y) * suave(queda);
    const rzFinal = rz + (Math.sign(rz) * (Math.PI / 2) - rz) * suave(queda) * 0.85;
    g.raiz.position.set(x, y, base.z);
    g.raiz.rotation.set(0, 0, rzFinal * Math.min(1, s * 1.2));
    let pose = misturar(poseGoleiroPronto(m.tReal), poseMergulho(maos.y > 1.3), Math.min(1, s * 1.6));
    if (agarrou && queda > 0) pose = { ...pose, bracoEZ: 2.2, bracoDZ: -2.2, cotoveloE: 1.4, cotoveloD: 1.4 };
    pose = this.reacaoGoleiro(c, m, pose, g);
    g.aplicar(pose);
  }

  /** Depois do lance, levanta para comemorar (defesa) ou fica no chão lamentando (gol). */
  private reacaoGoleiro(c: Cobranca, m: Momento, pose: Pose, g: Boneco): Pose {
    if (m.tResultado === null || m.t < m.tResultado || !c.desfecho || c.repetir) return pose;
    const k = clamp((m.t - m.tResultado - 400) / 500, 0, 1);
    if (k <= 0) return pose;
    if (!ehGol(c.desfecho.resultado)) {
      g.raiz.rotation.z *= 1 - k;
      g.raiz.position.y = g.raiz.position.y + (0.92 - g.raiz.position.y) * k + Math.max(0, Math.sin(m.tReal * 9)) * 0.1 * k;
      return misturar(pose, poseComemora(m.tReal), k);
    }
    return pose;
  }

  // ---------------------------------------------------------- bola

  private animarBola(c: Cobranca | null, m: Momento) {
    const bola = this.bola;
    const repouso = new THREE.Vector3(0, RB, MARCA);
    const tr = c ? this.trajetoria(c) : null;
    if (!c || !tr || c.tSaida === null || m.t < c.tSaida) {
      bola.position.copy(repouso);
      this.ultimoP.copy(repouso);
      return;
    }
    const tau = (m.t - c.tSaida) / 1000;
    const p = this.posicaoBola(c, tr, tau);
    bola.position.set(p.x, p.y, p.z);
    const d = bola.position.distanceTo(this.ultimoP);
    if (d > 0 && d < 3) {
      this.giro += d / RB;
      bola.rotation.set(-this.giro, this.giro * 0.3 * (c.resolvido?.curva ?? 0), 0);
    }
    this.ultimoP.copy(bola.position);
  }

  /** Posição da bola τ segundos depois de sair do pé. */
  posicaoBola(c: Cobranca, tr: Trajetoria, tau: number): V3 {
    const d = c.desfecho;
    const T = tr.T;
    const tGoleiro = tempoNoPlanoZ(tr, Z_GOLEIRO);
    // Sem desfecho ainda (esperando o goleiro): segue a curva normal.
    if (!d) return posicaoEm(tr, tau);

    const res = d.resultado;
    const defesa = res === 'DEFESA';
    const tocou = d.tipoDefesa === 'tocouEntrou';
    const trave = res === 'TRAVE' || res === 'TRAVE_E_ENTRA';
    const tEvento = defesa || tocou ? tGoleiro : trave ? T : T;
    if (tau <= tEvento) return posicaoEm(tr, tau);

    const pE = posicaoEm(tr, tEvento);
    const vE = velocidadeEm(tr, tEvento);
    let v: V3;
    let dentro = false;

    if (defesa && d.tipoDefesa === 'agarrou') {
      // Encaixa nas mãos do goleiro
      const a = this.goleiro.mao('E');
      const b = this.goleiro.mao('D');
      const meio = a.add(b).multiplyScalar(0.5);
      const k = clamp((tau - tEvento) / 0.06, 0, 1);
      return { x: pE.x + (meio.x - pE.x) * k, y: Math.max(RB, pE.y + (meio.y - pE.y) * k), z: pE.z + (meio.z + 0.12 - pE.z) * k };
    }
    if (defesa) {
      const sx = Math.sign(pE.x || 0.01);
      v = pE.y > 1.7 ? { x: sx * 1.5 + vE.x * 0.1, y: 5.5, z: 1.5 } : { x: sx * 6, y: 2.2, z: 2.8 };
    } else if (tocou) {
      v = { x: vE.x * 0.7 + Math.sign(pE.x) * 0.8, y: vE.y * 0.6, z: vE.z * 0.6 };
      dentro = true;
    } else if (trave) {
      if (!this.traveDisparada.has(c)) {
        this.traveDisparada.add(c);
        this.aoBaterTrave();
      }
      const sx = Math.sign(pE.x || 0.01);
      const entra = res === 'TRAVE_E_ENTRA';
      if (d.moldura === 'travessao') v = entra ? { x: vE.x * 0.3, y: -5, z: -4 } : { x: vE.x * 0.4, y: 3.5, z: 7 };
      else v = entra ? { x: -sx * 3.5, y: vE.y * 0.3, z: -6 } : { x: sx * 3, y: Math.abs(vE.y) * 0.3 + 1.2, z: 6.5 };
      dentro = entra;
    } else {
      v = vE;
      dentro = ehGol(res);
    }
    const sim = simular({ p: pE, v }, tEvento, tau - tEvento, dentro);
    if (sim.tRede !== null && !this.redeDisparada.has(c)) {
      this.redeDisparada.add(c);
      this.aoEstufarRede(sim.pRede!.x, sim.pRede!.y, Math.min(1, (c.resolvido?.velKmh ?? 80) / 110));
    }
    return sim.p;
  }
}
