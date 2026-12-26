-- FretFlow :: 006 — motor de análise de áudio (fila, progresso, cache e revisão)
-- ADITIVA e idempotente. Reaproveita analysis_jobs/analysis_results da migração
-- 003 e não toca em dados existentes.

-- ------------------------------------------------------------------ fila/progresso
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS progress     smallint NOT NULL DEFAULT 0;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS stage        text;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS analysis_key text;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS audio_meta   jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS engine       text;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS source_kind  text NOT NULL DEFAULT 'user-upload';
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS reviewed_at  timestamptz;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS cached_from  uuid;
ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS updated_at   timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'analysis_jobs_reviewed_by_user_fkey'
  ) THEN
    ALTER TABLE analysis_jobs
      ADD CONSTRAINT analysis_jobs_reviewed_by_user_fkey
      FOREIGN KEY (cached_from) REFERENCES analysis_jobs(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Uma análise válida por (utilizador, chave do áudio): é esta restrição que
-- garante que o mesmo ficheiro nunca é analisado duas vezes.
CREATE UNIQUE INDEX IF NOT EXISTS analysis_jobs_cache_idx
  ON analysis_jobs (user_id, analysis_key)
  WHERE analysis_key IS NOT NULL AND status = 'done';

CREATE INDEX IF NOT EXISTS analysis_jobs_status_idx ON analysis_jobs (status, created_at);

-- ------------------------------------------------------------------ resultado
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS beats        jsonb;
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS tempo_map    jsonb;
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS key_candidates jsonb;
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS confidence   jsonb;
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS sections_meta jsonb;
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS limitations  text[] NOT NULL DEFAULT '{}';
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS basis        text NOT NULL DEFAULT 'estimated-analysis';
ALTER TABLE analysis_results ADD COLUMN IF NOT EXISTS reviewed     jsonb;

-- ------------------------------------------------------------------ permissões
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fretflow_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON analysis_jobs, analysis_results TO fretflow_app';
  END IF;
END $$;

-- ------------------------------------------------------------------ registo
INSERT INTO sources (id, label, url, license, commercial_ok, attribution, notes) VALUES
  ('fretflow-audio', 'FretFlow — motor de análise de áudio (no servidor)', '/tools',
   'Motor próprio (código do projeto)', true,
   'Análise feita pelo FretFlow sobre áudio fornecido pelo utilizador.',
   'Estimativas de tonalidade, acordes e andamento. Não é transcrição: não identifica a posição exata tocada.')
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label, url = EXCLUDED.url, license = EXCLUDED.license,
  attribution = EXCLUDED.attribution, notes = EXCLUDED.notes;
