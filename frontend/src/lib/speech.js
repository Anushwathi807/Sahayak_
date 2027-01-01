// Speech for every device. The browser's own voices and voice input are used when they exist for
// the language; otherwise Sahayak's server reads aloud and transcribes (most laptops have no
// Tamil, Marathi or Hindi voice, and browser voice input is Chrome-only and unreliable for them).
import { startRecording } from './wavRecorder'

const LANGUAGE_CODES = {
  English: 'en-IN',
  Hindi: 'hi-IN',
  Marathi: 'mr-IN',
  Tamil: 'ta-IN',
}

export function isSpeechRecognitionSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition)
}

export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && !!window.speechSynthesis
}

const MIC_MESSAGES = {
  NotAllowedError: 'Microphone access is blocked. Allow the microphone for this site and try again.',
  NotFoundError: 'No microphone was found on this device.',
  SecurityError: 'The microphone needs a secure (https) address.',
}

/* ---------------- Voice input ---------------- */

// Records until stop() is called (or 30 seconds pass), then sends the audio to the server for a
// transcript in the chosen language. Works the same in every browser.
// Returns a controller: { stop() } ; callbacks: onState('recording' | 'transcribing'), onResult(text), onError(msg)
export function startVoiceInput(language, api, { onState, onResult, onError }) {
  let recorder = null
  let finished = false
  let timer = null

  const finish = async () => {
    if (finished || !recorder) return
    finished = true
    clearTimeout(timer)
    const { blob, seconds } = await recorder.stop()
    if (seconds < 0.8) {
      onError('That was too short. Tap Speak, say your request, then tap Stop.')
      return
    }
    onState?.('transcribing')
    try {
      const form = new FormData()
      form.append('audio', blob, 'request.wav')
      form.append('language', language)
      const { text } = await api.upload('/speech/transcribe', form)
      if (!text) onError('No words were heard. Speak a little louder and closer to the microphone.')
      else onResult(text)
    } catch (err) {
      onError(err.message)
    }
  }

  startRecording()
    .then((r) => {
      recorder = r
      onState?.('recording')
      timer = setTimeout(finish, 30000)
    })
    .catch((err) => {
      finished = true
      onError(MIC_MESSAGES[err?.name] || 'The microphone could not start. Check it is connected and allowed.')
    })

  return {
    stop: finish,
    cancel() {
      finished = true
      clearTimeout(timer)
      recorder?.cancel()
    },
  }
}

/* ---------------- Read aloud ---------------- */

function getVoicesAsync() {
  return new Promise((resolve) => {
    if (!isSpeechSynthesisSupported()) return resolve([])
    const existing = window.speechSynthesis.getVoices()
    if (existing.length > 0) return resolve(existing)
    const timeout = setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000)
    window.speechSynthesis.onvoiceschanged = () => {
      clearTimeout(timeout)
      resolve(window.speechSynthesis.getVoices())
    }
  })
}

// Long text is read in pieces so the first words start within seconds; pieces end at sentences.
function splitForSpeech(text, max = 450) {
  const sentences = text.replace(/\s+/g, ' ').match(/[^.!?।॥]+[.!?।॥]*\s*/g) || [text]
  const parts = []
  let current = ''
  for (const s of sentences) {
    if ((current + s).length > max && current) {
      parts.push(current.trim())
      current = ''
    }
    current += s
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

const audioCache = new Map() // `${language}|${text}` -> object URL, for "read again" within a visit
let session = 0
let currentAudio = null

async function serverAudio(api, piece, language) {
  const key = `${language}|${piece}`
  if (audioCache.has(key)) return audioCache.get(key)
  const blob = await api.download('/speech/tts', { text: piece, language })
  const url = URL.createObjectURL(blob)
  audioCache.set(key, url)
  return url
}

function playUrl(url, mySession) {
  return new Promise((resolve, reject) => {
    if (mySession !== session) return resolve()
    const audio = new Audio(url)
    currentAudio = audio
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('The audio could not play on this device.'))
    audio.play().catch(reject)
  })
}

async function readWithServer(api, text, language, mySession, { onError, onEnd, onLoading }) {
  const pieces = splitForSpeech(text)
  try {
    onLoading?.(true)
    let next = serverAudio(api, pieces[0], language)
    for (let i = 0; i < pieces.length; i++) {
      const url = await next
      if (i === 0) onLoading?.(false)
      if (mySession !== session) return
      // Fetch the next piece while this one plays, so there is no pause between them.
      next = i + 1 < pieces.length ? serverAudio(api, pieces[i + 1], language) : null
      await playUrl(url, mySession)
    }
  } catch (err) {
    if (mySession === session) onError?.(err.message)
  } finally {
    onLoading?.(false)
    if (mySession === session) onEnd?.()
  }
}

// Resolves when reading starts; calls onEnd when it finishes or is stopped, onError on failure.
// onLoading(true/false) reports the short wait while the server prepares the audio.
export async function readAloud(text, language, { api, onError, onEnd, onLoading } = {}) {
  stopReading()
  const mySession = ++session
  const langCode = LANGUAGE_CODES[language] || 'en-IN'
  const voices = await getVoicesAsync()
  const voice = voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(langCode.split('-')[0]))

  if (!voice) {
    if (!api) {
      onError?.(`No ${language} voice is installed on this device.`)
      onEnd?.()
      return
    }
    return readWithServer(api, text, language, mySession, { onError, onEnd, onLoading })
  }

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = langCode
  utterance.voice = voice
  utterance.rate = 0.95
  utterance.onend = () => mySession === session && onEnd?.()
  utterance.onerror = (event) => {
    if (event.error === 'canceled' || event.error === 'interrupted') return
    // The device voice failed: try the server instead of leaving the teacher with silence.
    if (api && mySession === session) readWithServer(api, text, language, mySession, { onError, onEnd, onLoading })
    else onError?.(`Audio could not play (${event.error}).`)
  }
  window.speechSynthesis.speak(utterance)
}

export function stopReading() {
  session++
  if (isSpeechSynthesisSupported()) window.speechSynthesis.cancel()
  if (currentAudio) {
    currentAudio.pause()
    currentAudio = null
  }
}
