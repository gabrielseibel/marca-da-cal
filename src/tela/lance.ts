// Anima um lance inteiro como função do tempo: batedor, goleiro e bola.
// Por ser função do tempo, o mesmo código desenha o lance ao vivo e o replay em câmera lenta.

import * as THREE from 'three';
import { CONFIG } from '../jogo/config';
import { centroZona, alcanceZona, ladoZona } from '../jogo/chute';
import type { Zona } from '../jogo/tipos';
import { montarTrajetoria, posicaoEm, velocidadeEm, tempoNoPlanoZ, GRAVIDADE, type Trajetoria, type V3 } from '../jogo/trajetoria';
import type { Cobranca } from '../jogo/partida';
import { ehGol } from '../jogo/tipos';
import { Atleta, poseComemora, poseLamenta, poseParado, type Camada } from './personagens';
import { PROF_REDE_CHAO, PROF_REDE_TOPO } from './cena';
import type { Recursos } from './recursos';

const MEIA = CONFIG.campo.larguraGol / 2;
const ALT = CONFIG.campo.alturaGol;
const RB = CONFIG.campo.raioBola;
const MARCA = CONFIG.campo.distanciaMarca;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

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

/** Contato do pé com a bola no clipe "chute" (quadro 23,6 a 30 qps) e onde a bola fica, no espaço do clipe. */
const T_CONTATO = 0.753;
const BOLA_NO_CLIPE = new THREE.Vector3(-1.06, RB, 2.62);
/** Enquanto o balanço não chega, o batedor segura um pouco antes de armar o chute. */
const T_SEGURA = 0.6;
/**
 * A cobrança do Mixamo começa com dois passos de corrida que se repetem (o quadro 1 casa com o 15).
 * A corrida é esse ciclo repetido, recuado a cada volta — nada do "Strike Forward Jog", que tem um
 * chute embutido no meio (era o "chute no ar" antes da cobrança).
 */
const CICLO = 14 / 30;
/** Mistura na emenda de cada volta do ciclo (s) e do repouso para a corrida (ms). */
const EMENDA = 0.1;
const ARRANQUE_MS = 280;
/** Goleiro um pouco mais alto que o batedor (o corpo do Mixamo tem 1,82 m; goleiro fica com ~1,91 m). */
const ESC_GOLEIRO = 1.05;
/** Goleiro: linha de partida (z do quadril) e quanto do avanço para a frente dos clipes é mantido. */
const Z_GOLEIRO_BASE = 0.1;
const AVANCO_GOLEIRO = 0.3;
/** Do começo do mergulho até as mãos chegarem (s). */
const DUR_MERGULHO = 0.42;

interface ClipeDefesa {
  clipe: string;
  lancamento: number;
  alcance: number;
  espelhar: boolean;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

export class Lance {
  readonly batedor: Atleta;
  readonly goleiro: Atleta;
  readonly bola: THREE.Object3D;
  private traj: Trajetoria | null = null;
  private trajDe: Cobranca | null = null;
  private redeDisparada = new WeakSet<Cobranca>();
  aoEstufarRede: (x: number, y: number, forca: number) => void = () => {};
  aoBaterTrave: () => void = () => {};
  private traveDisparada = new WeakSet<Cobranca>();
  private giro = 0;
  private ultimoP = new THREE.Vector3();
  /** Cobrança recuada k voltas do ciclo de corrida (índice k). */
  private ciclos: string[] = ['chute'];
  /** Pose de espera (parado) encaixada no começo da corrida, por duração da corrida (ms). */
  private esperas = new Map<number, string>();
  /** Mãos no quadro de alcance de cada clipe de defesa (espaço do clipe). */
  private maosNoAlcance = new Map<string, THREE.Vector3>();

  constructor(cena: THREE.Scene, r: Recursos) {
    this.batedor = new Atleta(r.atleta, { camisa: '#ff5a4e', calcao: '#ffffff', meiao: '#ff5a4e', pele: 1, cabelo: 0, estilo: 0 });
    this.goleiro = new Atleta(r.atleta, { camisa: '#222', calcao: '#111', meiao: '#222', goleiro: true, pele: 2, cabelo: 1, estilo: 2 });
    this.bola = r.bola.scene.clone();
    this.bola.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    cena.add(this.batedor.raiz, this.goleiro.raiz, this.bola);

    // Batedor olha para o gol (−z); a raiz põe a bola do clipe exatamente na marca do pênalti.
    this.batedor.raiz.rotation.y = Math.PI;
    this.batedor.raiz.position.set(BOLA_NO_CLIPE.x, 0, MARCA + BOLA_NO_CLIPE.z);

    // Goleiro: clipes de defesa com o avanço para a frente reduzido (fica perto da linha)
    for (const [base, nome] of [
      ['gol_mergulho_alto', 'def_alto'],
      ['gol_mergulho_baixo', 'def_baixo'],
      ['gol_pega', 'def_pega'],
      ['gol_pega_alto', 'def_pega_alto'],
      ['gol_pega_baixo', 'def_pega_baixo'],
    ] as const)
      this.goleiro.derivarClipe(base, nome, new THREE.Vector3(), AVANCO_GOLEIRO);
    for (const d of this.defesas()) {
      const [e, dd] = this.goleiro.medir(d.clipe, d.alcance, ['LeftHand', 'RightHand']);
      this.maosNoAlcance.set(d.clipe, e.add(dd).multiplyScalar(0.5 * ESC_GOLEIRO));
    }
    this.goleiro.raiz.scale.setScalar(ESC_GOLEIRO);
    // Batedor esperando a vez: de pé, braços soltos (nenhum clipe do Mixamo tem essa pose)
    this.batedor.criarClipePose('parado', poseParado(0));
    this.goleiro.raiz.position.set(0, 0, Z_GOLEIRO_BASE);
  }

  private defesas(): ClipeDefesa[] {
    return [
      { clipe: 'def_alto', lancamento: 12 / 30, alcance: 31 / 30, espelhar: false },
      { clipe: 'def_baixo', lancamento: 14 / 30, alcance: 40 / 30, espelhar: false },
      { clipe: 'def_pega', lancamento: 2 / 30, alcance: 13 / 30, espelhar: false },
      { clipe: 'def_pega_alto', lancamento: 9 / 30, alcance: 25 / 30, espelhar: false },
      { clipe: 'def_pega_baixo', lancamento: 11 / 30, alcance: 23 / 30, espelhar: false },
    ];
  }

  /** Clipe de defesa para a zona. O "alto" do Mixamo pula para a direita do goleiro; o "baixo", para a esquerda. */
  private defesaPara(zona: Zona, alturaBola: number): ClipeDefesa {
    const [alto, baixo, pega, pegaAlto, pegaBaixo] = this.defesas();
    switch (zona) {
      case 'alto-dir':
        return alto;
      case 'alto-esq':
        return { ...alto, espelhar: true };
      case 'baixo-esq':
        return baixo;
      case 'baixo-dir':
        return { ...baixo, espelhar: true };
      case 'meio-alto':
        return pegaAlto;
      default:
        return alturaBola < 0.55 ? pegaBaixo : pega;
    }
  }

  /** A cobrança recuada k voltas do ciclo de corrida (o quadril volta o que o ciclo avança). */
  private ciclo(k: number) {
    const b = this.batedor;
    while (this.ciclos.length <= k) {
      const n = this.ciclos.length;
      const [ini, fim] = [b.medir('chute', 0, ['Hips'])[0], b.medir('chute', CICLO, ['Hips'])[0]];
      const d = ini.sub(fim).multiplyScalar(n);
      d.y = 0;
      b.derivarClipe('chute', `ciclo_${n}`, d);
      this.ciclos.push(`ciclo_${n}`);
    }
    return this.ciclos[k];
  }

  /** Corrida + chute no "tempo do clipe" u (u = T_CONTATO no contato; u < 0 são as voltas antes). */
  private poseCorrida(u: number, peso: number, camadas: Camada[]) {
    const k = u < 0 ? Math.min(8, Math.ceil(-u / CICLO - 1e-6)) : 0;
    const t = u + k * CICLO;
    // Na emenda, mistura com o fim da volta anterior (mesma pose, quadril no mesmo lugar)
    const w = t < EMENDA ? smooth(t / EMENDA) : 1;
    camadas.push({ clipe: this.ciclo(k), t, peso: peso * w });
    if (w < 1) camadas.push({ clipe: this.ciclo(k + 1), t: t + CICLO, peso: peso * (1 - w) });
  }

  /** Pose de espera (de pé) com o quadril onde a corrida começa. */
  private esperaPara(durMs: number) {
    let nome = this.esperas.get(durMs);
    if (!nome) {
      const b = this.batedor;
      const u0 = T_CONTATO - durMs / 1000;
      const k = u0 < 0 ? Math.ceil(-u0 / CICLO - 1e-6) : 0;
      const [inicio] = b.medir(this.ciclo(k), u0 + k * CICLO, ['Hips']);
      const [parado] = b.medir('parado', 0, ['Hips']);
      const d = inicio.sub(parado);
      d.y = 0;
      nome = `espera_${durMs}`;
      b.derivarClipe('parado', nome, d);
      this.esperas.set(durMs, nome);
    }
    return nome;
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

  /** Quanto tempo a corrida ficou parada (paradinha) até o instante t. */
  private pausa(c: Cobranca, t: number) {
    const pd = c.paradinha;
    if (!pd || t <= pd.inicio) return 0;
    return Math.min(t, pd.fim ?? t) - pd.inicio;
  }

  private animarBatedor(c: Cobranca | null, m: Momento) {
    const b = this.batedor;
    const dur = c?.duracaoCorrida ?? CONFIG.chute.duracaoCorridaMs;
    const espera = this.esperaPara(dur);
    if (!c || c.inicioCorrida === null || m.t < c.inicioCorrida) {
      b.amostrar([{ clipe: espera, t: 0, peso: 1 }]);
      b.sobrepor(poseParado(m.tReal), 1); // respira
      return;
    }
    const inicio = c.inicioCorrida;
    const te = m.t - this.pausa(c, m.t); // tempo "efetivo" (para durante a paradinha)
    // tk: começo da última volta (u = 0), de onde a cobrança segue até o contato
    const tk = inicio + Math.max(0, dur - T_CONTATO * 1000);
    const pausaTotal = c.paradinha?.fim != null ? c.paradinha.fim - c.paradinha.inicio : 0;
    let tc: number;
    if (c.tSaida !== null) tc = c.tSaida - this.pausa(c, c.tSaida);
    else tc = Math.max((c.ideal ?? tk + 753) - pausaTotal, te + 150);
    let u: number;
    if (te < tk) u = Math.min(0, T_CONTATO - dur / 1000) + (te - inicio) / 1000;
    else if (te >= tc) u = T_CONTATO + (te - tc) / 1000;
    else {
      const ritmo = Math.min(1.8, Math.max(0.6, (T_CONTATO * 1000) / Math.max(1, tc - tk)));
      u = ((te - tk) / 1000) * ritmo;
      if (c.tSaida === null) u = Math.min(u, T_SEGURA);
    }
    const camadas: Camada[] = [];
    const w = smooth(Math.min(1, (te - inicio) / ARRANQUE_MS));
    if (w < 1) camadas.push({ clipe: espera, t: 0, peso: 1 - w });
    this.poseCorrida(u, w, camadas);
    b.amostrar(camadas);
    // Reação depois do resultado
    if (m.tResultado !== null && m.t >= m.tResultado && c.desfecho && !c.repetir) {
      const k = clamp((m.t - m.tResultado) / 350, 0, 1);
      b.sobrepor(ehGol(c.desfecho.resultado) ? poseComemora(m.tReal) : poseLamenta(m.tReal), k * 0.9);
    }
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
    if (lado === 0) return { x: centro.x, y: centro.y + 0.3 };
    return { x: centro.x + lado * alcanceZona(zona) * 0.45, y: centro.y + 0.1 };
  }

  /** z do plano onde as mãos do goleiro pegam a bola (para a bola mudar de rumo no lugar certo). */
  zDefesa(c: Cobranca): number {
    const zona = c.desfecho?.zona ?? c.mergulho?.zona ?? 'meio';
    const d = this.defesaPara(zona, c.resolvido?.cruzamento.y ?? 1);
    return Z_GOLEIRO_BASE + (this.maosNoAlcance.get(d.clipe)?.z ?? 0.35);
  }

  private animarGoleiro(c: Cobranca | null, m: Momento) {
    const g = this.goleiro;
    const ocioso: Camada = { clipe: 'gol_parado', t: (m.t / 1000) % g.duracao('gol_parado'), peso: 1 };
    g.raiz.scale.x = ESC_GOLEIRO;
    g.raiz.position.set(0, 0, Z_GOLEIRO_BASE);
    if (!c) {
      g.amostrar([ocioso]);
      return;
    }
    // Quando (e como) ele sai: mergulho, ou — se ficou parado — uma pegada no meio quando a bola chega
    let inicio: number | null = null;
    let zona: Zona = 'meio';
    const parado = !c.mergulho || (c.desfecho?.parado ?? false);
    if (!parado && c.mergulho) {
      inicio = c.mergulho.instante;
      zona = c.desfecho?.zona ?? c.mergulho.zona;
    } else if (c.desfecho && c.tSaida !== null && c.resolvido) {
      inicio = c.tSaida + c.resolvido.tempoVooMs - DUR_MERGULHO * 1000;
      zona = 'meio';
    }
    if (inicio === null || m.t < inicio) {
      g.amostrar([ocioso]);
      return;
    }
    const def = this.defesaPara(zona, c.resolvido?.cruzamento.y ?? 1);
    const dt = (m.t - inicio) / 1000;
    const tClipe = dt <= DUR_MERGULHO ? def.lancamento + (dt / DUR_MERGULHO) * (def.alcance - def.lancamento) : def.alcance + (dt - DUR_MERGULHO);
    const w = Math.min(1, dt / 0.1);
    g.raiz.scale.x = def.espelhar ? -ESC_GOLEIRO : ESC_GOLEIRO;
    // Leva as mãos até o alvo (a bola, se defendeu) — o clipe chega perto e a raiz corrige o resto
    const maos = this.maosNoAlcance.get(def.clipe)!.clone();
    if (def.espelhar) maos.x = -maos.x;
    const alvo = this.alvoMaos(c);
    const k = smooth(clamp(dt / DUR_MERGULHO, 0, 1));
    const dx = clamp(alvo.x - maos.x, -1.3, 1.3);
    let dy = clamp(alvo.y - maos.y, -0.5, 0.9);
    if (dt > DUR_MERGULHO) dy *= Math.max(0, 1 - (dt - DUR_MERGULHO) / 0.45); // depois de alcançar, o corpo desce ao chão
    g.raiz.position.set(dx * k, dy * k, Z_GOLEIRO_BASE);
    g.amostrar([
      { ...ocioso, peso: 1 - w },
      { clipe: def.clipe, t: tClipe, peso: w },
    ]);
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
    const tGoleiro = tempoNoPlanoZ(tr, this.zDefesa(c));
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
