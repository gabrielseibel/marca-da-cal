// Transportes: PeerJS (WebRTC, de verdade) e BroadcastChannel (?rede=local, para testar em duas abas).
// A tela é o "anfitrião" e cada celular abre um "canal" com ela.

import { CONFIG } from '../jogo/config';

export interface Canal {
  readonly id: string;
  enviar(m: unknown): void;
  aoReceber(cb: (m: unknown) => void): void;
  aoFechar(cb: () => void): void;
  fechar(): void;
  readonly aberto: boolean;
}

export interface Anfitriao {
  readonly codigo: string;
  aoConectar(cb: (c: Canal) => void): void;
  /** Problema com o servidor de sinalização (o PeerJS perdeu o broker etc.). */
  aoErro(cb: (msg: string) => void): void;
  encerrar(): void;
}

export type TipoRede = 'peer' | 'local';

/** Letras sem ambiguidade (sem O/0 e I/1). */
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function gerarCodigo(r: () => number = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += LETRAS[Math.floor(r() * LETRAS.length)];
  return s;
}
export const codigoValido = (c: string) => new RegExp(`^[${LETRAS}]{4}$`).test(c);

export const idDaSala = (codigo: string) => `marcadacal-${codigo}`;

export function tipoRedeDaUrl(): TipoRede {
  return new URLSearchParams(location.search).get('rede') === 'local' ? 'local' : 'peer';
}

export const ERRO_CONEXAO = 'Não deu para conectar. Tente com o celular e o PC na mesma rede Wi-Fi.';

// ------------------------------------------------------------------ ICE / TURN

function configIce(): RTCConfiguration {
  const servidores: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  // TURN opcional (desligado por padrão): VITE_TURN_URL, VITE_TURN_USUARIO, VITE_TURN_SENHA
  const url = import.meta.env.VITE_TURN_URL as string | undefined;
  if (url) {
    servidores.push({
      urls: url.split(',').map((s) => s.trim()),
      username: import.meta.env.VITE_TURN_USUARIO as string | undefined,
      credential: import.meta.env.VITE_TURN_SENHA as string | undefined,
    });
  }
  return { iceServers: servidores };
}

// ------------------------------------------------------------------ Canal genérico

class CanalBase implements Canal {
  private recebe: ((m: unknown) => void)[] = [];
  private fecha: (() => void)[] = [];
  aberto = true;
  constructor(
    readonly id: string,
    private _enviar: (m: unknown) => void,
    private _fechar: () => void,
  ) {}
  enviar(m: unknown) {
    if (!this.aberto) return;
    try {
      this._enviar(m);
    } catch (e) {
      console.warn('[rede] falha ao enviar', e);
    }
  }
  aoReceber(cb: (m: unknown) => void) {
    this.recebe.push(cb);
  }
  aoFechar(cb: () => void) {
    this.fecha.push(cb);
  }
  receber(m: unknown) {
    for (const cb of this.recebe) cb(m);
  }
  /** Marca como fechado e avisa (uma vez). */
  fechado() {
    if (!this.aberto) return;
    this.aberto = false;
    for (const cb of this.fecha) cb();
  }
  fechar() {
    if (!this.aberto) return;
    try {
      this._fechar();
    } catch {
      /* já estava fechado */
    }
    this.fechado();
  }
}

// ------------------------------------------------------------------ BroadcastChannel (?rede=local)

type Envelope =
  | { k: 'abrir'; de: string }
  | { k: 'aceito'; para: string }
  | { k: 'msg'; de: string; para: string; m: unknown }
  | { k: 'fechar'; de: string; para?: string };

const ANFITRIAO = 'tela';

function anfitriaoLocal(codigo: string): Anfitriao {
  const bc = new BroadcastChannel(idDaSala(codigo));
  const canais = new Map<string, CanalBase>();
  let aoConectar: (c: Canal) => void = () => {};
  bc.onmessage = (ev: MessageEvent<Envelope>) => {
    const e = ev.data;
    if (e.k === 'abrir') {
      canais.get(e.de)?.fechado();
      const c = new CanalBase(
        e.de,
        (m) => bc.postMessage({ k: 'msg', de: ANFITRIAO, para: e.de, m } satisfies Envelope),
        () => bc.postMessage({ k: 'fechar', de: ANFITRIAO, para: e.de } satisfies Envelope),
      );
      canais.set(e.de, c);
      c.aoFechar(() => canais.delete(e.de));
      bc.postMessage({ k: 'aceito', para: e.de } satisfies Envelope);
      aoConectar(c);
    } else if (e.k === 'msg' && e.para === ANFITRIAO) {
      canais.get(e.de)?.receber(e.m);
    } else if (e.k === 'fechar' && e.de !== ANFITRIAO) {
      canais.get(e.de)?.fechado();
    }
  };
  return {
    codigo,
    aoConectar: (cb) => (aoConectar = cb),
    aoErro: () => {},
    encerrar: () => {
      for (const c of canais.values()) c.fechar();
      bc.close();
    },
  };
}

function clienteLocal(codigo: string, timeoutMs: number): Promise<Canal> {
  return new Promise((resolve, reject) => {
    const bc = new BroadcastChannel(idDaSala(codigo));
    const id = `cel-${Math.random().toString(36).slice(2, 9)}`;
    let canal: CanalBase | null = null;
    const timer = setTimeout(() => {
      bc.close();
      reject(new Error(ERRO_CONEXAO));
    }, timeoutMs);
    bc.onmessage = (ev: MessageEvent<Envelope>) => {
      const e = ev.data;
      if (e.k === 'aceito' && e.para === id && !canal) {
        clearTimeout(timer);
        canal = new CanalBase(
          id,
          (m) => bc.postMessage({ k: 'msg', de: id, para: ANFITRIAO, m } satisfies Envelope),
          () => {
            bc.postMessage({ k: 'fechar', de: id } satisfies Envelope);
            bc.close();
          },
        );
        resolve(canal);
      } else if (e.k === 'msg' && e.para === id) {
        canal?.receber(e.m);
      } else if (e.k === 'fechar' && e.para === id) {
        canal?.fechado();
      }
    };
    bc.postMessage({ k: 'abrir', de: id } satisfies Envelope);
  });
}

// ------------------------------------------------------------------ PeerJS

type PeerMod = typeof import('peerjs');
let peerMod: Promise<PeerMod> | null = null;
const carregarPeer = () => (peerMod ??= import('peerjs'));

async function anfitriaoPeer(gerar: () => string, tentativas = 5): Promise<Anfitriao> {
  const { Peer } = await carregarPeer();
  for (let i = 0; i < tentativas; i++) {
    const codigo = gerar();
    const peer = new Peer(idDaSala(codigo), { config: configIce(), debug: 1 });
    const resultado = await new Promise<'ok' | 'ocupado' | Error>((resolve) => {
      const timer = setTimeout(() => resolve(new Error('O servidor de conexão não respondeu. Verifique a internet e tente de novo.')), CONFIG.rede.timeoutConexaoMs);
      peer.once('open', () => {
        clearTimeout(timer);
        resolve('ok');
      });
      peer.once('error', (e: { type?: string; message?: string }) => {
        clearTimeout(timer);
        resolve(e.type === 'unavailable-id' ? 'ocupado' : new Error(e.message ?? String(e)));
      });
    });
    if (resultado === 'ocupado') {
      peer.destroy();
      continue;
    }
    if (resultado instanceof Error) {
      peer.destroy();
      throw resultado;
    }
    let aoConectar: (c: Canal) => void = () => {};
    let aoErro: (m: string) => void = () => {};
    peer.on('connection', (conn) => {
      const c = new CanalBase(
        conn.peer + ':' + conn.connectionId,
        (m) => conn.send(m),
        () => conn.close(),
      );
      conn.on('data', (d) => c.receber(d));
      conn.on('close', () => c.fechado());
      conn.on('error', () => c.fechado());
      conn.on('open', () => aoConectar(c));
    });
    peer.on('disconnected', () => {
      // Perdeu o broker (não as conexões já abertas): tenta voltar para aceitar novos celulares.
      setTimeout(() => !peer.destroyed && peer.reconnect(), 1500);
    });
    peer.on('error', (e: { type?: string; message?: string }) => {
      if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') aoErro('Conexão com o servidor de sinalização caiu. Tentando de novo…');
    });
    return {
      codigo,
      aoConectar: (cb) => (aoConectar = cb),
      aoErro: (cb) => (aoErro = cb),
      encerrar: () => peer.destroy(),
    };
  }
  throw new Error('Não foi possível reservar um código de sala. Tente de novo.');
}

async function clientePeer(codigo: string, timeoutMs: number): Promise<Canal> {
  const { Peer } = await carregarPeer();
  return new Promise((resolve, reject) => {
    const peer = new Peer({ config: configIce(), debug: 1 });
    let pronto = false;
    const falhar = (msg: string) => {
      if (pronto) return;
      pronto = true;
      clearTimeout(timer);
      peer.destroy();
      reject(new Error(msg));
    };
    const timer = setTimeout(() => falhar(ERRO_CONEXAO), timeoutMs);
    peer.on('error', (e: { type?: string }) => {
      if (e.type === 'peer-unavailable') falhar(`Sala ${codigo} não encontrada. Confira o código na tela.`);
      else if (e.type === 'network' || e.type === 'server-error') falhar(ERRO_CONEXAO);
    });
    peer.on('open', () => {
      const conn = peer.connect(idDaSala(codigo), { reliable: true, serialization: 'json' });
      const c = new CanalBase(
        peer.id,
        (m) => conn.send(m),
        () => {
          conn.close();
          setTimeout(() => peer.destroy(), 200);
        },
      );
      conn.on('data', (d) => c.receber(d));
      conn.on('close', () => c.fechado());
      conn.on('error', () => c.fechado());
      conn.on('open', () => {
        if (pronto) return;
        pronto = true;
        clearTimeout(timer);
        resolve(c);
      });
    });
  });
}

// ------------------------------------------------------------------ API

export async function criarAnfitriao(tipo: TipoRede, gerar: () => string = gerarCodigo): Promise<Anfitriao> {
  return tipo === 'local' ? anfitriaoLocal(gerar()) : anfitriaoPeer(gerar);
}

export async function conectar(tipo: TipoRede, codigo: string, timeoutMs: number = CONFIG.rede.timeoutConexaoMs): Promise<Canal> {
  return tipo === 'local' ? clienteLocal(codigo, timeoutMs) : clientePeer(codigo, timeoutMs);
}
