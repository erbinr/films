// Dibuja los íconos alternativos de la app a partir del principal: ocho colores de cámara, cada uno normal, con gorro
// de Santa y con fuegos artificiales detrás. También los favicons de temporada
// de la web y los fuegos que van detrás del logo.
// Uso (con Playwright y Chromium instalados): node ios/tools/iconos.cjs
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../..')
const assets = path.join(root, 'ios/Films/Assets.xcassets')
const SIDE = 1024
const BACKGROUND = '#242424'
// Los mismos colores que Accent en Theme.swift. La crema es la del ícono principal.
const COLORS = {
  cream: '#fcf5e5',
  gold: '#e4c07a',
  amber: '#e3944a',
  coral: '#e07a5f',
  rose: '#d9899d',
  sage: '#8fbf9f',
  sky: '#7eb6d6',
  violet: '#b7a0e0',
}

// Rollos de la cámara en el ícono, para colocar el gorro del logo y que los fuegos no asomen por los agujeros.
const REELS = { left: 416, right: 603, y: 352, radius: 84 }
const scale = 85 / 15.5
const hat = `<g transform="translate(${REELS.left - 34 * scale} ${REELS.y - 26 * scale}) scale(${scale}) rotate(-18 34 14)">
  <path d="M18 14 C24 -4 44 -10 56 -2 L50 6 C44 0 34 2 30 14Z" fill="#c4473c"/>
  <circle cx="57" cy="-2" r="5" fill="#f4efe6"/>
  <rect x="14" y="10" width="38" height="9" rx="4.5" fill="#f4efe6"/></g>`

// Fuegos como en una foto de larga exposición: cada chispa deja su arco entero, casi blanco al nacer, de su color
// después y con la punta encendida, y cae un poco al final. Uno manda y los demás acompañan.
const BURSTS = [
  { x: 300, y: 262, reach: 300, sparks: 92, color: [255, 176, 72], heart: [255, 92, 70], fall: 62 },
  { x: 770, y: 236, reach: 218, sparks: 70, color: [92, 164, 255], heart: [240, 240, 255], fall: 34 },
  { x: 838, y: 640, reach: 150, sparks: 52, color: [255, 84, 104], heart: [255, 206, 120], fall: 22 },
  { x: 176, y: 690, reach: 122, sparks: 46, color: [104, 214, 138], heart: [255, 226, 150], fall: 18 },
]

const LOOKS = { '': {}, '-gorro': { over: hat }, '-fuegos': { bursts: BURSTS } }
const image = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`
const svg = (content) =>
  content && `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}">${content}</svg>`)}`

// Se ejecuta en la página: separa la cámara del fondo por luminosidad, la tiñe y monta las capas.
async function paint({ base, color, background, over, bursts, reels, side, size, type = 'image/png' }) {
  const load = async (source) => {
    const picture = new Image()
    picture.src = source
    await picture.decode()
    return picture
  }
  const canvas = () => Object.assign(document.createElement('canvas'), { width: side, height: side })
  const sky = canvas()
  if (bursts) explode(sky.getContext('2d'), bursts)
  if (!color) return shrink(sky, size)
  const camera = canvas()
  const ink = camera.getContext('2d', { willReadFrequently: true })
  ink.drawImage(await load(base), 0, 0)
  const pixels = ink.getImageData(0, 0, side, side)
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  for (let at = 0; at < pixels.data.length; at += 4) {
    const cover = Math.min(1, Math.max(0, (pixels.data[at] - 46) / (244 - 46)))
    pixels.data.set([red, green, blue, cover * 255], at)
  }
  ink.putImageData(pixels, 0, 0)
  const result = canvas()
  const context = result.getContext('2d')
  context.fillStyle = background
  context.fillRect(0, 0, side, side)
  context.drawImage(sky, 0, 0)
  if (bursts) {
    // Sombra suave detrás de la cámara, para que se lea también en pequeño.
    const shade = context.createRadialGradient(515, 500, 90, 515, 500, 340)
    shade.addColorStop(0, `${background}e6`)
    shade.addColorStop(1, `${background}00`)
    context.fillStyle = shade
    context.fillRect(0, 0, side, side)
    // Por los agujeros de los rollos y por los ojos se ve el fondo, no los fuegos.
    context.fillStyle = background
    context.fillRect(350, 440, 320, 200)
    for (const x of [reels.left, reels.right]) {
      context.beginPath()
      context.arc(x, reels.y, reels.radius, 0, Math.PI * 2)
      context.fill()
    }
  }
  context.drawImage(camera, 0, 0)
  if (over) context.drawImage(await load(over), 0, 0)
  return shrink(result, size)

  function shrink(source, width = side) {
    const small = Object.assign(document.createElement('canvas'), { width, height: width })
    const reduced = small.getContext('2d')
    reduced.imageSmoothingQuality = 'high'
    reduced.drawImage(source, 0, 0, width, width)
    return small.toDataURL(type, 0.82)
  }

  function explode(sketch, list) {
    // Azar con semilla: el ícono sale igual cada vez que se dibuja.
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const between = (min, max) => min + random() * (max - min)
    const tint = (rgb, white, alpha) => `rgb(${rgb.map((value) => Math.round(value + (255 - value) * white)).join(' ')} / ${alpha})`
    sketch.globalCompositeOperation = 'lighter'
    sketch.lineCap = 'butt'
    for (const item of list) {
      const halo = sketch.createRadialGradient(item.x, item.y, 0, item.x, item.y, item.reach * 1.1)
      halo.addColorStop(0, tint(item.color, 0.3, 0.42))
      halo.addColorStop(0.35, tint(item.color, 0, 0.14))
      halo.addColorStop(1, tint(item.color, 0, 0))
      sketch.fillStyle = halo
      sketch.fillRect(0, 0, side, side)
      const total = item.sparks + Math.round(item.sparks * 0.4)
      for (let index = 0; index < total; index++) {
        const heart = index >= item.sparks
        // Direcciones repartidas por una esfera, vistas de frente.
        const height = 1 - (2 * (index % item.sparks) + 1) / (heart ? total - item.sparks : item.sparks)
        const flat = Math.sqrt(Math.max(0, 1 - Math.min(1, height * height)))
        const angle = index * 2.399963 + between(-0.15, 0.15)
        const reach = item.reach * (heart ? 0.42 : 1) * between(0.86, 1.05)
        const rgb = heart ? item.heart : item.color
        const at = (t) => {
          const share = (1 - Math.exp(-2.6 * t)) / (1 - Math.exp(-2.6))
          return [item.x + Math.cos(angle) * flat * reach * share, item.y + height * reach * share + item.fall * (heart ? 0.4 : 1) * t ** 2.2]
        }
        const steps = 30
        const strength = between(0.65, 1)
        for (let step = 1; step <= steps; step++) {
          const t = step / steps
          const [x1, y1] = at((step - 1) / steps)
          const [x2, y2] = at(t)
          const width = item.reach * (0.009 + 0.017 * t ** 1.5)
          for (const [wide, alpha] of [[3.4, 0.1], [1, 0.8]]) {
            sketch.strokeStyle = tint(rgb, wide > 1 ? 0 : Math.max(0, 0.6 - t * 1.3) + (t > 0.86 ? 0.45 : 0), alpha * strength * (0.12 + 0.88 * t ** 1.3))
            sketch.lineWidth = width * wide
            sketch.beginPath()
            sketch.moveTo(x1, y1)
            sketch.lineTo(x2, y2)
            sketch.stroke()
          }
        }
        // Alguna brasa suelta más allá de la punta.
        if (random() < 0.4) {
          const [x, y] = at(between(1.05, 1.3))
          sketch.fillStyle = tint(rgb, 0.4, 0.8 * strength)
          sketch.beginPath()
          sketch.arc(x, y, item.reach * between(0.006, 0.012), 0, Math.PI * 2)
          sketch.fill()
        }
      }
    }
  }
}

async function main() {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: SIDE, height: SIDE } })
  const base = image(path.join(assets, 'AppIcon.appiconset/icon.png'))
  const draw = async (file, options) => {
    const data = await page.evaluate(paint, { base, background: BACKGROUND, reels: REELS, side: SIDE, ...options })
    if (!options.size) {
      // Los íconos van en RGB: Apple rechaza los que llevan canal de transparencia, y una captura no lo lleva.
      await page.setContent(`<style>body{margin:0}img{display:block}</style><img src="${data}">`)
      await page.screenshot({ path: file })
      return
    }
    fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
  }
  for (const [name, color] of Object.entries(COLORS)) {
    for (const [look, layers] of Object.entries(LOOKS)) {
      if (name === 'cream' && !look) continue // Es el ícono principal.
      const folder = path.join(assets, `Icono-${name}${look}.appiconset`)
      fs.mkdirSync(folder, { recursive: true })
      await draw(path.join(folder, 'icon.png'), { color, over: svg(layers.over), bursts: layers.bursts })
      const contents = { images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }
      fs.writeFileSync(path.join(folder, 'Contents.json'), `${JSON.stringify(contents, null, 2)}\n`)
    }
  }
  for (const look of ['-gorro', '-fuegos']) {
    const layers = LOOKS[look]
    for (const size of [16, 32]) {
      await draw(path.join(root, `public/icons/favicon-${size}${look}.png`), { color: COLORS.cream, size, over: svg(layers.over), bursts: layers.bursts })
    }
  }
  // El cielo solo, sin fondo: va detrás del logo dentro de la app y de la web.
  await draw(path.join(assets, 'Fuegos.imageset/fuegos.png'), { bursts: BURSTS, size: 512 })
  await draw(path.join(root, 'public/icons/fuegos.webp'), { bursts: BURSTS, size: 384, type: 'image/webp' })
  await browser.close()
}

main()
