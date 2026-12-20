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
// Deterministic PRNG & Multi-Octave Fractal Noise Helpers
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
    freq *= 2.04
    amp *= 0.5
  }
  return v
}

function ridgedFbm(x: number, z: number, oct = 4): number {
  let v = 0
  let amp = 0.52
  let freq = 1
  let weight = 1
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise2(x * freq, z * freq) * 2 - 1)
    n = n * n * weight
    weight = Math.min(1, Math.max(0.2, n * 1.6))
    v += n * amp
    freq *= 2.12
    amp *= 0.48
  }
  return v
}

// ---------------------------------------------------------------------------
// Procedural Film-Grade Canvas Textures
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

function makeStarSparkTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const half = size / 2
  const g = ctx.createRadialGradient(half, half, 0, half, half, half)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,248,232,0.88)')
  g.addColorStop(0.45, 'rgba(255,220,175,0.22)')
  g.addColorStop(1, 'rgba(255,200,150,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  ctx.strokeStyle = 'rgba(255,252,245,0.58)'
  ctx.lineWidth = 1.15
  ctx.beginPath()
  ctx.moveTo(half, size * 0.1)
  ctx.lineTo(half, size * 0.9)
  ctx.moveTo(size * 0.1, half)
  ctx.lineTo(size * 0.9, half)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function makeArtDecoConcreteTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(1935)

  // Warm weathered California poured-concrete limestone base with subtle AO gradient
  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0, '#cfc2ae')
  grad.addColorStop(0.08, '#eee5d5')
  grad.addColorStop(0.52, '#e6dac6')
  grad.addColorStop(0.92, '#d8cab4')
  grad.addColorStop(1, '#b9aa94')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  // Subtle Art Deco vertical fluted relief channels
  for (let x = 0; x < S; x += 16) {
    ctx.fillStyle = 'rgba(105, 92, 74, 0.09)'
    ctx.fillRect(x, 0, 2, S)
    ctx.fillStyle = 'rgba(255, 250, 240, 0.11)'
    ctx.fillRect(x + 2, 0, 2, S)
  }

  // Horizontal poured-concrete formwork joints with micro-bevel highlight
  for (let y = 0; y < S; y += 64) {
    ctx.fillStyle = 'rgba(92, 80, 64, 0.22)'
    ctx.fillRect(0, y, S, 2)
    ctx.fillStyle = 'rgba(255, 250, 242, 0.28)'
    ctx.fillRect(0, y + 2, S, 1.5)
  }

  // Weathered stone mottling & subtle rainwater streaks
  for (let i = 0; i < 900; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 3 + rnd() * 16
    ctx.fillStyle = rnd() > 0.48 ? 'rgba(255, 252, 244, 0.045)' : 'rgba(120, 104, 82, 0.048)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 65; i++) {
    const x = rnd() * S
    const y = rnd() * S * 0.4
    const h = 30 + rnd() * 90
    ctx.fillStyle = 'rgba(98, 86, 70, 0.04)'
    ctx.fillRect(x, y, 2 + rnd() * 3, h)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeVerdigrisCopperTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(2026)

  // Authentic aged Griffith Observatory verdigris copper patina
  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0, '#7cc6b6')
  grad.addColorStop(0.28, '#55a294')
  grad.addColorStop(0.68, '#387d73')
  grad.addColorStop(1, '#22524c')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  // Natural oxidation mottling (turquoise patina + warm bronze undertones)
  for (let i = 0; i < 650; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 5 + rnd() * 24
    const pick = rnd()
    ctx.fillStyle =
      pick < 0.44
        ? 'rgba(154, 224, 208, 0.095)'
        : pick < 0.78
          ? 'rgba(26, 76, 72, 0.12)'
          : 'rgba(148, 108, 66, 0.075)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Crisp standing-seam copper dome ribs
  const ribs = 28
  for (let i = 0; i < ribs; i++) {
    const x = (i / ribs) * S
    ctx.fillStyle = 'rgba(14, 42, 39, 0.48)'
    ctx.fillRect(x, 0, 2.5, S)
    ctx.fillStyle = 'rgba(186, 240, 226, 0.3)'
    ctx.fillRect(x + 2.5, 0, 1.8, S)
  }

  // Horizontal copper sheet lock-seams
  for (let y = 56; y < S; y += 68) {
    ctx.fillStyle = 'rgba(16, 48, 44, 0.25)'
    ctx.fillRect(0, y, S, 2)
    ctx.fillStyle = 'rgba(176, 232, 220, 0.14)'
    ctx.fillRect(0, y + 2, S, 1.2)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Recessed warm-amber Art Deco Observatory interior window texture:
 * darker shadowed ceiling at top, rich honey-gold interior glow below,
 * subtle interior warm chandelier depth — NEVER a flat uniform yellow box!
 */
function makeObsWindowTexture(): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!

  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0.0, '#2a180c')
  g.addColorStop(0.22, '#693a14')
  g.addColorStop(0.48, '#c77c2e')
  g.addColorStop(0.76, '#f6bd63')
  g.addColorStop(0.92, '#ffdfa0')
  g.addColorStop(1.0, '#d89a44')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)

  // Soft interior chandelier / gallery lamp hotspots
  const g1 = ctx.createRadialGradient(S * 0.5, S * 0.68, 4, S * 0.5, S * 0.68, S * 0.44)
  g1.addColorStop(0, 'rgba(255, 246, 212, 0.72)')
  g1.addColorStop(0.45, 'rgba(255, 198, 108, 0.28)')
  g1.addColorStop(1, 'rgba(120, 62, 18, 0)')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, S, S)

  // Subtle recessed edge vignette (deep bronze jamb shadow)
  const vig = ctx.createLinearGradient(0, 0, S, 0)
  vig.addColorStop(0, 'rgba(24, 14, 8, 0.62)')
  vig.addColorStop(0.14, 'rgba(24, 14, 8, 0.08)')
  vig.addColorStop(0.86, 'rgba(24, 14, 8, 0.08)')
  vig.addColorStop(1, 'rgba(24, 14, 8, 0.62)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, S, S)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Dry Southern California Santa Monica Mountains chaparral & granite texture:
 * muted dusty sage, ochre earth, sandstone strata, dark canyon crevices — NO bright toy green!
 */
function makeChaparralTerrainTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(818)

  const bg = ctx.createLinearGradient(0, 0, S, S)
  bg.addColorStop(0, '#5a5543')
  bg.addColorStop(0.38, '#4a4d3c')
  bg.addColorStop(0.72, '#645946')
  bg.addColorStop(1, '#3c3e33')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, S, S)

  // Granite / sandstone rocky strata streaks
  for (let i = 0; i < 180; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const w = 22 + rnd() * 75
    const h = 3 + rnd() * 9
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((rnd() - 0.5) * 0.55)
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(138, 122, 98, 0.14)' : 'rgba(54, 48, 42, 0.16)'
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.restore()
  }

  // Organic dry chaparral scrub & arroyo earth stipple
  const palette = [
    'rgba(92, 96, 72, 0.24)', // dusty coastal sage
    'rgba(74, 78, 58, 0.28)', // deep chaparral olive
    'rgba(128, 112, 84, 0.22)', // dry California ochre earth
    'rgba(52, 50, 46, 0.28)', // dark granite crevice
    'rgba(112, 96, 78, 0.18)', // warm sandstone dust
    'rgba(66, 70, 56, 0.24)', // muted hillside scrub
  ]
  for (let i = 0; i < 2400; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const rx = 2.5 + rnd() * 11
    const ry = 2 + rnd() * 7
    ctx.fillStyle = palette[Math.floor(rnd() * palette.length)]
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(8, 8)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Painterly alpha-cutout California chaparral sagebrush tuft card (replaces plastic balls!)
 */
function makeChaparralCardTexture(size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(4109)

  // Subtle woody stems radiating from base
  ctx.strokeStyle = 'rgba(58, 48, 38, 0.82)'
  for (let i = 0; i < 11; i++) {
    const ang = -Math.PI * 0.85 + (i / 10) * Math.PI * 0.7 + (rnd() - 0.5) * 0.15
    const len = size * (0.28 + rnd() * 0.34)
    ctx.lineWidth = 2 + rnd() * 2.5
    ctx.beginPath()
    ctx.moveTo(size * 0.5 + (rnd() - 0.5) * 24, size * 0.94)
    ctx.quadraticCurveTo(
      size * 0.5 + Math.cos(ang) * len * 0.5,
      size * 0.94 + Math.sin(ang) * len * 0.5,
      size * 0.5 + Math.cos(ang) * len,
      size * 0.94 + Math.sin(ang) * len,
    )
    ctx.stroke()
  }

  // Layered painterly foliage dabs (muted California coastal sage & dry olive)
  const leafPalette = [
    '#3b4232',
    '#4c543e',
    '#5c6148',
    '#6d6b50',
    '#444a3a',
    '#7c7558',
  ]
  for (let i = 0; i < 240; i++) {
    const t = rnd()
    const ang = -Math.PI * 0.94 + t * Math.PI * 0.88
    const dist = (0.12 + Math.pow(rnd(), 0.72) * 0.38) * size
    const cx = size * 0.5 + Math.cos(ang) * dist * 1.12
    const cy = size * 0.88 + Math.sin(ang) * dist * 0.88
    if (cy > size * 0.96 || cy < size * 0.12) continue
    const rx = 5 + rnd() * 14
    const ry = 3.5 + rnd() * 9
    const col = leafPalette[Math.floor(rnd() * leafPalette.length)]
    ctx.fillStyle = col
    ctx.globalAlpha = 0.78 + rnd() * 0.22
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Painterly alpha-cutout slender Mediterranean Cypress silhouette texture
 */
function makeCypressCardTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(9901)

  // Slender dark trunk at base
  ctx.fillStyle = '#3b3028'
  ctx.fillRect(W * 0.46, H * 0.74, W * 0.08, H * 0.25)

  // Irregular organic flame-shaped cypress needle clusters
  const greens = ['#1f2d25', '#293a2e', '#344737', '#3f523e', '#24332a']
  for (let i = 0; i < 380; i++) {
    const u = rnd() // 0 = tip, 1 = bottom of crown
    const y = H * (0.05 + u * 0.82)
    // Tapered columnar flame silhouette
    const profile = Math.sin(Math.pow(u, 0.72) * Math.PI) * (0.34 + 0.12 * Math.sin(u * 14))
    const spread = W * profile
    const x = W * 0.5 + (rnd() - 0.5) * 2 * spread
    const rx = 7 + (1 - Math.abs(u - 0.5)) * 16 * (0.5 + rnd() * 0.7)
    const ry = 9 + rnd() * 15
    ctx.fillStyle = greens[Math.floor(rnd() * greens.length)]
    ctx.globalAlpha = 0.85 + rnd() * 0.15
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, (rnd() - 0.5) * 0.6, 0, Math.PI * 2)
    ctx.fill()
  }
  // Subtle sunlit warm rim dabs on upper-left edge
  for (let i = 0; i < 45; i++) {
    const u = 0.08 + rnd() * 0.62
    const y = H * (0.05 + u * 0.82)
    const profile = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.34
    const x = W * 0.5 - W * profile * (0.4 + rnd() * 0.5)
    ctx.fillStyle = 'rgba(116, 128, 92, 0.42)'
    ctx.beginPath()
    ctx.ellipse(x, y, 5 + rnd() * 7, 7 + rnd() * 9, -0.3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Painterly alpha-cutout California Palm frond with individual feathered leaflets
 */
function makePalmFrondTexture(size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(7712)

  // Central rachis stem
  ctx.strokeStyle = '#38462c'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(size * 0.5, size * 0.98)
  ctx.lineTo(size * 0.5, size * 0.06)
  ctx.stroke()

  // Feathered leaflets radiating on both sides
  const leafletCount = 30
  for (let i = 0; i < leafletCount; i++) {
    const t = i / (leafletCount - 1) // 0 = base, 1 = tip
    const y = size * (0.94 - t * 0.86)
    const env = Math.sin(Math.pow(t, 0.65) * Math.PI)
    const len = size * (0.14 + env * 0.36)
    const droop = size * (0.04 + (1 - t) * 0.05)

    for (const side of [-1, 1]) {
      ctx.strokeStyle = i % 3 === 0 ? '#3f5233' : '#2a3b24'
      ctx.lineWidth = 2.4 + env * 2.2
      ctx.beginPath()
      ctx.moveTo(size * 0.5, y)
      const tipX = size * 0.5 + side * len * (0.92 + rnd() * 0.14)
      const tipY = y - size * 0.04 + droop * (0.7 + rnd() * 0.5)
      ctx.quadraticCurveTo(size * 0.5 + side * len * 0.55, y - size * 0.05, tipX, tipY)
      ctx.stroke()
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Backlit wispy California cirrus/stratus cloud streak texture
 */
function makeWispyCloudTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 192
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(5510)

  for (let i = 0; i < 28; i++) {
    const t = i / 27
    const cx = W * (0.14 + t * 0.72 + (rnd() - 0.5) * 0.08)
    const cy = H * (0.48 + (rnd() - 0.5) * 0.22 - Math.sin(t * Math.PI) * 0.08)
    const rx = W * (0.09 + Math.sin(t * Math.PI) * 0.14 + rnd() * 0.06)
    const ry = H * (0.11 + rnd() * 0.12)
    const g = ctx.createRadialGradient(cx, cy + ry * 0.18, ry * 0.08, cx, cy, rx)
    g.addColorStop(0, 'rgba(255, 244, 236, 0.52)')
    g.addColorStop(0.45, 'rgba(255, 224, 210, 0.24)')
    g.addColorStop(1, 'rgba(240, 200, 195, 0)')
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(1, ry / rx)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Subtle corrugated white sheet-metal texture for authentic HOLLYWOOD Sign letters
 */
function makeCorrugatedSignTexture(): THREE.CanvasTexture {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#f8f5ef'
  ctx.fillRect(0, 0, S, S)
  for (let x = 0; x < S; x += 6) {
    ctx.fillStyle = 'rgba(175, 170, 162, 0.22)'
    ctx.fillRect(x, 0, 2, S)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.fillRect(x + 2, 0, 2, S)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 2)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------
/** Crossed 2-plane alpha-cutout card with upward-biased normals for lush soft lighting */
function buildCrossedCardGeometry(w: number, h: number): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(w, h)
  p1.translate(0, h * 0.48, 0)
  const p2 = new THREE.PlaneGeometry(w, h)
  p2.rotateY(Math.PI * 0.5)
  p2.translate(0, h * 0.48, 0)

  const pos1 = p1.attributes.position.array as Float32Array
  const pos2 = p2.attributes.position.array as Float32Array
  const uv1 = p1.attributes.uv.array as Float32Array
  const uv2 = p2.attributes.uv.array as Float32Array
  const idx1 = p1.index!.array
  const idx2 = p2.index!.array

  const positions = new Float32Array(pos1.length + pos2.length)
  positions.set(pos1, 0)
  positions.set(pos2, pos1.length)

  const uvs = new Float32Array(uv1.length + uv2.length)
  uvs.set(uv1, 0)
  uvs.set(uv2, uv1.length)

  const vCount1 = pos1.length / 3
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    normals[i] = 0
    normals[i + 1] = 0.85
    normals[i + 2] = 0.52
  }

  const indices = new Uint16Array(idx1.length + idx2.length)
  indices.set(idx1, 0)
  for (let i = 0; i < idx2.length; i++) {
    indices[idx1.length + i] = idx2[i] + vCount1
  }

  p1.dispose()
  p2.dispose()

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(new THREE.BufferAttribute(indices, 1))
  return geo
}

/** Gracefully arched California palm frond geometry */
function buildArchedFrondGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.65, 5.2, 2, 7)
  // Shift base to origin (y from 0 to 5.2)
  geo.translate(0, 2.6, 0)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const t = y / 5.2
    // Parabolic outward arch & natural tip droop along Z, subtle V-crease along X
    const archY = Math.sin(t * Math.PI * 0.78) * 1.35 - t * t * 1.15
    const forwardZ = t * 4.8
    const vFold = Math.abs(x) * 0.22 * (1 - t * 0.3)
    pos.setXYZ(i, x * (0.65 + Math.sin(t * Math.PI) * 0.55), archY - vFold, forwardZ)
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Historically proportioned slender 3D HOLLYWOOD Sign letter geometry
 * (tall, slim sheet-metal strokes, never chunky billboard blocks!)
 */
function buildHollywoodLetter(
  char: string,
  letterMat: THREE.Material,
): { group: THREE.Group; width: number } {
  const g = new THREE.Group()
  const H = 4.65
  const W = char === 'W' ? 3.55 : char === 'O' ? 2.85 : char === 'D' ? 2.75 : 2.52
  const T = 0.46
  const D = 0.16

  const addBar = (x: number, y: number, w: number, h: number, rotZ = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, D), letterMat)
    m.position.set(x, y, 0)
    m.rotation.z = rotZ
    g.add(m)
  }

  const extrudeOpts: THREE.ExtrudeGeometryOptions = {
    depth: D,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 16,
  }

  switch (char) {
    case 'H':
      addBar(-W * 0.38, 0, T, H)
      addBar(W * 0.38, 0, T, H)
      addBar(0, 0.08, W * 0.76, T * 0.9)
      break
    case 'O': {
      const rx = W * 0.48
      const ry = H * 0.5
      const shape = new THREE.Shape()
      shape.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0)
      const hole = new THREE.Path()
      hole.absellipse(0, 0, rx - T, ry - T, 0, Math.PI * 2, true, 0)
      shape.holes.push(hole)
      const geo = new THREE.ExtrudeGeometry(shape, extrudeOpts)
      geo.translate(0, 0, -D * 0.5)
      g.add(new THREE.Mesh(geo, letterMat))
      break
    }
    case 'L':
      addBar(-W * 0.34, 0, T, H)
      addBar(0.08, -H * 0.45, W * 0.84, T)
      break
    case 'Y':
      addBar(0, -H * 0.24, T, H * 0.54)
      addBar(-W * 0.22, H * 0.22, T * 0.94, H * 0.55, 0.42)
      addBar(W * 0.22, H * 0.22, T * 0.94, H * 0.55, -0.42)
      break
    case 'W':
      addBar(-W * 0.39, 0, T * 0.88, H, 0.1)
      addBar(-W * 0.13, -0.1, T * 0.86, H * 0.94, -0.15)
      addBar(W * 0.13, -0.1, T * 0.86, H * 0.94, 0.15)
      addBar(W * 0.39, 0, T * 0.88, H, -0.1)
      break
    case 'D': {
      const hh = H * 0.5
      const hw = W * 0.48
      const shape = new THREE.Shape()
      shape.moveTo(-hw, -hh)
      shape.lineTo(hw * 0.04, -hh)
      shape.bezierCurveTo(hw * 1.12, -hh, hw * 1.12, hh, hw * 0.04, hh)
      shape.lineTo(-hw, hh)
      shape.closePath()

      const hole = new THREE.Path()
      const ih = hh - T
      hole.moveTo(-hw + T, -ih)
      hole.lineTo(hw * 0.02, -ih)
      hole.bezierCurveTo(hw * 0.7, -ih, hw * 0.7, ih, hw * 0.02, ih)
      hole.lineTo(-hw + T, ih)
      hole.closePath()
      shape.holes.push(hole)

      const geo = new THREE.ExtrudeGeometry(shape, extrudeOpts)
      geo.translate(0, 0, -D * 0.5)
      g.add(new THREE.Mesh(geo, letterMat))
      break
    }
  }

  return { group: g, width: W }
}

// ---------------------------------------------------------------------------
// Cinematic La La Land / California Theme Palettes
// ---------------------------------------------------------------------------
interface ThemePalette {
  skyTop: number
  skyMid: number
  skyHorizon: number
  horizonGlow: number
  fog: number
  fogDensity: number
  mistColor: number
  mistOpacity: number
  terrainTint: number
  keyColor: number
  keyIntensity: number
  fillColor: number
  fillIntensity: number
  rimColor: number
  rimIntensity: number
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  starOpacity: number
  nightMix: number
  basinHaze: number
  searchlightOpacity: number
  fireworkWeight: number
  windowEmissive: number
  signEmissive: number
  lampOpacity: number
  cloudOpacity: number
  cloudColor: number
  celestialOpacity: number
  isDay: boolean
}

const THEMES: Record<'night' | 'dusk' | 'day', ThemePalette> = {
  night: {
    skyTop: 0x07091e, // Deep velvety twilight indigo zenith
    skyMid: 0x24164a, // Rich La La Land royal plum-violet
    skyHorizon: 0x763464, // Luminous warm magenta-plum twilight band
    horizonGlow: 0xee8a62, // Residual California peach-coral horizon glow
    fog: 0x1a1434,
    fogDensity: 0.0029,
    mistColor: 0x523468,
    mistOpacity: 0.24,
    terrainTint: 0x8a87a0,
    keyColor: 0xa4baff,
    keyIntensity: 1.05,
    fillColor: 0xffa76c,
    fillIntensity: 0.72,
    rimColor: 0xf088aa,
    rimIntensity: 1.12,
    hemiSky: 0x443a7a,
    hemiGround: 0x3b2622,
    hemiIntensity: 0.92,
    starOpacity: 0.95,
    nightMix: 1.0,
    basinHaze: 0x261a44,
    searchlightOpacity: 0.26,
    fireworkWeight: 1.0,
    windowEmissive: 1.35,
    signEmissive: 0.85,
    lampOpacity: 0.86,
    cloudOpacity: 0.22,
    cloudColor: 0x9c6684,
    celestialOpacity: 0.86,
    isDay: false,
  },
  dusk: {
    skyTop: 0x151a48, // Magic-hour indigo zenith
    skyMid: 0x6b2f6c, // Rich plum-violet mid-sky
    skyHorizon: 0xeb785e, // Warm coral-peach California horizon
    horizonGlow: 0xffc670, // Luminous golden-peach sunset residual
    fog: 0x4a2a4f,
    fogDensity: 0.0027,
    mistColor: 0xd47876,
    mistOpacity: 0.28,
    terrainTint: 0xa89296,
    keyColor: 0xffb67e,
    keyIntensity: 1.48,
    fillColor: 0x8c7ed4,
    fillIntensity: 0.88,
    rimColor: 0xff9466,
    rimIntensity: 1.28,
    hemiSky: 0x8f598d,
    hemiGround: 0x54382c,
    hemiIntensity: 1.12,
    starOpacity: 0.58,
    nightMix: 0.88,
    basinHaze: 0x5d3556,
    searchlightOpacity: 0.22,
    fireworkWeight: 0.9,
    windowEmissive: 1.18,
    signEmissive: 0.74,
    lampOpacity: 0.78,
    cloudOpacity: 0.58,
    cloudColor: 0xffb296,
    celestialOpacity: 0.72,
    isDay: false,
  },
  day: {
    skyTop: 0x246eb9, // Crisp sunlit California azure
    skyMid: 0x6ab2e6,
    skyHorizon: 0xe6eff6,
    horizonGlow: 0xffe8be, // Warm golden-hour coastal sunlit glow
    fog: 0xa8cbe4,
    fogDensity: 0.0021,
    mistColor: 0xd8e8f4,
    mistOpacity: 0.22,
    terrainTint: 0xd4ccb8,
    keyColor: 0xfff0d0,
    keyIntensity: 2.35,
    fillColor: 0x98c6f2,
    fillIntensity: 0.95,
    rimColor: 0xffe2b0,
    rimIntensity: 0.75,
    hemiSky: 0x8cc6f2,
    hemiGround: 0x8a795c,
    hemiIntensity: 1.42,
    starOpacity: 0.0,
    nightMix: 0.0,
    basinHaze: 0xb2cde0,
    searchlightOpacity: 0.0,
    fireworkWeight: 0.0,
    windowEmissive: 0.1,
    signEmissive: 0.08,
    lampOpacity: 0.06,
    cloudOpacity: 0.76,
    cloudColor: 0xfff8ee,
    celestialOpacity: 0.82,
    isDay: true,
  },
}

const FIREWORK_PALETTES = [
  [0xffe38a, 0xff9e44, 0xfff6dc], // Champagne Willow Gold
  [0xff6cb4, 0xffa6d8, 0xffe0f0], // Hollywood Rose
  [0x66ebff, 0xa8f5ff, 0xe8fdff], // Pacific Cyan
  [0xff7c5e, 0xffbc58, 0xffebc2], // Sunset Coral
  [0xc494ff, 0xe2c4ff, 0xfaf0ff], // La La Land Lavender
]

export default function GriffithHollywood3D({
  phase,
  paused,
  isNewYearsDay = false,
  onSceneComplete,
}: LASceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const isNewYearsDayRef = useRef(isNewYearsDay)
  const onSceneCompleteRef = useRef(onSceneComplete)
  const applyThemeRef = useRef<((p: SkyPhase) => void) | null>(null)
  const resumeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onSceneCompleteRef.current = onSceneComplete
  }, [onSceneComplete])

  useEffect(() => {
    isNewYearsDayRef.current = isNewYearsDay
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
    renderer.setPixelRatio(isAndroid ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.35))
    const initW = container.clientWidth || window.innerWidth
    const initH = Math.max(1, container.clientHeight || window.innerHeight)
    renderer.setSize(initW, initH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x1a1434, 0.0029)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 980)
    camera.position.set(-7.5, 22.8, 74.5)
    camera.lookAt(3.5, 16.5, -22.0)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    // Shared procedural textures
    const concreteTex = trackTex(makeArtDecoConcreteTexture())
    const copperTex = trackTex(makeVerdigrisCopperTexture())
    const obsWindowTex = trackTex(makeObsWindowTexture())
    const chaparralTex = trackTex(makeChaparralTerrainTexture())
    const chaparralCardTex = trackTex(makeChaparralCardTexture(256))
    const cypressCardTex = trackTex(makeCypressCardTexture())
    const palmFrondTex = trackTex(makePalmFrondTexture(256))
    const wispyCloudTex = trackTex(makeWispyCloudTexture())
    const signMetalTex = trackTex(makeCorrugatedSignTexture())
    const sparkTex = trackTex(makeStarSparkTexture(64))
    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 244, 198, 1)'],
        [0.24, 'rgba(255, 202, 118, 0.62)'],
        [0.6, 'rgba(255, 146, 66, 0.16)'],
        [1, 'rgba(255, 120, 40, 0)'],
      ]),
    )
    const coolGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 252, 244, 0.96)'],
        [0.32, 'rgba(232, 236, 255, 0.46)'],
        [0.66, 'rgba(182, 198, 255, 0.12)'],
        [1, 'rgba(120, 150, 255, 0)'],
      ]),
    )

    // -------------------------------------------------------------------------
    // 1. ICONIC LA LA LAND MAGIC-HOUR SKY DOME + CIRRUS + CELESTIAL + STARS
    // -------------------------------------------------------------------------
    const skyUniforms = {
      uTopColor: { value: new THREE.Color(0x07091e) },
      uMidColor: { value: new THREE.Color(0x24164a) },
      uHorizonColor: { value: new THREE.Color(0x763464) },
      uHorizonGlow: { value: new THREE.Color(0xee8a62) },
      uTime: { value: 0 },
    }
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uHorizonGlow;
        uniform float uTime;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float skyFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.18 + 0.05, 0.0, 1.0);

          // Velvety 3-stop La La Land twilight gradient
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.30, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.78, h));

          // Luminous warm coral-peach-gold California sunset residual along western horizon
          float band = exp(-pow((h - 0.055) * 6.4, 2.0));
          float westGlow = 0.58 + 0.42 * smoothstep(-0.8, 0.55, -dir.x * 0.75 + 0.25);
          col += uHorizonGlow * band * 0.52 * westGlow;

          // Subtle painterly backlit high-altitude cirrus wisps
          if (dir.y > 0.02) {
            vec2 cuv = dir.xz / (dir.y + 0.24) * vec2(0.65, 1.55);
            cuv.x += uTime * 0.008;
            float wisp = skyFbm(cuv * 1.35 + vec2(skyFbm(cuv * 2.1) * 0.85, 0.0));
            wisp = smoothstep(0.52, 0.82, wisp) * smoothstep(0.02, 0.16, dir.y) * smoothstep(0.68, 0.18, dir.y);
            vec3 cirrusCol = mix(uHorizonGlow, uHorizonColor * 1.25 + vec3(0.18), 0.38);
            col = mix(col, cirrusCol, wisp * 0.28);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(540, 32, 20), skyMat))

    // Luminous Moon (night/dusk) / Sun Glow (day)
    const celestialGroup = new THREE.Group()
    celestialGroup.position.set(-78, 96, -275)
    const celestialCoreMat = new THREE.SpriteMaterial({
      map: coolGlowTex,
      color: 0xfff8e8,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: false,
    })
    const celestialCore = new THREE.Sprite(celestialCoreMat)
    celestialCore.scale.set(16, 16, 1)
    const celestialHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xdcc8ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    const celestialHalo = new THREE.Sprite(celestialHaloMat)
    celestialHalo.scale.set(60, 60, 1)
    celestialGroup.add(celestialCore, celestialHalo)
    scene.add(celestialGroup)

    // Crisp twinkling starfield
    const STAR_COUNT = isAndroid ? 460 : 880
    const starRnd = mulberry32(4201)
    const starPos = new Float32Array(STAR_COUNT * 3)
    const starCol = new Float32Array(STAR_COUNT * 3)
    const starTints = [0xffffff, 0xffe8c2, 0xcadfff, 0xffd2ec]
    const tmpColor = new THREE.Color()
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.16 + starRnd() * 0.82)
      const r = 400 + starRnd() * 45
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi) + 12
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      tmpColor.setHex(starTints[Math.floor(starRnd() * starTints.length)])
      const bright = 0.55 + starRnd() * 0.45
      starCol[i * 3] = tmpColor.r * bright
      starCol[i * 3 + 1] = tmpColor.g * bright
      starCol[i * 3 + 2] = tmpColor.b * bright
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 2.1,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Painterly backlit wispy stratus/cirrus cloud ribbons
    const cloudRnd = mulberry32(551)
    const cloudMat = new THREE.SpriteMaterial({
      map: wispyCloudTex,
      color: 0x9c6684,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      fog: false,
    })
    const clouds: Array<{ sprite: THREE.Sprite; speed: number }> = []
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(cloudMat)
      const bx = -195 + i * 44 + (cloudRnd() - 0.5) * 20
      const by = 46 + cloudRnd() * 42
      const bz = -185 - cloudRnd() * 85
      sp.position.set(bx, by, bz)
      const sx = 72 + cloudRnd() * 68
      const sy = sx * (0.26 + cloudRnd() * 0.1)
      sp.scale.set(sx, sy, 1)
      scene.add(sp)
      clouds.push({ sprite: sp, speed: 0.45 + cloudRnd() * 0.65 })
    }

    // -------------------------------------------------------------------------
    // 2. MULTI-BAND TRANSLUCENT ATMOSPHERIC CANYON MIST PLANES (Aerial Perspective)
    // -------------------------------------------------------------------------
    const mistUniforms = {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x523468) },
      uGlowColor: { value: new THREE.Color(0xee8a62) },
      uOpacity: { value: 0.24 },
    }
    const mistMat = new THREE.ShaderMaterial({
      uniforms: mistUniforms,
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uGlowColor;
        uniform float uOpacity;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 p = vec2(vUv.x * 5.0 + uTime * 0.025, vUv.y * 2.4);
          float n = vnoise(p) * 0.6 + vnoise(p * 2.3 - vec2(uTime * 0.018, 0.0)) * 0.4;
          float hFade = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          float vFade = smoothstep(0.0, 0.34, vUv.y) * pow(1.0 - vUv.y, 1.7);
          float alpha = hFade * vFade * (0.55 + 0.45 * n) * uOpacity;
          vec3 col = mix(uColor, uGlowColor, smoothstep(0.1, 0.75, vUv.y) * 0.38);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })

    const mistConfigs: Array<[number, number, number, number, number]> = [
      // [x, y, z, width, height]
      [-2, 7.5, -14, 150, 22], // Canyon mist separating Observatory promontory from LA Basin
      [14, 11.5, -36, 210, 28], // Mid-basin atmospheric haze below Mount Lee
      [18, 16.0, -76, 280, 36], // Behind Mount Lee ridge
      [0, 17.5, -124, 340, 44], // Far horizon coastal mist band
    ]
    for (const [mx, my, mz, mw, mh] of mistConfigs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), mistMat)
      m.position.set(mx, my, mz)
      scene.add(m)
    }

    // -------------------------------------------------------------------------
    // 3. CINEMATIC THREE-POINT MAGIC-HOUR LIGHTING
    // -------------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight(0x443a7a, 0x3b2622, 0.92)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xa4baff, 1.05)
    keyLight.position.set(-48, 74, 56)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xffa76c, 0.72)
    fillLight.position.set(64, 24, 46)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xf088aa, 1.12)
    rimLight.position.set(16, 40, -96)
    scene.add(rimLight)

    const obsWarmLight = new THREE.PointLight(0xffb562, 24, 52, 1.65)
    obsWarmLight.position.set(-19, 20.0, 22)
    scene.add(obsWarmLight)

    const signWarmLight = new THREE.PointLight(0xffe0a4, 34, 66, 1.32)
    signWarmLight.position.set(46, 36, -34)
    scene.add(signWarmLight)

    // -------------------------------------------------------------------------
    // 4. SCULPTED FRACTAL SANTA MONICA MOUNTAINS (Dry-California Chaparral)
    // -------------------------------------------------------------------------
    const chaparralMat = new THREE.MeshStandardMaterial({
      map: chaparralTex,
      color: 0x8a87a0,
      roughness: 0.94,
      metalness: 0.02,
      vertexColors: true,
    })

    const buildMountainMesh = (
      width: number,
      depth: number,
      segX: number,
      segZ: number,
      heightFn: (lx: number, lz: number) => number,
      worldOffsetX: number,
      worldOffsetZ: number,
      heightScale: number,
    ): THREE.Mesh => {
      const geo = new THREE.PlaneGeometry(width, depth, segX, segZ)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i)
        const lz = pos.getZ(i)
        pos.setY(i, heightFn(lx, lz))
      }
      geo.computeVertexNormals()

      // Slope-, gully-, and elevation-aware realistic dry-California chaparral coloring
      const norm = geo.attributes.normal as THREE.BufferAttribute
      const colors = new Float32Array(pos.count * 3)
      const cSage = new THREE.Color(0x5b5d47) // Dusty California coastal sage
      const cRock = new THREE.Color(0x887660) // Warm granite / sandstone outcrop
      const cGully = new THREE.Color(0x312f38) // Deep twilight arroyo crevice
      const cCrest = new THREE.Color(0x9a866b) // Warm sunlit/rim-lit ridge dust
      const cOut = new THREE.Color()

      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + worldOffsetX
        const y = pos.getY(i)
        const wz = pos.getZ(i) + worldOffsetZ
        const ny = norm.getY(i)
        const nx = norm.getX(i)

        const elev = THREE.MathUtils.clamp((y + 4.5) / heightScale, 0, 1)
        const rockMask = THREE.MathUtils.smoothstep(0.84 - ny, 0.0, 0.24)
        const micro = fbm(wx * 0.14 + 2.3, wz * 0.14 - 1.7, 3)

        // Blend dark ravine floor → dusty sage mid-slope → warm ridge crest
        cOut.copy(cGully).lerp(cSage, THREE.MathUtils.smoothstep(elev, 0.08, 0.58))
        cOut.lerp(cCrest, THREE.MathUtils.smoothstep(elev, 0.62, 0.98) * 0.55)
        // Expose warm ochre granite rock on steep craggy cliffs
        cOut.lerp(cRock, rockMask * (0.55 + 0.45 * micro))
        // Subtle warm twilight rim on west/south-facing ridges
        const rimBoost = Math.max(0, -nx * 0.35 + 0.15) * elev * 0.14
        colors[i * 3] = Math.min(1, cOut.r + rimBoost * 1.15)
        colors[i * 3 + 1] = Math.min(1, cOut.g + rimBoost * 0.9)
        colors[i * 3 + 2] = Math.min(1, cOut.b + rimBoost * 0.72)
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      return new THREE.Mesh(geo, chaparralMat)
    }

    // 4a. Observatory Promontory (Mount Hollywood Spur — sculpted with eroded arroyo gullies)
    const getObsHillHeight = (wx: number, wz: number): number => {
      const dx = (wx + 25.0) / 21.5
      const dz = (wz - 16.0) / 21.0
      const d2 = dx * dx + dz * dz
      const dist = Math.sqrt(d2)
      const angle = Math.atan2(dz, dx)

      // Radial arroyo gullies eroded down the promontory flanks (zero effect on flat plateau top)
      const flankMask = THREE.MathUtils.smoothstep(dist, 0.46, 0.95)
      const gully =
        (Math.sin(angle * 7.0 + fbm(wx * 0.06, wz * 0.06, 2) * 2.5) * 0.5 + 0.5) * 1.65 * flankMask

      const plateau = Math.exp(-Math.pow(d2, 1.55)) * 18.4
      const flatTop = Math.min(plateau, 14.8)
      const crag = (ridgedFbm(wx * 0.075 + 3.1, wz * 0.075 + 1.7, 4) - 0.36) * 2.8 * flankMask
      return -4.4 + flatTop + crag - gully
    }

    const obsHill = buildMountainMesh(
      78,
      70,
      isAndroid ? 48 : 68,
      isAndroid ? 42 : 60,
      (lx, lz) => {
        const base = getObsHillHeight(lx - 25.0, lz + 16.0)
        const edge = Math.max(Math.abs(lx) / 39, Math.abs(lz) / 35)
        const skirt = THREE.MathUtils.smoothstep(edge, 0.74, 1.0) * 4.4
        return base - skirt
      },
      -25.0,
      16.0,
      16.0,
    )
    obsHill.position.set(-25.0, 0, 16.0)
    scene.add(obsHill)

    // 4b. Craggy Mount Lee Ridge (Shifted cleanly upper-right so ALL 9 HOLLYWOOD letters stay 100% clear of center Polaroid!)
    const getMountLeeHeight = (wx: number, wz: number): number => {
      const along = THREE.MathUtils.clamp((wx - 28.0) / 38.0, 0, 1)
      const ridgeCenterZ = THREE.MathUtils.lerp(-50.5, -40.5, along)
      const dx = (wx - 46.5) / 28.5
      const dz = (wz - ridgeCenterZ) / 14.5

      const ridgeCore = Math.exp(-(Math.pow(dx * dx, 1.12) * 0.72 + dz * dz * 1.52)) * 35.8
      const westSpur = Math.exp(-(((wx - 22.0) / 16.0) ** 2 + ((wz + 52.0) / 15.0) ** 2)) * 21.5
      const eastPeak = Math.exp(-(((wx - 70.0) / 22.0) ** 2 + ((wz + 37.0) / 17.0) ** 2)) * 27.0

      const baseMass = Math.max(ridgeCore, westSpur * 0.92, eastPeak * 0.94)
      // Craggy ridged multifractal granite spurs & eroded canyon gullies
      const ridgeDetail = (ridgedFbm(wx * 0.055 + 9.2, wz * 0.055 + 4.4, 4) - 0.35) * 4.6
      const gullyCarve =
        Math.pow(Math.abs(Math.sin(wx * 0.22 + fbm(wx * 0.07, wz * 0.07, 2) * 2.2)), 1.6) *
        2.1 *
        THREE.MathUtils.smoothstep(Math.abs(dz), 0.18, 0.95)
      return -5.2 + baseMass + ridgeDetail - gullyCarve
    }

    const mountLee = buildMountainMesh(
      128,
      72,
      isAndroid ? 56 : 80,
      isAndroid ? 36 : 50,
      (lx, lz) => {
        const base = getMountLeeHeight(lx + 47.0, lz - 46.0)
        const edge = Math.max(Math.abs(lx) / 64, Math.abs(lz) / 36)
        const skirt = THREE.MathUtils.smoothstep(edge, 0.74, 1.0) * 4.6
        return base - skirt
      },
      47.0,
      -46.0,
      34.0,
    )
    mountLee.position.set(47.0, 0, -46.0)
    scene.add(mountLee)

    // 4c. Distant Santa Monica / Verdugo Silhouette Range across the far horizon
    const farHills = buildMountainMesh(
      380,
      82,
      76,
      20,
      (x, z) => {
        const ridge = Math.exp(-Math.pow(z / 26, 2))
        const crag =
          ridgedFbm(x * 0.018 + 2.1, z * 0.025 + 6.4, 4) * 14.5 +
          Math.sin(x * 0.022 + 0.8) * 6.5 +
          Math.cos(x * 0.045 - 1.2) * 3.8
        const valleyDip = 1 - 0.56 * Math.exp(-Math.pow((x + 6) / 62, 2))
        return -5.2 + Math.max(0, (9.5 + crag) * ridge * valleyDip)
      },
      -8,
      -152,
      24.0,
    )
    farHills.position.set(-8, -1.2, -152)
    scene.add(farHills)

    // -------------------------------------------------------------------------
    // 5. BREATHTAKING MILLION-LIGHT LA BASIN CARPET (Custom Procedural GLSL Shader)
    // -------------------------------------------------------------------------
    const basinUniforms = {
      uTime: { value: 0 },
      uNightMix: { value: 1.0 },
      uHazeColor: { value: new THREE.Color(0x261a44) },
      uGlowColor: { value: new THREE.Color(0xee8a62) },
    }
    const basinGeo = new THREE.PlaneGeometry(420, 260, 40, 30)
    basinGeo.rotateX(-Math.PI / 2)
    const bPos = basinGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < bPos.count; i++) {
      const lx = bPos.getX(i)
      const lz = bPos.getZ(i)
      const wz = lz - 54
      // Gentle panoramic upward slope toward the distant horizon so the light carpet is lush & sweeping
      const distSlope = THREE.MathUtils.clamp((-wz + 12) / 145, 0, 1) * 7.8
      const microUndul = (fbm(lx * 0.02, wz * 0.02, 2) - 0.5) * 0.8
      bPos.setY(i, -4.1 + distSlope + microUndul)
    }
    basinGeo.computeVertexNormals()

    const basinMat = new THREE.ShaderMaterial({
      uniforms: basinUniforms,
      fog: false,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightMix;
        uniform vec3 uHazeColor;
        uniform vec3 uGlowColor;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        vec2 hash22(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.xx + p3.yz) * p3.zy);
        }

        // Crisp micro-pinpoint star-like city light lattice layer
        vec3 pinpointLayer(vec2 coord, float scale, float density, float timeScale) {
          vec2 uv = coord * scale;
          vec2 id = floor(uv);
          vec2 f = fract(uv) - 0.5;
          vec2 rnd = hash22(id);
          float isLit = step(1.0 - density, rnd.x);
          vec2 jitter = (rnd - 0.5) * 0.62;
          float d = length(f - jitter);
          // Crisp razor-sharp pinpoint core + tight soft halo (never chunky polka dots!)
          float core = exp(-d * d * 95.0);
          float halo = exp(-d * d * 18.0) * 0.22;
          float twinkle = 0.72 + 0.28 * sin(uTime * timeScale + rnd.y * 62.83);
          float temp = hash12(id + 19.7);
          vec3 cAmber = vec3(1.0, 0.74, 0.36);
          vec3 cWarmWhite = vec3(1.0, 0.93, 0.80);
          vec3 cCoolLed = vec3(0.76, 0.88, 1.0);
          vec3 cRuby = vec3(1.0, 0.36, 0.30);
          vec3 col = temp < 0.56 ? cAmber : (temp < 0.82 ? cWarmWhite : (temp < 0.93 ? cCoolLed : cRuby));
          return col * (core + halo) * isLit * twinkle;
        }

        void main() {
          vec2 xz = vWorldPos.xz;
          // Rotate slightly to match real LA Basin arterial grid (Wilshire / Sunset / Santa Monica / Hollywood Blvd)
          float ca = 0.9703;
          float sa = 0.2419;
          vec2 p = vec2(ca * xz.x - sa * xz.y, sa * xz.x + ca * xz.y);

          // Natural organic mask keeping foothills & canyons softly dark
          float blockNoise = hash12(floor(p * 0.055));
          float urbanMask = smoothstep(0.08, 0.38, blockNoise * 0.55 + 0.45);
          // Mask out Observatory hill & Mount Lee cores cleanly
          float obsDist = length((xz - vec2(-25.0, 16.0)) / vec2(23.0, 22.0));
          float leeDist = length((xz - vec2(47.0, -46.0)) / vec2(32.0, 17.5));
          urbanMask *= smoothstep(0.72, 1.15, obsDist) * smoothstep(0.68, 1.12, leeDist);

          // 1. Major Intersecting Arterial Boulevards (Sunset, Hollywood, Wilshire, Santa Monica, La Brea, Western)
          vec2 majorGrid = abs(fract(p / 11.8 + 0.5) - 0.5);
          float distMajorX = majorGrid.x * 11.8;
          float distMajorY = majorGrid.y * 11.8;
          float onMajorX = exp(-distMajorX * distMajorX * 16.0);
          float onMajorY = exp(-distMajorY * distMajorY * 16.0);
          // Bead streetlights tightly along boulevards so they shimmer as fine pinpoint lines
          float beadsX = pow(0.5 + 0.5 * cos(p.y * 9.5 + hash12(floor(p / 11.8)) * 6.28), 3.0);
          float beadsY = pow(0.5 + 0.5 * cos(p.x * 9.5 + hash12(floor(p / 11.8) + 3.1) * 6.28), 3.0);
          float majorLights = (onMajorX * (0.35 + 0.95 * beadsX) + onMajorY * (0.35 + 0.95 * beadsY));
          float majorRoadGlow = (exp(-distMajorX * 2.2) + exp(-distMajorY * 2.2)) * 0.11;
          vec3 arterialCol = vec3(1.0, 0.72, 0.34) * (majorLights * 0.92 + majorRoadGlow);

          // 2. Secondary Residential Street Grid
          vec2 minorGrid = abs(fract(p / 3.4 + 0.5) - 0.5);
          float minLine = max(exp(-minorGrid.x * minorGrid.x * 48.0), exp(-minorGrid.y * minorGrid.y * 48.0));
          float minorBead = 0.4 + 0.6 * hash12(floor(p * 1.9));
          vec3 residentialCol = vec3(0.98, 0.76, 0.45) * minLine * minorBead * 0.34;

          // 3. Curving Glowing Freeway Arteries (US-101 & I-10 with ruby taillights + warm headlights)
          float fwy1 = abs(xz.y + 24.0 - sin(xz.x * 0.032 + 0.5) * 14.0);
          float fwy2 = abs(xz.x - 2.0 + sin(xz.y * 0.038 - 0.8) * 16.0);
          float f1Mask = exp(-fwy1 * fwy1 * 2.6);
          float f2Mask = exp(-fwy2 * fwy2 * 2.6);
          float flow1 = 0.55 + 0.45 * sin(xz.x * 2.4 - uTime * 2.2);
          float flow2 = 0.55 + 0.45 * sin(xz.y * 2.4 + uTime * 1.9);
          vec3 freewayCol =
            vec3(1.0, 0.42, 0.30) * f1Mask * (0.55 + 0.45 * flow1) * 0.75 +
            vec3(1.0, 0.86, 0.62) * f2Mask * (0.55 + 0.45 * flow2) * 0.65;

          // 4. Multi-Scale Micro-Twinkling Pinpoint Carpet (tens of thousands of tiny jewels)
          vec3 pins1 = pinpointLayer(p, 0.92, 0.58, 2.1);
          vec3 pins2 = pinpointLayer(p + vec2(4.7, 9.3), 1.95, 0.52, 2.9) * 0.82;
          vec3 pins3 = pinpointLayer(p + vec2(11.1, 2.8), 3.4, 0.44, 3.6) * 0.55;

          // 5. Downtown LA Skyline Cluster in distant center-left valley
          float dtDist = length((xz - vec2(-8.0, -78.0)) / vec2(26.0, 18.0));
          float dtGlow = exp(-dtDist * dtDist * 1.8);
          vec3 dtCluster = (vec3(1.0, 0.86, 0.68) * 0.34 + pinpointLayer(p, 2.5, 0.82, 2.4) * 1.1) * dtGlow;

          // Combine night city carpet
          vec3 nightGround = vec3(0.045, 0.032, 0.075);
          vec3 cityNight = nightGround + (arterialCol + residentialCol + freewayCol + pins1 + pins2 + pins3 + dtCluster) * urbanMask;

          // Subtle daytime LA Basin sunlit urban sprawl texture
          float dayGrid = minLine * 0.08 + (onMajorX + onMajorY) * 0.05;
          vec3 dayCity = mix(vec3(0.42, 0.45, 0.40), vec3(0.58, 0.54, 0.47), blockNoise) + vec3(dayGrid);

          vec3 surfaceCol = mix(dayCity, cityNight, uNightMix);

          // Smooth exponential atmospheric haze fading cleanly into the twilight/coastal horizon
          float camDist = length(vWorldPos - cameraPosition);
          float haze = 1.0 - exp(-pow(camDist * 0.0044, 1.55));
          vec3 horizonTint = mix(uHazeColor, uGlowColor * 0.65 + uHazeColor * 0.55, smoothstep(80.0, 220.0, camDist) * 0.55);
          vec3 finalCol = mix(surfaceCol, horizonTint, clamp(haze, 0.0, 0.94));

          gl_FragColor = vec4(finalCol, 1.0);
        }
      `,
    })
    const basinMesh = new THREE.Mesh(basinGeo, basinMat)
    basinMesh.position.set(0, 0, -54)
    scene.add(basinMesh)

    // Delicate sparse jewel-sparkle highlight overlay over key intersections & Downtown LA (tiny crisp pinpoints!)
    const SPARKLE_COUNT = isAndroid ? 520 : 950
    const spRnd = mulberry32(213)
    const spPos = new Float32Array(SPARKLE_COUNT * 3)
    const spCol = new Float32Array(SPARKLE_COUNT * 3)
    const spPhase = new Float32Array(SPARKLE_COUNT)
    const spSize = new Float32Array(SPARKLE_COUNT)
    const spPalette = [0xffd27d, 0xfff3d6, 0xffaa4e, 0xff6b57, 0xb8dcff]

    for (let i = 0; i < SPARKLE_COUNT; i++) {
      const isDT = i < SPARKLE_COUNT * 0.24
      let cx = isDT ? -8 + (spRnd() - 0.5) * 34 : -26 + spRnd() * 148
      let cz = isDT ? -62 - spRnd() * 44 : 6 - spRnd() * 124
      if (cx < -4 && cz > -5) cx += 28
      if (cx > 18 && cz > -62 && cz < -30) cz += 34
      const distSlope = THREE.MathUtils.clamp((-cz + 12) / 145, 0, 1) * 7.8
      const cy = -3.7 + distSlope + (isDT ? spRnd() * 3.8 : 0.25)

      spPos[i * 3] = cx
      spPos[i * 3 + 1] = cy
      spPos[i * 3 + 2] = cz

      tmpColor.setHex(spPalette[Math.floor(spRnd() * spPalette.length)])
      spCol[i * 3] = tmpColor.r
      spCol[i * 3 + 1] = tmpColor.g
      spCol[i * 3 + 2] = tmpColor.b
      spPhase[i] = spRnd() * Math.PI * 2
      spSize[i] = isDT ? 1.5 + spRnd() * 1.4 : 1.0 + spRnd() * 1.2
    }
    const sparkleGeo = new THREE.BufferGeometry()
    sparkleGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3))
    sparkleGeo.setAttribute('aColor', new THREE.BufferAttribute(spCol, 3))
    sparkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(spPhase, 1))
    sparkleGeo.setAttribute('aSize', new THREE.BufferAttribute(spSize, 1))

    const sparkleUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.92 },
      uMap: { value: sparkTex },
    }
    const sparkleMat = new THREE.ShaderMaterial({
      uniforms: sparkleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          vTwinkle = 0.55 + 0.45 * sin(uTime * 2.6 + aPhase);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (165.0 / max(18.0, -mvPos.z)), 1.2, 4.2);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * uOpacity * vTwinkle;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(vColor * tex.rgb * 1.35, alpha);
        }
      `,
    })
    scene.add(new THREE.Points(sparkleGeo, sparkleMat))

    // -------------------------------------------------------------------------
    // 6. ARCHITECTURALLY AUTHENTIC GRIFFITH OBSERVATORY (Hero Left-Midground)
    // -------------------------------------------------------------------------
    const obsGroup = new THREE.Group()
    obsGroup.position.set(-23.5, 10.6, 16.0)
    obsGroup.rotation.y = 0.44

    const matLimestone = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xf4ece0,
      roughness: 0.76,
      metalness: 0.04,
    })
    const matTrim = new THREE.MeshStandardMaterial({
      color: 0xe2d5c1,
      roughness: 0.64,
      metalness: 0.08,
    })
    const matDarkBronze = new THREE.MeshStandardMaterial({
      color: 0x332b24,
      roughness: 0.42,
      metalness: 0.62,
    })
    const matCopper = new THREE.MeshStandardMaterial({
      map: copperTex,
      roughness: 0.36,
      metalness: 0.52,
      emissive: new THREE.Color(0x143832),
      emissiveIntensity: 0.34,
    })
    // Warm-amber interior gradient window material (NEVER flat solid yellow!)
    const matObsWindow = new THREE.MeshStandardMaterial({
      map: obsWindowTex,
      emissiveMap: obsWindowTex,
      color: 0xffe4b4,
      emissive: new THREE.Color(0xffb452),
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.14,
    })
    const matPaving = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xd0c2ae,
      roughness: 0.88,
      metalness: 0.02,
    })

    // Terraced Promenade Plinth, Low Retaining Wall & Curved Front Apron
    const terraceBase = new THREE.Mesh(new THREE.BoxGeometry(26.8, 2.2, 16.2), matPaving)
    terraceBase.position.set(0, 0.2, 1.8)
    const frontApron = new THREE.Mesh(
      new THREE.CylinderGeometry(11.4, 12.4, 2.0, 28, 1, false, -Math.PI * 0.5, Math.PI),
      matPaving,
    )
    frontApron.rotation.y = Math.PI
    frontApron.position.set(0, 0.1, 8.0)
    // Grand Art Deco front steps descending to apron
    const frontSteps = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.65, 2.2), matTrim)
    frontSteps.position.set(0, 1.35, 6.2)
    obsGroup.add(terraceBase, frontApron, frontSteps)

    // Side Terrace Walls + Instanced Art Deco Balustrade Posts & Rails
    for (const bx of [-12.5, 12.5]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.05, 15.8), matTrim)
      sideWall.position.set(bx, 1.65, 1.8)
      obsGroup.add(sideWall)
    }

    const balPts: THREE.Vector3[] = []
    const balPostMatrices: THREE.Matrix4[] = []
    const dummy = new THREE.Object3D()
    for (let i = -5; i <= 5; i++) {
      const ang = (i / 5) * 1.18
      const px = Math.sin(ang) * 11.0
      const pz = 7.9 + Math.cos(ang) * 11.0 * 0.48
      balPts.push(new THREE.Vector3(px, 2.04, pz))
      dummy.position.set(px, 1.6, pz)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      balPostMatrices.push(dummy.matrix.clone())
    }
    const balPostInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.4, 1.08, 0.4),
      matTrim,
      balPostMatrices.length,
    )
    balPostMatrices.forEach((m, i) => balPostInst.setMatrixAt(i, m))
    balPostInst.instanceMatrix.needsUpdate = true
    obsGroup.add(balPostInst)

    const balRailMatrices: THREE.Matrix4[] = []
    const balWallMatrices: THREE.Matrix4[] = []
    for (let i = 0; i < balPts.length - 1; i++) {
      const a = balPts[i]
      const b = balPts[i + 1]
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
      const len = a.distanceTo(b)
      const rotY = -Math.atan2(b.z - a.z, b.x - a.x)

      dummy.position.copy(mid)
      dummy.rotation.set(0, rotY, 0)
      dummy.scale.set(len + 0.14, 0.2, 0.34)
      dummy.updateMatrix()
      balRailMatrices.push(dummy.matrix.clone())

      dummy.position.set(mid.x, 1.56, mid.z)
      dummy.scale.set(len + 0.06, 0.72, 0.24)
      dummy.updateMatrix()
      balWallMatrices.push(dummy.matrix.clone())
    }
    const unitBox = new THREE.BoxGeometry(1, 1, 1)
    const balRailInst = new THREE.InstancedMesh(unitBox, matTrim, balRailMatrices.length)
    balRailMatrices.forEach((m, i) => balRailInst.setMatrixAt(i, m))
    balRailInst.instanceMatrix.needsUpdate = true

    const balWallInst = new THREE.InstancedMesh(unitBox, matLimestone, balWallMatrices.length)
    balWallMatrices.forEach((m, i) => balWallInst.setMatrixAt(i, m))
    balWallInst.instanceMatrix.needsUpdate = true
    obsGroup.add(balRailInst, balWallInst)

    // Central Rotunda Drum + Iconic Large Patinated Copper Planetarium Dome
    const centralBase = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.4, 4.8, 28), matLimestone)
    centralBase.position.set(0, 3.6, -0.5)
    const centralCornice = new THREE.Mesh(new THREE.CylinderGeometry(5.55, 5.2, 0.56, 28), matTrim)
    centralCornice.position.set(0, 6.1, -0.5)
    const centralBelt = new THREE.Mesh(new THREE.CylinderGeometry(5.36, 5.36, 0.24, 28), matDarkBronze)
    centralBelt.position.set(0, 5.74, -0.5)
    const centralDome = new THREE.Mesh(
      new THREE.SphereGeometry(4.95, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
      matCopper,
    )
    centralDome.position.set(0, 6.2, -0.5)
    const centralFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.4, 0.92, 12), matDarkBronze)
    centralFinial.position.set(0, 11.25, -0.5)
    obsGroup.add(centralBase, centralCornice, centralBelt, centralDome, centralFinial)

    // Main Art Deco Horizontal Wings with Stepped Cornices & Bronze Relief Bands
    const mainWing = new THREE.Mesh(new THREE.BoxGeometry(22.2, 4.1, 6.2), matLimestone)
    mainWing.position.set(0, 3.3, 0.4)
    const wingRoofParapet = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.46, 6.7), matTrim)
    wingRoofParapet.position.set(0, 5.45, 0.4)
    const wingUpperStep = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.24, 6.45), matLimestone)
    wingUpperStep.position.set(0, 5.76, 0.4)
    const wingFrieze = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.18, 6.36), matDarkBronze)
    wingFrieze.position.set(0, 5.05, 0.4)
    const wingPlinthBand = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.35, 6.42), matTrim)
    wingPlinthBand.position.set(0, 1.45, 0.4)
    obsGroup.add(mainWing, wingRoofParapet, wingUpperStep, wingFrieze, wingPlinthBand)

    // Stepped Art Deco Entrance Pavilion & Deep Recessed Arched Bronze-Mullioned Portal
    const entryBlock = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.9, 3.4), matLimestone)
    entryBlock.position.set(0, 3.7, 3.8)
    const entrySteppedTop = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 3.1), matTrim)
    entrySteppedTop.position.set(0, 6.45, 3.8)
    const entryCrown = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.42, 2.7), matLimestone)
    entryCrown.position.set(0, 7.05, 3.8)
    const entryFrieze = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.24, 3.52), matDarkBronze)
    entryFrieze.position.set(0, 5.5, 3.8)
    obsGroup.add(entryBlock, entrySteppedTop, entryCrown, entryFrieze)

    // Deep recessed bronze entrance surround + warm-gradient glass + Art Deco arch header
    const entryPortalFrame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.45, 0.34), matDarkBronze)
    entryPortalFrame.position.set(0, 3.0, 5.46)
    const entryPortalGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.95, 2.85), matObsWindow)
    entryPortalGlass.position.set(0, 2.95, 5.64)
    const entryArchHeader = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.24, 0.42), matTrim)
    entryArchHeader.position.set(0, 4.76, 5.52)
    obsGroup.add(entryPortalFrame, entryPortalGlass, entryArchHeader)

    // Two Flanking Telescope Domes (East & West)
    for (const side of [-1, 1]) {
      const dx = side * 9.8
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.85, 4.4, 22), matLimestone)
      tower.position.set(dx, 3.45, 0.8)
      const cornice = new THREE.Mesh(new THREE.CylinderGeometry(2.92, 2.75, 0.45, 22), matTrim)
      cornice.position.set(dx, 5.72, 0.8)
      const sideDome = new THREE.Mesh(
        new THREE.SphereGeometry(2.55, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
        matCopper,
      )
      sideDome.position.set(dx, 5.85, 0.8)
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.45, 2.55), matDarkBronze)
      slit.position.set(dx, 7.1, 1.45)
      slit.rotation.x = -0.25
      obsGroup.add(tower, cornice, sideDome, slit)
    }

    // Instanced Fluted Pilasters, Window Sills, Bronze Frames, Mullions & Warm Gradient Panes
    const trimBoxMatrices: THREE.Matrix4[] = []
    const bronzeBoxMatrices: THREE.Matrix4[] = []
    const windowPaneMatrices: THREE.Matrix4[] = []

    // Entrance fluted pilasters
    for (const px of [-2.85, -2.05, 2.05, 2.85]) {
      dummy.position.set(px, 3.7, 5.56)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(0.42, 4.9, 0.42)
      dummy.updateMatrix()
      trimBoxMatrices.push(dummy.matrix.clone())
    }
    // Entrance portal bronze mullions
    for (const mx of [-0.72, 0, 0.72]) {
      dummy.position.set(mx, 2.95, 5.66)
      dummy.scale.set(0.07, 2.88, 0.08)
      dummy.updateMatrix()
      bronzeBoxMatrices.push(dummy.matrix.clone())
    }
    for (const my of [2.42, 3.48]) {
      dummy.position.set(0, my, 5.66)
      dummy.scale.set(3.0, 0.08, 0.08)
      dummy.updateMatrix()
      bronzeBoxMatrices.push(dummy.matrix.clone())
    }

    // 6 Deep Recessed Arched Art Deco Wing Windows
    const windowXs = [-7.1, -5.5, -4.1, 4.1, 5.5, 7.1]
    for (const wx of windowXs) {
      // Sill & top arch lintel
      dummy.position.set(wx, 2.2, 3.58)
      dummy.scale.set(1.16, 0.16, 0.36)
      dummy.updateMatrix()
      trimBoxMatrices.push(dummy.matrix.clone())

      dummy.position.set(wx, 4.62, 3.56)
      dummy.scale.set(1.12, 0.16, 0.3)
      dummy.updateMatrix()
      trimBoxMatrices.push(dummy.matrix.clone())

      // Deep dark bronze surround frame
      dummy.position.set(wx, 3.4, 3.52)
      dummy.scale.set(1.0, 2.34, 0.22)
      dummy.updateMatrix()
      bronzeBoxMatrices.push(dummy.matrix.clone())

      // Recessed warm-gradient window glass plane
      dummy.position.set(wx, 3.4, 3.64)
      dummy.scale.set(0.76, 2.06, 1)
      dummy.updateMatrix()
      windowPaneMatrices.push(dummy.matrix.clone())

      // Crisp bronze mullions
      dummy.position.set(wx, 3.4, 3.66)
      dummy.scale.set(0.055, 2.1, 0.06)
      dummy.updateMatrix()
      bronzeBoxMatrices.push(dummy.matrix.clone())

      for (const my of [3.15, 3.92]) {
        dummy.position.set(wx, my, 3.66)
        dummy.scale.set(0.78, 0.055, 0.06)
        dummy.updateMatrix()
        bronzeBoxMatrices.push(dummy.matrix.clone())
      }
    }

    const trimInst = new THREE.InstancedMesh(unitBox, matTrim, trimBoxMatrices.length)
    trimBoxMatrices.forEach((m, i) => trimInst.setMatrixAt(i, m))
    trimInst.instanceMatrix.needsUpdate = true

    const bronzeInst = new THREE.InstancedMesh(unitBox, matDarkBronze, bronzeBoxMatrices.length)
    bronzeBoxMatrices.forEach((m, i) => bronzeInst.setMatrixAt(i, m))
    bronzeInst.instanceMatrix.needsUpdate = true

    const paneGeo = new THREE.PlaneGeometry(1, 1)
    const paneInst = new THREE.InstancedMesh(paneGeo, matObsWindow, windowPaneMatrices.length)
    windowPaneMatrices.forEach((m, i) => paneInst.setMatrixAt(i, m))
    paneInst.instanceMatrix.needsUpdate = true
    obsGroup.add(trimInst, bronzeInst, paneInst)

    // Slender Art Deco Astronomers Monument Obelisk on front apron
    const obeliskBase = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.22, 0.65, 6), matTrim)
    obeliskBase.position.set(2.4, 1.55, 9.8)
    const obeliskShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.52, 3.7, 6), matLimestone)
    obeliskShaft.position.set(2.4, 3.7, 9.8)
    const armillarySphere = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 16), matDarkBronze)
    armillarySphere.position.set(2.4, 5.82, 9.8)
    armillarySphere.rotation.y = 0.5
    obsGroup.add(obeliskBase, obeliskShaft, armillarySphere)

    // Antique Bronze Terrace Globe Lamps (instanced poles & globes + soft additive halos)
    const lampGlowSprites: THREE.Sprite[] = []
    const lampPositions: Array<[number, number, number]> = [
      [-10.2, 1.3, 6.2],
      [-6.8, 1.3, 9.1],
      [-3.1, 1.3, 10.4],
      [3.6, 1.3, 10.3],
      [6.8, 1.3, 9.1],
      [10.2, 1.3, 6.2],
    ]
    const matLampGlobe = new THREE.MeshBasicMaterial({ color: 0xfff0c8 })
    const poleInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.075, 0.115, 2.3, 8),
      matDarkBronze,
      lampPositions.length,
    )
    const globeInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.21, 10, 8),
      matLampGlobe,
      lampPositions.length,
    )
    lampPositions.forEach(([lx, ly, lz], i) => {
      dummy.position.set(lx, ly + 1.15, lz)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      poleInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(lx, ly + 2.38, lz)
      dummy.updateMatrix()
      globeInst.setMatrixAt(i, dummy.matrix)

      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      glow.position.set(lx, ly + 2.38, lz)
      glow.scale.set(2.8, 2.8, 1)
      lampGlowSprites.push(glow)
      obsGroup.add(glow)
    })
    poleInst.instanceMatrix.needsUpdate = true
    globeInst.instanceMatrix.needsUpdate = true
    obsGroup.add(poleInst, globeInst)

    // Subtle architectural uplight halos on the Observatory portico & copper domes
    const domeHalos: Array<[number, number, number, number]> = [
      [0, 4.6, 5.9, 8.2],
      [0, 8.2, 0.2, 12.0],
      [-9.8, 6.4, 1.2, 6.5],
      [9.8, 6.4, 1.2, 6.5],
    ]
    for (const [hx, hy, hz, hs] of domeHalos) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xffc882,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      sp.position.set(hx, hy, hz)
      sp.scale.set(hs, hs * 0.68, 1)
      lampGlowSprites.push(sp)
      obsGroup.add(sp)
    }
    scene.add(obsGroup)

    // -------------------------------------------------------------------------
    // 7. ICONIC HOLLYWOOD SIGN ON CRAGGY MOUNT LEE (100% Readable H O L L Y W O O D)
    // -------------------------------------------------------------------------
    const signGroup = new THREE.Group()
    const matSignWhite = new THREE.MeshStandardMaterial({
      map: signMetalTex,
      color: 0xfbf8f2,
      emissive: new THREE.Color(0xffecc8),
      emissiveIntensity: 0.85,
      roughness: 0.42,
      metalness: 0.08,
    })
    const matSignTruss = new THREE.MeshStandardMaterial({
      color: 0x383d46,
      roughness: 0.78,
      metalness: 0.52,
    })

    const signBeamUniforms = {
      uOpacity: { value: 0.3 },
      uColor: { value: new THREE.Color(0xffdfa6) },
    }
    const signBeamMat = new THREE.ShaderMaterial({
      uniforms: signBeamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(vNormalView, vViewDir)), 1.45);
          float along = smoothstep(0.0, 0.18, vUv.y) * pow(1.0 - vUv.y, 1.45);
          gl_FragColor = vec4(uColor, edge * along * uOpacity);
        }
      `,
    })
    const signBeamGeo = new THREE.ConeGeometry(1.9, 7.2, 12, 1, true)
    signBeamGeo.rotateX(Math.PI)
    signBeamGeo.translate(0, 3.6, 0)

    const letters = 'HOLLYWOOD'.split('')
    const signUplights: THREE.Sprite[] = []
    const trussMatrices: THREE.Matrix4[] = []
    const letterRoot = new THREE.Object3D()
    const trussChild = new THREE.Object3D()
    letterRoot.add(trussChild)

    letters.forEach((ch, idx) => {
      const u = idx / (letters.length - 1)
      // Positioned cleanly in upper-right quadrant (wx: 29.5 → 63.5) so ALL 9 letters stay clear of center Polaroid!
      const wx = THREE.MathUtils.lerp(29.5, 63.5, u)
      const wz = THREE.MathUtils.lerp(-49.0, -40.5, u) + Math.sin(u * Math.PI) * 1.6
      const groundY = getMountLeeHeight(wx, wz)
      const wy = Math.max(groundY + 2.55, 29.0 + Math.sin(u * Math.PI) * 2.6)
      const rotY = -0.34 + (u - 0.5) * 0.1

      const { group: letterMesh, width: W } = buildHollywoodLetter(ch, matSignWhite)
      letterMesh.position.set(wx, wy, wz)
      letterMesh.rotation.y = rotY
      signGroup.add(letterMesh)

      // Delicate dark steel rear scaffolding trusses (collected into 1 InstancedMesh!)
      letterRoot.position.set(wx, wy, wz)
      letterRoot.rotation.set(0, rotY, 0)
      for (const sx of [-W * 0.3, W * 0.3]) {
        // Vertical rear steel post
        trussChild.position.set(sx, -1.2, -0.34)
        trussChild.rotation.set(0, 0, 0)
        trussChild.scale.set(0.095, 6.8, 0.095)
        letterRoot.updateMatrixWorld(true)
        trussMatrices.push(trussChild.matrixWorld.clone())

        // Angled steel back-brace anchoring into Mount Lee rock
        trussChild.position.set(sx, -1.75, -1.15)
        trussChild.rotation.set(0.54, 0, 0)
        trussChild.scale.set(0.075, 5.4, 0.075)
        letterRoot.updateMatrixWorld(true)
        trussMatrices.push(trussChild.matrixWorld.clone())
      }
      // Horizontal rear cross-tie
      trussChild.position.set(0, -1.5, -0.34)
      trussChild.rotation.set(0, 0, 0)
      trussChild.scale.set(W * 0.68, 0.075, 0.075)
      letterRoot.updateMatrixWorld(true)
      trussMatrices.push(trussChild.matrixWorld.clone())

      // Soft warm ground floodlight halo & upward atmospheric beam
      const uplight = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xffe2b0,
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      uplight.position.set(wx, wy - 1.7, wz + 0.9)
      uplight.scale.set(4.8, 3.4, 1)
      signUplights.push(uplight)
      signGroup.add(uplight)

      const beam = new THREE.Mesh(signBeamGeo, signBeamMat)
      beam.position.set(wx, wy - 2.6, wz + 1.15)
      beam.rotation.x = -0.22
      signGroup.add(beam)
    })

    if (trussMatrices.length > 0) {
      const trussInst = new THREE.InstancedMesh(unitBox, matSignTruss, trussMatrices.length)
      trussMatrices.forEach((m, i) => trussInst.setMatrixAt(i, m))
      trussInst.instanceMatrix.needsUpdate = true
      signGroup.add(trussInst)
    }
    scene.add(signGroup)

    // -------------------------------------------------------------------------
    // 8. PAINTERLY ALPHA-CUTOUT CALIFORNIA FLORA (NO Plastic Balls!)
    // -------------------------------------------------------------------------
    const floraRnd = mulberry32(310)

    // 8a. Instanced Crossed-Card Chaparral Sagebrush Scrub (1 draw call!)
    const matChaparralCard = new THREE.MeshStandardMaterial({
      map: chaparralCardTex,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
      roughness: 0.94,
      metalness: 0.0,
    })
    const chaparralColors = [
      new THREE.Color(0x7c8266), // muted coastal sage
      new THREE.Color(0x8e8664), // dry California ochre-olive
      new THREE.Color(0x646c56), // deep chaparral scrub
      new THREE.Color(0x746d58), // dusty hillside earth-sage
    ]
    const scrubMatrices: THREE.Matrix4[] = []
    const scrubColors: THREE.Color[] = []

    for (let i = 0; i < 125; i++) {
      if (i < 55) {
        const sx = -42 + floraRnd() * 34
        const sz = 2 + floraRnd() * 28
        if (Math.hypot(sx + 23.5, sz - 16) < 13.0) continue
        const sy = getObsHillHeight(sx, sz)
        if (sy < 0.2) continue
        const sc = 1.45 + floraRnd() * 1.45
        dummy.position.set(sx, sy - 0.15, sz)
        dummy.rotation.set(0, floraRnd() * Math.PI * 2, 0)
        dummy.scale.set(sc, sc * (0.72 + floraRnd() * 0.35), sc)
        dummy.updateMatrix()
        scrubMatrices.push(dummy.matrix.clone())
        scrubColors.push(chaparralColors[Math.floor(floraRnd() * chaparralColors.length)])
      } else {
        const sx = 22 + floraRnd() * 52
        const sz = -55 + floraRnd() * 22
        // Keep strictly clear of the HOLLYWOOD sign corridor!
        const signU = THREE.MathUtils.clamp((sx - 29.5) / 34.0, 0, 1)
        const signZ = THREE.MathUtils.lerp(-49.0, -40.5, signU) + Math.sin(signU * Math.PI) * 1.6
        if (sx >= 26 && sx <= 67 && Math.abs(sz - signZ) < 6.8) continue
        const sy = getMountLeeHeight(sx, sz)
        if (sy < 3.0 || sy > 24.5) continue
        const sc = 1.7 + floraRnd() * 1.6
        dummy.position.set(sx, sy - 0.18, sz)
        dummy.rotation.set(0, floraRnd() * Math.PI * 2, 0)
        dummy.scale.set(sc, sc * (0.7 + floraRnd() * 0.32), sc)
        dummy.updateMatrix()
        scrubMatrices.push(dummy.matrix.clone())
        scrubColors.push(chaparralColors[Math.floor(floraRnd() * chaparralColors.length)])
      }
    }
    if (scrubMatrices.length > 0) {
      const scrubGeo = buildCrossedCardGeometry(1.5, 1.15)
      const scrubInst = new THREE.InstancedMesh(scrubGeo, matChaparralCard, scrubMatrices.length)
      for (let i = 0; i < scrubMatrices.length; i++) {
        scrubInst.setMatrixAt(i, scrubMatrices[i])
        scrubInst.setColorAt(i, scrubColors[i])
      }
      scrubInst.instanceMatrix.needsUpdate = true
      if (scrubInst.instanceColor) scrubInst.instanceColor.needsUpdate = true
      scene.add(scrubInst)
    }

    // 8b. Instanced Slender Tapered Mediterranean Cypress Silhouettes (1 draw call!)
    const matCypressCard = new THREE.MeshStandardMaterial({
      map: cypressCardTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.0,
    })
    const cypressSpots: Array<[number, number, number, number]> = [
      [-37.8, getObsHillHeight(-37.8, 12.5), 12.5, 1.38],
      [-35.6, getObsHillHeight(-35.6, 17.8), 17.8, 1.12],
      [-39.4, getObsHillHeight(-39.4, 21.2), 21.2, 1.32],
      [-33.5, getObsHillHeight(-33.5, 24.5), 24.5, 0.95],
      [-10.8, getObsHillHeight(-10.8, 10.0), 10.0, 1.18],
      [-9.0, getObsHillHeight(-9.0, 14.2), 14.2, 0.96],
      [-30.2, getObsHillHeight(-30.2, 5.8), 5.8, 1.24],
      [-16.4, getObsHillHeight(-16.4, 4.2), 4.2, 1.06],
      [22.5, getMountLeeHeight(22.5, -44.0), -44.0, 1.18],
      [25.0, getMountLeeHeight(25.0, -40.5), -40.5, 0.98],
      [66.5, getMountLeeHeight(66.5, -36.5), -36.5, 1.28],
      [69.8, getMountLeeHeight(69.8, -39.5), -39.5, 1.08],
    ]
    const cypressGeo = buildCrossedCardGeometry(2.8, 7.6)
    const cypressInst = new THREE.InstancedMesh(cypressGeo, matCypressCard, cypressSpots.length)
    cypressSpots.forEach(([cx, cy, cz, sc], i) => {
      dummy.position.set(cx, cy - 0.3, cz)
      dummy.rotation.set(0, floraRnd() * Math.PI, 0)
      dummy.scale.set(sc, sc * (0.92 + floraRnd() * 0.28), sc)
      dummy.updateMatrix()
      cypressInst.setMatrixAt(i, dummy.matrix)
    })
    cypressInst.instanceMatrix.needsUpdate = true
    scene.add(cypressInst)

    // 8c. Graceful Rim-Lit Foreground California Palms (Curved Tube Trunks + Instanced Arched Frond Cards!)
    const matPalmTrunk = new THREE.MeshStandardMaterial({ color: 0x4c3c30, roughness: 0.92 })
    const matPalmFrond = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      alphaTest: 0.24,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.02,
    })
    const frondMatrices: THREE.Matrix4[] = []
    const palmRoot = new THREE.Object3D()
    const palmCrownFrond = new THREE.Object3D()
    palmRoot.add(palmCrownFrond)

    const addCaliforniaPalm = (x: number, y: number, z: number, height: number, leanX: number, leanZ: number) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(x + leanX * 0.25, y + height * 0.36, z + leanZ * 0.25),
        new THREE.Vector3(x + leanX * 0.68, y + height * 0.72, z + leanZ * 0.68),
        new THREE.Vector3(x + leanX, y + height, z + leanZ),
      ])
      const trunkGeo = new THREE.TubeGeometry(curve, 12, 0.28, 7, false)
      // Gently taper trunk from base to crown
      const tPos = trunkGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < tPos.count; i++) {
        const py = tPos.getY(i)
        const t = THREE.MathUtils.clamp((py - y) / height, 0, 1)
        const cPt = curve.getPoint(t)
        const taper = 1.25 - t * 0.52
        tPos.setXYZ(
          i,
          cPt.x + (tPos.getX(i) - cPt.x) * taper,
          py,
          cPt.z + (tPos.getZ(i) - cPt.z) * taper,
        )
      }
      trunkGeo.computeVertexNormals()
      scene.add(new THREE.Mesh(trunkGeo, matPalmTrunk))

      const top = curve.getPoint(1)
      palmRoot.position.copy(top)
      const frondCount = 15
      for (let f = 0; f < frondCount; f++) {
        const ang = (f / frondCount) * Math.PI * 2 + (floraRnd() - 0.5) * 0.22
        const pitch = -0.18 + (f % 3) * 0.28
        const sc = 0.88 + floraRnd() * 0.28
        palmCrownFrond.position.set(0, 0, 0)
        palmCrownFrond.rotation.set(pitch, ang, (floraRnd() - 0.5) * 0.16)
        palmCrownFrond.scale.set(sc, sc, sc)
        palmRoot.updateMatrixWorld(true)
        frondMatrices.push(palmCrownFrond.matrixWorld.clone())
      }
    }

    // Framing foreground extreme left & right corners
    addCaliforniaPalm(-29.0, 2.2, 46.8, 19.6, 2.6, -0.5)
    addCaliforniaPalm(-32.8, 0.8, 42.2, 17.4, 3.2, 0.4)
    addCaliforniaPalm(26.2, -0.2, 45.8, 20.6, -2.8, -0.5)
    addCaliforniaPalm(30.4, -1.4, 41.8, 18.2, -2.3, 0.5)

    if (frondMatrices.length > 0) {
      const frondGeo = buildArchedFrondGeometry()
      const frondInst = new THREE.InstancedMesh(frondGeo, matPalmFrond, frondMatrices.length)
      frondMatrices.forEach((m, i) => frondInst.setMatrixAt(i, m))
      frondInst.instanceMatrix.needsUpdate = true
      scene.add(frondInst)
    }

    // -------------------------------------------------------------------------
    // 9. SILKY HOLLYWOOD-PREMIERE SWEEPING SEARCHLIGHT BEAMS
    // -------------------------------------------------------------------------
    const searchlightUniforms = {
      uOpacity: { value: 0.26 },
      uColor: { value: new THREE.Color(0xfff0cc) },
    }
    const searchlightMat = new THREE.ShaderMaterial({
      uniforms: searchlightUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(vNormalView, vViewDir)), 2.1);
          float along = smoothstep(0.0, 0.16, vUv.y) * pow(1.0 - vUv.y, 1.75);
          gl_FragColor = vec4(uColor, edge * along * uOpacity);
        }
      `,
    })

    const beamGeo = new THREE.ConeGeometry(6.4, 128, 20, 1, true)
    beamGeo.rotateX(Math.PI)
    beamGeo.translate(0, 64, 0)

    const searchlightConfigs = [
      { pos: [-14, -2, -56], baseZ: -0.25, ampZ: 0.34, speed: 0.38, phase: 0.0 },
      { pos: [2, -2, -64], baseZ: 0.15, ampZ: 0.4, speed: 0.33, phase: 1.8 },
      { pos: [18, -2, -58], baseZ: -0.2, ampZ: 0.38, speed: 0.44, phase: 3.1 },
      { pos: [42, 4, -58], baseZ: 0.22, ampZ: 0.32, speed: 0.36, phase: 4.5 },
    ]
    const searchlights = searchlightConfigs.map((cfg) => {
      const m = new THREE.Mesh(beamGeo, searchlightMat)
      m.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2])
      scene.add(m)
      return { mesh: m, ...cfg }
    })

    // -------------------------------------------------------------------------
    // 10. DELICATE MULTI-STAGE 3D FIREWORKS WITH GRAVITY-ARCING SPARK TRAILS
    //     (Night & Dusk ONLY — Strictly 0 Fireworks in Day!)
    // -------------------------------------------------------------------------
    interface FireworkSlot {
      trails: THREE.LineSegments
      trailGeo: THREE.BufferGeometry
      trailMat: THREE.LineBasicMaterial
      tips: THREE.Points
      tipGeo: THREE.BufferGeometry
      tipMat: THREE.PointsMaterial
      flash: THREE.Sprite
      flashMat: THREE.SpriteMaterial
      baseVel: Float32Array
      origin: THREE.Vector3
      age: number
      duration: number
      delay: number
      gravity: number
      dragRate: number
    }

    const FW_SLOTS = isAndroid ? 4 : 6
    const FW_PARTICLES = isAndroid ? 64 : 96
    const fwRnd = mulberry32(2027)
    const fireworks: FireworkSlot[] = []

    const fwAnchors: Array<[number, number, number]> = [
      [-16, 48, -76],
      [8, 54, -84],
      [34, 56, -74],
      [-2, 46, -94],
      [22, 49, -82],
      [-26, 44, -72],
    ]

    const resetFirework = (fw: FireworkSlot, slotIdx: number, immediate = false) => {
      const anchor = fwAnchors[(slotIdx + Math.floor(fwRnd() * fwAnchors.length)) % fwAnchors.length]
      fw.origin.set(
        anchor[0] + (fwRnd() - 0.5) * 14,
        anchor[1] + (fwRnd() - 0.5) * 9,
        anchor[2] + (fwRnd() - 0.5) * 12,
      )
      fw.age = immediate ? fwRnd() * 1.3 : 0
      fw.duration = 2.7 + fwRnd() * 1.15
      fw.delay = immediate ? 0 : 0.4 + fwRnd() * 1.4
      const isWillow = fwRnd() < 0.48
      fw.gravity = isWillow ? 5.2 : 3.4
      fw.dragRate = isWillow ? 1.75 : 2.35

      const pal = FIREWORK_PALETTES[Math.floor(fwRnd() * FIREWORK_PALETTES.length)]
      const tipPos = fw.tipGeo.attributes.position as THREE.BufferAttribute
      const tipCol = fw.tipGeo.attributes.color as THREE.BufferAttribute
      const trailPos = fw.trailGeo.attributes.position as THREE.BufferAttribute
      const trailCol = fw.trailGeo.attributes.color as THREE.BufferAttribute
      const burstRadius = 11.5 + fwRnd() * 6.5

      for (let i = 0; i < FW_PARTICLES; i++) {
        const u = fwRnd()
        const v = fwRnd()
        const theta = u * Math.PI * 2
        const phi = Math.acos(2 * v - 1)
        const innerShell = i < FW_PARTICLES * 0.28 ? 0.52 : 1.0
        const spd = burstRadius * innerShell * (0.82 + fwRnd() * 0.28)
        fw.baseVel[i * 3] = Math.sin(phi) * Math.cos(theta) * spd
        fw.baseVel[i * 3 + 1] = Math.cos(phi) * spd
        fw.baseVel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd

        tipPos.setXYZ(i, fw.origin.x, fw.origin.y, fw.origin.z)
        trailPos.setXYZ(i * 2, fw.origin.x, fw.origin.y, fw.origin.z)
        trailPos.setXYZ(i * 2 + 1, fw.origin.x, fw.origin.y, fw.origin.z)

        tmpColor.setHex(pal[i % pal.length])
        tipCol.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b)
        // Bright tip vertex + warm dim tail vertex for silky filament falloff
        trailCol.setXYZ(i * 2, tmpColor.r, tmpColor.g, tmpColor.b)
        trailCol.setXYZ(i * 2 + 1, tmpColor.r * 0.22, tmpColor.g * 0.16, tmpColor.b * 0.12)
      }
      tipPos.needsUpdate = true
      tipCol.needsUpdate = true
      trailPos.needsUpdate = true
      trailCol.needsUpdate = true
      fw.flash.position.copy(fw.origin)
      fw.flashMat.color.setHex(pal[0])
    }

    for (let s = 0; s < FW_SLOTS; s++) {
      const trailGeo = new THREE.BufferGeometry()
      trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 6), 3))
      trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 6), 3))
      const trailMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const trails = new THREE.LineSegments(trailGeo, trailMat)
      scene.add(trails)

      const tipGeo = new THREE.BufferGeometry()
      tipGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 3), 3))
      tipGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 3), 3))
      const tipMat = new THREE.PointsMaterial({
        size: 1.55,
        map: sparkTex,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const tips = new THREE.Points(tipGeo, tipMat)
      scene.add(tips)

      const flashMat = new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffdf80,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const flash = new THREE.Sprite(flashMat)
      flash.scale.set(16, 16, 1)
      scene.add(flash)

      const fw: FireworkSlot = {
        trails,
        trailGeo,
        trailMat,
        tips,
        tipGeo,
        tipMat,
        flash,
        flashMat,
        baseVel: new Float32Array(FW_PARTICLES * 3),
        origin: new THREE.Vector3(),
        age: 0,
        duration: 2.9,
        delay: 0,
        gravity: 4.0,
        dragRate: 2.0,
      }
      resetFirework(fw, s, s < 3)
      fireworks.push(fw)
    }

    // -------------------------------------------------------------------------
    // 11. THEME APPLICATION (Night / Dusk / Dawn / Day)
    // -------------------------------------------------------------------------
    let currentFireworkWeight = 1.0
    const applyTheme = (p: SkyPhase) => {
      const key: 'night' | 'dusk' | 'day' =
        p === 'night' ? 'night' : p === 'dusk' || p === 'dawn' ? 'dusk' : 'day'
      const th = THEMES[key]

      skyUniforms.uTopColor.value.setHex(th.skyTop)
      skyUniforms.uMidColor.value.setHex(th.skyMid)
      skyUniforms.uHorizonColor.value.setHex(th.skyHorizon)
      skyUniforms.uHorizonGlow.value.setHex(th.horizonGlow)

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      mistUniforms.uColor.value.setHex(th.mistColor)
      mistUniforms.uGlowColor.value.setHex(th.horizonGlow)
      mistUniforms.uOpacity.value = th.mistOpacity

      chaparralMat.color.setHex(th.terrainTint)

      keyLight.color.setHex(th.keyColor)
      keyLight.intensity = th.keyIntensity
      fillLight.color.setHex(th.fillColor)
      fillLight.intensity = th.fillIntensity
      rimLight.color.setHex(th.rimColor)
      rimLight.intensity = th.rimIntensity
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiIntensity

      obsWarmLight.intensity = th.isDay ? 2 : 24
      signWarmLight.intensity = th.isDay ? 4 : 34

      starMat.opacity = th.starOpacity
      basinUniforms.uNightMix.value = th.nightMix
      basinUniforms.uHazeColor.value.setHex(th.basinHaze)
      basinUniforms.uGlowColor.value.setHex(th.horizonGlow)
      sparkleUniforms.uOpacity.value = th.isDay ? 0.0 : th.nightMix * 0.92

      searchlightUniforms.uOpacity.value = th.searchlightOpacity
      signBeamUniforms.uOpacity.value = th.isDay ? 0.0 : 0.3
      currentFireworkWeight = th.isDay ? 0.0 : th.fireworkWeight

      matObsWindow.emissiveIntensity = th.windowEmissive
      matSignWhite.emissiveIntensity = th.signEmissive
      matCopper.emissiveIntensity = th.isDay ? 0.06 : 0.34

      for (const sp of lampGlowSprites) {
        ;(sp.material as THREE.SpriteMaterial).opacity = th.lampOpacity * (sp.scale.x > 5 ? 0.42 : 0.92)
      }
      for (const sp of signUplights) {
        ;(sp.material as THREE.SpriteMaterial).opacity = th.isDay ? 0.0 : th.lampOpacity * 0.58
      }

      cloudMat.opacity = th.cloudOpacity
      cloudMat.color.setHex(th.cloudColor)

      celestialCoreMat.opacity = th.celestialOpacity
      celestialHaloMat.opacity = th.isDay ? 0.52 : th.celestialOpacity * 0.38
      celestialHaloMat.color.setHex(th.isDay ? 0xffe6a3 : 0xdcc8ff)
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

    // -------------------------------------------------------------------------
    // 12. RESIZE OBSERVER (Cached Dimensions — ZERO Layout Thrashing in rAF)
    // -------------------------------------------------------------------------
    let cachedW = initW
    let cachedH = initH
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth
      const h = Math.max(1, container.clientHeight || window.innerHeight)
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

    // -------------------------------------------------------------------------
    // 13. CINEMATIC LA LA LAND CAMERA DRIFT & ANIMATION LOOP (14s cycle)
    // -------------------------------------------------------------------------
    const SCENE_DURATION = 14.0
    let elapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false

    const camStart = new THREE.Vector3(-7.5, 22.8, 74.5)
    const camEnd = new THREE.Vector3(4.5, 25.0, 68.5)
    const lookStart = new THREE.Vector3(3.5, 16.5, -22.0)
    const lookEnd = new THREE.Vector3(6.0, 17.8, -26.0)
    const tmpLook = new THREE.Vector3()

    const tick = (now: number) => {
      if (destroyed || pausedRef.current) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
      lastNow = now
      elapsed += dt

      skyUniforms.uTime.value = elapsed
      mistUniforms.uTime.value = elapsed
      basinUniforms.uTime.value = elapsed
      sparkleUniforms.uTime.value = elapsed

      const rawU = Math.min(1, elapsed / SCENE_DURATION)
      const smoothU = rawU * rawU * (3 - 2 * rawU)
      const hoverX = Math.sin(elapsed * 0.24) * 0.65
      const hoverY = Math.cos(elapsed * 0.19) * 0.28
      camera.position.lerpVectors(camStart, camEnd, smoothU)
      camera.position.x += hoverX
      camera.position.y += hoverY
      tmpLook.lerpVectors(lookStart, lookEnd, smoothU)
      camera.lookAt(tmpLook)

      if (!hasCompleted && elapsed >= SCENE_DURATION) {
        hasCompleted = true
        onSceneCompleteRef.current?.()
      }

      for (const c of clouds) {
        c.sprite.position.x += c.speed * dt
        if (c.sprite.position.x > 240) c.sprite.position.x = -240
      }

      for (const sl of searchlights) {
        sl.mesh.rotation.z = sl.baseZ + Math.sin(elapsed * sl.speed + sl.phase) * sl.ampZ
        sl.mesh.rotation.x = 0.08 + Math.cos(elapsed * sl.speed * 0.7 + sl.phase) * 0.06
      }

      const fwBoost = isNewYearsDayRef.current ? 1.15 : 1.0
      const fwVis = Math.min(1, currentFireworkWeight * fwBoost)
      for (let s = 0; s < fireworks.length; s++) {
        const fw = fireworks[s]
        if (fwVis <= 0.01) {
          fw.trailMat.opacity = 0
          fw.tipMat.opacity = 0
          fw.flashMat.opacity = 0
          fw.trails.visible = false
          fw.tips.visible = false
          fw.flash.visible = false
          continue
        }
        fw.trails.visible = true
        fw.tips.visible = true
        fw.flash.visible = true
        if (fw.delay > 0) {
          fw.delay -= dt
          fw.trailMat.opacity = 0
          fw.tipMat.opacity = 0
          fw.flashMat.opacity = 0
          continue
        }
        fw.age += dt
        if (fw.age >= fw.duration) {
          resetFirework(fw, s, false)
          continue
        }

        const f = fw.age / fw.duration
        const tNow = fw.age
        const tTail = Math.max(0, fw.age - 0.28)
        const dragNow = 1 - Math.exp(-tNow * fw.dragRate)
        const dragTail = 1 - Math.exp(-tTail * fw.dragRate)
        const gravNow = 0.5 * fw.gravity * tNow * tNow
        const gravTail = 0.5 * fw.gravity * tTail * tTail

        const tipPos = fw.tipGeo.attributes.position as THREE.BufferAttribute
        const trailPos = fw.trailGeo.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < FW_PARTICLES; i++) {
          const vx = fw.baseVel[i * 3]
          const vy = fw.baseVel[i * 3 + 1]
          const vz = fw.baseVel[i * 3 + 2]
          const hx = fw.origin.x + vx * dragNow
          const hy = fw.origin.y + vy * dragNow - gravNow
          const hz = fw.origin.z + vz * dragNow
          const tx = fw.origin.x + vx * dragTail
          const ty = fw.origin.y + vy * dragTail - gravTail
          const tz = fw.origin.z + vz * dragTail

          tipPos.setXYZ(i, hx, hy, hz)
          trailPos.setXYZ(i * 2, hx, hy, hz)
          trailPos.setXYZ(i * 2 + 1, tx, ty, tz)
        }
        tipPos.needsUpdate = true
        trailPos.needsUpdate = true

        const fadeIn = Math.min(1, f * 10.0)
        const fadeOut = Math.pow(1 - f, 1.55)
        const twinkle = 0.84 + 0.16 * Math.sin(elapsed * 20 + s * 2.3)
        fw.tipMat.opacity = fadeIn * fadeOut * twinkle * fwVis
        fw.trailMat.opacity = fadeIn * fadeOut * 0.78 * fwVis

        const flashAmt = Math.max(0, 1 - f * 5.6)
        fw.flashMat.opacity = flashAmt * flashAmt * 0.72 * fwVis
        const flashScale = 12 + f * 24
        fw.flash.scale.set(flashScale, flashScale, 1)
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
    if (!pausedRef.current) {
      rafId = requestAnimationFrame(tick)
    }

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
      data-griffith-hollywood-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
