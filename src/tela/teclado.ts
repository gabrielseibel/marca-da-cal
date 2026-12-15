// Jogar sem celular: mouse para mirar e tocar na bola, ESPAÇO (segurar e soltar) para chutar, setas para mergulhar.

import * as THREE from 'three';
import { CONFIG } from '../jogo/config';
import { classificarEfeito, ROTULO_EFEITO } from '../jogo/chute';
import type { Zona, PontoGol, Contato } from '../jogo/tipos';
import type { Cena } from './cena';
import type { Hud } from './hud';

export type PapelTeclado = 'mira' | 'contato' | 'balance' | 'goleiro' | 'resultado' | null;

export interface AcoesTeclado {
  mirando(p: PontoGol): void;
  mirar(p: PontoGol): void;
  contato(c: Contato): void;
  /** instante = performance.now() */
  chutar(instante: number, forca: number): void;
  mergulhar(z: Zona, instante: number): void;
  paradinha(inicio: boolean, instante: number): void;
  proxima(): void;
}

const MEIA = CONFIG.campo.larguraGol / 2;
const ALT = CONFIG.campo.alturaGol;
const VEL_FORCA = 1.0; // força por segundo segurando ESPAÇO

export class ControleTeclado {
  papel: PapelTeclado = null;
  private ray = new THREE.Raycaster();
  private plano = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private segurando: number | null = null;
  private chutou = false;
  private pulou = false;
  private cimaEm: number | null = null;
  private timerCima: ReturnType<typeof setTimeout> | null = null;
  private forcaI: HTMLElement;

  constructor(
    private cena: Cena,
    private hud: Hud,
    private a: AcoesTeclado,
  ) {
    this.forcaI = hud.forcaEl.querySelector('i') as HTMLElement;
    const canvas = cena.renderer.domElement;
    canvas.addEventListener('pointermove', (e) => this.papel === 'mira' && this.pontoGol(e) && a.mirando(this.pontoGol(e)!));
    canvas.addEventListener('click', (e) => {
      if (this.papel !== 'mira') return;
      const p = this.pontoGol(e);
      if (p) a.mirar(p);
    });
    const bola = hud.bolaToque.querySelector('.bola') as HTMLElement;
    const ponto = hud.bolaToque.querySelector('.ponto') as HTMLElement;
    const previa = hud.bolaToque.querySelector('.previa') as HTMLElement;
    const lerContato = (e: PointerEvent | MouseEvent): Contato => {
      const r = bola.getBoundingClientRect();
      let cx = ((e.clientX - r.left) / r.width - 0.5) / 0.42;
      let cy = -((e.clientY - r.top) / r.height - 0.5) / 0.42;
      const d = Math.hypot(cx, cy);
      if (d > 1) {
        cx /= d;
        cy /= d;
      }
      return { cx, cy };
    };
    bola.addEventListener('pointermove', (e) => {
      const c = lerContato(e);
      ponto.hidden = false;
      ponto.style.left = `${50 + c.cx * 42}%`;
      ponto.style.top = `${50 - c.cy * 42}%`;
      previa.textContent = ROTULO_EFEITO[classificarEfeito(c, 0.7)] + (classificarEfeito(c, 0.3) === 'cavadinha' ? ' (fraco = cavadinha)' : '');
    });
    bola.addEventListener('click', (e) => this.papel === 'contato' && a.contato(lerContato(e)));
    addEventListener('keydown', (e) => this.tecla(e, true));
    addEventListener('keyup', (e) => this.tecla(e, false));
  }

  definirPapel(p: PapelTeclado) {
    if (p === this.papel) return;
    this.papel = p;
    this.hud.forcaEl.hidden = p !== 'balance';
    this.cena.renderer.domElement.style.cursor = p === 'mira' ? 'crosshair' : '';
    if (p === 'balance') {
      this.chutou = false;
      this.segurando = null;
      this.forcaI.style.left = '0%';
    }
    if (p === 'goleiro') this.pulou = false;
  }

  private pontoGol(e: MouseEvent): PontoGol | null {
    const r = this.cena.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.cena.camera);
    const p = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plano, p)) return null;
    if (Math.abs(p.x) > MEIA + 0.6 || p.y > ALT + 0.6 || p.y < -0.3) return null;
    return { x: Math.max(-MEIA + 0.12, Math.min(MEIA - 0.12, p.x)), y: Math.max(0.12, Math.min(ALT - 0.12, p.y)) };
  }

  /** Força atual enquanto ESPAÇO está pressionado. */
  forcaAtual(agora = performance.now()) {
    if (this.segurando === null) return 0;
    return Math.min(1.2, ((agora - this.segurando) / 1000) * VEL_FORCA);
  }

  atualizar() {
    if (this.papel === 'balance' && this.segurando !== null) this.forcaI.style.left = `${(this.forcaAtual() / 1.2) * 100}%`;
  }

  private tecla(e: KeyboardEvent, desceu: boolean) {
    const alvo = e.target as HTMLElement;
    if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'BUTTON') && e.code === 'Space') return;
    const agora = performance.now();
    if (this.papel === 'balance' && e.code === 'KeyP' && !e.repeat) {
      e.preventDefault();
      this.a.paradinha(desceu, agora);
      return;
    }
    if (this.papel === 'balance' && e.code === 'Space') {
      e.preventDefault();
      if (desceu && !e.repeat && this.segurando === null && !this.chutou) this.segurando = agora;
      if (!desceu && this.segurando !== null && !this.chutou) {
        this.chutou = true;
        const f = this.forcaAtual(agora);
        this.forcaI.style.left = `${(f / 1.2) * 100}%`;
        this.segurando = null;
        this.a.chutar(agora, f);
      }
      return;
    }
    if (this.papel === 'goleiro' && desceu && !e.repeat && !this.pulou) {
      const k = e.code;
      if (k === 'ArrowUp') {
        e.preventDefault();
        this.cimaEm = agora;
        this.timerCima = setTimeout(() => this.pular('meio-alto', this.cimaEm!), 110);
        return;
      }
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
        const alto = (this.cimaEm !== null && agora - this.cimaEm < 160) || e.shiftKey;
        if (this.timerCima) clearTimeout(this.timerCima);
        const lado = k === 'ArrowLeft' ? 'esq' : 'dir';
        this.pular(`${alto ? 'alto' : 'baixo'}-${lado}` as Zona, agora);
        return;
      }
      if (k === 'ArrowDown' || k === 'Space') {
        e.preventDefault();
        this.pular('meio', agora);
        return;
      }
    }
    if (!desceu && e.code === 'ArrowUp') this.cimaEm = null;
    if (this.papel === 'resultado' && desceu && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.a.proxima();
    }
  }

  private pular(z: Zona, instante: number) {
    if (this.pulou) return;
    this.pulou = true;
    this.cimaEm = null;
    if (this.timerCima) clearTimeout(this.timerCima);
    this.a.mergulhar(z, instante);
  }
}
