// Narração em texto: frases variadas, sem repetir a mesma em seguida.

import type { Desfecho, ChuteResolvido } from './chute';

const FRASES = {
  gol: ['Tá lá dentro!', 'É gol! Bola na rede!', 'Mandou pro fundo do barbante!', 'Sem chance pro goleiro!', 'Frio como geladeira de bar!'],
  golAngulo: ['No ângulo! Onde a coruja dorme!', 'Tirou tinta do ângulo!', 'Colocou com a mão!'],
  golDeslocou: ['Deslocou o goleiro!', 'Mandou o goleiro pro outro lado!', 'Goleiro foi buscar pipoca!'],
  golCavadinha: ['De cavadinha! Que categoria!', 'Cavou com a maior calma do mundo!'],
  golTocou: ['Tocou, mas não segurou!', 'Ele chegou a encostar… mas entrou!'],
  agarrou: ['Agarrou! Que segurança!', 'Encaixou firme!', 'Pegou que nem pastel quente!'],
  espalmou: ['Que defesa!', 'Espalmou! Defesaça!', 'Voou e mandou pra escanteio!', 'Paredão!'],
  trave: ['Carimbou a trave!', 'Na trave! Uhhh!', 'Bateu no ferro e saiu!'],
  travessao: ['Explodiu no travessão!', 'Travessão! Por pouco!'],
  traveEntra: ['Bateu na trave e entrou!', 'Beijou a trave e foi pra rede!'],
  isolou: ['Isolou!', 'Mandou pra arquibancada!', 'Essa foi pra lua!'],
  fora: ['Pra fora!', 'Raspando a trave… pra fora!', 'Errou o alvo!'],
  mascado: ['Pegou mal na bola…', 'Mascou o chute!'],
  adiantado: ['Goleiro se adiantou! Volta a cobrança!'],
} as const;

type Chave = keyof typeof FRASES;

export class Narrador {
  private ultima = '';
  constructor(private r: () => number = Math.random) {}

  frase(chave: Chave): string {
    const lista = FRASES[chave] as readonly string[];
    let escolha = lista[Math.floor(this.r() * lista.length)];
    if (lista.length > 1 && escolha === this.ultima) escolha = lista[(lista.indexOf(escolha) + 1) % lista.length];
    this.ultima = escolha;
    return escolha;
  }

  narrar(ch: ChuteResolvido, d: Desfecho, repetir: boolean): string {
    if (repetir) return this.frase('adiantado');
    const p = ch.cruzamento;
    switch (d.resultado) {
      case 'GOL':
        if (ch.efeito === 'cavadinha') return this.frase('golCavadinha');
        if (d.tipoDefesa === 'tocouEntrou') return this.frase('golTocou');
        if (Math.abs(p.x) > 2.7 && p.y > 1.6) return this.frase('golAngulo');
        if (d.distancia > 2.6 && !d.parado) return this.frase('golDeslocou');
        return this.frase('gol');
      case 'DEFESA':
        return this.frase(d.tipoDefesa === 'agarrou' ? 'agarrou' : 'espalmou');
      case 'TRAVE':
        return this.frase(d.moldura === 'travessao' ? 'travessao' : 'trave');
      case 'TRAVE_E_ENTRA':
        return this.frase('traveEntra');
      case 'FORA':
        if (ch.mascado) return this.frase('mascado');
        return this.frase(p.y > 2.9 ? 'isolou' : 'fora');
    }
  }
}
