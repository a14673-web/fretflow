// MusicBrainz falsa, só para testes. Corre em 127.0.0.1 e devolve respostas
// com a mesma forma da API real, para exercitar o cliente sem gastar quota
// nem depender da rede. Registra cabeçalhos e tempos de chegada.

import http from 'node:http'

const PORT = Number(process.env.FAKE_MB_PORT || 3199)
const log = []

const recordings = {
  count: 3,
  recordings: [
    {
      id: 'aaaaaaaa-1111-4111-8111-111111111111',
      title: 'Wish You Were Here',
      length: 334000,
      score: 100,
      isrcs: ['GBN9Y7900001'],
      'first-release-date': '1975-09-12',
      'artist-credit': [{ name: 'Pink Floyd', artist: { id: 'bbbbbbbb-2222-4222-8222-222222222222', name: 'Pink Floyd', 'sort-name': 'Pink Floyd', country: 'GB', type: 'Group' } }],
      relations: [{ type: 'performance', work: { id: 'cccccccc-3333-4333-8333-333333333333', title: 'Wish You Were Here' } }],
    },
    {
      id: 'aaaaaaaa-1111-4111-8111-111111111112',
      title: 'Wish You Were Here (live)',
      length: 380000,
      score: 92,
      isrcs: [],
      'first-release-date': '1988-04-02',
      'artist-credit': [{ name: 'Pink Floyd', artist: { id: 'bbbbbbbb-2222-4222-8222-222222222222', name: 'Pink Floyd' } }],
      relations: [{ type: 'performance', work: { id: 'cccccccc-3333-4333-8333-333333333333', title: 'Wish You Were Here' } }],
    },
    {
      id: 'aaaaaaaa-1111-4111-8111-111111111113',
      title: 'Wish You Were Here',
      length: 300000,
      score: 70,
      isrcs: [],
      'first-release-date': '2011',
      'artist-credit': [{ name: 'Outra Banda Qualquer', artist: { id: 'dddddddd-4444-4444-8444-444444444444', name: 'Outra Banda Qualquer' } }],
      relations: [{ type: 'performance', work: { id: 'cccccccc-3333-4333-8333-333333333333', title: 'Wish You Were Here' } }],
    },
  ],
}

const works = {
  count: 1,
  works: [
    {
      id: 'cccccccc-3333-4333-8333-333333333333',
      title: 'Wish You Were Here',
      score: 100,
      iswcs: ['T-010101010-1'],
      relations: [{ type: 'writer', artist: { id: 'bbbbbbbb-2222-4222-8222-222222222222', name: 'Pink Floyd' } }],
    },
  ],
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`)
  const query = url.searchParams.get('query') ?? ''
  if (url.pathname === '/__log') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(log))
  }
  if (url.pathname === '/__reset') {
    log.length = 0
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end('{"ok":true}')
  }

  log.push({
    at: Date.now(),
    path: url.pathname,
    query,
    userAgent: req.headers['user-agent'] ?? null,
    accept: req.headers.accept ?? null,
  })

  // Cenários de teste
  if (query.includes('FAIL503')) {
    res.writeHead(503, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ error: 'The MusicBrainz web server is currently busy.' }))
  }
  if (query.includes('EMPTY')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify({ count: 0, recordings: [], works: [] }))
  }
  if (query.includes('AMBIGUOUS')) {
    // duas gravações com o mesmo título e artistas diferentes, pontuação igual
    const body = {
      count: 2,
      recordings: [
        { ...recordings.recordings[0], relations: [], 'artist-credit': [{ name: 'Banda A', artist: { id: 'eeeeeeee-5555-4555-8555-555555555555', name: 'Banda A' } }] },
        { ...recordings.recordings[0], relations: [], id: 'aaaaaaaa-1111-4111-8111-111111111114', 'artist-credit': [{ name: 'Banda B', artist: { id: 'ffffffff-6666-4666-8666-666666666666', name: 'Banda B' } }] },
      ],
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(body))
  }

  // consulta directa: /ws/2/recording/<mbid> → objecto único, com relações
  const lookup = /\/recording\/([0-9a-f-]{36})$/.exec(url.pathname)
  if (lookup) {
    const id = lookup[1]
    const found = recordings.recordings.find((r) => r.id === id) ?? recordings.recordings[0]
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(found))
  }
  if (url.pathname.endsWith('/recording')) {
    // Tal como a fonte real: a pesquisa não traz relações com a obra.
    const body = { ...recordings, recordings: recordings.recordings.map((r) => ({ ...r, relations: [] })) }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(body))
  }
  if (url.pathname.endsWith('/work')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(works))
  }

  res.writeHead(404, { 'Content-Type': 'application/json' })
  res.end('{"error":"not found"}')
})

server.listen(PORT, '127.0.0.1', () => console.log(`fake-musicbrainz em http://127.0.0.1:${PORT}`))
