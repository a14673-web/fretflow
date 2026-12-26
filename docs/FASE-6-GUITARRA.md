# Fase 6 — Motor de guitarra, biblioteca de acordes, progressões e tablaturas

Data: 2026-12-25. Base: `fretflow` em PostgreSQL 16 local / Neon PG 18 em produção.

Esta fase responde a quatro perguntas concretas:

1. Que notas tem cada acorde e como se toca na guitarra? (biblioteca de acordes com posições)
2. Que acordes tem esta música e como os toco numa progressão? (progressões com posições e ritmo)
3. Esta partitura tem tablatura? Se não tem, consigo tocar? (tablatura a partir de MusicXML)
4. Tudo isto continua a ser verdade mesmo com afinações alternativas e capotraste?

Regra que atravessa a fase inteira: **nunca inventar**. Quando um dado vem do
ficheiro, diz-se que vem do ficheiro; quando é calculado, diz-se que é calculado.

---

## 1. Teoria musical própria (`shared/music.mjs`)

Sem bibliotecas externas. 191 linhas, tudo testável:

- `TUNINGS` — 8 afinações (Standard, Drop D, Eb, Open G, Open D, DADGAD, Half-step down,
  Drop C), guardadas na ordem **grave → aguda** e apresentadas ao contrário na interface.
- `CHORD_FORMULAS` — 19 qualidades (maj, m, 7, maj7, m7, m7b5, dim, dim7, aug, sus2, sus4,
  6, m6, 9, maj9, m9, add9, 7sus4, 5) com intervalos em semitons.
- `chordNotes`, `SCALES`, `harmonicField`, `PROGRESSIONS` (progressões típicas por grau),
  conversões nota ↔ MIDI ↔ frequência, enarmonia (`H7` → `null`; notação anglo-saxónica).

Nada aqui depende do servidor: o cliente importa o mesmo ficheiro, por isso não há
duas teorias a divergir.

## 2. Geração de posições (`shared/voicings.mjs`, 357 linhas)

`generateVoicings(quality, root)` percorre o braço (trastes 0–14, 6 cordas, 4 a 6 cordas
tocadas) e valida cada forma com `validateVoicing`:

- todas as notas tocadas pertencem ao acorde;
- a fundamental existe (com exceção declarada para inversões sem fundamental);
- a nota mais grave não é uma nota "estranha";
- não há cordas salteadas a meio da forma.

Regras de numeração (causa de bugs corrigidos nesta fase):

- **corda 1 = aguda, corda 6 = grave**, sempre. Internamente `string = frets.length - index`;
  qualquer conversão usa `total - index`. Isto foi confirmado com um pytest que compara
  o MIDI de cada nota com o traste indicado.
- O mapa de sufixos é **sensível a maiúsculas**: `M7` (maj7) ≠ `m7` (menor com sétima).
  Só sufixos com mais de uma letra passam por lowercase (`MAJ7` → `maj7` é aceite).

`barresOf` e `voicingDifficulty` classificam cada forma (posição aberta / pestana na
nª casa / pestana na nª casa com extensão), o que a interface mostra como
«1 · Posição aberta», «2 · Pestana na 3ª casa», etc.

### Estado da biblioteca em base de dados

`syncChordLibrary()` corre no arranque (`ensureLibrary()` em `main()`) e é idempotente:

| Métrica | Valor |
| --- | --- |
| Acordes | 228 (19 qualidades × 12 raízes) |
| Posições geradas | 711 |
| Posições válidas | 684 |
| Posições inválidas (nunca recomendadas) | 27 |
| Acordes com pelo menos uma posição válida | 228 |
| Padrões de ritmo | 7 |

As 27 inválidas ficam em base de dados com `valid = false` e são filtradas em todas as
respostas da API — servem de registo de auditoria, não de conteúdo.

## 3. Base de dados (migração `007_music_engine.sql`)

Já aplicada (migração aplicada é imutável, não se edita):

- `chords`: `aliases`, `catalog_source`, `formula`;
- `chord_voicings`: posições por acorde, com `frets`, `fingers`, `barres`, `difficulty`, `valid`;
- `rhythm_patterns`: 7 padrões com `basis = 'suggestion'`;
- `content_files`: `score_meta`, `has_tab`, `has_score`;
- `practice_settings`: afinação, capotraste, padrão de ritmo por âmbito (`song`/`progression`).

## 4. Serviços (`server/src/services/music/`)

| Ficheiro | Linhas | Responsabilidade |
| --- | --- | --- |
| `library.js` | 357 | leitura da biblioteca, `bestPosition`, alternativas ordenadas |
| `musicxml.js` | 320 | parser MusicXML próprio + `unzipMxl` (ZIP → MusicXML) |
| `tab.js` | 304 | `assignPosition`, `tabFromScore`, `tabFromProgression` |
| `progression.js` | 229 | `transposeChord`, `progressionFromSong`, `progressionFromAnalysis`, `progressionToChordBars` |

### Tablatura a partir de MusicXML

Três origens, três rótulos distintos e visíveis na interface:

| Origem | `basis` | Texto mostrado |
| --- | --- | --- |
| Ficheiro traz `<string>`/`<fret>` | `source-tab` | «Tablatura da ficha original» |
| Ficheiro só tem notas | `computed-positions` | «Posições calculadas pelo FretFlow (não é a tablatura original)» |
| Sem ficheiro, só acordes | `suggested-arrangement` | «Arranjo sugerido (não é transcrição)» |

O parser lê compassos, divisões, fórmulas de compasso, afinação (`<staff-details>`),
capotraste, técnicas (`hammer-on`, `pull-off`, `slide`, `bend`, `vibrato`), finais e
repetições. O que o ficheiro não declara é assumido **e dito**: afinação assumida
standard, tempos atribuídos pelo FretFlow, «um acorde por compasso».

## 5. API (`/api/music`)

| Método | Rota | O que faz |
| --- | --- | --- |
| GET | `/chords` | lista com filtro por qualidade/raiz |
| GET | `/chords/:symbol` | `notes`, `intervals`, `construction`, `aliases`, `formula`, `positions[]` |
| GET | `/library` | contagens e versões do catálogo |
| GET | `/rhythms`, `/rhythms/:id` | padrões de ritmo com `basis` |
| GET | `/progressions/song/:id` | progressão a partir da biblioteca do utilizador |
| GET | `/progressions/analysis/:id` | progressão a partir de uma análise de áudio |
| POST | `/progressions/transpose` | transposição por semitons |
| POST | `/tabs/suggested` | arranjo de acompanhamento a partir de acordes |
| GET/POST | `/scores` | listar/carregar MusicXML ou .mxl |
| GET | `/scores/:id`, `/scores/:id/xml`, `/scores/:id/tab` | ficha, XML original, tablatura |
| DELETE | `/scores/:id` | apagar partitura do utilizador |
| GET/PUT | `/practice-settings/:scope/:scopeId` | afinação, capotraste, ritmo |

Todas as rotas exigem sessão; as de escrita exigem também `X-CSRF-Token`.

Contrato da progressão: `steps[{displayChord, originalChord, voicing, alternatives}]`
mais `basisLabel` («escritos por ti» / «biblioteca») e `timingLabel`
(«um acorde por compasso»).

## 6. Interface

Três ecrãs novos, ligados no menu (PRÁTICA) e na barra inferior do telemóvel:

- **`/library` — biblioteca de acordes**: 228 cartões com diagrama SVG, filtro por
  qualidade (`maj7` → 24), pesquisa, detalhe com construção, intervalos, «também escrito»
  e as três melhores posições. Aviso explícito de que a posição mostrada não é
  necessariamente a da gravação.
- **`/progressions` — progressões**: fonte (música da biblioteca ou análise de áudio),
  afinação, capotraste, transposição (−1/+1), velocidade sincronizada com o metrónomo,
  acorde atual e seguinte com diagramas, posições alternativas, repetição de secção e
  contagem de entrada. O padrão de ritmo é animado e declarado como sugestão.
- **`/tabs` — tablaturas e partituras**: carregar MusicXML/.mxl, escolher afinação e
  capotraste, arranjo sugerido a partir de acordes (com setas de batida), lista de
  partituras, navegação por compasso, zoom, tablatura em SVG própria e partitura
  em notação convencional com OpenSheetMusicDisplay (carregado em chunk separado).

Componentes: `TabSheet.tsx` (SVG próprio da tablatura: cordas 1–6, divisórias por tempo,
técnicas, finais, repetições, setas de batida), `RhythmStrip.tsx` (passos, acentos,
subdivisões), `ScoreView.tsx` (OSMD sob demanda).

> `TabView.tsx` da fase anterior **não** foi substituído: recebe `score: Score` e é usado
> por `SongDetail.tsx` e `Work.tsx`. A tablatura nova vive em `TabSheet.tsx` e recebe `tab: Tab`.

Nota de telemóvel: a barra inferior passou a ter 7 entradas (Início, Pesquisar, Acordes,
Progressões, Tablaturas, Analisar, Definições) com deslize horizontal; sem isso, os ecrãs
novos não eram alcançáveis no telemóvel.

## 7. Testes

| Suíte | Ficheiro | Resultado |
| --- | --- | --- |
| Motor (teoria, voicings, transposição, parser XML) | `tests/music_engine2.test.mjs` | **37/37** |
| API + base de dados | `tests/music_api.test.mjs` | **47/47** |
| Interface (1400×1000 e 390×844) | `tests/ui_music_v2_test.py` | **45/45** |

Correm com `bash tests/run-music-v2-tests.sh` (cria e apaga `fretflow_music_test`,
porta 3106) e, para a interface, `FF_BASE=http://127.0.0.1:3201 python3 tests/ui_music_v2_test.py`.

Verificações que valem a pena reter:

- 684/684 posições guardadas passam `validateVoicing` no teste (ou seja, o que a API
  recomenda é coerente com as regras do motor);
- a tablatura do ficheiro reproduz as notas/trastes exatos (16 notas; o D4 na 5.ª corda
  3.º traste, com o MIDI conferido);
- as posições calculadas preservam o MIDI de todas as notas;
- o arranjo sugerido usa apenas notas do acorde (88 notas verificadas);
- 132 transposições preservam o conjunto de classes de altura; `transposeChord('H7')` → `null`;
- `C G Am F` mantém `Am` menor (bug antigo de sufixos em lowercase);
- `/scores/:id/xml` devolve 200 com o XML original.

Capturas: `tests/screens/fase6-*.png` (biblioteca, progressões, tablatura+partitura,
arranjo sugerido, versões de telemóvel).

## 8. Limitações declaradas

- **Sem extração de áudio de plataformas.** A biblioteca de partituras só aceita ficheiros
  que o utilizador carrega; não há descargas nem captura de streaming.
- **PDF e imagens não são lidos** em notação. A interface di-lo em vez de adivinhar.
- A tablatura calculada é uma **posição tocável**, não a digitação do guitarrista original.
  Quando não há tablatura na fonte, a interface repete esse aviso.
- Afinação e capotraste mudam as posições mas não transcrevem o áudio: a progressão vem
  dos acordes escritos ou da análise, não de uma transcrição automática.
- Os 7 padrões de ritmo são **sugestões** (`basis: 'suggestion'`), não transcrições de
  gravações.
- O arranjo sugerido usa um acorde por compasso quando a fonte não dá tempos; está dito
  na interface e na resposta da API (`timingLabel`).
- O MusicXML é lido pelo parser próprio: casos exóticos (vozes cruzadas, tuplets
  aninhados, percussão) podem não ser interpretados. Não são convertidos em silêncio —
  as notas que não é possível posicionar são marcadas `unplayable` na tablatura.
- OpenSheetMusicDisplay é pesado (~1,17 MB, 321 kB gzip) e por isso vive num chunk
  separado que só é descarregado quando se abre a partitura.
