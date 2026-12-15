// Regras da disputa: 5 cobranças alternadas, encerramento antecipado e morte súbita.

import { CONFIG } from './config';
import { ehGol, type ResultadoCobranca } from './tipos';

export type Lado = 0 | 1;

export class Disputa {
  readonly cobrancas: [ResultadoCobranca[], ResultadoCobranca[]] = [[], []];
  readonly regulamentares: number;
  /** Quem bate primeiro. */
  readonly primeiro: Lado;

  constructor(regulamentares: number = CONFIG.partida.cobrancasRegulamentares, primeiro: Lado = 0) {
    this.regulamentares = regulamentares;
    this.primeiro = primeiro;
  }

  get total() {
    return this.cobrancas[0].length + this.cobrancas[1].length;
  }

  /** Lado que bate a próxima cobrança. */
  get proximoLado(): Lado {
    return ((this.total + this.primeiro) % 2) as Lado;
  }

  gols(lado: Lado) {
    return this.cobrancas[lado].filter(ehGol).length;
  }

  get morteSubita() {
    return this.cobrancas[0].length >= this.regulamentares && this.cobrancas[1].length >= this.regulamentares;
  }

  /** Número da cobrança do lado (1, 2, 3…) que vai ser batida agora. */
  get numeroDaCobranca() {
    return this.cobrancas[this.proximoLado].length + 1;
  }

  registrar(lado: Lado, r: ResultadoCobranca) {
    if (this.encerrada) throw new Error('Disputa já encerrada');
    if (lado !== this.proximoLado) throw new Error(`Não é a vez do lado ${lado}`);
    this.cobrancas[lado].push(r);
  }

  get encerrada(): boolean {
    const [n0, n1] = [this.cobrancas[0].length, this.cobrancas[1].length];
    const [g0, g1] = [this.gols(0), this.gols(1)];
    const R = this.regulamentares;
    if (n0 <= R && n1 <= R && !(n0 === R && n1 === R)) {
      // Fase regulamentar: algum lado já não alcança o outro?
      const rest0 = R - n0;
      const rest1 = R - n1;
      if (g0 + rest0 < g1) return true;
      if (g1 + rest1 < g0) return true;
      return false;
    }
    // Fim das 5 ou morte súbita: decide quando os dois bateram o mesmo número de vezes.
    return n0 === n1 && g0 !== g1;
  }

  get vencedor(): Lado | null {
    if (!this.encerrada) return null;
    return this.gols(0) > this.gols(1) ? 0 : 1;
  }

  /** Bolinhas do placar: uma por cobrança (regulamentares + as da morte súbita já batidas/pendentes). */
  bolinhas(lado: Lado): ('gol' | 'perdeu' | 'pendente')[] {
    const feitas = this.cobrancas[lado];
    const [n0, n1] = [this.cobrancas[0].length, this.cobrancas[1].length];
    let tamanho = this.regulamentares;
    if (Math.max(n0, n1) >= this.regulamentares) {
      // Morte súbita: uma bolinha a mais por rodada (a rodada em andamento aparece pendente).
      if (this.encerrada) tamanho = Math.max(this.regulamentares, n0, n1);
      else tamanho = n0 === n1 ? n0 + 1 : Math.max(n0, n1);
    }
    const out: ('gol' | 'perdeu' | 'pendente')[] = [];
    for (let i = 0; i < tamanho; i++) {
      const r = feitas[i];
      out.push(r === undefined ? 'pendente' : ehGol(r) ? 'gol' : 'perdeu');
    }
    return out;
  }

  placarTexto() {
    return `${this.gols(0)} x ${this.gols(1)}`;
  }

  clonar(): Disputa {
    const d = new Disputa(this.regulamentares, this.primeiro);
    d.cobrancas[0].push(...this.cobrancas[0]);
    d.cobrancas[1].push(...this.cobrancas[1]);
    return d;
  }
}
