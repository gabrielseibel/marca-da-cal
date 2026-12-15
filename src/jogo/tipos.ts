// Tipos compartilhados entre a lógica, a tela e o controle (sem three.js e sem DOM).

export type Modo = 'solo' | 'versus' | 'treino';
export type Dificuldade = 'facil' | 'medio' | 'dificil';

/** Zonas de defesa, na perspectiva do goleiro (esquerda do goleiro = esquerda na tela com a câmera atrás dele). */
export type Zona = 'baixo-esq' | 'alto-esq' | 'meio' | 'meio-alto' | 'alto-dir' | 'baixo-dir';
export const ZONAS: Zona[] = ['baixo-esq', 'alto-esq', 'meio', 'meio-alto', 'alto-dir', 'baixo-dir'];

export type ResultadoCobranca = 'GOL' | 'DEFESA' | 'TRAVE' | 'TRAVE_E_ENTRA' | 'FORA';

/** Como a defesa aconteceu (para o visual e a narração). */
export type TipoDefesa = 'agarrou' | 'espalmou' | 'tocouEntrou' | null;

export const ehGol = (r: ResultadoCobranca) => r === 'GOL' || r === 'TRAVE_E_ENTRA';

/** Ponto na boca do gol: x em metros (0 = centro, + = direita vista do batedor), y altura em metros. */
export interface PontoGol {
  x: number;
  y: number;
}

/** Ponto tocado na bola: cx, cy em [-1, 1] (cy positivo = em cima da bola). */
export interface Contato {
  cx: number;
  cy: number;
}

export type Efeito = 'reto' | 'curva' | 'rasteira' | 'alta' | 'cavadinha';

export const CORES_TIME = [
  { id: 'coral', nome: 'Coral', hex: '#ff5a4e' },
  { id: 'turquesa', nome: 'Turquesa', hex: '#18c3b5' },
  { id: 'ouro', nome: 'Ouro', hex: '#ffc21a' },
  { id: 'roxo', nome: 'Roxo', hex: '#8a5cf6' },
  { id: 'limao', nome: 'Limão', hex: '#8fd61f' },
  { id: 'anil', nome: 'Anil', hex: '#2f6bff' },
] as const;
export type CorId = (typeof CORES_TIME)[number]['id'];
export const corHex = (id: string) => CORES_TIME.find((c) => c.id === id)?.hex ?? '#888888';

export const NOME_DIFICULDADE: Record<Dificuldade, string> = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };
export const NOME_MODO: Record<Modo, string> = { solo: 'Solo x CPU', versus: 'Versus (2 celulares)', treino: 'Treino' };
