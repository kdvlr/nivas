// Canvas engines for the Living Sky screensaver.
// Two layers: a star canvas behind the photos (stars, twinkle, shooting stars)
// and an fx canvas in front (rain, snow, storm flashes, fireflies, birds).
// Tuned for low-end tablets: DPR capped, ~30fps, pre-rendered glow sprites, no layout thrashing.

export type SkyPhase = 'dawn' | 'day' | 'dusk' | 'night'
export type SkyKind = 'clear' | 'cloudy' | 'rainy' | 'snowy' | 'stormy'

export interface SkyState {
  phase: SkyPhase
  kind: SkyKind
  paused?: boolean
  quiet?: boolean
  // All tiers retain motion; lower tiers reduce density and resolution.
  quality?: 'high' | 'medium' | 'low'
}

import { autumnVisits } from '../../lib/autumnAmbience'
import { createDiwaliLaunchGate } from '../../lib/diwaliAnimation'

const rand = (a: number, b: number) => a + Math.random() * (b - a)
import {
  getQueryParam,
  getSeasonalDate,
  isOctober,
  isSwaraBirthday,
  isNovember,
  isDiwaliSeason,
  isChristmasDay,
  isChristmasSeason,
  isNewYearSeason,
} from './queryParam'
import { isChristmasEveEvening } from '../../lib/decemberMagic'

// Cap the frame rate: full-screen 60fps canvas work is wasted on ambient
// weather. rAF still schedules, we just skip paints.
const FRAME_MS = 33
const FRAME_MS_LOW = 34 // ~30fps locked with cheap pre-baked sprites (far smoother than 15fps!)
const FRAME_MS_MIN = 38 // ~26fps floor on weak tablets

// 'low' still paints — just fewer particles, at a lower resolution and frame
// rate. An empty sky is a worse outcome than a cheap one.
const frameBudget = (s: SkyState) =>
  s.quality === 'low' ? FRAME_MS_MIN : s.quality === 'medium' ? FRAME_MS_LOW : FRAME_MS
const dprFor = (s: SkyState) =>
  Math.min(window.devicePixelRatio || 1, s.quality === 'high' ? 1.5 : 1)
const densityFor = (s: SkyState) =>
  s.quality === 'low' ? 0.34 : s.quality === 'medium' ? 0.55 : 1

const IS_ANDROID_SKY = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

// Pre-rendered radial glow sprite (avoids per-frame gradient allocations).
function makeGlowSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
  grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`)
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.35)`)
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 32, 32)
  return c
}

const flashSpriteCache = new Map<string, HTMLCanvasElement>()
function getFlashSprite(hexColor: string): HTMLCanvasElement {
  const cached = flashSpriteCache.get(hexColor)
  if (cached) return cached
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
  grad.addColorStop(0.35, `${hexColor}bf`)
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  if (flashSpriteCache.size < 32) flashSpriteCache.set(hexColor, c)
  return c
}

let cachedFlakeSprite: HTMLCanvasElement | null = null
function getFlakeSprite(): HTMLCanvasElement {
  if (cachedFlakeSprite) return cachedFlakeSprite
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(8, 8, 1, 8, 8, 7.5)
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
  grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.72)')
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 16, 16)
  cachedFlakeSprite = c
  return c
}

// How visible the star field is for a given sky state (0..1).
function starAlpha({ phase, kind }: SkyState): number {
  const base = phase === 'night' ? 1 : phase === 'dusk' || phase === 'dawn' ? 0.35 : 0
  if (base === 0) return 0
  if (kind === 'cloudy') return base * 0.35
  if (kind !== 'clear') return base * 0.12
  return base
}

interface Star {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  offset: number
}

export function startStarCanvas(canvas: HTMLCanvasElement, get: () => SkyState): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}

  let stars: Star[] = []
  let sizeKey = ''
  let shooting: { x: number; y: number; vx: number; vy: number; born: number; life: number } | null = null
  let nextShoot = performance.now() + rand(12_000, 45_000)
  let lastDraw = 0
  let raf = 0
  let blanked = false

  let w = canvas.clientWidth
  let h = canvas.clientHeight
  let dpr = dprFor(get())

  const resize = () => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    dpr = dprFor(get())
    const pw = Math.max(1, Math.round(w * dpr))
    const ph = Math.max(1, Math.round(h * dpr))
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
  }

  resize()
  window.addEventListener('resize', resize)

  const frame = (t: number) => {
    raf = requestAnimationFrame(frame)
    const state = get()
    if (state.paused || document.hidden) return
    if (dpr !== dprFor(state)) resize()

    if (t - lastDraw < frameBudget(state)) return
    lastDraw = t

    const mult = starAlpha(state)

    // Daytime: no stars, no meteors — hide the layer so the compositor skips a
    // full-screen canvas that would render nothing.
    if (mult <= 0.01 && !shooting) {
      if (!blanked) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, h)
        canvas.style.visibility = 'hidden'
        blanked = true
      }
      return
    }
    if (blanked) {
      canvas.style.visibility = ''
      blanked = false
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    // Quality is part of the key so a tier change re-seeds particle counts.
    const key = `${w}x${h}x${state.quality ?? 'high'}`
    if (key !== sizeKey) {
      sizeKey = key
      const n = Math.round(((w * h) / 10_000) * densityFor(state))
      stars = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h * 0.92,
        r: rand(0.5, 1.5),
        alpha: rand(0.25, 0.9),
        speed: rand(0.4, 1.6),
        offset: rand(0, Math.PI * 2),
      }))
    }

    if (mult > 0.01) {
      ctx.fillStyle = '#ffffff'
      for (const s of stars) {
        const tw = 0.65 + 0.35 * Math.sin(t / 1000 * s.speed + s.offset)
        ctx.globalAlpha = s.alpha * tw * mult
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    // Shooting stars: clear nights only, every so often.
    if (state.phase === 'night' && state.kind === 'clear') {
      if (!shooting && t > nextShoot) {
        const fromLeft = Math.random() < 0.5
        shooting = {
          x: fromLeft ? rand(0, w * 0.3) : rand(w * 0.7, w),
          y: rand(h * 0.05, h * 0.35),
          vx: (fromLeft ? 1 : -1) * rand(0.55, 0.8),
          vy: rand(0.18, 0.3),
          born: t,
          life: rand(900, 1400),
        }
      }
      if (shooting) {
        const age = t - shooting.born
        if (age > shooting.life) {
          shooting = null
          nextShoot = t + rand(45_000, 140_000)
        } else {
          const px = shooting.x + shooting.vx * age
          const py = shooting.y + shooting.vy * age
          const fade = 1 - age / shooting.life
          const tail = 110
          const gx = px - shooting.vx * tail
          const gy = py - shooting.vy * tail
          const grad = ctx.createLinearGradient(gx, gy, px, py)
          grad.addColorStop(0, 'rgba(255,255,255,0)')
          grad.addColorStop(1, `rgba(255,255,255,${0.9 * fade})`)
          ctx.strokeStyle = grad
          ctx.lineWidth = 2
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(gx, gy)
          ctx.lineTo(px, py)
          ctx.stroke()
          ctx.globalAlpha = fade
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(px, py, 2.2, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = 1
        }
      }
    } else {
      shooting = null
    }
  }

  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('resize', resize)
  }
}

interface Drop {
  x: number
  y: number
  len: number
  speed: number
}

interface Flake {
  x: number
  y: number
  r: number
  speed: number
  sway: number
  offset: number
}

interface Firefly {
  x: number
  y: number
  angle: number
  speed: number
  pulse: number
  offset: number
}

interface Flock {
  x: number
  y: number
  speed: number
  dir: 1 | -1
  scale: number
  birds: { dx: number; dy: number; flapOffset: number }[]
}

interface SwarmBat {
  dx: number
  dy: number
  scale: number
  isAlpha: boolean
  isDistant: boolean
  isBehind: boolean
  speedMult: number
  flapRate: number
  flapOffset: number
  swoopPeriod: number
  swoopDepth: number
  swoopPhase: number
  dartPeriod: number
  dartAmp: number
  dartPhase: number
}

interface BatSwarm {
  x: number
  y: number
  speed: number
  dir: 1 | -1
  bats: SwarmBat[]
}

interface WitchSparkle {
  x: number
  y: number
  vx: number
  vy: number
  alpha: number
  size: number
  length: number
  angle: number
  rotSpeed: number
  color: string
  kind: 'sprinkle' | 'star' | 'dot'
}

interface Witch {
  x: number
  y: number
  baseY: number
  speed: number
  dir: 1 | -1
  scale: number
  sparkles: WitchSparkle[]
  isBehind: boolean
}

interface SantaSparkle {
  x: number
  y: number
  alpha: number
  size: number
}

interface Santa {
  x: number
  y: number
  baseY: number
  speed: number
  dir: 1 | -1
  scale: number
  sparkles: SantaSparkle[]
}

interface FallingGift {
  x: number
  y: number
  baseX: number
  size: number
  speed: number
  sway: number
  angle: number
  rotSpeed: number
  offset: number
  boxColor: string
  ribbonColor: string
}

interface FallingLeaf {
  x: number
  baseX: number
  y: number
  size: number
  speed: number
  sway: number
  angle: number
  rotSpeed: number
  flipSpeed: number
  offset: number
  leafType: 'maple' | 'oak' | 'birch'
  color: string
}

interface FallingCandy {
  x: number
  baseX: number
  y: number
  size: number
  speed: number
  sway: number
  angle: number
  rotSpeed: number
  offset: number
  candyType: 'candycorn' | 'wrapped' | 'peppermint'
  color: string
}

interface BatCakeDelivery {
  x: number
  y: number
  baseY: number
  speed: number
  dir: 1 | -1
  scale: number
  sparkles: WitchSparkle[]
  isBehind: boolean
}

interface WhimsicalCloud {
  x: number
  y: number
  speed: number
  scale: number
  cloudType: 'cupcake' | 'ghost' | 'pumpkin'
}

interface SkyLantern {
  x: number
  baseX: number
  y: number
  size: number
  speed: number
  sway: number
  offset: number
  color: string
}

interface FireworksRocket {
  x: number
  y: number
  targetY: number
  speed: number
  color: string
  trail: { x: number; y: number; alpha: number }[]
  isBottleRocket?: boolean
  stickLength?: number
  tilt?: number
  isShapeNine?: boolean
  isShapeDiya?: boolean
  isBigAerialShell?: boolean
}

interface FireworksSpark {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  alpha: number
  decay: number
  size: number
  gravity?: number
  flicker?: boolean
  isConfetti?: boolean
  rotation?: number
  rotSpeed?: number
  hasGlitter?: boolean
  isSmoke?: boolean
  isStreak?: boolean
  isGlint?: boolean
  streakLength?: number
}

interface FireworksFlash {
  x: number
  y: number
  color: string
  radius: number
  alpha: number
}

export function startFxCanvas(
  canvas: HTMLCanvasElement,
  get: () => SkyState,
  bgCanvas?: HTMLCanvasElement | null
): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const bgCtx = bgCanvas?.getContext('2d') ?? null
  let bgHadDraw = false

  const fireflyGlow = makeGlowSprite(220, 255, 150)

  let drops: Drop[] = []
  let flakes: Flake[] = []
  let flies: Firefly[] = []
  let gifts: FallingGift[] = []
  let leaves: FallingLeaf[] = []
  let lanterns: SkyLantern[] = []
  let nextAutumnGust = performance.now() + rand(12_000, 24_000)
  let gustStarted = -Infinity
  const diwaliLaunch = createDiwaliLaunchGate(performance.now())
  let groundNext = performance.now() + 6_000
  let groundStart = -Infinity
  let groundStep = -1
  let groundRight = false
  let anaarStart = -Infinity
  let anaarRight = false
  let nextAnaar = performance.now() + 4_000
  let nextDiwaliShape = performance.now() + 4_000
  let diwaliShapeCount = 0
  let rockets: FireworksRocket[] = []
  let sparks: FireworksSpark[] = []
  let flashes: FireworksFlash[] = []
  let sizeKey = ''
  let flock: Flock | null = null
  let nextFlock = performance.now() + rand(15_000, 60_000)
  let batSwarm: BatSwarm | null = null
  let nextBatSwarm = performance.now() + (getQueryParam('bats') === '1' ? 0 : rand(8_000, 20_000))
  let witch: Witch | null = null
  let nextWitch = performance.now() + rand(8_000, 18_000)
  let batCake: BatCakeDelivery | null = null
  let nextBatCake = performance.now() + (Boolean(getQueryParam('batcake')) ? 0 : 2_500)
  let candies: FallingCandy[] = []
  let whimsicalClouds: WhimsicalCloud[] = []
  let santa: Santa | null = null
  let nextSanta = performance.now() + rand(15_000, 45_000)
  let nextRocket = performance.now() + 500
  let nextShapeNine = performance.now() + 1500
  let flashUntil = 0
  let nextFlash = performance.now() + rand(8_000, 20_000)
  let lastDraw = performance.now()
  let raf = 0
  let blanked = false

  let w = canvas.clientWidth
  let h = canvas.clientHeight
  let dpr = dprFor(get())

  const resize = () => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    dpr = dprFor(get())
    const pw = Math.max(1, Math.round(w * dpr))
    const ph = Math.max(1, Math.round(h * dpr))
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }
    if (bgCanvas && (bgCanvas.width !== pw || bgCanvas.height !== ph)) {
      bgCanvas.width = pw
      bgCanvas.height = ph
    }
  }

  resize()
  window.addEventListener('resize', resize)

  const handleTriggerGeese = () => {
    nextFlock = 0
  }
  window.addEventListener('trigger-geese', handleTriggerGeese)

  const handleTriggerBats = () => {
    nextBatSwarm = 0
  }
  window.addEventListener('trigger-bats', handleTriggerBats)

  const handleTriggerBatCake = () => {
    nextBatCake = 0
  }
  window.addEventListener('trigger-batcake', handleTriggerBatCake)

  const seed = (w: number, h: number, density: number) => {
    drops = Array.from({ length: Math.round(130 * density) }, () => ({
      x: Math.random() * (w + 120) - 60,
      y: Math.random() * h,
      len: rand(9, 22),
      speed: rand(520, 860),
    }))
    flakes = Array.from({ length: Math.round(80 * density) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: rand(1.2, 3.4),
      speed: rand(28, 70),
      sway: rand(12, 34),
      offset: rand(0, Math.PI * 2),
    }))
    flies = Array.from({ length: Math.round(12 * density) }, () => ({
      x: Math.random() * w,
      y: h * rand(0.45, 0.95),
      angle: rand(0, Math.PI * 2),
      speed: rand(9, 22),
      pulse: rand(0.6, 1.4),
      offset: rand(0, Math.PI * 2),
    }))
    const giftPalettes = [
      { box: '#dc2626', ribbon: '#22c55e' },
      { box: '#16a34a', ribbon: '#facc15' },
      { box: '#2563eb', ribbon: '#f8fafc' },
      { box: '#eab308', ribbon: '#dc2626' },
      { box: '#9333ea', ribbon: '#fde047' },
    ]
    gifts = Array.from({ length: Math.round(30 * density) }, () => {
      const pal = giftPalettes[Math.floor(Math.random() * giftPalettes.length)]
      return {
        x: Math.random() * w,
        baseX: Math.random() * w,
        y: Math.random() * h,
        size: rand(16, 26),
        speed: rand(45, 85),
        sway: rand(15, 35),
        angle: rand(0, Math.PI * 2),
        rotSpeed: rand(-0.7, 0.7),
        offset: rand(0, Math.PI * 2),
        boxColor: pal.box,
        ribbonColor: pal.ribbon,
      }
    })

    const leafColors = ['#dc2626', '#b91c1c', '#ea580c', '#c2410c', '#d97706', '#b45309', '#f59e0b']
    const leafTypes: ('maple' | 'oak' | 'birch')[] = ['maple', 'oak', 'birch']
    leaves = Array.from({ length: Math.max(6, Math.round(12 * density)) }, () => ({
      x: Math.random() * w,
      baseX: Math.random() * w,
      y: Math.random() * h,
      size: rand(14, 24),
      speed: rand(34, 68),
      sway: rand(22, 50),
      angle: rand(0, Math.PI * 2),
      rotSpeed: rand(-0.8, 0.8),
      flipSpeed: rand(1.2, 2.4),
      offset: rand(0, Math.PI * 2),
      leafType: leafTypes[Math.floor(Math.random() * leafTypes.length)],
      color: leafColors[Math.floor(Math.random() * leafColors.length)],
    }))

    const lanternColors = ['#f97316', '#ea580c', '#f59e0b', '#dc2626', '#eab308']
    lanterns = Array.from({ length: Math.max(2, Math.round(4 * density)) }, (_, i) => ({
      x: Math.random() * w,
      baseX: Math.random() * w,
      y: h + 40 + i * 150,
      size: rand(16, 26),
      speed: rand(18, 36),
      sway: rand(12, 28),
      offset: rand(0, Math.PI * 2),
      color: lanternColors[Math.floor(Math.random() * lanternColors.length)],
    }))

    const candyTypes: ('candycorn' | 'wrapped' | 'peppermint')[] = ['candycorn', 'wrapped', 'peppermint', 'candycorn']
    const candyColors = ['#f43f5e', '#ec4899', '#a855f7', '#38bdf8', '#fb923c', '#4ade80', '#facc15']
    candies = Array.from({ length: Math.round(24 * density) }, () => ({
      x: Math.random() * w,
      baseX: Math.random() * w,
      y: Math.random() * h,
      size: rand(14, 22),
      speed: rand(30, 62),
      sway: rand(18, 42),
      angle: rand(0, Math.PI * 2),
      rotSpeed: rand(-1.2, 1.2),
      offset: rand(0, Math.PI * 2),
      candyType: candyTypes[Math.floor(Math.random() * candyTypes.length)],
      color: candyColors[Math.floor(Math.random() * candyColors.length)],
    }))

    const cloudTypes: ('cupcake' | 'ghost' | 'pumpkin')[] = ['cupcake', 'ghost', 'pumpkin']
    whimsicalClouds = Array.from({ length: 3 }, (_, idx) => ({
      x: (w / 3) * idx + rand(20, 100),
      y: h * rand(0.06, 0.22),
      speed: rand(12, 22),
      scale: rand(0.9, 1.35),
      cloudType: cloudTypes[idx % cloudTypes.length],
    }))
  }

  const drawBird = (
    targetCtx: CanvasRenderingContext2D,
    x: number,
    y: number,
    flap: number,
    scale: number,
    color: string
  ) => {
    const w = 13 * scale
    const lift = Math.sin(flap) * 5 * scale
    targetCtx.strokeStyle = color
    targetCtx.lineWidth = 1.9 * scale
    targetCtx.lineCap = 'round'
    targetCtx.beginPath()
    targetCtx.moveTo(x - w, y - lift)
    targetCtx.quadraticCurveTo(x - w * 0.45, y + 3 * scale, x, y)
    targetCtx.quadraticCurveTo(x + w * 0.45, y + 3 * scale, x + w, y - lift)
    targetCtx.stroke()
  }

  const createBatSwarm = (w: number, h: number): BatSwarm => {
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
    const count = 18 + Math.floor(Math.random() * 5) // 18 - 22 bats: ideal colony size
    const bats: SwarmBat[] = []

    for (let i = 0; i < count; i++) {
      const isAlpha = i < 2 // 2 prominent scary foreground alpha bats with glowing eyes & fangs
      const isDistant = !isAlpha && i >= 10 // ~8-10 background silhouette bats
      // Assign layering: distant bats go behind the photos!
      const isBehind = isDistant && !!bgCtx

      const scale = isAlpha
        ? rand(1.85, 2.35)
        : isDistant
        ? rand(0.7, 1.1)
        : rand(1.25, 1.65)

      // Wide, organic cloud distribution across the swarm
      const dx = (Math.random() - 0.5) * 500 - i * 14 * dir
      const dy = (Math.random() - 0.5) * 190

      const speedMult = rand(0.85, 1.35)
      const flapRate = rand(0.022, 0.032) // Rapid flutter (22-32 rad/ms)
      const flapOffset = Math.random() * Math.PI * 2

      // Deep acrobatic swoops & plunges
      const swoopPeriod = rand(1100, 2400)
      const swoopDepth = rand(35, isAlpha ? 110 : 70)
      const swoopPhase = Math.random() * Math.PI * 2

      // Erratic hunting twitches
      const dartPeriod = rand(320, 700)
      const dartAmp = rand(10, 26)
      const dartPhase = Math.random() * Math.PI * 2

      bats.push({
        dx,
        dy,
        scale,
        isAlpha,
        isDistant,
        isBehind,
        speedMult,
        flapRate,
        flapOffset,
        swoopPeriod,
        swoopDepth,
        swoopPhase,
        dartPeriod,
        dartAmp,
        dartPhase,
      })
    }

    // Sort: background bats first, then foreground bats by scale ascending
    bats.sort((a, b) => {
      if (a.isBehind !== b.isBehind) return a.isBehind ? -1 : 1
      return a.scale - b.scale
    })

    return {
      x: dir === 1 ? -350 : w + 350,
      y: h * rand(0.12, 0.38),
      speed: rand(145, 195),
      dir,
      bats,
    }
  }

  const drawBat = (
    targetCtx: CanvasRenderingContext2D,
    x: number,
    y: number,
    flap: number,
    scale: number,
    dir: 1 | -1,
    pitch: number = 0,
    isAlpha: boolean = false,
    isDistant: boolean = false,
    skyPhase: string = 'night'
  ) => {
    targetCtx.save()
    targetCtx.translate(x, y)
    targetCtx.scale(dir * scale, scale)
    targetCtx.rotate(pitch)

    const s = Math.sin(flap) // -1: upstroke, +1: downstroke

    // Colors adapted for contrast across sky phases
    const isBrightSky = skyPhase === 'day' || skyPhase === 'dawn'
    const bodyColor = isBrightSky ? '#15121e' : '#0b0911'
    const wingMembrane = isBrightSky ? '#1e1a2b' : '#14111d'
    const boneColor = isBrightSky ? '#3d3452' : '#342c48'
    const earInner = isBrightSky ? '#2d253d' : '#262035'

    // 1. LEFT & RIGHT WINGS: Scalloped leathery membrane, carpal thumb spurs, and finger bones
    for (const side of [-1, 1]) {
      targetCtx.save()
      targetCtx.beginPath()
      targetCtx.moveTo(side * 2.5, -3)

      const wristX = side * 13
      const wristY = -6 - s * 9
      const thumbX = side * 14.5
      const thumbY = -11 - s * 9.5

      const tipX = side * 27
      const tipY = -1 - s * 16
      const d4X = side * 21
      const d4Y = 7 - s * 10
      const d5X = side * 13.5
      const d5Y = 10 - s * 6
      const hipX = side * 2.5
      const hipY = 5

      // Leading edge
      targetCtx.quadraticCurveTo(side * 7, -5 - s * 5, wristX, wristY)
      targetCtx.lineTo(thumbX, thumbY)
      targetCtx.lineTo(wristX + side * 0.5, wristY - 1)
      targetCtx.quadraticCurveTo(side * 19, -4 - s * 13, tipX, tipY)

      // Scalloped trailing edge between finger struts
      targetCtx.quadraticCurveTo(side * 23, 0 - s * 13, d4X, d4Y)
      targetCtx.quadraticCurveTo(side * 16.5, 6 - s * 8, d5X, d5Y)
      targetCtx.quadraticCurveTo(side * 8, 8 - s * 3.5, hipX, hipY)

      targetCtx.closePath()
      targetCtx.fillStyle = wingMembrane
      targetCtx.fill()

      // Finger bone struts (skip on distant background silhouettes for tablet efficiency)
      if (!isDistant) {
        targetCtx.strokeStyle = boneColor
        targetCtx.lineWidth = 0.8
        targetCtx.beginPath()
        targetCtx.moveTo(side * 2.5, -3)
        targetCtx.lineTo(wristX, wristY)
        targetCtx.moveTo(wristX, wristY)
        targetCtx.quadraticCurveTo(side * 20, -3 - s * 12, tipX, tipY)
        targetCtx.moveTo(wristX, wristY)
        targetCtx.quadraticCurveTo(side * 17, 1 - s * 9, d4X, d4Y)
        targetCtx.moveTo(wristX, wristY)
        targetCtx.quadraticCurveTo(side * 13, 3 - s * 7, d5X, d5Y)
        targetCtx.stroke()
      }

      targetCtx.restore()
    }

    // 2. BODY & TAIL MEMBRANE
    targetCtx.fillStyle = bodyColor
    targetCtx.beginPath()
    targetCtx.ellipse(0, 1, 3.8, 6.5, 0, 0, Math.PI * 2)
    targetCtx.fill()

    // Uropatagium (tail membrane)
    targetCtx.beginPath()
    targetCtx.moveTo(-2.8, 4)
    targetCtx.lineTo(2.8, 4)
    targetCtx.lineTo(0, 11)
    targetCtx.closePath()
    targetCtx.fillStyle = bodyColor
    targetCtx.fill()

    if (!isDistant) {
      // Clawed rear feet
      targetCtx.fillStyle = boneColor
      targetCtx.fillRect(-3.2, 7.5, 1.2, 2.5)
      targetCtx.fillRect(2.0, 7.5, 1.2, 2.5)
    }

    // 3. HEAD & POINTED DEMONIC EARS
    targetCtx.fillStyle = bodyColor
    targetCtx.beginPath()
    targetCtx.arc(0, -6.5, 4.2, 0, Math.PI * 2)
    targetCtx.moveTo(-1.2, -8.5)
    targetCtx.lineTo(-4.8, -16)
    targetCtx.lineTo(-4.0, -6.5)
    targetCtx.moveTo(1.2, -8.5)
    targetCtx.lineTo(4.8, -16)
    targetCtx.lineTo(4.0, -6.5)
    targetCtx.fill()

    if (!isDistant) {
      // Inner ear depth
      targetCtx.fillStyle = earInner
      targetCtx.beginPath()
      targetCtx.moveTo(-1.8, -8.5)
      targetCtx.lineTo(-4.2, -14.5)
      targetCtx.lineTo(-3.4, -7.5)
      targetCtx.moveTo(1.8, -8.5)
      targetCtx.lineTo(4.2, -14.5)
      targetCtx.lineTo(3.4, -7.5)
      targetCtx.fill()

      // 4. MOUTH & SHARP WHITE FANGS
      targetCtx.fillStyle = '#050308'
      targetCtx.beginPath()
      targetCtx.ellipse(0, -4.2, 2.2, 1.0, 0, 0, Math.PI)
      targetCtx.fill()

      targetCtx.fillStyle = '#ffffff'
      targetCtx.beginPath()
      targetCtx.moveTo(-1.6, -4.6)
      targetCtx.lineTo(-0.8, -4.6)
      targetCtx.lineTo(-1.2, -2.4)
      targetCtx.closePath()
      targetCtx.fill()

      targetCtx.beginPath()
      targetCtx.moveTo(0.8, -4.6)
      targetCtx.lineTo(1.6, -4.6)
      targetCtx.lineTo(1.2, -2.4)
      targetCtx.closePath()
      targetCtx.fill()
    }

    // 5. DEMONIC RED EYES
    if (isAlpha) {
      if (IS_ANDROID_SKY) {
        // Additive red eye aura on Android instead of expensive per-eye shadowBlur Gaussian pass
        targetCtx.fillStyle = 'rgba(255, 24, 24, 0.34)'
        targetCtx.beginPath()
        targetCtx.arc(-2.0, -7.0, 4.2, 0, Math.PI * 2)
        targetCtx.arc(2.0, -7.0, 4.2, 0, Math.PI * 2)
        targetCtx.fill()
      } else {
        targetCtx.save()
        targetCtx.shadowColor = '#ff1111'
        targetCtx.shadowBlur = 10
        targetCtx.fillStyle = '#ff2222'
        targetCtx.beginPath()
        targetCtx.arc(-2.0, -7.0, 1.5, 0, Math.PI * 2)
        targetCtx.arc(2.0, -7.0, 1.5, 0, Math.PI * 2)
        targetCtx.fill()
        targetCtx.restore()
      }

      // Bright eye core
      targetCtx.fillStyle = '#fff5f5'
      targetCtx.beginPath()
      targetCtx.arc(-2.0, -7.0, 0.45, 0, Math.PI * 2)
      targetCtx.arc(2.0, -7.0, 0.45, 0, Math.PI * 2)
      targetCtx.fill()
    } else if (!isDistant) {
      // Crisp red eye dots without expensive shadowBlur for midground bats (tablet friendly)
      targetCtx.fillStyle = '#ff2222'
      targetCtx.beginPath()
      targetCtx.arc(-2.0, -7.0, 1.2, 0, Math.PI * 2)
      targetCtx.arc(2.0, -7.0, 1.2, 0, Math.PI * 2)
      targetCtx.fill()
    }

    targetCtx.restore()
  }

  const drawGoose = (
    x: number,
    y: number,
    flap: number,
    scale: number,
    color: string,
    dir: 1 | -1
  ) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(dir * scale, scale)

    const s = Math.sin(flap) // -1 on upstroke, +1 on downstroke
    // Subtle body pitch with flap
    ctx.rotate(s * 0.04)

    // Palette: Authentically colored Canada Goose with contrast
    const isDark = color.includes('1e293b') || color.includes('rgba(20') || color.includes('rgba(30')
    const bodyMantle = isDark ? '#332922' : '#524337'
    const breastBelly = isDark ? '#64748b' : '#94a3b8'
    const blackPlumage = isDark ? '#0f172a' : '#18181b'
    const whitePatch = '#ffffff'
    const farWingColor = isDark ? '#1e1915' : '#382e25'
    const nearWingColor = isDark ? '#2a221b' : '#45382e'
    const primaryFeatherColor = isDark ? '#14110e' : '#231d17'

    // 1. Far Wing (behind body)
    // Upstroke: sweeps high back; Downstroke: pushes down/back
    ctx.save()
    ctx.fillStyle = farWingColor
    ctx.beginPath()
    ctx.moveTo(2, -2)
    if (s < 0) {
      // High upstroke
      const lift = -s * 14
      ctx.quadraticCurveTo(-2, -8 - lift * 0.5, -8, -14 - lift)
      ctx.quadraticCurveTo(-15, -18 - lift, -18, -15 - lift)
      ctx.quadraticCurveTo(-12, -8 - lift * 0.6, -6, -2)
    } else {
      // Downstroke
      const drop = s * 10
      ctx.quadraticCurveTo(-4, -6, -14, 2 + drop)
      ctx.quadraticCurveTo(-18, 0 + drop, -16, -4)
      ctx.quadraticCurveTo(-8, -6, -6, -2)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // 2. Tucked Black Webbed Feet (under tail)
    ctx.fillStyle = blackPlumage
    ctx.beginPath()
    ctx.ellipse(-15, 2.5, 3.5, 1.2, 0.1, 0, Math.PI * 2)
    ctx.fill()

    // 3. Short Black Wedge Tail
    ctx.fillStyle = blackPlumage
    ctx.beginPath()
    ctx.moveTo(-13, 0)
    ctx.lineTo(-20, 1.5)
    ctx.lineTo(-14, 3.2)
    ctx.closePath()
    ctx.fill()

    // 4. Iconic Pure White "U"-Shaped Rump Band (distinctive Canada Goose field mark!)
    ctx.fillStyle = whitePatch
    ctx.beginPath()
    ctx.moveTo(-10, -1.8)
    ctx.lineTo(-14, 0)
    ctx.lineTo(-14, 3.2)
    ctx.lineTo(-10, 3.8)
    ctx.closePath()
    ctx.fill()

    // 5. Main Streamlined Body (Mantle & Breast)
    // Dark grayish-brown mantle back
    ctx.fillStyle = bodyMantle
    ctx.beginPath()
    ctx.ellipse(-1, 0.8, 11, 4.2, 0.08, 0, Math.PI * 2)
    ctx.fill()

    // Paler buff/tan breast and underbelly
    ctx.fillStyle = breastBelly
    ctx.beginPath()
    ctx.ellipse(2, 2.2, 7.5, 2.8, 0.05, 0, Math.PI * 2)
    ctx.fill()

    // 6. Long Outstretched Slender Jet-Black Neck & Head
    ctx.fillStyle = blackPlumage
    ctx.beginPath()
    // Base of neck smoothly joining chest
    ctx.moveTo(6, 3.5)
    ctx.quadraticCurveTo(12, 1.5, 18, 0)
    // Head crown
    ctx.quadraticCurveTo(24, -1, 27, -1.5)
    // Pointed bill tip
    ctx.lineTo(33, -1.8)
    ctx.lineTo(27, 0.8)
    // Throat
    ctx.quadraticCurveTo(18, 1.8, 8, -2)
    ctx.closePath()
    ctx.fill()

    // 7. Bold Signature White Cheek Patch ("Chinstrap")
    // Runs cleanly from throat under chin up the side of head behind eye
    ctx.fillStyle = whitePatch
    ctx.beginPath()
    ctx.moveTo(22, 0.5)
    ctx.lineTo(24, -1.8)
    ctx.lineTo(26, -1.5)
    ctx.lineTo(25, 0.6)
    ctx.closePath()
    ctx.fill()

    // Tiny dark eye highlight
    ctx.fillStyle = '#09090b'
    ctx.beginPath()
    ctx.arc(26.5, -0.8, 0.7, 0, Math.PI * 2)
    ctx.fill()

    // 8. Near Wing (in front of body with realistic avian joint and primary feather notches)
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(1, 0)

    if (s < 0) {
      // UPSTROKE: Wing rises gracefully with wrist arched and feathers trailing
      const lift = -s * 18
      const elbowX = 0
      const elbowY = -8 - lift * 0.4
      const wristX = -8
      const wristY = -18 - lift * 0.9

      // Leading edge to wing tip
      ctx.quadraticCurveTo(elbowX, elbowY, wristX, wristY)

      // Primary feather fingers at wing tip
      ctx.lineTo(wristX - 6, wristY + 4)
      ctx.lineTo(wristX - 4, wristY + 7)
      ctx.lineTo(wristX - 8, wristY + 10)
      ctx.lineTo(wristX - 5, wristY + 13)

      // Trailing edge back to body
      ctx.quadraticCurveTo(-6, -4, -8, 1)
      ctx.closePath()

      ctx.fillStyle = nearWingColor
      ctx.fill()

      // Darker primary flight feathers accent
      ctx.fillStyle = primaryFeatherColor
      ctx.beginPath()
      ctx.moveTo(wristX, wristY)
      ctx.lineTo(wristX - 6, wristY + 4)
      ctx.lineTo(wristX - 4, wristY + 7)
      ctx.lineTo(wristX - 8, wristY + 10)
      ctx.lineTo(wristX - 5, wristY + 13)
      ctx.lineTo(wristX + 3, wristY + 8)
      ctx.closePath()
      ctx.fill()
    } else {
      // DOWNSTROKE: Powerful broad wing pushing down and back
      const drop = s * 14
      const elbowX = 2
      const elbowY = 6 + drop * 0.35
      const wristX = -10
      const wristY = 16 + drop * 0.85

      // Leading edge curving down
      ctx.quadraticCurveTo(elbowX, elbowY, wristX, wristY)

      // Primary feather tip notches trailing back
      ctx.lineTo(wristX - 5, wristY - 4)
      ctx.lineTo(wristX - 3, wristY - 7)
      ctx.lineTo(wristX - 7, wristY - 10)
      ctx.lineTo(wristX - 4, wristY - 13)

      // Trailing edge returning to shoulder
      ctx.quadraticCurveTo(-4, 0, -6, 0)
      ctx.closePath()

      ctx.fillStyle = nearWingColor
      ctx.fill()

      // Primary feather tip accents
      ctx.fillStyle = primaryFeatherColor
      ctx.beginPath()
      ctx.moveTo(wristX, wristY)
      ctx.lineTo(wristX - 5, wristY - 4)
      ctx.lineTo(wristX - 3, wristY - 7)
      ctx.lineTo(wristX - 7, wristY - 10)
      ctx.lineTo(wristX - 4, wristY - 13)
      ctx.lineTo(wristX + 4, wristY - 8)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()

    ctx.restore()
  }

  const drawLeaf = (leaf: FallingLeaf, t: number) => {
    ctx.save()
    ctx.translate(leaf.x, leaf.y)
    ctx.rotate(leaf.angle)
    // 3D tumble flip
    const flip = Math.cos((t / 800) * leaf.flipSpeed + leaf.offset)
    ctx.scale(1, flip)

    const s = leaf.size
    ctx.fillStyle = leaf.color
    ctx.strokeStyle = 'rgba(60, 20, 5, 0.4)'
    ctx.lineWidth = 0.8

    if (leaf.leafType === 'maple') {
      // Canadian Maple leaf: 5 lobes
      ctx.beginPath()
      ctx.moveTo(0, s * 0.45)
      ctx.lineTo(0, s * 0.25)
      // left lower lobe
      ctx.lineTo(-s * 0.28, s * 0.15)
      ctx.lineTo(-s * 0.42, s * 0.05)
      ctx.lineTo(-s * 0.25, -s * 0.08)
      // left middle lobe
      ctx.lineTo(-s * 0.48, -s * 0.25)
      ctx.lineTo(-s * 0.22, -s * 0.25)
      // center lobe
      ctx.lineTo(0, -s * 0.5)
      // right middle lobe
      ctx.lineTo(s * 0.22, -s * 0.25)
      ctx.lineTo(s * 0.48, -s * 0.25)
      // right lower lobe
      ctx.lineTo(s * 0.25, -s * 0.08)
      ctx.lineTo(s * 0.42, s * 0.05)
      ctx.lineTo(s * 0.28, s * 0.15)
      ctx.lineTo(0, s * 0.25)
      ctx.closePath()
      ctx.fill()

      // Vein lines
      ctx.beginPath()
      ctx.moveTo(0, s * 0.45)
      ctx.lineTo(0, -s * 0.42)
      ctx.moveTo(0, 0)
      ctx.lineTo(-s * 0.35, -s * 0.18)
      ctx.moveTo(0, 0)
      ctx.lineTo(s * 0.35, -s * 0.18)
      ctx.stroke()
    } else if (leaf.leafType === 'oak') {
      // Rounded lobed oak leaf
      ctx.beginPath()
      ctx.moveTo(0, s * 0.5)
      ctx.lineTo(0, s * 0.35)
      ctx.bezierCurveTo(-s * 0.25, s * 0.28, -s * 0.35, s * 0.1, -s * 0.15, s * 0.02)
      ctx.bezierCurveTo(-s * 0.4, -s * 0.08, -s * 0.42, -s * 0.26, -s * 0.18, -s * 0.3)
      ctx.bezierCurveTo(-s * 0.3, -s * 0.42, -s * 0.15, -s * 0.55, 0, -s * 0.52)
      ctx.bezierCurveTo(s * 0.15, -s * 0.55, s * 0.3, -s * 0.42, s * 0.18, -s * 0.3)
      ctx.bezierCurveTo(s * 0.42, -s * 0.26, s * 0.4, -s * 0.08, s * 0.15, s * 0.02)
      ctx.bezierCurveTo(s * 0.35, s * 0.1, s * 0.25, s * 0.28, 0, s * 0.35)
      ctx.closePath()
      ctx.fill()

      // Central vein
      ctx.beginPath()
      ctx.moveTo(0, s * 0.5)
      ctx.lineTo(0, -s * 0.45)
      ctx.stroke()
    } else {
      // Birch: teardrop / heart serrated leaf
      ctx.beginPath()
      ctx.moveTo(0, s * 0.45)
      ctx.lineTo(0, s * 0.3)
      ctx.bezierCurveTo(-s * 0.38, s * 0.18, -s * 0.42, -s * 0.12, 0, -s * 0.5)
      ctx.bezierCurveTo(s * 0.42, -s * 0.12, s * 0.38, s * 0.18, 0, s * 0.3)
      ctx.closePath()
      ctx.fill()

      // Central vein
      ctx.beginPath()
      ctx.moveTo(0, s * 0.45)
      ctx.lineTo(0, -s * 0.42)
      ctx.stroke()
    }

    ctx.restore()
  }

  const drawLantern = (lantern: SkyLantern, t: number) => {
    ctx.save()
    ctx.translate(lantern.x, lantern.y)
    const s = lantern.size
    const flicker = Math.sin(t / 110 + lantern.offset) * 0.15 + 0.85

    // Outer warm ambient glow halo
    const glowRad = s * 1.5
    const glow = ctx.createRadialGradient(0, -s * 0.1, s * 0.2, 0, -s * 0.1, glowRad)
    glow.addColorStop(0, `rgba(251, 191, 36, ${0.45 * flicker})`)
    glow.addColorStop(0.5, `rgba(249, 115, 22, ${0.2 * flicker})`)
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, -s * 0.1, glowRad, 0, Math.PI * 2)
    ctx.fill()

    // Lantern paper body (slightly tapered cylinder/dome)
    const bodyGrad = ctx.createLinearGradient(-s * 0.5, -s * 0.7, s * 0.5, s * 0.5)
    bodyGrad.addColorStop(0, '#fef08a') // bright warm yellow center
    bodyGrad.addColorStop(0.3, '#f59e0b') // warm amber
    bodyGrad.addColorStop(0.8, lantern.color) // festive orange/red
    bodyGrad.addColorStop(1, '#b45309')

    ctx.fillStyle = bodyGrad
    ctx.beginPath()
    // Domed top
    ctx.moveTo(-s * 0.32, -s * 0.5)
    ctx.quadraticCurveTo(0, -s * 0.72, s * 0.32, -s * 0.5)
    // Tapering curved sides down to base
    ctx.quadraticCurveTo(s * 0.46, 0, s * 0.28, s * 0.45)
    ctx.lineTo(-s * 0.28, s * 0.45)
    ctx.quadraticCurveTo(-s * 0.46, 0, -s * 0.32, -s * 0.5)
    ctx.closePath()
    ctx.fill()

    // Bamboo/wire rim bottom opening
    ctx.strokeStyle = '#78350f'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.ellipse(0, s * 0.45, s * 0.28, s * 0.08, 0, 0, Math.PI * 2)
    ctx.stroke()

    // Flame / inner light at bottom opening
    ctx.fillStyle = `rgba(255, 255, 220, ${0.9 * flicker})`
    ctx.beginPath()
    ctx.ellipse(0, s * 0.38, s * 0.12, s * 0.16, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  const drawCandy = (c: FallingCandy, t: number) => {
    ctx.save()
    ctx.translate(c.x, c.y)
    ctx.rotate(c.angle)
    const s = c.size

    if (c.candyType === 'candycorn') {
      // Classic 3-tier candy corn with rounded corners
      // 1. White Tip (top)
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.moveTo(0, -s * 0.6)
      ctx.lineTo(-s * 0.16, -s * 0.22)
      ctx.lineTo(s * 0.16, -s * 0.22)
      ctx.closePath()
      ctx.fill()

      // 2. Orange Middle
      ctx.fillStyle = '#f97316'
      ctx.beginPath()
      ctx.moveTo(-s * 0.16, -s * 0.22)
      ctx.lineTo(-s * 0.32, s * 0.18)
      ctx.lineTo(s * 0.32, s * 0.18)
      ctx.lineTo(s * 0.16, -s * 0.22)
      ctx.closePath()
      ctx.fill()

      // 3. Golden Yellow Base with rounded bottom
      ctx.fillStyle = '#facc15'
      ctx.beginPath()
      ctx.moveTo(-s * 0.32, s * 0.18)
      ctx.quadraticCurveTo(-s * 0.38, s * 0.55, 0, s * 0.55)
      ctx.quadraticCurveTo(s * 0.38, s * 0.55, s * 0.32, s * 0.18)
      ctx.closePath()
      ctx.fill()
    } else if (c.candyType === 'wrapped') {
      // Shiny wrapped hard candy with crinkled wrapper tails
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.strokeStyle = c.color
      ctx.lineWidth = 0.8

      // Left wrapper tail
      ctx.beginPath()
      ctx.moveTo(-s * 0.35, 0)
      ctx.lineTo(-s * 0.7, -s * 0.32)
      ctx.lineTo(-s * 0.62, 0)
      ctx.lineTo(-s * 0.72, s * 0.32)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Right wrapper tail
      ctx.beginPath()
      ctx.moveTo(s * 0.35, 0)
      ctx.lineTo(s * 0.7, -s * 0.32)
      ctx.lineTo(s * 0.62, 0)
      ctx.lineTo(s * 0.72, s * 0.32)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Candy Center Oval
      ctx.fillStyle = c.color
      ctx.beginPath()
      ctx.ellipse(0, 0, s * 0.45, s * 0.32, 0, 0, Math.PI * 2)
      ctx.fill()

      // Shiny highlight curve
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(0, -s * 0.08, s * 0.25, Math.PI * 1.1, Math.PI * 1.8)
      ctx.stroke()
    } else {
      // Peppermint swirl pinwheel
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(0, 0, s * 0.45, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#e2e8f0'
      ctx.lineWidth = 0.8
      ctx.stroke()

      // Swirl blades
      ctx.fillStyle = c.color
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, s * 0.45, a, a + Math.PI / 4)
        ctx.closePath()
        ctx.fill()
      }
    }
    ctx.restore()
  }

  const drawWhimsicalCloud = (
    targetCtx: CanvasRenderingContext2D,
    c: WhimsicalCloud,
    t: number
  ) => {
    targetCtx.save()
    targetCtx.translate(c.x, c.y)
    targetCtx.scale(c.scale, c.scale)
    targetCtx.fillStyle = 'rgba(255, 255, 255, 0.46)'

    if (c.cloudType === 'cupcake') {
      // Cupcake Cloud: Billowing dome puff top + cherry puff + cup base
      targetCtx.beginPath()
      targetCtx.arc(0, -22, 6, 0, Math.PI * 2) // cherry / candle puff
      targetCtx.arc(-14, -10, 13, 0, Math.PI * 2)
      targetCtx.arc(0, -14, 15, 0, Math.PI * 2)
      targetCtx.arc(14, -10, 13, 0, Math.PI * 2)
      targetCtx.arc(-18, 6, 10, 0, Math.PI * 2)
      targetCtx.arc(0, 10, 12, 0, Math.PI * 2)
      targetCtx.arc(18, 6, 10, 0, Math.PI * 2)
      targetCtx.fill()

      // Frosting highlight curve
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
      targetCtx.lineWidth = 1.2
      targetCtx.beginPath()
      targetCtx.arc(0, -14, 11, Math.PI * 1.1, Math.PI * 1.7)
      targetCtx.stroke()
    } else if (c.cloudType === 'ghost') {
      // Friendly Ghost Cloud: Head puff + 2 arm puffs + wispy tail
      targetCtx.beginPath()
      targetCtx.arc(0, -14, 16, 0, Math.PI * 2)
      targetCtx.arc(-18, -4, 9, 0, Math.PI * 2)
      targetCtx.arc(18, -4, 9, 0, Math.PI * 2)
      targetCtx.arc(-8, 10, 10, 0, Math.PI * 2)
      targetCtx.arc(8, 12, 11, 0, Math.PI * 2)
      targetCtx.arc(0, 4, 14, 0, Math.PI * 2)
      targetCtx.fill()

      // Cute eye indentations
      targetCtx.fillStyle = 'rgba(219, 234, 254, 0.55)'
      targetCtx.beginPath()
      targetCtx.arc(-5, -14, 2.2, 0, Math.PI * 2)
      targetCtx.arc(5, -14, 2.2, 0, Math.PI * 2)
      targetCtx.fill()
    } else {
      // Pumpkin Cloud: 3 side-by-side billowing puffs + little cloud stem
      targetCtx.beginPath()
      targetCtx.rect(-3, -24, 6, 8)
      targetCtx.arc(-16, -4, 15, 0, Math.PI * 2)
      targetCtx.arc(0, -6, 18, 0, Math.PI * 2)
      targetCtx.arc(16, -4, 15, 0, Math.PI * 2)
      targetCtx.arc(0, 8, 14, 0, Math.PI * 2)
      targetCtx.fill()
    }
    targetCtx.restore()
  }

  const drawBatCakeMission = (
    targetCtx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    dir: 1 | -1,
    t: number,
    isBirthday = false
  ) => {
    targetCtx.save()
    targetCtx.translate(x, y)
    targetCtx.scale(dir * scale, scale)

    const sway = Math.sin(t / 380) * 0.08
    const flap = t / 85

    // 1. Left bat
    targetCtx.save()
    targetCtx.translate(-44, -22)
    drawBat(targetCtx, 0, 0, flap, 0.9, 1, 0.08, false, false, 'day')
    // Tiny cool black sunglasses
    targetCtx.fillStyle = '#0f172a'
    targetCtx.fillRect(-4, -4, 3.2, 2.2)
    targetCtx.fillRect(0.8, -4, 3.2, 2.2)
    targetCtx.fillRect(-1.2, -3.2, 2.4, 0.8)
    targetCtx.strokeStyle = 'rgba(255,255,255,0.7)'
    targetCtx.lineWidth = 0.5
    targetCtx.beginPath()
    targetCtx.moveTo(-3, -3.2)
    targetCtx.lineTo(-1.8, -2.4)
    targetCtx.stroke()
    targetCtx.restore()

    // 2. Right bat
    targetCtx.save()
    targetCtx.translate(44, -22)
    drawBat(targetCtx, 0, 0, flap + 0.45, 0.9, 1, -0.08, false, false, 'day')
    // Tiny cool black sunglasses
    targetCtx.fillStyle = '#0f172a'
    targetCtx.fillRect(-4, -4, 3.2, 2.2)
    targetCtx.fillRect(0.8, -4, 3.2, 2.2)
    targetCtx.fillRect(-1.2, -3.2, 2.4, 0.8)
    targetCtx.strokeStyle = 'rgba(255,255,255,0.7)'
    targetCtx.lineWidth = 0.5
    targetCtx.beginPath()
    targetCtx.moveTo(-3, -3.2)
    targetCtx.lineTo(-1.8, -2.4)
    targetCtx.stroke()
    targetCtx.restore()

    // 3. Silky Golden Hanging Ribbons from Bat Claws down to Cake
    targetCtx.strokeStyle = '#f59e0b'
    targetCtx.lineWidth = 1.6
    targetCtx.lineCap = 'round'
    targetCtx.beginPath()
    targetCtx.moveTo(-42, -14)
    targetCtx.quadraticCurveTo(-38, 2, -26, 12)
    targetCtx.moveTo(42, -14)
    targetCtx.quadraticCurveTo(38, 2, 26, 12)
    targetCtx.stroke()

    // Ribbon bow knots at cake attachment points
    targetCtx.fillStyle = '#ec4899'
    targetCtx.beginPath()
    targetCtx.arc(-26, 12, 2.5, 0, Math.PI * 2)
    targetCtx.arc(26, 12, 2.5, 0, Math.PI * 2)
    targetCtx.fill()

    // 4. The 3-Tier Birthday Cake
    targetCtx.save()
    targetCtx.translate(0, 14)
    targetCtx.rotate(sway)

    // Soft cake drop shadow
    targetCtx.fillStyle = 'rgba(15, 23, 42, 0.15)'
    targetCtx.beginPath()
    targetCtx.ellipse(0, 32, 34, 6, 0, 0, Math.PI * 2)
    targetCtx.fill()

    // --- Bottom Tier (Sky Blue with Cream Frosting & Sprinkles) ---
    targetCtx.fillStyle = '#38bdf8'
    targetCtx.beginPath()
    if (typeof targetCtx.roundRect === 'function') {
      targetCtx.roundRect(-30, 10, 60, 20, [0, 0, 4, 4])
    } else {
      targetCtx.rect(-30, 10, 60, 20)
    }
    targetCtx.fill()
    targetCtx.strokeStyle = '#0284c7'
    targetCtx.lineWidth = 0.8
    targetCtx.stroke()

    // Bottom tier scalloped white border
    targetCtx.fillStyle = '#ffffff'
    for (let bx = -27; bx <= 27; bx += 9) {
      targetCtx.beginPath()
      targetCtx.arc(bx, 11, 4.5, 0, Math.PI)
      targetCtx.fill()
    }
    // Bottom tier colorful sprinkles
    const spColors = ['#f43f5e', '#facc15', '#a855f7', '#4ade80', '#ffffff']
    for (let si = 0; si < 8; si++) {
      targetCtx.fillStyle = spColors[si % spColors.length]
      targetCtx.fillRect(-24 + si * 6.5, 20 + (si % 2 === 0 ? -2 : 3), 3, 1.6)
    }

    // --- Middle Tier (Strawberry Pink with Icing Drips) ---
    targetCtx.fillStyle = '#ec4899'
    targetCtx.beginPath()
    if (typeof targetCtx.roundRect === 'function') {
      targetCtx.roundRect(-21, -4, 42, 16, [0, 0, 3, 3])
    } else {
      targetCtx.rect(-21, -4, 42, 16)
    }
    targetCtx.fill()
    targetCtx.strokeStyle = '#be185d'
    targetCtx.lineWidth = 0.8
    targetCtx.stroke()

    // Middle tier dripping white frosting
    targetCtx.fillStyle = '#ffffff'
    targetCtx.beginPath()
    targetCtx.moveTo(-21, -4)
    targetCtx.lineTo(21, -4)
    targetCtx.lineTo(21, 0)
    targetCtx.quadraticCurveTo(16, 6, 12, 1)
    targetCtx.quadraticCurveTo(7, 7, 3, 0)
    targetCtx.quadraticCurveTo(-2, 7, -7, 1)
    targetCtx.quadraticCurveTo(-12, 6, -16, 0)
    targetCtx.lineTo(-21, 0)
    targetCtx.closePath()
    targetCtx.fill()

    // --- Top Tier (Golden Vanilla Buttercream) ---
    targetCtx.fillStyle = '#fef08a'
    targetCtx.beginPath()
    if (typeof targetCtx.roundRect === 'function') {
      targetCtx.roundRect(-13, -16, 26, 14, [0, 0, 2, 2])
    } else {
      targetCtx.rect(-13, -16, 26, 14)
    }
    targetCtx.fill()
    targetCtx.strokeStyle = '#facc15'
    targetCtx.lineWidth = 0.8
    targetCtx.stroke()

    // Top tier decorative piping
    targetCtx.fillStyle = '#f43f5e'
    for (let tx = -10; tx <= 10; tx += 5) {
      targetCtx.beginPath()
      targetCtx.arc(tx, -16, 2.2, 0, Math.PI * 2)
      targetCtx.fill()
    }

    // --- Birthday Candles on Top Tier ---
    if (isBirthday) {
      // Swara's 9th Birthday: Glowing Numeral "9" Center Candle flanked by mini pastel candles!
      // 1. Flanking mini candles
      const sideCandles = [
        { cx: -11, color: '#38bdf8' },
        { cx: 11, color: '#c084fc' },
      ]
      for (const sc of sideCandles) {
        targetCtx.fillStyle = sc.color
        targetCtx.fillRect(sc.cx - 1.2, -26, 2.4, 10)
        targetCtx.strokeStyle = '#475569'
        targetCtx.lineWidth = 0.7
        targetCtx.beginPath()
        targetCtx.moveTo(sc.cx, -26)
        targetCtx.lineTo(sc.cx, -28)
        targetCtx.stroke()

        const f = Math.sin(t / 60 + sc.cx) * 1.2
        targetCtx.fillStyle = 'rgba(254, 240, 138, 0.85)'
        targetCtx.beginPath()
        targetCtx.arc(sc.cx, -30 + f * 0.3, 5, 0, Math.PI * 2)
        targetCtx.fill()

        targetCtx.fillStyle = '#ffffff'
        targetCtx.beginPath()
        targetCtx.ellipse(sc.cx, -30 + f * 0.3, 1.0, 2.2, 0, 0, Math.PI * 2)
        targetCtx.fill()
      }

      // 2. Center Numeral "9" Birthday Candle (Thin, clean, elegant sculpted candle)
      targetCtx.save()
      if (dir === -1) {
        targetCtx.scale(-1, 1) // Invert scale so the numeral 9 is never backwards when flying right-to-left
      }

      // Slender toothpick base inserted into frosting
      targetCtx.strokeStyle = '#cbd5e1'
      targetCtx.lineWidth = 1.0
      targetCtx.beginPath()
      targetCtx.moveTo(0, -14)
      targetCtx.lineTo(0, -17)
      targetCtx.stroke()

      // Slender Numeral 9 Typography (bold 19px, thin 1.2px outline so loop and tail remain wide open and clear)
      targetCtx.font = "bold 19px system-ui, -apple-system, sans-serif"
      targetCtx.textAlign = 'center'
      targetCtx.textBaseline = 'bottom'

      // Clean, thin crisp white border (only 1.2px so the loop never chokes)
      targetCtx.lineWidth = 1.2
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
      targetCtx.lineJoin = 'round'
      targetCtx.strokeText('9', 0, -16)

      // Warm Golden Honeycomb Gradient
      const candleGrad = targetCtx.createLinearGradient(0, -34, 0, -16)
      candleGrad.addColorStop(0, '#fef08a') // bright lemon gold
      candleGrad.addColorStop(0.5, '#facc15') // warm celebration gold
      candleGrad.addColorStop(1, '#f59e0b') // amber
      targetCtx.fillStyle = candleGrad
      targetCtx.fillText('9', 0, -16)

      // Wick at top of the 9
      targetCtx.strokeStyle = '#334155'
      targetCtx.lineWidth = 0.8
      targetCtx.beginPath()
      targetCtx.moveTo(0, -34)
      targetCtx.lineTo(0, -37)
      targetCtx.stroke()

      // Candle Flame with Warm Golden Aura
      const flicker = Math.sin(t / 45) * 1.4
      const flameGlow = targetCtx.createRadialGradient(0, -41 + flicker * 0.35, 0.5, 0, -41 + flicker * 0.35, 8.5)
      flameGlow.addColorStop(0, 'rgba(254, 240, 138, 0.95)')
      flameGlow.addColorStop(0.4, 'rgba(249, 115, 22, 0.75)')
      flameGlow.addColorStop(1, 'rgba(249, 115, 22, 0)')
      targetCtx.fillStyle = flameGlow
      targetCtx.beginPath()
      targetCtx.arc(0, -41 + flicker * 0.35, 8.5, 0, Math.PI * 2)
      targetCtx.fill()

      // Teardrop Flame Core
      targetCtx.fillStyle = '#ffffff'
      targetCtx.beginPath()
      targetCtx.ellipse(0, -41 + flicker * 0.35, 1.3, 2.8 + flicker * 0.35, 0, 0, Math.PI * 2)
      targetCtx.fill()

      targetCtx.restore()
    } else {
      // Standard 3 Lit Birthday Candles
      const candleX = [-8, 0, 8]
      const candleColors = ['#f43f5e', '#38bdf8', '#a855f7']
      for (let ci = 0; ci < 3; ci++) {
        const cx = candleX[ci]
        targetCtx.fillStyle = candleColors[ci]
        targetCtx.fillRect(cx - 1.5, -28, 3, 12)
        targetCtx.strokeStyle = '#475569'
        targetCtx.lineWidth = 0.8
        targetCtx.beginPath()
        targetCtx.moveTo(cx, -28)
        targetCtx.lineTo(cx, -30)
        targetCtx.stroke()

        const flicker = Math.sin(t / 50 + ci * 2) * 1.5
        const flameGlow = targetCtx.createRadialGradient(cx, -33 + flicker * 0.4, 0.5, cx, -33 + flicker * 0.4, 8)
        flameGlow.addColorStop(0, 'rgba(254, 240, 138, 0.95)')
        flameGlow.addColorStop(0.4, 'rgba(249, 115, 22, 0.75)')
        flameGlow.addColorStop(1, 'rgba(249, 115, 22, 0)')
        targetCtx.fillStyle = flameGlow
        targetCtx.beginPath()
        targetCtx.arc(cx, -33 + flicker * 0.4, 8, 0, Math.PI * 2)
        targetCtx.fill()

        targetCtx.fillStyle = '#ffffff'
        targetCtx.beginPath()
        targetCtx.ellipse(cx, -33 + flicker * 0.4, 1.4, 3 + flicker * 0.4, 0, 0, Math.PI * 2)
        targetCtx.fill()
      }
    }

    targetCtx.restore()
    targetCtx.restore()
  }

  const drawWitch = (
    targetCtx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string,
    dir: 1 | -1,
    t: number,
    isBirthday = false
  ) => {
    targetCtx.save()
    targetCtx.translate(x, y)
    targetCtx.scale(dir * scale, scale)

    const outlineColor = 'rgba(156, 163, 175, 0.95)' // Clean crisp neutral gray (#9ca3af)

    // 1. Broomstick
    targetCtx.strokeStyle = '#5c3a21'
    targetCtx.lineWidth = 2.4
    targetCtx.lineCap = 'round'
    targetCtx.beginPath()
    targetCtx.moveTo(-32, 6)
    targetCtx.lineTo(30, -5)
    targetCtx.stroke()

    // Broomstick thin gray outline highlight
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.6
    targetCtx.beginPath()
    targetCtx.moveTo(-32, 4.8)
    targetCtx.lineTo(30, -6.2)
    targetCtx.stroke()

    // 2. Straw bristles at rear of broom
    targetCtx.fillStyle = '#b45309'
    targetCtx.beginPath()
    targetCtx.moveTo(-28, 5)
    targetCtx.lineTo(-46, -3)
    targetCtx.lineTo(-50, 6)
    targetCtx.lineTo(-45, 14)
    targetCtx.lineTo(-29, 8)
    targetCtx.closePath()
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    // Straw twigs detail strokes
    targetCtx.strokeStyle = '#78350f'
    targetCtx.lineWidth = 1.2
    targetCtx.beginPath()
    targetCtx.moveTo(-28, 6)
    targetCtx.lineTo(-52, 2)
    targetCtx.moveTo(-28, 6.5)
    targetCtx.lineTo(-48, 10)
    targetCtx.stroke()

    // Twine band binding the broom bristles
    targetCtx.strokeStyle = '#d97706'
    targetCtx.lineWidth = 2
    targetCtx.beginPath()
    targetCtx.moveTo(-30, 4)
    targetCtx.lineTo(-29, 8)
    targetCtx.stroke()

    // 3. Witch silhouette (body, dress, cape, hat)
    targetCtx.fillStyle = color

    // Billowing cloak behind her
    const capeWave = Math.sin(t / 140) * 3
    targetCtx.beginPath()
    targetCtx.moveTo(3, -15)
    targetCtx.quadraticCurveTo(-10, -10, -22 + capeWave, -2)
    targetCtx.quadraticCurveTo(-15, 6, -2, 5)
    targetCtx.lineTo(3, -15)
    targetCtx.closePath()
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    // Torso & sitting legs
    targetCtx.beginPath()
    targetCtx.moveTo(-2, 4)
    targetCtx.lineTo(4, -15)
    targetCtx.lineTo(8, -13)
    targetCtx.lineTo(12, 2)
    targetCtx.lineTo(17, 3)
    targetCtx.lineTo(14, 5)
    targetCtx.lineTo(5, 5)
    targetCtx.lineTo(-2, 4)
    targetCtx.closePath()
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    // Arm reaching forward holding broomstick (outline undercoat + dark fill)
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 3.2
    targetCtx.lineCap = 'round'
    targetCtx.beginPath()
    targetCtx.moveTo(4, -13)
    targetCtx.lineTo(9, -7)
    targetCtx.lineTo(15, -2)
    targetCtx.stroke()

    targetCtx.strokeStyle = color
    targetCtx.lineWidth = 2.0
    targetCtx.beginPath()
    targetCtx.moveTo(4, -13)
    targetCtx.lineTo(9, -7)
    targetCtx.lineTo(15, -2)
    targetCtx.stroke()

    // Head and profile (hooked nose & chin)
    targetCtx.beginPath()
    targetCtx.arc(8, -19, 4.5, 0, Math.PI * 2)
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    // Pointed nose & chin profile
    targetCtx.beginPath()
    targetCtx.moveTo(11, -21)
    targetCtx.lineTo(15, -19)
    targetCtx.lineTo(11, -17)
    targetCtx.lineTo(14, -15)
    targetCtx.lineTo(9, -15)
    targetCtx.closePath()
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    // 4. Iconic Witch Hat
    targetCtx.save()
    targetCtx.translate(8, -22)
    targetCtx.rotate(-0.2)

    // Wide Brim
    targetCtx.fillStyle = color
    targetCtx.beginPath()
    targetCtx.ellipse(0, 0, 11, 2.5, 0, 0, Math.PI * 2)
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    // Hat Band (orange ribbon)
    targetCtx.fillStyle = '#ea580c'
    targetCtx.fillRect(-5, -3, 10, 2)

    // Cone of hat bending backward
    targetCtx.fillStyle = color
    targetCtx.beginPath()
    targetCtx.moveTo(-5, -2)
    targetCtx.lineTo(5, -2)
    targetCtx.quadraticCurveTo(3, -12, -2, -18)
    targetCtx.lineTo(-6, -17)
    targetCtx.quadraticCurveTo(-1, -10, -5, -2)
    targetCtx.closePath()
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.7
    targetCtx.stroke()

    targetCtx.restore()

    // 5. Tiny black cat riding behind her on the broom
    targetCtx.fillStyle = color
    targetCtx.beginPath()
    targetCtx.ellipse(-14, 2, 3.5, 2.5, -0.2, 0, Math.PI * 2)
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.6
    targetCtx.stroke()

    targetCtx.beginPath()
    targetCtx.arc(-11, -1, 2.2, 0, Math.PI * 2)
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.6
    targetCtx.stroke()

    targetCtx.beginPath()
    targetCtx.moveTo(-12, -2)
    targetCtx.lineTo(-12.5, -4.5)
    targetCtx.lineTo(-10.5, -3)
    targetCtx.moveTo(-10.5, -3)
    targetCtx.lineTo(-9.5, -4.5)
    targetCtx.lineTo(-9, -2)
    targetCtx.fill()
    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 0.6
    targetCtx.stroke()

    targetCtx.strokeStyle = outlineColor
    targetCtx.lineWidth = 2.0
    targetCtx.beginPath()
    targetCtx.moveTo(-17, 3)
    targetCtx.quadraticCurveTo(-22, 1, -20, -3)
    targetCtx.stroke()

    targetCtx.strokeStyle = color
    targetCtx.lineWidth = 1.2
    targetCtx.beginPath()
    targetCtx.moveTo(-17, 3)
    targetCtx.quadraticCurveTo(-22, 1, -20, -3)
    targetCtx.stroke()

    // Tiny glowing cat eyes
    targetCtx.fillStyle = '#a3e635'
    targetCtx.beginPath()
    targetCtx.arc(-10.2, -1.2, 0.45, 0, Math.PI * 2)
    targetCtx.arc(-11.5, -1.2, 0.45, 0, Math.PI * 2)
    targetCtx.fill()

    // Cat Birthday Party Hat (tiny party cone on kitten's head between ears)
    if (isBirthday) {
      targetCtx.save()
      targetCtx.translate(-11, -3.2)
      targetCtx.rotate(-0.15) // tilted slightly back in the wind

      // Mini Party Cone: height 7.5, base width 3.6
      targetCtx.beginPath()
      targetCtx.moveTo(-1.8, 0)
      targetCtx.lineTo(0, -7.5)
      targetCtx.lineTo(1.8, 0)
      targetCtx.closePath()
      targetCtx.fillStyle = '#8b5cf6' // vibrant royal purple
      targetCtx.fill()
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
      targetCtx.lineWidth = 0.4
      targetCtx.stroke()

      // Cute stripes on mini cone
      targetCtx.beginPath()
      targetCtx.moveTo(-1.2, -2)
      targetCtx.lineTo(0, -7.5)
      targetCtx.lineTo(0.5, -4.8)
      targetCtx.closePath()
      targetCtx.fillStyle = '#facc15' // yellow stripe
      targetCtx.fill()

      targetCtx.beginPath()
      targetCtx.moveTo(0.6, 0)
      targetCtx.lineTo(0, -7.5)
      targetCtx.lineTo(1.4, -2.5)
      targetCtx.closePath()
      targetCtx.fillStyle = '#38bdf8' // blue stripe
      targetCtx.fill()

      // Mini ruffled trim at base
      targetCtx.fillStyle = '#fef08a'
      targetCtx.beginPath()
      targetCtx.ellipse(0, 0, 2.0, 0.7, 0, 0, Math.PI * 2)
      targetCtx.fill()

      // Tiny pom-pom on top
      targetCtx.fillStyle = '#facc15'
      targetCtx.beginPath()
      targetCtx.arc(0, -7.5, 1.1, 0, Math.PI * 2)
      targetCtx.fill()
      targetCtx.strokeStyle = '#ffffff'
      targetCtx.lineWidth = 0.3
      targetCtx.stroke()

      targetCtx.restore()
    }

    // 6. Swara's Birthday Celebration: Trailing Birthday Banner & Floating Balloons behind the broom!
    if (isBirthday) {
      // Cord connecting broom bristles to banner
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
      targetCtx.lineWidth = 0.9
      targetCtx.beginPath()
      targetCtx.moveTo(-46, 3)
      targetCtx.lineTo(-65, 3)
      targetCtx.moveTo(-46, 9)
      targetCtx.lineTo(-65, 9)
      targetCtx.stroke()

      // Trailing Streamer Banner
      const bannerW = 145
      const bannerH = 17
      const bannerX = -65 - bannerW
      const bannerY = -2
      const wave = Math.sin(t / 180) * 2.2

      targetCtx.save()
      targetCtx.translate(0, wave)

      // Banner background ribbon (festive magenta gradient with golden borders)
      targetCtx.fillStyle = '#ec4899'
      targetCtx.beginPath()
      targetCtx.moveTo(bannerX + bannerW, bannerY)
      targetCtx.lineTo(bannerX + 10, bannerY)
      targetCtx.lineTo(bannerX, bannerY + bannerH / 2) // Swallowtail notch
      targetCtx.lineTo(bannerX + 10, bannerY + bannerH)
      targetCtx.lineTo(bannerX + bannerW, bannerY + bannerH)
      targetCtx.closePath()
      targetCtx.fill()

      // Golden border trim
      targetCtx.strokeStyle = '#facc15'
      targetCtx.lineWidth = 1.0
      targetCtx.stroke()

      // Banner text
      targetCtx.save()
      const textCenterX = bannerX + bannerW / 2 + 5
      const textCenterY = bannerY + bannerH / 2
      targetCtx.translate(textCenterX, textCenterY)
      if (dir === -1) {
        targetCtx.scale(-1, 1) // Invert negative scale so text is always read normally left-to-right!
      }
      targetCtx.fillStyle = '#ffffff'
      targetCtx.font = "bold 9px system-ui, -apple-system, sans-serif"
      targetCtx.textAlign = 'center'
      targetCtx.textBaseline = 'middle'
      targetCtx.fillText('★ HAPPY BIRTHDAY SWARA! 🎂 ★', 0, 0)
      targetCtx.restore()

      targetCtx.restore()

      // 1. Shimmering Rose-Gold Metallic Foil "9" Birthday Balloon
      const bobFoil = Math.sin(t / 240 + 0.5) * 3.5
      const foilX = -20
      const foilY = -52 + bobFoil

      // Golden curly ribbon string from broom to foil balloon
      targetCtx.strokeStyle = '#facc15'
      targetCtx.lineWidth = 0.9
      targetCtx.beginPath()
      targetCtx.moveTo(-30, 4)
      targetCtx.bezierCurveTo(-26, -15, -16, -30, foilX, foilY + 14)
      targetCtx.stroke()

      // Small balloon tie knot / nozzle
      targetCtx.fillStyle = '#f43f5e'
      targetCtx.beginPath()
      targetCtx.moveTo(foilX - 2.5, foilY + 12)
      targetCtx.lineTo(foilX + 2.5, foilY + 12)
      targetCtx.lineTo(foilX, foilY + 15)
      targetCtx.closePath()
      targetCtx.fill()

      targetCtx.save()
      targetCtx.translate(foilX, foilY)
      if (dir === -1) {
        targetCtx.scale(-1, 1) // Invert scale so the 9 reads correctly regardless of flight direction
      }
      const foilTilt = Math.sin(t / 320) * 0.12
      targetCtx.rotate(foilTilt)

      targetCtx.font = "900 24px system-ui, -apple-system, sans-serif"
      targetCtx.textAlign = 'center'
      targetCtx.textBaseline = 'middle'

      // Puffy inflated foil balloon outer aura / seam
      targetCtx.lineWidth = 5.5
      targetCtx.strokeStyle = 'rgba(244, 63, 94, 0.45)'
      targetCtx.lineJoin = 'round'
      targetCtx.strokeText('9', 0, 0)

      // Rich metallic rim
      targetCtx.lineWidth = 3.0
      targetCtx.strokeStyle = '#be123c'
      targetCtx.strokeText('9', 0, 0)

      // Metallic Rose-Gold Gradient Fill with 3D Sheen
      const foilGrad = targetCtx.createLinearGradient(-8, -12, 8, 12)
      foilGrad.addColorStop(0, '#ffe4e6') // luminous rose-gold specular
      foilGrad.addColorStop(0.2, '#f43f5e') // vibrant celebratory rose
      foilGrad.addColorStop(0.5, '#fecdd3') // central metallic highlight
      foilGrad.addColorStop(0.8, '#e11d48') // deep ruby reflection
      foilGrad.addColorStop(1, '#9f1239') // bottom shadow
      targetCtx.fillStyle = foilGrad
      targetCtx.fillText('9', 0, 0)

      // Specular glint curve on the top loop
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      targetCtx.lineWidth = 1.3
      targetCtx.lineCap = 'round'
      targetCtx.beginPath()
      targetCtx.arc(-1.5, -5.5, 4.2, -Math.PI * 0.8, -Math.PI * 0.2)
      targetCtx.stroke()

      // Specular glint on the bottom tail
      targetCtx.beginPath()
      targetCtx.moveTo(3.5, 3)
      targetCtx.quadraticCurveTo(2.5, 8, -1, 9.5)
      targetCtx.stroke()

      targetCtx.restore()

      // 2. Mini helium balloons tied to broom
      const drawMiniBalloon = (bx: number, by: number, bColor: string, shineColor: string) => {
        targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.65)'
        targetCtx.lineWidth = 0.7
        targetCtx.beginPath()
        targetCtx.moveTo(-30, 4)
        targetCtx.quadraticCurveTo(-26, (by + 4) / 2, bx, by + 10)
        targetCtx.stroke()

        targetCtx.fillStyle = bColor
        targetCtx.beginPath()
        targetCtx.ellipse(bx, by, 6, 8, 0, 0, Math.PI * 2)
        targetCtx.fill()

        targetCtx.fillStyle = shineColor
        targetCtx.beginPath()
        targetCtx.ellipse(bx - 2, by - 2.5, 1.8, 3.5, -0.3, 0, Math.PI * 2)
        targetCtx.fill()
      }

      const bob1 = Math.sin(t / 220) * 3
      const bob2 = Math.sin(t / 260 + 1) * 3
      const bob3 = Math.sin(t / 200 + 2) * 3

      drawMiniBalloon(-32, -28 + bob1, '#f43f5e', '#fecdd3') // Pink
      drawMiniBalloon(-20, -38 + bob2, '#38bdf8', '#e0f2fe') // Cyan
      drawMiniBalloon(-10, -30 + bob3, '#facc15', '#fef9c3') // Gold
    }

    targetCtx.restore()
  }

  const drawSanta = (
    x: number,
    y: number,
    scale: number,
    dir: 1 | -1,
    t: number
  ) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(dir * scale, scale)

    // Reindeer 1 (lead Rudolph at x = 70) and Reindeer 2 (at x = 36)
    const drawReindeer = (rx: number, ry: number, isLead: boolean) => {
      const gallop = Math.sin(t / 75 + rx) * 4
      ctx.save()
      ctx.translate(rx, ry + gallop * 0.3)

      // Reindeer Body
      ctx.fillStyle = '#78350f'
      ctx.beginPath()
      ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2)
      ctx.fill()

      // Neck & Chest
      ctx.beginPath()
      ctx.moveTo(8, -2)
      ctx.lineTo(16, -14)
      ctx.lineTo(11, -15)
      ctx.lineTo(4, 2)
      ctx.closePath()
      ctx.fill()

      // Head
      ctx.beginPath()
      ctx.ellipse(17, -15, 6, 4, 0.2, 0, Math.PI * 2)
      ctx.fill()

      // Antlers
      ctx.strokeStyle = '#451a03'
      ctx.lineWidth = 1.6
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(15, -18)
      ctx.lineTo(14, -26)
      ctx.lineTo(11, -28)
      ctx.moveTo(14, -23)
      ctx.lineTo(18, -26)
      ctx.stroke()

      // Galloping legs
      const legFront = Math.sin(t / 75 + rx) * 5
      const legBack = -legFront
      ctx.strokeStyle = '#78350f'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(8, 4)
      ctx.lineTo(15 + legFront, 15)
      ctx.moveTo(-8, 4)
      ctx.lineTo(-15 + legBack, 14)
      ctx.stroke()

      // Nose
      if (isLead) {
        ctx.fillStyle = '#ef4444'
        ctx.beginPath()
        ctx.arc(23, -15, 2.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(239, 68, 68, 0.45)'
        ctx.beginPath()
        ctx.arc(23, -15, 6, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillStyle = '#1c1917'
        ctx.beginPath()
        ctx.arc(22, -15, 1.5, 0, Math.PI * 2)
        ctx.fill()
      }

      // Red harness with bell
      ctx.strokeStyle = '#dc2626'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(0, 0, 8, -Math.PI / 2, Math.PI / 2)
      ctx.stroke()
      ctx.fillStyle = '#facc15'
      ctx.beginPath()
      ctx.arc(4, 4, 1.5, 0, Math.PI * 2)
      ctx.fill()

      ctx.restore()
    }

    drawReindeer(70, -4, true)
    drawReindeer(36, -2, false)

    // Golden reins from Santa to reindeer
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(-6, -8)
    ctx.quadraticCurveTo(15, -4, 36, -4)
    ctx.quadraticCurveTo(52, -6, 70, -6)
    ctx.stroke()

    // Sleigh: Golden Runners underneath
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(-36, 12)
    ctx.lineTo(8, 12)
    ctx.quadraticCurveTo(18, 12, 16, 4)
    ctx.moveTo(-32, 12)
    ctx.lineTo(-28, 4)
    ctx.moveTo(-2, 12)
    ctx.lineTo(2, 4)
    ctx.stroke()

    // Sleigh Red Body
    ctx.fillStyle = '#b91c1c'
    ctx.beginPath()
    ctx.moveTo(-34, 4)
    ctx.quadraticCurveTo(-38, -6, -26, -4)
    ctx.lineTo(2, -4)
    ctx.quadraticCurveTo(12, -4, 8, 4)
    ctx.lineTo(-30, 4)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 1.8
    ctx.stroke()

    // Giant toy sack in the back of sleigh
    ctx.fillStyle = '#15803d'
    ctx.beginPath()
    ctx.ellipse(-26, -10, 11, 13, -0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#dc2626'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(-30, -18)
    ctx.lineTo(-22, -18)
    ctx.stroke()

    // Santa in sleigh
    // Body & Belt
    ctx.fillStyle = '#dc2626'
    ctx.beginPath()
    ctx.ellipse(-10, -8, 9, 10, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1c1917'
    ctx.fillRect(-16, -6, 13, 3)
    ctx.fillStyle = '#facc15'
    ctx.fillRect(-11, -7, 4, 5)

    // White Beard
    ctx.fillStyle = '#f8fafc'
    ctx.beginPath()
    ctx.ellipse(-6, -13, 6, 7, 0.2, 0, Math.PI * 2)
    ctx.fill()

    // Face & Nose
    ctx.fillStyle = '#fde68a'
    ctx.beginPath()
    ctx.arc(-7, -18, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f43f5e'
    ctx.beginPath()
    ctx.arc(-5, -17, 1.6, 0, Math.PI * 2)
    ctx.fill()

    // Red Hat & white trim & pompom
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.ellipse(-8, -22, 6, 2.5, 0.1, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#dc2626'
    ctx.beginPath()
    ctx.moveTo(-13, -22)
    ctx.lineTo(-3, -22)
    ctx.quadraticCurveTo(-14, -30, -22, -24)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(-22, -24, 2.8, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  let seasonCheckedAt = 0
  let season: {
    swaraBirthday: boolean
    october: boolean
    november: boolean
    diwali: boolean
    christmasDay: boolean
    christmasSeason: boolean
    christmasEveEvening: boolean
    newYearSeason: boolean
  } | null = null

  const frame = (t: number) => {
    raf = requestAnimationFrame(frame)
    const state = get()
    if (state.paused || document.hidden) return
    if (dpr !== dprFor(state)) resize()

    // Give moving rockets a smoother cadence while keeping idle ambience cheap.
    const movingFireworks = rockets.length > 0 || sparks.length > 0
    const budget = movingFireworks ? (state.quality === 'low' ? 50 : 1000 / 30 - 1) : frameBudget(state)
    if (t - lastDraw < budget) return
    const dt = Math.min(0.08, (t - lastDraw) / 1000)
    lastDraw = t

    const { phase, kind } = state
    const daylight = phase === 'day' || phase === 'dawn'
    const calm = kind === 'clear' || kind === 'cloudy'

    // Calendar flags change at most a few times a day; refresh them once a
    // second instead of re-deriving them on every frame.
    if (t - seasonCheckedAt > 1000 || !season) {
      seasonCheckedAt = t
      const seasonalDate = getSeasonalDate()
      season = {
        swaraBirthday: isSwaraBirthday(seasonalDate),
        october: isOctober(seasonalDate),
        november: isNovember(seasonalDate),
        diwali: isDiwaliSeason(seasonalDate),
        christmasDay: isChristmasDay(seasonalDate),
        christmasSeason: isChristmasSeason(seasonalDate),
        christmasEveEvening: isChristmasEveEvening(seasonalDate, null, getQueryParam('holiday') || getQueryParam('season')),
        newYearSeason: isNewYearSeason(seasonalDate),
      }
    }
    const { swaraBirthday, october, november, diwali, christmasDay, christmasSeason, christmasEveEvening, newYearSeason } = season

    // Decide whether this layer has anything to render at all. A clear day has
    // no weather and no fireflies, so the canvas would otherwise clear and
    // composite a full-screen transparent layer 30x/sec for nothing. Hide the
    // element entirely in that case so the compositor skips it.
    const wantsWeather = kind === 'rainy' || kind === 'stormy' || kind === 'snowy'
    const wantsAmbientDecSnow = christmasSeason && !wantsWeather
    const wantsFlies = (phase === 'night' || phase === 'dusk') && calm && !christmasSeason
    const wantsLeaves = november && !diwali && calm
    const wantsLanterns = diwali && (phase === 'night' || phase === 'dusk') && calm
    const wantsDiwaliGround = diwali && calm
    const wantsDiwaliFireworks = diwali && calm
    const wantsSwaraFireworks = swaraBirthday && (phase === 'dusk' || phase === 'night') && calm
    const batsPossible = october && calm
    const creaturesPossible = !diwali && !christmasSeason && calm && (daylight || november)
    const witchPossible = october && calm
    // Santa flies on Christmas Eve evening and all Christmas Day in any weather!
    const santaPossible = christmasDay || christmasEveEvening
    const wantsCandy = daylight && (swaraBirthday || getQueryParam('candy') === '1') && calm
    const batCakePossible = (swaraBirthday || Boolean(getQueryParam('batcake'))) && calm

    const active =
      wantsWeather ||
      wantsAmbientDecSnow ||
      wantsFlies ||
      wantsLeaves ||
      wantsLanterns ||
      wantsDiwaliGround ||
      wantsDiwaliFireworks ||
      wantsSwaraFireworks ||
      wantsCandy ||
      batSwarm !== null ||
      flock !== null ||
      witch !== null ||
      batCake !== null ||
      santa !== null ||
      christmasDay ||
      newYearSeason ||
      (batsPossible && (t > nextBatSwarm || getQueryParam('bats') === '1')) ||
      (creaturesPossible && t > nextFlock) ||
      (witchPossible && (t > nextWitch || getQueryParam('witch') === '1')) ||
      (batCakePossible && (t > nextBatCake || Boolean(getQueryParam('batcake')))) ||
      (santaPossible && t > nextSanta)

    if (!active) {
      if (!blanked) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, h)
        canvas.style.visibility = 'hidden'
        if (bgCtx && bgCanvas) {
          bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
          bgCtx.clearRect(0, 0, w, h)
          bgCanvas.style.visibility = 'hidden'
        }
        blanked = true
      }
      return
    }
    if (blanked) {
      canvas.style.visibility = ''
      if (bgCanvas) bgCanvas.style.visibility = ''
      blanked = false
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    if (bgCtx) {
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (bgHadDraw) {
        bgCtx.clearRect(0, 0, w, h)
        bgHadDraw = false
      }
    }

    const key = `${w}x${h}x${state.quality ?? 'high'}`
    if (key !== sizeKey) {
      sizeKey = key
      seed(w, h, densityFor(state))
    }

    // 1. October Bat Swarms (spooky, erratic, high-density colony with leathery scalloped wings & glowing red eyes)
    if (batsPossible) {
      if (!batSwarm && (t > nextBatSwarm || getQueryParam('bats') === '1')) {
        batSwarm = createBatSwarm(w, h)
      }
      if (batSwarm) {
        batSwarm.x += batSwarm.dir * batSwarm.speed * dt
        const gone = batSwarm.dir === 1 ? batSwarm.x - 750 > w : batSwarm.x + 750 < 0
        if (gone) {
          batSwarm = null
          nextBatSwarm = getQueryParam('bats') === '1' ? t + 3000 : t + rand(60_000, 110_000) // Spaced out: 1-2 minutes
        } else {
          for (const b of batSwarm.bats) {
            // Compute erratic swooping and deep vertical diving
            const swoop = Math.sin((t / b.swoopPeriod) * Math.PI * 2 + b.swoopPhase)
            const dartX = Math.sin((t / b.dartPeriod) * Math.PI * 2 + b.dartPhase) * b.dartAmp
            const dartY = Math.cos((t / (b.dartPeriod * 1.3)) * Math.PI * 2 + b.dartPhase) * (b.dartAmp * 0.4)

            const bx = batSwarm.x + (b.dx + dartX) * batSwarm.dir
            const by = batSwarm.y + b.dy + swoop * b.swoopDepth + dartY

            // Dynamic pitch / banking along vertical dive velocity!
            // When swooping down, bat pitches down; when climbing out, bat banks upward
            const swoopVelY = Math.cos((t / b.swoopPeriod) * Math.PI * 2 + b.swoopPhase) * b.swoopDepth
            const pitch = Math.max(-0.55, Math.min(0.55, (swoopVelY / 65) * 0.45))

            // Frantic, jittery flap flutter
            const flap = t * b.flapRate + b.flapOffset

            const targetCtx = (b.isBehind && bgCtx) ? bgCtx : ctx
            if (b.isBehind && bgCtx) bgHadDraw = true

            drawBat(targetCtx, bx, by, flap, b.scale, batSwarm.dir, pitch, b.isAlpha, b.isDistant, phase)
          }
        }
      }
    } else {
      batSwarm = null
    }

    // 2. Birds (daylight) or Canada Geese in V-formation (November)
    if (creaturesPossible) {
      if (!state.quiet && !flock && t > nextFlock && (!november || autumnVisits.claim(t, 12_000))) {
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
        const scale = november ? rand(1.2, 1.55) : rand(0.8, 1.3)
        const gooseCount = state.quality === 'high' ? 7 : 5 // Smaller formations on tablet quality tiers
        flock = {
          x: dir === 1 ? -160 : w + 160,
          y: november ? h * rand(0.04, 0.14) : h * rand(0.08, 0.32),
          speed: november ? (w + 800) / 12 : rand(90, 130),
          dir,
          scale,
          birds: november
            ? Array.from({ length: gooseCount }, (_, i) => {
                if (i === 0) return { dx: 0, dy: 0, flapOffset: 0 } // Leader
                const arm = i % 2 === 1 ? 1 : -1
                const row = Math.ceil(i / 2)
                return {
                  dx: -row * rand(38, 48),
                  dy: arm * row * rand(20, 28),
                  flapOffset: row * 0.42, // Graceful aerodynamic wave
                }
              })
            : Array.from({ length: 4 + Math.floor(Math.random() * 4) }, (_, i) => ({
                dx: -i * rand(24, 38),
                dy: (i % 2 === 0 ? 1 : -1) * i * rand(6, 14),
                flapOffset: rand(0, Math.PI * 2),
              })),
        }
      }
      if (flock) {
        flock.x += flock.dir * flock.speed * dt
        const gone = flock.dir === 1 ? flock.x - 450 > w : flock.x + 450 < 0
        if (gone) {
          flock = null
          nextFlock = t + rand(50_000, 130_000)
        } else {
          const color =
            phase === 'night'
              ? (november ? '#1e293b' : 'rgba(30,45,60,0.8)')
              : phase === 'dusk'
              ? (november ? '#334155' : 'rgba(30,45,60,0.8)')
              : phase === 'dawn'
              ? (november ? '#334155' : 'rgba(50,40,60,0.75)')
              : (november ? '#1e293b' : 'rgba(30,45,60,0.8)')
          for (const b of flock.birds) {
            const bx = flock.x + b.dx * flock.dir
            const by = flock.y + b.dy + Math.sin(t / 800 + b.flapOffset) * 4
            if (november) {
              drawGoose(bx, by, t / 195 + b.flapOffset, flock.scale, color, flock.dir)
            } else {
              const targetCtx = bgCtx ?? ctx
              if (bgCtx) bgHadDraw = true
              drawBird(targetCtx, bx, by, t / 90 + b.flapOffset, flock.scale, color)
            }
          }
        }
      }
    } else {
      flock = null
    }

    // Witch: occasional October flight across the sky on a broomstick.
    if (witchPossible) {
      if (!witch && (t > nextWitch || getQueryParam('witch') === '1')) {
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
        const scale = rand(1.9, 2.3) // 2 sizes bigger (was 0.85-1.25)
        const baseY = h * rand(0.08, 0.28)
        const isBehind = getQueryParam('witch') === '1' ? false : (Math.random() < 0.5 && !!bgCtx)
        const witchMargin = swaraBirthday ? 520 : 240
        witch = {
          x: dir === 1 ? -witchMargin : w + witchMargin,
          y: baseY,
          baseY,
          speed: rand(105, 145),
          dir,
          scale,
          sparkles: [],
          isBehind,
        }
      }
      if (witch) {
        witch.x += witch.dir * witch.speed * dt
        witch.y = witch.baseY + Math.sin(t / 550) * 10

        // Trailing colorful sprinkles & confetti behind broom
        const sprinkleBurst = swaraBirthday ? 3 : 2
        for (let s = 0; s < sprinkleBurst; s++) {
          if (Math.random() < 0.85) {
            const kinds: Array<'sprinkle' | 'star' | 'dot'> = ['sprinkle', 'sprinkle', 'star', 'dot']
            const kind = kinds[Math.floor(Math.random() * kinds.length)]
            const colors = [
              '#f43f5e', // Hot pink / rose
              '#ec4899', // Bright pink
              '#a855f7', // Vivid purple
              '#38bdf8', // Sky blue
              '#06b6d4', // Vibrant cyan
              '#facc15', // Bright yellow
              '#fb923c', // Festive orange
              '#4ade80', // Lime green
              '#ffffff', // White sugar
            ]
            const color = colors[Math.floor(Math.random() * colors.length)]
            const bristleOffsetX = -witch.dir * rand(38, 54) * witch.scale
            const bristleOffsetY = rand(2, 9) * witch.scale
            witch.sparkles.push({
              x: witch.x + bristleOffsetX + rand(-3, 3),
              y: witch.y + bristleOffsetY + rand(-3, 3),
              vx: -witch.dir * rand(25, 65) + rand(-10, 10),
              vy: rand(15, 45),
              alpha: rand(0.85, 1.0),
              size: kind === 'sprinkle' ? rand(2.2, 3.4) : kind === 'star' ? rand(3.5, 6.0) : rand(1.8, 3.0),
              length: rand(6.5, 11.5),
              angle: rand(0, Math.PI * 2),
              rotSpeed: rand(-3.5, 3.5),
              color,
              kind,
            })
          }
        }

        // Update sprinkles
        for (let i = witch.sparkles.length - 1; i >= 0; i--) {
          const sp = witch.sparkles[i]
          sp.x += sp.vx * dt
          sp.y += sp.vy * dt
          sp.angle += sp.rotSpeed * dt
          sp.alpha -= dt * 0.75 // lasts ~1.3 seconds
          if (sp.alpha <= 0) {
            witch.sparkles.splice(i, 1)
          }
        }

        const exitMargin = swaraBirthday ? 540 : 260
        const gone = witch.dir === 1 ? witch.x - exitMargin > w : witch.x + exitMargin < 0
        if (gone) {
          witch = null
          nextWitch = getQueryParam('witch') === '1' ? t + 1000 : (swaraBirthday ? t + rand(25_000, 45_000) : t + rand(35_000, 60_000))
        } else {
          const targetCtx = (witch.isBehind && bgCtx) ? bgCtx : ctx
          if (witch.isBehind && bgCtx) bgHadDraw = true

          // Draw colorful sprinkles
          for (const sp of witch.sparkles) {
            targetCtx.save()
            targetCtx.globalAlpha = Math.max(0, sp.alpha)
            targetCtx.fillStyle = sp.color

            if (sp.kind === 'sprinkle') {
              targetCtx.translate(sp.x, sp.y)
              targetCtx.rotate(sp.angle)
              targetCtx.beginPath()
              if (typeof targetCtx.roundRect === 'function') {
                targetCtx.roundRect(-sp.length / 2, -sp.size / 2, sp.length, sp.size, sp.size / 2)
              } else {
                targetCtx.rect(-sp.length / 2, -sp.size / 2, sp.length, sp.size)
              }
              targetCtx.fill()
            } else if (sp.kind === 'star') {
              targetCtx.translate(sp.x, sp.y)
              targetCtx.rotate(sp.angle)
              targetCtx.beginPath()
              const s = sp.size
              targetCtx.moveTo(0, -s)
              targetCtx.quadraticCurveTo(0, 0, s, 0)
              targetCtx.quadraticCurveTo(0, 0, 0, s)
              targetCtx.quadraticCurveTo(0, 0, -s, 0)
              targetCtx.quadraticCurveTo(0, 0, 0, -s)
              targetCtx.fill()
            } else {
              targetCtx.beginPath()
              targetCtx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2)
              targetCtx.fill()
            }
            targetCtx.restore()
          }

          const witchColor =
            phase === 'night'
              ? 'rgba(18, 14, 28, 0.95)'
              : phase === 'dusk'
              ? 'rgba(28, 16, 38, 0.92)'
              : phase === 'dawn'
              ? 'rgba(38, 22, 48, 0.9)'
              : 'rgba(32, 28, 38, 0.88)'
          drawWitch(targetCtx, witch.x, witch.y, witch.scale, witchColor, witch.dir, t, swaraBirthday)
        }
      }
    } else {
      witch = null
    }

    // Santa: Christmas Day flight across the sky with reindeer and sleigh.
    if (santaPossible) {
      if (!santa && t > nextSanta) {
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
        const scale = rand(0.9, 1.3)
        const baseY = h * rand(0.1, 0.28)
        santa = {
          x: dir === 1 ? -160 : w + 160,
          y: baseY,
          baseY,
          speed: rand(110, 150),
          dir,
          scale,
          sparkles: [],
        }
      }
      if (santa) {
        santa.x += santa.dir * santa.speed * dt
        santa.y = santa.baseY + Math.sin(t / 500) * 12

        // Magical golden stardust sparkles behind sleigh
        if (Math.random() < 0.4) {
          santa.sparkles.push({
            x: santa.x - santa.dir * 45 * santa.scale + rand(-6, 6),
            y: santa.y + 4 * santa.scale + rand(-4, 4),
            alpha: rand(0.7, 1),
            size: rand(1.8, 3.2),
          })
        }

        for (let i = santa.sparkles.length - 1; i >= 0; i--) {
          const sp = santa.sparkles[i]
          sp.alpha -= dt * 1.3
          sp.y += dt * 6
          if (sp.alpha <= 0) {
            santa.sparkles.splice(i, 1)
          }
        }

        const gone = santa.dir === 1 ? santa.x - 200 > w : santa.x + 200 < 0
        if (gone) {
          santa = null
          nextSanta = t + rand(60_000, 130_000)
        } else {
          for (const sp of santa.sparkles) {
            ctx.fillStyle = `rgba(250, 204, 21, ${sp.alpha})`
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2)
            ctx.fill()
          }
          drawSanta(santa.x, santa.y, santa.scale, santa.dir, t)
        }
      }
    } else {
      santa = null
    }

    // Bat Cake Air-Delivery Mission ("The Bat Drop"):
    // Two friendly bats carrying a 3-tier birthday cake across the sky!
    if (batCakePossible) {
      if (!batCake && (t > nextBatCake || Boolean(getQueryParam('batcake')))) {
        const isMid = getQueryParam('batcake') === 'mid'
        const dir: 1 | -1 = isMid ? 1 : (Math.random() < 0.5 ? 1 : -1)
        const scale = rand(1.7, 2.0)
        const baseY = h * rand(0.14, 0.24)
        const margin = 260
        batCake = {
          x: isMid ? w * 0.44 : (dir === 1 ? -margin : w + margin),
          y: baseY,
          baseY,
          speed: rand(95, 130),
          dir,
          scale,
          sparkles: [],
          isBehind: false,
        }
      }
      if (batCake) {
        batCake.x += batCake.dir * batCake.speed * dt
        batCake.y = batCake.baseY + Math.sin(t / 420) * 12

        // Confectionery sugar sparkles & candle puffs
        if (Math.random() < 0.55) {
          const cakeColors = ['#f43f5e', '#ec4899', '#38bdf8', '#facc15', '#ffffff']
          batCake.sparkles.push({
            x: batCake.x - batCake.dir * rand(8, 26) * batCake.scale,
            y: batCake.y + rand(12, 34) * batCake.scale,
            vx: -batCake.dir * rand(15, 45) + rand(-8, 8),
            vy: rand(10, 30),
            alpha: rand(0.85, 1.0),
            size: rand(2.0, 4.5),
            length: rand(5, 9),
            angle: rand(0, Math.PI * 2),
            rotSpeed: rand(-2, 2),
            color: cakeColors[Math.floor(Math.random() * cakeColors.length)],
            kind: Math.random() < 0.5 ? 'star' : 'dot',
          })
        }

        // Update cake sparkles
        for (let i = batCake.sparkles.length - 1; i >= 0; i--) {
          const sp = batCake.sparkles[i]
          sp.x += sp.vx * dt
          sp.y += sp.vy * dt
          sp.alpha -= dt * 0.8
          if (sp.alpha <= 0) {
            batCake.sparkles.splice(i, 1)
          }
        }

        const gone = batCake.dir === 1 ? batCake.x - 300 > w : batCake.x + 300 < 0
        if (gone) {
          batCake = null
          nextBatCake = Boolean(getQueryParam('batcake')) ? t + 1000 : (swaraBirthday ? t + rand(16_000, 30_000) : t + rand(25_000, 45_000))
        } else {
          const targetCtx = ctx // Always draw on foreground canvas in front of photos!

          // Draw cake sparkles
          for (const sp of batCake.sparkles) {
            targetCtx.save()
            targetCtx.globalAlpha = Math.max(0, sp.alpha)
            targetCtx.fillStyle = sp.color
            if (sp.kind === 'star') {
              targetCtx.translate(sp.x, sp.y)
              targetCtx.beginPath()
              const s = sp.size
              targetCtx.moveTo(0, -s)
              targetCtx.quadraticCurveTo(0, 0, s, 0)
              targetCtx.quadraticCurveTo(0, 0, 0, s)
              targetCtx.quadraticCurveTo(0, 0, -s, 0)
              targetCtx.quadraticCurveTo(0, 0, 0, -s)
              targetCtx.fill()
            } else {
              targetCtx.beginPath()
              targetCtx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2)
              targetCtx.fill()
            }
            targetCtx.restore()
          }

          drawBatCakeMission(targetCtx, batCake.x, batCake.y, batCake.scale, batCake.dir, t, swaraBirthday)
        }
      }
    } else {
      batCake = null
    }

    // Daytime October / Swara's Birthday: Whimsical Cupcake & Ghost Clouds + Candy Flurries
    if (wantsCandy) {
      const cloudTargetCtx = bgCtx ?? ctx
      if (bgCtx) bgHadDraw = true
      for (const wc of whimsicalClouds) {
        wc.x += wc.speed * dt
        if (wc.x > w + 140) {
          wc.x = -140
          wc.y = h * rand(0.06, 0.22)
        }
        drawWhimsicalCloud(cloudTargetCtx, wc, t)
      }

      // Falling Candy Flurries (candy corn, wrapped hard candies, peppermints)
      for (const c of candies) {
        c.y += c.speed * dt
        if (c.y > h + 30) {
          c.y = -35
          c.baseX = Math.random() * w
        }
        c.x = c.baseX + Math.sin(t / 1400 + c.offset) * c.sway
        c.angle += c.rotSpeed * dt
        drawCandy(c, t)
      }
    }

    // Christmas Day: falling wrapped gifts in the background!
    if (christmasDay) {
      for (const g of gifts) {
        g.y += g.speed * dt
        if (g.y > h + 30) {
          g.y = -35
          g.baseX = Math.random() * w
        }
        g.x = g.baseX + Math.sin(t / 1400 + g.offset) * g.sway
        g.angle += g.rotSpeed * dt

        ctx.save()
        ctx.translate(g.x, g.y)
        ctx.rotate(g.angle)
        const s = g.size
        // Box
        ctx.fillStyle = g.boxColor
        ctx.fillRect(-s / 2, -s / 2, s, s)
        // Ribbon cross
        ctx.fillStyle = g.ribbonColor
        ctx.fillRect(-s / 2, -s / 6, s, s / 3)
        ctx.fillRect(-s / 6, -s / 2, s / 3, s)
        // Bow loops
        ctx.beginPath()
        ctx.ellipse(-s / 4, -s / 2 - 2, s / 4, s / 6, -0.4, 0, Math.PI * 2)
        ctx.ellipse(s / 4, -s / 2 - 2, s / 4, s / 6, 0.4, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }

    // November: swirling falling autumn leaves
    if (wantsLeaves) {
      if (!state.quiet && t >= nextAutumnGust) {
        gustStarted = t
        nextAutumnGust = t + rand(22_000, 38_000)
      }
      // One shared envelope, no new particles or per-leaf timers for a gust.
      const gustAge = (t - gustStarted) / 5_000
      const gust = !state.quiet && gustAge < 1 ? Math.sin(gustAge * Math.PI) : 0
      for (const l of leaves) {
        l.baseX += gust * 42 * dt
        if (l.baseX > w + 40) l.baseX = -40
        l.y += l.speed * dt
        if (l.y > h + 30) {
          l.y = -35
          l.baseX = Math.random() * w
        }
        l.x = l.baseX + Math.sin(t / 1200 + l.offset) * l.sway
        l.angle += l.rotSpeed * dt * (1 + gust)
        drawLeaf(l, t)
      }
    }

    // Diwali: floating sky lanterns gently ascending into the night sky
    if (wantsLanterns) {
      for (const lan of lanterns) {
        lan.y -= lan.speed * dt
        if (lan.y < -40) {
          lan.y = h + 40
          lan.baseX = Math.random() * w
        }
        lan.x = lan.baseX + Math.sin(t / 1800 + lan.offset) * lan.sway
        drawLantern(lan, t)
      }
    }

    // Festive Fireworks: New Year's Season, Diwali Nights & Swara's Birthday Dusk/Night!
    const wantsFireworks = newYearSeason || wantsDiwaliGround || wantsSwaraFireworks
    if (wantsFireworks) {
      // Keep spark and flash limits capped for smooth 60 FPS performance on kiosk tablets
      const sparkLimit = diwali
        ? (state.quality === 'high' ? 240 : state.quality === 'medium' ? 160 : 80)
        : 130

      // A photo entrance defers a launch; it never consumes a short launch
      // window. Existing rockets and sparks keep integrating below.
      const launchDue = diwali && !wantsSwaraFireworks
        ? wantsDiwaliFireworks && diwaliLaunch.claim(t, !!state.quiet)
        : !state.quiet && t > nextRocket
      if (launchDue) {
        nextRocket = t + rand(wantsSwaraFireworks ? 500 : (diwali ? 1_800 : 650), wantsSwaraFireworks ? 1300 : (diwali ? 2_800 : 1500))
        const fireworkColors = wantsSwaraFireworks
          ? [
              '#ec4899', // Hot Pink
              '#f472b6', // Pastel Rose
              '#a855f7', // Electric Violet
              '#c084fc', // Lilac
              '#38bdf8', // Neon Sky Blue
              '#facc15', // Sparkling Gold
              '#34d399', // Mint / Emerald
              '#ffffff', // Diamond Star Sparkler
            ]
          : diwali
          ? [
              '#ff6b00', // Saffron / Marigold Orange
              '#ffd700', // Turmeric / Zari Gold
              '#e60039', // Sindoor / Kumkum Crimson
              '#ff007f', // Gulal Rani Pink
              '#00e676', // Panna Emerald Green
              '#00e5ff', // Mayur Peacock Blue
              '#2979ff', // Royal Blue
              '#a855f7', // Jamuni Violet
              '#facc15', // Sparkling Brass Gold
              '#ffffff', // Diamond Sparkle
            ]
          : [
              '#facc15', // Gold
              '#f43f5e', // Ruby
              '#22c55e', // Emerald
              '#38bdf8', // Cyan
              '#a855f7', // Violet
              '#fb923c', // Amber
              '#ffffff', // Diamond
            ]
        const launchCount = diwali ? (Math.random() < 0.45 ? 2 : 1) : (Math.random() < 0.3 ? 2 : 1)
        for (let l = 0; l < launchCount; l++) {
          let rx: number
          let tilt = 0
          const isBottle = diwali
          if (diwali || wantsSwaraFireworks) {
            // Strictly constrain to side columns so central photo frame is never obstructed
            // If dual-launch during Diwali: l=0 is left, l=1 is right
            const side = diwali && launchCount === 2
              ? (l === 0 ? 'left' : 'right')
              : (Math.random() < 0.5 ? 'left' : 'right')
            if (side === 'left') {
              rx = diwali ? w * rand(0.06, 0.17) : w * rand(0.04, 0.16)
              tilt = rand(0.015, 0.045)
            } else {
              rx = diwali ? w * rand(0.83, 0.94) : w * rand(0.84, 0.96)
              tilt = rand(-0.045, -0.015)
            }
          } else {
            rx = w * rand(0.08, 0.92)
            tilt = rand(-0.03, 0.03)
          }

          rockets.push({
            x: rx,
            y: diwali ? h - 35 : h + 15,
            targetY: diwali ? h * rand(0.36, 0.52) : h * rand(0.08, 0.38),
            speed: isBottle ? rand(620, 800) : rand(620, 880),
            color: fireworkColors[Math.floor(Math.random() * fireworkColors.length)],
            trail: [],
            isBottleRocket: isBottle,
            stickLength: diwali ? rand(52, 64) : rand(24, 30),
            tilt,
            isShapeNine: false,
            isBigAerialShell: diwali,
          })
        }
      }

      // Parallel Launch: Grand Traditional Aerial Willow / Diya Starburst for Diwali!
      const diwaliShapeForce = getQueryParam('diwalishape')?.toLowerCase() || getQueryParam('shape')?.toLowerCase()
      if (wantsDiwaliFireworks && (t > nextDiwaliShape || (Boolean(diwaliShapeForce) && !rockets.some((r) => r.isShapeDiya || r.isBigAerialShell)))) {
        nextDiwaliShape = t + (diwaliShapeForce ? rand(4_000, 6_000) : rand(11_000, 18_000))
        diwaliShapeCount++
        const isDiya = diwaliShapeForce === 'diya' || (!diwaliShapeForce && diwaliShapeCount % 3 === 0)
        const side = Math.random() < 0.5 ? 'left' : 'right'
        const rx = side === 'left' ? w * rand(0.08, 0.18) : w * rand(0.82, 0.92)
        const tilt = side === 'left' ? rand(0.015, 0.035) : rand(-0.035, -0.015)
        rockets.push({
          x: rx,
          y: diwali ? h - 35 : h + 15,
          targetY: h * rand(0.38, 0.50),
          speed: rand(620, 780),
          color: isDiya ? '#ff7a00' : '#ffd700',
          trail: [],
          isBottleRocket: true,
          stickLength: 58,
          tilt,
          isShapeDiya: isDiya,
          isBigAerialShell: !isDiya,
        })
      }

      // Parallel Launch: Special Numeral "9" Starburst Rocket for Swara's Birthday
      const isFirework9Force = getQueryParam('firework9') === '1'
      if (wantsSwaraFireworks && (t > nextShapeNine || (isFirework9Force && !rockets.some((r) => r.isShapeNine)))) {
        nextShapeNine = t + (isFirework9Force ? rand(4_000, 6_000) : rand(12_000, 20_000))
        const side = Math.random() < 0.5 ? 'left' : 'right'
        const rx = side === 'left' ? w * rand(0.06, 0.18) : w * rand(0.82, 0.94)
        const tilt = side === 'left' ? rand(0.015, 0.035) : rand(-0.035, -0.015)
        rockets.push({
          x: rx,
          y: h + 15,
          targetY: h * rand(0.14, 0.28),
          speed: rand(580, 750),
          color: '#f43f5e',
          trail: [],
          isBottleRocket: false,
          stickLength: 28,
          tilt,
          isShapeNine: true,
        })
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]
        r.y -= r.speed * dt
        r.x += (r.tilt ?? 0) * r.speed * dt * 0.35
        r.trail.push({ x: r.x, y: r.y, alpha: 1 })

        // Sputtering exhaust sparks shooting down behind bottle rocket
        if (r.isBottleRocket && Math.random() < 0.55) {
          sparks.push({
            x: r.x + rand(-2, 2),
            y: r.y + (r.stickLength || 26),
            vx: rand(-16, 16),
            vy: rand(60, 140),
            color: Math.random() < 0.65 ? '#facc15' : '#ffffff',
            alpha: 0.9,
            decay: rand(3.0, 5.0),
            size: rand(1.2, 2.4),
          })
        }

        if (r.y <= r.targetY) {
          if (r.isShapeNine) {
            // Burst apex: Big celebratory halo flash
            flashes.push({
              x: r.x,
              y: r.y,
              color: '#f43f5e',
              radius: rand(85, 115),
              alpha: 0.95,
            })

            // Generate points along the numeral "9"
            const points: { x: number; y: number }[] = []
            // Upper loop of 9: circle centered at (0, -0.38)
            const loopRadius = 0.42
            const loopCenterY = -0.38
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
              points.push({
                x: Math.cos(a) * loopRadius,
                y: loopCenterY + Math.sin(a) * loopRadius,
              })
            }

            // Descending spine and bottom hook of 9
            const tailSteps = 12
            for (let step = 0; step <= tailSteps; step++) {
              const p = step / tailSteps
              const u = 1 - p
              // Cubic bezier down and hooking back to left
              const x = u * u * u * 0.42 + 3 * u * u * p * 0.45 + 3 * u * p * p * 0.35 + p * p * p * (-0.28)
              const y = u * u * u * (-0.38) + 3 * u * u * p * 0.25 + 3 * u * p * p * 0.72 + p * p * p * 0.72
              points.push({ x, y })
            }

            const shapeScale = rand(70, 95)
            const expansionRate = rand(1.35, 1.65)
            const nineColors = ['#facc15', '#f43f5e', '#a855f7', '#ffffff', '#38bdf8']

            for (let pi = 0; pi < points.length; pi++) {
              const pt = points[pi]
              const targetX = pt.x * shapeScale
              const targetY = pt.y * shapeScale

              sparks.push({
                x: r.x,
                y: r.y,
                vx: targetX * expansionRate,
                vy: targetY * expansionRate,
                color: nineColors[pi % nineColors.length],
                alpha: 1.0,
                decay: rand(0.35, 0.48), // Lingers clearly for ~2-2.5 seconds
                size: rand(2.4, 3.4),
                gravity: 28, // gentle floating gravity so the 9 shape remains legible!
                flicker: true,
              })

              // Accompanying diamond glitter dust
              if (Math.random() < 0.35) {
                sparks.push({
                  x: r.x,
                  y: r.y,
                  vx: targetX * expansionRate * rand(0.8, 0.95),
                  vy: targetY * expansionRate * rand(0.8, 0.95),
                  color: '#fef08a',
                  alpha: 0.85,
                  decay: rand(0.5, 0.75),
                  size: rand(1.2, 1.8),
                  gravity: 38,
                  flicker: true,
                })
              }
            }
          } else if (r.isShapeDiya) {
            // Burst apex: Sacred Celestial Diya Starburst
            flashes.push({
              x: r.x,
              y: r.y,
              color: '#ff7a00',
              radius: rand(130, 170),
              alpha: 0.95,
            })
            flashes.push({
              x: r.x,
              y: r.y,
              color: '#ffffff',
              radius: 60,
              alpha: 1.0,
            })

            const points: { x: number; y: number; color?: string }[] = []
            // 1. Clay Bowl: rounded bottom arc
            const bowlSteps = 16
            for (let b = 0; b <= bowlSteps; b++) {
              const theta = Math.PI * (b / bowlSteps)
              points.push({
                x: Math.cos(theta) * 0.58,
                y: 0.05 + Math.sin(theta) * 0.32,
                color: b % 2 === 0 ? '#ff7a00' : '#f59e0b',
              })
            }
            // 2. Bowl Rim & Spout
            for (let rStep = 0; rStep <= 10; rStep++) {
              points.push({ x: -0.58 + (rStep / 10) * 1.16, y: 0.04, color: '#ffd700' })
            }
            points.push({ x: 0.66, y: 0.01, color: '#facc15' })
            // 3. Teardrop Flame
            const flameSteps = 14
            for (let f = 0; f <= flameSteps; f++) {
              const p = f / flameSteps
              const lx = -Math.sin(p * Math.PI) * 0.28
              const rx = Math.sin(p * Math.PI) * 0.28
              const y = 0.02 - p * 0.64
              points.push({ x: lx, y, color: '#ff4500' })
              points.push({ x: rx, y, color: '#ff7a00' })
            }
            points.push({ x: 0, y: -0.66, color: '#ffffff' })
            points.push({ x: 0, y: -0.73, color: '#fef08a' })
            // 4. White-hot inner flame core
            for (let ic = 0; ic <= 6; ic++) {
              points.push({ x: 0, y: -0.05 - (ic / 6) * 0.42, color: '#ffffff' })
            }
            // 5. Radiance halo sparks around flame
            for (let h = 0; h < 8; h++) {
              const ha = (h / 8) * Math.PI * 2
              points.push({
                x: Math.cos(ha) * 0.44,
                y: -0.32 + Math.sin(ha) * 0.32,
                color: '#ffd700',
              })
            }

            const shapeScale = rand(100, 130)
            const expansionRate = rand(1.3, 1.55)
            for (const pt of points) {
              const targetX = pt.x * shapeScale
              const targetY = pt.y * shapeScale
              sparks.push({
                x: r.x,
                y: r.y,
                vx: targetX * expansionRate,
                vy: targetY * expansionRate,
                color: pt.color || '#ff7a00',
                alpha: 1.0,
                decay: rand(0.32, 0.44),
                size: rand(2.4, 3.4),
                gravity: 24,
                flicker: true,
              })
              if (Math.random() < 0.35) {
                sparks.push({
                  x: r.x,
                  y: r.y,
                  vx: targetX * expansionRate * rand(0.85, 0.95),
                  vy: targetY * expansionRate * rand(0.85, 0.95),
                  color: '#ffffff',
                  alpha: 0.85,
                  decay: rand(0.45, 0.7),
                  size: rand(1.2, 1.8),
                  gravity: 32,
                  flicker: true,
                })
              }
            }
          } else if (diwali || r.isBigAerialShell) {
            // Grand Authentic Traditional Diwali Aerial Firework Shell (Chrysanthemum / Willow Brocade)!
            // 1. Dual-Layer Atmospheric Illumination Flash
            flashes.push({
              x: r.x,
              y: r.y,
              color: r.color,
              radius: rand(180, 260),
              alpha: 0.95,
            })
            flashes.push({
              x: r.x,
              y: r.y,
              color: '#ffffff',
              radius: 75,
              alpha: 1.0,
            })

            // 2. White-Hot / Golden Pistil Core (Fast-twinkling center)
            const pistilCount = state.quality === 'low' ? 8 : state.quality === 'medium' ? 14 : 18
            for (let p = 0; p < pistilCount; p++) {
              const angle = Math.random() * Math.PI * 2
              const speed = rand(40, 110)
              sparks.push({
                x: r.x,
                y: r.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                color: '#ffffff',
                alpha: 1,
                decay: rand(0.7, 1.1),
                size: rand(2.2, 3.2),
                gravity: 24,
                flicker: true,
              })
            }

            // 3. Grand Outer Chrysanthemum / Willow Shell (Expanding outer petals)
            const outerCount = state.quality === 'low' ? 22 : state.quality === 'medium' ? 36 : 50
            const shellColors = [r.color, '#ffd700', '#ffffff', r.color]
            for (let j = 0; j < outerCount; j++) {
              const angle = (j / outerCount) * Math.PI * 2 + rand(-0.06, 0.06)
              const speed = rand(180, 360)
              sparks.push({
                x: r.x,
                y: r.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                color: shellColors[j % shellColors.length],
                alpha: 1,
                decay: rand(0.42, 0.65), // lingering burn ~1.8-2.2s
                size: rand(2.6, 3.8),
                gravity: rand(45, 65), // creates weeping willow droop
                flicker: true,
                hasGlitter: Math.random() < 0.45,
              })
            }
          } else {
            // Standard non-Diwali burst apex: Flash
            flashes.push({
              x: r.x,
              y: r.y,
              color: r.color,
              radius: rand(45, 90),
              alpha: 0.85,
            })

            // Standard burst apex: Sparks
            const count = Math.floor(rand(35, 48))
            for (let j = 0; j < count; j++) {
              const angle = Math.random() * Math.PI * 2
              const speed = rand(70, 220)
              sparks.push({
                x: r.x,
                y: r.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                color: r.color,
                alpha: 1,
                decay: rand(0.6, 1.1),
                size: rand(1.5, 2.8),
              })
            }
          }
          rockets.splice(i, 1)
        }
      }

      // Rocket heads & fizzing trails
      for (const r of rockets) {
        if (r.isBottleRocket) {
          ctx.save()
          ctx.translate(r.x, r.y)
          ctx.rotate(r.tilt || 0)

          const sl = r.stickLength || 58
          // 1. Long Bamboo guide stick with authentic wooden joints
          ctx.strokeStyle = '#d97706'
          ctx.lineWidth = 2.2
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(0, sl)
          ctx.stroke()

          // Bamboo joint nodes
          ctx.strokeStyle = '#92400e'
          ctx.lineWidth = 2.6
          ctx.beginPath()
          ctx.moveTo(-1.5, sl * 0.45)
          ctx.lineTo(1.5, sl * 0.45)
          ctx.moveTo(-1.5, sl * 0.8)
          ctx.lineTo(1.5, sl * 0.8)
          ctx.stroke()

          // 2. Substantial Rocket Motor Cartridge Body
          ctx.fillStyle = r.color
          ctx.fillRect(-5, -24, 10, 24)

          // Metallic / Gold zari brand collar
          ctx.fillStyle = '#facc15'
          ctx.fillRect(-5, -15, 10, 6)

          // 3. Sharp Aerodynamic Conical Nose Cone
          ctx.fillStyle = '#ef4444'
          ctx.beginPath()
          ctx.moveTo(-5.5, -24)
          ctx.lineTo(0, -38)
          ctx.lineTo(5.5, -24)
          ctx.closePath()
          ctx.fill()

          ctx.fillStyle = '#fef08a'
          ctx.beginPath()
          ctx.arc(0, -37, 1.5, 0, Math.PI * 2)
          ctx.fill()

          // 4. White-gold fiery rocket exhaust jet at base nozzle
          const fl = rand(14, 24)
          const fw = rand(6, 9)
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.moveTo(-fw * 0.4, 0)
          ctx.lineTo(0, fl)
          ctx.lineTo(fw * 0.4, 0)
          ctx.closePath()
          ctx.fill()

          ctx.fillStyle = '#f97316'
          ctx.beginPath()
          ctx.moveTo(-fw * 0.8, 0)
          ctx.lineTo(0, fl * 1.6)
          ctx.lineTo(fw * 0.8, 0)
          ctx.closePath()
          ctx.fill()

          ctx.restore()
        } else {
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2)
          ctx.fill()
        }

        for (let k = r.trail.length - 1; k >= 0; k--) {
          const pt = r.trail[k]
          pt.alpha -= dt * 4.5
          if (pt.alpha <= 0) {
            r.trail.splice(k, 1)
          } else {
            ctx.fillStyle = daylight && r.isBottleRocket
              ? `rgba(240, 240, 248, ${pt.alpha * 0.7})`
              : r.isBottleRocket
              ? `rgba(251, 191, 36, ${pt.alpha * 0.85})`
              : `rgba(254, 240, 138, ${pt.alpha})`
            ctx.fillRect(pt.x - 1, pt.y - 1, daylight && r.isBottleRocket ? 3 : 2, 4)
          }
        }
      }

      // Ground Fireworks on Both Sides of the Terrace:
      // 1. Contoured green glass launch bottles with resting rockets
      // 2. Terracotta Flower Pots (Anaar) spraying roaring golden zari fountains
      // 3. 1000-wala Red Firecracker Ladi with popping sparks and red confetti flakes
      if (wantsDiwaliGround) {
        const groundY = h - 16
        const span = Math.min(230, w * 0.22)

        // 1000-Wala Ladi Timer
        if (!state.quiet && t >= groundNext) {
          groundStart = t
          groundStep = -1
          groundRight = !groundRight
          groundNext = t + rand(14_000, 20_000)
        }
        const progress = (t - groundStart) / 6_000
        const burning = progress >= 0 && progress < 1
        const step = Math.min(47, Math.floor(progress * 48))

        // Flower Pot (Anaar) Fountain Timer
        if (!state.quiet && t >= nextAnaar) {
          anaarStart = t
          anaarRight = !anaarRight
          nextAnaar = t + rand(9_000, 14_000)
        }
        const anaarDuration = 5_400
        const anaarProgress = (t - anaarStart) / anaarDuration
        const anaarBurning = anaarProgress >= 0 && anaarProgress < 1

        for (const right of [false, true]) {
          const left = right ? w - span - 30 : 30

          // --- 1. Large Contoured Green Glass Launch Bottle ---
          const bottleX = right ? w * 0.94 : w * 0.06
          const bottleW = 26
          const bottleH = 54
          const bTop = groundY - bottleH

          // Heavy molded glass body with sloped shoulders and neck
          ctx.fillStyle = '#065f46'
          ctx.beginPath()
          // Base with kick-up
          ctx.fillRect(bottleX - bottleW * 0.5, groundY - 32, bottleW, 32)
          // Curved sloping shoulders
          ctx.moveTo(bottleX - bottleW * 0.5, groundY - 32)
          ctx.bezierCurveTo(bottleX - bottleW * 0.5, groundY - 44, bottleX - 7, groundY - 42, bottleX - 6, bTop + 14)
          ctx.lineTo(bottleX + 6, bTop + 14)
          ctx.bezierCurveTo(bottleX + 7, groundY - 42, bottleX + bottleW * 0.5, groundY - 44, bottleX + bottleW * 0.5, groundY - 32)
          ctx.closePath()
          ctx.fill()

          // Cylindrical neck & flanged lip
          ctx.fillRect(bottleX - 6, bTop + 4, 12, 12)
          ctx.fillStyle = '#047857'
          ctx.fillRect(bottleX - 7.5, bTop, 15, 4.5)

          // Glossy glass vertical highlights
          ctx.fillStyle = 'rgba(110, 231, 183, 0.45)'
          ctx.fillRect(bottleX - 8, groundY - 30, 3, 26)
          ctx.fillRect(bottleX - 4.5, bTop + 5, 2, 9)

          // Resting rocket in bottle when none actively rising on this side
          const hasRisingRocket = rockets.some((rk) => (right ? rk.x > w * 0.75 : rk.x < w * 0.25))
          if (!hasRisingRocket) {
            // Long bamboo stabilizing stick
            ctx.strokeStyle = '#d97706'
            ctx.lineWidth = 2.2
            ctx.beginPath()
            ctx.moveTo(bottleX, bTop + 12)
            ctx.lineTo(bottleX, bTop - 48)
            ctx.stroke()

            // Substantial Rocket Motor Body
            ctx.fillStyle = right ? '#dc2626' : '#2563eb'
            ctx.fillRect(bottleX - 5, bTop - 48, 10, 22)

            // Gold zari brand band
            ctx.fillStyle = '#facc15'
            ctx.fillRect(bottleX - 5, bTop - 39, 10, 5)

            // Sharp Conical Nose Cone
            ctx.fillStyle = '#ef4444'
            ctx.beginPath()
            ctx.moveTo(bottleX - 6, bTop - 48)
            ctx.lineTo(bottleX, bTop - 64)
            ctx.lineTo(bottleX + 6, bTop - 48)
            ctx.closePath()
            ctx.fill()
          }

          // --- 2. Authentic Diwali Terracotta Flower Pot (Anaar / Fountain) ---
          // Modeled faithfully after traditional Indian Diwali conical anaar crackers
          const potX = right ? w * 0.84 : w * 0.16
          const potW = 56
          const potH = 74
          const potTop = groundY - potH

          // Soft contact drop shadow beneath pot base
          ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
          ctx.beginPath()
          ctx.ellipse(potX, groundY - 2, potW * 0.55, 6, 0, 0, Math.PI * 2)
          ctx.fill()

          // Warm ground radiance behind the pot (drawn before pot so pottery colors stay crisp & opaque)
          if (anaarBurning && right === anaarRight) {
            const rad = ctx.createRadialGradient(potX, groundY - 15, 0, potX, groundY - 15, 240)
            rad.addColorStop(0, 'rgba(255, 235, 130, 0.85)')
            rad.addColorStop(0.35, 'rgba(245, 158, 11, 0.45)')
            rad.addColorStop(0.7, 'rgba(234, 88, 12, 0.18)')
            rad.addColorStop(1, 'transparent')
            ctx.fillStyle = rad
            ctx.beginPath()
            ctx.arc(potX, groundY - 15, 240, 0, Math.PI * 2)
            ctx.fill()
          }

          // 1. Scalloped Earthenware Base Foot (Rich Maroon / Clay)
          ctx.fillStyle = '#7f1d1d'
          ctx.beginPath()
          ctx.moveTo(potX - potW * 0.52, groundY - 10)
          ctx.lineTo(potX - potW * 0.55, groundY)
          ctx.lineTo(potX + potW * 0.55, groundY)
          ctx.lineTo(potX + potW * 0.52, groundY - 10)
          ctx.closePath()
          ctx.fill()

          // Scalloped gold beaded edge along base foot
          ctx.fillStyle = '#ffd700'
          const numBeads = 9
          for (let b = 0; b < numBeads; b++) {
            const bx = potX - potW * 0.46 + (b / (numBeads - 1)) * (potW * 0.92)
            ctx.beginPath()
            ctx.arc(bx, groundY - 3, 2.2, 0, Math.PI * 2)
            ctx.fill()
          }

          // 2. Lower Conical Band (Vibrant Royal Blue with Golden Polka Dots)
          const blueGrad = ctx.createLinearGradient(potX - potW * 0.5, 0, potX + potW * 0.5, 0)
          blueGrad.addColorStop(0, '#1e3a8a')
          blueGrad.addColorStop(0.3, '#2563eb')
          blueGrad.addColorStop(0.7, '#3b82f6')
          blueGrad.addColorStop(1, '#1d4ed8')
          ctx.fillStyle = blueGrad
          ctx.beginPath()
          ctx.moveTo(potX - 24, groundY - 24)
          ctx.lineTo(potX - potW * 0.52, groundY - 10)
          ctx.lineTo(potX + potW * 0.52, groundY - 10)
          ctx.lineTo(potX + 24, groundY - 24)
          ctx.closePath()
          ctx.fill()

          // Bright golden polka dots across the blue band
          for (let d = 0; d < 5; d++) {
            const dx = potX - 18 + d * 9
            ctx.fillStyle = '#facc15'
            ctx.beginPath()
            ctx.arc(dx, groundY - 17, 3.2, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#fef08a'
            ctx.beginPath()
            ctx.arc(dx - 0.7, groundY - 17.7, 1.2, 0, Math.PI * 2)
            ctx.fill()
          }

          // Gold divider trim bar
          ctx.fillStyle = '#ffd700'
          ctx.fillRect(potX - 24, groundY - 25.5, 48, 2.5)

          // 3. Main Conical Body (Festive Crimson Red Cone)
          const redGrad = ctx.createLinearGradient(potX - 24, 0, potX + 24, 0)
          redGrad.addColorStop(0, '#991b1b')
          redGrad.addColorStop(0.25, '#dc2626')
          redGrad.addColorStop(0.55, '#ef4444')
          redGrad.addColorStop(0.85, '#dc2626')
          redGrad.addColorStop(1, '#7f1d1d')
          ctx.fillStyle = redGrad
          ctx.beginPath()
          ctx.moveTo(potX - 24, groundY - 24)
          ctx.lineTo(potX - 11, groundY - 56)
          ctx.lineTo(potX + 11, groundY - 56)
          ctx.lineTo(potX + 24, groundY - 24)
          ctx.closePath()
          ctx.fill()

          // Upper and lower gold pinstripes on red cone
          ctx.fillStyle = '#ffd700'
          ctx.fillRect(potX - 23, groundY - 28, 46, 1.5)
          ctx.fillRect(potX - 12.5, groundY - 55, 25, 1.5)

          // 4. Central Festive Medallion (Authentic Traditional Flame/Diya Seal)
          const medY = groundY - 39
          // Outer Gold Ring
          ctx.fillStyle = '#ffd700'
          ctx.beginPath()
          ctx.arc(potX, medY, 12, 0, Math.PI * 2)
          ctx.fill()

          // Emerald Green Border Ring
          ctx.fillStyle = '#15803d'
          ctx.beginPath()
          ctx.arc(potX, medY, 10.5, 0, Math.PI * 2)
          ctx.fill()

          // Radiant Warm Yellow Background
          ctx.fillStyle = '#fef08a'
          ctx.beginPath()
          ctx.arc(potX, medY, 8.8, 0, Math.PI * 2)
          ctx.fill()

          // Stylized Red Flame Motif
          ctx.fillStyle = '#dc2626'
          ctx.beginPath()
          // Central flame teardrop
          ctx.moveTo(potX, medY - 6.5)
          ctx.quadraticCurveTo(potX + 3.8, medY, potX, medY + 5)
          ctx.quadraticCurveTo(potX - 3.8, medY, potX, medY - 6.5)
          ctx.fill()

          // Flanking flame petal flourishes
          ctx.beginPath()
          ctx.moveTo(potX - 1, medY + 2)
          ctx.quadraticCurveTo(potX - 5.5, medY - 2, potX - 3, medY - 4)
          ctx.quadraticCurveTo(potX - 3, medY, potX - 1, medY + 2)
          ctx.moveTo(potX + 1, medY + 2)
          ctx.quadraticCurveTo(potX + 5.5, medY - 2, potX + 3, medY - 4)
          ctx.quadraticCurveTo(potX + 3, medY, potX + 1, medY + 2)
          ctx.fill()

          ctx.fillStyle = '#ffd700'
          ctx.beginPath()
          ctx.arc(potX, medY - 0.5, 1.4, 0, Math.PI * 2)
          ctx.fill()

          // 5. Upper Shoulder Tier (Festive Emerald Green Conical Band)
          const greenGrad = ctx.createLinearGradient(potX - 11, 0, potX + 11, 0)
          greenGrad.addColorStop(0, '#14532d')
          greenGrad.addColorStop(0.35, '#16a34a')
          greenGrad.addColorStop(0.7, '#22c55e')
          greenGrad.addColorStop(1, '#15803d')
          ctx.fillStyle = greenGrad
          ctx.beginPath()
          ctx.moveTo(potX - 11, groundY - 56)
          ctx.lineTo(potX - 7.5, groundY - 67)
          ctx.lineTo(potX + 7.5, groundY - 67)
          ctx.lineTo(potX + 11, groundY - 56)
          ctx.closePath()
          ctx.fill()

          // Gold divider trim
          ctx.fillStyle = '#ffd700'
          ctx.fillRect(potX - 8, groundY - 67, 16, 2)

          // 6. Golden Brass Neck Collar & Earthenware Nozzle Mouth
          ctx.fillStyle = '#facc15'
          ctx.fillRect(potX - 6.5, groundY - 70, 13, 3)

          ctx.fillStyle = '#451a03'
          ctx.fillRect(potX - 5.5, groundY - 74, 11, 4)
          ctx.fillStyle = '#1c1917'
          ctx.fillRect(potX - 3.5, groundY - 74, 7, 2)

          // Protruding twisted cotton fuse (when idle)
          if (!anaarBurning || right !== anaarRight) {
            ctx.strokeStyle = '#e5e7eb'
            ctx.lineWidth = 2.0
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(potX, groundY - 73)
            ctx.quadraticCurveTo(potX + 5, groundY - 80, potX + 6, groundY - 85)
            ctx.stroke()

            ctx.fillStyle = '#ef4444'
            ctx.beginPath()
            ctx.arc(potX + 6, groundY - 85, 1.8, 0, Math.PI * 2)
            ctx.fill()
          }

          // 7. Anaar Active Eruption (Towering Golden Zari Fountain!)
          if (anaarBurning && right === anaarRight) {
            const potTopY = groundY - 74

            // Dynamic roaring nozzle flame tongue
            const isRoaring = anaarProgress >= 0.22 && anaarProgress < 0.82
            const flameH = (isRoaring ? 46 : 24) * (0.85 + 0.3 * Math.sin(t * 0.04) + 0.15 * Math.sin(t * 0.09))
            const flameW = (isRoaring ? 14 : 9) + 2.5 * Math.sin(t * 0.035)

            // Outer fiery orange tongue
            ctx.fillStyle = '#f97316'
            ctx.beginPath()
            ctx.moveTo(potX - flameW * 0.5, potTopY)
            ctx.quadraticCurveTo(potX - flameW * 0.6, potTopY - flameH * 0.6, potX, potTopY - flameH)
            ctx.quadraticCurveTo(potX + flameW * 0.6, potTopY - flameH * 0.6, potX + flameW * 0.5, potTopY)
            ctx.closePath()
            ctx.fill()

            // Mid golden-yellow flame
            ctx.fillStyle = '#fde047'
            ctx.beginPath()
            ctx.moveTo(potX - flameW * 0.35, potTopY)
            ctx.quadraticCurveTo(potX - flameW * 0.4, potTopY - flameH * 0.5, potX, potTopY - flameH * 0.82)
            ctx.quadraticCurveTo(potX + flameW * 0.4, potTopY - flameH * 0.5, potX + flameW * 0.35, potTopY)
            ctx.closePath()
            ctx.fill()

            // Incandescent white-hot flame core
            ctx.fillStyle = '#ffffff'
            ctx.beginPath()
            ctx.moveTo(potX - flameW * 0.2, potTopY)
            ctx.quadraticCurveTo(potX - flameW * 0.2, potTopY - flameH * 0.3, potX, potTopY - flameH * 0.5)
            ctx.quadraticCurveTo(potX + flameW * 0.2, potTopY - flameH * 0.3, potX + flameW * 0.2, potTopY)
            ctx.closePath()
            ctx.fill()

            if (anaarProgress >= 0.08 && anaarProgress < 0.94) {
              const peakMult = isRoaring ? 1.0 : anaarProgress < 0.22 ? 0.70 : 0.55
              const count = state.quality === 'low' ? 3 : state.quality === 'medium' ? 5 : 7

              // A. Dense Vertical Jet Spire (Shoots high up in a tight white/yellow column)
              for (let s = 0; s < Math.ceil(count * 0.45); s++) {
                const spireSpeed = rand(520, 800) * peakMult
                sparks.push({
                  x: potX + rand(-3.5, 3.5),
                  y: potTopY - rand(4, 16),
                  vx: rand(-14, 14),
                  vy: -spireSpeed,
                  color: ['#ffffff', '#fffde7', '#fff500', '#facc15'][s % 4],
                  alpha: 1.0,
                  decay: rand(0.85, 1.35),
                  size: rand(2.0, 2.8),
                  gravity: 360,
                  isStreak: true,
                  streakLength: rand(28, 44),
                  flicker: true,
                })
              }

              // B. Cascading Outer Umbrella / Weeping Zari Rain (Fanning wide needle streaks)
              for (let s = 0; s < Math.floor(count * 0.55); s++) {
                const sprayAngle = rand(-0.46, 0.46)
                const spraySpeed = rand(340, 580) * peakMult
                sparks.push({
                  x: potX + rand(-4, 4),
                  y: potTopY - rand(2, 10),
                  vx: Math.sin(sprayAngle) * spraySpeed + rand(-16, 16),
                  vy: -Math.cos(sprayAngle) * spraySpeed,
                  color: ['#fff500', '#ffd700', '#facc15', '#fbbf24', '#f59e0b', '#ff7426'][s % 6],
                  alpha: 1.0,
                  decay: rand(0.55, 0.85), // lingers to rain gracefully back down
                  size: rand(1.8, 2.6),
                  gravity: 460, // heavy gravity causes vertical falling needles
                  isStreak: true,
                  streakLength: rand(22, 36),
                  flicker: true,
                })
              }

              // C. Twinkling 4-Point Diamond Star Glints (✨)
              if (Math.random() < (isRoaring ? 0.38 : 0.20) && sparks.length < sparkLimit) {
                const glintH = rand(30, 480) * peakMult
                sparks.push({
                  x: potX + rand(-55, 55) * (glintH / 480 + 0.35),
                  y: potTopY - glintH,
                  vx: rand(-15, 15),
                  vy: rand(-20, 20),
                  color: Math.random() < 0.65 ? '#ffffff' : '#ffd700',
                  alpha: 1.0,
                  decay: rand(1.8, 3.2),
                  size: rand(3.0, 5.0),
                  gravity: 18,
                  isGlint: true,
                  flicker: true,
                })
              }
            } else {
              // Sputter / dying embers & smoke
              if (Math.random() < 0.5) {
                sparks.push({
                  x: potX + rand(-3, 3),
                  y: potTopY,
                  vx: rand(-25, 25),
                  vy: rand(-80, -30),
                  color: '#ffd700',
                  alpha: 0.9,
                  decay: rand(1.6, 2.8),
                  size: rand(1.2, 2.0),
                  gravity: 200,
                  isStreak: true,
                  streakLength: 10,
                })
              }
              if (anaarProgress >= 0.94 && Math.random() < 0.25) {
                sparks.push({
                  x: potX + rand(-4, 4),
                  y: potTopY - 6,
                  vx: rand(-12, 12),
                  vy: rand(-40, -18),
                  color: '#9ca3af',
                  alpha: 0.5,
                  decay: 0.6,
                  size: rand(4, 8),
                  gravity: -10,
                  isSmoke: true,
                })
              }
            }
          }

          // --- 3. Serpentine 1000-Wala Firecracker Chain (Ladi) ---
          // Precalculate organic S-curve points along the ground
          const ladiPts: { x: number; y: number; u: number }[] = []
          const numCrackers = 48
          for (let n = 0; n < numCrackers; n++) {
            const u = n / (numCrackers - 1)
            const px = left + u * span
            // Serpentine undulations drape naturally across the terrace floor
            const py = groundY + Math.sin(u * Math.PI * 3.5) * 8 + Math.cos(u * Math.PI * 7.0) * 4 - 2
            ladiPts.push({ x: px, y: py, u })
          }

          // Braided Jute Rope Spine
          ctx.strokeStyle = '#a16207'
          ctx.lineWidth = 2.4
          ctx.beginPath()
          ctx.moveTo(ladiPts[0].x, ladiPts[0].y)
          for (let p = 1; p < ladiPts.length; p++) {
            ctx.lineTo(ladiPts[p].x, ladiPts[p].y)
          }
          ctx.stroke()

          // Draped paper crackers along the serpentine cord
          for (let p = 0; p < ladiPts.length; p++) {
            const pt = ladiPts[p]
            const spent = right === groundRight && Number.isFinite(progress) && progress >= 0 && pt.u * 48 < step
            const angle = Math.sin(pt.u * Math.PI * 8) * 0.35

            ctx.save()
            ctx.translate(pt.x, pt.y)
            ctx.rotate(angle)

            // Cracker paper cylinder
            ctx.fillStyle = spent ? '#292524' : (p % 2 ? '#dc2626' : '#ef4444')
            ctx.fillRect(-2, p % 2 ? -9 : 2, 4, 8)

            if (!spent) {
              // Yellow paper collar
              ctx.fillStyle = '#facc15'
              ctx.fillRect(-2, p % 2 ? -7 : 3, 4, 1.8)
            }
            ctx.restore()
          }

          // Terminal "Atom Bomb" large firecracker at tail end
          const tailPt = ladiPts[ladiPts.length - 1]
          ctx.fillStyle = '#b91c1c'
          ctx.beginPath()
          ctx.fillRect(tailPt.x + 2, tailPt.y - 7, 10, 14)
          ctx.fillStyle = '#15803d'
          ctx.fillRect(tailPt.x + 4, tailPt.y - 2, 6, 4)

          // Active Ladi Fuse & Explosive Detonations
          if (burning && right === groundRight) {
            const curIdx = Math.min(ladiPts.length - 1, Math.floor(progress * ladiPts.length))
            const curPt = ladiPts[curIdx]

            // Sizzling moving fuse spark
            ctx.fillStyle = '#fff4b5'
            ctx.beginPath()
            ctx.arc(curPt.x, curPt.y, 4 + Math.sin(t / 50), 0, Math.PI * 2)
            ctx.fill()

            if (step !== groundStep) {
              groundStep = step
              const isBigPop = step % 8 === 0 || step === 47

              // White-hot blast flash
              flashes.push({
                x: curPt.x,
                y: curPt.y,
                color: '#ffffff',
                radius: isBigPop ? 50 : 36,
                alpha: 1.0,
              })

              // Violent radial sparks
              const popCount = isBigPop ? (state.quality === 'low' ? 6 : 14) : (state.quality === 'low' ? 3 : 8)
              for (let n = 0; n < popCount; n++) {
                const angle = Math.random() * Math.PI * 2
                const spd = rand(60, isBigPop ? 240 : 160)
                sparks.push({
                  x: curPt.x,
                  y: curPt.y,
                  vx: Math.cos(angle) * spd,
                  vy: Math.sin(angle) * spd - 30,
                  color: ['#ffd700', '#ff6b00', '#ffffff', '#ef4444'][n % 4],
                  alpha: 1,
                  decay: rand(1.6, 3.2),
                  size: rand(1.4, 2.6),
                  gravity: 260,
                })
              }

              // Rolling gunsmoke puff
              if (state.quality !== 'low') {
                sparks.push({
                  x: curPt.x + rand(-6, 6),
                  y: curPt.y + rand(-6, 2),
                  vx: rand(-15, 15),
                  vy: rand(-35, -12),
                  color: '#cbd5e1',
                  alpha: 0.55,
                  decay: rand(0.9, 1.4),
                  size: rand(12, 20),
                  gravity: -10, // Rises gently
                  isSmoke: true,
                })
              }

              // Red paper confetti flakes (tikli) blasting into the air
              if (state.quality !== 'low') {
                const confettiCount = isBigPop ? 4 : 2
                for (let c = 0; c < confettiCount; c++) {
                  sparks.push({
                    x: curPt.x,
                    y: curPt.y,
                    vx: rand(-60, 60),
                    vy: rand(-110, -35),
                    color: '#dc2626',
                    alpha: 1.0,
                    decay: rand(0.7, 1.3),
                    size: rand(2.2, 3.6),
                    gravity: 60,
                    isConfetti: true,
                    rotation: Math.random() * Math.PI,
                    rotSpeed: rand(3, 8),
                  })
                }
              }
            }
          }
        }
      }

      // Keep spark and flash limits capped for smooth 60 FPS performance on kiosk tablets
      if (sparks.length > sparkLimit) {
        sparks.splice(0, sparks.length - sparkLimit)
      }
      if (flashes.length > 8) {
        flashes.splice(0, flashes.length - 8)
      }

      // Explosions / Flashes (cached radial glow sprite — zero per-frame gradient alloc!)
      for (let i = flashes.length - 1; i >= 0; i--) {
        const fl = flashes[i]
        fl.alpha -= dt * 4.2
        if (fl.alpha <= 0) {
          flashes.splice(i, 1)
        } else {
          ctx.globalAlpha = Math.max(0, Math.min(1, fl.alpha))
          ctx.drawImage(getFlashSprite(fl.color), fl.x - fl.radius, fl.y - fl.radius, fl.radius * 2, fl.radius * 2)
        }
      }
      ctx.globalAlpha = 1

      // Exploding Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]
        sp.x += sp.vx * dt
        sp.y += sp.vy * dt
        sp.vy += (sp.gravity ?? 120) * dt
        const drag = Math.pow(0.965, dt * 30)
        sp.vx *= drag
        sp.vy *= drag
        sp.alpha -= sp.decay * dt

        // Trailing micro-glitter stardust
        if (sp.hasGlitter && Math.random() < 0.26 && sparks.length < sparkLimit) {
          sparks.push({
            x: sp.x + rand(-2, 2),
            y: sp.y + rand(-2, 2),
            vx: rand(-10, 10),
            vy: rand(-10, 10),
            color: Math.random() < 0.6 ? '#fef08a' : '#ffffff',
            alpha: 0.85,
            decay: rand(1.8, 3.2),
            size: rand(1.1, 1.8),
            gravity: 20,
            flicker: true,
          })
        }

        if (sp.alpha <= 0) {
          sparks.splice(i, 1)
        } else {
          // Fast flicker toggle without heavy Math.sin per particle
          const alphaMult = sp.flicker && ((i ^ ((t / 70) | 0)) & 1) ? 0.65 : 1.0
          ctx.globalAlpha = Math.max(0, sp.alpha * alphaMult)
          ctx.fillStyle = sp.color
          if (sp.isConfetti) {
            ctx.save()
            ctx.translate(sp.x, sp.y)
            sp.rotation = (sp.rotation ?? 0) + (sp.rotSpeed ?? 4) * dt
            ctx.rotate(sp.rotation)
            ctx.fillRect(-sp.size, -sp.size * 0.6, sp.size * 2, sp.size * 1.2)
            ctx.restore()
          } else if (sp.isSmoke) {
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2)
            ctx.fill()
          } else if (sp.isStreak) {
            // High-speed oriented needle / zari streak along velocity vector!
            const speed = Math.hypot(sp.vx, sp.vy)
            const len = sp.vy > 20
              ? Math.max(14, Math.min(38, sp.vy * 0.085))
              : Math.max(10, Math.min(sp.streakLength ?? 32, speed * 0.065))
            const inv = speed > 0.001 ? 1 / speed : 0
            const tailX = sp.x - sp.vx * inv * len
            const tailY = sp.y - sp.vy * inv * len

            ctx.strokeStyle = sp.color
            ctx.lineWidth = Math.max(1.4, sp.size * 0.9)
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(sp.x, sp.y)
            ctx.lineTo(tailX, tailY)
            ctx.stroke()

            // Incandescent hot tip
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(sp.x - 1, sp.y - 1, 2, 2)
          } else if (sp.isGlint) {
            // 4-point diamond star sparkle ✨
            const r = sp.size * (0.8 + 0.35 * Math.sin(t * 0.02 + sp.x))
            ctx.fillStyle = sp.color
            ctx.beginPath()
            ctx.moveTo(sp.x, sp.y - r * 2.4)
            ctx.quadraticCurveTo(sp.x, sp.y, sp.x + r * 2.4, sp.y)
            ctx.quadraticCurveTo(sp.x, sp.y, sp.x, sp.y + r * 2.4)
            ctx.quadraticCurveTo(sp.x, sp.y, sp.x - r * 2.4, sp.y)
            ctx.quadraticCurveTo(sp.x, sp.y, sp.x, sp.y - r * 2.4)
            ctx.closePath()
            ctx.fill()

            // Bright white star core
            ctx.fillStyle = '#ffffff'
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, Math.max(1, r * 0.4), 0, Math.PI * 2)
            ctx.fill()
          } else if (sp.size <= 2) {
            ctx.fillRect(sp.x - sp.size, sp.y - sp.size, sp.size * 2, sp.size * 2)
          } else {
            ctx.beginPath()
            ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
      ctx.globalAlpha = 1
    }

    // Fireflies: calm nights and dusk.
    if (wantsFlies) {
      for (const f of flies) {
        f.angle += rand(-1.6, 1.6) * dt
        f.x += Math.cos(f.angle) * f.speed * dt
        f.y += Math.sin(f.angle) * f.speed * dt * 0.6
        if (f.x < -10) f.x = w + 10
        if (f.x > w + 10) f.x = -10
        if (f.y < h * 0.35) f.y = h * 0.35
        if (f.y > h) f.y = h * rand(0.5, 0.95)
        const glow = Math.max(0, Math.sin(t / 1000 * f.pulse + f.offset))
        if (glow < 0.05) continue
        ctx.globalAlpha = glow
        ctx.drawImage(fireflyGlow, f.x - 8, f.y - 8, 16, 16)
      }
      ctx.globalAlpha = 1
    }

    // Rain (and storms).
    if (kind === 'rainy' || kind === 'stormy') {
      const count = kind === 'stormy' ? drops.length : Math.round(drops.length * 0.65)
      ctx.strokeStyle = phase === 'night' ? 'rgba(160,180,220,0.35)' : 'rgba(220,235,250,0.5)'
      ctx.lineWidth = 1.1
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (let i = 0; i < count; i++) {
        const d = drops[i]
        d.y += d.speed * dt
        d.x += d.speed * 0.16 * dt
        if (d.y - d.len > h) {
          d.y = -d.len
          d.x = Math.random() * (w + 120) - 60
        }
        ctx.moveTo(d.x, d.y - d.len)
        ctx.lineTo(d.x + d.len * 0.16, d.y)
      }
      ctx.stroke()

      if (kind === 'stormy') {
        if (t > nextFlash && t > flashUntil) {
          flashUntil = t + rand(120, 240)
          nextFlash = t + rand(9_000, 26_000)
        }
        if (t < flashUntil) {
          ctx.fillStyle = `rgba(235,240,255,${rand(0.12, 0.28)})`
          ctx.fillRect(0, 0, w, h)
        }
      }
    }

    // Snow (full storm on snowy weather, or gentle ambient flurries during December Christmas season).
    if (kind === 'snowy' || wantsAmbientDecSnow) {
      const gentle = kind !== 'snowy'
      const count = gentle ? Math.min(flakes.length, 28) : flakes.length
      const flakeSprite = getFlakeSprite()
      const baseAlpha = gentle ? 0.72 : 0.88
      for (let i = 0; i < count; i++) {
        const f = flakes[i]
        f.y += f.speed * (gentle ? 0.55 : 1) * dt
        if (f.y - 4 > h) {
          f.y = -4
          f.x = Math.random() * w
        }
        const x = f.x + Math.sin(t / 1400 + f.offset) * f.sway * 0.4
        const rad = gentle ? f.r * 1.15 : f.r * 1.35
        ctx.globalAlpha = (0.45 + ((f.r - 1.2) / 2.2) * 0.45) * baseAlpha
        ctx.drawImage(flakeSprite, x - rad, f.y - rad, rad * 2, rad * 2)
      }
      ctx.globalAlpha = 1
    }
  }

  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('resize', resize)
    window.removeEventListener('trigger-geese', handleTriggerGeese)
    window.removeEventListener('trigger-bats', handleTriggerBats)
    window.removeEventListener('trigger-batcake', handleTriggerBatCake)
  }
}
