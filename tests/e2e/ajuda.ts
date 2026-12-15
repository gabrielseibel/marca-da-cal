// Utilitários dos testes de ponta a ponta.
//
// O BroadcastChannel (?rede=local) não atravessa contextos do navegador. Para testar a tela e os
// controles em contextos separados (como pede a especificação), trocamos o BroadcastChannel por uma
// "ponte" que passa as mensagens pelo próprio Playwright, mantendo a ordem por página.

import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';

const SCRIPT_PONTE = `(() => {
  const canais = [];
  class PonteBC {
    constructor(nome) { this.name = nome; this.onmessage = null; this.fechado = false; canais.push(this); }
    postMessage(d) { if (!this.fechado) window.__ponteEnviar(this.name, d); }
    close() { this.fechado = true; }
    addEventListener() {}
    removeEventListener() {}
  }
  window.__ponteReceber = (nome, d) => {
    for (const c of canais) if (c.name === nome && !c.fechado && c.onmessage) c.onmessage({ data: d });
  };
  window.BroadcastChannel = PonteBC;
  // Atalhos para as APIs de teste
  window.ctrl = () => window.__marca;
  window.tel = () => window.__marca;
})();`;

export class Ponte {
  private paginas = new Set<Page>();
  private filas = new Map<Page, Promise<unknown>>();

  async ligar(ctx: BrowserContext) {
    await ctx.exposeBinding('__ponteEnviar', ({ page }, nome: string, dado: unknown) => {
      for (const p of this.paginas) {
        if (p === page || p.isClosed()) continue;
        const anterior = this.filas.get(p) ?? Promise.resolve();
        const prox = anterior.then(() =>
          p.evaluate(([n, d]) => (window as unknown as { __ponteReceber?: (n: string, d: unknown) => void }).__ponteReceber?.(n, d), [nome, dado] as const).catch(() => {}),
        );
        this.filas.set(p, prox);
      }
    });
    await ctx.addInitScript(SCRIPT_PONTE);
    ctx.on('page', (p) => this.registrar(p));
  }

  registrar(p: Page) {
    this.paginas.add(p);
    p.on('close', () => this.paginas.delete(p));
  }
}

export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function pastaCapturas(nome: string) {
  const dir = path.join('tests', 'e2e', 'capturas', nome);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function abrirTela(browser: Browser, ponte: Ponte) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ponte.ligar(ctx);
  const tela = await ctx.newPage();
  const erros: string[] = [];
  tela.on('pageerror', (e) => {
    erros.push(e.message);
    console.log('ERRO NA TELA:', e.message, (e.stack ?? '').split(String.fromCharCode(10)).slice(0, 4).join(' | '));
  });
  await tela.goto('?rede=local&qualidade=0&teste=1');
  await tela.waitForFunction(() => !!(window as unknown as { __marca?: unknown }).__marca);
  return { ctx, tela, erros };
}

export async function novoContextoCelular(browser: Browser, ponte: Ponte) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ponte.ligar(ctx);
  return ctx;
}

export async function abrirControle(ctx: BrowserContext, codigo: string, nome: string) {
  const c = await ctx.newPage();
  const erros: string[] = [];
  c.on('pageerror', (e) => erros.push(e.message));
  await c.goto(`controle.html?sala=${codigo}&rede=local`);
  await c.waitForFunction(() => !!(window as unknown as { __marca?: unknown }).__marca);
  await c.evaluate((n) => ctrl().entrar(n), nome);
  await c.waitForFunction(() => ctrl().tela() === 'ativar');
  await c.evaluate(() => ctrl().ativar());
  await c.waitForFunction(() => ['menu', 'aguardando', 'mira', 'contato', 'balance', 'goleiro', 'resultado'].includes(ctrl().tela()), undefined, { timeout: 15_000 });
  return { pagina: c, erros };
}

/* Tipos das APIs de teste expostas em window.__marca (só para o TypeScript dos testes). */
export interface ApiControle {
  tela(): string;
  estado(): { tela: string; vaga: number; cor: string; conectado: boolean; rtt: number; topo: { cobranca: number; placar: string; papel: string } | null; telaPc: { nome: string; titulo?: string } | null };
  entrar(nome: string): Promise<void>;
  ativar(): Promise<void>;
  mirar(x: number, y: number): void;
  confirmarMira(): void;
  contato(cx: number, cy: number): void;
  confirmarContato(): void;
  balancar(forca: number, desvioMs?: number, efeito?: { cx: number; cy: number }): void;
  paradinha(ms: number): void;
  simularBalanco(pico: number): void;
  deslizar(z: string): void;
  simularMergulho(h: number, v: number): void;
  proxima(): void;
  menu(acao: string, valor?: string): void;
  congelar(): void;
  descongelar(): void;
}
export interface ApiTela {
  estado(): {
    estado: string;
    fase: string | null;
    pausado: boolean;
    codigo: string;
    placar: [number, number] | null;
    vencedor: number | null;
    cobranca: { indice: number; batedor: number; resolvido: { qualidade: string; dtMs: number } | null; desfecho: { resultado: string } | null } | null;
    vagas: ({ nome: string; conectado: boolean; latencia: number } | null)[];
    alvoVisivel: boolean;
    alvoApareceuNoVersus: boolean;
    painel: string;
    fps: number;
    quadroMs: number;
    qualidade: number;
    treino: { chutes: number; pontos: number } | null;
  };
  criarSala(): Promise<void>;
  semCelular(): void;
  menu(acao: string, valor?: string): void;
  comecar(): void;
  semente(n: number): void;
  proxima(): void;
  teclado: { mirar(x: number, y: number): void; contato(cx: number, cy: number): void; chutar(f: number, d?: number): boolean; mergulhar(z: string, d?: number): boolean };
}
declare global {
  function ctrl(): ApiControle;
  function tel(): ApiTela;
}

export interface OpcoesPiloto {
  /** Zona para onde o goleiro humano pula em cada cobrança. */
  zonaGoleiro?: (n: number) => string;
  alvo?: (n: number) => [number, number];
  forca?: (n: number) => number;
  capturas?: string;
  /** Chamado a cada mudança de tela de controle. */
  aoMudarTela?: (indice: number, tela: string) => Promise<void> | void;
}

/**
 * Pilota os controles: reage à tela de cada celular como um jogador faria,
 * até a tela do PC chegar em FIM (ou estourar o tempo).
 */
export async function pilotar(tela: Page, controles: Page[], op: OpcoesPiloto = {}, limiteMs = 300_000) {
  const vistos = controles.map(() => '');
  const telasCapturadas = new Set<string>();
  const inicio = Date.now();
  let ultimoLog = Date.now();
  let n = 0;
  while (Date.now() - inicio < limiteMs) {
    const est = await tela.evaluate(() => tel().estado());
    if (est.fase === 'FIM') return est;
    if (Date.now() - ultimoLog > 15_000) {
      ultimoLog = Date.now();
      const c = est.cobranca as unknown as { indice: number; batedor: number; chute: unknown; mergulho: unknown; paradinha?: unknown } | null;
      console.log(`[piloto] ${Math.round((Date.now() - inicio) / 1000)}s fase=${est.fase} placar=${JSON.stringify(est.placar)} cob=${c?.indice} bat=${c?.batedor} chute=${!!c?.chute} telas=${vistos.join(' / ')} pausado=${est.pausado}`);
    }
    for (let i = 0; i < controles.length; i++) {
      const c = controles[i];
      const e = await c.evaluate(() => ({ tela: ctrl().tela(), cob: ctrl().estado().topo?.cobranca ?? 0 }));
      const chave = `${e.tela}|${e.cob}`;
      if (chave === vistos[i]) continue;
      vistos[i] = chave;
      await op.aoMudarTela?.(i, e.tela);
      if (op.capturas && !telasCapturadas.has(`${i}-${e.tela}`)) {
        telasCapturadas.add(`${i}-${e.tela}`);
        await c.screenshot({ path: path.join(op.capturas, `controle${i + 1}-${e.tela}.png`) });
        await tela.screenshot({ path: path.join(op.capturas, `tela-durante-${e.tela}-c${i + 1}.png`) });
      }
      switch (e.tela) {
        case 'mira': {
          const [x, y] = op.alvo?.(n++) ?? [n % 2 ? 2.9 : -2.9, 0.5];
          await c.evaluate(([x, y]) => {
            ctrl().mirar(x, y);
            ctrl().confirmarMira();
          }, [x, y]);
          break;
        }
        case 'contato':
          await c.evaluate(() => {
            ctrl().contato(0, 0);
            ctrl().confirmarContato();
          });
          break;
        case 'balance':
          await c.evaluate((f) => ctrl().balancar(f, 0), op.forca?.(Math.max(0, n - 1)) ?? 0.7);
          break;
        case 'goleiro': {
          // Espera a corrida andar um pouco para pular dentro da janela (não se adiantar).
          const z = op.zonaGoleiro?.(Math.max(0, n - 1)) ?? 'baixo-esq';
          // Pula "jogando o celular": empurrão sintético que passa pelo detector de mergulho de verdade.
          const vetor: Record<string, [number, number]> = { 'baixo-esq': [-14, 0], 'baixo-dir': [14, 0], 'alto-esq': [-11, 11], 'alto-dir': [11, 11], 'meio-alto': [0, 14], meio: [0, -14] };
          const [hx, vy] = vetor[z] ?? [-14, 0];
          await c.evaluate(([hx, vy]) => setTimeout(() => ctrl().simularMergulho(hx, vy), 800), [hx, vy]);
          break;
        }
        case 'resultado':
          await c.evaluate(() => setTimeout(() => ctrl().proxima(), 600));
          break;
      }
    }
    await esperar(80);
  }
  const est = await tela.evaluate(() => tel().estado());
  throw new Error(`A partida não terminou a tempo: fase ${est.fase}, placar ${JSON.stringify(est.placar)}, pausado ${est.pausado}, telas ${vistos.join(' / ')}`);
}
