// Catálogo musical do FretFlow.
//
// REGRAS DE RIGOR (não negociáveis):
//  • Nome de artista, título, ano e álbum são METADADOS factuais — incluídos.
//  • Acordes, tablaturas, BPM e capotraste de obras protegidas NÃO são inventados:
//    ficam `null` e a interface mostra "por verificar". Só entram dados musicais
//    quando a obra é de domínio público ou quando o exercício é original do FretFlow.
//  • `similar` só contém relações musicalmente defensáveis (mesma cena, género,
//    formação ou influência declarada), nunca pares aleatórios.
//
// Campos por artista: slug, name, aliases, country, era, genres, styles, about,
//                     similar[], songs[]
// Campos por obra: id, title, year, album, kind ('song'|'riff'|'solo'),
//                  techniques[], tuning, capo, chords, bpm, publicDomain, note

export const ARTISTS = [
  {
    slug: 'queen', name: 'Queen', aliases: ['queen', 'queen band'], country: 'Reino Unido', era: '1970–',
    genres: ['Rock', 'Rock clássico', 'Glam rock'],
    styles: ['Guitarra em camadas', 'Solos melódicos', 'Harmonias de guitarra'],
    about: 'Banda britânica formada em Londres em 1970, com Brian May na guitarra. Conhecida por arranjos vocais em camadas e solos construídos por sobreposição de faixas.',
    similar: ['led-zeppelin', 'the-beatles', 'david-bowie'],
    songs: [
      { id: 'queen-bohemian-rhapsody', title: 'Bohemian Rhapsody', year: 1975, album: 'A Night at the Opera', techniques: ['Pestana', 'Arpejos', 'Solos'], capo: null, chords: null },
      { id: 'queen-we-will-rock-you', title: 'We Will Rock You', year: 1977, album: 'News of the World', techniques: ['Power chords', 'Ritmo marcado'], capo: null, chords: null },
      { id: 'queen-dont-stop-me-now', title: "Don't Stop Me Now", year: 1978, album: 'Jazz', techniques: ['Acordes abertos', 'Solos'], capo: null, chords: null },
      { id: 'queen-crazy-little-thing', title: 'Crazy Little Thing Called Love', year: 1980, album: 'The Game', techniques: ['Acordes abertos', 'Rockabilly'], capo: null, chords: null },
      { id: 'queen-under-pressure', title: 'Under Pressure', year: 1981, album: 'Hot Space', techniques: ['Riff de baixo', 'Power chords'], capo: null, chords: null },
    ],
  },
  {
    slug: 'led-zeppelin', name: 'Led Zeppelin', aliases: ['led zeppelin', 'zeppelin'], country: 'Reino Unido', era: '1968–1980',
    genres: ['Rock', 'Hard rock', 'Blues rock'],
    styles: ['Riffs de blues rock', 'Guitarra pesada com dinâmica', 'Solos improvisados'],
    about: 'Banda britânica formada em 1968 por Jimmy Page, Robert Plant, John Paul Jones e John Bonham. Uma das principais referências do hard rock e do blues rock.',
    similar: ['deep-purple', 'black-sabbath', 'eric-clapton'],
    songs: [
      { id: 'led-zeppelin-stairway', title: 'Stairway to Heaven', year: 1971, album: 'Led Zeppelin IV', techniques: ['Dedilhado', 'Arpejos', 'Solos'], capo: null, chords: null },
      { id: 'led-zeppelin-whole-lotta-love', title: 'Whole Lotta Love', year: 1969, album: 'Led Zeppelin II', kind: 'riff', techniques: ['Power chords', 'Riff de quintas'], capo: null, chords: null },
      { id: 'led-zeppelin-kashmir', title: 'Kashmir', year: 1975, album: 'Physical Graffiti', techniques: ['Afinação alternativa', 'Riff repetitivo'], capo: null, chords: null },
      { id: 'led-zeppelin-black-dog', title: 'Black Dog', year: 1971, album: 'Led Zeppelin IV', kind: 'riff', techniques: ['Riff em contratempo', 'Power chords'], capo: null, chords: null },
      { id: 'led-zeppelin-rock-and-roll', title: 'Rock and Roll', year: 1971, album: 'Led Zeppelin IV', techniques: ['Blues rock', 'Ritmo rápido'], capo: null, chords: null },
    ],
  },
  {
    slug: 'pink-floyd', name: 'Pink Floyd', aliases: ['pink floyd'], country: 'Reino Unido', era: '1965–2014',
    genres: ['Rock progressivo', 'Rock psicadélico', 'Rock'],
    styles: ['Solos expressivos em bends', 'Camadas de guitarra', 'Ambientes'],
    about: 'Banda britânica de rock progressivo formada em Londres em 1965. David Gilmour é conhecido pelo fraseado lento, com bends longos e muito uso de dinâmica.',
    similar: ['radiohead', 'david-bowie', 'dire-straits'],
    songs: [
      { id: 'pink-floyd-comfortably-numb', title: 'Comfortably Numb', year: 1979, album: 'The Wall', techniques: ['Bends', 'Solos em duas partes'], capo: null, chords: null },
      { id: 'pink-floyd-wish-you-were-here', title: 'Wish You Were Here', year: 1975, album: 'Wish You Were Here', techniques: ['Dedilhado', 'Acordes abertos', 'Solos'], capo: null, chords: null },
      { id: 'pink-floyd-time', title: 'Time', year: 1973, album: 'The Dark Side of the Moon', techniques: ['Solos', 'Arpejos'], capo: null, chords: null },
      { id: 'pink-floyd-another-brick', title: 'Another Brick in the Wall, Pt. 2', year: 1979, album: 'The Wall', kind: 'riff', techniques: ['Riff em palm mute', 'Power chords'], capo: null, chords: null },
      { id: 'pink-floyd-money', title: 'Money', year: 1973, album: 'The Dark Side of the Moon', kind: 'riff', techniques: ['Compasso 7/4', 'Riff de baixo'], capo: null, chords: null },
    ],
  },
  {
    slug: 'nirvana', name: 'Nirvana', aliases: ['nirvana'], country: 'Estados Unidos', era: '1987–1994',
    genres: ['Grunge', 'Rock alternativo', 'Punk rock'],
    styles: ['Power chords', 'Distorção crua', 'Riffs simples e fortes'],
    about: 'Banda norte-americana formada em Aberdeen em 1987, com Kurt Cobain na guitarra e voz. Referência do grunge, com riffs baseados em poucos acordes e grande dinâmica.',
    similar: ['alice-in-chains', 'pearl-jam', 'foo-fighters'],
    songs: [
      { id: 'nirvana-smells-like-teen-spirit', title: 'Smells Like Teen Spirit', year: 1991, album: 'Nevermind', kind: 'riff', techniques: ['Power chords', 'Palm mute'], capo: null, chords: null },
      { id: 'nirvana-come-as-you-are', title: 'Come as You Are', year: 1991, album: 'Nevermind', kind: 'riff', techniques: ['Riff em cordas soltas', 'Chorus'], capo: null, chords: null },
      { id: 'nirvana-about-a-girl', title: 'About a Girl', year: 1989, album: 'Bleach', techniques: ['Acordes abertos', 'Power chords'], capo: null, chords: null },
      { id: 'nirvana-polly', title: 'Polly', year: 1991, album: 'Nevermind', techniques: ['Acordes abertos', 'Arpejo simples'], capo: null, chords: null },
      { id: 'nirvana-lithium', title: 'Lithium', year: 1991, album: 'Nevermind', techniques: ['Power chords', 'Dinâmica verso/refrão'], capo: null, chords: null },
    ],
  },
  {
    slug: 'metallica', name: 'Metallica', aliases: ['metallica'], country: 'Estados Unidos', era: '1981–',
    genres: ['Metal', 'Thrash metal', 'Hard rock'],
    styles: ['Palm mute', 'Riffs de galope', 'Solos rápidos com sweep'],
    about: 'Banda norte-americana formada em Los Angeles em 1981, com Kirk Hammett na guitarra e James Hetfield na guitarra e voz. Referência do thrash metal.',
    similar: ['black-sabbath', 'iron-maiden', 'megadeth'],
    songs: [
      { id: 'metallica-enter-sandman', title: 'Enter Sandman', year: 1991, album: 'Metallica (Black Album)', kind: 'riff', techniques: ['Palm mute', 'Power chords', 'Solos'], capo: null, chords: null },
      { id: 'metallica-nothing-else-matters', title: 'Nothing Else Matters', year: 1991, album: 'Metallica (Black Album)', techniques: ['Dedilhado', 'Arpejos', 'Solos'], capo: null, chords: null },
      { id: 'metallica-master-of-puppets', title: 'Master of Puppets', year: 1986, album: 'Master of Puppets', kind: 'riff', techniques: ['Palm mute alternado', 'Downpicking rápido'], capo: null, chords: null },
      { id: 'metallica-one', title: 'One', year: 1988, album: '…And Justice for All', techniques: ['Arpejos limpos', 'Tremolo picking', 'Solos'], capo: null, chords: null },
      { id: 'metallica-fade-to-black', title: 'Fade to Black', year: 1984, album: 'Ride the Lightning', techniques: ['Arpejos', 'Solos melódicos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'radiohead', name: 'Radiohead', aliases: ['radiohead'], country: 'Reino Unido', era: '1985–',
    genres: ['Rock alternativo', 'Art rock', 'Rock progressivo'],
    styles: ['Acordes com tensão', 'Guitarras em camadas', 'Texturas'],
    about: 'Banda britânica formada em Oxford em 1985. O guitarrista Jonny Greenwood e o vocalista Thom Yorke exploram harmonias menos óbvias e arranjos em camadas.',
    similar: ['pink-floyd', 'muse', 'nirvana'],
    songs: [
      { id: 'radiohead-creep', title: 'Creep', year: 1992, album: 'Pablo Honey', kind: 'riff', techniques: ['Power chords', 'Palm mute', 'Dinâmica'], capo: null, chords: null },
      { id: 'radiohead-karma-police', title: 'Karma Police', year: 1997, album: 'OK Computer', techniques: ['Acordes abertos', 'Piano/guitarra'], capo: null, chords: null },
      { id: 'radiohead-street-spirit', title: 'Street Spirit (Fade Out)', year: 1995, album: 'The Bends', techniques: ['Arpejo em compasso 4/4', 'Dedilhado'], capo: null, chords: null },
      { id: 'radiohead-no-surprises', title: 'No Surprises', year: 1997, album: 'OK Computer', techniques: ['Arpejos', 'Capotraste'], capo: null, chords: null },
    ],
  },
  {
    slug: 'guns-n-roses', name: "Guns N' Roses", aliases: ['guns n roses', 'guns n\' roses', 'gnr'], country: 'Estados Unidos', era: '1985–',
    genres: ['Hard rock', 'Heavy metal', 'Rock'],
    styles: ['Riffs de hard rock', 'Solos de Slash com bends', 'Blues rock'],
    about: 'Banda norte-americana formada em Los Angeles em 1985, com Slash na guitarra principal. Som de hard rock com forte base de blues.',
    similar: ['acdc', 'led-zeppelin', 'metallica'],
    songs: [
      { id: 'gnr-sweet-child-o-mine', title: "Sweet Child o' Mine", year: 1987, album: 'Appetite for Destruction', kind: 'riff', techniques: ['Riff arpejado em cordas agudas', 'Bends', 'Solos'], capo: null, chords: null },
      { id: 'gnr-welcome-to-the-jungle', title: 'Welcome to the Jungle', year: 1987, album: 'Appetite for Destruction', kind: 'riff', techniques: ['Bends', 'Power chords'], capo: null, chords: null },
      { id: 'gnr-knockin-on-heavens-door', title: "Knockin' on Heaven's Door", year: 1991, album: 'Use Your Illusion II', techniques: ['Acordes abertos', 'Dedilhado'], capo: null, chords: null },
      { id: 'gnr-paradise-city', title: 'Paradise City', year: 1987, album: 'Appetite for Destruction', techniques: ['Power chords', 'Solos'], capo: null, chords: null },
      { id: 'gnr-november-rain', title: 'November Rain', year: 1991, album: 'Use Your Illusion I', techniques: ['Solos longos', 'Bends', 'Arpejos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'acdc', name: 'AC/DC', aliases: ['acdc', 'ac/dc'], country: 'Austrália', era: '1973–',
    genres: ['Hard rock', 'Rock', 'Blues rock'],
    styles: ['Riffs de três acordes', 'Groove de blues rock', 'Solos pentatónicos'],
    about: 'Banda australiana formada em Sydney em 1973. Os irmãos Young construíram um estilo assente em riffs de blues rock repetidos com grande precisão rítmica.',
    similar: ['led-zeppelin', 'guns-n-roses', 'black-sabbath'],
    songs: [
      { id: 'acdc-back-in-black', title: 'Back in Black', year: 1980, album: 'Back in Black', kind: 'riff', techniques: ['Power chords', 'Groove'], capo: null, chords: null },
      { id: 'acdc-highway-to-hell', title: 'Highway to Hell', year: 1979, album: 'Highway to Hell', kind: 'riff', techniques: ['Acordes abertos', 'Power chords'], capo: null, chords: null },
      { id: 'acdc-thunderstruck', title: 'Thunderstruck', year: 1990, album: 'The Razors Edge', techniques: ['Tapping', 'Cordas soltas'], capo: null, chords: null },
      { id: 'acdc-you-shook-me', title: 'You Shook Me All Night Long', year: 1980, album: 'Back in Black', techniques: ['Power chords', 'Acordes abertos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'deep-purple', name: 'Deep Purple', aliases: ['deep purple'], country: 'Reino Unido', era: '1968–',
    genres: ['Hard rock', 'Rock progressivo', 'Heavy metal'],
    styles: ['Riffs icónicos', 'Órgão Hammond com guitarra', 'Solos rápidos'],
    about: 'Banda britânica formada em 1968. Ritchie Blackmore definiu parte do vocabulário do hard rock com riffs construídos em intervalos de quarta e quinta.',
    similar: ['led-zeppelin', 'black-sabbath', 'rainbow'],
    songs: [
      { id: 'deep-purple-smoke-on-the-water', title: 'Smoke on the Water', year: 1972, album: 'Machine Head', kind: 'riff', techniques: ['Riff de quintas', 'Power chords'], capo: null, chords: null },
      { id: 'deep-purple-highway-star', title: 'Highway Star', year: 1972, album: 'Machine Head', techniques: ['Solos rápidos', 'Escalas'], capo: null, chords: null },
      { id: 'deep-purple-child-in-time', title: 'Child in Time', year: 1970, album: 'Deep Purple in Rock', techniques: ['Bends', 'Solos longos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'black-sabbath', name: 'Black Sabbath', aliases: ['black sabbath'], country: 'Reino Unido', era: '1968–2017',
    genres: ['Heavy metal', 'Doom metal', 'Hard rock'],
    styles: ['Riffs lentos e pesados', 'Tritonos', 'Solos de blues'],
    about: 'Banda britânica formada em Birmingham em 1968, com Tony Iommi na guitarra. Considerada fundadora do heavy metal.',
    similar: ['metallica', 'deep-purple', 'iron-maiden'],
    songs: [
      { id: 'black-sabbath-paranoid', title: 'Paranoid', year: 1970, album: 'Paranoid', kind: 'riff', techniques: ['Power chords', 'Ritmo rápido'], capo: null, chords: null },
      { id: 'black-sabbath-iron-man', title: 'Iron Man', year: 1970, album: 'Paranoid', kind: 'riff', techniques: ['Riff lento', 'Bends'], capo: null, chords: null },
      { id: 'black-sabbath-nib', title: 'N.I.B.', year: 1970, album: 'Black Sabbath', kind: 'riff', techniques: ['Riff de blues', 'Bends'], capo: null, chords: null },
    ],
  },
  {
    slug: 'iron-maiden', name: 'Iron Maiden', aliases: ['iron maiden'], country: 'Reino Unido', era: '1975–',
    genres: ['Heavy metal', 'NWOBHM'],
    styles: ['Melodias em harmonias de guitarra', 'Galope', 'Riffs rápidos'],
    about: 'Banda britânica formada em Londres em 1975. As guitarras de Dave Murray, Adrian Smith e Janick Gers tocam frequentemente melodias em terças paralelas.',
    similar: ['metallica', 'black-sabbath', 'judas-priest'],
    songs: [
      { id: 'iron-maiden-the-trooper', title: 'The Trooper', year: 1983, album: 'Piece of Mind', kind: 'riff', techniques: ['Galope', 'Harmonias'], capo: null, chords: null },
      { id: 'iron-maiden-fear-of-the-dark', title: 'Fear of the Dark', year: 1992, album: 'Fear of the Dark', techniques: ['Arpejos', 'Melodias'], capo: null, chords: null },
      { id: 'iron-maiden-hallowed', title: 'Hallowed Be Thy Name', year: 1982, album: 'The Number of the Beast', techniques: ['Arpejos', 'Solos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'jimi-hendrix', name: 'Jimi Hendrix', aliases: ['jimi hendrix', 'hendrix'], country: 'Estados Unidos', era: '1966–1970',
    genres: ['Rock', 'Blues rock', 'Rock psicadélico'],
    styles: ['Acordes com polegar', 'Bends expressivos', 'Feedback controlado'],
    about: 'Guitarrista norte-americano (1942–1970). Revolucionou a guitarra elétrica com uso intensivo de bends, wah-wah e acordes com o polegar a tocar a sexta corda.',
    similar: ['eric-clapton', 'stevie-ray-vaughan', 'led-zeppelin'],
    songs: [
      { id: 'hendrix-purple-haze', title: 'Purple Haze', year: 1967, album: 'Are You Experienced', kind: 'riff', techniques: ['Bends', 'Acordes com polegar'], capo: null, chords: null },
      { id: 'hendrix-little-wing', title: 'Little Wing', year: 1967, album: 'Axis: Bold as Love', techniques: ['Acordes com polegar', 'Arpejos', 'Bends'], capo: null, chords: null },
      { id: 'hendrix-hey-joe', title: 'Hey Joe', year: 1966, album: 'Are You Experienced', techniques: ['Acordes abertos', 'Solos'], capo: null, chords: null },
      { id: 'hendrix-foxy-lady', title: 'Foxy Lady', year: 1967, album: 'Are You Experienced', kind: 'riff', techniques: ['Riff de blues', 'Feedback'], capo: null, chords: null },
    ],
  },
  {
    slug: 'eric-clapton', name: 'Eric Clapton', aliases: ['eric clapton', 'clapton'], country: 'Reino Unido', era: '1963–',
    genres: ['Blues', 'Blues rock', 'Rock'],
    styles: ['Blues lento', 'Bends limpos', 'Solos construídos por frases'],
    about: 'Guitarrista e cantor britânico nascido em 1945. Passou por The Yardbirds, John Mayall & the Bluesbreakers, Cream e Derek and the Dominos.',
    similar: ['bb-king', 'stevie-ray-vaughan', 'jimi-hendrix'],
    songs: [
      { id: 'clapton-layla', title: 'Layla', year: 1970, album: 'Layla and Other Assorted Love Songs', kind: 'riff', techniques: ['Riff de abertura', 'Bends', 'Solos'], capo: null, chords: null },
      { id: 'clapton-tears-in-heaven', title: 'Tears in Heaven', year: 1992, album: 'Rush', techniques: ['Dedilhado', 'Arpejos'], capo: null, chords: null },
      { id: 'clapton-wonderful-tonight', title: 'Wonderful Tonight', year: 1977, album: 'Slowhand', techniques: ['Acordes abertos', 'Solos limpos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'bb-king', name: 'B.B. King', aliases: ['bb king', 'b.b. king'], country: 'Estados Unidos', era: '1949–2015',
    genres: ['Blues', 'Blues elétrico'],
    styles: ['Bends com vibrato', 'Frases curtas e cantadas', 'Notas longas'],
    about: 'Guitarrista norte-americano (1925–2015). O seu estilo baseia-se em frases curtas com vibrato amplo, em diálogo com a voz.',
    similar: ['eric-clapton', 'stevie-ray-vaughan', 'muddy-waters'],
    songs: [
      { id: 'bbking-the-thrill-is-gone', title: 'The Thrill Is Gone', year: 1969, album: 'Completely Well', techniques: ['Bends com vibrato', 'Blues menor'], capo: null, chords: null },
      { id: 'bbking-lucille', title: 'Lucille', year: 1968, album: 'Lucille', techniques: ['Bends', 'Frases de blues'], capo: null, chords: null },
    ],
  },
  {
    slug: 'stevie-ray-vaughan', name: 'Stevie Ray Vaughan', aliases: ['stevie ray vaughan', 'srv'], country: 'Estados Unidos', era: '1975–1990',
    genres: ['Blues', 'Blues rock', 'Texas blues'],
    styles: ['Blues de Texas', 'Cordas grossas', 'Solos com grande ataque'],
    about: 'Guitarrista norte-americano (1954–1990). Tocava com cordas de calibre alto e afinação em Mi bemol, o que dá ao som maior tensão.',
    similar: ['jimi-hendrix', 'eric-clapton', 'bb-king'],
    songs: [
      { id: 'srv-pride-and-joy', title: 'Pride and Joy', year: 1983, album: 'Texas Flood', kind: 'riff', techniques: ['Blues shuffle', 'Bends'], capo: null, chords: null },
      { id: 'srv-texas-flood', title: 'Texas Flood', year: 1983, album: 'Texas Flood', techniques: ['Solos lentos', 'Bends'], capo: null, chords: null },
      { id: 'srv-lenny', title: 'Lenny', year: 1983, album: 'Texas Flood', techniques: ['Acordes limpos', 'Solos melódicos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'the-beatles', name: 'The Beatles', aliases: ['the beatles', 'beatles'], country: 'Reino Unido', era: '1960–1970',
    genres: ['Rock', 'Pop rock', 'Rock clássico'],
    styles: ['Acordes abertos', 'Melodias de guitarra', 'Arranjos vocais'],
    about: 'Banda britânica formada em Liverpool em 1960. As guitarras de John Lennon, Paul McCartney e George Harrison definiram parte do vocabulário da guitarra pop.',
    similar: ['the-rolling-stones', 'queen', 'david-bowie'],
    songs: [
      { id: 'beatles-let-it-be', title: 'Let It Be', year: 1970, album: 'Let It Be', techniques: ['Acordes abertos', 'Solos limpos'], capo: null, chords: null },
      { id: 'beatles-day-tripper', title: 'Day Tripper', year: 1965, album: 'Single', kind: 'riff', techniques: ['Riff de quintas', 'Power chords'], capo: null, chords: null },
      { id: 'beatles-blackbird', title: 'Blackbird', year: 1968, album: 'The White Album', techniques: ['Dedilhado', 'Acordes móveis'], capo: null, chords: null },
      { id: 'beatles-here-comes-the-sun', title: 'Here Comes the Sun', year: 1969, album: 'Abbey Road', techniques: ['Capotraste', 'Dedilhado'], capo: null, chords: null },
      { id: 'beatles-come-together', title: 'Come Together', year: 1969, album: 'Abbey Road', kind: 'riff', techniques: ['Riff de blues', 'Bends'], capo: null, chords: null },
    ],
  },
  {
    slug: 'the-rolling-stones', name: 'The Rolling Stones', aliases: ['the rolling stones', 'rolling stones'], country: 'Reino Unido', era: '1962–',
    genres: ['Rock', 'Blues rock', 'Rock clássico'],
    styles: ['Riffs de Keith Richards', 'Afinações abertas', 'Blues rock'],
    about: 'Banda britânica formada em Londres em 1962. Keith Richards usa frequentemente afinações abertas em Sol e Ré para construir riffs com cordas soltas.',
    similar: ['the-beatles', 'led-zeppelin', 'acdc'],
    songs: [
      { id: 'stones-satisfaction', title: "(I Can't Get No) Satisfaction", year: 1965, album: 'Out of Our Heads', kind: 'riff', techniques: ['Fuzz', 'Riff em três notas'], capo: null, chords: null },
      { id: 'stones-wild-horses', title: 'Wild Horses', year: 1971, album: 'Sticky Fingers', techniques: ['Acordes abertos', 'Dedilhado'], capo: null, chords: null },
      { id: 'stones-honky-tonk-women', title: 'Honky Tonk Women', year: 1969, album: 'Single', kind: 'riff', techniques: ['Afinação aberta', 'Slide'], capo: null, chords: null },
    ],
  },
  {
    slug: 'david-bowie', name: 'David Bowie', aliases: ['david bowie', 'bowie'], country: 'Reino Unido', era: '1962–2016',
    genres: ['Rock', 'Art rock', 'Glam rock'],
    styles: ['Riffs de rock', 'Guitarras em camadas', 'Colaborações com guitarristas'],
    about: 'Músico britânico (1947–2016). Trabalhou com guitarristas como Mick Ronson, Carlos Alomar e Stevie Ray Vaughan, mudando de linguagem em cada década.',
    similar: ['queen', 'the-beatles', 'pink-floyd'],
    songs: [
      { id: 'bowie-heroes', title: 'Heroes', year: 1977, album: 'Heroes', kind: 'riff', techniques: ['Acordes abertos', 'Feedback'], capo: null, chords: null },
      { id: 'bowie-ziggy-stardust', title: 'Ziggy Stardust', year: 1972, album: 'The Rise and Fall of Ziggy Stardust', kind: 'riff', techniques: ['Power chords', 'Riff de rock'], capo: null, chords: null },
      { id: 'bowie-space-oddity', title: 'Space Oddity', year: 1969, album: 'Space Oddity', techniques: ['Acordes abertos', 'Capotraste'], capo: null, chords: null },
    ],
  },
  {
    slug: 'dire-straits', name: 'Dire Straits', aliases: ['dire straits'], country: 'Reino Unido', era: '1977–1995',
    genres: ['Rock', 'Roots rock', 'Blues rock'],
    styles: ['Dedilhado com os dedos', 'Som limpo de Stratocaster', 'Frases económicas'],
    about: 'Banda britânica formada em Londres em 1977. Mark Knopfler toca sem palheta, com dedilhado de polegar e indicador.',
    similar: ['pink-floyd', 'eric-clapton', 'fleetwood-mac'],
    songs: [
      { id: 'dire-straits-sultans', title: 'Sultans of Swing', year: 1978, album: 'Dire Straits', techniques: ['Dedilhado', 'Solos longos'], capo: null, chords: null },
      { id: 'dire-straits-money-for-nothing', title: 'Money for Nothing', year: 1985, album: "Brothers in Arms", kind: 'riff', techniques: ['Riff de rock', 'Slide'], capo: null, chords: null },
      { id: 'dire-straits-brothers-in-arms', title: 'Brothers in Arms', year: 1985, album: 'Brothers in Arms', techniques: ['Arpejos', 'Solos limpos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'fleetwood-mac', name: 'Fleetwood Mac', aliases: ['fleetwood mac'], country: 'Reino Unido', era: '1967–',
    genres: ['Rock', 'Soft rock', 'Blues rock'],
    styles: ['Dedilhado em fingerstyle', 'Acordes abertos', 'Harmonias vocais'],
    about: 'Banda britânica formada em Londres em 1967. Lindsey Buckingham introduziu um estilo de fingerstyle com baixo de polegar e melodias em simultâneo.',
    similar: ['eagles', 'dire-straits', 'the-beatles'],
    songs: [
      { id: 'fleetwood-big-love', title: 'Big Love', year: 1987, album: 'Tango in the Night', techniques: ['Fingerstyle', 'Arpejos'], capo: null, chords: null },
      { id: 'fleetwood-the-chain', title: 'The Chain', year: 1977, album: 'Rumours', kind: 'riff', techniques: ['Riff de blues', 'Power chords'], capo: null, chords: null },
      { id: 'fleetwood-dreams', title: 'Dreams', year: 1977, album: 'Rumours', techniques: ['Acordes abertos', 'Arpejos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'eagles', name: 'Eagles', aliases: ['eagles', 'the eagles'], country: 'Estados Unidos', era: '1971–',
    genres: ['Rock', 'Country rock', 'Soft rock'],
    styles: ['Arpejos limpos', 'Guitarras em harmonia', 'Country rock'],
    about: 'Banda norte-americana formada em Los Angeles em 1971. Don Felder e Joe Walsh criaram harmonias de guitarra duplas que se tornaram referência.',
    similar: ['fleetwood-mac', 'johnny-cash', 'dire-straits'],
    songs: [
      { id: 'eagles-hotel-california', title: 'Hotel California', year: 1976, album: 'Hotel California', techniques: ['Arpejos', 'Solos em harmonia', 'Capotraste'], capo: null, chords: null },
      { id: 'eagles-take-it-easy', title: 'Take It Easy', year: 1972, album: 'Eagles', techniques: ['Acordes abertos', 'Country rock'], capo: null, chords: null },
    ],
  },
  {
    slug: 'johnny-cash', name: 'Johnny Cash', aliases: ['johnny cash'], country: 'Estados Unidos', era: '1954–2003',
    genres: ['Country', 'Folk', 'Rockabilly'],
    styles: ['Batida "boom-chicka"', 'Acordes simples', 'Voz e guitarra'],
    about: 'Músico norte-americano (1932–2003). O seu som assenta numa batida de guitarra rítmica com cordas graves e abafadas, acompanhada por banda.',
    similar: ['bob-dylan', 'eagles', 'the-rolling-stones'],
    songs: [
      { id: 'cash-hurt', title: 'Hurt', year: 2002, album: 'American IV', techniques: ['Acordes abertos', 'Ritmo lento'], capo: null, chords: null },
      { id: 'cash-folsom-prison', title: 'Folsom Prison Blues', year: 1955, album: 'Johnny Cash with His Hot and Blue Guitar', kind: 'riff', techniques: ['Batida boom-chicka', 'Blues'], capo: null, chords: null },
      { id: 'cash-ring-of-fire', title: 'Ring of Fire', year: 1963, album: 'Ring of Fire', techniques: ['Acordes abertos', 'Ritmo de marcha'], capo: null, chords: null },
    ],
  },
  {
    slug: 'bob-dylan', name: 'Bob Dylan', aliases: ['bob dylan', 'dylan'], country: 'Estados Unidos', era: '1961–',
    genres: ['Folk', 'Folk rock', 'Rock'],
    styles: ['Acordes abertos', 'Capotraste', 'Acompanhamento de canção'],
    about: 'Músico norte-americano nascido em 1941. A sua guitarra de acompanhamento usa sobretudo acordes abertos, capotraste e progressões de folk e blues.',
    similar: ['johnny-cash', 'simon-garfunkel', 'the-beatles'],
    songs: [
      { id: 'dylan-blowin-in-the-wind', title: 'Blowin\' in the Wind', year: 1963, album: 'The Freewheelin\' Bob Dylan', techniques: ['Acordes abertos', 'Capotraste'], capo: null, chords: null },
      { id: 'dylan-knockin', title: "Knockin' on Heaven's Door", year: 1973, album: 'Pat Garrett & Billy the Kid', techniques: ['Acordes abertos'], capo: null, chords: null },
      { id: 'dylan-like-a-rolling-stone', title: 'Like a Rolling Stone', year: 1965, album: 'Highway 61 Revisited', techniques: ['Acordes abertos', 'Ritmo'], capo: null, chords: null },
    ],
  },
  {
    slug: 'simon-garfunkel', name: 'Simon & Garfunkel', aliases: ['simon and garfunkel', 'simon & garfunkel'], country: 'Estados Unidos', era: '1956–1970',
    genres: ['Folk rock', 'Folk'],
    styles: ['Dedilhado folk', 'Arpejos com capotraste', 'Harmonias vocais'],
    about: 'Duo norte-americano formado por Paul Simon e Art Garfunkel. Paul Simon é conhecido pelo dedilhado folk com capotraste.',
    similar: ['bob-dylan', 'the-beatles', 'johnny-cash'],
    songs: [
      { id: 'simon-the-sound-of-silence', title: 'The Sound of Silence', year: 1964, album: 'Wednesday Morning, 3 A.M.', techniques: ['Capotraste', 'Dedilhado', 'Arpejos'], capo: null, chords: null },
      { id: 'simon-mrs-robinson', title: 'Mrs. Robinson', year: 1968, album: 'Bookends', techniques: ['Acordes abertos', 'Ritmo'], capo: null, chords: null },
    ],
  },
  {
    slug: 'pearl-jam', name: 'Pearl Jam', aliases: ['pearl jam'], country: 'Estados Unidos', era: '1990–',
    genres: ['Grunge', 'Rock alternativo', 'Hard rock'],
    styles: ['Riffs de grunge', 'Solos emotivos', 'Acordes abertos distorcidos'],
    about: 'Banda norte-americana formada em Seattle em 1990, com Mike McCready e Stone Gossard nas guitarras.',
    similar: ['nirvana', 'alice-in-chains', 'foo-fighters'],
    songs: [
      { id: 'pearl-jam-alive', title: 'Alive', year: 1991, album: 'Ten', techniques: ['Power chords', 'Solos'], capo: null, chords: null },
      { id: 'pearl-jam-black', title: 'Black', year: 1991, album: 'Ten', techniques: ['Arpejos', 'Acordes abertos'], capo: null, chords: null },
      { id: 'pearl-jam-even-flow', title: 'Even Flow', year: 1991, album: 'Ten', kind: 'riff', techniques: ['Riff de funk-rock', 'Power chords'], capo: null, chords: null },
    ],
  },
  {
    slug: 'alice-in-chains', name: 'Alice in Chains', aliases: ['alice in chains', 'aic'], country: 'Estados Unidos', era: '1987–',
    genres: ['Grunge', 'Metal alternativo', 'Hard rock'],
    styles: ['Riffs cromáticos', 'Harmonias vocais', 'Afinações graves'],
    about: 'Banda norte-americana formada em Seattle em 1987. Jerry Cantrell combina riffs pesados com harmonias vocais e afinações abaixo do padrão.',
    similar: ['nirvana', 'pearl-jam', 'black-sabbath'],
    songs: [
      { id: 'aic-man-in-the-box', title: 'Man in the Box', year: 1990, album: 'Facelift', kind: 'riff', techniques: ['Riff de wah', 'Power chords'], capo: null, chords: null },
      { id: 'aic-rooster', title: 'Rooster', year: 1992, album: 'Dirt', techniques: ['Acordes abertos', 'Afinação Eb'], capo: null, chords: null },
      { id: 'aic-nutshell', title: 'Nutshell', year: 1994, album: 'Jar of Flies', techniques: ['Arpejos', 'Acordes abertos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'red-hot-chili-peppers', name: 'Red Hot Chili Peppers', aliases: ['red hot chili peppers', 'rhcp'], country: 'Estados Unidos', era: '1983–',
    genres: ['Rock alternativo', 'Funk rock'],
    styles: ['Guitarra rítmica de funk', 'Arpejos limpos', 'Frases melódicas'],
    about: 'Banda norte-americana formada em Los Angeles em 1983, com John Frusciante em vários períodos na guitarra.',
    similar: ['foo-fighters', 'pearl-jam', 'nirvana'],
    songs: [
      { id: 'rhcp-under-the-bridge', title: 'Under the Bridge', year: 1991, album: 'Blood Sugar Sex Magik', techniques: ['Arpejos', 'Acordes com pestana'], capo: null, chords: null },
      { id: 'rhcp-californication', title: 'Californication', year: 1999, album: 'Californication', kind: 'riff', techniques: ['Arpejos', 'Acordes abertos'], capo: null, chords: null },
      { id: 'rhcp-scar-tissue', title: 'Scar Tissue', year: 1999, album: 'Californication', techniques: ['Slide', 'Acordes abertos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'foo-fighters', name: 'Foo Fighters', aliases: ['foo fighters'], country: 'Estados Unidos', era: '1994–',
    genres: ['Rock alternativo', 'Post-grunge', 'Hard rock'],
    styles: ['Riffs de rock direto', 'Power chords', 'Dinâmica'],
    about: 'Banda norte-americana fundada por Dave Grohl em 1994, com Pat Smear e Chris Shiflett nas guitarras.',
    similar: ['nirvana', 'pearl-jam', 'red-hot-chili-peppers'],
    songs: [
      { id: 'foofighters-everlong', title: 'Everlong', year: 1997, album: 'The Colour and the Shape', kind: 'riff', techniques: ['Power chords', 'Afinação alternativa'], capo: null, chords: null },
      { id: 'foofighters-best-of-you', title: 'Best of You', year: 2005, album: 'In Your Honor', techniques: ['Power chords', 'Dinâmica'], capo: null, chords: null },
      { id: 'foofighters-times-like-these', title: 'Times Like These', year: 2002, album: 'One by One', techniques: ['Arpejos', 'Capotraste'], capo: null, chords: null },
    ],
  },
  {
    slug: 'muse', name: 'Muse', aliases: ['muse'], country: 'Reino Unido', era: '1994–',
    genres: ['Rock alternativo', 'Rock progressivo', 'Space rock'],
    styles: ['Fuzz e arpejos rápidos', 'Riffs de rock progressivo', 'Efeitos'],
    about: 'Banda britânica formada em Teignmouth em 1994. Matt Bellamy usa frequentemente arpejos rápidos, fuzz e efeitos de modulação.',
    similar: ['radiohead', 'queen', 'pink-floyd'],
    songs: [
      { id: 'muse-plug-in-baby', title: 'Plug In Baby', year: 2001, album: 'Origin of Symmetry', kind: 'riff', techniques: ['Arpejos', 'Fuzz'], capo: null, chords: null },
      { id: 'muse-hysteria', title: 'Hysteria', year: 2003, album: 'Absolution', kind: 'riff', techniques: ['Riff rápido', 'Power chords'], capo: null, chords: null },
      { id: 'muse-starlight', title: 'Starlight', year: 2006, album: 'Black Holes and Revelations', techniques: ['Arpejos', 'Power chords'], capo: null, chords: null },
    ],
  },
  {
    slug: 'arctic-monkeys', name: 'Arctic Monkeys', aliases: ['arctic monkeys'], country: 'Reino Unido', era: '2002–',
    genres: ['Rock alternativo', 'Indie rock'],
    styles: ['Riffs de indie rock', 'Guitarra rítmica marcada', 'Arpejos limpos'],
    about: 'Banda britânica formada em Sheffield em 2002, com Alex Turner na guitarra e voz.',
    similar: ['muse', 'radiohead', 'kings-of-leon'],
    songs: [
      { id: 'am-do-i-wanna-know', title: 'Do I Wanna Know?', year: 2013, album: 'AM', kind: 'riff', techniques: ['Riff com bends', 'Power chords'], capo: null, chords: null },
      { id: 'am-r-u-mine', title: 'R U Mine?', year: 2013, album: 'AM', kind: 'riff', techniques: ['Riff rápido', 'Power chords'], capo: null, chords: null },
      { id: 'am-505', title: '505', year: 2007, album: 'Favourite Worst Nightmare', techniques: ['Acordes abertos', 'Arpejos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'xutos-e-pontapes', name: 'Xutos & Pontapés', aliases: ['xutos e pontapes', 'xutos & pontapés', 'xutos'], country: 'Portugal', era: '1978–',
    genres: ['Rock', 'Rock português', 'Punk rock'],
    styles: ['Rock de estádio', 'Power chords', 'Ritmo direto'],
    about: 'Banda portuguesa formada em Lisboa em 1978, com Zé Pedro e João Cabeleira nas guitarras. Uma das bases do rock cantado em português.',
    similar: ['rui-veloso', 'gnr-portugal', 'u2'],
    songs: [
      { id: 'xutos-chuva-dissidente', title: 'Chuva Dissidente', year: 1987, album: 'Circo de Feras', techniques: ['Power chords', 'Ritmo'], capo: null, chords: null },
      { id: 'xutos-1500', title: '1500', year: 1987, album: 'Circo de Feras', techniques: ['Acordes abertos', 'Ritmo rápido'], capo: null, chords: null },
      { id: 'xutos-aqui-nao', title: 'Aqui Não', year: 1998, album: 'Dados Viciados', techniques: ['Power chords'], capo: null, chords: null },
    ],
  },
  {
    slug: 'rui-veloso', name: 'Rui Veloso', aliases: ['rui veloso'], country: 'Portugal', era: '1980–',
    genres: ['Rock', 'Blues', 'Rock português'],
    styles: ['Blues rock', 'Solos de stratocaster', 'Guitarra limpa'],
    about: 'Músico português nascido em 1957, conhecido como o "pai do rock português". Mistura blues, rock e canção de autor.',
    similar: ['xutos-e-pontapes', 'eric-clapton', 'gnr-portugal'],
    songs: [
      { id: 'ruiveloso-chico-finito', title: 'Chico Fininho', year: 1980, album: 'Ar de Rock', techniques: ['Blues rock', 'Acordes abertos'], capo: null, chords: null },
      { id: 'ruiveloso-nao-invoques-meu-nome', title: 'Não Invoques o Meu Nome', year: 1982, album: 'Fora de Moda', techniques: ['Solos', 'Bends'], capo: null, chords: null },
    ],
  },
  {
    slug: 'gnr-portugal', name: 'gNR', aliases: ['gnr portugal', 'grupo novo rock'], country: 'Portugal', era: '1981–',
    genres: ['Rock', 'Rock português', 'Pós-punk'],
    styles: ['Guitarra com efeitos', 'Pós-punk', 'Texturas'],
    about: 'Banda portuguesa formada no Porto em 1981 (Grupo Novo Rock), com Alexandre Soares e Rui Reininho.',
    similar: ['xutos-e-pontapes', 'u2', 'ornatos-violeta'],
    songs: [
      { id: 'gnrpt-dunas', title: 'Dunas', year: 1987, album: 'Psicopátria', techniques: ['Guitarra limpa', 'Arpejos'], capo: null, chords: null },
      { id: 'gnrpt-eletricidade', title: 'Eletricidade', year: 1987, album: 'Psicopátria', techniques: ['Power chords'], capo: null, chords: null },
    ],
  },
  {
    slug: 'ornatos-violeta', name: 'Ornatos Violeta', aliases: ['ornatos violeta'], country: 'Portugal', era: '1991–2002',
    genres: ['Rock alternativo', 'Pop rock', 'Rock português'],
    styles: ['Guitarra melódica', 'Acordes abertos', 'Arranjos de cordas'],
    about: 'Banda portuguesa formada no Porto em 1991, liderada por Manel Cruz. Referência do rock alternativo português dos anos 90.',
    similar: ['gnr-portugal', 'rui-veloso', 'radiohead'],
    songs: [
      { id: 'ornatos-chaga', title: 'Chaga', year: 1999, album: 'O Monstro Precisa de Amigos', techniques: ['Acordes abertos', 'Arpejos'], capo: null, chords: null },
      { id: 'ornatos-ouve', title: 'Ouve', year: 1999, album: 'O Monstro Precisa de Amigos', techniques: ['Acordes limpos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'u2', name: 'U2', aliases: ['u2'], country: 'Irlanda', era: '1976–',
    genres: ['Rock', 'Post-punk', 'Rock alternativo'],
    styles: ['Delay e eco', 'Arpejos simples', 'Guitarra textural'],
    about: 'Banda irlandesa formada em Dublin em 1976. The Edge construiu um estilo reconhecível à base de delay, harmónicos e arpejos.',
    similar: ['radiohead', 'queen', 'xutos-e-pontapes'],
    songs: [
      { id: 'u2-with-or-without-you', title: 'With or Without You', year: 1987, album: 'The Joshua Tree', techniques: ['Delay', 'Arpejos'], capo: null, chords: null },
      { id: 'u2-sunday-bloody-sunday', title: 'Sunday Bloody Sunday', year: 1983, album: 'War', kind: 'riff', techniques: ['Delay', 'Ritmo marcado'], capo: null, chords: null },
      { id: 'u2-one', title: 'One', year: 1991, album: 'Achtung Baby', techniques: ['Acordes abertos', 'Arpejos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'tommy-emmanuel', name: 'Tommy Emmanuel', aliases: ['tommy emmanuel'], country: 'Austrália', era: '1962–',
    genres: ['Fingerstyle', 'Acústico', 'Country'],
    styles: ['Fingerstyle percussivo', 'Melodia e baixo simultâneos', 'Harmonia'],
    about: 'Guitarrista australiano nascido em 1955, referência do fingerstyle acústico em que polegar e dedos fazem baixo, harmonia e melodia ao mesmo tempo.',
    similar: ['fleetwood-mac', 'simon-garfunkel', 'francisco-tarrega'],
    songs: [
      { id: 'emmanuel-classical-gas', title: 'Classical Gas (versão acústica)', year: 1995, album: 'Classical Gas', kind: 'solo', techniques: ['Fingerstyle', 'Percussão no corpo'], capo: null, chords: null },
      { id: 'emmanuel-initiation', title: 'Initiation', year: 1995, album: 'Initiation', kind: 'solo', techniques: ['Fingerstyle', 'Harmónicos'], capo: null, chords: null },
    ],
  },
  {
    slug: 'francisco-tarrega', name: 'Francisco Tárrega', aliases: ['francisco tarrega', 'tarrega'], country: 'Espanha', era: '1852–1909',
    genres: ['Clássico', 'Romantismo'],
    styles: ['Guitarra clássica', 'Arpejos', 'Melodia e acompanhamento'],
    about: 'Compositor e guitarrista espanhol (1852–1909). Obra em domínio público, base do repertório clássico da guitarra.',
    publicDomain: true,
    similar: ['fernando-sor', 'johann-sebastian-bach', 'tommy-emmanuel'],
    songs: [
      { id: 'tarrega-lagrima', title: 'Lágrima (prelúdio)', year: 1891, album: null, kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Melodia na primeira corda'], capo: null, chords: ['Mi maior', 'Mi menor'] },
      { id: 'tarrega-recuerdos', title: 'Recuerdos de la Alhambra', year: 1896, album: null, kind: 'solo', publicDomain: true, techniques: ['Trémolo', 'Arpejos'], capo: null, chords: null },
      { id: 'tarrega-lagrima-menor', title: 'Lágrima (prelúdio em Mi menor)', year: 1891, album: null, kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Ligados'], capo: null, chords: null },
    ],
  },
  {
    slug: 'fernando-sor', name: 'Fernando Sor', aliases: ['fernando sor', 'sor'], country: 'Espanha', era: '1778–1839',
    genres: ['Clássico', 'Romantismo'],
    styles: ['Estudos para guitarra', 'Contraponto', 'Arpejos'],
    about: 'Compositor espanhol (1778–1839), autor de estudos que ainda hoje são usados no ensino da guitarra clássica. Obra em domínio público.',
    publicDomain: true,
    similar: ['francisco-tarrega', 'johann-sebastian-bach', 'mauro-giuliani'],
    songs: [
      { id: 'sor-estudo-1', title: 'Estudo em Dó maior, Op. 60 nº 1', year: 1832, album: '25 Estudos Progressivos', kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Acordes clássicos'], capo: null, chords: null },
      { id: 'sor-estudo-2', title: 'Estudo em Lá menor, Op. 60 nº 2', year: 1832, album: '25 Estudos Progressivos', kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Melodia na primeira corda'], capo: null, chords: null },
      { id: 'sor-estudo-6', title: 'Estudo em Dó maior, Op. 60 nº 6', year: 1832, album: '25 Estudos Progressivos', kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Ligados'], capo: null, chords: null },
    ],
  },
  {
    slug: 'johann-sebastian-bach', name: 'Johann Sebastian Bach', aliases: ['bach', 'j.s. bach', 'js bach'], country: 'Alemanha', era: '1685–1750',
    genres: ['Clássico', 'Barroco'],
    styles: ['Contraponto', 'Arpejos', 'Fugas'],
    about: 'Compositor alemão (1685–1750). Diversas obras foram transcritas para guitarra e fazem parte do repertório clássico. Obra em domínio público.',
    publicDomain: true,
    similar: ['fernando-sor', 'francisco-tarrega', 'mauro-giuliani'],
    songs: [
      { id: 'bach-prelude-846', title: 'Prelúdio em Dó maior, BWV 846', year: 1722, album: 'O Cravo Bem Temperado I', kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Independência de dedos'], capo: null, chords: ['Dó maior', 'Lá menor', 'Ré menor', 'Sol maior'] },
      { id: 'bach-bouree', title: 'Bourrée em Mi menor, BWV 996', year: 1712, album: null, kind: 'solo', publicDomain: true, techniques: ['Melodia e baixo', 'Ligados'], capo: null, chords: null },
      { id: 'bach-jesu-joy', title: 'Jesu, Joy of Man\'s Desiring', year: 1723, album: 'Cantata BWV 147', kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Contraponto'], capo: null, chords: null },
    ],
  },
  {
    slug: 'mauro-giuliani', name: 'Mauro Giuliani', aliases: ['giuliani', 'mauro giuliani'], country: 'Itália', era: '1781–1829',
    genres: ['Clássico', 'Romantismo'],
    styles: ['Estudos técnicos', 'Arpejos', 'Escalas'],
    about: 'Guitarrista e compositor italiano (1781–1829), autor de estudos técnicos muito usados no ensino. Obra em domínio público.',
    publicDomain: true,
    similar: ['fernando-sor', 'francisco-tarrega', 'johann-sebastian-bach'],
    songs: [
      { id: 'giuliani-estudo-1', title: 'Estudo em Dó maior, Op. 100 nº 1', year: 1810, album: '120 Estudos', kind: 'solo', publicDomain: true, techniques: ['Arpejos'], capo: null, chords: null },
      { id: 'giuliani-estudo-5', title: 'Estudo em Lá menor, Op. 100 nº 5', year: 1810, album: '120 Estudos', kind: 'solo', publicDomain: true, techniques: ['Arpejos', 'Ligados'], capo: null, chords: null },
    ],
  },
  {
    slug: 'judas-priest', name: 'Judas Priest', aliases: ['judas priest'], country: 'Reino Unido', era: '1969–',
    genres: ['Heavy metal', 'NWOBHM'],
    styles: ['Riffs em palm mute', 'Duas guitarras', 'Solos rápidos'],
    about: 'Banda britânica formada em Birmingham em 1969, com K.K. Downing e Glenn Tipton nas guitarras.',
    similar: ['iron-maiden', 'black-sabbath', 'metallica'],
    songs: [
      { id: 'priest-breaking-the-law', title: 'Breaking the Law', year: 1980, album: 'British Steel', kind: 'riff', techniques: ['Power chords', 'Palm mute'], capo: null, chords: null },
      { id: 'priest-living-after-midnight', title: 'Living After Midnight', year: 1980, album: 'British Steel', kind: 'riff', techniques: ['Power chords'], capo: null, chords: null },
    ],
  },
  {
    slug: 'muddy-waters', name: 'Muddy Waters', aliases: ['muddy waters'], country: 'Estados Unidos', era: '1941–1983',
    genres: ['Blues', 'Chicago blues'],
    styles: ['Slide', 'Blues elétrico', 'Ritmo shuffle'],
    about: 'Músico norte-americano (1913–1983), figura central do Chicago blues. A sua guitarra slide influenciou o blues rock britânico.',
    similar: ['bb-king', 'eric-clapton', 'stevie-ray-vaughan'],
    songs: [
      { id: 'muddy-mannish-boy', title: 'Mannish Boy', year: 1955, album: 'Single', kind: 'riff', techniques: ['Slide', 'Blues shuffle'], capo: null, chords: null },
      { id: 'muddy-honky-tonk', title: 'Hoochie Coochie Man', year: 1954, album: 'Single', kind: 'riff', techniques: ['Slide', 'Blues'], capo: null, chords: null },
    ],
  },
]

// Peças tradicionais / de domínio público com harmonia documentada (usadas no "Descobrir").
export const PUBLIC_DOMAIN_PIECES = [
  {
    id: 'traditional-house-rising-sun', title: 'The House of the Rising Sun', artist: 'Tradicional (domínio público)',
    year: null, kind: 'song', publicDomain: true, verified: true,
    key: 'Lá menor', chords: ['Am', 'C', 'D', 'F', 'E'], progression: 'Am – C – D – F – Am – C – E – E',
    rhythm: 'arpejo-68', bpm: null, techniques: ['Dedilhado em 6/8', 'Acordes abertos'],
    about: 'Balada tradicional anglo-americana, de domínio público. A versão em arpejo 6/8 é um clássico do primeiro ano de guitarra.',
  },
  {
    id: 'traditional-greensleeves', title: 'Greensleeves', artist: 'Tradicional (domínio público)',
    year: null, kind: 'song', publicDomain: true, verified: true,
    key: 'Lá menor', chords: ['Am', 'G', 'C', 'E', 'F', 'Dm'], progression: 'Am – G – Am – E – Am – G – Am – E (forma de 8 compassos)',
    rhythm: 'batida-34', bpm: null, techniques: ['Acordes abertos', 'Melodia em 3/4'],
    about: 'Melodia inglesa renascentista, de domínio público. Progressão menor com dominante maior.',
  },
  {
    id: 'traditional-scarborough-fair', title: 'Scarborough Fair', artist: 'Tradicional (domínio público)',
    year: null, kind: 'song', publicDomain: true, verified: true,
    key: 'Ré menor', chords: ['Dm', 'C', 'Am', 'G', 'A'], progression: 'Dm – C – Dm – Am – Dm – C – G – A',
    rhythm: 'arpejo-34', bpm: null, techniques: ['Dedilhado', 'Capotraste opcional'],
    about: 'Balada tradicional inglesa de domínio público. Versão moderna popularizada por Simon & Garfunkel a partir do arranjo de Ewan MacColl.',
  },
  {
    id: 'pachelbel-canon', title: 'Canon em Ré (tema e progressão)', artist: 'Johann Pachelbel (domínio público)',
    year: 1680, kind: 'song', publicDomain: true, verified: true,
    key: 'Ré maior', chords: ['D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A'], progression: 'D – A – Bm – F#m – G – D – G – A',
    rhythm: 'batida-44', bpm: 64, techniques: ['Acordes abertos', 'Pestana (F#m)', 'Arpejos'],
    about: 'Obra de Johann Pachelbel (c. 1680), em domínio público. Progressão muito usada para treinar mudanças de acorde.',
  },
]

// Ritmos e padrões de dedilhado: apenas padrões convencionais de ensino, sem atribuição a obras.
export const RHYTHMS = [
  { id: 'batida-44', name: 'Batida 4/4 básica', kind: 'strum', time: '4/4', bpm: 80,
    pattern: [['down', 1], ['down', 1], ['up', 1], ['down', 1], ['down', 1], ['up', 1]],
    accents: [true, false, false, true, false, false],
    about: 'Batida de quatro tempos com dois pares de baixo/cima por compasso. Serve de base para quase todo o repertório pop.' },
  { id: 'batida-44-off', name: 'Batida 4/4 com contratempo', kind: 'strum', time: '4/4', bpm: 90,
    pattern: [['down', 1], ['down', 0.5], ['up', 0.5], ['up', 1], ['down', 0.5], ['up', 0.5]],
    accents: [true, false, false, true, false, false],
    about: 'Padrão "baixo-baixo-cima-cima-baixo-cima", o mais comum em canções pop e rock.' },
  { id: 'batida-34', name: 'Batida 3/4 (valsa)', kind: 'strum', time: '3/4', bpm: 100,
    pattern: [['down', 1], ['down', 1], ['up', 1]],
    accents: [true, false, false],
    about: 'Um baixo no tempo 1 e um par baixo/cima nos tempos 2–3. Base de valsa e de muitas baladas ternárias.' },
  { id: 'shuffle', name: 'Shuffle de blues', kind: 'strum', time: '4/4', bpm: 88,
    pattern: [['down', 1], ['up', 1], ['down', 1], ['up', 1]],
    accents: [true, false, true, false],
    about: 'Subdivisão ternária (swing): cada tempo divide-se em 2/3 + 1/3. Base do blues e do rock and roll.' },
  { id: 'arpejo-68', name: 'Arpejo 6/8', kind: 'fingerpick', time: '6/8', bpm: 72,
    pattern: [['p', 1], ['i', 1], ['m', 1], ['a', 1], ['m', 1], ['i', 1]],
    accents: [true, false, false, true, false, false],
    about: 'Dedilhado contínuo em 6/8: polegar no baixo e dedos em sequência descendente. Tecnicamente é o mesmo que "Travis picking" lento.' },
  { id: 'arpejo-34', name: 'Arpejo 3/4', kind: 'fingerpick', time: '3/4', bpm: 84,
    pattern: [['p', 1], ['i', 1], ['m', 1], ['i', 1]],
    accents: [true, false, false, false],
    about: 'Arpejo de quatro notas por compasso em 3/4 — muito usado em baladas folk.' },
  { id: 'travis', name: 'Travis picking', kind: 'fingerpick', time: '4/4', bpm: 92,
    pattern: [['p', 1], ['i', 0.5], ['m', 0.5], ['p', 0.5], ['i', 0.5], ['m', 1]],
    accents: [true, false, false, true, false, false],
    about: 'Alternância entre baixo no polegar e melodia nos dedos, com o polegar a marcar tempos fortes.' },
  { id: 'palm-mute-8', name: 'Colcheias em palm mute', kind: 'strum', time: '4/4', bpm: 120,
    pattern: [['down', 0.5], ['down', 0.5], ['down', 0.5], ['down', 0.5], ['down', 0.5], ['down', 0.5], ['down', 0.5], ['down', 0.5]],
    accents: [true, false, false, false, true, false, false, false],
    about: 'Oito colcheias por compasso com a palma da mão a abafar as cordas — base do metal e do rock pesado.' },
  { id: 'galope', name: 'Galope (metal)', kind: 'strum', time: '4/4', bpm: 150,
    pattern: [['down', 0.5], ['down', 0.25], ['down', 0.25], ['down', 0.5], ['down', 0.25], ['down', 0.25]],
    accents: [true, false, true, true, false, true],
    about: 'Colcheia + duas semicolcheias repetidas (padrão de galope). Requer palm mute preciso e mão direita alternada.' },
]

// ── Exercícios originais do FretFlow (material próprio, tablatura verificável) ──
// Cada nota é [corda (1 = aguda), casa]. O conteúdo é composto para este projeto.
export const ORIGINAL_EXERCISES = [
  {
    id: 'ex-pent-menor-pos1', title: 'Pentatónica menor — posição 1', artist: 'FretFlow (exercício original)',
    kind: 'solo', level: 2, bpm: 80, tonality: 'Am', scale: 'minorPentatonic', position: 5,
    techniques: ['Alternância de palheta', 'Sincronização com metrónomo'],
    about: 'Sequência ascendente e descendente da pentatónica menor de Lá na primeira posição (5ª casa). Exercício original, tablatura completa.',
    tab: [
      { string: 6, frets: [5, 8] }, { string: 5, frets: [5, 7] }, { string: 4, frets: [5, 7] },
      { string: 3, frets: [5, 7] }, { string: 2, frets: [5, 8] }, { string: 1, frets: [5, 8] },
    ],
  },
  {
    id: 'ex-blues-12-compassos', title: 'Blues em Lá — 12 compassos (riff)', artist: 'FretFlow (exercício original)',
    kind: 'riff', level: 3, bpm: 90, tonality: 'A', scale: 'blues', position: 5,
    techniques: ['Power chords', 'Shuffle', 'Bends'],
    about: 'Riff original sobre a grelha de 12 compassos em Lá, com power chords nos graus I, IV e V.',
    tab: [
      { string: 5, frets: [0, 0, 2, 4] }, { string: 4, frets: [2, 4] },
    ],
  },
  {
    id: 'ex-arpejo-68', title: 'Arpejo 6/8 em Lá menor', artist: 'FretFlow (exercício original)',
    kind: 'solo', level: 1, bpm: 66, tonality: 'Am', scale: 'naturalMinor', position: 0,
    techniques: ['Dedilhado', 'Independência de dedos'],
    about: 'Arpejo original em 6/8 sobre Am e E, para treinar a alternância polegar/dedos.',
    tab: [
      { string: 5, frets: [0, 2, 3] }, { string: 4, frets: [2] }, { string: 3, frets: [2] }, { string: 2, frets: [1] }, { string: 1, frets: [0] },
    ],
  },
  {
    id: 'ex-escala-maior-2-oitavas', title: 'Escala maior — duas oitavas (Dó)', artist: 'FretFlow (exercício original)',
    kind: 'solo', level: 2, bpm: 72, tonality: 'C', scale: 'major', position: 8,
    techniques: ['Escalas', 'Alternância de palheta', 'Coordenação'],
    about: 'Escala de Dó maior em duas oitavas a partir da 6ª corda (8ª casa). Exercício original com digitação completa.',
    tab: [
      { string: 6, frets: [8, 10, 12] }, { string: 5, frets: [8, 10, 12] }, { string: 4, frets: [9, 10, 12] },
      { string: 3, frets: [9, 10, 12] }, { string: 2, frets: [8, 10, 12] }, { string: 1, frets: [8, 10, 12] },
    ],
  },
]

// ── Riffs famosos: apenas metadados (título, artista, técnica). Sem tablatura: obra protegida ──
export const FAMOUS_RIFFS = [
  { id: 'riff-smoke', title: 'Smoke on the Water', artist: 'Deep Purple', slug: 'deep-purple', songId: 'deep-purple-smoke-on-the-water', year: 1972, techniques: ['Riff de quintas', 'Power chords'], note: 'Riff construído em quartas/quintas nas duas cordas graves centrais.' },
  { id: 'riff-back-in-black', title: 'Back in Black', artist: 'AC/DC', slug: 'acdc', songId: 'acdc-back-in-black', year: 1980, techniques: ['Power chords', 'Groove de shuffle'], note: 'Riff de abertura com acordes de quinta e pausas de groove.' },
  { id: 'riff-enter-sandman', title: 'Enter Sandman', artist: 'Metallica', slug: 'metallica', songId: 'metallica-enter-sandman', year: 1991, techniques: ['Palm mute', 'Power chords'], note: 'Riff em Mi menor com palm mute e cromatismo ascendente.' },
  { id: 'riff-sweet-child', title: "Sweet Child o' Mine (intro)", artist: "Guns N' Roses", slug: 'guns-n-roses', songId: 'gnr-sweet-child-o-mine', year: 1987, techniques: ['Arpejo em cordas agudas', 'Pull-offs'], note: 'Introdução em arpejo repetido nas três cordas agudas.' },
  { id: 'riff-teen-spirit', title: 'Smells Like Teen Spirit', artist: 'Nirvana', slug: 'nirvana', songId: 'nirvana-smells-like-teen-spirit', year: 1991, techniques: ['Power chords', 'Palm mute'], note: 'Quatro power chords com palm mute e dinâmica alternada.' },
  { id: 'riff-paranoid', title: 'Paranoid', artist: 'Black Sabbath', slug: 'black-sabbath', songId: 'black-sabbath-paranoid', year: 1970, techniques: ['Power chords', 'Ritmo rápido'], note: 'Riff rápido em Mi menor com power chords e staccato.' },
  { id: 'riff-day-tripper', title: 'Day Tripper', artist: 'The Beatles', slug: 'the-beatles', songId: 'beatles-day-tripper', year: 1965, techniques: ['Riff de quintas'], note: 'Riff de guitarra limpa em quintas paralelas.' },
  { id: 'riff-whole-lotta', title: 'Whole Lotta Love', artist: 'Led Zeppelin', slug: 'led-zeppelin', songId: 'led-zeppelin-whole-lotta-love', year: 1969, techniques: ['Bends', 'Power chords'], note: 'Riff de blues rock com bends e pausas dramáticas.' },
  { id: 'riff-seven-nation', title: 'Seven Nation Army', artist: 'The White Stripes', slug: null, songId: null, year: 2003, techniques: ['Riff de quintas', 'Fuzz'], note: 'Linha de sete notas tocada originalmente em guitarra com efeito de oitava abaixo.' },
  { id: 'riff-highway-star', title: 'Highway Star (intro)', artist: 'Deep Purple', slug: 'deep-purple', songId: 'deep-purple-highway-star', year: 1972, techniques: ['Escalas rápidas', 'Alternância de palheta'], note: 'Sequência de escala em semicolcheias a andamento rápido.' },
]

// ── Colecções editoriais (dinâmicas: o servidor cruza com o catálogo e a biblioteca) ──
export const COLLECTIONS = [
  { id: 'col-rock-classico', name: 'Rock clássico', description: 'Riffs e canções dos anos 60–80 que definiram a guitarra elétrica.', filter: { genres: ['Rock', 'Rock clássico', 'Hard rock'], kinds: ['song', 'riff'] } },
  { id: 'col-metal', name: 'Metal e pesados', description: 'Palm mute, galope e power chords — do thrash ao heavy metal clássico.', filter: { genres: ['Metal', 'Heavy metal', 'Thrash metal'], kinds: ['song', 'riff'] } },
  { id: 'col-acustico', name: 'Dedilhado e acústico', description: 'Fingerstyle, arpejos e canções para tocar sem amplificador.', filter: { genres: ['Fingerstyle', 'Acústico', 'Folk', 'Folk rock', 'Soft rock'], kinds: ['song', 'solo'] } },
  { id: 'col-riffs', name: 'Riffs para aprender', description: 'Riffs icónicos, do mais simples ao mais exigente.', filter: { kinds: ['riff'] } },
  { id: 'col-solos', name: 'Solos e estudos', description: 'Solos, estudos clássicos e exercícios originais com tablatura.', filter: { kinds: ['solo'] } },
  { id: 'col-classico', name: 'Guitarra clássica', description: 'Repertório de domínio público com partitura e tablatura.', filter: { genres: ['Clássico', 'Barroco', 'Romantismo'], kinds: ['solo'] } },
  { id: 'col-portugal', name: 'Rock português', description: 'De Xutos a Ornatos: o rock feito em Portugal.', filter: { genres: ['Rock português'], kinds: ['song', 'riff'] } },
  { id: 'col-blues', name: 'Blues e feeling', description: 'Bends, shuffle e frases curtas de blues.', filter: { genres: ['Blues', 'Blues rock', 'Chicago blues'], kinds: ['song', 'riff'] } },
]

// ── Índices e utilidades ──
const norm = (s) => (s ?? '').toString().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’`´]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

export const ARTIST_INDEX = new Map(ARTISTS.map((a) => [a.slug, a]))

export const ALL_SONGS = ARTISTS.flatMap((a) =>
  a.songs.map((s) => ({
    ...s,
    artist: a.name,
    artistSlug: a.slug,
    genres: a.genres,
    publicDomain: Boolean(s.publicDomain || a.publicDomain),
    kind: s.kind ?? 'song',
  })),
)

export const SONG_INDEX = new Map(ALL_SONGS.map((s) => [s.id, s]))

export const ALL_WORKS = [
  ...ALL_SONGS,
  ...PUBLIC_DOMAIN_PIECES.map((p) => ({ ...p, artistSlug: null, genres: ['Folk', 'Clássico'], verified: true })),
  ...ORIGINAL_EXERCISES.map((e) => ({ ...e, artistSlug: null, genres: ['Exercício'], verified: true, publicDomain: true })),
]

export const WORK_INDEX = new Map(ALL_WORKS.map((w) => [w.id, w]))

export function searchArtists(query, limit = 12) {
  const nq = norm(query)
  if (!nq) return []
  return ARTISTS
    .map((a) => {
      const name = norm(a.name)
      const aliasHit = (a.aliases ?? []).some((x) => norm(x).includes(nq))
      let score = 0
      if (name === nq) score = 100
      else if (name.startsWith(nq)) score = 80
      else if (name.includes(nq)) score = 60
      else if (aliasHit) score = 40
      else if (a.genres.some((g) => norm(g).includes(nq))) score = 15
      return { a, score }
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name))
    .slice(0, limit)
    .map((x) => ({
      slug: x.a.slug, name: x.a.name, genres: x.a.genres, era: x.a.era, country: x.a.country,
      about: x.a.about, songCount: x.a.songs.length, score: x.score,
    }))
}

export function searchWorks(query, { limit = 15, kind = null } = {}) {
  const nq = norm(query)
  if (!nq) return []
  return ALL_WORKS
    .filter((w) => (kind ? w.kind === kind : true))
    .map((w) => {
      const title = norm(w.title)
      const artist = norm(w.artist)
      let score = 0
      if (title === nq) score = 100
      else if (title.startsWith(nq)) score = 80
      else if (title.includes(nq)) score = 60
      else if (artist === nq) score = 50
      else if (artist.includes(nq)) score = 35
      return { w, score }
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.w.title.localeCompare(y.w.title))
    .slice(0, limit)
    .map((x) => x.w)
}

export function similarArtists(slug) {
  const artist = ARTIST_INDEX.get(slug)
  if (!artist) return []
  return (artist.similar ?? []).map((s) => ARTIST_INDEX.get(s)).filter(Boolean)
}

export function artistWorks(artist) {
  return [
    ...artist.songs.map((s) => ({ ...s, artist: artist.name, artistSlug: artist.slug, kind: s.kind ?? 'song', genres: artist.genres })),
  ]
}

export function worksByKind(kind) {
  return ALL_WORKS.filter((w) => w.kind === kind)
}

export function collectionWorks(collectionId) {
  const col = COLLECTIONS.find((c) => c.id === collectionId)
  if (!col) return { collection: null, works: [] }
  const works = ALL_WORKS.filter((w) => {
    const kindOk = !col.filter.kinds || col.filter.kinds.includes(w.kind)
    const genreOk = !col.filter.genres || (w.genres ?? []).some((g) => col.filter.genres.includes(g)) || col.filter.genres.includes(w.genre)
    return kindOk && genreOk
  })
  return { collection: col, works }
}

export { norm as normalizeSearch }
