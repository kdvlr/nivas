import type { SkyPhase } from '../sky/skyEngine'

/**
 * Resolved theme CSS custom properties for standalone SVG-to-Canvas rasterization.
 * Matches the .theme-day / .theme-dusk / .theme-night palettes in polarExpressScenes.ts.
 */
export function getThemeCssVars(phase: SkyPhase): string {
  if (phase === 'night') {
    return `:root {
      --pe-sky-1: #020611; --pe-sky-2: #081329; --pe-sky-3: #122647; --pe-sky-4: #1f3961;
      --pe-win-glow: #fde047; --pe-win-op: 0.98; --pe-headlight-op: 0.96; --pe-lantern-op: 0.98;
      --pe-stars-op: 0.95; --pe-aurora-op: 0.88; --pe-moon-op: 0.96; --pe-cloud-op: 0.05;
      --pe-mtn-lit: #365076; --pe-mtn-shade: #0e1c32; --pe-mtn-far: #192b47;
      --pe-snow: #d8e6f6; --pe-snow-mid: #7d9bc0; --pe-snow-shadow: #294163;
    }`
  }
  if (phase === 'dusk' || phase === 'dawn') {
    return `:root {
      --pe-sky-1: #0c142c; --pe-sky-2: #272f5f; --pe-sky-3: #7d476c; --pe-sky-4: #dc9270;
      --pe-win-glow: #fde68a; --pe-win-op: 0.96; --pe-headlight-op: 0.88; --pe-lantern-op: 0.92;
      --pe-stars-op: 0.54; --pe-aurora-op: 0.46; --pe-moon-op: 0.84; --pe-cloud-op: 0.4;
      --pe-mtn-lit: #7c7498; --pe-mtn-shade: #232d4c; --pe-mtn-far: #353f64;
      --pe-snow: #e7eef8; --pe-snow-mid: #9db3cd; --pe-snow-shadow: #445b7c;
    }`
  }
  return `:root {
    --pe-sky-1: #1c3f6e; --pe-sky-2: #487bb0; --pe-sky-3: #95c2e6; --pe-sky-4: #e4f1fb;
    --pe-win-glow: #fef3c7; --pe-win-op: 0.78; --pe-headlight-op: 0.30; --pe-lantern-op: 0.45;
    --pe-stars-op: 0; --pe-aurora-op: 0; --pe-moon-op: 0.22; --pe-cloud-op: 0.92;
    --pe-mtn-lit: #9fb8d1; --pe-mtn-shade: #4c6988; --pe-mtn-far: #6d89a8;
    --pe-snow: #f8fbff; --pe-snow-mid: #d4e4f4; --pe-snow-shadow: #92b0ce;
  }`
}

const serializer = typeof XMLSerializer !== 'undefined' ? new XMLSerializer() : null

/**
 * Rasterizes an offscreen SVG element tree ONCE into an HTMLCanvasElement bitmap
 * at the target pixel dimensions, so every animation frame is a single GPU drawImage().
 */
export async function rasterizeSvgToCanvas(opts: {
  node: SVGElement
  defsHtml: string
  themeCss: string
  viewBox: [number, number, number, number]
  pixelWidth: number
  pixelHeight: number
}): Promise<HTMLCanvasElement> {
  const [vx, vy, vw, vh] = opts.viewBox
  const inner = serializer ? serializer.serializeToString(opts.node) : opts.node.outerHTML
  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${opts.pixelWidth}" height="${opts.pixelHeight}"><style>${opts.themeCss}</style>${opts.defsHtml}${inner}</svg>`
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('SVG rasterize failed'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = opts.pixelWidth
    canvas.height = opts.pixelHeight
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(img, 0, 0, opts.pixelWidth, opts.pixelHeight)
    }
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface CanvasSparkle {
  x: number
  y: number
  r: number
  fill: string
  dur: number
  del: number
  /** Optional scroll group tag so sparkles glide with parallax scenery. */
  layer?: 'static' | 'forest' | 'trestle' | 'peaks' | 'farIce' | 'nearIce'
  /** Optional wrap width in world units for scrolling layers. */
  wrap?: number
}

/** Draws a crisp 4-point Eiffel-Tower strobe sparkle directly on 2D canvas. */
export function drawCanvasSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  tSec: number,
  dur: number,
  del: number,
) {
  const phase = (((tSec + del) % dur) + dur) % dur / dur
  // Crisp Eiffel-Tower glint envelope: dim baseline, bright strobe peak at 0.78..0.92
  let alpha = 0.08
  let scale = 0.45
  if (phase > 0.68 && phase < 0.98) {
    const u = (phase - 0.68) / 0.3
    const bell = Math.sin(u * Math.PI)
    alpha = 0.08 + bell * 0.92
    scale = 0.45 + bell * 0.8
  }
  const rad = r * scale
  const ir = rad * 0.22
  const prevAlpha = ctx.globalAlpha
  ctx.globalAlpha = prevAlpha * alpha
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.moveTo(x, y - rad)
  ctx.lineTo(x + ir, y - ir)
  ctx.lineTo(x + rad, y)
  ctx.lineTo(x + ir, y + ir)
  ctx.lineTo(x, y + rad)
  ctx.lineTo(x - ir, y + ir)
  ctx.lineTo(x - rad, y)
  ctx.lineTo(x - ir, y - ir)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = prevAlpha
}

const SMALL_WHEELS: Array<[number, number, number]> = (() => {
  const list: Array<[number, number, number]> = []
  const addBogie = (carX: number, bogieX: number) => {
    for (const wx of [-22, 0, 22]) list.push([carX + bogieX + wx, -12, 11])
  }
  for (const carX of [-1330, -1052, -774]) {
    addBogie(carX, 52)
    addBogie(carX, 210)
  }
  addBogie(-496, 44)
  addBogie(-496, 162)
  addBogie(-274, 42)
  addBogie(-274, 126)
  // Locomotive trailing & pilot wheels (loco origin x = -98)
  list.push([-98 + 18, -13, 12], [-98 + 46, -13, 12], [-98 + 274, -11, 10.5])
  return list
})()

let cachedDriverSprite: HTMLCanvasElement | null = null
let cachedWhitePuffSprite: HTMLCanvasElement | null = null
let cachedGoldPuffSprite: HTMLCanvasElement | null = null

/** Pre-renders the 69" red-rimmed Berkshire driving wheel once for fast rotate+drawImage blits. */
function getDriverWheelSprite(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  if (cachedDriverSprite) return cachedDriverSprite
  const S = 52
  const C = S / 2
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const g = c.getContext('2d')
  if (!g) return null

  g.translate(C, C)
  g.fillStyle = '#7f1d1d'
  g.strokeStyle = '#e2e8f0'
  g.lineWidth = 3
  g.beginPath()
  g.arc(0, 0, 22, 0, Math.PI * 2)
  g.fill()
  g.stroke()

  g.fillStyle = '#111827'
  g.beginPath()
  g.arc(0, 0, 18, 0, Math.PI * 2)
  g.fill()

  g.fillStyle = '#991b1b'
  g.beginPath()
  g.arc(0, 0, 17, Math.PI * 0.78, Math.PI * 1.22)
  g.closePath()
  g.fill()

  g.strokeStyle = '#cbd5e1'
  g.lineWidth = 1.7
  g.beginPath()
  for (let s = 0; s < 6; s++) {
    const a = (s * Math.PI) / 6
    const ca = Math.cos(a) * 18
    const sa = Math.sin(a) * 18
    g.moveTo(-ca, -sa)
    g.lineTo(ca, sa)
  }
  g.stroke()

  g.fillStyle = '#eab308'
  g.beginPath()
  g.arc(0, 0, 5.5, 0, Math.PI * 2)
  g.fill()

  cachedDriverSprite = c
  return c
}

/** Pre-renders a 5-lobe shaded steam cloud sprite so particle loops issue 1 drawImage instead of 5 arcs + 2 saves. */
export function getSteamPuffSprite(gold: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const existing = gold ? cachedGoldPuffSprite : cachedWhitePuffSprite
  if (existing) return existing
  const S = 56
  const C = S / 2
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const g = c.getContext('2d')
  if (!g) return null

  g.translate(C, C)
  g.fillStyle = gold ? '#f59e0b' : '#94a3b8'
  g.beginPath()
  g.arc(-5, 3, 12, 0, Math.PI * 2)
  g.arc(7, 2, 11, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = gold ? '#fef08a' : '#f1f5f9'
  g.beginPath()
  g.arc(-6, -3, 11, 0, Math.PI * 2)
  g.arc(5, -4, 12, 0, Math.PI * 2)
  g.arc(0, -8, 9, 0, Math.PI * 2)
  g.fill()

  if (gold) cachedGoldPuffSprite = c
  else cachedWhitePuffSprite = c
  return c
}

/**
 * Draws all 33 spinning coach/tender/truck wheels (batched into 4 paths instead of 99 flushes!)
 * plus the 4x red-rimmed 69" Berkshire driving wheels and Walschaerts valve-gear rods.
 */
export function drawBerkshireValveGear(
  ctx: CanvasRenderingContext2D,
  distPx: number,
  includeSmallWheels = true,
) {
  // 1. Batch all 33 spinning small wheels into 4 single-flush paths (25x fewer GPU draw calls)
  if (includeSmallWheels) {
    ctx.fillStyle = '#111827'
    ctx.beginPath()
    for (const [wx, wy, r] of SMALL_WHEELS) {
      ctx.moveTo(wx + r, wy)
      ctx.arc(wx, wy, r, 0, Math.PI * 2)
    }
    ctx.fill()

    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 2.2
    ctx.stroke()

    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (const [wx, wy, r] of SMALL_WHEELS) {
      const rad = distPx / r
      const c = Math.cos(rad) * (r - 2)
      const s = Math.sin(rad) * (r - 2)
      ctx.moveTo(wx - c, wy - s)
      ctx.lineTo(wx + c, wy + s)
      ctx.moveTo(wx + s, wy - c)
      ctx.lineTo(wx - s, wy + c)
    }
    ctx.stroke()

    ctx.fillStyle = '#eab308'
    ctx.beginPath()
    for (const [wx, wy] of SMALL_WHEELS) {
      ctx.moveTo(wx + 3.2, wy)
      ctx.arc(wx, wy, 3.2, 0, Math.PI * 2)
    }
    ctx.fill()
  }

  const driveRad = distPx / 22
  const driverXs = [84, 130, 176, 222]
  const cy = -22

  ctx.save()
  ctx.translate(-98, 0)

  // 2. Blit pre-baked 69" Berkshire driving wheels
  const driverSprite = getDriverWheelSprite()
  for (const wx of driverXs) {
    if (driverSprite) {
      ctx.save()
      ctx.translate(wx, cy)
      ctx.rotate(driveRad)
      ctx.drawImage(driverSprite, -26, -26, 52, 52)
      ctx.restore()
    }
  }

  // Walschaerts side rod + main rod + crosshead + piston rod + valve rod
  const rx = Math.cos(driveRad) * 9.5
  const ry = Math.sin(driveRad) * 9.5
  const crossX = 204 + rx * 0.92
  const valveX = 196 + Math.cos(driveRad + Math.PI / 2) * 5.2

  // Valve rod & piston rod
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(valveX, -38)
  ctx.lineTo(236, -38)
  ctx.stroke()

  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 3.4
  ctx.beginPath()
  ctx.moveTo(crossX, -25)
  ctx.lineTo(234, -25)
  ctx.stroke()

  // Crosshead block
  ctx.fillStyle = '#cbd5e1'
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 1.1
  ctx.fillRect(crossX - 6, -30, 12, 10)
  ctx.strokeRect(crossX - 6, -30, 12, 10)

  // Main rod from 3rd driver crankpin to crosshead
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 4.8
  ctx.beginPath()
  ctx.moveTo(176 + rx, cy + ry)
  ctx.lineTo(crossX, -25)
  ctx.stroke()

  // Coupling side rod linking all 4 crankpins
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(84 + rx, cy + ry)
  ctx.lineTo(222 + rx, cy + ry)
  ctx.stroke()

  // Brass crankpins
  ctx.fillStyle = '#eab308'
  for (const wx of driverXs) {
    ctx.beginPath()
    ctx.arc(wx + rx, cy + ry, 3.2, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

export interface CanvasPassenger {
  coatColor: string
  scarfColor: string
  hatColor: string
  scale: number
  hasGift: boolean
  isChild: boolean
  door: number
  offset: number
  dy: number
  delay: number
}

/** Draws a winter passenger walking or standing in screen coordinates. */
export function drawCanvasPassenger(
  ctx: CanvasRenderingContext2D,
  p: CanvasPassenger,
  x: number,
  y: number,
  facing: 1 | -1,
  alpha: number,
  phase: number,
  isWalking: boolean,
) {
  if (alpha <= 0.01) return
  const sc = p.scale * (p.isChild ? 0.78 : 1)
  const swing = isWalking ? Math.sin(phase) * 5.2 : 0

  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x, y)
  ctx.scale(facing * sc, sc)

  // Contact shadow
  ctx.fillStyle = 'rgba(2,6,17,0.38)'
  ctx.beginPath()
  ctx.ellipse(0, 1, 10, 3, 0, 0, Math.PI * 2)
  ctx.fill()

  // Legs
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 3.8
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-2, -13)
  ctx.lineTo(-2 + swing, 0)
  ctx.moveTo(2, -13)
  ctx.lineTo(2 - swing, 0)
  ctx.stroke()

  // Coat
  ctx.fillStyle = p.coatColor
  ctx.beginPath()
  ctx.moveTo(-8, -11)
  ctx.lineTo(-6, -32)
  ctx.lineTo(6, -32)
  ctx.lineTo(9, -11)
  ctx.closePath()
  ctx.fill()

  // Scarf
  ctx.fillStyle = p.scarfColor
  ctx.fillRect(-6.5, -34, 13, 4.5)
  ctx.fillRect(3, -31, 3.5, 9)

  // Head
  ctx.fillStyle = '#fde68a'
  ctx.beginPath()
  ctx.arc(0, -39, 5.6, 0, Math.PI * 2)
  ctx.fill()

  // Winter hat + pompom
  ctx.fillStyle = p.hatColor
  ctx.beginPath()
  ctx.arc(0, -41.5, 5.8, Math.PI, 0)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.arc(0, -47.5, 2.2, 0, Math.PI * 2)
  ctx.fill()

  // Optional wrapped gift box
  if (p.hasGift) {
    ctx.save()
    ctx.translate(4, -22)
    ctx.rotate((swing * 2.2 * Math.PI) / 180)
    ctx.fillStyle = '#dc2626'
    ctx.fillRect(2, -5, 10, 9)
    ctx.fillStyle = '#fde047'
    ctx.fillRect(6, -5, 2, 9)
    ctx.fillRect(2, -1.5, 10, 2)
    ctx.restore()
  }

  ctx.restore()
}
