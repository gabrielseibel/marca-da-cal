// Estádio low-poly cartunesco: gramado listrado, linhas, gol com rede que estufa, placas e torcida instanciada.

import * as THREE from 'three';
import { CONFIG } from '../jogo/config';

const MEIA = CONFIG.campo.larguraGol / 2;
const ALT = CONFIG.campo.alturaGol;
const RT = CONFIG.campo.raioTrave;

export const PROF_REDE_CHAO = 2.0;
export const PROF_REDE_TOPO = 1.1;

export type Qualidade = 0 | 1 | 2; // 2 = alta, 0 = econômica

/** Material "cartoon" com sombreamento em degraus. */
const rampa = (() => {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 1;
  const g = c.getContext('2d')!;
  ['#7a7a7a', '#b5b5b5', '#e6e6e6', '#ffffff'].forEach((cor, i) => {
    g.fillStyle = cor;
    g.fillRect(i, 0, 1, 1);
  });
  const t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
})();

export function toon(cor: THREE.ColorRepresentation, extra: THREE.MeshToonMaterialParameters = {}) {
  return new THREE.MeshToonMaterial({ color: cor, gradientMap: rampa, ...extra });
}

function canvasTex(w: number, h: number, desenhar: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  desenhar(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ rede do gol

class Rede {
  readonly grupo = new THREE.Group();
  private fundo: THREE.Mesh;
  private base: Float32Array;
  private impacto = { u: 0, v: 0, amp: 0, vel: 0 };

  constructor() {
    const tex = canvasTex(256, 256, (g) => {
      g.clearRect(0, 0, 256, 256);
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = 3;
      for (let i = 0; i <= 256; i += 32) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i, 256);
        g.stroke();
        g.beginPath();
        g.moveTo(0, i);
        g.lineTo(256, i);
        g.stroke();
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = (rx: number, ry: number) => {
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(rx, ry);
      return new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    };
    const L = CONFIG.campo.larguraGol;
    // Fundo inclinado (do travessão recuado até o chão mais recuado), com muitos vértices para estufar.
    const inclinacao = Math.hypot(PROF_REDE_CHAO - PROF_REDE_TOPO, ALT);
    const geo = new THREE.PlaneGeometry(L, inclinacao, 28, 10);
    this.fundo = new THREE.Mesh(geo, mat(L / 0.25, inclinacao / 0.25));
    this.fundo.position.set(0, ALT / 2, -(PROF_REDE_CHAO + PROF_REDE_TOPO) / 2);
    this.fundo.rotation.x = Math.atan2(PROF_REDE_CHAO - PROF_REDE_TOPO, ALT);
    this.base = Float32Array.from(geo.attributes.position.array as Float32Array);
    this.grupo.add(this.fundo);
    // Teto
    const teto = new THREE.Mesh(new THREE.PlaneGeometry(L, PROF_REDE_TOPO), mat(L / 0.25, PROF_REDE_TOPO / 0.25));
    teto.rotation.x = -Math.PI / 2;
    teto.position.set(0, ALT, -PROF_REDE_TOPO / 2);
    this.grupo.add(teto);
    // Laterais (trapézios)
    for (const s of [-1, 1]) {
      const forma = new THREE.Shape();
      forma.moveTo(0, 0);
      forma.lineTo(-PROF_REDE_CHAO, 0);
      forma.lineTo(-PROF_REDE_TOPO, ALT);
      forma.lineTo(0, ALT);
      forma.closePath();
      const g = new THREE.ShapeGeometry(forma);
      // UV em metros para a malha da rede
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.25, pos.getY(i) / 0.25);
      const m = new THREE.Mesh(g, mat(1, 1));
      m.rotation.y = -Math.PI / 2;
      m.position.x = s * (MEIA + RT);
      this.grupo.add(m);
    }
    // Ferros de trás
    const ferro = toon('#d9dde3');
    const tubo = (a: THREE.Vector3, b: THREE.Vector3) => {
      const d = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, d.length(), 6), ferro);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      this.grupo.add(m);
    };
    for (const s of [-1, 1]) {
      tubo(new THREE.Vector3(s * (MEIA + RT), ALT, -PROF_REDE_TOPO), new THREE.Vector3(s * (MEIA + RT), 0, -PROF_REDE_CHAO));
      tubo(new THREE.Vector3(s * (MEIA + RT), ALT, 0), new THREE.Vector3(s * (MEIA + RT), ALT, -PROF_REDE_TOPO));
    }
    tubo(new THREE.Vector3(-(MEIA + RT), 0.02, -PROF_REDE_CHAO), new THREE.Vector3(MEIA + RT, 0.02, -PROF_REDE_CHAO));
    tubo(new THREE.Vector3(-(MEIA + RT), ALT, -PROF_REDE_TOPO), new THREE.Vector3(MEIA + RT, ALT, -PROF_REDE_TOPO));
  }

  /** Bola entrou: estufa a rede em torno do ponto (x, y) com intensidade 0–1. */
  estufar(x: number, y: number, intensidade: number) {
    this.impacto.u = x;
    this.impacto.v = y;
    this.impacto.amp = 0;
    this.impacto.vel = 2.6 * Math.max(0.3, intensidade);
  }

  atualizar(dt: number) {
    const im = this.impacto;
    if (Math.abs(im.amp) < 1e-4 && Math.abs(im.vel) < 1e-4) return;
    // Mola amortecida
    const k = 90,
      c = 7;
    im.vel += (-k * im.amp - c * im.vel) * dt;
    im.amp += im.vel * dt;
    const pos = this.fundo.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const yLocal = im.v - ALT / 2; // aproximação: altura → coordenada local do plano
    for (let i = 0; i < pos.count; i++) {
      const bx = this.base[i * 3],
        by = this.base[i * 3 + 1];
      const d2 = (bx - im.u) ** 2 + (by - yLocal) ** 2 * 1.4;
      arr[i * 3 + 2] = this.base[i * 3 + 2] - im.amp * Math.exp(-d2 / 1.1);
    }
    pos.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ torcida

class Torcida {
  readonly malha: THREE.InstancedMesh;
  private base: { x: number; y: number; z: number; fase: number; ry: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();
  private euforia = 0;
  private alvoEuforia = 0;
  private quadro = 0;
  ativos: number;

  constructor(lugares: { x: number; y: number; z: number; ry: number }[], cores: string[]) {
    const geo = new THREE.CapsuleGeometry(0.2, 0.42, 2, 6);
    geo.translate(0, 0.41, 0);
    const mat = toon('#ffffff');
    this.malha = new THREE.InstancedMesh(geo, mat, lugares.length);
    const cor = new THREE.Color();
    lugares.forEach((l, i) => {
      this.base.push({ ...l, fase: Math.random() * Math.PI * 2 });
      cor.set(cores[(Math.random() * cores.length) | 0]);
      this.malha.setColorAt(i, cor);
    });
    this.ativos = lugares.length;
    this.malha.frustumCulled = false;
    this.atualizar(0, 0);
  }

  /** Grita (0 = calmo, 1 = explodiu de alegria). */
  agitar(nivel: number) {
    this.alvoEuforia = nivel;
  }

  setQualidade(q: Qualidade) {
    this.ativos = Math.floor(this.base.length * (q === 0 ? 0.45 : 1));
    this.malha.count = this.ativos;
  }

  atualizar(t: number, dt: number) {
    this.euforia += (this.alvoEuforia - this.euforia) * Math.min(1, dt * 3);
    this.alvoEuforia *= Math.pow(0.6, dt);
    // Com muita gente, atualiza metade por quadro.
    this.quadro++;
    const e = this.euforia;
    for (let i = this.quadro & 1; i < this.ativos; i += 2) {
      const b = this.base[i];
      const pulo = Math.max(0, Math.sin(t * (7 + (i % 5)) + b.fase)) * 0.45 * e;
      const balanco = Math.sin(t * 1.7 + b.fase) * 0.04;
      this.p.set(b.x, b.y + pulo, b.z);
      this.q.setFromEuler(new THREE.Euler(0, b.ry, balanco * (1 + 4 * e)));
      this.m.compose(this.p, this.q, this.s);
      this.malha.setMatrixAt(i, this.m);
    }
    this.malha.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ cena

export class Cena {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 400);
  readonly rede = new Rede();
  readonly sol: THREE.DirectionalLight;
  torcida!: Torcida;
  qualidade: Qualidade = 2;
  /** Marcador do alvo no gol (só fora do versus). */
  readonly alvo: THREE.Group;
  /** Anel do tempo em volta da bola. */
  readonly anel: THREE.Group;
  readonly anelFecha: THREE.Mesh;
  readonly alvosTreino = new THREE.Group();

  constructor(readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    const s = this.scene;
    s.fog = new THREE.Fog('#bfe3ff', 90, 220);
    s.add(new THREE.HemisphereLight('#cfe9ff', '#4d8a3a', 1.6));
    this.sol = new THREE.DirectionalLight('#fff3d6', 2.4);
    this.sol.position.set(-14, 26, 18);
    this.sol.target.position.set(0, 0, 6);
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(1024, 1024);
    const sc = this.sol.shadow.camera;
    sc.left = -14;
    sc.right = 14;
    sc.top = 16;
    sc.bottom = -10;
    sc.near = 5;
    sc.far = 70;
    this.sol.shadow.bias = -0.0008;
    s.add(this.sol, this.sol.target);

    this.ceu();
    this.gramado();
    this.linhas();
    this.gol();
    this.placas();
    this.arquibancadas();
    this.scene.add(this.rede.grupo);

    // Alvo da mira
    this.alvo = new THREE.Group();
    const anelAlvo = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), new THREE.MeshBasicMaterial({ color: '#ffd23f', side: THREE.DoubleSide, depthTest: false }));
    const pontoAlvo = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: '#ffd23f', depthTest: false }));
    anelAlvo.renderOrder = pontoAlvo.renderOrder = 10;
    this.alvo.add(anelAlvo, pontoAlvo);
    this.alvo.position.z = 0.05;
    this.alvo.visible = false;
    s.add(this.alvo);

    // Anel do tempo (sempre de frente para a câmera)
    this.anel = new THREE.Group();
    const alvoTempo = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 40), new THREE.MeshBasicMaterial({ color: '#2fd46f', side: THREE.DoubleSide, depthTest: false, transparent: true }));
    this.anelFecha = new THREE.Mesh(new THREE.RingGeometry(0.255, 0.29, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, depthTest: false, transparent: true }));
    alvoTempo.renderOrder = this.anelFecha.renderOrder = 11;
    this.anel.add(alvoTempo, this.anelFecha);
    this.anel.visible = false;
    s.add(this.anel);

    // Alvos do treino
    for (const a of CONFIG.treino.alvos) {
      const g = new THREE.Group();
      const r = new THREE.Mesh(new THREE.RingGeometry(a.raio - 0.07, a.raio, 40), new THREE.MeshBasicMaterial({ color: a.pontos === 3 ? '#ffd23f' : '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
      const num = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.5),
        new THREE.MeshBasicMaterial({
          map: canvasTex(128, 128, (g2) => {
            g2.fillStyle = '#fff';
            g2.font = '900 96px system-ui';
            g2.textAlign = 'center';
            g2.textBaseline = 'middle';
            g2.fillText(String(a.pontos), 64, 70);
          }),
          transparent: true,
        }),
      );
      g.add(r, num);
      g.position.set(a.x, a.y, 0.04);
      this.alvosTreino.add(g);
    }
    this.alvosTreino.visible = false;
    s.add(this.alvosTreino);

    addEventListener('resize', () => this.redimensionar());
    this.redimensionar();
  }

  redimensionar() {
    const w = this.container.clientWidth || innerWidth;
    const h = this.container.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    // Telas estreitas: abre o campo de visão para o gol caber.
    this.camera.fov = this.camera.aspect < 1.3 ? 62 : 50;
    this.camera.updateProjectionMatrix();
  }

  setQualidade(q: Qualidade) {
    this.qualidade = q;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.renderer.setPixelRatio(q === 2 ? dpr : q === 1 ? Math.min(1, dpr) : Math.min(0.75, dpr));
    this.renderer.shadowMap.enabled = q > 0;
    this.sol.castShadow = q > 0;
    this.torcida.setQualidade(q);
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.needsUpdate = true;
    });
    this.redimensionar();
  }

  private ceu() {
    const geo = new THREE.SphereGeometry(300, 24, 12);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { topo: { value: new THREE.Color('#3d9bff') }, base: { value: new THREE.Color('#d6f0ff') } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 topo; uniform vec3 base; varying float h; void main(){ gl_FragColor = vec4(mix(base, topo, smoothstep(-0.05, 0.6, h)), 1.0); }',
    });
    this.scene.add(new THREE.Mesh(geo, mat));
    // Nuvens low-poly
    const nuvemMat = toon('#ffffff', { fog: false });
    for (let i = 0; i < 9; i++) {
      const n = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + Math.random() * 3, 0), nuvemMat);
        b.position.set(j * 5 - 7, Math.random() * 2, Math.random() * 3);
        n.add(b);
      }
      const ang = (i / 9) * Math.PI * 2 + Math.random();
      n.position.set(Math.cos(ang) * 170, 55 + Math.random() * 30, Math.sin(ang) * 170);
      n.lookAt(0, n.position.y, 0);
      this.scene.add(n);
    }
  }

  private gramado() {
    const tex = canvasTex(64, 512, (g) => {
      const faixas = 16;
      for (let i = 0; i < faixas; i++) {
        g.fillStyle = i % 2 ? '#3fae4f' : '#37a047';
        g.fillRect(0, (i * 512) / faixas, 64, 512 / faixas);
      }
      // um pouco de ruído
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,40,0'},0.05)`;
        g.fillRect(Math.random() * 64, Math.random() * 512, 1, 2);
      }
    });
    tex.magFilter = THREE.LinearFilter;
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(90, 112), new THREE.MeshLambertMaterial({ map: tex }));
    chao.rotation.x = -Math.PI / 2;
    chao.position.set(0, 0, 50);
    chao.receiveShadow = true;
    this.scene.add(chao);
    // Faixa de fora (pista)
    const pista = new THREE.Mesh(new THREE.PlaneGeometry(160, 180), new THREE.MeshLambertMaterial({ color: '#2f7a3c' }));
    pista.rotation.x = -Math.PI / 2;
    pista.position.set(0, -0.02, 50);
    pista.receiveShadow = true;
    this.scene.add(pista);
  }

  private linhas() {
    const mat = new THREE.MeshBasicMaterial({ color: '#f4f6f2' });
    const L = 0.12;
    const y = 0.012;
    const faixa = (x1: number, z1: number, x2: number, z2: number) => {
      const comp = Math.hypot(x2 - x1, z2 - z1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(comp + L, L), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(z2 - z1, x2 - x1);
      m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      this.scene.add(m);
    };
    const W = 34;
    faixa(-W, 0, W, 0); // linha de fundo
    faixa(-W, 0, -W, 105);
    faixa(W, 0, W, 105);
    faixa(-W, 52.5, W, 52.5); // meio
    const peq = MEIA + 5.5;
    faixa(-peq, 0, -peq, 5.5);
    faixa(peq, 0, peq, 5.5);
    faixa(-peq, 5.5, peq, 5.5);
    const gde = MEIA + 16.5;
    faixa(-gde, 0, -gde, 16.5);
    faixa(gde, 0, gde, 16.5);
    faixa(-gde, 16.5, gde, 16.5);
    // marca do pênalti (a "marca da cal")
    const marca = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), mat);
    marca.rotation.x = -Math.PI / 2;
    marca.position.set(0, y + 0.002, CONFIG.campo.distanciaMarca);
    this.scene.add(marca);
    // meia-lua: arco de raio 9,15 em volta da marca, só fora da área
    const ang = Math.acos((16.5 - 11) / 9.15);
    const arco = new THREE.Mesh(new THREE.RingGeometry(9.15 - L / 2, 9.15 + L / 2, 48, 1, Math.PI / 2 - ang, ang * 2), mat);
    arco.rotation.x = -Math.PI / 2;
    arco.rotation.z = Math.PI;
    arco.position.set(0, y, CONFIG.campo.distanciaMarca);
    this.scene.add(arco);
    const circ = new THREE.Mesh(new THREE.RingGeometry(9.15 - L / 2, 9.15 + L / 2, 64), mat);
    circ.rotation.x = -Math.PI / 2;
    circ.position.set(0, y, 52.5);
    this.scene.add(circ);
  }

  private gol() {
    const mat = toon('#ffffff');
    const poste = new THREE.CylinderGeometry(RT, RT, ALT + RT, 12);
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(poste, mat);
      p.position.set(s * (MEIA + RT), (ALT + RT) / 2, 0);
      p.castShadow = true;
      this.scene.add(p);
    }
    const trav = new THREE.Mesh(new THREE.CylinderGeometry(RT, RT, 2 * (MEIA + 2 * RT), 12), mat);
    trav.rotation.z = Math.PI / 2;
    trav.position.set(0, ALT + RT, 0);
    trav.castShadow = true;
    this.scene.add(trav);
  }

  private placas() {
    const marcas = [
      ['PASTEL DO ZÉ', '#ff5a4e', '#fff7d6'],
      ['FERRAGENS TROVÃO', '#2f6bff', '#ffffff'],
      ['AÇAÍ MAROLINHA', '#8a5cf6', '#ffe7ff'],
      ['GÁS FOGO AZUL', '#ffc21a', '#14305e'],
      ['BOLO DE ROLO DONA LIA', '#18c3b5', '#ffffff'],
      ['RÁDIO ARQUIBANCADA FM', '#10241b', '#ffd23f'],
      ['CHUTEIRA VELOZ', '#ff7a1a', '#ffffff'],
      ['MECÂNICA PÉ DE PANO', '#8fd61f', '#10241b'],
    ];
    const tex = marcas.map(([nome, fundo, letra]) =>
      canvasTex(512, 64, (g) => {
        g.fillStyle = fundo;
        g.fillRect(0, 0, 512, 64);
        g.fillStyle = letra;
        g.font = '900 38px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(nome, 256, 34, 490);
      }),
    );
    const geo = new THREE.BoxGeometry(8, 0.9, 0.2);
    const mats = tex.map((t) => [toon('#333'), toon('#333'), toon('#333'), toon('#333'), new THREE.MeshBasicMaterial({ map: t }), new THREE.MeshBasicMaterial({ map: t })]);
    let k = 0;
    // atrás do gol
    for (let x = -36; x <= 36; x += 8) {
      const p = new THREE.Mesh(geo, mats[k++ % mats.length]);
      p.position.set(x, 0.45, -4.6);
      this.scene.add(p);
    }
    // laterais
    for (const s of [-1, 1])
      for (let z = 0; z <= 72; z += 8) {
        const p = new THREE.Mesh(geo, mats[k++ % mats.length]);
        p.position.set(s * 38.5, 0.45, z + 4);
        p.rotation.y = (s * Math.PI) / 2;
        this.scene.add(p);
      }
    // fundo oposto
    for (let x = -36; x <= 36; x += 8) {
      const p = new THREE.Mesh(geo, mats[k++ % mats.length]);
      p.position.set(x, 0.45, 108);
      p.rotation.y = Math.PI;
      this.scene.add(p);
    }
  }

  private arquibancadas() {
    const lugares: { x: number; y: number; z: number; ry: number }[] = [];
    const degrauMat = [toon('#cfc8b8'), toon('#bfb7a6')];
    const assentoMat = toon('#33456b');
    const fileiras = 16;
    const passo = { y: 0.55, d: 0.95 };
    /**
     * Uma arquibancada reta: começa em `inicio`, cresce na direção `fora` (para trás e para cima),
     * se estende ao longo de `ao`, com comprimento `comp`. ry = para onde o público olha.
     */
    const bloco = (inicio: THREE.Vector3, fora: THREE.Vector3, ao: THREE.Vector3, comp: number, ry: number) => {
      for (let f = 0; f < fileiras; f++) {
        const centro = inicio.clone().addScaledVector(fora, f * passo.d).add(new THREE.Vector3(0, 1.2 + f * passo.y, 0));
        const degrau = new THREE.Mesh(new THREE.BoxGeometry(comp, 1.2 + f * passo.y, passo.d), degrauMat[f % 2]);
        degrau.position.copy(centro).add(new THREE.Vector3(0, -(1.2 + f * passo.y) / 2, 0));
        degrau.rotation.y = Math.atan2(ao.x, ao.z) - Math.PI / 2;
        this.scene.add(degrau);
        const assento = new THREE.Mesh(new THREE.BoxGeometry(comp, 0.12, 0.35), assentoMat);
        assento.position.copy(centro).add(new THREE.Vector3(0, 0.06, 0)).addScaledVector(fora, 0.2);
        assento.rotation.y = degrau.rotation.y;
        this.scene.add(assento);
        for (let a = -comp / 2 + 0.4; a < comp / 2 - 0.3; a += 0.62) {
          if (Math.random() < 0.12) continue; // cadeiras vazias
          const p = centro.clone().addScaledVector(ao, a + (Math.random() - 0.5) * 0.12).addScaledVector(fora, 0.12);
          lugares.push({ x: p.x, y: p.y, z: p.z, ry });
        }
      }
    };
    // Atrás do gol
    bloco(new THREE.Vector3(0, 0, -7.5), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), 64, 0);
    // Laterais
    bloco(new THREE.Vector3(-41, 0, 26), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), 58, Math.PI / 2);
    bloco(new THREE.Vector3(41, 0, 26), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 58, -Math.PI / 2);
    // Fundo oposto (aparece na câmera do goleiro)
    bloco(new THREE.Vector3(0, 0, 111), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), 64, Math.PI);
    // Refletores nos cantos
    const torreMat = toon('#9aa3ad');
    const luzMat = new THREE.MeshBasicMaterial({ color: '#fffbe0' });
    for (const [x, z] of [
      [-46, -12],
      [46, -12],
      [-46, 112],
      [46, 112],
    ]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 34, 6), torreMat);
      t.position.set(x, 17, z);
      const l = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.6), luzMat);
      l.position.set(x, 35, z);
      l.lookAt(0, 0, 50);
      this.scene.add(t, l);
    }
    // Embaralha: na qualidade baixa a torcida fica mais rala por igual, sem sumir uma arquibancada inteira.
    for (let i = lugares.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lugares[i], lugares[j]] = [lugares[j], lugares[i]];
    }
    this.torcida = new Torcida(lugares, ['#ff5a4e', '#2f6bff', '#ffc21a', '#ffffff', '#18c3b5', '#8a5cf6', '#ff8a3d', '#f2f2f2', '#2b2b2b']);
    this.scene.add(this.torcida.malha);
  }

  /** Muda as cores da torcida para as cores dos dois times (metade de cada + neutros). */
  pintarTorcida(corA: string, corB: string) {
    const m = this.torcida.malha;
    const c = new THREE.Color();
    const neutras = ['#ffffff', '#2b2b2b', '#f2f2f2'];
    for (let i = 0; i < m.count; i++) {
      const r = Math.random();
      c.set(r < 0.4 ? corA : r < 0.8 ? corB : neutras[(Math.random() * 3) | 0]);
      m.setColorAt(i, c);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  atualizar(t: number, dt: number) {
    this.rede.atualizar(dt);
    this.torcida.atualizar(t, dt);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
