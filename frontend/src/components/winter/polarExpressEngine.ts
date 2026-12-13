import type { SkyPhase } from '../sky/skyEngine'
import {
  POLAR_SCENES,
  POLAR_SHARED_DEFS,
  buildAlpineRange,
  buildSnowSpruce,
  elSVG,
  f1,
  mulberry,
} from './polarExpressScenes'
import {
  CONSIST_FRONT_X,
  CONSIST_REAR_X,
  buildBerkshireConsist,
  buildTrack,
} from './polarExpressTrain'
import {
  drawBerkshireValveGear,
  drawCanvasPassenger,
  drawCanvasSparkle,
  getSteamPuffSprite,
  getThemeCssVars,
  rasterizeSvgToCanvas,
  type CanvasPassenger,
  type CanvasSparkle,
} from './polarExpressBake'

export interface PolarExpressDynamicState {
  phase: SkyPhase
  ornamentCount: number
  choresAllDone: boolean
  isEve: boolean
  isXmasDay: boolean
}

export interface PolarExpressEngineOptions {
  initialScene?: number
  initialPaused?: boolean
  state: PolarExpressDynamicState
  onSceneChange?: (idx: number) => void
  onSceneComplete?: (idx: number) => void
}

export interface PolarExpressController {
  goToScene: (idx: number) => void
  advanceScene: () => void
  updateState: (state: PolarExpressDynamicState) => void
  setPaused: (paused: boolean) => void
  destroy: () => void
}

const REL_TREE_ORNAMENTS: Array<[number, number, string, number]> = [
  [0, -258, '#ef4444', 6.5],
  [-24, -222, '#facc15', 6],
  [24, -216, '#38bdf8', 6],
  [-2, -196, '#fb7185', 6.5],
  [-42, -178, '#fde047', 6.5],
  [40, -174, '#22c55e', 6],
  [-15, -156, '#f8fafc', 6],
  [18, -152, '#ef4444', 6.5],
  [-62, -134, '#38bdf8', 6.5],
  [62, -130, '#facc15', 6.5],
  [-32, -118, '#fb7185', 6.5],
  [4, -114, '#fde047', 7],
  [38, -110, '#ef4444', 6.5],
  [-78, -88, '#facc15', 7],
  [-45, -82, '#22c55e', 6.5],
  [-12, -76, '#38bdf8', 7],
  [24, -76, '#f43f5e', 7],
  [58, -82, '#f8fafc', 6.5],
  [82, -88, '#ef4444', 6.5],
  [-92, -46, '#fb7185', 7],
  [-54, -38, '#fde047', 7.5],
  [-14, -34, '#ef4444', 7],
  [28, -34, '#38bdf8', 7],
  [72, -42, '#facc15', 7.5],
]

const easeOutCubic = (u: number) => 1 - Math.pow(1 - u, 3)
const easeInCubic = (u: number) => u * u * u

const TRAIN_VB: [number, number, number, number] = [-1360, -195, 2200, 220]
const GLOW_VB: [number, number, number, number] = [-1400, -240, 2320, 320]

/**
 * Warm additive bloom for the consist: interior window glow halos, a soft ambient
 * lamplight envelope, golden light pools cast onto the snow beside the rails, and a
 * bright anamorphic headlamp flare. Baked once; composited with 'lighter' each frame.
 */
function buildTrainGlowSvg(): SVGGElement {
  const root = elSVG('g')
  const coachXs = [-1330, -1052, -774]
  const winXs = [32, 74, 116, 158, 200]
  const ambient = elSVG('g', { filter: 'url(#peBloomWide)' })
  const bloom = elSVG('g', { filter: 'url(#peBloom)' })
  const pools = elSVG('g', { filter: 'url(#peBloom)' })
  for (const bx of coachXs) {
    ambient.appendChild(elSVG('rect', { x: bx + 20, y: -84, width: 220, height: 44, rx: 18, fill: '#f59e0b', opacity: 0.32 }))
    for (const wx of winXs) {
      bloom.appendChild(elSVG('rect', { x: bx + wx - 2, y: -77, width: 36, height: 29, rx: 6, fill: '#ffc061', opacity: 0.85 }))
      pools.appendChild(elSVG('ellipse', { cx: bx + wx + 16, cy: 20, rx: 30, ry: 7, fill: '#fbbf24', opacity: 0.42 }))
    }
  }
  // Advent parcel car window + cab window + open firebox glow
  bloom.appendChild(elSVG('rect', { x: -438, y: -80, width: 92, height: 52, rx: 8, fill: '#ffc061', opacity: 0.6 }))
  pools.appendChild(elSVG('ellipse', { cx: -392, cy: 20, rx: 60, ry: 8, fill: '#fbbf24', opacity: 0.32 }))
  bloom.appendChild(elSVG('rect', { x: -84, y: -108, width: 42, height: 36, rx: 8, fill: '#ffb347', opacity: 0.75 }))
  bloom.appendChild(elSVG('ellipse', { cx: -50, cy: -18, rx: 34, ry: 12, fill: '#f97316', opacity: 0.85 }))
  pools.appendChild(elSVG('ellipse', { cx: -50, cy: 18, rx: 44, ry: 8, fill: '#fb923c', opacity: 0.5 }))
  // Headlamp: hot core, round halo, horizontal anamorphic streak, and a pool of light on the rails ahead
  const lamp = elSVG('g', { transform: 'translate(181, -84)' })
  lamp.appendChild(elSVG('circle', { r: 46, fill: 'url(#peFrontHeadlight)', opacity: 0.85 }))
  lamp.appendChild(elSVG('ellipse', { rx: 170, ry: 2.6, fill: '#fef9c3', opacity: 0.55 }))
  lamp.appendChild(elSVG('ellipse', { rx: 70, ry: 1.4, fill: '#ffffff', opacity: 0.8 }))
  lamp.appendChild(elSVG('circle', { r: 9, fill: '#ffffff' }))
  ambient.appendChild(elSVG('ellipse', { cx: 470, cy: 14, rx: 300, ry: 20, fill: '#fef3c7', opacity: 0.42 }))
  root.append(ambient, pools, bloom, lamp)
  return root
}

const GLOW_STRENGTH: Record<string, number> = { night: 0.9, dusk: 0.7, dawn: 0.6, day: 0.22 }

interface SnowFlake {
  x: number
  y: number
  r: number
  vy: number
  sway: number
  ph: number
  a: number
}

function makeFlakes(n: number, rMin: number, rMax: number, vMin: number, vMax: number, aMin: number, aMax: number, seed: number): SnowFlake[] {
  const rnd = mulberry(seed)
  return Array.from({ length: n }, () => ({
    x: rnd() * 1920,
    y: rnd() * 1080,
    r: rMin + rnd() * (rMax - rMin),
    vy: vMin + rnd() * (vMax - vMin),
    sway: 8 + rnd() * 26,
    ph: rnd() * Math.PI * 2,
    a: aMin + rnd() * (aMax - aMin),
  }))
}

let flakeSprite: HTMLCanvasElement | null = null
function getFlakeSprite(): HTMLCanvasElement | null {
  if (flakeSprite || typeof document === 'undefined') return flakeSprite
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 32
  const g = c.getContext('2d')
  if (!g) return null
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.35, 'rgba(240,248,255,0.85)')
  grd.addColorStop(0.7, 'rgba(224,242,254,0.25)')
  grd.addColorStop(1, 'rgba(224,242,254,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 32, 32)
  flakeSprite = c
  return c
}

/** Cinematic color grade: soft oval vignette, cool sky deepening at the top, grounded base. */
function buildGradeCanvas(phase: SkyPhase, scale: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = Math.round(1920 * scale)
  c.height = Math.round(1080 * scale)
  const g = c.getContext('2d')
  if (!g) return null
  g.scale(scale, scale)
  const isDay = phase === 'day'
  const edge = isDay ? 'rgba(18,40,72,0.26)' : 'rgba(1,4,12,0.58)'
  const vg = g.createRadialGradient(960, 600, 380, 960, 560, 1180)
  vg.addColorStop(0, 'rgba(0,0,0,0)')
  vg.addColorStop(0.62, isDay ? 'rgba(18,40,72,0.05)' : 'rgba(1,4,12,0.12)')
  vg.addColorStop(1, edge)
  g.fillStyle = vg
  g.fillRect(0, 0, 1920, 1080)
  const top = g.createLinearGradient(0, 0, 0, 260)
  top.addColorStop(0, isDay ? 'rgba(20,50,95,0.18)' : 'rgba(2,5,16,0.42)')
  top.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = top
  g.fillRect(0, 0, 1920, 260)
  const bot = g.createLinearGradient(0, 940, 0, 1080)
  bot.addColorStop(0, 'rgba(0,0,0,0)')
  bot.addColorStop(1, isDay ? 'rgba(20,45,80,0.16)' : 'rgba(2,6,18,0.4)')
  g.fillStyle = bot
  g.fillRect(0, 940, 1920, 140)
  return c
}
const STACK_LOCAL: [number, number] = [144, -137]
const CYLINDER_LOCAL: [number, number] = [152, -14]
const DOOR_LOCAL_X = [-1290, -1012, -734]

function pushSparkle(
  list: CanvasSparkle[],
  x: number,
  y: number,
  idx: number,
  r = 10,
  fill?: string,
  layer: CanvasSparkle['layer'] = 'static',
  wrap?: number,
) {
  list.push({
    x,
    y,
    r: r * 1.15,
    fill: fill ?? (idx % 3 === 0 ? '#fef08a' : '#ffffff'),
    dur: 0.62 + (idx % 5) * 0.1,
    del: (idx * 0.13) % 0.9,
    layer,
    wrap,
  })
}

/** Draws a horizontally tiled bitmap across [0, 1920] with seamless wrap. */
function drawTiledX(
  ctx: CanvasRenderingContext2D,
  bmp: HTMLCanvasElement | null,
  offsetX: number,
  tileW: number,
  y = 0,
  h = 1080,
) {
  if (!bmp) return
  let x = ((offsetX % tileW) + tileW) % tileW
  if (x > 0) x -= tileW
  while (x < 1920) {
    ctx.drawImage(bmp, x, y, tileW, h)
    x += tileW
  }
}

/** Draws crisp scrolling railroad ties along y = 0 in rig-local space. */
function drawScrollingTies(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  offsetPx: number,
  spacing = 34,
) {
  const shift = ((offsetPx % spacing) + spacing) % spacing
  ctx.fillStyle = '#3a2416'
  ctx.beginPath()
  for (let x = x0 - spacing + shift; x <= x1 + spacing; x += spacing) {
    ctx.moveTo(x, -6)
    ctx.lineTo(x + 15, -6)
    ctx.lineTo(x + 19, 6)
    ctx.lineTo(x + 3, 6)
    ctx.closePath()
  }
  ctx.fill()
}

/** Draws rail bars (far rail + near polished rail) in rig-local space. */
function drawRails(ctx: CanvasRenderingContext2D, x0: number, x1: number, ballast = true) {
  const w = x1 - x0
  if (ballast) {
    ctx.fillStyle = '#1a2332'
    ctx.fillRect(x0, -10, w, 28)
    ctx.fillStyle = 'rgba(216,230,246,0.82)'
    ctx.fillRect(x0, -12, w, 4)
    ctx.fillStyle = 'rgba(216,230,246,0.68)'
    ctx.fillRect(x0, 15, w, 5)
  }
  ctx.fillStyle = 'rgba(148,163,184,0.75)'
  ctx.fillRect(x0, -8, w, 2.4)
}

function drawNearRail(ctx: CanvasRenderingContext2D, x0: number, x1: number) {
  const w = x1 - x0
  ctx.fillStyle = '#dbe4ee'
  ctx.fillRect(x0, 0, w, 3)
  ctx.fillStyle = '#334155'
  ctx.fillRect(x0, 3, w, 2)
}

function drawBoarderCanvas(
  ctx: CanvasRenderingContext2D,
  b: CanvasPassenger,
  t: number,
  tSec: number,
  doorX: number,
  railY: number,
  walkDur: number,
) {
  if (t < 0) return
  const startX = doorX + b.offset
  const startY = railY + b.dy
  const bt = t - b.delay
  if (bt < 0) {
    drawCanvasPassenger(ctx, b, startX, startY, -1, Math.min(1, t / 0.6), 0, false)
    return
  }
  if (bt >= walkDur) return
  const p = bt / walkDur
  const px = startX + (doorX - startX) * p
  const stepUp = p > 0.82 ? ((p - 0.82) / 0.18) * 14 : 0
  const py = startY + (railY - 4 - startY) * Math.min(1, p / 0.82) - stepUp
  const bob = -Math.abs(Math.sin(tSec * 7.4)) * 2.2
  const alpha = p > 0.9 ? 1 - (p - 0.9) / 0.1 : 1
  drawCanvasPassenger(ctx, b, px, py + bob, -1, alpha, tSec * 7.4, true)
}

function drawDisembarkerCanvas(
  ctx: CanvasRenderingContext2D,
  b: CanvasPassenger,
  t: number,
  tSec: number,
  doorX: number,
  railY: number,
  targetX: number,
  walkDur: number,
) {
  const bt = t - b.delay
  if (t < 0 || bt < 0) return
  const endY = railY + b.dy
  if (bt >= walkDur) {
    drawCanvasPassenger(ctx, b, targetX, endY, 1, 1, 0, false)
    return
  }
  const p = bt / walkDur
  const stepFrac = Math.min(1, p / 0.16)
  const walkFrac = p <= 0.12 ? 0 : (p - 0.12) / 0.88
  const px = doorX + (targetX - doorX) * walkFrac
  const py = railY - 16 + (endY - (railY - 16)) * stepFrac
  const bob = -Math.abs(Math.sin(tSec * 7.4)) * 2.2
  const fadeIn = Math.min(1, p / 0.08)
  drawCanvasPassenger(ctx, b, px, py + bob, 1, fadeIn, tSec * 7.4, true)
}

function drawCaribouCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  phase: number,
  facingRight: boolean,
  isNight: boolean,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale((facingRight ? 1 : -1) * scale, scale)

  const stride = Math.sin(phase)
  const opp = Math.sin(phase + Math.PI)
  const bob = -Math.abs(stride) * 2.2

  // Ground snow shadow
  ctx.fillStyle = isNight ? 'rgba(8, 17, 34, 0.36)' : 'rgba(30, 58, 95, 0.22)'
  ctx.beginPath()
  ctx.ellipse(0, 4, 30, 6.5, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.translate(0, bob)

  // Back legs
  ctx.strokeStyle = isNight ? '#3d2416' : '#4a2e1d'
  ctx.lineWidth = 4.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-16, -18)
  ctx.lineTo(-19 + opp * 8, -4)
  ctx.lineTo(-17 + opp * 10, 4)
  ctx.moveTo(14, -18)
  ctx.lineTo(12 + stride * 8, -4)
  ctx.lineTo(14 + stride * 10, 4)
  ctx.stroke()

  // Body (rich chestnut caribou coat)
  ctx.fillStyle = isNight ? '#6e452b' : '#7c4d30'
  ctx.beginPath()
  ctx.ellipse(0, -24, 24, 11.5, -0.04, 0, Math.PI * 2)
  ctx.fill()

  // Moonlit / winter snow-cream back highlight
  ctx.strokeStyle = isNight ? 'rgba(219, 234, 254, 0.52)' : 'rgba(255, 255, 255, 0.45)'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.arc(0, -23.5, 22, -Math.PI * 0.85, -Math.PI * 0.16)
  ctx.stroke()

  // Creamy white rump patch + short white tail
  ctx.fillStyle = '#e8eef7'
  ctx.beginPath()
  ctx.ellipse(-21, -24, 6, 7.5, 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(-26, -27, 4.2, 2.6, -0.4, 0, Math.PI * 2)
  ctx.fill()

  // Creamy white winter neck mane
  ctx.fillStyle = isNight ? '#dce6f2' : '#f1f5f9'
  ctx.beginPath()
  ctx.moveTo(11, -31)
  ctx.quadraticCurveTo(22, -39, 27, -45)
  ctx.lineTo(31, -39)
  ctx.quadraticCurveTo(24, -22, 14, -17)
  ctx.closePath()
  ctx.fill()

  // Front legs
  ctx.strokeStyle = isNight ? '#52321e' : '#5e3b24'
  ctx.lineWidth = 4.4
  ctx.beginPath()
  ctx.moveTo(-12, -16)
  ctx.lineTo(-14 + stride * 9, -3)
  ctx.lineTo(-12 + stride * 11, 4.5)
  ctx.moveTo(16, -16)
  ctx.lineTo(15 + opp * 9, -3)
  ctx.lineTo(17 + opp * 11, 4.5)
  ctx.stroke()

  // Head + snout
  ctx.fillStyle = isNight ? '#5c3923' : '#6b4228'
  ctx.beginPath()
  ctx.ellipse(31, -44, 9.5, 5.2, 0.22, 0, Math.PI * 2)
  ctx.fill()
  // Ear
  ctx.beginPath()
  ctx.ellipse(24.5, -48.5, 3.5, 1.9, -0.7, 0, Math.PI * 2)
  ctx.fill()
  // Bright eye glint
  ctx.fillStyle = '#fef3c7'
  ctx.beginPath()
  ctx.arc(32, -45.2, 1.2, 0, Math.PI * 2)
  ctx.fill()

  // Sweeping majestic branching caribou antlers
  ctx.strokeStyle = isNight ? '#e8dec8' : '#d6c3a1'
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  // Main back-sweeping beam
  ctx.moveTo(27, -48)
  ctx.quadraticCurveTo(18, -60, 10, -70)
  ctx.moveTo(21, -56)
  ctx.lineTo(13, -58)
  ctx.moveTo(16, -63)
  ctx.lineTo(22, -71)
  ctx.moveTo(12, -67)
  ctx.lineTo(5, -73)
  // Second antler beam + brow tine
  ctx.moveTo(29, -48)
  ctx.quadraticCurveTo(32, -59, 25, -69)
  ctx.moveTo(30, -54)
  ctx.lineTo(39, -56)
  ctx.moveTo(29, -62)
  ctx.lineTo(35, -69)
  ctx.stroke()

  ctx.restore()
}

interface NorthPoleElf {
  offsetFromFront: number
  dy: number
  tunicColor: string
  hatColor: string
  scale: number
  hasLantern: boolean
  phaseOffset: number
  isGreeter?: boolean
  fixedX?: number
}

let cachedLanternGlow: HTMLCanvasElement | null = null
function getLanternGlowSprite(): HTMLCanvasElement | null {
  if (cachedLanternGlow) return cachedLanternGlow
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 40
  c.height = 40
  const g = c.getContext('2d')
  if (!g) return null
  const grd = g.createRadialGradient(20, 20, 1, 20, 20, 19)
  grd.addColorStop(0, 'rgba(254, 240, 138, 0.95)')
  grd.addColorStop(0.42, 'rgba(251, 191, 36, 0.45)')
  grd.addColorStop(1, 'rgba(251, 191, 36, 0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 40, 40)
  cachedLanternGlow = c
  return c
}

/**
 * Pre-bakes a cinematic, movie-authentic Polar Express North Pole Christmas Tree onto a
 * dedicated offscreen canvas (centered at world x=1655, baseY=1026; local rect x=1260..1920, y=220..1080).
 * Combines 460+ layered organic spruce boughs, internal honey-gold volumetric glow, 18 cascading
 * catenary light garlands (~1,200 incandescent white-gold fairy lights), champagne-gold glass
 * baubles, 4-point optical diffraction cross-flares, plaza light spill, and an anamorphic summit star.
 */
function buildMovieChristmasTreeCanvas(phase: SkyPhase, renderScale: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const W = 660
  const H = 860
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(W * renderScale))
  c.height = Math.max(1, Math.round(H * renderScale))
  const g = c.getContext('2d')
  if (!g) return null
  g.scale(renderScale, renderScale)

  const cx = 395 // world x = 1260 + 395 = 1655
  const baseY = 806 // world y = 220 + 806 = 1026
  const treeH = 635 // summit at local y = 171 (world y = 391)
  const topY = baseY - treeH
  const baseR = 188 // slender, stately Polar Express spire silhouette
  const isDay = phase === 'day'
  const glowBoost = isDay ? 0.55 : phase === 'night' ? 1.0 : 0.85
  const rnd = mulberry(20041110)

  const coneRadiusAt = (v: number) => {
    return 5 + Math.pow(v, 0.92) * baseR * (0.94 + 0.08 * Math.sin(v * Math.PI * 0.5))
  }

  // Helper: draw crisp 4-point optical diffraction cross-star (Polar Express signature look)
  const drawCrossFlare = (x: number, y: number, armLen: number, alpha: number, warmTint = true) => {
    g.save()
    g.globalCompositeOperation = 'lighter'
    const hr = armLen * 0.65
    const hGrd = g.createRadialGradient(x, y, 0, x, y, hr)
    hGrd.addColorStop(0, `rgba(255, 253, 240, ${(alpha * 0.95).toFixed(3)})`)
    hGrd.addColorStop(0.28, warmTint ? `rgba(254, 232, 130, ${(alpha * 0.55).toFixed(3)})` : `rgba(255, 250, 220, ${(alpha * 0.5).toFixed(3)})`)
    hGrd.addColorStop(1, 'rgba(251, 191, 36, 0)')
    g.fillStyle = hGrd
    g.beginPath()
    g.arc(x, y, hr, 0, Math.PI * 2)
    g.fill()

    const hLine = g.createLinearGradient(x - armLen, y, x + armLen, y)
    hLine.addColorStop(0, 'rgba(255, 245, 195, 0)')
    hLine.addColorStop(0.5, `rgba(255, 253, 242, ${(alpha * 0.95).toFixed(3)})`)
    hLine.addColorStop(1, 'rgba(255, 245, 195, 0)')
    g.strokeStyle = hLine
    g.lineWidth = Math.max(1.0, armLen * 0.055)
    g.beginPath()
    g.moveTo(x - armLen, y)
    g.lineTo(x + armLen, y)
    g.stroke()

    const vLen = armLen * 0.85
    const vLine = g.createLinearGradient(x, y - vLen, x, y + vLen)
    vLine.addColorStop(0, 'rgba(255, 245, 195, 0)')
    vLine.addColorStop(0.5, `rgba(255, 253, 242, ${(alpha * 0.92).toFixed(3)})`)
    vLine.addColorStop(1, 'rgba(255, 245, 195, 0)')
    g.strokeStyle = vLine
    g.beginPath()
    g.moveTo(x, y - vLen)
    g.lineTo(x, y + vLen)
    g.stroke()

    g.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.15).toFixed(3)})`
    g.beginPath()
    g.arc(x, y, Math.max(1.2, armLen * 0.09), 0, Math.PI * 2)
    g.fill()
    g.restore()
  }

  // 1. Wide atmospheric golden aura behind the spire + blazing golden snow plaza spill
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 6; i++) {
    const v = 0.14 + (i / 5) * 0.84
    const hy = topY + v * treeH
    const hr = 115 + v * 215
    const grd = g.createRadialGradient(cx, hy, 8, cx, hy, hr)
    grd.addColorStop(0, `rgba(255, 224, 118, ${(0.24 * glowBoost).toFixed(3)})`)
    grd.addColorStop(0.45, `rgba(245, 168, 42, ${(0.11 * glowBoost).toFixed(3)})`)
    grd.addColorStop(1, 'rgba(217, 119, 6, 0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(cx, hy, hr, 0, Math.PI * 2)
    g.fill()
  }
  g.save()
  g.translate(cx, baseY + 12)
  g.scale(1, 0.22)
  const spill = g.createRadialGradient(0, 0, 12, 0, 0, 340)
  spill.addColorStop(0, `rgba(255, 244, 185, ${(0.88 * glowBoost).toFixed(3)})`)
  spill.addColorStop(0.38, `rgba(251, 191, 36, ${(0.45 * glowBoost).toFixed(3)})`)
  spill.addColorStop(0.75, `rgba(217, 119, 6, ${(0.16 * glowBoost).toFixed(3)})`)
  spill.addColorStop(1, 'rgba(180, 83, 9, 0)')
  g.fillStyle = spill
  g.beginPath()
  g.arc(0, 0, 340, 0, Math.PI * 2)
  g.fill()
  g.restore()
  g.restore()

  // 2. Illuminated circular stone plaza plinth ring around the base (from film5011.png)
  g.save()
  g.fillStyle = 'rgba(12, 18, 30, 0.55)'
  g.beginPath()
  g.ellipse(cx, baseY + 8, baseR + 28, 24, 0, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(254, 240, 138, 0.65)'
  g.lineWidth = 2.6
  g.beginPath()
  g.ellipse(cx, baseY + 6, baseR + 24, 21, 0, 0.08 * Math.PI, 0.92 * Math.PI)
  g.stroke()
  for (let i = 0; i < 11; i++) {
    const a = 0.14 * Math.PI + (i / 10) * 0.72 * Math.PI
    const ux = cx + Math.cos(a) * (baseR + 24)
    const uy = baseY + 6 + Math.sin(a) * 21
    g.fillStyle = '#fef9c3'
    g.beginPath()
    g.arc(ux, uy, 2.3, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()

  // 3. Solid dark evergreen core
  const coreGrd = g.createLinearGradient(cx - baseR, topY, cx + baseR, baseY)
  coreGrd.addColorStop(0, '#071a0e')
  coreGrd.addColorStop(0.5, '#12361f')
  coreGrd.addColorStop(1, '#06150c')
  g.fillStyle = coreGrd
  g.beginPath()
  g.moveTo(cx, topY + 6)
  g.lineTo(cx - baseR * 0.93, baseY - 2)
  g.quadraticCurveTo(cx, baseY + 18, cx + baseR * 0.93, baseY - 2)
  g.closePath()
  g.fill()

  // 4. 32 overlapping rows of feathery organic spruce boughs with pine-needle frond tips
  const ROWS = 32
  for (let row = ROWS - 1; row >= 0; row--) {
    const v = (row + 0.35) / ROWS
    const rowY = topY + 12 + v * (treeH - 18)
    const rowR = coneRadiusAt(v)
    const branchCount = Math.max(8, Math.round(8 + v * 20))
    for (let b = 0; b < branchCount; b++) {
      const frac = branchCount === 1 ? 0 : (b / (branchCount - 1)) * 2 - 1
      const jitterX = (rnd() - 0.5) * (9 + v * 11)
      const jitterY = (rnd() - 0.5) * 9
      const bx = cx + frac * rowR * 0.94 + jitterX
      const by = rowY + Math.cos(frac * Math.PI * 0.5) * (9 + v * 14) + jitterY
      const bLen = (15 + v * 30) * (0.82 + rnd() * 0.4)
      const bWid = 6.5 + v * 9.5
      const dir = frac >= 0 ? 1 : -1
      const angle = frac * 0.54 + (rnd() - 0.5) * 0.18

      g.save()
      g.translate(bx, by)
      g.rotate(angle)

      // Deep pine shadow pocket beneath each bough (creates rich 3D depth)
      g.fillStyle = '#04120a'
      g.beginPath()
      g.moveTo(0, -bWid * 0.45)
      g.quadraticCurveTo(dir * bLen * 0.55, -bWid * 0.1, dir * bLen * 1.04, bWid * 0.65)
      g.quadraticCurveTo(0, bWid * 0.78, 0, -bWid * 0.45)
      g.fill()

      // Rich dark Arctic spruce foliage with subtle warm inner bounce-light
      const warmth = Math.max(0, 1 - Math.abs(frac) * 0.78)
      const rCol = Math.round(10 + warmth * 26)
      const gCol = Math.round(36 + warmth * 28)
      const bCol = Math.round(18 + warmth * 6)
      g.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`
      g.beginPath()
      g.moveTo(0, -bWid * 0.62)
      g.quadraticCurveTo(dir * bLen * 0.52, -bWid * 0.3, dir * bLen * 0.96, bWid * 0.34)
      g.quadraticCurveTo(dir * bLen * 0.4, bWid * 0.48, 0, bWid * 0.18)
      g.closePath()
      g.fill()

      // Feathered pine-needle sub-fronds along outer silhouette for organic fir texture
      if (Math.abs(frac) > 0.45) {
        g.strokeStyle = `rgb(${rCol + 14}, ${gCol + 18}, ${bCol + 8})`
        g.lineWidth = 1.6
        g.beginPath()
        g.moveTo(dir * bLen * 0.35, -bWid * 0.15)
        g.lineTo(dir * bLen * 0.88, -bWid * 0.38)
        g.moveTo(dir * bLen * 0.5, 0)
        g.lineTo(dir * bLen * 1.08, bWid * 0.18)
        g.stroke()
      }

      // Delicate warm champagne-gold light catch on upper needle tips
      if (rnd() < 0.62) {
        g.strokeStyle = 'rgba(254, 240, 175, 0.22)'
        g.lineWidth = 1.2
        g.beginPath()
        g.moveTo(0, -bWid * 0.34)
        g.lineTo(dir * bLen * 0.8, bWid * 0.14)
        g.stroke()
      }
      g.restore()
    }
  }

  // 5. Metallic champagne-gold & warm amber glass ornaments nestled INSIDE the boughs (behind front garlands)
  const baubleCols: Array<[string, string, string]> = [
    ['#fffbeb', '#fde047', '#92400e'],
    ['#fef9c3', '#f59e0b', '#78350f'],
    ['#ffffff', '#fef08a', '#a16207'],
    ['#fde68a', '#d97706', '#6b2f0b'],
  ]
  for (let i = 0; i < 86; i++) {
    const v = 0.09 + Math.pow(rnd(), 0.74) * 0.88
    const r = coneRadiusAt(v) * 0.84
    const bx = cx + (rnd() * 2 - 1) * r
    const by = topY + v * treeH + (rnd() - 0.5) * 14
    const rad = 2.6 + v * 3.4 + rnd() * 2.4
    const [hi, mid, dark] = baubleCols[i % baubleCols.length]

    const bg = g.createRadialGradient(bx - rad * 0.35, by - rad * 0.35, rad * 0.08, bx, by, rad)
    bg.addColorStop(0, hi)
    bg.addColorStop(0.42, mid)
    bg.addColorStop(1, dark)
    g.fillStyle = bg
    g.beginPath()
    g.arc(bx, by, rad, 0, Math.PI * 2)
    g.fill()

    g.fillStyle = 'rgba(255, 255, 255, 0.92)'
    g.beginPath()
    g.arc(bx - rad * 0.32, by - rad * 0.34, rad * 0.24, 0, Math.PI * 2)
    g.fill()
  }

  // 6. Subtle warm honey-gold internal core glow (preserves dark spruce contrast!)
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 12; i++) {
    const v = 0.1 + (i / 11) * 0.86
    const gy = topY + v * treeH
    const gr = coneRadiusAt(v) * 0.86
    const ig = g.createRadialGradient(cx, gy, 2, cx, gy, gr)
    ig.addColorStop(0, `rgba(255, 226, 130, ${(0.18 * glowBoost).toFixed(3)})`)
    ig.addColorStop(0.55, `rgba(245, 168, 38, ${(0.1 * glowBoost).toFixed(3)})`)
    ig.addColorStop(1, 'rgba(217, 119, 6, 0)')
    g.fillStyle = ig
    g.beginPath()
    g.ellipse(cx, gy, gr, gr * 0.45, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()

  // 7. 20 delicate sweeping catenary garlands of pinpoint incandescent golden-white fairy lights (~1,400 bulbs!)
  const GARLAND_ROWS = 20
  const flareCandidates: Array<{ x: number; y: number; s: number }> = []
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let row = 0; row < GARLAND_ROWS; row++) {
    const v = 0.05 + (row / (GARLAND_ROWS - 1)) * 0.925
    const y0 = topY + v * treeH
    const r = coneRadiusAt(v) * 0.97
    const swags = Math.max(2, Math.round(2 + v * 4))
    const sagAmt = 8 + v * 17
    const phaseOff = (row % 2) * 0.18

    // Whisper-fine golden shimmer thread (never a thick solid tube)
    g.strokeStyle = `rgba(255, 206, 86, ${(0.22 * glowBoost).toFixed(3)})`
    g.lineWidth = 1.6 + v * 1.4
    g.lineCap = 'round'
    g.beginPath()
    const steps = 56
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const theta = (t - 0.5) * Math.PI
      const px = cx + Math.sin(theta) * r
      const sag = Math.abs(Math.sin((t + phaseOff) * swags * Math.PI)) * sagAmt
      const curve3D = Math.cos(theta) * (6 + v * 13)
      const py = y0 + curve3D + sag
      if (s === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.stroke()

    // Crisp pinpoint incandescent fairy light bulbs along the catenary arc
    const bulbCount = Math.max(20, Math.round(20 + v * 78))
    for (let b = 0; b <= bulbCount; b++) {
      const t = b / bulbCount
      const theta = (t - 0.5) * Math.PI
      const px = cx + Math.sin(theta) * r + (rnd() - 0.5) * 3.6
      const sag = Math.abs(Math.sin((t + phaseOff) * swags * Math.PI)) * sagAmt
      const curve3D = Math.cos(theta) * (6 + v * 13)
      const py = y0 + curve3D + sag + (rnd() - 0.5) * 3.6
      const bright = 0.5 + rnd() * 0.5
      const rad = 0.95 + rnd() * 1.35

      // Warm amber pinpoint halo
      g.fillStyle = `rgba(251, 191, 36, ${(0.34 * bright * glowBoost).toFixed(3)})`
      g.beginPath()
      g.arc(px, py, rad * 3.2, 0, Math.PI * 2)
      g.fill()

      // White-hot diamond core
      g.fillStyle = `rgba(255, 253, 236, ${(0.96 * bright).toFixed(3)})`
      g.beginPath()
      g.arc(px, py, rad, 0, Math.PI * 2)
      g.fill()

      if (rnd() < 0.05 && Math.abs(theta) < 1.32) {
        flareCandidates.push({ x: px, y: py, s: 13 + rnd() * 20 })
      }
    }
  }

  // 8. 420 interior twinkling micro-lights nestled deep in the dark pine valleys
  for (let i = 0; i < 420; i++) {
    const v = Math.pow(rnd(), 0.7) * 0.94 + 0.04
    const r = coneRadiusAt(v) * 0.9
    const ang = (rnd() - 0.5) * Math.PI
    const px = cx + Math.sin(ang) * r
    const py = topY + v * treeH + Math.cos(ang) * (5 + v * 12)
    const rad = 0.85 + rnd() * 1.4
    g.fillStyle = `rgba(254, 215, 102, ${(0.3 * glowBoost).toFixed(3)})`
    g.beginPath()
    g.arc(px, py, rad * 2.9, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fffbeb'
    g.beginPath()
    g.arc(px, py, rad, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()

  // 9. Signature Polar Express 4-point optical diffraction flares scattered across the tree
  for (const fl of flareCandidates.slice(0, 68)) {
    drawCrossFlare(fl.x, fl.y, fl.s, 0.78 * glowBoost, true)
  }

  // 10. Blazing White-Gold North Pole Summit Star with Anamorphic Cinema Rays
  const starY = topY - 4
  g.save()
  g.globalCompositeOperation = 'lighter'
  const sCorona = g.createRadialGradient(cx, starY, 2, cx, starY, 138)
  sCorona.addColorStop(0, 'rgba(255, 255, 255, 1)')
  sCorona.addColorStop(0.16, `rgba(255, 250, 210, ${(0.95 * glowBoost).toFixed(3)})`)
  sCorona.addColorStop(0.42, `rgba(254, 215, 102, ${(0.46 * glowBoost).toFixed(3)})`)
  sCorona.addColorStop(0.75, `rgba(245, 158, 11, ${(0.14 * glowBoost).toFixed(3)})`)
  sCorona.addColorStop(1, 'rgba(245, 158, 11, 0)')
  g.fillStyle = sCorona
  g.beginPath()
  g.arc(cx, starY, 138, 0, Math.PI * 2)
  g.fill()

  const hRay = g.createLinearGradient(cx - 175, starY, cx + 175, starY)
  hRay.addColorStop(0, 'rgba(255, 250, 220, 0)')
  hRay.addColorStop(0.35, `rgba(254, 240, 170, ${(0.55 * glowBoost).toFixed(3)})`)
  hRay.addColorStop(0.5, 'rgba(255, 255, 255, 1)')
  hRay.addColorStop(0.65, `rgba(254, 240, 170, ${(0.55 * glowBoost).toFixed(3)})`)
  hRay.addColorStop(1, 'rgba(255, 250, 220, 0)')
  g.fillStyle = hRay
  g.beginPath()
  g.ellipse(cx, starY, 175, 4.2, 0, 0, Math.PI * 2)
  g.fill()

  const vRay = g.createLinearGradient(cx, starY - 125, cx, starY + 125)
  vRay.addColorStop(0, 'rgba(255, 250, 220, 0)')
  vRay.addColorStop(0.35, `rgba(254, 240, 170, ${(0.52 * glowBoost).toFixed(3)})`)
  vRay.addColorStop(0.5, 'rgba(255, 255, 255, 1)')
  vRay.addColorStop(0.65, `rgba(254, 240, 170, ${(0.52 * glowBoost).toFixed(3)})`)
  vRay.addColorStop(1, 'rgba(255, 250, 220, 0)')
  g.fillStyle = vRay
  g.beginPath()
  g.ellipse(cx, starY, 3.6, 125, 0, 0, Math.PI * 2)
  g.fill()

  for (const ang of [Math.PI * 0.25, -Math.PI * 0.25]) {
    g.save()
    g.translate(cx, starY)
    g.rotate(ang)
    const dRay = g.createLinearGradient(-72, 0, 72, 0)
    dRay.addColorStop(0, 'rgba(255, 245, 195, 0)')
    dRay.addColorStop(0.5, 'rgba(255, 255, 245, 0.92)')
    dRay.addColorStop(1, 'rgba(255, 245, 195, 0)')
    g.fillStyle = dRay
    g.beginPath()
    g.ellipse(0, 0, 72, 2.2, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }

  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(cx, starY, 13, 0, Math.PI * 2)
  g.fill()
  g.restore()

  return c
}

function drawElfCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  elf: NorthPoleElf,
  tSec: number,
  walking: boolean,
  facingRight: boolean,
) {
  ctx.save()
  ctx.translate(x, y)
  const sc = elf.scale
  const walkRate = 8.6
  const stride = walking ? Math.sin(tSec * walkRate + elf.phaseOffset) : 0
  const bob = walking ? -Math.abs(stride) * 2.8 : -Math.abs(Math.sin(tSec * 4.2 + elf.phaseOffset)) * 1.4
  const cheer = !walking ? Math.sin(tSec * 6.5 + elf.phaseOffset) : 0

  // Ground shadow
  ctx.fillStyle = 'rgba(8, 15, 28, 0.34)'
  ctx.beginPath()
  ctx.ellipse(0, 2, 11 * sc, 3.2 * sc, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.translate(0, bob)
  ctx.scale((facingRight ? 1 : -1) * sc, sc)

  // Striped elf legs & curled boots
  const leftFootX = stride * 6.5
  const rightFootX = -stride * 6.5
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 3.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-2.5, -13)
  ctx.lineTo(leftFootX - 1.5, -2)
  ctx.moveTo(2.5, -13)
  ctx.lineTo(rightFootX + 1.5, -2)
  ctx.stroke()

  // Red stripe accent on stockings
  ctx.strokeStyle = '#dc2626'
  ctx.lineWidth = 2.0
  ctx.setLineDash([2.5, 2.5])
  ctx.beginPath()
  ctx.moveTo(-2.5, -12)
  ctx.lineTo(leftFootX - 1.5, -3)
  ctx.moveTo(2.5, -12)
  ctx.lineTo(rightFootX + 1.5, -3)
  ctx.stroke()
  ctx.setLineDash([])

  // Curled boots
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.ellipse(leftFootX + 1, -1.2, 4.5, 2.4, 0, 0, Math.PI * 2)
  ctx.ellipse(rightFootX + 3, -1.2, 4.5, 2.4, 0, 0, Math.PI * 2)
  ctx.fill()

  // Elf tunic (flared coat)
  ctx.fillStyle = elf.tunicColor
  ctx.beginPath()
  ctx.moveTo(-6, -28)
  ctx.lineTo(6, -28)
  ctx.lineTo(9.5, -12)
  ctx.lineTo(-9.5, -12)
  ctx.closePath()
  ctx.fill()

  // White jagged collar trim
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.moveTo(-7, -28)
  ctx.lineTo(-3, -24)
  ctx.lineTo(0, -27)
  ctx.lineTo(3, -24)
  ctx.lineTo(7, -28)
  ctx.closePath()
  ctx.fill()

  // Black belt + bright gold buckle
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(-7.5, -19, 15, 3.2)
  ctx.fillStyle = '#facc15'
  ctx.fillRect(-2.4, -19.5, 4.8, 4.2)

  // Head + rosy cheek
  ctx.fillStyle = '#fed7aa'
  ctx.beginPath()
  ctx.arc(0, -33.5, 5.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#fb7185'
  ctx.beginPath()
  ctx.arc(2.5, -32.8, 1.4, 0, Math.PI * 2)
  ctx.fill()
  // Pointed elf ear
  ctx.fillStyle = '#fed7aa'
  ctx.beginPath()
  ctx.moveTo(-5, -34)
  ctx.lineTo(-8.5, -35.5)
  ctx.lineTo(-4.8, -32)
  ctx.closePath()
  ctx.fill()

  // Pointed elf hat with white trim & pom-pom
  ctx.fillStyle = elf.hatColor
  ctx.beginPath()
  ctx.moveTo(-6.8, -36.5)
  ctx.quadraticCurveTo(-2, -49, -10.5 + stride * 1.4, -49.5)
  ctx.quadraticCurveTo(3, -47, 6.8, -36.5)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#f8fafc'
  ctx.fillRect(-7.2, -38.2, 14.4, 2.8)
  ctx.beginPath()
  ctx.arc(-10.5 + stride * 1.4, -49.5, 2.5, 0, Math.PI * 2)
  ctx.fill()

  // Swinging / waving arm + optional glowing golden lantern
  const armAngle = walking ? -0.4 + stride * 0.45 : -1.15 + cheer * 0.35
  const handX = 4 + Math.cos(armAngle) * 10
  const handY = -25 + Math.sin(armAngle) * 10
  ctx.strokeStyle = elf.tunicColor
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.moveTo(3, -25)
  ctx.lineTo(handX, handY)
  ctx.stroke()

  if (elf.hasLantern) {
    const lx = handX + 1.5
    const ly = handY + 5
    const glow = getLanternGlowSprite()
    if (glow) {
      ctx.drawImage(glow, lx - 19, ly - 19, 38, 38)
    }
    ctx.fillStyle = '#fef08a'
    ctx.strokeStyle = '#92400e'
    ctx.lineWidth = 1.1
    ctx.fillRect(lx - 2.6, ly - 3.6, 5.2, 7.2)
    ctx.strokeRect(lx - 2.6, ly - 3.6, 5.2, 7.2)
  }

  ctx.restore()
}

export function mountPolarExpress(host: HTMLElement, options: PolarExpressEngineOptions): PolarExpressController {
  let activeIdx = ((options.initialScene ?? 0) % POLAR_SCENES.length + POLAR_SCENES.length) % POLAR_SCENES.length
  let isPaused = Boolean(options.initialPaused)
  let dynState: PolarExpressDynamicState = { ...options.state }
  let destroyed = false
  let rafId = 0

  const canvas = host.querySelector('canvas.polar-main-canvas') as HTMLCanvasElement | null
  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
  // 1024x576 on Mali-G52 Android tablets cuts pixel shader load by 36% over 720p while upscaling smoothly
  const cw = isAndroid ? 1024 : 1920
  const ch = isAndroid ? 576 : 1080
  const renderScale = cw / 1920
  if (canvas) {
    canvas.width = cw
    canvas.height = ch
  }
  const ctx = canvas ? canvas.getContext('2d', { alpha: false, desynchronized: true }) : null

  // =========================================================================
  // 1. PRE-BAKED BITMAP CACHE (rasterized ONCE per theme/ornament change!)
  // =========================================================================
  interface BakedAssets {
    skyBase: HTMLCanvasElement | null
    auroraGlow: HTMLCanvasElement | null
    auroraA: HTMLCanvasElement | null
    auroraB: HTMLCanvasElement | null
    sleigh: HTMLCanvasElement | null
    train: HTMLCanvasElement | null
    trainGlow: HTMLCanvasElement | null
    grade: HTMLCanvasElement | null
    s1Bg: HTMLCanvasElement | null
    s1Fg: HTMLCanvasElement | null
    s2Far: HTMLCanvasElement | null
    s2Forest: HTMLCanvasElement | null
    s2Poles: HTMLCanvasElement | null
    s2Near: HTMLCanvasElement | null
    s3Peaks: HTMLCanvasElement | null
    s3Trestle: HTMLCanvasElement | null
    s3Portal: HTMLCanvasElement | null
    sCorkBg: HTMLCanvasElement | null
    sCorkFg: HTMLCanvasElement | null
    s4Glacier: HTMLCanvasElement | null
    s4LakeBg: HTMLCanvasElement | null
    s4FarIce: HTMLCanvasElement | null
    s4NearIce: HTMLCanvasElement | null
    s5Bg: HTMLCanvasElement | null
    s5Fg: HTMLCanvasElement | null
    s6Bg: HTMLCanvasElement | null
    s6Tree: HTMLCanvasElement | null
    s6MovieTree: HTMLCanvasElement | null
  }

  const assets: BakedAssets = {
    skyBase: null,
    auroraGlow: null,
    auroraA: null,
    auroraB: null,
    sleigh: null,
    train: null,
    trainGlow: null,
    grade: null,
    s1Bg: null,
    s1Fg: null,
    s2Far: null,
    s2Forest: null,
    s2Poles: null,
    s2Near: null,
    s3Peaks: null,
    s3Trestle: null,
    s3Portal: null,
    sCorkBg: null,
    sCorkFg: null,
    s4Glacier: null,
    s4LakeBg: null,
    s4FarIce: null,
    s4NearIce: null,
    s5Bg: null,
    s5Fg: null,
    s6Bg: null,
    s6Tree: null,
    s6MovieTree: null,
  }

  const bake = (node: SVGElement, themeCss: string, vb: [number, number, number, number]) =>
    rasterizeSvgToCanvas({
      node,
      defsHtml: POLAR_SHARED_DEFS,
      themeCss,
      viewBox: vb,
      pixelWidth: Math.max(1, Math.round(vb[2] * renderScale)),
      pixelHeight: Math.max(1, Math.round(vb[3] * renderScale)),
    })

  // Precomputed per-scene celebration sparkles (drawn natively on 2D canvas!)
  const s1Sparkles: CanvasSparkle[] = []
  const s1HouseBulbs: Array<[number, number, string]> = []
  const s2Sparkles: CanvasSparkle[] = []
  const s3Sparkles: CanvasSparkle[] = []
  const sCorkSparkles: CanvasSparkle[] = []
  const s4Sparkles: CanvasSparkle[] = []
  const s5Sparkles: CanvasSparkle[] = []
  const s6Sparkles: CanvasSparkle[] = []

  // Scene 01 sparkles & house roofline bulbs
  {
    const houseSpecs: Array<[number, number, number, number]> = [
      [28, 900, 192, 168],
      [278, 892, 158, 144],
      [1510, 894, 168, 150],
      [1722, 904, 178, 170],
    ]
    const pal = ['#fef08a', '#f87171', '#34d399', '#ffffff', '#fde047']
    let idx = 0
    houseSpecs.forEach(([hx, hy, w, h]) => {
      for (let step = 0; step <= 6; step++) {
        const t = step / 6
        const lx = hx - 12 + t * (w * 0.5 + 12)
        const ly = hy - h + 6 - t * 70
        const rx = hx + w * 0.5 + t * (w * 0.5 + 12)
        const ry = hy - h - 64 + t * 70
        s1HouseBulbs.push([lx, ly, pal[idx % pal.length]])
        if (step % 2 === 0) pushSparkle(s1Sparkles, lx, ly, idx, 8.5, pal[idx % pal.length])
        idx++
        if (step > 0) {
          s1HouseBulbs.push([rx, ry, pal[idx % pal.length]])
          if (step % 2 === 0) pushSparkle(s1Sparkles, rx, ry, idx, 8.5, pal[idx % pal.length])
          idx++
        }
      }
      for (let ex = 8; ex <= w - 8; ex += 24) {
        s1HouseBulbs.push([hx + ex, hy - h + 8, '#fef08a'])
        if (idx % 2 === 0) pushSparkle(s1Sparkles, hx + ex, hy - h + 8, idx, 7.2)
        idx++
      }
    })
    ;[258, 492, 1482, 1704].forEach((sx, ti) => {
      pushSparkle(s1Sparkles, sx, 906 - 138, idx++, 11, '#fef08a')
      for (let k = 0; k < 6; k++) {
        const py = 906 - 115 + k * 17
        const spread = 8 + k * 5.2
        pushSparkle(s1Sparkles, sx + Math.sin(k * 2.1 + ti) * spread, py, idx++, 7.5, k % 2 === 0 ? '#fef08a' : '#ffffff')
      }
    })
    for (const lx of [560, 1180]) {
      pushSparkle(s1Sparkles, lx, 792, idx++, 15, '#fef08a')
      pushSparkle(s1Sparkles, lx + 6, 788, idx++, 8, '#ffffff')
    }
  }

  // Scene 02 sparkles (scrolling forest + sky stardust)
  {
    const r = mulberry(222)
    let idx = 0
    for (let i = 0; i < 26; i++) {
      const tx = i * 74 + (r() - 0.5) * 26
      const ty = 904 + (i % 2) * 8
      const th = 88 + r() * 64
      if (i % 2 === 0) {
        pushSparkle(s2Sparkles, tx, ty - th - 4, idx++, 9.5, '#fef08a', 'forest', 1920)
        pushSparkle(s2Sparkles, tx - th * 0.14, ty - th * 0.52, idx++, 7, '#ffffff', 'forest', 1920)
        pushSparkle(s2Sparkles, tx + th * 0.16, ty - th * 0.28, idx++, 7.5, '#fde047', 'forest', 1920)
      }
    }
    ;[260, 392, 1380, 1510].forEach((cx, i) => {
      pushSparkle(s2Sparkles, cx + 20, 912 + (i % 2) * 6 - 58, idx++, 10, '#fef08a', 'forest', 1920)
    })
    for (let i = 0; i < 14; i++) {
      pushSparkle(s2Sparkles, 120 + i * 130 + ((i * 37) % 45), 210 + Math.sin(i * 0.7) * 85, idx++, i % 3 === 0 ? 11 : 7.5, i % 2 === 0 ? '#fef08a' : '#bae6fd', 'static')
    }
  }

  // Scene 03 sparkles (trestle glints + tunnel icicles + alpine snow peaks)
  {
    let idx = 0
    for (let tx = -1170; tx <= 1170; tx += 130) {
      pushSparkle(s3Sparkles, tx + 12, 20, idx++, 10, '#fef08a', 'trestle')
      pushSparkle(s3Sparkles, tx + 72, 33, idx++, 8, '#ffffff', 'trestle')
    }
    // Tunnel icicles & keystone (portal-local coordinates transformed in Scene 03 draw)
    pushSparkle(s3Sparkles, 240, 326, idx++, 12, '#ffffff', 'peaks', 1920)
    pushSparkle(s3Sparkles, 940, 476, idx++, 10, '#e0f2fe', 'peaks', 1920)
    pushSparkle(s3Sparkles, 1620, 346, idx++, 12, '#fef08a', 'peaks', 1920)
  }

  // Scene 04 sparkles (Corkscrew Mountain summit glints + 3-tier trackside lanterns)
  {
    let idx = 0
    pushSparkle(sCorkSparkles, 960, 178, idx++, 13, '#ffffff')
    pushSparkle(sCorkSparkles, 880, 265, idx++, 9.5, '#bae6fd')
    pushSparkle(sCorkSparkles, 1025, 290, idx++, 9, '#fef08a')
    // Tier lantern sparkles along the 3 spiral ledges
    const tierConfigs = [
      { y0: 445, halfW: 215, deg: 7.0, count: 4 },
      { y0: 670, halfW: 375, deg: -7.5, count: 6 },
      { y0: 915, halfW: 555, deg: 7.5, count: 8 },
    ]
    for (const tc of tierConfigs) {
      const rad = (tc.deg * Math.PI) / 180
      for (let i = 0; i < tc.count; i++) {
        const u = (i + 0.5) / tc.count
        const localX = -tc.halfW + tc.halfW * 2 * u
        const sx = 960 + localX * Math.cos(rad)
        const sy = tc.y0 + localX * Math.sin(rad) - 22
        pushSparkle(sCorkSparkles, sx, sy, idx++, 8.5, i % 2 === 0 ? '#fef08a' : '#ffffff')
      }
    }
  }

  // Scene 04 sparkles (farIce, nearIce, Aurora Borealis stardust)
  {
    let idx = 0
    const rFar = mulberry(431)
    for (let i = 0; i < 18; i++) {
      const x = rFar() * 1920
      const y = 784 + rFar() * 110
      const depth = (y - 770) / 160
      rFar() // match width consume
      if (i % 2 === 0) pushSparkle(s4Sparkles, x, y, idx++, 7.5 + depth * 3.5, i % 4 === 0 ? '#fef08a' : '#e0f2fe', 'farIce', 1920)
    }
    const rNear = mulberry(444)
    for (let i = 0; i < 7; i++) {
      const x = i * 280 + rNear() * 120
      const y = 960 + rNear() * 100
      for (let k = 0; k < 5; k++) { rNear(); rNear() }
      rNear()
      pushSparkle(s4Sparkles, x + 60, y + 6, idx++, 10.5, '#ffffff', 'nearIce', 1920)
      pushSparkle(s4Sparkles, x + 150, y + 22, idx++, 8.5, '#bae6fd', 'nearIce', 1920)
    }
    const cols = ['#6ee7b7', '#7dd3fc', '#ddd6fe', '#fef08a', '#ffffff']
    for (let i = 0; i < 20; i++) {
      pushSparkle(s4Sparkles, 90 + i * 94 + ((i * 29) % 36), 165 + Math.sin(i * 0.52) * 95 + (i % 3) * 28, idx++, i % 3 === 0 ? 12 : 8.5, cols[i % cols.length], 'static')
    }
  }

  // Scene 05 sparkles (9 viaduct catenary swags, 10 parapet lamps, 4 cottages, river reflections)
  {
    const DECK_Y = 786
    let idx = 0
    for (let i = 0; i <= 9; i++) {
      const px = i * 212 + 2
      pushSparkle(s5Sparkles, px, DECK_Y - 42, idx++, 13.5, '#fef08a')
      if (i < 9) {
        const acx = 108 + i * 212
        const p0x = px + 14, p0y = DECK_Y + 16, p1x = acx, p1y = DECK_Y + 44, p2x = px + 198, p2y = DECK_Y + 16
        for (let k = 1; k <= 5; k++) {
          const t = k / 6, mt = 1 - t
          pushSparkle(s5Sparkles, mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x, mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y, idx++, k === 3 ? 10.5 : 8, k % 2 === 0 ? '#ffffff' : '#fef08a')
        }
        pushSparkle(s5Sparkles, acx - 18, 1020 + (i % 3) * 14, idx++, 8.5, '#fef08a')
        pushSparkle(s5Sparkles, acx + 22, 1044 + ((i + 1) % 2) * 14, idx++, 7, '#ffffff')
      }
    }
    for (const [vx, vy] of [[245, 955], [305, 962], [1560, 958], [1625, 952]]) {
      pushSparkle(s5Sparkles, vx + 14, vy - 11, idx++, 7.5, '#fef08a')
    }
  }

  // Scene 06 sparkles (canopy cornice, lanterns, gable, rose window, clocktower spire, Hero Tree 36 glints)
  {
    let idx = 0
    for (let x = 48; x <= 1352; x += 68) pushSparkle(s6Sparkles, x, 794, idx++, 9, idx % 3 === 0 ? '#ffffff' : '#fef08a')
    for (let cx = 110; cx < 1300; cx += 200) pushSparkle(s6Sparkles, cx + 100, 826, idx++, 12.5, '#fef08a')
    for (let step = 0; step <= 4; step++) {
      const t = step / 4
      pushSparkle(s6Sparkles, 545 + t * 105, 698 - t * 100, idx++, 8.5, '#fef08a')
      if (step > 0) pushSparkle(s6Sparkles, 650 + t * 105, 598 + t * 100, idx++, 8.5, '#ffffff')
    }
    pushSparkle(s6Sparkles, 650, 662, idx++, 14, '#fef08a')
    pushSparkle(s6Sparkles, 1288, 406, idx++, 15, '#fef08a')
    for (let k = 1; k <= 4; k++) {
      const t = k / 5
      pushSparkle(s6Sparkles, 1288 - t * 52, 414 + t * 128, idx++, 8.5, '#ffffff')
      pushSparkle(s6Sparkles, 1288 + t * 52, 414 + t * 128, idx++, 8.5, '#fef08a')
    }
    pushSparkle(s6Sparkles, 1288, 572, idx++, 9, '#fef08a')
    pushSparkle(s6Sparkles, 1288, 624, idx++, 9, '#ffffff')
    // Hero Advent Tree at (1700, 1000)
    pushSparkle(s6Sparkles, 1700, 1000 - 306, idx++, 17, '#fef08a')
    for (let s = 0; s < 36; s++) {
      const py = -278 + (s / 36) * 260
      const spread = ((py + 298) / 295) * 130
      pushSparkle(s6Sparkles, 1700 + Math.sin(s * 2.399) * spread, 1000 + py, idx++, s % 4 === 0 ? 11.5 : 9, s % 3 === 0 ? '#fef08a' : '#ffffff')
    }
  }

  // Helper builders for offscreen SVG baking
  const buildAuroraCurtainSvg = (opts: {
    fill: string
    rayFill: string
    rim: boolean
    xStart: number
    xEnd: number
    steps: number
    rayCount: number
    seed: number
    baseY: (x: number) => number
    heightAt: (x: number) => number
    tiltX: number
  }) => {
    const cg = elSVG('g')
    const topPts: Array<[number, number]> = []
    const botPts: Array<[number, number]> = []
    for (let i = 0; i <= opts.steps; i++) {
      const t = i / opts.steps
      const x = opts.xStart + (opts.xEnd - opts.xStart) * t
      const by = opts.baseY(x)
      const h = opts.heightAt(x)
      botPts.push([x, by])
      topPts.push([x + opts.tiltX, Math.min(-40, by - h * 1.45)])
    }
    let ribbonD = `M${f1(botPts[0][0])},${f1(botPts[0][1])}`
    for (let i = 1; i < botPts.length; i++) ribbonD += ` L${f1(botPts[i][0])},${f1(botPts[i][1])}`
    for (let i = topPts.length - 1; i >= 0; i--) ribbonD += ` L${f1(topPts[i][0])},${f1(topPts[i][1])}`
    ribbonD += ' Z'
    cg.appendChild(elSVG('path', { d: ribbonD, fill: opts.fill }))

    const rr = mulberry(opts.seed)
    let outerRaysD = ''
    let innerRaysD = ''
    for (let i = 0; i < opts.rayCount; i++) {
      const u = (i + 0.5) / opts.rayCount
      const edgeFade = Math.sin(u * Math.PI)
      if (edgeFade < 0.18) continue
      const rx = opts.xStart + 90 + (opts.xEnd - opts.xStart - 180) * u + (rr() - 0.5) * 38
      const by = opts.baseY(rx)
      const rh = opts.heightAt(rx) * (0.75 + rr() * 0.65) * (0.65 + 0.35 * edgeFade)
      const rw = (18 + rr() * 30) * (0.7 + 0.3 * edgeFade)
      outerRaysD += `M${f1(rx - rw * 0.85)},${f1(by + 6)} L${f1(rx + rw * 0.85)},${f1(by + 6)} L${f1(rx + opts.tiltX + rw * 0.42)},${f1(by - rh)} L${f1(rx + opts.tiltX - rw * 0.42)},${f1(by - rh)} Z `
      innerRaysD += `M${f1(rx - rw * 0.32)},${f1(by + 4)} L${f1(rx + rw * 0.32)},${f1(by + 4)} L${f1(rx + opts.tiltX + rw * 0.14)},${f1(by - rh * 0.92)} L${f1(rx + opts.tiltX - rw * 0.14)},${f1(by - rh * 0.92)} Z `
    }
    cg.appendChild(elSVG('path', { d: outerRaysD, fill: opts.rayFill, opacity: 0.34 }))
    cg.appendChild(elSVG('path', { d: innerRaysD, fill: opts.rayFill, opacity: 0.68 }))

    if (opts.rim) {
      let rimD = `M${f1(botPts[0][0])},${f1(botPts[0][1] - 4)}`
      for (let i = 1; i < botPts.length; i++) rimD += ` L${f1(botPts[i][0])},${f1(botPts[i][1] - 4)}`
      cg.appendChild(elSVG('path', { d: rimD, stroke: 'url(#peAuroraRim)', 'stroke-width': 28, 'stroke-linecap': 'round', fill: 'none', opacity: 0.1 }))
      cg.appendChild(elSVG('path', { d: rimD, stroke: 'url(#peAuroraRim)', 'stroke-width': 10, 'stroke-linecap': 'round', fill: 'none', opacity: 0.18 }))
      cg.appendChild(elSVG('path', { d: rimD, stroke: 'url(#peAuroraRim)', 'stroke-width': 2.5, 'stroke-linecap': 'round', fill: 'none', opacity: 0.32 }))
    }
    return cg
  }

  let bakeGen = 0
  const bakeAllAssets = async (st: PolarExpressDynamicState) => {
    const myGen = ++bakeGen
    const themeCss = getThemeCssVars(st.phase)

    // 1. Sky base (sky gradient + horizon glow + Milky Way + layered star field + moon)
    const skyNode = elSVG('g')
    skyNode.appendChild(elSVG('rect', { width: 1920, height: 1080, fill: 'url(#peSkyGrad)' }))
    skyNode.appendChild(elSVG('ellipse', { cx: 960, cy: 1080, rx: 1500, ry: 620, fill: 'url(#peHorizonGlow)' }))
    const rStars = mulberry(1225)
    const starsG = elSVG('g', { style: 'opacity: var(--pe-stars-op)' })
    // Faint diagonal Milky Way band built from soft overlapping nebula lobes + dense star dust
    const mwG = elSVG('g', { transform: 'rotate(-16 960 300)' })
    for (let i = 0; i < 9; i++) {
      const mx = -80 + i * 260 + (rStars() - 0.5) * 80
      mwG.appendChild(elSVG('ellipse', { cx: f1(mx), cy: f1(300 + (rStars() - 0.5) * 50), rx: f1(240 + rStars() * 120), ry: f1(70 + rStars() * 40), fill: 'url(#peMilkyWay)' }))
    }
    let dustD = ''
    for (let i = 0; i < 520; i++) {
      const dx = -120 + rStars() * 2160
      const spread = (rStars() + rStars() + rStars() - 1.5) * 70
      const dy = 300 + spread
      const rr = 0.35 + rStars() * 0.55
      dustD += `M${f1(dx - rr)},${f1(dy)} a${f1(rr)},${f1(rr)} 0 1,0 ${f1(rr * 2)},0 a${f1(rr)},${f1(rr)} 0 1,0 ${f1(-rr * 2)},0 `
    }
    mwG.appendChild(elSVG('path', { d: dustD, fill: '#e0e7ff', opacity: 0.55 }))
    starsG.appendChild(mwG)
    // Main star field with natural size distribution and subtle color temperatures
    let wStars = '', gStars = '', bStars = ''
    for (let i = 0; i < 360; i++) {
      const cx = 10 + rStars() * 1900
      const cy = 8 + Math.pow(rStars(), 1.35) * 640
      const rad = 0.45 + Math.pow(rStars(), 3) * 1.9
      const d = `M${f1(cx - rad)},${f1(cy)} a${f1(rad)},${f1(rad)} 0 1,0 ${f1(rad * 2)},0 a${f1(rad)},${f1(rad)} 0 1,0 ${f1(-rad * 2)},0 `
      const k = i % 9
      if (k === 0) gStars += d
      else if (k === 1 || k === 2) bStars += d
      else wStars += d
    }
    starsG.appendChild(elSVG('path', { d: wStars, fill: '#f8fafc', opacity: 0.8 }))
    starsG.appendChild(elSVG('path', { d: bStars, fill: '#bfdbfe', opacity: 0.85 }))
    starsG.appendChild(elSVG('path', { d: gStars, fill: '#fde68a', opacity: 0.85 }))
    // A handful of bright hero stars with soft halos + 4-point diffraction spikes
    for (let i = 0; i < 11; i++) {
      const sx = 70 + rStars() * 1780
      const sy = 40 + rStars() * 330
      const len = 9 + rStars() * 9
      const hg = elSVG('g', { transform: `translate(${f1(sx)}, ${f1(sy)})` })
      hg.appendChild(elSVG('circle', { r: f1(len * 0.75), fill: 'url(#peMoonHaloWide)', opacity: 0.9 }))
      hg.appendChild(elSVG('path', { d: `M${-len},0 L0,-0.9 L${len},0 L0,0.9 Z M0,${-len} L0.9,0 L0,${len} L-0.9,0 Z`, fill: '#ffffff', opacity: 0.75 }))
      hg.appendChild(elSVG('circle', { r: 1.9, fill: '#ffffff' }))
      starsG.appendChild(hg)
    }
    skyNode.appendChild(starsG)
    // Moon: wide atmospheric halo, crisp shaded disc with maria craters and a cool terminator
    const moonG = elSVG('g', { style: 'opacity: var(--pe-moon-op)' })
    moonG.appendChild(elSVG('circle', { cx: 1560, cy: 170, r: 300, fill: 'url(#peMoonHaloWide)' }))
    moonG.appendChild(elSVG('circle', { cx: 1560, cy: 170, r: 120, fill: 'url(#peMoonHalo)', opacity: 0.75 }))
    moonG.appendChild(elSVG('circle', { cx: 1560, cy: 170, r: 40, fill: 'url(#peMoonDisc)' }))
    const maria: Array<[number, number, number, number]> = [
      [-12, -10, 11, 0.22], [8, -14, 7, 0.18], [12, 8, 9, 0.2], [-6, 14, 6, 0.16], [-20, 6, 5, 0.14], [20, -2, 4, 0.14],
    ]
    const mariaG = elSVG('g', { filter: 'url(#peSoft)' })
    for (const [mx, my, mr, mo] of maria) {
      mariaG.appendChild(elSVG('circle', { cx: 1560 + mx, cy: 170 + my, r: mr, fill: '#b5ad93', opacity: mo * 0.7 }))
    }
    moonG.appendChild(mariaG)
    moonG.appendChild(elSVG('path', { d: 'M1560,130 A40,40 0 0,1 1560,210 A30,40 0 0,0 1560,130 Z', fill: '#64748b', opacity: 0.16 }))
    moonG.appendChild(elSVG('circle', { cx: 1560, cy: 170, r: 40, fill: 'none', stroke: '#ffffff', 'stroke-width': 1.2, opacity: 0.55 }))
    skyNode.appendChild(moonG)
    // Soft drifting cumulus banks (bright by day, faint moonlit wisps at night)
    {
      const cloudG = elSVG('g', { style: 'opacity: var(--pe-cloud-op)' })
      const rC = mulberry(8080)
      const banks: Array<[number, number, number]> = [[220, 210, 1.1], [760, 120, 0.8], [1180, 260, 1.25], [1700, 340, 0.9], [480, 400, 0.7], [1440, 140, 0.65]]
      for (const [bx, by, s] of banks) {
        const cg = elSVG('g', { transform: `translate(${bx}, ${by}) scale(${s})`, filter: 'url(#peSoft)' })
        const lobes = 6 + Math.floor(rC() * 3)
        cg.appendChild(elSVG('ellipse', { cx: 0, cy: 6, rx: 135, ry: 16, fill: '#dde8f5', opacity: 0.55 }))
        for (let i = 0; i < lobes; i++) {
          const lx = -120 + (240 * i) / (lobes - 1) + (rC() - 0.5) * 20
          const lr = 26 + Math.sin((i / (lobes - 1)) * Math.PI) * 30 + rC() * 12
          cg.appendChild(elSVG('circle', { cx: f1(lx), cy: f1(4 - lr * 0.55), r: f1(lr), fill: '#f8fbff', opacity: 0.95 }))
        }
        // Cool shaded belly blended inside the lobes (no hard plate edge)
        cg.appendChild(elSVG('ellipse', { cx: -6, cy: -2, rx: 118, ry: 13, fill: '#cfdcec', opacity: 0.55 }))
        cloudG.appendChild(cg)
      }
      skyNode.appendChild(cloudG)
    }

    // 2. Aurora layers
    const glowNode = elSVG('g')
    glowNode.appendChild(elSVG('ellipse', { cx: 680, cy: 235, rx: 640, ry: 210, fill: 'url(#peAuroraGlowGreen)' }))
    glowNode.appendChild(elSVG('ellipse', { cx: 1320, cy: 190, rx: 560, ry: 185, fill: 'url(#peAuroraGlowViolet)' }))
    const aurANode = buildAuroraCurtainSvg({
      fill: 'url(#peAuroraCurtainA)', rayFill: 'url(#peAuroraRayA)', rim: true,
      xStart: -100, xEnd: 2020, steps: 36, rayCount: 22, seed: 701,
      baseY: (x) => 330 - Math.sin(x * 0.0031 + 0.4) * 74 - Math.cos(x * 0.0072) * 28,
      heightAt: (x) => 195 + Math.sin(x * 0.0044 + 1.1) * 58, tiltX: -22,
    })
    const aurBNode = buildAuroraCurtainSvg({
      fill: 'url(#peAuroraCurtainB)', rayFill: 'url(#peAuroraRayB)', rim: false,
      xStart: -60, xEnd: 1980, steps: 32, rayCount: 16, seed: 709,
      baseY: (x) => 258 + Math.sin(x * 0.0027 + 2.2) * 62 - Math.cos(x * 0.0061) * 22,
      heightAt: (x) => 170 + Math.cos(x * 0.0039) * 48, tiltX: 18,
    })

    // 3. Sleigh
    const sleighNode = elSVG('g')
    sleighNode.appendChild(elSVG('path', { d: 'M0,22 Q28,28 56,10 L60,26 L8,28 Z', fill: '#991b1b', stroke: '#fde047', 'stroke-width': 1 }))
    for (let d = 0; d < 4; d++) {
      const dx = 82 + d * 34, dy = 6 - d * 2.5
      sleighNode.appendChild(elSVG('ellipse', { cx: dx, cy: dy + 8, rx: 11, ry: 4.8, fill: '#1e293b' }))
      sleighNode.appendChild(elSVG('path', { d: `M${dx + 8},${dy + 4} L${dx + 13},${dy - 4}`, stroke: '#fde68a', 'stroke-width': 1.4 }))
      if (d === 3) sleighNode.appendChild(elSVG('circle', { cx: dx + 15, cy: dy - 1, r: 3.5, fill: '#ef4444' }))
    }
    sleighNode.appendChild(elSVG('path', { d: 'M56,14 Q120,12 194,4', stroke: '#fde047', 'stroke-width': 1, 'stroke-dasharray': '3 3', fill: 'none' }))

    // 4. Shared Pere Marquette No. 1225 Consist (static body, moving wheels/rods drawn live!)
    const trainConsist = buildBerkshireConsist(st.ornamentCount, true)

    // 4b. Warm interior bloom + window light pools spilling onto the snow (additive layer)
    const trainGlowNode = buildTrainGlowSvg()

    // 5. Scene 01 (Hometown Pickup)
    const s1Bg = elSVG('g')
    buildAlpineRange(s1Bg, {
      x0: -40, x1: 1960, baseY: 860,
      peaks: [{ x: 240, topY: 705, halfW: 380 }, { x: 960, topY: 735, halfW: 480 }, { x: 1680, topY: 695, halfW: 400 }],
      seed: 101, litFill: 'var(--pe-mtn-far)', shadeFill: 'var(--pe-mtn-shade)', snowFill: 'var(--pe-snow)', mistOpacity: 0.45,
    })
    s1Bg.appendChild(elSVG('path', { d: 'M0,868 Q620,852 1920,876 L1920,1080 L0,1080 Z', fill: 'url(#peGroundSnow)' }))
    // Distant hillside hamlet + steepled chapel glowing above the station tracks
    {
      const hill = elSVG('g')
      hill.appendChild(elSVG('path', { d: 'M520,872 C640,830 760,808 900,806 C1040,804 1180,812 1290,836 C1360,852 1420,866 1470,874 Z', fill: 'url(#peGroundSnow)' }))
      hill.appendChild(elSVG('path', { d: 'M560,862 C680,826 800,812 940,810 C1060,810 1170,818 1260,838', style: 'stroke: #ffffff', 'stroke-width': 2, fill: 'none', opacity: 0.35 }))
      const glowG = elSVG('g', { filter: 'url(#peBloom)' })
      const cottages: Array<[number, number, number, number]> = [
        [640, 838, 44, 26], [700, 826, 36, 22], [770, 816, 48, 28], [1120, 816, 42, 26], [1186, 822, 50, 30], [1262, 838, 38, 22], [860, 812, 34, 20],
      ]
      for (const [cx, cy, w, h] of cottages) {
        hill.appendChild(elSVG('rect', { x: cx, y: cy - h, width: w, height: h, fill: '#1c2942' }))
        hill.appendChild(elSVG('polygon', { points: `${cx - 5},${cy - h + 2} ${cx + w / 2},${cy - h - 16} ${cx + w + 5},${cy - h + 2}`, fill: '#152036' }))
        hill.appendChild(elSVG('polygon', { points: `${cx - 5},${cy - h + 2} ${cx + w / 2},${cy - h - 16} ${cx + w + 5},${cy - h + 2} ${cx + w},${cy - h + 4} ${cx + w / 2},${cy - h - 11} ${cx},${cy - h + 4}`, style: 'fill: var(--pe-snow)', opacity: 0.9 }))
        const wy = cy - h * 0.62
        for (const wx of [cx + w * 0.2, cx + w * 0.62]) {
          hill.appendChild(elSVG('rect', { x: wx, y: wy, width: 7, height: 8, fill: '#fcd34d' }))
          glowG.appendChild(elSVG('rect', { x: wx - 3, y: wy - 3, width: 13, height: 14, fill: '#fbbf24', opacity: 0.75 }))
        }
        hill.appendChild(elSVG('rect', { x: cx + w * 0.7, y: cy - h - 14, width: 5, height: 10, fill: '#1c2942' }))
      }
      // Chapel with tall steeple, lit arched windows, and a glowing rose window
      const ch = elSVG('g', { transform: 'translate(960, 812)' })
      ch.appendChild(elSVG('rect', { x: -38, y: -52, width: 76, height: 52, fill: '#22314d' }))
      ch.appendChild(elSVG('polygon', { points: '-44,-50 0,-82 44,-50', fill: '#18243b' }))
      ch.appendChild(elSVG('polygon', { points: '-44,-50 0,-82 44,-50 38,-48 0,-76 -38,-48', style: 'fill: var(--pe-snow)', opacity: 0.9 }))
      ch.appendChild(elSVG('rect', { x: -12, y: -122, width: 24, height: 72, fill: '#22314d' }))
      ch.appendChild(elSVG('polygon', { points: '-16,-120 0,-172 16,-120', fill: '#18243b' }))
      ch.appendChild(elSVG('polygon', { points: '-16,-120 0,-172 -2,-120', style: 'fill: var(--pe-snow)', opacity: 0.8 }))
      ch.appendChild(elSVG('path', { d: 'M0,-172 V-186 M-5,-180 H5', stroke: '#fde68a', 'stroke-width': 1.6 }))
      ch.appendChild(elSVG('path', { d: 'M-5,-92 V-104 A5,5 0 0,1 5,-104 V-92 Z', fill: '#fcd34d' }))
      for (const wx of [-28, -10, 10, 24]) ch.appendChild(elSVG('path', { d: `M${wx},-14 V-30 A3.5,3.5 0 0,1 ${wx + 7},-30 V-14 Z`, fill: '#fcd34d' }))
      ch.appendChild(elSVG('circle', { cx: 0, cy: -62, r: 6, fill: '#fde68a' }))
      const chGlow = elSVG('g', { transform: 'translate(960, 812)' })
      chGlow.appendChild(elSVG('rect', { x: -34, y: -36, width: 68, height: 26, rx: 8, fill: '#fbbf24', opacity: 0.7 }))
      chGlow.appendChild(elSVG('circle', { cx: 0, cy: -62, r: 12, fill: '#fde68a', opacity: 0.85 }))
      chGlow.appendChild(elSVG('rect', { x: -8, y: -108, width: 16, height: 20, fill: '#fde68a', opacity: 0.8 }))
      glowG.appendChild(chGlow)
      hill.appendChild(ch)
      hill.appendChild(glowG)
      s1Bg.appendChild(hill)
    }
    // Soft drifted snow ridges and moonlit glints across the station yard
    s1Bg.appendChild(elSVG('path', { d: 'M0,900 Q240,884 480,898 T960,894 T1440,900 T1920,892 L1920,930 L0,930 Z', fill: '#ffffff', opacity: 0.12 }))
    const build3DHouse = (hx: number, hy: number, w: number, h: number, frontFill: string, sideFill: string, hasTree: boolean) => {
      const hg = elSVG('g', { transform: `translate(${hx}, ${hy})` })
      const sideW = 34
      hg.appendChild(elSVG('rect', { x: w * 0.72, y: -h - 54, width: 22, height: 52, fill: '#5c1f1a' }))
      hg.appendChild(elSVG('polygon', { points: `${w},${-h} ${w + sideW},${-h - 14} ${w + sideW},-12 ${w},0`, fill: sideFill, stroke: '#090f1a', 'stroke-width': 1.3 }))
      hg.appendChild(elSVG('rect', { x: 0, y: -h, width: w, height: h, rx: 2, fill: frontFill, stroke: '#090f1a', 'stroke-width': 1.5 }))
      for (let sy = -h + 14; sy < 0; sy += 12) hg.appendChild(elSVG('line', { x1: 2, y1: sy, x2: w - 2, y2: sy, stroke: '#090f1a', 'stroke-width': 0.8, opacity: 0.22 }))
      hg.appendChild(elSVG('polygon', { points: `${w * 0.5},${-h - 68} ${w * 0.5 + sideW},${-h - 80} ${w + sideW + 12},${-h - 8} ${w + 16},${-h + 6}`, fill: '#1e293b' }))
      hg.appendChild(elSVG('polygon', { points: `${w * 0.5},${-h - 68} ${w * 0.5 + sideW},${-h - 80} ${w + sideW + 10},${-h - 10} ${w + 14},${-h + 4}`, style: 'fill: var(--pe-snow)', opacity: 0.82 }))
      hg.appendChild(elSVG('polygon', { points: `${-16},${-h + 6} ${w * 0.5},${-h - 68} ${w + 16},${-h + 6}`, fill: frontFill, stroke: '#090f1a', 'stroke-width': 1.4 }))
      hg.appendChild(elSVG('path', { d: `M${-16},${-h + 6} L${w * 0.5},${-h - 68} L${w + 16},${-h + 6} L${w + 8},${-h + 12} L${w * 0.5},${-h - 54} L${-8},${-h + 12} Z`, style: 'fill: var(--pe-snow)' }))
      let icicles = ''
      for (let ix = -8; ix <= w + 8; ix += 11) {
        const len = 6 + ((ix * 7) % 9)
        icicles += `M${ix},${-h + 10} L${ix + 2},${-h + 10 + len} L${ix + 4},${-h + 10} `
      }
      hg.appendChild(elSVG('path', { d: icicles, fill: '#e0f2fe', opacity: 0.85 }))
      hg.appendChild(elSVG('circle', { cx: w * 0.5, cy: -h - 22, r: 10, fill: 'url(#peWinInteriorGrad)', stroke: '#f8fafc', 'stroke-width': 1.6 }))
      ;[w * 0.14, w * 0.58].forEach((wx, ci) => {
        hg.appendChild(elSVG('rect', { x: wx, y: -h + 24, width: 38, height: 42, rx: 2, fill: 'url(#peWinInteriorGrad)', stroke: '#f8fafc', 'stroke-width': 2 }))
        hg.appendChild(elSVG('path', { d: `M${wx + 19},${-h + 24} V${-h + 66} M${wx},${-h + 45} H${wx + 38}`, stroke: '#451a03', 'stroke-width': 1.6 }))
        hg.appendChild(elSVG('rect', { x: wx, y: -68, width: 42, height: 46, rx: 2, fill: 'url(#peWinInteriorGrad)', stroke: '#f8fafc', 'stroke-width': 2 }))
        if (hasTree && ci === 0) {
          hg.appendChild(elSVG('polygon', { points: `${wx + 21},-62 ${wx + 10},-28 ${wx + 32},-28`, fill: '#15803d' }))
          hg.appendChild(elSVG('circle', { cx: wx + 21, cy: -63, r: 2.5, fill: '#ef4444' }))
        }
        hg.appendChild(elSVG('path', { d: `M${wx + 21},-68 V-22 M${wx},-45 H${wx + 42}`, stroke: '#451a03', 'stroke-width': 1.6 }))
      })
      hg.appendChild(elSVG('rect', { x: w * 0.41, y: -52, width: 28, height: 52, rx: 2, fill: '#451a03', stroke: '#f8fafc', 'stroke-width': 1.5 }))
      hg.appendChild(elSVG('circle', { cx: w * 0.41 + 14, cy: -34, r: 6.5, fill: 'none', stroke: '#15803d', 'stroke-width': 3 }))
      s1Bg.appendChild(hg)
    }
    build3DHouse(28, 900, 192, 168, '#334155', '#1e293b', true)
    build3DHouse(278, 892, 158, 144, '#6b2722', '#421613', false)
    build3DHouse(1510, 894, 168, 150, '#3b4252', '#1f2530', false)
    build3DHouse(1722, 904, 178, 170, '#4f3829', '#2e1f16', true)
    for (const sx of [258, 492, 1482, 1704]) buildSnowSpruce(s1Bg, sx, 906, 134, '#0f2c22', '#1b4a38', 'var(--pe-snow)', 0.88)
    for (const lx of [560, 1180]) {
      const lg = elSVG('g', { transform: `translate(${lx}, 800)` })
      lg.appendChild(elSVG('ellipse', { cx: 0, cy: 128, rx: 120, ry: 18, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)', opacity: 0.55 }))
      lg.appendChild(elSVG('polygon', { points: '-8,0 8,0 60,124 -60,124', fill: 'url(#peLampCone)', style: 'opacity: var(--pe-lantern-op)' }))
      lg.appendChild(elSVG('rect', { x: -3, y: 0, width: 6, height: 124, fill: '#0f172a' }))
      lg.appendChild(elSVG('circle', { cx: 0, cy: -8, r: 44, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
      lg.appendChild(elSVG('polygon', { points: '-8,0 8,0 11,-14 -11,-14', fill: '#fef3c7', stroke: '#0f172a', 'stroke-width': 1.4 }))
      s1Bg.appendChild(lg)
    }
    const s1Track = elSVG('g', { transform: 'translate(0, 952) scale(0.86)' })
    s1Track.appendChild(buildTrack(-40, 1960 / 0.86 + 40).root)
    s1Bg.appendChild(s1Track)

    const s1Fg = elSVG('g')
    s1Fg.appendChild(elSVG('path', { d: 'M0,985 Q760,968 1920,992 L1920,1080 L0,1080 Z', fill: 'url(#peGroundSnow)' }))
    s1Fg.appendChild(elSVG('path', { d: 'M0,1004 Q300,990 620,1006 T1260,1002 T1920,1010 L1920,1080 L0,1080 Z', fill: 'url(#peGroundShade)', opacity: 0.6 }))
    s1Fg.appendChild(elSVG('path', { d: 'M0,985 Q760,968 1920,992', style: 'stroke: #ffffff', 'stroke-width': 2.4, fill: 'none', opacity: 0.55 }))
    {
      const rG = mulberry(1919)
      let glints = ''
      for (let i = 0; i < 70; i++) {
        const gx = rG() * 1920
        const gy = 992 + rG() * 84
        glints += `M${f1(gx)},${f1(gy)} h1.6 v1.6 h-1.6 Z `
      }
      s1Fg.appendChild(elSVG('path', { d: glints, fill: '#ffffff', opacity: 0.75 }))
    }
    let railsD = '', picketsD = ''
    for (const [x0, x1] of [[18, 360], [1560, 1900]]) {
      railsD += `M${x0},1030 H${x1} M${x0},1048 H${x1} `
      for (let px = x0; px <= x1; px += 22) picketsD += `M${px},1062 L${px},1020 L${px + 4},1014 L${px + 8},1020 L${px + 8},1062 Z `
    }
    s1Fg.appendChild(elSVG('path', { d: railsD, stroke: '#cbd5e1', 'stroke-width': 3, fill: 'none' }))
    s1Fg.appendChild(elSVG('path', { d: picketsD, fill: '#e2e8f0' }))

    // 6. Scene 02 (Caribou Forest Run — single 1920px seamless tiles!)
    const s2Far = elSVG('g')
    buildAlpineRange(s2Far, {
      x0: 0, x1: 1920, baseY: 870,
      peaks: [{ x: 220, topY: 500, halfW: 340 }, { x: 690, topY: 555, halfW: 360 }, { x: 1240, topY: 490, halfW: 390 }, { x: 1740, topY: 540, halfW: 340 }],
      seed: 201, litFill: 'var(--pe-mtn-lit)', shadeFill: 'var(--pe-mtn-shade)', snowFill: 'var(--pe-snow)', mistOpacity: 0.62, wrap: true,
    })
    const s2Forest = elSVG('g')
    const rF = mulberry(222)
    for (let i = 0; i < 26; i++) {
      buildSnowSpruce(s2Forest, i * 74 + (rF() - 0.5) * 26, 904 + (i % 2) * 8, 88 + rF() * 64, '#0e281f', '#1a4736', 'var(--pe-snow)', 0.85)
    }
    const herd = elSVG('g', { fill: '#141e2e' })
    ;[260, 325, 392, 1380, 1445, 1510].forEach((cx, i) => {
      const d = elSVG('g', { transform: `translate(${cx}, ${912 + (i % 2) * 6})` })
      d.appendChild(elSVG('ellipse', { cx: 0, cy: -14, rx: 18, ry: 8.5 }))
      d.appendChild(elSVG('path', { d: 'M-12,-8 L-14,8 M-6,-8 L-5,8 M9,-8 L8,8 M14,-8 L16,8', stroke: '#141e2e', 'stroke-width': 2.4 }))
      d.appendChild(elSVG('path', { d: 'M12,-18 L19,-32', stroke: '#141e2e', 'stroke-width': 5, 'stroke-linecap': 'round' }))
      d.appendChild(elSVG('ellipse', { cx: 22, cy: -33, rx: 6.5, ry: 3.8 }))
      d.appendChild(elSVG('path', { d: 'M19,-36 L14,-50 M14,-44 L8,-47 M21,-36 L26,-49', stroke: '#cbd5e1', 'stroke-width': 1.8, fill: 'none' }))
      herd.appendChild(d)
    })
    s2Forest.appendChild(herd)

    const s2Poles = elSVG('g', { opacity: 0.9 })
    s2Poles.appendChild(elSVG('rect', { x: 0, y: 790, width: 5, height: 150, fill: '#0b1220' }))
    s2Poles.appendChild(elSVG('rect', { x: -15, y: 804, width: 35, height: 4, fill: '#0b1220' }))
    s2Poles.appendChild(elSVG('path', { d: 'M2.5,806 Q202,826 402,806', stroke: '#94a3b8', 'stroke-width': 1.1, fill: 'none' }))

    // Fast foreground snowbank (seamless 1920 tile) with drift crests, buried shrubs and glints
    const s2Near = elSVG('g')
    {
      let crest = 'M0,986'
      for (let x = 0; x <= 1920; x += 120) {
        const y = 986 + Math.sin((x / 1920) * Math.PI * 6) * 9 + Math.sin((x / 1920) * Math.PI * 14) * 4
        crest += ` L${x},${f1(y)}`
      }
      s2Near.appendChild(elSVG('path', { d: `${crest} L1920,1080 L0,1080 Z`, fill: 'url(#peGroundSnow)' }))
      s2Near.appendChild(elSVG('path', { d: `${crest} L1920,1080 L0,1080 Z`, fill: 'url(#peGroundShade)', opacity: 0.85 }))
      s2Near.appendChild(elSVG('path', { d: crest, style: 'stroke: #ffffff', 'stroke-width': 2.5, fill: 'none', opacity: 0.6 }))
      const rN = mulberry(2626)
      // Snow-buried young spruces poking out of the bank
      for (let i = 0; i < 9; i++) {
        const bx = 80 + i * 205 + rN() * 50
        const by = 1050 + rN() * 20
        buildSnowSpruce(s2Near, bx, by, 70 + rN() * 50, '#0a2219', '#154030', 'var(--pe-snow)', 0.95)
      }
      let glints = ''
      for (let i = 0; i < 90; i++) glints += `M${f1(rN() * 1920)},${f1(994 + rN() * 84)} h1.8 v1.8 h-1.8 Z `
      s2Near.appendChild(elSVG('path', { d: glints, fill: '#ffffff', opacity: 0.8 }))
    }
    // Move the caribou herd onto the open snow meadow in front of the forest so they read clearly
    herd.setAttribute('transform', 'translate(0, -6)')

    // 7. Scene 03 (Glacier Gulch)
    const s3Peaks = elSVG('g')
    buildAlpineRange(s3Peaks, {
      x0: 0, x1: 1920, baseY: 1040,
      peaks: [{ x: 240, topY: 320, halfW: 410 }, { x: 940, topY: 470, halfW: 450 }, { x: 1620, topY: 340, halfW: 420 }],
      seed: 301, litFill: 'var(--pe-mtn-lit)', shadeFill: 'var(--pe-mtn-shade)', snowFill: 'var(--pe-snow)', mistOpacity: 0.55, wrap: true,
    })
    const s3Trestle = elSVG('g')
    s3Trestle.appendChild(elSVG('line', { x1: 30, y1: 16, x2: 4, y2: 200, stroke: '#334155', 'stroke-width': 6.5 }))
    s3Trestle.appendChild(elSVG('line', { x1: 64, y1: 16, x2: 82, y2: 200, stroke: '#1e293b', 'stroke-width': 5.5 }))
    s3Trestle.appendChild(elSVG('line', { x1: 16, y1: 70, x2: 72, y2: 70, stroke: '#475569', 'stroke-width': 3.5 }))
    s3Trestle.appendChild(elSVG('line', { x1: 10, y1: 128, x2: 77, y2: 128, stroke: '#334155', 'stroke-width': 3.5 }))

    const s3Portal = elSVG('g')
    s3Portal.appendChild(elSVG('path', { d: 'M-160,184 L-160,-30 L130,0 L130,184 Z', fill: '#1e293b', stroke: '#0f172a', 'stroke-width': 2 }))
    s3Portal.appendChild(elSVG('path', { d: 'M30,174 L30,60 A48,50 0 0,1 120,60 L120,174 Z', fill: '#050811' }))
    s3Portal.appendChild(elSVG('polygon', { points: '63,6 87,6 83,26 67,26', fill: '#64748b', stroke: '#cbd5e1', 'stroke-width': 1 }))
    s3Portal.appendChild(elSVG('path', { d: 'M38,56 L42,76 L46,56 M70,52 L74,78 L78,52 M100,56 L104,72 L108,56', fill: '#bae6fd' }))

    // 7b. Scene 04 (Corkscrew Mountain Spiral)
    const sCorkBg = elSVG('g')
    // Distant flanking alpine peaks + valley mist so the central Corkscrew spire towers over them
    buildAlpineRange(sCorkBg, {
      x0: -40, x1: 1960, baseY: 1050,
      peaks: [
        { x: 130, topY: 430, halfW: 340 },
        { x: 470, topY: 560, halfW: 320 },
        { x: 1470, topY: 545, halfW: 330 },
        { x: 1810, topY: 415, halfW: 350 },
      ],
      seed: 351, litFill: 'var(--pe-mtn-lit)', shadeFill: 'var(--pe-mtn-shade)', snowFill: 'var(--pe-snow)', mistOpacity: 0.65,
    })

    // Hero Corkscrew Mountain conical alpine spire (peak at 960, 175 -> wide base 200..1720, 1080)
    const mtnG = elSVG('g')
    const leftSlopePts = '960,175 912,238 874,292 818,358 765,416 695,492 642,566 566,650 512,730 434,824 366,918 286,1008 210,1085'
    const rightSlopePts = '1710,1085 1638,1005 1564,915 1488,822 1418,732 1350,648 1282,562 1218,488 1152,415 1094,352 1044,288 1004,234 960,175'
    const ridgePts = '960,175 944,248 972,325 936,412 968,510 928,622 976,735 938,855 982,970 950,1085'

    // Base shadow silhouette of entire mountain
    mtnG.appendChild(elSVG('polygon', {
      points: `${leftSlopePts} 1710,1085 1638,1005 1564,915 1488,822 1418,732 1350,648 1282,562 1218,488 1152,415 1094,352 1044,288 1004,234`,
      style: 'fill: var(--pe-mtn-shade)',
      stroke: '#0b1526',
      'stroke-width': 2,
    }))

    // Left sunlit snow-and-granite facet
    mtnG.appendChild(elSVG('polygon', {
      points: `${leftSlopePts} 950,1085 982,970 938,855 976,735 928,622 968,510 936,412 972,325 944,248`,
      style: 'fill: var(--pe-mtn-lit)',
    }))

    // Bright moonlit snow cap & sweeping snowfields on the left ridge
    mtnG.appendChild(elSVG('polygon', {
      points: '960,175 912,238 874,292 818,358 765,416 832,432 885,375 936,412 972,325 944,248',
      fill: 'var(--pe-snow)',
      opacity: 0.94,
    }))
    mtnG.appendChild(elSVG('polygon', {
      points: '960,175 1004,234 1044,288 1082,340 1022,356 972,325 944,248',
      fill: 'var(--pe-snow)',
      opacity: 0.42,
    }))
    // Secondary snowfields down the left flank
    mtnG.appendChild(elSVG('polygon', {
      points: '765,416 695,492 642,566 566,650 660,642 745,565 820,545 885,485 832,432',
      fill: 'var(--pe-snow)',
      opacity: 0.72,
    }))
    mtnG.appendChild(elSVG('polygon', {
      points: '566,650 512,730 434,824 366,918 490,905 588,828 692,785 772,715 660,642',
      fill: 'var(--pe-snow)',
      opacity: 0.62,
    }))
    // Subtle angular granite crags on the right shadow face
    mtnG.appendChild(elSVG('polygon', {
      points: '972,325 1044,288 1152,415 1090,468 968,510 936,412',
      style: 'fill: var(--pe-mtn-shade)',
      opacity: 0.55,
    }))
    mtnG.appendChild(elSVG('polygon', {
      points: '968,510 1218,488 1350,648 1220,702 976,735 928,622',
      style: 'fill: var(--pe-mtn-shade)',
      opacity: 0.7,
    }))
    mtnG.appendChild(elSVG('polygon', {
      points: '976,735 1418,732 1564,915 1370,975 982,970 938,855',
      style: 'fill: var(--pe-mtn-shade)',
      opacity: 0.85,
    }))
    // Crisp sunlit ridge highlight line
    mtnG.appendChild(elSVG('polyline', {
      points: ridgePts,
      fill: 'none',
      stroke: 'rgba(226,240,255,0.45)',
      'stroke-width': 2.4,
    }))
    sCorkBg.appendChild(mtnG)

    // Snow-laden alpine spruces clinging to the lower mountain slopes
    const corkSlopeTrees: Array<[number, number, number]> = [
      [350, 1020, 96], [430, 995, 86], [520, 1040, 104], [640, 1055, 92],
      [1310, 1045, 96], [1425, 1025, 88], [1515, 1000, 98], [1595, 1045, 108],
      [560, 775, 58], [625, 790, 50], [1295, 765, 56], [1360, 795, 62],
      [740, 540, 40], [1185, 535, 40],
    ]
    for (const [tx, ty, th] of corkSlopeTrees) {
      buildSnowSpruce(sCorkBg, tx, ty, th, '#0d251d', '#194032', 'var(--pe-snow)', 0.78)
    }

    // Build the 3 sweeping front-side corkscrew spiral track ledges & timber trestles
    // hugging the exact mountain cone silhouette so every trestle bent anchors into rock
    const corkTiers = [
      { y: 445, halfW: 215, deg: 7.0, trestleH: 48, bentStep: 34, scale: 0.27 },
      { y: 670, halfW: 375, deg: -7.5, trestleH: 70, bentStep: 46, scale: 0.41 },
      { y: 915, halfW: 555, deg: 7.5, trestleH: 92, bentStep: 58, scale: 0.56 },
    ]
    for (const tier of corkTiers) {
      const tg = elSVG('g', { transform: `translate(960, ${tier.y}) rotate(${tier.deg})` })
      const x0 = -tier.halfW
      const x1 = tier.halfW
      // Shadow under cantilevered shelf
      tg.appendChild(elSVG('rect', {
        x: x0 - 4, y: 4, width: tier.halfW * 2 + 8, height: tier.trestleH * 0.42,
        fill: '#070d19', opacity: 0.48,
      }))
      // Timber trestle bents & diagonal X-bracing anchored into the mountain face
      for (let bx = x0 + 18; bx <= x1 - 18; bx += tier.bentStep) {
        const edgeFade = 1 - Math.pow(bx / tier.halfW, 4) * 0.45
        const bh = tier.trestleH * edgeFade
        tg.appendChild(elSVG('line', { x1: f1(bx - 5), y1: 6, x2: f1(bx - 12), y2: f1(bh), stroke: '#2c3d55', 'stroke-width': 3.2 }))
        tg.appendChild(elSVG('line', { x1: f1(bx + 5), y1: 6, x2: f1(bx + 12), y2: f1(bh), stroke: '#1c293d', 'stroke-width': 2.8 }))
        tg.appendChild(elSVG('line', { x1: f1(bx - 9), y1: f1(bh * 0.52), x2: f1(bx + 9), y2: f1(bh * 0.52), stroke: '#3f526d', 'stroke-width': 2 }))
      }
      // Track ballast deck + snow lip + rails
      tg.appendChild(elSVG('rect', { x: x0 - 6, y: -4, width: tier.halfW * 2 + 12, height: 12, rx: 2, fill: '#182436' }))
      tg.appendChild(elSVG('rect', { x: x0 - 6, y: 6, width: tier.halfW * 2 + 12, height: 3.2, fill: 'var(--pe-snow)', opacity: 0.78 }))
      tg.appendChild(elSVG('rect', { x: x0 - 6, y: -3.5, width: tier.halfW * 2 + 12, height: 2, fill: '#94a3b8', opacity: 0.85 }))
      tg.appendChild(elSVG('rect', { x: x0 - 6, y: 0.5, width: tier.halfW * 2 + 12, height: 2.2, fill: '#e2e8f0', opacity: 0.92 }))

      // Warm trackside lantern posts along the corkscrew ledge
      const lanternCount = tier.scale < 0.35 ? 5 : tier.scale < 0.5 ? 7 : 9
      for (let li = 0; li < lanternCount; li++) {
        const u = (li + 0.5) / lanternCount
        const lx = x0 + (x1 - x0) * u
        tg.appendChild(elSVG('line', { x1: f1(lx), y1: 0, x2: f1(lx), y2: -18, stroke: '#0f172a', 'stroke-width': 2 }))
        tg.appendChild(elSVG('circle', { cx: f1(lx), cy: -20, r: 9, fill: '#fbbf24', opacity: 0.22 }))
        tg.appendChild(elSVG('circle', { cx: f1(lx), cy: -20, r: 2.6, fill: '#fef08a' }))
      }

      // Subtle wrap-around rock shoulder caps at both ends so the track visually hugs behind the mountain
      for (const side of [-1, 1]) {
        const sx = side * (tier.halfW - 2)
        tg.appendChild(elSVG('path', {
          d: side === -1
            ? `M${f1(sx - 18)},16 L${f1(sx - 6)},-24 L${f1(sx + 10)},-10 L${f1(sx + 6)},16 Z`
            : `M${f1(sx + 18)},16 L${f1(sx + 6)},-24 L${f1(sx - 10)},-10 L${f1(sx - 6)},16 Z`,
          fill: side === -1 ? '#294364' : '#0f1c30',
          opacity: 0.9,
        }))
      }
      sCorkBg.appendChild(tg)
    }

    // Foreground framing spruces on far left & far right edges
    const sCorkFg = elSVG('g')
    for (const [fx, fy, fh] of [
      [40, 1085, 220], [135, 1090, 165], [1785, 1090, 170], [1885, 1085, 225],
    ]) {
      buildSnowSpruce(sCorkFg, fx, fy, fh, '#091a15', '#133126', 'var(--pe-snow)', 0.86)
    }

    // 8. Scene 05 (Frozen Ice Lake Drift)
    const ICE_TOP = 770, RAIL_Y4 = 930
    const s4Glacier = elSVG('g')
    buildAlpineRange(s4Glacier, {
      x0: 0, x1: 1920, baseY: ICE_TOP + 6,
      peaks: [{ x: 200, topY: 505, halfW: 320 }, { x: 760, topY: 555, halfW: 360 }, { x: 1320, topY: 485, halfW: 360 }, { x: 1790, topY: 540, halfW: 290 }],
      seed: 401, litFill: '#6aa6dc', shadeFill: '#1b385e', snowFill: '#f0f9ff', mistOpacity: 0.55, wrap: true,
    })
    const s4LakeBg = elSVG('g')
    s4LakeBg.appendChild(elSVG('rect', { x: 0, y: ICE_TOP, width: 1920, height: 1080 - ICE_TOP, fill: 'url(#peIceLakeGrad)' }))
    s4LakeBg.appendChild(elSVG('rect', { x: 0, y: ICE_TOP, width: 1920, height: 1080 - ICE_TOP, fill: 'url(#peIceSheen)' }))
    let glintD = ''
    for (let y = ICE_TOP + 10; y < 1070; y += 15) {
      const spread = 30 + ((y - ICE_TOP) / (1080 - ICE_TOP)) * 190
      glintD += `M${f1(1560 - spread * 0.6)},${y} H${f1(1560 + spread * 0.6)} `
    }
    s4LakeBg.appendChild(elSVG('path', { d: glintD, stroke: '#bae6fd', 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none', opacity: 0.34 }))

    const s4FarIce = elSVG('g')
    const r4f = mulberry(431)
    for (let i = 0; i < 18; i++) {
      const x = r4f() * 1920
      const y = ICE_TOP + 14 + r4f() * (RAIL_Y4 - ICE_TOP - 50)
      const depth = (y - ICE_TOP) / (RAIL_Y4 - ICE_TOP)
      const w = 60 + depth * 180 + r4f() * 80
      s4FarIce.appendChild(elSVG('ellipse', { cx: f1(x), cy: f1(y), rx: f1(w), ry: f1(1.5 + depth * 3), fill: '#e0f2fe', opacity: f1(0.12 + depth * 0.14) }))
    }

    const s4NearIce = elSVG('g', { fill: 'none', 'stroke-linecap': 'round' })
    const r4n = mulberry(444)
    for (let i = 0; i < 7; i++) {
      const x = i * 280 + r4n() * 120
      const y = RAIL_Y4 + 30 + r4n() * 100
      let d = `M${f1(x)},${f1(y)}`, cx = x, cy = y
      for (let k = 0; k < 5; k++) {
        cx += 30 + r4n() * 40
        cy += (r4n() - 0.5) * 8
        d += ` L${f1(cx)},${f1(cy)}`
      }
      s4NearIce.appendChild(elSVG('path', { d, stroke: '#0c2340', 'stroke-width': 2.2, opacity: 0.3 }))
      s4NearIce.appendChild(elSVG('path', { d, stroke: '#e0f2fe', 'stroke-width': 1, opacity: 0.45 }))
      s4NearIce.appendChild(elSVG('ellipse', { cx: f1(x + 90), cy: f1(y + 24), rx: f1(70 + r4n() * 60), ry: 5, fill: '#f0f9ff', opacity: 0.22 }))
    }

    // 9. Scene 05 (Grand Illuminated Viaduct)
    const DECK_Y = 786
    const s5Bg = elSVG('g')
    buildAlpineRange(s5Bg, {
      x0: -40, x1: 1960, baseY: 965,
      peaks: [{ x: 160, topY: 425, halfW: 360 }, { x: 640, topY: 550, halfW: 380 }, { x: 1210, topY: 530, halfW: 410 }, { x: 1750, topY: 435, halfW: 380 }],
      seed: 501, litFill: 'var(--pe-mtn-lit)', shadeFill: 'var(--pe-mtn-shade)', snowFill: 'var(--pe-snow)', mistOpacity: 0.62,
    })
    s5Bg.appendChild(elSVG('path', { d: 'M0,928 Q420,965 760,995 L0,1015 Z', style: 'fill: var(--pe-snow-shadow)' }))
    s5Bg.appendChild(elSVG('path', { d: 'M1920,924 Q1480,965 1160,995 L1920,1015 Z', style: 'fill: var(--pe-snow-shadow)' }))
    for (const [tx, ty, h] of [[85, 945, 74], [148, 954, 62], [1740, 952, 68], [1825, 944, 78]]) {
      buildSnowSpruce(s5Bg, tx, ty, h, '#0f2820', '#1a4234', 'var(--pe-snow)', 0.72)
    }
    for (const [vx, vy] of [[245, 955], [305, 962], [1560, 958], [1625, 952]]) {
      s5Bg.appendChild(elSVG('rect', { x: vx, y: vy, width: 28, height: 18, fill: '#2c1e1b' }))
      s5Bg.appendChild(elSVG('polygon', { points: `${vx - 4},${vy + 2} ${vx + 14},${vy - 11} ${vx + 32},${vy + 2}`, style: 'fill: var(--pe-snow)' }))
      s5Bg.appendChild(elSVG('rect', { x: vx + 6, y: vy + 5, width: 5, height: 6, fill: '#fde047' }))
      s5Bg.appendChild(elSVG('rect', { x: vx + 17, y: vy + 5, width: 5, height: 6, fill: '#fde047' }))
    }
    s5Bg.appendChild(elSVG('rect', { x: 0, y: 995, width: 1920, height: 85, fill: 'url(#peIceLakeGrad)' }))
    // Moonlit shimmer path + drifting river mist under the arches
    {
      const rR = mulberry(5151)
      let shimmer = ''
      for (let i = 0; i < 60; i++) {
        const sy = 1000 + rR() * 76
        const spread = 40 + (sy - 1000) * 3
        const sx = 1520 + (rR() - 0.5) * spread
        const w = 8 + rR() * 26
        shimmer += `M${f1(sx - w / 2)},${f1(sy)} H${f1(sx + w / 2)} `
      }
      s5Bg.appendChild(elSVG('path', { d: shimmer, stroke: '#e0f2fe', 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: 0.5, fill: 'none' }))
      const mist = elSVG('g', { filter: 'url(#peBloomWide)' })
      for (let i = 0; i < 6; i++) mist.appendChild(elSVG('ellipse', { cx: 160 + i * 330, cy: 1000, rx: 220, ry: 22, fill: '#bfdbfe', opacity: 0.18 }))
      s5Bg.appendChild(mist)
    }
    let riverReflD = ''
    for (let i = 0; i < 9; i++) {
      const rx = 108 + i * 212
      for (let ry = 1006; ry < 1072; ry += 11) riverReflD += `M${rx - 44},${ry} H${rx + 44} `
    }
    s5Bg.appendChild(elSVG('path', { d: riverReflD, stroke: '#fde047', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.34, fill: 'none' }))
    for (let i = 0; i < 9; i++) {
      const acx = 108 + i * 212
      s5Bg.appendChild(elSVG('path', { d: `M${acx - 74},1028 L${acx - 74},892 A74,82 0 0,1 ${acx + 74},892 L${acx + 74},1028 L${acx + 56},1028 L${acx + 56},896 A58,74 0 0,0 ${acx - 56},896 L${acx - 56},1028 Z`, fill: '#0f172a', opacity: 0.85 }))
    }
    let bridgeD = `M-40,${DECK_Y + 10} L1960,${DECK_Y + 10} L1960,1028 `
    for (let i = 8; i >= 0; i--) {
      const cx = 108 + i * 212
      bridgeD += `L${cx + 74},1028 L${cx + 74},892 A74,82 0 0,0 ${cx - 74},892 L${cx - 74},1028 `
    }
    bridgeD += 'L-40,1028 Z'
    s5Bg.appendChild(elSVG('path', { d: bridgeD, fill: 'url(#peViaductStone)', stroke: '#0f172a', 'stroke-width': 1.8 }))
    for (let i = 0; i <= 9; i++) {
      const px = i * 212 + 2
      s5Bg.appendChild(elSVG('polygon', { points: `${px - 15},${DECK_Y + 12} ${px + 15},${DECK_Y + 12} ${px + 22},1028 ${px - 22},1028`, fill: '#334155', stroke: '#1e293b', 'stroke-width': 1.2 }))
      s5Bg.appendChild(elSVG('polygon', { points: `${px + 2},${DECK_Y + 12} ${px + 15},${DECK_Y + 12} ${px + 22},1028 ${px + 4},1028`, fill: '#1e293b', opacity: 0.65 }))
      s5Bg.appendChild(elSVG('polygon', { points: `${px - 26},1028 ${px},1014 ${px + 26},1028`, fill: '#bae6fd', opacity: 0.72 }))
      if (i < 9) {
        const acx = 108 + i * 212
        s5Bg.appendChild(elSVG('path', { d: `M${acx - 78},892 A78,86 0 0,1 ${acx + 78},892`, stroke: '#7c2d26', 'stroke-width': 6.5, fill: 'none' }))
        s5Bg.appendChild(elSVG('polygon', { points: `${acx - 6},${DECK_Y + 15} ${acx + 6},${DECK_Y + 15} ${acx + 4},${DECK_Y + 29} ${acx - 4},${DECK_Y + 29}`, fill: '#cbd5e1' }))
        s5Bg.appendChild(elSVG('path', { d: `M${px + 14},${DECK_Y + 16} Q${acx},${DECK_Y + 44} ${px + 198},${DECK_Y + 16}`, stroke: '#fde047', 'stroke-width': 1.6, 'stroke-dasharray': '3 7', fill: 'none' }))
      }
    }
    s5Bg.appendChild(elSVG('rect', { x: -40, y: DECK_Y - 18, width: 2000, height: 6, fill: '#3b4a5f' }))
    for (let i = 0; i <= 9; i++) {
      const px = i * 212 + 2
      s5Bg.appendChild(elSVG('line', { x1: px, y1: DECK_Y - 14, x2: px, y2: DECK_Y - 40, stroke: '#0f172a', 'stroke-width': 2.2 }))
      s5Bg.appendChild(elSVG('circle', { cx: px, cy: DECK_Y - 42, r: 18, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
      s5Bg.appendChild(elSVG('circle', { cx: px, cy: DECK_Y - 42, r: 3.8, fill: '#fef9c3' }))
    }
    const s5Track = elSVG('g', { transform: `translate(0, ${DECK_Y}) scale(0.74)` })
    s5Track.appendChild(buildTrack(-60, 1960 / 0.74 + 60).root)
    s5Bg.appendChild(s5Track)

    const s5Fg = elSVG('g')
    s5Fg.appendChild(elSVG('rect', { x: -40, y: DECK_Y + 6, width: 2000, height: 8, fill: '#526278' }))
    s5Fg.appendChild(elSVG('rect', { x: -40, y: DECK_Y + 4, width: 2000, height: 3, style: 'fill: var(--pe-snow)' }))

    // 10. Scene 06 (North Pole Grand Station)
    const RAIL_Y6 = 953
    const s6Bg = elSVG('g')
    buildAlpineRange(s6Bg, {
      x0: -40, x1: 1960, baseY: 890,
      peaks: [{ x: 260, topY: 510, halfW: 360 }, { x: 960, topY: 560, halfW: 420 }, { x: 1580, topY: 485, halfW: 410 }],
      seed: 601, litFill: 'var(--pe-mtn-lit)', shadeFill: 'var(--pe-mtn-shade)', snowFill: 'var(--pe-snow)', mistOpacity: 0.55,
    })
    s6Bg.appendChild(elSVG('rect', { x: 1242, y: 540, width: 92, height: 380, fill: 'url(#peBrickGrad)', stroke: '#230b09', 'stroke-width': 1.8 }))
    s6Bg.appendChild(elSVG('polygon', { points: '1334,540 1358,552 1358,920 1334,920', fill: 'url(#peBrickShade)', stroke: '#1c0907', 'stroke-width': 1.4 }))
    for (let qy = 555; qy < 900; qy += 28) {
      s6Bg.appendChild(elSVG('rect', { x: 1242, y: qy, width: 10, height: 12, fill: '#cbd5e1', opacity: 0.65 }))
      s6Bg.appendChild(elSVG('rect', { x: 1324, y: qy, width: 10, height: 12, fill: '#cbd5e1', opacity: 0.65 }))
    }
    s6Bg.appendChild(elSVG('polygon', { points: '1234,542 1288,414 1342,542', fill: '#115e59', stroke: '#0f172a', 'stroke-width': 1.6 }))
    s6Bg.appendChild(elSVG('polygon', { points: '1288,414 1362,550 1342,542', fill: '#0b3d3a' }))
    s6Bg.appendChild(elSVG('path', { d: 'M1234,542 L1288,414 L1342,542 L1330,546 L1288,440 L1246,546 Z', style: 'fill: var(--pe-snow)', opacity: 0.86 }))
    s6Bg.appendChild(elSVG('circle', { cx: 1288, cy: 408, r: 6.5, fill: 'url(#peBrassGrad)' }))
    s6Bg.appendChild(elSVG('circle', { cx: 1288, cy: 598, r: 36, fill: 'url(#peWarmHalo)', opacity: 0.72 }))
    s6Bg.appendChild(elSVG('circle', { cx: 1288, cy: 598, r: 26, fill: '#fef9c3', stroke: 'url(#peBrassGrad)', 'stroke-width': 3.5 }))
    s6Bg.appendChild(elSVG('line', { x1: 1288, y1: 598, x2: 1288, y2: 579, stroke: '#1e293b', 'stroke-width': 2.6, 'stroke-linecap': 'round' }))
    s6Bg.appendChild(elSVG('line', { x1: 1288, y1: 598, x2: 1274, y2: 586, stroke: '#1e293b', 'stroke-width': 2.2, 'stroke-linecap': 'round' }))
    s6Bg.appendChild(elSVG('rect', { x: 58, y: 695, width: 1188, height: 230, fill: 'url(#peBrickGrad)', stroke: '#230b09', 'stroke-width': 1.8 }))
    for (let px = 86; px < 1230; px += 124) s6Bg.appendChild(elSVG('rect', { x: px, y: 698, width: 12, height: 220, fill: 'url(#peBrickShade)', opacity: 0.65 }))
    s6Bg.appendChild(elSVG('polygon', { points: '42,698 96,632 1212,632 1254,698', fill: '#1e293b' }))
    s6Bg.appendChild(elSVG('path', { d: 'M42,698 L1254,698', stroke: 'var(--pe-snow)', 'stroke-width': 7 }))
    s6Bg.appendChild(elSVG('polygon', { points: '545,698 650,598 755,698', fill: 'url(#peBrickGrad)', stroke: '#cbd5e1', 'stroke-width': 2 }))
    s6Bg.appendChild(elSVG('path', { d: 'M542,698 L650,595 L758,698', stroke: 'var(--pe-snow)', 'stroke-width': 6, fill: 'none' }))
    s6Bg.appendChild(elSVG('circle', { cx: 650, cy: 662, r: 22, fill: 'url(#peWinInteriorGrad)', stroke: '#451a03', 'stroke-width': 2.5 }))
    s6Bg.appendChild(elSVG('path', { d: 'M650,640 V684 M628,662 H672 M635,647 L665,677 M665,647 L635,677', stroke: '#7c2d26', 'stroke-width': 1.5 }))
    for (let wi = 0; wi < 9; wi++) {
      const wx = 104 + wi * 124
      if (wx > 565 && wx < 695) continue
      s6Bg.appendChild(elSVG('path', { d: `M${wx - 3},868 L${wx - 3},750 A31,31 0 0,1 ${wx + 59},750 L${wx + 59},868 Z`, fill: '#240b09' }))
      s6Bg.appendChild(elSVG('path', { d: `M${wx},865 L${wx},752 A28,28 0 0,1 ${wx + 56},752 L${wx + 56},865 Z`, fill: 'url(#peWinInteriorGrad)', style: 'opacity: var(--pe-win-op)', stroke: '#cbd5e1', 'stroke-width': 1.8 }))
      s6Bg.appendChild(elSVG('path', { d: `M${wx + 28},724 V865 M${wx},785 H${wx + 56} M${wx},825 H${wx + 56}`, stroke: '#451a03', 'stroke-width': 1.6 }))
    }
    s6Bg.appendChild(elSVG('polygon', { points: '36,794 1362,794 1384,815 18,815', fill: '#0f2942', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.8 }))
    {
      // Warm interior bloom spilling out of the tall arched station windows
      const sg = elSVG('g', { filter: 'url(#peBloom)' })
      for (let wi = 0; wi < 9; wi++) {
        const wx = 104 + wi * 124
        if (wx > 565 && wx < 695) continue
        sg.appendChild(elSVG('rect', { x: wx - 4, y: 730, width: 64, height: 140, rx: 28, fill: '#fbbf24', opacity: 0.38 }))
      }
      sg.appendChild(elSVG('circle', { cx: 650, cy: 662, r: 30, fill: '#fde68a', opacity: 0.6 }))
      sg.appendChild(elSVG('circle', { cx: 1288, cy: 598, r: 40, fill: '#fef3c7', opacity: 0.5 }))
      s6Bg.appendChild(sg)
    }
    s6Bg.appendChild(elSVG('line', { x1: 20, y1: 793, x2: 1380, y2: 793, stroke: 'var(--pe-snow)', 'stroke-width': 5.5 }))
    for (let cx = 110; cx <= 1310; cx += 200) {
      s6Bg.appendChild(elSVG('rect', { x: cx - 4.5, y: 815, width: 9, height: 100, fill: '#1e293b', stroke: '#475569', 'stroke-width': 1 }))
      s6Bg.appendChild(elSVG('path', { d: `M${cx - 34},815 Q${cx - 8},819 ${cx - 4},845 M${cx + 34},815 Q${cx + 8},819 ${cx + 4},845`, stroke: 'url(#peBrassGrad)', 'stroke-width': 1.8, fill: 'none' }))
      if (cx < 1300) {
        s6Bg.appendChild(elSVG('polygon', { points: `${cx + 95},828 ${cx + 105},828 ${cx + 158},932 ${cx + 42},932`, fill: 'url(#peLampCone)', style: 'opacity: var(--pe-lantern-op)' }))
        s6Bg.appendChild(elSVG('circle', { cx: cx + 100, cy: 828, r: 22, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
        s6Bg.appendChild(elSVG('circle', { cx: cx + 100, cy: 826, r: 4.5, fill: '#fef9c3' }))
      }
      s6Bg.appendChild(elSVG('circle', { cx, cy: 842, r: 9, fill: 'none', stroke: '#15803d', 'stroke-width': 3.5 }))
      s6Bg.appendChild(elSVG('circle', { cx, cy: 833, r: 2.5, fill: '#ef4444' }))
    }
    s6Bg.appendChild(elSVG('rect', { x: 536, y: 818, width: 228, height: 24, rx: 4, fill: '#0f172a', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.6 }))
    const stBoard = elSVG('text', { x: 650, y: 834, 'text-anchor': 'middle', fill: '#fef08a', 'font-family': 'Georgia, serif', 'font-size': 12, 'font-weight': 700, 'letter-spacing': 2.2 })
    stBoard.textContent = 'NORTH POLE CENTRAL'
    s6Bg.appendChild(stBoard)
    s6Bg.appendChild(elSVG('rect', { x: 0, y: 912, width: 1500, height: 30, fill: '#3b4658' }))
    s6Bg.appendChild(elSVG('rect', { x: 0, y: 910, width: 1500, height: 3, fill: '#cbd5e1', opacity: 0.6 }))
    s6Bg.appendChild(elSVG('path', { d: 'M1380,930 Q1650,912 1920,936 L1920,1080 L1340,1080 Z', style: 'fill: var(--pe-snow-mid)' }))
    const s6Track = elSVG('g', { transform: `translate(0, ${RAIL_Y6}) scale(0.96)` })
    s6Track.appendChild(buildTrack(-40, 1480 / 0.96).root)
    s6Bg.appendChild(s6Track)
    const buf = elSVG('g', { transform: `translate(1486, ${RAIL_Y6})` })
    buf.appendChild(elSVG('path', { d: 'M-22,2 L-4,-30 L10,2', stroke: 'url(#peBrassGrad)', 'stroke-width': 4.5, fill: 'none' }))
    buf.appendChild(elSVG('rect', { x: -14, y: -34, width: 18, height: 10, rx: 2, fill: '#b91c1c', stroke: '#fde047', 'stroke-width': 1 }))
    buf.appendChild(elSVG('circle', { cx: -5, cy: -40, r: 4, fill: '#ef4444' }))
    buf.appendChild(elSVG('circle', { cx: -5, cy: -40, r: 12, fill: 'url(#peWarmHalo)', opacity: 0.5 }))
    s6Bg.appendChild(buf)

    // Scene 06 Foreground platform & snow strip (the colossal golden movie tree is baked on Canvas in s6MovieTree)
    const s6Tree = elSVG('g')
    s6Tree.appendChild(elSVG('rect', { x: 0, y: RAIL_Y6 + 16, width: 1520, height: 26, fill: '#526074' }))
    s6Tree.appendChild(elSVG('rect', { x: 0, y: RAIL_Y6 + 14, width: 1520, height: 4, fill: '#fde047', opacity: 0.55 }))
    s6Tree.appendChild(elSVG('rect', { x: 0, y: RAIL_Y6 + 42, width: 1920, height: 100, fill: 'url(#peGroundSnow)' }))
    s6Tree.appendChild(elSVG('rect', { x: 0, y: RAIL_Y6 + 42, width: 1920, height: 100, fill: 'url(#peGroundShade)', opacity: 0.7 }))
    s6Tree.appendChild(elSVG('rect', { x: 0, y: RAIL_Y6 + 41, width: 1920, height: 2.5, fill: '#ffffff', opacity: 0.45 }))
    {
      const warm = elSVG('g', { filter: 'url(#peBloomWide)' })
      for (let cx = 210; cx <= 1310; cx += 200) warm.appendChild(elSVG('ellipse', { cx, cy: RAIL_Y6 + 30, rx: 90, ry: 10, fill: '#fbbf24', opacity: 0.4 }))
      s6Tree.appendChild(warm)
      const rS = mulberry(6161)
      let glints = ''
      for (let i = 0; i < 80; i++) glints += `M${f1(rS() * 1920)},${f1(RAIL_Y6 + 48 + rS() * 80)} h1.7 v1.7 h-1.7 Z `
      s6Tree.appendChild(elSVG('path', { d: glints, fill: '#ffffff', opacity: 0.7 }))
    }

    const results = await Promise.all([
      bake(skyNode, themeCss, [0, 0, 1920, 1080]),
      bake(glowNode, themeCss, [0, 0, 1920, 480]),
      bake(aurANode, themeCss, [-100, -40, 2120, 520]),
      bake(aurBNode, themeCss, [-60, -40, 2040, 480]),
      bake(sleighNode, themeCss, [-10, -20, 220, 60]),
      bake(trainConsist.root, themeCss, TRAIN_VB),
      bake(trainGlowNode, themeCss, GLOW_VB),
      bake(s1Bg, themeCss, [0, 0, 1920, 1080]),
      bake(s1Fg, themeCss, [0, 950, 1920, 130]),
      bake(s2Far, themeCss, [0, 440, 1920, 460]),
      bake(s2Forest, themeCss, [0, 730, 1920, 200]),
      bake(s2Poles, themeCss, [-20, 780, 440, 180]),
      bake(s2Near, themeCss, [0, 960, 1920, 120]),
      bake(s3Peaks, themeCss, [0, 280, 1920, 800]),
      bake(s3Trestle, themeCss, [0, 0, 130, 320]),
      bake(s3Portal, themeCss, [-170, -40, 310, 230]),
      bake(sCorkBg, themeCss, [0, 0, 1920, 1080]),
      bake(sCorkFg, themeCss, [0, 760, 1920, 320]),
      bake(s4Glacier, themeCss, [0, 440, 1920, 360]),
      bake(s4LakeBg, themeCss, [0, 770, 1920, 310]),
      bake(s4FarIce, themeCss, [0, 770, 1920, 200]),
      bake(s4NearIce, themeCss, [0, 920, 1920, 160]),
      bake(s5Bg, themeCss, [0, 0, 1920, 1080]),
      bake(s5Fg, themeCss, [0, 780, 1920, 24]),
      bake(s6Bg, themeCss, [0, 0, 1920, 1080]),
      bake(s6Tree, themeCss, [0, 950, 1920, 130]),
    ])

    if (destroyed || myGen !== bakeGen) return
    assets.grade = buildGradeCanvas(st.phase, renderScale)
    assets.s6MovieTree = buildMovieChristmasTreeCanvas(st.phase, renderScale)
    ;[
      assets.skyBase,
      assets.auroraGlow,
      assets.auroraA,
      assets.auroraB,
      assets.sleigh,
      assets.train,
      assets.trainGlow,
      assets.s1Bg,
      assets.s1Fg,
      assets.s2Far,
      assets.s2Forest,
      assets.s2Poles,
      assets.s2Near,
      assets.s3Peaks,
      assets.s3Trestle,
      assets.s3Portal,
      assets.sCorkBg,
      assets.sCorkFg,
      assets.s4Glacier,
      assets.s4LakeBg,
      assets.s4FarIce,
      assets.s4NearIce,
      assets.s5Bg,
      assets.s5Fg,
      assets.s6Bg,
      assets.s6Tree,
    ] = results
  }

  void bakeAllAssets(dynState)

  // =========================================================================
  // 2. STEAM + SPARK POOLS (zero-allocation 2D canvas particles)
  // =========================================================================
  interface CloudPuff {
    active: boolean
    gold: boolean
    x: number
    y: number
    vx: number
    vy: number
    s0: number
    s1: number
    rot: number
    vrot: number
    age: number
    life: number
  }
  interface SparkDot {
    active: boolean
    x: number
    y: number
    vx: number
    vy: number
    age: number
    life: number
    ice: boolean
  }

  const whitePool: CloudPuff[] = Array.from({ length: 24 }, () => ({ active: false, gold: false, x: 0, y: 0, vx: 0, vy: 0, s0: 0.4, s1: 1.8, rot: 0, vrot: 0, age: 0, life: 1.8 }))
  const goldPool: CloudPuff[] = Array.from({ length: 10 }, () => ({ active: false, gold: true, x: 0, y: 0, vx: 0, vy: 0, s0: 0.4, s1: 1.8, rot: 0, vrot: 0, age: 0, life: 1.8 }))
  const allPuffs = [...whitePool, ...goldPool]
  const sparkPool: SparkDot[] = Array.from({ length: 28 }, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0.7, ice: false }))

  const spawnSteam = (x: number, y: number, vx: number, vy: number, s0 = 0.42, s1 = 1.9, life = 1.9, isGold = false) => {
    const slot = (isGold ? goldPool : whitePool).find((p) => !p.active)
    if (!slot) return
    Object.assign(slot, { active: true, x, y, vx, vy, s0, s1, life, age: 0, rot: (Math.random() - 0.5) * 0.7, vrot: (Math.random() - 0.5) * 0.45 })
  }
  const spawnSpark = (x: number, y: number, vx: number, vy: number, ice = false) => {
    const slot = sparkPool.find((s) => !s.active)
    if (!slot) return
    Object.assign(slot, { active: true, x, y, vx, vy, age: 0, life: ice ? 0.9 : 0.6, ice })
  }
  const clearParticles = () => {
    for (const p of allPuffs) p.active = false
    for (const s of sparkPool) s.active = false
  }
  const gold = () => dynState.choresAllDone && Math.random() < 0.5

  const drawTrainAt = (
    c: CanvasRenderingContext2D,
    originX: number,
    originY: number,
    scale: number,
    rotateDeg: number,
    trainX: number,
    distPx: number,
    doorsOpen = false,
  ) => {
    if (!assets.train) return
    c.save()
    c.translate(originX, originY)
    if (rotateDeg !== 0) c.rotate((rotateDeg * Math.PI) / 180)
    c.scale(scale, scale)
    c.translate(trainX, 0)
    c.drawImage(assets.train, TRAIN_VB[0], TRAIN_VB[1], TRAIN_VB[2], TRAIN_VB[3])
    if (doorsOpen) {
      c.fillStyle = '#fde68a'
      for (const dx of DOOR_LOCAL_X) {
        c.fillRect(dx - 8, -74, 16, 48)
      }
    }
    drawBerkshireValveGear(c, distPx)
    drawTrainGlow(c)
    c.restore()
  }

  const drawTrainGlow = (c: CanvasRenderingContext2D) => {
    if (!assets.trainGlow) return
    const prevOp = c.globalCompositeOperation
    const prevA = c.globalAlpha
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = prevA * (GLOW_STRENGTH[dynState.phase] ?? 0.8)
    c.drawImage(assets.trainGlow, GLOW_VB[0], GLOW_VB[1], GLOW_VB[2], GLOW_VB[3])
    c.globalCompositeOperation = prevOp
    c.globalAlpha = prevA
  }

  const toScreen = (originX: number, originY: number, scale: number, rotateDeg: number, lx: number, ly: number, trainX: number): [number, number] => {
    const sx = (trainX + lx) * scale
    const sy = ly * scale
    if (rotateDeg === 0) return [originX + sx, originY + sy]
    const rad = (rotateDeg * Math.PI) / 180
    return [originX + sx * Math.cos(rad) - sy * Math.sin(rad), originY + sx * Math.sin(rad) + sy * Math.cos(rad)]
  }

  // Passenger rosters for Scene 01 (boarding) & Scene 06 (disembarking)
  const s1Kids: CanvasPassenger[] = [
    { coatColor: '#1d4ed8', scarfColor: '#93c5fd', hatColor: '#5c3317', scale: 1.0, hasGift: false, isChild: true, door: 1, offset: 110, dy: 46, delay: 0.4 },
    { coatColor: '#be123c', scarfColor: '#fde047', hatColor: '#881337', scale: 1.0, hasGift: true, isChild: true, door: 1, offset: 165, dy: 56, delay: 1.7 },
    { coatColor: '#047857', scarfColor: '#fca5a5', hatColor: '#064e3b', scale: 1.0, hasGift: false, isChild: true, door: 2, offset: 110, dy: 46, delay: 3.0 },
    { coatColor: '#b45309', scarfColor: '#fef3c7', hatColor: '#78350f', scale: 1.0, hasGift: true, isChild: true, door: 2, offset: 165, dy: 56, delay: 4.3 },
  ]
  const s6Pax: CanvasPassenger[] = [
    { coatColor: '#991b1b', scarfColor: '#fde047', hatColor: '#7f1d1d', scale: 1.04, hasGift: true, isChild: false, door: 2, offset: 1498, dy: 28, delay: 0.35 },
    { coatColor: '#1d4ed8', scarfColor: '#f8fafc', hatColor: '#1e3a8a', scale: 0.86, hasGift: false, isChild: true, door: 1, offset: 1517, dy: 36, delay: 1.5 },
    { coatColor: '#065f46', scarfColor: '#fb7185', hatColor: '#047857', scale: 1.02, hasGift: false, isChild: false, door: 2, offset: 1536, dy: 28, delay: 2.65 },
    { coatColor: '#7c2d12', scarfColor: '#fde68a', hatColor: '#451a03', scale: 1.0, hasGift: true, isChild: false, door: 1, offset: 1555, dy: 36, delay: 3.8 },
    { coatColor: '#be185d', scarfColor: '#f8fafc', hatColor: '#831843', scale: 0.86, hasGift: false, isChild: true, door: 2, offset: 1574, dy: 28, delay: 4.95 },
    { coatColor: '#334155', scarfColor: '#38bdf8', hatColor: '#0f172a', scale: 1.04, hasGift: false, isChild: false, door: 1, offset: 1593, dy: 36, delay: 6.1 },
  ]

  // All-red North Pole elf crowd (22 on Android Mali-G52, 28 on desktop) sorted back-to-front by dy
  const elfReds = ['#dc2626', '#b91c1c', '#c81e1e', '#991b1b']
  const marchCount = isAndroid ? 17 : 22
  const elfRnd = mulberry(6543)
  const s6Elves: NorthPoleElf[] = [
    ...Array.from({ length: marchCount }, (_, i) => {
      const backRow = i % 2 === 0
      const spacing = 1180 / marchCount
      const offsetFromFront = -18 - i * spacing + (elfRnd() - 0.5) * 24
      const dy = backRow ? 29 + elfRnd() * 8 : 42 + elfRnd() * 11
      const red = elfReds[i % elfReds.length]
      const hatRed = elfReds[(i + 1) % elfReds.length]
      return {
        offsetFromFront,
        dy,
        tunicColor: red,
        hatColor: hatRed,
        scale: backRow ? 0.86 + elfRnd() * 0.1 : 0.96 + elfRnd() * 0.12,
        hasLantern: i % 3 === 0,
        phaseOffset: elfRnd() * Math.PI * 2,
      }
    }),
    // Welcoming greeter elves gathered beside the giant golden Christmas tree
    ...[
      { fixedX: 1442, dy: 34, scale: 0.92, hasLantern: true },
      { fixedX: 1476, dy: 45, scale: 1.04, hasLantern: true },
      { fixedX: 1510, dy: 38, scale: 0.96, hasLantern: false },
      { fixedX: 1546, dy: 50, scale: 1.06, hasLantern: true },
      { fixedX: 1796, dy: 44, scale: 1.0, hasLantern: true },
      ...(isAndroid ? [] : [{ fixedX: 1838, dy: 52, scale: 1.05, hasLantern: false }]),
    ].map((g, i) => ({
      offsetFromFront: 0,
      dy: g.dy,
      tunicColor: elfReds[i % elfReds.length],
      hatColor: elfReds[(i + 2) % elfReds.length],
      scale: g.scale,
      hasLantern: g.hasLantern,
      phaseOffset: 0.7 + i * 1.15,
      isGreeter: true,
      fixedX: g.fixedX,
    })),
  ].sort((a, b) => a.dy - b.dy)

  // Animated caribou herd definitions for Scene 02 (both midground ridge and prominent foreground meadow)
  const s2MidCaribou = [
    { baseX: 280, y: 904, scale: 0.8, speed: 34, facingRight: true, phase: 0.4 },
    { baseX: 520, y: 908, scale: 0.74, speed: 28, facingRight: true, phase: 2.1 },
    { baseX: 1120, y: 902, scale: 0.82, speed: 32, facingRight: false, phase: 1.2 },
    { baseX: 1680, y: 906, scale: 0.78, speed: 36, facingRight: true, phase: 3.8 },
  ]
  const s2ForeCaribou = [
    { baseX: 240, y: 1032, scale: 1.28, speed: 58, facingRight: true, phase: 0.0 },
    { baseX: 510, y: 1018, scale: 1.08, speed: 52, facingRight: true, phase: 1.6 },
    { baseX: 820, y: 1044, scale: 1.36, speed: 64, facingRight: true, phase: 3.1 },
    { baseX: 1180, y: 1024, scale: 1.16, speed: 54, facingRight: true, phase: 4.5 },
    { baseX: 1490, y: 1038, scale: 1.24, speed: 60, facingRight: true, phase: 2.4 },
    { baseX: 1790, y: 1020, scale: 1.12, speed: 56, facingRight: true, phase: 5.2 },
  ]

  // Live shimmering 4-point optical diffraction cross-stars across the movie Christmas tree
  const s6TreeTwinkles = Array.from({ length: isAndroid ? 28 : 48 }, (_, i) => {
    const r = mulberry(9100 + i * 17)
    const f = Math.pow(r(), 0.72)
    const y = 415 + f * 595
    const maxW = 10 + Math.pow(f, 0.92) * 174
    const x = 1655 + (r() * 2 - 1) * maxW
    return { x, y, r: 2.0 + r() * 2.6, arm: 10 + r() * 18, w: 2.0 + r() * 3.6, ph: r() * Math.PI * 2 }
  })

  // =========================================================================
  // 3. PER-SCENE STATE & CANVAS RENDERERS
  // =========================================================================
  let sceneElapsed = 0
  let s1PrevX = -CONSIST_FRONT_X - 80, s1Dist = 0, s1SteamAcc = 0
  let s2Dist = 0, s2LastChuff = 0
  let s3Dist = 0, s3FxAcc = 0
  let sCorkTime = 1.6, sCorkFxAcc = 0
  let s4Dist = 0, s4FxAcc = 0, s4Completed = false
  let s5X = 1190 / 0.74 - CONSIST_FRONT_X, s5PuffAcc = 0
  let s6PrevX = -CONSIST_FRONT_X - 80, s6Dist = 0, s6SteamAcc = 0

  const onEnterScene = (idx: number) => {
    if (idx === 0) s1PrevX = -CONSIST_FRONT_X - 80
    if (idx === 3) {
      sCorkTime = 1.6
      sCorkFxAcc = 0
    }
    if (idx === 4) {
      s4Completed = false
      s4FxAcc = 0
    }
    if (idx === 5) s5X = 1190 / 0.74 - CONSIST_FRONT_X
    if (idx === 6) s6PrevX = -CONSIST_FRONT_X - 80
  }

  // Live twinkling hero stars + occasional shooting stars (night/dusk only)
  const twinkleRnd = mulberry(4242)
  const twinkles = Array.from({ length: isAndroid ? 22 : 40 }, () => ({
    x: 20 + twinkleRnd() * 1880,
    y: 14 + Math.pow(twinkleRnd(), 1.4) * 560,
    r: 1 + twinkleRnd() * 1.6,
    w: 0.8 + twinkleRnd() * 2.4,
    ph: twinkleRnd() * Math.PI * 2,
  }))
  let meteorT = -1, meteorNext = 6, meteorX = 0, meteorY = 0, meteorAng = 0, meteorStart = 0
  const drawTwinkleAndMeteors = (c: CanvasRenderingContext2D, tSec: number) => {
    const op = dynState.phase === 'night' ? 1 : dynState.phase === 'dusk' || dynState.phase === 'dawn' ? 0.55 : 0
    if (op <= 0) return
    c.save()
    c.fillStyle = '#ffffff'
    for (const s of twinkles) {
      const k = 0.5 + 0.5 * Math.sin(tSec * s.w + s.ph)
      const a = op * k * k * k
      if (a < 0.04) continue
      c.globalAlpha = a
      const len = s.r * 4.2
      c.fillRect(s.x - len, s.y - 0.5, len * 2, 1)
      c.fillRect(s.x - 0.5, s.y - len, 1, len * 2)
      c.beginPath()
      c.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      c.fill()
    }
    // Shooting star
    if (meteorT < 0 && tSec > meteorNext) {
      meteorT = 0
      meteorStart = tSec
      meteorX = 300 + Math.random() * 1200
      meteorY = 60 + Math.random() * 180
      meteorAng = 0.32 + Math.random() * 0.3
    }
    if (meteorT >= 0) {
      meteorT = tSec - meteorStart
      const life = 1.1
      const p = meteorT / life
      if (p >= 1) {
        meteorT = -1
        meteorNext = tSec + 8 + Math.random() * 12
      } else {
        const dist = p * 520
        const hx = meteorX + Math.cos(meteorAng) * dist
        const hy = meteorY + Math.sin(meteorAng) * dist
        const tail = 150 * Math.sin(p * Math.PI)
        const tx = hx - Math.cos(meteorAng) * tail
        const ty = hy - Math.sin(meteorAng) * tail
        const grd = c.createLinearGradient(tx, ty, hx, hy)
        grd.addColorStop(0, 'rgba(255,255,255,0)')
        grd.addColorStop(1, 'rgba(255,255,255,0.95)')
        c.globalAlpha = op * Math.sin(p * Math.PI)
        c.strokeStyle = grd
        c.lineWidth = 2
        c.lineCap = 'round'
        c.beginPath()
        c.moveTo(tx, ty)
        c.lineTo(hx, hy)
        c.stroke()
        c.beginPath()
        c.arc(hx, hy, 2.2, 0, Math.PI * 2)
        c.fill()
      }
    }
    c.restore()
  }

  // Three-depth parallax snowfall: distant dust, mid flakes, and soft out-of-focus foreground bokeh
  const snowFar = makeFlakes(isAndroid ? 45 : 120, 1, 1.9, 22, 40, 0.35, 0.65, 11)
  const snowMid = makeFlakes(isAndroid ? 32 : 60, 2.2, 3.6, 48, 78, 0.55, 0.85, 23)
  const snowNear = makeFlakes(isAndroid ? 6 : 12, 8, 15, 110, 160, 0.18, 0.32, 37)
  const SCENE_WIND = [-14, -95, -80, -18, -70, -20, -12]
  const drawSnowfall = (c: CanvasRenderingContext2D, dt: number, tSec: number) => {
    const sprite = getFlakeSprite()
    if (!sprite) return
    const wind = SCENE_WIND[activeIdx] ?? -14
    c.save()
    const layers: Array<[SnowFlake[], number]> = [[snowFar, 0.45], [snowMid, 0.8], [snowNear, 1.4]]
    for (const [list, depth] of layers) {
      for (const f of list) {
        f.y += f.vy * dt
        f.x += (wind * depth + Math.sin(tSec * 0.7 + f.ph) * f.sway) * dt
        if (f.y > 1100) {
          f.y = -20
          f.x = Math.random() * 1920
        }
        if (f.x < -30) f.x += 1980
        else if (f.x > 1950) f.x -= 1980
        c.globalAlpha = f.a
        const d = f.r * 2
        c.drawImage(sprite, f.x - f.r, f.y - f.r, d, d)
      }
    }
    c.restore()
  }

  const drawSkyAndAurora = (c: CanvasRenderingContext2D, tSec: number) => {
    if (assets.skyBase) {
      c.drawImage(assets.skyBase, 0, 0, 1920, 1080)
    } else {
      c.fillStyle = '#081329'
      c.fillRect(0, 0, 1920, 1080)
    }

    const auroraOp = dynState.phase === 'night' ? 0.88 : dynState.phase === 'dusk' || dynState.phase === 'dawn' ? 0.46 : 0
    if (auroraOp > 0.01) {
      if (!isAndroid && assets.auroraGlow) {
        c.save()
        c.globalAlpha = auroraOp * (0.68 + Math.sin(tSec * 0.45) * 0.18)
        c.drawImage(assets.auroraGlow, 0, 0, 1920, 480)
        c.restore()
      }
      if (assets.auroraA) {
        const dx = Math.sin(tSec * 0.35) * 44
        const dy = Math.cos(tSec * 0.35) * 7
        c.save()
        c.globalAlpha = auroraOp * (0.9 + Math.sin(tSec * 0.35) * 0.1)
        c.drawImage(assets.auroraA, -100 + dx, -40 + dy, 2120, 520)
        c.restore()
      }
      if (!isAndroid && assets.auroraB) {
        const dx = -Math.sin(tSec * 0.26 + 1.4) * 40
        const dy = Math.sin(tSec * 0.26) * 7
        c.save()
        c.globalAlpha = auroraOp * (0.82 + Math.cos(tSec * 0.26) * 0.12)
        c.drawImage(assets.auroraB, -60 + dx, -40 + dy, 2040, 480)
        c.restore()
      }
    }

    drawTwinkleAndMeteors(c, tSec)

    if (dynState.isEve && assets.sleigh) {
      const p = (tSec % 28) / 28
      const sx = -260 + p * 2440
      const sy = 160 - p * 60 + Math.sin(p * Math.PI * 2) * 18
      c.save()
      c.translate(sx, sy)
      c.scale(0.92, 0.92)
      c.drawImage(assets.sleigh, -10, -20, 220, 60)
      c.restore()
    }
  }

  const drawSparkleList = (
    c: CanvasRenderingContext2D,
    list: CanvasSparkle[],
    tSec: number,
    offsets?: Partial<Record<NonNullable<CanvasSparkle['layer']>, number>>,
  ) => {
    if (!dynState.choresAllDone) return
    c.save()
    for (const sp of list) {
      const layer = sp.layer ?? 'static'
      let x = sp.x
      if (layer !== 'static' && offsets && offsets[layer] !== undefined) {
        x += offsets[layer]!
        if (sp.wrap) {
          x = ((x % sp.wrap) + sp.wrap) % sp.wrap
        }
      }
      if (x < -20 || x > 1940) continue
      drawCanvasSparkle(c, x, sp.y, sp.r, sp.fill, tSec, sp.dur, sp.del)
    }
    c.restore()
  }

  const renderActiveScene = (c: CanvasRenderingContext2D, dt: number, tSec: number, elapsed: number) => {
    if (activeIdx === 0) {
      // SCENE 01 — 11:55 PM HOMETOWN PICKUP
      const S = 0.86, RAIL_Y = 952
      const START = -CONSIST_FRONT_X - 80
      const STOP = 1480 / S - CONSIST_FRONT_X
      const END = 1960 / S - CONSIST_REAR_X + 40
      const T_ARRIVE = 6.5, T_BOARD = 11, T_DEPART = 6.5, CYCLE = T_ARRIVE + T_BOARD + T_DEPART + 2
      const cyc = elapsed % CYCLE
      let x = START, moving = true
      if (cyc < T_ARRIVE) x = START + (STOP - START) * easeOutCubic(cyc / T_ARRIVE)
      else if (cyc < T_ARRIVE + T_BOARD) { x = STOP; moving = false }
      else if (cyc < T_ARRIVE + T_BOARD + T_DEPART) x = STOP + (END - STOP) * easeInCubic((cyc - T_ARRIVE - T_BOARD) / T_DEPART)
      else { x = END; moving = false }

      const dx = cyc < 0.08 ? 0 : Math.abs(x - s1PrevX)
      s1PrevX = x
      s1Dist += dx
      const vel = dt > 0 ? (dx * S) / dt : 0

      if (assets.s1Bg) c.drawImage(assets.s1Bg, 0, 0, 1920, 1080)
      if (dynState.choresAllDone) {
        c.save()
        for (const [bx, by, col] of s1HouseBulbs) {
          c.fillStyle = col
          c.beginPath()
          c.arc(bx, by, 2.3, 0, Math.PI * 2)
          c.fill()
        }
        c.restore()
        drawSparkleList(c, s1Sparkles, tSec)
      }
      drawTrainAt(c, 0, RAIL_Y, S, 0, x, s1Dist, !moving && x === STOP)
      if (assets.s1Fg) c.drawImage(assets.s1Fg, 0, 950, 1920, 130)

      const tBoard = !moving && x === STOP ? cyc - T_ARRIVE : -1
      for (const k of s1Kids) {
        const [doorX] = toScreen(0, RAIL_Y, S, 0, DOOR_LOCAL_X[k.door], 0, x)
        drawBoarderCanvas(c, k, tBoard, tSec, doorX, RAIL_Y, 4.4)
      }

      s1SteamAcc += dt
      const [sx, sy] = toScreen(0, RAIL_Y, S, 0, STACK_LOCAL[0], STACK_LOCAL[1], x)
      if (moving && s1SteamAcc > 0.14) {
        s1SteamAcc = 0
        spawnSteam(sx, sy, -30 - vel * 0.35, -52 - Math.random() * 18, 0.38, 1.85, 2.1, gold())
        const [cx, cy] = toScreen(0, RAIL_Y, S, 0, CYLINDER_LOCAL[0], CYLINDER_LOCAL[1], x)
        if (cyc > T_ARRIVE + T_BOARD - 0.5) spawnSteam(cx, cy, 45 + Math.random() * 45, -14, 0.45, 1.65, 1.5, false)
      } else if (!moving && x === STOP && s1SteamAcc > 0.32) {
        s1SteamAcc = 0
        spawnSteam(sx, sy, -10 + (Math.random() - 0.5) * 14, -46 - Math.random() * 14, 0.38, 1.8, 2.5, gold())
      }
    } else if (activeIdx === 1) {
      // SCENE 02 — CARIBOU FOREST RUN
      const S = 1.0, RAIL_Y = 955, TRAIN_X = 1560 - CONSIST_FRONT_X
      s2Dist += 265 * dt
      drawTiledX(c, assets.s2Far, -(s2Dist * 0.08), 1920, 440, 460)
      const forestOff = -(s2Dist * 0.4)
      drawTiledX(c, assets.s2Forest, forestOff, 1920, 730, 200)
      drawSparkleList(c, s2Sparkles, tSec, { forest: forestOff })

      // Snow embankment
      c.fillStyle = dynState.phase === 'day' ? '#d4e4f4' : dynState.phase === 'night' ? '#7d9bc0' : '#9db3cd'
      c.beginPath()
      c.moveTo(0, 912); c.quadraticCurveTo(520, 898, 1080, 910); c.lineTo(1920, 906); c.lineTo(1920, 1080); c.lineTo(0, 1080); c.closePath()
      c.fill()
      // Midground caribou herd trotting along the snow meadow behind the tracks
      const isNightS2 = dynState.phase === 'night'
      for (const cb of s2MidCaribou) {
        const cx = (((cb.baseX - s2Dist * 0.42 + (cb.facingRight ? tSec * cb.speed : -tSec * cb.speed)) % 2120) + 2120) % 2120 - 100
        drawCaribouCanvas(c, cx, cb.y, cb.scale, tSec * 6.8 + cb.phase, cb.facingRight, isNightS2)
      }
      drawTiledX(c, assets.s2Poles, -(s2Dist * 0.85), 400, 780, 180)

      // Track + scrolling ties + live train
      c.save()
      c.translate(0, RAIL_Y)
      drawRails(c, -40, 1980, true)
      drawScrollingTies(c, -40, 1980, -s2Dist, 34)
      drawNearRail(c, -40, 1980)
      c.restore()
      drawTrainAt(c, 0, RAIL_Y, S, 0, TRAIN_X, s2Dist)
      drawTiledX(c, assets.s2Near, -(s2Dist * 1.35), 1920, 960, 120)

      // Prominent foreground caribou herd bounding across the snowy meadow in front of the tracks
      for (const cb of s2ForeCaribou) {
        const cx = (((cb.baseX - s2Dist * 0.58 + tSec * cb.speed) % 2200) + 2200) % 2200 - 140
        drawCaribouCanvas(c, cx, cb.y, cb.scale, tSec * 8.2 + cb.phase, cb.facingRight, isNightS2)
      }

      const chuff = Math.floor(s2Dist / 36)
      if (chuff !== s2LastChuff) {
        s2LastChuff = chuff
        const [sx, sy] = toScreen(0, RAIL_Y, S, 0, STACK_LOCAL[0], STACK_LOCAL[1], TRAIN_X)
        spawnSteam(sx, sy, -170 - Math.random() * 45, -56 - Math.random() * 22, 0.42, 1.95, 1.9, gold())
        if (Math.random() < 0.4) spawnSpark(sx - 6, sy + 4, -195 - Math.random() * 65, -75 - Math.random() * 40)
      }
    } else if (activeIdx === 2) {
      // SCENE 03 — GLACIER GULCH CLIFF GRADE
      const S = 0.9, ANGLE = 8, ORIGIN_X = 960, ORIGIN_Y = 880
      const TRAIN_X = 560 / S - CONSIST_FRONT_X
      s3Dist += 235 * dt
      const peaksOff = -(s3Dist * 0.07)
      drawTiledX(c, assets.s3Peaks, peaksOff, 1920, 280, 800)
      drawSparkleList(c, s3Sparkles.filter((s) => s.layer === 'peaks'), tSec, { peaks: peaksOff })

      // Tilted ledge (single solid backdrop — zero tile seams!) + scrolling trestle + track
      c.save()
      c.translate(ORIGIN_X, ORIGIN_Y)
      c.rotate((ANGLE * Math.PI) / 180)
      const isDayLedge = dynState.phase === 'day'
      const ledgeGrad = c.createLinearGradient(0, 14, 0, 354)
      ledgeGrad.addColorStop(0, isDayLedge ? '#5f7a98' : '#22324b')
      ledgeGrad.addColorStop(0.35, isDayLedge ? '#465f7c' : '#152236')
      ledgeGrad.addColorStop(1, isDayLedge ? '#2a3d55' : '#070e1b')
      c.fillStyle = ledgeGrad
      c.fillRect(-1500, 14, 3000, 340)
      // Granite strata bands scrolling with the cliff
      c.strokeStyle = 'rgba(148,163,184,0.10)'
      c.lineWidth = 2
      c.beginPath()
      const strataShift = ((-s3Dist * S * 0.98) % 260 + 260) % 260
      for (let sx = -1560 + strataShift; sx <= 1500; sx += 260) {
        c.moveTo(sx, 60); c.quadraticCurveTo(sx + 80, 82, sx + 200, 70)
        c.moveTo(sx + 60, 150); c.quadraticCurveTo(sx + 150, 170, sx + 250, 156)
        c.moveTo(sx + 20, 240); c.quadraticCurveTo(sx + 120, 262, sx + 230, 248)
      }
      c.stroke()
      c.fillStyle = 'rgba(216,230,246,0.55)'
      c.fillRect(-1500, 16, 3000, 5)
      c.fillStyle = 'rgba(2,6,17,0.35)'
      c.fillRect(-1500, 21, 3000, 10)
      const trestleShift = ((-s3Dist * S) % 130 + 130) % 130
      if (assets.s3Trestle) {
        for (let tx = -1430 + trestleShift; tx <= 1430; tx += 130) {
          c.drawImage(assets.s3Trestle, Math.round(tx), 0, 130, 320)
        }
      }
      if (dynState.choresAllDone) {
        // Solid thin golden catenary wire + discrete bulbs (zero dashed-line moire/blinking!)
        c.strokeStyle = 'rgba(253,224,71,0.52)'
        c.lineWidth = 1.4
        c.beginPath()
        for (let tx = -1300 + trestleShift; tx <= 1300; tx += 130) {
          c.moveTo(tx + 12, 22)
          c.quadraticCurveTo(tx + 72, 44, tx + 132, 22)
        }
        c.stroke()
        c.fillStyle = '#fef08a'
        for (let tx = -1300 + trestleShift; tx <= 1300; tx += 130) {
          c.beginPath()
          c.arc(tx + 12, 22, 2.4, 0, Math.PI * 2)
          c.arc(tx + 42, 30, 2.0, 0, Math.PI * 2)
          c.arc(tx + 72, 33, 2.4, 0, Math.PI * 2)
          c.arc(tx + 102, 30, 2.0, 0, Math.PI * 2)
          c.fill()
        }
        for (const sp of s3Sparkles) {
          if (sp.layer === 'trestle') drawCanvasSparkle(c, sp.x + trestleShift, sp.y, sp.r, sp.fill, tSec, sp.dur, sp.del)
        }
      }
      c.scale(S, S)
      drawRails(c, -1300 / S, 1300 / S, true)
      drawScrollingTies(c, -1300 / S, 1300 / S, -s3Dist, 38)
      drawNearRail(c, -1300 / S, 1300 / S)
      c.restore()

      drawTrainAt(c, ORIGIN_X, ORIGIN_Y, S, ANGLE, TRAIN_X, s3Dist)

      // Flat Top Tunnel portal + icicle sparkles
      c.save()
      c.translate(ORIGIN_X, ORIGIN_Y)
      c.rotate((ANGLE * Math.PI) / 180)
      c.translate(-1010, -170)
      if (assets.s3Portal) c.drawImage(assets.s3Portal, -170, -40, 310, 230)
      if (dynState.choresAllDone) {
        drawCanvasSparkle(c, 42, 74, 11.5, '#e0f2fe', tSec, 0.72, 0.1)
        drawCanvasSparkle(c, 74, 76, 13, '#ffffff', tSec, 0.65, 0.35)
        drawCanvasSparkle(c, 104, 70, 11, '#bae6fd', tSec, 0.8, 0.55)
        drawCanvasSparkle(c, 75, 15, 12, '#fef08a', tSec, 0.75, 0.22)
      }
      c.restore()

      s3FxAcc += dt
      if (s3FxAcc > 0.09) {
        s3FxAcc = 0
        const [sx, sy] = toScreen(ORIGIN_X, ORIGIN_Y, S, ANGLE, STACK_LOCAL[0], STACK_LOCAL[1], TRAIN_X)
        spawnSteam(sx, sy, -175 - Math.random() * 40, -70 - Math.random() * 22, 0.38, 1.75, 1.5, gold())
        const [bx, by] = toScreen(ORIGIN_X, ORIGIN_Y, S, ANGLE, -14 + Math.random() * 138, -1, TRAIN_X)
        spawnSpark(bx, by, -160 - Math.random() * 90, -25 - Math.random() * 30)
      }
    } else if (activeIdx === 3) {
      // SCENE 04 — CORKSCREW MOUNTAIN SPIRAL (3-tier wrap-around alpine spiral!)
      if (assets.sCorkBg) c.drawImage(assets.sCorkBg, 0, 0, 1920, 1080)

      const CYCLE = 18.0
      sCorkTime = (sCorkTime + dt) % CYCLE
      sCorkFxAcc += dt
      const emitFx = sCorkFxAcc > 0.11
      if (emitFx) sCorkFxAcc = 0

      // 3 sweeping front-side tiers spiraling downhill around the mountain cone:
      // Tier 0 (Summit, L -> R), Tier 1 (Mid, R -> L flipped), Tier 2 (Base, L -> R)
      // Staggered start times so as the locomotive wraps behind the mountain on one tier,
      // it emerges seamlessly on the next tier down while the tail finishes above!
      const spiralLegs = [
        { y: 445, halfW: 215, deg: 7.0, scale: 0.27, dir: 1 as const, tStart: 0.0, tDur: 6.4 },
        { y: 670, halfW: 375, deg: -7.5, scale: 0.41, dir: -1 as const, tStart: 4.8, tDur: 7.2 },
        { y: 915, halfW: 555, deg: 7.5, scale: 0.56, dir: 1 as const, tStart: 10.4, tDur: 7.6 },
      ]

      for (let li = 0; li < spiralLegs.length; li++) {
        const leg = spiralLegs[li]
        let localT = sCorkTime - leg.tStart
        if (localT < 0) localT += CYCLE
        if (localT > leg.tDur) continue

        const u = localT / leg.tDur
        const enterX = -leg.halfW / leg.scale - CONSIST_FRONT_X
        const exitX = leg.halfW / leg.scale - CONSIST_REAR_X
        const trainX = enterX + (exitX - enterX) * u
        const distPx = (trainX - enterX) * 0.9

        // Clip cleanly to the mountain's front-face cone edges so the train genuinely
        // emerges from behind one shoulder and wraps behind the opposite shoulder car-by-car!
        c.save()
        c.translate(960, leg.y)
        c.rotate((leg.deg * Math.PI) / 180)
        c.beginPath()
        c.rect(-leg.halfW, -220 * leg.scale - 20, leg.halfW * 2, 260 * leg.scale + 40)
        c.clip()

        if (assets.train) {
          c.save()
          c.scale(leg.dir * leg.scale, leg.scale)
          c.translate(trainX, 0)
          c.drawImage(assets.train, TRAIN_VB[0], TRAIN_VB[1], TRAIN_VB[2], TRAIN_VB[3])
          if (!isAndroid || li === 2) {
            drawBerkshireValveGear(c, distPx)
          }
          drawTrainGlow(c)
          c.restore()
        }
        c.restore()

        // Emit steam & downhill brake sparks whenever the locomotive stack is on the front face
        if (emitFx) {
          const stackRotX = leg.dir * (trainX + STACK_LOCAL[0]) * leg.scale
          if (stackRotX >= -leg.halfW + 10 && stackRotX <= leg.halfW - 10) {
            const rad = (leg.deg * Math.PI) / 180
            const stackRotY = STACK_LOCAL[1] * leg.scale
            const sx = 960 + stackRotX * Math.cos(rad) - stackRotY * Math.sin(rad)
            const sy = leg.y + stackRotX * Math.sin(rad) + stackRotY * Math.cos(rad)
            spawnSteam(
              sx,
              sy,
              -leg.dir * (55 + leg.scale * 110) + (Math.random() - 0.5) * 20,
              -36 - leg.scale * 42,
              0.22 + leg.scale * 0.35,
              0.85 + leg.scale * 1.45,
              1.45,
              gold(),
            )
            // Downhill rail sparks on the steep mid & lower corkscrew passes
            if (li >= 1 && Math.random() < 0.72) {
              const wheelRotX = leg.dir * (trainX + 40 + Math.random() * 90) * leg.scale
              const bx = 960 + wheelRotX * Math.cos(rad)
              const by = leg.y + wheelRotX * Math.sin(rad)
              spawnSpark(
                bx,
                by,
                -leg.dir * (90 + Math.random() * 70),
                -22 - Math.random() * 28,
              )
            }
          }
        }
      }

      if (assets.sCorkFg) c.drawImage(assets.sCorkFg, 0, 760, 1920, 320)
      drawSparkleList(c, sCorkSparkles, tSec)
    } else if (activeIdx === 4) {
      // SCENE 05 — FROZEN ICE LAKE DRIFT
      const S = 0.88, RAIL_Y = 930, TRAIN_X = 1520 / S - CONSIST_FRONT_X
      s4Dist += 290 * dt
      drawTiledX(c, assets.s4Glacier, -(s4Dist * 0.08), 1920, 440, 360)
      if (assets.s4LakeBg) c.drawImage(assets.s4LakeBg, 0, 770, 1920, 310)
      const farOff = -(s4Dist * 0.45)
      drawTiledX(c, assets.s4FarIce, farOff, 1920, 770, 200)

      // Mirror reflection of the train right below the rails (skip redundant gear/wheel vectors on Android reflection!)
      if (assets.train) {
        c.save()
        c.globalAlpha = 0.26
        c.translate(0, RAIL_Y)
        c.scale(S, -S)
        c.translate(TRAIN_X, 0)
        c.drawImage(assets.train, TRAIN_VB[0], TRAIN_VB[1], TRAIN_VB[2], TRAIN_VB[3])
        if (!isAndroid) {
          drawBerkshireValveGear(c, s4Dist, false)
        }
        c.restore()
      }
      // Frost glaze over reflection
      c.fillStyle = 'rgba(125,211,252,0.08)'
      c.fillRect(0, RAIL_Y, 1920, 1080 - RAIL_Y)

      const nearOff = -(s4Dist * S * 1.2)
      drawTiledX(c, assets.s4NearIce, nearOff, 1920, 920, 160)
      c.fillStyle = 'rgba(224,242,254,0.18)'
      c.fillRect(0, RAIL_Y - 9, 1920, 22)

      // Track on ice + live train
      c.save()
      c.translate(0, RAIL_Y)
      c.scale(S, S)
      drawRails(c, -40, 1960 / S + 40, false)
      drawScrollingTies(c, -40, 1960 / S + 40, -s4Dist, 34)
      drawNearRail(c, -40, 1960 / S + 40)
      c.restore()
      drawTrainAt(c, 0, RAIL_Y, S, 0, TRAIN_X, s4Dist)
      drawSparkleList(c, s4Sparkles, tSec, { farIce: farOff, nearIce: nearOff })

      s4FxAcc += dt
      if (s4FxAcc > 0.1) {
        s4FxAcc = 0
        const [sx, sy] = toScreen(0, RAIL_Y, S, 0, STACK_LOCAL[0], STACK_LOCAL[1], TRAIN_X)
        spawnSteam(sx, sy, -170 - Math.random() * 45, -50 - Math.random() * 20, 0.4, 1.85, 1.8, gold())
        const [px, py] = toScreen(0, RAIL_Y, S, 0, CONSIST_FRONT_X - 10, -4, TRAIN_X)
        spawnSpark(px, py, -60 - Math.random() * 90, -40 - Math.random() * 30, true)
      }
      // Run Frozen Ice Lake Drift for 8 seconds, then automatically advance to the next scene
      if (!s4Completed && elapsed >= 8.0) {
        s4Completed = true
        options.onSceneComplete?.(4)
      }
    } else if (activeIdx === 5) {
      // SCENE 06 — GRAND ILLUMINATED VIADUCT
      const S = 0.74, DECK_Y = 786
      const ENTER = -CONSIST_FRONT_X - 60
      const EXIT = 1960 / S - CONSIST_REAR_X + 60
      s5X += 85 * dt
      if (s5X > EXIT) s5X = ENTER

      if (assets.s5Bg) c.drawImage(assets.s5Bg, 0, 0, 1920, 1080)
      drawTrainAt(c, 0, DECK_Y, S, 0, s5X, s5X)
      if (assets.s5Fg) c.drawImage(assets.s5Fg, 0, 780, 1920, 24)
      drawSparkleList(c, s5Sparkles, tSec)

      s5PuffAcc += dt
      if (s5PuffAcc > 0.12) {
        s5PuffAcc = 0
        const [sx, sy] = toScreen(0, DECK_Y, S, 0, STACK_LOCAL[0], STACK_LOCAL[1], s5X)
        spawnSteam(sx, sy, -55 - Math.random() * 25, -45 - Math.random() * 18, 0.34, 1.65, 2.2, gold())
      }
    } else {
      // SCENE 06 — NORTH POLE GRAND STATION
      const S = 0.96, RAIL_Y = 953
      const START = -CONSIST_FRONT_X - 80
      const STOP = 1360 / S - CONSIST_FRONT_X
      const T_ARRIVE = 7
      const arriving = elapsed < T_ARRIVE
      const x = arriving ? START + (STOP - START) * easeOutCubic(elapsed / T_ARRIVE) : STOP
      const dx = Math.abs(x - s6PrevX)
      s6PrevX = x
      s6Dist += dx
      const vel = dt > 0 ? (dx * S) / dt : 0

      if (assets.s6Bg) c.drawImage(assets.s6Bg, 0, 0, 1920, 1080)
      drawTrainAt(c, 0, RAIL_Y, S, 0, x, s6Dist, !arriving)
      if (assets.s6Tree) c.drawImage(assets.s6Tree, 0, 950, 1920, 130)
      if (assets.s6MovieTree) c.drawImage(assets.s6MovieTree, 1260, 220, 660, 860)
      drawSparkleList(c, s6Sparkles, tSec)

      // Live breathing white-gold 4-point optical diffraction cross-stars + summit star pulse
      c.save()
      c.globalCompositeOperation = 'lighter'
      for (const tw of s6TreeTwinkles) {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * tw.w + tw.ph)
        const p2 = pulse * pulse
        const alpha = 0.22 + p2 * 0.76
        c.fillStyle = `rgba(255, 250, 210, ${alpha.toFixed(3)})`
        c.beginPath()
        c.arc(tw.x, tw.y, tw.r * (0.75 + pulse * 0.65), 0, Math.PI * 2)
        c.fill()
        if (pulse > 0.55) {
          const arm = tw.arm * (0.5 + p2 * 0.85)
          const fa = ((pulse - 0.55) / 0.45) * 0.88
          c.fillStyle = `rgba(255, 253, 240, ${fa.toFixed(3)})`
          // Tapered diamond 4-point diffraction star (razor-fine tips, no hard rectangle ends)
          c.beginPath()
          c.moveTo(tw.x - arm, tw.y)
          c.lineTo(tw.x, tw.y - 1.1)
          c.lineTo(tw.x + arm, tw.y)
          c.lineTo(tw.x, tw.y + 1.1)
          c.closePath()
          c.fill()
          c.beginPath()
          c.moveTo(tw.x, tw.y - arm * 0.85)
          c.lineTo(tw.x + 1.1, tw.y)
          c.lineTo(tw.x, tw.y + arm * 0.85)
          c.lineTo(tw.x - 1.1, tw.y)
          c.closePath()
          c.fill()
        }
      }
      // Subtle living shimmer pulse on the North Pole summit star (tapered diamond rays)
      const starPulse = 0.5 + 0.5 * Math.sin(tSec * 2.8)
      const sArmH = 145 + starPulse * 58
      const sArmV = 98 + starPulse * 38
      c.fillStyle = `rgba(255, 253, 238, ${(0.28 + starPulse * 0.36).toFixed(3)})`
      c.beginPath()
      c.moveTo(1655 - sArmH, 387)
      c.lineTo(1655, 384.5)
      c.lineTo(1655 + sArmH, 387)
      c.lineTo(1655, 389.5)
      c.closePath()
      c.fill()
      c.beginPath()
      c.moveTo(1655, 387 - sArmV)
      c.lineTo(1657.2, 387)
      c.lineTo(1655, 387 + sArmV)
      c.lineTo(1652.8, 387)
      c.closePath()
      c.fill()
      c.restore()

      // Cheerful North Pole elves walking alongside the arriving train & cheering at the platform
      const [trainFrontScreenX] = toScreen(0, RAIL_Y, S, 0, CONSIST_FRONT_X, 0, x)
      for (const elf of s6Elves) {
        if (elf.isGreeter && elf.fixedX !== undefined) {
          drawElfCanvas(c, elf.fixedX, RAIL_Y + elf.dy, elf, tSec, false, false)
        } else {
          const ex = trainFrontScreenX + elf.offsetFromFront
          if (ex > -60 && ex < 1455) {
            drawElfCanvas(c, ex, RAIL_Y + elf.dy, elf, tSec, arriving, true)
          }
        }
      }

      const tDisembark = arriving ? -1 : elapsed - T_ARRIVE
      for (const b of s6Pax) {
        const [doorX] = toScreen(0, RAIL_Y, S, 0, DOOR_LOCAL_X[b.door], 0, x)
        const walkDur = Math.max(4.5, (b.offset - doorX) / 145)
        drawDisembarkerCanvas(c, b, tDisembark, tSec, doorX, RAIL_Y, b.offset, walkDur)
      }

      s6SteamAcc += dt
      const [sx, sy] = toScreen(0, RAIL_Y, S, 0, STACK_LOCAL[0], STACK_LOCAL[1], x)
      if (arriving && s6SteamAcc > 0.14) {
        s6SteamAcc = 0
        spawnSteam(sx, sy, -25 - vel * 0.3, -50 - Math.random() * 18, 0.4, 1.85, 2.1, gold())
        const [cx, cy] = toScreen(0, RAIL_Y, S, 0, CYLINDER_LOCAL[0], CYLINDER_LOCAL[1], x)
        if (elapsed > 2.5) spawnSteam(cx, cy, 60 + Math.random() * 40, -10, 0.45, 1.7, 1.6, false)
        if (elapsed > 2.5 && elapsed < 6.2 && Math.random() < 0.5) {
          const [bx, by] = toScreen(0, RAIL_Y, S, 0, -14 + Math.random() * 138, -1, x)
          spawnSpark(bx, by, -60 - Math.random() * 40, -18 - Math.random() * 22)
        }
      } else if (!arriving && s6SteamAcc > 0.34) {
        s6SteamAcc = 0
        spawnSteam(sx, sy, -8 + (Math.random() - 0.5) * 14, -44 - Math.random() * 14, 0.4, 1.8, 2.5, gold())
      }
    }
  }

  const drawParticles = (c: CanvasRenderingContext2D, dt: number) => {
    const whiteSprite = getSteamPuffSprite(false)
    const goldSprite = getSteamPuffSprite(true)

    for (const p of allPuffs) {
      if (!p.active) continue
      p.age += dt
      if (p.age >= p.life) {
        p.active = false
        continue
      }
      const prog = p.age / p.life
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 0.985
      p.rot += p.vrot * dt
      const sc = p.s0 + (p.s1 - p.s0) * (1 - Math.pow(1 - prog, 2.2))
      const alpha = (1 - prog) * 0.78
      const sprite = p.gold ? goldSprite : whiteSprite

      if (sprite) {
        c.save()
        c.translate(p.x, p.y)
        c.rotate(p.rot)
        c.globalAlpha = alpha
        const sz = 56 * sc
        c.drawImage(sprite, -sz * 0.5, -sz * 0.5, sz, sz)
        c.restore()
      }
    }

    for (const s of sparkPool) {
      if (!s.active) continue
      s.age += dt
      if (s.age >= s.life) {
        s.active = false
        continue
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vy += (s.ice ? 52 : 140) * dt
      c.globalAlpha = 1 - s.age / s.life
      c.fillStyle = s.ice ? '#e0f2fe' : '#fb923c'
      const d = s.ice ? 5.2 : 4.2
      c.fillRect(s.x - d * 0.5, s.y - d * 0.5, d, d)
    }
    c.globalAlpha = 1
  }

  // =========================================================================
  // 4. SCENE SWITCHING + MASTER LOOP
  // =========================================================================
  const activateScene = (nextIdx: number) => {
    const cleanIdx = ((nextIdx % POLAR_SCENES.length) + POLAR_SCENES.length) % POLAR_SCENES.length
    activeIdx = cleanIdx
    sceneElapsed = 0
    clearParticles()
    onEnterScene(cleanIdx)
    options.onSceneChange?.(cleanIdx)
  }
  activateScene(activeIdx)

  let lastNow = performance.now()
  let simTime = 0
  const tick = (now: number) => {
    if (destroyed || isPaused) {
      rafId = 0
      return
    }
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
    lastNow = now
    simTime += dt
    sceneElapsed += dt

    if (ctx) {
      ctx.save()
      ctx.scale(renderScale, renderScale)
      drawSkyAndAurora(ctx, simTime)
      renderActiveScene(ctx, dt, simTime, sceneElapsed)
      drawParticles(ctx, dt)
      drawSnowfall(ctx, dt, simTime)
      if (assets.grade) ctx.drawImage(assets.grade, 0, 0, 1920, 1080)
      ctx.restore()
    }

    rafId = requestAnimationFrame(tick)
  }

  if (!isPaused) rafId = requestAnimationFrame(tick)

  return {
    goToScene(targetIdx) {
      if (!destroyed) activateScene(targetIdx)
    },
    advanceScene() {
      if (!destroyed) activateScene(activeIdx + 1)
    },
    updateState(nextState) {
      if (destroyed) return
      const needsRebake =
        nextState.phase !== dynState.phase ||
        nextState.ornamentCount !== dynState.ornamentCount ||
        nextState.isXmasDay !== dynState.isXmasDay ||
        nextState.choresAllDone !== dynState.choresAllDone
      dynState = { ...nextState }
      if (needsRebake) {
        void bakeAllAssets(dynState)
      }
    },
    setPaused(paused) {
      if (destroyed || isPaused === paused) return
      isPaused = paused
      if (!isPaused && !rafId) {
        lastNow = performance.now()
        rafId = requestAnimationFrame(tick)
      } else if (isPaused && rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    },
    destroy() {
      destroyed = true
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    },
  }
}
