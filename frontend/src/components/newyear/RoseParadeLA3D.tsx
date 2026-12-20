import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { SkyPhase } from '../sky/skyEngine'

export interface LASceneProps {
  phase: SkyPhase
  paused: boolean
  isNewYearsDay?: boolean
  onSceneComplete?: () => void
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & Procedural Noise
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

function fbm(x: number, z: number, oct = 4): number {
  let v = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < oct; i++) {
    v += amp * noise2(x * freq, z * freq)
    freq *= 2.03
    amp *= 0.5
  }
  return v
}

function ridgeNoise(x: number, z: number, oct = 4): number {
  let v = 0
  let amp = 0.54
  let freq = 1
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x * freq, z * freq) * 2 - 1)
    v += amp * n * n
    freq *= 2.06
    amp *= 0.48
  }
  return v
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures
// ---------------------------------------------------------------------------
function makeRadialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [off, col] of stops) g.addColorStop(off, col)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function makeFloralBlanketTexture(
  palette: string[],
  bgHex: string,
  trimHex: string,
  seed: number,
  withGarland = true,
): THREE.CanvasTexture {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)

  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, bgHex)
  grad.addColorStop(0.55, bgHex)
  grad.addColorStop(1, '#153a23')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Dense mosaic of stylized rose & marigold blossoms
  for (let i = 0; i < 660; i++) {
    const x = rnd() * W
    const y = 14 + rnd() * (H - 32)
    const r = 4.5 + rnd() * 8.5
    ctx.fillStyle = palette[Math.floor(rnd() * palette.length)]
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()

    // Inner bright spiral highlight
    ctx.fillStyle = 'rgba(255, 250, 232, 0.36)'
    ctx.beginPath()
    ctx.arc(x - r * 0.22, y - r * 0.22, r * 0.44, 0, Math.PI * 2)
    ctx.fill()
  }

  // Cascading emerald ivy along the lower skirt
  for (let x = 0; x < W; x += 14) {
    const leafH = 16 + Math.sin(x * 0.08 + seed) * 7
    ctx.fillStyle = x % 28 === 0 ? '#1b6b3a' : '#268449'
    ctx.beginPath()
    ctx.ellipse(x + 7, H - 10, 9.5, leafH, 0.18, 0, Math.PI * 2)
    ctx.fill()
  }

  if (withGarland) {
    ctx.strokeStyle = trimHex
    ctx.lineWidth = 7
    ctx.beginPath()
    const swags = 8
    const sw = W / swags
    for (let i = 0; i < swags; i++) {
      const sx = i * sw
      ctx.moveTo(sx, 26)
      ctx.quadraticCurveTo(sx + sw * 0.5, 90, sx + sw, 26)
    }
    ctx.stroke()

    ctx.fillStyle = trimHex
    ctx.fillRect(0, 0, W, 13)
    ctx.fillRect(0, H - 13, W, 13)

    ctx.fillStyle = '#fff8dc'
    for (let x = 12; x < W; x += 24) {
      ctx.beginPath()
      ctx.arc(x, 6.5, 3.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeCastleTowerTexture(seed: number): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)

  // Soft blush-rose & cream floral masonry base
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, '#ffe4e6')
  grad.addColorStop(0.55, '#fecdd3')
  grad.addColorStop(1, '#fda4af')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Soft floral petals woven into tower walls
  const cols = ['#fff1f2', '#fda4af', '#fb7185', '#fef3c7', '#f43f5e']
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = cols[Math.floor(rnd() * cols.length)]
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    ctx.arc(rnd() * W, rnd() * H, 3.5 + rnd() * 6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Golden gothic-storybook arched windows around the tower
  for (let i = 0; i < 4; i++) {
    const wx = 32 + i * 64
    const wy = 92
    ctx.fillStyle = '#d97706'
    ctx.beginPath()
    ctx.arc(wx, wy, 14, Math.PI, 0)
    ctx.lineTo(wx + 14, wy + 34)
    ctx.lineTo(wx - 14, wy + 34)
    ctx.closePath()
    ctx.fill()

    const wg = ctx.createLinearGradient(0, wy - 12, 0, wy + 32)
    wg.addColorStop(0, '#fffbeb')
    wg.addColorStop(0.55, '#fde047')
    wg.addColorStop(1, '#f59e0b')
    ctx.fillStyle = wg
    ctx.beginPath()
    ctx.arc(wx, wy + 1, 10, Math.PI, 0)
    ctx.lineTo(wx + 10, wy + 30)
    ctx.lineTo(wx - 10, wy + 30)
    ctx.closePath()
    ctx.fill()
  }

  // Gilded crown trim & vine band
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(0, 0, W, 14)
  ctx.fillRect(0, H - 14, W, 14)
  ctx.strokeStyle = '#15803d'
  ctx.lineWidth = 6
  ctx.beginPath()
  for (let x = 0; x <= W; x += 16) {
    const y = 185 + Math.sin(x * 0.08) * 14
    if (x === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function make2027CrestTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(2027)

  const bg = ctx.createRadialGradient(W / 2, H / 2, 16, W / 2, H / 2, W * 0.58)
  bg.addColorStop(0, '#9f1239')
  bg.addColorStop(0.55, '#6b0d2a')
  bg.addColorStop(1, '#3b0718')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const roseCols = ['#be123c', '#e11d48', '#f43f5e', '#fb7185']
  for (let i = 0; i < 190; i++) {
    ctx.fillStyle = roseCols[Math.floor(rnd() * roseCols.length)]
    ctx.globalAlpha = 0.25
    ctx.beginPath()
    ctx.arc(rnd() * W, rnd() * H, 4 + rnd() * 7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  ctx.strokeStyle = '#fbbf24'
  ctx.lineWidth = 10
  ctx.strokeRect(12, 12, W - 24, H - 24)
  ctx.strokeStyle = '#fef08a'
  ctx.lineWidth = 3
  ctx.strokeRect(22, 22, W - 44, H - 44)

  const corners: Array<[number, number]> = [
    [36, 36],
    [W - 36, 36],
    [36, H - 36],
    [W - 36, H - 36],
  ]
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#166534'
    ctx.beginPath()
    ctx.arc(cx, cy, 20, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f43f5e'
    ctx.beginPath()
    ctx.arc(cx, cy, 13, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fecdd3'
    ctx.beginPath()
    ctx.arc(cx - 3, cy - 3, 5, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.fillStyle = '#fde68a'
  ctx.font = 'bold 24px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PASADENA • ROSE PARADE', W / 2, 52)

  ctx.save()
  ctx.font = '900 128px Georgia, "Times New Roman", serif'
  ctx.lineWidth = 12
  ctx.strokeStyle = '#78350f'
  ctx.strokeText('2027', W / 2, 152)

  const numGrad = ctx.createLinearGradient(0, 86, 0, 205)
  numGrad.addColorStop(0, '#fffbeb')
  numGrad.addColorStop(0.32, '#fde047')
  numGrad.addColorStop(0.68, '#f59e0b')
  numGrad.addColorStop(1, '#fef08a')
  ctx.fillStyle = numGrad
  ctx.fillText('2027', W / 2, 152)

  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#ffffff'
  ctx.strokeText('2027', W / 2, 152)
  ctx.restore()

  ctx.fillStyle = '#fda4af'
  ctx.font = 'italic bold 20px Georgia, serif'
  ctx.fillText('Happy New Year', W / 2, 218)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeAwningTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const stripes = 8
  const sw = W / stripes
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#c81e3a' : '#fff7ed'
    ctx.fillRect(i * sw, 0, sw, H)
  }
  // Golden scalloped trim along front edge
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(0, H - 12, W, 12)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeValleyLawnTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(5512)
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, '#5a7852')
  grad.addColorStop(0.5, '#4b6e44')
  grad.addColorStop(1, '#3f613b')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Sun-dappled California parkland mottling
  for (let i = 0; i < 140; i++) {
    const x = rnd() * W
    const y = rnd() * H
    const r = 10 + rnd() * 26
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(130, 158, 92, 0.22)' : 'rgba(38, 66, 42, 0.22)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(8, 4)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeRoadTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(414)

  ctx.fillStyle = '#33363f'
  ctx.fillRect(0, 0, W, H)

  for (let i = 0; i < 1800; i++) {
    const lum = 44 + Math.floor(rnd() * 28)
    ctx.fillStyle = `rgb(${lum},${lum + 1},${lum + 5})`
    ctx.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 3)
  }

  ctx.fillStyle = '#e8dcc8'
  ctx.fillRect(0, 0, W, 24)
  ctx.fillRect(0, H - 24, W, 24)

  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(0, H / 2 - 8, W, 5)
  ctx.fillRect(0, H / 2 + 3, W, 5)

  ctx.fillStyle = 'rgba(244, 63, 94, 0.58)'
  ctx.fillRect(0, H / 2 - 2, W, 4)

  const petalCols = ['#f43f5e', '#fb7185', '#fbbf24', '#fda4af', '#fff1f2']
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = petalCols[Math.floor(rnd() * petalCols.length)]
    ctx.globalAlpha = 0.65
    ctx.beginPath()
    ctx.ellipse(rnd() * W, 32 + rnd() * (H - 64), 3 + rnd() * 3, 1.5 + rnd() * 2, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.repeat.set(16, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeBuntingTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  ctx.clearRect(0, 0, W, H)
  const count = 4
  const sw = W / count
  for (let i = 0; i < count; i++) {
    const cx = i * sw + sw / 2
    ctx.fillStyle = '#c81e3a'
    ctx.beginPath()
    ctx.arc(cx, 6, sw * 0.49, 0, Math.PI)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#f59e0b'
    ctx.beginPath()
    ctx.arc(cx, 6, sw * 0.36, 0, Math.PI)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#fff7ed'
    ctx.beginPath()
    ctx.arc(cx, 6, sw * 0.22, 0, Math.PI)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#e11d48'
    ctx.beginPath()
    ctx.arc(cx, 24, 9, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = '#fde047'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(cx, 6, sw * 0.48, 0.08, Math.PI - 0.08)
    ctx.stroke()
  }

  ctx.fillStyle = '#fbbf24'
  ctx.fillRect(0, 0, W, 8)

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makePalmBarkTexture(): THREE.CanvasTexture {
  const W = 128
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#7c5c43'
  ctx.fillRect(0, 0, W, H)
  for (let y = 0; y < H; y += 12) {
    ctx.fillStyle = y % 24 === 0 ? '#5c412e' : '#8f6b4e'
    ctx.fillRect(0, y, W, 5)
    ctx.fillStyle = 'rgba(255, 228, 196, 0.14)'
    ctx.fillRect(0, y + 5, W, 2)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 5)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------------------------------------------------------------------------
// Theme Palette (Day Pasadena Sun, Dusk Alpenglow, Night Illuminated Parade)
// ---------------------------------------------------------------------------
const THEMES = {
  day: {
    top: 0x1d68cf,
    mid: 0x67b5f5,
    horizon: 0xffe9cb,
    sunGlow: 0xfff0c2,
    sunStrength: 0.48,
    fog: 0xd9e8f8,
    fogDensity: 0.0022,
    stars: 0.0,
    moonOp: 0.0,
    sunOp: 0.85,
    cloudTint: 0xffffff,
    cloudOp: 0.86,
    hazeTint: 0xfff1e0,
    hazeOp: 0.34,
    keyColor: 0xfff4d8,
    keyIntensity: 2.25,
    rimColor: 0xffc675,
    rimIntensity: 0.9,
    hemiSky: 0x9cd3ff,
    hemiGround: 0x866d52,
    hemiIntensity: 1.25,
    lampGlow: 0.16,
    lampLight: 0.12,
    fairyGlow: 0.14,
    floatEmissive: 0.12,
    fireworks: false,
    exposure: 1.04,
  },
  dusk: {
    top: 0x1a1c4d,
    mid: 0x783868,
    horizon: 0xff8f5e,
    sunGlow: 0xffb36b,
    sunStrength: 0.52,
    fog: 0x5c3658,
    fogDensity: 0.0025,
    stars: 0.45,
    moonOp: 0.48,
    sunOp: 0.45,
    cloudTint: 0xffb996,
    cloudOp: 0.72,
    hazeTint: 0xffa685,
    hazeOp: 0.36,
    keyColor: 0xffb478,
    keyIntensity: 1.65,
    rimColor: 0xff7799,
    rimIntensity: 1.35,
    hemiSky: 0x7a5691,
    hemiGround: 0x452b38,
    hemiIntensity: 0.95,
    lampGlow: 0.88,
    lampLight: 1.85,
    fairyGlow: 0.88,
    floatEmissive: 0.42,
    fireworks: true,
    exposure: 1.1,
  },
  night: {
    top: 0x05091d,
    mid: 0x111f47,
    horizon: 0x26396b,
    sunGlow: 0x3b5998,
    sunStrength: 0.12,
    fog: 0x111d3d,
    fogDensity: 0.0028,
    stars: 0.96,
    moonOp: 0.95,
    sunOp: 0.0,
    cloudTint: 0x3b4f7d,
    cloudOp: 0.32,
    hazeTint: 0x344a7a,
    hazeOp: 0.28,
    keyColor: 0x9ec5ff,
    keyIntensity: 1.05,
    rimColor: 0xffb866,
    rimIntensity: 1.2,
    hemiSky: 0x334e8c,
    hemiGround: 0x261d24,
    hemiIntensity: 0.88,
    lampGlow: 1.0,
    lampLight: 2.6,
    fairyGlow: 1.0,
    floatEmissive: 0.58,
    fireworks: true,
    exposure: 1.14,
  },
} as const

type ThemeKey = keyof typeof THEMES

// ---------------------------------------------------------------------------
// Curved Colorado Boulevard Path Helper
// ---------------------------------------------------------------------------
function getBoulevardZ(x: number): number {
  return 16.5 + Math.sin(x * 0.026) * 3.4 + x * 0.012
}

function getBoulevardAngle(x: number): number {
  const dzdx = Math.cos(x * 0.026) * 3.4 * 0.026 + 0.012
  return -Math.atan2(dzdx, 1)
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function RoseParadeLA3D({
  phase,
  paused,
  isNewYearsDay = false,
  onSceneComplete,
}: LASceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const onCompleteRef = useRef(onSceneComplete)
  const applyThemeRef = useRef<((p: SkyPhase) => void) | null>(null)
  const resumeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onCompleteRef.current = onSceneComplete
  }, [onSceneComplete])

  useEffect(() => {
    pausedRef.current = paused
    if (!paused) resumeRef.current?.()
  }, [paused])

  useEffect(() => {
    applyThemeRef.current?.(phase)
  }, [phase])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

    // Renderer (tablet-optimized DPR cap <= 1.35, ACESFilmic tone mapping)
    const renderer = new THREE.WebGLRenderer({
      antialias: !isAndroid,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35))
    const initW = container.clientWidth || window.innerWidth || 1920
    const initH = Math.max(1, container.clientHeight || window.innerHeight || 1080)
    renderer.setSize(initW, initH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.04
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0xd9e8f8, 0.0022)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 850)
    camera.position.set(-14, 15.2, 57.5)
    camera.lookAt(2, 10.2, -16)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 248, 210, 1)'],
        [0.24, 'rgba(255, 198, 72, 0.8)'],
        [0.55, 'rgba(245, 128, 32, 0.26)'],
        [1, 'rgba(245, 110, 20, 0)'],
      ]),
    )
    const sparkleTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 255, 255, 1)'],
          [0.3, 'rgba(255, 244, 196, 0.85)'],
          [0.65, 'rgba(255, 210, 120, 0.22)'],
          [1, 'rgba(255, 190, 90, 0)'],
        ],
        64,
      ),
    )
    const softCloudTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 255, 255, 0.9)'],
          [0.44, 'rgba(255, 250, 244, 0.64)'],
          [0.78, 'rgba(248, 238, 232, 0.16)'],
          [1, 'rgba(248, 238, 232, 0)'],
        ],
        128,
      ),
    )
    const sunHaloTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 252, 224, 0.95)'],
          [0.16, 'rgba(255, 232, 162, 0.72)'],
          [0.45, 'rgba(255, 198, 112, 0.22)'],
          [1, 'rgba(255, 175, 85, 0)'],
        ],
        128,
      ),
    )
    const moonGlowTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(245, 250, 255, 0.95)'],
          [0.24, 'rgba(205, 228, 255, 0.62)'],
          [0.58, 'rgba(130, 175, 245, 0.18)'],
          [1, 'rgba(100, 145, 225, 0)'],
        ],
        128,
      ),
    )

    // -----------------------------------------------------------------------
    // 1. Lighting (Warm Golden-Hour Pixar Palette)
    // -----------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight(0x9cd3ff, 0x866d52, 1.25)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xfff4d8, 2.25)
    keyLight.position.set(-75, 88, 66)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xffc675, 0.9)
    rimLight.position.set(85, 50, -85)
    scene.add(rimLight)

    const avenueLights: THREE.PointLight[] = []
    for (const lx of [-34, 0, 34]) {
      const pl = new THREE.PointLight(0xffb452, 0.15, 58, 1.6)
      pl.position.set(lx, 11.5, getBoulevardZ(lx) - 2)
      scene.add(pl)
      avenueLights.push(pl)
    }

    // -----------------------------------------------------------------------
    // 2. Sky Dome, Tasteful Morning Sun / Night Moon, Stars & Puffy Clouds
    // -----------------------------------------------------------------------
    const skyUniforms = {
      uTopColor: { value: new THREE.Color(0x1d68cf) },
      uMidColor: { value: new THREE.Color(0x67b5f5) },
      uHorizonColor: { value: new THREE.Color(0xffe9cb) },
      uSunColor: { value: new THREE.Color(0xfff0c2) },
      uSunDir: { value: new THREE.Vector3(-0.34, 0.34, -0.88).normalize() },
      uSunStrength: { value: 0.48 },
    }
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunStrength;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.26, h));
          col = mix(col, uTopColor, smoothstep(0.22, 0.84, h));
          float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 16.0) * 0.28 * uSunStrength;
          col += uSunColor * pow(sunDot, 96.0) * 0.32 * uSunStrength;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(520, 28, 20), skyMat))

    // Soft, tasteful golden Pasadena morning sun (upper-left, away from top-right clock!)
    const sunMat = new THREE.SpriteMaterial({
      map: sunHaloTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const sunSprite = new THREE.Sprite(sunMat)
    sunSprite.position.set(-88, 86, -260)
    sunSprite.scale.set(42, 42, 1)
    scene.add(sunSprite)

    // Starlit Night Moon (subtle silver-cream disc + gentle halo)
    const moonDiscMat = new THREE.MeshBasicMaterial({
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    })
    const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(11.5, 32), moonDiscMat)
    moonDisc.position.set(-86, 88, -260)
    moonDisc.visible = false
    scene.add(moonDisc)

    const moonHaloMat = new THREE.SpriteMaterial({
      map: moonGlowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const moonHalo = new THREE.Sprite(moonHaloMat)
    moonHalo.position.set(-86, 88, -264)
    moonHalo.scale.set(66, 66, 1)
    scene.add(moonHalo)

    // Starfield (visible at dusk/night)
    const STAR_COUNT = isAndroid ? 420 : 760
    const starGeo = new THREE.BufferGeometry()
    const starPos = new Float32Array(STAR_COUNT * 3)
    const starCol = new Float32Array(STAR_COUNT * 3)
    const starRnd = mulberry32(202701)
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.14 + starRnd() * 0.86)
      const r = 420
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const pick = starRnd()
      const c =
        pick < 0.25
          ? new THREE.Color(0xfef08a)
          : pick < 0.5
            ? new THREE.Color(0xbfdbfe)
            : new THREE.Color(0xffffff)
      starCol[i * 3] = c.r
      starCol[i * 3 + 1] = c.g
      starCol[i * 3 + 2] = c.b
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 2.4,
      map: sparkleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Puffy Stylized Pixar Clouds drifting above the San Gabriel peaks
    interface CloudEntry {
      group: THREE.Group
      speed: number
      wrapW: number
    }
    const cloudEntries: CloudEntry[] = []
    const cloudMat = new THREE.SpriteMaterial({
      map: softCloudTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: false,
    })
    const cloudRnd = mulberry32(8841)
    const cloudDefs: Array<[number, number, number, number]> = [
      [-155, 74, -215, 1.25],
      [-55, 84, -230, 1.05],
      [35, 80, -232, 1.15],
      [125, 75, -218, 1.3],
      [195, 70, -205, 1.1],
    ]
    for (const [cx, cy, cz, sc] of cloudDefs) {
      const cg = new THREE.Group()
      cg.position.set(cx, cy, cz)
      const puffs = 4
      for (let p = 0; p < puffs; p++) {
        const sp = new THREE.Sprite(cloudMat)
        const ox = (p - (puffs - 1) / 2) * 12 * sc
        const oy = (1 - Math.abs(p - 1.5) * 0.48) * 4.2 * sc + (cloudRnd() - 0.5) * 2
        const sx = (25 + cloudRnd() * 12) * sc
        const sy = (13 + cloudRnd() * 6) * sc
        sp.position.set(ox, oy, (cloudRnd() - 0.5) * 5)
        sp.scale.set(sx, sy, 1)
        cg.add(sp)
      }
      scene.add(cg)
      cloudEntries.push({
        group: cg,
        speed: 0.75 + cloudRnd() * 0.55,
        wrapW: 420,
      })
    }

    // -----------------------------------------------------------------------
    // 3. San Gabriel Mountains (Wide Painterly California Ridges + Snow Crests)
    // -----------------------------------------------------------------------
    const buildMountainRange = (opts: {
      width: number
      depth: number
      zCenter: number
      ridgeAmp: number
      snowLine: number
      seed: number
      segX: number
      segZ: number
      foothillColor: THREE.Color
      canyonColor: THREE.Color
      rockColor: THREE.Color
      snowColor: THREE.Color
      peaks: Array<{ x: number; h: number; w: number }>
    }) => {
      const geo = new THREE.PlaneGeometry(opts.width, opts.depth, opts.segX, opts.segZ)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position as THREE.BufferAttribute

      // Pass 1: sculpt broad, majestic California mountain ridges (never spiky cones!)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        const zNorm = 1 - Math.abs(z / (opts.depth * 0.5))
        const envZ = Math.pow(Math.max(0, zNorm), 0.92)
        const edgeFade = 1 - THREE.MathUtils.smoothstep(Math.abs(x), opts.width * 0.42, opts.width * 0.5)

        let ridgeH = 0
        for (const pk of opts.peaks) {
          const dx = (x - pk.x) / pk.w
          // Smooth broad California sierra profile (super-Gaussian / cosine-like shoulder)
          const g = Math.exp(-dx * dx * 0.95)
          ridgeH = Math.max(ridgeH, g * pk.h)
        }

        const rN = ridgeNoise(x * 0.015 + opts.seed, z * 0.019 + opts.seed * 0.7, 4)
        const fN = fbm(x * 0.032 - opts.seed * 0.4, z * 0.032 + opts.seed, 3)
        // Carve subtle vertical canyon gullies for painterly California mountain relief
        const gully = Math.sin(x * 0.065 + fN * 3.5) * 0.5 + 0.5
        let h =
          (ridgeH * (0.76 + 0.34 * rN) + rN * opts.ridgeAmp + (fN - 0.3) * 6.5 - gully * 2.8) * envZ * edgeFade
        if (z > opts.depth * 0.3) {
          h *= 1 - THREE.MathUtils.smoothstep(z, opts.depth * 0.3, opts.depth * 0.5)
        }
        pos.setY(i, Math.max(-1.5, h))
      }

      geo.computeVertexNormals()

      // Pass 2: slope-aware painterly vertex colors (chaparral -> granite/canyon -> snow-dusted crests!)
      const norm = geo.attributes.normal as THREE.BufferAttribute
      const colors = new Float32Array(pos.count * 3)
      const tmpC = new THREE.Color()

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const z = pos.getZ(i)
        const ny = norm.getY(i) // 1 = flat crest, lower = steep rock cliff
        const fN = fbm(x * 0.045 + opts.seed, z * 0.045 - opts.seed, 3)

        // Blend chaparral foothills into sunlit granite & violet canyon shadows
        const elevMix = THREE.MathUtils.clamp((y - 6) / Math.max(1, opts.snowLine - 4), 0, 1)
        const canyonFactor = THREE.MathUtils.clamp((0.86 - ny) * 2.2, 0, 1)
        tmpC.copy(opts.foothillColor).lerp(opts.rockColor, elevMix)
        tmpC.lerp(opts.canyonColor, canyonFactor * 0.48)

        // Snow clings organically to high crests & gentle upper gullies (not solid white cliffs!)
        const snowLineLocal = opts.snowLine + (fN - 0.5) * 10.5 + (1 - ny) * 14.0
        if (y > snowLineLocal) {
          const sMix = THREE.MathUtils.clamp((y - snowLineLocal) / 9.5, 0, 1) * (0.72 + 0.28 * ny)
          tmpC.lerp(opts.snowColor, THREE.MathUtils.clamp(sMix, 0, 0.96))
        }

        colors[i * 3] = tmpC.r
        colors[i * 3 + 1] = tmpC.g
        colors[i * 3 + 2] = tmpC.b
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.03,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(0, -1.2, opts.zCenter)
      scene.add(mesh)
      return mesh
    }

    // Far majestic San Gabriel High Sierra range (broad painterly ridges with snow-dusted crests!)
    buildMountainRange({
      width: 580,
      depth: 135,
      zCenter: -175,
      ridgeAmp: 16,
      snowLine: 33,
      seed: 14.2,
      segX: isAndroid ? 82 : 124,
      segZ: isAndroid ? 24 : 36,
      foothillColor: new THREE.Color(0x526b5c),
      canyonColor: new THREE.Color(0x575b7c),
      rockColor: new THREE.Color(0x8c818a),
      snowColor: new THREE.Color(0xfff6ee),
      peaks: [
        { x: -185, h: 46, w: 86 },
        { x: -102, h: 52, w: 78 },
        { x: -18, h: 42, w: 82 }, // Gentle airy saddle behind center Polaroids
        { x: 64, h: 50, w: 76 },  // Mt. Wilson broad massif
        { x: 148, h: 56, w: 84 }, // Mt. Baldy snow-dusted crest on right
        { x: 228, h: 44, w: 76 },
      ],
    })

    // Mid-distance sunlit California chaparral foothills
    buildMountainRange({
      width: 480,
      depth: 86,
      zCenter: -104,
      ridgeAmp: 9,
      snowLine: 48,
      seed: 42.8,
      segX: isAndroid ? 64 : 96,
      segZ: isAndroid ? 16 : 24,
      foothillColor: new THREE.Color(0x466b46),
      canyonColor: new THREE.Color(0x3a5448),
      rockColor: new THREE.Color(0x7c7a5c),
      snowColor: new THREE.Color(0xf7eee6),
      peaks: [
        { x: -156, h: 24, w: 68 },
        { x: -72, h: 22, w: 64 },
        { x: 14, h: 19, w: 68 },
        { x: 96, h: 26, w: 66 },
        { x: 178, h: 23, w: 62 },
      ],
    })

    // Near rolling Pasadena foothill berm (softly closes the gap behind the midground trees!)
    buildMountainRange({
      width: 380,
      depth: 54,
      zCenter: -56,
      ridgeAmp: 4.5,
      snowLine: 60,
      seed: 73.1,
      segX: isAndroid ? 48 : 72,
      segZ: 12,
      foothillColor: new THREE.Color(0x4a7243),
      canyonColor: new THREE.Color(0x35583a),
      rockColor: new THREE.Color(0x6d7c4d),
      snowColor: new THREE.Color(0xffffff),
      peaks: [
        { x: -115, h: 11, w: 58 },
        { x: -38, h: 8.5, w: 54 },
        { x: 42, h: 9.5, w: 56 },
        { x: 120, h: 11.5, w: 58 },
      ],
    })

    // Soft atmospheric mountain haze ribbon blending foothills into the Sierra
    const hazeMat = new THREE.SpriteMaterial({
      map: softCloudTex,
      color: 0xfff1e0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
    for (let i = -3; i <= 3; i++) {
      const hsp = new THREE.Sprite(hazeMat)
      hsp.position.set(i * 64, 14, -124)
      hsp.scale.set(130, 32, 1)
      scene.add(hsp)
    }

    // -----------------------------------------------------------------------
    // 4. Pasadena Parkland Ground, Curved Colorado Blvd & Charming Grandstands
    // -----------------------------------------------------------------------
    const valleyGeo = new THREE.PlaneGeometry(520, 260)
    valleyGeo.rotateX(-Math.PI / 2)
    const valleyMat = new THREE.MeshStandardMaterial({
      map: trackTex(makeValleyLawnTexture()),
      roughness: 0.94,
      metalness: 0.02,
    })
    const valleyMesh = new THREE.Mesh(valleyGeo, valleyMat)
    valleyMesh.position.set(0, -0.32, -35)
    scene.add(valleyMesh)

    // Curved Colorado Boulevard ribbon
    const roadSegs = 96
    const roadLen = 230
    const roadWidth = 14.5
    const roadGeo = new THREE.PlaneGeometry(roadLen, roadWidth, roadSegs, 1)
    roadGeo.rotateX(-Math.PI / 2)
    const rPos = roadGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < rPos.count; i++) {
      const x = rPos.getX(i)
      const z = rPos.getZ(i)
      rPos.setZ(i, z + getBoulevardZ(x))
      rPos.setY(i, 0.02)
    }
    roadGeo.computeVertexNormals()
    const roadMat = new THREE.MeshStandardMaterial({
      map: trackTex(makeRoadTexture()),
      roughness: 0.82,
      metalness: 0.05,
    })
    scene.add(new THREE.Mesh(roadGeo, roadMat))

    // Warm terracotta/sandstone sidewalks
    const swMat = new THREE.MeshStandardMaterial({ color: 0xd9c5a7, roughness: 0.88 })
    const buildSidewalk = (zOffset: number, width: number) => {
      const swGeo = new THREE.PlaneGeometry(roadLen, width, roadSegs, 1)
      swGeo.rotateX(-Math.PI / 2)
      const sp = swGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i)
        const z = sp.getZ(i)
        sp.setZ(i, z + getBoulevardZ(x) + zOffset)
        sp.setY(i, 0.2)
      }
      swGeo.computeVertexNormals()
      scene.add(new THREE.Mesh(swGeo, swMat))
    }
    buildSidewalk(-roadWidth * 0.5 - 2.6, 5.2)
    buildSidewalk(roadWidth * 0.5 + 2.6, 5.2)

    // Red-and-Gold Parade Bunting Railings along the far curb
    const buntingTex = trackTex(makeBuntingTexture())
    buntingTex.repeat.set(18, 1)
    const buntingGeo = new THREE.PlaneGeometry(roadLen, 1.85, roadSegs, 1)
    const bPos = buntingGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i)
      const y = bPos.getY(i)
      bPos.setZ(i, getBoulevardZ(x) - roadWidth * 0.5 - 0.65)
      bPos.setY(i, y + 1.32)
    }
    buntingGeo.computeVertexNormals()
    const buntingMat = new THREE.MeshStandardMaterial({
      map: buntingTex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      roughness: 0.65,
    })
    scene.add(new THREE.Mesh(buntingGeo, buntingMat))

    // Charming Modeled Pasadena Parade Grandstands (tiered seating + striped awnings + instanced crowd!)
    const awningTex = trackTex(makeAwningTexture())
    awningTex.repeat.set(3, 1)
    const matAwning = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.62 })
    const matBleacher = new THREE.MeshStandardMaterial({ color: 0xf3e5d0, roughness: 0.78 })
    const matPostDark = new THREE.MeshStandardMaterial({ color: 0x243b31, roughness: 0.45, metalness: 0.55 })
    const matHedge = new THREE.MeshStandardMaterial({ color: 0x26633b, roughness: 0.86 })

    const standXs = [-56, -28, 0, 28, 56]
    const standLen = 17.5
    const crowdPositions: Array<{ pos: THREE.Vector3; col: THREE.Color }> = []
    const crowdRnd = mulberry32(606)
    const crowdColors = [
      new THREE.Color(0xf43f5e),
      new THREE.Color(0xf59e0b),
      new THREE.Color(0x38bdf8),
      new THREE.Color(0xfef08a),
      new THREE.Color(0xfb7185),
      new THREE.Color(0xffffff),
      new THREE.Color(0xa78bfa),
    ]

    const tierGeo = new THREE.BoxGeometry(standLen, 0.75, 1.35)
    const awningRoofGeo = new THREE.BoxGeometry(standLen + 0.8, 0.24, 5.2)
    const standPostGeo = new THREE.CylinderGeometry(0.09, 0.1, 4.6, 6)
    const hedgeBoxGeo = new THREE.BoxGeometry(8.5, 1.45, 1.4)

    for (const sx of standXs) {
      const bz = getBoulevardZ(sx) - roadWidth * 0.5 - 6.2
      const ang = getBoulevardAngle(sx)
      const g = new THREE.Group()
      g.position.set(sx, 0.2, bz)
      g.rotation.y = ang

      // 3 stepped bleacher tiers
      for (let t = 0; t < 3; t++) {
        const tier = new THREE.Mesh(tierGeo, matBleacher)
        tier.position.set(0, 0.45 + t * 0.78, 1.45 - t * 1.25)
        g.add(tier)

        // Record cheerful spectator crowd positions on this tier
        for (let cx = -standLen * 0.44; cx <= standLen * 0.44; cx += 1.45) {
          if (crowdRnd() < 0.15) continue
          const localP = new THREE.Vector3(
            cx + (crowdRnd() - 0.5) * 0.35,
            1.15 + t * 0.78,
            1.45 - t * 1.25,
          )
          localP.applyAxisAngle(new THREE.Vector3(0, 1, 0), ang)
          localP.add(g.position)
          crowdPositions.push({
            pos: localP,
            col: crowdColors[Math.floor(crowdRnd() * crowdColors.length)],
          })
        }
      }

      // Striped red-and-cream festive awning roof on 4 slender posts
      const awning = new THREE.Mesh(awningRoofGeo, matAwning)
      awning.position.set(0, 4.75, 0.1)
      awning.rotation.x = 0.14
      g.add(awning)

      for (const px of [-standLen * 0.46, standLen * 0.46]) {
        for (const pz of [-2.0, 2.0]) {
          const post = new THREE.Mesh(standPostGeo, matPostDark)
          post.position.set(px, 2.35, pz)
          g.add(post)
        }
      }

      // Rose hedgerow flanking between grandstands
      const hedge = new THREE.Mesh(hedgeBoxGeo, matHedge)
      hedge.position.set(standLen * 0.5 + 4.8, 0.72, 1.8)
      g.add(hedge)

      scene.add(g)
    }

    // 1 InstancedMesh for ALL grandstand spectators (1 draw call!)
    const crowdGeo = new THREE.CapsuleGeometry(0.32, 0.42, 4, 6)
    const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 })
    const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdPositions.length)
    const tmpDummy = new THREE.Object3D()
    crowdPositions.forEach((cp, i) => {
      tmpDummy.position.copy(cp.pos)
      tmpDummy.rotation.set(0, 0, 0)
      tmpDummy.scale.setScalar(0.9 + (i % 3) * 0.08)
      tmpDummy.updateMatrix()
      crowdInst.setMatrixAt(i, tmpDummy.matrix)
      crowdInst.setColorAt(i, cp.col)
    })
    crowdInst.instanceMatrix.needsUpdate = true
    if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true
    scene.add(crowdInst)

    // -----------------------------------------------------------------------
    // 5. Lush Pasadena Midground Trees, Cypresses & Rose Hedgerows (Instanced!)
    // -----------------------------------------------------------------------
    const treeRnd = mulberry32(9321)

    // Broad Mediterranean oaks & sycamores filling the valley behind grandstands (1 draw call!)
    const OAK_PUFFS = isAndroid ? 95 : 145
    const oakGeo = new THREE.SphereGeometry(2.6, 10, 8)
    const oakMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 })
    const oakInst = new THREE.InstancedMesh(oakGeo, oakMat, OAK_PUFFS)
    const oakGreens = [
      new THREE.Color(0x2f6b3e),
      new THREE.Color(0x3f7d44),
      new THREE.Color(0x528a49),
      new THREE.Color(0x285936),
      new THREE.Color(0x638f48),
    ]
    for (let i = 0; i < OAK_PUFFS; i++) {
      const tx = (treeRnd() - 0.5) * 230
      const tz = -4 - treeRnd() * 44
      const scX = 0.85 + treeRnd() * 1.45
      const scY = 0.65 + treeRnd() * 0.95
      const ty = 1.6 * scY + treeRnd() * 2.2
      tmpDummy.position.set(tx, ty, tz)
      tmpDummy.rotation.set(0, treeRnd() * Math.PI, 0)
      tmpDummy.scale.set(scX, scY, scX * 0.9)
      tmpDummy.updateMatrix()
      oakInst.setMatrixAt(i, tmpDummy.matrix)
      oakInst.setColorAt(i, oakGreens[Math.floor(treeRnd() * oakGreens.length)])
    }
    oakInst.instanceMatrix.needsUpdate = true
    if (oakInst.instanceColor) oakInst.instanceColor.needsUpdate = true
    scene.add(oakInst)

    // Tall slender California Italian Cypresses accenting the Pasadena hills (1 draw call!)
    const CYPRESS_COUNT = isAndroid ? 36 : 54
    const cypressGeo = new THREE.ConeGeometry(1.15, 9.2, 8)
    const cypressMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 })
    const cypressInst = new THREE.InstancedMesh(cypressGeo, cypressMat, CYPRESS_COUNT)
    const cypressCols = [new THREE.Color(0x1f4f32), new THREE.Color(0x275d3b), new THREE.Color(0x2e6b40)]
    for (let i = 0; i < CYPRESS_COUNT; i++) {
      const tx = (treeRnd() - 0.5) * 220
      const tz = -12 - treeRnd() * 42
      const sc = 0.72 + treeRnd() * 0.65
      tmpDummy.position.set(tx, 4.3 * sc, tz)
      tmpDummy.rotation.set(0, treeRnd() * Math.PI, 0)
      tmpDummy.scale.set(sc, sc * (0.95 + treeRnd() * 0.35), sc)
      tmpDummy.updateMatrix()
      cypressInst.setMatrixAt(i, tmpDummy.matrix)
      cypressInst.setColorAt(i, cypressCols[Math.floor(treeRnd() * cypressCols.length)])
    }
    cypressInst.instanceMatrix.needsUpdate = true
    if (cypressInst.instanceColor) cypressInst.instanceColor.needsUpdate = true
    scene.add(cypressInst)

    // Blooming rose bush accents along the midground garden line (1 draw call!)
    const BUSH_BLOOMS = isAndroid ? 70 : 110
    const bushBloomGeo = new THREE.SphereGeometry(0.45, 8, 6)
    const bushBloomMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 })
    const bushBloomInst = new THREE.InstancedMesh(bushBloomGeo, bushBloomMat, BUSH_BLOOMS)
    const bushCols = [
      new THREE.Color(0xf43f5e),
      new THREE.Color(0xfb7185),
      new THREE.Color(0xfbbf24),
      new THREE.Color(0xfda4af),
    ]
    for (let i = 0; i < BUSH_BLOOMS; i++) {
      const bx = (treeRnd() - 0.5) * 145
      const bz = getBoulevardZ(bx) - roadWidth * 0.5 - 3.6 - treeRnd() * 2.4
      tmpDummy.position.set(bx, 0.9 + treeRnd() * 1.0, bz)
      tmpDummy.rotation.set(0, 0, 0)
      tmpDummy.scale.setScalar(0.65 + treeRnd() * 0.65)
      tmpDummy.updateMatrix()
      bushBloomInst.setMatrixAt(i, tmpDummy.matrix)
      bushBloomInst.setColorAt(i, bushCols[Math.floor(treeRnd() * bushCols.length)])
    }
    bushBloomInst.instanceMatrix.needsUpdate = true
    if (bushBloomInst.instanceColor) bushBloomInst.instanceColor.needsUpdate = true
    scene.add(bushBloomInst)

    // -----------------------------------------------------------------------
    // 6. Swaying California Palms Framing LEFT & RIGHT Wings (Instanced: 2 draw calls!)
    // -----------------------------------------------------------------------
    const palmBarkTex = trackTex(makePalmBarkTexture())
    const matPalmTrunk = new THREE.MeshStandardMaterial({ map: palmBarkTex, roughness: 0.9 })
    const matPalmFrond = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.64,
      side: THREE.DoubleSide,
    })

    const makeFrondGeo = () => {
      const geo = new THREE.PlaneGeometry(1.45, 5.6, 2, 7)
      geo.translate(0, 2.8, 0)
      const p = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i)
        const vy = p.getY(i)
        const f = vy / 5.6
        const widthScale = Math.sin(f * Math.PI) * (1 - f * 0.22)
        const droopZ = f * f * 2.65
        p.setXYZ(i, vx * widthScale, vy * (1 - f * 0.22), droopZ + Math.abs(vx) * 0.18)
      }
      geo.computeVertexNormals()
      return geo
    }
    const frondGeo = makeFrondGeo()
    const trunkSegGeo = new THREE.CylinderGeometry(0.28, 0.44, 1, 8)

    // Naturally clustered LEFT & RIGHT wing palms (center stays wide open & airy for Polaroids!)
    const palmSpecs: Array<{ x: number; zOff: number; h: number; lean: number; seed: number }> = [
      // Left wing cluster
      { x: -72, zOff: -4.2, h: 17.5, lean: 0.12, seed: 501 },
      { x: -56, zOff: -4.5, h: 19.5, lean: 0.08, seed: 502 },
      { x: -42, zOff: -4.0, h: 16.2, lean: -0.09, seed: 503 },
      { x: -30, zOff: -4.8, h: 18.2, lean: 0.11, seed: 504 },
      { x: -52, zOff: 12.2, h: 17.0, lean: 0.15, seed: 505 }, // Foreground left flank
      { x: -36, zOff: 12.8, h: 15.6, lean: 0.12, seed: 506 },
      // Right wing cluster
      { x: 30, zOff: -4.6, h: 17.8, lean: -0.1, seed: 507 },
      { x: 43, zOff: -4.0, h: 19.8, lean: 0.08, seed: 508 },
      { x: 58, zOff: -4.4, h: 16.5, lean: -0.12, seed: 509 },
      { x: 74, zOff: -4.2, h: 18.4, lean: -0.09, seed: 510 },
      { x: 38, zOff: 12.6, h: 16.2, lean: -0.13, seed: 511 }, // Foreground right flank
      { x: 54, zOff: 12.2, h: 17.6, lean: -0.15, seed: 512 },
    ]

    const TRUNK_SEGS = 6
    const FRONDS_PER_PALM = isAndroid ? 10 : 12
    const trunkInst = new THREE.InstancedMesh(trunkSegGeo, matPalmTrunk, palmSpecs.length * TRUNK_SEGS)
    const frondInst = new THREE.InstancedMesh(frondGeo, matPalmFrond, palmSpecs.length * FRONDS_PER_PALM)

    interface PalmCrownRef {
      pos: THREE.Vector3
      phase: number
      amp: number
      fronds: Array<{ idx: number; yaw: number; pitch: number; scale: number }>
    }
    const palmCrowns: PalmCrownRef[] = []
    const frondGreens = [new THREE.Color(0x2a763b), new THREE.Color(0x3f8f46), new THREE.Color(0x529e4c)]

    let tIdx = 0
    let fIdx = 0
    for (const ps of palmSpecs) {
      const rnd = mulberry32(ps.seed)
      const bz = getBoulevardZ(ps.x) - roadWidth * 0.5 + ps.zOff
      const segH = ps.h / TRUNK_SEGS
      let curX = 0
      let curY = 0
      for (let s = 0; s < TRUNK_SEGS; s++) {
        const f = s / TRUNK_SEGS
        const taper = 1 - f * 0.34
        const tilt = ps.lean * (0.35 + f * 0.85)
        tmpDummy.position.set(ps.x + curX + Math.sin(tilt) * segH * 0.5, curY + segH * 0.5, bz)
        tmpDummy.rotation.set(0, 0, -tilt)
        tmpDummy.scale.set(taper, segH * 1.06, taper)
        tmpDummy.updateMatrix()
        trunkInst.setMatrixAt(tIdx++, tmpDummy.matrix)
        curX += Math.sin(tilt) * segH
        curY += Math.cos(tilt) * segH
      }

      const crownPos = new THREE.Vector3(ps.x + curX, curY, bz)
      const fronds: PalmCrownRef['fronds'] = []
      for (let f = 0; f < FRONDS_PER_PALM; f++) {
        const yaw = (f / FRONDS_PER_PALM) * Math.PI * 2 + rnd() * 0.22
        const pitch = 0.6 + (f % 3) * 0.24
        const scale = 0.9 + rnd() * 0.28
        frondInst.setColorAt(fIdx, frondGreens[f % frondGreens.length])
        fronds.push({ idx: fIdx, yaw, pitch, scale })
        fIdx++
      }
      palmCrowns.push({
        pos: crownPos,
        phase: rnd() * Math.PI * 2,
        amp: 0.04 + rnd() * 0.025,
        fronds,
      })
    }
    trunkInst.instanceMatrix.needsUpdate = true
    if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true
    scene.add(trunkInst, frondInst)

    // Vintage Pasadena Twin-Globe Streetlamps (Instanced posts + globes + glow halos!)
    const matLampGlobe = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xffb347,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    })
    const lampHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const lampXs = [-58, -38, -19, 0, 19, 38, 58]
    const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.2, 6.8, 8), matPostDark, lampXs.length)
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), matPostDark, lampXs.length)
    const globeInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 12, 10), matLampGlobe, lampXs.length * 2)
    const lampHaloSprites: THREE.Sprite[] = []

    lampXs.forEach((lx, idx) => {
      const bz = getBoulevardZ(lx) - roadWidth * 0.5 - 1.3
      const ang = getBoulevardAngle(lx)
      tmpDummy.position.set(lx, 3.6, bz)
      tmpDummy.rotation.set(0, ang, 0)
      tmpDummy.scale.setScalar(1)
      tmpDummy.updateMatrix()
      postInst.setMatrixAt(idx, tmpDummy.matrix)

      tmpDummy.position.set(lx, 6.95, bz)
      tmpDummy.updateMatrix()
      armInst.setMatrixAt(idx, tmpDummy.matrix)

      const cosA = Math.cos(ang)
      const sinA = Math.sin(ang)
      ;[-0.68, 0.68].forEach((gx, gi) => {
        const wx = lx + gx * cosA
        const wz = bz - gx * sinA
        tmpDummy.position.set(wx, 7.32, wz)
        tmpDummy.rotation.set(0, 0, 0)
        tmpDummy.updateMatrix()
        globeInst.setMatrixAt(idx * 2 + gi, tmpDummy.matrix)

        const halo = new THREE.Sprite(lampHaloMat)
        halo.position.set(wx, 7.32, wz)
        halo.scale.set(4.4, 4.4, 1)
        scene.add(halo)
        lampHaloSprites.push(halo)
      })
    })
    postInst.instanceMatrix.needsUpdate = true
    armInst.instanceMatrix.needsUpdate = true
    globeInst.instanceMatrix.needsUpdate = true
    scene.add(postInst, armInst, globeInst)

    // -----------------------------------------------------------------------
    // 7. Hero 3D Floral Rose Parade Floats (Pixar Sculpted Blossoms & Details!)
    // -----------------------------------------------------------------------
    const fairyGlowMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const matGold = new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      emissive: 0x7c4a03,
      emissiveIntensity: 0.12,
      roughness: 0.28,
      metalness: 0.72,
    })
    const matRoseRed = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0x6b0b22,
      emissiveIntensity: 0.12,
      roughness: 0.5,
    })
    const matRosePink = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0x7a1c30,
      emissiveIntensity: 0.12,
      roughness: 0.5,
    })
    const matPoppyOrange = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.14,
      roughness: 0.44,
    })
    const matCreamPetal = new THREE.MeshStandardMaterial({
      color: 0xfff8eb,
      emissive: 0x664e2c,
      emissiveIntensity: 0.12,
      roughness: 0.48,
    })
    const matLeafGreen = new THREE.MeshStandardMaterial({
      color: 0x1e7a42,
      roughness: 0.65,
    })
    const matWheelWell = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.9,
    })
    const matTurquoise = new THREE.MeshStandardMaterial({
      color: 0x22b8cf,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.14,
      roughness: 0.35,
      metalness: 0.15,
    })

    const floatGlowMaterials: THREE.MeshStandardMaterial[] = [
      matGold,
      matRoseRed,
      matRosePink,
      matPoppyOrange,
      matCreamPetal,
      matTurquoise,
    ]

    const spinningAccents: Array<{ mesh: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }> = []
    const flutteringButterflies: Array<{
      group: THREE.Group
      leftWing: THREE.Mesh
      rightWing: THREE.Mesh
      basePos: THREE.Vector3
      phase: number
    }> = []

    const wheelRimGeo = new THREE.TorusGeometry(0.54, 0.13, 8, 16)
    const wheelHubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.28, 10)
    wheelHubGeo.rotateX(Math.PI / 2)
    const wheelWellGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.34, 12, 1, false, 0, Math.PI)
    wheelWellGeo.rotateZ(Math.PI / 2)
    wheelWellGeo.rotateY(Math.PI / 2)
    const blossomPuffGeo = new THREE.SphereGeometry(0.32, 10, 8)
    const wingGeo = new THREE.CircleGeometry(0.36, 7)

    // Helper: create a lush Pixar clustered floral arrangement (leaves + layered smooth petals + golden center)
    // using a single InstancedMesh per float so draw calls stay tiny!
    interface BlossomDef {
      x: number
      y: number
      z: number
      scale: number
      col: THREE.Color
    }
    const buildFloatBlossomMesh = (defs: BlossomDef[]) => {
      // Each blossom = 1 emerald leaf base + 3 clustered outer petals + 1 bright center = 5 spheres
      const inst = new THREE.InstancedMesh(
        blossomPuffGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48 }),
        defs.length * 5,
      )
      const leafCol = new THREE.Color(0x1f7a3f)
      const centerCol = new THREE.Color(0xfef08a)
      let idx = 0
      for (const d of defs) {
        // Leaf calyx
        tmpDummy.position.set(d.x, d.y - 0.12 * d.scale, d.z)
        tmpDummy.rotation.set(0, 0, 0)
        tmpDummy.scale.set(1.25 * d.scale, 0.55 * d.scale, 1.25 * d.scale)
        tmpDummy.updateMatrix()
        inst.setMatrixAt(idx, tmpDummy.matrix)
        inst.setColorAt(idx++, leafCol)

        // 3 lush overlapping petal lobes
        for (let p = 0; p < 3; p++) {
          const ang = (p / 3) * Math.PI * 2 + d.x
          tmpDummy.position.set(
            d.x + Math.cos(ang) * 0.16 * d.scale,
            d.y + 0.08 * d.scale,
            d.z + Math.sin(ang) * 0.16 * d.scale,
          )
          tmpDummy.scale.set(0.88 * d.scale, 0.72 * d.scale, 0.88 * d.scale)
          tmpDummy.updateMatrix()
          inst.setMatrixAt(idx, tmpDummy.matrix)
          inst.setColorAt(idx++, d.col)
        }

        // Warm golden/cream blossom heart
        tmpDummy.position.set(d.x, d.y + 0.22 * d.scale, d.z)
        tmpDummy.scale.setScalar(0.45 * d.scale)
        tmpDummy.updateMatrix()
        inst.setMatrixAt(idx, tmpDummy.matrix)
        inst.setColorAt(idx++, centerCol)
      }
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      return inst
    }

    const addRecessedFloralWheels = (parent: THREE.Group, len: number, width: number) => {
      const xs = [-len * 0.34, 0, len * 0.34]
      for (const wx of xs) {
        for (const side of [-1, 1]) {
          // Dark recessed wheel well tucked under the floral skirt
          const well = new THREE.Mesh(wheelWellGeo, matWheelWell)
          well.position.set(wx, 0.62, side * (width * 0.45))
          parent.add(well)

          const wg = new THREE.Group()
          wg.position.set(wx, 0.56, side * (width * 0.42))
          const rim = new THREE.Mesh(wheelRimGeo, matGold)
          const hub = new THREE.Mesh(wheelHubGeo, matRoseRed)
          const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.09, 0.09), matCreamPetal)
          const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.92, 0.09), matCreamPetal)
          wg.add(rim, hub, spoke1, spoke2)
          parent.add(wg)
          spinningAccents.push({ mesh: wg, axis: 'z', speed: -2.4 })
        }
      }
    }

    const addFairyLightRow = (
      parent: THREE.Group,
      count: number,
      x0: number,
      x1: number,
      y: number,
      z: number,
      arcH = 0,
    ) => {
      for (let i = 0; i < count; i++) {
        const f = count === 1 ? 0.5 : i / (count - 1)
        const lx = THREE.MathUtils.lerp(x0, x1, f)
        const ly = y + Math.sin(f * Math.PI) * arcH
        const sp = new THREE.Sprite(fairyGlowMat)
        sp.position.set(lx, ly, z)
        sp.scale.set(1.5, 1.5, 1)
        parent.add(sp)
      }
    }

    const cRoseRed = new THREE.Color(0xe11d48)
    const cRosePink = new THREE.Color(0xfb7185)
    const cPoppy = new THREE.Color(0xf97316)
    const cGoldFlower = new THREE.Color(0xfbbf24)
    const cCream = new THREE.Color(0xfff7ed)

    // ---- FLOAT 1: Storybook Golden Rose Castle & Graceful California Poppy Arch ----
    const buildRoseCastleFloat = () => {
      const g = new THREE.Group()
      const len = 13.8
      const w = 4.6

      const skirtTex = trackTex(
        makeFloralBlanketTexture(
          ['#e11d48', '#f43f5e', '#fb7185', '#f59e0b', '#fbbf24', '#fff1f2'],
          '#9f1239',
          '#fbbf24',
          101,
        ),
      )
      const matSkirt = new THREE.MeshStandardMaterial({
        map: skirtTex,
        emissive: 0x380c16,
        emissiveIntensity: 0.14,
        roughness: 0.62,
      })
      floatGlowMaterials.push(matSkirt)

      const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 2.25, w), matSkirt)
      deck.position.y = 1.72
      g.add(deck)

      const terrace = new THREE.Mesh(new THREE.BoxGeometry(len - 0.7, 0.42, w - 0.5), matLeafGreen)
      terrace.position.y = 3.0
      g.add(terrace)

      addRecessedFloralWheels(g, len, w)

      // Storybook Castle Towers with warm arched windows & rose garlands
      const towerMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeCastleTowerTexture(202)),
        emissive: 0x4a2016,
        emissiveIntensity: 0.14,
        roughness: 0.54,
      })
      floatGlowMaterials.push(towerMat)

      const buildTower = (tx: number, tz: number, r: number, h: number) => {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h, 16), towerMat)
        cyl.position.set(tx, 3.15 + h * 0.5, tz)
        const collar = new THREE.Mesh(new THREE.TorusGeometry(r * 0.96, 0.14, 8, 16), matGold)
        collar.rotation.x = Math.PI / 2
        collar.position.set(tx, 3.15 + h, tz)
        const spire = new THREE.Mesh(new THREE.ConeGeometry(r * 1.15, h * 0.58, 16), matGold)
        spire.position.set(tx, 3.15 + h + h * 0.29, tz)
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), matRoseRed)
        finial.position.set(tx, 3.15 + h + h * 0.6, tz)
        g.add(cyl, collar, spire, finial)
      }

      buildTower(-2.4, 0, 1.48, 4.7)
      buildTower(-4.8, 0.9, 0.92, 3.3)
      buildTower(-4.8, -0.9, 0.92, 3.3)
      buildTower(0.4, -0.75, 0.96, 3.5)

      // Graceful Sweeping California Poppy Arch (facing the camera along X, framing the castle courtyard!)
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.1, 3.1, 1.35),
        new THREE.Vector3(2.2, 6.2, 0.75),
        new THREE.Vector3(4.1, 6.9, 0.25),
        new THREE.Vector3(5.6, 5.5, 0.75),
        new THREE.Vector3(6.1, 3.1, 1.35),
      ])
      const archStem = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 22, 0.28, 10, false), matLeafGreen)
      g.add(archStem)

      // Clustered sculpted poppies & roses garlanding the sweeping arch & castle terrace!
      const blossoms: BlossomDef[] = []
      for (let i = 0; i <= 12; i++) {
        const pt = archCurve.getPoint(i / 12)
        blossoms.push({
          x: pt.x,
          y: pt.y + 0.1,
          z: pt.z + 0.18,
          scale: 1.05 + (i % 2) * 0.25,
          col: i % 3 === 0 ? cPoppy : i % 3 === 1 ? cRoseRed : cGoldFlower,
        })
      }
      for (let rx = -5.8; rx <= 5.8; rx += 1.45) {
        blossoms.push({
          x: rx,
          y: 3.18,
          z: w * 0.44,
          scale: 1.15,
          col: Math.abs(Math.round(rx)) % 2 === 0 ? cRoseRed : cRosePink,
        })
      }
      g.add(buildFloatBlossomMesh(blossoms))

      addFairyLightRow(g, 9, -6.0, 6.0, 2.85, w * 0.52, 0.45)
      addFairyLightRow(g, 5, 1.4, 5.8, 5.6, 1.1, 1.3)

      return g
    }

    // ---- FLOAT 2: Dazzling "2027" Floral Crest & Golden Sunburst Float ----
    const build2027SunburstFloat = () => {
      const g = new THREE.Group()
      const len = 14.2
      const w = 4.8

      const skirtTex = trackTex(
        makeFloralBlanketTexture(
          ['#fde047', '#f59e0b', '#fffbeb', '#e11d48', '#fb7185', '#fef08a'],
          '#7f1d1d',
          '#fde047',
          2027,
        ),
      )
      const matSkirt = new THREE.MeshStandardMaterial({
        map: skirtTex,
        emissive: 0x3d1908,
        emissiveIntensity: 0.14,
        roughness: 0.58,
      })
      floatGlowMaterials.push(matSkirt)

      const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 2.3, w), matSkirt)
      deck.position.y = 1.72
      g.add(deck)

      const terrace = new THREE.Mesh(new THREE.BoxGeometry(len - 0.6, 0.42, w - 0.4), matLeafGreen)
      terrace.position.y = 3.02
      g.add(terrace)

      addRecessedFloralWheels(g, len, w)

      // Refined Sculpted Golden Sunburst behind the 2027 crest
      const sunburstGroup = new THREE.Group()
      sunburstGroup.position.set(0.2, 6.45, -0.5)
      const sunCore = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.36, 24), matGold)
      sunCore.rotation.x = Math.PI / 2
      sunburstGroup.add(sunCore)

      const rayCount = 16
      const rayGeo = new THREE.ConeGeometry(0.26, 2.75, 5)
      for (let r = 0; r < rayCount; r++) {
        const ang = (r / rayCount) * Math.PI * 2
        const ray = new THREE.Mesh(rayGeo, r % 2 === 0 ? matGold : matCreamPetal)
        const dist = 2.8 + (r % 2) * 0.38
        ray.position.set(Math.cos(ang) * dist, Math.sin(ang) * dist, 0)
        ray.rotation.z = ang - Math.PI / 2
        sunburstGroup.add(ray)
      }
      g.add(sunburstGroup)
      spinningAccents.push({ mesh: sunburstGroup, axis: 'z', speed: 0.25 })

      // Crisp 3D Canvas-Textured "2027" Floral Crest Plaque
      const crestTex = trackTex(make2027CrestTexture())
      const crestMat = new THREE.MeshStandardMaterial({
        map: crestTex,
        emissiveMap: crestTex,
        emissive: 0xffe4b5,
        emissiveIntensity: 0.22,
        roughness: 0.4,
        metalness: 0.15,
      })
      floatGlowMaterials.push(crestMat)

      const crestFrame = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.9, 0.55), matGold)
      crestFrame.position.set(0.2, 5.3, 0.55)
      g.add(crestFrame)

      const crestFace = new THREE.Mesh(new THREE.PlaneGeometry(7.45, 3.6), crestMat)
      crestFace.position.set(0.2, 5.3, 0.85)
      g.add(crestFace)

      // Sweeping golden ribbon arcs flanking the 2027 crest
      for (const side of [-1, 1]) {
        const ribbon = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.18, 8, 20, Math.PI * 0.85), matGold)
        ribbon.position.set(side * 4.5, 4.1, 0.2)
        ribbon.rotation.z = side < 0 ? 0.35 : -0.85
        g.add(ribbon)
      }

      // Lush clustered rose & marigold floral bed framing the 2027 plaque
      const blossoms: BlossomDef[] = []
      for (let rx = -6.0; rx <= 6.0; rx += 1.35) {
        blossoms.push({
          x: rx,
          y: 3.22,
          z: w * 0.42,
          scale: 1.2,
          col: Math.abs(Math.round(rx)) % 3 === 0 ? cGoldFlower : Math.abs(Math.round(rx)) % 3 === 1 ? cRoseRed : cCream,
        })
      }
      for (const side of [-1, 1]) {
        blossoms.push({ x: side * 4.6, y: 3.7, z: 0.9, scale: 1.35, col: cRoseRed })
        blossoms.push({ x: side * 5.3, y: 3.45, z: 0.65, scale: 1.15, col: cPoppy })
      }
      g.add(buildFloatBlossomMesh(blossoms))

      // Fluttering 3D butterflies above the 2027 crest
      const bfDefs: Array<[number, number, number, THREE.Material]> = [
        [-4.2, 8.3, 0.8, matGold],
        [4.5, 8.6, 0.9, matPoppyOrange],
        [0.4, 9.5, 1.0, matRosePink],
      ]
      bfDefs.forEach(([bx, by, bz, mat], idx) => {
        const bfg = new THREE.Group()
        bfg.position.set(bx, by, bz)
        const lw = new THREE.Mesh(wingGeo, mat)
        lw.position.x = -0.26
        const rw = new THREE.Mesh(wingGeo, mat)
        rw.position.x = 0.26
        bfg.add(lw, rw)
        g.add(bfg)
        flutteringButterflies.push({
          group: bfg,
          leftWing: lw,
          rightWing: rw,
          basePos: new THREE.Vector3(bx, by, bz),
          phase: idx * 2.1,
        })
      })

      addFairyLightRow(g, 10, -6.4, 6.4, 2.85, w * 0.52, 0.35)
      addFairyLightRow(g, 7, -3.5, 3.9, 7.3, 0.92, 0.55)

      return g
    }

    // ---- FLOAT 3: Pasadena Swan & Rose Garden Fountain Float ----
    const buildSwanGardenFloat = () => {
      const g = new THREE.Group()
      const len = 12.6
      const w = 4.5

      const skirtTex = trackTex(
        makeFloralBlanketTexture(
          ['#fff8eb', '#fda4af', '#f43f5e', '#38bdf8', '#fbbf24'],
          '#0e4d64',
          '#fbbf24',
          303,
        ),
      )
      const matSkirt = new THREE.MeshStandardMaterial({
        map: skirtTex,
        emissive: 0x0c2e3d,
        emissiveIntensity: 0.14,
        roughness: 0.58,
      })
      floatGlowMaterials.push(matSkirt)

      const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2, w), matSkirt)
      deck.position.y = 1.68
      g.add(deck)

      const waterTop = new THREE.Mesh(new THREE.BoxGeometry(len - 0.6, 0.35, w - 0.5), matTurquoise)
      waterTop.position.y = 2.94
      g.add(waterTop)

      addRecessedFloralWheels(g, len, w)

      // Stylized Pixar White-and-Gold Floral Swan
      const swanBody = new THREE.Mesh(new THREE.SphereGeometry(1.85, 16, 12), matCreamPetal)
      swanBody.scale.set(1.55, 0.92, 0.95)
      swanBody.position.set(1.6, 4.2, 0)
      g.add(swanBody)

      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(1.45, 12, 10), matCreamPetal)
        wing.scale.set(1.5, 0.95, 0.28)
        wing.position.set(0.8, 4.8, side * 1.25)
        wing.rotation.y = side * 0.22
        wing.rotation.x = -side * 0.28
        g.add(wing)
      }

      const neckCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(3.4, 4.25, 0),
        new THREE.Vector3(4.55, 5.45, 0),
        new THREE.Vector3(4.25, 7.15, 0),
        new THREE.Vector3(5.05, 7.5, 0),
      ])
      const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 16, 0.38, 10, false), matCreamPetal)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), matCreamPetal)
      head.position.set(5.1, 7.42, 0)
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.82, 8), matPoppyOrange)
      beak.rotation.z = -Math.PI / 2 - 0.2
      beak.position.set(5.78, 7.3, 0)
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 6), matGold)
      crown.position.set(5.05, 8.02, 0)
      g.add(neck, head, beak, crown)

      // Tiered Rose Fountain
      const fBase = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.65, 14), matGold)
      fBase.position.set(-3.4, 3.4, 0)
      const fTier1 = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.45, 1.45, 12), matRosePink)
      fTier1.position.set(-3.4, 4.4, 0)
      const fTier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.3, 1.15, 12), matRoseRed)
      fTier2.position.set(-3.4, 5.6, 0)
      g.add(fBase, fTier1, fTier2)

      const blossoms: BlossomDef[] = [
        { x: -3.4, y: 6.45, z: 0, scale: 1.45, col: cGoldFlower },
      ]
      for (let rx = -5.0; rx <= 5.0; rx += 1.4) {
        blossoms.push({
          x: rx,
          y: 3.15,
          z: w * 0.44,
          scale: 1.05,
          col: Math.abs(Math.round(rx)) % 2 === 0 ? cRosePink : cCream,
        })
      }
      g.add(buildFloatBlossomMesh(blossoms))

      addFairyLightRow(g, 8, -5.6, 5.6, 2.8, w * 0.52, 0.35)
      return g
    }

    interface ParadeFloat {
      mesh: THREE.Group
      x: number
      bobPhase: number
    }
    const floats: ParadeFloat[] = [
      { mesh: build2027SunburstFloat(), x: 9, bobPhase: 0 },
      { mesh: buildRoseCastleFloat(), x: -20, bobPhase: 2.1 },
      { mesh: buildSwanGardenFloat(), x: -48, bobPhase: 4.2 },
    ]
    for (const fl of floats) {
      scene.add(fl.mesh)
    }

    // -----------------------------------------------------------------------
    // 8. Delicate Drifting 3D Rose Petals & Golden Confetti (InstancedMesh)
    // -----------------------------------------------------------------------
    const PETAL_COUNT = isAndroid ? (isNewYearsDay ? 140 : 110) : isNewYearsDay ? 220 : 180
    const petalGeo = new THREE.PlaneGeometry(0.32, 0.24, 2, 1)
    const pp = petalGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pp.count; i++) {
      const vx = pp.getX(i)
      pp.setZ(i, vx * vx * 0.55)
    }
    petalGeo.computeVertexNormals()
    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.2,
      side: THREE.DoubleSide,
    })
    const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_COUNT)
    const petalRnd = mulberry32(7727)
    const petalPalette = [
      new THREE.Color(0xf43f5e),
      new THREE.Color(0xfb7185),
      new THREE.Color(0xfda4af),
      new THREE.Color(0xfbbf24),
      new THREE.Color(0xfde047),
      new THREE.Color(0xfff1f2),
    ]
    const petalData = Array.from({ length: PETAL_COUNT }, (_, i) => {
      petalInst.setColorAt(i, petalPalette[Math.floor(petalRnd() * petalPalette.length)])
      return {
        x: (petalRnd() - 0.5) * 115,
        y: 2 + petalRnd() * 38,
        z: -6 + petalRnd() * 44,
        vx: 1.6 + petalRnd() * 2.2,
        vy: 0.4 + petalRnd() * 1.0,
        rx: petalRnd() * Math.PI * 2,
        ry: petalRnd() * Math.PI * 2,
        rz: petalRnd() * Math.PI * 2,
        vrx: (petalRnd() - 0.5) * 2.8,
        vry: (petalRnd() - 0.5) * 2.8,
        swirlPhase: petalRnd() * Math.PI * 2,
        scale: 0.65 + petalRnd() * 0.65,
      }
    })
    if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true
    scene.add(petalInst)

    // -----------------------------------------------------------------------
    // 9. Celebratory 3D Fireworks over San Gabriel Mountains (Dusk & Night)
    // -----------------------------------------------------------------------
    const FW_BURSTS = isAndroid ? 3 : 5
    const FW_SPARKS = isAndroid ? 52 : 84
    const FW_COLORS = [0xfde047, 0xfb7185, 0x38bdf8, 0xf97316, 0xe879f9, 0xfffbeb]
    interface FireworkBurst {
      points: THREE.Points
      geo: THREE.BufferGeometry
      mat: THREE.PointsMaterial
      flash: THREE.Sprite
      dirs: Float32Array
      origin: THREE.Vector3
      age: number
      life: number
      cooldown: number
      active: boolean
    }
    const fwRnd = mulberry32(202799)
    const fireworks: FireworkBurst[] = Array.from({ length: FW_BURSTS }, (_, idx) => {
      const geo = new THREE.BufferGeometry()
      const positions = new Float32Array(FW_SPARKS * 3)
      const dirs = new Float32Array(FW_SPARKS * 3)
      for (let s = 0; s < FW_SPARKS; s++) {
        const u = fwRnd() * 2 - 1
        const theta = fwRnd() * Math.PI * 2
        const r = Math.sqrt(1 - u * u)
        const spd = 9 + fwRnd() * 12
        dirs[s * 3] = r * Math.cos(theta) * spd
        dirs[s * 3 + 1] = u * spd
        dirs[s * 3 + 2] = r * Math.sin(theta) * spd
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const mat = new THREE.PointsMaterial({
        size: 2.35,
        map: sparkleTex,
        color: FW_COLORS[idx % FW_COLORS.length],
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
      const points = new THREE.Points(geo, mat)
      points.visible = false
      scene.add(points)

      const flash = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: FW_COLORS[idx % FW_COLORS.length],
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      )
      flash.visible = false
      scene.add(flash)

      return {
        points,
        geo,
        mat,
        flash,
        dirs,
        origin: new THREE.Vector3(),
        age: 0,
        life: 2.3,
        cooldown: 0.35 + idx * 0.85,
        active: false,
      }
    })

    let fireworksEnabled = false

    // -----------------------------------------------------------------------
    // 10. Theme Application (Day / Dusk / Night)
    // -----------------------------------------------------------------------
    const applyTheme = (p: SkyPhase) => {
      const key: ThemeKey = p === 'night' ? 'night' : p === 'dusk' || p === 'dawn' ? 'dusk' : 'day'
      const th = THEMES[key]
      skyUniforms.uTopColor.value.setHex(th.top)
      skyUniforms.uMidColor.value.setHex(th.mid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uSunColor.value.setHex(th.sunGlow)
      skyUniforms.uSunStrength.value = th.sunStrength
      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      starMat.opacity = th.stars
      moonDiscMat.opacity = th.moonOp
      moonDisc.visible = th.moonOp > 0.01
      moonHaloMat.opacity = th.moonOp * 0.85
      moonHalo.visible = th.moonOp > 0.01
      sunMat.opacity = th.sunOp
      sunSprite.visible = th.sunOp > 0.01
      cloudMat.color.setHex(th.cloudTint)
      cloudMat.opacity = th.cloudOp
      hazeMat.color.setHex(th.hazeTint)
      hazeMat.opacity = th.hazeOp

      keyLight.color.setHex(th.keyColor)
      keyLight.intensity = th.keyIntensity
      rimLight.color.setHex(th.rimColor)
      rimLight.intensity = th.rimIntensity
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiIntensity

      lampHaloMat.opacity = th.lampGlow
      matLampGlobe.emissiveIntensity = 0.25 + th.lampGlow * 1.55
      for (const pl of avenueLights) pl.intensity = th.lampLight

      fairyGlowMat.opacity = th.fairyGlow
      for (const m of floatGlowMaterials) m.emissiveIntensity = th.floatEmissive

      fireworksEnabled = th.fireworks
      if (!fireworksEnabled) {
        for (const fw of fireworks) {
          fw.active = false
          fw.points.visible = false
          fw.flash.visible = false
        }
      }
      renderer.toneMappingExposure = th.exposure
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

    // -----------------------------------------------------------------------
    // 11. ResizeObserver (Cached Dimensions, ZERO Layout Reads in rAF)
    // -----------------------------------------------------------------------
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth || 1920
      const h = Math.max(1, container.clientHeight || window.innerHeight || 1080)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null
    ro?.observe(container)
    window.addEventListener('resize', handleResize)

    // -----------------------------------------------------------------------
    // 12. Cinematic Pixar Animation Loop (~14s gentle drift -> onSceneComplete)
    // -----------------------------------------------------------------------
    const SCENE_DURATION = 14.0
    const FLOAT_SPEED = 2.8
    const FLOAT_MIN_X = -68
    const FLOAT_MAX_X = 68

    let elapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false
    const dummy = new THREE.Object3D()
    const frondQuat = new THREE.Quaternion()
    const crownQuat = new THREE.Quaternion()
    const localEuler = new THREE.Euler()
    const crownEuler = new THREE.Euler()

    const tick = (now: number) => {
      if (destroyed || pausedRef.current) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
      lastNow = now
      elapsed += dt

      if (!hasCompleted && elapsed >= SCENE_DURATION) {
        hasCompleted = true
        onCompleteRef.current?.()
      }

      // Gentle cinematic Pixar camera sweep across Colorado Blvd & San Gabriel peaks
      const camU = Math.min(1, elapsed / SCENE_DURATION)
      const easeU = camU * camU * (3 - 2 * camU)
      const camX = THREE.MathUtils.lerp(-14, 14, easeU)
      const camY = 15.0 + Math.sin(elapsed * 0.35) * 0.6 - easeU * 0.75
      const camZ = THREE.MathUtils.lerp(57.5, 52.5, easeU)
      camera.position.set(camX, camY, camZ)
      camera.lookAt(camX * 0.25 + 2.0, 10.0, -16)

      // Glide parade floats smoothly left-to-right along curved Colorado Boulevard
      for (const fl of floats) {
        fl.x += FLOAT_SPEED * dt
        if (fl.x > FLOAT_MAX_X) {
          fl.x = FLOAT_MIN_X + (fl.x - FLOAT_MAX_X)
        }
        const bz = getBoulevardZ(fl.x)
        fl.mesh.position.set(fl.x, Math.sin(elapsed * 2.2 + fl.bobPhase) * 0.08, bz)
        fl.mesh.rotation.y = getBoulevardAngle(fl.x)
      }

      // Spin floral wheels & golden sunburst
      for (const sa of spinningAccents) {
        sa.mesh.rotation[sa.axis] += sa.speed * dt
      }

      // Fluttering 3D butterflies above the 2027 float
      for (const bf of flutteringButterflies) {
        const flap = Math.sin(elapsed * 12 + bf.phase) * 0.65
        bf.leftWing.rotation.y = flap
        bf.rightWing.rotation.y = -flap
        bf.group.position.set(
          bf.basePos.x + Math.sin(elapsed * 1.4 + bf.phase) * 0.65,
          bf.basePos.y + Math.cos(elapsed * 2.1 + bf.phase) * 0.38,
          bf.basePos.z + Math.sin(elapsed * 1.1 + bf.phase) * 0.35,
        )
      }

      // Gentle Pasadena breeze swaying instanced palm crowns
      for (const pc of palmCrowns) {
        const swayZ = Math.sin(elapsed * 1.15 + pc.phase) * pc.amp
        const swayX = Math.cos(elapsed * 0.85 + pc.phase) * pc.amp * 0.55
        crownEuler.set(swayX, 0, swayZ)
        crownQuat.setFromEuler(crownEuler)
        for (const fr of pc.fronds) {
          localEuler.set(fr.pitch, fr.yaw, 0, 'YXZ')
          frondQuat.setFromEuler(localEuler)
          dummy.position.copy(pc.pos)
          dummy.quaternion.copy(crownQuat).multiply(frondQuat)
          dummy.scale.setScalar(fr.scale)
          dummy.updateMatrix()
          frondInst.setMatrixAt(fr.idx, dummy.matrix)
        }
      }
      frondInst.instanceMatrix.needsUpdate = true

      // Drift puffy clouds gently across the sky
      for (const cl of cloudEntries) {
        cl.group.position.x += cl.speed * dt
        if (cl.group.position.x > cl.wrapW * 0.5) {
          cl.group.position.x -= cl.wrapW
        }
      }

      // Drifting 3D rose petals & shimmering golden confetti
      for (let i = 0; i < PETAL_COUNT; i++) {
        const pd = petalData[i]
        pd.x += (pd.vx + Math.sin(elapsed * 1.2 + pd.swirlPhase) * 0.8) * dt
        pd.y += (pd.vy + Math.cos(elapsed * 1.5 + pd.swirlPhase) * 0.42) * dt
        pd.z += Math.sin(elapsed * 0.9 + pd.swirlPhase) * 0.5 * dt
        pd.rx += pd.vrx * dt
        pd.ry += pd.vry * dt
        if (pd.x > 58) pd.x = -58
        if (pd.y > 42) {
          pd.y = 1.8
          pd.x = -48 + (i % 96)
        }
        dummy.position.set(pd.x, pd.y, pd.z)
        dummy.rotation.set(pd.rx, pd.ry, pd.rz)
        dummy.scale.setScalar(pd.scale)
        dummy.updateMatrix()
        petalInst.setMatrixAt(i, dummy.matrix)
      }
      petalInst.instanceMatrix.needsUpdate = true

      // Celebratory 3D Fireworks during dusk & night
      if (fireworksEnabled) {
        for (const fw of fireworks) {
          if (!fw.active) {
            fw.cooldown -= dt
            if (fw.cooldown <= 0) {
              fw.active = true
              fw.age = 0
              fw.life = 2.0 + fwRnd() * 0.8
              fw.origin.set((fwRnd() - 0.5) * 140, 48 + fwRnd() * 24, -120 - fwRnd() * 30)
              const col = FW_COLORS[Math.floor(fwRnd() * FW_COLORS.length)]
              fw.mat.color.setHex(col)
              fw.flash.material.color.setHex(col)
              fw.flash.position.copy(fw.origin)
              fw.points.visible = true
              fw.flash.visible = true
            }
            continue
          }

          fw.age += dt
          if (fw.age >= fw.life) {
            fw.active = false
            fw.points.visible = false
            fw.flash.visible = false
            fw.cooldown = 0.8 + fwRnd() * 1.8
            continue
          }

          const f = fw.age / fw.life
          const drag = 1 - f * 0.42
          const posAttr = fw.geo.attributes.position as THREE.BufferAttribute
          for (let s = 0; s < FW_SPARKS; s++) {
            const dx = fw.dirs[s * 3]
            const dy = fw.dirs[s * 3 + 1]
            const dz = fw.dirs[s * 3 + 2]
            const t = fw.age * drag
            posAttr.setXYZ(
              s,
              fw.origin.x + dx * t,
              fw.origin.y + dy * t - 2.6 * fw.age * fw.age,
              fw.origin.z + dz * t,
            )
          }
          posAttr.needsUpdate = true
          fw.mat.opacity = Math.max(0, 1 - Math.pow(f, 1.5))

          const flashF = Math.max(0, 1 - fw.age * 3.8)
          fw.flash.material.opacity = flashF * 0.65
          const fs = 12 + (1 - flashF) * 20
          fw.flash.scale.set(fs, fs, 1)
        }
      }

      // Subtle twinkle on lamp halos
      const twinkle = 0.92 + Math.sin(elapsed * 3.4) * 0.08
      for (let i = 0; i < lampHaloSprites.length; i++) {
        const s = 4.4 * (i % 2 === 0 ? twinkle : 1.84 - twinkle)
        lampHaloSprites[i].scale.set(s, s, 1)
      }

      renderer.render(scene, camera)
      rafId = requestAnimationFrame(tick)
    }

    resumeRef.current = () => {
      if (!destroyed && !pausedRef.current && !rafId) {
        lastNow = performance.now()
        rafId = requestAnimationFrame(tick)
      }
    }
    if (!pausedRef.current) rafId = requestAnimationFrame(tick)

    // -----------------------------------------------------------------------
    // 13. Strict Unmount Disposal (Zero WebGL Memory Leaks)
    // -----------------------------------------------------------------------
    return () => {
      destroyed = true
      applyThemeRef.current = null
      resumeRef.current = null
      if (rafId) cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener('resize', handleResize)

      const disposedGeos = new Set<THREE.BufferGeometry>()
      const disposedMats = new Set<THREE.Material>()
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh
        if (m.geometry && !disposedGeos.has(m.geometry)) {
          disposedGeos.add(m.geometry)
          m.geometry.dispose()
        }
        const mat = m.material
        if (Array.isArray(mat)) {
          for (const item of mat) {
            if (item && !disposedMats.has(item)) {
              disposedMats.add(item)
              item.dispose()
            }
          }
        } else if (mat && !disposedMats.has(mat)) {
          disposedMats.add(mat)
          mat.dispose()
        }
      })
      for (const tex of texturesToDispose) tex.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={containerRef}
      data-rose-parade-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
