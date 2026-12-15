// Sincronização de relógio estilo NTP simples entre a tela (PC) e o celular.
// A tela manda ping com t0 (relógio da tela); o celular responde com tCel (relógio dele);
// a tela recebe em t1. Offset estimado = (t0 + rtt/2) − tCel. Usamos a mediana dos offsets
// das amostras de menor latência (são as menos distorcidas por filas na rede).

export interface Amostra {
  rtt: number;
  offset: number;
}

const mediana = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export class Relogio {
  private amostras: Amostra[] = [];
  constructor(
    private maxAmostras = 24,
    private melhores = 5,
  ) {}

  adicionar(t0: number, tRemoto: number, t1: number) {
    const rtt = Math.max(0, t1 - t0);
    this.amostras.push({ rtt, offset: t0 + rtt / 2 - tRemoto });
    if (this.amostras.length > this.maxAmostras) this.amostras.shift();
  }

  get pronto() {
    return this.amostras.length > 0;
  }

  /** Offset (local − remoto) em ms. */
  get offset(): number {
    const ord = [...this.amostras].sort((a, b) => a.rtt - b.rtt).slice(0, this.melhores);
    return mediana(ord.map((a) => a.offset));
  }

  /** Latência de ida (metade do RTT mediano das últimas amostras). */
  get latencia(): number {
    return mediana(this.amostras.slice(-5).map((a) => a.rtt)) / 2;
  }

  /** Converte um instante do relógio remoto para o local. */
  paraLocal(tRemoto: number) {
    return tRemoto + this.offset;
  }

  paraRemoto(tLocal: number) {
    return tLocal - this.offset;
  }
}
