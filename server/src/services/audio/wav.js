// Leitura de áudio fornecido pelo utilizador.
//
// O FretFlow não descarrega áudio de plataformas nem contorna proteções. O que
// entra aqui é o que o utilizador escolheu enviar: WAV (PCM 8/16/24/32 bits ou
// float) ou PCM Int16 já descodificado no navegador (o browser faz a
// descodificação de MP3/M4A/OGG com a Web Audio API, no dispositivo do
// utilizador, e envia amostras mono — nunca o ficheiro original).

export class AudioFormatError extends Error {}

function readString(view, offset, length) {
  let out = ''
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(offset + i))
  return out
}

const WAVE_FORMAT_PCM = 1
const WAVE_FORMAT_IEEE_FLOAT = 3
const WAVE_FORMAT_EXTENSIBLE = 0xfffe

/**
 * Descodifica um ficheiro WAV para amostras mono em vírgula flutuante.
 * @returns {{sampleRate:number, channels:number, bitDepth:number, codec:string, samples:Float32Array, durationSec:number}}
 */
export function parseWav(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  if (bytes.length < 44) throw new AudioFormatError('Ficheiro demasiado pequeno para ser áudio.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (readString(view, 0, 4) !== 'RIFF' || readString(view, 8, 4) !== 'WAVE') {
    throw new AudioFormatError('O ficheiro não é um WAV válido.')
  }

  let offset = 12
  let fmt = null
  let dataStart = -1
  let dataLength = 0
  while (offset + 8 <= bytes.length) {
    const id = readString(view, offset, 4)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ') {
      let format = view.getUint16(body, true)
      const channels = view.getUint16(body + 2, true)
      const sampleRate = view.getUint32(body + 4, true)
      const bitDepth = view.getUint16(body + 14, true)
      if (format === WAVE_FORMAT_EXTENSIBLE && size >= 40) format = view.getUint16(body + 24, true)
      fmt = { format, channels, sampleRate, bitDepth }
    } else if (id === 'data') {
      dataStart = body
      dataLength = Math.min(size, bytes.length - body)
    }
    offset = body + size + (size % 2)
  }

  if (!fmt || dataStart < 0) throw new AudioFormatError('WAV sem cabeçalho ou sem dados.')
  if (![WAVE_FORMAT_PCM, WAVE_FORMAT_IEEE_FLOAT].includes(fmt.format)) {
    throw new AudioFormatError('Formato WAV não suportado (só PCM ou float).')
  }
  const { channels, sampleRate, bitDepth, format } = fmt
  if (!channels || !sampleRate) throw new AudioFormatError('Cabeçalho WAV inválido.')

  const bytesPerSample = bitDepth / 8
  const frameBytes = bytesPerSample * channels
  const frames = Math.floor(dataLength / frameBytes)
  if (frames <= 0) throw new AudioFormatError('O ficheiro não tem amostras.')

  const mono = new Float32Array(frames)
  for (let f = 0; f < frames; f += 1) {
    let sum = 0
    for (let c = 0; c < channels; c += 1) {
      const p = dataStart + f * frameBytes + c * bytesPerSample
      let v
      if (format === WAVE_FORMAT_IEEE_FLOAT) {
        v = bitDepth === 64 ? view.getFloat64(p, true) : view.getFloat32(p, true)
      } else if (bitDepth === 8) {
        v = (view.getUint8(p) - 128) / 128
      } else if (bitDepth === 16) {
        v = view.getInt16(p, true) / 32768
      } else if (bitDepth === 24) {
        const lo = view.getUint8(p)
        const mid = view.getUint8(p + 1)
        const hi = view.getInt8(p + 2)
        v = ((hi << 16) | (mid << 8) | lo) / 8388608
      } else if (bitDepth === 32) {
        v = view.getInt32(p, true) / 2147483648
      } else {
        throw new AudioFormatError(`Profundidade de ${bitDepth} bits não suportada.`)
      }
      sum += Number.isFinite(v) ? v : 0
    }
    mono[f] = sum / channels
  }

  return {
    sampleRate,
    channels,
    bitDepth,
    codec: format === WAVE_FORMAT_IEEE_FLOAT ? 'wav-float' : 'wav-pcm',
    samples: mono,
    durationSec: frames / sampleRate,
  }
}

/** PCM Int16 little-endian já descodificado no navegador (mono). */
export function pcmFromInt16(buffer, sampleRate, channels = 1) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const usable = bytes.byteLength - (bytes.byteLength % 2)
  const view = new DataView(bytes.buffer, bytes.byteOffset, usable)
  const count = usable / 2
  const frames = Math.floor(count / Math.max(1, channels))
  const mono = new Float32Array(frames)
  for (let f = 0; f < frames; f += 1) {
    let sum = 0
    for (let c = 0; c < channels; c += 1) sum += view.getInt16((f * channels + c) * 2, true)
    mono[f] = sum / (32768 * Math.max(1, channels))
  }
  return {
    sampleRate,
    channels,
    bitDepth: 16,
    codec: 'pcm16-browser',
    samples: mono,
    durationSec: frames / sampleRate,
  }
}

/** Reduz para a taxa de análise (22050 Hz) com filtro de média (anti-aliasing simples). */
export function toAnalysisRate(samples, sampleRate, targetRate = 22050) {
  if (sampleRate <= targetRate * 1.05) return { samples, sampleRate }
  const ratio = sampleRate / targetRate
  const outLength = Math.floor(samples.length / ratio)
  const out = new Float32Array(outLength)
  let pos = 0
  for (let i = 0; i < outLength; i += 1) {
    const next = Math.min(samples.length, Math.round((i + 1) * ratio))
    let sum = 0
    let n = 0
    for (let j = pos; j < next; j += 1) { sum += samples[j]; n += 1 }
    out[i] = n ? sum / n : 0
    pos = next
  }
  return { samples: out, sampleRate: targetRate }
}
