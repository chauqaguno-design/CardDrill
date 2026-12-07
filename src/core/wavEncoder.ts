/**
 * Zero-dependency 16kHz mono 16-bit PCM WAV encoder & browser microphone recorder.
 * Produces compact .wav files natively accepted by `gemini CLI` (@answer.wav).
 */

export function downsampleMono(samples: Float32Array, inputRate: number, targetRate = 16000): Float32Array {
  if (!samples.length || inputRate <= 0 || targetRate <= 0 || inputRate <= targetRate) return samples
  const ratio = inputRate / targetRate
  const outLen = Math.max(1, Math.round(samples.length / ratio))
  const out = new Float32Array(outLen)
  let offset = 0
  for (let i = 0; i < outLen; i++) {
    const next = Math.min(samples.length, Math.round((i + 1) * ratio))
    let sum = 0
    let count = 0
    for (let j = offset; j < next; j++) { sum += samples[j]; count++ }
    out[i] = count ? sum / count : 0
    offset = next
  }
  return out
}

export function encodeMonoWav(samples: Float32Array, inputRate: number, targetRate = 16000): Uint8Array {
  const pcm = downsampleMono(samples, inputRate, targetRate)
  const sampleRate = inputRate <= targetRate ? Math.round(inputRate) : targetRate
  const dataBytes = pcm.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true)  // PCM format
  view.setUint16(22, 1, true)  // Mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let i = 0; i < pcm.length; i++) {
    const clamped = Math.max(-1, Math.min(1, pcm[i]))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += 2
  }
  return new Uint8Array(buffer)
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export interface RecordedWav {
  bytes: Uint8Array
  base64: string
  blobUrl: string
  durationSec: number
  sizeKb: number
}

export interface VoiceRecorderSession {
  stop(): Promise<RecordedWav>
  cancel(): void
}

export function canDirectMicRecord(): boolean {
  return typeof window !== 'undefined' && Boolean(window.isSecureContext) && Boolean(navigator.mediaDevices?.getUserMedia)
}

export async function decodeAudioFileToWav(file: File): Promise<RecordedWav> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) throw new Error('当前浏览器不支持音频解码，请直接使用文字或键盘语音输入。')
  const arrayBuffer = await file.arrayBuffer()
  const ctx = new AudioCtx()
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0))
    const mono = decoded.getChannelData(0)
    const bytes = encodeMonoWav(mono, decoded.sampleRate, 16000)
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' })
    return {
      bytes,
      base64: uint8ToBase64(bytes),
      blobUrl: URL.createObjectURL(blob),
      durationSec: Math.max(1, Math.round(decoded.duration)),
      sizeKb: Math.max(1, Math.round(bytes.length / 1024))
    }
  } finally {
    void ctx.close().catch(() => {})
  }
}

export async function startMicWavRecording(onLevel?: (level: number) => void): Promise<VoiceRecorderSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前环境不支持麦克风录音，请使用文本框或 Win+H 听写。')
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  })
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()
  const source = ctx.createMediaStreamSource(stream)
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Float32Array[] = []
  let totalLen = 0
  const startedAt = Date.now()

  processor.onaudioprocess = (event) => {
    const ch = event.inputBuffer.getChannelData(0)
    const copy = new Float32Array(ch.length)
    copy.set(ch)
    chunks.push(copy)
    totalLen += copy.length
    if (onLevel) {
      let peak = 0
      for (let i = 0; i < copy.length; i += 8) peak = Math.max(peak, Math.abs(copy[i]))
      onLevel(Math.min(100, Math.round(peak * 160)))
    }
  }
  source.connect(processor)
  processor.connect(ctx.destination)

  const cleanup = () => {
    try { processor.disconnect() } catch {}
    try { source.disconnect() } catch {}
    stream.getTracks().forEach(t => t.stop())
    void ctx.close().catch(() => {})
  }

  return {
    async stop(): Promise<RecordedWav> {
      const sampleRate = ctx.sampleRate || 48000
      cleanup()
      const merged = new Float32Array(totalLen)
      let pos = 0
      for (const c of chunks) { merged.set(c, pos); pos += c.length }
      const bytes = encodeMonoWav(merged, sampleRate, 16000)
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' })
      return {
        bytes,
        base64: uint8ToBase64(bytes),
        blobUrl: URL.createObjectURL(blob),
        durationSec: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
        sizeKb: Math.max(1, Math.round(bytes.length / 1024))
      }
    },
    cancel() {
      cleanup()
    }
  }
}
