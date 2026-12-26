-- FretFlow :: 005 — catálogo universal, álbuns, capas e descoberta automática
-- ADITIVA e idempotente. Não remove nem altera dados existentes.

-- ------------------------------------------------------------------ fontes novas
INSERT INTO sources (id, label, url, license, commercial_ok, attribution, notes) VALUES
  ('coverartarchive', 'Cover Art Archive', 'https://coverartarchive.org',
   'Imagens da comunidade (direitos dos titulares)', false,
   'Capas: Cover Art Archive, um projeto da MetaBrainz.',
   'Só o endereço da imagem é guardado; a imagem é servida pela fonte.')
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label, url = EXCLUDED.url, license = EXCLUDED.license,
  attribution = EXCLUDED.attribution, notes = EXCLUDED.notes;

-- ------------------------------------------------------------------ álbuns (grupos de edições)
CREATE TABLE IF NOT EXISTS music_albums (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mbid            text UNIQUE,
  title           text NOT NULL,
  artist_id       uuid REFERENCES music_artists(id) ON DELETE SET NULL,
  year            integer,
  primary_type    text,
  secondary_types text[] NOT NULL DEFAULT '{}',
  cover_url       text,
  fetched_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS music_albums_title_idx ON music_albums (lower(title));
CREATE INDEX IF NOT EXISTS music_albums_artist_idx ON music_albums (artist_id);

-- ------------------------------------------------------------------ gravações: álbum, capa, versão, chave de deduplicação
ALTER TABLE songs ADD COLUMN IF NOT EXISTS music_recording_mbid text;
ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS artist_id uuid REFERENCES music_artists(id) ON DELETE SET NULL;
ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS album_id uuid REFERENCES music_albums(id) ON DELETE SET NULL;
ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS cover_url text;
ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS variant_source text;
ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS dedupe_key text;
ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS disambiguation text;

-- Uma gravação por chave: título normalizado + artista + versão + duração arredondada.
-- Isto evita duplicados vindos da mesma fonte (o mesmo MBID já é único) sem juntar
-- resultados diferentes que apenas partilham o título.
CREATE UNIQUE INDEX IF NOT EXISTS music_recordings_dedupe_idx
  ON music_recordings (dedupe_key) WHERE dedupe_key IS NOT NULL;

-- ------------------------------------------------------------------ descoberta automática
-- Um registo por (utilizador, alvo): estado legível da procura de conteúdo musical.
CREATE TABLE IF NOT EXISTS discovery_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_kind text NOT NULL CHECK (target_kind IN ('work', 'recording')),
  target_key  text NOT NULL,
  status      text NOT NULL DEFAULT 'identified'
              CHECK (status IN ('identified', 'searching', 'available', 'partial', 'unavailable', 'error')),
  found       jsonb NOT NULL DEFAULT '{}'::jsonb,
  missing     text[] NOT NULL DEFAULT '{}',
  steps       jsonb NOT NULL DEFAULT '[]'::jsonb,
  providers   text[] NOT NULL DEFAULT '{}',
  routed      jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence    jsonb NOT NULL DEFAULT '{}'::jsonb,
  error       text,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_kind, target_key)
);
CREATE INDEX IF NOT EXISTS discovery_runs_user_idx ON discovery_runs (user_id, updated_at DESC);

-- ------------------------------------------------------------------ RLS
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['music_albums'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_read') THEN
      EXECUTE format('CREATE POLICY %1$s_read ON %1$I FOR SELECT USING (true)', t);
    END IF;
  END LOOP;

  EXECUTE 'ALTER TABLE discovery_runs ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE discovery_runs FORCE ROW LEVEL SECURITY';
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'discovery_runs' AND policyname = 'discovery_runs_owner') THEN
    EXECUTE $p$CREATE POLICY discovery_runs_owner ON discovery_runs
      USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
      WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid)$p$;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fretflow_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON music_albums, discovery_runs TO fretflow_app';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'discovery_runs_touch') THEN
    CREATE TRIGGER discovery_runs_touch BEFORE UPDATE ON discovery_runs
      FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
  END IF;
END $$;
