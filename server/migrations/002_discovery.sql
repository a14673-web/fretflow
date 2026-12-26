-- FretFlow :: 002 — descoberta musical, interesses e anotações
-- Migração ADITIVA e idempotente: não remove nem altera dados existentes.
-- Aplicada automaticamente no arranque (registada em schema_migrations).

-- ---------------------------------------------------------------- artistas seguidos
-- Liga o utilizador a um artista do catálogo (source = 'catalog', com slug) ou a um
-- artista escrito à mão (source = 'manual'). Distingue claramente os dois casos.
CREATE TABLE IF NOT EXISTS artist_links (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug         text,
  display_name text NOT NULL,
  source       text NOT NULL DEFAULT 'catalog' CHECK (source IN ('catalog', 'manual')),
  is_favorite  boolean NOT NULL DEFAULT true,
  weight       integer NOT NULL DEFAULT 3 CHECK (weight BETWEEN 1 AND 5),
  origin       text NOT NULL DEFAULT 'profile' CHECK (origin IN ('profile', 'onboarding', 'artist-page', 'search', 'manual')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT artist_links_slug_or_name CHECK (
    (source = 'catalog' AND slug IS NOT NULL) OR (source = 'manual' AND slug IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS artist_links_user_slug ON artist_links (user_id, slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS artist_links_user_name ON artist_links (user_id, lower(display_name));
CREATE INDEX IF NOT EXISTS artist_links_user_idx ON artist_links (user_id);

-- ---------------------------------------------------------------- obras e metadados
ALTER TABLE songs ADD COLUMN IF NOT EXISTS catalog_song_id    text;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS catalog_artist_slug text;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS content_kind       text NOT NULL DEFAULT 'song';
ALTER TABLE songs ADD COLUMN IF NOT EXISTS rhythm_pattern     text;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS rhythm_verified    boolean NOT NULL DEFAULT false;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS capo_verified      boolean NOT NULL DEFAULT false;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS tuning_verified    boolean NOT NULL DEFAULT false;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS difficulty_auto    jsonb;
ALTER TABLE songs ADD COLUMN IF NOT EXISTS work_verified      boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_content_kind_check') THEN
    ALTER TABLE songs ADD CONSTRAINT songs_content_kind_check
      CHECK (content_kind IN ('song', 'riff', 'solo'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS songs_user_catalog_idx
  ON songs (user_id, catalog_song_id) WHERE catalog_song_id IS NOT NULL;

-- ---------------------------------------------------------------- sinais de interesse
-- Pesquisas e visitas contam como sinal fraco; favoritos e biblioteca contam mais.
-- Serve para personalizar recomendações sem confundir uma pesquisa com um favorito.
CREATE TABLE IF NOT EXISTS interest_events (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('artist', 'work', 'chord', 'rhythm', 'collection')),
  target_id   text NOT NULL,
  event       text NOT NULL CHECK (event IN ('search', 'view', 'select', 'add-library', 'dismiss')),
  weight      integer NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS interest_events_user_idx ON interest_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS interest_events_target_idx ON interest_events (user_id, target_type, target_id);

-- ---------------------------------------------------------------- anotações genéricas
-- Notas pessoais ligadas a qualquer conteúdo: obra, riff, solo, acorde, exercício,
-- sessão, lição de teoria, padrão rítmico.
CREATE TABLE IF NOT EXISTS content_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('work', 'riff', 'solo', 'chord', 'exercise', 'session', 'lesson', 'rhythm')),
  target_id   text NOT NULL,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS content_notes_target_idx ON content_notes (user_id, target_type, target_id, created_at DESC);

-- ---------------------------------------------------------------- RLS nas tabelas novas
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['artist_links', 'interest_events', 'content_notes'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_owner') THEN
      EXECUTE format($f$CREATE POLICY %1$s_owner ON %1$I
        USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
        WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid)$f$, t);
    END IF;
  END LOOP;

  -- O dono do schema (pool administrativo) mantém acesso para migrações.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fretflow_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON artist_links, interest_events, content_notes TO fretflow_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE interest_events_id_seq TO fretflow_app';
  END IF;
END $$;

-- ---------------------------------------------------------------- triggers updated_at
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['artist_links', 'content_notes'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = t || '_touch') THEN
      EXECUTE format('CREATE TRIGGER %1$s_touch BEFORE UPDATE ON %1$I
        FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
    END IF;
  END LOOP;
END $$;
