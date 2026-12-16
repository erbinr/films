// «Ho, ho, ho» sintetizado con Web Audio: sin archivo de audio, sin derechos de nadie y funciona sin conexión.
// Cada sílaba es un soplo de aire (la «h») y una voz grave filtrada con los formantes de la «o».

type AudioCtor = typeof AudioContext

let context: AudioContext | null = null
let noise: AudioBuffer | null = null
let busyUntil = 0

function audioContext(): AudioContext | null {
  if (context) return context
  const Ctor: AudioCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext
  if (!Ctor) return null
  context = new Ctor()
  return context
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise) return noise
  noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return noise
}

// Formantes de una «o» de voz grave: frecuencia, ancho (Q) y peso.
const FORMANTS: Array<[number, number, number]> = [
  [480, 5, 1],
  [820, 7, 0.55],
  [2600, 9, 0.08],
]

function syllable(ctx: AudioContext, out: AudioNode, start: number, pitch: number) {
  // «h»: aire filtrado, muy corto.
  const breath = ctx.createBufferSource()
  breath.buffer = noiseBuffer(ctx)
  const breathFilter = ctx.createBiquadFilter()
  breathFilter.type = 'bandpass'
  breathFilter.frequency.value = 1100
  breathFilter.Q.value = 0.9
  const breathGain = ctx.createGain()
  breathGain.gain.setValueAtTime(0, start)
  breathGain.gain.linearRampToValueAtTime(0.35, start + 0.03)
  breathGain.gain.linearRampToValueAtTime(0, start + 0.1)
  breath.connect(breathFilter).connect(breathGain).connect(out)
  breath.start(start)
  breath.stop(start + 0.12)

  // «o»: diente de sierra grave que sube un poco y cae, como una carcajada.
  const voiceStart = start + 0.06
  const end = voiceStart + 0.3
  const voice = ctx.createOscillator()
  voice.type = 'sawtooth'
  voice.frequency.setValueAtTime(pitch * 0.96, voiceStart)
  voice.frequency.linearRampToValueAtTime(pitch * 1.06, voiceStart + 0.08)
  voice.frequency.exponentialRampToValueAtTime(pitch * 0.82, end)
  const vibrato = ctx.createOscillator()
  vibrato.frequency.value = 6
  const vibratoDepth = ctx.createGain()
  vibratoDepth.gain.value = pitch * 0.02
  vibrato.connect(vibratoDepth).connect(voice.frequency)

  const voiceGain = ctx.createGain()
  voiceGain.gain.setValueAtTime(0, voiceStart)
  voiceGain.gain.linearRampToValueAtTime(1, voiceStart + 0.04)
  voiceGain.gain.setValueAtTime(1, voiceStart + 0.16)
  voiceGain.gain.exponentialRampToValueAtTime(0.001, end)
  for (const [frequency, q, weight] of FORMANTS) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = weight * 2.2
    voice.connect(filter).connect(gain).connect(voiceGain)
  }
  voiceGain.connect(out)
  voice.start(voiceStart)
  vibrato.start(voiceStart)
  voice.stop(end + 0.02)
  vibrato.stop(end + 0.02)
}

// iOS solo deja arrancar el audio dentro de un toque «completo» (al levantar el dedo, `click`), no en
// `pointerdown`. Además hay que reanudar el contexto y sonar algo en ese mismo instante para desbloquearlo.
function unlock(ctx: AudioContext) {
  const silent = ctx.createBufferSource()
  silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
  silent.connect(ctx.destination)
  silent.start(0)
}

/**
 * Suena «ho, ho, ho». Hay que llamarla de forma síncrona desde un `click` (los navegadores móviles, y sobre
 * todo iOS, solo dejan sonar así). Devuelve lo que dura en ms, o 0 si no se pudo o ya estaba sonando.
 */
export async function playHoHoHo(): Promise<number> {
  const ctx = audioContext()
  if (!ctx) return 0
  if (ctx.state !== 'running') {
    unlock(ctx)
    try {
      await ctx.resume()
    } catch {
      return 0
    }
  }
  if (ctx.state !== 'running') return 0
  const now = ctx.currentTime
  if (now < busyUntil) return 0
  const start = now + 0.03
  const out = ctx.createGain()
  out.gain.value = 0.55
  out.connect(ctx.destination)
  const pitches = [128, 118, 104]
  pitches.forEach((pitch, index) => syllable(ctx, out, start + index * 0.38, pitch))
  const length = 0.38 * (pitches.length - 1) + 0.4
  busyUntil = start + length
  return length * 1000
}
