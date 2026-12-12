// Exporta el recuento como video vertical (720×1280), 3 s por tarjeta, grabando un canvas con MediaRecorder.
// Todo ocurre en el dispositivo: sin servicios externos.
import type { Story, StoryPoster } from '@/lib/stories'
import { tmdbSized } from '@/lib/posters'

const W = 720
const H = 1280
const PAD = 56
const FPS = 30
const PER_CARD = 3000
const C = { sala: '#17130f', butaca: '#241d18', pantalla: '#f1eadc', muted: '#a99d8b', accent: '#e4c07a' }
const TONES = ['#5a4322', '#3d2b2a', '#2f3a30', '#2c3242']
const SERIF = "'Fraunces Variable', Georgia, serif"
const SANS = "'Outfit Variable', system-ui, sans-serif"

export function videoSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && pickMime() != null
}

function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  for (const type of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return null
}

export async function recordStories(stories: Story[], onProgress?: (share: number) => void): Promise<File> {
  const mime = pickMime()
  if (!mime) throw new Error('Este navegador no puede grabar video.')
  await document.fonts?.ready
  const images = await loadPosters(stories)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar el video.')
  const stream = canvas.captureStream(FPS)
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const done = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })
  const total = stories.length * PER_CARD
  drawFrame(ctx, stories, images, 0)
  recorder.start(250)
  const start = performance.now()
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - start
      drawFrame(ctx, stories, images, Math.min(elapsed, total - 1))
      onProgress?.(Math.min(1, elapsed / total))
      if (elapsed >= total) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  recorder.stop()
  await done
  stream.getTracks().forEach((track) => track.stop())
  const type = mime.split(';')[0]
  return new File(chunks, `films-recuento.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type })
}

// Comparte con la hoja del sistema; si no se puede, lo descarga.
export async function shareOrDownload(file: File): Promise<'shared' | 'downloaded'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Nuestro recuento en Films' })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'shared'
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

type Images = Map<string, HTMLImageElement | null>

async function loadPosters(stories: Story[]): Promise<Images> {
  const urls = new Set<string>()
  for (const story of stories) {
    if (story.kind === 'directors') story.rows.forEach((row) => row.posters.forEach((poster) => poster.poster && urls.add(poster.poster)))
    if (story.kind === 'ends') [story.first, story.last].forEach((poster) => poster?.poster && urls.add(poster.poster))
  }
  const images: Images = new Map()
  await Promise.all(
    [...urls].map(
      (url) =>
        new Promise<void>((resolve) => {
          const image = new Image()
          image.crossOrigin = 'anonymous'
          image.onload = () => {
            images.set(url, image)
            resolve()
          }
          image.onerror = () => {
            images.set(url, null)
            resolve()
          }
          image.src = tmdbSized(url, 'w500') ?? url
        }),
    ),
  )
  return images
}

function drawFrame(ctx: CanvasRenderingContext2D, stories: Story[], images: Images, time: number) {
  const index = Math.min(stories.length - 1, Math.floor(time / PER_CARD))
  const local = (time - index * PER_CARD) / 1000
  const story = stories[index]
  background(ctx, index)
  const enter = ease(Math.min(1, local / 0.7))
  ctx.save()
  ctx.globalAlpha = Math.min(1, local / 0.35) * fadeOut(local)
  draw(ctx, story, images, enter)
  ctx.restore()
  progressBar(ctx, stories.length, index, local)
  ctx.fillStyle = C.muted
  ctx.font = `600 28px ${SERIF}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('Films', PAD, H - 40)
}

function fadeOut(local: number): number {
  const left = PER_CARD / 1000 - local
  return left < 0.25 ? Math.max(0, left / 0.25) : 1
}

function ease(value: number): number {
  return 1 - Math.pow(1 - value, 3)
}

function background(ctx: CanvasRenderingContext2D, index: number) {
  ctx.fillStyle = C.sala
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * (index % 2 ? 0.8 : 0.2), 0, 0, W * 0.5, H * 0.2, H * 0.8)
  glow.addColorStop(0, TONES[index % TONES.length])
  glow.addColorStop(1, C.sala)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
}

function progressBar(ctx: CanvasRenderingContext2D, count: number, index: number, local: number) {
  const gap = 8
  const width = (W - PAD * 2 - gap * (count - 1)) / count
  for (let item = 0; item < count; item += 1) {
    const x = PAD + item * (width + gap)
    ctx.fillStyle = 'rgba(241,234,220,0.2)'
    roundRect(ctx, x, 32, width, 6, 3)
    const fill = item < index ? 1 : item === index ? Math.min(1, local / (PER_CARD / 1000)) : 0
    if (fill > 0) {
      ctx.fillStyle = C.pantalla
      roundRect(ctx, x, 32, width * fill, 6, 3)
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, story: Story, images: Images, enter: number) {
  const rise = (1 - enter) * 40
  ctx.textBaseline = 'top'
  ctx.fillStyle = C.muted
  ctx.font = `400 30px ${SANS}`
  ctx.fillText(story.eyebrow, PAD, 90)
  if (story.kind === 'total' || story.kind === 'together') {
    const target = Number(story.big)
    const shown = Number.isFinite(target) ? Math.round(target * enter) : story.big
    ctx.fillStyle = C.accent
    ctx.font = `600 260px ${SERIF}`
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(String(shown), PAD - 8, H - 430 + rise)
    ctx.fillStyle = C.pantalla
    ctx.font = `600 64px ${SERIF}`
    wrap(ctx, story.unit, PAD, H - 360 + rise, W - PAD * 2, 70)
    ctx.fillStyle = C.muted
    ctx.font = `400 32px ${SANS}`
    wrap(ctx, story.note, PAD, H - 220 + rise, W - PAD * 2, 42)
    return
  }
  if (story.kind === 'ends') {
    const halves = story.last ? [story.first, story.last] : [story.first]
    const top = 150
    const height = (H - top - 90) / halves.length
    halves.forEach((poster, item) => endHalf(ctx, poster, images, top + item * height, height, enter))
    return
  }
  ctx.fillStyle = C.pantalla
  ctx.font = `600 68px ${SERIF}`
  wrap(ctx, story.headline, PAD, 140 + rise, W - PAD * 2, 74)
  if (story.kind === 'rank') {
    const max = Math.max(1, ...story.rows.map((row) => row.value))
    story.rows.forEach((row, item) => {
      const y = H - 140 - (story.rows.length - item) * 96 + rise
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = C.accent
      ctx.font = `600 38px ${SERIF}`
      ctx.fillText(String(item + 1), PAD, y)
      ctx.fillStyle = C.pantalla
      ctx.font = `400 36px ${SANS}`
      ctx.fillText(row.label, PAD + 52, y)
      ctx.fillStyle = C.accent
      ctx.font = `600 38px ${SERIF}`
      ctx.textAlign = 'right'
      ctx.fillText(String(row.value), W - PAD, y)
      ctx.textAlign = 'left'
      ctx.fillStyle = C.butaca
      roundRect(ctx, PAD + 52, y + 18, W - PAD * 2 - 52, 10, 5)
      ctx.fillStyle = C.accent
      roundRect(ctx, PAD + 52, y + 18, (W - PAD * 2 - 52) * (row.value / max) * enter, 10, 5)
    })
    return
  }
  if (story.kind === 'directors') {
    story.rows.forEach((row, item) => {
      const y = H - 140 - (story.rows.length - item) * 250 + rise
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = C.pantalla
      ctx.font = `600 40px ${SERIF}`
      ctx.fillText(row.name, PAD, y + 44)
      ctx.fillStyle = C.accent
      ctx.textAlign = 'right'
      ctx.fillText(String(row.value), W - PAD, y + 44)
      ctx.textAlign = 'left'
      row.posters.forEach((poster, slot) => drawPoster(ctx, images, poster, PAD + slot * 112, y + 66, 100, 150))
    })
    return
  }
  if (story.kind === 'months') {
    const max = Math.max(1, ...story.months.map((month) => month.value))
    const gap = 10
    const width = (W - PAD * 2 - gap * 11) / 12
    const base = H - 170
    story.months.forEach((month, item) => {
      const x = PAD + item * (width + gap)
      const height = 420 * (month.value / max) * enter
      ctx.globalAlpha = month.top ? 1 : 0.6
      ctx.fillStyle = C.accent
      roundRect(ctx, x, base - height, width, height, 6)
      ctx.globalAlpha = 1
      ctx.fillStyle = C.muted
      ctx.font = `400 24px ${SANS}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(month.label, x + width / 2, base + 14)
      ctx.textAlign = 'left'
    })
  }
}

function endHalf(ctx: CanvasRenderingContext2D, poster: StoryPoster & { date: string }, images: Images, y: number, height: number, enter: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, y, W, height)
  ctx.clip()
  const image = poster.poster ? images.get(poster.poster) : null
  if (image) {
    const scale = Math.max(W / image.width, height / image.height) * (1.06 - 0.06 * enter)
    const w = image.width * scale
    const h = image.height * scale
    ctx.drawImage(image, (W - w) / 2, y + (height - h) * 0.15, w, h)
  } else {
    ctx.fillStyle = C.butaca
    ctx.fillRect(0, y, W, height)
  }
  const shade = ctx.createLinearGradient(0, y, 0, y + height)
  shade.addColorStop(0.35, 'rgba(23,19,15,0)')
  shade.addColorStop(1, 'rgba(23,19,15,0.95)')
  ctx.fillStyle = shade
  ctx.fillRect(0, y, W, height)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = C.muted
  ctx.font = `400 28px ${SANS}`
  ctx.fillText(poster.date, PAD, y + height - 92)
  ctx.fillStyle = C.pantalla
  ctx.font = `600 48px ${SERIF}`
  ctx.fillText(fit(ctx, poster.title, W - PAD * 2), PAD, y + height - 38)
  ctx.restore()
}

function drawPoster(ctx: CanvasRenderingContext2D, images: Images, poster: StoryPoster, x: number, y: number, w: number, h: number) {
  const image = poster.poster ? images.get(poster.poster) : null
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 8)
  ctx.clip()
  if (image) ctx.drawImage(image, x, y, w, h)
  else {
    ctx.fillStyle = C.butaca
    ctx.fillRect(x, y, w, h)
  }
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (w <= 0 || h <= 0) return
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
  ctx.fill()
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, line: number) {
  ctx.textBaseline = 'top'
  let row = ''
  let top = y
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word
    if (ctx.measureText(next).width > width && row) {
      ctx.fillText(row, x, top)
      row = word
      top += line
    } else row = next
  }
  if (row) ctx.fillText(row, x, top)
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let cut = text
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}
