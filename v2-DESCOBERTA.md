# FretFlow v2 — descoberta musical

Publicado no **mesmo endereço**: https://fretflow-uzih.onrender.com
Mesmo servidor (Render), mesma base de dados (Neon), mesma conta. **Nada foi apagado nem reiniciado.**

Migrações aplicadas em produção: `001_init.sql` (10:57) → `002_discovery.sql` (12:58). Ambas aditivas.
Dados verificados depois do deploy: `users=1`, `profiles=1`, e os **5 artistas** que tinhas escrito
à mão (Guns N' Roses, Pink Floyd, Nirvana, Metallica, Radiohead) foram **reconhecidos no catálogo**
automaticamente, com slug real.

---

## O que mudou

### 1. Artistas e músicas passam a ser reconhecidos (Prioridade 1)
- O campo livre de artistas foi substituído por **pesquisa com resultados reais**: escreves, aparecem
  sugestões do catálogo, escolhes. O artista fica ligado com slug, géneros, país e época.
- Se não existir, podes guardar como **registo manual** — marcado com `○` em vez de `●`. Os manuais
  nunca são apresentados como reconhecidos nem geram sugestões de obras.
- O mesmo princípio nas músicas: **A Minha Música → Adicionar música → Pesquisar no catálogo**. A obra
  é ligada por `catalog_song_id`, e título/artista/técnicas/acordes vêm do catálogo (nada inventado).
  O separador «Registo manual» continua para o que não existe no catálogo.
- Um artista inventado é **recusado com 422** — o servidor valida contra o catálogo (testado).

### 2. Motor de recomendações que usa mesmo o que escolhes
Cada sugestão tem uma razão escrita. Pesos reais no código (`server/src/routes/feed.js`):
artista seguido **+12**, artista semelhante **+6**, artista já na biblioteca **+5**, género preferido
**+4**, dificuldade dentro do nível **+5**, acordes que já tocas até **+4**, técnicas conhecidas **+2**.
Penaliza obras acima do nível e **exclui** tudo o que dispensaste nos últimos 120 dias.

Pesquisas e visitas contam como sinal fraco (`interest_events`: search=1, view=1, select=3,
add-library=4, dismiss=−2) — uma pesquisa não é um favorito.

### 3. Início ao estilo descoberta
Linhas horizontais com capas: **Feito para ti**, **De \<artista que segues\>**, **Artistas semelhantes**,
**Continua a aprender**, **Riffs para aprender**, **Solos e estudos**, **Músicas completas**,
**Ao teu nível**, **Coleções**, **Ritmos**. As ferramentas passaram para um botão discreto no topo.

### 4. Páginas de artista e de obra
- **Artista**: capa, descrição, géneros, época, país, obras, riffs, solos, técnicas usadas, artistas
  semelhantes e botão **Seguir** (que altera imediatamente o feed).
- **Obra**: acordes com **diagramas clicáveis**, capotraste, tonalidade, BPM, técnicas, tablatura
  quando existe, explicação de **como a dificuldade foi calculada** e notas pessoais.

### 5. Três categorias separadas
`/songs-catalog` (músicas completas), `/riffs`, `/solos` — com filtro por texto e por género.
Riffs famosos aparecem com metadados reais e **sem tablatura** (obra protegida): a página diz isso
em vez de inventar. Exercícios originais do FretFlow têm tablatura completa e tocável.

### 6. Ritmos e dedilhados com setas
9 padrões (batida 4/4, contratempo, valsa, shuffle de blues, arpejo 6/8, arpejo 3/4, Travis picking,
colcheias em palm mute, galope). Cada um com **setas ↓ ↑ X**, acentuação, andamento ajustável,
**reprodução sonora real** (ruído filtrado por Web Audio) e **animação sincronizada** com o passo ativo.
Dedilhados mostram `p i m a` (polegar/indicador/médio/anelar), não setas.

### 7. Dificuldade automática
`server/src/lib/difficulty.js` calcula um nível 1–5 a partir de: número/qualidade dos acordes, pestanas,
extensões, técnicas, BPM, tipo (solo/riff), secções, capotraste, afinação e variante
(original/acústica/simplificada). Devolve **fatores legíveis**, **confiança** e a **base usada**.
Regra dura: **sem acordes nem andamento, devolve «por determinar»** — nunca inventa.
A tua avaliação pessoal (`songs.difficulty`) continua separada e identificada.

### 8. Pesquisa global, notas e coleções
- `/search`: artistas, músicas, riffs, solos, acordes, escalas, ritmos, exercícios e a tua biblioteca,
  agrupados e selecionáveis; seguir um artista a partir dos resultados.
- Notas pessoais em obras, riffs, solos, acordes, exercícios, sessões, lições e ritmos (tabela
  `content_notes`, com RLS).
- 8 coleções editoriais + 2 dinâmicas («Dos artistas que segues», «O que estás a aprender»).

---

## Testes executados (reais, não declarados)

| Suite | Resultado | Onde |
| --- | --- | --- |
| API + PostgreSQL (existente) | **38/38** | `tests/run-api-tests.sh` |
| Descoberta v2 (nova) | **26/26** | `tests/run-discovery-tests.sh` |
| Interface (Chromium) | 0 erros de runtime e de consola | `tests/ui_v2_test.py` |

Cobrem, entre outros: pesquisa de artistas, seguir/remover, recusa de artista inventado, separação
manual/recognizado, feed a citar o artista seguido, adicionar obra do catálogo, duplicado → 409,
dificuldade calculada vs «por determinar», obra protegida sem tablatura, ritmos com direções válidas,
notas, pesquisa global, página de artista, coleções, dispensa de sugestão a desaparecer do feed,
persistência confirmada por `psql`, e persistência após novo login.

Capturas: `tests/screens/v2-inicio.png`, `v2-artista.png`, `v2-obra.png`, `v2-pesquisa.png`,
`v2-ritmos.png`, `v2-musica.png`, `v2-definicoes-artistas.png`, `v2-movel.png`.

---

## O que ainda NÃO está feito (sem rodeios)

1. **Análise de áudio / importar MP3, WAV, M4A** — não implementado. É a peça maior que falta das
   funcionalidades de referência: exigiria decodificação no browser, deteção de acordes (modelo
   polifónico) e alinhamento de batida. Não prometo datas.
2. **Ligação a vídeos (YouTube)** — não implementada; implicaria iframes externos e quebra da CSP atual
   (`default-src 'self'`). Só fará sentido com consentimento explícito sobre o embed.
3. **Loop de secção com áudio** — existe loop de tablatura/partitura e loop de metrónomo, não de áudio
   gravado.
4. **Tablatura de obras protegidas** — deliberadamente ausente. Só entra material de domínio público,
   original ou fornecido por ti.
5. **Catálogo**: 37 artistas, ~150 obras, 10 riffs famosos, 4 originais com tablatura, 9 ritmos. É um
   ponto de partida curado — não é um catálogo exaustivo, e não invento o que falta.
6. **Preferências de aprendizagem do questionário** — os campos existem no perfil (`main_goal`,
   `struggles`), mas o feed só usa nível, géneros, artistas, biblioteca, competências e feedback.

## Sugestões de próximo passo (por ordem de impacto)

1. **Análise de áudio local** (deteção de acordes + batida) com níveis de confiança e correção manual —
   é o que mais aproxima o FretFlow da referência que indicaste.
2. **Importar ligações de vídeo** com lista de permissões e aviso de privacidade.
3. Ampliar o catálogo (mais artistas portugueses e mais peças de domínio público com tablatura).
4. Questionário inicial em passos, já com o novo seletor de artistas e de músicas.
