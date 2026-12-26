import type { Level, SectionStatus, SongStatus } from './types'

export const SONG_STATUS_LABEL: Record<SongStatus, string> = {
  known: 'Já sei tocar',
  learning: 'Estou a aprender',
  want: 'Quero aprender',
  paused: 'Pausada',
}

export const SONG_STATUS_CHIP: Record<SongStatus, string> = {
  known: 'ok', learning: 'accent', want: '', paused: 'warn',
}

export const SECTION_STATUS_LABEL: Record<SectionStatus, string> = {
  todo: 'Por começar',
  learning: 'Em aprendizagem',
  practiced: 'Praticada',
  mastered: 'Dominada',
}

export const LEVEL_LABEL: Record<Level, string> = {
  beginner: 'Iniciante',
  elementary: 'Básico',
  intermediate: 'Intermédio',
  advanced: 'Avançado',
}

export const SECTION_KIND_LABEL: Record<string, string> = {
  intro: 'Introdução', verse: 'Verso', prechorus: 'Pré-refrão', chorus: 'Refrão',
  bridge: 'Ponte', riff: 'Riff', solo: 'Solo', outro: 'Final', custom: 'Personalizada',
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds < 0) return '0 min'
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  if (h && m) return `${h}h ${m}min`
  if (h) return `${h}h`
  if (m) return `${m} min`
  return `${Math.round(seconds)} s`
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rest = s % 60
  return `${String(m).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-PT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return 'nunca'
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.round(diff / 60000)
  if (mins < 1) return 'agora'
  if (mins < 60) return `há ${mins} min`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.round(hours / 24)
  if (days === 1) return 'ontem'
  if (days < 30) return `há ${days} dias`
  const months = Math.round(days / 30)
  if (months < 12) return `há ${months} mês${months > 1 ? 'es' : ''}`
  return `há ${Math.round(months / 12)} ano(s)`
}

export function initials(text: string | null | undefined): string {
  if (!text) return '♪'
  return text.trim().slice(0, 2).toUpperCase()
}

export function difficultyLabel(d: number | null | undefined): string {
  if (!d) return 'Não definida'
  return `${d}/5`
}

export function percent(value: number, total: number): number {
  if (!total) return 0
  return Math.round((value / total) * 100)
}
