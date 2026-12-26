-- Fase 6: motor de acordes, tablaturas, partituras e ritmos.
-- Aditiva: não altera dados existentes, só acrescenta colunas e tabelas.

-- ---------------------------------------------------------------- acordes
ALTER TABLE chords ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}';
ALTER TABLE chords ADD COLUMN IF NOT EXISTS catalog_source text NOT NULL DEFAULT 'catalog';
ALTER TABLE chords ADD COLUMN IF NOT EXISTS formula jsonb;

-- posições de guitarra (catálogo verificado + geradas e validadas pelo motor)
CREATE TABLE IF NOT EXISTS chord_voicings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chord_id text NOT NULL REFERENCES chords(id) ON DELETE CASCADE,
  tuning text NOT NULL DEFAULT 'standard',
  capo integer NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0,
  label text,
  frets integer[] NOT NULL,
  fingers integer[] NOT NULL,
  barres jsonb NOT NULL DEFAULT '[]',
  base_fret integer NOT NULL DEFAULT 1,
  span integer,
  difficulty integer,
  open_strings integer[] NOT NULL DEFAULT '{}',
  muted_strings integer[] NOT NULL DEFAULT '{}',
  notes text[] NOT NULL DEFAULT '{}',
  source text NOT NULL DEFAULT 'catalog',       -- 'catalog' | 'computed'
  generated_by text,                             -- 'fretflow-voicing-1'
  valid boolean NOT NULL DEFAULT true,
  validation jsonb NOT NULL DEFAULT '{}',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (chord_id, tuning, capo, source, frets)
);
CREATE INDEX IF NOT EXISTS chord_voicings_chord_idx ON chord_voicings (chord_id, tuning, capo, position);

-- ----------------------------------------------------------------- ritmos
CREATE TABLE IF NOT EXISTS rhythm_patterns (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text,
  subdivision integer NOT NULL DEFAULT 8,        -- 4, 8 ou 16 passos por compasso
  beats_per_bar integer NOT NULL DEFAULT 4,
  pattern jsonb NOT NULL,                        -- [{step, stroke: D|U|-, accent, rest}]
  difficulty integer NOT NULL DEFAULT 1,
  basis text NOT NULL DEFAULT 'suggestion',      -- 'verified-source' | 'suggestion'
  origin text,                                   -- de onde vem (ou porque é sugestão)
  source_id text REFERENCES sources(id),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

INSERT INTO sources (id, label, url, license, commercial_ok, attribution, notes) VALUES
  ('fretflow-rhythms', 'FretFlow — padrões de ritmo didáticos', '/rhythms',
   'Conteúdo didático do projeto (não transcrito de gravações)', true,
   'Padrões de batida de uso comum no ensino da guitarra, descritos pelo FretFlow.',
   'São sugestões de acompanhamento. Só é «verificado» quando existe fonte para a gravação concreta.'),
  ('user-score', 'Partitura enviada pelo utilizador', '/scores',
   'Fornecido pelo utilizador (direito de uso próprio)', true,
   'Documento carregado pelo próprio utilizador; o FretFlow não o redistribui.', NULL)
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label, url = EXCLUDED.url, license = EXCLUDED.license,
  attribution = EXCLUDED.attribution, notes = EXCLUDED.notes;

INSERT INTO rhythm_patterns (id, name, description, subdivision, beats_per_bar, pattern, difficulty, basis, origin, source_id) VALUES
  ('down-4', 'Quatro para baixo', 'Batida base: uma descida por tempo. Serve para sentir o pulso.', 4, 4,
   '[{"step":0,"stroke":"D","accent":true},{"step":1,"stroke":"D","accent":true},{"step":2,"stroke":"D","accent":true},{"step":3,"stroke":"D","accent":true}]',
   1, 'suggestion', 'Padrão didático do FretFlow — não é a batida de nenhuma gravação.', 'fretflow-rhythms'),
  ('down-up-8', 'Colcheias alternadas', 'Desce e sobe em cada tempo (1 e 2 e 3 e 4 e).', 8, 4,
   '[{"step":0,"stroke":"D","accent":true},{"step":1,"stroke":"U","accent":false},{"step":2,"stroke":"D","accent":false},{"step":3,"stroke":"U","accent":false},{"step":4,"stroke":"D","accent":true},{"step":5,"stroke":"U","accent":false},{"step":6,"stroke":"D","accent":false},{"step":7,"stroke":"U","accent":false}]',
   2, 'suggestion', 'Padrão didático do FretFlow.', 'fretflow-rhythms'),
  ('d-du-udu', 'D DU UDU', 'Batida pop/folk muito usada: baixo no 1, contratempo no 2 e 3.', 8, 4,
   '[{"step":0,"stroke":"D","accent":true},{"step":1,"stroke":"-","accent":false},{"step":2,"stroke":"D","accent":false},{"step":3,"stroke":"U","accent":false},{"step":4,"stroke":"-","accent":false},{"step":5,"stroke":"U","accent":false},{"step":6,"stroke":"D","accent":true},{"step":7,"stroke":"U","accent":false}]',
   3, 'suggestion', 'Convenção de acompanhamento descrita pelo FretFlow; não vem de uma gravação concreta.', 'fretflow-rhythms'),
  ('folk-dduud', 'Folk (D D U U D)', 'Batida folk com acentos no 1 e no 3.', 8, 4,
   '[{"step":0,"stroke":"D","accent":true},{"step":1,"stroke":"-","accent":false},{"step":2,"stroke":"D","accent":false},{"step":3,"stroke":"U","accent":false},{"step":4,"stroke":"U","accent":false},{"step":5,"stroke":"-","accent":false},{"step":6,"stroke":"D","accent":true},{"step":7,"stroke":"-","accent":false}]',
   3, 'suggestion', 'Convenção de acompanhamento descrita pelo FretFlow.', 'fretflow-rhythms'),
  ('ballad-16', 'Balada em semicolcheias', 'Arpejo lento em semicolcheias com acento no tempo.', 16, 4,
   '[{"step":0,"stroke":"D","accent":true},{"step":1,"stroke":"-","accent":false},{"step":2,"stroke":"D","accent":false},{"step":3,"stroke":"U","accent":false},{"step":4,"stroke":"-","accent":false},{"step":5,"stroke":"U","accent":false},{"step":6,"stroke":"D","accent":false},{"step":7,"stroke":"U","accent":false},{"step":8,"stroke":"D","accent":true},{"step":9,"stroke":"-","accent":false},{"step":10,"stroke":"D","accent":false},{"step":11,"stroke":"U","accent":false},{"step":12,"stroke":"-","accent":false},{"step":13,"stroke":"U","accent":false},{"step":14,"stroke":"D","accent":false},{"step":15,"stroke":"U","accent":false}]',
   4, 'suggestion', 'Padrão didático do FretFlow.', 'fretflow-rhythms'),
  ('waltz-3', 'Valsa (3/4)', 'Um baixo e duas subidas por compasso — 3/4.', 6, 3,
   '[{"step":0,"stroke":"D","accent":true},{"step":1,"stroke":"-","accent":false},{"step":2,"stroke":"U","accent":false},{"step":3,"stroke":"-","accent":false},{"step":4,"stroke":"U","accent":false},{"step":5,"stroke":"-","accent":false}]',
   2, 'suggestion', 'Padrão didático do FretFlow para 3/4.', 'fretflow-rhythms'),
  ('reggae-skank', 'Skank', 'Só os contratempos: as subidas nos «e».', 8, 4,
   '[{"step":0,"stroke":"-","accent":false},{"step":1,"stroke":"U","accent":true},{"step":2,"stroke":"-","accent":false},{"step":3,"stroke":"U","accent":true},{"step":4,"stroke":"-","accent":false},{"step":5,"stroke":"U","accent":true},{"step":6,"stroke":"-","accent":false},{"step":7,"stroke":"U","accent":true}]',
   3, 'suggestion', 'Convenção de estilo descrita pelo FretFlow; não transcreve nenhuma gravação.', 'fretflow-rhythms')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, description = EXCLUDED.description, subdivision = EXCLUDED.subdivision,
  beats_per_bar = EXCLUDED.beats_per_bar, pattern = EXCLUDED.pattern, difficulty = EXCLUDED.difficulty,
  basis = EXCLUDED.basis, origin = EXCLUDED.origin, source_id = EXCLUDED.source_id;

-- ---------------------------------------------------- metadados de partitura
ALTER TABLE content_files ADD COLUMN IF NOT EXISTS score_meta jsonb;
ALTER TABLE content_files ADD COLUMN IF NOT EXISTS has_tab boolean;
ALTER TABLE content_files ADD COLUMN IF NOT EXISTS has_score boolean;

-- estado de prática de progressões (retoma, velocidade, secção)
CREATE TABLE IF NOT EXISTS practice_settings (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope text NOT NULL,                 -- 'song' | 'analysis' | 'progression'
  scope_id text NOT NULL,
  bpm integer,
  transpose integer NOT NULL DEFAULT 0,
  tuning text NOT NULL DEFAULT 'standard',
  capo integer NOT NULL DEFAULT 0,
  section text,
  loop_section boolean NOT NULL DEFAULT false,
  count_in_bars integer NOT NULL DEFAULT 1,
  rhythm_id text REFERENCES rhythm_patterns(id),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scope, scope_id)
);
