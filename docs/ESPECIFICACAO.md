# Marca da Cal — disputa de pênaltis com o celular como controle

Você vai criar do zero um jogo de navegador completo chamado **Marca da Cal**: uma disputa de pênaltis em 3D em que **a tela do PC (ou TV) mostra o jogo** e **o celular de cada jogador vira o controle**, conectado pela internet ao escanear um QR code. Nada de instalar app: tudo roda no navegador e fica publicado no GitHub Pages.

Antes de começar, salve este texto inteiro como `docs/ESPECIFICACAO.md` no projeto e volte a ele sempre que tiver dúvida. Trabalhe de forma autônoma, em fases, testando cada fase antes de seguir. Só me interrompa para o que só eu posso fazer: criar o repositório se o `gh` não tiver permissão, ativar o GitHub Pages ou testar num celular de verdade.

---

## 1. Referência

A inspiração é um reel do estúdio Windfall Lane Games sobre o jogo "Sports in Motion" (Steam). O que o vídeo mostra:

- O PC exibe um estádio 3D cartunesco e colorido, com câmera em terceira pessoa atrás do batedor, o goleiro no gol, um placar de bolinhas no canto e uma instrução curta no rodapé ("escolha seu canto", "observe o batedor").
- O celular, no navegador, mostra uma tela simples por etapa: 1) tocar num ponto da bola; 2) "Balance!", em que o jogador balança o celular no tempo certo, com uma barra de força verde/amarela/vermelha; 3) quando vira goleiro, "deslize para pular", com setas ← →; 4) o resultado ("DEFENDEU!") aparece no PC e no celular ao mesmo tempo, com o botão "Próxima cobrança".
- O jogador alterna: bate um pênalti, depois defende um.

Use isso só como referência de experiência. **Não copie** nome, logotipo, personagens, arte, textos ou sons desse jogo, nem use clubes, escudos, seleções, competições ou marcas reais. Tudo deve ser original.

---

## 2. Decisões já tomadas

- **Stack**: Vite + TypeScript; three.js na tela do PC; PeerJS (WebRTC) para ligar o celular ao PC sem servidor próprio; `qrcode` para o QR; Vitest para testes de unidade; Playwright para testes de ponta a ponta.
- **Duas páginas** no build (Vite multipage): `index.html` é a tela do jogo (PC/TV) e `controle.html` é o controle do celular. O controle **não pode carregar three.js**, para abrir rápido mesmo no 4G.
- **O PC é a autoridade**: guarda o estado da partida, resolve chutes e defesas e diz a cada celular o que mostrar. O celular só envia entradas.
- Sem backend, sem banco de dados e sem login. Preferências (nome, cor do time, calibração do sensor) ficam no `localStorage`.
- **Hospedagem**: repositório público `gabrielseibel/marca-da-cal`, publicado no GitHub Pages via GitHub Actions.
- **Idioma**: interface, textos, comentários de código e mensagens de commit em português do Brasil. Crie um `CLAUDE.md` com essas convenções e os comandos do projeto.
- **Aparelhos-alvo**: PC ou notebook comum com GPU integrada, a 60 fps; Android com Chrome ou Samsung Internet; iPhone com Safari.

---

## 3. Fluxo do jogador, do início ao fim

1. Abre o site no PC → tela inicial com o título e o botão "Criar sala" → aparecem um QR code grande, um código de 4 letras (sem caracteres ambíguos como O/0 e I/1) e o link.
2. Escaneia o QR com o celular → abre `controle.html?sala=ABCD` → digita o nome (lembrado da última vez) → toca em "Entrar".
3. Tela "Toque para ativar o controle": esse toque pede a permissão dos sensores (obrigatório no iPhone), tenta a tela cheia, ativa o Wake Lock (para a tela não apagar) e mostra o aviso "Segure firme o celular. Se tiver alça, use."
4. Calibração rápida, que pode ser pulada e fica guardada no aparelho: "Faça 2 balanços de teste". Ela mede a força típica do balanço desse jogador.
5. No PC aparece o jogador conectado, com a cor do time e o ícone de sinal. O menu pode ser controlado pelo celular ou pelo mouse: modo, dificuldade e cor do uniforme.
6. Partida (seção 6). A cada cobrança, o celular muda sozinho para a tela certa (batedor ou goleiro) e o PC mostra a instrução no rodapé.
7. Fim: tela de vencedor com placar final, um resumo em texto ("3 defesas, 1 na trave") e os botões "Revanche" e "Menu".

---

## 4. Mecânicas do batedor

São três etapas curtas no celular, cada uma com uma única instrução e botões grandes.

1. **Mira — "Escolha o canto"**: um gol em miniatura no celular; o jogador arrasta um alvo até onde quer chutar e confirma. Mirar no ângulo aumenta a chance de gol e também o risco de errar.
2. **Batida na bola — "Toque na bola"**: um círculo representa a bola, e o ponto tocado define o efeito. No centro, a bola sai reta e firme; embaixo, ela sobe (vira cavadinha se a força for baixa); em cima, sai rasteira; na lateral, faz curva para o lado oposto. Mostre uma pequena seta de prévia ("Curva", "Rasteira", "Cavadinha").
3. **Chute — "Balance no tempo certo!"**: ao confirmar, soa o apito no PC e o batedor começa a correr (cerca de 1,4 s). Um anel em volta da bola no PC, e uma barra no celular, se fecha até o momento ideal do contato. O jogador balança o celular com um movimento curto de pulso.
   - **Força** é a intensidade do balanço, normalizada pela calibração (de 0 a 1,2).
   - **Precisão** depende de quão perto do momento ideal o balanço aconteceu. Com bom tempo, a bola vai perto do alvo; com tempo ruim, o desvio aleatório cresce.
   - A força ideal fica entre 0,55 e 0,85. Acima de 0,9, cresce o risco de isolar, principalmente batendo embaixo da bola. Com força baixa, a bola vai lenta e fica fácil de defender.
   - Se não houver balanço até 0,4 s depois do momento ideal, sai um "chute mascado", fraco.
   - A animação da corrida se ajusta para o pé tocar a bola exatamente no instante do balanço (dentro de uma janela de ±0,3 s). Assim o batedor pode adiantar ou atrasar um pouco o chute para enganar o goleiro, pagando com perda de precisão.
   - O celular vibra quando o balanço é detectado.

No modo versus, o alvo escolhido aparece **só no celular do batedor**, nunca na tela do PC.

---

## 5. Mecânicas do goleiro

- Durante a corrida do batedor, o celular mostra "Deslize para pular!" ocupando a tela toda. Deslizar para a esquerda ou para a direita faz um mergulho baixo; na diagonal para cima, um mergulho alto; para cima, um pulo no meio; um toque rápido mantém o goleiro no meio. São 6 zonas de defesa.
- Nessa fase, a câmera do PC fica **atrás do goleiro**, para que esquerda no celular seja esquerda na tela. Na fase do batedor, a câmera fica atrás do batedor.
- **Tempo do mergulho**:
  - Janela ideal: de 0,6 s antes do contato até o contato, com alcance total.
  - Até 0,12 s depois do contato, o alcance cai para 60%.
  - Mais tarde do que isso, o goleiro fica parado.
  - Antes da janela, o goleiro se adiantou: se ele defender, aparece "Goleiro se adiantou! Volta a cobrança" (no máximo uma repetição por cobrança). Contra a CPU, pular cedo também dá ao batedor CPU uma chance de trocar de canto, maior no difícil.
- A defesa depende da distância entre o ponto em que a bola cruza a linha do gol e o alcance do mergulho escolhido, da velocidade da bola (bola forte reduz o alcance efetivo) e do tempo do mergulho. Os resultados têm visuais diferentes: "Agarrou!", "Espalmou!", "Tocou e entrou".

---

## 6. Regras da disputa

- Cinco cobranças para cada lado, alternadas. A disputa termina antes se um lado não puder mais alcançar o outro.
- Se empatar depois de cinco, vem a morte súbita alternada até haver diferença com o mesmo número de cobranças. Na morte súbita, o anel de tempo fica um pouco mais rápido.
- Resultados possíveis de cada cobrança: GOL, DEFESA, TRAVE (bate e sai), TRAVE E ENTRA, FORA (para fora ou isolou).
- Placar com uma bolinha por cobrança: verde para gol, vermelha para perdida e cinza para pendente; a morte súbita acrescenta bolinhas.

---

## 7. Modos de jogo

1. **Solo contra a CPU** (prioridade): o jogador bate e defende alternadamente, como no vídeo. Dificuldades fácil, médio e difícil.
   - O goleiro CPU escolhe a zona com algum viés (cantos baixos são mais comuns) e tem uma chance de "ler" o lado certo: 20% no fácil, 35% no médio e 50% no difícil. Mesmo lendo certo, ainda depende do alcance e da velocidade da bola.
   - O batedor CPU escolhe cantos com pesos, varia a força e às vezes erra (mais no fácil). Contra um goleiro adiantado, pode trocar de canto.
2. **Versus local (2 celulares, 1 tela)**: dois jogadores entram na mesma sala com seus celulares. Em cada cobrança, um bate e o outro defende, e os papéis se alternam. Cada um tem a sua cor de uniforme.
3. **Treino**: só bater, com alvos nos cantos que valem pontos e um recorde salvo no aparelho. Serve para aprender o tempo do balanço.
4. **Jogar sem celular**, direto no PC: mouse para mirar e tocar na bola, barra de espaço (segurar e soltar) para chutar e setas para mergulhar. Isso garante acessibilidade e permite os testes automatizados.

Fase 2 (não fazer agora, mas deixar a arquitetura pronta): versus online entre duas casas, cada uma com a sua tela, espelhando o estado da partida do PC anfitrião.

---

## 8. Conexão entre celular e PC

- PeerJS com o broker público; o id do PC é `marcadacal-<CÓDIGO>`. Se o id já existir, gere outro código.
- Canal de dados confiável e ordenado. A mira em tempo real é enviada no máximo 30 vezes por segundo.
- **Sincronização de relógio**: ao conectar e a cada poucos segundos, troque pings para estimar a diferença entre os relógios do celular e do PC (um NTP simples, usando a mediana das menores latências). O celular envia o instante do balanço no próprio relógio, e o PC converte esse instante para o seu tempo antes de avaliar a precisão. Assim a latência da rede não estraga o tempo do chute.
- **Batimento**: um ping a cada 2 s. Sem resposta por 6 s, o PC pausa e mostra "Controle desconectado — abra o link de novo no celular". O celular guarda a sala e a vaga no `sessionStorage` e reconecta sozinho na mesma vaga (por exemplo, depois de a tela bloquear).
- Mostre a latência no canto, com um ícone de sinal verde, amarelo ou vermelho.
- Se a conexão não se completar em 10 s, mostre uma mensagem clara: "Não deu para conectar. Tente com o celular e o PC na mesma rede Wi-Fi." Deixe um ponto de configuração opcional para um servidor TURN (variáveis de ambiente do Vite), desligado por padrão.
- **Modo de teste `?rede=local`**: troca o PeerJS por `BroadcastChannel`, para testar a tela e o controle em duas abas do mesmo navegador.
- O protocolo de mensagens fica tipado em `src/rede/protocolo.ts`, com campo de versão. Mensagens mínimas: `entrar`, `boasVindas`, `tela` (o que o celular deve mostrar), `mira`, `contato`, `chute`, `mergulho`, `resultado`, `menu`, `ping`/`pong`, `sair`.

---

## 9. Sensores do celular

- Use `DeviceMotionEvent`. Prefira `acceleration` (sem a gravidade); se vier nulo, use `accelerationIncludingGravity` com um filtro passa-alta. Combine com `rotationRate` para detectar o balanço de pulso.
- **Detecção**: quando a intensidade passar de um limiar (40% do pico medido na calibração), procure o pico nos 250 ms seguintes. O instante do pico é o momento do chute, e o valor do pico define a força.
- **iPhone**: `DeviceMotionEvent.requestPermission()` só pode ser chamado dentro de um toque. Se a permissão for negada, passe automaticamente para o controle por toque.
- **Controle por toque** (sem sensor): "Deslize para cima para chutar". A velocidade do deslize define a força, e o instante em que o dedo sai da tela define o tempo.
- Os sensores só funcionam em HTTPS (o GitHub Pages já usa). Para testar no celular durante o desenvolvimento, use `vite --host` com `@vitejs/plugin-basic-ssl`.
- Use `navigator.vibrate` quando existir (Android); no iPhone, ignore sem gerar erro.
- Com `?debug=1`, o controle mostra um gráfico ao vivo dos sensores, com o limiar e o pico detectado.

---

## 10. Tela do PC: cena e apresentação

- **Estilo visual próprio**: low-poly cartunesco, cores saturadas e uma luz de dia agradável. Gramado com listras, linhas da grande área, marca do pênalti, gol com rede que estufa quando a bola entra (deformação simples dos vértices), placas de publicidade com marcas inventadas e arquibancada com torcida instanciada (cápsulas coloridas que balançam e pulam no gol).
- **Personagens** feitos com primitivas no próprio three.js (ou modelos CC0, com crédito no README), com animações procedurais: corrida e chute do batedor, preparação, mergulho baixo e alto e queda do goleiro, comemoração e lamento.
- **Bola**: trajetória calculada (balística mais a curva do efeito), sem motor de física pesado. Colisão com as traves e o travessão (a bola bate e sai ou bate e entra), com a rede e com o chão.
- **Câmeras**: atrás do batedor na fase de chute; atrás do goleiro na fase de defesa; um corte rápido seguindo a bola; **replay em câmera lenta** de outro ângulo nos lances apertados (defesa no ângulo, bola na trave, gol decisivo). Uma leve tremida da câmera no chute forte.
- **HUD**: placar de bolinhas dos dois lados com nomes e cores, ícone de conexão de cada celular, instrução atual no rodapé ("Escolha seu canto no celular", "Observe o batedor"), resultado grande no centro e "Próxima cobrança" (avança sozinho em 4 s ou pelo celular).
- **Narração em texto**, com frases variadas em português ("Tá lá dentro!", "Que defesa!", "Carimbou a trave!", "Isolou!", "Deslocou o goleiro!"), sem repetir a mesma frase seguida.
- **Áudio** sintetizado com Web Audio, sem arquivos com direitos autorais: apito, batida na bola, rede, trave metálica e torcida (ruído filtrado que cresce durante a corrida e explode no gol). Inclua um botão de mudo.
- **Desempenho**: limite o devicePixelRatio a 2, use sombras simples e torcida instanciada, e reduza a qualidade automaticamente se o quadro passar de 20 ms.

---

## 11. Tela do celular: o controle

- Modo retrato, uma instrução por tela, letras grandes, alto contraste e botões do tamanho do polegar. Nada de rolagem.
- Sequência de telas: entrar na sala → ativar o controle → calibração → menu (modo, dificuldade, cor) → aguardando → mira → toque na bola → "Balance!" → "Deslize para pular" → resultado ("GOL!", "DEFENDEU!" etc.) → fim de jogo.
- No topo de cada tela, mostre a cor do time e o placar resumido.
- O resultado aparece com cor **e** ícone, para não depender só da cor.
- Carregamento leve: só o HTML, o CSS e o TypeScript do controle, mais a biblioteca de rede.

---

## 12. Arquitetura sugerida

```
src/
  tela/       cena three.js, câmeras, animações, HUD, áudio, main.ts
  controle/   telas do celular, sensores, gestos, calibração, main.ts
  rede/       transporte PeerJS, transporte BroadcastChannel, protocolo.ts, relogio.ts
  jogo/       regras.ts (máquina de estados da disputa)
              chute.ts (resolução do chute e da defesa)
              ia.ts (CPU)
              config.ts (todos os números ajustáveis)
tests/
  unidade/    Vitest
  e2e/        Playwright
```

- `jogo/` não importa nada de three.js nem do DOM: é lógica pura, testável, com gerador aleatório com semente.
- Máquina de estados da partida: `LOBBY → MENU → PREPARANDO → MIRA → CONTATO → CORRIDA → BOLA_NO_AR → RESULTADO → (REPLAY) → próxima cobrança … → FIM`.
- Exponha `window.__marca` com o estado atual e comandos de teste: forçar resultado, pular etapas, fixar a semente.

---

## 13. Números iniciais (em `config.ts`, para ajustar jogando)

| Parâmetro | Valor inicial |
|---|---|
| Distância da marca até o gol | 11 m |
| Tamanho do gol | 7,32 m × 2,44 m |
| Velocidade da bola | 70 a 115 km/h, conforme a força |
| Força ideal | 0,55 a 0,85 |
| Risco de isolar | começa com força 0,9 |
| Duração da corrida do batedor | 1,4 s |
| Janela do balanço | ±0,3 s em torno do momento ideal |
| Desvio da mira | 0,1 m (tempo perfeito) a 1,2 m (tempo ruim) |
| Alcance do mergulho | 1,6 m na lateral, 0,9 m no meio |
| Janela ideal do goleiro | de 0,6 s antes do contato até o contato |
| Tolerância de atraso do goleiro | até 0,12 s depois do contato, com 60% do alcance |
| Limiar do balanço | 40% do pico da calibração |
| Leitura do goleiro CPU | 20% / 35% / 50% (fácil / médio / difícil) |
| Avanço automático após o resultado | 4 s |

---

## 14. Testes (obrigatórios antes de publicar)

- **Unidade (Vitest)**:
  - encerramento antecipado e morte súbita;
  - resolução do chute: alvo no ângulo, tempo perfeito e força 0,7 contra um goleiro que pulou para o lado errado = gol; o mesmo alvo com força 0,4 contra um goleiro que pulou para o lado certo no tempo ideal = defesa; força 1,1 batendo embaixo da bola = isolou;
  - goleiro adiantado que defende gera repetição, no máximo uma vez;
  - sincronização de relógio com latências simuladas.
- **Ponta a ponta (Playwright, Chromium)**:
  - com `?rede=local`, abra a tela (1280×720) e o controle (viewport de celular, 390×844) em contextos separados;
  - simule toques e balanços pelo `window.__marca`;
  - jogue uma disputa solo inteira até o fim e uma disputa versus com dois controles;
  - confira que o alvo do batedor nunca aparece na tela do PC no versus;
  - tire capturas de tela de cada etapa e revise as imagens antes de seguir.
- **Desconexão**: feche o controle no meio da partida, confira a pausa, reabra e confira que ele volta na mesma vaga.
- **Desempenho**: rode a cena com a CPU 4× mais lenta e confira que o jogo continua jogável.
- **Checklist manual** no README, para eu fazer: testar no Android com Chrome, no Samsung Internet e no iPhone com Safari.

---

## 15. Publicação

- Crie o repositório público `gabrielseibel/marca-da-cal` com `gh repo create`. Se não tiver permissão, me peça para criar e continue quando eu avisar.
- Configure `base: '/marca-da-cal/'` no Vite, garantindo que as duas páginas e o link do QR code usem o caminho certo.
- Crie um workflow do GitHub Actions com `actions/deploy-pages`. Se não conseguir ativar o Pages pelo `gh api`, me diga o passo manual (Settings → Pages → Source: GitHub Actions).
- Depois de publicar, abra o site publicado, crie uma sala e conecte um controle em outra aba **sem** `?rede=local`, usando o PeerJS de verdade, para confirmar que a conexão real funciona.
- README em português: o que é o jogo, como jogar em 3 passos, requisitos (HTTPS; mesma rede Wi-Fi recomendada), controles alternativos e créditos.

---

## 16. Ordem de trabalho

1. Estrutura do projeto, `CLAUDE.md`, as duas páginas, a rede com os dois transportes, o lobby com QR e o controle conectando e reconectando. **Pronto quando** duas abas conversam com `?rede=local` e a latência aparece.
2. Lógica pura (`jogo/`) com os testes de unidade passando.
3. Cena 3D, personagens, animações, câmeras, trajetória da bola e HUD.
4. Controle do celular: telas, sensores, calibração e os controles alternativos por toque e por teclado.
5. Modo solo contra a CPU completo, com som e narração.
6. Versus local com dois celulares; depois o modo Treino.
7. Polimento: replay em câmera lenta, rede estufando, torcida, transições e ajuste fino dos números jogando de verdade.
8. Testes de ponta a ponta, publicação e verificação no site publicado.

Faça commits pequenos, em português, ao fim de cada fase.

---

## 17. Fora do escopo

- Contas, ranking online, servidor próprio, anúncios e compras.
- Times, jogadores, escudos, uniformes ou competições reais; nomes ou arte do "Sports in Motion".
- Versus online entre duas casas (fica para a fase 2).

---

## 18. Ao terminar, me entregue

- O link do jogo publicado e o link do repositório.
- Como jogar, em 3 passos.
- Os 5 números do `config.ts` que mais mudam a dificuldade e como ajustá-los.
- O que ficou pendente ou ainda precisa de teste num celular de verdade.
