// Direção de câmera: atrás do batedor, atrás do goleiro, seguindo a bola, replay e visão aberta do estádio.

import * as THREE from 'three';

export type Plano = 'aberta' | 'batedor' | 'goleiro' | 'replay' | 'heroi';

export class Cameras {
  plano: Plano = 'aberta';
  private pos = new THREE.Vector3(0, 10, 30);
  private olhar = new THREE.Vector3(0, 1, 5);
  private tremor = 0;
  private tPlano = 0;
  /** Para onde olhar na comemoração. */
  heroi: THREE.Vector3 | null = null;

  constructor(private cam: THREE.PerspectiveCamera) {}

  definir(p: Plano, corte = true) {
    if (p === this.plano && !corte) return;
    const mudou = p !== this.plano;
    this.plano = p;
    this.tPlano = 0;
    if (corte && mudou) {
      const alvo = this.alvo(0, null);
      this.pos.copy(alvo.pos);
      this.olhar.copy(alvo.olhar);
    }
  }

  tremer(intensidade: number) {
    this.tremor = Math.max(this.tremor, intensidade);
  }

  private alvo(tReal: number, bola: THREE.Vector3 | null): { pos: THREE.Vector3; olhar: THREE.Vector3; taxa: number } {
    switch (this.plano) {
      case 'aberta': {
        const a = tReal * 0.05 + 0.6;
        return { pos: new THREE.Vector3(Math.sin(a) * 26, 11, 9 + Math.cos(a) * 26), olhar: new THREE.Vector3(0, 1.5, 5), taxa: 2 };
      }
      case 'batedor': {
        const base = { pos: new THREE.Vector3(1.0, 1.85, 16.6), olhar: new THREE.Vector3(0, 1.05, 0), taxa: 5 };
        if (bola && bola.z < 10.6) {
          // A bola saiu: corte rápido acompanhando
          const z = Math.max(bola.z + 6.5, 5.5);
          return { pos: new THREE.Vector3(bola.x * 0.35 + 0.7, 1.6 + bola.y * 0.25, z), olhar: new THREE.Vector3(bola.x * 0.6, 0.8 + bola.y * 0.5, Math.min(bola.z, 1) * 0.5), taxa: 6 };
        }
        return base;
      }
      case 'goleiro':
        return { pos: new THREE.Vector3(0, 1.9, -3.5), olhar: new THREE.Vector3(0, 0.95, 11), taxa: 5 };
      case 'replay': {
        const k = Math.min(1, this.tPlano / 3);
        const olhar = bola ? new THREE.Vector3(bola.x * 0.5, 0.9 + bola.y * 0.3, Math.max(-0.5, bola.z * 0.45)) : new THREE.Vector3(0, 1, 2);
        return { pos: new THREE.Vector3(8.2 - k * 1.4, 1.35, 4.6 - k * 1.2), olhar, taxa: 3 };
      }
      case 'heroi': {
        const h = this.heroi ?? new THREE.Vector3(0, 1, 6);
        const lado = h.z < 3 ? -1 : 1;
        return { pos: new THREE.Vector3(h.x + 2.2, 1.7, h.z + lado * 4.2), olhar: new THREE.Vector3(h.x, 1.1, h.z), taxa: 1.5 };
      }
    }
  }

  atualizar(dt: number, tReal: number, bola: THREE.Vector3 | null) {
    this.tPlano += dt;
    const a = this.alvo(tReal, bola);
    const k = 1 - Math.exp(-a.taxa * dt);
    this.pos.lerp(a.pos, k);
    this.olhar.lerp(a.olhar, k);
    this.cam.position.copy(this.pos);
    if (this.tremor > 0.001) {
      const t = this.tremor;
      this.cam.position.x += (Math.random() - 0.5) * 0.12 * t;
      this.cam.position.y += (Math.random() - 0.5) * 0.12 * t;
      this.tremor *= Math.exp(-dt * 7);
    }
    this.cam.lookAt(this.olhar);
  }
}
