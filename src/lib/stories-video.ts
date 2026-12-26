// Exporta el recuento como video vertical (720×1280) y la tarjeta resumen como foto PNG (1080×1920).
// Todo ocurre en el dispositivo: sin servicios externos.
import { formatRating, todayInLisbon } from '@/lib/format'
import { tmdbSized } from '@/lib/posters'
import { logoLook } from '@/lib/season'
import type { Story, StoryPoster, SummaryStory } from '@/lib/stories'

const W = 720
const H = 1280
const PAD = 56
const FPS = 30
const PER_CARD = 3000
const C = {
  sala: '#17130f',
  butaca: '#241d18',
  border: '#4a3d33',
  pantalla: '#f1eadc',
  muted: '#a99d8b',
  accent: '#e4c07a',
}
const TONES = ['#5a4322', '#3d2b2a', '#3e3022', '#2f3a30', '#2c3242', '#3e2934', '#543d20']
const SERIF = "'Fraunces Variable', Georgia, serif"
const SANS = "'Outfit Variable', system-ui, sans-serif"

function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

const popRand = seeded(20260719)
const POPCORN_PARTICLES = Array.from({ length: 22 }, () => ({
  x: 0.05 + popRand() * 0.9,
  y0: popRand(),
  size: 18 + popRand() * 18,
  speed: 0.22 + popRand() * 0.24,
  drift: (popRand() - 0.5) * 40,
  spin: (popRand() - 0.5) * 3,
  angle0: popRand() * Math.PI * 2,
  opacity: 0.14 + popRand() * 0.18,
}))

export function videoSupported(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype &&
    pickMime() != null
  )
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
  const withHat = logoLook(todayInLisbon()) === 'hat'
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
  drawFrame(ctx, stories, images, 0, withHat)
  recorder.start(250)
  const start = performance.now()
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - start
      drawFrame(ctx, stories, images, Math.min(elapsed, total - 1), withHat)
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

// Exporta la tarjeta de resumen como foto vertical PNG (1080×1920).
export async function renderSummaryPhoto(summary: SummaryStory): Promise<File> {
  await document.fonts?.ready
  const images = await loadPosters([summary])
  const withHat = logoLook(todayInLisbon()) === 'hat'
  const scale = 1.5
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar la foto.')
  ctx.scale(scale, scale)
  background(ctx, 6)
  drawSummary(ctx, summary, images, 1, withHat)
  drawBrandFooter(ctx, withHat)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No se pudo guardar la foto.')
  return new File([blob], `films-recuento-${summary.year}.png`, { type: 'image/png' })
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
    if (story.kind === 'top4') story.items.forEach((item) => item.poster && urls.add(item.poster))
    if (story.kind === 'favorites') story.director?.posters.forEach((poster) => poster.poster && urls.add(poster.poster))
    if (story.kind === 'ends') [story.first, story.last].forEach((poster) => poster?.poster && urls.add(poster.poster))
    if (story.kind === 'summary') {
      story.top4.forEach((item) => item.poster && urls.add(item.poster))
      if (story.first?.poster) urls.add(story.first.poster)
      if (story.last?.poster) urls.add(story.last.poster)
    }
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

function drawFrame(ctx: CanvasRenderingContext2D, stories: Story[], images: Images, time: number, withHat: boolean) {
  const index = Math.min(stories.length - 1, Math.floor(time / PER_CARD))
  const local = (time - index * PER_CARD) / 1000
  const story = stories[index]
  background(ctx, index)
  if (story.kind === 'total') drawPopcorn(ctx, local)
  const enter = ease(Math.min(1, local / 0.7))
  ctx.save()
  ctx.globalAlpha = Math.min(1, local / 0.35) * fadeOut(local)
  draw(ctx, story, images, enter, local, withHat)
  ctx.restore()
  progressBar(ctx, stories.length, index, local)
  drawBrandFooter(ctx, withHat)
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

function drawPopcorn(ctx: CanvasRenderingContext2D, local: number) {
  ctx.save()
  for (const p of POPCORN_PARTICLES) {
    const progress = (p.y0 + local * p.speed) % 1.15
    const x = p.x * W + Math.sin(local * 1.4 + p.angle0) * p.drift
    const y = progress * (H + 80) - 40
    const angle = p.angle0 + local * p.spin
    const scale = p.size / 32
    ctx.save()
    ctx.globalAlpha = p.opacity
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(scale, scale)
    ctx.fillStyle = '#f7edd6'
    ctx.beginPath()
    ctx.arc(-5, -2, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff5df'
    ctx.beginPath()
    ctx.arc(4, -3, 6.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f1e1bc'
    ctx.beginPath()
    ctx.arc(-1, -7, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#e9cf96'
    ctx.beginPath()
    ctx.arc(0, 4, 6.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#c89d54'
    ctx.lineWidth = 1.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-4, 0)
    ctx.quadraticCurveTo(0, 3, 3, 0)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

// Dibuja el logo vectorial de Films (con gorro de Navidad en diciembre) junto al nombre abajo.
function drawBrandFooter(ctx: CanvasRenderingContext2D, withHat: boolean) {
  const logoSize = 38
  const x = PAD
  const y = H - 72
  drawLogoMark(ctx, x, y, logoSize, withHat)
  ctx.save()
  ctx.fillStyle = C.muted
  ctx.font = `600 28px ${SERIF}`
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillText('Films', x + logoSize + 10, H - 42)
  ctx.restore()
}

// Misma geometría que src/components/logo.tsx (rollos, cuerpo, lente, base, ojos y gorro en diciembre).
function drawLogoMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, withHat: boolean) {
  ctx.save()
  const scale = size / 100
  ctx.translate(x, y + (withHat ? 6 * scale : 0))
  ctx.scale(scale, scale)

  // Silueta principal en color acento
  ctx.fillStyle = C.accent
  ctx.beginPath()
  ctx.arc(34, 26, 15.5, 0, Math.PI * 2)
  ctx.arc(66, 26, 15.5, 0, Math.PI * 2)
  ctx.fill()
  roundRect(ctx, 18, 38, 64, 32, 9)
  roundRect(ctx, 78, 47, 10, 12, 5)
  ctx.fillRect(40, 68, 20, 7)
  roundRect(ctx, 28, 74, 44, 10, 5)

  // Agujeros de los dos rollos en color sala
  ctx.fillStyle = C.sala
  const orbit = 7.2
  for (const cx of [34, 66]) {
    const holes: [number, number, number][] = [
      [cx, 26, 3.7],
      [cx + orbit, 26, 3.1],
      [cx - orbit, 26, 3.1],
      [cx, 26 - orbit, 3.1],
      [cx, 26 + orbit, 3.1],
    ]
    for (const [hx, hy, hr] of holes) {
      ctx.beginPath()
      ctx.arc(hx, hy, hr, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Ojos
  ctx.beginPath()
  ctx.ellipse(40, 54, 5.2, 7.6, 0, 0, Math.PI * 2)
  ctx.ellipse(60, 54, 5.2, 7.6, 0, 0, Math.PI * 2)
  ctx.fill()

  // Gorro de Navidad sobre el rollo izquierdo (1 al 31 de diciembre)
  if (withHat) {
    ctx.save()
    ctx.translate(34, 14)
    ctx.rotate((-18 * Math.PI) / 180)
    ctx.translate(-34, -14)
    ctx.fillStyle = '#c4473c'
    ctx.beginPath()
    ctx.moveTo(18, 14)
    ctx.bezierCurveTo(24, -4, 44, -10, 56, -2)
    ctx.lineTo(50, 6)
    ctx.bezierCurveTo(44, 0, 34, 2, 30, 14)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#f4efe6'
    ctx.beginPath()
    ctx.arc(57, -2, 5, 0, Math.PI * 2)
    ctx.fill()
    roundRect(ctx, 14, 10, 38, 9, 4.5)
    ctx.restore()
  }

  ctx.restore()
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

function draw(ctx: CanvasRenderingContext2D, story: Story, images: Images, enter: number, local: number, withHat: boolean) {
  const rise = (1 - enter) * 40
  ctx.textAlign = 'left'

  if (story.kind === 'summary') {
    drawSummary(ctx, story, images, enter, withHat)
    return
  }

  ctx.textBaseline = 'top'
  ctx.fillStyle = C.muted
  ctx.font = `400 30px ${SANS}`
  ctx.fillText(story.eyebrow, PAD, 88)

  if (story.kind === 'total') {
    const shown = Math.round(story.total * enter)
    ctx.fillStyle = C.accent
    ctx.font = `600 240px ${SERIF}`
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(String(shown), PAD - 8, H - 470 + rise)
    ctx.fillStyle = C.pantalla
    ctx.font = `600 62px ${SERIF}`
    ctx.fillText(story.unit, PAD, H - 390 + rise)

    const boxW = (W - PAD * 2 - 24) / 2
    const boxY = H - 320 + rise
    drawStatBox(ctx, PAD, boxY, boxW, 170, 'EN CASA', String(Math.round(story.homeMovies * enter)))
    drawStatBox(ctx, PAD + boxW + 24, boxY, boxW, 170, 'EN EL CINE', String(Math.round(story.cinemaMovies * enter)))
    return
  }

  if (story.kind === 'hours') {
    const shown = Math.round(story.hours * enter)
    ctx.fillStyle = C.accent
    ctx.font = `600 230px ${SERIF}`
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(String(shown), PAD - 8, H - 510 + rise)
    ctx.fillStyle = C.pantalla
    ctx.font = `600 60px ${SERIF}`
    ctx.fillText(story.unit, PAD, H - 435 + rise)
    ctx.fillStyle = C.muted
    ctx.font = `400 28px ${SANS}`
    ctx.fillText(story.daysNote, PAD, H - 380 + rise)

    const cardY = H - 335 + rise
    drawPanel(ctx, PAD, cardY, W - PAD * 2, 195)
    ctx.fillStyle = C.accent
    ctx.font = `600 22px ${SANS}`
    ctx.textBaseline = 'top'
    ctx.fillText('EQUIVALENCIA', PAD + 28, cardY + 26)
    ctx.fillStyle = C.pantalla
    ctx.font = `400 32px ${SANS}`
    wrap(ctx, story.equivalence, PAD + 28, cardY + 64, W - PAD * 2 - 56, 42)
    return
  }

  if (story.kind === 'top4') {
    ctx.fillStyle = C.pantalla
    ctx.font = `600 62px ${SERIF}`
    ctx.fillText(story.headline, PAD, 138 + rise)

    const gap = 22
    const cardW = (W - PAD * 2 - gap) / 2
    const cardH = 420
    const startY = 240
    story.items.forEach((item, idx) => {
      const itemEnter = ease(Math.max(0, Math.min(1, (local - idx * 0.14) / 0.55)))
      const col = idx % 2
      const row = Math.floor(idx / 2)
      const x = PAD + col * (cardW + gap)
      const y = startY + row * (cardH + gap) + (1 - itemEnter) * 32
      ctx.save()
      ctx.globalAlpha *= itemEnter
      drawPosterCover(ctx, images, item, x, y, cardW, cardH, 20)
      const shade = ctx.createLinearGradient(0, y + cardH * 0.45, 0, y + cardH)
      shade.addColorStop(0, 'rgba(23,19,15,0)')
      shade.addColorStop(1, 'rgba(23,19,15,0.92)')
      ctx.fillStyle = shade
      roundRect(ctx, x, y, cardW, cardH, 20)

      // #1-#4 badge
      ctx.fillStyle = idx === 0 ? C.accent : 'rgba(23,19,15,0.82)'
      roundRect(ctx, x + 14, y + 14, 58, 36, 18)
      ctx.fillStyle = idx === 0 ? C.sala : C.accent
      ctx.font = `600 22px ${SERIF}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`#${idx + 1}`, x + 43, y + 33)

      // Rating badge
      const ratingText = `★ ${formatRating(item.rating)}`
      ctx.fillStyle = 'rgba(23,19,15,0.82)'
      roundRect(ctx, x + cardW - 92, y + 14, 78, 36, 18)
      ctx.fillStyle = C.pantalla
      ctx.font = `500 20px ${SANS}`
      ctx.fillText(ratingText, x + cardW - 53, y + 33)

      // Title
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = C.pantalla
      ctx.font = `600 26px ${SERIF}`
      ctx.fillText(fit(ctx, item.title, cardW - 28), x + 14, y + cardH - 18)
      ctx.restore()
    })
    return
  }

  if (story.kind === 'favorites') {
    let curY = 230 + rise
    if (story.genre) {
      drawPanel(ctx, PAD, curY, W - PAD * 2, 230)
      ctx.fillStyle = C.muted
      ctx.font = `500 22px ${SANS}`
      ctx.textBaseline = 'top'
      ctx.fillText('GÉNERO FAVORITO', PAD + 30, curY + 28)
      ctx.fillStyle = C.accent
      ctx.font = `600 58px ${SERIF}`
      ctx.fillText(fit(ctx, story.genre.name, W - PAD * 2 - 60), PAD + 30, curY + 72)
      ctx.fillStyle = C.pantalla
      ctx.font = `400 28px ${SANS}`
      const meta = [
        story.genre.movies === 1 ? '1 película' : `${story.genre.movies} películas`,
        story.genre.avgRating != null ? `★ ${formatRating(story.genre.avgRating)} media` : null,
      ]
        .filter(Boolean)
        .join('  ·  ')
      ctx.fillText(meta, PAD + 30, curY + 158)
      curY += 265
    }
    if (story.director) {
      const boxH = story.director.posters.length > 0 ? 440 : 240
      drawPanel(ctx, PAD, curY, W - PAD * 2, boxH)
      ctx.fillStyle = C.muted
      ctx.font = `500 22px ${SANS}`
      ctx.textBaseline = 'top'
      ctx.fillText('DIRECTOR FAVORITO', PAD + 30, curY + 28)
      ctx.fillStyle = C.pantalla
      ctx.font = `600 50px ${SERIF}`
      ctx.fillText(fit(ctx, story.director.name, W - PAD * 2 - 60), PAD + 30, curY + 72)
      ctx.fillStyle = C.accent
      ctx.font = `400 28px ${SANS}`
      const meta = [
        story.director.movies === 1 ? '1 película' : `${story.director.movies} películas`,
        story.director.avgRating != null ? `★ ${formatRating(story.director.avgRating)} media` : null,
      ]
        .filter(Boolean)
        .join('  ·  ')
      ctx.fillText(meta, PAD + 30, curY + 146)
      story.director.posters.forEach((poster, slot) => {
        drawPosterCover(ctx, images, poster, PAD + 30 + slot * 136, curY + 210, 120, 180, 12)
      })
    }
    return
  }

  if (story.kind === 'months') {
    ctx.fillStyle = C.pantalla
    ctx.font = `600 62px ${SERIF}`
    wrap(ctx, story.headline, PAD, 140 + rise, W - PAD * 2, 70)
    ctx.fillStyle = C.muted
    ctx.font = `400 26px ${SANS}`
    ctx.textBaseline = 'top'
    ctx.fillText(`Total del año: ${story.totalViews} ${story.totalViews === 1 ? 'visionado' : 'visionados'}`, PAD, 300 + rise)

    const max = Math.max(1, ...story.months.map((month) => month.value))
    const gap = 10
    const width = (W - PAD * 2 - gap * 11) / 12
    const base = H - 180
    story.months.forEach((month, item) => {
      const x = PAD + item * (width + gap)
      const height = month.value > 0 ? Math.max(18, 430 * (month.value / max) * enter) : 0
      ctx.save()
      ctx.globalAlpha *= month.top ? 1 : 0.65
      ctx.fillStyle = C.accent
      roundRect(ctx, x, base - height, width, height, 6)
      ctx.restore()
      if (month.value > 0) {
        ctx.fillStyle = month.top ? C.accent : C.pantalla
        ctx.font = `600 24px ${SANS}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(String(month.value), x + width / 2, base - height - 10)
      }
      ctx.fillStyle = month.top ? C.accent : C.muted
      ctx.font = `${month.top ? '600' : '400'} 24px ${SANS}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(month.label, x + width / 2, base + 14)
      ctx.textAlign = 'left'
    })
    return
  }

  if (story.kind === 'ends') {
    const cards: Array<{ label: string; poster: StoryPoster & { date: string }; align: 'left' | 'right' }> = [
      { label: 'PRIMERA', poster: story.first, align: 'left' },
    ]
    if (story.last) cards.push({ label: 'ÚLTIMA', poster: story.last, align: 'right' })
    const top = 160
    const gap = 28
    const totalH = H - top - 130
    const cardH = cards.length === 2 ? (totalH - gap) / 2 : totalH
    cards.forEach((card, idx) => {
      const itemEnter = ease(Math.max(0, Math.min(1, (local - idx * 0.18) / 0.6)))
      const offsetX = (1 - itemEnter) * (card.align === 'left' ? -40 : 40)
      drawEndCard(ctx, card.label, card.poster, images, PAD + offsetX, top + idx * (cardH + gap), W - PAD * 2, cardH, card.align)
    })
  }
}

function drawSummary(ctx: CanvasRenderingContext2D, story: SummaryStory, images: Images, enter: number, withHat: boolean) {
  const rise = (1 - enter) * 24

  // Header
  drawLogoMark(ctx, PAD, 82 + rise, 52, withHat)
  ctx.fillStyle = C.pantalla
  ctx.font = `600 42px ${SERIF}`
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillText(story.eyebrow, PAD + 66, 122 + rise)

  // 3 KPI tiles
  const kpiGap = 16
  const kpiW = (W - PAD * 2 - kpiGap * 2) / 3
  const kpiY = 170 + rise
  drawKpiTile(ctx, PAD, kpiY, kpiW, 148, String(story.movies), 'películas', `${story.homeMovies} casa · ${story.cinemaMovies} cine`, C.accent)
  drawKpiTile(ctx, PAD + kpiW + kpiGap, kpiY, kpiW, 148, `${story.hours} h`, 'de cine', '', C.pantalla)
  drawKpiTile(
    ctx,
    PAD + (kpiW + kpiGap) * 2,
    kpiY,
    kpiW,
    148,
    story.busiestMonth ? story.busiestMonth.name.slice(0, 3) : '—',
    'mes top',
    story.busiestMonth ? `${story.busiestMonth.views} vistas` : '',
    C.pantalla,
  )

  let curY = kpiY + 180

  // Top 4 strip
  if (story.top4.length > 0) {
    ctx.fillStyle = C.muted
    ctx.font = `500 22px ${SANS}`
    ctx.textBaseline = 'top'
    ctx.textAlign = 'left'
    ctx.fillText(`TOP ${story.top4.length} PELÍCULAS`, PAD, curY)
    curY += 34
    const pGap = 16
    const pW = (W - PAD * 2 - pGap * 3) / 4
    const pH = Math.round(pW * 1.5)
    story.top4.forEach((item, idx) => {
      const px = PAD + idx * (pW + pGap)
      drawPosterCover(ctx, images, item, px, curY, pW, pH, 14)
      ctx.fillStyle = 'rgba(23,19,15,0.86)'
      roundRect(ctx, px + 8, curY + 8, 36, 28, 10)
      ctx.fillStyle = C.accent
      ctx.font = `600 18px ${SERIF}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(idx + 1), px + 26, curY + 23)
    })
    ctx.textAlign = 'left'
    curY += pH + 34
  }

  // Favorites row
  if (story.favoriteGenre || story.favoriteDirector) {
    const fGap = 18
    const fW = (W - PAD * 2 - fGap) / 2
    if (story.favoriteGenre) {
      drawPanel(ctx, PAD, curY, fW, 142)
      ctx.fillStyle = C.muted
      ctx.font = `500 19px ${SANS}`
      ctx.textBaseline = 'top'
      ctx.fillText('GÉNERO FAVORITO', PAD + 22, curY + 22)
      ctx.fillStyle = C.accent
      ctx.font = `600 32px ${SERIF}`
      ctx.fillText(fit(ctx, story.favoriteGenre.name, fW - 44), PAD + 22, curY + 54)
      ctx.fillStyle = C.muted
      ctx.font = `400 20px ${SANS}`
      ctx.fillText(
        story.favoriteGenre.avgRating != null
          ? `★ ${formatRating(story.favoriteGenre.avgRating)} · ${story.favoriteGenre.movies} vistas`
          : `${story.favoriteGenre.movies} vistas`,
        PAD + 22,
        curY + 98,
      )
    }
    if (story.favoriteDirector) {
      const dx = PAD + fW + fGap
      drawPanel(ctx, dx, curY, fW, 142)
      ctx.fillStyle = C.muted
      ctx.font = `500 19px ${SANS}`
      ctx.textBaseline = 'top'
      ctx.fillText('DIRECTOR FAVORITO', dx + 22, curY + 22)
      ctx.fillStyle = C.pantalla
      ctx.font = `600 30px ${SERIF}`
      ctx.fillText(fit(ctx, story.favoriteDirector.name, fW - 44), dx + 22, curY + 54)
      ctx.fillStyle = C.accent
      ctx.font = `400 20px ${SANS}`
      ctx.fillText(
        story.favoriteDirector.avgRating != null
          ? `★ ${formatRating(story.favoriteDirector.avgRating)} · ${story.favoriteDirector.movies} vistas`
          : `${story.favoriteDirector.movies} vistas`,
        dx + 22,
        curY + 98,
      )
    }
    curY += 172
  }

  // Equivalence highlight
  if (story.equivalence) {
    drawPanel(ctx, PAD, curY, W - PAD * 2, 132)
    ctx.fillStyle = C.accent
    ctx.font = `600 18px ${SANS}`
    ctx.textBaseline = 'top'
    ctx.fillText('EN TIEMPO DE CINE', PAD + 24, curY + 20)
    ctx.fillStyle = C.pantalla
    ctx.font = `400 26px ${SANS}`
    wrap(ctx, story.equivalence, PAD + 24, curY + 52, W - PAD * 2 - 48, 34)
    curY += 160
  }

  // First -> Last line
  if (story.first) {
    ctx.fillStyle = C.muted
    ctx.font = `400 24px ${SANS}`
    ctx.textBaseline = 'top'
    const endsText = story.last ? `De «${story.first.title}» a «${story.last.title}»` : `Empezó con «${story.first.title}»`
    ctx.fillText(fit(ctx, endsText, W - PAD * 2), PAD, curY)
  }
}

function drawEndCard(
  ctx: CanvasRenderingContext2D,
  label: string,
  poster: StoryPoster & { date: string },
  images: Images,
  x: number,
  y: number,
  w: number,
  h: number,
  align: 'left' | 'right',
) {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 26)
  ctx.clip()

  const image = poster.poster ? images.get(poster.poster) : null
  if (image) {
    ctx.save()
    ctx.globalAlpha *= 0.28
    const scale = Math.max(w / image.width, h / image.height) * 1.08
    const iw = image.width * scale
    const ih = image.height * scale
    ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
    ctx.restore()
  } else {
    ctx.fillStyle = C.butaca
    ctx.fillRect(x, y, w, h)
  }

  const overlay = ctx.createLinearGradient(x, y, x + w, y)
  overlay.addColorStop(0, 'rgba(23,19,15,0.88)')
  overlay.addColorStop(0.5, 'rgba(23,19,15,0.72)')
  overlay.addColorStop(1, 'rgba(23,19,15,0.88)')
  ctx.fillStyle = overlay
  ctx.fillRect(x, y, w, h)

  // Border
  ctx.strokeStyle = C.border
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 26)
  ctx.stroke()

  const pad = 28
  const thumbH = h - pad * 2
  const thumbW = Math.round((thumbH * 2) / 3)
  const thumbX = align === 'left' ? x + pad : x + w - pad - thumbW
  drawPosterCover(ctx, images, poster, thumbX, y + pad, thumbW, thumbH, 16)

  const textW = w - thumbW - pad * 3
  const textX = align === 'left' ? thumbX + thumbW + pad : x + pad

  // Badge pill
  const pillW = 128
  const pillX = align === 'left' ? textX : textX + textW - pillW
  ctx.fillStyle = 'rgba(228,192,122,0.22)'
  roundRect(ctx, pillX, y + pad + 20, pillW, 38, 19)
  ctx.fillStyle = C.accent
  ctx.font = `600 20px ${SANS}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, pillX + pillW / 2, y + pad + 40)

  ctx.textAlign = align
  const anchorX = align === 'left' ? textX : textX + textW
  ctx.fillStyle = C.pantalla
  ctx.font = `600 40px ${SERIF}`
  ctx.textBaseline = 'top'
  wrapAligned(ctx, poster.title, anchorX, y + pad + 82, textW, 48, 3)

  ctx.fillStyle = C.muted
  ctx.font = `400 26px ${SANS}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(poster.date, anchorX, y + h - pad - 18)

  ctx.restore()
}

function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.fillStyle = 'rgba(36,29,24,0.85)'
  roundRect(ctx, x, y, w, h, 24)
  ctx.strokeStyle = C.border
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 24)
  ctx.stroke()
  ctx.restore()
}

function drawStatBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, value: string) {
  drawPanel(ctx, x, y, w, h)
  ctx.fillStyle = C.muted
  ctx.font = `500 22px ${SANS}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(label, x + 28, y + 26)
  ctx.fillStyle = C.pantalla
  ctx.font = `600 72px ${SERIF}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(value, x + 28, y + h - 28)
}

function drawKpiTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  big: string,
  label: string,
  sub: string,
  color: string,
) {
  drawPanel(ctx, x, y, w, h)
  ctx.textAlign = 'center'
  ctx.fillStyle = color
  ctx.font = `600 46px ${SERIF}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(big, x + w / 2, y + 66)
  ctx.fillStyle = C.muted
  ctx.font = `400 20px ${SANS}`
  ctx.textBaseline = 'top'
  ctx.fillText(label, x + w / 2, y + 78)
  if (sub) {
    ctx.fillStyle = C.muted
    ctx.font = `400 17px ${SANS}`
    ctx.fillText(fit(ctx, sub, w - 16), x + w / 2, y + 108)
  }
  ctx.textAlign = 'left'
}

function drawPosterCover(
  ctx: CanvasRenderingContext2D,
  images: Images,
  poster: StoryPoster,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const image = poster.poster ? images.get(poster.poster) : null
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.clip()
  if (image) {
    const scale = Math.max(w / image.width, h / image.height)
    const iw = image.width * scale
    const ih = image.height * scale
    ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
  } else {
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

function wrapAligned(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  y: number,
  width: number,
  line: number,
  maxLines: number,
) {
  const lines: string[] = []
  let row = ''
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word
    if (ctx.measureText(next).width > width && row) {
      lines.push(row)
      row = word
      if (lines.length === maxLines - 1) break
    } else row = next
  }
  if (row) lines.push(row)
  lines.slice(0, maxLines).forEach((textLine, idx) => {
    const shown = idx === maxLines - 1 ? fit(ctx, textLine, width) : textLine
    ctx.fillText(shown, anchorX, y + idx * line)
  })
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let cut = text
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}
