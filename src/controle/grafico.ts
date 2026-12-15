// ?debug=1: gráfico ao vivo da intensidade do sensor, com o limiar e os picos detectados.

export class GraficoSensor {
  private pontos: { t: number; v: number; limiar: number }[] = [];
  private picos: { t: number; v: number }[] = [];
  private ctx: CanvasRenderingContext2D;
  private janelaMs = 3000;

  constructor(private canvas: HTMLCanvasElement) {
    canvas.hidden = false;
    this.ctx = canvas.getContext('2d')!;
    const loop = () => {
      this.desenhar();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  amostra(t: number, v: number, limiar: number) {
    this.pontos.push({ t, v, limiar });
    while (this.pontos.length && this.pontos[0].t < t - this.janelaMs) this.pontos.shift();
  }

  pico(t: number, v: number) {
    this.picos.push({ t, v });
    if (this.picos.length > 10) this.picos.shift();
  }

  private desenhar() {
    const c = this.canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = c.clientWidth * dpr;
    const hh = c.clientHeight * dpr;
    if (c.width !== w || c.height !== hh) {
      c.width = w;
      c.height = hh;
    }
    const g = this.ctx;
    g.clearRect(0, 0, w, hh);
    const agora = performance.now();
    const maxV = Math.max(60, ...this.pontos.map((p) => p.v));
    const X = (t: number) => w - ((agora - t) / this.janelaMs) * w;
    const Y = (v: number) => hh - (v / maxV) * (hh - 10) - 4;
    const ultimo = this.pontos.at(-1);
    if (ultimo) {
      g.strokeStyle = '#ffd23f';
      g.setLineDash([6 * dpr, 6 * dpr]);
      g.beginPath();
      g.moveTo(0, Y(ultimo.limiar));
      g.lineTo(w, Y(ultimo.limiar));
      g.stroke();
      g.setLineDash([]);
    }
    g.strokeStyle = '#2fd46f';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    this.pontos.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.v)) : g.moveTo(X(p.t), Y(p.v))));
    g.stroke();
    g.fillStyle = '#ff5252';
    for (const p of this.picos) {
      if (p.t < agora - this.janelaMs) continue;
      g.beginPath();
      g.arc(X(p.t), Y(p.v), 5 * dpr, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#fff';
    g.font = `${12 * dpr}px system-ui`;
    g.fillText(`intensidade ${ultimo ? ultimo.v.toFixed(1) : '—'} · limiar ${ultimo ? ultimo.limiar.toFixed(1) : '—'}`, 8 * dpr, 16 * dpr);
  }
}
