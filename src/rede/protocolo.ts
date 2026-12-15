// Protocolo de mensagens entre a tela (PC, autoridade) e os controles (celulares).
// Toda mensagem tem `t` (tipo). `entrar` e `boasVindas` carregam a versão do protocolo.
// Pensado para a fase 2 (versus online): o estado da partida já sai daqui serializável.

import type { Dificuldade, Modo, ResultadoCobranca, Zona } from '../jogo/tipos';

export const VERSAO_PROTOCOLO = 3;

/** Cabeçalho do controle: cor do time e placar resumido. */
export interface Topo {
  cor: string;
  nome: string;
  placar: string;
  /** Texto curto do papel atual: "Você bate", "Você defende"… */
  papel: string;
  /** Número da cobrança (para o controle saber que é uma tela nova). */
  cobranca: number;
}

export interface OpcoesMenu {
  modo: Modo;
  dificuldade: Dificuldade;
}

export type TelaControle =
  | { nome: 'aguardando'; texto: string; subtexto?: string }
  | {
      nome: 'menu';
      dono: boolean;
      opcoes: OpcoesMenu;
      cor: string;
      coresOcupadas: string[];
      podeComecar: boolean;
      aviso: string;
    }
  /** apontar = a mira aparece na TV e o celular pode mirar apontando (fora do versus). */
  | { nome: 'mira'; mostrarAlvos: boolean; apontar: boolean }
  | { nome: 'contato'; apontar: boolean }
  /** `idealCel` está no relógio do celular. */
  /** paradinha: pode segurar para parar a corrida; efeitoNoGiro: o efeito vem do giro do pulso. */
  | { nome: 'balance'; idealCel: number; duracao: number; janela: number; mascadoApos: number; paradinha: boolean; efeitoNoGiro: boolean }
  | { nome: 'goleiro' }
  | {
      nome: 'resultado';
      resultado: ResultadoCobranca | 'REPETIR';
      titulo: string;
      subtitulo: string;
      /** bom para este jogador? (decide cor e ícone) */
      positivo: boolean;
      detalhe: string;
    }
  | { nome: 'fim'; titulo: string; placar: string; resumo: string; dono: boolean; venceu: boolean | null }
  | { nome: 'pausa'; texto: string };

export type NomeTela = TelaControle['nome'];

export type AcaoMenu = 'modo' | 'dificuldade' | 'cor' | 'comecar' | 'revanche' | 'voltarMenu';

/** Mensagens do controle para a tela. */
export type DoControle =
  | { t: 'entrar'; v: number; nome: string; idAparelho: string; vaga?: number; cor?: string }
  | { t: 'mira'; x: number; y: number; confirmar: boolean }
  /** confirmar = false: posição ao vivo do ponto na bola (mostrada na TV). */
  | { t: 'contato'; cx: number; cy: number; confirmar?: boolean }
  /** `instante` no relógio do celular; a tela converte. */
  | { t: 'chute'; instante: number; forca: number; mascado?: boolean; via: 'sensor' | 'toque'; efeito?: { cx: number; cy: number } }
  /** Segurou (inicio) ou soltou (fim) a paradinha. */
  | { t: 'paradinha'; fase: 'inicio' | 'fim'; instante: number }
  /** O que este celular sabe fazer (depois de ativar os sensores). */
  | { t: 'capacidade'; sensor: boolean }
  | { t: 'mergulho'; zona: Zona; instante: number }
  | { t: 'menu'; acao: AcaoMenu; valor?: string }
  | { t: 'proxima' }
  | { t: 'ping'; id: number }
  | { t: 'pong'; id: number; t0: number; tCel: number }
  | { t: 'sair' };

/** Mensagens da tela para o controle. */
export type DaTela =
  | { t: 'boasVindas'; v: number; vaga: number; cor: string; nome: string }
  | { t: 'tela'; tela: TelaControle; topo: Topo }
  | { t: 'resultado'; tela: Extract<TelaControle, { nome: 'resultado' }>; topo: Topo }
  | { t: 'ping'; id: number; t0: number }
  | { t: 'pong'; id: number }
  | { t: 'erro'; texto: string }
  | { t: 'sair' };

export function ehDoControle(m: unknown): m is DoControle {
  return typeof m === 'object' && m !== null && typeof (m as { t?: unknown }).t === 'string';
}

export const ehDaTela = ehDoControle as unknown as (m: unknown) => m is DaTela;
