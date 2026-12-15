// Controle do celular. Só manda entradas; quem decide o que mostrar é a tela do PC.
// Não importa three.js: tem de abrir rápido no 4G.

import './estilo.css';
import { CONFIG } from '../jogo/config';
import { CORES_TIME, NOME_DIFICULDADE, corHex, type Dificuldade, type Modo, type Zona } from '../jogo/tipos';
import { ROTULO_EFEITO, classificarEfeito, qualidadeDoTempo, efeitoDoBalanco } from '../jogo/chute';
import { VERSAO_PROTOCOLO, ehDaTela, type AcaoMenu, type DaTela, type DoControle, type TelaControle, type Topo } from '../rede/protocolo';
import { conectar, codigoValido, tipoRedeDaUrl, ERRO_CONEXAO, type Canal } from '../rede/transporte';
import { DetectorBalanco, ouvirMovimento, pedirPermissao, temSensor, vibrar, ajusteSinal, anguloTela, type Balanco, type AmostraMovimento } from './sensores';
import { Apontador, DetectorMergulho, Gravidade, apontadorParaGol, paraTela } from './movimento';
import { NOME_ZONA, SETA_ZONA, forcaDoDeslize, zonaDoDeslize, DIST_MIN_DESLIZE } from './gestos';
import { GraficoSensor } from './grafico';

const params = new URLSearchParams(location.search);
const rede = tipoRedeDaUrl();
const debug = params.get('debug') === '1';
const palco = document.getElementById('palco')!;
const topoEl = document.getElementById('topo')!;
const agora = () => performance.now();
const MEIA = CONFIG.campo.larguraGol / 2;
const ALT = CONFIG.campo.alturaGol;

// ------------------------------------------------------------------ armazenamento

const guardar = {
  ler<T>(area: Storage, k: string, padrao: T): T {
    try {
      const v = area.getItem(k);
      return v === null ? padrao : (JSON.parse(v) as T);
    } catch {
      return padrao;
    }
  },
  gravar(area: Storage, k: string, v: unknown) {
    try {
      area.setItem(k, JSON.stringify(v));
    } catch {
      /* modo privado: segue sem guardar */
    }
  },
};
const K = { nome: 'mdc.nome', cor: 'mdc.cor', calib: 'mdc.calibracao', sinal: 'mdc.sinalAceleracao', giro: 'mdc.sinalGiro', sessao: 'mdc.sessao', id: 'mdc.aparelho' };

/** Id por aba: duas abas no mesmo navegador são dois controles diferentes. Sobrevive a recarregar. */
function idAparelho(): string {
  let id = guardar.ler<string>(sessionStorage, K.id, '');
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    guardar.gravar(sessionStorage, K.id, id);
  }
  return id;
}

interface Sessao {
  sala: string;
  vaga: number;
}

// ------------------------------------------------------------------ estado

type TelaLocal = 'entrar' | 'conectando' | 'erro' | 'ativar' | 'ativando' | 'calibracao' | 'reconectando';

const st = {
  sala: (params.get('sala') ?? '').toUpperCase(),
  nome: guardar.ler(localStorage, K.nome, ''),
  vaga: -1,
  cor: guardar.ler(localStorage, K.cor, '') as string,
  canal: null as Canal | null,
  conectado: false,
  ultimoDoPc: 0,
  rtt: 0,
  local: 'entrar' as TelaLocal | null,
  erro: '',
  telaPc: null as TelaControle | null,
  topo: null as Topo | null,
  /** Chave da tela renderizada, para não recriar a mesma tela à toa. */
  chave: '',
  ativado: false,
  usarSensor: false,
  detector: new DetectorBalanco(guardar.ler(localStorage, K.calib, 0) || CONFIG.sensor.picoPadrao),
  calibrado: guardar.ler(localStorage, K.calib, 0) > 0,
  limpar: null as null | (() => void),
  /** Callback ativo do sensor (balance/calibração). */
  aoBalanco: null as null | ((b: Balanco) => void),
  /** Callback com a amostra completa do sensor (goleiro, mira por apontar, calibração). */
  aoAmostra: null as null | ((a: AmostraMovimento) => void),
  gravidade: new Gravidade(),
  /** O jogador preferiu mirar arrastando na tela do celular. */
  miraPorToque: false,
  reconectando: false,
  pingId: 0,
  pings: new Map<number, number>(),
  /** Para testes: última tela renderizada. */
  nomeTela: '',
  /** Para testes: simula a rede caída (não manda nem recebe nada). */
  congelado: false,
};

{
  const sinal = guardar.ler<boolean | null>(localStorage, K.sinal, null);
  if (sinal !== null) ajusteSinal.inverter = sinal;
  ajusteSinal.giro = guardar.ler<number>(localStorage, K.giro, 1);
}

const grafico = debug ? new GraficoSensor(document.getElementById('grafico') as HTMLCanvasElement) : null;

// ------------------------------------------------------------------ util DOM

function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (n: number) => n.toFixed(2).replace('.', ',');

function trocarTela(chave: string, nome: string, montar: () => { el: HTMLElement; limpar?: () => void }) {
  if (chave === st.chave) return;
  st.limpar?.();
  st.limpar = null;
  st.aoBalanco = null;
  st.aoAmostra = null;
  st.chave = chave;
  st.nomeTela = nome;
  const { el, limpar } = montar();
  el.dataset.tela = nome;
  palco.replaceChildren(el);
  st.limpar = limpar ?? null;
  document.body.dataset.tela = nome;
}

// ------------------------------------------------------------------ rede

function enviar(m: DoControle) {
  if (st.canal && st.conectado && !st.congelado) st.canal.enviar(m);
}

/** Evita duas tentativas de conexão ao mesmo tempo. */
let tentando = false;

async function entrar() {
  if (tentando) return;
  if (!codigoValido(st.sala)) {
    st.erro = 'Código da sala inválido. São 4 letras, como aparece na tela.';
    st.local = 'entrar';
    render();
    return;
  }
  guardar.gravar(localStorage, K.nome, st.nome);
  st.local = st.reconectando ? 'reconectando' : 'conectando';
  render();
  tentando = true;
  try {
    const canal = await conectar(rede, st.sala);
    ligarCanal(canal);
  } catch (e) {
    if (st.reconectando) return agendarReconexao();
    st.erro = (e as Error).message || ERRO_CONEXAO;
    st.local = 'erro';
    render();
  } finally {
    tentando = false;
  }
}

function ligarCanal(canal: Canal) {
  st.canal = canal;
  st.conectado = true;
  st.ultimoDoPc = agora();
  const sessao = guardar.ler<Sessao | null>(sessionStorage, K.sessao, null);
  canal.aoReceber((m) => ehDaTela(m) && receber(m));
  canal.aoFechar(() => {
    if (st.canal !== canal) return;
    st.conectado = false;
    perdeuConexao();
  });
  enviar({
    t: 'entrar',
    v: VERSAO_PROTOCOLO,
    nome: st.nome || 'Jogador',
    idAparelho: idAparelho(),
    vaga: sessao && sessao.sala === st.sala ? sessao.vaga : undefined,
    cor: st.cor || undefined,
  });
}

function receber(m: DaTela) {
  if (st.congelado) return;
  st.ultimoDoPc = agora();
  switch (m.t) {
    case 'boasVindas': {
      inicioReconexao = 0;
      st.vaga = m.vaga;
      st.cor = m.cor;
      st.reconectando = false;
      guardar.gravar(sessionStorage, K.sessao, { sala: st.sala, vaga: m.vaga } satisfies Sessao);
      guardar.gravar(localStorage, K.cor, m.cor);
      st.local = st.ativado ? null : 'ativar';
      if (st.ativado) enviar({ t: 'capacidade', sensor: st.usarSensor });
      render();
      break;
    }
    case 'tela':
    case 'resultado': {
      const anterior = st.telaPc?.nome;
      st.telaPc = m.tela;
      st.topo = m.topo;
      if (m.t === 'resultado' && anterior !== 'resultado') vibrar(m.tela.positivo ? [60, 50, 60] : [220]);
      render();
      break;
    }
    case 'ping':
      enviar({ t: 'pong', id: m.id, t0: m.t0, tCel: agora() });
      break;
    case 'pong': {
      const t0 = st.pings.get(m.id);
      if (t0 !== undefined) {
        st.rtt = agora() - t0;
        st.pings.delete(m.id);
        atualizarSinal();
      }
      break;
    }
    case 'erro':
      st.erro = m.texto;
      st.local = 'erro';
      st.reconectando = false;
      st.canal?.fechar();
      render();
      break;
    case 'sair':
      st.erro = 'A tela encerrou a sala.';
      st.local = 'erro';
      render();
      break;
  }
}

function perdeuConexao() {
  // Se a tentativa anterior conectou mas a tela nunca respondeu, o batimento chama de novo: tenta outra vez.
  if (st.local === 'erro') return;
  st.reconectando = true;
  st.canal = null;
  entrar();
}

let timerReconexao: ReturnType<typeof setTimeout> | null = null;
let inicioReconexao = 0;
function agendarReconexao() {
  if (!inicioReconexao) inicioReconexao = agora();
  if (agora() - inicioReconexao > 90000) {
    st.reconectando = false;
    inicioReconexao = 0;
    st.erro = ERRO_CONEXAO;
    st.local = 'erro';
    render();
    return;
  }
  if (timerReconexao) clearTimeout(timerReconexao);
  timerReconexao = setTimeout(() => entrar(), 2000);
}

// Batimento do lado do celular: pinga o PC e percebe se ele sumiu.
setInterval(() => {
  if (!st.conectado || !st.canal || st.congelado) return;
  const id = ++st.pingId;
  st.pings.set(id, agora());
  if (st.pings.size > 20) st.pings.delete(st.pings.keys().next().value!);
  enviar({ t: 'ping', id });
  if (agora() - st.ultimoDoPc > CONFIG.rede.quedaMs) {
    st.conectado = false;
    st.canal.fechar();
    perdeuConexao();
  }
}, CONFIG.rede.pingMs);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  pedirWakeLock();
  if (st.vaga >= 0 && (!st.conectado || agora() - st.ultimoDoPc > CONFIG.rede.quedaMs)) {
    st.conectado = false;
    st.canal?.fechar();
    perdeuConexao();
  }
});
window.addEventListener('pagehide', (e) => {
  // Fechou a aba de vez: avisa a tela. Se a página só foi para o cache (bfcache), não.
  if (!e.persisted) enviar({ t: 'sair' });
});

function atualizarSinal() {
  const s = topoEl.querySelector('.topo-sinal') as HTMLElement;
  const lat = st.rtt / 2;
  s.className = 'topo-sinal ' + (lat < 45 ? 'bom' : lat < 110 ? 'medio' : 'ruim');
  s.title = `Latência ${Math.round(lat)} ms`;
}

// ------------------------------------------------------------------ ativação: sensores, tela cheia, wake lock

let wakeLock: { release(): Promise<void> } | null = null;
async function pedirWakeLock() {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
    if (nav.wakeLock && document.visibilityState === 'visible') wakeLock = await nav.wakeLock.request('screen');
  } catch {
    wakeLock = null;
  }
}

let pararSensor: (() => void) | null = null;
async function ativar() {
  // Tudo que exige gesto do usuário é chamado antes do primeiro await.
  const permissao = pedirPermissao();
  try {
    const p = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    p?.then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('portrait').catch(() => {})).catch(() => {});
  } catch {
    /* sem tela cheia (iPhone): tudo bem */
  }
  pedirWakeLock();
  st.local = 'ativando';
  render();
  const ok = await permissao;
  if (ok) {
    pararSensor?.();
    pararSensor = ouvirMovimento(aoMovimento);
    st.usarSensor = await temSensor();
    if (!st.usarSensor) {
      pararSensor();
      pararSensor = null;
    }
  } else {
    st.usarSensor = false;
  }
  st.ativado = true;
  enviar({ t: 'capacidade', sensor: st.usarSensor });
  st.local = st.usarSensor && !st.calibrado ? 'calibracao' : null;
  render();
}

function aoMovimento(a: AmostraMovimento) {
  grafico?.amostra(a.t, a.intensidade, st.detector.limiar);
  if (a.comGravidade) st.gravidade.filtrar(a.comGravidade.x, a.comGravidade.y, a.comGravidade.z);
  if (st.aoBalanco) {
    const vertical = paraTela(a.lin.x, a.lin.y, anguloTela()).y;
    const b = st.detector.alimentar(a.t, a.intensidade, { giro: a.giro.gamma * ajusteSinal.giro, vertical });
    if (b) {
      grafico?.pico(b.instante, b.pico);
      st.aoBalanco(b);
    }
  }
  st.aoAmostra?.(a);
}

// ------------------------------------------------------------------ render

function render() {
  topoEl.hidden = st.local !== null || !st.topo;
  if (st.topo && st.local === null) {
    const c = corHex(st.topo.cor);
    document.documentElement.style.setProperty('--time', c);
    (topoEl.querySelector('.topo-nome') as HTMLElement).textContent = st.topo.nome;
    (topoEl.querySelector('.topo-papel') as HTMLElement).textContent = st.topo.papel;
    (topoEl.querySelector('.topo-placar') as HTMLElement).textContent = st.topo.placar;
  }
  if (st.local) return renderLocal(st.local);
  if (st.telaPc) return renderPc(st.telaPc);
  trocarTela('vazio', 'aguardando', () => ({ el: h(`<section class="tela"><div class="girando"></div><p>Aguardando a tela…</p></section>`) }));
}

function renderLocal(l: TelaLocal) {
  switch (l) {
    case 'entrar':
      return trocarTela('entrar' + st.erro, 'entrar', () => {
        const temSala = codigoValido(st.sala);
        const el = h(`<section class="tela">
          <div class="marca">Marca da Cal</div>
          <h1>Entrar no jogo</h1>
          ${temSala ? `<p>Sala <strong>${st.sala}</strong></p>` : ''}
          ${st.erro ? `<div class="aviso-caixa erro-caixa">${esc(st.erro)}</div>` : ''}
          ${temSala ? '' : `<label class="rotulo" for="codigo">Código da sala</label><input id="codigo" class="codigo-sala" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(st.sala)}">`}
          <label class="rotulo" for="nome">Seu nome</label>
          <input id="nome" type="text" maxlength="14" autocomplete="nickname" placeholder="Seu nome" value="${esc(st.nome)}">
          <button class="botao" id="entrar">Entrar</button>
        </section>`);
        const nomeIn = el.querySelector('#nome') as HTMLInputElement;
        const codIn = el.querySelector('#codigo') as HTMLInputElement | null;
        const ir = () => {
          st.nome = nomeIn.value.trim().slice(0, 14) || 'Jogador';
          if (codIn) st.sala = codIn.value.trim().toUpperCase();
          st.erro = '';
          entrar();
        };
        el.querySelector('#entrar')!.addEventListener('click', ir);
        nomeIn.addEventListener('keydown', (e) => e.key === 'Enter' && ir());
        return { el };
      });
    case 'conectando':
    case 'reconectando':
      return trocarTela(l, l, () => ({
        el: h(`<section class="tela"><div class="girando"></div><h2>${l === 'conectando' ? 'Conectando…' : 'Reconectando…'}</h2><p>${
          l === 'conectando' ? `Sala ${st.sala}` : 'Voltando para a sua vaga na mesma sala.'
        }</p></section>`),
      }));
    case 'erro':
      return trocarTela('erro' + st.erro, 'erro', () => {
        const el = h(`<section class="tela">
          <h1>Ops!</h1>
          <div class="aviso-caixa erro-caixa">${esc(st.erro || ERRO_CONEXAO)}</div>
          <button class="botao" id="denovo">Tentar de novo</button>
        </section>`);
        el.querySelector('#denovo')!.addEventListener('click', () => {
          st.erro = '';
          st.reconectando = false;
          inicioReconexao = 0;
          entrar();
        });
        return { el };
      });
    case 'ativar':
      return trocarTela('ativar', 'ativar', () => {
        const el = h(`<section class="tela">
          <div class="marca">Conectado!</div>
          <h1>Toque para ativar o controle</h1>
          <div class="aviso-caixa">Segure firme o celular. Se tiver alça, use.</div>
          <button class="botao" id="ativar">Ativar controle</button>
        </section>`);
        el.querySelector('#ativar')!.addEventListener('click', () => ativar());
        return { el };
      });
    case 'ativando':
      return trocarTela('ativando', 'ativando', () => ({ el: h(`<section class="tela"><div class="girando"></div><p>Ligando os sensores…</p></section>`) }));
    case 'calibracao':
      return trocarTela('calibracao', 'calibracao', montarCalibracao);
  }
}

function montarCalibracao() {
  const el = h(`<section class="tela">
    <div class="marca">Calibração · 1 de 2</div>
    <h1>Faça 2 balanços de teste</h1>
    <p>Um movimento curto e firme de pulso, como se fosse chutar.</p>
    <div class="titulo-resultado" id="contagem">0 / 2</div>
    <button class="botao secundario" id="pular">Pular</button>
  </section>`);
  const picos: number[] = [];
  const cont = el.querySelector('#contagem')!;
  // Na calibração o limiar é baixo e fixo: queremos medir o balanço típico desta pessoa.
  const anterior = st.detector;
  st.detector = new DetectorBalanco(15 / CONFIG.sensor.limiarFracao);
  const terminar = () => {
    st.aoAmostra = null;
    st.local = null;
    render();
  };
  /** Passo 2: ensina o pulo do goleiro e confere o sinal da aceleração (alguns aparelhos mandam invertido). */
  const passoGoleiro = () => {
    el.querySelector('.marca')!.textContent = 'Calibração · 2 de 3';
    el.querySelector('h1')!.textContent = 'Agora o goleiro: jogue o celular para a ESQUERDA';
    el.querySelector('p')!.textContent = 'Um empurrão rápido para o lado, segurando firme. É assim que você vai pular.';
    cont.textContent = '←';
    let det = new DetectorMergulho();
    st.aoAmostra = (a) => {
      const p = paraTela(a.lin.x, a.lin.y, anguloTela());
      const m = det.alimentar(a.t, p.x, p.y, a.giro.alpha);
      if (!m) return;
      if (m.zona.endsWith('-esq')) {
        guardar.gravar(localStorage, K.sinal, ajusteSinal.inverter);
      } else if (m.zona.endsWith('-dir')) {
        ajusteSinal.inverter = !ajusteSinal.inverter; // veio ao contrário: corrige de vez
        guardar.gravar(localStorage, K.sinal, ajusteSinal.inverter);
      } else {
        cont.textContent = 'Mais para o lado! ←';
        det = new DetectorMergulho();
        return;
      }
      vibrar([40, 30, 40]);
      cont.textContent = 'Pronto! ✓';
      st.aoAmostra = null;
      setTimeout(passoGiro, 700);
    };
  };
  /** Passo 3: o efeito do chute vem do giro do pulso. Ensina e confere o sentido do giro. */
  const passoGiro = () => {
    el.querySelector('.marca')!.textContent = 'Calibração · 3 de 3';
    el.querySelector('h1')!.textContent = 'Efeito: gire o pulso para a ESQUERDA';
    el.querySelector('p')!.textContent = 'Como quem abre uma maçaneta. No chute, girar durante o balanço faz a bola curvar.';
    cont.textContent = '↶';
    let soma = 0;
    let ultimo = 0;
    st.aoAmostra = (a) => {
      const dt = ultimo ? Math.min(0.05, (a.t - ultimo) / 1000) : 0;
      ultimo = a.t;
      const g = a.giro.gamma;
      if (Math.abs(g) < 60) {
        soma *= 0.9;
        return;
      }
      soma += g * dt;
      if (Math.abs(soma) < 30) return;
      ajusteSinal.giro = soma > 0 ? 1 : -1;
      guardar.gravar(localStorage, K.giro, ajusteSinal.giro);
      vibrar([40, 30, 40]);
      cont.textContent = 'Pronto! ✓';
      st.aoAmostra = null;
      setTimeout(terminar, 700);
    };
  };
  const concluirBalanco = (pico?: number) => {
    if (pico) {
      guardar.gravar(localStorage, K.calib, pico);
      st.calibrado = true;
      st.detector = new DetectorBalanco(pico);
    } else st.detector = anterior;
    st.aoBalanco = null;
    passoGoleiro();
  };
  st.aoBalanco = (b) => {
    picos.push(b.pico);
    vibrar(40);
    cont.textContent = `${picos.length} / 2`;
    if (picos.length >= 2) {
      st.aoBalanco = null;
      setTimeout(() => concluirBalanco((picos[0] + picos[1]) / 2), 350);
    }
  };
  el.querySelector('#pular')!.addEventListener('click', () => {
    if (st.aoBalanco) concluirBalanco();
    else if (el.querySelector('.marca')!.textContent!.includes('2 de 3')) passoGiro();
    else terminar();
  });
  return { el };
}

function renderPc(t: TelaControle) {
  switch (t.nome) {
    case 'aguardando':
      return trocarTela(`ag|${t.texto}|${t.subtexto ?? ''}`, 'aguardando', () => ({
        el: h(`<section class="tela"><div class="marca">Marca da Cal</div><h1>${esc(t.texto)}</h1>${t.subtexto ? `<p>${esc(t.subtexto)}</p>` : ''}</section>`),
      }));
    case 'pausa':
      return trocarTela(`pausa|${t.texto}`, 'pausa', () => ({ el: h(`<section class="tela"><h1>⏸</h1><h2>Jogo pausado</h2><p>${esc(t.texto)}</p></section>`) }));
    case 'menu':
      return trocarTela('menu|' + JSON.stringify(t), 'menu', () => montarMenu(t));
    case 'mira':
      return trocarTela('mira' + chaveCobranca(), 'mira', () => montarMira(t));
    case 'contato':
      return trocarTela('contato' + chaveCobranca(), 'contato', () => montarContato(t));
    case 'balance':
      return trocarTela('balance|' + t.idealCel, 'balance', () => montarBalance(t));
    case 'goleiro':
      return trocarTela('goleiro' + chaveCobranca(), 'goleiro', montarGoleiro);
    case 'resultado':
      return trocarTela('res|' + t.titulo + t.subtitulo + chaveCobranca(), 'resultado', () => montarResultado(t));
    case 'fim':
      return trocarTela('fim|' + JSON.stringify(t), 'fim', () => montarFim(t));
  }
}

/** Telas iguais em cobranças diferentes precisam ser recriadas: a chave inclui o número da cobrança. */
const chaveCobranca = () => `|${st.topo?.cobranca ?? 0}`;

// ------------------------------------------------------------------ telas do PC

function montarMenu(t: Extract<TelaControle, { nome: 'menu' }>) {
  const modos: [Modo, string][] = [
    ['solo', 'Solo x CPU'],
    ['versus', 'Versus'],
    ['treino', 'Treino'],
  ];
  const difs: Dificuldade[] = ['facil', 'medio', 'dificil'];
  const el = h(`<section class="tela menu-tela">
    <h2>${t.dono ? 'Escolha o jogo' : 'Seu uniforme'}</h2>
    ${
      t.dono
        ? `<div class="grupo"><span class="rotulo">Modo</span><div class="opcoes">${modos
            .map(([m, n]) => `<button class="opcao" data-acao="modo" data-valor="${m}" aria-pressed="${t.opcoes.modo === m}">${n}</button>`)
            .join('')}</div></div>
           <div class="grupo"><span class="rotulo">Dificuldade</span><div class="opcoes">${difs
             .map((d) => `<button class="opcao" data-acao="dificuldade" data-valor="${d}" aria-pressed="${t.opcoes.dificuldade === d}">${NOME_DIFICULDADE[d]}</button>`)
             .join('')}</div></div>`
        : ''
    }
    <div class="grupo"><span class="rotulo">Cor do time</span><div class="cores">${CORES_TIME.map(
      (c) =>
        `<button class="cor" style="background:${c.hex}" aria-label="${c.nome}" data-acao="cor" data-valor="${c.id}" aria-pressed="${t.cor === c.id}" ${
          t.coresOcupadas.includes(c.id) ? 'disabled' : ''
        }></button>`,
    ).join('')}</div></div>
    ${t.aviso ? `<div class="aviso-caixa">${esc(t.aviso)}</div>` : ''}
    ${t.dono ? `<button class="botao" id="comecar" ${t.podeComecar ? '' : 'disabled'}>Começar</button>` : '<p>O jogador 1 escolhe o modo.</p>'}
    ${st.usarSensor ? '<button class="link-pequeno" id="calibrar">Calibrar o movimento de novo</button>' : ''}
  </section>`);
  el.querySelector('#calibrar')?.addEventListener('click', () => {
    st.local = 'calibracao';
    render();
  });
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-acao]') as HTMLElement | null;
    if (b) {
      const acao = b.dataset.acao as AcaoMenu;
      if (acao === 'cor') guardar.gravar(localStorage, K.cor, b.dataset.valor);
      enviar({ t: 'menu', acao, valor: b.dataset.valor });
    }
  });
  el.querySelector('#comecar')?.addEventListener('click', () => enviar({ t: 'menu', acao: 'comecar' }));
  return { el };
}

/** Converte posição no mini gol (0–1) para metros e vice-versa. */
const miraParaMetros = (fx: number, fy: number) => ({
  x: Math.max(-MEIA + 0.12, Math.min(MEIA - 0.12, (fx - 0.5) * CONFIG.campo.larguraGol)),
  y: Math.max(0.12, Math.min(ALT - 0.12, (1 - fy) * ALT)),
});

let miraAtual: { x: number; y: number } | null = null;
let contatoAtual: { cx: number; cy: number } | null = null;

/**
 * Liga o apontador ao sensor: a cada amostra integra o giro e chama `mover`.
 * Devolve uma função para desligar.
 */
function ligarApontador(ap: Apontador, mover: () => void) {
  let ultimo = 0;
  st.aoAmostra = (a) => {
    const dt = ultimo ? Math.min(0.05, (a.t - ultimo) / 1000) : 0;
    ultimo = a.t;
    if (dt > 0) ap.atualizar(dt, a.giro, st.gravidade.unitario);
    mover();
  };
  return () => {
    st.aoAmostra = null;
  };
}

/** Área grande de toque para confirmar sem olhar o celular. */
const htmlToqueGrande = (texto: string, sub: string) =>
  `<button class="area-toque" id="confirmar-toque"><span class="olho" aria-hidden="true">📺</span><strong>${texto}</strong><span>${sub}</span></button>`;

function montarMira(t: Extract<TelaControle, { nome: 'mira' }>) {
  miraAtual = null;
  const apontar = t.apontar && st.usarSensor && !st.miraPorToque;
  const alvos = t.mostrarAlvos
    ? CONFIG.treino.alvos
        .map((a) => {
          const w = ((a.raio * 2) / CONFIG.campo.larguraGol) * 100;
          const hh = ((a.raio * 2) / ALT) * 100;
          return `<div class="alvo-treino" style="left:${((a.x + MEIA) / CONFIG.campo.larguraGol) * 100 - w / 2}%;top:${(1 - a.y / ALT) * 100 - hh / 2}%;width:${w}%;height:${hh}%">${a.pontos}</div>`;
        })
        .join('')
    : '';
  const el = apontar
    ? h(`<section class="tela tela-apontar">
        <div class="olhe-tv">📺 Olhe a TV</div>
        <h1>Mire na TV</h1>
        <p>Aponte o celular para a tela e mexa como um controle remoto. O alvo amarelo segue você.</p>
        ${htmlToqueGrande('Toque para confirmar', 'em qualquer lugar deste quadro')}
        <button class="link-pequeno" id="usar-tela">Prefiro arrastar na tela do celular</button>
      </section>`)
    : h(`<section class="tela">
        <h1>Escolha o canto</h1>
        <p>Arraste o alvo dentro do gol.</p>
        <div class="mini-campo"><div class="mini-gol">${alvos}<div class="linha"></div></div></div>
        <button class="botao" id="confirmar" disabled>Confirmar</button>
        ${t.apontar && st.usarSensor ? '<button class="link-pequeno" id="usar-apontar">Mirar apontando para a TV</button>' : ''}
      </section>`);
  let ultimoEnvio = 0;
  let confirmado = false;
  const mandarAoVivo = (x: number, y: number) => {
    miraAtual = { x, y };
    if (agora() - ultimoEnvio > 1000 / CONFIG.rede.miraHz) {
      ultimoEnvio = agora();
      enviar({ t: 'mira', x, y, confirmar: false });
    }
  };
  const confirmar = () => {
    if (!miraAtual || confirmado) return;
    confirmado = true;
    enviar({ t: 'mira', ...miraAtual, confirmar: true });
    vibrar(40);
  };
  let limpar: (() => void) | undefined;
  if (apontar) {
    const ap = new Apontador(CONFIG.sensor.grausMiraX, CONFIG.sensor.grausMiraY);
    ap.centralizar(0, 0.1);
    const mover = () => {
      if (confirmado) return;
      const p = apontadorParaGol(ap.x, ap.y);
      mandarAoVivo(p.x, p.y);
    };
    mover();
    limpar = ligarApontador(ap, mover);
    el.querySelector('#confirmar-toque')!.addEventListener('click', () => {
      confirmar();
      (el.querySelector('#confirmar-toque strong') as HTMLElement).textContent = 'Mira escolhida ✓';
    });
    el.querySelector('#usar-tela')!.addEventListener('click', () => {
      st.miraPorToque = true;
      st.chave = '';
      render();
    });
    ganchos.mirar = (x, y) => {
      ap.centralizar(x / (MEIA - 0.12), ((y - 0.12) / (ALT - 0.24)) * 2 - 1);
      mover();
    };
    ganchos.confirmarMira = () => confirmar();
  } else {
    const gol = el.querySelector('.mini-gol') as HTMLElement;
    const alvo = h(`<div class="alvo" hidden></div>`);
    gol.appendChild(alvo);
    const btn = el.querySelector('#confirmar') as HTMLButtonElement;
    const posicionar = (x: number, y: number) => {
      alvo.hidden = false;
      alvo.style.left = `${((x + MEIA) / CONFIG.campo.larguraGol) * 100}%`;
      alvo.style.top = `${(1 - y / ALT) * 100}%`;
      btn.disabled = false;
      mandarAoVivo(x, y);
    };
    const mover = (e: PointerEvent) => {
      const r = gol.getBoundingClientRect();
      const m = miraParaMetros((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      posicionar(m.x, m.y);
    };
    const campo = el.querySelector('.mini-campo') as HTMLElement;
    campo.addEventListener('pointerdown', (e) => {
      campo.setPointerCapture(e.pointerId);
      mover(e);
    });
    campo.addEventListener('pointermove', (e) => e.buttons && mover(e));
    btn.addEventListener('click', () => {
      confirmar();
      btn.disabled = true;
      btn.textContent = 'Mira escolhida ✓';
    });
    el.querySelector('#usar-apontar')?.addEventListener('click', () => {
      st.miraPorToque = false;
      st.chave = '';
      render();
    });
    ganchos.mirar = (x, y) => posicionar(x, y);
    ganchos.confirmarMira = () => confirmar();
  }
  return { el, limpar };
}

function previaEfeito(cx: number, cy: number) {
  const ef = classificarEfeito({ cx, cy }, 0.7);
  const cav = classificarEfeito({ cx, cy }, 0.3) === 'cavadinha';
  const seta = ef === 'curva' ? (cx > 0 ? '↶' : '↷') : ef === 'rasteira' ? '↘' : ef === 'alta' ? '↗' : '→';
  return `<span class="seta">${seta}</span> ${ROTULO_EFEITO[ef]}${cav ? ' <small>(fraco = cavadinha)</small>' : ''}`;
}

function montarContato(t: Extract<TelaControle, { nome: 'contato' }>) {
  contatoAtual = null;
  const apontar = t.apontar && st.usarSensor && !st.miraPorToque;
  let ultimoEnvio = 0;
  let confirmado = false;
  const mandarAoVivo = (cx: number, cy: number) => {
    contatoAtual = { cx, cy };
    if (agora() - ultimoEnvio > 1000 / CONFIG.rede.miraHz) {
      ultimoEnvio = agora();
      enviar({ t: 'contato', cx, cy, confirmar: false });
    }
  };
  const confirmar = () => {
    if (!contatoAtual || confirmado) return;
    confirmado = true;
    enviar({ t: 'contato', ...contatoAtual, confirmar: true });
    vibrar(40);
  };
  if (apontar) {
    const el = h(`<section class="tela tela-apontar">
      <div class="olhe-tv">📺 Olhe a TV</div>
      <h1>Escolha o efeito na TV</h1>
      <p>Aponte para o ponto da bola que aparece na tela. Centro = reta, embaixo = sobe, lado = curva.</p>
      <div class="previa" aria-live="polite">&nbsp;</div>
      ${htmlToqueGrande('Toque para confirmar', 'depois balance no tempo certo')}
    </section>`);
    const previa = el.querySelector('.previa') as HTMLElement;
    const ap = new Apontador(CONFIG.sensor.grausContato, CONFIG.sensor.grausContato, 'circulo');
    const mover = () => {
      if (confirmado) return;
      mandarAoVivo(ap.x, ap.y);
      previa.innerHTML = previaEfeito(ap.x, ap.y);
    };
    mover();
    const limpar = ligarApontador(ap, mover);
    el.querySelector('#confirmar-toque')!.addEventListener('click', () => {
      confirmar();
      (el.querySelector('#confirmar-toque strong') as HTMLElement).textContent = 'Olhe o apito!';
    });
    ganchos.contato = (cx, cy) => {
      ap.centralizar(cx, cy);
      mover();
    };
    ganchos.confirmarContato = () => confirmar();
    return { el, limpar };
  }
  const el = h(`<section class="tela">
    <h1>Toque na bola</h1>
    <p>Onde o pé vai pegar?</p>
    <div class="bola-grande"><div class="cruz"></div></div>
    <div class="previa" aria-live="polite">&nbsp;</div>
    <button class="botao" id="pronto" disabled>Pronto!</button>
  </section>`);
  const bola = el.querySelector('.bola-grande') as HTMLElement;
  const previa = el.querySelector('.previa') as HTMLElement;
  const btn = el.querySelector('#pronto') as HTMLButtonElement;
  const ponto = h(`<div class="ponto-toque" hidden></div>`);
  bola.appendChild(ponto);
  const marcar = (cx: number, cy: number) => {
    const d = Math.hypot(cx, cy);
    if (d > 1) {
      cx /= d;
      cy /= d;
    }
    ponto.hidden = false;
    ponto.style.left = `${50 + cx * 42}%`;
    ponto.style.top = `${50 - cy * 42}%`;
    previa.innerHTML = previaEfeito(cx, cy);
    btn.disabled = false;
    mandarAoVivo(cx, cy);
  };
  bola.addEventListener('pointerdown', (e) => {
    const r = bola.getBoundingClientRect();
    marcar(((e.clientX - r.left) / r.width - 0.5) / 0.42, -((e.clientY - r.top) / r.height - 0.5) / 0.42);
  });
  btn.addEventListener('click', () => {
    confirmar();
    btn.disabled = true;
    btn.textContent = 'Olhe o apito!';
  });
  ganchos.contato = (cx, cy) => marcar(cx, cy);
  ganchos.confirmarContato = () => confirmar();
  return { el };
}

function montarBalance(t: Extract<TelaControle, { nome: 'balance' }>) {
  const toque = !st.usarSensor;
  const dicaEfeito = t.efeitoNoGiro && !toque ? '<p class="dica">Gire o pulso no balanço para curvar · de baixo para cima = por cima (fraco = cavadinha)</p>' : '';
  const dicaParadinha = t.paradinha ? `<p class="dica dica-paradinha">${toque ? 'Segure o dedo parado' : 'Segure o dedo na tela'} para fazer <strong>paradinha</strong>; solte e chute</p>` : '';
  const el = h(`<section class="tela tela-balance">
    <div class="olhe-tv">📺 Olhe a TV</div>
    <h1>${toque ? 'Deslize para cima para chutar!' : 'Balance quando o anel fechar!'}</h1>
    <p class="dica">${toque ? 'O anel da TV fecha no momento certo.' : 'Os passos do batedor e a vibração marcam o tempo.'}</p>
    ${dicaEfeito}${dicaParadinha}
    <div class="aviso-paradinha" hidden>PARADINHA… solte e chute!</div>
    <div class="anel-area pequena"><div class="anel-alvo"></div><div class="anel-fecha"></div><div class="anel-bola"></div></div>
    <div class="medidor"><div class="nivel"></div></div>
    <div class="legenda-medidor"><span>fraco</span><span>ideal</span><span>forte demais</span></div>
    <div class="retorno" aria-live="polite">&nbsp;</div>
    ${toque ? '<div class="area-deslize">⇡ Deslize aqui ⇡</div>' : ''}
  </section>`);
  const anel = el.querySelector('.anel-fecha') as HTMLElement;
  const nivel = el.querySelector('.nivel') as HTMLElement;
  const retorno = el.querySelector('.retorno') as HTMLElement;
  const inicio = t.idealCel - t.duracao;
  let chutou = false;
  let raf = 0;
  const animar = () => {
    // Na paradinha o anel congela (a TV manda o novo momento ideal quando soltar)
    const congelado = parado ? agora() - inicioPausa : 0;
    const p = (agora() - inicio - congelado) / t.duracao; // 0 no apito, 1 no momento ideal
    const escala = Math.max(0.55, 2.3 - 1.3 * Math.min(1.4, p));
    anel.style.transform = `scale(${escala})`;
    anel.style.borderColor = Math.abs(agora() - t.idealCel) < 60 ? 'var(--bom)' : 'var(--cal)';
    if (!chutou) raf = requestAnimationFrame(animar);
  };
  raf = requestAnimationFrame(animar);
  // Metrônomo na mão: apito e dois toques antes do momento certo (no iPhone não vibra; valem os passos na TV).
  vibrar(40);
  const toques = [-700, -350].map((d) => setTimeout(() => !chutou && vibrar(22), Math.max(0, t.idealCel + d - agora())));

  // Paradinha: segura o dedo → a corrida para (e o anel congela); solta → volta.
  const avisoParadinha = el.querySelector('.aviso-paradinha') as HTMLElement;
  let parado = false;
  let inicioPausa = 0;
  let fezParadinha = false;
  const comecarParadinha = () => {
    if (!t.paradinha || chutou || fezParadinha || parado) return;
    if (agora() > t.idealCel - 350) return; // só antes do último passo
    parado = true;
    inicioPausa = agora();
    fezParadinha = true;
    avisoParadinha.hidden = false;
    enviar({ t: 'paradinha', fase: 'inicio', instante: agora() });
    vibrar(30);
  };
  const soltarParadinha = () => {
    if (!parado) return;
    parado = false;
    avisoParadinha.hidden = true;
    enviar({ t: 'paradinha', fase: 'fim', instante: agora() });
  };

  const chutar = (instante: number, forca: number, via: 'sensor' | 'toque', mascado = false, efeito?: { cx: number; cy: number }) => {
    if (chutou) return;
    chutou = true;
    parado = false;
    avisoParadinha.hidden = true;
    st.aoBalanco = null;
    cancelAnimationFrame(raf);
    enviar({ t: 'chute', instante, forca, via, mascado, efeito });
    ultimoChute = { instante, forca, mascado, efeito, idealCel: t.idealCel, agora: agora() };
    vibrar(mascado ? 20 : 70);
    nivel.style.left = `${(Math.min(1.2, forca) / 1.2) * 100}%`;
    const q = qualidadeDoTempo(instante - t.idealCel, mascado);
    const tempo = { perfeito: 'Tempo perfeito!', bom: 'Tempo bom', adiantado: 'Adiantou', atrasado: 'Atrasou', mascado: 'Mascou o chute…' }[q];
    const nomeEfeito = efeito && (efeito.cx || efeito.cy) ? ` · ${ROTULO_EFEITO[classificarEfeito(efeito, forca)]}` : '';
    retorno.textContent = mascado ? tempo : `${tempo} · força ${fmt(forca)}${nomeEfeito}`;
  };
  const mascar = setTimeout(() => !chutou && chutar(t.idealCel + t.mascadoApos, 0, 'sensor', true), Math.max(0, t.idealCel + t.mascadoApos + 60 - agora()));

  if (!toque) {
    st.detector.reiniciar();
    st.aoBalanco = (b) => {
      if (b.instante < inicio) return; // balanço antes do apito
      chutar(b.instante, b.forca, 'sensor', false, t.efeitoNoGiro ? efeitoDoBalanco(b.torcao, b.subida) : undefined);
    };
    // Paradinha: dedo na tela (qualquer lugar)
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      comecarParadinha();
    });
    el.addEventListener('pointerup', soltarParadinha);
    el.addEventListener('pointercancel', soltarParadinha);
  } else {
    const area = el.querySelector('.area-deslize') as HTMLElement;
    let y0 = 0,
      t0 = 0,
      segurando: ReturnType<typeof setTimeout> | null = null;
    area.addEventListener('pointerdown', (e) => {
      area.setPointerCapture(e.pointerId);
      y0 = e.clientY;
      t0 = agora();
      // Dedo parado por um instante = paradinha
      segurando = setTimeout(comecarParadinha, 220);
    });
    area.addEventListener('pointermove', (e) => {
      if (!parado && Math.abs(y0 - e.clientY) > 12 && segurando) {
        clearTimeout(segurando);
        segurando = null;
      }
      if (parado && y0 - e.clientY > 12) {
        // começou o deslize do chute: o tempo do deslize conta a partir daqui
        y0 = e.clientY + 12;
        t0 = agora();
        parado = false;
      }
    });
    area.addEventListener('pointerup', (e) => {
      if (segurando) clearTimeout(segurando);
      const dy = y0 - e.clientY;
      if (dy < DIST_MIN_DESLIZE) return soltarParadinha();
      chutar(agora(), forcaDoDeslize(dy, agora() - t0), 'toque');
    });
  }
  ganchos.balancar = (forca, desvioMs = 0, efeito) => {
    const inst = t.idealCel + desvioMs;
    const espera = inst - agora();
    if (espera > 0) setTimeout(() => chutar(inst, forca, 'sensor', false, efeito), espera);
    else chutar(inst, forca, 'sensor', false, efeito);
  };
  ganchos.paradinha = (ms) => {
    comecarParadinha();
    setTimeout(soltarParadinha, ms);
  };
  ganchos.simularBalanco = (pico) => {
    // Alimenta o detector de verdade com uma curva de balanço sintética terminando agora.
    const t1 = agora();
    for (let k = 0; k <= 12; k++) {
      const tt = t1 - 12 * 16 + k * 16;
      const v = pico * Math.exp(-(((k - 6) / 2.5) ** 2));
      aoMovimentoSimulado(tt, v);
    }
  };
  return {
    el,
    limpar: () => {
      cancelAnimationFrame(raf);
      clearTimeout(mascar);
      toques.forEach(clearTimeout);
    },
  };
}

/** Para testes: o último chute que este celular mandou. */
let ultimoChute: unknown = null;

function aoMovimentoSimulado(t: number, i: number) {
  grafico?.amostra(t, i, st.detector.limiar);
  if (st.aoBalanco) {
    const b = st.detector.alimentar(t, i);
    if (b) st.aoBalanco(b);
  }
}

function montarGoleiro() {
  const porMovimento = st.usarSensor;
  const el = h(`<section class="tela tela-goleiro">
    <div class="olhe-tv">📺 Olhe a TV</div>
    <h1>${porMovimento ? 'Jogue o celular para pular!' : 'Deslize para pular!'}</h1>
    <div class="setas"><span>↖</span><span>↑</span><span>↗</span><span>←</span><span>•</span><span>→</span></div>
    <p class="dica">${
      porMovimento
        ? 'Para o lado = mergulho baixo · diagonal para cima = alto · para cima = pulo no meio · toque na tela = fica firme'
        : 'Toque rápido: fica firme no meio'
    }</p>
  </section>`);
  let pulou = false;
  let x0 = 0,
    y0 = 0,
    ativo = false;
  vibrar([60, 40, 60]); // aviso: o batedor começou a correr
  const pular = (z: Zona, instante = agora()) => {
    if (pulou) return;
    pulou = true;
    st.aoAmostra = null;
    enviar({ t: 'mergulho', zona: z, instante });
    vibrar(50);
    el.replaceChildren(h(`<div class="pulou">${SETA_ZONA[z]}</div>`), h(`<h2>${NOME_ZONA[z]}</h2>`));
  };
  const det = new DetectorMergulho();
  if (porMovimento) {
    const armadoEm = agora() + CONFIG.sensor.armarMergulhoMs;
    st.aoAmostra = (a) => {
      if (a.t < armadoEm) return;
      const p = paraTela(a.lin.x, a.lin.y, anguloTela());
      const m = det.alimentar(a.t, p.x, p.y, a.giro.alpha);
      if (m) pular(m.zona, m.instante);
    };
  }
  ganchos.simularMergulho = (hx, vy) => {
    // Empurrão sintético pelo detector de verdade (h = direita, v = cima, em m/s²).
    const t0 = agora() - 160;
    for (let k = 0; k <= 10; k++) {
      const m = det.alimentar(t0 + k * 16, hx, vy, 0);
      if (m) return pular(m.zona, m.instante);
    }
  };
  el.addEventListener('pointerdown', (e) => {
    x0 = e.clientX;
    y0 = e.clientY;
    ativo = true;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!ativo) return;
    const dx = e.clientX - x0,
      dy = e.clientY - y0;
    if (Math.hypot(dx, dy) > DIST_MIN_DESLIZE + 8) {
      ativo = false;
      pular(zonaDoDeslize(dx, dy));
    }
  });
  el.addEventListener('pointerup', (e) => {
    if (!ativo) return;
    ativo = false;
    pular(zonaDoDeslize(e.clientX - x0, e.clientY - y0));
  });
  ganchos.deslizar = (z) => pular(z);
  return {
    el,
    limpar: () => {
      st.aoAmostra = null;
    },
  };
}

function montarResultado(t: Extract<TelaControle, { nome: 'resultado' }>) {
  const neutro = t.resultado === 'REPETIR';
  const icone = neutro ? '↺' : t.positivo ? '✓' : '✗';
  const el = h(`<section class="tela">
    <div class="selo ${neutro ? 'neutro' : t.positivo ? '' : 'ruim'}" aria-hidden="true">${icone}</div>
    <div class="titulo-resultado">${esc(t.titulo)}</div>
    <p>${esc(t.subtitulo)}</p>
    ${t.detalhe ? `<div class="detalhe">${esc(t.detalhe)}</div>` : ''}
    <button class="botao" id="proxima">${neutro ? 'Bater de novo' : 'Próxima cobrança'}</button>
  </section>`);
  el.querySelector('#proxima')!.addEventListener('click', () => enviar({ t: 'proxima' }));
  return { el };
}

function montarFim(t: Extract<TelaControle, { nome: 'fim' }>) {
  const icone = t.venceu === null ? '★' : t.venceu ? '🏆' : '✗';
  const el = h(`<section class="tela">
    <div class="selo ${t.venceu === false ? 'ruim' : t.venceu === null ? 'neutro' : ''}" aria-hidden="true">${icone}</div>
    <h1>${esc(t.titulo)}</h1>
    <div class="titulo-resultado">${esc(t.placar)}</div>
    <p>${esc(t.resumo)}</p>
    ${
      t.dono
        ? `<button class="botao" data-acao="revanche">Revanche</button><button class="botao secundario" data-acao="voltarMenu">Menu</button>`
        : '<p>O jogador 1 escolhe: revanche ou menu.</p>'
    }
  </section>`);
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-acao]') as HTMLElement | null;
    if (b) enviar({ t: 'menu', acao: b.dataset.acao as AcaoMenu });
  });
  return { el };
}

// ------------------------------------------------------------------ ganchos de teste (window.__marca)

const ganchos = {
  mirar: (_x: number, _y: number) => {},
  confirmarMira: () => {},
  contato: (_cx: number, _cy: number) => {},
  confirmarContato: () => {},
  balancar: (_forca: number, _desvioMs?: number, _efeito?: { cx: number; cy: number }) => {},
  paradinha: (_ms: number) => {},
  simularBalanco: (_pico: number) => {},
  deslizar: (_z: Zona) => {},
  simularMergulho: (_h: number, _v: number) => {},
};

declare global {
  interface Window {
    __marca: unknown;
  }
}

window.__marca = {
  tela: () => st.nomeTela,
  estado: () => ({
    tela: st.nomeTela,
    local: st.local,
    vaga: st.vaga,
    cor: st.cor,
    conectado: st.conectado,
    sensor: st.usarSensor,
    wakeLock: !!wakeLock,
    rtt: st.rtt,
    telaPc: st.telaPc,
    topo: st.topo,
    mira: miraAtual,
    contato: contatoAtual,
    ultimoChute,
  }),
  entrar: (nome: string) => {
    st.nome = nome;
    st.erro = '';
    return entrar();
  },
  ativar: () => ativar(),
  pularCalibracao: () => (document.querySelector('#pular') as HTMLButtonElement | null)?.click(),
  mirar: (x: number, y: number) => ganchos.mirar(x, y),
  confirmarMira: () => ganchos.confirmarMira(),
  contato: (cx: number, cy: number) => ganchos.contato(cx, cy),
  confirmarContato: () => ganchos.confirmarContato(),
  balancar: (forca: number, desvioMs = 0, efeito?: { cx: number; cy: number }) => ganchos.balancar(forca, desvioMs, efeito),
  /** Segura a paradinha por `ms` milissegundos (na tela de balanço). */
  paradinha: (ms: number) => ganchos.paradinha(ms),
  simularBalanco: (pico: number) => ganchos.simularBalanco(pico),
  deslizar: (z: Zona) => ganchos.deslizar(z),
  /** Empurrão sintético do celular (h = direita, v = cima, m/s²) passando pelo detector de mergulho. */
  simularMergulho: (hx: number, vy: number) => ganchos.simularMergulho(hx, vy),
  proxima: () => enviar({ t: 'proxima' }),
  menu: (acao: AcaoMenu, valor?: string) => enviar({ t: 'menu', acao, valor }),
  congelar: () => (st.congelado = true),
  descongelar: () => (st.congelado = false),
};

// ------------------------------------------------------------------ início

// Se a aba recarregou no meio do jogo, volta direto para a mesma sala e vaga.
{
  const sessao = guardar.ler<Sessao | null>(sessionStorage, K.sessao, null);
  if (sessao && (!st.sala || sessao.sala === st.sala) && st.nome) {
    st.sala = sessao.sala;
    entrar();
  } else render();
}
