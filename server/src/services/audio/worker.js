// Worker de análise: corre o motor numa thread separada para que o servidor
// continue a responder enquanto o áudio é processado.

import { parentPort, workerData } from 'node:worker_threads'
import { analyzeAudio } from './engine.js'

const { audio, params, jobId } = workerData

try {
  const result = analyzeAudio(audio, {
    params,
    onProgress: (p) => parentPort.postMessage({ type: 'progress', jobId, ...p }),
  })
  parentPort.postMessage({ type: 'done', jobId, result })
} catch (err) {
  parentPort.postMessage({
    type: 'error',
    jobId,
    message: err?.message ?? 'Falha na análise.',
    code: err?.code ?? null,
  })
}
