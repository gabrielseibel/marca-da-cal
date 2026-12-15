# Marca da Cal

Disputa de pênaltis em 3D no navegador. **A tela do PC (ou TV) mostra o jogo e o seu celular vira o controle**: você mira, escolhe onde o pé pega na bola e **balança o celular** no tempo certo para chutar. Quando é a sua vez de defender, **desliza o dedo** para o goleiro pular. Nada para instalar.

**Jogar:** https://gabrielseibel.github.io/marca-da-cal/

## Como jogar em 3 passos

1. Abra o site no PC e clique em **Criar sala**.
2. Aponte a câmera do celular para o **QR code**, digite seu nome e toque em **Entrar** (depois em *Ativar controle*).
3. Escolha o modo (no PC ou no celular) e **comece**: bata, defenda, alterne.

### No celular (jogando de olho na TV)

O celular foi feito para você **não precisar olhar para ele**: tudo aparece na TV e o celular só sente o movimento.

- **Mire apontando:** aponte o celular para a TV e mexa como um controle remoto. O alvo amarelo anda no gol da TV; toque em qualquer lugar da tela do celular para confirmar. (No versus, para o goleiro não ver, a mira é feita na tela do celular.)
- **Efeito na bola:** do mesmo jeito, aponte para o ponto da bola que aparece na TV. Centro = reta e firme; embaixo = sobe (fraco vira cavadinha); em cima = rasteira; lado = curva para o lado oposto.
- **Balance no tempo certo:** um movimento curto e firme de pulso quando o anel da TV fechar. Os passos do batedor (som) e duas vibrações no celular marcam o ritmo. Força ideal = faixa verde; forte demais isola.
- **Efeito pelo giro do pulso** (celular com sensor): girar o pulso durante o balanço faz a bola curvar (esquerda/direita); balançar de baixo para cima pega a bola por baixo (fraco = cavadinha). Sem sensor, você toca no ponto da bola.
- **Paradinha:** segure o dedo na tela durante a corrida — o batedor para (até 1,2 s) e o goleiro pode cair antes. Solte e chute. Goleiro que pula cedo demais chega caído e alcança bem menos.
- **Goleiro:** **jogue o celular para o lado** (um empurrão rápido) para mergulhar; na diagonal para cima = mergulho alto; para cima = pulo no meio; toque na tela = fica firme. O celular vibra quando o batedor começa a correr. Pular cedo demais pode anular a defesa ("volta a cobrança"). Deslizar o dedo também funciona.
- **Calibração** (na primeira vez, pode pular): 2 balanços de teste e um "jogue para a esquerda", que também corrige aparelhos que mandam o sensor invertido. Dá para refazer no menu do celular.

### Modos

- **Solo x CPU** (fácil, médio, difícil) — você bate e defende alternadamente.
- **Versus** — dois celulares, uma tela. Cada um com a sua cor; o alvo do batedor só aparece no celular dele.
- **Treino** — 10 chutes, alvos nos cantos valendo pontos, recorde salvo no aparelho.

### Controles alternativos

- **Sem sensor de movimento** (ou permissão negada no iPhone): o controle passa sozinho para o toque — arrastar o alvo, tocar na bola, *deslize para cima para chutar* (a velocidade é a força) e deslizar para o goleiro pular.
- **Sem celular**, direto no PC (botão *Jogar sem celular*): mouse para mirar e tocar na bola, **ESPAÇO** (segure e solte) para chutar, **P** (segure) para a paradinha, **setas** para pular (← →, ↑ + ←/→ para o alto, ↑ no meio, ↓ fica firme), **Enter** para a próxima cobrança, **M** liga/desliga o som, **F** tela cheia.

## Requisitos

- **HTTPS** (os sensores do celular só funcionam em contexto seguro — o GitHub Pages já usa).
- Celular e PC com internet. **Mesma rede Wi-Fi é recomendada**: a conexão é direta (WebRTC) e algumas redes móveis/corporativas bloqueiam. Se não conectar em 10 s, aparece um aviso.
- PC com navegador atual (Chrome, Edge, Firefox, Safari). Celular Android (Chrome/Samsung Internet) ou iPhone (Safari).

## Desenvolvimento

```bash
npm install
npm run dev            # http://localhost:5190/marca-da-cal/
npm run dev:celular    # HTTPS + --host para abrir no celular pela rede local
npm run check          # TypeScript + testes de unidade
npm run test:e2e       # Playwright: solo, versus, desconexão, desempenho
npm run build
```

Para testar sem celular e sem PeerJS, abra `?rede=local` na tela e o link do controle em outra aba do mesmo navegador. `?debug=1` mostra fps e latências na tela e o gráfico do sensor no controle.

Servidor TURN opcional (desligado por padrão), para redes que bloqueiam conexão direta — crie um `.env.local`:

```
VITE_TURN_URL=turn:seu-servidor:3478
VITE_TURN_USUARIO=usuario
VITE_TURN_SENHA=senha
```

Os números que mais mudam a dificuldade ficam em `src/jogo/config.ts`.

## Checklist manual (celular de verdade)

Faça com o site publicado (HTTPS):

- [ ] **Android + Chrome:** QR abre o controle; *Ativar controle* entra em tela cheia; calibração conta 2 balanços, reconhece o "jogue para a esquerda" e o "gire o pulso para a esquerda"; girar o pulso no balanço faz a bola curvar para o lado certo; segurar o dedo faz a paradinha; a mira por apontar move o alvo na TV para o lado certo; o balanço chuta e o celular vibra; jogar o celular para o lado faz o goleiro pular para o mesmo lado na TV; a tela não apaga durante o jogo.
- [ ] **Android + Samsung Internet:** os mesmos itens acima.
- [ ] **iPhone + Safari:** *Ativar controle* pede a permissão de movimento; com **Permitir**, o balanço chuta, a mira por apontar anda para o lado certo e o goleiro pula para o lado certo; com **Não permitir**, aparece o controle por toque; sem vibração e sem erro.
- [ ] Bloquear a tela do celular no meio da partida: o PC pausa com *Controle desconectado*; ao desbloquear, o controle volta sozinho na mesma vaga.
- [ ] Abrir o link de novo (outra aba) no meio da partida: assume a mesma vaga.
- [ ] Versus com dois celulares: o alvo escolhido não aparece na TV.
- [ ] Latência no canto da tela fica verde na mesma rede Wi-Fi.
- [ ] Com `?debug=1` no controle, o gráfico mostra o limiar e os picos; ajustar a calibração se os balanços não forem detectados.

## Gráficos

A arte passa pelo **Blender** por código: o estádio CC0 é adaptado (`arte/estadio_v2.py`) e recebe a luz do sol e do céu — com a sombra da cobertura — **assada** numa textura (lightmap), então o navegador só desenha cores prontas. Os jogadores (`arte/atleta.py`) são um corpo próprio montado no esqueleto do Mixamo, com as 14 animações num arquivo só; a bola (`arte/bola_v2.py`) é a geometria da Seitiro pintada do nosso jeito. Depois o `arte/otimizar.mjs` comprime tudo (meshopt + WebP, ~4 MB no total).

```bash
npm run arte   # precisa do Blender 5.2 e dos arquivos de terceiros em arte/terceiros e na pasta de animações
```

Na tela, as animações são amostradas pelo tempo do lance (não correm sozinhas): o pé do batedor encontra a bola no instante do balanço, a paradinha congela a corrida, o goleiro escolhe o mergulho pela zona (espelhado para o outro lado) e tem as mãos levadas até a bola nas defesas — e o replay desenha exatamente o mesmo lance.

Na tela: céu físico com nuvens, gramado desenhado em shader (faixas de corte e linhas sempre nítidas), jogadores com esqueleto animado por poses procedurais, torcida de ~15 mil pessoas instanciada e animada na placa de vídeo, placas de LED, telão com o placar e um pós-processamento leve (bloom, vinheta, antialiasing). A qualidade cai sozinha se o quadro passar de 20 ms; `?qualidade=0|1|2` fixa o nível.

## Créditos

- **Estádio:** "Soccer Stadium Lower Poly", de MrChimp2313 ([Blend Swap](http://www.blendswap.com/blends/view/70545)), **CC0** (domínio público). Adaptado: sem as cadeiras individuais, com fileiras leves, torcida e luz assada.
- **Bola:** geometria de "Nike Seitiro BPL version", de directoryuser ([Blend Swap](http://www.blendswap.com/blends/view/57234)), **CC-BY-SA 3.0** (fan art, uso não comercial). A textura original (com marcas) não é usada: a pintura dos gomos é nossa e sem logotipos. A bola derivada segue sob CC-BY-SA 3.0.
- **Jogadores e animações:** [Mixamo](https://www.mixamo.com) (Adobe) — o personagem dos .fbx (fundido numa pele só, com rosto esculpido e uniforme feitos no Blender) e as animações de cobrança e de goleiro, usados dentro do jogo conforme a licença do Mixamo.

As placas de publicidade são **paródias** de marcas conhecidas (só o nome trocado, nenhum logotipo), em tom de brincadeira; o jogo não tem relação com nenhuma delas.

O resto é original: código, sons (sintetizados com Web Audio) e o uniforme/rosto dos jogadores. Bibliotecas: [three.js](https://threejs.org) (MIT), [PeerJS](https://peerjs.com) (MIT) com o servidor público de sinalização do PeerJS, [qrcode](https://github.com/soldair/node-qrcode) (MIT). Fontes: Lilita One e Nunito (Google Fonts, OFL).

Inspirado na ideia de "celular como controle" de jogos de festa; nenhum nome, arte, texto ou som de outro jogo foi usado.
