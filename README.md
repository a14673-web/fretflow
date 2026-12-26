# FretFlow — documentação técnica

Plataforma pessoal de aprendizagem de guitarra. React + TypeScript (cliente), Express (API), PostgreSQL (dados), PWA.

> Estado actual: **Fases 1, 2 e 3 implementadas e testadas**; Fase 4 parcial (laboratório de improvisação e
> professor por regras completos; análise por microfone limitada a afinação/deteção de notas).
> As limitações estão listadas no fim deste documento, sem eufemismos.

---

## 1. Arquitectura

```
fretflow/
├── client/                 SPA React + TypeScript (Vite)
│   ├── src/pages/          Início, Explorar, A Minha Música, Progresso, Acordes, Aprender,
│   │                       Improvisar, Ferramentas, Definições, página de cada música
│   ├── src/components/     Layout, Fretboard, ChordDiagram, TabView, TabEditor, Tuner,
│   │                       Metronome, Charts, SongForm, UI base
│   ├── src/lib/            api, store (estado + sessão), audio (Web Audio), notation
│   │                       (modelo + importadores MusicXML/MIDI), types, format
│   ├── public/             manifest.webmanifest, sw.js, ícones
│   └── dist/               build servido pelo backend
├── server/                 API Express (ESM, Node ≥ 20)
│   ├── migrations/         schema SQL versionado (001_init.sql)
│   └── src/
│       ├── index.js        arranque, segurança, rotas, estáticos, erros
│       ├── pgManager.js    ciclo de vida do PostgreSQL (embutido ou DATABASE_URL)
│       ├── db.js           pools, transacções com app.user_id (RLS), migrações
│       ├── auth.js         bcrypt, sessões, CSRF, rate limiting
│       ├── seed.js         catálogo de acordes validado
│       ├── chords/         gerador + validador de acordes
│       ├── content/        catálogo de descoberta, base de conhecimento do professor
│       └── routes/         auth, profile, songs, practice, progress, chords,
│                           recommendations, teacher, library, files, backup
├── shared/music.mjs        teoria musical partilhada (notas, intervalos, escalas,
│                           campo harmónico, progressões) — usada por servidor e cliente
└── tests/                  api.test.mjs (integração), ui_test.py (browser real)
```

### Execução

```bash
npm --prefix server install     # dependências da API
npm --prefix client install     # dependências do cliente
npm run build                   # compila o cliente para client/dist
npm start                       # inicia PostgreSQL (se necessário) + API + SPA em :3000
```

- `PORT` (default `3000`).
- Sem `DATABASE_URL`: é criado/iniciado um PostgreSQL **embutido** em `.pgdata/` (porta 5433),
  com a role `fretflow_app` (sem bypass de RLS).
- Com `DATABASE_URL`: usa um PostgreSQL externo (Neon, Supabase, RDS…). Nesse caso o utilizador
  da base de dados administra o schema e as migrações correm no arranque. `FF_PG_SSL=true` activa SSL.

---

## 2. Base de dados

PostgreSQL 17/19. Migrações aplicadas no arranque, registadas em `schema_migrations`.

| Tabela | Conteúdo |
| --- | --- |
| `users` | conta única do proprietário (email + hash bcrypt). Índice único garante **uma só conta** |
| `auth_sessions` | sessões (hash SHA-256 do token, CSRF, expiração 30 dias) |
| `login_attempts` | rate limiting de autenticação |
| `profiles` | nível, experiência, géneros/artistas favoritos, acordes/técnicas conhecidas, objetivo diário |
| `instruments` | instrumentos, nº de cordas, afinação, casas, predefinido |
| `songs` | biblioteca: título, artista, álbum, capa, género, afinação, capotraste, tonalidade, BPM, dificuldade (+origem), estado, favorito, acordes, progressão, ritmo, técnicas, notas, tempo praticado |
| `song_sections` | intro/verso/refrão/ponte/riff/solo/outro com estado individual e tablatura |
| `song_status_history` | histórico de estados (quem, quando, porquê) |
| `practice_sessions` | data, duração, foco, músicas, exercícios, técnicas, avaliação, notas |
| `goals` | objetivos por categoria e métrica (manual, minutos, sessões, músicas) |
| `skills` | competências com estado `consulted` / `practicing` / `mastered` |
| `content_files` | MusicXML, MIDI, PDF, tablaturas autorais (bytea + JSON), com origem |
| `exercises` | laboratórios de improvisação e exercícios guardados |
| `chord_user_state` | favoritos e domínio por acorde |
| `recommendation_feedback` | gosto/não gosto/feito para ajustar sugestões |
| `activity_events` | registo de atividade (dashboard e histórico) |
| `backups` | histórico de exportações/importações |
| `settings` | tema, cor, casas, notação, metrónomo, microfone, privacidade |
| `chords` | catálogo global de acordes (181 acordes, 323 posições validadas) |

### Row Level Security

Todas as tabelas com `user_id` têm `ENABLE` + `FORCE ROW LEVEL SECURITY`, com política:

```sql
USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
```

A API autentica e depois executa cada query dentro de uma transacção onde define
`app.user_id` (`db.js → q()/tx()`). O pool de dados usa a role `fretflow_app`, que **não**
é proprietária das tabelas nem tem `BYPASSRLS`: mesmo um bug de query não devolve dados de
outro utilizador. `users`, `login_attempts` e as migrations usam um pool administrativo
separado, restrito ao código de autenticação.

### Integridade

- Chaves estrangeiras com `ON DELETE CASCADE` (dados do utilizador) e `SET NULL` (referências).
- Índices em `user_id`, estados, datas, pesquisa textual (`to_tsvector`).
- Único por `(user_id, lower(title), lower(artist))` — impede duplicados.
- `CHECK` para estados, dificuldade 1–5, BPM 20–320, capotraste 0–12.
- Triggers `touch_updated_at` em todas as tabelas mutáveis.

---

## 3. Segurança

- Autenticação por email + palavra-passe (bcrypt, custo 12), **sem registo público**:
  `/api/auth/setup` só funciona quando não existe nenhuma conta.
- Sessão em cookie `httpOnly`, `SameSite=Lax`, `Secure` quando HTTPS, token aleatório de 32 bytes
  guardado apenas como hash; expiração de 30 dias; sessões encerradas ao mudar palavra-passe.
- **CSRF** por duplo envio: o token da sessão tem de acompanhar todas as escritas em `X-CSRF-Token`.
- Rate limiting: 8 falhas em 15 minutos bloqueiam o login.
- Cabeçalhos: `Content-Security-Policy` (self), `X-Robots-Tag: noindex`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy` (só microfone para o próprio site).
- Validação de todos os corpos de pedido (tipos, limites, enums, UUID).
- Erros de integridade do PostgreSQL convertidos em respostas 4xx legíveis.
- Backups **nunca** incluem hashes de palavra-passe nem tokens.
- Áudio do microfone: `getUserMedia` só após acção explícita, processado localmente, nunca enviado.

---

## 3.1 v2 — descoberta musical (catálogo, recomendações, artistas)

Ver `v2-DESCOBERTA.md` para o detalhe e para as limitações. Resumo técnico:

- `server/src/content/artists.mjs` — catálogo curado (artistas, obras, relações de semelhança,
  riffs famosos só com metadados, exercícios originais com tablatura, ritmos, coleções).
- `server/src/lib/difficulty.js` — dificuldade automática determinística com fatores, confiança e
  regra explícita de "por determinar" quando faltam dados.
- `server/src/routes/discover.js` — artistas, obras, coleções, ritmos, pesquisa global, catálogo.
- `server/src/routes/feed.js` — linhas do ecrã inicial, pontuadas por afinidade real.
- `server/src/routes/interests.js` — artistas seguidos (catálogo/manual), notas, sinais de interesse.
- `server/src/lib/artistLinks.js` — liga automaticamente artistas em texto livre ao catálogo.
- Migração `002_discovery.sql` — `artist_links`, `interest_events`, `content_notes` e colunas novas em
  `songs` (`catalog_song_id`, `content_kind`, `rhythm_pattern`, `difficulty_auto`, flags de verificação).
- Cliente — `components/discovery.tsx` (capas geradas localmente, cartões, setas de ritmo),
  `pages/Artist.tsx`, `pages/Work.tsx`, `pages/Rhythms.tsx`, `pages/Search.tsx`, `pages/Browse.tsx`,
  `components/CatalogPicker.tsx` (pesquisa → seleção), `components/ChordChip.tsx` (diagrama em linha).

## 3.2 Motor musical — identificação automática (Etapas 0 e 1)

Ver `docs/ETAPA-1-IDENTIFICACAO.md`. Resumo:

- Migrações aditivas `003_music_engine.sql` (fontes, catálogo espelhado, acordes, análise, prática)
  e `004_recording_year.sql`.
- `server/src/lib/rateLimit.js` — fila única por fonte com intervalo mínimo, cooldown e estatísticas.
- `server/src/services/musicbrainz.js` — cliente com User-Agent identificativo, timeouts e
  tratamento de 503/429.
- `server/src/services/catalog.js` — upserts por MBID, cache de pesquisas em PostgreSQL,
  identificação pontuada (título, artista, artista seguido, popularidade) e resolução da obra
  a pedido.
- Rotas: `GET /api/catalog/{search,recordings,works,entries/:id,recordings/:mbid/work,status}`
  e `GET /api/sources`.
- Interface: bloco «Catálogo musical» na pesquisa, com atribuição e botão Adicionar.

## 4. Funcionalidades por fase

### Fase 1 (completa e testada)
Autenticação de conta única · perfil e instrumento · biblioteca de músicas com CRUD, estados,
favoritos, pesquisa, filtros, ordenação, notas, secções, histórico · sessões de prática · objetivos
com progresso automático · competências com distinção consultado/praticado/dominado · dashboard com
dados reais · página de progresso com gráficos calculados · backups JSON (exportar, pré-visualizar,
juntar sem duplicar, substituir com confirmação) · definições e privacidade.

### Fase 2 (completa)
Catálogo de acordes com diagramas validados nota a nota (181 acordes, 323 posições), alternativas,
notas constituintes, intervalos, construção teórica, áudio, favoritos e domínio · teoria em 10 lições
com exemplos na guitarra · recomendações por regras com justificação explícita e feedback ·
páginas de música com secções, notas e prática · ferramentas reais (afinador por autocorrelação,
metrónomo com agendamento Web Audio, temporizador, reprodução de notas/escalas).

### Fase 3 (completa no essencial)
Importação MusicXML (pauta + tablatura, respeita `technical/string/fret` e calcula posições quando
não existem), MIDI (formato 0/1), armazenamento e visualização de PDF · renderizador de tablatura e
pauta em SVG com zoom, reprodução, velocidade e repetição · editor de tablatura por grelha com
reprodução e gravação na biblioteca · distinção clara entre partitura, tablatura e esquemas de acordes.

### Fase 4 (parcial, declarada)
Laboratório de improvisação (tonalidade, escala, progressão, andamento, zona do braço, base harmónica
original gerada por graus, escala no braço, exercícios guardáveis) · professor de guitarra por regras
musicais (12 tópicos, adaptação ao nível real, ligações à biblioteca) · afinador por microfone e
deteção de notas com afinação em cents.

---

## 5. Rigor musical

- `shared/music.mjs` é a única fonte de verdade: intervalos, fórmulas de acordes, escalas, campo
  harmónico, progressões, afinações.
- O catálogo de acordes é **gerado e validado**: cada posição é convertida em notas reais (afinação
  standard) e rejeitada se não corresponder à fórmula (fundamental presente, sem notas estranhas,
  intervalos essenciais). Resultado actual: 181 acordes, 323 posições, **0 rejeições** (as posições
  inválidas das formas candidatas foram excluídas na construção).
- Dificuldades introduzidas pelo utilizador são marcadas como tal; as do catálogo de descoberta são
  rotuladas como **estimativa**. Campos desconhecidos ficam vazios (`null`), nunca inventados.
- Catálogo de descoberta limitado a obras de domínio público e exercícios originais, com links para
  o IMSLP. Nenhuma obra protegida é reproduzida.

---

## 6. Testes executados

`tests/api.test.mjs` — 38 verificações de integração contra o servidor e o PostgreSQL reais.
`tests/ui_test.py` — navegador real (Chromium): login, 10 páginas, criação de música pela interface,
mudança de estado, recarregamento, separadores da música, layout móvel, erros de runtime.

Resultados em `tests/RESULTADOS.md`. Execução:

```bash
npm start           # noutra consola
node tests/api.test.mjs
python3 tests/ui_test.py    # requer playwright + chromium
```

---

## 7. Limitações conhecidas (honestas)

1. **Servidor único**: PostgreSQL embutido + API no mesmo processo. Para uso diário com garantia de
   disponibilidade, apontar `DATABASE_URL` para um PostgreSQL gerido e alojar a API num serviço com
   disco persistente. O preview do Arena não é deployment permanente.
2. **Sem IA generativa ligada**: o professor usa regras musicais. Não simula respostas de IA.
3. **Análise de acordes por microfone**: não implementada. Apenas deteção de nota/afinação
   (monofónica), que é fiável; acordes completos e técnicas exigiriam modelos dedicados.
4. **Notação**: o renderizador é de uma voz (melódica), suficiente para exercícios, riffs e melodias;
   não é um motor de engraving (sem polifonia completa, ligaduras de expressão, dinâmicas).
5. **MusicXML**: suporta notas, acordes simples, tablatura e afinação; não interpreta repetições,
   ornamentos nem múltiplas partes em simultâneo.
6. **MIDI**: formato 0/1 combinado numa só linha; percussão ignorada.
7. **Offline**: a shell da PWA fica em cache e abre offline, mas a leitura/escrita de dados exige
   ligação. Não há fila de sincronização (decisão deliberada para não arriscar perda/conflito de dados).
8. **Sem recuperação de palavra-passe por email** (não há serviço de email configurado).

---

## 7.1 Publicação num endereço permanente

Ficheiros prontos: `Dockerfile`, `render.yaml`, `.env.example`. Guia passo a passo (Neon + Render) em
`deploy/DEPLOY.md`. Resumo:

1. PostgreSQL gerido na Neon → copiar a connection string (`?sslmode=require`).
2. Serviço Docker no Render a partir do repositório, com `DATABASE_URL` nas variáveis de ambiente.
3. As migrações e o catálogo de acordes são criados no primeiro arranque; criar a conta do
   proprietário imediatamente.
4. Migrar dados existentes por backup JSON em modo «Juntar».

Sem `DATABASE_URL`, a aplicação continua a usar o PostgreSQL embutido (modo local/preview).

## 8. Evolução segura (sem perder dados)

1. Exportar backup em Definições → Cópias de segurança (JSON, opcionalmente com ficheiros).
2. Actualizar código/dependências.
3. `npm run build` e reiniciar o servidor — as migrações correm automaticamente
   (`schema_migrations` impede repetições).
4. Verificar `/api/health` e a biblioteca.
5. Se necessário, restaurar o backup em modo «Juntar» (não duplica) — nunca em «Substituir» sem cópia.

O directório `.pgdata/` **é** a base de dados: copiá-lo (com o servidor parado) é equivalente a
um backup físico. O backup JSON é o formato recomendado para transporte entre máquinas.
