// Professor FretFlow: base de conhecimento musical determinística.
// NÃO é IA generativa — são regras musicais verificadas, adaptadas ao perfil real.
// Cada tópico devolve passos, erros comuns, exercício e ligações à biblioteca.

export const TEACHER_TOPICS = [
  {
    id: 'barre-chords',
    title: 'Pestana (barre chords)',
    category: 'Acordes',
    keywords: ['pestana', 'barre', 'barra', 'acorde com pestana', 'fá', 'f maior'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'A pestana é o que te liberta do primeiro ao décimo segundo traste com a mesma forma de mão.',
    steps: [
      'Coloca o polegar atrás do braço, aproximadamente a meio, e não em cima.',
      'Apoia o dedo 1 ligeiramente de lado (a zona óssea exterior), não na ponta.',
      'Faz pressão suficiente para ouvir todas as cordas soltas a soar — verifica corda a corda.',
      'Junta os dedos 2, 3 e 4 perto do dedo 1 e roda o pulso para a frente.',
      'Toca acordes de pestana na 5ª casa primeiro (menor tensão) e desce até à 1ª.',
    ],
    mistakes: [
      'Pressionar com o dedo 1 demasiado plano e abafar as cordas B e E agudas.',
      'Colocar o polegar demasiado alto, virando o pulso e limitando a força dos dedos.',
      'Apertar com força excessiva: se doer, a posição está errada, não falta força.',
    ],
    drill: 'Pestana na 5ª casa (forma de Lá maior): toca cada corda individualmente 8 vezes, depois muda para a 4ª, 3ª e 1ª casa mantendo o som limpo.',
    relatedChords: ['F', 'Fm', 'A#', 'Bm'],
    levelAdaptation: {
      beginner: 'Começa com a pestana de duas cordas (mini-barra) na 5ª casa antes da pestana completa.',
      elementary: 'Alterna 4 tempos de pestana e 4 tempos de acorde aberto para descansar a mão.',
      intermediate: 'Pratica mudanças de pestana em tempo real com metrónomo a 70 BPM, uma mudança por compasso.',
      advanced: 'Trabalha pestanas de 3 notas (rootless) para acordes de jazz e drop-2.',
    },
  },
  {
    id: 'chord-changes',
    title: 'Mudanças de acorde rápidas',
    category: 'Acordes',
    keywords: ['mudança', 'troca de acordes', 'transição', 'rapidez', 'mudar de acorde'],
    levels: ['beginner', 'elementary', 'intermediate'],
    why: 'Na maioria das músicas perdes o tempo na mudança, não no acorde.',
    steps: [
      'Toca apenas os acordes, sem ritmo, durante 1 minuto: C → G → Am → F.',
      'Identifica o dedo “âncora” que não precisa de se mover entre dois acordes.',
      'Move o acorde no último tempo do compasso (antecipação) em vez de no primeiro.',
      'Usa metrónomo a 60 BPM e faz uma mudança por compasso; sobe 4 BPM só quando estiver limpo.',
    ],
    mistakes: [
      'Levantar todos os dedos ao mesmo tempo em vez de os preparar em bloco.',
      'Acelerar a mão direita enquanto a esquerda ainda está a mudar.',
    ],
    drill: 'Ciclo C–G–Am–F com um acorde por compasso, 8 compassos por ciclo, 5 ciclos. Sobe 4 BPM só quando não houver ruído de cordas abafadas.',
    relatedChords: ['C', 'G', 'Am', 'F'],
    levelAdaptation: {
      beginner: 'Faz só dois acordes (Em → Am) e conta 4 tempos em cada um.',
      elementary: 'Usa o ciclo completo a 60 BPM com metrónomo e palmas nos tempos 1 e 3.',
      intermediate: 'Mesma sequência com ritmo de semicolcheias e acentos no tempo 1.',
      advanced: 'Aplica a progressão com inversões e baixo em movimento.',
    },
  },
  {
    id: 'strumming',
    title: 'Ritmo e rasgueado (strumming)',
    category: 'Ritmo',
    keywords: ['ritmo', 'rasgueado', 'strumming', 'batida', 'levada'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'O ritmo é o que faz o público mover-se; a harmonia só dá o contexto.',
    steps: [
      'Conta em voz alta: 1 e 2 e 3 e 4 e.',
      'Faz o movimento contínuo da mão direita para baixo e para cima, mesmo sem tocar.',
      'Adiciona o padrão D–D–U–U–D–U (baixo, baixo, cima, cima, baixo, cima).',
      'Silencia as cordas com a palma e treina o padrão só com percussão.',
      'Aplica a um acorde só (Em) e depois a uma progressão de dois acordes.',
    ],
    mistakes: [
      'Parar a mão nos tempos em que não se toca (o movimento deve ser contínuo).',
      'Tocar todas as cordas em todos os golpes: os graves dão o peso, os agudos o brilho.',
    ],
    drill: 'Padrão D–D–U–U–D–U em Em a 70 BPM, 4 compassos; depois alterna Em → Am a cada 2 compassos.',
    relatedChords: ['Em', 'Am', 'G', 'C'],
    levelAdaptation: {
      beginner: 'Só quatro golpes para baixo por compasso, com metrónomo a 60 BPM.',
      elementary: 'Adiciona os “e” com golpes para cima apenas nos tempos 2 e 4.',
      intermediate: 'Trabalha acentuação: golpe forte no tempo 1 e mais leve no 3.',
      advanced: 'Explora 16 avos com palm mute e ghost notes.',
    },
  },
  {
    id: 'fingerpicking',
    title: 'Dedilhado (fingerpicking)',
    category: 'Técnica',
    keywords: ['dedilhado', 'fingerstyle', 'dedos', 'polegar', 'arpejo'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'Permite tocar melodia e acompanhamento ao mesmo tempo, sozinho.',
    steps: [
      'Polegar (p) nos graves: corda 6, 5 e 4. Indicador (i), médio (m) e anular (a) nas cordas 3, 2 e 1.',
      'Padrão base: p–i–m–a–m–i (6 notas) sobre um acorde de Em.',
      'Mantém o polegar constante e a melodia nos dedos; toca devagar e sem tensão.',
      'Introduz variação de baixo (alterna corda 6 e 4) mantendo a melodia.',
    ],
    mistakes: [
      'Puxar as cordas em vez de as ferir de lado.',
      'Deixar o polegar tocar as mesmas cordas da melodia.',
    ],
    drill: 'Em → Am com padrão p–i–m–a–m–i a 60 BPM; 4 compassos cada, 6 repetições.',
    relatedChords: ['Em', 'Am', 'C', 'G'],
    levelAdaptation: {
      beginner: 'Só p–i–m em cordas 5, 3 e 2, meio compasso de cada vez.',
      elementary: 'Padrão de 6 notas com metrónomo a 60 BPM.',
      intermediate: 'Padrão de 8 notas (Travis picking) com baixo alternado.',
      advanced: 'Melodia independente com harmónicos e percussão no corpo.',
    },
  },
  {
    id: 'bending',
    title: 'Bendings e vibrato',
    category: 'Técnica',
    keywords: ['bending', 'bend', 'vibrato', 'expressão', 'afinação'],
    levels: ['elementary', 'intermediate', 'advanced'],
    why: 'São a “voz” da guitarra: transformam notas certas em frases com emoção.',
    steps: [
      'Toca a nota alvo (ex.: Sol na 3ª corda, 12ª casa) e depois a nota de partida (Ré na 10ª) para ouvir o intervalo.',
      'Empurra a corda com os dedos 1, 2 e 3 juntos, rodando o pulso.',
      'Verifica a afinação com o afinador do FretFlow enquanto manténs o bend.',
      'Vibrato: movimento regular do pulso, sem mudar a altura da nota mais de ±1 semitom.',
    ],
    mistakes: [
      'Empurrar só com o dedo indicador (pouca força e afinação instável).',
      'Vibrato irregular, demasiado largo ou demasiado rápido.',
    ],
    drill: 'Bend de meio tom na 3ª corda (casas 7→9) e de tom inteiro (7→10) com afinador; 10 repetições cada.',
    relatedChords: [],
    levelAdaptation: {
      beginner: 'Trabalha apenas mezzo-bend de meio tom com a mão relaxada.',
      elementary: 'Bend de tom inteiro verificado com o afinador.',
      intermediate: 'Bend + vibrato no final da nota, a 70 BPM.',
      advanced: 'Pre-bends, unison bends e vibrato de vários dedos.',
    },
  },
  {
    id: 'scales-improv',
    title: 'Escalas e improvisação',
    category: 'Escalas',
    keywords: ['escala', 'improvisar', 'solo', 'pentatónica', 'modos'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'Improvisar é escolher notas de uma escala que caem bem sobre os acordes.',
    steps: [
      'Aprende a caixa 1 da pentatónica menor (5ª casa em Lá menor).',
      'Toca a escala devagar, uma nota por tempo, com metrónomo.',
      'Sobre um acorde de Am, usa só 3 notas (Lá, Dó, Ré) e cria frases de 4 tempos.',
      'Adiciona a “blue note” (Ré#) e escuta a tensão.',
      'Sobe ao vivo a base do laboratório de improvisação e grava sessões de 2 minutos.',
    ],
    mistakes: [
      'Correr a escala de cima para baixo em vez de criar frases.',
      'Ignorar os acordes: a escala deve responder à harmonia.',
    ],
    drill: 'Base Am–Dm–Em a 80 BPM: 12 compassos usando apenas 3 notas, com pausas de 1 compasso.',
    relatedChords: ['Am', 'Dm', 'Em'],
    levelAdaptation: {
      beginner: 'Só caixa 1, notas Lá–Dó–Ré, uma nota por tempo.',
      elementary: 'Frase de 4 tempos + 4 tempos de silêncio.',
      intermediate: 'Usa a escala maior relativa e alvos de notas do acorde.',
      advanced: 'Modos, substituições e cromatismos conscientes.',
    },
  },
  {
    id: 'metronome-practice',
    title: 'Como praticar com metrónomo',
    category: 'Método',
    keywords: ['metrónomo', 'prática', 'tempo', 'lento', 'estudo'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'Praticar devagar e certo é mais rápido do que praticar depressa e errado.',
    steps: [
      'Escolhe um objetivo pequeno (2 compassos, não a música toda).',
      'Define um BPM em que consigas tocar sem erros 3 vezes seguidas.',
      'Sobe 4 BPM apenas depois de 3 repetições perfeitas.',
      'Alterna 8 minutos neste objetivo com 2 minutos de um objetivo diferente.',
      'Regista a sessão no FretFlow com duração e foco.',
    ],
    mistakes: [
      'Começar sempre acima do tempo que controlas.',
      'Praticar 1 hora sem pausas: a concentração cai rapidamente.',
    ],
    drill: 'Bloco de 8 minutos com metrónomo em loop, +4 BPM em cada bloco limpo.',
    relatedChords: [],
    levelAdaptation: {
      beginner: 'Blocos de 5 minutos, uma mudança de acorde por compasso.',
      elementary: 'Blocos de 8 minutos com objetivo escrito.',
      intermediate: 'Blocos de 10 minutos com gravação para revisão.',
      advanced: 'Prática deliberada com gravação e análise de falhas.',
    },
  },
  {
    id: 'harmony-basics',
    title: 'Campo harmónico e progressões',
    category: 'Teoria',
    keywords: ['campo harmónico', 'progressão', 'teoria', 'tonalidade', 'graus'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'Saber os graus permite prever acordes e improvisar sobre qualquer música.',
    steps: [
      'Toda a escala maior gera: I maj7, ii m7, iii m7, IV maj7, V7, vi m7, vii m7(b5).',
      'Em Dó maior, isso é: Cmaj7, Dm7, Em7, Fmaj7, G7, Am7, Bm7(b5).',
      'As progressões mais comuns: I–V–vi–IV (pop), ii–V–I (jazz), I–IV–V (rock).',
      'Pratica os acordes na biblioteca de acordes do FretFlow e ouve a função de cada um.',
    ],
    mistakes: [
      'Memorizar nomes de acordes sem entender os graus.',
      'Confundir a tonalidade da música com o primeiro acorde.',
    ],
    drill: 'Toca o campo harmónico de Dó maior em sequência com metrónomo a 60 BPM, um acorde por compasso.',
    relatedChords: ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7'],
    levelAdaptation: {
      beginner: 'Fica com I, IV e V (C, F, G) e canta a tónica.',
      elementary: 'Campo harmónico completo com tríades.',
      intermediate: 'Sétimas e ii–V–I em todas as tonalidades.',
      advanced: 'Substituições tritonais e empréstimos modais.',
    },
  },
  {
    id: 'posture',
    title: 'Postura, mão esquerda e mão direita',
    category: 'Fundamentos',
    keywords: ['postura', 'dor', 'mão', 'pulso', 'tensão', 'ergonomia'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'Sem tensão desnecessária, tocas mais tempo e com melhor som. Dor persistente pede avaliação profissional.',
    steps: [
      'Senta-te com as costas apoiadas, guitarra junto ao corpo, braço do instrumento ligeiramente elevado.',
      'O polegar da mão esquerda fica atrás do braço, não o agarra.',
      'Os dedos chegam às cordas com as pontas e as unhas curtas.',
      'A mão direita relaxada, com o pulso quase recto.',
      'Faz pausas de 5 minutos a cada 25 minutos de prática.',
    ],
    mistakes: [
      'Pulso dobrado durante muito tempo.',
      'Apertar com força máxima; a guitarra não precisa de ser esmagada.',
    ],
    drill: 'Antes de tocar, 2 minutos de alongamentos suaves dos dedos e pulsos.',
    relatedChords: [],
    levelAdaptation: {
      beginner: 'Verifica a postura por um espelho ou foto e ajusta antes de cada sessão.',
      elementary: 'Faz 1 minuto de relaxamento entre blocos de exercícios.',
      intermediate: 'Introduz pausas cronometradas e alongamentos.',
      advanced: 'Monitoriza tensão em passagens rápidas e em palhetada contínua.',
    },
  },
  {
    id: 'power-chords-rock',
    title: 'Power chords e palhetada alternada',
    category: 'Técnica',
    keywords: ['power chord', 'palhetada', 'alternate picking', 'rock', 'distorção'],
    levels: ['elementary', 'intermediate', 'advanced'],
    why: 'É a base rítmica do rock: duas notas, muito impacto.',
    steps: [
      'Forma 5ª: fundamental + 5ª (ex.: Lá na 6ª corda, 5ª casa, + corda 5 na 7ª casa).',
      'Abafa as cordas que não tocas com a palma da mão direita junto à ponte.',
      'Palhetada alternada: baixo-cima-baixo-cima em semicolcheias.',
      'Trabalha mudanças de corda mantendo o movimento da palheta.',
    ],
    mistakes: [
      'Palheta que fica “presa” na corda por excesso de profundidade.',
      'Falta de abafamento das cordas adjacentes.',
    ],
    drill: 'Riff cromático de power chords nas casas 5–7–9 com palhetada alternada a 80 BPM em semicolcheias.',
    relatedChords: ['A5', 'D5', 'E5'],
    levelAdaptation: {
      beginner: 'Um power chord e uma palhetada para baixo por tempo.',
      elementary: 'Palhetada alternada em colcheias a 70 BPM.',
      intermediate: 'Semicolcheias com acentos e palm mute.',
      advanced: 'Tremolo picking e saltos de corda.',
    },
  },
  {
    id: 'ear-training',
    title: 'Treino de ouvido',
    category: 'Método',
    keywords: ['ouvido', 'treino auditivo', 'afinação', 'intervalos', 'cantar'],
    levels: ['beginner', 'elementary', 'intermediate', 'advanced'],
    why: 'O ouvido decide o que a mão vai tocar. Treinado, aprendes músicas muito mais depressa.',
    steps: [
      'Ouve uma nota e canta-a; confirma com o afinador do FretFlow.',
      'Canta a tónica de uma progressão e confirma com a fundamental do acorde.',
      'Identifica se um acorde é maior ou menor (3ª maior = brilhante, 3ª menor = escura).',
      'Transcreve pequenas frases melódicas de 3–4 notas que conheças.',
    ],
    mistakes: ['Tentar transcrever frases longas antes de dominar 3 notas.', 'Ignorar o canto como ferramenta de afinação.'],
    drill: '5 minutos por dia: ouvir-acertar-cantar 5 notas aleatórias com o afinador.',
    relatedChords: [],
    levelAdaptation: {
      beginner: 'Notas soltas com o afinador como referência.',
      elementary: 'Maior vs menor em acordes abertos.',
      intermediate: 'Intervalos de 3ª, 5ª e 7ª dentro de progressões.',
      advanced: 'Transcrição de solos curtos e progressões completas de ouvido.',
    },
  },
]

export function matchTopics(query, limit = 6) {
  const norm = String(query || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (!norm.trim()) return []
  return TEACHER_TOPICS
    .map((topic) => {
      const haystack = [topic.title, topic.category, ...topic.keywords].join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      let score = 0
      for (const word of norm.split(/\s+/).filter((w) => w.length > 2)) {
        if (haystack.includes(word)) score += 1
      }
      if (haystack.includes(norm)) score += 3
      return { topic, score }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.topic)
}
