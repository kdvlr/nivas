import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { SkyPhase } from '../sky/skyEngine'

export interface LASceneProps {
  phase: SkyPhase
  paused: boolean
  isNewYearsDay?: boolean
  onSceneComplete?: () => void
}

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeRadialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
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

/**
 * Rich weathered warm timber plank texture for the Santa Monica Pier boardwalk.
 */
function makePierPlankTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(4102)

  ctx.fillStyle = '#3b2516'
  ctx.fillRect(0, 0, W, H)

  const plankCount = 16
  const ph = H / plankCount
  for (let i = 0; i < plankCount; i++) {
    const y = i * ph
    const shade = 0.78 + rnd() * 0.36
    const r = Math.min(255, Math.round(156 * shade))
    const g = Math.min(255, Math.round(112 * shade))
    const b = Math.min(255, Math.round(76 * shade))
    const grad = ctx.createLinearGradient(0, y, 0, y + ph)
    grad.addColorStop(0, `rgb(${Math.min(255, r + 14)},${Math.min(255, g + 10)},${Math.min(255, b + 8)})`)
    grad.addColorStop(0.5, `rgb(${r},${g},${b})`)
    grad.addColorStop(1, `rgb(${Math.max(0, r - 24)},${Math.max(0, g - 20)},${Math.max(0, b - 16)})`)
    ctx.fillStyle = grad
    ctx.fillRect(0, y + 1.5, W, ph - 3)

    // Subtle wood grain streaks
    ctx.strokeStyle = `rgba(54, 30, 14, ${0.14 + rnd() * 0.14})`
    ctx.lineWidth = 1.2
    for (let s = 0; s < 6; s++) {
      const gy = y + 4 + rnd() * (ph - 8)
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.bezierCurveTo(W * 0.33, gy + (rnd() - 0.5) * 4, W * 0.66, gy + (rnd() - 0.5) * 4, W, gy)
      ctx.stroke()
    }

    // Plank seam & nail heads
    const seamX = Math.floor(rnd() * W)
    ctx.fillStyle = 'rgba(32, 18, 9, 0.7)'
    ctx.fillRect(seamX, y + 1.5, 2, ph - 3)
    ctx.fillStyle = 'rgba(38, 24, 15, 0.75)'
    for (const nx of [seamX - 8, seamX + 10]) {
      const px = ((nx % W) + W) % W
      ctx.beginPath()
      ctx.arc(px, y + ph * 0.3, 1.8, 0, Math.PI * 2)
      ctx.arc(px, y + ph * 0.7, 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(9, 2.2)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Warm golden California beach sand texture with soft wind ripples.
 */
function makeSandTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(7731)

  const g = ctx.createLinearGradient(0, 0, S, S)
  g.addColorStop(0, '#e8c48d')
  g.addColorStop(0.5, '#ddb478')
  g.addColorStop(1, '#c99c62')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)

  // Soft coastal wind ripples
  for (let y = 0; y < S; y += 12) {
    ctx.strokeStyle = 'rgba(255, 242, 210, 0.14)'
    ctx.lineWidth = 3
    ctx.beginPath()
    for (let x = 0; x <= S; x += 32) {
      const wy = y + Math.sin(x * 0.03 + y * 0.08) * 3.5
      if (x === 0) ctx.moveTo(x, wy)
      else ctx.lineTo(x, wy)
    }
    ctx.stroke()
  }

  // Fine sand grain sparkle
  for (let i = 0; i < 3200; i++) {
    const x = rnd() * S
    const y = rnd() * S
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,248,225,0.22)' : 'rgba(135,96,52,0.18)'
    ctx.fillRect(x, y, 2, 2)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 6)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Iconic arched "SANTA MONICA" pier entrance neon sign texture + matching emissive mask.
 */
function makeSantaMonicaSignTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const W = 1024
  const H = 384
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const e = document.createElement('canvas')
  e.width = W
  e.height = H
  const ectx = e.getContext('2d')!

  ctx.clearRect(0, 0, W, H)
  ectx.fillStyle = '#000000'
  ectx.fillRect(0, 0, W, H)

  const drawArchBanner = (g: CanvasRenderingContext2D, isEmissive: boolean) => {
    g.save()
    // Outer Art Deco ocean-blue arch body (generous band for crisp lettering)
    g.beginPath()
    g.moveTo(42, H - 16)
    g.quadraticCurveTo(W * 0.5, -24, W - 42, H - 16)
    g.lineTo(W - 96, H - 16)
    g.quadraticCurveTo(W * 0.5, 134, 96, H - 16)
    g.closePath()

    if (!isEmissive) {
      const bg = g.createLinearGradient(0, 28, 0, H)
      bg.addColorStop(0, '#0f6290')
      bg.addColorStop(0.55, '#0b3e66')
      bg.addColorStop(1, '#082744')
      g.fillStyle = bg
      g.fill()
    } else {
      g.fillStyle = '#051526'
      g.fill()
    }

    // Warm cream & coral Art Deco border arcs
    g.lineWidth = 10
    g.strokeStyle = isEmissive ? '#ffcf6b' : '#fff2c9'
    g.beginPath()
    g.moveTo(52, H - 20)
    g.quadraticCurveTo(W * 0.5, -8, W - 52, H - 20)
    g.stroke()

    g.lineWidth = 5
    g.strokeStyle = isEmissive ? '#ff6a4d' : '#ff7b5c'
    g.beginPath()
    g.moveTo(94, H - 22)
    g.quadraticCurveTo(W * 0.5, 128, W - 94, H - 22)
    g.stroke()

    // Glowing marquee bulb dots along the outer arch
    const bulbCount = 31
    for (let i = 0; i <= bulbCount; i++) {
      const t = i / bulbCount
      const bx = (1 - t) * (1 - t) * 52 + 2 * (1 - t) * t * (W * 0.5) + t * t * (W - 52)
      const by = (1 - t) * (1 - t) * (H - 20) + 2 * (1 - t) * t * -8 + t * t * (H - 20)
      g.fillStyle = isEmissive ? '#ffe89c' : '#fffbe6'
      g.beginPath()
      g.arc(bx, by, 5.0, 0, Math.PI * 2)
      g.fill()
    }

    // Curved "SANTA MONICA" neon lettering cleanly centered along upper arch band
    const text = 'SANTA MONICA'
    g.font = '900 66px "Trebuchet MS", "Arial Rounded MT Bold", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const startT = 0.14
    const endT = 0.86
    for (let i = 0; i < text.length; i++) {
      const t = startT + (i / (text.length - 1)) * (endT - startT)
      const px = (1 - t) * (1 - t) * 68 + 2 * (1 - t) * t * (W * 0.5) + t * t * (W - 68)
      const py = (1 - t) * (1 - t) * (H - 30) + 2 * (1 - t) * t * 44 + t * t * (H - 30)
      const dx = 2 * (1 - t) * (W * 0.5 - 68) + 2 * t * (W - 68 - W * 0.5)
      const dy = 2 * (1 - t) * (44 - (H - 30)) + 2 * t * (H - 30 - 44)
      const ang = Math.atan2(dy, dx)

      g.save()
      g.translate(px, py + 12)
      g.rotate(ang)
      if (isEmissive) {
        g.shadowColor = '#ffaa33'
        g.shadowBlur = 16
        g.fillStyle = '#fff5c4'
      } else {
        g.lineWidth = 6
        g.strokeStyle = '#08263f'
        g.strokeText(text[i], 0, 0)
        g.fillStyle = '#fff8dc'
      }
      g.fillText(text[i], 0, 0)
      g.restore()
    }

    // Separate Art Deco subtitle plaque cleanly BELOW the main arch (zero overlap!)
    const pillW = 470
    const pillH = 44
    const pillX = (W - pillW) * 0.5
    const pillY = H - 104
    g.fillStyle = isEmissive ? '#072238' : '#0b3d63'
    g.beginPath()
    g.roundRect(pillX, pillY, pillW, pillH, 22)
    g.fill()
    g.lineWidth = 3.5
    g.strokeStyle = isEmissive ? '#4ee4ff' : '#7eeeff'
    g.stroke()

    g.font = '800 24px "Trebuchet MS", sans-serif'
    g.fillStyle = isEmissive ? '#6cf0ff' : '#9cf6ff'
    if (isEmissive) {
      g.shadowColor = '#22d3ee'
      g.shadowBlur = 10
    }
    g.fillText('YACHT HARBOR  ·  PACIFIC PARK', W * 0.5, pillY + pillH * 0.5 + 1)
    g.restore()
  }

  drawArchBanner(ctx, false)
  drawArchBanner(ectx, true)

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const emissiveMap = new THREE.CanvasTexture(e)
  emissiveMap.colorSpace = THREE.SRGBColorSpace
  return { map, emissiveMap }
}

/**
 * Festive striped carnival booth wall & glowing counter window texture.
 */
function makeBoothTextures(
  primaryHex: string,
  accentHex: string,
  label: string,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const e = document.createElement('canvas')
  e.width = W
  e.height = H
  const ectx = e.getContext('2d')!
  ectx.fillStyle = '#000000'
  ectx.fillRect(0, 0, W, H)

  // Cream painted wood base
  ctx.fillStyle = '#fff5e1'
  ctx.fillRect(0, 0, W, H)

  // Colorful bottom wainscot stripes
  const stripeW = 32
  for (let x = 0; x < W; x += stripeW) {
    ctx.fillStyle = (x / stripeW) % 2 === 0 ? primaryHex : '#fff8ec'
    ctx.fillRect(x, 168, stripeW, 88)
  }

  // Clean decorative trim band at top (signage sits on raised marquee above awning!)
  ctx.fillStyle = primaryHex
  ctx.fillRect(0, 0, W, 30)
  ctx.fillStyle = accentHex
  ctx.fillRect(0, 28, W, 6)

  // Warm glowing serving window
  const wx = 44
  const wy = 66
  const ww = W - 88
  const wh = 92
  const wg = ctx.createLinearGradient(0, wy, 0, wy + wh)
  wg.addColorStop(0, '#fffce8')
  wg.addColorStop(0.55, '#ffd86b')
  wg.addColorStop(1, '#f59e0b')
  ctx.fillStyle = wg
  ctx.beginPath()
  ctx.roundRect(wx, wy, ww, wh, 10)
  ctx.fill()

  ctx.strokeStyle = primaryHex
  ctx.lineWidth = 6
  ctx.stroke()

  // Cute silhouetted jars / prizes on counter
  ctx.fillStyle = 'rgba(110, 48, 18, 0.42)'
  for (let i = 0; i < 6; i++) {
    const px = wx + 36 + i * 68
    ctx.beginPath()
    ctx.arc(px, wy + wh - 20, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(px - 8, wy + wh - 20, 16, 20)
  }

  ectx.fillStyle = '#ffcb57'
  ectx.beginPath()
  ectx.roundRect(wx + 2, wy + 2, ww - 4, wh - 4, 8)
  ectx.fill()

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  const emissiveMap = new THREE.CanvasTexture(e)
  emissiveMap.colorSpace = THREE.SRGBColorSpace
  return { map, emissiveMap }
}

/**
 * Crisp raised marquee signboard texture mounted cleanly above each booth awning.
 */
function makeBoothSignTextures(
  primaryHex: string,
  accentHex: string,
  label: string,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const W = 512
  const H = 112
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const e = document.createElement('canvas')
  e.width = W
  e.height = H
  const ectx = e.getContext('2d')!

  ctx.fillStyle = primaryHex
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = accentHex
  ctx.lineWidth = 10
  ctx.strokeRect(6, 6, W - 12, H - 12)

  ectx.fillStyle = '#000000'
  ectx.fillRect(0, 0, W, H)
  ectx.strokeStyle = accentHex
  ectx.lineWidth = 6
  ectx.strokeRect(8, 8, W - 16, H - 16)

  ctx.font = '900 38px "Trebuchet MS", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fffbeb'
  ctx.fillText(label, W * 0.5, H * 0.5 + 2)

  ectx.font = '900 38px "Trebuchet MS", sans-serif'
  ectx.textAlign = 'center'
  ectx.textBaseline = 'middle'
  ectx.fillStyle = '#ffe89c'
  ectx.fillText(label, W * 0.5, H * 0.5 + 2)

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  const emissiveMap = new THREE.CanvasTexture(e)
  emissiveMap.colorSpace = THREE.SRGBColorSpace
  return { map, emissiveMap }
}

/**
 * Striped Pixar carnival awning canvas texture.
 */
function makeAwningTexture(stripeA: string, stripeB: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')!
  const count = 8
  const w = 256 / count
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB
    ctx.fillRect(i * w, 0, w, 128)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Textured ringed palm trunk bark.
 */
function makePalmBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(884)
  ctx.fillStyle = '#6f523a'
  ctx.fillRect(0, 0, 128, 256)
  for (let y = 0; y < 256; y += 14) {
    const tone = 0.8 + rnd() * 0.35
    ctx.fillStyle = `rgb(${Math.round(126 * tone)},${Math.round(92 * tone)},${Math.round(64 * tone)})`
    ctx.fillRect(0, y, 128, 10)
    ctx.fillStyle = 'rgba(42, 26, 14, 0.5)'
    ctx.fillRect(0, y + 10, 128, 4)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 3)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Build a sculpted Pixar California palm tree (curved trunk + layered arched fronds).
 */
function buildCaliforniaPalm(
  barkMat: THREE.Material,
  frondMat: THREE.Material,
  coconutMat: THREE.Material,
  height: number,
  leanX: number,
  leanZ: number,
  seed: number,
): { group: THREE.Group; crown: THREE.Group; phase: number } {
  const rnd = mulberry32(seed)
  const group = new THREE.Group()

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(leanX * 0.25, height * 0.34, leanZ * 0.25),
    new THREE.Vector3(leanX * 0.68, height * 0.72, leanZ * 0.65),
    new THREE.Vector3(leanX, height, leanZ),
  ])

  // Tapered trunk via TubeGeometry with radial scaling per ring
  const segs = 14
  const radSegs = 7
  const trunkGeo = new THREE.TubeGeometry(curve, segs, 0.56, radSegs, false)
  const pos = trunkGeo.attributes.position
  const center = new THREE.Vector3()
  const v = new THREE.Vector3()
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    curve.getPoint(t, center)
    const taper = THREE.MathUtils.lerp(1.08, 0.42, t)
    for (let j = 0; j <= radSegs; j++) {
      const idx = i * (radSegs + 1) + j
      v.fromBufferAttribute(pos, idx)
      v.sub(center).multiplyScalar(taper).add(center)
      pos.setXYZ(idx, v.x, v.y, v.z)
    }
  }
  trunkGeo.computeVertexNormals()
  const trunkMesh = new THREE.Mesh(trunkGeo, barkMat)
  group.add(trunkMesh)

  const crown = new THREE.Group()
  crown.position.set(leanX, height, leanZ)
  group.add(crown)

  // Coconut cluster nestled under fronds
  for (let c = 0; c < 4; c++) {
    const ca = (c / 4) * Math.PI * 2 + rnd() * 0.4
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), coconutMat)
    nut.position.set(Math.cos(ca) * 0.42, -0.35, Math.sin(ca) * 0.42)
    crown.add(nut)
  }

  // Sculpted arched palm fronds (10 fronds in two tiers)
  const frondCount = 10
  for (let i = 0; i < frondCount; i++) {
    const tier = i < 5 ? 0 : 1
    const angle = (i / (tier === 0 ? 5 : 5)) * Math.PI * 2 + tier * 0.62 + (rnd() - 0.5) * 0.25
    const fLen = (tier === 0 ? 5.6 : 4.5) * (0.88 + rnd() * 0.24)
    const archY = tier === 0 ? 0.9 : 1.75
    const droopY = tier === 0 ? -2.35 : -0.85

    const frondGeo = new THREE.BufferGeometry()
    const steps = 8
    const verts: number[] = []
    const indices: number[] = []

    for (let s = 0; s <= steps; s++) {
      const u = s / steps
      const r = u * fLen
      const y = Math.sin(u * Math.PI * 0.72) * archY + u * u * droopY
      const halfW = Math.sin(u * Math.PI) * (tier === 0 ? 0.92 : 0.76) * (1 - u * 0.15)
      const vDroop = -halfW * 0.34
      // Left leaf edge, center spine, right leaf edge
      verts.push(r, y + vDroop, -halfW)
      verts.push(r, y + 0.08, 0)
      verts.push(r, y + vDroop, halfW)
      if (s < steps) {
        const base = s * 3
        const next = (s + 1) * 3
        indices.push(base, base + 1, next, base + 1, next + 1, next)
        indices.push(base + 1, base + 2, next + 1, base + 2, next + 2, next + 1)
      }
    }
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    frondGeo.setIndex(indices)
    frondGeo.computeVertexNormals()

    const frondMesh = new THREE.Mesh(frondGeo, frondMat)
    frondMesh.rotation.y = angle
    crown.add(frondMesh)
  }

  return { group, crown, phase: rnd() * Math.PI * 2 }
}

const THEMES = {
  night: {
    top: 0x050b1f,
    mid: 0x13224a,
    horizon: 0x4b2f5a,
    glow: 0xd96b52,
    fog: 0x101c3a,
    fogDensity: 0.0046,
    stars: 0.95,
    sunKey: 0x99b8ff,
    sunInt: 0.95,
    warmInt: 2.2,
    hemiSky: 0x3b4d82,
    hemiGround: 0x1d1626,
    hemiInt: 0.92,
    waterDeep: 0x06152c,
    waterShallow: 0x143b5c,
    waterSpec: 0xffc878,
    moonOp: 0.96,
    sunOp: 0.0,
    lightsOn: 1.0,
    fireworksOn: 1.0,
    cloudTint: 0x2e2a4a,
  },
  dusk: {
    top: 0x161d4a,
    mid: 0x6b3a6e,
    horizon: 0xf4845f,
    glow: 0xffbe6b,
    fog: 0x452d4f,
    fogDensity: 0.0042,
    stars: 0.55,
    sunKey: 0xffa066,
    sunInt: 1.75,
    warmInt: 1.9,
    hemiSky: 0xd97d72,
    hemiGround: 0x2b2038,
    hemiInt: 1.12,
    waterDeep: 0x12264a,
    waterShallow: 0x2f5f7a,
    waterSpec: 0xffb36b,
    moonOp: 0.25,
    sunOp: 0.85,
    lightsOn: 0.92,
    fireworksOn: 0.95,
    cloudTint: 0xf6a17c,
  },
  day: {
    top: 0x1e73be,
    mid: 0x5caee6,
    horizon: 0xfbe5c2,
    glow: 0xfff0c4,
    fog: 0x9bd0ed,
    fogDensity: 0.0028,
    stars: 0.0,
    sunKey: 0xfff3d4,
    sunInt: 2.35,
    warmInt: 0.45,
    hemiSky: 0x90d2ff,
    hemiGround: 0x8a7352,
    hemiInt: 1.38,
    waterDeep: 0x0c5b87,
    waterShallow: 0x28a4b8,
    waterSpec: 0xfff8dc,
    moonOp: 0.0,
    sunOp: 0.95,
    lightsOn: 0.24,
    fireworksOn: 0.0,
    cloudTint: 0xffffff,
  },
} as const

type ThemeKey = keyof typeof THEMES

export default function SantaMonicaPier3D({
  phase,
  paused,
  isNewYearsDay = false,
  onSceneComplete,
}: LASceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const onCompleteRef = useRef(onSceneComplete)
  const isNYDRef = useRef(isNewYearsDay)
  const applyThemeRef = useRef<((p: SkyPhase) => void) | null>(null)
  const resumeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onCompleteRef.current = onSceneComplete
  }, [onSceneComplete])

  useEffect(() => {
    isNYDRef.current = isNewYearsDay
  }, [isNewYearsDay])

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
    const renderer = new THREE.WebGLRenderer({
      antialias: !isAndroid,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isAndroid ? 1.0 : 1.35))
    const initW = container.clientWidth || window.innerWidth
    const initH = Math.max(1, container.clientHeight || window.innerHeight)
    renderer.setSize(initW, initH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.14
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x101c3a, 0.0046)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 650)
    camera.position.set(-18, 12.6, 48)
    camera.lookAt(4, 9.2, -12)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 246, 200, 1)'],
        [0.24, 'rgba(255, 192, 74, 0.78)'],
        [0.58, 'rgba(244, 118, 56, 0.24)'],
        [1, 'rgba(244, 92, 42, 0)'],
      ]),
    )
    const coolGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(245, 252, 255, 1)'],
        [0.28, 'rgba(120, 224, 255, 0.7)'],
        [0.62, 'rgba(56, 152, 244, 0.18)'],
        [1, 'rgba(30, 80, 180, 0)'],
      ]),
    )
    const sparkTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 255, 255, 1)'],
          [0.35, 'rgba(255, 248, 220, 0.9)'],
          [0.7, 'rgba(255, 200, 120, 0.25)'],
          [1, 'rgba(255, 160, 60, 0)'],
        ],
        64,
      ),
    )

    // =========================================================================
    // 1. PIXAR CALIFORNIA SKY DOME + STARS + MOON/SUN + PAINTED CLOUDS
    // =========================================================================
    const skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(THEMES.night.top) },
      uMidColor: { value: new THREE.Color(THEMES.night.mid) },
      uHorizonColor: { value: new THREE.Color(THEMES.night.horizon) },
      uGlowColor: { value: new THREE.Color(THEMES.night.glow) },
      uCloudTint: { value: new THREE.Color(THEMES.night.cloudTint) },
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
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowColor;
        uniform vec3 uCloudTint;
        varying vec3 vDir;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.82, h));

          // Warm Pacific horizon sun/sunset wash
          vec3 glowDir = normalize(vec3(0.25, 0.06, -0.96));
          float sunDot = max(dot(normalize(vDir), glowDir), 0.0);
          col += uGlowColor * pow(sunDot, 5.0) * 0.42 * (1.0 - smoothstep(0.05, 0.48, h));

          // Soft painterly California clouds
          if (h > 0.03) {
            vec2 uv = vDir.xz / (h + 0.18) * 1.45 + vec2(uTime * 0.008, -uTime * 0.004);
            float c = fbm(uv);
            float mask = smoothstep(0.50, 0.78, c) * smoothstep(0.03, 0.16, h) * (1.0 - smoothstep(0.58, 0.92, h));
            col = mix(col, uCloudTint, mask * 0.38);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(320, 28, 20), skyMat))

    // Stars
    const starCount = isAndroid ? 380 : 720
    const starPos = new Float32Array(starCount * 3)
    const starCol = new Float32Array(starCount * 3)
    const starRnd = mulberry32(2027)
    for (let i = 0; i < starCount; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.10 + starRnd() * 0.88)
      const r = 285
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const pick = starRnd()
      const c =
        pick < 0.25 ? new THREE.Color(0xffe7a8) : pick < 0.55 ? new THREE.Color(0xc8e4ff) : new THREE.Color(0xffffff)
      starCol[i * 3] = c.r
      starCol[i * 3 + 1] = c.g
      starCol[i * 3 + 2] = c.b
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 2.1,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Luminous Moon (night) & California Sun (day/dusk)
    const moonMat = new THREE.SpriteMaterial({
      map: coolGlowTex,
      color: 0xe8f4ff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const moonSprite = new THREE.Sprite(moonMat)
    moonSprite.position.set(42, 68, -195)
    moonSprite.scale.set(17, 17, 1)
    scene.add(moonSprite)

    const sunMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const sunSprite = new THREE.Sprite(sunMat)
    sunSprite.position.set(52, 42, -195)
    sunSprite.scale.set(48, 48, 1)
    scene.add(sunSprite)

    // =========================================================================
    // 2. THREE-POINT PIXAR LIGHTING
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(THEMES.night.hemiSky, THEMES.night.hemiGround, THEMES.night.hemiInt)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(THEMES.night.sunKey, THEMES.night.sunInt)
    keyLight.position.set(35, 58, -42)
    scene.add(keyLight)

    // Warm rim/fill from the glowing boardwalk & Ferris wheel
    const pierWarmLight = new THREE.PointLight(0xffb454, 2.2, 85, 1.4)
    pierWarmLight.position.set(-4, 11, 8)
    scene.add(pierWarmLight)

    const wheelWarmLight = new THREE.PointLight(0xff8a5c, 2.5, 95, 1.35)
    wheelWarmLight.position.set(22, 18, 4)
    scene.add(wheelWarmLight)

    const beachFillLight = new THREE.DirectionalLight(0xffcfa0, 0.55)
    beachFillLight.position.set(-45, 22, 38)
    scene.add(beachFillLight)

    // =========================================================================
    // 3. PACIFIC OCEAN (CUSTOM LIGHTWEIGHT SHADER WITH REFLECTIONS & SURF)
    // =========================================================================
    const oceanUniforms = {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(THEMES.night.waterDeep) },
      uShallowColor: { value: new THREE.Color(THEMES.night.waterShallow) },
      uSpecColor: { value: new THREE.Color(THEMES.night.waterSpec) },
      uWheelColor: { value: new THREE.Color(0xff9e54) },
      uFireworkFlash: { value: 0.0 },
      uFireworkColor: { value: new THREE.Color(0xffcc66) },
      uFireworkX: { value: 12.0 },
      uLightsOn: { value: 1.0 },
    }
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWaveH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(wp.x * 0.14 + uTime * 1.15 + wp.z * 0.08) * 0.28;
          float w2 = cos(wp.z * 0.22 - uTime * 1.45 + wp.x * 0.05) * 0.18;
          float w3 = sin((wp.x - wp.z) * 0.36 + uTime * 2.1) * 0.08;
          float h = w1 + w2 + w3;
          wp.y += h;
          vWaveH = h;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSpecColor;
        uniform vec3 uWheelColor;
        uniform float uFireworkFlash;
        uniform vec3 uFireworkColor;
        uniform float uFireworkX;
        uniform float uLightsOn;
        varying vec3 vWorldPos;
        varying float vWaveH;

        void main() {
          // Approximate wave normal for sparkling specular highlights
          float nx = cos(vWorldPos.x * 0.14 + uTime * 1.15 + vWorldPos.z * 0.08) * 0.16
                   + cos((vWorldPos.x - vWorldPos.z) * 0.36 + uTime * 2.1) * 0.09;
          float nz = -sin(vWorldPos.z * 0.22 - uTime * 1.45 + vWorldPos.x * 0.05) * 0.15;
          vec3 N = normalize(vec3(-nx, 1.0, -nz));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

          // Shoreline gradient on the left (x around -18 to -8)
          float shoreLine = -14.5 + sin(vWorldPos.z * 0.11) * 3.5;
          float distFromShore = max(0.0, vWorldPos.x - shoreLine);
          float shallowMix = exp(-distFromShore * 0.055);
          vec3 col = mix(uDeepColor, uShallowColor, clamp(shallowMix + fresnel * 0.35, 0.0, 1.0));

          // Moon/Sun specular path out toward the horizon
          vec3 L = normalize(vec3(0.28, 0.34, -0.9));
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 42.0);
          col += uSpecColor * spec * 0.85;

          // Shimmering Ferris Wheel reflection ribbon below x ~ 22
          float wheelDx = (vWorldPos.x - 22.0) / 11.5;
          float wheelDz = smoothstep(-28.0, 42.0, vWorldPos.z);
          float ripple = 0.55 + 0.45 * sin(vWorldPos.z * 1.35 + uTime * 3.2 + vWaveH * 4.0);
          float wheelRefl = exp(-wheelDx * wheelDx * 1.5) * wheelDz * ripple * uLightsOn;
          col += uWheelColor * wheelRefl * 0.62;

          // Warm pier boardwalk & string light reflection under pier (z around -4 to +24)
          float pierBand = smoothstep(-16.0, 26.0, vWorldPos.x) * (1.0 - smoothstep(26.0, 42.0, vWorldPos.x));
          float pierZ = exp(-pow((vWorldPos.z - 8.0) / 14.0, 2.0));
          float warmShimmer = 0.5 + 0.5 * sin(vWorldPos.x * 0.9 - uTime * 2.5 + vWorldPos.z * 0.6);
          col += vec3(1.0, 0.72, 0.32) * pierBand * pierZ * warmShimmer * 0.34 * uLightsOn;

          // Dynamic Firework flash reflection on water
          float fwDx = (vWorldPos.x - uFireworkX) / 18.0;
          float fwRefl = exp(-fwDx * fwDx) * smoothstep(-60.0, 35.0, vWorldPos.z) * (0.6 + 0.4 * sin(vWorldPos.z * 1.6 - uTime * 4.0));
          col += uFireworkColor * fwRefl * uFireworkFlash * 0.75;

          // Animated foamy Pacific surf waves rolling onto the golden sand
          float surfWave1 = sin(distFromShore * 0.9 - uTime * 1.85 + sin(vWorldPos.z * 0.25) * 1.4);
          float foamBand = smoothstep(0.62, 0.95, surfWave1) * exp(-distFromShore * 0.14);
          float shoreEdgeFoam = exp(-distFromShore * 0.52) * (0.75 + 0.25 * sin(vWorldPos.z * 0.45 + uTime * 2.2));
          float foam = clamp(foamBand * 0.7 + shoreEdgeFoam, 0.0, 1.0);
          vec3 foamCol = mix(vec3(0.75, 0.86, 0.98), vec3(1.0, 0.98, 0.94), 1.0 - uLightsOn * 0.45);
          col = mix(col, foamCol, foam * 0.78);

          // Distance atmospheric horizon blend
          float dist = length(vWorldPos.xz - cameraPosition.xz);
          float fogFactor = 1.0 - exp(-pow(dist * 0.0044, 2.0));
          col = mix(col, mix(uDeepColor, uShallowColor, 0.45), clamp(fogFactor * 0.65, 0.0, 0.75));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const oceanGeo = new THREE.PlaneGeometry(340, 260, isAndroid ? 56 : 92, isAndroid ? 48 : 76)
    oceanGeo.rotateX(-Math.PI / 2)
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat)
    oceanMesh.position.set(28, 0, -24)
    scene.add(oceanMesh)

    // =========================================================================
    // 4. GOLDEN CALIFORNIA BEACH + DISTANT MALIBU COASTAL HILLS
    // =========================================================================
    const sandTex = trackTex(makeSandTexture())
    const sandMat = new THREE.MeshStandardMaterial({
      map: sandTex,
      roughness: 0.92,
      metalness: 0.02,
    })
    const beachGeo = new THREE.PlaneGeometry(66, 175, 32, 36)
    beachGeo.rotateX(-Math.PI / 2)
    const bPos = beachGeo.attributes.position
    for (let i = 0; i < bPos.count; i++) {
      const lx = bPos.getX(i) // -33..+33
      const lz = bPos.getZ(i)
      const wx = lx - 40
      const shoreCurve = -14.5 + Math.sin(lz * 0.11) * 3.5
      const inland = shoreCurve - wx
      let y = -1.8
      if (inland > -3) {
        y = THREE.MathUtils.smoothstep(inland, -3, 18) * 3.6 + Math.sin(lz * 0.09 + lx * 0.15) * 0.35
      }
      bPos.setY(i, y)
    }
    beachGeo.computeVertexNormals()
    const beachMesh = new THREE.Mesh(beachGeo, sandMat)
    beachMesh.position.set(-40, 0, 8)
    scene.add(beachMesh)

    // Distant Santa Monica / Malibu coastal headland silhouette on far-left horizon
    const headlandGeo = new THREE.PlaneGeometry(160, 42, 24, 6)
    const hPos = headlandGeo.attributes.position
    for (let i = 0; i < hPos.count; i++) {
      const x = hPos.getX(i)
      const y = hPos.getY(i)
      if (y > 0) {
        const t = (x + 80) / 160
        const ridge =
          Math.sin(t * Math.PI) * 18 +
          Math.sin(t * 7.2) * 3.5 +
          Math.cos(t * 13.0) * 1.8
        hPos.setY(i, Math.max(0.5, ridge * (1 - t * 0.45)))
      } else {
        hPos.setY(i, -2)
      }
    }
    headlandGeo.computeVertexNormals()
    const headlandMat = new THREE.MeshStandardMaterial({
      color: 0x26314f,
      roughness: 0.95,
      metalness: 0.0,
    })
    const headland = new THREE.Mesh(headlandGeo, headlandMat)
    headland.position.set(-96, 1, -135)
    headland.rotation.y = 0.34
    scene.add(headland)

    // =========================================================================
    // 5. SANTA MONICA PIER (WOODEN DECK, PILINGS, RAILINGS, STRING LIGHTS)
    // =========================================================================
    const pierGroup = new THREE.Group()
    // Slight diagonal angle for cinematic Pixar 3/4 perspective
    pierGroup.position.set(2, 0, 2)
    pierGroup.rotation.y = 0.08
    scene.add(pierGroup)

    const PIER_Y = 5.2
    const PIER_LEN = 74
    const PIER_W = 14.5
    const PIER_X0 = -36

    const plankTex = trackTex(makePierPlankTexture())
    const deckMat = new THREE.MeshStandardMaterial({
      map: plankTex,
      roughness: 0.84,
      metalness: 0.04,
    })
    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8f6645,
      roughness: 0.86,
      metalness: 0.03,
    })
    const pilingMat = new THREE.MeshStandardMaterial({
      color: 0x7e5a3e,
      roughness: 0.88,
      metalness: 0.02,
    })

    // Main wooden pier deck + beveled side timber fascia beams
    const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(PIER_LEN, 0.52, PIER_W), deckMat)
    deckMesh.position.set(PIER_X0 + PIER_LEN / 2, PIER_Y, 0)
    pierGroup.add(deckMesh)

    const fasciaGeo = new THREE.BoxGeometry(PIER_LEN + 0.4, 0.72, 0.38)
    for (const fz of [-PIER_W / 2 - 0.1, PIER_W / 2 + 0.1]) {
      const beam = new THREE.Mesh(fasciaGeo, darkWoodMat)
      beam.position.set(PIER_X0 + PIER_LEN / 2, PIER_Y - 0.18, fz)
      pierGroup.add(beam)
    }

    // Instanced timber pilings + cross-braces
    const pilingCols = 13
    const pilingRows = 4
    const totalPilings = pilingCols * pilingRows
    const pilingGeo = new THREE.CylinderGeometry(0.28, 0.34, 7.6, 8)
    const pilingInst = new THREE.InstancedMesh(pilingGeo, pilingMat, totalPilings)
    const dummy = new THREE.Object3D()
    let pIdx = 0
    for (let c = 0; c < pilingCols; c++) {
      const px = PIER_X0 + 3 + (c / (pilingCols - 1)) * (PIER_LEN - 6)
      for (let r = 0; r < pilingRows; r++) {
        const pz = -PIER_W * 0.44 + (r / (pilingRows - 1)) * (PIER_W * 0.88)
        dummy.position.set(px, PIER_Y - 4.0, pz)
        dummy.rotation.set(0, 0, (r === 0 ? 0.04 : r === pilingRows - 1 ? -0.04 : 0))
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        pilingInst.setMatrixAt(pIdx++, dummy.matrix)
      }
    }
    pilingInst.instanceMatrix.needsUpdate = true
    pierGroup.add(pilingInst)

    // Diagonal cross-braces along front-facing pilings (warm cedar timber)
    const braceGeo = new THREE.BoxGeometry(0.22, 4.6, 0.20)
    const braceInst = new THREE.InstancedMesh(braceGeo, darkWoodMat, (pilingCols - 1) * 2)
    let bIdx = 0
    for (let c = 0; c < pilingCols - 1; c++) {
      const px = PIER_X0 + 3 + ((c + 0.5) / (pilingCols - 1)) * (PIER_LEN - 6)
      for (const dir of [-1, 1]) {
        dummy.position.set(px, PIER_Y - 2.3, PIER_W * 0.44)
        dummy.rotation.set(0, 0, dir * 0.72)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        braceInst.setMatrixAt(bIdx++, dummy.matrix)
      }
    }
    braceInst.instanceMatrix.needsUpdate = true
    pierGroup.add(braceInst)

    // Pier railings, vintage lamp posts, and warm catenary string lights
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe9dec9, roughness: 0.7, metalness: 0.08 })
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e384b, roughness: 0.45, metalness: 0.5 })
    const railBarGeo = new THREE.BoxGeometry(PIER_LEN, 0.14, 0.14)
    for (const rz of [-PIER_W / 2 + 0.25, PIER_W / 2 - 0.25]) {
      const topRail = new THREE.Mesh(railBarGeo, railMat)
      topRail.position.set(PIER_X0 + PIER_LEN / 2, PIER_Y + 1.18, rz)
      const midRail = new THREE.Mesh(railBarGeo, railMat)
      midRail.position.set(PIER_X0 + PIER_LEN / 2, PIER_Y + 0.68, rz)
      pierGroup.add(topRail, midRail)
    }

    // Lamp posts + glowing globes + festoon string lights along front & back edges
    const lampPostsCount = 10
    const postGeo = new THREE.CylinderGeometry(0.08, 0.12, 3.6, 7)
    const globeGeo = new THREE.SphereGeometry(0.28, 10, 8)
    const globeMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d6,
      emissive: 0xffb84d,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
    const lampHalos: THREE.Sprite[] = []
    const bulbPositions: THREE.Vector3[] = []

    for (const rz of [PIER_W / 2 - 0.35, -PIER_W / 2 + 0.35]) {
      for (let i = 0; i < lampPostsCount; i++) {
        const px = PIER_X0 + 4 + (i / (lampPostsCount - 1)) * (PIER_LEN - 8)
        const post = new THREE.Mesh(postGeo, postMat)
        post.position.set(px, PIER_Y + 2.0, rz)
        pierGroup.add(post)

        const globe = new THREE.Mesh(globeGeo, globeMat)
        globe.position.set(px, PIER_Y + 3.9, rz)
        pierGroup.add(globe)

        if (rz > 0 || i % 2 === 0) {
          const halo = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: warmGlowTex,
              transparent: true,
              opacity: 0.72,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          )
          halo.position.set(px, PIER_Y + 3.9, rz)
          halo.scale.set(3.2, 3.2, 1)
          pierGroup.add(halo)
          lampHalos.push(halo)
        }

        // Catenary string light bulbs to next post
        if (i < lampPostsCount - 1) {
          const nextX = PIER_X0 + 4 + ((i + 1) / (lampPostsCount - 1)) * (PIER_LEN - 8)
          const bulbsPerSpan = 6
          for (let b = 1; b < bulbsPerSpan; b++) {
            const u = b / bulbsPerSpan
            const bx = THREE.MathUtils.lerp(px, nextX, u)
            const sag = Math.sin(u * Math.PI) * 0.78
            bulbPositions.push(new THREE.Vector3(bx, PIER_Y + 3.55 - sag, rz))
          }
        }
      }
    }

    const stringBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe49e })
    const stringBulbInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.11, 6, 5),
      stringBulbMat,
      bulbPositions.length,
    )
    bulbPositions.forEach((bp, idx) => {
      dummy.position.copy(bp)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      stringBulbInst.setMatrixAt(idx, dummy.matrix)
    })
    stringBulbInst.instanceMatrix.needsUpdate = true
    pierGroup.add(stringBulbInst)

    // =========================================================================
    // 6. ICONIC ARCHED "SANTA MONICA" PIER ENTRANCE SIGN (LEFT WING)
    // =========================================================================
    const signGroup = new THREE.Group()
    signGroup.position.set(-17.8, PIER_Y + 0.25, 0)
    signGroup.rotation.y = Math.PI * 0.14
    signGroup.scale.setScalar(0.92)
    pierGroup.add(signGroup)

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf4ede0, roughness: 0.55, metalness: 0.1 })
    const pillarTrimMat = new THREE.MeshStandardMaterial({ color: 0x0f5e8a, roughness: 0.45, metalness: 0.2 })
    for (const sx of [-5.2, 5.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 6.2, 10), pillarMat)
      col.position.set(sx, 3.1, 0)
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.1), pillarTrimMat)
      base.position.set(sx, 0.42, 0)
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), pillarTrimMat)
      cap.position.set(sx, 6.3, 0)
      signGroup.add(col, base, cap)
    }

    const signTextures = makeSantaMonicaSignTextures()
    trackTex(signTextures.map)
    trackTex(signTextures.emissiveMap)
    const signBoardMat = new THREE.MeshStandardMaterial({
      map: signTextures.map,
      emissiveMap: signTextures.emissiveMap,
      emissive: new THREE.Color(0xffdfa0),
      emissiveIntensity: 1.65,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      roughness: 0.35,
    })
    const signPlane = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 4.35), signBoardMat)
    signPlane.position.set(0, 7.6, 0)
    signGroup.add(signPlane)

    const signHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    signHalo.position.set(0, 7.6, 0.4)
    signHalo.scale.set(14.5, 6.2, 1)
    signGroup.add(signHalo)
    lampHalos.push(signHalo)

    // =========================================================================
    // 7. COZY COLORFUL PIXAR CARNIVAL BOOTHS & BOARDWALK PAVILION
    // =========================================================================
    const boothSpecs = [
      { x: -9.4, z: -3.9, w: 5.2, h: 3.4, d: 3.5, c1: '#e63946', c2: '#ffd166', label: 'ARCADE & PRIZES' },
      { x: -2.9, z: -4.1, w: 4.8, h: 3.1, d: 3.4, c1: '#0ea5a4', c2: '#fde047', label: 'CHURROS · ICE CREAM' },
      { x: 3.5, z: -4.0, w: 5.0, h: 3.3, d: 3.5, c1: '#f97316', c2: '#fff1b8', label: 'PACIFIC GAMES' },
    ]
    const boothEmissiveMats: THREE.MeshStandardMaterial[] = []

    for (const bs of boothSpecs) {
      const bg = new THREE.Group()
      bg.position.set(bs.x, PIER_Y + 0.25, bs.z)

      const bt = makeBoothTextures(bs.c1, bs.c2, bs.label)
      trackTex(bt.map)
      trackTex(bt.emissiveMap)
      const wallMat = new THREE.MeshStandardMaterial({
        map: bt.map,
        emissiveMap: bt.emissiveMap,
        emissive: new THREE.Color(0xffcc66),
        emissiveIntensity: 1.35,
        roughness: 0.55,
      })
      boothEmissiveMats.push(wallMat)

      const body = new THREE.Mesh(new THREE.BoxGeometry(bs.w, bs.h, bs.d), wallMat)
      body.position.y = bs.h / 2
      bg.add(body)

      // Striped Pixar scalloped awning positioned cleanly below the marquee sign
      const awningTex = trackTex(makeAwningTexture(bs.c1, '#fff8eb'))
      const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.65 })
      const awning = new THREE.Mesh(new THREE.BoxGeometry(bs.w + 0.36, 0.22, 1.35), awningMat)
      awning.position.set(0, bs.h - 0.92, bs.d / 2 + 0.42)
      awning.rotation.x = 0.36
      bg.add(awning)

      // Crisp raised marquee signboard mounted cleanly ABOVE the awning & below the roof peak
      const st = makeBoothSignTextures(bs.c1, bs.c2, bs.label)
      trackTex(st.map)
      trackTex(st.emissiveMap)
      const signMat = new THREE.MeshStandardMaterial({
        map: st.map,
        emissiveMap: st.emissiveMap,
        emissive: new THREE.Color(0xffda7a),
        emissiveIntensity: 1.35,
        roughness: 0.42,
      })
      boothEmissiveMats.push(signMat)
      const marquee = new THREE.Mesh(new THREE.BoxGeometry(bs.w + 0.12, 0.92, 0.24), signMat)
      marquee.position.set(0, bs.h + 0.14, bs.d / 2 + 0.18)
      bg.add(marquee)

      // Pitched carnival roof + pennant finial
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(bs.w, bs.d) * 0.64, 1.55, 4),
        new THREE.MeshStandardMaterial({ color: bs.c1, roughness: 0.55 }),
      )
      roof.position.y = bs.h + 0.88
      roof.rotation.y = Math.PI / 4
      bg.add(roof)

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), railMat)
      pole.position.y = bs.h + 1.95
      const flag = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.85, 3),
        new THREE.MeshStandardMaterial({ color: bs.c2, roughness: 0.5 }),
      )
      flag.position.set(0.38, bs.h + 2.35, 0)
      flag.rotation.z = -Math.PI / 2
      bg.add(pole, flag)

      pierGroup.add(bg)
    }

    // =========================================================================
    // 8. STYLIZED WEST COASTER ROLLER COASTER TRACK + GLIDING MINI TRAIN
    // =========================================================================
    const coasterPts = [
      new THREE.Vector3(-4, PIER_Y + 2.6, -5.8),
      new THREE.Vector3(2, PIER_Y + 6.8, -6.4),
      new THREE.Vector3(8, PIER_Y + 3.4, -5.5),
      new THREE.Vector3(14, PIER_Y + 8.6, -6.2),
      new THREE.Vector3(21, PIER_Y + 4.0, -5.8),
      new THREE.Vector3(28, PIER_Y + 7.2, -5.0),
      new THREE.Vector3(33, PIER_Y + 3.2, -3.2),
      new THREE.Vector3(30, PIER_Y + 2.4, -1.6),
      new THREE.Vector3(16, PIER_Y + 2.6, -2.5),
      new THREE.Vector3(4, PIER_Y + 2.4, -3.0),
      new THREE.Vector3(-4, PIER_Y + 2.6, -5.8),
    ]
    const coasterCurve = new THREE.CatmullRomCurve3(coasterPts, true)
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.45,
    })
    const coasterTube = new THREE.Mesh(new THREE.TubeGeometry(coasterCurve, 72, 0.2, 7, true), trackMat)
    pierGroup.add(coasterTube)

    // Coaster vertical support columns
    const coasterSupMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5, metalness: 0.3 })
    const supSamples = 16
    for (let i = 0; i < supSamples; i++) {
      const pt = coasterCurve.getPoint(i / supSamples)
      const h = Math.max(0.5, pt.y - PIER_Y)
      const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, h, 6), coasterSupMat)
      sup.position.set(pt.x, PIER_Y + h / 2, pt.z)
      pierGroup.add(sup)
    }

    // Cute glowing 3-car coaster train
    const coasterCars: THREE.Mesh[] = []
    const carColors = [0xff4d6d, 0x38bdf8, 0xfde047]
    for (let i = 0; i < 3; i++) {
      const car = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.52, 1.15),
        new THREE.MeshStandardMaterial({
          color: carColors[i],
          emissive: carColors[i],
          emissiveIntensity: 0.55,
          roughness: 0.3,
        }),
      )
      pierGroup.add(car)
      coasterCars.push(car)
    }

    // =========================================================================
    // 9. ICONIC PACIFIC PARK FERRIS WHEEL (RIGHT WING HERO LANDMARK)
    // =========================================================================
    const WHEEL_X = 21.5
    const WHEEL_Z = 0.6
    const WHEEL_R = 11.4
    const HUB_Y = PIER_Y + 13.8

    const wheelRoot = new THREE.Group()
    wheelRoot.position.set(WHEEL_X, 0, WHEEL_Z)
    wheelRoot.rotation.y = -0.22 // angled gently toward camera for dimensional Pixar depth
    pierGroup.add(wheelRoot)

    const steelWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      roughness: 0.36,
      metalness: 0.42,
    })
    const steelRedMat = new THREE.MeshStandardMaterial({
      color: 0xe63946,
      roughness: 0.38,
      metalness: 0.32,
    })

    // Sculpted A-frame support legs planted on the pier deck
    for (const sz of [-1.85, 1.85]) {
      for (const dir of [-1, 1]) {
        const legLen = Math.hypot(4.6, HUB_Y - PIER_Y)
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, legLen, 8), steelWhiteMat)
        leg.position.set(dir * 2.3, PIER_Y + (HUB_Y - PIER_Y) * 0.5, sz)
        leg.rotation.z = dir * Math.atan2(4.6, HUB_Y - PIER_Y)
        wheelRoot.add(leg)
      }
      // Horizontal brace bar
      const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.4, 7), steelRedMat)
      cross.rotation.z = Math.PI / 2
      cross.position.set(0, PIER_Y + 4.8, sz)
      wheelRoot.add(cross)
    }

    // Rotating wheel assembly
    const wheelSpinner = new THREE.Group()
    wheelSpinner.position.set(0, HUB_Y, 0)
    wheelRoot.add(wheelSpinner)

    // Dual outer & inner rims
    for (const rz of [-1.15, 1.15]) {
      const outerRim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R, 0.22, 10, 48), steelWhiteMat)
      outerRim.position.z = rz
      const midRim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R * 0.64, 0.13, 8, 36), steelRedMat)
      midRim.position.z = rz
      const innerRim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R * 0.32, 0.11, 8, 28), steelWhiteMat)
      innerRim.position.z = rz
      wheelSpinner.add(outerRim, midRim, innerRim)
    }

    // Central axle & glowing sunburst hub cap
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 4.1, 14), steelRedMat)
    axle.rotation.x = Math.PI / 2
    wheelSpinner.add(axle)

    const hubCapMat = new THREE.MeshStandardMaterial({
      color: 0xffe494,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    })
    for (const hz of [-1.3, 1.3]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 0.35, 16), hubCapMat)
      cap.rotation.x = Math.PI / 2
      cap.position.z = hz
      wheelSpinner.add(cap)
    }

    // 16 Radial spokes + 16 counter-rotating colorful Pixar gondolas
    const SPOKE_COUNT = 16
    const spokeGeo = new THREE.CylinderGeometry(0.075, 0.075, WHEEL_R * 2, 6)
    const gondolaPivots: THREE.Group[] = []
    const gondolaPalette = [0xff595e, 0xffca3a, 0x2ec4b6, 0x3a86ff, 0xff924c, 0xa855f7]
    const gondolaWindowMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffcb66,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    })

    for (let i = 0; i < SPOKE_COUNT; i++) {
      const ang = (i / SPOKE_COUNT) * Math.PI * 2
      if (i < SPOKE_COUNT / 2) {
        for (const rz of [-1.15, 1.15]) {
          const sp = new THREE.Mesh(spokeGeo, steelWhiteMat)
          sp.rotation.z = ang
          sp.position.z = rz
          wheelSpinner.add(sp)
        }
      }

      // Cross-bar at rim + suspended gondola
      const gx = Math.cos(ang) * WHEEL_R
      const gy = Math.sin(ang) * WHEEL_R
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.5, 6), steelWhiteMat)
      bar.rotation.x = Math.PI / 2
      bar.position.set(gx, gy, 0)
      wheelSpinner.add(bar)

      const pivot = new THREE.Group()
      pivot.position.set(gx, gy, 0)

      const gCol = gondolaPalette[i % gondolaPalette.length]
      const gMat = new THREE.MeshStandardMaterial({ color: gCol, roughness: 0.36, metalness: 0.12 })

      // Rounded Pixar cabin: lower painted hull + warm glowing window band + domed roof
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 5), steelWhiteMat)
      hanger.position.y = -0.36
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.56, 0.72, 10), gMat)
      hull.position.y = -1.36
      const winBand = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.70, 0.42, 10), gondolaWindowMat)
      winBand.position.y = -0.86
      const roof = new THREE.Mesh(
        new THREE.SphereGeometry(0.76, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
        gMat,
      )
      roof.position.y = -0.66
      pivot.add(hanger, hull, winBand, roof)

      wheelSpinner.add(pivot)
      gondolaPivots.push(pivot)
    }

    // Animated Pacific Park LED Light Show (single InstancedMesh for 224 LEDs!)
    const LED_RINGS = 7
    const LED_TOTAL = SPOKE_COUNT * LED_RINGS * 2 // front & back faces
    const ledGeo = new THREE.SphereGeometry(0.21, 6, 5)
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const ledInst = new THREE.InstancedMesh(ledGeo, ledMat, LED_TOTAL)
    const ledMeta: Array<{ spoke: number; ring: number }> = []
    let ledIdx = 0
    for (let s = 0; s < SPOKE_COUNT; s++) {
      const ang = (s / SPOKE_COUNT) * Math.PI * 2
      for (let r = 0; r < LED_RINGS; r++) {
        const rad = THREE.MathUtils.lerp(2.1, WHEEL_R - 0.25, r / (LED_RINGS - 1))
        for (const zSide of [1.34, -1.34]) {
          dummy.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, zSide)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          ledInst.setMatrixAt(ledIdx, dummy.matrix)
          ledMeta.push({ spoke: s, ring: r })
          ledIdx++
        }
      }
    }
    ledInst.instanceMatrix.needsUpdate = true
    wheelSpinner.add(ledInst)

    // Soft additive aura behind Ferris wheel
    const wheelHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xff9e54,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const wheelHalo = new THREE.Sprite(wheelHaloMat)
    wheelHalo.position.set(0, HUB_Y, -1.6)
    wheelHalo.scale.set(32, 32, 1)
    wheelRoot.add(wheelHalo)

    // =========================================================================
    // 10. SWAYING SCULPTED CALIFORNIA PALM TREES (FRAMING BEACH EDGE)
    // =========================================================================
    const barkTex = trackTex(makePalmBarkTexture())
    const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.86, metalness: 0.02 })
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x3b8a5c,
      roughness: 0.66,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
    const coconutMat = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.82 })

    const palmConfigs = [
      // Lush left foreground & midground beach framing palms clearly visible inside 1920x1080
      { x: -24.5, y: 1.5, z: 24.5, h: 15.8, lx: 3.1, lz: -0.9, seed: 101 },
      { x: -28.0, y: 1.9, z: 16.5, h: 18.6, lx: 3.8, lz: 0.6, seed: 202 },
      { x: -25.8, y: 1.6, z: -5.5, h: 16.8, lx: 3.2, lz: 0.8, seed: 303 },
      { x: -32.0, y: 2.2, z: 7.0, h: 19.4, lx: 4.0, lz: -0.7, seed: 404 },
      { x: -34.5, y: 2.4, z: -15.0, h: 18.0, lx: 3.6, lz: 1.2, seed: 505 },
      { x: -22.2, y: 1.3, z: 30.5, h: 13.8, lx: 2.4, lz: -1.3, seed: 606 },
    ]
    const palms = palmConfigs.map((cfg) => {
      const p = buildCaliforniaPalm(barkMat, frondMat, coconutMat, cfg.h, cfg.lx, cfg.lz, cfg.seed)
      p.group.position.set(cfg.x, cfg.y, cfg.z)
      scene.add(p.group)
      return p
    })

    // =========================================================================
    // 11. 3D CHRYSANTHEMUM & WILLOW FIREWORKS WITH SPARK TRAILS (NIGHT / DUSK)
    // =========================================================================
    const fwHaloTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 250, 235, 0.55)'],
        [0.32, 'rgba(255, 220, 150, 0.22)'],
        [0.68, 'rgba(255, 160, 80, 0.06)'],
        [1, 'rgba(255, 120, 40, 0)'],
      ]),
    )
    const FW_BURSTS = isAndroid ? 4 : 6
    const FW_RAYS_PER_BURST = isAndroid ? 36 : 52
    const FW_TRAIL_STEPS = 3
    const FW_PARTICLES_PER_BURST = FW_RAYS_PER_BURST * FW_TRAIL_STEPS
    const FW_TOTAL = FW_BURSTS * FW_PARTICLES_PER_BURST
    const fwPos = new Float32Array(FW_TOTAL * 3)
    const fwCol = new Float32Array(FW_TOTAL * 3)
    const fwRayPos = new Float32Array(FW_BURSTS * FW_RAYS_PER_BURST * 3)
    const fwRayVel = new Float32Array(FW_BURSTS * FW_RAYS_PER_BURST * 3)
    const fwRayCol = new Float32Array(FW_BURSTS * FW_RAYS_PER_BURST * 3)

    const fwGeo = new THREE.BufferGeometry()
    fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3))
    fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3))
    const fwMat = new THREE.PointsMaterial({
      size: 1.85,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const fwPoints = new THREE.Points(fwGeo, fwMat)
    scene.add(fwPoints)

    const fwPalettes = [
      [0xffd166, 0xff8c42], // Warm Champagne Gold & Tangerine
      [0xff5c8a, 0xffe066], // Coral Rose & Gold
      [0x38bdf8, 0x99f6e4], // Pacific Turquoise & Aqua
      [0xc084fc, 0xfde047], // LA Lavender & Gold
      [0xff6b6b, 0xfff3b0], // Crimson & Warm White
    ]

    interface BurstState {
      age: number
      life: number
      isWillow: boolean
      initialized: boolean
      origin: THREE.Vector3
      colorHex: number
      flashSprite: THREE.Sprite
    }

    const fwRnd = mulberry32(202701)
    const bursts: BurstState[] = []
    for (let b = 0; b < FW_BURSTS; b++) {
      const flashSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: fwHaloTex,
          color: 0xffe4a0,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      )
      flashSprite.scale.set(24, 24, 1)
      scene.add(flashSprite)
      bursts.push({
        age: -b * 0.72, // staggered launches
        life: 2.6 + fwRnd() * 1.1,
        isWillow: b % 2 === 1,
        initialized: false,
        origin: new THREE.Vector3(),
        colorHex: 0xffd166,
        flashSprite,
      })
    }

    const resetBurst = (bIdx: number) => {
      const burst = bursts[bIdx]
      burst.age = 0.08
      burst.initialized = true
      burst.life = 2.6 + fwRnd() * 1.2
      burst.isWillow = fwRnd() > 0.45
      // Frame bursts in upper sky (left, high-center, right above ocean/wheel)
      const zones = [-26, -8, 10, 28, 42]
      const bx = zones[bIdx % zones.length] + (fwRnd() - 0.5) * 14
      const by = 29 + fwRnd() * 17
      const bz = -46 - fwRnd() * 34
      burst.origin.set(bx, by, bz)
      const pal = fwPalettes[Math.floor(fwRnd() * fwPalettes.length)]
      burst.colorHex = pal[0]
      burst.flashSprite.position.copy(burst.origin)
      burst.flashSprite.material.color.setHex(pal[0])

      const cA = new THREE.Color(pal[0])
      const cB = new THREE.Color(pal[1])
      const rayStart = bIdx * FW_RAYS_PER_BURST
      for (let i = 0; i < FW_RAYS_PER_BURST; i++) {
        const rIdx = (rayStart + i) * 3
        // Spherical shell with small initial bloom radius so bursts never clump into a hard orb
        const u = fwRnd() * 2 - 1
        const theta = fwRnd() * Math.PI * 2
        const s = Math.sqrt(1 - u * u)
        const dx = s * Math.cos(theta)
        const dy = u
        const dz = s * Math.sin(theta)
        const speed = (burst.isWillow ? 9.5 : 13.5) * (0.72 + fwRnd() * 0.42)
        fwRayPos[rIdx] = bx + dx * 1.35
        fwRayPos[rIdx + 1] = by + dy * 1.35
        fwRayPos[rIdx + 2] = bz + dz * 1.35
        fwRayVel[rIdx] = dx * speed
        fwRayVel[rIdx + 1] = dy * speed + (burst.isWillow ? 2.4 : 1.0)
        fwRayVel[rIdx + 2] = dz * speed

        const mixC = fwRnd() > 0.35 ? cA : cB
        fwRayCol[rIdx] = mixC.r
        fwRayCol[rIdx + 1] = mixC.g
        fwRayCol[rIdx + 2] = mixC.b
      }
    }

    // Pre-seed two bursts so the night/dusk sky opens with delicate blooming fireworks
    for (let b = 0; b < Math.min(2, FW_BURSTS); b++) {
      resetBurst(b)
      const preT = b === 0 ? 0.65 : 0.38
      bursts[b].age = preT
      const rayStart = b * FW_RAYS_PER_BURST
      for (let i = 0; i < FW_RAYS_PER_BURST; i++) {
        const rIdx = (rayStart + i) * 3
        fwRayPos[rIdx] += fwRayVel[rIdx] * preT * 0.8
        fwRayPos[rIdx + 1] += fwRayVel[rIdx + 1] * preT * 0.8 - 1.8 * preT * preT
        fwRayPos[rIdx + 2] += fwRayVel[rIdx + 2] * preT * 0.8
      }
    }

    // =========================================================================
    // 12. DAYTIME GLIDING CALIFORNIA PELICANS + OPTIONAL NEW YEAR'S DAY CONFETTI
    // =========================================================================
    const pelicanMat = new THREE.MeshStandardMaterial({ color: 0xf6f3eb, roughness: 0.65, side: THREE.DoubleSide })
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 })
    interface Pelican {
      group: THREE.Group
      leftWing: THREE.Mesh
      rightWing: THREE.Mesh
      speed: number
      baseY: number
      baseZ: number
      phase: number
    }
    const pelicans: Pelican[] = []
    const wingGeo = new THREE.BoxGeometry(1.5, 0.08, 0.42)
    wingGeo.translate(0.75, 0, 0)
    const wingGeoL = new THREE.BoxGeometry(1.5, 0.08, 0.42)
    wingGeoL.translate(-0.75, 0, 0)

    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group()
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.65, 4, 6), pelicanMat)
      body.rotation.x = Math.PI / 2
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.45, 5), beakMat)
      beak.rotation.x = Math.PI / 2
      beak.position.z = 0.55
      const rightWing = new THREE.Mesh(wingGeo, pelicanMat)
      const leftWing = new THREE.Mesh(wingGeoL, pelicanMat)
      g.add(body, beak, rightWing, leftWing)
      g.rotation.y = Math.PI * 0.42
      g.position.set(-45 + i * 22, 16 + (i % 3) * 4.5, -18 - i * 8)
      scene.add(g)
      pelicans.push({
        group: g,
        leftWing,
        rightWing,
        speed: 4.2 + i * 0.55,
        baseY: 16 + (i % 3) * 4.5,
        baseZ: -16 - i * 7,
        phase: i * 1.4,
      })
    }

    // Subtle floating golden New Year confetti (visible on daytime New Year's Day)
    const CONFETTI_COUNT = isAndroid ? 90 : 160
    const confettiGeo = new THREE.PlaneGeometry(0.32, 0.18)
    const confettiMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    })
    const confettiInst = new THREE.InstancedMesh(confettiGeo, confettiMat, CONFETTI_COUNT)
    const confettiData = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
      const r = mulberry32(9000 + i)
      const cPalette = [0xffd166, 0xff6b8b, 0x38bdf8, 0xfff8dc, 0xf59e0b]
      confettiInst.setColorAt(i, new THREE.Color(cPalette[i % cPalette.length]))
      return {
        x: (r() - 0.5) * 95,
        y: r() * 44,
        z: -25 + r() * 65,
        vy: 1.4 + r() * 1.8,
        sway: r() * Math.PI * 2,
        rotSpeed: 1.5 + r() * 2.5,
      }
    })
    if (confettiInst.instanceColor) confettiInst.instanceColor.needsUpdate = true
    confettiInst.visible = false
    scene.add(confettiInst)

    // =========================================================================
    // 13. THEME APPLICATION (NIGHT / DUSK / DAY)
    // =========================================================================
    let currentThemeKey: ThemeKey = 'night'
    let fireworksEnabled = 1.0

    const applyTheme = (p: SkyPhase) => {
      const key: ThemeKey = p === 'night' ? 'night' : p === 'dusk' || p === 'dawn' ? 'dusk' : 'day'
      currentThemeKey = key
      const th = THEMES[key]

      skyUniforms.uTopColor.value.setHex(th.top)
      skyUniforms.uMidColor.value.setHex(th.mid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uGlowColor.value.setHex(th.glow)
      skyUniforms.uCloudTint.value.setHex(th.cloudTint)

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      starMat.opacity = th.stars
      moonMat.opacity = th.moonOp
      sunMat.opacity = th.sunOp

      keyLight.color.setHex(th.sunKey)
      keyLight.intensity = th.sunInt
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiInt
      pierWarmLight.intensity = th.warmInt
      wheelWarmLight.intensity = th.warmInt * 1.15

      oceanUniforms.uDeepColor.value.setHex(th.waterDeep)
      oceanUniforms.uShallowColor.value.setHex(th.waterShallow)
      oceanUniforms.uSpecColor.value.setHex(th.waterSpec)
      oceanUniforms.uLightsOn.value = th.lightsOn

      signBoardMat.emissiveIntensity = 0.25 + th.lightsOn * 1.55
      globeMat.emissiveIntensity = 0.35 + th.lightsOn * 2.1
      hubCapMat.emissiveIntensity = 0.35 + th.lightsOn * 1.65
      gondolaWindowMat.emissiveIntensity = 0.3 + th.lightsOn * 1.4
      for (const bm of boothEmissiveMats) bm.emissiveIntensity = 0.22 + th.lightsOn * 1.25
      for (const h of lampHalos) h.material.opacity = th.lightsOn * 0.7
      wheelHaloMat.opacity = th.lightsOn * 0.44

      fireworksEnabled = th.fireworksOn
      fwPoints.visible = fireworksEnabled > 0.05
      if (!fwPoints.visible) {
        for (const b of bursts) b.flashSprite.material.opacity = 0
        oceanUniforms.uFireworkFlash.value = 0
      }

      const showPelicans = key === 'day' || key === 'dusk'
      for (const pel of pelicans) pel.group.visible = showPelicans
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

    // =========================================================================
    // 14. RESIZE OBSERVER (CACHED DIMENSIONS, ZERO LAYOUT THRASHING IN rAF)
    // =========================================================================
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth
      const h = Math.max(1, container.clientHeight || window.innerHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null
    ro?.observe(container)
    window.addEventListener('resize', handleResize)

    // =========================================================================
    // 15. ANIMATION LOOP (~14s CINEMATIC DRIFT + CONTINUOUS GENTLE AMBIENCE)
    // =========================================================================
    let elapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false
    const tmpColor = new THREE.Color()
    const coasterPos = new THREE.Vector3()
    const coasterLook = new THREE.Vector3()
    const camTarget = new THREE.Vector3()

    const tick = (now: number) => {
      if (destroyed || pausedRef.current) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
      lastNow = now
      elapsed += dt

      if (!hasCompleted && elapsed >= 14.0) {
        hasCompleted = true
        onCompleteRef.current?.()
      }

      skyUniforms.uTime.value = elapsed
      oceanUniforms.uTime.value = elapsed

      // Gentle Pixar cinematic camera drift (smoothly glides and breathes even after 14s)
      const drift = Math.sin(elapsed * 0.22)
      const drift2 = Math.cos(elapsed * 0.16)
      camera.position.set(
        -18.5 + drift * 5.2,
        12.4 + Math.sin(elapsed * 0.31) * 0.9,
        48.5 - drift2 * 3.8,
      )
      camTarget.set(4.5 + drift * 1.4, 9.4 + Math.sin(elapsed * 0.25) * 0.45, -10)
      camera.lookAt(camTarget)

      // Rotate Pacific Park Ferris wheel & keep gondolas level
      const wheelAngle = elapsed * 0.24
      wheelSpinner.rotation.z = wheelAngle
      for (const piv of gondolaPivots) {
        piv.rotation.z = -wheelAngle
      }

      // Animated Pacific Park LED light show (cycles festive spiral, sunburst & NYE waves)
      const patternPhase = (elapsed * 0.16) % 3
      const hueBase = (elapsed * 0.08) % 1
      for (let i = 0; i < LED_TOTAL; i++) {
        const { spoke, ring } = ledMeta[i]
        let hue = 0.1
        let sat = 0.95
        let lit = 0.62
        if (patternPhase < 1) {
          // Golden-coral-turquoise spinning spiral
          const wave = (spoke / SPOKE_COUNT + ring * 0.12 - elapsed * 0.55) % 1
          hue = ((wave < 0 ? wave + 1 : wave) * 0.58 + 0.04) % 1
          lit = 0.54 + 0.22 * Math.sin(elapsed * 4.0 + ring * 0.9)
        } else if (patternPhase < 2) {
          // Outward champagne sunburst ripple
          const pulse = Math.sin(ring * 1.1 - elapsed * 4.8)
          hue = pulse > 0 ? 0.11 : 0.52
          sat = 0.92
          lit = 0.48 + Math.max(0, pulse) * 0.34
        } else {
          // Festive rainbow twinkle
          hue = (hueBase + spoke / SPOKE_COUNT + ring * 0.07) % 1
          lit = 0.52 + 0.25 * Math.sin(elapsed * 5.5 + i * 0.7)
        }
        tmpColor.setHSL(hue, sat, lit)
        ledInst.setColorAt(i, tmpColor)
      }
      if (ledInst.instanceColor) ledInst.instanceColor.needsUpdate = true

      // Sync water reflection & wheel aura color with current dominant LED hue
      tmpColor.setHSL((hueBase + 0.08) % 1, 0.88, 0.58)
      oceanUniforms.uWheelColor.value.lerp(tmpColor, 0.08)
      wheelHaloMat.color.lerp(tmpColor, 0.08)
      wheelWarmLight.color.lerp(tmpColor, 0.08)

      // Gliding mini coaster train
      for (let c = 0; c < coasterCars.length; c++) {
        const u = (elapsed * 0.085 - c * 0.024 + 10) % 1
        const uNext = (u + 0.01) % 1
        coasterCurve.getPointAt(u, coasterPos)
        coasterCurve.getPointAt(uNext, coasterLook)
        coasterCars[c].position.copy(coasterPos).setY(coasterPos.y + 0.34)
        coasterCars[c].lookAt(coasterLook.x, coasterLook.y + 0.34, coasterLook.z)
      }

      // Gentle California ocean breeze swaying palm crowns
      for (const p of palms) {
        p.crown.rotation.z = Math.sin(elapsed * 1.05 + p.phase) * 0.065
        p.crown.rotation.x = Math.cos(elapsed * 0.85 + p.phase * 1.3) * 0.045
      }

      // 3D Fireworks update (night / dusk)
      if (fireworksEnabled > 0.05) {
        let maxFlash = 0
        let flashX = 12
        let flashHex = 0xffcc66
        const posAttr = fwGeo.attributes.position as THREE.BufferAttribute
        const colAttr = fwGeo.attributes.color as THREE.BufferAttribute

        for (let b = 0; b < FW_BURSTS; b++) {
          const burst = bursts[b]
          burst.age += dt
          const pStart = b * FW_PARTICLES_PER_BURST
          const rayStart = b * FW_RAYS_PER_BURST
          if (burst.age < 0) {
            for (let i = 0; i < FW_PARTICLES_PER_BURST; i++) {
              fwPos[(pStart + i) * 3 + 1] = -999
            }
            burst.flashSprite.material.opacity = 0
            continue
          }
          if (!burst.initialized || burst.age >= burst.life) {
            resetBurst(b)
          }

          const f = burst.age / burst.life
          const drag = burst.isWillow ? 0.968 : 0.962
          const grav = burst.isWillow ? -5.8 : -3.4
          const fade = Math.max(0, 1 - Math.pow(f, 1.6)) * fireworksEnabled

          // Soft atmospheric sky bloom (never a hard solid orb!)
          const flashOp = Math.max(0, 1 - f * 3.6) * 0.30 * fireworksEnabled
          burst.flashSprite.material.opacity = flashOp
          const flashS = 18 + f * 34
          burst.flashSprite.scale.set(flashS, flashS, 1)
          if (flashOp > maxFlash) {
            maxFlash = flashOp * 2.2
            flashX = burst.origin.x
            flashHex = burst.colorHex
          }

          const dragPow = Math.pow(drag, dt * 60)
          const trailDt = burst.isWillow ? 0.14 : 0.095
          for (let i = 0; i < FW_RAYS_PER_BURST; i++) {
            const rIdx = (rayStart + i) * 3
            fwRayVel[rIdx] *= dragPow
            fwRayVel[rIdx + 1] = fwRayVel[rIdx + 1] * dragPow + grav * dt
            fwRayVel[rIdx + 2] *= dragPow

            fwRayPos[rIdx] += fwRayVel[rIdx] * dt
            fwRayPos[rIdx + 1] += fwRayVel[rIdx + 1] * dt
            fwRayPos[rIdx + 2] += fwRayVel[rIdx + 2] * dt

            const twinkle = burst.isWillow && f > 0.4 ? 0.58 + 0.42 * Math.sin(elapsed * 22 + i * 3.1) : 1.0
            for (let tStep = 0; tStep < FW_TRAIL_STEPS; tStep++) {
              const idx = (pStart + i * FW_TRAIL_STEPS + tStep) * 3
              const lag = tStep * trailDt
              fwPos[idx] = fwRayPos[rIdx] - fwRayVel[rIdx] * lag
              fwPos[idx + 1] = fwRayPos[rIdx + 1] - fwRayVel[rIdx + 1] * lag + 0.5 * grav * lag * lag
              fwPos[idx + 2] = fwRayPos[rIdx + 2] - fwRayVel[rIdx + 2] * lag

              const trailFade = tStep === 0 ? 1.0 : tStep === 1 ? 0.56 : 0.28
              const lum = fade * twinkle * trailFade
              fwCol[idx] = fwRayCol[rIdx] * lum
              fwCol[idx + 1] = fwRayCol[rIdx + 1] * lum
              fwCol[idx + 2] = fwRayCol[rIdx + 2] * lum
            }
          }
        }
        posAttr.needsUpdate = true
        colAttr.needsUpdate = true

        oceanUniforms.uFireworkFlash.value = THREE.MathUtils.lerp(oceanUniforms.uFireworkFlash.value, maxFlash, 0.22)
        oceanUniforms.uFireworkX.value = THREE.MathUtils.lerp(oceanUniforms.uFireworkX.value, flashX, 0.15)
        tmpColor.setHex(flashHex)
        oceanUniforms.uFireworkColor.value.lerp(tmpColor, 0.2)
      }

      // Daytime gliding pelicans
      if (currentThemeKey === 'day' || currentThemeKey === 'dusk') {
        for (const pel of pelicans) {
          pel.group.position.x += pel.speed * dt
          if (pel.group.position.x > 64) pel.group.position.x = -62
          pel.group.position.y = pel.baseY + Math.sin(elapsed * 1.4 + pel.phase) * 1.1
          const flap = Math.sin(elapsed * 4.4 + pel.phase) * 0.42
          pel.rightWing.rotation.z = flap
          pel.leftWing.rotation.z = -flap
        }
      }

      // Floating golden New Year's Day confetti
      const showConfetti = isNYDRef.current && currentThemeKey === 'day'
      confettiInst.visible = showConfetti
      if (showConfetti) {
        for (let i = 0; i < CONFETTI_COUNT; i++) {
          const cf = confettiData[i]
          cf.y -= cf.vy * dt
          if (cf.y < 1) cf.y = 42
          dummy.position.set(cf.x + Math.sin(elapsed * 1.2 + cf.sway) * 1.8, cf.y, cf.z)
          dummy.rotation.set(elapsed * cf.rotSpeed, elapsed * cf.rotSpeed * 0.7, cf.sway)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          confettiInst.setMatrixAt(i, dummy.matrix)
        }
        confettiInst.instanceMatrix.needsUpdate = true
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

    return () => {
      destroyed = true
      applyThemeRef.current = null
      resumeRef.current = null
      if (rafId) cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener('resize', handleResize)
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.geometry) mesh.geometry.dispose()
        const mat = mesh.material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else if (mat) mat.dispose()
      })
      for (const t of texturesToDispose) t.dispose()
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
      data-santamonica-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
