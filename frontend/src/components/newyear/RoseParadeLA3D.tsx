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
// Deterministic PRNG & Multi-Octave Procedural Noise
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

function fbm(x: number, z: number, oct = 5): number {
  let v = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < oct; i++) {
    v += amp * noise2(x * freq, z * freq)
    freq *= 2.04
    amp *= 0.49
  }
  return v
}

function ridgeNoise(x: number, z: number, oct = 5): number {
  let v = 0
  let amp = 0.54
  let freq = 1
  let weight = 1
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise2(x * freq, z * freq) * 2 - 1)
    n = n * n * weight
    weight = Math.min(1, Math.max(0.25, n * 1.8))
    v += amp * n
    freq *= 2.07
    amp *= 0.48
  }
  return v
}

// ---------------------------------------------------------------------------
// Painterly Canvas Texture Generators (Pixar / Studio Ghibli Aesthetic)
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

/** Painterly backlit cumulus cloud texture with warm sunlit rim & soft lavender base */
function makePainterlyCloudTexture(seed: number): THREE.CanvasTexture {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)

  ctx.clearRect(0, 0, W, H)

  // Soft shadowed under-body puffs
  const puffs: Array<{ x: number; y: number; rx: number; ry: number }> = []
  for (let i = 0; i < 22; i++) {
    const t = i / 21
    const arch = Math.sin(t * Math.PI)
    const x = 75 + t * (W - 150) + (rnd() - 0.5) * 44
    const y = H * 0.64 - arch * (42 + rnd() * 34) + (rnd() - 0.5) * 18
    const rx = 36 + arch * 44 + rnd() * 24
    const ry = 22 + arch * 28 + rnd() * 14
    puffs.push({ x, y, rx, ry })
  }

  // Pass 1: Cool atmospheric lavender-periwinkle base shadow
  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y + p.ry * 0.2, p.rx * 0.1, p.x, p.y + p.ry * 0.15, p.rx)
    g.addColorStop(0, 'rgba(218, 212, 236, 0.55)')
    g.addColorStop(0.55, 'rgba(212, 218, 238, 0.28)')
    g.addColorStop(1, 'rgba(212, 218, 238, 0)')
    ctx.fillStyle = g
    ctx.save()
    ctx.translate(p.x, p.y + 8)
    ctx.scale(1, p.ry / p.rx)
    ctx.beginPath()
    ctx.arc(0, 0, p.rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Pass 2: Warm sunlit cream-ivory cloud volume
  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x - p.rx * 0.18, p.y - p.ry * 0.28, p.rx * 0.05, p.x, p.y, p.rx * 0.92)
    g.addColorStop(0, 'rgba(255, 252, 244, 0.92)')
    g.addColorStop(0.5, 'rgba(255, 245, 232, 0.62)')
    g.addColorStop(1, 'rgba(255, 240, 224, 0)')
    ctx.fillStyle = g
    ctx.save()
    ctx.translate(p.x, p.y - 4)
    ctx.scale(1, p.ry / p.rx)
    ctx.beginPath()
    ctx.arc(0, 0, p.rx * 0.94, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Pass 3: Golden-apricot sunlit upper rim highlight
  for (let i = 0; i < puffs.length; i += 2) {
    const p = puffs[i]
    const g = ctx.createRadialGradient(
      p.x - p.rx * 0.25,
      p.y - p.ry * 0.45,
      2,
      p.x - p.rx * 0.12,
      p.y - p.ry * 0.35,
      p.rx * 0.62,
    )
    g.addColorStop(0, 'rgba(255, 246, 212, 0.85)')
    g.addColorStop(0.5, 'rgba(255, 228, 178, 0.32)')
    g.addColorStop(1, 'rgba(255, 220, 165, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(p.x - p.rx * 0.12, p.y - p.ry * 0.35, p.rx * 0.62, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** Volumetric golden morning sunbeam texture */
function makeSunbeamTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, W, H)

  // Vertical fade from upper source down into the valley
  const vGrad = ctx.createLinearGradient(0, 0, 0, H)
  vGrad.addColorStop(0, 'rgba(255, 236, 178, 0)')
  vGrad.addColorStop(0.18, 'rgba(255, 236, 178, 0.9)')
  vGrad.addColorStop(0.58, 'rgba(255, 222, 146, 0.55)')
  vGrad.addColorStop(1, 'rgba(255, 206, 122, 0)')

  // Horizontal soft shaft profile with subtle internal filaments
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  const hGrad = ctx.createLinearGradient(0, 0, W, 0)
  hGrad.addColorStop(0, 'rgba(255, 240, 195, 0)')
  hGrad.addColorStop(0.28, 'rgba(255, 240, 195, 0.42)')
  hGrad.addColorStop(0.46, 'rgba(255, 248, 218, 0.85)')
  hGrad.addColorStop(0.62, 'rgba(255, 236, 185, 0.52)')
  hGrad.addColorStop(0.82, 'rgba(255, 232, 178, 0.22)')
  hGrad.addColorStop(1, 'rgba(255, 232, 178, 0)')
  ctx.fillStyle = hGrad
  ctx.fillRect(0, 0, W, H)

  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = vGrad
  ctx.fillRect(0, 0, W, H)
  ctx.restore()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * High-res 512x512 hand-painted alpha-cutout California oak / eucalyptus / jacaranda foliage cluster.
 * ZERO smooth spheres — organic leafy silhouette with dappled sunlit highlights & deep shadow clusters!
 */
function makePainterlyFoliageTexture(
  variant: 'oak' | 'jacaranda',
  seed: number,
): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)
  ctx.clearRect(0, 0, S, S)

  const shadowColors =
    variant === 'oak'
      ? ['#1c3826', '#21422c', '#284d32', '#1f3d2b']
      : ['#2b2a4a', '#35345c', '#233c34', '#3f3668']
  const midColors =
    variant === 'oak'
      ? ['#3b693c', '#4a7a42', '#335c37', '#558447', '#44723d']
      : ['#6b5ca5', '#7e6bc4', '#58744a', '#8c75d4', '#4d6b43']
  const litColors =
    variant === 'oak'
      ? ['#84a852', '#a6be5c', '#c8cf6e', '#769c4c', '#e0d67e']
      : ['#b59cf0', '#ccb8fa', '#e5d4ff', '#9cb868', '#f0c8e8']

  // Generate 7 organic sub-bough cluster centers
  const boughs: Array<{ x: number; y: number; r: number }> = [
    { x: S * 0.5, y: S * 0.44, r: 118 },
    { x: S * 0.32, y: S * 0.52, r: 96 },
    { x: S * 0.68, y: S * 0.5, r: 98 },
    { x: S * 0.42, y: S * 0.3, r: 88 },
    { x: S * 0.6, y: S * 0.32, r: 84 },
    { x: S * 0.26, y: S * 0.64, r: 70 },
    { x: S * 0.74, y: S * 0.63, r: 72 },
  ]

  const drawLeafCluster = (
    count: number,
    palette: string[],
    biasX: number,
    biasY: number,
    minLen: number,
    maxLen: number,
    alpha: number,
  ) => {
    ctx.globalAlpha = alpha
    for (let i = 0; i < count; i++) {
      const b = boughs[Math.floor(rnd() * boughs.length)]
      const ang = rnd() * Math.PI * 2
      const dist = Math.sqrt(rnd()) * b.r
      const x = b.x + Math.cos(ang) * dist + biasX
      const y = b.y + Math.sin(ang) * dist + biasY
      const len = minLen + rnd() * (maxLen - minLen)
      const wid = len * (0.42 + rnd() * 0.24)
      const rot = rnd() * Math.PI * 2
      ctx.fillStyle = palette[Math.floor(rnd() * palette.length)]
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(rot)
      ctx.beginPath()
      ctx.moveTo(-len * 0.5, 0)
      ctx.quadraticCurveTo(0, -wid, len * 0.55, 0)
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0)
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  // Pass 1: Deep shadowed interior foliage (slightly lower-right)
  drawLeafCluster(420, shadowColors, 10, 18, 18, 34, 0.94)
  // Pass 2: Rich midtone botanical leaves
  drawLeafCluster(520, midColors, 0, 2, 15, 29, 0.92)
  // Pass 3: Sunlit golden-hour rim leaves (shifted upper-left toward morning sun)
  drawLeafCluster(340, litColors, -14, -18, 12, 24, 0.88)

  // Subtle dark woody twigs peeking near the lower center
  ctx.strokeStyle = '#3b2b1e'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    ctx.beginPath()
    ctx.moveTo(S * 0.5 + (i - 1.5) * 14, S * 0.82)
    ctx.quadraticCurveTo(S * 0.5 + (i - 1.5) * 32, S * 0.65, S * 0.5 + (i - 1.5) * 58, S * 0.52)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** High-res 256x512 serrated-leaflet California palm frond alpha-cutout texture */
function makeSerratedPalmFrondTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, W, H)

  // Central golden-olive rachis stem
  const stemGrad = ctx.createLinearGradient(0, H, 0, 0)
  stemGrad.addColorStop(0, '#7c6e3a')
  stemGrad.addColorStop(0.5, '#6a8e3d')
  stemGrad.addColorStop(1, '#9ab850')
  ctx.strokeStyle = stemGrad
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(W * 0.5, H - 10)
  ctx.lineTo(W * 0.5, 16)
  ctx.stroke()

  // Individual serrated drooping leaflets along both sides of the rachis
  const pairs = 34
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1) // 0 at base, 1 at tip
    const y = H - 36 - t * (H - 58)
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI)
    const reach = (24 + env * 96) * (1 - t * 0.12)
    const droop = 18 + (1 - t) * 26
    const width = 5.5 + env * 3.8

    for (const side of [-1, 1]) {
      const tipX = W * 0.5 + side * reach
      const tipY = y - 14 + droop * 0.42

      // Sunlit side slightly warmer golden-green, shaded side richer emerald
      const lg = ctx.createLinearGradient(W * 0.5, y, tipX, tipY)
      if (side < 0) {
        lg.addColorStop(0, '#3a6b35')
        lg.addColorStop(0.55, '#689643')
        lg.addColorStop(1, '#b8cc62')
      } else {
        lg.addColorStop(0, '#2a5429')
        lg.addColorStop(0.55, '#4c7c39')
        lg.addColorStop(1, '#8ead4d')
      }
      ctx.fillStyle = lg
      ctx.beginPath()
      ctx.moveTo(W * 0.5, y + width * 0.35)
      ctx.quadraticCurveTo(W * 0.5 + side * reach * 0.55, y - 16, tipX, tipY)
      ctx.quadraticCurveTo(W * 0.5 + side * reach * 0.5, y - 4, W * 0.5, y - width * 0.45)
      ctx.closePath()
      ctx.fill()
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/**
 * 512x512 Painterly Botanical Rose, Poppy & Marigold Blanket Texture
 * Dense overlapping spiral roses with ambient occlusion & warm petal rim highlights!
 */
function makePainterlyFloralBlanketTexture(
  mode: 'crimson_poppy' | 'ivory_blush' | 'garland' | 'marigold_bouquet',
  seed: number,
): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)

  // Deep botanical shadow ground
  if (mode === 'ivory_blush') {
    ctx.fillStyle = '#f7f0ea'
  } else if (mode === 'garland') {
    ctx.fillStyle = '#143320'
  } else if (mode === 'marigold_bouquet') {
    ctx.fillStyle = '#2d3b1c'
  } else {
    ctx.fillStyle = '#380914'
  }
  ctx.fillRect(0, 0, S, S)

  // Layer 1: Soft dark foliage / petal AO pockets
  if (mode !== 'ivory_blush') {
    for (let i = 0; i < 240; i++) {
      const x = rnd() * S
      const y = rnd() * S
      const len = 14 + rnd() * 20
      ctx.fillStyle = rnd() > 0.45 ? '#1c4f2d' : '#286438'
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(rnd() * Math.PI * 2)
      ctx.beginPath()
      ctx.ellipse(0, 0, len, len * 0.42, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  // Helper to paint a layered painterly rose/poppy blossom with AO + spiral petals
  const paintRose = (
    x: number,
    y: number,
    r: number,
    deep: string,
    mid: string,
    light: string,
    rim: string,
  ) => {
    // Contact AO shadow beneath flower (delicate pearl-blush shadow for ivory swan)
    ctx.fillStyle = mode === 'ivory_blush' ? 'rgba(186, 148, 142, 0.15)' : 'rgba(20, 6, 12, 0.34)'
    ctx.beginPath()
    ctx.arc(x + r * 0.14, y + r * 0.18, r * 1.06, 0, Math.PI * 2)
    ctx.fill()

    // Outer petals (5 ruffled arcs)
    const baseRot = rnd() * Math.PI * 2
    for (let p = 0; p < 5; p++) {
      const a = baseRot + (p / 5) * Math.PI * 2
      const px = x + Math.cos(a) * r * 0.38
      const py = y + Math.sin(a) * r * 0.38
      ctx.fillStyle = p % 2 === 0 ? deep : mid
      ctx.beginPath()
      ctx.arc(px, py, r * 0.64, 0, Math.PI * 2)
      ctx.fill()
    }

    // Mid-cup petals
    for (let p = 0; p < 4; p++) {
      const a = baseRot + 0.4 + (p / 4) * Math.PI * 2
      const px = x + Math.cos(a) * r * 0.22
      const py = y + Math.sin(a) * r * 0.22
      ctx.fillStyle = light
      ctx.beginPath()
      ctx.arc(px, py, r * 0.44, 0, Math.PI * 2)
      ctx.fill()
    }

    // Center bud & sunlit upper-left petal rim highlight
    ctx.fillStyle = deep
    ctx.beginPath()
    ctx.arc(x, y, r * 0.22, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = rim
    ctx.lineWidth = Math.max(1.2, r * 0.11)
    ctx.beginPath()
    ctx.arc(x - r * 0.1, y - r * 0.1, r * 0.42, Math.PI * 0.9, Math.PI * 1.85)
    ctx.stroke()
  }

  const palettes =
    mode === 'ivory_blush'
      ? [
          ['#ead4cf', '#fbf0ec', '#fffaf7', '#ffffff'],
          ['#eedcc2', '#fcf3e4', '#fffcf5', '#ffffff'],
          ['#e8c6cf', '#fae0e6', '#fff2f5', '#ffffff'],
        ]
      : mode === 'garland'
        ? [
            ['#7c0e26', '#be183c', '#e63958', '#ffb3c1'],
            ['#9e1832', '#d62849', '#f55c78', '#ffd2db'],
            ['#b85b0c', '#e88b1a', '#f7b733', '#fff0b3'],
          ]
        : mode === 'marigold_bouquet'
          ? [
              ['#a84208', '#e67812', '#f9ae26', '#fff0a6'], // California Marigold
              ['#bd560e', '#f08e1a', '#ffc83d', '#fff7c2'], // Golden Poppy
              ['#8c112b', '#cc2042', '#f24b6a', '#ffc7d1'], // Pasadena Rose accent
              ['#b52b44', '#e8556e', '#ff8fa3', '#ffe0e8'], // Coral-blush rose
            ]
          : [
              ['#6e0a20', '#b51536', '#e03152', '#ffa6b6'],
              ['#8c112b', '#cc2042', '#f24b6a', '#ffc7d1'],
              ['#b84a0c', '#ea7b14', '#fbb02d', '#ffeaa3'], // California Poppy / Marigold
              ['#c26d18', '#f09c24', '#ffd052', '#fff6cc'],
            ]

  const count = mode === 'garland' ? 280 : 420
  for (let i = 0; i < count; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = mode === 'ivory_blush' ? 10 + rnd() * 11 : 9 + rnd() * 11
    const pal = palettes[Math.floor(rnd() * palettes.length)]
    // Tile-wrap edges so wrapS / wrapT is seamless
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (x + ox > -30 && x + ox < S + 30 && y + oy > -30 && y + oy < S + 30) {
          paintRose(x + ox, y + oy, r, pal[0], pal[1], pal[2], pal[3])
        }
      }
    }
  }

  // Extra delicate sunlit eucalyptus leaves peeking between blooms
  if (mode !== 'ivory_blush') {
    for (let i = 0; i < 95; i++) {
      const x = rnd() * S
      const y = rnd() * S
      ctx.fillStyle = rnd() > 0.5 ? '#2f7a44' : '#4d9654'
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(rnd() * Math.PI * 2)
      ctx.beginPath()
      ctx.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** Embossed Museum-Grade Gold & Crimson "2027" Pasadena Medallion Texture */
function make2027MedallionTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const cx = S / 2
  const cy = S / 2

  ctx.clearRect(0, 0, S, S)

  // Deep velvety burgundy-crimson medallion center
  const bg = ctx.createRadialGradient(cx - 24, cy - 30, 18, cx, cy, S * 0.46)
  bg.addColorStop(0, '#9c1434')
  bg.addColorStop(0.55, '#680b23')
  bg.addColorStop(1, '#360412')
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.46, 0, Math.PI * 2)
  ctx.fill()

  // Subtle Art Deco sunburst filigree lines inside the medallion
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = 'rgba(251, 198, 88, 0.16)'
  ctx.lineWidth = 2
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52)
    ctx.lineTo(Math.cos(a) * 212, Math.sin(a) * 212)
    ctx.stroke()
  }
  ctx.restore()

  // Double antique-gold filigree border rings
  const goldGrad = ctx.createLinearGradient(0, 30, 0, S - 30)
  goldGrad.addColorStop(0, '#fff7cc')
  goldGrad.addColorStop(0.35, '#f5c242')
  goldGrad.addColorStop(0.7, '#c78816')
  goldGrad.addColorStop(1, '#fae084')

  ctx.strokeStyle = goldGrad
  ctx.lineWidth = 14
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.455, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.415, 0, Math.PI * 2)
  ctx.stroke()

  // Delicate laurel/rose-bud dots around the inner ring
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2
    ctx.fillStyle = i % 2 === 0 ? '#fde68a' : '#f43f5e'
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * S * 0.435, cy + Math.sin(a) * S * 0.435, i % 2 === 0 ? 3.5 : 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Top & bottom Pasadena typography
  ctx.fillStyle = '#fde68a'
  ctx.font = 'bold 26px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PASADENA', cx, cy - 102)

  ctx.fillStyle = '#fecdd3'
  ctx.font = 'italic 22px Georgia, serif'
  ctx.fillText('Tournament of Roses', cx, cy + 104)

  // Embossed sculptural gold "2027"
  ctx.save()
  ctx.font = '900 132px Georgia, "Times New Roman", serif'
  // Drop shadow
  ctx.fillStyle = 'rgba(28, 4, 10, 0.72)'
  ctx.fillText('2027', cx + 4, cy + 10)
  // Dark bronze outline
  ctx.lineWidth = 10
  ctx.strokeStyle = '#6b3808'
  ctx.strokeText('2027', cx, cy + 4)
  // Beveled gold gradient fill
  const numGrad = ctx.createLinearGradient(0, cy - 64, 0, cy + 68)
  numGrad.addColorStop(0, '#fffdf0')
  numGrad.addColorStop(0.28, '#fde047')
  numGrad.addColorStop(0.62, '#d98a12')
  numGrad.addColorStop(1, '#fef08a')
  ctx.fillStyle = numGrad
  ctx.fillText('2027', cx, cy + 4)
  // Specular top bevel highlight
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)'
  ctx.strokeText('2027', cx, cy + 4)
  ctx.restore()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** Warm Sunlit Historic Pasadena Stucco & Travertine Texture */
function makePasadenaStuccoTexture(): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(9012)

  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0, '#f7ebd8')
  grad.addColorStop(0.65, '#ead8be')
  grad.addColorStop(1, '#d4bea0')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  // Warm Spanish-Colonial plaster mottling
  for (let i = 0; i < 420; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 4 + rnd() * 16
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255, 248, 234, 0.16)' : 'rgba(165, 135, 102, 0.12)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Subtle carved limestone courses
  ctx.strokeStyle = 'rgba(148, 120, 88, 0.24)'
  ctx.lineWidth = 2
  for (let y = 32; y < S; y += 64) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(S, y)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** Warm Sunlit Colorado Boulevard California Asphalt with Golden Sun Sheen & Rose Petals */
function makeColoradoBlvdTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(4141)

  // Warm sunlit grey-taupe California asphalt (NOT flat black!)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H)
  baseGrad.addColorStop(0, '#6a625c')
  baseGrad.addColorStop(0.18, '#595452')
  baseGrad.addColorStop(0.5, '#645d59')
  baseGrad.addColorStop(0.82, '#595452')
  baseGrad.addColorStop(1, '#6a625c')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, W, H)

  // Subtle sun-warmed mineral aggregate grain
  for (let i = 0; i < 2400; i++) {
    const lum = 76 + Math.floor(rnd() * 34)
    ctx.fillStyle = `rgba(${lum + 6},${lum + 2},${lum - 2}, 0.45)`
    ctx.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 2)
  }

  // Clean sunlit travertine-sandstone curbs along both edges
  const curbTop = ctx.createLinearGradient(0, 0, 0, 26)
  curbTop.addColorStop(0, '#f3e5cf')
  curbTop.addColorStop(0.75, '#e2cfb4')
  curbTop.addColorStop(1, '#9c8a74')
  ctx.fillStyle = curbTop
  ctx.fillRect(0, 0, W, 26)

  const curbBot = ctx.createLinearGradient(0, H - 26, 0, H)
  curbBot.addColorStop(0, '#9c8a74')
  curbBot.addColorStop(0.25, '#e2cfb4')
  curbBot.addColorStop(1, '#f3e5cf')
  ctx.fillStyle = curbBot
  ctx.fillRect(0, H - 26, W, 26)

  // Iconic subtle Pasadena Rose Parade rose-tinted centerline flanked by muted warm amber
  ctx.fillStyle = 'rgba(235, 178, 72, 0.72)'
  ctx.fillRect(0, H / 2 - 7, W, 3.5)
  ctx.fillRect(0, H / 2 + 3.5, W, 3.5)
  ctx.fillStyle = 'rgba(224, 92, 118, 0.52)'
  ctx.fillRect(0, H / 2 - 2, W, 4)

  // Soft sunlit rose petals scattered delicately near the curbs & lanes
  const petalCols = ['#e63958', '#f78fa7', '#ffd166', '#ffe4e6', '#fb7185']
  for (let i = 0; i < 140; i++) {
    const nearCurb = rnd() < 0.65
    const py = nearCurb
      ? rnd() < 0.5
        ? 30 + rnd() * 64
        : H - 94 + rnd() * 64
      : 90 + rnd() * (H - 180)
    ctx.fillStyle = petalCols[Math.floor(rnd() * petalCols.length)]
    ctx.globalAlpha = 0.72
    ctx.beginPath()
    ctx.ellipse(rnd() * W, py, 3 + rnd() * 3.5, 1.5 + rnd() * 2, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.repeat.set(16, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/** Warm Sun-Dappled Pasadena Parkland Ground Texture */
function makeParklandTexture(): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(7112)

  ctx.fillStyle = '#5c724c'
  ctx.fillRect(0, 0, S, S)

  for (let i = 0; i < 180; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 12 + rnd() * 28
    ctx.fillStyle =
      rnd() > 0.45 ? 'rgba(154, 168, 96, 0.22)' : 'rgba(54, 78, 48, 0.24)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(10, 6)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/** Organic Ringed California Palm Bark Texture */
function makePalmBarkTexture(): THREE.CanvasTexture {
  const W = 128
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#7f6249'
  ctx.fillRect(0, 0, W, H)
  for (let y = 0; y < H; y += 10) {
    ctx.fillStyle = y % 20 === 0 ? '#5c4432' : '#96765a'
    ctx.fillRect(0, y, W, 4)
    ctx.fillStyle = 'rgba(255, 232, 200, 0.18)'
    ctx.fillRect(0, y + 4, W, 2)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 6)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

// ---------------------------------------------------------------------------
// Theme Palette (Golden-Hour Pasadena Morning / Alpenglow Dusk / Starlit Night)
// ---------------------------------------------------------------------------
const THEMES = {
  day: {
    top: 0x2d74c8,
    mid: 0x7ab8e8,
    horizon: 0xfbe4b8,
    sunGlow: 0xffe8b6,
    sunStrength: 0.72,
    fog: 0xefe8da,
    fogDensity: 0.0017,
    stars: 0.0,
    moonOp: 0.0,
    sunOp: 0.94,
    sunbeamOp: 0.36,
    cloudTint: 0xffffff,
    cloudOp: 0.88,
    mistTint: 0xfff0d8,
    mistOp: 0.32,
    keyColor: 0xfff1d6,
    keyIntensity: 2.65,
    rimColor: 0xffc472,
    rimIntensity: 1.12,
    hemiSky: 0xb6dcff,
    hemiGround: 0x9c7e5c,
    hemiIntensity: 1.38,
    // Mountain shader palette (crisp sunlit ivory snow, warm ochre slopes, periwinkle canyons)
    mtnSun: 0xfff0cc,
    mtnShadow: 0x6170a6,
    mtnSnow: 0xffffff,
    mtnRock: 0xbd956e,
    mtnFoliage: 0x5c7450,
    mtnMist: 0xfaebd2,
    lampGlow: 0.2,
    lampLight: 0.15,
    floatEmissive: 0.14,
    fireworks: false,
    exposure: 1.09,
  },
  dusk: {
    top: 0x1b1e4b,
    mid: 0x7a3d6e,
    horizon: 0xff8c5a,
    sunGlow: 0xffb36b,
    sunStrength: 0.62,
    fog: 0x5f3a5c,
    fogDensity: 0.0025,
    stars: 0.45,
    moonOp: 0.45,
    sunOp: 0.48,
    sunbeamOp: 0.22,
    cloudTint: 0xffb592,
    cloudOp: 0.78,
    mistTint: 0xffa082,
    mistOp: 0.36,
    keyColor: 0xffad70,
    keyIntensity: 1.75,
    rimColor: 0xff7096,
    rimIntensity: 1.3,
    hemiSky: 0x845c96,
    hemiGround: 0x452b38,
    hemiIntensity: 0.95,
    // Alpenglow dusk mountains!
    mtnSun: 0xff9f75,
    mtnShadow: 0x3b315e,
    mtnSnow: 0xffd7cc,
    mtnRock: 0x8f575c,
    mtnFoliage: 0x3d3e4f,
    mtnMist: 0xc26e78,
    lampGlow: 0.9,
    lampLight: 1.8,
    floatEmissive: 0.38,
    fireworks: true,
    exposure: 1.08,
  },
  night: {
    top: 0x05091c,
    mid: 0x122048,
    horizon: 0x26396b,
    sunGlow: 0x3b5998,
    sunStrength: 0.12,
    fog: 0x111e3e,
    fogDensity: 0.0024,
    stars: 1.0,
    moonOp: 0.96,
    sunOp: 0.0,
    sunbeamOp: 0.0,
    cloudTint: 0x415685,
    cloudOp: 0.34,
    mistTint: 0x2e4372,
    mistOp: 0.28,
    keyColor: 0xa4c8ff,
    keyIntensity: 1.08,
    rimColor: 0xffb664,
    rimIntensity: 1.15,
    hemiSky: 0x35508e,
    hemiGround: 0x261d24,
    hemiIntensity: 0.85,
    // Moonlit snow-capped San Gabriel mountains
    mtnSun: 0x9ec2f5,
    mtnShadow: 0x141d38,
    mtnSnow: 0xd9e8ff,
    mtnRock: 0x364466,
    mtnFoliage: 0x1e2c3d,
    mtnMist: 0x1f3159,
    lampGlow: 1.0,
    lampLight: 2.5,
    floatEmissive: 0.56,
    fireworks: true,
    exposure: 1.14,
  },
} as const

type ThemeKey = keyof typeof THEMES

// ---------------------------------------------------------------------------
// Curved Colorado Boulevard Path Helper
// ---------------------------------------------------------------------------
function getBoulevardZ(x: number): number {
  return 15.0 + Math.sin(x * 0.024) * 3.0 + x * 0.01
}

function getBoulevardAngle(x: number): number {
  const dzdx = Math.cos(x * 0.024) * 3.0 * 0.024 + 0.01
  return -Math.atan2(dzdx, 1)
}

// ---------------------------------------------------------------------------
// Painterly Mountain Custom Shader Material
// ---------------------------------------------------------------------------
function createPainterlyMountainMaterial(
  snowLine: number,
  snowBlend: number,
  mistStrength: number,
  sunDir: THREE.Vector3,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color(0xffe6ba) },
      uShadowColor: { value: new THREE.Color(0x5c6696) },
      uSnowColor: { value: new THREE.Color(0xfff8ed) },
      uRockColor: { value: new THREE.Color(0xb58d68) },
      uFoliageColor: { value: new THREE.Color(0x586d4c) },
      uMistColor: { value: new THREE.Color(0xf7dfc6) },
      uSnowLine: { value: snowLine },
      uSnowBlend: { value: snowBlend },
      uMistStrength: { value: mistStrength },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElev;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vElev = position.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShadowColor;
      uniform vec3 uSnowColor;
      uniform vec3 uRockColor;
      uniform vec3 uFoliageColor;
      uniform vec3 uMistColor;
      uniform float uSnowLine;
      uniform float uSnowBlend;
      uniform float uMistStrength;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElev;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        float ndl = dot(N, L);
        // Soft painterly half-Lambert wrap for animated-film shading
        float sunLit = smoothstep(-0.22, 0.72, ndl);
        float slope = clamp(1.0 - N.y, 0.0, 1.0);

        // Foliage on lower gentler slopes, warm granite rock on steeper faces
        float rockMask = smoothstep(0.18, 0.56, slope) + smoothstep(uSnowLine * 0.55, uSnowLine * 0.95, vElev) * 0.55;
        vec3 baseCol = mix(uFoliageColor, uRockColor, clamp(rockMask, 0.0, 1.0));

        // Snow-dusted high ridges (accumulates more on flatter / sunlit high crests)
        float snowHeight = smoothstep(uSnowLine - uSnowBlend, uSnowLine + uSnowBlend, vElev + (1.0 - slope) * 5.5);
        float snowMask = snowHeight * (1.0 - smoothstep(0.62, 0.88, slope));
        baseCol = mix(baseCol, uSnowColor, clamp(snowMask, 0.0, 1.0));

        // Warm golden sunlit faces vs cool periwinkle-violet canyon shadows
        vec3 shaded = baseCol * mix(uShadowColor * 1.15, uSunColor * 1.18, sunLit);

        // Warm golden rim-light along high sunlit crests
        float rim = pow(clamp(1.0 - max(N.z, 0.0), 0.0, 1.0), 2.4) * smoothstep(0.0, 0.6, ndl);
        shaded += uSunColor * rim * 0.22;

        // Atmospheric distance & valley-floor mist
        float valleyMist = (1.0 - smoothstep(0.0, 26.0, vElev)) * 0.62;
        float distMist = clamp((-vWorldPos.z - 60.0) / 280.0, 0.0, 0.75);
        float totalMist = clamp(max(valleyMist, distMist) * uMistStrength, 0.0, 0.88);
        vec3 finalCol = mix(shaded, uMistColor, totalMist);

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  })
}

// ---------------------------------------------------------------------------
// Fractal-Displaced Mountain Range Builder
// ---------------------------------------------------------------------------
function buildMountainRangeGeometry(
  width: number,
  depth: number,
  segX: number,
  segZ: number,
  heightFn: (x: number, zNorm: number) => number,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const zNorm = (z + depth * 0.5) / depth // 0 = back, 1 = front
    const h = heightFn(x, zNorm)
    pos.setY(i, h)
  }
  geo.computeVertexNormals()
  return geo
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

    // Renderer (ACESFilmic tone mapping, DPR <= 1.35, 1.0 on Android)
    const renderer = new THREE.WebGLRenderer({
      antialias: !isAndroid,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(isAndroid ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.35))
    const initW = container.clientWidth || window.innerWidth || 1920
    const initH = Math.max(1, container.clientHeight || window.innerHeight || 1080)
    renderer.setSize(initW, initH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.04
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0xe6decb, 0.0021)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.5, 900)
    camera.position.set(-12, 11.4, 46.5)
    camera.lookAt(1, 8.2, -14)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    // Shared procedural textures
    const sunHaloTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 252, 224, 0.96)'],
        [0.16, 'rgba(255, 232, 162, 0.72)'],
        [0.45, 'rgba(255, 198, 112, 0.22)'],
        [1, 'rgba(255, 175, 85, 0)'],
      ]),
    )
    const moonGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(245, 250, 255, 0.96)'],
        [0.24, 'rgba(205, 228, 255, 0.62)'],
        [0.58, 'rgba(130, 175, 245, 0.18)'],
        [1, 'rgba(100, 145, 225, 0)'],
      ]),
    )
    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 248, 212, 1)'],
        [0.25, 'rgba(255, 202, 86, 0.76)'],
        [0.58, 'rgba(245, 134, 38, 0.24)'],
        [1, 'rgba(245, 110, 20, 0)'],
      ]),
    )
    const bokehMoteTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 252, 228, 1)'],
          [0.35, 'rgba(255, 234, 168, 0.75)'],
          [0.7, 'rgba(255, 208, 118, 0.2)'],
          [1, 'rgba(255, 190, 90, 0)'],
        ],
        64,
      ),
    )
    const mistBandTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 244, 228, 0.72)'],
          [0.48, 'rgba(255, 236, 212, 0.34)'],
          [1, 'rgba(255, 232, 205, 0)'],
        ],
        128,
      ),
    )
    const sunbeamTex = trackTex(makeSunbeamTexture())
    const cloudTexA = trackTex(makePainterlyCloudTexture(101))
    const cloudTexB = trackTex(makePainterlyCloudTexture(209))
    const oakFoliageTex = trackTex(makePainterlyFoliageTexture('oak', 331))
    const jacarandaFoliageTex = trackTex(makePainterlyFoliageTexture('jacaranda', 449))
    const palmFrondTex = trackTex(makeSerratedPalmFrondTexture())
    const palmBarkTex = trackTex(makePalmBarkTexture())
    const stuccoTex = trackTex(makePasadenaStuccoTexture())
    const roadTex = trackTex(makeColoradoBlvdTexture())
    const parklandTex = trackTex(makeParklandTexture())
    const crimsonFloralTex = trackTex(makePainterlyFloralBlanketTexture('crimson_poppy', 701))
    const ivoryFloralTex = trackTex(makePainterlyFloralBlanketTexture('ivory_blush', 809))
    const garlandFloralTex = trackTex(makePainterlyFloralBlanketTexture('garland', 919))
    const marigoldFloralTex = trackTex(makePainterlyFloralBlanketTexture('marigold_bouquet', 977))
    const medallion2027Tex = trackTex(make2027MedallionTexture())

    // -----------------------------------------------------------------------
    // 1. Lighting (Warm Golden-Hour Animated Feature Film Palette)
    // -----------------------------------------------------------------------
    const sunDir = new THREE.Vector3(-0.42, 0.32, -0.85).normalize()

    const hemiLight = new THREE.HemisphereLight(0x9ecbf5, 0x8f7254, 1.18)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xffecd0, 2.35)
    keyLight.position.set(-72, 62, 48)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xffbd69, 1.05)
    rimLight.position.set(-60, 48, -95)
    scene.add(rimLight)

    const avenueLights: THREE.PointLight[] = []
    for (const lx of [-30, 0, 30]) {
      const pl = new THREE.PointLight(0xffb452, 0.15, 52, 1.6)
      pl.position.set(lx, 9.5, getBoulevardZ(lx) - 1.5)
      scene.add(pl)
      avenueLights.push(pl)
    }

    // -----------------------------------------------------------------------
    // 2. Golden-Hour Sky Dome, Morning Sun / Moon, Stars, Painterly Clouds & Sunbeams
    // -----------------------------------------------------------------------
    const skyUniforms = {
      uTopColor: { value: new THREE.Color(0x2d74c8) },
      uMidColor: { value: new THREE.Color(0x7ab8e8) },
      uHorizonColor: { value: new THREE.Color(0xfbe4b8) },
      uSunColor: { value: new THREE.Color(0xffe8b6) },
      uSunDir: { value: sunDir.clone() },
      uSunStrength: { value: 0.72 },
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
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.14, h));
          col = mix(col, uTopColor, smoothstep(0.12, 0.44, h));
          // Luminous apricot-gold atmospheric horizon band
          float band = exp(-abs(vDir.y - 0.025) * 16.0);
          col = mix(col, uSunColor, band * 0.24 * uSunStrength);
          float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 10.0) * 0.26 * uSunStrength;
          col += uSunColor * pow(sunDot, 72.0) * 0.36 * uSunStrength;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(560, 28, 20), skyMat))

    // Morning Sun (upper-left, keeping top-right clean for clock)
    const sunMat = new THREE.SpriteMaterial({
      map: sunHaloTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    const sunSprite = new THREE.Sprite(sunMat)
    sunSprite.position.set(-148, 108, -310)
    sunSprite.scale.set(96, 96, 1)
    scene.add(sunSprite)

    // Moon for dusk/night
    const moonMat = new THREE.SpriteMaterial({
      map: moonGlowTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    const moonSprite = new THREE.Sprite(moonMat)
    moonSprite.position.set(-130, 118, -320)
    moonSprite.scale.set(46, 46, 1)
    scene.add(moonSprite)

    // Starfield for dusk/night (rich field + bright celebratory hero stars above mountains)
    const starRnd = mulberry32(202701)
    const STAR_COUNT = 520
    const starPositions = new Float32Array(STAR_COUNT * 3)
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = (starRnd() - 0.5) * Math.PI * 1.35
      const phi = 0.11 + Math.pow(starRnd(), 1.55) * 0.58
      const r = 460
      starPositions[i * 3] = Math.sin(theta) * Math.cos(phi) * r
      starPositions[i * 3 + 1] = Math.sin(phi) * r
      starPositions[i * 3 + 2] = -Math.cos(theta) * Math.cos(phi) * r
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    const starMat = new THREE.PointsMaterial({
      map: bokehMoteTex,
      color: 0xfff8eb,
      size: 4.8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    const HERO_STAR_COUNT = 72
    const heroStarPositions = new Float32Array(HERO_STAR_COUNT * 3)
    for (let i = 0; i < HERO_STAR_COUNT; i++) {
      const theta = (starRnd() - 0.5) * Math.PI * 1.1
      const phi = 0.14 + Math.pow(starRnd(), 1.45) * 0.42
      const r = 450
      heroStarPositions[i * 3] = Math.sin(theta) * Math.cos(phi) * r
      heroStarPositions[i * 3 + 1] = Math.sin(phi) * r
      heroStarPositions[i * 3 + 2] = -Math.cos(theta) * Math.cos(phi) * r
    }
    const heroStarGeo = new THREE.BufferGeometry()
    heroStarGeo.setAttribute('position', new THREE.BufferAttribute(heroStarPositions, 3))
    const heroStarMat = new THREE.PointsMaterial({
      map: bokehMoteTex,
      color: 0xfff4d6,
      size: 7.6,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    scene.add(new THREE.Points(heroStarGeo, heroStarMat))

    // Painterly backlit clouds (8 soft planes drifting lazily)
    const cloudMatA = new THREE.MeshBasicMaterial({
      map: cloudTexA,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      fog: false,
    })
    const cloudMatB = new THREE.MeshBasicMaterial({
      map: cloudTexB,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      fog: false,
    })
    const cloudEntries: Array<{ mesh: THREE.Mesh; speed: number; wrapW: number }> = []
    const cloudGeo = new THREE.PlaneGeometry(1, 0.5)
    const cloudSpecs: Array<[number, number, number, number, number, boolean]> = [
      [-145, 92, -280, 112, 0.72, true],
      [-55, 108, -310, 134, 0.56, false],
      [48, 96, -295, 108, 0.64, true],
      [150, 88, -285, 98, 0.52, false],
      [-105, 76, -245, 86, 0.84, false],
      [12, 82, -255, 94, 0.76, true],
      [115, 72, -250, 82, 0.68, true],
      [-190, 84, -270, 96, 0.6, false],
    ]
    for (const [cx, cy, cz, scale, speed, useA] of cloudSpecs) {
      const m = new THREE.Mesh(cloudGeo, useA ? cloudMatA : cloudMatB)
      m.position.set(cx, cy, cz)
      m.scale.set(scale, scale, 1)
      scene.add(m)
      cloudEntries.push({ mesh: m, speed, wrapW: 420 })
    }

    // Volumetric Golden Morning Sunbeams (6 diagonal translucent light shafts)
    const sunbeamMat = new THREE.MeshBasicMaterial({
      map: sunbeamTex,
      color: 0xffe4a8,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
    const sunbeams: Array<{ mesh: THREE.Mesh; baseX: number; phase: number }> = []
    const beamGeo = new THREE.PlaneGeometry(24, 130)
    const beamSpecs: Array<[number, number, number, number, number]> = [
      [-58, 42, -95, -0.44, 1.2],
      [-26, 46, -110, -0.42, 1.45],
      [8, 40, -88, -0.43, 1.15],
      [42, 44, -105, -0.41, 1.3],
      [-10, 34, -48, -0.45, 0.85],
      [26, 32, -42, -0.44, 0.8],
    ]
    for (let i = 0; i < beamSpecs.length; i++) {
      const [bx, by, bz, rotZ, wScale] = beamSpecs[i]
      const bm = new THREE.Mesh(beamGeo, sunbeamMat)
      bm.position.set(bx, by, bz)
      bm.rotation.z = rotZ
      bm.scale.set(wScale, 1, 1)
      scene.add(bm)
      sunbeams.push({ mesh: bm, baseX: bx, phase: i * 1.15 })
    }

    // -----------------------------------------------------------------------
    // 3. Majestic Painterly San Gabriel Mountains (3 Fractal-Displaced Ranges)
    // -----------------------------------------------------------------------
    const farMtnMat = createPainterlyMountainMaterial(36.0, 12.0, 0.88, sunDir)
    const midMtnMat = createPainterlyMountainMaterial(42.0, 10.0, 0.65, sunDir)
    const foothillMat = createPainterlyMountainMaterial(99.0, 10.0, 0.42, sunDir)
    const mountainMaterials = [farMtnMat, midMtnMat, foothillMat]

    // Range 1: High snow-dusted Mt. Baldy & Mt. Wilson peaks
    const farMtnGeo = buildMountainRangeGeometry(540, 120, 170, 34, (x, zNorm) => {
      const ridgeEnv = Math.sin(zNorm * Math.PI)
      // Iconic twin massif silhouettes (Mt. Wilson left-center, Mt. Baldy right-center)
      const peakA = Math.exp(-Math.pow((x + 68) / 72, 2)) * 56
      const peakB = Math.exp(-Math.pow((x - 54) / 82, 2)) * 64
      const peakC = Math.exp(-Math.pow((x + 175) / 68, 2)) * 44
      const peakD = Math.exp(-Math.pow((x - 175) / 74, 2)) * 46
      const spine = 18 + peakA + peakB + peakC + peakD
      const ridged = ridgeNoise(x * 0.015 + 3.1, zNorm * 2.4 + 1.2, 5) * 34
      const detail = fbm(x * 0.045, zNorm * 5.0, 4) * 9
      return Math.max(0, (spine + ridged + detail) * Math.pow(ridgeEnv, 0.72) - 4)
    })
    const farMtn = new THREE.Mesh(farMtnGeo, farMtnMat)
    farMtn.position.set(0, -2, -210)
    scene.add(farMtn)

    // Range 2: Midground sunlit rocky ridges (Sierra Madre / Eaton Canyon)
    const midMtnGeo = buildMountainRangeGeometry(440, 90, 130, 26, (x, zNorm) => {
      const ridgeEnv = Math.sin(zNorm * Math.PI)
      const massif1 = Math.exp(-Math.pow((x + 108) / 66, 2)) * 32
      const massif2 = Math.exp(-Math.pow((x - 16) / 76, 2)) * 28
      const massif3 = Math.exp(-Math.pow((x - 125) / 68, 2)) * 34
      const spine = 11 + massif1 + massif2 + massif3
      const ridged = ridgeNoise(x * 0.02 + 9.4, zNorm * 2.6 + 4.1, 4) * 20
      const detail = fbm(x * 0.06, zNorm * 4.5, 3) * 5.5
      return Math.max(0, (spine + ridged + detail) * Math.pow(ridgeEnv, 0.78) - 2.5)
    })
    const midMtn = new THREE.Mesh(midMtnGeo, midMtnMat)
    midMtn.position.set(0, -2, -138)
    scene.add(midMtn)

    // Range 3: Soft rolling Pasadena Foothills
    const foothillGeo = buildMountainRangeGeometry(340, 62, 100, 18, (x, zNorm) => {
      const ridgeEnv = Math.sin(zNorm * Math.PI)
      const rolling = fbm(x * 0.024 + 14.2, zNorm * 2.2 + 2.5, 4) * 18
      const saddle = 1 - Math.exp(-Math.pow(x / 52, 2)) * 0.35 // dip slightly in center to frame peaks
      return Math.max(0, (5 + rolling) * saddle * Math.pow(ridgeEnv, 0.85) - 1.5)
    })
    const foothill = new THREE.Mesh(foothillGeo, foothillMat)
    foothill.position.set(0, -1.8, -82)
    scene.add(foothill)

    // Soft atmospheric golden valley mist separating mountains from boulevard
    const mistMat = new THREE.SpriteMaterial({
      map: mistBandTex,
      color: 0xffe8cc,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      fog: false,
    })
    for (const [mx, my, mz, sx, sy] of [
      [-65, 10, -110, 220, 42],
      [65, 11, -118, 220, 44],
    ]) {
      const sp = new THREE.Sprite(mistMat)
      sp.position.set(mx, my, mz)
      sp.scale.set(sx, sy, 1)
      scene.add(sp)
    }

    // -----------------------------------------------------------------------
    // 4. Warm Sunlit Parkland & Curved Colorado Boulevard
    // -----------------------------------------------------------------------
    const groundMat = new THREE.MeshStandardMaterial({
      map: parklandTex,
      roughness: 0.94,
      metalness: 0.0,
    })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(360, 190), groundMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -0.15, -16)
    scene.add(ground)

    // Curved Colorado Boulevard ribbon
    const ROAD_LEN = 240
    const ROAD_SEGS = 96
    const ROAD_HALF_W = 8.4
    const roadPositions: number[] = []
    const roadUvs: number[] = []
    const roadIndices: number[] = []
    for (let i = 0; i <= ROAD_SEGS; i++) {
      const t = i / ROAD_SEGS
      const x = -ROAD_LEN * 0.5 + t * ROAD_LEN
      const bz = getBoulevardZ(x)
      roadPositions.push(x, 0.04, bz - ROAD_HALF_W)
      roadPositions.push(x, 0.04, bz + ROAD_HALF_W)
      roadUvs.push(t, 0, t, 1)
      if (i < ROAD_SEGS) {
        const b = i * 2
        roadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
      }
    }
    const roadGeo = new THREE.BufferGeometry()
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3))
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2))
    roadGeo.setIndex(roadIndices)
    roadGeo.computeVertexNormals()
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.58,
      metalness: 0.08,
    })
    scene.add(new THREE.Mesh(roadGeo, roadMat))

    // -----------------------------------------------------------------------
    // 5. Historic Pasadena Spanish-Colonial Balustrade Walls & Rose Garlands
    // -----------------------------------------------------------------------
    const stuccoMat = new THREE.MeshStandardMaterial({
      map: stuccoTex,
      roughness: 0.82,
      metalness: 0.02,
    })
    const travertineCapMat = new THREE.MeshStandardMaterial({
      color: 0xf4e6d0,
      roughness: 0.72,
      metalness: 0.04,
    })
    const garlandMat = new THREE.MeshStandardMaterial({
      map: garlandFloralTex,
      roughness: 0.85,
      metalness: 0.02,
    })

    // Build graceful curved low parapet wall & travertine coping along the far (north) curb
    const wallPoints: THREE.Vector3[] = []
    for (let x = -88; x <= 88; x += 4) {
      wallPoints.push(new THREE.Vector3(x, 0.72, getBoulevardZ(x) - ROAD_HALF_W - 1.35))
    }
    const wallCurve = new THREE.CatmullRomCurve3(wallPoints)
    const wallGeo = new THREE.TubeGeometry(wallCurve, 84, 0.52, 6, false)
    wallGeo.scale(1, 1.35, 0.72)
    scene.add(new THREE.Mesh(wallGeo, stuccoMat))

    // Travertine top coping ledge along the balustrade
    const capPoints = wallPoints.map((p) => new THREE.Vector3(p.x, 1.44, p.z))
    const capCurve = new THREE.CatmullRomCurve3(capPoints)
    const capGeo = new THREE.TubeGeometry(capCurve, 84, 0.24, 6, false)
    capGeo.scale(1, 0.45, 2.2)
    scene.add(new THREE.Mesh(capGeo, travertineCapMat))

    // Spanish-Colonial stone piers & draped crimson-rose + emerald-ivy garlands
    const pierXPositions: number[] = []
    for (let x = -80; x <= 80; x += 10) pierXPositions.push(x)

    const pierGeo = new THREE.BoxGeometry(0.95, 1.95, 0.95)
    const pierInst = new THREE.InstancedMesh(pierGeo, stuccoMat, pierXPositions.length)
    const pierCapGeo = new THREE.BoxGeometry(1.18, 0.22, 1.18)
    const pierCapInst = new THREE.InstancedMesh(pierCapGeo, travertineCapMat, pierXPositions.length)
    const urnGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0),
        new THREE.Vector2(0.28, 0.04),
        new THREE.Vector2(0.18, 0.24),
        new THREE.Vector2(0.42, 0.56),
        new THREE.Vector2(0.46, 0.72),
        new THREE.Vector2(0.36, 0.78),
      ],
      12,
    )
    const urnInst = new THREE.InstancedMesh(urnGeo, travertineCapMat, pierXPositions.length)
    const urnBloomGeo = new THREE.DodecahedronGeometry(0.42, 1)
    const urnBloomInst = new THREE.InstancedMesh(urnBloomGeo, garlandMat, pierXPositions.length)

    const dummy = new THREE.Object3D()
    for (let i = 0; i < pierXPositions.length; i++) {
      const px = pierXPositions[i]
      const pz = getBoulevardZ(px) - ROAD_HALF_W - 1.35
      const ang = getBoulevardAngle(px)
      dummy.position.set(px, 0.98, pz)
      dummy.rotation.set(0, ang, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      pierInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(px, 2.02, pz)
      dummy.updateMatrix()
      pierCapInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(px, 2.12, pz)
      dummy.updateMatrix()
      urnInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(px, 2.94, pz)
      dummy.scale.set(1.15, 0.85, 1.15)
      dummy.updateMatrix()
      urnBloomInst.setMatrixAt(i, dummy.matrix)
    }
    scene.add(pierInst, pierCapInst, urnInst, urnBloomInst)

    // Continuous draped floral garland swag along the front face of the balustrade
    const swagPts: THREE.Vector3[] = []
    for (let i = 0; i < pierXPositions.length - 1; i++) {
      const x0 = pierXPositions[i]
      const x1 = pierXPositions[i + 1]
      const steps = 6
      for (let s = 0; s < steps; s++) {
        const u = s / steps
        const x = THREE.MathUtils.lerp(x0, x1, u)
        const sag = Math.sin(u * Math.PI) * 0.62
        const z = getBoulevardZ(x) - ROAD_HALF_W - 0.86
        swagPts.push(new THREE.Vector3(x, 1.38 - sag, z))
      }
    }
    const swagCurve = new THREE.CatmullRomCurve3(swagPts)
    const swagGeo = new THREE.TubeGeometry(swagCurve, 180, 0.24, 7, false)
    scene.add(new THREE.Mesh(swagGeo, garlandMat))

    // -----------------------------------------------------------------------
    // 6. Vintage Ornate Bronze Pasadena Twin-Globe Streetlamps
    // -----------------------------------------------------------------------
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x3b332b,
      roughness: 0.42,
      metalness: 0.78,
    })
    const lampGlobeMat = new THREE.MeshStandardMaterial({
      color: 0xfff7e0,
      emissive: 0xffc864,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    })
    const lampHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    const lampXs = [-65, -45, -25, -5, 15, 35, 55, 75]
    const lampPostGeo = new THREE.CylinderGeometry(0.11, 0.24, 6.4, 10)
    const lampArmGeo = new THREE.TorusGeometry(0.68, 0.065, 6, 14, Math.PI)
    const lampGlobeGeo = new THREE.SphereGeometry(0.32, 12, 10)

    const postInst = new THREE.InstancedMesh(lampPostGeo, bronzeMat, lampXs.length)
    const armInst = new THREE.InstancedMesh(lampArmGeo, bronzeMat, lampXs.length)
    const globeInst = new THREE.InstancedMesh(lampGlobeGeo, lampGlobeMat, lampXs.length * 2)
    const lampHaloSprites: THREE.Sprite[] = []

    for (let i = 0; i < lampXs.length; i++) {
      const lx = lampXs[i]
      const lz = getBoulevardZ(lx) - ROAD_HALF_W - 2.4
      const ang = getBoulevardAngle(lx)

      dummy.position.set(lx, 3.2, lz)
      dummy.rotation.set(0, ang, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      postInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(lx, 6.15, lz)
      dummy.rotation.set(0, ang, Math.PI)
      dummy.updateMatrix()
      armInst.setMatrixAt(i, dummy.matrix)

      const cosA = Math.cos(ang)
      const sinA = Math.sin(ang)
      for (let g = 0; g < 2; g++) {
        const side = g === 0 ? -0.68 : 0.68
        const gx = lx + side * cosA
        const gz = lz - side * sinA
        dummy.position.set(gx, 6.52, gz)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        globeInst.setMatrixAt(i * 2 + g, dummy.matrix)

        const halo = new THREE.Sprite(lampHaloMat)
        halo.position.set(gx, 6.52, gz)
        halo.scale.set(3.8, 3.8, 1)
        scene.add(halo)
        lampHaloSprites.push(halo)
      }
    }
    scene.add(postInst, armInst, globeInst)

    // -----------------------------------------------------------------------
    // 7. Painterly California Foliage (ZERO Smooth Spheres!)
    //    - Alpha-cutout hand-painted Oak / Eucalyptus & Jacaranda canopies
    //    - Graceful Serrated-Leaflet California Fan Palms framing the wings
    // -----------------------------------------------------------------------
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0x5c4636,
      roughness: 0.92,
      metalness: 0.0,
    })

    // Organic curved oak/jacaranda trunk geometry
    const treeTrunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.18, 2.2, 0.08),
      new THREE.Vector3(-0.12, 4.6, -0.05),
    ])
    const treeTrunkGeo = new THREE.TubeGeometry(treeTrunkCurve, 8, 0.34, 7, false)

    const oakCanopyMat = new THREE.MeshStandardMaterial({
      map: oakFoliageTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
    })
    const jacarandaCanopyMat = new THREE.MeshStandardMaterial({
      map: jacarandaFoliageTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    })

    // Curved botanical foliage card geometry (slightly arched so it catches light dimensionally)
    const canopyCardGeo = new THREE.PlaneGeometry(8.6, 8.2, 4, 4)
    const cPos = canopyCardGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < cPos.count; i++) {
      const px = cPos.getX(i)
      const py = cPos.getY(i)
      cPos.setZ(i, -(px * px + py * py) * 0.032)
    }
    canopyCardGeo.computeVertexNormals()

    const treeRnd = mulberry32(6142)
    const treeLocations: Array<{ x: number; z: number; s: number; isJac: boolean }> = []
    // Parkland grove behind the boulevard (carefully leaving a scenic central mountain vista)
    for (let i = 0; i < 42; i++) {
      const tx = -92 + i * 4.5 + (treeRnd() - 0.5) * 2.8
      const tz = getBoulevardZ(tx) - ROAD_HALF_W - 6.8 - treeRnd() * 24
      // Keep central vista slightly lower/open so Mt. Baldy & Mt. Wilson soar above!
      const centerFactor = Math.abs(tx) < 26 ? 0.78 : 1.0
      const scale = (0.82 + treeRnd() * 0.58) * centerFactor
      treeLocations.push({ x: tx, z: tz, s: scale, isJac: i % 4 === 1 })
    }

    const trunkInst = new THREE.InstancedMesh(treeTrunkGeo, barkMat, treeLocations.length)
    const oakTrees = treeLocations.filter((t) => !t.isJac)
    const jacTrees = treeLocations.filter((t) => t.isJac)
    const CARDS_PER_TREE = 4
    const oakCardInst = new THREE.InstancedMesh(canopyCardGeo, oakCanopyMat, oakTrees.length * CARDS_PER_TREE)
    const jacCardInst = new THREE.InstancedMesh(canopyCardGeo, jacarandaCanopyMat, jacTrees.length * CARDS_PER_TREE)

    let oakIdx = 0
    let jacIdx = 0
    for (let i = 0; i < treeLocations.length; i++) {
      const t = treeLocations[i]
      const yaw = treeRnd() * Math.PI * 2
      dummy.position.set(t.x, -0.1, t.z)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(t.s, t.s, t.s)
      dummy.updateMatrix()
      trunkInst.setMatrixAt(i, dummy.matrix)

      const targetInst = t.isJac ? jacCardInst : oakCardInst
      for (let c = 0; c < CARDS_PER_TREE; c++) {
        const cYaw = yaw + (c / CARDS_PER_TREE) * Math.PI + (treeRnd() - 0.5) * 0.35
        const ox = Math.cos(cYaw) * 0.85 * t.s
        const oz = Math.sin(cYaw) * 0.85 * t.s
        const oy = (5.4 + (c % 2) * 1.15) * t.s
        dummy.position.set(t.x + ox, oy, t.z + oz)
        dummy.rotation.set((treeRnd() - 0.5) * 0.24, cYaw, (treeRnd() - 0.5) * 0.14)
        const cs = t.s * (0.9 + (c % 2) * 0.18)
        dummy.scale.set(cs, cs, cs)
        dummy.updateMatrix()
        if (t.isJac) targetInst.setMatrixAt(jacIdx++, dummy.matrix)
        else targetInst.setMatrixAt(oakIdx++, dummy.matrix)
      }
    }
    scene.add(trunkInst, oakCardInst, jacCardInst)

    // Graceful Serrated-Leaflet California Fan Palms framing left & right wings
    const palmTrunkMat = new THREE.MeshStandardMaterial({
      map: palmBarkTex,
      roughness: 0.9,
      metalness: 0.0,
    })
    const palmFrondMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.74,
      metalness: 0.02,
    })

    // Curved graceful palm trunk
    const palmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.45, 5.5, 0.15),
      new THREE.Vector3(1.15, 11.5, 0.2),
      new THREE.Vector3(1.45, 16.5, 0.0),
    ])
    const palmTrunkGeo = new THREE.TubeGeometry(palmCurve, 14, 0.32, 8, false)
    // Taper trunk smoothly from base to crown
    const ptPos = palmTrunkGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < ptPos.count; i++) {
      const y = ptPos.getY(i)
      const t = Math.min(1, Math.max(0, y / 16.5))
      const center = palmCurve.getPoint(t)
      const taper = THREE.MathUtils.lerp(1.25, 0.62, t)
      ptPos.setX(i, center.x + (ptPos.getX(i) - center.x) * taper)
      ptPos.setZ(i, center.z + (ptPos.getZ(i) - center.z) * taper)
    }
    palmTrunkGeo.computeVertexNormals()

    // Arching serrated palm frond blade geometry
    const frondGeo = new THREE.PlaneGeometry(3.1, 6.4, 3, 10)
    frondGeo.translate(0, 3.2, 0) // pivot at stem base
    const fPos = frondGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < fPos.count; i++) {
      const fy = fPos.getY(i)
      const fx = fPos.getX(i)
      const u = fy / 6.4
      // Graceful parabolic arch + gentle V-fold along leaflets
      const archZ = u * 4.4
      const archY = Math.sin(u * Math.PI * 0.72) * 2.1 - u * u * 1.35 - Math.abs(fx) * 0.14
      fPos.setXYZ(i, fx, archY, archZ)
    }
    frondGeo.computeVertexNormals()

    const palmSpecs: Array<{ x: number; z: number; hScale: number; yaw: number }> = [
      // Left cinematic wing framing
      { x: -34, z: getBoulevardZ(-34) + ROAD_HALF_W + 3.2, hScale: 1.05, yaw: 0.4 },
      { x: -24, z: getBoulevardZ(-24) - ROAD_HALF_W - 4.4, hScale: 1.15, yaw: 0.9 },
      { x: -46, z: getBoulevardZ(-46) - ROAD_HALF_W - 5.2, hScale: 1.08, yaw: 0.2 },
      { x: -60, z: getBoulevardZ(-60) - ROAD_HALF_W - 4.8, hScale: 0.98, yaw: 1.2 },
      // Right cinematic wing framing
      { x: 35, z: getBoulevardZ(35) + ROAD_HALF_W + 3.4, hScale: 1.08, yaw: 2.8 },
      { x: 25, z: getBoulevardZ(25) - ROAD_HALF_W - 4.6, hScale: 1.18, yaw: 2.3 },
      { x: 48, z: getBoulevardZ(48) - ROAD_HALF_W - 5.0, hScale: 1.04, yaw: 3.1 },
      { x: 62, z: getBoulevardZ(62) - ROAD_HALF_W - 4.5, hScale: 0.96, yaw: 2.6 },
      // Mid-distance palms peeking above parkland
      { x: -12, z: getBoulevardZ(-12) - ROAD_HALF_W - 14.0, hScale: 1.0, yaw: 0.6 },
      { x: 14, z: getBoulevardZ(14) - ROAD_HALF_W - 15.0, hScale: 1.02, yaw: 2.4 },
    ]

    const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmSpecs.length)
    const FRONDS_PER_PALM = 12
    const frondInst = new THREE.InstancedMesh(frondGeo, palmFrondMat, palmSpecs.length * FRONDS_PER_PALM)

    interface PalmCrownAnim {
      pos: THREE.Vector3
      phase: number
      amp: number
      fronds: Array<{ idx: number; yaw: number; pitch: number; scale: number }>
    }
    const palmCrowns: PalmCrownAnim[] = []
    const palmRnd = mulberry32(8821)

    for (let i = 0; i < palmSpecs.length; i++) {
      const p = palmSpecs[i]
      dummy.position.set(p.x, -0.1, p.z)
      dummy.rotation.set(0, p.yaw, 0)
      dummy.scale.set(p.hScale, p.hScale, p.hScale)
      dummy.updateMatrix()
      palmTrunkInst.setMatrixAt(i, dummy.matrix)

      // Compute world crown tip
      const localTip = new THREE.Vector3(1.45, 16.5, 0)
        .multiplyScalar(p.hScale)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw)
      const crownPos = new THREE.Vector3(p.x + localTip.x, -0.1 + localTip.y, p.z + localTip.z)

      const fronds: PalmCrownAnim['fronds'] = []
      for (let f = 0; f < FRONDS_PER_PALM; f++) {
        const tier = f < 5 ? 0 : 1
        const yaw = (f / FRONDS_PER_PALM) * Math.PI * 2 + (palmRnd() - 0.5) * 0.25
        const pitch = tier === 0 ? -0.25 + palmRnd() * 0.14 : 0.16 + palmRnd() * 0.22
        const sc = p.hScale * (0.85 + palmRnd() * 0.25)
        fronds.push({ idx: i * FRONDS_PER_PALM + f, yaw, pitch, scale: sc })
      }
      palmCrowns.push({ pos: crownPos, phase: i * 0.85, amp: 0.045 + palmRnd() * 0.025, fronds })
    }
    scene.add(palmTrunkInst, frondInst)

    // -----------------------------------------------------------------------
    // 8. Sculptural Pixar Hero Rose Parade Floats (2 Museum-Grade Floats)
    // -----------------------------------------------------------------------
    const floatFloralMats: THREE.MeshStandardMaterial[] = []

    const crimsonDeckMat = new THREE.MeshStandardMaterial({
      map: crimsonFloralTex,
      emissive: 0x3a0a16,
      emissiveIntensity: 0.1,
      roughness: 0.78,
      metalness: 0.02,
    })
    const ivorySwanMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf2,
      map: ivoryFloralTex,
      emissive: 0x6b564a,
      emissiveIntensity: 0.14,
      roughness: 0.5,
      metalness: 0.05,
    })
    const ivoryWingMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf2,
      map: ivoryFloralTex,
      emissive: 0xfff0dc,
      emissiveIntensity: 0.18,
      roughness: 0.42,
      metalness: 0.07,
    })
    const blushTrimMat = new THREE.MeshStandardMaterial({
      color: 0xffd6de,
      map: ivoryFloralTex,
      emissive: 0x7a3242,
      emissiveIntensity: 0.16,
      roughness: 0.48,
      metalness: 0.06,
    })
    const champagneGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf7da94,
      emissive: 0x6e4e14,
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.72,
    })
    const lushIvyMat = new THREE.MeshStandardMaterial({
      map: garlandFloralTex,
      emissive: 0x162e1c,
      emissiveIntensity: 0.08,
      roughness: 0.82,
      metalness: 0.02,
    })
    const antiqueGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf4c349,
      emissive: 0x704808,
      emissiveIntensity: 0.14,
      roughness: 0.34,
      metalness: 0.78,
    })
    const marigoldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x6b3a05,
      emissiveIntensity: 0.14,
      roughness: 0.56,
      metalness: 0.06,
    })
    const marigoldBouquetMat = new THREE.MeshStandardMaterial({
      map: marigoldFloralTex,
      emissive: 0x4a2408,
      emissiveIntensity: 0.14,
      roughness: 0.76,
      metalness: 0.02,
    })
    const medallionMat = new THREE.MeshStandardMaterial({
      map: medallion2027Tex,
      emissive: 0x45121c,
      emissiveIntensity: 0.16,
      roughness: 0.42,
      metalness: 0.25,
    })
    floatFloralMats.push(
      crimsonDeckMat,
      ivorySwanMat,
      ivoryWingMat,
      blushTrimMat,
      champagneGoldMat,
      lushIvyMat,
      antiqueGoldMat,
      marigoldMat,
      marigoldBouquetMat,
      medallionMat,
    )

    // Helper: Sculpted sweeping curved garden hull (NOT a rectangular box!)
    const buildSweepingFloatDeck = (length: number, width: number, height: number): THREE.Group => {
      const g = new THREE.Group()

      // Lower lush emerald-ivy & crimson-rose tapered boat-like garden skirt
      const hullShape = new THREE.Shape()
      const hl = length * 0.5
      const hw = width * 0.5
      hullShape.moveTo(-hl + 1.4, -hw)
      hullShape.lineTo(hl - 1.8, -hw)
      hullShape.quadraticCurveTo(hl + 0.4, -hw * 0.55, hl + 0.4, 0)
      hullShape.quadraticCurveTo(hl + 0.4, hw * 0.55, hl - 1.8, hw)
      hullShape.lineTo(-hl + 1.4, hw)
      hullShape.quadraticCurveTo(-hl - 0.3, hw * 0.55, -hl - 0.3, 0)
      hullShape.quadraticCurveTo(-hl - 0.3, -hw * 0.55, -hl + 1.4, -hw)

      const lowerGeo = new THREE.ExtrudeGeometry(hullShape, {
        depth: height,
        bevelEnabled: true,
        bevelThickness: 0.32,
        bevelSize: 0.28,
        bevelSegments: 3,
      })
      lowerGeo.rotateX(Math.PI / 2)
      const lowerMesh = new THREE.Mesh(lowerGeo, crimsonDeckMat)
      lowerMesh.position.y = height + 0.55
      g.add(lowerMesh)

      // Upper stepped floral garden terrace
      const upperGeo = new THREE.ExtrudeGeometry(hullShape, {
        depth: height * 0.42,
        bevelEnabled: true,
        bevelThickness: 0.22,
        bevelSize: 0.2,
        bevelSegments: 3,
      })
      upperGeo.rotateX(Math.PI / 2)
      upperGeo.scale(0.84, 1, 0.8)
      const upperMesh = new THREE.Mesh(upperGeo, lushIvyMat)
      upperMesh.position.y = height * 1.42 + 0.65
      g.add(upperMesh)

      // Sweeping antique-gold filigree rail wrapping the hull waist
      const railPts: THREE.Vector3[] = []
      const railSteps = 28
      for (let i = 0; i <= railSteps; i++) {
        const a = (i / railSteps) * Math.PI * 2
        const rx = Math.cos(a) * (hl + 0.42)
        const rz = Math.sin(a) * (hw + 0.22)
        const waveY = height + 0.68 + Math.sin(a * 4) * 0.22
        railPts.push(new THREE.Vector3(rx, waveY, rz))
      }
      const railCurve = new THREE.CatmullRomCurve3(railPts, true)
      const railMesh = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 64, 0.12, 8, true), antiqueGoldMat)
      g.add(railMesh)

      // Lower cascading ivy garland border hiding the undercarriage
      const skirtPts = railPts.map((p) => new THREE.Vector3(p.x * 1.01, 0.58, p.z * 1.02))
      const skirtCurve = new THREE.CatmullRomCurve3(skirtPts, true)
      const skirtMesh = new THREE.Mesh(new THREE.TubeGeometry(skirtCurve, 64, 0.34, 8, true), lushIvyMat)
      g.add(skirtMesh)

      return g
    }

    // ---- HERO FLOAT 1: "Golden California Swan & Rose Garden" ----
    const swanFloat = new THREE.Group()
    swanFloat.add(buildSweepingFloatDeck(14.5, 5.4, 1.55))

    // Sculpted ovoid floral swan body (LatheGeometry blanketed in ivory-blush petals)
    const swanBodyPts = [
      new THREE.Vector2(0.0, -3.4),
      new THREE.Vector2(0.85, -2.9),
      new THREE.Vector2(1.75, -1.6),
      new THREE.Vector2(2.15, 0.0),
      new THREE.Vector2(1.92, 1.6),
      new THREE.Vector2(1.25, 2.75),
      new THREE.Vector2(0.0, 3.25),
    ]
    const swanBodyGeo = new THREE.LatheGeometry(swanBodyPts, 22)
    swanBodyGeo.rotateZ(-Math.PI / 2)
    swanBodyGeo.scale(1.12, 0.86, 0.92)
    const swanBody = new THREE.Mesh(swanBodyGeo, ivorySwanMat)
    swanBody.position.set(0.2, 3.85, 0)
    swanFloat.add(swanBody)

    // Graceful S-curved sculptural floral neck (tapered TubeGeometry)
    const neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.9, 4.15, 0),
      new THREE.Vector3(4.25, 5.2, 0),
      new THREE.Vector3(3.65, 7.15, 0),
      new THREE.Vector3(4.55, 8.65, 0),
      new THREE.Vector3(5.45, 8.35, 0),
    ])
    const neckGeo = new THREE.TubeGeometry(neckCurve, 28, 0.62, 12, false)
    const nPos = neckGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < nPos.count; i++) {
      const ring = Math.floor(i / 13)
      const t = Math.min(1, ring / 28)
      const center = neckCurve.getPoint(t)
      const taper = THREE.MathUtils.lerp(1.38, 0.56, t)
      nPos.setXYZ(
        i,
        center.x + (nPos.getX(i) - center.x) * taper,
        center.y + (nPos.getY(i) - center.y) * taper,
        center.z + (nPos.getZ(i) - center.z) * taper,
      )
    }
    neckGeo.computeVertexNormals()
    swanFloat.add(new THREE.Mesh(neckGeo, ivorySwanMat))

    // Sculpted Swan Head, Golden Marigold Beak & Tiny Filigree Rose Crown
    const swanHead = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 14), ivorySwanMat)
    swanHead.scale.set(1.22, 0.95, 0.88)
    swanHead.position.set(5.48, 8.35, 0)
    swanFloat.add(swanHead)

    const beakGeo = new THREE.ConeGeometry(0.24, 0.82, 10)
    beakGeo.rotateZ(-Math.PI / 2 - 0.18)
    const swanBeak = new THREE.Mesh(beakGeo, marigoldMat)
    swanBeak.position.set(6.28, 8.2, 0)
    swanFloat.add(swanBeak)

    const crownGeo = new THREE.TorusGeometry(0.32, 0.08, 8, 16)
    crownGeo.rotateX(Math.PI / 2)
    const swanCrown = new THREE.Mesh(crownGeo, antiqueGoldMat)
    swanCrown.position.set(5.38, 8.88, 0)
    swanFloat.add(swanCrown)

    // Graceful, Slender, Arched Sculpted Floral Swan Wings (sweeping upward & backward, clear of chest/neck!)
    const outerWingShape = new THREE.Shape()
    outerWingShape.moveTo(0.35, 0.05)
    // Graceful arched leading edge sweeping upward & backward from the shoulder
    outerWingShape.bezierCurveTo(0.15, 1.35, -0.95, 3.05, -2.55, 3.75)
    outerWingShape.bezierCurveTo(-3.45, 4.15, -4.45, 4.25, -5.25, 3.95)
    // Scalloped primary & secondary feather tips curving down along the trailing edge
    outerWingShape.quadraticCurveTo(-5.05, 3.35, -4.45, 3.15)
    outerWingShape.quadraticCurveTo(-5.25, 2.78, -5.05, 2.38)
    outerWingShape.quadraticCurveTo(-4.45, 2.18, -4.05, 2.02)
    outerWingShape.quadraticCurveTo(-4.78, 1.62, -4.52, 1.25)
    outerWingShape.quadraticCurveTo(-3.95, 1.05, -3.55, 0.92)
    outerWingShape.quadraticCurveTo(-4.05, 0.55, -3.55, 0.28)
    outerWingShape.bezierCurveTo(-2.45, -0.08, -1.05, -0.14, 0.35, 0.05)

    // Delicate inner blush-rose scalloped plumage tier
    const innerPlumeShape = new THREE.Shape()
    innerPlumeShape.moveTo(0.2, 0.22)
    innerPlumeShape.bezierCurveTo(-0.05, 1.15, -0.85, 2.35, -2.1, 2.85)
    innerPlumeShape.bezierCurveTo(-2.85, 3.12, -3.65, 3.1, -4.2, 2.75)
    innerPlumeShape.quadraticCurveTo(-3.85, 2.25, -3.35, 2.05)
    innerPlumeShape.quadraticCurveTo(-3.85, 1.65, -3.45, 1.3)
    innerPlumeShape.quadraticCurveTo(-2.85, 1.05, -2.4, 0.85)
    innerPlumeShape.bezierCurveTo(-1.55, 0.35, -0.65, 0.12, 0.2, 0.22)

    const buildCurvedWingGeo = (shape: THREE.Shape, depth: number, side: number): THREE.ExtrudeGeometry => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: depth * 0.45,
        bevelSize: 0.055,
        bevelSegments: 4,
        curveSegments: 18,
      })
      geo.translate(0, 0, -depth * 0.5)
      const pos = geo.attributes.position as THREE.BufferAttribute
      const uv = geo.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i)
        const vy = pos.getY(i)
        const vz = pos.getZ(i)
        // Gently cup & flare the feathered wing outward as it arches backward and upward
        const backT = Math.max(0, -vx / 5.2)
        const upT = Math.max(0, vy / 4.2)
        const cupZ = side * (Math.sin(backT * Math.PI * 0.82) * 0.48 + upT * upT * 0.34)
        pos.setZ(i, vz + cupZ)
        // Normalize UVs so the ivory-pearl rose blanket tiles crisply and delicately
        uv.setXY(i, vx * 0.24 + 0.5, vy * 0.24 + 0.1)
      }
      geo.computeVertexNormals()
      return geo
    }

    const swanWings: Array<{ mesh: THREE.Object3D; side: number; baseRotX: number }> = []
    for (const side of [-1, 1]) {
      const wingGroup = new THREE.Group()
      wingGroup.position.set(1.35, 4.3, side * 1.28)
      wingGroup.rotation.set(side * 0.24, side * 0.14, 0.06)

      // Primary slender luminous ivory-pearl floral wing
      const outerGeo = buildCurvedWingGeo(outerWingShape, 0.09, side)
      const outerWing = new THREE.Mesh(outerGeo, ivoryWingMat)
      wingGroup.add(outerWing)

      // Delicate blush-rose scalloped inner feather tier
      const innerGeo = buildCurvedWingGeo(innerPlumeShape, 0.06, side)
      const innerWing = new THREE.Mesh(innerGeo, blushTrimMat)
      innerWing.position.set(-0.08, 0.06, side * 0.12)
      wingGroup.add(innerWing)

      // Slender champagne-gold filigree arch tracing the upper feathered wing crest
      const crestPts: THREE.Vector3[] = []
      const crestRaw: Array<[number, number]> = [
        [0.3, 0.15],
        [-0.08, 1.15],
        [-0.95, 2.45],
        [-2.25, 3.48],
        [-3.75, 4.02],
        [-5.18, 3.92],
      ]
      for (const [cx, cy] of crestRaw) {
        const backT = Math.max(0, -cx / 5.2)
        const upT = Math.max(0, cy / 4.2)
        const cz = side * (Math.sin(backT * Math.PI * 0.82) * 0.48 + upT * upT * 0.34 + 0.05)
        crestPts.push(new THREE.Vector3(cx, cy, cz))
      }
      const crestCurve = new THREE.CatmullRomCurve3(crestPts)
      const crestTrim = new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 28, 0.058, 8, false), champagneGoldMat)
      wingGroup.add(crestTrim)

      swanFloat.add(wingGroup)
      swanWings.push({ mesh: wingGroup, side, baseRotX: side * 0.24 })
    }

    // Sweeping floral tail plume & lush botanical rose-and-marigold bouquets around the swan
    const tailPlumeGeo = new THREE.ConeGeometry(1.3, 3.4, 14)
    tailPlumeGeo.rotateZ(Math.PI / 2 + 0.48)
    tailPlumeGeo.scale(1, 0.52, 0.82)
    const tailPlume = new THREE.Mesh(tailPlumeGeo, ivoryWingMat)
    tailPlume.position.set(-4.25, 4.9, 0)
    swanFloat.add(tailPlume)

    // Bumpy organic botanical blossom puff geometry (ZERO smooth lemon-like spheres!)
    const bouquetPuffGeo = new THREE.DodecahedronGeometry(0.62, 1)
    const bpPos = bouquetPuffGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < bpPos.count; i++) {
      const vx = bpPos.getX(i)
      const vy = bpPos.getY(i)
      const vz = bpPos.getZ(i)
      const bump = 0.88 + 0.24 * Math.sin(vx * 7.3 + vy * 5.9 + vz * 6.7)
      bpPos.setXYZ(i, vx * bump, vy * bump, vz * bump)
    }
    bouquetPuffGeo.computeVertexNormals()

    const bouquetRnd = mulberry32(4419)
    const addLushFloralBouquet = (
      parent: THREE.Group,
      cx: number,
      cy: number,
      cz: number,
      scale: number,
      primaryMat: THREE.MeshStandardMaterial,
      accentMat: THREE.MeshStandardMaterial,
    ) => {
      const bGroup = new THREE.Group()
      bGroup.position.set(cx, cy, cz)

      // Emerald-ivy leafy collar at the bouquet base
      for (let l = 0; l < 5; l++) {
        const a = (l / 5) * Math.PI * 2 + bouquetRnd() * 0.35
        const leaf = new THREE.Mesh(bouquetPuffGeo, lushIvyMat)
        leaf.position.set(Math.cos(a) * 0.72 * scale, -0.14 * scale, Math.sin(a) * 0.68 * scale)
        leaf.scale.set(0.75 * scale, 0.34 * scale, 0.75 * scale)
        leaf.rotation.set(0, a, 0)
        bGroup.add(leaf)
      }

      // Lush clustered rose & marigold floral crown puffs
      const puffCount = 6
      for (let p = 0; p < puffCount; p++) {
        const isCenter = p === 0
        const a = (p / (puffCount - 1)) * Math.PI * 2 + bouquetRnd() * 0.4
        const rad = isCenter ? 0 : (0.48 + bouquetRnd() * 0.22) * scale
        const px = Math.cos(a) * rad
        const pz = Math.sin(a) * rad
        const py = (isCenter ? 0.34 : 0.08 + bouquetRnd() * 0.18) * scale
        const mat = p % 2 === 0 ? primaryMat : accentMat
        const puff = new THREE.Mesh(bouquetPuffGeo, mat)
        puff.position.set(px, py, pz)
        const ps = (isCenter ? 0.86 : 0.62 + bouquetRnd() * 0.2) * scale
        puff.scale.set(ps, ps * 0.76, ps)
        puff.rotation.set(bouquetRnd() * 1.2, bouquetRnd() * Math.PI, bouquetRnd() * 1.2)
        bGroup.add(puff)
      }

      parent.add(bGroup)
    }

    // Lush textured rose-and-marigold bouquets framing the swan's bow, flanks, and stern
    const bouquetSpecs: Array<[number, number, number, number, boolean]> = [
      [4.55, 3.05, 0, 1.22, false],
      [2.65, 3.0, 1.72, 0.96, true],
      [2.65, 3.0, -1.72, 0.96, true],
      [-2.75, 3.05, 1.62, 1.04, false],
      [-2.75, 3.05, -1.62, 1.04, false],
      [-5.1, 3.15, 0, 1.12, true],
    ]
    for (const [bx, by, bz, sc, marigoldLead] of bouquetSpecs) {
      addLushFloralBouquet(
        swanFloat,
        bx,
        by,
        bz,
        sc,
        marigoldLead ? marigoldBouquetMat : crimsonDeckMat,
        marigoldLead ? crimsonDeckMat : marigoldBouquetMat,
      )
    }

    // Scalloped floral rose-and-marigold garland draped gracefully around the swan's upper terrace
    const swanGarlandPts: THREE.Vector3[] = []
    const swSteps = 40
    for (let i = 0; i <= swSteps; i++) {
      const a = (i / swSteps) * Math.PI * 2
      const gx = Math.cos(a) * 5.75
      const gz = Math.sin(a) * 2.18
      const scallop = Math.abs(Math.sin(a * 5)) * 0.36
      swanGarlandPts.push(new THREE.Vector3(gx, 2.75 + scallop, gz))
    }
    const swanGarlandCurve = new THREE.CatmullRomCurve3(swanGarlandPts, true)
    swanFloat.add(
      new THREE.Mesh(new THREE.TubeGeometry(swanGarlandCurve, 72, 0.24, 8, true), marigoldBouquetMat),
    )
    scene.add(swanFloat)

    // ---- HERO FLOAT 2: "Pasadena 2027 Golden Sunburst & Rose Arch" ----
    const archFloat = new THREE.Group()
    archFloat.add(buildSweepingFloatDeck(15.2, 5.6, 1.65))

    // Sculptural Art Deco Curved Floral Rose Archway
    const archPts: THREE.Vector3[] = []
    for (let i = 0; i <= 24; i++) {
      const a = -0.15 + (i / 24) * (Math.PI + 0.3)
      archPts.push(new THREE.Vector3(Math.cos(a) * 4.55, 3.25 + Math.sin(a) * 5.2, 0))
    }
    const archCurve = new THREE.CatmullRomCurve3(archPts)
    const archMain = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 44, 0.62, 12, false), crimsonDeckMat)
    archFloat.add(archMain)

    // Delicate inner antique-gold Art Deco trim arch
    const innerArchPts = archPts.map((p) => new THREE.Vector3(p.x * 0.87, p.y - 0.25, 0))
    const innerArchCurve = new THREE.CatmullRomCurve3(innerArchPts)
    const innerArch = new THREE.Mesh(new THREE.TubeGeometry(innerArchCurve, 40, 0.16, 8, false), antiqueGoldMat)
    archFloat.add(innerArch)

    // Regal Embossed Gold-and-Crimson "2027" Medallion (double-sided facing boulevard & camera)
    const medallionGroup = new THREE.Group()
    medallionGroup.position.set(0, 5.75, 0)
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.22, 12, 36), antiqueGoldMat)
    medallionGroup.add(bezel)

    const discGeo = new THREE.CylinderGeometry(2.26, 2.26, 0.3, 36)
    discGeo.rotateX(Math.PI / 2)
    const discMesh = new THREE.Mesh(discGeo, [antiqueGoldMat, medallionMat, medallionMat])
    medallionGroup.add(discMesh)
    archFloat.add(medallionGroup)

    // Animated Art Deco Golden Sunburst Rays radiating behind the 2027 medallion
    const sunburstGroup = new THREE.Group()
    sunburstGroup.position.set(0, 5.75, -0.35)
    const rayGeo = new THREE.ConeGeometry(0.28, 3.4, 4)
    rayGeo.translate(0, 1.7, 0)
    const rayCount = 16
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2
      const ray = new THREE.Mesh(rayGeo, antiqueGoldMat)
      ray.rotation.z = a
      const lenScale = i % 2 === 0 ? 1.18 : 0.82
      ray.scale.set(i % 2 === 0 ? 1.0 : 0.72, lenScale, 0.45)
      ray.position.set(Math.cos(a + Math.PI / 2) * 1.4, Math.sin(a + Math.PI / 2) * 1.4, 0)
      sunburstGroup.add(ray)
    }
    archFloat.add(sunburstGroup)

    // Sculpted Botanical Poppy Urns at Bow & Stern of Float 2
    for (const ux of [-5.8, 5.8]) {
      const uMesh = new THREE.Mesh(urnGeo, antiqueGoldMat)
      uMesh.position.set(ux, 2.8, 0)
      uMesh.scale.set(2.1, 2.1, 2.1)
      archFloat.add(uMesh)

      addLushFloralBouquet(archFloat, ux, 4.55, 0, 0.92, marigoldBouquetMat, crimsonDeckMat)
    }

    // Lush floral rose-garden shoulders flanking the arch base
    for (const [fx, fz] of [
      [-3.8, 1.45],
      [-3.8, -1.45],
      [3.8, 1.45],
      [3.8, -1.45],
    ]) {
      addLushFloralBouquet(archFloat, fx, 3.18, fz, 0.98, crimsonDeckMat, marigoldBouquetMat)
    }

    // 4 Delicate Animated 3D Golden Monarch Butterflies fluttering above the 2027 arch
    interface ButterflyAnim {
      group: THREE.Group
      leftWing: THREE.Mesh
      rightWing: THREE.Mesh
      basePos: THREE.Vector3
      phase: number
    }
    const butterflies: ButterflyAnim[] = []
    const bfWingGeo = new THREE.CircleGeometry(0.42, 7)
    bfWingGeo.translate(0.32, 0, 0)
    const bfMat = new THREE.MeshStandardMaterial({
      color: 0xffb703,
      emissive: 0x994d00,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.4,
    })
    const bfCoords: Array<[number, number, number]> = [
      [-2.8, 9.2, 1.2],
      [2.6, 9.6, 1.0],
      [-4.6, 6.8, 1.6],
      [4.5, 7.1, 1.5],
    ]
    for (let i = 0; i < bfCoords.length; i++) {
      const [bx, by, bz] = bfCoords[i]
      const bg = new THREE.Group()
      bg.position.set(bx, by, bz)
      const lw = new THREE.Mesh(bfWingGeo, bfMat)
      const rw = new THREE.Mesh(bfWingGeo, bfMat)
      rw.scale.x = -1
      bg.add(lw, rw)
      archFloat.add(bg)
      butterflies.push({
        group: bg,
        leftWing: lw,
        rightWing: rw,
        basePos: new THREE.Vector3(bx, by, bz),
        phase: i * 1.7,
      })
    }
    scene.add(archFloat)

    // Parade Float Movement Configuration (gliding smoothly left-to-right)
    const FLOAT_MIN_X = -56
    const FLOAT_MAX_X = 56
    const FLOAT_SPEED = isNewYearsDay ? 3.2 : 2.8
    const floats = [
      { mesh: swanFloat, x: -16, bobPhase: 0.0 },
      { mesh: archFloat, x: 18, bobPhase: 2.4 },
    ]

    // -----------------------------------------------------------------------
    // 9. Magical Depth-of-Field Drifting Rose Petals & Golden Sun-Motes
    // -----------------------------------------------------------------------
    // Custom delicately cupped 3D rose petal geometry
    const petalGeo = new THREE.PlaneGeometry(0.38, 0.28, 2, 2)
    const pPos = petalGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pPos.count; i++) {
      const px = pPos.getX(i)
      const py = pPos.getY(i)
      pPos.setZ(i, (px * px + py * py) * 1.6)
    }
    petalGeo.computeVertexNormals()

    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.02,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    })

    const PETAL_COUNT = 220
    const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_COUNT)
    const petalPalette = [
      new THREE.Color(0xe63958), // crimson rose
      new THREE.Color(0xfba3b8), // blush pink
      new THREE.Color(0xfff1e6), // warm ivory
      new THREE.Color(0xffbe3b), // California marigold
      new THREE.Color(0xf4607a), // coral rose
    ]
    const petalRnd = mulberry32(9912)
    const petalData: Array<{
      x: number
      y: number
      z: number
      vx: number
      vy: number
      rx: number
      ry: number
      rz: number
      vrx: number
      vry: number
      scale: number
      swirl: number
    }> = []

    for (let i = 0; i < PETAL_COUNT; i++) {
      petalInst.setColorAt(i, petalPalette[Math.floor(petalRnd() * petalPalette.length)])
      petalData.push({
        x: (petalRnd() - 0.5) * 96,
        y: 1.5 + petalRnd() * 24,
        z: 4 + petalRnd() * 34,
        vx: 1.1 + petalRnd() * 1.6,
        vy: -0.45 - petalRnd() * 0.55,
        rx: petalRnd() * Math.PI * 2,
        ry: petalRnd() * Math.PI * 2,
        rz: petalRnd() * Math.PI * 2,
        vrx: (petalRnd() - 0.5) * 2.4,
        vry: (petalRnd() - 0.5) * 2.6,
        scale: 0.72 + petalRnd() * 0.85,
        swirl: petalRnd() * Math.PI * 2,
      })
    }
    if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true
    scene.add(petalInst)

    // Shimmering Golden Bokeh Sun-Motes drifting lazily through the sunbeams
    const MOTE_COUNT = 160
    const motePositions = new Float32Array(MOTE_COUNT * 3)
    const moteBase = new Float32Array(MOTE_COUNT * 3)
    const motePhases = new Float32Array(MOTE_COUNT)
    for (let i = 0; i < MOTE_COUNT; i++) {
      const mx = (petalRnd() - 0.5) * 84
      const my = 2.5 + petalRnd() * 24
      const mz = -8 + petalRnd() * 44
      motePositions[i * 3] = moteBase[i * 3] = mx
      motePositions[i * 3 + 1] = moteBase[i * 3 + 1] = my
      motePositions[i * 3 + 2] = moteBase[i * 3 + 2] = mz
      motePhases[i] = petalRnd() * Math.PI * 2
    }
    const moteGeo = new THREE.BufferGeometry()
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3))
    const moteMat = new THREE.PointsMaterial({
      map: bokehMoteTex,
      color: 0xffe8a6,
      size: 1.15,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    scene.add(new THREE.Points(moteGeo, moteMat))

    // -----------------------------------------------------------------------
    // 10. Celebratory Golden & Rose Fireworks (Active in Dusk & Night)
    // -----------------------------------------------------------------------
    const FW_COUNT = 5
    const FW_SPARKS = 96
    const FW_COLORS = [0xffd86b, 0xff758f, 0xffedb3, 0xffae52, 0xffe47a]
    const fwRnd = mulberry32(202705)
    let fireworksEnabled = false

    interface FireworkSlot {
      active: boolean
      age: number
      life: number
      cooldown: number
      origin: THREE.Vector3
      dirs: Float32Array
      geo: THREE.BufferGeometry
      mat: THREE.PointsMaterial
      points: THREE.Points
      flash: THREE.Sprite
    }
    const fireworks: FireworkSlot[] = []
    for (let i = 0; i < FW_COUNT; i++) {
      const dirs = new Float32Array(FW_SPARKS * 3)
      for (let s = 0; s < FW_SPARKS; s++) {
        const u = fwRnd() * 2 - 1
        const theta = fwRnd() * Math.PI * 2
        const r = Math.sqrt(1 - u * u)
        const spd = 10 + fwRnd() * 11
        dirs[s * 3] = r * Math.cos(theta) * spd
        dirs[s * 3 + 1] = u * spd
        dirs[s * 3 + 2] = r * Math.sin(theta) * spd
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FW_SPARKS * 3), 3))
      const mat = new THREE.PointsMaterial({
        map: bokehMoteTex,
        color: 0xffd86b,
        size: 3.8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const points = new THREE.Points(geo, mat)
      points.visible = false
      scene.add(points)

      const flashMat = new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffd86b,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const flash = new THREE.Sprite(flashMat)
      flash.visible = false
      scene.add(flash)

      fireworks.push({
        active: false,
        age: 0,
        life: 2.3,
        cooldown: i * 0.45 + 0.15,
        origin: new THREE.Vector3(),
        dirs,
        geo,
        mat,
        points,
        flash,
      })
    }

    // -----------------------------------------------------------------------
    // 11. Theme Application (Day / Dusk / Night)
    // -----------------------------------------------------------------------
    const applyTheme = (p: SkyPhase) => {
      const key: ThemeKey = p === 'night' ? 'night' : p === 'dusk' ? 'dusk' : 'day'
      const th = THEMES[key]

      skyUniforms.uTopColor.value.setHex(th.top)
      skyUniforms.uMidColor.value.setHex(th.mid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uSunColor.value.setHex(th.sunGlow)
      skyUniforms.uSunStrength.value = th.sunStrength

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      starMat.opacity = th.stars
      heroStarMat.opacity = th.stars
      moonMat.opacity = th.moonOp
      sunMat.opacity = th.sunOp
      sunbeamMat.opacity = th.sunbeamOp
      cloudMatA.color.setHex(th.cloudTint)
      cloudMatB.color.setHex(th.cloudTint)
      cloudMatA.opacity = th.cloudOp
      cloudMatB.opacity = th.cloudOp * 0.92
      mistMat.color.setHex(th.mistTint)
      mistMat.opacity = th.mistOp

      keyLight.color.setHex(th.keyColor)
      keyLight.intensity = th.keyIntensity
      rimLight.color.setHex(th.rimColor)
      rimLight.intensity = th.rimIntensity
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiIntensity

      for (const mMat of mountainMaterials) {
        mMat.uniforms.uSunColor.value.setHex(th.mtnSun)
        mMat.uniforms.uShadowColor.value.setHex(th.mtnShadow)
        mMat.uniforms.uSnowColor.value.setHex(th.mtnSnow)
        mMat.uniforms.uRockColor.value.setHex(th.mtnRock)
        mMat.uniforms.uFoliageColor.value.setHex(th.mtnFoliage)
        mMat.uniforms.uMistColor.value.setHex(th.mtnMist)
      }

      lampHaloMat.opacity = th.lampGlow
      lampGlobeMat.emissiveIntensity = 0.35 + th.lampGlow * 1.4
      for (const al of avenueLights) al.intensity = th.lampLight
      for (const fm of floatFloralMats) fm.emissiveIntensity = th.floatEmissive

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
    // 12. ResizeObserver (Cached Dims — Zero Layout Thrashing)
    // -----------------------------------------------------------------------
    let cachedW = initW
    let cachedH = initH
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth || 1920
      const h = Math.max(1, container.clientHeight || window.innerHeight || 1080)
      if (w === cachedW && h === cachedH) return
      cachedW = w
      cachedH = h
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null
    ro?.observe(container)
    window.addEventListener('resize', handleResize)

    // -----------------------------------------------------------------------
    // 13. Cinematic Animation Loop (14s Gentle Drift + Scene Complete Callback)
    // -----------------------------------------------------------------------
    let destroyed = false
    let rafId = 0
    let elapsed = 0
    let sceneCompleteFired = false
    let lastNow = performance.now()
    const SCENE_DURATION = 14.0

    const crownEuler = new THREE.Euler()
    const crownQuat = new THREE.Quaternion()
    const localEuler = new THREE.Euler()
    const frondQuat = new THREE.Quaternion()

    const tick = (now: number) => {
      if (destroyed) return
      if (pausedRef.current) {
        rafId = 0
        return
      }

      const dt = Math.min((now - lastNow) / 1000, 0.05)
      lastNow = now
      elapsed += dt

      if (!sceneCompleteFired && elapsed >= SCENE_DURATION) {
        sceneCompleteFired = true
        onCompleteRef.current?.()
      }

      // Gentle 14s cinema crane drift overlooking Colorado Boulevard & San Gabriel Mountains
      const camCycle = (elapsed % (SCENE_DURATION * 2)) / SCENE_DURATION
      const camU = camCycle <= 1 ? camCycle : 2 - camCycle
      const easeU = camU * camU * (3 - 2 * camU)
      const camX = THREE.MathUtils.lerp(-12, 12, easeU)
      const camY = 11.4 + Math.sin(elapsed * 0.32) * 0.45 - easeU * 0.55
      const camZ = THREE.MathUtils.lerp(46.5, 42.5, easeU)
      camera.position.set(camX, camY, camZ)
      camera.lookAt(camX * 0.28 + 1.0, 8.2, -14)

      // Glide hero floral floats smoothly left-to-right along curved Colorado Boulevard
      for (const fl of floats) {
        fl.x += FLOAT_SPEED * dt
        if (fl.x > FLOAT_MAX_X) {
          fl.x = FLOAT_MIN_X + (fl.x - FLOAT_MAX_X)
        }
        const bz = getBoulevardZ(fl.x)
        fl.mesh.position.set(fl.x, Math.sin(elapsed * 2.0 + fl.bobPhase) * 0.07, bz)
        fl.mesh.rotation.y = getBoulevardAngle(fl.x)
      }

      // Subtle graceful breathing motion on the Hero Swan's sculpted floral wings
      for (const w of swanWings) {
        w.mesh.rotation.x = w.baseRotX + Math.sin(elapsed * 1.45) * 0.045 * w.side
      }

      // Graceful slow rotation of the Art Deco golden sunburst rays behind 2027
      sunburstGroup.rotation.z += 0.14 * dt

      // Fluttering 3D golden butterflies above the 2027 arch
      for (const bf of butterflies) {
        const flap = Math.sin(elapsed * 11 + bf.phase) * 0.65
        bf.leftWing.rotation.y = flap
        bf.rightWing.rotation.y = -flap
        bf.group.position.set(
          bf.basePos.x + Math.sin(elapsed * 1.3 + bf.phase) * 0.55,
          bf.basePos.y + Math.cos(elapsed * 1.9 + bf.phase) * 0.32,
          bf.basePos.z + Math.sin(elapsed * 1.0 + bf.phase) * 0.3,
        )
      }

      // Gentle Pasadena morning breeze swaying serrated palm crowns
      for (const pc of palmCrowns) {
        const swayZ = Math.sin(elapsed * 1.05 + pc.phase) * pc.amp
        const swayX = Math.cos(elapsed * 0.78 + pc.phase) * pc.amp * 0.55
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

      // Drift painterly backlit clouds & shimmer volumetric sunbeams
      for (const cl of cloudEntries) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > cl.wrapW * 0.5) {
          cl.mesh.position.x -= cl.wrapW
        }
      }
      for (const sb of sunbeams) {
        sb.mesh.position.x = sb.baseX + Math.sin(elapsed * 0.22 + sb.phase) * 1.8
      }

      // Drifting 3D curved rose petals
      for (let i = 0; i < PETAL_COUNT; i++) {
        const pd = petalData[i]
        pd.x += (pd.vx + Math.sin(elapsed * 1.1 + pd.swirl) * 0.75) * dt
        pd.y += (pd.vy + Math.cos(elapsed * 1.35 + pd.swirl) * 0.28) * dt
        pd.z += Math.sin(elapsed * 0.85 + pd.swirl) * 0.4 * dt
        pd.rx += pd.vrx * dt
        pd.ry += pd.vry * dt
        if (pd.x > 48) pd.x = -48
        if (pd.y < 0.6) {
          pd.y = 22 + (i % 7)
          pd.x = -44 + ((i * 11) % 88)
        }
        dummy.position.set(pd.x, pd.y, pd.z)
        dummy.rotation.set(pd.rx, pd.ry, pd.rz)
        dummy.scale.setScalar(pd.scale)
        dummy.updateMatrix()
        petalInst.setMatrixAt(i, dummy.matrix)
      }
      petalInst.instanceMatrix.needsUpdate = true

      // Shimmering golden bokeh sun-motes drifting lazily
      const mPos = moteGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < MOTE_COUNT; i++) {
        const ph = motePhases[i]
        mPos.setXYZ(
          i,
          moteBase[i * 3] + Math.sin(elapsed * 0.45 + ph) * 1.6,
          moteBase[i * 3 + 1] + Math.cos(elapsed * 0.55 + ph) * 1.1,
          moteBase[i * 3 + 2] + Math.sin(elapsed * 0.35 + ph) * 1.0,
        )
      }
      mPos.needsUpdate = true

      // Celebratory golden & rose fireworks in dusk/night
      if (fireworksEnabled) {
        for (const fw of fireworks) {
          if (!fw.active) {
            fw.cooldown -= dt
            if (fw.cooldown <= 0) {
              fw.active = true
              fw.age = 0
              fw.life = 2.2 + fwRnd() * 0.8
              fw.origin.set((fwRnd() - 0.5) * 115, 34 + fwRnd() * 20, -108 - fwRnd() * 24)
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
            fw.cooldown = 0.4 + fwRnd() * 1.1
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
              fw.origin.y + dy * t - 2.4 * fw.age * fw.age,
              fw.origin.z + dz * t,
            )
          }
          posAttr.needsUpdate = true
          fw.mat.opacity = Math.max(0, 1 - Math.pow(f, 1.45))

          const flashF = Math.max(0, 1 - fw.age * 3.4)
          fw.flash.material.opacity = flashF * 0.85
          const fs = 18 + (1 - flashF) * 26
          fw.flash.scale.set(fs, fs, 1)
        }
      }

      // Subtle warm glow pulse on vintage Pasadena streetlamp halos
      const twinkle = 0.94 + Math.sin(elapsed * 3.0) * 0.06
      for (let i = 0; i < lampHaloSprites.length; i++) {
        const s = 3.8 * (i % 2 === 0 ? twinkle : 1.88 - twinkle)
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
    // 14. Strict GPU Unmount Disposal (Zero WebGL Memory Leaks)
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
