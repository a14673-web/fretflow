# FretFlow 2.0 — auditoria e arquitetura do motor musical automático

**Documento de proposta. Nada foi alterado no projeto nesta fase.**
Última verificação de fontes: **25 de dezembro de 2026**. Projeto auditado: commit `365e6ce`, em produção em https://fretflow-uzih.onrender.com

---

## 0. Veredicto em três linhas (leitura honesta antes de tudo)

1. **Identificar** qualquer música e ir buscar **metadados, versões, artistas, relações, estrutura e progressões de acordes** de forma automática e legal: **é possível**, com MusicBrainz + um conjunto de dados de progressões licenciado.
2. **Tablatura nota-a-nota e partitura de músicas comerciais**: **não existe fonte legal utilizável por nós.** A Ultimate Guitar tem licenças com editoras e já ameaçou juridicamente quem raspa; a Songsterr não tem API pública; a MuseScore fechou a API. Qualquer promessa de "tablatura automática de qualquer música" seria falsa ou ilegal.
3. **Áudio**: o único caminho legal e tecnicamente defensável é analisar **áudio que o utilizador já possui** (ficheiro dele, ou gravação dele a tocar), no próprio browser. Analisar o áudio de um vídeo do YouTube é proibido pelas políticas da Google — não é uma questão de dificuldade técnica, é proibição explícita.

O resto do documento mostra como fazer o máximo dentro destas três frases.

---

## 1. Auditoria técnica do FretFlow atual

### 1.1 O que existe (verificado no código e na base de dados)

| Camada | Situação real |
| --- | --- |
| Frontend | React 18.3 + Vite 5 + TypeScript 5.5, 27 páginas/componentes, ~13 475 linhas no total do projeto. Sem router externo de dados, sem `react-query` — `lib/api.ts` + `lib/store.tsx`. |
| Backend | Express 5 em ESM puro, 14 ficheiros de rotas, 4 libs (`activity`, `artistLinks`, `difficulty`, `http`). Dependências mínimas: `pg`, `express`, `cookie-parser`, `cors`, `bcryptjs`. |
| Base de dados | PostgreSQL 18.7 na **Neon**, 20 tabelas + `artist_links`, `interest_events`, `content_notes`. Migrações versionadas (`001_init.sql`, `002_discovery.sql`) — **aditivas**, sem `DROP`. |
| Autenticação | Sessão única de proprietário, `auth_sessions` + CSRF por `X-CSRF-Token` + `Origin`. Sem registo público. |
| Conteúdo musical | 181 acordes com 323 posições verificadas (`chords.positions` jsonb), catálogo curado em `server/src/content/artists.mjs` (37 artistas, ~150 obras, 9 ritmos, 10 riffs só com metadados). |
| Áudio | **Sintetizado no cliente** (`lib/audio.ts`, Web Audio API): palheta por harmónicos, metrónomo, clique. Nenhum ficheiro de áudio é servido ou guardado. |
| Notação | `TabView` + `TabEditor` próprios (ASCII/tablatura), cursor e loop. Sem MusicXML. |
| Publicação | Dockerfile multi-stage (`node:20-bookworm-slim`), deploy no Render free (512 MB / 0,1 CPU, hiberna aos 15 min), `render.yaml` no repositório. |
| Segurança | CSP **`default-src 'self'`** em todas as diretivas (com `img-src https:`, `media-src 'self' blob:`). Isto é relevante: qualquer fonte externa obriga a mexer no CSP. |

### 1.2 O que se reutiliza tal e qual

- **Modelo de conteúdo por obra + variante** (`songs.catalog_song_id`, `content_kind`, `*_verified`): já distingue confirmado de estimado. É exatamente o que um motor automático precisa.
- **`difficulty.js`**: regra de evidência (sem acordes nem andamento → "por determinar"). Manter como autoridade única da dificuldade, e alimentá-la com dados novos.
- **`CatalogPicker.tsx`** (pesquisa → seleção, nunca texto livre) e o padrão `●` reconhecido / `○` manual.
- **`artistLinks.js`**: ligação automática de artistas em texto livre ao catálogo — o mesmo padrão serve para músicas antigas.
- **`chords` (181 acordes, posições verificadas)** e **`shared/music.mjs`**: base para o Guitar Arrangement Service (formas, transposição, capotraste, inversões).
- **`lib/audio.ts` + Metronome + TabView**: o Practice & Playback Service já existe a 80% (falta velocidade variável e loop por secção, ambos pequenos).
- **Token bucket e cache**: não existe. É a peça nova mais importante do lado do servidor.
- **`content_files`** (com `json_content`, `fidelity`): já é o sítio certo para guardar MusicXML/ASCII fornecidos pelo utilizador, sem criar tabelas paralelas.

### 1.3 O que tem de mudar

| Alteração | Porquê | Risco |
| --- | --- | --- |
| CSP: adicionar `connect-src` (se o cliente falar com APIs externas), `worker-src 'self' blob:`, `script-src 'self' 'wasm-unsafe-eval'`, `frame-src https://www.youtube-nocookie.com` | análise em Web Worker + WASM + (opcional) embed do YouTube | **Alto** se feito de uma vez. Fazer por etapas, com o CSP a permitir apenas o que cada etapa precisa. |
| Novo `server/src/services/` com 10 módulos | pedido explícito de modularidade | Baixo — código novo, sem alterar rotas existentes |
| Novo `server/src/routes/sources.js` e `analysis.js` | estado de análise, quota, licenças | Baixo — rotas aditivas |
| Migração `003_music_engine.sql` | tabelas novas | Baixo — só `CREATE TABLE IF NOT EXISTS` + índices |
| `songs.js`: aceitar `musicWorkId` além de `catalogSongId` | biblioteca atual continua válida; obras novas vêm de MBID | Médio — testar os 38 testes de API e os 26 de descoberta |
| Docker com Python | **só se** houver análise no servidor. Recomendação: **não** | Ver §6 — 512 MB e 0,1 CPU não aguentam Essentia/librosa com modelos |

---

## 2. Diagrama da arquitetura proposta

Ficheiro vetorial: **`docs/arquitetura-motor-musical.svg`** (abre no visualizador). Versão em texto:

```
┌─ 1 · NAVEGADOR ────────────────────────────────────────────────────────────┐
│ Pesquisar qualquer música │ Página da obra │ Praticar │ Worker WASM │ YT opt │
└───────────────┬───────────────────────────────────────────┬───────────────┘
                │ fetch relativo /api/*                     │ 100% local
┌─ 2 · API FRETFLOW (Express 5 · sessão única · CSRF) ───────┼───────────────┐
│ /discover  /feed  /me  /songs  /analysis(novo)  /sources(novo)             │
└───────────────┬────────────────────────────────────────────┘
┌─ 3 · SERVIÇOS ─┴────────────────────────────────────────────────────────────┐
│ 1 Catalog      2 Identification   3 Data Discovery   4 Audio Analysis      │
│ 5 Chord Recog. 6 Rhythm Analysis  7 Guitar Arrangement 8 Tab & Score       │
│ 9 Practice & Playback            10 Recommendation                         │
└───────────────┬────────────────────────────────────────────────────────────┘
┌─ 4 · FONTES ──┴────────────────────────────────────────────────────────────┐
│ MusicBrainz   AcoustID   Spotify(opt)   Chordonomicon   OpenScore/Mutopia  │
│ YouTube embed (opt)                                                        │
└───────────────┬────────────────────────────────────────────────────────────┘
┌─ 5 · POSTGRESQL (Neon, o mesmo) ───────────────────────────────────────────┐
│ catálogo espelhado │ dados musicais │ análise │ prática │ utilizador intacto │
└────────────────────────────────────────────────────────────────────────────┘
```

**Princípio estrutural:** cada serviço expõe uma função `run(...)` pura (entrada → saída + `provenance`), e nunca escreve na base de dados. Quem escreve é o *Data Discovery Service*, que valida licença e confiança antes. Assim os serviços testam-se com fixtures, sem rede.

### Contratos (assinaturas reais propostas)

```js
// 1. catalog:  upsertArtist(mbArtist) -> {id, slug}
//              upsertWork({mbWorkId, title, artistId}) -> {id}
//              upsertRecording({mbRecordingId, workId, isrcs}) -> {id}
// 2. identify: identify({q, artistHint}) -> {
//              candidates: [{workId|null, mbWorkId, mbRecordingId, title, artist,
//                            score, margin, source}], ambiguous: bool }
// 3. discover: ensureData(workId) -> {
//              chords: {value|null, source, license, confidence, method},
//              sections, bpm, key, score, missing: ['tab','audio'] }
// 4. audio:    analyse(pcmFloat32, sampleRate) -> {bpm, bpmConfidence, key, keyConfidence,
//              sections[], method:'basic-pitch|chroma'}
// 5. chords:   recognise(chromaFrames, beatGrid) -> [{start, end, label, confidence}]
// 6. rhythm:   analyse(onsets, bpm, meter) -> {meter, pattern:['down','up','mute',...],
//              confidence}
// 7. arrange:  arrange(progression, {capo, tuning, level}) -> {
//              shapes:[{chord, positions[], barre, difficulty}], transposedKey }
// 8. score:    render(musicxml | ascii) -> {svg|null, ascii|null, source, license}
// 9. practice: state machine {playing, tempoPct, loopA, loopB, position}
// 10. recommend: rank(candidates, signals) -> [{item, score, reason}]  (já existe em feed.js)
```

---

## 3. Fontes e tecnologias — avaliação com documentação real

### A. MusicBrainz — **usar como espinha dorsal**

- **API real**: `https://musicbrainz.org/ws/2/` — `recording`, `work`, `artist`, `release`, `release-group`, com `inc=` para relações. JSON via `fmt=json` ou `Accept: application/json`.
- **Sem chave de API**, mas **User-Agent identificativo obrigatório** (`Applicação/versão ( contact )`). User-Agents anónimos (`python-urllib`, `Java`, axios por omissão) são bloqueados.
- **Limite: 1 pedido/segundo por IP** (média). Ultrapassar → **HTTP 503 para todos** os pedidos, não só o excedente. Há também limite de ~50/s por User-Agent e 300/s global, e proibição de "acordar às 03:00" para varrer em massa.
- **Entidades e IDs persistentes**: MBID de artista, *release group*, *release*, *recording* e — crucial para nós — **`work`** (a composição), que é a entidade correta para acordes e tonalidade, distinta da gravação. Relações: membros de banda, artista de uma obra, versões/cover, medleys.
- **Consequência de arquitetura**: o servidor tem de ter **um único token bucket global** e **cache persistente** (`music_*` + `external_ids`). Uma pesquisa de utilizador pode custar 2 pedidos ⇒ 2 segundos. Com cache, a segunda é instantânea. Já temos Neon para isso; o que não podemos é chamar MusicBrainz a cada render.
- **Limitação honesta**: MusicBrainz não tem acordes, BPM, tonalidade nem tablatura. Dá **identidade**, não **música**.

### B. Spotify Web API — **opcional, e provavelmente dispensável**

- Estado em dezembro de 2026: o "Development Mode" passou a **Personal tier**: exige **conta Spotify Premium no proprietário**, **um Client ID**, **proprietário + até 5 utilizadores** autorizados, e **subconjunto de endpoints**. Terminologia e regras mudaram em fev./jul./dez. 2026.
- **`GET /v1/search`** continua disponível (com `limit` máximo 10 no tier pessoal); **`GET /v1/tracks/{id}`** e vários metadados continuam.
- **`/v1/audio-features` e `/v1/audio-analysis` foram retirados** a 27 nov. 2024 para apps novas e de development mode (403). **Não há substituto oficial.** Não planear nada em cima disto. A documentação destes endpoints proíbe ainda usar conteúdo Spotify para treinar modelos de IA — respeitado por desenho: nunca treinamos nada com dados Spotify.
- Para o FretFlow, o único valor seria **ISRC/ID de catálogo** para cruzar com conjuntos de dados de acordes, e metadados alternativos. O **MusicBrainz já dá ISRC** e não exige Premium. Recomendação: **fase 6, opcional, desligado por omissão**. Sem ele o produto funciona.

### C. Essentia — **tecnicamente excelente, licença e ambiente problemáticos**

- Biblioteca C++/Python com `RhythmExtractor2013` (BPM), `Key`/HPCP (tonalidade), `ChordsDetection`, `ChordsDetectionBeats`, `HPCP`, `LoudnessEBUR128`. É o que de melhor existe em código aberto para MIR.
- **Licença: AGPLv3** (Essentia e `essentia.js`). Servir um serviço de rede com código AGPL cria obrigação de disponibilizar o código correspondente aos utilizadores. Num projeto pessoal é irrelevante na prática; juridicamente é uma decisão consciente, não um detalhe.
- **essentia.js 0.1.3 (2022) está sem manutenção ativa**; corre em WASM no browser e devolve vectores que têm de ser libertados com `.delete()` senão a memória cresce.
- **No servidor atual é inviável**: Render free = **512 MB e 0,1 CPU**, sem workers nem cron gratuitos. Essentia/librosa com modelos de tempo (os tais 3 modelos 30–286 BPM) não cabem com margem, e a análise de uma música de 4 minutos num CPU fraccionado conta-se em dezenas de segundos a minutos — com o serviço a hibernar aos 15 minutos de inatividade, cada análise seria um cold start.
- **Veredicto**: Essentia **no cliente** é possível, mas só como alternativa a uma implementação própria; a combinação "AGPL + sem manutenção + WASM de 2,5 MB" faz dela a opção *segunda*, não a primeira.

### D. YouTube — **só leitor incorporado, e com condições rígidas**

As políticas de programador da YouTube API Services proíbem, textualmente: descarregar/guardar/armazenar cópias dos conteúdos audiovisuais; **separar, isolar ou modificar as componentes áudio e vídeo**; reprodução em segundo plano (player não visível); e modificar ou bloquear qualquer parte do player. Isto mata três ideias bonitas:

- "extrair o áudio do vídeo para analisar" → proibido;
- "tocar só o áudio com o player escondido" → proibido;
- "sincronizar a tablatura automaticamente com o vídeo" → implicaria analisar o áudio do player, logo proibido.

O que **é** permitido: um **leitor incorporado visível**, com controles padrão, sem paywall nem ações obrigatórias, e a app a acrescentar valor real. Sincronização possível: **manual** (o utilizador marca "a música começa aqui" ou ajusta um *offset* de ms), e o nosso metrónomo/cursor seguem o BPM que *nós* conhecemos. É menos mágico, é legal, e na prática funciona bem para praticar.

Nota adicional: o embed tem custos de privacidade (o player comunica com a Google mal carrega). Por isso: **desligado por omissão e atrás de um botão explícito**, com `youtube-nocookie.com`.

### E. Outras fontes de acordes, tablaturas e partituras

| Fonte | O que é verdade | Veredicto |
| --- | --- | --- |
| **Ultimate Guitar** | Tem licenças com editoras (Sony/ATV, EMI, Hal Leonard, Alfred…), e não tem API pública. A empresa já contactou autores de *scrapers* a declarar a prática ilegal. Os ToS proíbem reproduzir o conteúdo fora do serviço. | **Proibido.** Não raspar. Nenhum "wrapper" tipo Parse/RapidAPI altera a licença da fonte. |
| **Songsterr** | Sem API pública (a antiga documentação dá 404); produto por subscrição. | **Não utilizável.** |
| **Hooktheory** | API **oficial** limitada a *Trends*: `GET /trends/nodes` e `GET /trends/songs` (probabilidades de acordes, não letras/tabs), Bearer token obtido com conta, 10 pedidos/10 s, token de ~1 h. Os dados de TheoryTab por secção **não** estão na API oficial. | Útil mais tarde para *sugestões* de progressão; **não** é fonte de conteúdo por música. |
| **Chordify / Soundslice / MuseScore** | Chordify bloqueia acesso automatizado; MuseScore fechou a API a terceiros; Soundslice é um editor, não uma API de catálogo. | **Não utilizáveis** como fonte automática. |
| **Chordonomicon** (`arXiv:2410.22046`) | Conjunto de dados de **679 807 progressões de acordes** com estrutura (Intro/Verse/Chorus/…), género, data de lançamento e **IDs Spotify** (440 284 faixas). Sem áudio, sem letras, sem títulos. Formato FHO/Harte. **Licença CC BY-NC 4.0** (não comercial, com atribuição). | **A melhor peça disponível.** Cobre exactamente o que falta ao MusicBrainz. Limitações: só acordes (sem tablatura, sem dedilhado), não comercial, e derivado de páginas de acordes da UG — o que exige uma nota de risco jurídico honesta (§8). |
| **OpenScore Lieder** | 1 200+ canções do séc. XIX, **CC0**, MusicXML descarregável do GitHub. | **Utilizável e integrável.** Clássico, não pop. |
| **Mutopia Project** | 2 124 peças, domínio público / CC BY / CC BY-SA, LilyPond + MIDI (MusicXML por conversão). | Utilizável (conversão a fazer do nosso lado). |
| **GuitarLoot** | Arranjos de guitarra clássica (Dowland, Holborne…) em MusicXML/MIDI/PDF, livres com pedido de crédito. | Utilizável para o catálogo de guitarra clássica. |
| **IMSLP** | Enorme, mas sobretudo **PDF digitalizado** (sem notas), licença ficheiro a ficheiro, sem API de lote. | Só como referência manual; nada de varrer. |
| **iTunes Search API** | `previewUrl` de 30 s, ~20 chamadas/min. Mas os termos só permitem usar previews **para promover a loja**, junto a um *badge*, apenas em streaming. | **Não utilizável** para praticar. Descartada. |
| **Deezer API** | Previews de 30 s, sem chave. Mas: criação de apps fechada e **a API pública é descontinuada em janeiro de 2027**. | **Descartada** por obsolescência anunciada. |
| **AcoustID / Chromaprint** | API real com chave de aplicação; **gratuita só para uso não comercial**; **3 pedidos/s**; a partir de **1 jan. 2027** as consultas exigem também a chave do utilizador. Chromaprint é LGPL-2.1. | Utilizável **só** para identificar ficheiros do próprio utilizador. |

### F. OpenSheetMusicDisplay — **usar, mas só para ler MusicXML**

- **Versão atual 3.0.0, publicada a 21 nov. 2026**, no npm, licença **BSD-3-Clause**. Renderiza MusicXML/.mxl para SVG, com `Cursor` (passo a passo), transposição, tablatura a partir de MusicXML, Braille, e `destroy()` para SPAs.
- **Atenção a duas armadilhas reais**: (1) o **playback** (play/pause, loop, metrónomo, mixer) pertence ao **OSMD Extended**, que é pagamento por patrocínio — o FretFlow **não deve depender dele**, e felizmente já tem motor de áudio próprio; (2) desde a 3.0 o `vexflow` vem *dentro* do bundle (7,3 MB em vez de 21 MB), mas continua a ser um peso grande ⇒ **import dinâmico** só na página de partitura.
- Integração com a arquitetura atual: trivial no cliente (componente React com `useEffect` + `destroy()`), e o servidor só serve o MusicXML de `content_files` ou de uma fonte licenciada. Acrescenta `frame`/`worker` nada ao CSP.

---

## 4. Funcionalidades que cada fonte permite (tabela de decisão)

| Necessidade do produto | Fonte | Automático? | Licença / custo |
| --- | --- | --- | --- |
| Identificar artista/obra/gravação e versões | MusicBrainz | **Sim** | grátis, 1 req/s, UA obrigatório |
| Metadados: ano, álbum, ISRC, géneros, membros, semelhantes | MusicBrainz | **Sim** | idem |
| Progressão de acordes + estrutura (verso/refrão) | Chordonomicon (match por ID) | **Sim, quando há correspondência** | CC BY-NC 4.0, atribuição, não comercial |
| Tonalidade e BPM de referência | Chordonomicon (tom) + dados próprios | **Parcial** | — |
| Diagramas de acordes, capotraste, transposição | **já temos** (181 acordes) | **Sim** | interno |
| Dificuldade automática | `difficulty.js` | **Sim** | interno |
| Tablatura nota-a-nota de pop/rock comercial | — | **Não** | não existe fonte legal |
| Partitura (MusicXML) de obras clássicas/PD | OpenScore, Mutopia, GuitarLoot | **Sim** | CC0 / PD / CC-BY |
| Chords/BPM/key de áudio do utilizador | Basic Pitch + chroma própria (cliente) | **Sim, com confiança** | Apache-2.0 + código nosso |
| Identificar que gravação é o ficheiro do utilizador | AcoustID/Chromaprint | **Sim** | grátis não comercial; 3 req/s |
| Reprodução de música comercial | YouTube embed (opcional) | **Só player visível; sem análise** | políticas YouTube |
| Previews de 30 s para praticar | iTunes / Deezer | **Não** | termos proíbem |

---

## 5. Limitações, custos e dependências

### Custos

| Item | Custo | Nota |
| --- | --- | --- |
| MusicBrainz | 0 € | Pedido de identificação obrigatório; sem SLA |
| Chordonomicon | 0 € | CC BY-NC 4.0 — **uso não comercial**; atribuição visível |
| AcoustID | 0 € (não comercial) | Comercial: registo próprio |
| Basic Pitch (TS/ONNX) | 0 € | Apache-2.0, ~230 KB–1 MB |
| OSMD 3.0.0 | 0 € | BSD-3; playback só na versão paga (não usamos) |
| OpenScore / Mutopia / GuitarLoot | 0 € | atribuição por licença |
| Essentia / essentia.js | 0 € | **AGPLv3** — obrigação de publicar código |
| Spotify Web API | 0 € + **Premium** | opcional; sem audio-features |
| Render worker/cron | **7 $/mês** mínimo | só se quisermos análise no servidor em fila |
| Tráfego adicional / banda | 5 GB/mês incluídos | embeds do YouTube consomem do lado do utilizador, não nosso |

**Conclusão de custo: o desenho proposto custa 0 €/mês** e não obriga a sair do plano gratuito, porque a análise pesada corre no dispositivo do utilizador e o servidor só faz pedidos em série com cache.

### Credenciais necessárias

| Fonte | Credencial | Obrigatória? |
| --- | --- | --- |
| MusicBrainz | nenhuma; **User-Agent** com contacto | sim (UA) |
| AcoustID | `client` app key (e, a partir de 2027, chave do utilizador) | só na fase de identificação de ficheiros |
| Spotify | `client_id`/`client_secret` (Personal tier, Premium) | **não** — opcional |
| Hooktheory | utilizador+password da conta → Bearer token 1 h | **não** — só se quisermos sugestões de progressão |
| YouTube | `key` da Data API só se listarmos vídeos; o *embed* não exige chave | **não** |

Todas as chaves ficam em variáveis de ambiente do Render, nunca no frontend (regra já vigente no projeto).

### Limitações do ambiente atual (medidas, não supostas)

- Render free: **512 MB RAM, ~0,1 CPU**, hiberna após **15 min** sem tráfego (arranque ~1 min), **sem workers nem cron gratuitos**, **sem disco persistente**, 750 h/mês por workspace.
- A base de dados é **Neon (externa)** — logo o limite "Postgres free expira em 30 dias" do Render **não nos afecta**.
- CSP fechado (`default-src 'self'`) — qualquer integração externa implica alteração cirúrgica.
- Sem Docker no ambiente de desenvolvimento do Arena ⇒ o Dockerfile só se valida no deploy (já é prática atual).

---

## 6. Modelo de dados proposto (migração aditiva `003_music_engine.sql`)

Nada do que existe é alterado; só se acrescenta. `songs.user_id` continua a ser a biblioteca pessoal.

```sql
-- A. Catálogo espelhado (cache persistente das fontes)
CREATE TABLE IF NOT EXISTS music_artists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid text UNIQUE,                 -- MusicBrainz artist
  name text NOT NULL, sort_name text, country text, era text,
  genres text[], disambiguation text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS music_works (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid text UNIQUE,                 -- MusicBrainz WORK (composição, não gravação)
  title text NOT NULL, artist_id uuid REFERENCES music_artists(id) ON DELETE SET NULL,
  iswc text, first_release_year int, language text,
  fetched_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS music_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid text UNIQUE, work_id uuid REFERENCES music_works(id) ON DELETE CASCADE,
  title text NOT NULL, duration_ms int, isrcs text[],
  variant text CHECK (variant IN ('original','acoustic','live','simplified','cover')),
  fetched_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS external_ids (          -- pontes entre fontes
  entity_type text NOT NULL, entity_id uuid NOT NULL,
  source text NOT NULL, external_id text NOT NULL,
  PRIMARY KEY (entity_type, entity_id, source, external_id)
);

-- B. Dados musicais com proveniência obrigatória
CREATE TABLE IF NOT EXISTS sources (
  id text PRIMARY KEY,              -- 'musicbrainz','chordonomicon','openscore','user','fretflow'
  label text NOT NULL, url text,
  license text NOT NULL,            -- 'CC0','CC-BY-NC-4.0','PD','internal','user-provided'
  commercial_ok boolean NOT NULL DEFAULT false,
  attribution text, notes text
);
CREATE TABLE IF NOT EXISTS work_chords (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id uuid REFERENCES music_works(id) ON DELETE CASCADE,
  recording_id uuid REFERENCES music_recordings(id) ON DELETE SET NULL,
  source_id text REFERENCES sources(id),
  key_name text, bpm int, capo int, tuning text DEFAULT 'EADGBE',
  meter text, structure jsonb,      -- [{name:'verse 1', bars:8, chords:[...]}]
  chords jsonb NOT NULL,            -- [{start,end,label,confidence}]
  confidence numeric CHECK (confidence BETWEEN 0 AND 1),
  method text,                      -- 'dataset','manual-chroma','basic-pitch'
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (work_id, recording_id, source_id)
);
CREATE TABLE IF NOT EXISTS work_scores (          -- MusicXML e ASCII licenciados
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id uuid REFERENCES music_works(id) ON DELETE CASCADE,
  source_id text REFERENCES sources(id),
  format text NOT NULL CHECK (format IN ('musicxml','mxl','ascii-tab','lilypond')),
  payload text,                     -- ou NULL, com ficheiro em content_files
  license text NOT NULL, attribution text,
  verified boolean NOT NULL DEFAULT false
);

-- C. Análise (executada no cliente, registada no servidor)
CREATE TABLE IF NOT EXISTS analysis_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_kind text NOT NULL,        -- 'user-file','recording','work'
  target_id text, asset_id uuid REFERENCES content_files(id) ON DELETE CASCADE,
  provider text NOT NULL,           -- 'basic-pitch-ts','chroma-v1','essentia-js'
  status text NOT NULL DEFAULT 'queued',  -- queued|running|done|failed|cancelled
  error text, started_at timestamptz, finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS analysis_results (
  job_id uuid PRIMARY KEY REFERENCES analysis_jobs(id) ON DELETE CASCADE,
  bpm numeric, bpm_confidence numeric, key_name text, key_confidence numeric, key_margin numeric,
  meter text, chords jsonb, sections jsonb,
  method text NOT NULL, engine_version text,
  user_corrected jsonb              -- correções manuais do utilizador
);

-- D. Prática
CREATE TABLE IF NOT EXISTS playback_state (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  work_id uuid, tempo_pct int DEFAULT 100, loop_a numeric, loop_b numeric,
  transpose int DEFAULT 0, updated_at timestamptz DEFAULT now()
);
-- user_audio_assets: reutiliza content_files (kind='audio', byte_size, RLS já existente)

-- E. Quota e saúde das fontes
CREATE TABLE IF NOT EXISTS source_requests (
  id bigserial PRIMARY KEY, source_id text, url text, status int,
  latency_ms int, at timestamptz NOT NULL DEFAULT now()
);
```

**Regras de ouro gravadas no esquema:** `source_id` obrigatório em tudo o que é musical; `confidence` + `method` obrigatórios quando `verified = false`; `license` obrigatória em todo o material editorial; nada com `commercial_ok = false` pode servir anúncio ou plano pago.

---

## 7. Plano de implementação por etapas

Cada etapa termina com testes reais, deploy aditivo, e um ponto de reversão claro. Nenhuma etapa toca em dados existentes.

### Etapa 0 — Fundação (½ dia)
`003_music_engine.sql` + tabela `sources` semeada + `GET /api/sources` (público autenticado) a listar origem/licença. **Teste:** migração corre em BD descartável e em produção; `psql` confirma 0 alterações nas tabelas existentes.

### Etapa 1 — Catálogo e identificação (2–3 dias)
`services/catalog.js` + `services/identify.js` + `lib/rateLimit.js` (token bucket 1 req/s global, fila FIFO, cache em `music_*`). Endpoint `GET /api/catalog/search?q=` e `POST /api/catalog/link` (obra → `music_works`). Substituir o catálogo estático em `artists.mjs` por "estático primeiro, MusicBrainz quando falta". **Testes:** 15 asserções — UA enviado, espaçamento ≥1 s, 503 tratado como "tenta mais tarde", cache a evitar o segundo pedido, obra inexistente devolve vazio e não inventa.

### Etapa 2 — Descoberta de dados + acordes do dataset (2–3 dias)
`services/discover.js` + importador do Chordonomicon (ficheiro local, carregado à parte; **não** vai para o repositório) indexado por ID Spotify/ISRC. `GET /api/works/:id/data` devolve acordes com `source`, `license`, `confidence` e a lista do que falta. UI: na página da obra, secção "Progressão (Chordonomicon, CC BY-NC 4.0)" com atribuição e botão "confirmar/corrigir". **Testes:** correspondência por ISRC; obra sem correspondência mostra "sem dados" e **não** uma progressão plausível; atribuição presente no HTML.

### Etapa 3 — Arrangement + Score (2–3 dias)
`services/arrange.js` (formas a partir de `chords.positions`, capotraste, transposição, simplificação por nível) e `services/score.js` (MusicXML → OSMD com *import* dinâmico; ASCII próprio). Importação dos primeiros 30 MusicXML de OpenScore/GuitarLoot para `work_scores` com licença. **Testes:** acorde impossível (ex. F#m7b5 aberto) devolve alternativa ou "sem forma", nunca uma posição inventada; OSMD faz `destroy()` ao sair da página (verificar com Playwright que não há fugas de workers/erros de consola).

### Etapa 4 — Análise de áudio no cliente (3–5 dias — a etapa maior)
Worker com `@spotify/basic-pitch` (Apache-2.0) para notas + chroma própria (implementação nossa: FFT → mel → templates de acorde maior/menor/7) e estimativa de BPM por autocorrelação de *onsets*. Fluxo: utilizador arrasta MP3/WAV/M4A **seu** → decodifica localmente (`decodeAudioData`) → analisa → mostra **resultados com confiança e margem**, com correção manual de tom/BPM/acordes. Nada é carregado. CSP: `worker-src 'self' blob:`, `script-src 'self' 'wasm-unsafe-eval'`. **Testes:** 10 ficheiros com tom/BPM conhecidos (9/10 de acerto é o alvo realista para chroma de triades); ficheiro silencioso devolve "sem sinal"; ficheiro > 10 min analisa só a janela central com aviso; teste de rede que **falha se houver qualquer pedido** durante a análise.

### Etapa 5 — Prática e YouTube opcional (2 dias)
`services/practice.js`: estado (tempo %, loop A–B, posição) persistido em `playback_state`, transporte com velocidade 50–120 % (reprodução já existe). Embed do YouTube **desligado por omissão**, com aviso de privacidade, player visível e offset manual. **Testes:** Playwright — loop cumpre-se 3 vezes, mudar de página pára o áudio, embed só aparece depois de consentimento.

### Etapa 6 — Recomendações e ligações (1–2 dias)
`feed.js` passa a usar `work_chords` (tom, dificuldade, técnicas) como sinal adicional; `identify` liga automaticamente `songs` antigos a `music_works` por título+artista (padrão `artistLinks.js`), marcando cada ligação como automática e corrigível. **Testes:** nenhuma canção existente muda de identificador nem desaparece; ligações automáticas aparecem marcadas; `/api/feed` continua a devolver as 10 secções.

**Total realista: 12–19 dias de trabalho efectivo**, com o projeto sempre a funcionar entre etapas.

### Ordem de valor vs. esforço
1. Etapa 1 (identificação) — resolve "pesquisar qualquer música".
2. Etapa 2 (acordes do dataset) — resolve "ver os acordes sem fazer nada", quando há correspondência.
3. Etapa 4 (áudio do utilizador) — resolve o que nenhum dataset cobre.
4. Etapas 3, 5, 6.

---

## 8. Riscos para o projeto atual (e mitigação)

| # | Risco | Gravidade | Mitigação |
| --- | --- | --- | --- |
| 1 | **CSP** mal alterado parte a app inteira (é `default-src 'self'` em tudo) | Alta | Alterações por etapa, sempre com Playwright a confirmar 0 erros de consola antes do deploy; manter `frame-ancestors` intacto |
| 2 | **MusicBrainz 503** por ultrapassar 1 req/s bloqueia *todos* os pedidos, e a app fica "pendurada" | Alta | Token bucket único no processo, fila, cache em BD, timeout de 8 s, resposta degradada (usa catálogo estático) — nunca bloquear a UI |
| 3 | **Chordonomicon é CC BY-NC** e derivado de conteúdo da Ultimate Guitar | Média-alta | Uso não comercial (o FretFlow é pessoal e gratuito), atribuição visível, botão de remoção do dataset, e manter o dataset *fora* do repositório (descarregado pelo operador). Se algum dia houver monetização, esta fonte tem de sair |
| 4 | **AGPL** do Essentia contaminaria a licença se adoptado | Média | Basic Pitch (Apache-2.0) como motor principal; Essentia só se aceitarmos AGPL explicitamente |
| 5 | **Peso do bundle** (OSMD 7,3 MB, WASM de análise) em telemóvel | Média | *Import* dinâmico por rota; nunca no arranque; medir com `vite build` antes de cada entrega |
| 6 | **512 MB / 0,1 CPU** no Render: qualquer desvio de análise para o servidor falha | Alta | Análise sempre no cliente; servidor só I/O com cache; se um dia houver fila, é serviço pago (7 $/mês) |
| 7 | **Cold start** de ~1 min faz o primeiro pedido a MusicBrainz parecer avaria | Média | Timeouts curtos + mensagem "a acordar"; pré-aquecimento opcional |
| 8 | **Privacidade**: o embed do YouTube recolhe dados ao carregar | Média | Desligado por omissão, consentimento explícito, `youtube-nocookie` |
| 9 | **Expectativa errada** do utilizador: "tabs de tudo, automaticamente" | Alta (de produto) | Etiquetas de origem em cada bloco (dataset / estimado / verificado) e textos que dizem "não disponível" sem rodeios |
| 10 | **Regressão nos dados existentes** com as ligações automáticas | Alta | Só colunas novas, ligações guardadas em `external_ids` (nunca a substituir `catalog_song_id`); testes 38 + 26 antes de cada deploy; backup JSON existente antes da migração |
| 11 | **Dependência musical de um único serviço** com 1 req/s e sem SLA | Média | Cache agressivo + catálogo estático como plano B |
| 12 | **Preços e políticas mudam** (a Deezer fecha em jan. 2027; a Spotify mudou 3 vezes em 2026) | Média | Abstração `services/sources/*` com adaptador por fonte; nenhuma rota crítica depende de fonte opcional |

---

## 9. O que pode ser automático e o que depende de fontes licenciadas

**Automático, sem intervenção do utilizador (com as fontes acima):**
- identificar obra e gravação, versões, ano, ISRC, géneros, membros e relações;
- progressão de acordes, estrutura por secções, tom e BPM **quando há correspondência no dataset**;
- diagramas de acordes, capotraste, transposição, arranjo simplificado, dificuldade;
- partitura de obras de domínio público / CC0 / CC-BY;
- ritmos, loop, velocidade, metrónomo, sessões, recomendações com razão.

**Automático, mas só com áudio que o utilizador possui (e sempre marcado como estimado):**
- BPM, tonalidade, acordes por compasso, padrão rítmico, tablatura aproximada de guitarra isolada.

**Depende de licenças que não temos (e não fingiremos ter):**
- tablatura nota-a-nota de música comercial, com dedilhado e dinâmica;
- letras;
- reprodução de áudio comercial dentro da app;
- sincronização automática com gravações comerciais.

Se algum dia isto for requisito, os caminhos reais são: **licenciar** (edição musical: Hal Leonard/Alfred; ou um serviço de tabs com API comercial), ou **contratar** um fornecedor de conteúdo, ou **alimentar o catálogo com conteúdo do próprio utilizador** (que já é suportado por `content_files`). Não há atalho técnico — há contratos.

---

## 10. Decisões tomadas (25/12/2026)

| Decisão | Resposta | Consequência no plano |
| --- | --- | --- |
| Chordonomicon (CC BY-NC 4.0) | **Sim, com atribuição visível** | **Etapa 2 activa.** Acordes + estrutura automáticos quando há correspondência. Obrigações: atribuição em cada bloco de dados, `sources.commercial_ok = false`, dataset fora do repositório (carregado pelo operador), e nenhuma monetização enquanto esta fonte estiver em uso |
| Motor de análise | **Basic Pitch + chroma nossa agora; Essentia avaliado depois** | Etapa 4 começa com Apache-2.0 apenas (sem AGPL no projeto). Se a tonalidade ficar fraca, comparamos com Essentia.js numa experiência isolada e só então decidimos — sem reescrever a arquitetura, porque o serviço expõe `analyse(pcm)` com `method` e `engine_version` |
| Spotify Web API | **Não** | Zero credenciais novas, zero dependência de Premium, Etapa 6 sem adaptador Spotify. Identidade e ISRC vêm do MusicBrainz |
| YouTube embed | **Deixar para o fim** | Etapa 5 fica só com transporte/loop/velocidade. O CSP não é tocado por causa de terceiros nesta fase — só `worker-src`/`wasm-unsafe-eval` para a análise |

**Consequência para o CSP, que era o risco nº 1:** nesta fase não entra `frame-src` nenhum. Só é preciso `worker-src 'self' blob:` e `script-src 'self' 'wasm-unsafe-eval'` na Etapa 4. O embed do YouTube, se um dia entrar, será a última alteração de CSP e terá de ser testado isoladamente.

### O que fica pronto a executar, por ordem

1. **Etapa 0** — `003_music_engine.sql` + tabela `sources` + `GET /api/sources` (½ dia, reversível).
2. **Etapa 1** — catálogo e identificação com MusicBrainz: token bucket, cache persistente, `GET /api/catalog/search` (2–3 dias).
3. **Etapa 2** — descoberta com Chordonomicon: `work_chords` com origem/licença/confiança e atribuição na UI (2–3 dias).

Com estas três etapas, "pesquisar qualquer música" deixa de ser o catálogo curado de 37 artistas e passa a ser o mundo real — sem tocar em nada do que já funciona.

### Fontes verificadas (25/12/2026)

- MusicBrainz API e rate limiting — `musicbrainz.org/doc/MusicBrainz_API`, `.../Rate_Limiting`
- Spotify: alterações de 27/11/2024, 06/02/2026, 23/07/2026, changelog dez. 2026 — `developer.spotify.com/blog`, `.../documentation/web-api/references/changes/`
- Essentia / Essentia.js (AGPLv3, 0.1.3) — `essentia.upf.edu`, `github.com/MTG/essentia`, `transactions.ismir.net/articles/10.5334/tismir.111`
- Políticas YouTube API Services — `developers.google.com/youtube/terms/developer-policies`
- Chordonomicon — `arXiv:2410.22046` (licença CC BY-NC 4.0 no repositório do projeto)
- AcoustID web service e licença — `acoustid.org/webservice`, `acoustid.org/license`
- OpenSheetMusicDisplay 3.0.0 (BSD-3) — `opensheetmusicdisplay.org`, `npmjs.com/package/opensheetmusicdisplay`
- Basic Pitch (Apache-2.0) e Basic Pitch TS — `github.com/spotify/basic-pitch`, `.../basic-pitch-ts`; exactidão: ICASSP 2022 (F1 0,79 em GuitarSet)
- Ultimate Guitar ToS e página de licenciamento — `ultimate-guitar.com/about/tos.htm`
- Hooktheory API — `hooktheory.com/api/trends/docs`
- MuseScore (API fechada), Deezer (API pública termina jan. 2027), iTunes Search API (previews só promocionais) — documentação e anúncios oficiais de cada serviço
- Render free tier — `render.com/docs/free` (512 MB, 0,1 CPU, hibernação 15 min, sem workers/cron gratuitos)
- OpenScore Lieder (CC0), Mutopia (PD/CC), GuitarLoot, IMSLP — páginas oficiais dos projectos

Alguns detalhes operacionais (limites de CPU, prazos de encerramento de serviços de terceiros) foram confirmados também em fontes secundárias e estão marcados como tal no texto. Onde a informação não pôde ser confirmada em fonte oficial, o documento diz isso em vez de assumir.
