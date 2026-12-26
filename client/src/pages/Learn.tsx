import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useApi, useApp, errorMessage } from '../lib/store'
import { post } from '../lib/api'
import { Card, CardTitle, EmptyState, InfoNote, Loading } from '../components/ui'
import { Icon } from '../components/Icons'
import { LESSONS, TECHNIQUES, PRACTICE_PRINCIPLES, type Lesson } from '../data/theory'
import type { TeacherTopic } from '../lib/types'
import { LEVEL_LABEL } from '../lib/format'

export function LearnPage() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'teacher' | 'theory' | 'techniques'>('teacher')
  const [openLesson, setOpenLesson] = useState<string | null>(null)

  return (
    <div className="stack fade-in" style={{ gap: 18 }}>
      <div className="page-head">
        <div>
          <h1>Aprender</h1>
          <p>
            Professor de guitarra com regras musicais verificadas, teoria progressiva e técnicas com exercícios práticos.
          </p>
        </div>
      </div>

      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        <button className={tab === 'teacher' ? 'active' : ''} onClick={() => setTab('teacher')}>Professor</button>
        <button className={tab === 'theory' ? 'active' : ''} onClick={() => setTab('theory')}>Teoria</button>
        <button className={tab === 'techniques' ? 'active' : ''} onClick={() => setTab('techniques')}>Técnicas</button>
      </div>

      {tab === 'teacher' && <TeacherPanel initialQuestion={params.get('q') ?? ''} />}

      {tab === 'theory' && (
        <div className="stack">
          <InfoNote>
            Conteúdo organizado por nível. Cada lição liga a teoria à prática real no braço da guitarra.
          </InfoNote>
          {LESSONS.map((lesson) => (
            <LessonCard
              key={lesson.id}
              lesson={lesson}
              open={openLesson === lesson.id}
              onToggle={() => setOpenLesson(openLesson === lesson.id ? null : lesson.id)}
            />
          ))}
        </div>
      )}

      {tab === 'techniques' && (
        <div className="stack">
          <div className="grid two">
            {TECHNIQUES.map((tech) => (
              <Card key={tech.name}>
                <div className="row between" style={{ marginBottom: 6 }}>
                  <h3 style={{ fontSize: '0.98rem' }}>{tech.name}</h3>
                  <span className="chip">{tech.level}</span>
                </div>
                <p className="muted-2" style={{ fontSize: '0.88rem', marginBottom: 10 }}>{tech.detail}</p>
                <Link className="btn sm" to={`/learn?q=${encodeURIComponent(tech.name)}`}>
                  <Icon name="sparkles" size={13} /> Pedir exercício
                </Link>
              </Card>
            ))}
          </div>
          <Card>
            <CardTitle title="Princípios de prática" />
            <ul style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.7 }}>
              {PRACTICE_PRINCIPLES.map((p) => <li key={p}>{p}</li>)}
            </ul>
          </Card>
        </div>
      )}
    </div>
  )
}

function LessonCard({ lesson, open, onToggle }: { lesson: Lesson; open: boolean; onToggle: () => void }) {
  return (
    <Card>
      <button
        className="row between"
        style={{ width: '100%', background: 'none', border: 0, color: 'inherit', textAlign: 'left', cursor: 'pointer', padding: 0 }}
        onClick={onToggle}
      >
        <div>
          <h3 style={{ fontSize: '1.02rem' }}>{lesson.title}</h3>
          <p className="muted" style={{ fontSize: '0.86rem', margin: '2px 0 0' }}>{lesson.summary}</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="chip">{lesson.level}</span>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} />
        </div>
      </button>
      {open && (
        <div className="stack fade-in" style={{ marginTop: 16, gap: 14 }}>
          {lesson.sections.map((section) => (
            <div key={section.heading}>
              <h4 style={{ fontSize: '0.92rem', marginBottom: 6 }}>{section.heading}</h4>
              <ul style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.7 }}>
                {section.body.map((line) => <li key={line}>{line}</li>)}
              </ul>
            </div>
          ))}
          <div className="card tight" style={{ background: 'var(--surface-2)' }}>
            <h4 style={{ fontSize: '0.88rem', marginBottom: 6 }}>Na guitarra</h4>
            <ul style={{ paddingLeft: 18, fontSize: '0.88rem', lineHeight: 1.65 }}>
              {lesson.guitar.map((g) => <li key={g}>{g}</li>)}
            </ul>
          </div>
          <div className="chip accent" style={{ alignSelf: 'flex-start' }}>Exercício: {lesson.practice}</div>
        </div>
      )}
    </Card>
  )
}

type AskResponse = {
  engine: string
  matched: boolean
  answer?: string
  topic?: TeacherTopic
  alternatives?: { id: string; title: string; category?: string }[]
  context?: {
    level: string
    adaptation: string | null
    sessionLength: number
    relatedSongs: { id: string; title: string; artist: string | null; status: string }[]
    struggles: string[]
  }
}

function TeacherPanel({ initialQuestion }: { initialQuestion: string }) {
  const { toast } = useApp()
  const [question, setQuestion] = useState(initialQuestion)
  const [result, setResult] = useState<AskResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const topics = useApi<{ topics: { id: string; title: string; category: string }[]; note: string }>('/teacher/topics')

  const ask = async (q: string, topicId?: string) => {
    setLoading(true)
    try {
      const res = await post<AskResponse>('/teacher/ask', { question: q, topicId })
      setResult(res)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="stack">
      <Card>
        <CardTitle title="Pergunta ao professor" action={<span className="chip">regras musicais</span>} />
        <div className="row" style={{ gap: 8 }}>
          <input
            className="input" style={{ flex: '1 1 240px' }}
            placeholder="Ex.: como faço pestana sem abafar as cordas?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void ask(question) }}
          />
          <button className="btn primary" onClick={() => void ask(question)} disabled={loading || !question.trim()}>
            <Icon name="sparkles" size={15} /> {loading ? 'A procurar…' : 'Perguntar'}
          </button>
        </div>
        <InfoNote>
          <strong>Limitação declarada:</strong> esta instalação não tem integração de IA generativa ligada. O professor
          funciona com uma base de regras musicais verificadas e com os teus dados reais; não inventa respostas —
          quando não sabe, diz que não tem tópico verificado.
        </InfoNote>
        <div className="row" style={{ gap: 6, marginTop: 10 }}>
          {topics.data?.topics.slice(0, 8).map((t) => (
            <button key={t.id} className="chip click" onClick={() => { setQuestion(t.title); void ask('', t.id) }}>
              {t.title}
            </button>
          ))}
        </div>
      </Card>

      {loading && <Loading rows={2} />}

      {result && !result.matched && (
        <Card>
          <p style={{ fontSize: '0.92rem' }}>{result.answer}</p>
          <div className="row" style={{ gap: 6, marginTop: 8 }}>
            {result.alternatives?.map((a) => (
              <button key={a.id} className="chip click" onClick={() => void ask(a.title, a.id)}>{a.title}</button>
            ))}
          </div>
        </Card>
      )}

      {result?.topic && (
        <div className="grid two">
          <Card>
            <CardTitle title={result.topic.title} action={<span className="chip accent">{result.topic.category}</span>} />
            <p className="muted-2" style={{ fontSize: '0.9rem' }}>{result.topic.why}</p>
            <div className="divider" />
            <h4 style={{ fontSize: '0.88rem', marginBottom: 6 }}>Passos</h4>
            <ol style={{ paddingLeft: 18, fontSize: '0.9rem', lineHeight: 1.7 }}>
              {result.topic.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            <div className="divider" />
            <h4 style={{ fontSize: '0.88rem', marginBottom: 6 }}>Erros comuns</h4>
            <ul style={{ paddingLeft: 18, fontSize: '0.88rem', lineHeight: 1.6, color: 'var(--text-2)' }}>
              {result.topic.mistakes.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </Card>

          <Card>
            <CardTitle title="Adaptado a ti" action={result.context && <span className="chip">{LEVEL_LABEL[result.context.level as keyof typeof LEVEL_LABEL] ?? result.context.level}</span>} />
            {result.context?.adaptation && (
              <div className="chip accent" style={{ marginBottom: 10, whiteSpace: 'normal', textAlign: 'left' }}>
                {result.context.adaptation}
              </div>
            )}
            <div className="stack" style={{ gap: 8 }}>
              <div className="row between"><span className="tiny muted">Duração sugerida</span><strong>{result.context?.sessionLength ?? 20} min</strong></div>
              {result.context?.struggles?.length ? (
                <div className="tiny muted">Dificuldades que registaste: {result.context.struggles.join(', ')}</div>
              ) : null}
            </div>
            <div className="divider" />
            <h4 style={{ fontSize: '0.88rem', marginBottom: 6 }}>Exercício</h4>
            <p style={{ fontSize: '0.9rem' }}>{result.topic.drill}</p>
            {result.topic.relatedChords?.length ? (
              <div className="row" style={{ gap: 6, marginTop: 8 }}>
                {result.topic.relatedChords.map((c) => (
                  <Link key={c} className="chip click" to={`/chords/${encodeURIComponent(c)}`}>{c}</Link>
                ))}
              </div>
            ) : null}
            <div className="divider" />
            <h4 style={{ fontSize: '0.88rem', marginBottom: 6 }}>Da tua biblioteca</h4>
            {result.context?.relatedSongs.length ? (
              <div className="list">
                {result.context.relatedSongs.map((s) => (
                  <Link key={s.id} to={`/songs/${s.id}`} className="list-item">
                    <div style={{ flex: 1 }}>
                      <div className="title">{s.title}</div>
                      <div className="sub">{s.artist || '—'}</div>
                    </div>
                    <Icon name="chevronRight" size={15} />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="tiny muted">Sem músicas da tua biblioteca ligadas a este tópico.</p>
            )}
          </Card>
        </div>
      )}

      {!result && !loading && (
        <EmptyState
          icon="book"
          title="Escolhe um tópico"
          description="Podes escrever uma pergunta em linguagem natural (é feita correspondência por palavras-chave) ou escolher um dos tópicos acima."
        />
      )}
    </div>
  )
}
