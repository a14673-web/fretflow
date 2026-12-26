-- FretFlow :: 003 — motor musical (catálogo espelhado, proveniência e análise)
-- Migração ADITIVA e idempotente. Não remove, não renomeia e não altera dados existentes.
-- Aplicada automaticamente no arranque (registada em schema_migrations).

-- ------------------------------------------------------------------ fontes e licenças
-- Toda a informação musical passa a ter origem declarada. Uma fonte com
-- commercial_ok = false nunca pode alimentar nada pago ou patrocinado.
CREATE TABLE IF NOT EXISTS sources (
  id            text PRIMARY KEY,
  label         text NOT NULL,
  url           text,
  license       text NOT NULL,
  commercial_ok boolean NOT NULL DEFAULT false,
  attribution   text,
  notes         text,
  enabled       boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

INSERT INTO sources (id, label, url, license, commercial_ok, attribution, notes) VALUES
  ('musicbrainz', 'MusicBrainz', 'https://musicbrainz.org',
   'CC0 / dados abertos', true,
   'Dados de MusicBrainz (musicbrainz.org), disponibilizados sob CC0.',
   'Identificação de artistas, obras e gravações. 1 pedido por segundo, User-Agent obrigatório.'),
  ('chordonomicon', 'Chordonomicon', 'https://github.com/spyroskouvis/chordonomicon',
   'CC BY-NC 4.0', false,
   'Progressões de acordes: Chordonomicon (Kouvaris et al., 2024), CC BY-NC 4.0.',
   'Não comercial. Sem letras nem tablatura. Só entra quando license_check estiver validado.'),
  ('openscore-lieder', 'OpenScore Lieder', 'https://github.com/OpenScore/Lieder',
   'CC0 1.0', true,
   'Partituras: OpenScore Lieder Corpus (CC0).',
   'MusicXML de canções do séc. XIX com acompanhamento.'),
  ('mutopia', 'Mutopia Project', 'https://www.mutopiaproject.org',
   'Domínio público / CC BY / CC BY-SA', true,
   'Partituras: Mutopia Project, com a licença indicada em cada peça.',
   'LilyPond e MIDI; MusicXML por conversão.'),
  ('guitarloot', 'GuitarLoot', 'https://guitarloot.org.uk',
   'Livre, com crédito pedido pelo arranjador', true,
   'Arranjos: GuitarLoot (agradecimento pedido em execução pública).',
   'Guitarra clássica: Dowland, Holborne e afins, em MusicXML.'),
  ('user', 'Ficheiros do utilizador', NULL,
   'Fornecido pelo utilizador', false,
   'Conteúdo fornecido pelo próprio utilizador.',
   'Áudio, tablatura ou partitura que o utilizador carregou. Nunca é redistribuído.'),
  ('fretflow', 'FretFlow', NULL,
   'Interno', true,
   'Conteúdo original FretFlow.',
   'Acordes, exercícios e arranjos escritos para este projeto.')
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label, url = EXCLUDED.url, license = EXCLUDED.license,
  attribution = EXCLUDED.attribution, notes = EXCLUDED.notes;

-- ------------------------------------------------------------------ catálogo espelhado
CREATE TABLE IF NOT EXISTS music_artists (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid           text UNIQUE,
  name           text NOT NULL,
  sort_name      text,
  country        text,
  disambiguation text,
  type           text,
  genres         text[] NOT NULL DEFAULT '{}',
  fetched_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS music_artists_name_idx ON music_artists (lower(name));

CREATE TABLE IF NOT EXISTS music_works (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid               text UNIQUE,
  title              text NOT NULL,
  artist_id          uuid REFERENCES music_artists(id) ON DELETE SET NULL,
  iswc               text,
  language           text,
  first_release_year integer,
  fetched_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS music_works_title_idx ON music_works (lower(title));
CREATE INDEX IF NOT EXISTS music_works_artist_idx ON music_works (artist_id);

CREATE TABLE IF NOT EXISTS music_recordings (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid               text UNIQUE,
  work_id            uuid REFERENCES music_works(id) ON DELETE SET NULL,
  title              text NOT NULL,
  duration_ms        integer,
  isrcs              text[] NOT NULL DEFAULT '{}',
  first_release_date date,
  variant            text NOT NULL DEFAULT 'original'
                     CHECK (variant IN ('original', 'acoustic', 'live', 'simplified', 'cover', 'unknown')),
  fetched_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS music_recordings_title_idx ON music_recordings (lower(title));
CREATE INDEX IF NOT EXISTS music_recordings_work_idx ON music_recordings (work_id);

-- Pontes entre identificadores de fontes diferentes (MBID, ISRC, ID de catálogo interno).
CREATE TABLE IF NOT EXISTS external_ids (
  entity_type text NOT NULL CHECK (entity_type IN ('artist', 'work', 'recording')),
  entity_id   uuid NOT NULL,
  source      text NOT NULL,
  external_id text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, source, external_id)
);
CREATE INDEX IF NOT EXISTS external_ids_entity_idx ON external_ids (entity_type, entity_id);

-- Cache de pesquisas: com 1 pedido/segundo por IP, repetir uma pesquisa é desperdício.
CREATE TABLE IF NOT EXISTS source_search_cache (
  source     text NOT NULL,
  kind       text NOT NULL,
  query_key  text NOT NULL,
  payload    jsonb NOT NULL,
  hits       integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  PRIMARY KEY (source, kind, query_key)
);

-- ------------------------------------------------------------------ dados musicais
CREATE TABLE IF NOT EXISTS work_chords (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id      uuid REFERENCES music_works(id) ON DELETE CASCADE,
  recording_id uuid REFERENCES music_recordings(id) ON DELETE SET NULL,
  source_id    text NOT NULL REFERENCES sources(id),
  key_name     text,
  bpm          integer,
  capo         integer,
  tuning       text DEFAULT 'EADGBE',
  meter        text,
  structure    jsonb,
  chords       jsonb NOT NULL,
  confidence   numeric(4, 3) CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
  method       text,
  verified     boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (work_id, recording_id, source_id)
);
CREATE INDEX IF NOT EXISTS work_chords_work_idx ON work_chords (work_id);

CREATE TABLE IF NOT EXISTS work_scores (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id     uuid REFERENCES music_works(id) ON DELETE CASCADE,
  source_id   text NOT NULL REFERENCES sources(id),
  format      text NOT NULL CHECK (format IN ('musicxml', 'mxl', 'ascii-tab', 'lilypond')),
  payload     text,
  file_id     uuid REFERENCES content_files(id) ON DELETE SET NULL,
  license     text NOT NULL,
  attribution text,
  verified    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS work_scores_work_idx ON work_scores (work_id);

-- ------------------------------------------------------------------ análise
CREATE TABLE IF NOT EXISTS analysis_jobs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_kind text NOT NULL CHECK (target_kind IN ('user-file', 'recording', 'work')),
  target_id   text,
  asset_id    uuid REFERENCES content_files(id) ON DELETE CASCADE,
  provider    text NOT NULL,
  status      text NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued', 'running', 'done', 'failed', 'cancelled')),
  error       text,
  started_at  timestamptz,
  finished_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS analysis_jobs_user_idx ON analysis_jobs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS analysis_results (
  job_id         uuid PRIMARY KEY REFERENCES analysis_jobs(id) ON DELETE CASCADE,
  bpm            numeric(6, 2),
  bpm_confidence numeric(4, 3),
  key_name       text,
  key_confidence numeric(4, 3),
  key_margin     numeric(4, 3),
  meter          text,
  chords         jsonb,
  sections       jsonb,
  method         text NOT NULL,
  engine_version text,
  user_corrected jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------ prática
CREATE TABLE IF NOT EXISTS playback_state (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  work_id     uuid,
  song_id     uuid,
  tempo_pct   integer NOT NULL DEFAULT 100 CHECK (tempo_pct BETWEEN 25 AND 200),
  loop_a      numeric(8, 3),
  loop_b      numeric(8, 3),
  transpose   integer NOT NULL DEFAULT 0 CHECK (transpose BETWEEN -12 AND 12),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Registo de pedidos a fontes externas: serve para ver a quota e diagnosticar bloqueios.
CREATE TABLE IF NOT EXISTS source_requests (
  id         bigserial PRIMARY KEY,
  source_id  text NOT NULL,
  url        text,
  status     integer,
  latency_ms integer,
  error      text,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS source_requests_at_idx ON source_requests (at DESC);

-- Ligação opcional da música do utilizador a uma obra do catálogo externo.
-- ADITIVA: as músicas existentes ficam com NULL e nada muda no seu comportamento.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS music_work_id uuid REFERENCES music_works(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS songs_music_work_idx ON songs (music_work_id) WHERE music_work_id IS NOT NULL;

-- ------------------------------------------------------------------ RLS
-- Catálogo e dados editoriais: leitura para todos os utilizadores autenticados.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sources', 'music_artists', 'music_works', 'music_recordings',
                           'external_ids', 'source_search_cache', 'work_chords', 'work_scores'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_read') THEN
      EXECUTE format('CREATE POLICY %1$s_read ON %1$I FOR SELECT USING (true)', t);
    END IF;
  END LOOP;

  -- Dados pessoais: cada utilizador vê apenas os seus.
  FOREACH t IN ARRAY ARRAY['analysis_jobs', 'playback_state'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_owner') THEN
      EXECUTE format($f$CREATE POLICY %1$s_owner ON %1$I
        USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
        WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid)$f$, t);
    END IF;
  END LOOP;

  -- A tabela de resultados de análise herda a proteção do trabalho a que pertence.
  EXECUTE 'ALTER TABLE analysis_results ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE analysis_results FORCE ROW LEVEL SECURITY';
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'analysis_results' AND policyname = 'analysis_results_owner') THEN
    EXECUTE $p$CREATE POLICY analysis_results_owner ON analysis_results
      USING (EXISTS (SELECT 1 FROM analysis_jobs j WHERE j.id = analysis_results.job_id
                     AND j.user_id = nullif(current_setting('app.user_id', true), '')::uuid))
      WITH CHECK (EXISTS (SELECT 1 FROM analysis_jobs j WHERE j.id = analysis_results.job_id
                     AND j.user_id = nullif(current_setting('app.user_id', true), '')::uuid))$p$;
  END IF;

  -- O dono do schema mantém acesso total (migrações, seed e escrita do catálogo).
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fretflow_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON music_artists, music_works, music_recordings,
             external_ids, source_search_cache, work_chords, work_scores, analysis_jobs,
             analysis_results, playback_state, source_requests TO fretflow_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE source_requests_id_seq TO fretflow_app';
  END IF;
END $$;

-- ------------------------------------------------------------------ triggers updated_at
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['work_chords'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = t || '_touch') THEN
      EXECUTE format('CREATE TRIGGER %1$s_touch BEFORE UPDATE ON %1$I
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
    END IF;
  END LOOP;
END $$;
