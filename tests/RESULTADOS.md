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
