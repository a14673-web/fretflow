# Resultados dos testes

Execução de 2026-12-26 00:13 (Europe/Lisbon) sobre uma base de dados **criada de raiz**.

## 1. API + base de dados (`tests/api.test.mjs`)

```
✅ API responde /api/health com base de dados real — PostgreSQL 19.0
✅ Estado público não expõe dados pessoais
✅ Utilizador não autenticado não acede à biblioteca (401)
✅ Criação da conta do proprietário — owner+1798243831091@fretflow.local
✅ Não é possível criar uma segunda conta
✅ Guardar perfil
✅ Adicionar música — 46853c89-144d-479d-a65f-ecb7c323d6a9
✅ Duplicação exacta é impedida pela base de dados
✅ Alterar estado para "a aprender"
✅ Editar música
✅ Criar secção
✅ Marcar secção como dominada
✅ Criar objetivo
✅ Registar sessão de 25 minutos
✅ Objetivo de minutos progrediu automaticamente (25/100) — 25
✅ Estatísticas calculadas a partir de registos reais — 1500s, 1 músicas
✅ Histórico de estados registado
✅ Tempo praticado somado à música
✅ Biblioteca de acordes servida da base de dados — 181 acordes
✅ Estado de acorde (favorito/dominado) guardado
✅ Recomendações justificadas geradas — 14 sugestões
✅ Pedido sem token CSRF é recusado (403)
✅ Exportar cópia de segurança
✅ Cópia não contém palavras-passe nem tokens
✅ Eliminar música
✅ Música desapareceu da biblioteca
✅ Pré-visualização da importação
✅ Restaurar cópia (modo juntar) — 1 novas, 0 ignoradas
✅ Música restaurada com estado "a aprender"
✅ Importação repetida não duplica registos
✅ Dados confirmados directamente no PostgreSQL — Teste de persistência|learning
✅ Sessões confirmadas no PostgreSQL — 3 sessões
✅ Terminar sessão
✅ Após terminar sessão, biblioteca inacessível
✅ Voltar a entrar com as mesmas credenciais
✅ Biblioteca e estado preservados após novo login
✅ Palavra-passe errada recusada
✅ Todas as linhas pertencem ao proprietário

38/38 testes passaram.
```

## 2. Navegador real (`tests/ui_test.py`, Chromium/Playwright)

```
URL inicial: http://127.0.0.1:3000/
Título: FretFlow
Login pelo formulário: OK
/            → h1="Boa madrugada, Guitarrista"
/music       → h1="A Minha Música"
/chords      → h1="Acordes"
/chords/Am   → h1="Am"
/progress    → h1="Progresso"
/learn       → h1="Aprender"
/improvise   → h1="Improvisar"
/tools       → h1="Ferramentas"
/explore     → h1="Explorar"
/settings    → h1="Definições"
Música visível na lista após guardar: True
Música persistida após recarregar: True
Estado guardado após recarregar: learning
Página da música: http://127.0.0.1:3000/songs/724cf1b0-34d3-4ed5-b99b-e8a5e2119a25
móvel /          nav inferior visível: True
móvel /music     nav inferior visível: True
móvel /chords    nav inferior visível: True
móvel /tools     nav inferior visível: True

Erros de runtime: 0
Erros de consola: 0
```

---

# Fase 4 (2.0) — pesquisa universal e descoberta

Execução de 2026-12-26 (Europe/Lisbon), servidor + PostgreSQL reais e uma
MusicBrainz falsa (`tests/fake-musicbrainz.mjs`) para ser determinístico.
Um segundo servidor aponta para uma fonte inexistente para provar os parciais.

| Suíte | Resultado |
| --- | --- |
| `tests/run-universal-tests.sh` (nova) | 50/50 |
| `tests/run-music-engine-tests.sh` | 43/43 |
| `tests/run-api-tests.sh` | 38/38 |
| `tests/run-discovery-tests.sh` | 26/26 |
| `tests/ui_analysis_test.py` (novo) | 16/16 |
| `tests/ui_music_engine_test.py` (reescrito para a 2.0) | 26/26 |

Destaques da suíte nova:

```
✅ Remasterização NÃO cria variante — original/remaster
✅ Artistas diferentes nunca partilham chave
✅ Versão ao vivo nunca partilha chave com o original
✅ Remasterização não duplica o original
✅ Homónimo de outro artista não é fundido
✅ Base de dados não tem duplicados por chave — 0 duplicados
✅ Segunda pesquisa usa cache do servidor — 35 ms vs 106 ms
✅ Ficha lista as outras versões do álbum
✅ Repetir sem force não vai outra vez às fontes
✅ A ligação à gravação identificada fica guardada
✅ Resultados parciais são marcados
✅ Não inventa resultados quando a fonte falha — 0 gravações
```

Detalhe completo e limitações: `docs/FASE-4-PESQUISA-UNIVERSAL.md`.

---

## Fase 5 — Análise automática de áudio (motor próprio, 2026-12-26)

Execução: `bash tests/run-audio-tests.sh` (motor + API/fila contra PostgreSQL real).

| Suíte | Resultado |
| --- | --- |
| `tests/audio_engine.test.mjs` (nova) | **29/29** |
| `tests/audio_api.test.mjs` (nova) | **44/44** |
| `tests/run-universal-tests.sh` | 50/50 |
| `tests/run-music-engine-tests.sh` | 43/43 |
| `tests/run-api-tests.sh` | 38/38 |
| `tests/run-discovery-tests.sh` | 26/26 |
| `tests/ui_analysis_test.py` (novo) | 16/16 |

Precisão com verdade conhecida (8 cenários sintéticos, detalhe em
`docs/FASE-5-ANALISE-AUDIO.md`):

| Cenário | BPM | Tonalidade | Compasso | Acordes certos | Tempo |
| --- | --- | --- | --- | --- | --- |
| Rock 4/4 100 BPM | 99,6 | C major ✅ | 4/4 ✅ | 95,2 % | 0,2 s |
| Balada 3/4 140 BPM | 139,7 | A minor ✅ | 4/4 ❌ (assumido) | 91,1 % | 0,1 s |
| Pop 90 BPM | 90,3 | D major ✅ | 4/4 ✅ | 96,0 % | 0,2 s |
| Punk 180 BPM | 120,1 ❌ (180 nas alternativas) | A major ✅ | 4/4 ✅ | 67,7 % | 0,1 s |
| Lento 66 BPM | 132,4 ❌ (66 nas alternativas) | G major ✅ | 4/4 ✅ | 97,1 % | 0,2 s |
| Sétimas 110 BPM | 110,0 | C major ✅ | 4/4 ✅ | 70,3 % | 0,1 s |
| Ruidoso 12 % 120 BPM | 120,2 | G major (~ E minor) | 4/4 ✅ | 95,0 % | 0,1 s |
| Sem percussão 95 BPM | 95,7 | C major ✅ | 4/4 ✅ | 95,4 % | 0,2 s |

Destaques da suíte nova:

```
✅ Acordes esperados (C, G, Am, F) aparecem na sequência — C → G → Am → F
✅ Mesmo áudio não é reanalisado (reused: true) — 45 ms
✅ Reutilização não cria trabalho duplicado na base de dados — 1 trabalho(s)
✅ Cancelamento é aceite e o trabalho não fica preso — HTTP 200 → cancelled
✅ Revisão guarda a versão do utilizador — user-reviewed
✅ Posição ≠ posição tocada na gravação (aviso presente)
✅ Capotraste: a forma a tocar é indicada (C com capo 3 → forma de A)
✅ Ficheiro que não é áudio é recusado (415)
✅ Áudio demasiado curto é recusado com a duração mínima
✅ A descoberta usa a análise de áudio como evidência — bpm 139,7
✅ Confiança nunca é apresentada como 100%
✅ Resultado declara limitações
✅ Fontes de áudio: descarga de plataformas explicitamente recusada
❌ Compasso 3/4 não é detectado (limitação conhecida, declarada como "assumido")
❌ Andamento lento/rápido pode sair a metade/dobro (valor certo nas alternativas)
```

Limitações, justificação da escolha do motor (Essentia descartado) e o que não foi
possível testar: `docs/FASE-5-ANALISE-AUDIO.md`.

---

# Fase 6 — motor de guitarra, acordes, progressões e tablaturas

Execução de 2026-12-25 (Europe/Lisbon). Base de dados de teste criada e apagada pela
suíte (`fretflow_music_test`, porta 3106); interface testada a 1400×1000 e 390×844.

## 1. Motor (`tests/music_engine2.test.mjs`) — 37/37

```
✅ Lê todas as escritas de acorde testadas — todas
✅ Distingue sétima maior de menor (CM7 ≠ Cm7)
✅ Silêncio é reconhecido sem confundir com Dó maior
✅ Devolve nomenclatura alternativa — CM7,CΔ7,Cma7
✅ Motor gera posições para os 228 acordes — 684 posições · problemas: nenhum
✅ Gera em afinações alternativas (Drop D) — 0,0,4,2,3,2 | 0,0,4,2,3,-1
✅ Nenhuma posição usa cordas a mais nem dedos a mais
✅ Validador rejeita nota fora do acorde — notas fora do acorde: F
✅ Validador assinala inversões (baixo ≠ fundamental)
✅ Todas as posições válidas da base de dados passam no validador — nenhum problema
✅ Todos os acordes da biblioteca têm pelo menos uma posição tocável — 228/228
✅ Posições que falharam a validação ficam marcadas, não apagadas em silêncio — 27 marcadas
✅ Lê MusicXML com tablatura — 4 compassos, afinação E2 A2 D3 G3 B3 E4
✅ Lê repetições do ficheiro — [{"fromBar":1,"toBar":4,"times":2}]
✅ Lê .mxl (ZIP com MusicXML) — score.musicxml
✅ Tablatura do ficheiro usa exatamente as cordas e trastes do ficheiro — 16 notas
✅ Posições calculadas produzem a mesma altura das notas do ficheiro — 16 notas
✅ Nota impossível na afinação é assinalada em vez de inventada
✅ Técnicas do ficheiro são lidas (hammer-on)
✅ Todas as notas do arranjo pertencem ao acorde da barra — 88 notas
✅ Transposição preserva a qualidade e o baixo — Cm7/A#
✅ Conjunto de notas transposto = conjunto original deslocado — 132 transposições
✅ Acorde desconhecido devolve null em vez de inventar
```

## 2. API (`tests/music_api.test.mjs`) — 47/47

```
✅ Biblioteca de acordes exige sessão
✅ Posições guardadas na base de dados — 684 posições válidas
✅ Ritmos persistidos — 7 padrões
✅ Todos os ritmos declaram a sua origem — 7/7
✅ Importa fretflow-exercicio-tab.musicxml (201) — 4 compassos
✅   tablatura classificada como source-tab
✅ Importa fretflow-exercicio.musicxml (201) — 4 compassos
✅   tablatura classificada como computed-positions
✅   MusicXML servido para notação (OSMD)
✅ Ficheiro que não é MusicXML é recusado (415)
✅ Arranjo avisa que não é transcrição
✅ Acorde inexistente no arranjo não inventa notas
✅ Sem sessão não há acesso às partituras (401)
✅ Definições de prática são guardadas e voltam a ser lidas
✅ Ritmo inválido é recusado
```

## 3. Interface (`tests/ui_music_v2_test.py`) — 45/45

```
✅ Biblioteca com 228 acordes e diagramas
✅ Filtro por qualidade (maj7 → 24) e pesquisa
✅ Detalhe com construção, intervalos, «também escrito» e 3 posições
✅ Diz que a posição não é a da gravação
✅ Mudar de afinação recalcula as posições (Standard → Drop D)
✅ Lista músicas como fonte de progressão
✅ Mostra a progressão como linha de acordes — C G Am F
✅ Identifica a origem dos acordes e avisa que os tempos foram atribuídos
✅ Mostra o acorde atual e o seguinte
✅ Transpor +1 atualiza a progressão — C# G# A#m F#
✅ Avisa que a progressão foi transposta
✅ Posição alternativa pode ser escolhida — 2 · Pestana na 3ª casa
✅ Padrão de ritmo visual com passos e acentos — 4 passos · 4 acentos
✅ Ritmo declarado como sugestão
✅ Reprodução arranca/pára e a animação acompanha o metrónomo
✅ Velocidade pode ser mudada
✅ Tablatura desenhada a partir do MusicXML e identificada como vinda da fonte
✅ Marca a repetição do ficheiro — repetição: 1–4 ×2
✅ Ficheiro sem tablatura é marcado como posições calculadas
✅ Partitura desenhada com OpenSheetMusicDisplay
✅ Zoom da tablatura funciona
✅ Arranjo a partir de acordes marcado como sugestão, com setas de batida
✅ Sem erros de JavaScript nem de consola (computador)
✅ Telemóvel: biblioteca cabe no ecrã — 228 acordes, excesso 0 px
✅ Telemóvel: novos ecrãs na barra de navegação
✅ Telemóvel: tablatura deslizável, sem erros de JavaScript
```

## 4. Registo do que falhou e foi corrigido nesta fase

| Falha | Causa | Correção |
| --- | --- | --- |
| `C G Am F` aparecia `A` maior | sufixos comparados em lowercase | mapa sensível a maiúsculas; `lookupQuality` |
| Cordas trocadas na tablatura | corda 1 = grave no parser | 1 = aguda, `total - index` |
| `/scores/:id/xml` dava erro | query de permissão mal parametrizada | query corrigida, 200 confirmado |
| Música criada pela API não aparecia em `/progressions` | `ctx.request` sem CSRF | login via `ctx.request` + `X-CSRF-Token` |
| `.tab-scroll` ilegível (46 px por compasso) | largura de compasso fixa | 128 px por compasso, cordas com contraste |
| Ecrãs novos inalcançáveis no telemóvel | barra inferior com 5 entradas | 7 entradas com deslize horizontal |

Limitações (sem extração de áudio de plataformas, PDF/imagem não lidos, posições
calculadas ≠ digitação original, ritmos como sugestão): `docs/FASE-6-GUITARRA.md`.
