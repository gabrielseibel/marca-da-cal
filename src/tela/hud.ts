// HUD em DOM por cima da cena: placar de bolinhas, instrução, resultado, painéis de início/sala/pausa/fim.

import { CORES_TIME, NOME_DIFICULDADE, corHex, type Dificuldade, type Modo } from '../jogo/tipos';
import { nivelSinal } from './sala';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

export interface LadoPlacar {
  nome: string;
  cor: string;
  gols: number;
  bolinhas: ('gol' | 'perdeu' | 'pendente')[];
  /** null = CPU/teclado (sem ícone de sinal) */
  sinal: { conectado: boolean; latencia: number } | null;
  batendo: boolean;
}

export interface DadosSala {
  codigo: string;
  link: string;
  qr: string;
  local: boolean;
  jogadores: ({ nome: string; cor: string; conectado: boolean; latencia: number; teclado: boolean } | null)[];
  modo: Modo;
  dificuldade: Dificuldade;
  podeComecar: boolean;
  aviso: string;
}

export interface AcoesSala {
  modo(m: Modo): void;
  dificuldade(d: Dificuldade): void;
  cor(vaga: number, cor: string): void;
  comecar(): void;
  teclado(): void;
}

export function htmlSinal(s: { conectado: boolean; latencia: number } | null) {
  if (!s) return '';
  const nivel = s.conectado ? nivelSinal(s.latencia) : 'off';
  const txt = s.conectado ? `${Math.round(s.latencia)} ms` : 'caiu';
  return `<span class="sinal ${nivel}" title="Conexão do celular"><i></i><i></i><i></i><span>${txt}</span></span>`;
}

export class Hud {
  readonly raiz: HTMLElement;
  private placarEl: HTMLElement;
  private instrucaoEl: HTMLElement;
  private resultadoEl: HTMLElement;
  private replayEl: HTMLElement;
  private overlayEl: HTMLElement;
  private toastEl: HTMLElement;
  private debugEl: HTMLElement;
  readonly bolaToque: HTMLElement;
  readonly forcaEl: HTMLElement;
  readonly mudoBtn: HTMLButtonElement;
  readonly telaCheiaBtn: HTMLButtonElement;
  private overlayAtual = '';
  private overlayNome = '';
  private timerToast: ReturnType<typeof setTimeout> | null = null;

  constructor(raiz: HTMLElement) {
    this.raiz = raiz;
    this.placarEl = h(`<div class="placar" hidden></div>`);
    this.instrucaoEl = h(`<div class="instrucao" aria-live="polite"></div>`);
    this.resultadoEl = h(`<div class="resultado" hidden aria-live="assertive"></div>`);
    this.replayEl = h(`<div class="faixa-replay" hidden>REPLAY</div>`);
    this.overlayEl = h(`<div class="overlay" hidden></div>`);
    this.toastEl = h(`<div class="toast"></div>`);
    this.debugEl = h(`<div class="depuracao" hidden></div>`);
    this.bolaToque = h(`<div class="bola-toque interativo" hidden><div class="previa">Clique na bola: onde o pé vai pegar?</div><div class="bola"><div class="ponto" hidden></div></div></div>`);
    this.forcaEl = h(`<div class="forca" hidden><i></i></div>`);
    const cantos = h(`<div class="cantos"><button class="icone-btn" id="tela-cheia" title="Tela cheia" aria-label="Tela cheia">⛶</button><button class="icone-btn" id="mudo" title="Som (M)" aria-label="Ligar ou desligar o som">🔊</button></div>`);
    this.mudoBtn = cantos.querySelector('#mudo') as HTMLButtonElement;
    this.telaCheiaBtn = cantos.querySelector('#tela-cheia') as HTMLButtonElement;
    raiz.append(this.placarEl, this.replayEl, this.resultadoEl, this.bolaToque, this.forcaEl, this.instrucaoEl, this.toastEl, cantos, this.debugEl, this.overlayEl);
  }

  // ------------------------------------------------------------ placar

  placar(lados: [LadoPlacar, LadoPlacar] | null, meio: { titulo: string; sub: string; morteSubita: boolean } | null, soUmLado = false) {
    if (!lados) {
      this.placarEl.hidden = true;
      return;
    }
    this.placarEl.hidden = false;
    const lado = (l: LadoPlacar, dir: boolean) => {
      const bol = l.bolinhas
        .map((b, i) => {
          const agora = l.batendo && b === 'pendente' && l.bolinhas.indexOf('pendente') === i;
          return `<span class="bolinha ${b}${agora ? ' agora' : ''}" aria-label="${b === 'gol' ? 'gol' : b === 'perdeu' ? 'perdeu' : 'a bater'}"></span>`;
        })
        .join('');
      return `<div class="time ${dir ? 'direita' : ''}" style="--cor:${corHex(l.cor)}">
        <span class="escudo"></span>
        <div><div class="nome">${esc(l.nome)}</div><div class="bolinhas">${bol}</div></div>
        <span class="gols">${l.gols}</span>
        ${htmlSinal(l.sinal)}
      </div>`;
    };
    const html = `${lado(lados[0], false)}${
      meio ? `<div class="meio-placar"><strong>${esc(meio.titulo)}</strong><span class="${meio.morteSubita ? 'ms' : ''}">${esc(meio.sub)}</span></div>` : ''
    }${soUmLado ? '<div></div>' : lado(lados[1], true)}`;
    if (this.placarEl.innerHTML !== html) this.placarEl.innerHTML = html;
  }

  instrucao(texto: string) {
    if (this.instrucaoEl.innerHTML !== texto) this.instrucaoEl.innerHTML = texto;
  }

  resultado(r: { titulo: string; tom: 'bom' | 'ruim' | 'neutro'; icone: string; sub: string; narracao: string; contagem: string } | null) {
    if (!r) {
      this.resultadoEl.hidden = true;
      this.resultadoEl.dataset.chave = '';
      return;
    }
    const chave = r.titulo + r.sub + r.narracao;
    if (this.resultadoEl.dataset.chave !== chave) {
      this.resultadoEl.dataset.chave = chave;
      this.resultadoEl.className = `resultado ${r.tom}`;
      this.resultadoEl.innerHTML = `<div class="grande"><span class="icone">${r.icone}</span>${esc(r.titulo)}</div>
        ${r.sub ? `<div class="sub">${esc(r.sub)}</div>` : ''}
        <div class="narracao">${esc(r.narracao)}</div>
        <div class="contagem"></div>`;
    }
    this.resultadoEl.hidden = false;
    (this.resultadoEl.querySelector('.contagem') as HTMLElement).innerHTML = r.contagem;
  }

  replay(visivel: boolean) {
    this.replayEl.hidden = !visivel;
  }

  toast(texto: string, ms = 2500) {
    this.toastEl.textContent = texto;
    if (this.timerToast) clearTimeout(this.timerToast);
    this.timerToast = setTimeout(() => (this.toastEl.textContent = ''), ms);
  }

  depuracao(texto: string | null) {
    this.debugEl.hidden = texto === null;
    if (texto !== null) this.debugEl.textContent = texto;
  }

  // ------------------------------------------------------------ painéis

  esconderPainel() {
    this.overlayEl.hidden = true;
    this.overlayAtual = '';
    this.overlayNome = '';
  }

  get painel() {
    return this.overlayNome;
  }

  private painelCom(nome: string, chave: string, montar: () => HTMLElement) {
    this.overlayEl.hidden = false;
    if (this.overlayAtual === nome + chave) return;
    const foco = document.activeElement?.id;
    this.overlayAtual = nome + chave;
    this.overlayNome = nome;
    this.overlayEl.replaceChildren(montar());
    this.overlayEl.dataset.painel = nome;
    if (foco) (this.overlayEl.querySelector('#' + foco) as HTMLElement | null)?.focus();
  }

  inicio(acoes: { criarSala(): void; semCelular(): void }, erro = '') {
    this.painelCom('inicio', erro, () => {
      const el = h(`<div class="painel">
        <h1 class="titulo-jogo">Marca<span class="ponto"></span>da Cal</h1>
        <p class="slogan">Pênaltis em 3D. A tela mostra o jogo, o seu celular vira o controle.</p>
        ${erro ? `<p class="aviso" style="text-align:center">${esc(erro)}</p>` : ''}
        <div class="botoes">
          <button class="btn" id="criar">Criar sala</button>
          <button class="btn sec" id="sem-celular">Jogar sem celular</button>
        </div>
      </div>`);
      el.querySelector('#criar')!.addEventListener('click', acoes.criarSala);
      el.querySelector('#sem-celular')!.addEventListener('click', acoes.semCelular);
      return el;
    });
  }

  carregando(texto: string) {
    this.painelCom('carregando', texto, () => h(`<div class="painel"><p class="slogan" style="margin:0">${esc(texto)}</p></div>`));
  }

  sala(d: DadosSala, a: AcoesSala) {
    this.painelCom('sala', JSON.stringify(d), () => {
      const vagas = d.jogadores
        .map((j, i) =>
          j
            ? `<div class="jogador" style="--cor:${corHex(j.cor)}"><span class="escudo"></span><span>${esc(j.nome)}</span>${
                j.teclado ? '<span class="sinal" style="margin-left:auto">⌨ teclado</span>' : htmlSinal({ conectado: j.conectado, latencia: j.latencia })
              }</div>`
            : `<div class="jogador vazio">Jogador ${i + 1}: esperando celular…</div>`,
        )
        .join('');
      const modos: [Modo, string][] = [
        ['solo', 'Solo x CPU'],
        ['versus', 'Versus (2 celulares)'],
        ['treino', 'Treino'],
      ];
      const opc = (acao: string, valor: string, rotulo: string, ativo: boolean) => `<button class="opc" data-acao="${acao}" data-valor="${valor}" aria-pressed="${ativo}">${rotulo}</button>`;
      const cores = (vaga: number, atual: string) => {
        const ocupadas = d.jogadores.filter((j, i) => j && i !== vaga).map((j) => j!.cor);
        return `<div class="cores">${CORES_TIME.map(
          (c) =>
            `<button class="cor" style="background:${c.hex}" title="${c.nome}" aria-label="Cor ${c.nome} para o jogador ${vaga + 1}" data-acao="cor" data-vaga="${vaga}" data-valor="${c.id}" aria-pressed="${atual === c.id}" ${
              ocupadas.includes(c.id) ? 'disabled' : ''
            }></button>`,
        ).join('')}</div>`;
      };
      const el = h(`<div class="painel sala">
        <div>
          <div class="qr"><img alt="QR code para abrir o controle no celular" src="${d.qr}"></div>
          <div class="codigo" aria-label="Código da sala">${esc(d.codigo)}</div>
          <div class="link">${esc(d.link)}</div>
          ${d.local ? '<p class="aviso" style="font-size:14px;text-align:center">Modo de teste: rede local (mesmo navegador)</p>' : ''}
        </div>
        <div>
          <h2 class="titulo-jogo" style="font-size:54px;text-align:left">Marca<span class="ponto"></span>da Cal</h2>
          <ol class="passos">
            <li>Aponte a <strong>câmera do celular</strong> para o QR code.</li>
            <li>Digite seu nome e toque em <strong>Entrar</strong>.</li>
            <li>Escolha o modo aqui ou no celular e <strong>comece</strong>.</li>
          </ol>
          <div class="jogadores">${vagas}</div>
          <div class="rotulo">Modo</div>
          <div class="opcoes">${modos.map(([m, n]) => opc('modo', m, n, d.modo === m)).join('')}</div>
          <div class="rotulo">Dificuldade da CPU</div>
          <div class="opcoes">${(['facil', 'medio', 'dificil'] as Dificuldade[]).map((x) => opc('dificuldade', x, NOME_DIFICULDADE[x], d.dificuldade === x)).join('')}</div>
          ${d.jogadores
            .map((j, i) => (j ? `<div class="rotulo">Cor de ${esc(j.nome)}</div>${cores(i, j.cor)}` : ''))
            .join('')}
          ${d.aviso ? `<p class="aviso">${esc(d.aviso)}</p>` : ''}
          <div class="rodape-sala">
            <button class="btn" id="comecar" ${d.podeComecar ? '' : 'disabled'}>Começar</button>
            ${d.jogadores[0]?.teclado ? '' : '<button class="btn sec peq" id="teclado">Jogar no teclado</button>'}
          </div>
        </div>
      </div>`);
      el.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest('[data-acao]') as HTMLElement | null;
        if (!b) return;
        const v = b.dataset.valor!;
        if (b.dataset.acao === 'modo') a.modo(v as Modo);
        if (b.dataset.acao === 'dificuldade') a.dificuldade(v as Dificuldade);
        if (b.dataset.acao === 'cor') a.cor(Number(b.dataset.vaga), v);
      });
      el.querySelector('#comecar')!.addEventListener('click', a.comecar);
      el.querySelector('#teclado')?.addEventListener('click', a.teclado);
      return el;
    });
  }

  pausa(texto: string) {
    this.painelCom('pausa', texto, () => h(`<div class="painel" style="text-align:center"><h2 class="titulo-jogo" style="font-size:64px">Pausa</h2><p class="slogan">${esc(texto)}</p></div>`));
  }

  fim(
    d: { titulo: string; placar: string; resumos: { nome: string; texto: string }[]; tom: 'bom' | 'ruim' | 'neutro' },
    a: { revanche(): void; menu(): void },
  ) {
    this.painelCom('fim', JSON.stringify(d), () => {
      const el = h(`<div class="painel fim">
        <div class="grande" style="color:var(--${d.tom === 'bom' ? 'bom' : d.tom === 'ruim' ? 'ruim' : 'destaque'})">${esc(d.titulo)}</div>
        <div class="placar-final">${esc(d.placar)}</div>
        <div class="resumos">${d.resumos.map((r) => `<div><strong>${esc(r.nome)}</strong>${esc(r.texto)}</div>`).join('')}</div>
        <div class="botoes"><button class="btn" id="revanche">Revanche</button><button class="btn sec" id="menu">Menu</button></div>
      </div>`);
      el.querySelector('#revanche')!.addEventListener('click', a.revanche);
      el.querySelector('#menu')!.addEventListener('click', a.menu);
      return el;
    });
  }
}
