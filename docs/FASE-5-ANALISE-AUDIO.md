# Fase 5 — Análise automática de áudio

Este documento explica **o que o motor faz**, **como foi medido**, **onde falha** e
**porque não foi usado o Essentia**. Os números que aqui aparecem saem de
`node tests/audio_engine.test.mjs` (ver `tests/RESULTADOS.md`), não são estimativas
de marketing.

## 1. O problema e o limite legal

Quando uma música não tem acordes de uma fonte integrada, o FretFlow passa a poder
analisar **um ficheiro de áudio que o utilizador tem o direito de usar**. O que não
existe, e não vai existir:

- extração de áudio de leitores incorporados (YouTube ou outros) — um leitor não é
  autorização;
- descarga de plataformas de streaming;
- qualquer tentativa de contornar proteções técnicas.

O endpoint `/api/analysis/status` devolve esta lista de forma explícita, para que a
regra seja visível na própria API:

```json
"audioSources": [
  { "id": "user-upload", "allowed": true, ... },
  { "id": "platform-download", "allowed": false,
    "reason": "Não é feito: sem autorização de processamento não há análise." }
]
```

O áudio **não é guardado**: as amostras vivem em memória no processo de trabalho
(worker thread) e o resultado guardado é apenas a análise (`stored: false` nos
metadados do trabalho).

## 2. Porque não foi usado o Essentia

O Essentia foi a primeira opção natural: tem estimadores de tonalidade, acordes,
andamento e batidas bem conhecidos. Foi descartado por três razões concretas, todas
verificadas antes da decisão:

1. **Não corre no alvo de produção.** O serviço está no plano gratuito do Render
   (512 MB, sem GPU). O Essentia com os modelos pré-treinados (acordes, *beat
   tracking* com redes neuronais) implica um sidecar Python com TensorFlow, modelos
   binários de centenas de MB e um arranque de dezenas de segundos — não cabe no
   plano e não sobrevive a *cold starts*.
2. **Dependência binária opaca.** Ficar dependente de um wheel com modelos binários
   tornaria impossível dizer, com verdade, o que é estimativa do modelo e o que é
   heurística nossa. O requisito é declarar a base de cada valor.
3. **Não era possível medir.** Sem verdade conhecida própria e sem forma de correr
   os modelos localmente, qualquer comparação seria "parece-me melhor".

A alternativa escolhida é um motor **próprio, em JavaScript puro**, no mesmo
processo: DSP explícito (FFT, croma, *onset*), modelo harmónico de 84 estados com
Viterbi e estimação de andamento por autocorrelação. Vantagens reais: cabe nos
512 MB, arranca em milissegundos, é auditável linha a linha e todos os números
abaixo podem ser reproduzidos por quem quiser.

Trade-off assumido: **é menos preciso do que um sistema neuronal** em material real
complexo (ver secção 6).

## 3. Como funciona (pipeline)

| Etapa | Ficheiro | O que faz |
|---|---|---|
| Leitura | `wav.js` | WAV PCM 16/24/32 bits e float; recusa o que não for áudio (`AudioFormatError`) |
| Reamostragem | `wav.js` | mistura para mono a ~22 050 Hz (interpolação linear) |
| Croma | `dsp.js` | FFT de 8 192 amostras, salto 2 048, inclinação `sqrt(220/f)` para compensar o excesso de graves |
| Ataques | `dsp.js` | envelope de *onset* espectral + `lowFlux` (fluxo de graves) para acentos |
| Andamento | `dsp.js` | autocorrelação → BPM base; alternativas metade/dobro/2-3 detectadas e medidas |
| Batidas | `dsp.js` | acompanhamento por programa dinâmico sobre o envelope |
| Compasso | `dsp.js` | acentos por batida (`lowFlux`), todas as rotações de fase; **assume 4/4 quando não há evidência** |
| Acordes | `harmony.js` | 84 estados (12 raízes × 7 qualidades), Viterbi com log-verosimilhança, transições musicais, absorção de segmentos curtos |
| Qualidade | `harmony.js` | regra de contraste: sétima/suspensão só fica se a nota que a define se distingue do fundo; tríades sobem a sétima quando a nota está lá **e** é diatónica |
| Tonalidade | `harmony.js` + `engine.js` | Krumhansl-Kessler sobre o croma médio, refinada com a sequência de acordes (tónica no início/fim, tempo diatónico) |
| Secções | `harmony.js` | agrupamento por auto-semelhança do croma e das batidas |
| Posições | `fingerings.js` | catálogo verificado, ordenado por dificuldade e custo de transição |

Mecanismos contra mudanças excessivas: duração mínima por acorde (0,4 s), absorção
de segmentos curtos no vizinho mais parecido, junção de vizinhos iguais, penalização
na matriz de transição para acordes distantes no ciclo das quintas e simplificação
de qualidades sem evidência.

## 4. Resultados medidos (verdade conhecida, áudio sintético)

Áudio gerado por `tests/audio-fixtures.mjs`: progressões com harmónicos, rasgado e
bombo/caixa, em que a verdade (acordes, BPM, compasso, tonalidade) é conhecida por
construção. 8 cenários, 8 medições independentes.

| Cenário | BPM (real) | Tonalidade (real) | Compasso (real) | Acordes acertados | Só fundamental | Mudanças/min | Tempo |
|---|---|---|---|---|---|---|---|
| Rock 4/4, C–G–Am–F | **99,6** (100) | C major (C major) | 4/4 (4/4) | **95,2 %** | 95,2 % | 12,5 | 0,2 s |
| Balada menor 3/4, Am–Dm–E7–Am | **139,7** (140) | A minor (A minor) | 4/4 (3/4) ⚠️ | **91,1 %** | 91,1 % | 23,3 | 0,1 s |
| Pop 4/4, D–A–Bm–G | **90,3** (90) | D major (D major) | 4/4 (4/4) | **96,0 %** | 96,0 % | 11,3 | 0,2 s |
| Punk rápido, E–A–D–A | 120,1 (180) ⚠️ | A major (A major) | 4/4 (4/4) | 67,7 % | 91,2 % | 22,5 | 0,1 s |
| Lento, G–Em–C–D | 132,4 (66) ⚠️ | G major (G major) | 4/4 (4/4) | **97,1 %** | 97,1 % | 8,2 | 0,2 s |
| Sétimas, Cmaj7–Am7–Dm7–G7 | **110,0** (110) | C major (C major) | 4/4 (4/4) | 70,3 % | 94,2 % | 13,7 | 0,1 s |
| Ruidoso (distorção), Em–C–G–D | **120,2** (120) | G major (E minor) ~ | 4/4 (4/4) | **95,0 %** | 95,0 % | 15,0 | 0,1 s |
| Sem percussão, C–Am–F–G | **95,7** (95) | C major (C major) | 4/4 (4/4) | **95,4 %** | 95,4 % | 11,9 | 0,2 s |

Leitura honesta destes números:

- **Acordes**: 7 de 8 cenários acima de 70 % do tempo com o acorde exatamente certo;
  a fundamental sozinha acerta sempre ≥ 91 %. Média de acerto exato: ~88 %.
- **Tonalidade**: 7 de 8 exatas. O erro restante é a **relativa** (G major em vez de
  E minor) — a escala é a mesma, o que revela ambiguidade real do material.
- **Andamento**: 6 de 8 dentro de 3 %. Nos dois casos falhados (66 → 132; 180 → 120)
  o valor certo **está na lista de alternativas** devolvida pelo motor
  (`tempo.alternatives`), com a força relativa medida. O motor nunca apresenta um
  andamento sem mostrar as hipóteses alternativas que considerou.
- **Compasso**: 4/4 fiável. **3/4 não é detectado** — ver secção 6.
- **Tempo de cálculo**: 100–200 ms para ~17 s de áudio; num ficheiro de 8 minutos
  são poucos segundos, na *thread* de trabalho, com o servidor a responder.

## 5. Confiança e origem de cada valor

O requisito "sem percentagens sem métrica real" traduz-se em três rótulos
(`alta`/`média`/`baixa`) que vêm de medidas internas explícitas:

- **Acorde**: margem entre o melhor e o segundo melhor estado no Viterbi e duração do
  segmento (`margin/0,25` e `duração/1,5 s`).
- **Tonalidade**: margem entre a melhor e a segunda tonalidade (`margin/0,12`).
- **Andamento**: saliência do pico de autocorrelação, reduzida quando há ambiguidade
  métrica.
- **Compasso**: diferença entre as hipóteses; abaixo de 0,25 o resultado passa a ser
  declarado **assumido**, não medido.

Cada valor traz também `basis`:

| `basis` | Significado |
|---|---|
| `source-verified` | veio de uma fonte com licença e referência (fases anteriores) |
| `estimated-analysis` | estimado por este motor |
| `user-reviewed` | corrigido/confirmado pelo utilizador (guarda a estimativa original ao lado) |
| `unavailable` | não foi possível obter |

`confidenceScore` nunca chega a 1,0 — está limitado a 0,95 porque um estimador
automático não tem como provar certeza.

## 6. Limitações e onde falha pior (declarado, não escondido)

1. **Compasso 3/4 (e outros ímpares)** — o estimador de acentos não distingue 3/4 de
   4/4 no material testado: no caso 3/4 real devolveu 4/4 com confiança baixa e a
   interface mostra "(assumido)". É a maior lacuna conhecida.
2. **Andamentos lentos ou muito rápidos** — 66 BPM foi lido como 132, 180 como 120.
   O valor certo aparece nas alternativas, mas a escolha principal pode estar errada.
3. **Sétimas e extensões** — cerca de um terço dos acordes com sétima é reduzido à
   tríade (Cmaj7 → C). Nona, décima primeira e acordes alterados **não são
   modelados**: saem como tríade ou sétima mais próxima.
4. **Inversões e baixo** — a fundamental estimada é a mais provável, não
   necessariamente a que o baixo toca. Meio-tons e acordes com baixo invertido
   confundem-se com facilidade.
5. **Relativa maior/menor** — em progressões sem tónica clara, a tonalidade pode sair
   na relativa (mesma escala).
6. **Material denso** — orquestra, *metal* muito distorcido, percussão sem altura
   definida, vozes em uníssono: o croma deixa de corresponder a um acorde e a
   precisão cai para valores próximos de metade (foi o que se viu no caso
   "ruidoso" antes das correções; com ruído sintético de 12 % passou a 95 %, mas
   distorção real é bem diferente).
7. **Sem percussão e rubato** — sem ataques regulares, o andamento é essencialmente
   uma hipótese: o motor diz isso e mostra alternativas.
8. **Posições de guitarra** — são sugestões do catálogo do FretFlow (dificuldade e
   transição), **não** a posição tocada na gravação. Isto é dito na API
   (`notes`) e na interface.

### O que não foi possível testar

- **Gravações reais**: o ambiente não tem gravações com autorização de uso
  verificável e referência de acordes. Todos os números acima são de áudio
  sintético — testam o algoritmo, não provam desempenho em música comercial.
- **Instrumentos reais e misturas**: a síntese imita harmónicos e percussão, mas não
  bateria real, vozes, compressão ou reverberação.
- **Compassos compostos (6/8, 12/8)**, mudanças de andamento a meio (existe
  detecção, mas não foi possível validar com material real) e tonalidades com
  modulação.

## 7. Desempenho, fila e reutilização

- **Assíncrono**: `POST /api/analysis/jobs` responde 202 de imediato; o cálculo corre
  numa *worker thread* (`worker.js`), com `transferList` do buffer.
- **Progresso**: gravado em `analysis_jobs` (etapa + percentagem, com *throttle* de
  400 ms) e consultado por *polling* na interface.
- **Fila**: máximo 4 trabalhos em espera; acima disso o pedido é recusado com 429.
- **Limites por utilizador**: 40 análises por 24 h; ficheiros até 40 MB; duração
  entre 6 s e 8 min.
- **Reutilização**: `analysisKey = sha256(áudio + versão do motor + parâmetros)`. Se
  já existe análise válida para a mesma versão, devolve-se a existente com
  `reused: true` e **não se reanalisa** (medido: ~30–45 ms em vez de ~1 s).
- **Falhas**: erros de formato (415), duração (422), fila/limite (429), cancelamento
  (o trabalho passa a `cancelled` e não fica preso), recuperação de trabalhos órfãos
  no arranque (`recoverStale`).

## 8. O que o utilizador vê

- Acordes com início, fim, confiança e base, em sequência clicável.
- Diagramas com 6 cordas, dedos, trastes, pestanas, capotraste e afinação; ordenados
  por facilidade e por custo de transição a partir do acorde anterior.
- Andamento (com alternativas quando ambíguo), batidas, compasso (com "(assumido)"
  quando é o caso), secções.
- Sugestões de ritmo **marcadas como sugestão**, nunca como o original.
- Lista de limitações do próprio resultado e botão para **marcar como revisto**.

## 9. Estado dos testes

- `tests/audio_engine.test.mjs` — **29/29** (precisão, limites, erros, honestidade da
  confiança).
- `tests/audio_api.test.mjs` — **44/44** (fila, worker, cache, cancelamento, revisão,
  posições, integração com a descoberta, limites) contra PostgreSQL real.
- `tests/ui_analysis_test.py` — **16/16** no browser (Playwright): entrada no menu,
  envio do ficheiro, acordes, diagramas, avisos de honestidade, sem erros de JS.
- Suítes anteriores continuam verdes: 38/38, 26/26, 50/50, 43/43.

Reproduzir:

```bash
bash tests/run-audio-tests.sh
```
