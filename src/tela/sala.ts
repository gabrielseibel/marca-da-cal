// A sala na tela: recebe os celulares, distribui as vagas, mede latência e relógio, detecta quedas.

import { CONFIG } from '../jogo/config';
import { CORES_TIME } from '../jogo/tipos';
import { Relogio } from '../rede/relogio';
import { VERSAO_PROTOCOLO, ehDoControle, type DaTela, type DoControle } from '../rede/protocolo';
import { criarAnfitriao, type Anfitriao, type Canal, type TipoRede } from '../rede/transporte';

export interface Vaga {
  indice: number;
  nome: string;
  cor: string;
  idAparelho: string;
  canal: Canal | null;
  conectado: boolean;
  relogio: Relogio;
  ultimoContato: number;
  /** Jogador no teclado/mouse do próprio PC (sem celular). */
  teclado: boolean;
  /** O celular tem sensor de movimento ativo (efeito pelo giro do pulso). */
  sensor: boolean;
}

export const MAX_VAGAS = 2;
const agora = () => performance.now();

export class Sala {
  vagas: (Vaga | null)[] = [null, null];
  anfitriao: Anfitriao | null = null;
  /** Fecha a entrada de vagas novas quando a partida está rolando (só reconexão). */
  emJogo = false;
  aoMensagem: (v: Vaga, m: DoControle) => void = () => {};
  aoMudanca: () => void = () => {};
  /** Um celular entrou (ou voltou) numa vaga: precisa receber a tela atual de novo. */
  aoEntrar: (v: Vaga) => void = () => {};
  aoErroRede: (msg: string) => void = () => {};
  private pingId = 0;
  private pingsPendentes = new Map<number, number>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(readonly tipo: TipoRede) {}

  get codigo() {
    return this.anfitriao?.codigo ?? '';
  }

  get link() {
    const base = new URL(import.meta.env.BASE_URL, location.href);
    const u = new URL('controle.html', base);
    u.searchParams.set('sala', this.codigo);
    if (this.tipo === 'local') u.searchParams.set('rede', 'local');
    return u.toString();
  }

  async abrir(gerar?: () => string) {
    this.anfitriao = await criarAnfitriao(this.tipo, gerar);
    this.anfitriao.aoConectar((c) => this.novoCanal(c));
    this.anfitriao.aoErro((m) => this.aoErroRede(m));
    this.timer = setInterval(() => this.batimento(), CONFIG.rede.pingMs);
  }

  fechar() {
    if (this.timer) clearInterval(this.timer);
    this.anfitriao?.encerrar();
    this.anfitriao = null;
  }

  /** Coloca um jogador de teclado na vaga 0 (modo "jogar sem celular"). */
  entrarTeclado(nome = 'Você') {
    const v: Vaga = {
      indice: 0,
      nome,
      cor: this.vagas[0]?.cor ?? CORES_TIME[0].id,
      idAparelho: 'teclado',
      canal: null,
      conectado: true,
      relogio: new Relogio(),
      ultimoContato: agora(),
      teclado: true,
      sensor: false,
    };
    const antigo = this.vagas[0];
    if (antigo?.canal) antigo.canal.fechar();
    this.vagas[0] = v;
    this.aoMudanca();
    return v;
  }

  get jogadores(): Vaga[] {
    return this.vagas.filter((v): v is Vaga => !!v);
  }

  get conectados() {
    return this.jogadores.filter((v) => v.conectado);
  }

  enviar(v: Vaga | null | undefined, m: DaTela) {
    if (v?.canal && v.conectado) v.canal.enviar(m);
  }

  enviarTodos(m: DaTela) {
    for (const v of this.jogadores) this.enviar(v, m);
  }

  coresOcupadas(exceto?: number) {
    return this.jogadores.filter((v) => v.indice !== exceto).map((v) => v.cor);
  }

  trocarCor(v: Vaga, cor: string) {
    if (!CORES_TIME.some((c) => c.id === cor)) return false;
    if (this.coresOcupadas(v.indice).includes(cor)) return false;
    v.cor = cor;
    this.aoMudanca();
    return true;
  }

  private corLivre(preferida?: string) {
    const ocupadas = this.coresOcupadas();
    if (preferida && !ocupadas.includes(preferida) && CORES_TIME.some((c) => c.id === preferida)) return preferida;
    return CORES_TIME.find((c) => !ocupadas.includes(c.id))!.id;
  }

  private novoCanal(c: Canal) {
    let vaga: Vaga | null = null;
    c.aoReceber((bruto) => {
      if (!ehDoControle(bruto)) return;
      const m = bruto;
      if (m.t === 'entrar') {
        vaga = this.entrar(c, m);
        return;
      }
      if (!vaga || vaga.canal !== c) return;
      vaga.ultimoContato = agora();
      if (m.t === 'pong') {
        const t0 = this.pingsPendentes.get(m.id);
        if (t0 !== undefined) vaga.relogio.adicionar(m.t0, m.tCel, agora());
        return;
      }
      if (m.t === 'ping') {
        c.enviar({ t: 'pong', id: m.id } satisfies DaTela);
        return;
      }
      if (m.t === 'sair') {
        this.desconectar(vaga);
        return;
      }
      this.aoMensagem(vaga, m);
    });
    c.aoFechar(() => {
      if (vaga && vaga.canal === c) this.desconectar(vaga);
    });
  }

  private entrar(c: Canal, m: Extract<DoControle, { t: 'entrar' }>): Vaga | null {
    if (m.v !== VERSAO_PROTOCOLO) {
      c.enviar({ t: 'erro', texto: 'Versão diferente do jogo. Recarregue a página no celular e no PC.' } satisfies DaTela);
      return null;
    }
    const nome = (m.nome || 'Jogador').slice(0, 14);
    // Reconexão: o mesmo aparelho volta para a mesma vaga.
    let v = this.jogadores.find((x) => x.idAparelho === m.idAparelho) ?? null;
    if (!v) {
      // Durante a partida, um aparelho novo (link aberto de novo noutra aba) assume a vaga de quem caiu.
      let livre = this.emJogo ? this.vagas.findIndex((x) => !!x && !x.conectado && !x.teclado) : -1;
      if (livre < 0) livre = this.vagas.findIndex((x) => x === null);
      if (livre < 0) livre = this.vagas.findIndex((x) => !!x && !x.conectado && !x.teclado);
      if (livre < 0) {
        c.enviar({ t: 'erro', texto: this.emJogo ? 'Partida em andamento. Espere acabar para entrar.' : 'Sala cheia (2 jogadores).' } satisfies DaTela);
        return null;
      }
      const antiga = this.vagas[livre];
      v = {
        indice: livre,
        nome,
        cor: '',
        idAparelho: m.idAparelho,
        canal: null,
        conectado: false,
        relogio: new Relogio(),
        ultimoContato: agora(),
        teclado: false,
        sensor: false,
      };
      this.vagas[livre] = v;
      // Quem retoma a vaga no meio do jogo herda a cor do time.
      v.cor = antiga && this.emJogo ? antiga.cor : this.corLivre(m.cor);
    } else {
      v.nome = nome;
    }
    if (v.canal && v.canal !== c) v.canal.fechar();
    // Aparelho (ou aba) novo = relógio com outra origem: recomeça a sincronização.
    if (v.canal !== c) v.relogio = new Relogio();
    v.canal = c;
    v.conectado = true;
    v.ultimoContato = agora();
    c.enviar({ t: 'boasVindas', v: VERSAO_PROTOCOLO, vaga: v.indice, cor: v.cor, nome: v.nome } satisfies DaTela);
    this.aoEntrar(v);
    // Rajada de pings para acertar o relógio logo de cara.
    for (let i = 0; i < CONFIG.rede.rajadaInicialPings; i++) setTimeout(() => this.ping(v!), 60 + i * 140);
    this.aoMudanca();
    return v;
  }

  private desconectar(v: Vaga) {
    if (!v.conectado) return;
    v.conectado = false;
    const c = v.canal;
    v.canal = null;
    c?.fechar();
    // Fora de partida, a vaga é liberada; durante a partida fica reservada para reconectar.
    if (!this.emJogo) this.vagas[v.indice] = null;
    this.aoMudanca();
  }

  /** Libera vagas de quem caiu (ao voltar para o menu). */
  limparDesconectados() {
    for (const v of this.jogadores) if (!v.conectado && !v.teclado) this.vagas[v.indice] = null;
    this.aoMudanca();
  }

  removerTeclado() {
    if (this.vagas[0]?.teclado) this.vagas[0] = null;
    this.aoMudanca();
  }

  private ping(v: Vaga) {
    if (!v.canal || !v.conectado) return;
    const id = ++this.pingId;
    const t0 = agora();
    this.pingsPendentes.set(id, t0);
    if (this.pingsPendentes.size > 64) this.pingsPendentes.delete(this.pingsPendentes.keys().next().value!);
    v.canal.enviar({ t: 'ping', id, t0 } satisfies DaTela);
  }

  private batimento() {
    const t = agora();
    for (const v of this.jogadores) {
      if (v.teclado || !v.conectado) continue;
      if (t - v.ultimoContato > CONFIG.rede.quedaMs) {
        this.desconectar(v);
        continue;
      }
      this.ping(v);
    }
    this.aoMudanca();
  }
}

/** Nível do sinal pela latência (ms de ida). */
export function nivelSinal(latencia: number): 'bom' | 'medio' | 'ruim' {
  if (latencia < 45) return 'bom';
  if (latencia < 110) return 'medio';
  return 'ruim';
}
