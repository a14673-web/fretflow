# Etapas 0 e 1 — fundação e identificação automática (implementadas)

Publicado no mesmo endereço: **https://fretflow-uzih.onrender.com**
Mesmo servidor, mesma base de dados (Neon), mesma autenticação. **Nenhum dado existente foi alterado.**

## O que passou a existir

### 1. Fundação (Etapa 0)
- Migração **`003_music_engine.sql`** (aditiva): `sources`, `music_artists`, `music_works`,
  `music_recordings`, `external_ids`, `source_search_cache`, `work_chords`, `work_scores`,
  `analysis_jobs`, `analysis_results`, `playback_state`, `source_requests` — mais
  `songs.music_work_id` (NULL nas músicas actuais, que continuam a comportar-se exactamente igual).
- Migração **`004_recording_year.sql`** (aditiva): `music_recordings.first_release_year`.
  Existe porque a MusicBrainz devolve datas parciais ("1994") e o PostgreSQL não aceita isso
  numa coluna `date`. Ficou numa migração nova porque **a 003 já estava aplicada** — migrações
  aplicadas não se reescrevem.
- **7 fontes** registadas com licença e a marca `commercial_ok`:
  `musicbrainz` (CC0/Dados abertos) · `chordonomicon` (CC BY-NC 4.0, **não comercial**) ·
  `openscore-lieder` (CC0) · `mutopia` (PD/CC) · `guitarloot` (livre com crédito) ·
  `user` (fornecido pelo utilizador) · `fretflow` (interno).
- `GET /api/sources` devolve a lista, as atribuições e um aviso com as fontes não comerciais.

### 2. Identificação (Etapa 1)
- `GET /api/catalog/search?q=…&artist=` — identifica obra/gravação na MusicBrainz e devolve
  candidatos **pontuados**, com `best`, `margin`, `ambiguous` e `versions`.
- `GET /api/catalog/recordings?q=` e `GET /api/catalog/works?q=` — pesquisas directas.
- `GET /api/catalog/entries/:id` — ficha de obra por id local **ou** MBID, com gravações e
  (quando existirem) acordes com a sua fonte e licença.
- `GET /api/catalog/recordings/:mbid/work` — resolve a obra de uma gravação **a pedido**,
  porque a pesquisa da MusicBrainz não devolve relações com a obra; 1 pedido, depois fica em base.
- `GET /api/catalog/status` — saúde da fonte, cooldown actual, pedidos nas últimas 24 h e política.

### 3. Regras da fonte respeitadas por construção
- **User-Agent identificativo** (`FretFlow/2.0 (+https://fretflow-uzih.onrender.com)`), com versão e contacto.
- **Uma fila única por fonte**: nunca há dois pedidos em paralelo e há intervalo mínimo
  (1100 ms por omissão; configurável por `FF_MB_MIN_INTERVAL_MS`).
- **503/429 não são insistidos**: activam *cooldown* de 60 s e devolvem `503 degraded` com
  `retryAfterMs`. A interface mostra "a fonte está a abrandar" em vez de um erro genérico.
- **Cache persistente** (`source_search_cache`, 30 dias): repetir uma pesquisa não gasta quota.
- **Tudo auditável**: cada pedido vai para `source_requests` (url, estado, latência).

### 4. Na interface (pesquisa)
Em `/search`, abaixo dos resultados internos, aparece **«Catálogo musical»**:
resultados reais com artista, ano e duração, a etiqueta *identificada* no melhor candidato,
aviso quando a margem é pequena, o número de versões da mesma obra, atribuição
*(MusicBrainz, CC0)* e o botão **Adicionar**, que cria a música na biblioteca já **ligada à obra**
(`songs.music_work_id`). Se a música já existir, o botão passa a "na biblioteca" em vez de dar erro.

**Ponderação usada na identificação** (explicável, sem caixa negra):
`0,45 × semelhança do título + 0,25 × artista indicado + 0,15 × pontuação da fonte + 0,10 × artista que segues + 0,05 × nº de edições`.
Duas gravações da mesma obra do mesmo artista contam como **versões**, não como ambiguidade.
Se o melhor candidato é de um artista que segues e o rival não, a escolha é dada como decidida.

## Testes executados

| Suite | Resultado |
| --- | --- |
| `tests/run-music-engine-tests.sh` (novo) | **42/42** |
| `tests/run-api-tests.sh` (regressão) | **38/38** |
| `tests/run-discovery-tests.sh` (regressão) | **26/26** |
| `tests/ui_music_engine_test.py` (novo, Chromium) | **12/12**, 0 erros de consola |

O teste do motor usa uma **MusicBrainz falsa local** (`tests/fake-musicbrainz.mjs`) que imita a
API real — incluindo o facto de a pesquisa **não** trazer relações com a obra — e uma base de
dados descartável. Não gasta quota real e não depende da rede.

Cobre: migração aplicada e acordes antigos intactos · 7 fontes com licença · 401 sem sessão ·
identificação com margem · versões ≠ ambiguidade · artistas seguidos a mudar a escolha ·
503 tratado sem inventar resultados · cooldown · cache a evitar pedidos · datas parciais ·
obra resolvida a pedido e depois em cache · persistência no PostgreSQL · regressões de biblioteca,
feed e pesquisa interna.

Capturas: `tests/screens/motor-pesquisa.png`, `tests/screens/motor-pesquisa-adicionada.png`.

## Verificação em produção

- `psql` na Neon: `003_music_engine.sql` e `004_recording_year.sql` aplicadas;
  `users`, `songs`, `artist_links` com as mesmas contagens de antes (cópia de segurança em
  `backups/data-20261226-1510/`, 23 ficheiros CSV + `_CONTAGENS.txt`).
- Pesquisa real desde o ambiente de desenvolvimento: `wish you were here` → Pink Floyd (1975);
  `smells like teen spirit` → **Nirvana** (o artista seguido desempata contra as capas).

## Notas operacionais honestas

1. **O IP deste ambiente de desenvolvimento foi limitado pela MusicBrainz** durante os testes, por
   eu ter feito pedidos em rajada antes de o limitador existir. O erro foi tratado como devia
   (503 + mensagem clara), mas serve de aviso: em produção o IP é o do Render e é **partilhado**
   com outros serviços. Se a MusicBrainz limitar esse IP, a app degrada com aviso — não parte.
   O cache reduz muito a exposição.
2. **A pesquisa da MusicBrainz não devolve a obra nem a letra**: só a consulta directa da gravação
   o faz. Por isso a obra é resolvida a pedido, e não em cada pesquisa (custaria 1 pedido por
   resultado).
3. **Sem acordes ainda.** A Etapa 2 (Chordonomicon, CC BY-NC 4.0, com atribuição) é a próxima e é
   o que transforma identificação em algo tocável. Nenhuma obra mostra acordes hoje: a ficha diz
   explicitamente que não tem dados, em vez de inventar.
4. **Spotify e YouTube continuam fora**, como decidido.

## Próximo passo (Etapa 2)

Importador do Chordonomicon (ficheiro local, carregado à parte, fora do repositório) indexado por
ISRC/ID, `work_chords` com `source_id`, `license`, `confidence` e `method`, e na página da obra a
secção «Progressão» com atribuição visível e botão de correção manual.
