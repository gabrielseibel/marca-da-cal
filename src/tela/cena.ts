// Cena do estádio: arte do Blender com luz assada, céu físico, gramado em shader, placas de LED,
// torcida instanciada (animada na GPU) e pós-processamento leve com níveis de qualidade.

import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CONFIG } from '../jogo/config';
import type { Recursos } from './recursos';

const MEIA = CONFIG.campo.larguraGol / 2;
const ALT = CONFIG.campo.alturaGol;
const RT = CONFIG.campo.raioTrave;

export const PROF_REDE_CHAO = 2.0;
export const PROF_REDE_TOPO = 1.1;

export type Qualidade = 0 | 1 | 2; // 2 = alta, 0 = econômica

function canvasTex(w: number, h: number, desenhar: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  desenhar(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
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
      g.strokeStyle = 'rgba(245,245,240,1)';
      g.lineWidth = 5;
      // malha em losango, como rede de verdade
      for (let i = -256; i <= 512; i += 32) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 256, 256);
        g.stroke();
        g.beginPath();
        g.moveTo(i + 256, 0);
        g.lineTo(i, 256);
        g.stroke();
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = (rx: number, ry: number) => {
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(rx, ry);
      return new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, depthWrite: true });
    };
    const L = CONFIG.campo.larguraGol;
    const inclinacao = Math.hypot(PROF_REDE_CHAO - PROF_REDE_TOPO, ALT);
    const geo = new THREE.PlaneGeometry(L, inclinacao, 28, 10);
    this.fundo = new THREE.Mesh(geo, mat(L / 0.3, inclinacao / 0.3));
    this.fundo.position.set(0, ALT / 2, -(PROF_REDE_CHAO + PROF_REDE_TOPO) / 2);
    this.fundo.rotation.x = Math.atan2(PROF_REDE_CHAO - PROF_REDE_TOPO, ALT);
    this.base = Float32Array.from(geo.attributes.position.array as Float32Array);
    this.grupo.add(this.fundo);
    const teto = new THREE.Mesh(new THREE.PlaneGeometry(L, PROF_REDE_TOPO), mat(L / 0.3, PROF_REDE_TOPO / 0.3));
    teto.rotation.x = -Math.PI / 2;
    teto.position.set(0, ALT, -PROF_REDE_TOPO / 2);
    this.grupo.add(teto);
    for (const s of [-1, 1]) {
      const forma = new THREE.Shape();
      forma.moveTo(0, 0);
      forma.lineTo(-PROF_REDE_CHAO, 0);
      forma.lineTo(-PROF_REDE_TOPO, ALT);
      forma.lineTo(0, ALT);
      forma.closePath();
      const g = new THREE.ShapeGeometry(forma);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.3, pos.getY(i) / 0.3);
      const m = new THREE.Mesh(g, mat(1, 1));
      m.rotation.y = -Math.PI / 2;
      m.position.x = s * (MEIA + RT);
      this.grupo.add(m);
    }
    const ferro = new THREE.MeshStandardMaterial({ color: '#e8eaee', roughness: 0.35, metalness: 0.2 });
    const tubo = (a: THREE.Vector3, b: THREE.Vector3) => {
      const d = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, d.length(), 8), ferro);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      m.castShadow = true;
      this.grupo.add(m);
    };
    for (const s of [-1, 1]) {
      tubo(new THREE.Vector3(s * (MEIA + RT), ALT, -PROF_REDE_TOPO), new THREE.Vector3(s * (MEIA + RT), 0, -PROF_REDE_CHAO));
      tubo(new THREE.Vector3(s * (MEIA + RT), ALT, 0), new THREE.Vector3(s * (MEIA + RT), ALT, -PROF_REDE_TOPO));
    }
    tubo(new THREE.Vector3(-(MEIA + RT), 0.02, -PROF_REDE_CHAO), new THREE.Vector3(MEIA + RT, 0.02, -PROF_REDE_CHAO));
    tubo(new THREE.Vector3(-(MEIA + RT), ALT, -PROF_REDE_TOPO), new THREE.Vector3(MEIA + RT, ALT, -PROF_REDE_TOPO));
  }

  estufar(x: number, y: number, intensidade: number) {
    this.impacto.u = x;
    this.impacto.v = y;
    this.impacto.amp = 0;
    this.impacto.vel = 2.6 * Math.max(0.3, intensidade);
  }

  atualizar(dt: number) {
    const im = this.impacto;
    if (Math.abs(im.amp) < 1e-4 && Math.abs(im.vel) < 1e-4) return;
    const k = 90,
      c = 7;
    im.vel += (-k * im.amp - c * im.vel) * dt;
    im.amp += im.vel * dt;
    const pos = this.fundo.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const yLocal = im.v - ALT / 2;
    for (let i = 0; i < pos.count; i++) {
      const bx = this.base[i * 3],
        by = this.base[i * 3 + 1];
      const d2 = (bx - im.u) ** 2 + (by - yLocal) ** 2 * 1.4;
      arr[i * 3 + 2] = this.base[i * 3 + 2] - im.amp * Math.exp(-d2 / 1.1);
    }
    pos.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ torcida (instanciada, animada no shader)

class Torcida {
  readonly malha: THREE.InstancedMesh;
  private uni = { uTempo: { value: 0 }, uEuforia: { value: 0 } };
  private euforia = 0;
  private alvoEuforia = 0;
  private aCor: THREE.InstancedBufferAttribute;
  readonly total: number;

  constructor(modelo: THREE.Object3D, lugares: Float32Array) {
    let geo: THREE.BufferGeometry | null = null;
    modelo.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !geo) geo = (o as THREE.Mesh).geometry.clone();
    });
    const g = geo! as THREE.BufferGeometry;
    g.setAttribute('aRegiao', g.getAttribute('color'));
    g.deleteAttribute('color');
    const n = lugares.length / 5;
    this.total = n;
    const cores = new Float32Array(n * 3);
    const dados = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      dados.set([Math.random() * 6.28, Math.random(), lugares[i * 5 + 4], Math.random()], i * 4);
    }
    this.aCor = new THREE.InstancedBufferAttribute(cores, 3);
    g.setAttribute('aCor', this.aCor);
    g.setAttribute('aDados', new THREE.InstancedBufferAttribute(dados, 4));
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 aRegiao; attribute vec3 aCor; attribute vec4 aDados;
          uniform float uTempo; uniform float uEuforia; varying vec3 vCorT;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float fase = aDados.x;
          float ex = uEuforia * (0.55 + 0.45 * fract(aDados.w * 7.13));
          if (aRegiao.g > 0.5) {
            float s = transformed.x > 0.0 ? 1.0 : -1.0;
            float ang = s * ex * (2.4 + 0.35 * sin(uTempo * 8.0 + fase));
            vec2 piv = vec2(s * 0.26, 1.2);
            vec2 o = transformed.xy - piv;
            float c = cos(ang), sn = sin(ang);
            transformed.xy = piv + vec2(o.x * c - o.y * sn, o.x * sn + o.y * c);
          }
          transformed.y += max(0.0, sin(uTempo * (6.5 + fract(aDados.w * 3.0) * 3.0) + fase)) * 0.38 * ex;
          transformed.x += sin(uTempo * 1.3 + fase) * 0.025;
          vec3 pele = mix(vec3(0.85, 0.55, 0.38), vec3(0.18, 0.09, 0.05), aDados.y);
          vec3 escuro = mix(vec3(0.015), vec3(0.06, 0.05, 0.07), fract(aDados.w * 11.0));
          vCorT = aRegiao.r > 0.5 ? aCor : (aRegiao.b > 0.5 ? pele : escuro);
          vCorT *= aDados.z;`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vCorT;`)
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vCorT, opacity );');
    };
    this.malha = new THREE.InstancedMesh(g, mat, n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.set(lugares[i * 5], lugares[i * 5 + 1], lugares[i * 5 + 2]);
      q.setFromEuler(e.set(0, lugares[i * 5 + 3] + (Math.random() - 0.5) * 0.4, 0));
      const k = 0.92 + Math.random() * 0.14;
      s.set(k, k * (0.94 + Math.random() * 0.12), k);
      this.malha.setMatrixAt(i, m.compose(p, q, s));
    }
    this.malha.frustumCulled = false;
    this.pintar('#ff5a4e', '#2f6bff');
  }

  pintar(corA: string, corB: string) {
    const c = new THREE.Color();
    const neutras = ['#f2f2f2', '#202226', '#e8e1d0', '#8899aa'];
    const cinza = new THREE.Color();
    const arr = this.aCor.array as Float32Array;
    for (let i = 0; i < this.total; i++) {
      const r = Math.random();
      c.set(r < 0.42 ? corA : r < 0.84 ? corB : neutras[(Math.random() * neutras.length) | 0]);
      // camisas de tecidos e tons diferentes: menos saturado e com variação de brilho
      c.lerp(cinza.setScalar((c.r + c.g + c.b) / 3), 0.3);
      c.multiplyScalar(0.5 + Math.random() * 0.35);
      arr.set([c.r, c.g, c.b], i * 3);
    }
    this.aCor.needsUpdate = true;
  }

  agitar(nivel: number) {
    this.alvoEuforia = nivel;
  }

  setQualidade(q: Qualidade) {
    this.malha.count = Math.floor(this.total * (q === 2 ? 1 : q === 1 ? 0.65 : 0.35));
  }

  atualizar(t: number, dt: number) {
    this.euforia += (this.alvoEuforia - this.euforia) * Math.min(1, dt * 3);
    this.alvoEuforia *= Math.pow(0.6, dt);
    this.uni.uTempo.value = t;
    this.uni.uEuforia.value = Math.max(0.04, this.euforia);
  }
}

// ------------------------------------------------------------------ gramado (shader)

const GLSL_GRAMADO = `
uniform sampler2D uSombra; uniform vec4 uChao; uniform float uComp; uniform float uLarg;
varying vec3 vMundo;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float traco(vec2 p, vec2 a, vec2 b, float w){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float d = length(pa - ba * h); float aa = fwidth(d) * 1.3 + 1e-4; return 1.0 - smoothstep(w * 0.5 - aa, w * 0.5 + aa, d); }
float anel(vec2 p, vec2 c, float r, float w){ float d = abs(length(p - c) - r); float aa = fwidth(d) * 1.3 + 1e-4; return 1.0 - smoothstep(w * 0.5 - aa, w * 0.5 + aa, d); }
float disco(vec2 p, vec2 c, float r){ float d = length(p - c); float aa = min(fwidth(d) * 0.6, r * 0.5) + 1e-4; return 1.0 - smoothstep(r - aa, r + aa, d); }
float linhas(vec2 p){
  float w = 0.12; float L = 0.0; float hw = uLarg * 0.5; float C = uComp;
  L = max(L, traco(p, vec2(-hw, 0.0), vec2(hw, 0.0), w));
  L = max(L, traco(p, vec2(-hw, C), vec2(hw, C), w));
  L = max(L, traco(p, vec2(-hw, 0.0), vec2(-hw, C), w));
  L = max(L, traco(p, vec2(hw, 0.0), vec2(hw, C), w));
  L = max(L, traco(p, vec2(-hw, C * 0.5), vec2(hw, C * 0.5), w));
  for (int k = 0; k < 2; k++) {
    float z0 = k == 0 ? 0.0 : C; float sz = k == 0 ? 1.0 : -1.0;
    L = max(L, traco(p, vec2(-9.16, z0), vec2(-9.16, z0 + sz * 5.5), w));
    L = max(L, traco(p, vec2(9.16, z0), vec2(9.16, z0 + sz * 5.5), w));
    L = max(L, traco(p, vec2(-9.16, z0 + sz * 5.5), vec2(9.16, z0 + sz * 5.5), w));
    L = max(L, traco(p, vec2(-20.16, z0), vec2(-20.16, z0 + sz * 16.5), w));
    L = max(L, traco(p, vec2(20.16, z0), vec2(20.16, z0 + sz * 16.5), w));
    L = max(L, traco(p, vec2(-20.16, z0 + sz * 16.5), vec2(20.16, z0 + sz * 16.5), w));
    vec2 marca = vec2(0.0, z0 + sz * 11.0);
    L = max(L, disco(p, marca, 0.13));
    if ((p.y - (z0 + sz * 16.5)) * sz > 0.0) L = max(L, anel(p, marca, 9.15, w));
    for (int c = 0; c < 2; c++) {
      vec2 canto = vec2(c == 0 ? -hw : hw, z0);
      if ((p.y - z0) * sz > 0.0 && abs(p.x) < hw) L = max(L, anel(p, canto, 1.0, w));
    }
  }
  L = max(L, anel(p, vec2(0.0, C * 0.5), 9.15, w));
  L = max(L, disco(p, vec2(0.0, C * 0.5), 0.15));
  return L;
}
vec3 corGramado(vec2 p){
  float hw = uLarg * 0.5;
  bool campo = abs(p.x) < hw + 4.0 && p.y > -5.0 && p.y < uComp + 5.0;
  float n = ruido(p * 0.7) * 0.45 + ruido(p * 3.3) * 0.33 + ruido(p * 14.0) * 0.22;
  if (!campo) return vec3(0.06, 0.15, 0.055) * (0.85 + 0.3 * n);
  float faixa = mod(floor(p.y / (uComp / 20.0)), 2.0);
  float faixa2 = mod(floor((p.x + hw) / 6.8), 2.0);
  vec3 cor = mix(vec3(0.1, 0.3, 0.075), vec3(0.078, 0.245, 0.06), faixa);
  cor *= 1.0 + (faixa2 - 0.5) * 0.05;
  cor *= 0.86 + 0.28 * n;
  cor *= 0.93 + 0.14 * ruido(p * 0.045);
  // desgaste na marca do pênalti e na pequena área
  float gasto = exp(-pow(length(p - vec2(0.0, 11.0)) / 1.4, 2.0)) * 0.5 + exp(-pow(length((p - vec2(0.0, 2.0)) * vec2(0.25, 0.6)) / 1.2, 2.0)) * 0.35;
  cor = mix(cor, vec3(0.3, 0.26, 0.16) * (0.8 + 0.4 * n), clamp(gasto, 0.0, 0.6));
  return mix(cor, vec3(0.78, 0.8, 0.77), linhas(p) * 0.9);
}
`;

// ------------------------------------------------------------------ placas de LED

/** Paródias de marcas reais (só o nome trocado, nas cores da original; nenhum logotipo). */
const MARCAS: [string, string, string][] = [
  ['COCA-COLAPSO', '#e41b23', '#ffffff'],
  ['ABIBAS', '#111111', '#ffffff'],
  ['MÉQUI DONALDO', '#da291c', '#ffc72c'],
  ['NUNCABANK', '#820ad1', '#ffffff'],
  ['IFOME', '#ea1d2c', '#ffffff'],
  ['RED BOI · TE DÁ CHIFRES', '#1d2c6b', '#ffcc00'],
  ['NETFLOPS', '#000000', '#e50914'],
  ['BRADESCONTO', '#cc092f', '#ffffff'],
  ['MERCADO LIVRAI-NOS', '#ffe600', '#2d3277'],
];

class PlacasLed {
  readonly grupo = new THREE.Group();
  private texturas: THREE.CanvasTexture[] = [];

  constructor(comp: number, larg: number) {
    // Uma fita com todas as marcas; cada placa mostra um pedaço e a fita rola devagar.
    const tex = canvasTex(4096, 128, (g) => {
      const w = 4096 / MARCAS.length;
      MARCAS.forEach(([nome, fundo, letra], i) => {
        const gr = g.createLinearGradient(0, 0, 0, 128);
        gr.addColorStop(0, fundo);
        gr.addColorStop(1, new THREE.Color(fundo).multiplyScalar(0.7).getStyle());
        g.fillStyle = gr;
        g.fillRect(i * w, 0, w, 128);
        g.fillStyle = letra;
        // Fonte do maior tamanho que cabe na placa (nomes longos ficam menores, sem espremer)
        let tam = 72;
        g.font = `900 ${tam}px system-ui, sans-serif`;
        while (tam > 40 && g.measureText(nome).width > w - 40) g.font = `900 ${(tam -= 4)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(nome, i * w + w / 2, 68, w - 30);
      });
      // linhas de LED
      g.fillStyle = 'rgba(0,0,0,0.22)';
      for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 4096, 1);
    });
    tex.wrapS = THREE.RepeatWrapping;
    const placa = (x: number, z: number, ry: number, comp: number, deslocamento: number) => {
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(comp / 64, 1);
      t.offset.x = deslocamento;
      this.texturas.push(t);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(comp, 0.9), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) }));
      face.position.set(x, 0.5, z);
      face.rotation.y = ry;
      const caixa = new THREE.Mesh(new THREE.BoxGeometry(comp, 1.0, 0.25), new THREE.MeshLambertMaterial({ color: '#15181c' }));
      caixa.position.set(x, 0.5, z);
      caixa.rotation.y = ry;
      caixa.translateZ(-0.14);
      this.grupo.add(face, caixa);
    };
    const hw = larg / 2;
    placa(0, -4.6, 0, larg + 8, 0);
    placa(0, comp + 4.6, Math.PI, larg + 8, 0.3);
    placa(-(hw + 3.8), comp / 2, Math.PI / 2, comp + 6, 0.55);
    placa(hw + 3.8, comp / 2, -Math.PI / 2, comp + 6, 0.8);
  }

  atualizar(dt: number) {
    for (const t of this.texturas) t.offset.x = (t.offset.x + dt * 0.012) % 1;
  }
}

// ------------------------------------------------------------------ cena

export class Cena {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 600);
  readonly rede = new Rede();
  readonly sol: THREE.DirectionalLight;
  readonly torcida: Torcida;
  readonly placas: PlacasLed;
  qualidade: Qualidade = 2;
  readonly alvo: THREE.Group;
  readonly anel: THREE.Group;
  readonly anelFecha: THREE.Mesh;
  readonly alvosTreino = new THREE.Group();
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private telaoTex: THREE.CanvasTexture;
  private telaoTexto = '';
  private ceu: Sky;
  private estadioRaiz: THREE.Object3D | null = null;

  constructor(
    readonly container: HTMLElement,
    r: Recursos,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // ACES com exposição mais baixa: contraste bom sem estourar o gramado e as camisas
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    container.appendChild(this.renderer.domElement);

    const s = this.scene;
    const dirSol = new THREE.Vector3(...r.info.sol).normalize();
    s.fog = new THREE.Fog('#c9dcec', 220, 700);

    // Céu físico (com nuvens) + mapa de ambiente para os reflexos.
    // O shader do céu sai em HDR bem alto; atenuamos para o bloom não "lavar" a imagem.
    const fazerCeu = () => {
      const c = new Sky();
      c.scale.setScalar(1000);
      const u = c.material.uniforms;
      u.turbidity.value = 4;
      u.rayleigh.value = 1.2;
      u.mieCoefficient.value = 0.004;
      u.mieDirectionalG.value = 0.8;
      u.cloudCoverage.value = 0.32;
      u.cloudDensity.value = 0.45;
      u.sunPosition.value.copy(dirSol);
      c.material.fragmentShader = c.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * 0.22, 1.0 );');
      c.material.needsUpdate = true;
      return c;
    };
    this.ceu = fazerCeu();
    s.add(this.ceu);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const cenaCeu = new THREE.Scene();
    cenaCeu.add(fazerCeu());
    s.environment = pmrem.fromScene(cenaCeu, 0.02).texture;
    s.environmentIntensity = 0.4;
    pmrem.dispose();

    s.add(new THREE.HemisphereLight('#c3d8ee', '#3a4a30', 0.6));
    this.sol = new THREE.DirectionalLight('#fff2de', 2.4);
    this.sol.position.copy(dirSol).multiplyScalar(60).add(new THREE.Vector3(0, 0, 6));
    this.sol.target.position.set(0, 0, 6);
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(2048, 2048);
    const sc = this.sol.shadow.camera;
    sc.left = -13;
    sc.right = 13;
    sc.top = 14;
    sc.bottom = -12;
    sc.near = 20;
    sc.far = 110;
    this.sol.shadow.bias = -0.0003;
    this.sol.shadow.normalBias = 0.02;
    this.sol.shadow.radius = 3;
    s.add(this.sol, this.sol.target);

    this.placas = new PlacasLed(r.info.campo.comprimento, r.info.campo.largura);
    this.estadio(r);
    this.chao(r);
    this.gol();
    s.add(this.rede.grupo, this.placas.grupo);
    this.torcida = new Torcida(r.torcedor.scene, r.lugares);
    s.add(this.torcida.malha);

    // Telão com o placar
    this.telaoTex = canvasTex(1024, 368, () => {});
    // Os dois telões do estádio (atrás de cada gol, a 44 m de altura) mostram o placar
    const matTelao = new THREE.MeshBasicMaterial({ map: this.telaoTex, color: new THREE.Color(1.5, 1.5, 1.5) });
    for (const [z, ry] of [
      [-73.3, 0],
      [182.5, Math.PI],
    ] as const) {
      const telao = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 7.6), matTelao);
      telao.position.set(4.8, 43.9, z);
      telao.rotation.y = ry;
      s.add(telao);
    }
    this.telao('MARCA DA CAL', 'bem-vindo!');

    // Alvo da mira
    this.alvo = new THREE.Group();
    const corAlvo = new THREE.Color(2.2, 1.7, 0.3);
    const anelAlvo = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 40), new THREE.MeshBasicMaterial({ color: corAlvo, side: THREE.DoubleSide, depthTest: false, toneMapped: false }));
    const pontoAlvo = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), new THREE.MeshBasicMaterial({ color: corAlvo, depthTest: false, toneMapped: false }));
    anelAlvo.renderOrder = pontoAlvo.renderOrder = 10;
    this.alvo.add(anelAlvo, pontoAlvo);
    this.alvo.position.z = 0.05;
    this.alvo.visible = false;
    s.add(this.alvo);

    // Anel do tempo
    this.anel = new THREE.Group();
    const alvoTempo = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.3, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.0, 0.8), side: THREE.DoubleSide, depthTest: false, transparent: true, toneMapped: false }),
    );
    this.anelFecha = new THREE.Mesh(new THREE.RingGeometry(0.255, 0.29, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, depthTest: false, transparent: true, toneMapped: false }));
    alvoTempo.renderOrder = this.anelFecha.renderOrder = 11;
    this.anel.add(alvoTempo, this.anelFecha);
    this.anel.visible = false;
    s.add(this.anel);

    for (const a of CONFIG.treino.alvos) {
      const g = new THREE.Group();
      const rr = new THREE.Mesh(
        new THREE.RingGeometry(a.raio - 0.07, a.raio, 48),
        new THREE.MeshBasicMaterial({ color: a.pontos === 3 ? new THREE.Color(2, 1.6, 0.3) : new THREE.Color(1.6, 1.6, 1.6), side: THREE.DoubleSide, transparent: true, opacity: 0.95, toneMapped: false }),
      );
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
          toneMapped: false,
        }),
      );
      g.add(rr, num);
      g.position.set(a.x, a.y, 0.04);
      this.alvosTreino.add(g);
    }
    this.alvosTreino.visible = false;
    s.add(this.alvosTreino);

    // Pós-processamento: MSAA no render target, bloom leve, vinheta e saída com tone mapping
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(s, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.45, 1.4);
    this.composer.addPass(this.bloom);
    this.composer.addPass(
      new ShaderPass({
        uniforms: { tDiffuse: { value: null }, forca: { value: 0.32 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'uniform sampler2D tDiffuse; uniform float forca; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; c.rgb *= 1.0 - forca * dot(d, d) * 1.6; gl_FragColor = c; }',
      }),
    );
    this.composer.addPass(new OutputPass());

    addEventListener('resize', () => this.redimensionar());
    this.redimensionar();
  }

  private estadio(r: Recursos) {
    // O estádio tem só a UV do lightmap (canal 0); as cadeiras têm a da textura (0) e a do lightmap (1).
    const luz1 = r.luzEstadio;
    luz1.anisotropy = 4;
    const luz0 = luz1.clone();
    luz0.channel = 0;
    luz0.needsUpdate = true;
    const intensidade = Math.PI * 0.85;
    r.estadio.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const luz = m.geometry.getAttribute('uv1') ? luz1 : luz0;
      const trocar = (mat: THREE.Material) => {
        const orig = mat as THREE.MeshStandardMaterial;
        const nome = orig.name;
        if (nome === 'luz') return new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.6), toneMapped: false });
        if (nome === 'telao') return new THREE.MeshBasicMaterial({ color: '#0b0e12' });
        if (orig.map) {
          orig.map.anisotropy = 8;
          orig.map.magFilter = THREE.LinearFilter;
        }
        const base = orig.color.clone();
        if (nome === 'vidro') base.multiplyScalar(1.4);
        return new THREE.MeshBasicMaterial({ name: nome, color: base, map: orig.map ?? null, lightMap: luz, lightMapIntensity: intensidade });
      };
      m.material = Array.isArray(m.material) ? m.material.map(trocar) : trocar(m.material);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    });
    this.scene.add(r.estadio.scene);
    this.estadioRaiz = r.estadio.scene;
  }

  private chao(r: Recursos) {
    const [x0, z0, x1, z1] = r.info.chao;
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    geo.rotateX(-Math.PI / 2);
    geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSombra = { value: r.sombraChao };
      sh.uniforms.uChao = { value: new THREE.Vector4(x0, z0, x1, z1) };
      sh.uniforms.uComp = { value: r.info.campo.comprimento };
      sh.uniforms.uLarg = { value: r.info.campo.largura };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_GRAMADO).replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        `vec2 pc = vMundo.xz;
         vec2 uvS = (pc - uChao.xy) / (uChao.zw - uChao.xy);
         float sombraBake = pow(texture2D(uSombra, uvS).r, 2.2);
         vec4 diffuseColor = vec4(corGramado(pc) * mix(0.42, 1.0, sombraBake), opacity);`,
      );
    };
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    this.scene.add(m);
  }

  private gol() {
    const mat = new THREE.MeshStandardMaterial({ color: '#f6f7f8', roughness: 0.3, metalness: 0.1 });
    const poste = new THREE.CylinderGeometry(RT, RT, ALT + RT, 16);
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(poste, mat);
      p.position.set(s * (MEIA + RT), (ALT + RT) / 2, 0);
      p.castShadow = true;
      this.scene.add(p);
    }
    const trav = new THREE.Mesh(new THREE.CylinderGeometry(RT, RT, 2 * (MEIA + 2 * RT), 16), mat);
    trav.rotation.z = Math.PI / 2;
    trav.position.set(0, ALT + RT, 0);
    trav.castShadow = true;
    this.scene.add(trav);
  }

  /** Mostra duas linhas no telão (placar, nomes…). */
  telao(linha1: string, linha2: string) {
    const texto = linha1 + '|' + linha2;
    if (texto === this.telaoTexto) return;
    this.telaoTexto = texto;
    const c = this.telaoTex.image as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 0, 0, c.height);
    gr.addColorStop(0, '#0d2a1f');
    gr.addColorStop(1, '#06140f');
    g.fillStyle = gr;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#ffd23f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 120px system-ui, sans-serif';
    g.fillText(linha1, c.width / 2, 130, c.width - 60);
    g.fillStyle = '#f6f3e8';
    g.font = '800 80px system-ui, sans-serif';
    g.fillText(linha2, c.width / 2, 270, c.width - 60);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < c.height; y += 4) g.fillRect(0, y, c.width, 1);
    this.telaoTex.needsUpdate = true;
  }

  redimensionar() {
    const w = this.container.clientWidth || innerWidth;
    const h = this.container.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.fov = this.camera.aspect < 1.3 ? 62 : 50;
    this.camera.updateProjectionMatrix();
  }

  setQualidade(q: Qualidade) {
    this.qualidade = q;
    const dpr = devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 2 ? Math.min(1.5, dpr) : q === 1 ? Math.min(1, dpr) : Math.min(0.75, dpr));
    this.bloom.enabled = q === 2;
    this.renderer.shadowMap.enabled = q > 0;
    this.sol.castShadow = q > 0;
    if (q === 1) {
      this.sol.shadow.mapSize.set(1024, 1024);
      this.sol.shadow.map?.dispose();
      this.sol.shadow.map = null;
    }
    this.torcida.setQualidade(q);
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    });
    this.redimensionar();
  }

  /** Esconde o que pesa (estádio e torcida) para os testes automáticos sem placa de vídeo. */
  modoTeste() {
    this.torcida.malha.visible = false;
    this.estadioRaiz?.traverse((o) => (o.visible = false));
    this.renderer.shadowMap.enabled = false;
    this.bloom.enabled = false;
  }

  pintarTorcida(corA: string, corB: string) {
    this.torcida.pintar(corA, corB);
  }

  atualizar(t: number, dt: number) {
    this.ceu.material.uniforms.time.value = t;
    this.rede.atualizar(dt);
    this.torcida.atualizar(t, dt);
    this.placas.atualizar(dt);
  }

  render() {
    this.composer.render();
  }
}
