// Resolução do chute (para onde a bola vai) e da defesa (o goleiro alcança?). Lógica pura.

import { CONFIG, kmh } from './config';
import { noDisco, type Aleatorio } from './aleatorio';
import type { Contato, Efeito, PontoGol, ResultadoCobranca, TipoDefesa, Zona } from './tipos';

const C = CONFIG.chute;
const G = CONFIG.goleiro;
const CAMPO = CONFIG.campo;
const MEIA = CAMPO.larguraGol / 2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export interface EntradaChute {
  alvo: PontoGol;
  contato: Contato;
  /** Força normalizada (0 a 1,2). */
  forca: number;
  /** Instante do balanço menos o momento ideal, em ms (negativo = adiantou). */
  dtMs: number;
  mascado?: boolean;
}

export type QualidadeTempo = 'perfeito' | 'bom' | 'adiantado' | 'atrasado' | 'mascado';

export interface ChuteResolvido {
  alvo: PontoGol;
  /** Onde a bola cruza o plano da linha do gol (antes de o goleiro mexer nela). */
  cruzamento: PontoGol;
  velKmh: number;
  efeito: Efeito;
  /** Curva lateral: sinal = para que lado (em x) a bola faz a curva; módulo 0–1. */
  curva: number;
  /** Fração de "efeito enganoso" que reduz o alcance do goleiro. */
  forcaEfetiva: number;
  tempoVooMs: number;
  desvioM: number;
  mascado: boolean;
  qualidade: QualidadeTempo;
  dtMs: number;
}

export function classificarEfeito(c: Contato, forca: number): Efeito {
  if (c.cy < -0.45 && forca <= C.cavadinhaForcaMax) return 'cavadinha';
  if (Math.abs(c.cx) > 0.45 && Math.abs(c.cx) >= Math.abs(c.cy)) return 'curva';
  if (c.cy > 0.45) return 'rasteira';
  if (c.cy < -0.45) return 'alta';
  return 'reto';
}

export const ROTULO_EFEITO: Record<Efeito, string> = {
  reto: 'Reta e firme',
  curva: 'Curva',
  rasteira: 'Rasteira',
  alta: 'Sobe',
  cavadinha: 'Cavadinha',
};

/**
 * Efeito escolhido pelo movimento do balanço (sem tocar na bola):
 * giro do pulso (graus, + = para a esquerda) → curva; componente vertical (m/s², + = de baixo para cima) → bola por baixo.
 */
export function efeitoDoBalanco(torcaoGraus: number, subida: number): Contato {
  const E = CONFIG.efeito;
  let cx = Math.max(-1, Math.min(1, torcaoGraus / E.grausCurvaMax));
  let cy = Math.max(-1, Math.min(1, -subida / E.subidaMax));
  if (Math.abs(cx) < E.zonaMortaCurva) cx = 0;
  if (Math.abs(cy) < E.zonaMortaAltura) cy = 0;
  return { cx, cy };
}

export function qualidadeDoTempo(dtMs: number, mascado = false): QualidadeTempo {
  if (mascado) return 'mascado';
  const a = Math.abs(dtMs);
  if (a <= 45) return 'perfeito';
  if (a <= 120) return 'bom';
  return dtMs < 0 ? 'adiantado' : 'atrasado';
}

export function velocidadeDaForca(forca: number): number {
  const t = clamp((forca - C.forcaParaVelMin) / (C.forcaParaVelMax - C.forcaParaVelMin), 0, 1);
  return lerp(C.velMinKmh, C.velMaxKmh, t);
}

export function resolverChute(e: EntradaChute, r: Aleatorio): ChuteResolvido {
  const mascado = !!e.mascado;
  const forca = mascado ? C.forcaMascado : clamp(e.forca, 0, 1.2);
  const efeito = mascado ? 'reto' : classificarEfeito(e.contato, forca);
  const dt = mascado ? C.mascadoAposMs : e.dtMs;

  // Velocidade
  let vel = velocidadeDaForca(forca);
  if (efeito === 'reto') vel *= 1 + C.retoBonusVel;
  if (efeito === 'cavadinha') vel = C.cavadinhaVelKmh;
  if (mascado) vel = 52;

  // Desvio: tempo, força fora da faixa ideal e o tipo de batida
  const tTempo = clamp(Math.abs(dt) / C.janelaBalancoMs, 0, 1.25);
  let desvio = lerp(C.desvioMinM, C.desvioMaxM, Math.min(1, tTempo)) * (tTempo > 1 ? 1.15 : 1);
  if (forca > C.forcaIdealMax) desvio += (forca - C.forcaIdealMax) * C.desvioPorForcaExcessiva;
  if (forca < C.forcaIdealMin && efeito !== 'cavadinha' && !mascado) desvio += (C.forcaIdealMin - forca) * C.desvioPorForcaFraca;
  if (efeito === 'reto') desvio *= 1 - C.retoReduzDesvio;
  if (mascado) desvio = 0.8;

  const d = noDisco(r);
  let x = e.alvo.x + d.x * desvio;
  let y = e.alvo.y + d.y * desvio * 0.8;

  // Efeitos da batida
  let curva = 0;
  if (efeito === 'curva') {
    x -= C.curvaDeslocamentoM * e.contato.cx;
    curva = -Math.sign(e.contato.cx) * Math.min(1, Math.abs(e.contato.cx));
  }
  if (efeito === 'rasteira') y -= C.rasteiraAbaixaM * e.contato.cy;
  if (efeito === 'alta') y += C.embaixoSobeM * -e.contato.cy;
  if (mascado) y = Math.min(y, 0.5);

  // Força demais sobe a bola (pior batendo embaixo)
  if (forca > C.forcaRiscoIsolar && !mascado) {
    const risco = (forca - C.forcaRiscoIsolar) / (1.2 - C.forcaRiscoIsolar);
    const extra = risco * (C.isolarAlturaExtra + C.isolarBonusEmbaixo * Math.max(0, -e.contato.cy));
    y += extra * (0.8 + 0.4 * r());
  }
  y = Math.max(CAMPO.raioBola, y);

  const dist = Math.hypot(CAMPO.distanciaMarca, x, y - CAMPO.raioBola);
  const tempoVooMs = (dist / kmh(vel)) * 1000;

  return {
    alvo: { ...e.alvo },
    cruzamento: { x, y },
    velKmh: vel,
    efeito,
    curva,
    forcaEfetiva: forca,
    tempoVooMs,
    desvioM: desvio,
    mascado,
    qualidade: qualidadeDoTempo(e.dtMs, mascado),
    dtMs: dt,
  };
}

// ---------------------------------------------------------------- Defesa

/** Lado da zona em coordenadas do mundo: esquerda do goleiro = direita do batedor = x positivo. */
export function ladoZona(z: Zona): -1 | 0 | 1 {
  if (z.endsWith('-esq')) return 1;
  if (z.endsWith('-dir')) return -1;
  return 0;
}

export function centroZona(z: Zona): PontoGol {
  const s = ladoZona(z);
  if (z.startsWith('baixo')) return { x: s * G.centroBaixoLateral.x, y: G.centroBaixoLateral.y };
  if (z.startsWith('alto')) return { x: s * G.centroAltoLateral.x, y: G.centroAltoLateral.y };
  if (z === 'meio-alto') return { ...G.centroMeioAlto };
  return { ...G.centroMeio };
}

export function alcanceZona(z: Zona) {
  return ladoZona(z) === 0 ? G.alcanceMeioM : G.alcanceLateralM;
}

/** Zona cujo centro fica mais perto do ponto. */
export function zonaMaisProxima(p: PontoGol): Zona {
  let melhor: Zona = 'meio';
  let dm = Infinity;
  for (const z of ['baixo-esq', 'alto-esq', 'meio', 'meio-alto', 'alto-dir', 'baixo-dir'] as Zona[]) {
    const c = centroZona(z);
    const d = Math.hypot(c.x - p.x, c.y - p.y) / alcanceZona(z);
    if (d < dm) {
      dm = d;
      melhor = z;
    }
  }
  return melhor;
}

export interface EntradaDefesa {
  /** null = não pulou (ou pulou tarde demais): fica parado no meio. */
  zona: Zona | null;
  /** Instante do mergulho menos o instante do contato, em ms. */
  dtMs: number | null;
  /** Treino: não tem goleiro. */
  semGoleiro?: boolean;
}

export type Moldura = 'poste-esq' | 'poste-dir' | 'travessao';

export interface Desfecho {
  resultado: ResultadoCobranca;
  tipoDefesa: TipoDefesa;
  /** Goleiro saiu antes da janela (adiantado). */
  adiantado: boolean;
  /** Zona usada de fato (parado = meio). */
  zona: Zona;
  parado: boolean;
  atrasado: boolean;
  alcanceEfetivo: number;
  distancia: number;
  moldura: Moldura | null;
}

/** Distância do centro da bola até a moldura do gol (traves e travessão). */
export function distanciaMoldura(p: PontoGol): { d: number; qual: Moldura } {
  const xPoste = MEIA + CAMPO.raioTrave;
  const yTrav = CAMPO.alturaGol + CAMPO.raioTrave;
  const distPoste = (sx: number) => {
    const dy = p.y > yTrav ? p.y - yTrav : 0;
    return Math.hypot(p.x - sx * xPoste, dy);
  };
  const dTrav = Math.hypot(Math.abs(p.x) > xPoste ? Math.abs(p.x) - xPoste : 0, p.y - yTrav);
  const dE = distPoste(1);
  const dD = distPoste(-1);
  // "esq"/"dir" aqui seguem a perspectiva do goleiro, como as zonas.
  if (dTrav <= dE && dTrav <= dD) return { d: dTrav, qual: 'travessao' };
  return dE < dD ? { d: dE, qual: 'poste-esq' } : { d: dD, qual: 'poste-dir' };
}

export function dentroDoGol(p: PontoGol) {
  return Math.abs(p.x) < MEIA && p.y < CAMPO.alturaGol;
}

export function fatorTempoGoleiro(dtMs: number | null): { fator: number; adiantado: boolean; parado: boolean; atrasado: boolean } {
  if (dtMs === null) return { fator: 0.7, adiantado: false, parado: true, atrasado: false };
  if (dtMs < -G.caiuAntesMs) return { fator: G.alcanceCaiuAntes, adiantado: true, parado: false, atrasado: false };
  if (dtMs < -G.janelaIdealAntesMs) return { fator: 1, adiantado: true, parado: false, atrasado: false };
  if (dtMs <= 0) return { fator: 1, adiantado: false, parado: false, atrasado: false };
  if (dtMs <= G.toleranciaAtrasoMs) return { fator: G.alcanceAtrasado, adiantado: false, parado: false, atrasado: true };
  return { fator: 0.7, adiantado: false, parado: true, atrasado: true };
}

export function fatorVelocidade(velKmh: number) {
  const t = clamp((velKmh - C.velMinKmh) / (C.velMaxKmh - C.velMinKmh), 0, 1);
  return lerp(G.fatorAlcanceVelMin, G.fatorAlcanceVelMax, t);
}

export function resolverDefesa(ch: ChuteResolvido, d: EntradaDefesa): Desfecho {
  const p = ch.cruzamento;
  const moldura = distanciaMoldura(p);
  const bateMoldura = moldura.d < CAMPO.raioBola + CAMPO.raioTrave;
  const noGol = dentroDoGol(p);
  const tempo = fatorTempoGoleiro(d.zona === null ? null : d.dtMs);
  const zona: Zona = d.zona === null || tempo.parado ? 'meio' : d.zona;

  const base = (r: ResultadoCobranca, tipo: TipoDefesa, alcance = 0, dist = Infinity): Desfecho => ({
    resultado: r,
    tipoDefesa: tipo,
    adiantado: tempo.adiantado && !d.semGoleiro,
    zona,
    parado: tempo.parado,
    atrasado: tempo.atrasado,
    alcanceEfetivo: alcance,
    distancia: dist,
    moldura: r === 'TRAVE' || r === 'TRAVE_E_ENTRA' ? moldura.qual : null,
  });

  if (!noGol && !bateMoldura) return base('FORA', null);

  if (!d.semGoleiro) {
    const centro = centroZona(zona);
    const alcance =
      alcanceZona(zona) * tempo.fator * fatorVelocidade(ch.velKmh) * (ch.efeito === 'curva' ? 1 - C.curvaReduzAlcance * Math.abs(ch.curva) : 1);
    const dist = Math.hypot(p.x - centro.x, p.y - centro.y);
    if (dist <= alcance * G.margemAgarrar && ch.velKmh <= G.velMaxAgarrarKmh) return base('DEFESA', 'agarrou', alcance, dist);
    if (dist <= alcance * G.margemEspalmar) return base('DEFESA', 'espalmou', alcance, dist);
    const tocou = dist <= alcance * G.margemTocouEntrou;
    if (bateMoldura) return base(noGol ? 'TRAVE_E_ENTRA' : 'TRAVE', null, alcance, dist);
    return base('GOL', tocou ? 'tocouEntrou' : null, alcance, dist);
  }

  if (bateMoldura) return base(noGol ? 'TRAVE_E_ENTRA' : 'TRAVE', null);
  return base('GOL', null);
}
