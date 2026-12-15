# Marca da Cal — convenções do projeto

Disputa de pênaltis em 3D no navegador: a tela do PC/TV mostra o jogo (three.js) e o celular vira o controle (PeerJS/WebRTC, sem servidor próprio). A especificação completa está em `docs/ESPECIFICACAO.md` — volte a ela em caso de dúvida.

## Idioma

Tudo em português do Brasil: interface, textos, nomes de variáveis e funções, comentários e mensagens de commit.

## Comandos

```bash
npm run dev          # Vite em http://localhost:5190/marca-da-cal/
npm run dev:celular  # Vite com HTTPS e --host (sensores do celular exigem HTTPS)
npm test             # Vitest (tests/unidade)
npm run check        # tsc + Vitest
npm run test:e2e     # Playwright (tests/e2e), sobe o Vite sozinho
npm run build        # tsc + build das duas páginas em dist/
node scripts/capturas.mjs <pasta>        # capturas da tela em cada fase (modo teclado)
node scripts/capturas-extra.mjs <pasta>  # treino, trave e replay
node scripts/medir-fps.mjs               # fps com GPU real (Chrome instalado), normal e CPU 4x lenta
node scripts/capturas.mjs <pasta> --gpu  # mesmas capturas com a placa de vídeo (bem mais fiel)
node scripts/olhar-estadio.mjs <pasta>   # estádio de vários ângulos, com e sem torcida
node scripts/capturas-controle.mjs <pasta> # telas do celular com sensor simulado (mira por apontar, goleiro)
node scripts/retratos.mjs <pasta>        # batedor e goleiro de perto + gol inteiro (altura x trave)
node scripts/sequencia-corrida.mjs <pasta> # quadros da corrida até o chute
npm run arte          # Blender (sem interface) gera a arte em arte/saida e otimiza para public/modelos
```

## Arte (Blender → navegador)

- `npm run arte` roda `arte/gerar_tudo.mjs`: `estadio_v2.py` (estádio CC0 adaptado + bake), `atleta.py` (corpo no esqueleto do Mixamo + 14 animações dos .fbx), `bola_v2.py`, `gerar.py torcedor` e depois `otimizar.mjs`. Os arquivos de terceiros ficam fora do git (`arte/terceiros`, .fbx em Downloads ou `MARCA_FBX`).
- Armadilhas do estádio de terceiros: aplicar os modificadores (espelho!) antes de apagar os vazios; tirar Subdivision/Bevel (multiplicam triângulos); exportar sem normais (luz assada); cadeiras em objeto separado (UV 0 = textura, UV 1 = luz; o estádio só tem UV 0 = luz).
- Atleta: o corpo é o personagem dos .fbx do Mixamo fundido numa pele só (remesh + pesos transferidos), com rosto esculpido por código, quadril afinado e o uniforme pintado por regiões com cortes retos (bainhas) e um pouco de volume; cabelo curto pintado no crânio, `cabelo_volume` é uma casca. Prévia: `arte/previa_rosto.py`. O nome do corpo vem no grupo pai da malha (uma malha por material); animação amostrada por tempo (`Atleta.amostrar`); mergulho espelhado com `raiz.scale.x = -ESC_GOLEIRO` (goleiro 5% maior).
- Corrida do batedor: **não** usar o "Strike Foward Jog" (tem um chute embutido nos quadros 13–25 — era o "chute no ar"). A corrida repete o ciclo de dois passos do começo da cobrança (quadro 1 ≈ 15), recuado a cada volta (`ciclo_k`), e emenda no chute. Espera: clipe de pose procedural (`Atleta.criarClipePose`). `node scripts/pes-batedor.mjs` confere a altura do pé na corrida.
- `arte/gerar.py` (versão anterior, procedural) segue servindo o torcedor e as funções de bake. Coordenadas do jogo convertidas com `T(x, y, z)` (Blender é z para cima).
- Estádio: um objeto só; a UV 2 (`luz`) é feita à mão (arquibancada desenrolada em faixas; cadeiras usam a luz do degrau). Bake DIFFUSE (direto + indireto, sem cor) → `estadio_luz`; sombra do chão inteiro → `campo_sombra`. No three.js os materiais viram `MeshBasicMaterial` com `lightMap` (canal 1).
- O otimizador precisa de `--prune-attributes false`, senão apaga a UV do lightmap (nenhum material do glTF a referencia).
- Poses procedurais (comemoração, espera) convertem para o referencial de repouso de cada osso (q = local · W⁻¹ · R · W).
- Lugares da torcida saem em `lugares.bin` (Int16), já com a sombra da cobertura por lugar.
- O teste de desempenho roda no projeto Playwright `gpu` (Chrome instalado + placa de vídeo); WebGL por software não mede fps de verdade. Os outros e2e usam `?qualidade=0`.

Para testar tela e controle no mesmo navegador sem PeerJS: `?rede=local` nas duas abas (BroadcastChannel). `?debug=1` mostra fps/latências na tela e o gráfico do sensor no controle.

## Arquitetura

- `src/jogo/` — lógica pura, **sem three.js e sem DOM**, testável, aleatório com semente. `config.ts` concentra todos os números ajustáveis. `partida.ts` é a máquina de estados (`PREPARANDO → MIRA → CONTATO → CORRIDA → BOLA_NO_AR → RESULTADO → (REPLAY) → … → FIM`), recebe o tempo do relógio do jogo e devolve eventos.
- `src/rede/` — `protocolo.ts` (mensagens tipadas, com versão), `transporte.ts` (PeerJS e BroadcastChannel), `relogio.ts` (sincronização estilo NTP).
- `src/tela/` — página do PC. `main.ts` é o diretor: dono da `Partida`, converte instantes do celular para o relógio do jogo, decide a tela de cada celular. `lance.ts` anima o lance como função do tempo (o mesmo código desenha o replay).
- `src/controle/` — página do celular. **Não pode importar three.js** nem nada de `src/tela/`. Só envia entradas; o que mostrar vem da tela. `movimento.ts` (puro): detector de mergulho do goleiro e apontador (mira na TV). O jogador deve poder jogar olhando a TV.

## Regras que não podem quebrar

- O PC é a autoridade. O celular nunca decide resultado.
- No versus, o alvo do batedor nunca aparece na tela do PC (o e2e confere `alvoApareceuNoVersus`).
- Instantes do celular chegam no relógio do celular; converta com `vaga.relogio.paraLocal()` antes de avaliar o tempo.
- `window.__marca` existe nas duas páginas para testes (forçar resultado, fixar semente, simular entradas). Mantenha-o funcionando.
- Nada de clubes, seleções, competições ou jogadores reais; nada do "Sports in Motion". Marcas reais só como **paródia** nas placas (nome trocado, sem logotipo), a pedido do dono do projeto.
- Commits pequenos, em português.
