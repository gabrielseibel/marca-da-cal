// Carrega a arte gerada no Blender (public/modelos): estádio com luz assada, jogadores, bola, torcida.

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface InfoArte {
  luz: { escala: number };
  /** Retângulo do chão coberto pela máscara de sombra: x0, z0, x1, z1. */
  chao: [number, number, number, number];
  /** Direção do sol (do chão para o sol) usada no bake. */
  sol: [number, number, number];
  lugares: number;
  /** Medidas do campo do estádio (linha a linha). */
  campo: { comprimento: number; largura: number };
}

export interface Recursos {
  estadio: GLTF;
  /** Jogador e goleiro no esqueleto do Mixamo, com todas as animações. */
  atleta: GLTF;
  bola: GLTF;
  torcedor: GLTF;
  luzEstadio: THREE.Texture;
  sombraChao: THREE.Texture;
  /** x, y, z, ry, sombra por lugar da torcida. */
  lugares: Float32Array;
  info: InfoArte;
}

const base = `${import.meta.env.BASE_URL}modelos/`;

export async function carregarRecursos(aoProgredir: (fracao: number) => void): Promise<Recursos> {
  const gerente = new THREE.LoadingManager();
  // Pesos aproximados (bytes) para a barra de progresso andar de forma honesta.
  const pesos: Record<string, number> = {
    'estadio.glb': 1884,
    'estadio_luz.webp': 930,
    'atleta.glb': 866,
    'bola.glb': 36,
    'torcedor.glb': 4,
    'campo_sombra.webp': 12,
    'lugares.bin': 264,
    'info.json': 1,
  };
  const total = Object.values(pesos).reduce((a, b) => a + b, 0);
  let feito = 0;
  const marcar = (nome: string) => {
    feito += pesos[nome] ?? 0;
    aoProgredir(Math.min(1, feito / total));
  };
  const gltf = new GLTFLoader(gerente);
  gltf.setMeshoptDecoder(MeshoptDecoder);
  const tex = new THREE.TextureLoader(gerente);
  const glb = (nome: string) =>
    gltf.loadAsync(base + nome).then((g) => {
      marcar(nome);
      return g;
    });
  const textura = (nome: string) =>
    tex.loadAsync(base + nome).then((t) => {
      marcar(nome);
      t.flipY = false; // mesma convenção de UV do glTF
      t.colorSpace = THREE.SRGBColorSpace;
      t.channel = 1; // segunda UV (lightmap)
      return t;
    });
  const binario = (nome: string) =>
    fetch(base + nome)
      .then((r) => {
        if (!r.ok) throw new Error(`Falha ao baixar ${nome}`);
        return r.arrayBuffer();
      })
      .then((b) => {
        marcar(nome);
        return b;
      });
  const [estadio, atleta, bola, torcedor, luzEstadio, sombraChao, bin, info] = await Promise.all([
    glb('estadio.glb'),
    glb('atleta.glb'),
    glb('bola.glb'),
    glb('torcedor.glb'),
    textura('estadio_luz.webp'),
    textura('campo_sombra.webp'),
    binario('lugares.bin'),
    binario('info.json').then((b) => JSON.parse(new TextDecoder().decode(b)) as InfoArte),
  ]);
  sombraChao.channel = 0;
  sombraChao.colorSpace = THREE.NoColorSpace;
  const q = new Int16Array(bin);
  const lugares = new Float32Array(q.length);
  for (let i = 0; i < q.length; i += 5) {
    lugares[i] = q[i] / 20;
    lugares[i + 1] = q[i + 1] / 20;
    lugares[i + 2] = q[i + 2] / 20;
    lugares[i + 3] = q[i + 3] / 1000;
    lugares[i + 4] = q[i + 4] / 1000;
  }
  return { estadio, atleta, bola, torcedor, luzEstadio, sombraChao, lugares, info };
}
