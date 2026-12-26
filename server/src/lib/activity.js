import { q } from '../db.js'

export async function logEvent(userId, eventType, { entityType = null, entityId = null, label = null, payload = {} } = {}) {
  try {
    await q(userId,
      `INSERT INTO activity_events (user_id, event_type, entity_type, entity_id, label, payload)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, eventType, entityType, entityId, label, JSON.stringify(payload)],
    )
  } catch (err) {
    console.error('[activity] falha ao registar evento', eventType, err.message)
  }
}
