export type SongStatus = 'known' | 'learning' | 'want' | 'paused'
export type SectionStatus = 'todo' | 'learning' | 'practiced' | 'mastered'
export type SectionKind = 'intro' | 'verse' | 'prechorus' | 'chorus' | 'bridge' | 'riff' | 'solo' | 'outro' | 'custom'
export type Level = 'beginner' | 'elementary' | 'intermediate' | 'advanced'

export interface User { email: string; displayName: string | null }

export interface Profile {
  user_id: string
  display_name: string | null
  level: Level
  experience_months: number | null
  favorite_genres: string[]
  favorite_artists: string[]
  main_goal: string | null
  known_chords: string[]
  known_techniques: string[]
  struggles: string[]
  daily_goal_minutes: number
  onboarded: boolean
}

export interface Instrument {
  id: string
  name: string
  kind: 'acoustic' | 'electric' | 'classical' | 'bass' | 'twelve_string' | 'other'
  string_count: number
  tuning: string[]
  fret_count: number
  is_default: boolean
  notes: string | null
}

export interface Settings {
  user_id: string
  theme: 'midnight' | 'graphite'
  accent: 'amber' | 'teal' | 'violet'
  fret_count: number
  left_handed: boolean
  notation: { showTab?: boolean; showStaff?: boolean; zoom?: number }
  metronome: { bpm?: number; beats?: number; subdivision?: number; accent?: boolean }
  microphone: { consent?: boolean }
  privacy: { analytics?: boolean; externalLinks?: boolean }
}

export interface Song {
  catalog_song_id: string | null
  catalog_artist_slug: string | null
  content_kind: 'song' | 'riff' | 'solo'
  rhythm_pattern: string | null
  rhythm_verified: boolean
  capo_verified: boolean
  tuning_verified: boolean
  work_verified: boolean
  difficulty_auto: { level: number | null; label: string; factors: string[]; confidence: string } | null
  id: string
  title: string
  artist: string | null
  album: string | null
  cover_url: string | null
  genre: string | null
  tuning: string[] | null
  capo: number
  song_key: string | null
  bpm: number | null
  difficulty: number | null
  difficulty_source: 'user' | 'estimate' | 'unknown'
  status: SongStatus
  is_favorite: boolean
  chords: string[]
  progression: string | null
  rhythm: string | null
  techniques: string[]
  notes: string | null
  source_url: string | null
  practice_seconds: number
  last_practiced_at: string | null
  started_at: string | null
  mastered_at: string | null
  created_at: string
  updated_at: string
  section_count?: number
  sections_mastered?: number
  file_count?: number
}

export interface SongSection {
  id: string
  song_id: string
  name: string
  kind: SectionKind
  position: number
  status: SectionStatus
  tabs: string | null
  notes: string | null
  tempo_bpm: number | null
}

export interface StatusHistoryEntry {
  id: number
  from_status: SongStatus | null
  to_status: SongStatus
  note: string | null
  changed_at: string
}

export interface PracticeSession {
  id: string
  started_at: string
  ended_at: string | null
  duration_seconds: number
  focus: string | null
  song_ids: string[]
  exercises: string[]
  techniques: string[]
  rating: number | null
  notes: string | null
  songs?: { id: string; title: string; artist: string | null }[]
}

export interface Goal {
  id: string
  title: string
  description: string | null
  category: 'song' | 'solo' | 'chord' | 'scale' | 'technique' | 'rhythm' | 'time' | 'theory'
  metric: 'manual' | 'sessions' | 'minutes' | 'songs'
  target_value: number | null
  current_value: number
  unit: string | null
  due_date: string | null
  status: 'active' | 'completed' | 'paused' | 'archived'
  song_id: string | null
  song_title?: string | null
  completed_at: string | null
}

export interface Skill {
  id: string
  name: string
  kind: 'chord' | 'scale' | 'rhythm' | 'technique' | 'theory'
  status: 'consulted' | 'practicing' | 'mastered'
  level: number
  notes: string | null
  last_practiced_at: string | null
}

export interface ChordPosition {
  frets: number[]
  fingers: number[]
  barres: { fret: number; fromString: number; toString: number }[]
  baseFret: number
  notes: (string | null)[]
  label: string
  source: 'open' | 'movable'
  difficulty: number
}

export interface Chord {
  id: string
  name: string
  root: string
  quality: string
  category: string
  family: string
  difficulty: number
  notes: string[]
  intervals: string[]
  construction: string
  positions: ChordPosition[]
  is_favorite?: boolean
  user_status?: 'none' | 'practicing' | 'mastered'
}

export interface ProgressOverview {
  songs: { byStatus: Record<SongStatus, number>; total: number }
  practice: {
    total_seconds: number; total_sessions: number; week_seconds: number; month_seconds: number
    avg_seconds: number; sessions30d: number; longest30d: number; streakDays: number
  }
  daily: { day: string; seconds: number; sessions: number }[]
  weekly: { week: string; seconds: number; sessions: number }[]
  goals: Record<string, number>
  skills: { kind: string; status: string; n: number }[]
  sections: { total: number; mastered: number; in_progress: number }
  topSongs: { id: string; title: string; artist: string | null; practice_seconds: number; status: SongStatus }[]
  generatedAt: string
}

export interface ActivityEvent {
  id: number
  event_type: string
  entity_type: string | null
  entity_id: string | null
  label: string | null
  payload: Record<string, unknown>
  created_at: string
}

export interface Recommendation {
  key: string
  kind: 'library' | 'focus' | 'chord' | 'technique' | 'catalog'
  title: string
  subtitle: string
  reason: string
  reasons: string[]
  score: number
  meta: Record<string, unknown>
  actions: { label: string; href?: string; action?: string; songId?: string }[]
}

export interface ContentFile {
  id: string
  song_id: string | null
  name: string
  kind: 'musicxml' | 'midi' | 'pdf' | 'tab_json' | 'image' | 'text'
  mime_type: string | null
  byte_size: number
  fidelity: 'imported' | 'authored' | 'generated'
  json_content?: unknown
  created_at: string
}

export interface DiscoveryPiece {
  id: string
  title: string
  credit: string
  era: string
  genre: string
  key: string
  chords: string[]
  progression: string | null
  techniques: string[]
  difficulty: number
  bpm: number | null
  notes: string
  links: { label: string; url: string }[]
  inLibrary: boolean
  license: string
}

export interface TeacherTopic {
  id: string
  title: string
  category: string
  why: string
  levels: Level[]
  steps: string[]
  mistakes: string[]
  drill: string
  relatedChords: string[]
  levelAdaptation?: Record<Level, string>
}
