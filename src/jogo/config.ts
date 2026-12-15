// Todos os números ajustáveis do jogo. Unidades: metros, segundos (ms quando indicado), km/h.
// Mexa aqui para equilibrar a dificuldade — nada de número mágico espalhado pelo código.

export const CONFIG = {
  campo: {
    distanciaMarca: 11, // m, da marca do pênalti até a linha do gol
    larguraGol: 7.32,
    alturaGol: 2.44,
    raioBola: 0.11,
    raioTrave: 0.06,
    profundidadeRede: 2.0,
  },

  chute: {
    velMinKmh: 70,
    velMaxKmh: 115,
    forcaParaVelMin: 0.2, // força em que a bola sai a 70 km/h
    forcaParaVelMax: 1.0, // força em que a bola sai a 115 km/h
    forcaIdealMin: 0.55,
    forcaIdealMax: 0.85,
    forcaRiscoIsolar: 0.9, // a partir daqui a bola começa a subir demais
    isolarAlturaExtra: 1.6, // m extras de subida com força máxima (1,2), batendo no centro
    isolarBonusEmbaixo: 2.4, // m extras se bater embaixo da bola com força máxima
    duracaoCorridaMs: 1400,
    fatorCorridaMorteSubita: 0.85, // anel mais rápido na morte súbita
    janelaBalancoMs: 300, // ±, o pé acompanha o balanço dentro desta janela
    mascadoAposMs: 400, // sem balanço até aqui depois do ideal = chute mascado
    forcaMascado: 0.22,
    desvioMinM: 0.1, // desvio da mira com tempo perfeito
    desvioMaxM: 1.2, // desvio com tempo ruim (no limite da janela)
    desvioPorForcaExcessiva: 1.4, // m de desvio extra por unidade de força acima da ideal
    desvioPorForcaFraca: 0.5, // força abaixo da ideal também perde um pouco de precisão
    curvaDeslocamentoM: 0.45, // quanto a curva tira a bola do alvo (lado oposto ao toque)
    curvaReduzAlcance: 0.1, // curva engana o goleiro: −10% de alcance com efeito máximo
    rasteiraAbaixaM: 0.55,
    embaixoSobeM: 0.45,
    cavadinhaForcaMax: 0.45, // embaixo da bola com força até aqui vira cavadinha
    cavadinhaVelKmh: 40,
    retoBonusVel: 0.05, // batida no centro: +5% de velocidade e menos desvio
    retoReduzDesvio: 0.25,
  },

  goleiro: {
    alcanceLateralM: 1.6,
    alcanceMeioM: 0.9,
    // Centro de cada zona de defesa (x em metros a partir do centro do gol, y altura).
    // x positivo = lado direito do gol visto pelo batedor.
    centroBaixoLateral: { x: 2.0, y: 0.45 },
    centroAltoLateral: { x: 2.0, y: 1.7 },
    centroMeio: { x: 0, y: 0.95 },
    centroMeioAlto: { x: 0, y: 1.75 },
    janelaIdealAntesMs: 600, // pode pular até 0,6 s antes do contato com alcance total
    toleranciaAtrasoMs: 120, // até 0,12 s depois do contato…
    alcanceAtrasado: 0.6, // …com 60% do alcance
    // Bola forte reduz o alcance efetivo: fator de 1,25 (70 km/h) a 0,65 (115 km/h).
    fatorAlcanceVelMin: 1.25,
    fatorAlcanceVelMax: 0.65,
    margemAgarrar: 0.55, // fração do alcance em que ele agarra (bola até 95 km/h)
    velMaxAgarrarKmh: 95,
    margemEspalmar: 1.0, // até aqui espalma pra fora
    margemTocouEntrou: 1.12, // até aqui encosta, mas a bola entra
    esperaDecisaoMs: 150, // folga de rede para o mergulho atrasado chegar
    caiuAntesMs: 900, // pulou mais de 0,9 s antes do contato: já está caído quando a bola chega…
    alcanceCaiuAntes: 0.45, // …e só alcança 45%
  },

  paradinha: {
    maxMs: 1200, // segurar mais que isso solta sozinho
    ateAntesDoIdealMs: 350, // só dá para parar antes do último passo
    // Chance do goleiro CPU cair na paradinha (pular no tempo original)
    enganaGoleiro: { facil: 0.65, medio: 0.45, dificil: 0.25 },
    // Batedor CPU que faz paradinha (contra goleiro humano)
    chanceCpu: { facil: 0.05, medio: 0.12, dificil: 0.22 },
  },

  efeito: {
    grausCurvaMax: 35, // giro do pulso (graus) durante o balanço para a curva máxima
    zonaMortaCurva: 0.25,
    subidaMax: 12, // m/s² de componente vertical do balanço para "por baixo da bola" máximo
    zonaMortaAltura: 0.3,
  },

  cpu: {
    leitura: { facil: 0.2, medio: 0.35, dificil: 0.5 },
    // Peso de cada zona quando o goleiro CPU chuta no escuro (cantos baixos mais comuns).
    pesosZona: { 'baixo-esq': 3, 'baixo-dir': 3, 'alto-esq': 1.2, 'alto-dir': 1.2, meio: 1, 'meio-alto': 0.6 },
    // Antecedência do mergulho do goleiro CPU em relação ao momento ideal (ms).
    antecedenciaMergulhoMs: { min: 80, max: 320 },
    // Batedor CPU
    chanceErroBatedor: { facil: 0.1, medio: 0.06, dificil: 0.03 },
    desvioTempoBatedorMs: { facil: 170, medio: 110, dificil: 60 },
    trocaCantoGoleiroAdiantado: { facil: 0.25, medio: 0.5, dificil: 0.8 },
    reacaoTrocaCantoMs: 250, // o batedor CPU precisa ver o goleiro sair com essa antecedência
  },

  partida: {
    cobrancasRegulamentares: 5,
    preparandoMs: 1300,
    pensarCpuMs: 900,
    autoAvancoMs: 4000,
    replayDepoisMs: 1400,
    replayDuracaoMs: 3400,
    velReplay: 0.35,
    maxRepeticoesPorCobranca: 1,
    chutesTreino: 10,
  },

  treino: {
    alvos: [
      { x: -3.0, y: 1.95, raio: 0.55, pontos: 3 },
      { x: 3.0, y: 1.95, raio: 0.55, pontos: 3 },
      { x: -3.0, y: 0.45, raio: 0.55, pontos: 2 },
      { x: 3.0, y: 0.45, raio: 0.55, pontos: 2 },
    ],
    pontosGol: 1,
  },

  sensor: {
    limiarFracao: 0.4, // 40% do pico da calibração
    janelaPicoMs: 250,
    refratarioMs: 700,
    picoPadrao: 38, // intensidade típica sem calibração
    forcaDoBalancoCalibrado: 0.75, // um balanço igual ao da calibração vale força 0,75
    pesoRotacao: 1 / 45, // graus/s → unidades de intensidade
    forcaMax: 1.2,
    // Goleiro por movimento: jogar o celular para o lado
    limiarMergulho: 7, // m/s² de aceleração no plano da tela para começar a contar como mergulho
    janelaDirecaoMs: 90, // média do empurrão inicial que define a direção
    pesoGiroMergulho: 1 / 35, // girar o celular como volante também indica o lado (graus/s → m/s²)
    armarMergulhoMs: 150, // ignora movimento logo que a tela do goleiro aparece
    // Mira por apontar (cursor na TV): graus de giro para atravessar o gol inteiro
    grausMiraX: 34,
    grausMiraY: 20,
    grausContato: 26,
  },

  rede: {
    pingMs: 2000,
    quedaMs: 6000,
    timeoutConexaoMs: 10000,
    miraHz: 30,
    rajadaInicialPings: 6,
  },
} as const;

export type Config = typeof CONFIG;

/** km/h → m/s */
export const kmh = (v: number) => v / 3.6;
