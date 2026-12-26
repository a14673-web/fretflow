// GET /api/sources — quais são as fontes, com que licença, e se podem ser usadas
// em contexto comercial. Serve a interface e a documentação viva do projeto.

import { Router } from 'express'
import { adminPool } from '../db.js'
import { wrap } from '../lib/http.js'
import { musicbrainzQueue } from '../lib/rateLimit.js'

const router = Router()

router.get('/', wrap(async (_req, res) => {
  const { rows } = await adminPool.query(
    `SELECT id, label, url, license, commercial_ok, attribution, notes, enabled
       FROM sources ORDER BY commercial_ok DESC, label`,
  )
  const nonCommercial = rows.filter((s) => !s.commercial_ok).map((s) => s.id)
  res.json({
    sources: rows,
    nonCommercialSources: nonCommercial,
    notice: nonCommercial.length
      ? 'As fontes marcadas como não comerciais não podem alimentar qualquer oferta paga, patrocinada ou promocional.'
      : null,
    queue: musicbrainzQueue.state(),
  })
}))

export default router
