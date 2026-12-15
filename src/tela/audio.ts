// Áudio sintetizado com Web Audio: apito, chute, rede, trave e torcida. Nenhum arquivo de som.

export class Audio {
  private ctx: AudioContext | null = null;
  private mestre: GainNode | null = null;
  private torcidaGanho: GainNode | null = null;
  private ruido: AudioBuffer | null = null;
  mudo = false;

  /** Precisa de um gesto do usuário para começar. */
  iniciar() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.mestre = this.ctx.createGain();
    this.mestre.gain.value = this.mudo ? 0 : 0.8;
    this.mestre.connect(this.ctx.destination);
    // Ruído rosado aproximado (para torcida, rede e batida)
    const n = this.ctx.sampleRate * 3;
    this.ruido = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.ruido.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029591;
      b1 = 0.985 * b1 + w * 0.032534;
      b2 = 0.95 * b2 + w * 0.048056;
      d[i] = (b0 + b1 + b2 + w * 0.1) * 0.5;
    }
    this.iniciarTorcida();
  }

  alternarMudo() {
    this.mudo = !this.mudo;
    if (this.mestre && this.ctx) this.mestre.gain.setTargetAtTime(this.mudo ? 0 : 0.8, this.ctx.currentTime, 0.05);
    return this.mudo;
  }

  private fonteRuido(loop = false) {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.ruido;
    s.loop = loop;
    return s;
  }

  private iniciarTorcida() {
    const c = this.ctx!;
    const src = this.fonteRuido(true);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.6;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    this.torcidaGanho = c.createGain();
    this.torcidaGanho.gain.value = 0.06;
    src.connect(bp).connect(lp).connect(this.torcidaGanho).connect(this.mestre!);
    src.start();
  }

  /** Volume de fundo da torcida (0–1). */
  torcida(nivel: number, tempo = 0.4) {
    if (!this.ctx || !this.torcidaGanho) return;
    this.torcidaGanho.gain.setTargetAtTime(0.04 + nivel * 0.5, this.ctx.currentTime, tempo);
  }

  /** Explosão da torcida no gol. */
  explosao() {
    if (!this.ctx) return;
    this.torcida(1, 0.05);
    setTimeout(() => this.torcida(0.15, 1.2), 1800);
  }

  /** "Uhhh" da torcida num lance perdido por pouco. */
  uhh() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const src = this.fonteRuido();
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(700, t);
    f.frequency.exponentialRampToValueAtTime(380, t + 1.2);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.7, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
    src.connect(f).connect(g).connect(this.mestre!);
    src.start(t);
    src.stop(t + 1.6);
  }

  apito() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.02);
    g.gain.setValueAtTime(0.18, t + 0.32);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    const trem = c.createOscillator();
    trem.frequency.value = 28;
    const tremG = c.createGain();
    tremG.gain.value = 0.07;
    trem.connect(tremG).connect(g.gain);
    for (const fr of [2900, 3080]) {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = fr;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5000;
      o.connect(lp).connect(g);
      o.start(t);
      o.stop(t + 0.5);
    }
    trem.start(t);
    trem.stop(t + 0.5);
    g.connect(this.mestre!);
  }

  chute(forca: number) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.5 + forca * 0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.mestre!);
    o.start(t);
    o.stop(t + 0.2);
    const n = this.fonteRuido();
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1500;
    const gn = c.createGain();
    gn.gain.setValueAtTime(0.35 * forca + 0.1, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(hp).connect(gn).connect(this.mestre!);
    n.start(t);
    n.stop(t + 0.08);
  }

  rede() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const n = this.fonteRuido();
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.35);
    const g = c.createGain();
    g.gain.setValueAtTime(0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    n.connect(f).connect(g).connect(this.mestre!);
    n.start(t);
    n.stop(t + 0.45);
  }

  trave() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    for (const [fr, v, d] of [
      [523, 0.3, 1.4],
      [1311, 0.18, 0.9],
      [2347, 0.12, 0.6],
      [3570, 0.06, 0.4],
    ]) {
      const o = c.createOscillator();
      o.frequency.value = fr;
      const g = c.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g).connect(this.mestre!);
      o.start(t);
      o.stop(t + d);
    }
    this.chute(0.6);
  }

  /** Passos do batedor na grama, daqui a `tempos` segundos. O último é o pé de apoio (mais forte). */
  passos(tempos: number[]) {
    if (!this.ctx) return;
    const c = this.ctx;
    tempos.forEach((dt, i) => {
      const t = c.currentTime + dt;
      const ultimo = i === tempos.length - 1;
      const n = this.fonteRuido();
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = ultimo ? 900 : 650;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(ultimo ? 0.9 : 0.55, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      n.connect(lp).connect(g).connect(this.mestre!);
      n.start(t, Math.random() * 2);
      n.stop(t + 0.14);
      const o = c.createOscillator();
      o.frequency.setValueAtTime(ultimo ? 95 : 80, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
      const go = c.createGain();
      go.gain.setValueAtTime(ultimo ? 0.5 : 0.3, t);
      go.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(go).connect(this.mestre!);
      o.start(t);
      o.stop(t + 0.13);
    });
  }

  /** "Plim" curto da interface. */
  clique() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1320, t + 0.06);
    const g = c.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.mestre!);
    o.start(t);
    o.stop(t + 0.13);
  }
}
