// A CPU: goleiro que tenta "ler" o batedor e batedor que escolhe cantos com pesos.

import { CONFIG } from './config';
import { entre, sortearPeso, type Aleatorio } from './aleatorio';
import { ladoZona, zonaMaisProxima } from './chute';
import type { Contato, Dificuldade, PontoGol, Zona } from './tipos';

const CPU = CONFIG.cpu;

export interface DecisaoGoleiro {
  zona: Zona;
  /** Mergulha este tanto antes do momento ideal (ms). */
  antecedenciaMs: number;
  leu: boolean;
}

export function decidirGoleiroCpu(dif: Dificuldade, alvo: PontoGol, r: Aleatorio): DecisaoGoleiro {
  const leu = r() < CPU.leitura[dif];
  const zona = leu ? zonaMaisProxima(alvo) : sortearPeso<Zona>(r, CPU.pesosZona);
  const antecedenciaMs = entre(r, CPU.antecedenciaMergulhoMs.min, CPU.antecedenciaMergulhoMs.max);
  return { zona, antecedenciaMs, leu };
}

export interface PlanoBatedor {
  alvo: PontoGol;
  contato: Contato;
  forca: number;
  /** Atraso/adiantamento do chute em relação ao ideal (ms). */
  dtMs: number;
  /** Paradinha: começa este tanto antes do ideal e dura `duracao` ms. */
  paradinha?: { antes: number; duracao: number };
}

type Canto = 'baixo' | 'alto' | 'meiaAltura' | 'centro' | 'cavadinha';

export function planejarBatedorCpu(dif: Dificuldade, r: Aleatorio): PlanoBatedor {
  const canto = sortearPeso<Canto>(r, { baixo: 38, alto: 24, meiaAltura: 20, centro: 12, cavadinha: dif === 'facil' ? 2 : 6 });
  const s = r() < 0.5 ? -1 : 1;
  let alvo: PontoGol;
  let contato: Contato = { cx: entre(r, -0.2, 0.2), cy: entre(r, -0.2, 0.2) };
  let forca = entre(r, 0.58, 0.84);
  switch (canto) {
    case 'baixo':
      alvo = { x: s * entre(r, 2.3, 3.2), y: entre(r, 0.2, 0.55) };
      if (r() < 0.4) contato = { cx: 0, cy: entre(r, 0.5, 0.8) };
      break;
    case 'alto':
      alvo = { x: s * entre(r, 2.3, 3.2), y: entre(r, 1.55, 2.1) };
      break;
    case 'meiaAltura':
      alvo = { x: s * entre(r, 1.2, 2.4), y: entre(r, 0.5, 1.5) };
      if (r() < 0.5) contato = { cx: -s * entre(r, 0.5, 0.8), cy: 0 };
      break;
    case 'centro':
      alvo = { x: entre(r, -0.6, 0.6), y: entre(r, 0.4, 1.4) };
      break;
    case 'cavadinha':
      alvo = { x: entre(r, -0.4, 0.4), y: entre(r, 1.0, 1.5) };
      contato = { cx: 0, cy: -0.85 };
      forca = entre(r, 0.3, 0.42);
      break;
  }
  // Curva puxa a bola para o lado oposto ao toque: o batedor compensa mirando um pouco por fora.
  if (Math.abs(contato.cx) > 0.45) alvo.x += CONFIG.chute.curvaDeslocamentoM * contato.cx * 0.8;

  let dtMs = entre(r, -1, 1) * CPU.desvioTempoBatedorMs[dif];
  if (r() < CPU.chanceErroBatedor[dif]) {
    // Erro: ou bate forte demais ou perde o tempo
    if (r() < 0.5) forca = entre(r, 0.95, 1.15);
    else dtMs = (r() < 0.5 ? -1 : 1) * entre(r, 200, 300);
  }
  const paradinha = r() < CONFIG.paradinha.chanceCpu[dif] ? { antes: entre(r, 450, 750), duracao: entre(r, 350, 800) } : undefined;
  return { alvo, contato, forca, dtMs, paradinha };
}

/** O goleiro saiu cedo: o batedor CPU troca para o lado oposto? */
export function batedorTrocaCanto(dif: Dificuldade, r: Aleatorio) {
  return r() < CPU.trocaCantoGoleiroAdiantado[dif];
}

/** Novo alvo depois de ver o goleiro cair para um lado. */
export function alvoContrario(zonaGoleiro: Zona, alvo: PontoGol): PontoGol {
  const lado = ladoZona(zonaGoleiro);
  if (lado === 0) return { x: (alvo.x >= 0 ? 1 : -1) * 2.6, y: 0.5 };
  return { x: -lado * Math.max(1.8, Math.abs(alvo.x)), y: alvo.y };
}
