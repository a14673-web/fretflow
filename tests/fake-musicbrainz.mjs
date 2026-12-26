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

// ---------------------------------------------------------------- universal
// Conjunto rico para a pesquisa universal: álbum, capa, variantes e um
// homónimo de outro artista. Só é devolvido quando a consulta inclui UNIVERSAL,
// para não alterar os cenários dos testes anteriores.
const PF = { id: 'bbbbbbbb-2222-4222-8222-222222222222', name: 'Pink Floyd', 'sort-name': 'Pink Floyd', country: 'GB', type: 'Group' }
const OB = { id: 'dddddddd-4444-4444-8444-444444444444', name: 'Outra Banda Qualquer' }
const RG = {
  id: 'gggggggg-7777-4777-8777-777777777777',
  title: 'Wish You Were Here',
  'primary-type': 'Album',
  'secondary-types': [],
  'first-release-date': '1975-09-12',
  score: 100,
  'artist-credit': [{ name: PF.name, artist: PF }],
}
const rel = (rg = RG) => [{ id: 'rrrrrrrr-8888-4888-8888-888888888888', title: rg.title, date: rg['first-release-date'], 'release-group': rg }]
const universalRecordings = {
  count: 4,
  recordings: [
    {
      id: 'aaaaaaaa-9999-4999-8999-999999999991', title: 'Wish You Were Here', length: 334000, score: 100,
      isrcs: ['GBN9Y7900001'], 'first-release-date': '1975-09-12',
      'artist-credit': [{ name: PF.name, artist: PF }], releases: rel(), relations: [],
    },
    {
      id: 'aaaaaaaa-9999-4999-8999-999999999992', title: 'Wish You Were Here (live)', length: 380000, score: 95,
      isrcs: [], 'first-release-date': '1988-04-02', disambiguation: 'live, 1988',
      'artist-credit': [{ name: PF.name, artist: PF }], releases: rel(), relations: [],
    },
    {
      // mesmo título, OUTRO artista — nunca pode ser fundido com a primeira
      id: 'aaaaaaaa-9999-4999-8999-999999999993', title: 'Wish You Were Here', length: 300000, score: 80,
      isrcs: [], 'first-release-date': '2011', 'artist-credit': [{ name: OB.name, artist: OB }],
      releases: [], relations: [],
    },
    {
      // remasterização com a mesma duração arredondada → mesma chave, sem duplicar
      id: 'aaaaaaaa-9999-4999-8999-999999999994', title: 'Wish You Were Here (2011 Remaster)', length: 334400, score: 90,
      isrcs: [], 'first-release-date': '2011-11-07', disambiguation: '2011 remaster',
      'artist-credit': [{ name: PF.name, artist: PF }], releases: rel(), relations: [],
    },
  ],
}

const universalArtists = {
  count: 2,
  artists: [
    { ...PF, score: 100, genres: [{ name: 'progressive rock' }, { name: 'rock' }], 'life-span': { begin: '1965' } },
    { ...OB, score: 82, country: 'PT', genres: [{ name: 'rock' }], 'life-span': { begin: '2004' } },
  ],
}

const universalAlbums = { count: 1, 'release-groups': [RG] }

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

// ---------------------------------------------------------- universal
  if (url.pathname.endsWith('/artist')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(universalArtists))
  }
  if (url.pathname.endsWith('/release-group')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(universalAlbums))
  }
  if (url.pathname.endsWith('/recording') && query.includes('UNIVERSAL')) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(universalRecordings))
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
