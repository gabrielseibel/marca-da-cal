// Tela do jogo (PC/TV). É a autoridade: guarda a partida, resolve os lances e diz a cada celular o que mostrar.

import './estilo.css';
import * as THREE from 'three';
import QRCode from 'qrcode';
import { CONFIG } from '../jogo/config';
import { Partida, type Cobranca, type EventoPartida, type Fase, type JogadorPartida } from '../jogo/partida';
import { CORES_TIME, NOME_DIFICULDADE, corHex, ehGol, type Dificuldade, type Modo, type PontoGol, type ResultadoCobranca, type Zona } from '../jogo/tipos';
import { qualidadeDoTempo, classificarEfeito, ROTULO_EFEITO } from '../jogo/chute';
import type { Lado } from '../jogo/regras';
import type { DaTela, DoControle, TelaControle, Topo } from '../rede/protocolo';
import { tipoRedeDaUrl } from '../rede/transporte';
import { NOME_ZONA } from '../controle/gestos';
import { Cena, type Qualidade } from './cena';
import { carregarRecursos, type Recursos } from './recursos';
import { Cameras, type Plano } from './cameras';
import { Lance, type Momento } from './lance';
import { Hud, type LadoPlacar } from './hud';
import { Audio } from './audio';
import { Sala, type Vaga } from './sala';
import { ControleTeclado, type PapelTeclado } from './teclado';
import { variarCor, visualAleatorio } from './personagens';

const params = new URLSearchParams(location.search);
const rede = tipoRedeDaUrl();
const debug = params.get('debug') === '1';
const agora = () => performance.now();
const P = CONFIG.partida;

const guardar = {
  ler<T>(k: string, padrao: T): T {
    try {
      const v = localStorage.getItem(k);
      return v === null ? padrao : (JSON.parse(v) as T);
    } catch {
      return padrao;
    }
  },
  gravar(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* sem armazenamento: tudo bem */
    }
  },
};

type Estado = 'inicio' | 'sala' | 'jogo';

const TITULO: Record<ResultadoCobranca, string> = {
  GOL: 'GOL!',
  DEFESA: 'DEFENDEU!',
  TRAVE: 'NA TRAVE!',
  TRAVE_E_ENTRA: 'GOL!',
  FORA: 'PRA FORA!',
};

class Jogo {
  readonly cena: Cena;
  readonly cams: Cameras;
  readonly lance: Lance;
  readonly hud: Hud;
  readonly audio = new Audio();
  readonly teclado: ControleTeclado;
  sala: Sala | null = null;
  partida: Partida | null = null;
  estado: Estado = 'inicio';
  opcoes = guardar.ler<{ modo: Modo; dificuldade: Dificuldade }>('mdc.opcoes', { modo: 'solo', dificuldade: 'medio' });
  qr = '';
  tJogo = 0;
  pausado = false;
  private ultimo = agora();
  private tReal = 0;
  private replayInicio = 0;
  private tResultado: number | null = null;
  private enviadas = new Map<number, string>();
  private idealCel = new Map<string, number>();
  private semente: number | null = null;
  private miraAoVivo: PontoGol | null = null;
  private contatoAoVivo: { cx: number; cy: number } | null = null;
  /** Para o teste: o alvo do batedor apareceu na tela durante um versus? */
  alvoApareceuNoVersus = false;
  private ultimoTick = 0;
  private emaQuadro = 16;
  private tempoLento = 0;
  private ultimaTrocaQualidade = 0;
  private quadros = 0;
  private fpsJanela = { t: agora(), n: 0, fps: 60 };
  ultimoResultado: { resultado: ResultadoCobranca; repetir: boolean } | null = null;
  recordeTreino = guardar.ler('mdc.recordeTreino', 0);
  novoRecorde = false;

  constructor(r: Recursos) {
    this.cena = new Cena(document.getElementById('jogo')!, r);
    this.cams = new Cameras(this.cena.camera);
    this.lance = new Lance(this.cena.scene, r);
    this.hud = new Hud(document.getElementById('hud')!);
    this.lance.aoEstufarRede = (x, y, f) => {
      this.cena.rede.estufar(x, y, f);
      this.audio.rede();
    };
    this.lance.aoBaterTrave = () => {
      this.audio.trave();
      this.cams.tremer(0.6);
    };
    this.teclado = new ControleTeclado(this.cena, this.hud, {
      mirando: (p) => (this.miraAoVivo = p),
      mirar: (p) => this.entrada(0, { t: 'mira', x: p.x, y: p.y, confirmar: true }),
      contato: (c) => this.entrada(0, { t: 'contato', cx: c.cx, cy: c.cy }),
      chutar: (inst, forca) => this.partida?.chutar(this.paraJogo(inst), forca),
      paradinha: (inicio, inst) => (inicio ? this.partida?.iniciarParadinha(this.paraJogo(inst)) : this.partida?.terminarParadinha(this.paraJogo(inst))),
      mergulhar: (z, inst) => this.partida?.mergulhar(z, this.paraJogo(inst)),
      proxima: () => this.partida?.avancar(this.tJogo),
    });
    this.hud.mudoBtn.addEventListener('click', () => this.alternarMudo());
    this.hud.telaCheiaBtn.addEventListener('click', () => this.telaCheia());
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'KeyM') this.alternarMudo();
      if (e.code === 'KeyF') this.telaCheia();
    });
    this.mostrarInicio();
    const loop = () => {
      this.quadro();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    // Se a aba ficar em segundo plano, o requestAnimationFrame para; a lógica segue andando.
    setInterval(() => {
      if (agora() - this.ultimoTick > 150) this.tick(agora());
    }, 50);
  }

  // ------------------------------------------------------------ entrada no jogo

  private alternarMudo() {
    this.audio.iniciar();
    const m = this.audio.alternarMudo();
    this.hud.mudoBtn.textContent = m ? '🔇' : '🔊';
  }

  private telaCheia() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }

  mostrarInicio(erro = '') {
    this.estado = 'inicio';
    this.hud.inicio({ criarSala: () => this.criarSala(), semCelular: () => this.semCelular() }, erro);
  }

  async criarSala() {
    this.audio.iniciar();
    this.hud.carregando('Criando a sala…');
    const sala = new Sala(rede);
    try {
      await sala.abrir();
    } catch (e) {
      this.mostrarInicio((e as Error).message);
      return;
    }
    this.ligarSala(sala);
    this.qr = await QRCode.toDataURL(sala.link, { margin: 1, width: 480, errorCorrectionLevel: 'M', color: { dark: '#0f2e22', light: '#ffffff' } });
    this.estado = 'sala';
    this.atualizarSala();
  }

  semCelular() {
    this.audio.iniciar();
    if (!this.sala) this.ligarSala(new Sala(rede));
    this.sala!.entrarTeclado();
    this.estado = 'sala';
    this.atualizarSala();
  }

  private ligarSala(sala: Sala) {
    this.sala = sala;
    sala.aoMudanca = () => {
      if (this.estado === 'sala') this.atualizarSala();
      this.enviarTelas();
    };
    sala.aoMensagem = (v, m) => this.entrada(v.indice, m);
    sala.aoEntrar = (v) => {
      this.enviadas.delete(v.indice);
      // O relógio do aparelho novo é outro: a barra do balanço precisa ser recalculada.
      for (const k of [...this.idealCel.keys()]) if (k.endsWith(`-${v.indice}`)) this.idealCel.delete(k);
    };
    sala.aoErroRede = (msg) => this.hud.toast(msg, 4000);
  }

  /** Lado da partida controlado por uma vaga (ou null se a vaga só assiste). */
  private ladoDaVaga(vaga: number): Lado | null {
    if (!this.partida) return null;
    if (this.partida.modo === 'versus') return vaga as Lado;
    return vaga === 0 ? 0 : null;
  }

  private vagaDoLado(lado: Lado): Vaga | null {
    if (!this.sala || !this.partida) return null;
    if (this.partida.modo === 'versus') return this.sala.vagas[lado];
    return lado === 0 ? this.sala.vagas[0] : null;
  }

  /** Relógio do jogo agora (entre um tick e outro ele continua andando, se não estiver pausado). */
  private tJogoAgora() {
    return this.pausado || !this.ultimoTick ? this.tJogo : this.tJogo + (agora() - this.ultimoTick);
  }

  /** Converte um instante de performance.now() para o relógio do jogo. */
  private paraJogo(instantePc: number) {
    return this.tJogoAgora() - (agora() - instantePc);
  }

  private paraCelular(v: Vaga, tJogo: number) {
    return v.relogio.paraRemoto(agora() + (tJogo - this.tJogoAgora()));
  }

  entrada(vaga: number, m: DoControle) {
    const p = this.partida;
    const v = this.sala?.vagas[vaga];
    if (m.t === 'menu') return this.acaoMenu(vaga, m.acao, m.valor);
    if (m.t === 'capacidade') {
      if (v) v.sensor = m.sensor;
      return;
    }
    if (!p || !v || this.pausado) return;
    if (m.t === 'proxima') return p.avancar(this.tJogo);
    const lado = this.ladoDaVaga(vaga);
    if (lado === null) return;
    const batedor = p.cobranca.batedor === lado;
    switch (m.t) {
      case 'mira':
        if (!batedor) return;
        if (m.confirmar) {
          p.definirMira({ x: m.x, y: m.y }, this.tJogo);
          this.miraAoVivo = null;
          // Celular com sensor: o efeito vem do giro do pulso no balanço, sem a etapa de tocar na bola.
          if (v.sensor && !v.teclado) p.pularContato(this.tJogo);
        } else this.miraAoVivo = { x: m.x, y: m.y };
        return;
      case 'contato':
        if (!batedor) return;
        if (m.confirmar === false) this.contatoAoVivo = { cx: m.cx, cy: m.cy };
        else p.definirContato({ cx: m.cx, cy: m.cy }, this.tJogo);
        return;
      case 'chute':
        if (!batedor) return;
        p.chutar(this.paraJogo(v.teclado ? m.instante : v.relogio.paraLocal(m.instante)), m.forca, !!m.mascado, m.efeito);
        return;
      case 'paradinha': {
        if (!batedor) return;
        const inst = this.paraJogo(v.teclado ? m.instante : v.relogio.paraLocal(m.instante));
        if (m.fase === 'inicio') p.iniciarParadinha(inst);
        else p.terminarParadinha(inst);
        return;
      }
      case 'mergulho':
        if (batedor) return;
        p.mergulhar(m.zona, this.paraJogo(v.teclado ? m.instante : v.relogio.paraLocal(m.instante)));
        return;
    }
  }

  // ------------------------------------------------------------ menu

  private requisitos(): { ok: boolean; aviso: string } {
    const s = this.sala;
    if (!s) return { ok: false, aviso: '' };
    const v0 = s.vagas[0];
    const v1 = s.vagas[1];
    if (!v0?.conectado) return { ok: false, aviso: 'Conecte um celular (ou jogue no teclado) para começar.' };
    if (this.opcoes.modo === 'versus' && !v1?.conectado) return { ok: false, aviso: 'O versus precisa de 2 jogadores: conecte o segundo celular.' };
    if (this.opcoes.modo === 'versus' && v0.teclado) return { ok: true, aviso: 'Jogador 1 no teclado, jogador 2 no celular.' };
    return { ok: true, aviso: '' };
  }

  acaoMenu(vaga: number, acao: string, valor?: string) {
    const s = this.sala;
    if (!s) return;
    const dono = vaga === 0;
    this.audio.clique();
    switch (acao) {
      case 'modo':
        if (dono && this.estado === 'sala' && (valor === 'solo' || valor === 'versus' || valor === 'treino')) this.opcoes.modo = valor;
        break;
      case 'dificuldade':
        if (dono && this.estado === 'sala' && valor && valor in NOME_DIFICULDADE) this.opcoes.dificuldade = valor as Dificuldade;
        break;
      case 'cor': {
        const v = s.vagas[vaga];
        if (v && valor && this.estado === 'sala') s.trocarCor(v, valor);
        break;
      }
      case 'comecar':
        if (dono && this.estado === 'sala') this.comecar();
        break;
      case 'revanche':
        if (dono && this.partida?.fase === 'FIM') this.comecar();
        break;
      case 'voltarMenu':
        if (dono && this.partida?.fase === 'FIM') this.voltarMenu();
        break;
    }
    guardar.gravar('mdc.opcoes', this.opcoes);
    if (this.estado === 'sala') this.atualizarSala();
    this.enviarTelas();
  }

  private atualizarSala() {
    const s = this.sala;
    if (!s || this.estado !== 'sala') return;
    const r = this.requisitos();
    this.hud.sala(
      {
        codigo: s.anfitriao ? s.codigo : '',
        link: s.anfitriao ? s.link : '',
        qr: s.anfitriao ? this.qr : '',
        local: s.tipo === 'local',
        jogadores: s.vagas.map((v) => (v ? { nome: v.nome, cor: v.cor, conectado: v.conectado, latencia: v.relogio.latencia, teclado: v.teclado } : null)),
        modo: this.opcoes.modo,
        dificuldade: this.opcoes.dificuldade,
        podeComecar: r.ok,
        aviso: r.aviso,
      },
      {
        modo: (m) => this.acaoMenu(0, 'modo', m),
        dificuldade: (d) => this.acaoMenu(0, 'dificuldade', d),
        cor: (vaga, c) => this.acaoMenu(vaga, 'cor', c),
        comecar: () => this.acaoMenu(0, 'comecar'),
        teclado: () => this.semCelular(),
      },
    );
  }

  comecar() {
    const s = this.sala;
    if (!s || !this.requisitos().ok) return;
    const v0 = s.vagas[0]!;
    const modo = this.opcoes.modo;
    const j0: JogadorPartida = { nome: v0.nome, cor: v0.cor, cpu: false };
    let j1: JogadorPartida;
    if (modo === 'versus') {
      const v1 = s.vagas[1]!;
      j1 = { nome: v1.nome, cor: v1.cor, cpu: false };
    } else {
      const cor = CORES_TIME.find((c) => c.id !== v0.cor && c.id !== s.vagas[1]?.cor)!.id;
      j1 = { nome: 'CPU', cor, cpu: true };
    }
    this.partida = new Partida({ modo, dificuldade: this.opcoes.dificuldade, jogadores: [j0, j1], semente: this.semente ?? undefined }, this.tJogo);
    this.semente = null;
    s.emJogo = true;
    this.estado = 'jogo';
    this.pausado = false;
    this.tResultado = null;
    this.ultimoResultado = null;
    this.novoRecorde = false;
    this.alvoApareceuNoVersus = false;
    this.idealCel.clear();
    this.hud.esconderPainel();
    this.cena.pintarTorcida(corHex(j0.cor), corHex(j1.cor));
    this.cena.alvosTreino.visible = modo === 'treino';
    this.audio.torcida(0.15);
    this.vestir();
    this.enviarTelas();
  }

  private voltarMenu() {
    this.partida = null;
    this.estado = 'sala';
    if (this.sala) {
      this.sala.emJogo = false;
      this.sala.limparDesconectados();
    }
    this.cena.alvosTreino.visible = false;
    this.cena.alvo.visible = false;
    this.cena.anel.visible = false;
    this.hud.resultado(null);
    this.hud.placar(null, null);
    this.hud.instrucao('');
    this.teclado.definirPapel(null);
    this.atualizarSala();
    this.enviarTelas();
  }

  /** Uniformes: batedor com a cor do time que bate, goleiro do outro time. */
  private vestir() {
    const p = this.partida;
    if (!p) return;
    const c = p.cobranca;
    const corB = corHex(p.jogadores[c.batedor].cor);
    const corG = corHex(p.jogadores[c.goleiro].cor);
    this.lance.batedor.setVisual({ camisa: corB, calcao: '#f4f4f4', meiao: corB });
    this.lance.goleiro.setVisual({ camisa: variarCor(corG, 0.8), calcao: '#1d1d1f', meiao: variarCor(corG, 0.8) });
    void visualAleatorio;
  }

  // ------------------------------------------------------------ telas dos celulares

  private topo(v: Vaga): Topo {
    const p = this.partida;
    let placar = '';
    let papel = '';
    let cobranca = 0;
    if (p) {
      cobranca = p.cobranca.indice * 10 + p.cobranca.repeticoes;
      if (p.modo === 'treino') placar = `${p.treino.pontos} pts`;
      else placar = p.disputa.placarTexto();
      const lado = this.ladoDaVaga(v.indice);
      if (lado === null) papel = 'Assistindo';
      else if (p.modo === 'treino') papel = `Chute ${Math.min(P.chutesTreino, p.treino.chutes + 1)}/${P.chutesTreino}`;
      else papel = p.cobranca.batedor === lado ? 'Você bate' : 'Você defende';
    }
    return { cor: v.cor, nome: v.nome, placar, papel, cobranca };
  }

  private telaPara(v: Vaga): TelaControle | null {
    const p = this.partida;
    const s = this.sala!;
    if (this.estado === 'sala' || !p) {
      const r = this.requisitos();
      return {
        nome: 'menu',
        dono: v.indice === 0,
        opcoes: { ...this.opcoes },
        cor: v.cor,
        coresOcupadas: s.coresOcupadas(v.indice),
        podeComecar: r.ok,
        aviso: r.aviso,
      };
    }
    if (this.pausado) return { nome: 'pausa', texto: 'Um controle caiu. Esperando ele voltar…' };
    const lado = this.ladoDaVaga(v.indice);
    if (lado === null) return { nome: 'aguardando', texto: 'Assistindo', subtexto: 'No modo solo só o jogador 1 joga. Olhe a tela!' };
    const c = p.cobranca;
    const bato = c.batedor === lado;
    switch (p.fase) {
      case 'PREPARANDO':
        return { nome: 'aguardando', texto: bato ? 'Você bate!' : 'Você defende!', subtexto: bato ? 'Prepare a pontaria.' : 'Observe o batedor na tela.' };
      case 'MIRA':
        return bato ? { nome: 'mira', mostrarAlvos: p.modo === 'treino', apontar: p.modo !== 'versus' } : { nome: 'aguardando', texto: 'Prepare-se para defender', subtexto: 'Observe o batedor na tela.' };
      case 'CONTATO':
        return bato ? { nome: 'contato', apontar: p.modo !== 'versus' } : { nome: 'aguardando', texto: 'Prepare-se para defender', subtexto: 'Quando ele correr, deslize!' };
      case 'CORRIDA':
      case 'BOLA_NO_AR': {
        if (!bato) return { nome: 'goleiro' };
        const chave = `${c.indice}-${c.repeticoes}-${v.indice}-${c.ideal}`;
        let ideal = this.idealCel.get(chave);
        if (ideal === undefined) {
          ideal = this.paraCelular(v, c.ideal!);
          this.idealCel.set(chave, ideal);
        }
        return {
          nome: 'balance',
          idealCel: ideal,
          duracao: c.duracaoCorrida,
          janela: CONFIG.chute.janelaBalancoMs,
          mascadoApos: CONFIG.chute.mascadoAposMs,
          paradinha: !c.paradinha,
          efeitoNoGiro: v.sensor,
        };
      }
      case 'RESULTADO':
      case 'REPLAY':
        return this.telaResultado(c, lado);
      case 'FIM':
        return this.telaFim(v, lado);
      default:
        return null;
    }
  }

  private telaResultado(c: Cobranca, lado: Lado): TelaControle {
    const d = c.desfecho!;
    const p = this.partida!;
    const bato = c.batedor === lado;
    if (c.repetir) return { nome: 'resultado', resultado: 'REPETIR', titulo: 'VOLTA!', subtitulo: 'Goleiro se adiantou! Volta a cobrança.', positivo: false, detalhe: '' };
    const gol = ehGol(d.resultado);
    let titulo = TITULO[d.resultado];
    if (d.resultado === 'FORA' && c.resolvido!.cruzamento.y > 2.9) titulo = 'ISOLOU!';
    const sub =
      d.resultado === 'TRAVE_E_ENTRA'
        ? 'Na trave e entrou!'
        : d.tipoDefesa === 'agarrou'
          ? 'Agarrou!'
          : d.tipoDefesa === 'espalmou'
            ? 'Espalmou!'
            : d.tipoDefesa === 'tocouEntrou'
              ? 'Tocou e entrou'
              : c.narracao;
    let detalhe = '';
    if (bato && c.resolvido) {
      const q = { perfeito: 'perfeito', bom: 'bom', adiantado: 'adiantado', atrasado: 'atrasado', mascado: 'mascado' }[c.resolvido.qualidade];
      detalhe = `Tempo ${q} · força ${c.chute!.forca.toFixed(2).replace('.', ',')} · ${Math.round(c.resolvido.velKmh)} km/h`;
      if (p.modo === 'treino') detalhe = `+${c.pontosTreino} ${c.pontosTreino === 1 ? 'ponto' : 'pontos'} · ` + detalhe;
    } else if (!bato) {
      detalhe = c.mergulho && !d.parado ? `Você: ${NOME_ZONA[c.mergulho.zona].toLowerCase()}${d.atrasado ? ' (atrasado)' : d.adiantado ? ' (adiantado)' : ''}` : 'Você ficou parado';
    }
    if (p.modo === 'treino') titulo = gol ? (c.pontosTreino > 1 ? `+${c.pontosTreino}!` : 'GOL!') : titulo;
    return { nome: 'resultado', resultado: d.resultado, titulo, subtitulo: sub, positivo: bato ? gol : !gol, detalhe };
  }

  private telaFim(v: Vaga, lado: Lado): TelaControle {
    const p = this.partida!;
    if (p.modo === 'treino')
      return { nome: 'fim', titulo: this.novoRecorde ? 'Novo recorde!' : 'Treino concluído', placar: `${p.treino.pontos} pontos`, resumo: `Recorde: ${this.recordeTreino} pontos`, dono: v.indice === 0, venceu: null };
    const venc = p.disputa.vencedor!;
    return {
      nome: 'fim',
      titulo: venc === lado ? 'Você venceu!' : `${p.jogadores[venc].nome} venceu`,
      placar: p.disputa.placarTexto(),
      resumo: p.resumo(lado),
      dono: v.indice === 0,
      venceu: venc === lado,
    };
  }

  enviarTelas() {
    const s = this.sala;
    if (!s) return;
    for (const v of s.jogadores) {
      if (!v.conectado || v.teclado) continue;
      const tela = this.telaPara(v);
      if (!tela) continue;
      const topo = this.topo(v);
      const msg: DaTela = tela.nome === 'resultado' ? { t: 'resultado', tela, topo } : { t: 'tela', tela, topo };
      const json = JSON.stringify(msg);
      if (this.enviadas.get(v.indice) === json) continue;
      this.enviadas.set(v.indice, json);
      s.enviar(v, msg);
    }
  }

  // ------------------------------------------------------------ laço

  private quadro() {
    const t = agora();
    const dt = Math.min(0.1, (t - this.ultimo) / 1000);
    this.ultimo = t;
    this.tick(t);
    this.desenhar(dt);
    this.medirDesempenho(dt);
  }

  private precisaPausar(): boolean {
    const p = this.partida;
    const s = this.sala;
    if (!p || !s || p.fase === 'FIM') return false;
    const vagas = p.modo === 'versus' ? [0, 1] : [0];
    return vagas.some((i) => !s.vagas[i]?.conectado);
  }

  tick(t: number) {
    const dtMs = Math.min(10000, t - (this.ultimoTick || t));
    this.ultimoTick = t;
    const p = this.partida;
    if (p) {
      const pausar = this.precisaPausar();
      if (pausar && !this.pausado) {
        this.pausado = true;
        this.hud.toast('Controle desconectado', 3000);
      } else if (!pausar && this.pausado) {
        this.pausado = false;
        if (p.fase === 'CORRIDA' || (p.fase === 'BOLA_NO_AR' && !p.cobranca.desfecho)) p.reiniciarCobranca(this.tJogo);
      }
      if (!this.pausado) {
        // O relógio do jogo acompanha o tempo real. Com a aba em segundo plano os ticks ficam
        // espaçados (até 1 s): avança em passos curtos para as fases andarem na ordem certa.
        const alvo = this.tJogo + dtMs;
        while (this.tJogo < alvo) {
          this.tJogo = Math.min(alvo, this.tJogo + 50);
          p.atualizar(this.tJogo);
        }
        for (const e of p.consumirEventos()) this.evento(e);
      }
    }
    this.enviarTelas();
  }

  private evento(e: EventoPartida) {
    const p = this.partida!;
    switch (e.tipo) {
      case 'fase':
        this.aoMudarFase(e.fase);
        break;
      case 'paradinha':
        if (e.parado) {
          this.hud.toast('Paradinha!', 1200);
          this.audio.uhh();
        }
        break;
      case 'apito': {
        this.audio.apito();
        this.audio.torcida(0.45, 0.8);
        // Passos do batedor: o último (mais forte) cai logo antes do momento ideal. É o metrônomo do chute.
        const c = p.cobranca;
        const falta = (c.ideal! - this.tJogo) / 1000;
        this.audio.passos([0.98, 0.72, 0.46, 0.2].map((d) => falta - d).filter((x) => x > 0.05));
        break;
      }
      case 'resultado': {
        this.tResultado = this.tJogo;
        this.ultimoResultado = { resultado: e.resultado, repetir: e.repetir };
        const gol = ehGol(e.resultado);
        if (e.repetir) this.audio.uhh();
        else if (gol) {
          this.audio.explosao();
          this.cena.torcida.agitar(1);
        } else {
          this.audio.uhh();
          this.cena.torcida.agitar(0.45);
          this.audio.torcida(0.2, 1);
        }
        if (p.modo === 'treino' && p.encerrada && p.treino.pontos > this.recordeTreino) {
          this.recordeTreino = p.treino.pontos;
          this.novoRecorde = true;
          guardar.gravar('mdc.recordeTreino', this.recordeTreino);
        }
        break;
      }
      case 'fim':
        this.audio.torcida(0.3, 1);
        break;
      default:
        break;
    }
  }

  private aoMudarFase(f: Fase) {
    const p = this.partida!;
    if (f === 'PREPARANDO') {
      this.tResultado = null;
      this.miraAoVivo = null;
      this.contatoAoVivo = null;
      this.vestir();
      this.audio.torcida(0.15, 1);
    }
    if (f === 'BOLA_NO_AR') {
      const forca = p.cobranca.chute?.forca ?? 0.5;
      this.audio.chute(forca);
      if (forca > 0.85) this.cams.tremer(Math.min(1, (forca - 0.7) * 2));
    }
    if (f === 'REPLAY') {
      this.replayInicio = agora();
      this.lance.rearmar(p.cobranca);
    }
  }

  // ------------------------------------------------------------ desenho

  private planoAtual(): Plano {
    const p = this.partida;
    if (this.estado !== 'jogo' || !p || p.fase === 'FIM') return 'aberta';
    if (p.fase === 'REPLAY') return 'replay';
    const c = p.cobranca;
    if (p.fase === 'RESULTADO' && this.tResultado !== null && this.tJogo - this.tResultado > 900 && !c.repetir) {
      const d = c.desfecho!;
      this.cams.heroi = ehGol(d.resultado) ? this.lance.batedor.osso('Hips') : this.lance.goleiro.osso('Hips');
      return 'heroi';
    }
    if (p.fase === 'RESULTADO') return this.cams.plano === 'heroi' ? 'heroi' : this.cams.plano;
    const goleiroHumano = !p.semGoleiro && !p.ehCpu(c.goleiro);
    const batedorHumano = !p.ehCpu(c.batedor);
    if (!batedorHumano && goleiroHumano) return 'goleiro';
    if (batedorHumano && goleiroHumano && (p.fase === 'CORRIDA' || p.fase === 'BOLA_NO_AR')) return 'goleiro';
    return 'batedor';
  }

  private desenhar(dt: number) {
    this.tReal += dt;
    const p = this.partida;
    const c = p?.cobranca ?? null;
    let tLance = this.tJogo;
    const replay = p?.fase === 'REPLAY';
    if (replay && c?.tSaida != null) tLance = c.tSaida - 1300 + (agora() - this.replayInicio) * P.velReplay;
    const momento: Momento = { t: tLance, tReal: this.tReal, fase: p?.fase ?? 'LOBBY', tResultado: replay ? null : this.tResultado, replay };
    const emJogo = this.estado === 'jogo' && !!p && p.fase !== 'FIM';
    this.lance.atualizar(emJogo ? c : null, momento, !!p?.semGoleiro);
    this.lance.batedor.raiz.visible = this.estado === 'jogo';
    this.lance.goleiro.raiz.visible = this.estado === 'jogo' ? !p?.semGoleiro : true;

    // Anel do tempo
    const anel = this.cena.anel;
    anel.visible = !!p && p.fase === 'CORRIDA' && !c!.chute && !this.pausado;
    if (anel.visible) {
      // Durante a paradinha o anel congela (o tempo efetivo da corrida para)
      const pd = c!.paradinha;
      const parado = pd ? Math.min(this.tJogo, pd.fim ?? this.tJogo) - pd.inicio : 0;
      const prog = (this.tJogo - Math.max(0, parado) - c!.inicioCorrida!) / c!.duracaoCorrida;
      const esc = Math.max(0.55, 2.3 - 1.3 * prog);
      this.cena.anelFecha.scale.setScalar(esc);
      (this.cena.anelFecha.material as THREE.MeshBasicMaterial).color.set(Math.abs(this.tJogo - c!.ideal!) < 60 ? '#2fd46f' : '#ffffff');
      anel.position.set(0, 0.35, CONFIG.campo.distanciaMarca);
      anel.quaternion.copy(this.cena.camera.quaternion);
    }

    // Alvo do batedor (nunca no versus)
    const alvo = this.cena.alvo;
    const mostraAlvo = !!p && p.modo !== 'versus' && !p.ehCpu(c!.batedor) && ['MIRA', 'CONTATO', 'CORRIDA'].includes(p.fase);
    const pontoAlvo = p?.fase === 'MIRA' ? this.miraAoVivo : c?.alvo;
    alvo.visible = mostraAlvo && !!pontoAlvo;
    if (alvo.visible) alvo.position.set(pontoAlvo!.x, pontoAlvo!.y, 0.05);
    if (p?.modo === 'versus' && alvo.visible) this.alvoApareceuNoVersus = true;

    // Ponto na bola (fora do versus): a TV mostra o que o celular está apontando
    const bt = this.hud.bolaToque;
    const tecladoB = !!c && this.vagaDoLado(c.batedor)?.teclado;
    const mostraBola = !!p && p.fase === 'CONTATO' && !p.ehCpu(c!.batedor) && p.modo !== 'versus' && !this.pausado;
    bt.hidden = !mostraBola;
    if (mostraBola && !tecladoB) {
      const ponto = bt.querySelector('.ponto') as HTMLElement;
      const previa = bt.querySelector('.previa') as HTMLElement;
      const cc = this.contatoAoVivo;
      ponto.hidden = !cc;
      if (cc) {
        ponto.style.left = `${50 + cc.cx * 42}%`;
        ponto.style.top = `${50 - cc.cy * 42}%`;
        const ef = classificarEfeito(cc, 0.7);
        previa.textContent = `${ROTULO_EFEITO[ef]}${classificarEfeito(cc, 0.3) === 'cavadinha' ? ' (fraco = cavadinha)' : ''} · toque no celular para confirmar`;
      } else previa.textContent = 'Aponte o celular (ou toque na bola dele) para escolher o efeito';
    }

    // Câmera
    this.cams.definir(this.planoAtual(), true);
    const bolaVisivel = p && (p.fase === 'BOLA_NO_AR' || p.fase === 'RESULTADO' || p.fase === 'REPLAY') ? this.lance.bola.position : null;
    this.cams.atualizar(dt, this.tReal, bolaVisivel);

    this.cena.atualizar(this.tReal, dt);
    this.atualizarHud();
    this.teclado.definirPapel(this.papelTeclado());
    this.teclado.atualizar();
    this.cena.render();
  }

  private papelTeclado(): PapelTeclado {
    const p = this.partida;
    const v0 = this.sala?.vagas[0];
    if (!p || !v0?.teclado || this.pausado) return null;
    const c = p.cobranca;
    const bato = c.batedor === 0;
    switch (p.fase) {
      case 'MIRA':
        return bato ? 'mira' : null;
      case 'CONTATO':
        return bato ? 'contato' : null;
      case 'CORRIDA':
        return bato ? (c.chute ? null : 'balance') : 'goleiro';
      case 'BOLA_NO_AR':
        return bato ? null : 'goleiro';
      case 'RESULTADO':
      case 'REPLAY':
        return 'resultado';
      default:
        return null;
    }
  }

  private atualizarHud() {
    const p = this.partida;
    const s = this.sala;
    if (this.estado === 'inicio') {
      this.hud.placar(null, null);
      this.hud.instrucao('');
      return;
    }
    if (this.estado === 'sala' || !p || !s) {
      this.hud.placar(null, null);
      this.hud.instrucao('');
      this.hud.resultado(null);
      this.hud.replay(false);
      if (debug) this.hud.depuracao(this.textoDepuracao());
      return;
    }
    const c = p.cobranca;
    const sinal = (lado: Lado) => {
      const v = this.vagaDoLado(lado);
      if (!v || v.teclado || p.ehCpu(lado)) return null;
      return { conectado: v.conectado, latencia: v.relogio.latencia };
    };
    if (p.modo === 'treino') {
      const bol = Array.from({ length: P.chutesTreino }, (_, i) => {
        const h = p.historico.filter((x) => !x.repetir)[i];
        return h ? (h.pontosTreino > 0 ? 'gol' : 'perdeu') : 'pendente';
      }) as LadoPlacar['bolinhas'];
      this.hud.placar(
        [
          { nome: p.jogadores[0].nome, cor: p.jogadores[0].cor, gols: p.treino.pontos, bolinhas: bol, sinal: sinal(0), batendo: true },
          { nome: '', cor: '', gols: 0, bolinhas: [], sinal: null, batendo: false },
        ],
        { titulo: `Treino · chute ${Math.min(P.chutesTreino, p.treino.chutes + (p.fase === 'RESULTADO' || p.fase === 'FIM' ? 0 : 1))}/${P.chutesTreino}`, sub: `Recorde: ${this.recordeTreino}`, morteSubita: false },
        true,
      );
    } else {
      const lados = ([0, 1] as Lado[]).map((l) => ({
        nome: p.jogadores[l].nome,
        cor: p.jogadores[l].cor,
        gols: p.disputa.gols(l),
        bolinhas: p.disputa.bolinhas(l),
        sinal: sinal(l),
        batendo: p.fase !== 'FIM' && c.batedor === l && p.fase !== 'RESULTADO' && p.fase !== 'REPLAY',
      })) as [LadoPlacar, LadoPlacar];
      const emResultado = (p.fase === 'RESULTADO' || p.fase === 'REPLAY' || p.fase === 'FIM') && !c.repetir;
      const num = emResultado ? p.disputa.cobrancas[c.batedor].length : p.disputa.numeroDaCobranca;
      const ms = num > CONFIG.partida.cobrancasRegulamentares;
      this.hud.placar(lados, { titulo: ms ? 'Morte súbita' : `Cobrança ${num}`, sub: `${NOME_DIFICULDADE[p.dificuldade]} · ${p.modo === 'versus' ? 'Versus' : 'Solo'}`, morteSubita: ms });
    }
    this.hud.instrucao(this.textoInstrucao());
    if (p.modo === 'treino') this.cena.telao(`${p.treino.pontos} PONTOS`, `Treino · recorde ${this.recordeTreino}`);
    else this.cena.telao(`${p.jogadores[0].nome.toUpperCase()} ${p.disputa.placarTexto()} ${p.jogadores[1].nome.toUpperCase()}`, p.disputa.morteSubita ? 'Morte súbita' : 'Disputa de pênaltis');

    // Resultado
    // No replay o letreiro sai da frente: fica só a faixa REPLAY.
    if (p.fase === 'RESULTADO' && c.desfecho) {
      const d = c.desfecho;
      const gol = ehGol(d.resultado);
      let titulo = c.repetir ? 'VOLTA A COBRANÇA!' : TITULO[d.resultado];
      if (!c.repetir && d.resultado === 'FORA' && c.resolvido!.cruzamento.y > 2.9) titulo = 'ISOLOU!';
      if (p.modo === 'treino' && gol) titulo = c.pontosTreino > 1 ? `+${c.pontosTreino} PONTOS!` : 'GOL! +1';
      const sub = c.repetir
        ? 'Goleiro se adiantou!'
        : d.resultado === 'TRAVE_E_ENTRA'
          ? 'Na trave e entrou!'
          : d.tipoDefesa === 'agarrou'
            ? 'Agarrou!'
            : d.tipoDefesa === 'espalmou'
              ? 'Espalmou!'
              : d.tipoDefesa === 'tocouEntrou'
                ? 'Tocou e entrou'
                : '';
      const resta = c.replay ? Math.max(0, P.replayDepoisMs + P.replayDuracaoMs - (this.tJogo - this.tResultado!)) : Math.max(0, P.autoAvancoMs - (this.tJogo - this.tResultado!));
      const ultima = p.encerrada && !c.repetir;
      const como = this.sala?.vagas[0]?.teclado && p.modo !== 'versus' ? 'Enter' : 'Enter ou botão no celular';
      const contagem = `${ultima ? 'Resultado final' : 'Próxima cobrança'} em ${Math.ceil(resta / 1000)}… <span style="opacity:.8">(${como})</span>`;
      // Solo: cores do ponto de vista do jogador. Versus: do batedor (igual às bolinhas do placar).
      const bom = p.modo === 'solo' && c.batedor === 1 ? !gol : gol;
      this.hud.resultado({ titulo, tom: c.repetir ? 'neutro' : bom ? 'bom' : 'ruim', icone: c.repetir ? '↺' : bom ? '✓' : '✕', sub, narracao: c.repetir ? '' : c.narracao, contagem });
    } else this.hud.resultado(null);
    this.hud.replay(p.fase === 'REPLAY');

    // Painéis
    if (this.pausado) this.hud.pausa('Controle desconectado — abra o link de novo no celular.');
    else if (p.fase === 'FIM') this.mostrarFim();
    else if (this.hud.painel) this.hud.esconderPainel();
    if (debug) this.hud.depuracao(this.textoDepuracao());
  }

  private textoInstrucao(): string {
    const p = this.partida!;
    const c = p.cobranca;
    const nb = p.jogadores[c.batedor].nome;
    const ng = p.jogadores[c.goleiro].nome;
    const tecladoB = this.vagaDoLado(c.batedor)?.teclado;
    const tecladoG = this.vagaDoLado(c.goleiro)?.teclado;
    const cpuB = p.ehCpu(c.batedor);
    const cpuG = p.ehCpu(c.goleiro) || p.semGoleiro;
    const versus = p.modo === 'versus';
    switch (p.fase) {
      case 'PREPARANDO':
        if (p.modo === 'treino') return 'Treino: acerte os alvos dos cantos!';
        return cpuB ? `${ng}, prepare-se para defender` : `${nb} vai bater`;
      case 'MIRA':
        if (cpuB) return 'Observe o batedor';
        if (tecladoB) return 'Clique no gol para mirar';
        return versus ? `${nb}: escolha seu canto no celular` : 'Aponte o celular para a TV para mirar · toque nele para confirmar';
      case 'CONTATO':
        if (cpuB) return 'Observe o batedor';
        if (tecladoB) return 'Clique na bola: onde o pé vai pegar?';
        return versus ? `${nb}: toque na bola no celular` : 'Aponte para o ponto da bola · toque no celular para confirmar';
      case 'CORRIDA': {
        if (c.paradinha && c.paradinha.fim === null) return `${nb} fez a <strong>paradinha</strong>…`;
        const bater = cpuB ? '' : tecladoB ? 'Segure <span class="tecla">ESPAÇO</span> e solte no tempo certo!' : 'Balance no tempo certo!';
        const pular = cpuG ? '' : tecladoG ? 'Setas <span class="tecla">←</span><span class="tecla">↑</span><span class="tecla">→</span> para pular!' : 'Jogue o celular para o lado para pular!';
        if (bater && pular) return `${nb}: ${bater} · ${ng}: ${pular}`;
        return bater || pular;
      }
      default:
        return '';
    }
  }

  private mostrarFim() {
    const p = this.partida!;
    const acoes = { revanche: () => this.acaoMenu(0, 'revanche'), menu: () => this.acaoMenu(0, 'voltarMenu') };
    if (p.modo === 'treino') {
      this.hud.fim(
        {
          titulo: this.novoRecorde ? 'Novo recorde!' : 'Treino concluído',
          placar: `${p.treino.pontos} pontos`,
          resumos: [{ nome: p.jogadores[0].nome, texto: `${p.resumo(0)} · recorde ${this.recordeTreino}` }],
          tom: this.novoRecorde ? 'bom' : 'neutro',
        },
        acoes,
      );
      return;
    }
    const v = p.disputa.vencedor!;
    const humanoPerdeu = p.modo === 'solo' && v === 1;
    this.hud.fim(
      {
        titulo: `${p.jogadores[v].nome} venceu!`,
        placar: p.disputa.placarTexto(),
        resumos: ([0, 1] as Lado[]).map((l) => ({ nome: p.jogadores[l].nome, texto: p.resumo(l) || '—' })),
        tom: humanoPerdeu ? 'ruim' : 'bom',
      },
      acoes,
    );
  }

  private textoDepuracao() {
    const p = this.partida;
    const vs = this.sala?.jogadores.map((v) => `v${v.indice} ${v.nome} ${v.conectado ? 'on' : 'off'} lat ${v.relogio.latencia.toFixed(0)} off ${v.relogio.offset.toFixed(0)}`).join('\n') ?? '';
    return `fps ${this.fpsJanela.fps.toFixed(0)} · quadro ${this.emaQuadro.toFixed(1)} ms · qualidade ${this.cena.qualidade}\nfase ${p?.fase ?? this.estado} · tJogo ${(this.tJogo / 1000).toFixed(1)} s\n${vs}`;
  }

  private medirDesempenho(dt: number) {
    const ms = dt * 1000;
    this.emaQuadro += (ms - this.emaQuadro) * 0.05;
    this.quadros++;
    this.fpsJanela.n++;
    const t = agora();
    if (t - this.fpsJanela.t > 1000) {
      this.fpsJanela.fps = (this.fpsJanela.n * 1000) / (t - this.fpsJanela.t);
      this.fpsJanela = { t, n: 0, fps: this.fpsJanela.fps };
    }
    // Quadro passando de 20 ms por mais de 2 s: reduz a qualidade (um degrau a cada 3 s).
    if (this.quadros < 60 || document.visibilityState !== 'visible') return;
    if (this.emaQuadro > 20) this.tempoLento += dt;
    else this.tempoLento = Math.max(0, this.tempoLento - dt);
    if (this.tempoLento > 2 && this.cena.qualidade > 0 && t - this.ultimaTrocaQualidade > 3000) {
      this.cena.setQualidade((this.cena.qualidade - 1) as Qualidade);
      this.ultimaTrocaQualidade = t;
      this.tempoLento = 0;
      if (debug) this.hud.toast(`Qualidade reduzida para ${this.cena.qualidade}`);
    }
  }

  // ------------------------------------------------------------ testes

  api() {
    const j = this;
    return {
      estado: () => {
        const p = j.partida;
        const c = p?.cobranca;
        return {
          estado: j.estado,
          fase: p?.fase ?? null,
          modo: p?.modo ?? j.opcoes.modo,
          dificuldade: j.opcoes.dificuldade,
          pausado: j.pausado,
          codigo: j.sala?.codigo ?? '',
          link: j.sala?.anfitriao ? j.sala.link : '',
          placar: p ? [p.disputa.gols(0), p.disputa.gols(1)] : null,
          cobrancas: p ? p.disputa.cobrancas : null,
          vencedor: p?.disputa.vencedor ?? null,
          treino: p ? { ...p.treino } : null,
          cobranca: c
            ? { indice: c.indice, batedor: c.batedor, repeticoes: c.repeticoes, chute: c.chute, mergulho: c.mergulho, desfecho: c.desfecho, resolvido: c.resolvido, repetir: c.repetir, paradinha: c.paradinha, ideal: c.ideal }
            : null,
          ultimoResultado: j.ultimoResultado,
          vagas: j.sala?.vagas.map((v) => (v ? { nome: v.nome, cor: v.cor, conectado: v.conectado, latencia: v.relogio.latencia, offset: v.relogio.offset, teclado: v.teclado } : null)) ?? [],
          alvoVisivel: j.cena.alvo.visible,
          alvoApareceuNoVersus: j.alvoApareceuNoVersus,
          camera: j.cams.plano,
          qualidade: j.cena.qualidade,
          fps: j.fpsJanela.fps,
          quadroMs: j.emaQuadro,
          painel: j.hud.painel,
        };
      },
      criarSala: () => j.criarSala(),
      semCelular: () => j.semCelular(),
      menu: (acao: string, valor?: string) => j.acaoMenu(0, acao, valor),
      comecar: () => j.comecar(),
      semente: (n: number) => (j.semente = n),
      forcarResultado: (r: ResultadoCobranca) => j.partida && (j.partida.resultadoForcado = r),
      proxima: () => j.partida?.avancar(j.tJogo),
      qualidade: (q: Qualidade) => j.cena.setQualidade(q),
      /** Entradas como se fossem do teclado/mouse do PC (jogador da vaga 0). */
      teclado: {
        mirar: (x: number, y: number) => j.entrada(0, { t: 'mira', x, y, confirmar: true }),
        contato: (cx: number, cy: number) => j.entrada(0, { t: 'contato', cx, cy }),
        /** Chuta com a força dada, desvioMs depois do momento ideal. */
        chutar: (forca: number, desvioMs = 0) => {
          const c = j.partida?.cobranca;
          if (!c?.ideal) return false;
          const quando = c.ideal + desvioMs - j.tJogo;
          setTimeout(() => j.partida?.chutar(c.ideal! + desvioMs, forca), Math.max(0, quando));
          return true;
        },
        /** Paradinha: começa `antesMs` antes do ideal e dura `ms`. */
        paradinha: (antesMs: number, ms: number) => {
          const c = j.partida?.cobranca;
          if (!c?.ideal) return false;
          const inicio = c.ideal - antesMs;
          setTimeout(() => {
            j.partida?.iniciarParadinha(inicio);
            setTimeout(() => j.partida?.terminarParadinha(inicio + ms), ms);
          }, Math.max(0, inicio - j.tJogo));
          return true;
        },
        /** Mergulha na zona, dtMs depois do momento ideal (negativo = antes). */
        mergulhar: (zona: Zona, dtMs = -150) => {
          const c = j.partida?.cobranca;
          if (!c?.ideal) return false;
          const quando = c.ideal + dtMs - j.tJogo;
          setTimeout(() => j.partida?.mergulhar(zona, c.ideal! + dtMs), Math.max(0, quando));
          return true;
        },
      },
      qualidadeDoTempo,
      /** Depuração visual: acesso à cena e à câmera. */
      depuracao: () => ({ cena: j.cena, cams: j.cams, lance: j.lance }),
    };
  }
}

declare global {
  interface Window {
    __marca: unknown;
  }
}

// Carrega a arte (com barra de progresso) e só então monta o jogo.
{
  const tela = document.getElementById('carregando')!;
  const barra = tela.querySelector('i') as HTMLElement;
  const texto = tela.querySelector('span') as HTMLElement;
  carregarRecursos((f) => {
    barra.style.width = `${Math.round(f * 100)}%`;
    texto.textContent = `Preparando o estádio… ${Math.round(f * 100)}%`;
  })
    .then((r) => {
      const jogo = new Jogo(r);
      // ?qualidade=0|1|2 fixa o nível gráfico (os testes automáticos usam 0)
      const q = new URLSearchParams(location.search).get('qualidade');
      if (q !== null) jogo.cena.setQualidade(Math.max(0, Math.min(2, Number(q))) as Qualidade);
      // ?teste=1: testes automáticos com WebGL por software — sem estádio e sem torcida (só a lógica importa)
      if (new URLSearchParams(location.search).get('teste') === '1') jogo.cena.modoTeste();
      window.__marca = jogo.api();
      tela.classList.add('sumir');
      setTimeout(() => tela.remove(), 600);
    })
    .catch((e) => {
      console.error(e);
      texto.textContent = 'Não deu para carregar o estádio. Verifique a internet e recarregue a página.';
    });
}
