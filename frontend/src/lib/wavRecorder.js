// Records the microphone as 16 kHz mono WAV. WAV is used because every browser can make it and
// Gemini accepts it directly (the browser's own MediaRecorder gives WebM/Ogg, which it may not).
const TARGET_RATE = 16000

function downsample(chunks, inputRate) {
  const length = chunks.reduce((n, c) => n + c.length, 0)
  const input = new Float32Array(length)
  let offset = 0
  for (const c of chunks) {
    input.set(c, offset)
    offset += c.length
  }
  if (inputRate === TARGET_RATE) return input
  const ratio = inputRate / TARGET_RATE
  const out = new Float32Array(Math.floor(input.length / ratio))
  for (let i = 0; i < out.length; i++) {
    // Average the samples that fall into this output sample (a simple low-pass).
    const start = Math.floor(i * ratio)
    const end = Math.min(Math.floor((i + 1) * ratio), input.length)
    let sum = 0
    for (let j = start; j < end; j++) sum += input[j]
    out[i] = sum / Math.max(end - start, 1)
  }
  return out
}

function encodeWav(samples) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const text = (offset, s) => [...s].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, TARGET_RATE, true)
  view.setUint32(28, TARGET_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([view], { type: 'audio/wav' })
}

export async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser cannot record. Open Sahayak in Chrome or Firefox.')
  }
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  } catch {
    throw new Error('Sahayak needs the microphone. Allow it in the browser and try again.')
  }
  const context = new (window.AudioContext || window.webkitAudioContext)()
  const source = context.createMediaStreamSource(stream)
  // ScriptProcessor is old but works in every browser without a separate worklet file.
  const processor = context.createScriptProcessor(4096, 1, 1)
  const chunks = []
  processor.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)))
  source.connect(processor)
  processor.connect(context.destination)
  const startedAt = performance.now()

  return {
    async stop() {
      processor.disconnect()
      source.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      const rate = context.sampleRate
      await context.close()
      return { blob: encodeWav(downsample(chunks, rate)), seconds: (performance.now() - startedAt) / 1000 }
    },
    cancel() {
      processor.disconnect()
      source.disconnect()
      stream.getTracks().forEach((t) => t.stop())
      context.close()
    },
  }
}
