-- FretFlow :: 004 — ano de lançamento em music_recordings
-- ADITIVA e idempotente. A 003 já está aplicada em ambientes existentes e não se
-- reescreve: qualquer correção posterior entra numa migração nova.
-- Motivo: a MusicBrainz devolve datas parciais ("1994", "1994-05"). Só uma data
-- completa pode ir para uma coluna date; o ano fica sempre guardado quando existe.

ALTER TABLE music_recordings ADD COLUMN IF NOT EXISTS first_release_year integer;

CREATE INDEX IF NOT EXISTS music_recordings_year_idx
  ON music_recordings (first_release_year) WHERE first_release_year IS NOT NULL;
