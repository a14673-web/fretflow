// Conteúdo de teoria musical — rigoroso, em português de Portugal, com exemplos na guitarra.
// Este conteúdo é estático (faz parte da aplicação), não são dados do utilizador.

export interface Lesson {
  id: string
  title: string
  level: 'iniciante' | 'básico' | 'intermédio' | 'avançado'
  summary: string
  sections: { heading: string; body: string[] }[]
  guitar: string[]
  practice: string
}

export const LESSONS: Lesson[] = [
  {
    id: 'notes',
    title: 'Notas, tons e semitons',
    level: 'iniciante',
    summary: 'As 12 notas da música ocidental e a distância mínima entre elas.',
    sections: [
      {
        heading: 'As 12 notas',
        body: [
          'A música ocidental usa 12 alturas por oitava: Dó, Dó#/Ré♭, Ré, Ré#/Mi♭, Mi, Fá, Fá#/Sol♭, Sol, Sol#/Lá♭, Lá, Lá#/Si♭, Si.',
          'Dó# e Ré♭ são a mesma tecla, mas escrevem-se de forma diferente conforme o contexto (enarmonia).',
          'A oitava é a distância entre uma nota e a mesma nota mais aguda: 12 semitons.',
        ],
      },
      {
        heading: 'Tom e semitom',
        body: [
          'Semitom = 1 casa no braço da guitarra. Tom = 2 casas.',
          'A escala maior segue sempre o padrão: tom, tom, semitom, tom, tom, tom, semitom.',
          'Em Dó maior: Dó→Ré (tom), Ré→Mi (tom), Mi→Fá (semitom), Fá→Sol (tom), Sol→Lá (tom), Lá→Si (tom), Si→Dó (semitom).',
        ],
      },
    ],
    guitar: [
      'Na corda Mi grave (6ª), casa 1 = Fá, casa 3 = Sol, casa 5 = Lá: confirma com o afinador.',
      'A 12ª casa repete a corda solta uma oitava acima — em todas as cordas.',
    ],
    practice: 'Toca a escala de Dó maior numa corda só, a partir da casa 8 da 6ª corda (Dó), e canta cada nota.',
  },
  {
    id: 'intervals',
    title: 'Intervalos',
    level: 'básico',
    summary: 'A distância entre duas notas: a base de acordes, escalas e melodias.',
    sections: [
      {
        heading: 'Como se contam',
        body: [
          'Conta-se o número de letras incluindo as duas extremidades: Dó→Mi é uma 3ª (Dó, Ré, Mi).',
          'A qualidade vem dos semitons: 3ª maior = 4 semitons; 3ª menor = 3 semitons.',
          'Intervalos de 1, 4, 5 e 8 podem ser perfeitos, aumentados ou diminutos; 2, 3, 6 e 7 são maiores ou menores.',
        ],
      },
      {
        heading: 'Intervalos que tens de ouvir',
        body: [
          '5ª perfeita (7 semitons): som "oco" e estável — power chords.',
          '3ª maior (4): som alegre; 3ª menor (3): som melancólico.',
          '7ª menor (10): tensão de blues; 7ª maior (11): tensão de jazz.',
          'Trítono (6): máxima instabilidade — o "diabo" da música.',
        ],
      },
    ],
    guitar: [
      'Power chord: fundamental na 6ª corda, 5ª duas casas acima na 5ª corda.',
      'Oitava: 2 cordas acima e 2 casas acima (6ª→4ª, 5ª→3ª); da 3ª para a 2ª é 3 casas por causa da afinação em 3ª maior.',
    ],
    practice: 'Toca uma nota e desliza 7 casas para a 5ª perfeita; depois 4 casas para a 3ª maior e 3 para a menor. Canta antes de tocar.',
  },
  {
    id: 'major-scale',
    title: 'A escala maior e as tonalidades',
    level: 'básico',
    summary: 'Padrão de tons e semitons, sustenidos e bemóis, ciclo das quintas.',
    sections: [
      {
        heading: 'Padrão da escala maior',
        body: [
          'T T S T T T S (tom, tom, semitom, tom, tom, tom, semitom).',
          'Graus: 1ª tónica, 2ª, 3ª, 4ª subdominante, 5ª dominante, 6ª, 7ª sensível.',
          'A armadura de clave indica quantos sustenidos ou bemóis tem a tonalidade. Dó maior não tem nenhum.',
        ],
      },
      {
        heading: 'Ciclo das quintas',
        body: [
          'Subindo em quintas: Dó, Sol, Ré, Lá, Mi, Si, Fá#. Descendo: Fá, Si♭, Mi♭, Lá♭, Ré♭.',
          'Cada passo acrescenta um sustenido (ou um bemol no sentido inverso).',
          'As tonalidades relativas menor partilham a armadura: Dó maior ↔ Lá menor.',
        ],
      },
    ],
    guitar: [
      'A escala maior de Lá na 5ª casa (padrão de 3 notas por corda) serve para qualquer tonalidade deslocada no braço.',
      'As notas naturais (sem sustenidos nem bemóis) na guitarra: Mi, Si, Sol, Ré, Lá, Mi nas cordas soltas.',
    ],
    practice: 'Toca a escala maior de Sol em três posições diferentes e nomeia as notas em voz alta.',
  },
  {
    id: 'chord-formation',
    title: 'Formação de acordes',
    level: 'básico',
    summary: 'Tríades, sétimas, suspensos, e por que uma forma se move pelo braço.',
    sections: [
      {
        heading: 'Tríades',
        body: [
          'Maior: 1ª – 3ª maior – 5ª perfeita (0, 4, 7 semitons).',
          'Menor: 1ª – 3ª menor – 5ª perfeita (0, 3, 7).',
          'Diminuta: 0, 3, 6. Aumentada: 0, 4, 8.',
        ],
      },
      {
        heading: 'Sétimas e extensões',
        body: [
          'Sétima dominante: maior + 7ª menor (0,4,7,10) — quer resolver para a tónica.',
          'Sétima maior: 0,4,7,11. Menor com sétima: 0,3,7,10.',
          '9ª, 11ª e 13ª são extensões que continuam a empilhar terças.',
        ],
      },
      {
        heading: 'Inversões',
        body: [
          'A nota mais grave define a inversão: 3ª no baixo = 1ª inversão; 5ª no baixo = 2ª inversão.',
          'Na guitarra, muitas posições são inversões sem que o saibas — daí a diferença de som entre posições do mesmo acorde.',
        ],
      },
    ],
    guitar: [
      'Um acorde de pestana é uma forma móvel: a mesma forma em casas diferentes dá acordes diferentes.',
      'Em Lá maior aberto (x02220), a corda 5 solta é a fundamental: desloca a forma e obtém outros acordes maiores.',
    ],
    practice: 'Na biblioteca de Acordes, compara três posições de Dó maior e ouve a diferença de registo.',
  },
  {
    id: 'harmonic-field',
    title: 'Campo harmónico e progressões',
    level: 'intermédio',
    summary: 'Os sete acordes de uma tonalidade e as progressões mais usadas.',
    sections: [
      {
        heading: 'Campo harmónico maior',
        body: [
          'I maj7, ii m7, iii m7, IV maj7, V7, vi m7, vii m7(b5).',
          'Em Dó: Cmaj7, Dm7, Em7, Fmaj7, G7, Am7, Bm7(b5).',
          'Funções: tónica (I, vi, iii), subdominante (IV, ii), dominante (V, vii).',
        ],
      },
      {
        heading: 'Progressões comuns',
        body: [
          'I–V–vi–IV: a mais usada na pop.',
          'ii–V–I: a cadência do jazz.',
          '12 compassos de blues: I I I I | IV IV I I | V IV I V.',
          'I–bVII–IV: som modal de rock.',
        ],
      },
    ],
    guitar: [
      'Usa o laboratório de improvisação: escolhe a tonalidade e o campo harmónico e ouve a progressão gerada.',
      'Os acordes de sétima do campo são os mesmos que aparecem na biblioteca de acordes.',
    ],
    practice: 'Toca o campo harmónico de Lá menor (Am7, Bm7b5, Cmaj7, Dm7, Em7, Fmaj7, G7) a 60 BPM.',
  },
  {
    id: 'modes',
    title: 'Modos',
    level: 'intermédio',
    summary: 'Sete cores da mesma escala, com a tónica deslocada.',
    sections: [
      {
        heading: 'Os sete modos',
        body: [
          'Jónio (maior), Dória (menor com 6ª maior), Frígia (menor com 2ª menor), Lídia (maior com 4ª aumentada).',
          'Mixolídia (maior com 7ª menor), Eólia (menor natural), Lócria (menor com 5ª diminuta e 2ª menor).',
          'Todos usam as notas da escala maior; o que muda é a nota que tratas como tónica.',
        ],
      },
      {
        heading: 'Uso prático',
        body: [
          'Dória sobre acordes menores (som de rock/funk).',
          'Mixolídia sobre acordes de sétima dominante.',
          'Frígia para som espanhol; Lídia para sons etéreos.',
        ],
      },
    ],
    guitar: [
      'Todas as caixas da escala maior no braço servem para os sete modos: muda a nota de repouso.',
      'Toca Lá Dória (Lá, Si, Dó, Ré, Mi, Fá#, Sol) e resolve sempre em Lá.',
    ],
    practice: 'Grava 8 compassos de Am–D e improvisa em Lá Dória; depois em Lá Eólia e compara.',
  },
  {
    id: 'rhythm',
    title: 'Ritmo, compassos e subdivisões',
    level: 'básico',
    summary: 'Pulsação, compasso, figuras rítmicas e como o guitarrista se mantém no tempo.',
    sections: [
      {
        heading: 'Pulsação e compasso',
        body: [
          'A pulsação é o "relógio"; o compasso agrupa pulsações: 4/4 (quatro tempos), 3/4 (valsa), 6/8 (composto).',
          'Figuras: semibreve (4 tempos), mínima (2), semínima (1), colcheia (1/2), semicolcheia (1/4).',
          'Pontos acrescentam metade do valor: mínima pontuada = 3 tempos.',
        ],
      },
      {
        heading: 'Subdivisões e divisão ternária',
        body: [
          'Subdivisão binária: 1 e 2 e 3 e 4 e. Ternária (shuffle/swing): 1 er a 2 er a.',
          'No blues, o shuffle transforma colcheias iguais em colcheias "pontuadas".',
        ],
      },
    ],
    guitar: [
      'Conta em voz alta enquanto tocas — é o melhor teste de controlo rítmico.',
      'O metrónomo pode marcar apenas os tempos 2 e 4 (backbeat) para treinares independência.',
    ],
    practice: 'Metrónomo a 70 BPM em 4/4: palmas no tempo 1,3 e na guitarra só os contratempos.',
  },
  {
    id: 'reading',
    title: 'Leitura musical na guitarra',
    level: 'intermédio',
    summary: 'Clave de sol, pauta, tablatura e a sua relação com o braço.',
    sections: [
      {
        heading: 'Pauta e clave de sol',
        body: [
          'A pauta tem 5 linhas e 4 espaços; na clave de sol, a nota na 2ª linha é Sol.',
          'A guitarra lê uma oitava abaixo do som real (instrumento transpositor).',
          'Acidentes: sustenido sobe semitom; bemol desce; bequadro cancela o acidente.',
        ],
      },
      {
        heading: 'Tablatura',
        body: [
          'Seis linhas correspondem às cordas: a linha de cima é a 1ª (Mi agudo).',
          'Os números são casas. 0 = corda solta; × = corda não tocada.',
          'Tablatura não indica figuras rítmicas com precisão — por isso a partitura é indispensável para o ritmo.',
        ],
      },
    ],
    guitar: [
      'Cada corda solta: E2, A2, D3, G3, B3, E4. A 1ª corda na casa 12 é Mi5.',
      'A mesma nota existe em várias cordas: Lá3 pode ser 5ª corda solta ou 6ª corda na casa 5.',
    ],
    practice: 'No separador de partitura de uma música, importa um MusicXML teu e compara pauta e tablatura.',
  },
  {
    id: 'harmony',
    title: 'Harmonia funcional',
    level: 'avançado',
    summary: 'Tensão e repouso, dominantes, substituições e empréstimos modais.',
    sections: [
      {
        heading: 'Funções tonais',
        body: [
          'Tónica = repouso (I, vi). Subdominante = afastamento (IV, ii). Dominante = tensão que pede resolução (V, vii).',
          'A cadência V–I é a mais forte da música tonal.',
        ],
      },
      {
        heading: 'Substituições',
        body: [
          'Substituição tritonal: em vez de G7, usa Db7 (mesma tríade de tensão, baixo a descer meio tom).',
          'Empréstimo modal: usar acordes do modo paralelo (ex.: Fmaj7 em Dó maior).',
          'Dominantes secundárias: A7 antes de Dm7 (V7/ii).',
        ],
      },
    ],
    guitar: [
      'Em jazz, ii–V–I em todas as tonalidades com formas móveis de sétima.',
      'Experimenta caminhar o baixo cromaticamente entre acordes para criar condução de vozes.',
    ],
    practice: 'Toca Cmaj7 – A7 – Dm7 – G7 – Cmaj7 e identifica cada função.',
  },
]

export const TECHNIQUES = [
  { name: 'Pestana (barre)', level: 'básico', detail: 'Dedo 1 pressiona várias cordas na mesma casa. Pressão lateral, polegar atrás do braço.' },
  { name: 'Dedilhado', level: 'básico', detail: 'Polegar nos graves, indicador/médio/anular nos agudos. Padrão p-i-m-a-m-i.' },
  { name: 'Palhetada alternada', level: 'básico', detail: 'Movimento baixo-cima contínuo; a palheta deve atravessar a corda o mínimo possível.' },
  { name: 'Hammer-on / pull-off', level: 'básico', detail: 'Ligados: produzir a nota com a mão esquerda sem palhetar.' },
  { name: 'Bendings', level: 'intermédio', detail: 'Empurrar a corda para subir a altura. Verifica com o afinador: meio tom ou tom inteiro.' },
  { name: 'Vibrato', level: 'intermédio', detail: 'Oscilação regular da altura; movimento do pulso, não dos dedos isolados.' },
  { name: 'Palm mute', level: 'intermédio', detail: 'Palma da mão direita junto à ponte abafa as cordas, criando som curto e percussivo.' },
  { name: 'Slide', level: 'intermédio', detail: 'Deslizar entre casas mantendo a pressão; a nota de chegada deve soar limpa.' },
  { name: 'Harmónicos naturais', level: 'intermédio', detail: 'Tocar levemente sobre o traste 12, 7 ou 5 sem pressionar até ao metal.' },
  { name: 'Fingerstyle / Travis picking', level: 'avançado', detail: 'Polegar alterna baixos enquanto os dedos tocam melodia independente.' },
  { name: 'Sweep picking', level: 'avançado', detail: 'Palhetada contínua por arpejos; requer abafamento rigoroso.' },
]

export const PRACTICE_PRINCIPLES = [
  'Pratica devagar: se erras, o tempo está alto.',
  'Blocos curtos (8–15 min) com objetivo definido valem mais do que horas sem foco.',
  'Regista sempre a sessão: sem dados não há progresso mensurável.',
  'Alterna técnica, música e teoria na mesma sessão.',
  'Repousa 5 minutos por cada 25 de prática; dor persistente exige avaliação profissional.',
]
