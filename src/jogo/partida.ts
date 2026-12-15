// Máquina de estados da partida. Pura: recebe o tempo (ms do relógio do jogo) e as entradas,
// e devolve eventos. A tela desenha; o celular só manda entradas.
//
// LOBBY → MENU → PREPARANDO → MIRA → CONTATO → CORRIDA → BOLA_NO_AR → RESULTADO → (REPLAY) → … → FIM

import { CONFIG } from './config';
import { criarAleatorio, type Aleatorio } from './aleatorio';
import { resolverChute, resolverDefesa, ladoZona, type ChuteResolvido, type Desfecho } from './chute';
import { decidirGoleiroCpu, planejarBatedorCpu, batedorTrocaCanto, alvoContrario, type PlanoBatedor } from './ia';
import { Disputa, type Lado } from './regras';
import { ehGol, type Contato, type Dificuldade, type Modo, type PontoGol, type ResultadoCobranca, type Zona } from './tipos';
import { Narrador } from './narracao';

export type Fase = 'LOBBY' | 'MENU' | 'PREPARANDO' | 'MIRA' | 'CONTATO' | 'CORRIDA' | 'BOLA_NO_AR' | 'RESULTADO' | 'REPLAY' | 'FIM';

export interface JogadorPartida {
  nome: string;
  cor: string;
  cpu: boolean;
}

export interface OpcoesPartida {
  modo: Modo;
  dificuldade: Dificuldade;
  jogadores: [JogadorPartida, JogadorPartida];
  semente?: number;
}

export interface Cobranca {
  /** Número sequencial da cobrança na partida (1, 2, 3…). */
  indice: number;
  batedor: Lado;
  goleiro: Lado;
  alvo: PontoGol | null;
  contato: Contato | null;
  inicioCorrida: number | null;
  duracaoCorrida: number;
  ideal: number | null;
  chute: { instante: number; forca: number; mascado: boolean } | null;
  tContato: number | null;
  /** Quando a bola saiu de fato na tela (pode ser depois do contato lógico por causa da rede). */
  tSaida: number | null;
  resolvido: ChuteResolvido | null;
  mergulho: { zona: Zona; instante: number } | null;
  planoCpuGoleiro: { zona: Zona; instante: number; leu: boolean } | null;
  planoCpuBatedor: PlanoBatedor | null;
  trocouCanto: boolean;
  /** Paradinha do batedor: pausa a corrida; `fim` null = ainda segurando. */
  paradinha: { inicio: number; fim: number | null; goleiroEnganado: boolean } | null;
  desfecho: Desfecho | null;
  repetir: boolean;
  repeticoes: number;
  replay: boolean;
  narracao: string;
  pontosTreino: number;
}

export type EventoPartida =
  | { tipo: 'fase'; fase: Fase }
  | { tipo: 'apito' }
  | { tipo: 'chute'; forca: number }
  | { tipo: 'mergulho'; zona: Zona }
  | { tipo: 'paradinha'; parado: boolean }
  | { tipo: 'desfecho'; desfecho: Desfecho }
  | { tipo: 'resultado'; resultado: ResultadoCobranca; repetir: boolean }
  | { tipo: 'fim' };

const P = CONFIG.partida;
const CH = CONFIG.chute;
const GO = CONFIG.goleiro;

export class Partida {
  fase: Fase = 'PREPARANDO';
  tFase = 0;
  t = 0;
  readonly modo: Modo;
  readonly dificuldade: Dificuldade;
  readonly jogadores: [JogadorPartida, JogadorPartida];
  readonly disputa: Disputa;
  readonly r: Aleatorio;
  readonly narrador: Narrador;
  cobranca!: Cobranca;
  historico: Cobranca[] = [];
  eventos: EventoPartida[] = [];
  /** Teste: força o resultado da próxima cobrança. */
  resultadoForcado: ResultadoCobranca | null = null;
  treino = { chutes: 0, pontos: 0 };
  private contador = 0;

  constructor(op: OpcoesPartida, t0: number) {
    this.modo = op.modo;
    this.dificuldade = op.dificuldade;
    this.jogadores = op.jogadores;
    this.r = criarAleatorio(op.semente);
    this.narrador = new Narrador(this.r);
    this.disputa = new Disputa();
    this.t = t0;
    this.novaCobranca(t0);
  }

  get semGoleiro() {
    return this.modo === 'treino';
  }

  ehCpu(lado: Lado) {
    return this.jogadores[lado].cpu;
  }

  /** Lado que está batendo agora. */
  get batedor(): Lado {
    return this.cobranca.batedor;
  }

  private mudarFase(f: Fase, t: number) {
    this.fase = f;
    this.tFase = t;
    this.eventos.push({ tipo: 'fase', fase: f });
  }

  private novaCobranca(t: number, repeticoes = 0, indice = ++this.contador) {
    const batedor: Lado = this.modo === 'treino' ? 0 : this.disputa.proximoLado;
    this.cobranca = {
      indice,
      batedor,
      goleiro: (1 - batedor) as Lado,
      alvo: null,
      contato: null,
      inicioCorrida: null,
      duracaoCorrida: CH.duracaoCorridaMs * (this.disputa.morteSubita ? CH.fatorCorridaMorteSubita : 1),
      ideal: null,
      chute: null,
      tContato: null,
      tSaida: null,
      resolvido: null,
      mergulho: null,
      planoCpuGoleiro: null,
      planoCpuBatedor: null,
      trocouCanto: false,
      paradinha: null,
      desfecho: null,
      repetir: false,
      repeticoes,
      replay: false,
      narracao: '',
      pontosTreino: 0,
    };
    this.mudarFase('PREPARANDO', t);
  }

  /** Recomeça a cobrança atual (por exemplo, depois de uma pausa no meio da corrida). */
  reiniciarCobranca(t: number) {
    if (this.fase === 'FIM' || this.fase === 'RESULTADO' || this.fase === 'REPLAY') return;
    this.novaCobranca(t, this.cobranca.repeticoes, this.cobranca.indice);
  }

  // ------------------------------------------------------------ entradas

  definirMira(alvo: PontoGol, t: number) {
    if (this.fase !== 'MIRA' || this.ehCpu(this.batedor)) return false;
    this.cobranca.alvo = { ...alvo };
    this.mudarFase('CONTATO', t);
    return true;
  }

  definirContato(c: Contato, t: number) {
    if (this.fase !== 'CONTATO' || this.ehCpu(this.batedor)) return false;
    this.cobranca.contato = { ...c };
    this.iniciarCorrida(t);
    return true;
  }

  /** Pula a etapa de tocar na bola (o efeito virá do giro do pulso no balanço). */
  pularContato(t: number) {
    if (this.fase !== 'CONTATO' || this.ehCpu(this.batedor)) return false;
    return this.definirContato({ cx: 0, cy: 0 }, t);
  }

  /** Balanço do batedor humano. `instante` já convertido para o relógio do jogo. `efeito` vem do giro do pulso. */
  chutar(instante: number, forca: number, mascado = false, efeito?: Contato) {
    const c = this.cobranca;
    if (this.fase !== 'CORRIDA' || c.chute || this.ehCpu(this.batedor) || c.ideal === null) return false;
    // Balanço antes do apito não conta.
    if (instante < (c.inicioCorrida ?? 0)) return false;
    // Balançou ainda segurando a paradinha: a paradinha acaba ali.
    if (c.paradinha && c.paradinha.fim === null) this.soltarParadinha(instante);
    if (efeito) c.contato = { cx: efeito.cx, cy: efeito.cy };
    c.chute = { instante, forca, mascado };
    this.eventos.push({ tipo: 'chute', forca });
    return true;
  }

  /** Batedor humano começou a paradinha (segurando o dedo na tela). */
  iniciarParadinha(instante: number) {
    const c = this.cobranca;
    if (this.fase !== 'CORRIDA' || c.chute || c.paradinha || c.ideal === null || this.ehCpu(c.batedor)) return false;
    return this.comecarParadinha(instante);
  }

  /** Batedor humano soltou a paradinha. */
  terminarParadinha(instante: number) {
    const c = this.cobranca;
    if (!c.paradinha || c.paradinha.fim !== null || this.ehCpu(c.batedor)) return false;
    this.soltarParadinha(instante);
    return true;
  }

  private comecarParadinha(instante: number) {
    const c = this.cobranca;
    if (instante > c.ideal! - CONFIG.paradinha.ateAntesDoIdealMs || instante < c.inicioCorrida!) return false;
    const enganado = !this.semGoleiro && this.ehCpu(c.goleiro) && this.r() < CONFIG.paradinha.enganaGoleiro[this.dificuldade];
    c.paradinha = { inicio: instante, fim: null, goleiroEnganado: enganado };
    this.eventos.push({ tipo: 'paradinha', parado: true });
    return true;
  }

  private soltarParadinha(instante: number) {
    const c = this.cobranca;
    const pd = c.paradinha!;
    const dur = Math.max(0, Math.min(CONFIG.paradinha.maxMs, instante - pd.inicio));
    pd.fim = pd.inicio + dur;
    c.ideal! += dur;
    // Goleiro CPU que não caiu na paradinha espera o batedor voltar a correr.
    if (c.planoCpuGoleiro && !c.mergulho && !pd.goleiroEnganado) c.planoCpuGoleiro.instante += dur;
    this.eventos.push({ tipo: 'paradinha', parado: false });
  }

  /** Mergulho do goleiro humano. */
  mergulhar(zona: Zona, instante: number) {
    const c = this.cobranca;
    if (this.semGoleiro || this.ehCpu(c.goleiro) || c.mergulho) return false;
    if (this.fase !== 'CORRIDA' && this.fase !== 'BOLA_NO_AR') return false;
    if (c.desfecho) return false;
    c.mergulho = { zona, instante };
    this.eventos.push({ tipo: 'mergulho', zona });
    // Goleiro saiu cedo: o batedor CPU pode trocar de canto se ainda der tempo de ver.
    const plano = c.planoCpuBatedor;
    if (plano && c.ideal !== null && !c.chute && this.ehCpu(c.batedor)) {
      const contatoPrevisto = c.ideal + plano.dtMs;
      if (instante < contatoPrevisto - CONFIG.cpu.reacaoTrocaCantoMs && ladoZona(zona) !== 0 && batedorTrocaCanto(this.dificuldade, this.r)) {
        c.alvo = alvoContrario(zona, c.alvo!);
        c.trocouCanto = true;
      }
    }
    return true;
  }

  /** "Próxima cobrança" (do celular, do mouse ou do teclado). */
  avancar(t: number) {
    if (this.fase === 'RESULTADO' || this.fase === 'REPLAY') this.proxima(t);
  }

  // ------------------------------------------------------------ tempo

  private iniciarCorrida(t: number) {
    const c = this.cobranca;
    c.inicioCorrida = t;
    c.ideal = t + c.duracaoCorrida;
    this.mudarFase('CORRIDA', t);
    this.eventos.push({ tipo: 'apito' });
    if (!this.semGoleiro && this.ehCpu(c.goleiro)) {
      const d = decidirGoleiroCpu(this.dificuldade, c.alvo!, this.r);
      c.planoCpuGoleiro = { zona: d.zona, instante: c.ideal - d.antecedenciaMs, leu: d.leu };
    }
  }

  atualizar(t: number) {
    this.t = t;
    const c = this.cobranca;
    const dtFase = t - this.tFase;
    switch (this.fase) {
      case 'PREPARANDO':
        if (dtFase >= P.preparandoMs) this.mudarFase('MIRA', t);
        break;
      case 'MIRA':
        if (this.ehCpu(c.batedor) && dtFase >= P.pensarCpuMs) {
          const plano = planejarBatedorCpu(this.dificuldade, this.r);
          c.planoCpuBatedor = plano;
          c.alvo = plano.alvo;
          this.mudarFase('CONTATO', t);
        }
        break;
      case 'CONTATO':
        if (this.ehCpu(c.batedor) && dtFase >= 350) {
          c.contato = c.planoCpuBatedor!.contato;
          this.iniciarCorrida(t);
        }
        break;
      case 'CORRIDA':
        this.atualizarCorrida(t);
        break;
      case 'BOLA_NO_AR':
        this.atualizarBolaNoAr(t);
        break;
      case 'RESULTADO':
        if (c.replay && dtFase >= P.replayDepoisMs) this.mudarFase('REPLAY', t);
        else if (!c.replay && dtFase >= P.autoAvancoMs) this.proxima(t);
        break;
      case 'REPLAY':
        if (dtFase >= P.replayDuracaoMs) this.proxima(t);
        break;
      default:
        break;
    }
  }

  private atualizarCorrida(t: number) {
    const c = this.cobranca;
    const pd = c.paradinha;
    // Paradinha que passou do limite solta sozinha
    if (pd && pd.fim === null && t - pd.inicio >= CONFIG.paradinha.maxMs) this.soltarParadinha(pd.inicio + CONFIG.paradinha.maxMs);
    // Batedor CPU fazendo paradinha
    const pbp = c.planoCpuBatedor?.paradinha;
    if (pbp && !c.paradinha && !c.chute && t >= c.ideal! - pbp.antes) this.comecarParadinha(t);
    if (pbp && c.paradinha && c.paradinha.fim === null && this.ehCpu(c.batedor) && t >= c.paradinha.inicio + pbp.duracao) this.soltarParadinha(t);
    const parado = !!c.paradinha && c.paradinha.fim === null;
    const ideal = c.ideal!;
    // Goleiro CPU mergulha no instante planejado (se não caiu na paradinha, espera)
    const pg = c.planoCpuGoleiro;
    if (pg && !c.mergulho && t >= pg.instante && !(parado && !c.paradinha!.goleiroEnganado)) {
      c.mergulho = { zona: pg.zona, instante: pg.instante };
      this.eventos.push({ tipo: 'mergulho', zona: pg.zona });
    }
    // Batedor CPU
    const pb = c.planoCpuBatedor;
    if (pb && !c.chute && !parado) {
      const inst = ideal + pb.dtMs;
      if (t >= inst) {
        c.chute = { instante: inst, forca: pb.forca, mascado: false };
        this.eventos.push({ tipo: 'chute', forca: pb.forca });
      }
    }
    // Ninguém balançou: chute mascado (com folga para a mensagem do celular chegar)
    if (!c.chute && !parado && t >= ideal + CH.mascadoAposMs + 500) {
      c.chute = { instante: ideal + CH.mascadoAposMs, forca: CH.forcaMascado, mascado: true };
      this.eventos.push({ tipo: 'chute', forca: CH.forcaMascado });
    }
    if (c.chute && c.tContato === null) {
      const j = CH.janelaBalancoMs;
      c.tContato = c.chute.mascado ? ideal + CH.mascadoAposMs : Math.min(ideal + j, Math.max(ideal - j, c.chute.instante));
    }
    if (c.chute && c.tContato !== null && t >= c.tContato) {
      const dtMs = c.chute.mascado ? CH.mascadoAposMs : c.chute.instante - ideal;
      c.resolvido = resolverChute({ alvo: c.alvo!, contato: c.contato!, forca: c.chute.forca, dtMs, mascado: c.chute.mascado }, this.r);
      c.tSaida = t;
      this.mudarFase('BOLA_NO_AR', t);
      this.atualizarBolaNoAr(t);
    }
  }

  /** O goleiro humano ainda pode mandar um mergulho atrasado? */
  private aguardandoGoleiro(t: number) {
    const c = this.cobranca;
    if (this.semGoleiro || c.mergulho || this.ehCpu(c.goleiro)) return false;
    return t < c.tContato! + GO.toleranciaAtrasoMs + GO.esperaDecisaoMs;
  }

  private atualizarBolaNoAr(t: number) {
    const c = this.cobranca;
    if (!c.desfecho && !this.aguardandoGoleiro(t)) {
      const dt = c.mergulho ? c.mergulho.instante - c.tContato! : null;
      const zona = c.mergulho ? c.mergulho.zona : null;
      let d = resolverDefesa(c.resolvido!, { zona, dtMs: dt, semGoleiro: this.semGoleiro });
      if (this.resultadoForcado) {
        d = { ...d, resultado: this.resultadoForcado, tipoDefesa: this.resultadoForcado === 'DEFESA' ? 'espalmou' : null };
        this.resultadoForcado = null;
      }
      c.desfecho = d;
      c.repetir = d.resultado === 'DEFESA' && d.adiantado && c.repeticoes < P.maxRepeticoesPorCobranca;
      this.eventos.push({ tipo: 'desfecho', desfecho: d });
    }
    if (c.desfecho && t >= c.tSaida! + c.resolvido!.tempoVooMs + 450) this.fecharCobranca(t);
  }

  private fecharCobranca(t: number) {
    const c = this.cobranca;
    const d = c.desfecho!;
    c.narracao = this.narrador.narrar(c.resolvido!, d, c.repetir);
    if (!c.repetir) {
      if (this.modo === 'treino') {
        this.treino.chutes++;
        c.pontosTreino = pontosTreino(c.resolvido!, d.resultado);
        this.treino.pontos += c.pontosTreino;
      } else {
        this.disputa.registrar(c.batedor, d.resultado);
      }
    }
    c.replay = this.lanceApertado(c);
    this.historico.push(c);
    this.mudarFase('RESULTADO', t);
    this.eventos.push({ tipo: 'resultado', resultado: d.resultado, repetir: c.repetir });
  }

  private lanceApertado(c: Cobranca) {
    if (this.modo === 'treino' || c.repetir) return false;
    const d = c.desfecho!;
    const p = c.resolvido!.cruzamento;
    if (d.resultado === 'TRAVE' || d.resultado === 'TRAVE_E_ENTRA') return true;
    if (d.resultado === 'DEFESA' && (p.y > 1.5 || Math.abs(p.x) > 2.7)) return true;
    if (d.tipoDefesa === 'tocouEntrou') return true;
    if (ehGol(d.resultado) && this.disputa.encerrada) return true;
    return false;
  }

  get encerrada() {
    if (this.modo === 'treino') return this.treino.chutes >= P.chutesTreino;
    return this.disputa.encerrada;
  }

  private proxima(t: number) {
    const c = this.cobranca;
    if (c.repetir) {
      this.novaCobranca(t, c.repeticoes + 1);
      return;
    }
    if (this.encerrada) {
      this.mudarFase('FIM', t);
      this.eventos.push({ tipo: 'fim' });
      return;
    }
    this.novaCobranca(t);
  }

  /** Esvazia a fila de eventos. */
  consumirEventos(): EventoPartida[] {
    const e = this.eventos;
    this.eventos = [];
    return e;
  }

  /** Resumo em texto do fim de jogo para um lado ("3 defesas, 1 na trave"). */
  resumo(lado: Lado): string {
    let defesas = 0;
    let traves = 0;
    let gols = 0;
    let fora = 0;
    for (const c of this.historico) {
      if (c.repetir || !c.desfecho) continue;
      const r = c.desfecho.resultado;
      if (c.goleiro === lado && r === 'DEFESA') defesas++;
      if (c.batedor === lado) {
        if (ehGol(r)) gols++;
        if (r === 'TRAVE' || r === 'TRAVE_E_ENTRA') traves++;
        if (r === 'FORA') fora++;
      }
    }
    const partes: string[] = [];
    partes.push(`${gols} ${gols === 1 ? 'gol' : 'gols'}`);
    if (this.modo !== 'treino') partes.push(`${defesas} ${defesas === 1 ? 'defesa' : 'defesas'}`);
    if (traves) partes.push(`${traves} na trave`);
    if (fora) partes.push(`${fora} pra fora`);
    return partes.join(', ');
  }
}

export function pontosTreino(ch: ChuteResolvido, r: ResultadoCobranca): number {
  if (!ehGol(r)) return 0;
  const p = ch.cruzamento;
  for (const a of CONFIG.treino.alvos) if (Math.hypot(p.x - a.x, p.y - a.y) <= a.raio) return a.pontos;
  return CONFIG.treino.pontosGol;
}
