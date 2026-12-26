import React, { useEffect } from 'react'
import { Icon } from './Icons'

export function Card({ children, className = '', ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card ${className}`} {...rest}>{children}</div>
}

export function CardTitle({ title, action }: { title: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="card-title">
      <h3>{title}</h3>
      {action}
    </div>
  )
}

export function Stat({ value, label, hint }: { value: React.ReactNode; label: string; hint?: string }) {
  return (
    <div className="stat">
      <span className="value">{value}</span>
      <span className="label">{label}</span>
      {hint && <span className="tiny muted">{hint}</span>}
    </div>
  )
}

export function Field({
  label, hint, children, htmlFor,
}: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

export function EmptyState({
  title, description, action, icon = 'music',
}: { title: string; description: string; action?: React.ReactNode; icon?: Parameters<typeof Icon>[0]['name'] }) {
  return (
    <div className="empty">
      <div style={{ display: 'grid', placeItems: 'center', marginBottom: 10, color: 'var(--text-3)' }}>
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 64 }} />
      ))}
    </div>
  )
}

export function Modal({
  open, onClose, title, children, footer, wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  footer?: React.ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn ghost icon" onClick={onClose} aria-label="Fechar"><Icon name="close" size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({
  open, title, message, confirmLabel = 'Confirmar', danger, onConfirm, onCancel, busy,
}: {
  open: boolean
  title: string
  message: React.ReactNode
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
  busy?: boolean
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={(
        <>
          <button className="btn" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm} disabled={busy}>
            {busy ? 'A processar…' : confirmLabel}
          </button>
        </>
      )}
    >
      <div className="muted-2" style={{ fontSize: '0.92rem' }}>{message}</div>
    </Modal>
  )
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null
  return <div className="chip bad" style={{ marginBottom: 10 }}><Icon name="warning" size={14} /> {message}</div>
}

export function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="row" style={{
      gap: 8, alignItems: 'flex-start', background: 'var(--surface-2)',
      border: '1px solid var(--line-soft)', borderRadius: 10, padding: '10px 12px',
      fontSize: '0.8rem', color: 'var(--text-2)',
    }}>
      <span style={{ color: 'var(--text-3)', marginTop: 1 }}><Icon name="info" size={15} /></span>
      <div>{children}</div>
    </div>
  )
}

export function Pills<T extends string | number>({
  options, value, onChange, allowEmpty = true,
}: {
  options: { value: T; label: string }[]
  value: T | null
  onChange: (v: T | null) => void
  allowEmpty?: boolean
}) {
  return (
    <div className="row" style={{ gap: 6 }}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          className={`chip click ${value === o.value ? 'active' : ''}`}
          onClick={() => onChange(allowEmpty && value === o.value ? null : o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
