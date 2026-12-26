-- FretFlow :: schema inicial
-- Base de dados pessoal, de utilizador único, com RLS forçado.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- utilizador
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  display_name  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_lower CHECK (email = lower(email))
);
-- Um único proprietário: impede mais de uma conta.
CREATE UNIQUE INDEX users_single_owner ON users ((true));
CREATE UNIQUE INDEX users_email_key ON users (email);

CREATE TABLE auth_sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  csrf_token  text NOT NULL,
  user_agent  text,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);
CREATE INDEX auth_sessions_expires_idx ON auth_sessions (expires_at);

CREATE TABLE login_attempts (
  id         bigserial PRIMARY KEY,
  email      text,
  ip         text,
  ok         boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_created_idx ON login_attempts (created_at DESC);

-- ------------------------------------------------------------------- perfil
CREATE TABLE profiles (
  user_id            uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name       text,
  level              text NOT NULL DEFAULT 'beginner'
                     CHECK (level IN ('beginner','elementary','intermediate','advanced')),
  experience_months  integer CHECK (experience_months >= 0),
  favorite_genres    text[] NOT NULL DEFAULT '{}',
  favorite_artists   text[] NOT NULL DEFAULT '{}',
  main_goal          text,
  known_chords       text[] NOT NULL DEFAULT '{}',
  known_techniques   text[] NOT NULL DEFAULT '{}',
  struggles          text[] NOT NULL DEFAULT '{}',
  daily_goal_minutes integer NOT NULL DEFAULT 20 CHECK (daily_goal_minutes BETWEEN 1 AND 600),
  onboarded          boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------- instrumento
CREATE TABLE instruments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  kind        text NOT NULL DEFAULT 'acoustic'
              CHECK (kind IN ('acoustic','electric','classical','bass','twelve_string','other')),
  string_count integer NOT NULL DEFAULT 6 CHECK (string_count BETWEEN 4 AND 12),
  tuning      text[] NOT NULL DEFAULT ARRAY['E2','A2','D3','G3','B3','E4'],
  fret_count  integer NOT NULL DEFAULT 12 CHECK (fret_count BETWEEN 5 AND 24),
  is_default  boolean NOT NULL DEFAULT false,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX instruments_user_idx ON instruments (user_id);
CREATE UNIQUE INDEX instruments_one_default ON instruments (user_id) WHERE is_default;

-- ------------------------------------------------------------------ músicas
CREATE TABLE songs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title            text NOT NULL CHECK (length(btrim(title)) > 0),
  artist           text,
  album            text,
  cover_url        text,
  genre            text,
  tuning           text[],
  capo             integer NOT NULL DEFAULT 0 CHECK (capo BETWEEN 0 AND 12),
  song_key         text,
  bpm              integer CHECK (bpm BETWEEN 20 AND 320),
  difficulty       integer CHECK (difficulty BETWEEN 1 AND 5),
  status           text NOT NULL DEFAULT 'want'
                   CHECK (status IN ('known','learning','want','paused')),
  is_favorite      boolean NOT NULL DEFAULT false,
  chords           text[] NOT NULL DEFAULT '{}',
  progression      text,
  rhythm           text,
  techniques       text[] NOT NULL DEFAULT '{}',
  notes            text,
  source_url       text,
  difficulty_source text NOT NULL DEFAULT 'user' CHECK (difficulty_source IN ('user','estimate','unknown')),
  started_at       date,
  mastered_at      timestamptz,
  last_practiced_at timestamptz,
  practice_seconds integer NOT NULL DEFAULT 0 CHECK (practice_seconds >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX songs_user_idx ON songs (user_id);
CREATE INDEX songs_status_idx ON songs (user_id, status);
CREATE INDEX songs_updated_idx ON songs (user_id, updated_at DESC);
CREATE INDEX songs_search_idx ON songs
  USING gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(artist,'')));
CREATE UNIQUE INDEX songs_unique_title_artist ON songs
  (user_id, lower(btrim(title)), lower(btrim(coalesce(artist,''))));

CREATE TABLE song_sections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id     uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  name        text NOT NULL,
  kind        text NOT NULL DEFAULT 'custom'
              CHECK (kind IN ('intro','verse','prechorus','chorus','bridge','riff','solo','outro','custom')),
  position    integer NOT NULL DEFAULT 0,
  status      text NOT NULL DEFAULT 'todo'
              CHECK (status IN ('todo','learning','practiced','mastered')),
  tabs        text,
  notes       text,
  tempo_bpm   integer CHECK (tempo_bpm BETWEEN 20 AND 320),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX song_sections_song_idx ON song_sections (song_id, position);
CREATE INDEX song_sections_user_idx ON song_sections (user_id);

CREATE TABLE song_status_history (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id     uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  note        text,
  changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX song_status_history_song_idx ON song_status_history (song_id, changed_at DESC);

-- -------------------------------------------------------------- sessões
CREATE TABLE practice_sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at       timestamptz NOT NULL DEFAULT now(),
  ended_at         timestamptz,
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  focus            text,
  song_ids         uuid[] NOT NULL DEFAULT '{}',
  exercises        text[] NOT NULL DEFAULT '{}',
  techniques       text[] NOT NULL DEFAULT '{}',
  rating           integer CHECK (rating BETWEEN 1 AND 5),
  notes            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX practice_sessions_user_idx ON practice_sessions (user_id, started_at DESC);

-- --------------------------------------------------------------- objetivos
CREATE TABLE goals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         text NOT NULL,
  description   text,
  category      text NOT NULL DEFAULT 'technique'
                CHECK (category IN ('song','solo','chord','scale','technique','rhythm','time','theory')),
  metric        text NOT NULL DEFAULT 'manual'
                CHECK (metric IN ('manual','sessions','minutes','songs')),
  target_value  numeric,
  current_value numeric NOT NULL DEFAULT 0,
  unit          text,
  due_date      date,
  status        text NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','completed','paused','archived')),
  song_id       uuid REFERENCES songs(id) ON DELETE SET NULL,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goals_user_idx ON goals (user_id, status);

-- -------------------------------------------------------------- competências
CREATE TABLE skills (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             text NOT NULL,
  kind             text NOT NULL DEFAULT 'technique'
                   CHECK (kind IN ('chord','scale','rhythm','technique','theory')),
  -- consulted = apenas consultado; practicing = em treino; mastered = dominado pelo utilizador
  status           text NOT NULL DEFAULT 'consulted'
                   CHECK (status IN ('consulted','practicing','mastered')),
  level            integer NOT NULL DEFAULT 0 CHECK (level BETWEEN 0 AND 5),
  notes            text,
  last_practiced_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX skills_user_idx ON skills (user_id, kind);
CREATE UNIQUE INDEX skills_unique_name ON skills (user_id, kind, lower(btrim(name)));

-- ------------------------------------------------------------ conteúdo/ficheiros
CREATE TABLE content_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id     uuid REFERENCES songs(id) ON DELETE SET NULL,
  name        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('musicxml','midi','pdf','tab_json','image','text')),
  mime_type   text,
  byte_size   integer NOT NULL DEFAULT 0,
  data        bytea,
  json_content jsonb,
  fidelity    text NOT NULL DEFAULT 'imported'
              CHECK (fidelity IN ('imported','authored','generated')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX content_files_user_idx ON content_files (user_id, created_at DESC);
CREATE INDEX content_files_song_idx ON content_files (song_id);

-- ------------------------------------------------------------- laboratório
CREATE TABLE exercises (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       text NOT NULL,
  kind       text NOT NULL DEFAULT 'improv'
             CHECK (kind IN ('improv','scale','progression','rhythm','technique','ear')),
  config     jsonb NOT NULL DEFAULT '{}',
  notes      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exercises_user_idx ON exercises (user_id, kind);

-- -------------------------------------------------------- feedback de sugestões
CREATE TABLE recommendation_feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_key text NOT NULL,
  vote       text NOT NULL CHECK (vote IN ('like','dislike','done','skip')),
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recommendation_feedback_user_idx ON recommendation_feedback (user_id, target_key);

-- ---------------------------------------------------------------- definições
CREATE TABLE settings (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme       text NOT NULL DEFAULT 'midnight',
  accent      text NOT NULL DEFAULT 'amber',
  fret_count  integer NOT NULL DEFAULT 12 CHECK (fret_count BETWEEN 5 AND 24),
  left_handed boolean NOT NULL DEFAULT false,
  notation    jsonb NOT NULL DEFAULT '{"showTab": true, "showStaff": true, "zoom": 1}',
  metronome   jsonb NOT NULL DEFAULT '{"bpm": 90, "beats": 4, "subdivision": 1, "accent": true}',
  microphone  jsonb NOT NULL DEFAULT '{"consent": false}',
  privacy     jsonb NOT NULL DEFAULT '{"analytics": false, "externalLinks": true}',
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------ registo de atividade
CREATE TABLE activity_events (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type  text NOT NULL,
  entity_type text,
  entity_id   uuid,
  label       text,
  payload     jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_events_user_idx ON activity_events (user_id, created_at DESC);

CREATE TABLE backups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL DEFAULT 'export' CHECK (kind IN ('export','import')),
  mode        text,
  items       jsonb NOT NULL DEFAULT '{}',
  byte_size   integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX backups_user_idx ON backups (user_id, created_at DESC);

-- ------------------------------------------------- catálogo de acordes (global)
CREATE TABLE chords (
  id           text PRIMARY KEY,
  name         text NOT NULL,
  root         text NOT NULL,
  quality      text NOT NULL,
  category     text NOT NULL,
  family       text NOT NULL,
  difficulty   integer NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
  notes        text[] NOT NULL,
  intervals    text[] NOT NULL,
  construction text NOT NULL,
  positions    jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX chords_root_idx ON chords (root);
CREATE INDEX chords_category_idx ON chords (category);
CREATE INDEX chords_name_idx ON chords (lower(name));

CREATE TABLE chord_user_state (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chord_id   text NOT NULL REFERENCES chords(id) ON DELETE CASCADE,
  is_favorite boolean NOT NULL DEFAULT false,
  status     text NOT NULL DEFAULT 'none'
             CHECK (status IN ('none','practicing','mastered')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, chord_id)
);

-- =====================================================================  RLS
-- A aplicação liga-se com a role fretflow_app, que não é proprietária das tabelas:
-- toda a leitura/escrita depende de app.user_id definido por pedido autenticado.

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles','instruments','songs','song_sections','song_status_history',
    'practice_sessions','goals','skills','content_files','exercises',
    'recommendation_feedback','settings','activity_events','backups','chord_user_state',
    'auth_sessions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %1$s_owner ON %1$I
      USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
      WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid)$f$, t);
  END LOOP;

  EXECUTE 'ALTER TABLE users ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE users FORCE ROW LEVEL SECURITY';
  EXECUTE $p$CREATE POLICY users_owner ON users
    USING (id = nullif(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (id = nullif(current_setting('app.user_id', true), '')::uuid)$p$;

  EXECUTE 'ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE login_attempts FORCE ROW LEVEL SECURITY';
END $$;

-- Catálogo de acordes: leitura pública dentro da app (conteúdo, não dados pessoais).
ALTER TABLE chords ENABLE ROW LEVEL SECURITY;
CREATE POLICY chords_read ON chords FOR SELECT USING (true);

-- ------------------------------------------------------------------ triggers
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','profiles','instruments','songs','song_sections',
    'practice_sessions','goals','skills','exercises','content_files'] LOOP
    EXECUTE format('CREATE TRIGGER %1$s_touch BEFORE UPDATE ON %1$I
      FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
  END LOOP;
END $$;
