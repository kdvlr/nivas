import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { SkyPhase } from '../sky/skyEngine'

export interface CorkscrewMountain3DProps {
  phase: SkyPhase
  paused: boolean
  onComplete?: () => void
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

function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0
  let totalIdx = 0
  for (const g of geos) {
    totalVerts += g.attributes.position.count
    totalIdx += g.index ? g.index.count : g.attributes.position.count
  }
  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  const col = new Float32Array(totalVerts * 3)
  const idx = new Uint32Array(totalIdx)

  let vOff = 0
  let iOff = 0
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals()
    const p = g.attributes.position
    const n = g.attributes.normal
    const c = g.attributes.color
    pos.set(p.array as Float32Array, vOff * 3)
    norm.set(n.array as Float32Array, vOff * 3)
    if (c) {
      col.set(c.array as Float32Array, vOff * 3)
    } else {
      for (let i = 0; i < p.count * 3; i++) col[vOff * 3 + i] = 1
    }
    if (g.index) {
      const arr = g.index.array
      for (let i = 0; i < arr.length; i++) idx[iOff + i] = arr[i] + vOff
      iOff += arr.length
    } else {
      for (let i = 0; i < p.count; i++) idx[iOff + i] = vOff + i
      iOff += p.count
    }
    vOff += p.count
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
  out.setAttribute('color', new THREE.BufferAttribute(col, 3))
  out.setIndex(new THREE.BufferAttribute(idx, 1))
  return out
}

function makeRadialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [off, col] of stops) g.addColorStop(off, col)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

function makeCoachSideTexture(kind: 'passenger' | 'dining' | 'baggage' | 'observation'): THREE.CanvasTexture {
  const W = 512
  const H = 192
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const nav = ctx.createLinearGradient(0, 0, 0, H)
  nav.addColorStop(0, '#1e3a63')
  nav.addColorStop(0.45, '#122645')
  nav.addColorStop(1, '#081224')
  ctx.fillStyle = nav
  ctx.fillRect(0, 0, W, H)

  const crim = ctx.createLinearGradient(0, 34, 0, 126)
  crim.addColorStop(0, '#a82222')
  crim.addColorStop(0.55, '#7f1d1d')
  crim.addColorStop(1, '#4c0d0d')
  ctx.fillStyle = crim
  ctx.fillRect(0, 34, W, 92)

  ctx.fillStyle = '#eab308'
  ctx.fillRect(0, 32, W, 4)
  ctx.fillRect(0, 126, W, 4)
  ctx.fillStyle = 'rgba(234, 179, 8, 0.65)'
  ctx.fillRect(0, 154, W, 2.5)

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  for (let x = 22; x < W; x += 48) ctx.fillRect(x, 132, 2, 52)

  if (kind === 'baggage') {
    ctx.fillStyle = '#231107'
    ctx.fillRect(142, 36, 228, 120)
    const wg = ctx.createLinearGradient(0, 40, 0, 152)
    wg.addColorStop(0, '#fffbeb')
    wg.addColorStop(0.45, '#fde047')
    wg.addColorStop(1, '#d97706')
    ctx.fillStyle = wg
    ctx.fillRect(148, 42, 216, 108)
    ctx.strokeStyle = '#eab308'
    ctx.lineWidth = 4
    ctx.strokeRect(144, 38, 224, 116)

    const giftCols = ['#dc2626', '#16a34a', '#2563eb', '#9333ea', '#ea580c', '#0284c7']
    for (let i = 0; i < 6; i++) {
      const gx = 160 + (i % 3) * 66 + (i > 2 ? 12 : 0)
      const gy = i < 3 ? 112 : 76
      const gw = 46
      const gh = 36
      ctx.fillStyle = giftCols[i]
      ctx.fillRect(gx, gy, gw, gh)
      ctx.fillStyle = '#fef08a'
      ctx.fillRect(gx + gw / 2 - 4, gy, 8, gh)
      ctx.fillRect(gx, gy + gh / 2 - 3, gw, 6)
    }
    ctx.strokeStyle = '#15803d'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(74, 84, 22, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#ef4444'
    ctx.beginPath()
    ctx.arc(74, 62, 7, 0, Math.PI * 2)
    ctx.fill()
  } else {
    const winCount = 5
    const winW = 70
    const winH = 68
    const gap = 22
    const startX = (W - (winCount * winW + (winCount - 1) * gap)) / 2
    for (let i = 0; i < winCount; i++) {
      const wx = startX + i * (winW + gap)
      const wy = 46
      ctx.fillStyle = '#240808'
      ctx.beginPath()
      ctx.roundRect(wx - 4, wy - 4, winW + 8, winH + 8, [16, 16, 4, 4])
      ctx.fill()

      const wg = ctx.createLinearGradient(0, wy, 0, wy + winH)
      wg.addColorStop(0, '#fffbeb')
      wg.addColorStop(0.45, '#fde047')
      wg.addColorStop(1, '#d97706')
      ctx.fillStyle = wg
      ctx.beginPath()
      ctx.roundRect(wx, wy, winW, winH, [12, 12, 2, 2])
      ctx.fill()

      ctx.fillStyle = 'rgba(69, 26, 3, 0.62)'
      if ((i + (kind === 'dining' ? 1 : 0)) % 2 === 0) {
        ctx.beginPath()
        ctx.arc(wx + 24, wy + 34, 10, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillRect(wx + 12, wy + 44, 24, 24)
        ctx.fillStyle = '#fffbeb'
        ctx.beginPath()
        ctx.moveTo(wx + 44, wy + 52)
        ctx.lineTo(wx + 58, wy + 52)
        ctx.lineTo(wx + 54, wy + 36)
        ctx.lineTo(wx + 48, wy + 36)
        ctx.closePath()
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.arc(wx + 44, wy + 32, 10, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillRect(wx + 32, wy + 42, 24, 26)
      }

      ctx.strokeStyle = 'rgba(127, 29, 29, 0.72)'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(wx + 4, wy + 6)
      ctx.quadraticCurveTo(wx + 14, wy + 34, wx + 4, wy + winH - 4)
      ctx.moveTo(wx + winW - 4, wy + 6)
      ctx.quadraticCurveTo(wx + winW - 14, wy + 34, wx + winW - 4, wy + winH - 4)
      ctx.stroke()

      ctx.fillStyle = '#451a03'
      ctx.fillRect(wx + winW / 2 - 2, wy, 4, winH)
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeCoachEmissiveTexture(kind: 'passenger' | 'dining' | 'baggage' | 'observation'): THREE.CanvasTexture {
  const W = 512
  const H = 192
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, W, H)
  if (kind === 'baggage') {
    ctx.fillStyle = '#ffb830'
    ctx.fillRect(148, 42, 216, 108)
  } else {
    const winCount = 5
    const winW = 70
    const winH = 68
    const gap = 22
    const startX = (W - (winCount * winW + (winCount - 1) * gap)) / 2
    ctx.fillStyle = '#ffc94a'
    for (let i = 0; i < winCount; i++) {
      const wx = startX + i * (winW + gap)
      ctx.beginPath()
      ctx.roundRect(wx, 46, winW, winH, [12, 12, 2, 2])
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeRoofSnowTexture(seed: number, snowAmount = 0.82): THREE.CanvasTexture {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)

  // Lush moonlit powdery snow gradient across the curved Pullman roof
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#6a92bf')
  bg.addColorStop(0.18, '#a9cdf0')
  bg.addColorStop(0.46, '#f4f9ff')
  bg.addColorStop(0.60, '#e3f0fd')
  bg.addColorStop(0.84, '#8db4de')
  bg.addColorStop(1, '#587da8')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Organic wind-packed snowdrift mottling & glacial shadow hollows (unique per carriage seed!)
  for (let i = 0; i < 130; i++) {
    const px = rnd() * W
    const py = 10 + rnd() * (H - 20)
    const rx = 18 + rnd() * 64
    const ry = 8 + rnd() * 28
    const bright = rnd() > 0.36
    const g = ctx.createRadialGradient(px, py, 1, px, py, rx)
    if (bright) {
      g.addColorStop(0, `rgba(255, 255, 255, ${(0.22 + rnd() * 0.34).toFixed(2)})`)
      g.addColorStop(1, 'rgba(230, 244, 255, 0)')
    } else {
      g.addColorStop(0, `rgba(56, 92, 138, ${(0.14 + rnd() * 0.20).toFixed(2)})`)
      g.addColorStop(1, 'rgba(56, 92, 138, 0)')
    }
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate((rnd() - 0.5) * 0.4)
    ctx.scale(1, ry / rx)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Subtle wind-scoured dark slate roof patches peeking out irregularly along the extreme eaves
  const bareCount = Math.round((1.15 - snowAmount) * 28)
  for (let i = 0; i < bareCount; i++) {
    const px = rnd() * W
    const py = rnd() < 0.5 ? rnd() * 22 : H - rnd() * 22
    const rx = 16 + rnd() * 42
    const ry = 5 + rnd() * 11
    const g = ctx.createRadialGradient(px, py, 1, px, py, rx)
    g.addColorStop(0, 'rgba(26, 38, 56, 0.52)')
    g.addColorStop(1, 'rgba(26, 38, 56, 0)')
    ctx.save()
    ctx.translate(px, py)
    ctx.scale(1, ry / rx)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Crystalline alpine snow sparkles
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.42 + rnd() * 0.55).toFixed(2)})`
    const sz = 1.2 + rnd() * 1.8
    ctx.fillRect(rnd() * W, 12 + rnd() * (H - 24), sz, sz)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Builds an organic, wind-sculpted 3D snowdrift blanket uniquely varied per carriage seed
 * (scalloped eaves, pillowed ends, asymmetric snow dunes, and melted hollows around brass vents).
 */
function buildSculptedRoofSnowGeo(
  len: number,
  halfW: number,
  seed: number,
  depthScale: number,
  ventZs: readonly number[],
): THREE.BufferGeometry {
  const rnd = mulberry32(seed)
  const ph1 = rnd() * Math.PI * 2
  const ph2 = rnd() * Math.PI * 2
  const ph3 = rnd() * Math.PI * 2
  const ph4 = rnd() * Math.PI * 2
  const f1 = 1.05 + rnd() * 0.55
  const f2 = 2.15 + rnd() * 0.85
  const windBias = (rnd() - 0.5) * 0.09

  const roofLen = len + 0.28
  const halfLen = roofLen * 0.5
  const geo = new THREE.CylinderGeometry(halfW, halfW, roofLen, 28, 18, false, 0, Math.PI)
  geo.rotateZ(Math.PI / 2)
  geo.rotateY(Math.PI / 2)

  const rp = geo.attributes.position
  for (let i = 0; i < rp.count; i++) {
    const vx = rp.getX(i)
    const vy = rp.getY(i)
    const vz = rp.getZ(i)
    const absX = Math.abs(vx)
    const crownFrac = THREE.MathUtils.clamp(vy / Math.max(0.01, halfW), 0, 1)

    // Raised clerestory snow spine + unique multi-wave wind dunes along each carriage
    const clerestory = absX < halfW * 0.56 ? 0.17 * Math.pow(Math.cos((absX / (halfW * 0.56)) * Math.PI * 0.5), 1.35) : 0
    const dune =
      Math.sin(vz * f1 + ph1) * 0.075 +
      Math.cos(vz * f2 + vx * 2.2 + ph2) * 0.052 +
      Math.sin(vz * 3.8 - ph3) * 0.024

    // Soft pillowed rounded snow ends so each carriage has organic drifted caps
    const distEnd = Math.max(0, halfLen - Math.abs(vz))
    const endPillow = distEnd < 0.42 ? Math.pow(distEnd / 0.42, 0.52) : 1.0

    // Irregular scalloped snow cornice drooping slightly over the eaves
    const eaveScallop = (1 - crownFrac) * (0.045 * Math.sin(vz * 3.1 + ph3) + 0.03 * Math.cos(vz * 5.4 + ph4))
    const eaveDroop = (1 - crownFrac) * (0.04 * Math.sin(vz * 2.9 + ph4) - 0.02)

    // Subtle warm melt dimple around brass roof vents
    let ventMelt = 1.0
    for (const vzVent of ventZs) {
      const d = Math.hypot(vx, vz - vzVent)
      if (d < 0.28) ventMelt *= 0.55 + 0.45 * (d / 0.28)
    }

    const xOut = vx * (1.02 + eaveScallop) + windBias * crownFrac * endPillow
    const snowThickness = (0.045 + clerestory + crownFrac * dune * depthScale) * ventMelt * (0.18 + 0.82 * endPillow)
    const yOut = vy * 0.33 + snowThickness + eaveDroop
    rp.setXYZ(i, xOut, yOut, vz)
  }
  geo.computeVertexNormals()
  return geo
}

function makeTenderSideTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 192
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#1f2937')
  g.addColorStop(0.5, '#0f172a')
  g.addColorStop(1, '#050811')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#eab308'
  ctx.lineWidth = 5
  ctx.strokeRect(18, 18, W - 36, H - 36)
  ctx.fillStyle = '#fef08a'
  ctx.font = 'bold 42px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('POLAR EXPRESS', W / 2, H / 2 + 2)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeCabSideTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#111827'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#3b1506'
  ctx.fillRect(46, 30, 164, 96)
  const wg = ctx.createLinearGradient(0, 36, 0, 120)
  wg.addColorStop(0, '#fffbeb')
  wg.addColorStop(0.5, '#fde047')
  wg.addColorStop(1, '#ea580c')
  ctx.fillStyle = wg
  ctx.fillRect(52, 36, 152, 84)
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.arc(154, 78, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(136, 94, 34, 26)
  ctx.fillStyle = '#fde047'
  ctx.font = 'bold 48px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillText('1225', W / 2, 198)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeCabEmissiveTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#ffc145'
  ctx.fillRect(52, 36, 152, 84)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeMoonTexture(size = 512): THREE.CanvasTexture {
  const S = size
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(S, S)
  const d = img.data

  const maria = [
    { x: 0.36, y: 0.36, rx: 0.16, ry: 0.15, str: 0.42 },
    { x: 0.56, y: 0.36, rx: 0.11, ry: 0.11, str: 0.38 },
    { x: 0.64, y: 0.49, rx: 0.12, ry: 0.10, str: 0.44 },
    { x: 0.72, y: 0.57, rx: 0.09, ry: 0.11, str: 0.38 },
    { x: 0.77, y: 0.42, rx: 0.06, ry: 0.06, str: 0.46 },
    { x: 0.25, y: 0.52, rx: 0.14, ry: 0.18, str: 0.36 },
    { x: 0.44, y: 0.62, rx: 0.12, ry: 0.09, str: 0.34 },
    { x: 0.52, y: 0.24, rx: 0.18, ry: 0.06, str: 0.30 },
  ]

  for (let py = 0; py < S; py++) {
    const ny = py / S
    for (let px = 0; px < S; px++) {
      const nx = px / S
      const dx = (nx - 0.5) * 2
      const dy = (ny - 0.5) * 2
      const dist = Math.hypot(dx, dy)

      const nBig = fbm(nx * 5.5 + 1.3, ny * 5.5 + 2.7, 4)
      const nFine = fbm(nx * 22.0 + 7.1, ny * 22.0 + 4.3, 3)
      let lum = 0.94 + (nBig - 0.5) * 0.16 + (nFine - 0.5) * 0.12

      let mareDepth = 0
      for (const m of maria) {
        const mdx = (nx - m.x) / m.rx
        const mdy = (ny - m.y) / m.ry
        const md = Math.hypot(mdx, mdy) + (nBig - 0.5) * 0.45 + (nFine - 0.5) * 0.16
        if (md < 1.15) {
          const k = 1 - THREE.MathUtils.smoothstep(md, 0.35, 1.15)
          mareDepth = Math.max(mareDepth, k * m.str * 0.62)
        }
      }
      lum -= mareDepth

      const limb = 1 - THREE.MathUtils.smoothstep(dist, 0.68, 1.04) * 0.16
      lum = THREE.MathUtils.clamp(lum * limb, 0.58, 1.0)

      const idx = (py * S + px) * 4
      d[idx] = Math.round(lum * 246)
      d[idx + 1] = Math.round(lum * 250)
      d[idx + 2] = Math.round(lum * 255)
      d[idx + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  const tychoX = S * 0.44
  const tychoY = S * 0.76
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + (i % 3) * 0.12
    const len = S * (0.14 + (i % 4) * 0.075)
    const rg = ctx.createLinearGradient(tychoX, tychoY, tychoX + Math.cos(ang) * len, tychoY + Math.sin(ang) * len)
    rg.addColorStop(0, 'rgba(245, 250, 255, 0.34)')
    rg.addColorStop(1, 'rgba(245, 250, 255, 0)')
    ctx.strokeStyle = rg
    ctx.lineWidth = 1.5 + (i % 3)
    ctx.beginPath()
    ctx.moveTo(tychoX, tychoY)
    ctx.lineTo(tychoX + Math.cos(ang) * len, tychoY + Math.sin(ang) * len)
    ctx.stroke()
  }

  const rnd = mulberry32(1969)
  const drawCrater = (cx: number, cy: number, r: number, op: number) => {
    ctx.fillStyle = `rgba(38, 56, 82, ${op})`
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = `rgba(245, 252, 255, ${op * 0.9})`
    ctx.lineWidth = Math.max(1, r * 0.16)
    ctx.beginPath()
    ctx.arc(cx + r * 0.12, cy + r * 0.12, r * 0.92, -0.3, Math.PI * 0.85)
    ctx.stroke()
  }
  drawCrater(tychoX, tychoY, S * 0.022, 0.32)
  drawCrater(S * 0.38, S * 0.48, S * 0.024, 0.30)
  drawCrater(S * 0.29, S * 0.46, S * 0.014, 0.28)
  for (let i = 0; i < 65; i++) {
    const cx = S * (0.12 + rnd() * 0.76)
    const cy = S * (0.12 + rnd() * 0.76)
    if (Math.hypot(cx - S / 2, cy - S / 2) > S * 0.46) continue
    drawCrater(cx, cy, (2.2 + rnd() * 8.5) * (S / 512), 0.14 + rnd() * 0.22)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const THEMES = {
  night: { top: 0x020612, mid: 0x091936, horizon: 0x1b365d, fog: 0x071326, aurora: 1.0, stars: 0.92, moon: 1.85, rim: 1.25, hemi: 1.05, beam: 0.34, lantern: 0.86, moonOp: 1.0 },
  dusk: { top: 0x0c1330, mid: 0x3b2c5e, horizon: 0xc97663, fog: 0x22203f, aurora: 0.45, stars: 0.5, moon: 1.45, rim: 0.95, hemi: 1.15, beam: 0.28, lantern: 0.82, moonOp: 0.85 },
  day: { top: 0x205493, mid: 0x629ad0, horizon: 0xdceefb, fog: 0x8bb6db, aurora: 0.0, stars: 0.0, moon: 2.2, rim: 0.6, hemi: 1.45, beam: 0.09, lantern: 0.32, moonOp: 0.24 },
} as const

export default function CorkscrewMountain3D({ phase, paused, onComplete }: CorkscrewMountain3DProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const onCompleteRef = useRef(onComplete)
  const applyThemeRef = useRef<((p: SkyPhase) => void) | null>(null)
  const resumeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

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
    // Cap pixelRatio on Mali-G52 Android tablets to stay buttery 60fps
    const maxDpr = isAndroid ? 0.9 : 1.5
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr))
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x071326, 0.0042)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.5,
      900,
    )
    camera.position.set(0, 34, 124)
    camera.lookAt(0, 31, 0)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    const warmGlowTex = trackTex(makeRadialTexture([
      [0, 'rgba(255, 240, 175, 1)'],
      [0.22, 'rgba(255, 185, 50, 0.78)'],
      [0.55, 'rgba(234, 118, 12, 0.22)'],
      [1, 'rgba(234, 88, 12, 0)'],
    ]))
    const snowTex = trackTex(makeRadialTexture([
      [0, 'rgba(255, 255, 255, 1)'],
      [0.4, 'rgba(235, 246, 255, 0.85)'],
      [1, 'rgba(200, 228, 255, 0)'],
    ], 64))
    const steamTex = trackTex(makeRadialTexture([
      [0, 'rgba(248, 250, 255, 0.86)'],
      [0.45, 'rgba(205, 220, 240, 0.45)'],
      [0.8, 'rgba(148, 168, 198, 0.12)'],
      [1, 'rgba(100, 120, 150, 0)'],
    ], 128))

    // 1. Sky Dome + Aurora Borealis
    const skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(0x020612) },
      uMidColor: { value: new THREE.Color(0x091936) },
      uHorizonColor: { value: new THREE.Color(0x1b365d) },
      uAuroraStrength: { value: 1.0 },
    }
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform float uAuroraStrength;
        varying vec3 vPos;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        void main() {
          float h = clamp(vPos.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
          col = mix(col, uTopColor, smoothstep(0.32, 0.88, h));
          if (uAuroraStrength > 0.01 && h > 0.07 && h < 0.78) {
            float ang = atan(vPos.x, -vPos.z);
            float wave1 = sin(ang * 2.6 + uTime * 0.22) * 0.09 + cos(ang * 5.2 - uTime * 0.16) * 0.04;
            float band1 = exp(-pow((h - (0.34 + wave1)) * 7.5, 2.0));
            float rays1 = 0.55 + 0.45 * vnoise(vec2(ang * 14.0 + uTime * 0.18, h * 3.0));
            float wave2 = cos(ang * 2.1 - uTime * 0.19) * 0.08 + sin(ang * 4.1 + uTime * 0.14) * 0.04;
            float band2 = exp(-pow((h - (0.44 + wave2)) * 8.0, 2.0));
            float rays2 = 0.5 + 0.5 * vnoise(vec2(ang * 18.0 - uTime * 0.15, h * 4.0 + 3.0));
            vec3 aurCol1 = mix(vec3(0.18, 0.92, 0.62), vec3(0.16, 0.78, 0.95), smoothstep(0.24, 0.52, h));
            vec3 aurCol2 = mix(vec3(0.22, 0.85, 0.82), vec3(0.68, 0.42, 0.98), smoothstep(0.32, 0.62, h));
            float frontFade = smoothstep(-0.3, 0.4, -vPos.z);
            col += aurCol1 * band1 * rays1 * 0.52 * uAuroraStrength * frontFade;
            col += aurCol2 * band2 * rays2 * 0.36 * uAuroraStrength * frontFade;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(430, 28, 20), skyMat))

    // Stars
    const starGeo = new THREE.BufferGeometry()
    const starRnd = mulberry32(1225)
    const STAR_COUNT = isAndroid ? 520 : 900
    const starPos = new Float32Array(STAR_COUNT * 3)
    const starCol = new Float32Array(STAR_COUNT * 3)
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.08 + starRnd() * 0.92)
      const r = 370
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const tint = starRnd()
      const c = tint < 0.2 ? new THREE.Color(0xfde68a) : tint < 0.45 ? new THREE.Color(0xbfdbfe) : new THREE.Color(0xffffff)
      starCol[i * 3] = c.r
      starCol[i * 3 + 1] = c.g
      starCol[i * 3 + 2] = c.b
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 2.3, map: snowTex, vertexColors: true, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Luminous Full Moon + Corona + Wide Moonlight Sky Wash
    const moonGroup = new THREE.Group()
    moonGroup.position.set(16, 102, -230)
    const moonMat = new THREE.MeshBasicMaterial({
      map: trackTex(makeMoonTexture(isAndroid ? 256 : 512)),
      fog: false,
      toneMapped: false,
      transparent: true,
      opacity: 1,
    })
    moonGroup.add(new THREE.Mesh(new THREE.CircleGeometry(40, 48), moonMat))
    moonGroup.lookAt(camera.position)
    scene.add(moonGroup)

    const moonHaloMat = new THREE.SpriteMaterial({
      map: trackTex(makeRadialTexture([
        [0, 'rgba(240, 249, 255, 0.85)'],
        [0.24, 'rgba(204, 232, 255, 0.48)'],
        [0.52, 'rgba(130, 192, 250, 0.18)'],
        [1, 'rgba(100, 165, 235, 0)'],
      ])),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    })
    const moonHalo = new THREE.Sprite(moonHaloMat)
    moonHalo.position.set(16, 102, -238)
    moonHalo.scale.set(175, 175, 1)
    scene.add(moonHalo)

    const moonWashMat = new THREE.SpriteMaterial({
      map: trackTex(makeRadialTexture([
        [0, 'rgba(186, 226, 255, 0.42)'],
        [0.42, 'rgba(110, 175, 240, 0.16)'],
        [1, 'rgba(60, 120, 200, 0)'],
      ])),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    })
    const moonSkyWash = new THREE.Sprite(moonWashMat)
    moonSkyWash.position.set(16, 98, -246)
    moonSkyWash.scale.set(390, 340, 1)
    scene.add(moonSkyWash)

    // 2. Lighting
    const hemiLight = new THREE.HemisphereLight(0xaad4ff, 0x162a48, 1.05)
    scene.add(hemiLight)
    const moonLight = new THREE.DirectionalLight(0xdceeff, 1.85)
    moonLight.position.set(55, 120, 55)
    scene.add(moonLight)
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.25)
    rimLight.position.set(16, 102, -140)
    scene.add(rimLight)

    const locoHeadlightPoint = new THREE.PointLight(0xffe08a, 38, 40, 1.45)
    scene.add(locoHeadlightPoint)
    const trainWarmGlow1 = new THREE.PointLight(0xffaa33, 20, 30, 1.6)
    scene.add(trainWarmGlow1)
    const trainWarmGlow2 = new THREE.PointLight(0xffaa33, 16, 26, 1.6)
    scene.add(trainWarmGlow2)

    // 3. Zero-clip Corkscrew Mountain + 3.0-turn Left-to-Right Uphill Spiral
    const MTN_HEIGHT = 72
    const MTN_BASE_R = 46
    const baseConeR = (y: number) => 1.1 + MTN_BASE_R * Math.pow(THREE.MathUtils.clamp(1 - y / MTN_HEIGHT, 0, 1), 1.14)
    const cragDelta = (cosT: number, sinT: number, v: number) => {
      const n1 = fbm(cosT * 2.3 + 4.1, sinT * 2.3 + v * 3.9, 4) - 0.5
      const n2 = fbm(cosT * 5.4 + 11.3, sinT * 5.4 + v * 7.8, 3) - 0.5
      const amp = (1 - Math.pow(v, 2.0)) * 4.4
      return THREE.MathUtils.clamp((n1 * 1.05 + n2 * 0.4) * amp - 0.55, -2.5, 1.05)
    }
    const mountainSurfaceR = (theta: number, y: number) => {
      const v = THREE.MathUtils.clamp(y / MTN_HEIGHT, 0, 1)
      let r = baseConeR(y) + cragDelta(Math.cos(theta), Math.sin(theta), v)
      if (v > 0.98) r *= (1 - v) / 0.02
      return Math.max(0.15, r)
    }

    const SPIRAL_TURNS = 3.0
    const SPIRAL_ANGLE_START = -Math.PI * 0.5
    const SPIRAL_Y_START = 3.8
    const SPIRAL_Y_END = 54.0
    const TRACK_CLEARANCE = 3.6

    const SPIRAL_PTS: THREE.Vector3[] = []
    const SPIRAL_SAMPLES = isAndroid ? 200 : 280
    for (let i = 0; i <= SPIRAL_SAMPLES; i++) {
      const u = i / SPIRAL_SAMPLES
      const angle = SPIRAL_ANGLE_START - u * Math.PI * 2 * SPIRAL_TURNS
      const y = THREE.MathUtils.lerp(SPIRAL_Y_START, SPIRAL_Y_END, u)
      let tunnelPull = 0
      if (u < 0.03) tunnelPull = Math.pow(1 - u / 0.03, 2) * 3.8
      else if (u > 0.97) tunnelPull = Math.pow((u - 0.97) / 0.03, 2) * 3.8
      const r = baseConeR(y) + TRACK_CLEARANCE - tunnelPull
      SPIRAL_PTS.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r))
    }
    const spiralCurve = new THREE.CatmullRomCurve3(SPIRAL_PTS, false, 'centripetal')
    const SPIRAL_TOTAL_LEN = spiralCurve.getLength()

    const UP = new THREE.Vector3(0, 1, 0)
    const getSpiralFrame = (u: number) => {
      const cu = THREE.MathUtils.clamp(u, 0, 1)
      const pos = spiralCurve.getPointAt(cu)
      const tangent = spiralCurve.getTangentAt(cu).normalize()
      const xAxis = new THREE.Vector3().crossVectors(UP, tangent).normalize()
      const up = new THREE.Vector3().crossVectors(tangent, xAxis).normalize()
      const outward = new THREE.Vector3(pos.x, 0, pos.z).normalize()
      return { pos, tangent, xAxis, up, outward }
    }

    // Build Mountain Mesh
    {
      const radSegs = isAndroid ? 72 : 104
      const heightSegs = isAndroid ? 56 : 76
      const geo = new THREE.BufferGeometry()
      const positions: number[] = []
      const colors: number[] = []
      const indices: number[] = []
      const snowCol = new THREE.Color(0xe8f3ff)
      const litRockCol = new THREE.Color(0x4b6a8d)
      const darkRockCol = new THREE.Color(0x15263f)
      const iceCol = new THREE.Color(0xa6ccf0)
      for (let iy = 0; iy <= heightSegs; iy++) {
        const v = iy / heightSegs
        const y = v * MTN_HEIGHT
        for (let ix = 0; ix <= radSegs; ix++) {
          const theta = (ix / radSegs) * Math.PI * 2
          const cosT = Math.cos(theta)
          const sinT = Math.sin(theta)
          const r = mountainSurfaceR(theta, y)
          const n2 = fbm(cosT * 5.4 + 11.3, sinT * 5.4 + v * 7.8, 3) - 0.5
          const py = y + (v > 0.04 && v < 0.96 ? n2 * 0.9 : 0)
          positions.push(cosT * r, py, sinT * r)
          const sunward = Math.max(0, cosT * 0.65 + sinT * 0.45)
          const snowNoise = fbm(cosT * 3.4 + 2.0, sinT * 3.4 + v * 5.5, 3)
          const snowFactor = THREE.MathUtils.smoothstep(v * 0.92 + sunward * 0.26 + snowNoise * 0.34, 0.47, 0.78)
          const c = darkRockCol.clone().lerp(litRockCol, THREE.MathUtils.clamp(sunward * 0.85 + snowNoise * 0.4 + 0.15, 0, 1))
          const snowTint = iceCol.clone().lerp(snowCol, THREE.MathUtils.clamp(v * 0.72 + sunward * 0.48, 0, 1))
          c.lerp(snowTint, snowFactor)
          colors.push(c.r, c.g, c.b)
        }
      }
      for (let iy = 0; iy < heightSegs; iy++) {
        for (let ix = 0; ix < radSegs; ix++) {
          const a = iy * (radSegs + 1) + ix
          const b = a + 1
          const c = a + (radSegs + 1)
          const d = c + 1
          indices.push(a, c, b, b, c, d)
        }
      }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geo.setIndex(indices)
      geo.computeVertexNormals()
      scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 })))
    }

    // Back-side stone tunnel portals
    const addTunnelPortal = (u: number) => {
      const { pos, tangent, xAxis, up } = getSpiralFrame(u)
      const g = new THREE.Group()
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x2a394f, roughness: 0.92 })
      const darkVoidMat = new THREE.MeshBasicMaterial({ color: 0x02050c })
      const wall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.6, 2.2), stoneMat)
      wall.position.set(0, 2.0, 0)
      const archVoid = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 2.35, 12), darkVoidMat)
      archVoid.rotation.x = Math.PI / 2
      archVoid.position.set(0, 1.65, 0)
      const snowTop = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.5, 2.4), new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.9 }))
      snowTop.position.set(0, 4.45, 0)
      g.add(wall, archVoid, snowTop)
      g.position.copy(pos)
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, up, tangent))
      scene.add(g)
    }
    addTunnelPortal(0.004)
    addTunnelPortal(0.994)

    // Valley floor + distant flanking peaks
    const floorGeo = new THREE.CircleGeometry(430, 56)
    floorGeo.rotateX(-Math.PI / 2)
    const floorPos = floorGeo.attributes.position
    for (let i = 0; i < floorPos.count; i++) {
      const x = floorPos.getX(i)
      const z = floorPos.getZ(i)
      const d = Math.hypot(x, z)
      const undul = d > 46 ? (fbm(x * 0.022, z * 0.022, 3) - 0.32) * Math.min(18, (d - 46) * 0.16) : 0
      floorPos.setY(i, undul)
    }
    floorGeo.computeVertexNormals()
    scene.add(new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: 0x8aa8cb, roughness: 0.92, metalness: 0.02 })))

    const addDistantPeak = (x: number, z: number, radius: number, height: number, seed: number) => {
      const g = new THREE.ConeGeometry(radius, height, 20, 12)
      const p = g.attributes.position
      const cols: number[] = []
      const snowC = new THREE.Color(0xdbeafe)
      const rockC = new THREE.Color(0x162a47)
      for (let i = 0; i < p.count; i++) {
        let vx = p.getX(i)
        const vy = p.getY(i)
        let vz = p.getZ(i)
        const v = (vy + height / 2) / height
        const n = (fbm(vx * 0.07 + seed, vz * 0.07 + seed, 3) - 0.5) * radius * 0.42 * (1 - v * 0.9)
        vx += n
        vz += n * 0.8
        p.setXYZ(i, vx, vy, vz)
        const sf = THREE.MathUtils.smoothstep(v + (vx > 0 ? 0.14 : -0.06) + (fbm(vx * 0.12 + seed, vy * 0.12, 2) - 0.5) * 0.25, 0.42, 0.72)
        const col = rockC.clone().lerp(snowC, sf)
        cols.push(col.r, col.g, col.b)
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }))
      m.position.set(x, height / 2 - 2, z)
      scene.add(m)
    }
    addDistantPeak(-92, -70, 44, 64, 11)
    addDistantPeak(-118, 10, 38, 50, 22)
    addDistantPeak(98, -76, 48, 68, 33)
    addDistantPeak(122, 14, 38, 48, 44)
    addDistantPeak(-32, -130, 54, 60, 55)
    addDistantPeak(48, -136, 50, 56, 66)

    // 4. Twin Rails, Ties, Sculpted Snow-Carved Cliff Ledge & Trackside Lanterns
    const GAUGE = 0.72
    const railPtsL: THREE.Vector3[] = []
    const railPtsR: THREE.Vector3[] = []
    const deckPts: THREE.Vector3[] = []
    const railSegs = isAndroid ? 180 : 280
    for (let i = 0; i <= railSegs; i++) {
      const u = i / railSegs
      const { pos, outward } = getSpiralFrame(u)
      railPtsL.push(pos.clone().addScaledVector(outward, -GAUGE))
      railPtsR.push(pos.clone().addScaledVector(outward, GAUGE))
      deckPts.push(pos.clone().add(new THREE.Vector3(0, -0.22, 0)))
    }
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.24 })
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPtsL), railSegs, 0.095, 5, false), railMat))
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPtsR), railSegs, 0.095, 5, false), railMat))
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(deckPts), railSegs, 0.34, 5, false), new THREE.MeshStandardMaterial({ color: 0x332014, roughness: 0.9 })))

    const TIE_COUNT = isAndroid ? 260 : 400
    const tieInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.35, 0.16, 0.32), new THREE.MeshStandardMaterial({ color: 0x4d311e, roughness: 0.92 }), TIE_COUNT)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < TIE_COUNT; i++) {
      const u = 0.01 + (i / (TIE_COUNT - 1)) * 0.98
      const { pos, tangent, xAxis, up } = getSpiralFrame(u)
      dummy.position.copy(pos).addScaledVector(up, -0.1)
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, up, tangent))
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      tieInst.setMatrixAt(i, dummy.matrix)
    }
    scene.add(tieInst)

    // Continuous movie-authentic snow-and-rock cliff shelf beneath the spiral
    {
      const segs = isAndroid ? 180 : 260
      const profile = [
        { out: -4.2, dy: 0.45, snow: 0.92 },
        { out: -1.45, dy: -0.10, snow: 0.88 },
        { out: 1.55, dy: -0.10, snow: 0.96 },
        { out: 1.95, dy: -0.68, snow: 0.84 },
        { out: 0.65, dy: -3.2, snow: 0.46 },
        { out: -3.6, dy: -7.8, snow: 0.25 },
      ]
      const P = profile.length
      const positions: number[] = []
      const colors: number[] = []
      const indices: number[] = []
      const snowTopCol = new THREE.Color(0xeaf4ff)
      const snowShadeCol = new THREE.Color(0x9fc2e6)
      const rockCliffCol = new THREE.Color(0x213959)

      for (let i = 0; i <= segs; i++) {
        const u = i / segs
        const { pos, outward } = getSpiralFrame(u)
        const theta = Math.atan2(pos.z, pos.x)
        const sunward = Math.max(0, Math.cos(theta) * 0.6 + Math.sin(theta) * 0.45)
        for (let j = 0; j < P; j++) {
          const pr = profile[j]
          const ripple = j >= 2 && j <= 4
            ? (fbm(Math.cos(theta) * 6.5 + j * 1.9, Math.sin(theta) * 6.5 + u * 26.0, 4) - 0.5) * (j === 4 ? 2.6 : 0.75)
            : 0
          const outOff = pr.out + ripple
          const dyOff = pr.dy + (j === 3 ? ripple * 0.65 : j === 4 ? ripple * 1.15 : 0)
          const vx = pos.x + outward.x * outOff
          const vy = Math.max(0.05, pos.y + dyOff)
          const vz = pos.z + outward.z * outOff
          positions.push(vx, vy, vz)
          const sNoise = fbm(vx * 0.14, vz * 0.14 + vy * 0.18, 3)
          const snowMix = THREE.MathUtils.clamp(pr.snow + (sNoise - 0.45) * 0.35 + sunward * 0.12, 0, 1)
          const baseSnow = snowShadeCol.clone().lerp(snowTopCol, THREE.MathUtils.clamp(0.45 + sunward * 0.55, 0, 1))
          const c = rockCliffCol.clone().lerp(baseSnow, snowMix)
          colors.push(c.r, c.g, c.b)
        }
      }
      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < P - 1; j++) {
          const a = i * P + j
          const b = a + 1
          const c = (i + 1) * P + j
          const d = c + 1
          indices.push(a, c, b, b, c, d)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geo.setIndex(indices)
      geo.computeVertexNormals()
      scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.88, metalness: 0.03, side: THREE.DoubleSide,
      })))
    }

    // Trackside lanterns
    const lanternSprites: THREE.Sprite[] = []
    const lanternPostGeo = new THREE.CylinderGeometry(0.055, 0.075, 1.85, 6)
    const lanternPostMat = new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.85 })
    const bulbGeo = new THREE.SphereGeometry(0.18, 8, 8)
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a })
    const lanternStep = isAndroid ? 2 : 1
    for (let i = 3; i <= 45; i += lanternStep) {
      const u = 0.02 + (i / 48) * 0.96
      const { pos, outward } = getSpiralFrame(u)
      const base = pos.clone().addScaledVector(outward, 1.38)
      const post = new THREE.Mesh(lanternPostGeo, lanternPostMat)
      post.position.copy(base).add(new THREE.Vector3(0, 0.92, 0))
      const bulb = new THREE.Mesh(bulbGeo, bulbMat)
      bulb.position.copy(base).add(new THREE.Vector3(0, 1.94, 0))
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: warmGlowTex, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
      }))
      halo.position.copy(bulb.position)
      halo.scale.set(3.6, 3.6, 1)
      scene.add(post, bulb, halo)
      lanternSprites.push(halo)
    }

    // 5. 5-Tier Scalloped Snow-Laden Alpine Spruce Trees (3 instanced draw calls)
    {
      const foliageGeos: THREE.BufferGeometry[] = []
      const snowGeos: THREE.BufferGeometry[] = []
      const rnd = mulberry32(888)
      const tiers = [
        { y: 1.5, r: 1.95, h: 1.7, lobes: 9, cBot: 0x0a241b, cTop: 0x133b2d },
        { y: 2.55, r: 1.62, h: 1.6, lobes: 8, cBot: 0x0c2b20, cTop: 0x174534 },
        { y: 3.55, r: 1.3, h: 1.5, lobes: 8, cBot: 0x0f3225, cTop: 0x1b4f3c },
        { y: 4.45, r: 0.96, h: 1.35, lobes: 7, cBot: 0x123a2b, cTop: 0x1f5a45 },
        { y: 5.25, r: 0.62, h: 1.25, lobes: 7, cBot: 0x144231, cTop: 0x24664e },
      ]
      const makeScallopedCone = (yBase: number, radius: number, height: number, lobes: number, cBotHex: number, cTopHex: number, twist: number, isSnow: boolean) => {
        const g = new THREE.ConeGeometry(radius, height, lobes * 2, 2, false)
        const p = g.attributes.position
        const cols = new Float32Array(p.count * 3)
        const cBot = new THREE.Color(cBotHex)
        const cTop = new THREE.Color(cTopHex)
        for (let i = 0; i < p.count; i++) {
          let x = p.getX(i)
          let y = p.getY(i)
          let z = p.getZ(i)
          const frac = (y + height / 2) / height
          const ang = Math.atan2(z, x)
          const lobeWave = Math.cos(ang * lobes + twist)
          const radialScale = 1.0 + (1 - frac) * (lobeWave * 0.24 + (rnd() - 0.5) * 0.06)
          x *= radialScale
          z *= radialScale
          if (frac < 0.45) y -= (1 - frac / 0.45) * Math.max(0, lobeWave) * (isSnow ? 0.14 : 0.24)
          p.setXYZ(i, x, y + yBase, z)
          const col = cBot.clone().lerp(cTop, frac)
          cols[i * 3] = col.r
          cols[i * 3 + 1] = col.g
          cols[i * 3 + 2] = col.b
        }
        g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
        g.computeVertexNormals()
        return g
      }
      tiers.forEach((t, idx) => {
        const twist = idx * 0.7
        foliageGeos.push(makeScallopedCone(t.y, t.r, t.h, t.lobes, t.cBot, t.cTop, twist, false))
        snowGeos.push(makeScallopedCone(t.y + t.h * 0.19, t.r * 0.84, t.h * 0.72, t.lobes, 0xbfd8f2, 0xf2f8ff, twist, true))
      })
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 1.3, 7)
      trunkGeo.translate(0, 0.65, 0)

      const TREE_COUNT = isAndroid ? 165 : 260
      const treeRnd = mulberry32(377)
      const instFoliage = new THREE.InstancedMesh(mergeSimpleGeos(foliageGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), TREE_COUNT)
      const instSnow = new THREE.InstancedMesh(mergeSimpleGeos(snowGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), TREE_COUNT)
      const instTrunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x2c1b10, roughness: 0.95 }), TREE_COUNT)

      const spiralCheckPts: THREE.Vector3[] = []
      for (let i = 0; i <= 160; i++) spiralCheckPts.push(spiralCurve.getPointAt(i / 160))
      const isClearOfTrack = (x: number, y: number, z: number) => {
        for (const sp of spiralCheckPts) {
          if (Math.abs(sp.y - y) < 5.5) {
            const dx = sp.x - x
            const dz = sp.z - z
            if (dx * dx + dz * dz < 22) return false
          }
        }
        return true
      }

      let tPlaced = 0
      const mtnLimit = Math.floor(TREE_COUNT * 0.36)
      for (let attempt = 0; attempt < 900 && tPlaced < TREE_COUNT; attempt++) {
        let x: number, y: number, z: number, s: number
        if (tPlaced < mtnLimit) {
          y = 1.8 + treeRnd() * 36
          const theta = treeRnd() * Math.PI * 2
          const r = mountainSurfaceR(theta, y) - 0.1
          x = Math.cos(theta) * r
          z = Math.sin(theta) * r
          if (!isClearOfTrack(x, y, z)) continue
          s = (0.48 + treeRnd() * 0.45) * (1 - y / 82)
        } else {
          const theta = treeRnd() * Math.PI * 2
          const r = 49 + treeRnd() * 78
          x = Math.cos(theta) * r
          z = Math.sin(theta) * r
          y = Math.max(0, (fbm(x * 0.022, z * 0.022, 3) - 0.32) * Math.min(18, (r - 46) * 0.16)) - 0.35
          s = 0.72 + treeRnd() * 1.1
        }
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, treeRnd() * Math.PI * 2, 0)
        dummy.scale.set(s, s * (0.88 + treeRnd() * 0.34), s)
        dummy.updateMatrix()
        instFoliage.setMatrixAt(tPlaced, dummy.matrix)
        instSnow.setMatrixAt(tPlaced, dummy.matrix)
        instTrunk.setMatrixAt(tPlaced, dummy.matrix)
        tPlaced++
      }
      instFoliage.count = instSnow.count = instTrunk.count = tPlaced
      scene.add(instFoliage, instSnow, instTrunk)
    }

    // 6. Articulated Pere Marquette No. 1225 Polar Express
    const matIron = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.38, metalness: 0.7 })
    const matSmokebox = new THREE.MeshStandardMaterial({ color: 0x263347, roughness: 0.44, metalness: 0.65 })
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.24, metalness: 0.88 })
    const matSteel = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.22, metalness: 0.9 })
    const matNavy = new THREE.MeshStandardMaterial({ color: 0x13294b, roughness: 0.52, metalness: 0.22 })
    const matWheelRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.42, metalness: 0.5 })
    const matFirebox = new THREE.MeshBasicMaterial({ color: 0xff6b1a })
    const matWreath = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 })
    const matBowRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })

    const spinningWheels: Array<{ mesh: THREE.Group; radius: number }> = []
    const sideRods: Array<{ mesh: THREE.Mesh; baseY: number; baseZ: number }> = []

    const makeSpokedWheel = (radius: number, isDriver: boolean) => {
      const wg = new THREE.Group()
      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.14, 7, 14), matSteel)
      rim.rotation.y = Math.PI / 2
      const center = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.86, 0.1, 12), isDriver ? matWheelRed : matIron)
      center.rotation.z = Math.PI / 2
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, 0.18, 8), matBrass)
      hub.rotation.z = Math.PI / 2
      wg.add(rim, center, hub)
      const spokeGeo = new THREE.BoxGeometry(0.13, radius * 1.65, 0.055)
      for (let a = 0; a < 4; a++) {
        const sp = new THREE.Mesh(spokeGeo, matSteel)
        sp.rotation.x = (a * Math.PI) / 4
        wg.add(sp)
      }
      spinningWheels.push({ mesh: wg, radius })
      return wg
    }

    const buildBogie = (zOff: number) => {
      const bg = new THREE.Group()
      bg.position.set(0, 0.34, zOff)
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 1.45), matIron)
      frame.position.y = 0.08
      bg.add(frame)
      for (const wz of [-0.46, 0.46]) {
        for (const wx of [-0.72, 0.72]) {
          const w = makeSpokedWheel(0.32, false)
          w.position.set(wx, 0, wz)
          bg.add(w)
        }
      }
      return bg
    }

    const locoGroup = new THREE.Group()
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0.34 } },
      vertexShader: `
        varying float vDist;
        void main() {
          vDist = clamp(position.z / 24.0, 0.0, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vDist;
        void main() {
          float fade = pow(1.0 - vDist, 1.75) * smoothstep(0.0, 0.05, vDist);
          vec3 col = mix(vec3(1.0, 0.97, 0.8), vec3(1.0, 0.80, 0.32), vDist);
          gl_FragColor = vec4(col, fade * uOpacity);
        }
      `,
    })
    const lampFlareMat = new THREE.SpriteMaterial({
      map: warmGlowTex, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending,
    })

    // Assemble Locomotive 1225
    {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 5.5), matIron)
      frame.position.set(0, 0.76, 0.15)
      const firebox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 1.15), matFirebox)
      firebox.position.set(0, 0.56, -1.45)
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.74, 3.55, 18), matIron)
      boiler.rotation.x = Math.PI / 2
      boiler.position.set(0, 1.72, 0.58)
      const smokebox = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.05, 18), matSmokebox)
      smokebox.rotation.x = Math.PI / 2
      smokebox.position.set(0, 1.72, 2.42)
      const frontDoor = new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), matSmokebox)
      frontDoor.rotation.x = Math.PI / 2
      frontDoor.position.set(0, 1.72, 2.86)
      locoGroup.add(frame, firebox, boiler, smokebox, frontDoor)

      for (const bz of [-0.85, -0.1, 0.65, 1.4, 1.95]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.038, 7, 18), matBrass)
        band.position.set(0, 1.72, bz)
        locoGroup.add(band)
      }
      for (const sx of [-1, 1]) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 4.1), matIron)
        board.position.set(sx * 0.82, 1.24, 0.75)
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 4.12), matSteel)
        trim.position.set(sx * 0.94, 1.24, 0.75)
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.9, 6), matBrass)
        rail.rotation.x = Math.PI / 2
        rail.position.set(sx * 0.76, 1.98, 0.85)
        locoGroup.add(board, trim, rail)
      }
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.19, 0.98, 12), matSmokebox)
      stack.position.set(0, 2.72, 2.35)
      const stackRim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 7, 14), matBrass)
      stackRim.rotation.x = Math.PI / 2
      stackRim.position.set(0, 3.21, 2.35)
      const steamDome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.48, 12), matIron)
      steamDome.position.set(0, 2.48, 0.95)
      const steamCap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), matBrass)
      steamCap.position.set(0, 2.7, 0.95)
      const sandDome = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.42, 12), matIron)
      sandDome.position.set(0, 2.45, 0.02)
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.24, 8), matBrass)
      bell.position.set(0, 2.58, 1.68)
      locoGroup.add(stack, stackRim, steamDome, steamCap, sandDome, bell)

      const cabSideMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeCabSideTexture()),
        emissive: new THREE.Color(0xffb830),
        emissiveMap: trackTex(makeCabEmissiveTexture()),
        emissiveIntensity: 1.5,
        roughness: 0.45,
        metalness: 0.4,
      })
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.92, 1.72), [cabSideMat, cabSideMat, matIron, matIron, matIron, matIron])
      cab.position.set(0, 1.82, -1.82)
      const cabBaseRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 1.72, 14, 1, false, Math.PI * 0.5, Math.PI), matSmokebox)
      cabBaseRoof.rotation.x = Math.PI / 2
      cabBaseRoof.scale.set(1, 1, 0.28)
      cabBaseRoof.position.set(0, 2.75, -1.82)
      const cabRoofMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeRoofSnowTexture(1225, 0.85)),
        roughness: 0.84,
        metalness: 0.04,
        emissive: new THREE.Color(0x1e3b5e),
        emissiveIntensity: 0.22,
      })
      const cabSnowCap = new THREE.Mesh(buildSculptedRoofSnowGeo(1.74, 0.96, 1225, 0.75, []), cabRoofMat)
      cabSnowCap.position.set(0, 2.76, -1.82)
      locoGroup.add(cab, cabBaseRoof, cabSnowCap)

      const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 7, 14), matWreath)
      wreath.position.set(0, 1.52, 3.04)
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.1), matBowRed)
      bow.position.set(0, 1.24, 3.08)
      const pilotBeam = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 0.24), matIron)
      pilotBeam.position.set(0, 0.72, 2.96)
      locoGroup.add(wreath, bow, pilotBeam)
      for (let i = -3; i <= 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.06), matSteel)
        slat.position.set(i * 0.21, 0.42, 3.24 - Math.abs(i) * 0.06)
        slat.rotation.x = 0.58
        locoGroup.add(slat)
      }
      for (const wz of [-0.72, 0.18, 1.08, 1.98]) {
        for (const wx of [-0.76, 0.76]) {
          const w = makeSpokedWheel(0.54, true)
          w.position.set(wx, 0.54, wz)
          locoGroup.add(w)
        }
      }
      for (const sx of [-1, 1]) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.85, 10), matSmokebox)
        cyl.rotation.x = Math.PI / 2
        cyl.position.set(sx * 0.82, 0.64, 2.48)
        const rod = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 2.86), matSteel)
        rod.position.set(sx * 0.86, 0.54, 0.63)
        locoGroup.add(cyl, rod)
        sideRods.push({ mesh: rod, baseY: 0.54, baseZ: 0.63 })
      }
      for (const wx of [-0.72, 0.72]) {
        const tw = makeSpokedWheel(0.32, false)
        tw.position.set(wx, 0.34, -1.9)
        const pw = makeSpokedWheel(0.3, false)
        pw.position.set(wx, 0.32, 2.75)
        locoGroup.add(tw, pw)
      }
      const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.38, 10), matBrass)
      lampHousing.rotation.x = Math.PI / 2
      lampHousing.position.set(0, 2.04, 3.02)
      const lampFlare = new THREE.Sprite(lampFlareMat)
      lampFlare.position.set(0, 2.04, 3.28)
      lampFlare.scale.set(4.8, 4.8, 1)
      const beamGeo = new THREE.ConeGeometry(4.4, 24, 18, 1, true)
      beamGeo.translate(0, -12, 0)
      beamGeo.rotateX(-Math.PI / 2)
      const beam = new THREE.Mesh(beamGeo, beamMat)
      beam.position.set(0, 2.02, 3.16)
      locoGroup.add(lampHousing, lampFlare, beam)
    }

    const buildTender = () => {
      const g = new THREE.Group()
      const sideMat = new THREE.MeshStandardMaterial({ map: trackTex(makeTenderSideTexture()), roughness: 0.45, metalness: 0.55 })
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.46, 3.7), [sideMat, sideMat, matIron, matIron, matIron, matIron])
      body.position.set(0, 1.38, 0)
      g.add(body)
      const coalMat = new THREE.MeshStandardMaterial({ color: 0x0a0e16, roughness: 0.95 })
      for (const [cx, cy, cz, rx, ry, rz] of [
        [0, 2.12, 0.28, 0.68, 0.44, 1.22],
        [-0.24, 2.25, -0.05, 0.44, 0.32, 0.58],
        [0.22, 2.28, 0.55, 0.46, 0.34, 0.62],
      ]) {
        const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), coalMat)
        lump.scale.set(rx, ry, rz)
        lump.position.set(cx, cy, cz)
        g.add(lump)
      }
      // Wind-drifted snow blanket piled on the rear tender water deck & coal bunker rim
      const tenderSnowMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeRoofSnowTexture(1551, 0.9)),
        roughness: 0.85,
        metalness: 0.04,
        emissive: new THREE.Color(0x1e3b5e),
        emissiveIntensity: 0.22,
      })
      const tenderRearSnow = new THREE.Mesh(buildSculptedRoofSnowGeo(1.18, 0.84, 1551, 0.65, []), tenderSnowMat)
      tenderRearSnow.position.set(0, 2.08, -1.16)
      g.add(tenderRearSnow)
      for (const side of [-0.79, 0.79]) {
        const rimSnow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.35, 8).rotateX(Math.PI / 2), tenderSnowMat)
        rimSnow.scale.set(1, 0.62, 1)
        rimSnow.position.set(side, 2.13, 0.48)
        g.add(rimSnow)
      }
      g.add(buildBogie(-1.05), buildBogie(1.05))
      return g
    }

    const buildPullmanCoach = (kind: 'baggage' | 'dining' | 'passenger' | 'observation', roofSeed: number) => {
      const g = new THREE.Group()
      const len = kind === 'baggage' ? 4.35 : 5.3
      const sideMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeCoachSideTexture(kind)),
        emissive: new THREE.Color(0xffb830),
        emissiveMap: trackTex(makeCoachEmissiveTexture(kind)),
        emissiveIntensity: 1.45,
        roughness: 0.48,
        metalness: 0.22,
      })
      const under = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.28, len + 0.35), matIron)
      under.position.set(0, 0.66, 0)
      const batt = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.32, 1.25), matSmokebox)
      batt.position.set(0, 0.46, 0)
      g.add(under, batt)
      for (const ez of [-len / 2 - 0.14, len / 2 + 0.14]) {
        if (kind === 'observation' && ez < 0) continue
        const bel = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.48, 0.28), matIron)
        bel.position.set(0, 1.52, ez)
        g.add(bel)
      }
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.66, len), [sideMat, sideMat, matNavy, matIron, matNavy, matNavy])
      body.position.set(0, 1.56, 0)
      // Underlying dark Pullman steel roof + uniquely sculpted 3D wind-drifted snow blanket on every carriage!
      const baseRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.89, 0.89, len + 0.04, 14, 1, false, Math.PI * 0.5, Math.PI), matSmokebox)
      baseRoof.rotation.x = Math.PI / 2
      baseRoof.scale.set(1, 1, 0.30)
      baseRoof.position.set(0, 2.37, 0)

      const ventZs = [-1.4, 0, 1.4] as const
      const snowAmt = kind === 'baggage' ? 0.78 : kind === 'observation' ? 0.96 : 0.84 + (roofSeed % 3) * 0.05
      const depthScale = kind === 'baggage' ? 0.82 : kind === 'observation' ? 1.12 : 0.92 + (roofSeed % 3) * 0.1
      const coachSnowMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeRoofSnowTexture(roofSeed, snowAmt)),
        roughness: 0.85,
        metalness: 0.04,
        emissive: new THREE.Color(0x1e3b5e),
        emissiveIntensity: 0.22,
      })
      const snowBlanket = new THREE.Mesh(buildSculptedRoofSnowGeo(len, 0.95, roofSeed, depthScale, ventZs), coachSnowMat)
      snowBlanket.position.set(0, 2.38, 0)
      g.add(body, baseRoof, snowBlanket)
      for (const vz of ventZs) {
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.20, 7), matBrass)
        vent.position.set(0, 2.89, vz)
        g.add(vent)
      }
      const coachHalo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: warmGlowTex, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending,
      }))
      coachHalo.position.set(0, 1.65, 0)
      coachHalo.scale.set(5.4, 2.6, 1)
      g.add(coachHalo)
      if (kind === 'observation') {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.14, 0.65), matIron)
        deck.position.set(0, 0.78, -len / 2 - 0.32)
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 0.08), matBrass)
        rail.position.set(0, 1.12, -len / 2 - 0.62)
        const tailLamp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: warmGlowTex, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending,
        }))
        tailLamp.position.set(0, 1.24, -len / 2 - 0.72)
        tailLamp.scale.set(2.8, 2.8, 1)
        g.add(deck, rail, tailLamp)
      }
      g.add(buildBogie(-len * 0.33), buildBogie(len * 0.33))
      return g
    }

    const TRAIN_SCALE = 1.24
    const consist = [
      { mesh: locoGroup, arcOffset: 0 },
      { mesh: buildTender(), arcOffset: 5.1 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('baggage', 201), arcOffset: 9.7 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('dining', 307), arcOffset: 15.1 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('passenger', 419), arcOffset: 20.9 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('observation', 523), arcOffset: 26.7 * TRAIN_SCALE },
    ]
    for (const car of consist) {
      car.mesh.scale.setScalar(TRAIN_SCALE)
      scene.add(car.mesh)
    }

    // 7. 3D Steam Plume + Snowfall
    const STEAM_POOL = isAndroid ? 34 : 56
    const steamPuffs = Array.from({ length: STEAM_POOL }, () => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0, depthWrite: false }))
      scene.add(sp)
      return { sprite: sp, active: false, age: 0, life: 2.4, vel: new THREE.Vector3(), s0: 1.25, s1: 6.8 }
    })
    let steamCursor = 0
    const spawnSteam3D = (pos: THREE.Vector3) => {
      const p = steamPuffs[steamCursor]
      steamCursor = (steamCursor + 1) % STEAM_POOL
      p.active = true
      p.age = 0
      p.life = 2.1 + Math.random() * 1.1
      p.sprite.position.copy(pos)
      p.vel.set((Math.random() - 0.5) * 1.4, 2.7 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4)
      p.s0 = 1.25
      p.s1 = 6.4 + Math.random() * 2.4
    }

    const SNOW_COUNT = isAndroid ? 700 : 1400
    const snowGeo = new THREE.BufferGeometry()
    const snowPositions = new Float32Array(SNOW_COUNT * 3)
    const snowSpeeds = new Float32Array(SNOW_COUNT)
    const sRnd = mulberry32(909)
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3] = (sRnd() - 0.5) * 220
      snowPositions[i * 3 + 1] = sRnd() * 118
      snowPositions[i * 3 + 2] = (sRnd() - 0.5) * 220
      snowSpeeds[i] = 3.2 + sRnd() * 4.5
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3))
    scene.add(new THREE.Points(snowGeo, new THREE.PointsMaterial({
      size: 1.15, map: snowTex, color: 0xf0f8ff, transparent: true, opacity: 0.76, depthWrite: false,
    })))

    // Theme application
    const applyTheme = (p: SkyPhase) => {
      const key = p === 'night' ? 'night' : p === 'dusk' || p === 'dawn' ? 'dusk' : 'day'
      const th = THEMES[key]
      skyUniforms.uTopColor.value.setHex(th.top)
      skyUniforms.uMidColor.value.setHex(th.mid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uAuroraStrength.value = th.aurora
      fog.color.setHex(th.fog)
      starMat.opacity = th.stars
      moonLight.intensity = th.moon
      rimLight.intensity = th.rim
      hemiLight.intensity = th.hemi
      moonMat.opacity = th.moonOp
      moonHaloMat.opacity = th.moonOp
      moonWashMat.opacity = th.moonOp * 0.9
      beamMat.uniforms.uOpacity.value = th.beam
      lampFlareMat.opacity = Math.min(1, th.lantern + 0.1)
      for (const sp of lanternSprites) sp.material.opacity = th.lantern
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

    // Resize listener (cached dimensions, zero layout thrashing in rAF loop!)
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

    // Animation loop: play one complete uphill climb (bottom-left -> top-right peak) without looping,
    // then notify PolarExpressStage to smoothly transition to the next scene.
    const CONSIST_LEN_U = (29.5 * TRAIN_SCALE) / SPIRAL_TOTAL_LEN
    const U_COMPLETE = 0.945 + CONSIST_LEN_U
    let trainU = 0.105
    let hasCompleted = false
    let wheelTravel = 0
    let steamAcc = 0
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false
    const stackOffset = new THREE.Vector3(0, 3.28, 2.35)
    const headLightOffset = new THREE.Vector3(0, 2.2, 7.0)
    const tmpPos = new THREE.Vector3()
    const basis = new THREE.Matrix4()

    const tick = (now: number) => {
      if (destroyed || pausedRef.current) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
      lastNow = now
      const tSec = now * 0.001
      skyUniforms.uTime.value = tSec

      const speedU = 0.044
      if (!hasCompleted) {
        trainU += dt * speedU
        if (trainU >= U_COMPLETE) {
          hasCompleted = true
          onCompleteRef.current?.()
        }
      }

      wheelTravel += dt * speedU * SPIRAL_TOTAL_LEN
      for (const w of spinningWheels) {
        w.mesh.rotation.x = wheelTravel / (w.radius * TRAIN_SCALE)
      }
      const crankAng = wheelTravel / (0.54 * TRAIN_SCALE)
      for (const sr of sideRods) {
        sr.mesh.position.y = sr.baseY + Math.sin(crankAng) * 0.16
        sr.mesh.position.z = sr.baseZ + Math.cos(crankAng) * 0.16
      }

      for (let i = 0; i < consist.length; i++) {
        const car = consist[i]
        const carU = trainU - car.arcOffset / SPIRAL_TOTAL_LEN
        if (carU < 0.025 || carU > 0.975) {
          car.mesh.visible = false
          continue
        }
        car.mesh.visible = true
        const { pos, tangent, xAxis, up, outward } = getSpiralFrame(carU)
        car.mesh.position.copy(pos)
        basis.makeBasis(xAxis, up, tangent)
        car.mesh.quaternion.setFromRotationMatrix(basis)

        if (i === 0) {
          tmpPos.copy(headLightOffset).multiplyScalar(TRAIN_SCALE).applyQuaternion(car.mesh.quaternion).add(pos)
          locoHeadlightPoint.position.copy(tmpPos)
          steamAcc += dt
          if (steamAcc > 0.08) {
            steamAcc = 0
            tmpPos.copy(stackOffset).multiplyScalar(TRAIN_SCALE).applyQuaternion(car.mesh.quaternion).add(pos)
            spawnSteam3D(tmpPos)
          }
        } else if (i === 3) {
          trainWarmGlow1.position.copy(pos).add(new THREE.Vector3(0, 2.4, 0)).addScaledVector(outward, 3.0)
        } else if (i === 5) {
          trainWarmGlow2.position.copy(pos).add(new THREE.Vector3(0, 2.4, 0)).addScaledVector(outward, 3.0)
        }
      }

      for (const p of steamPuffs) {
        if (!p.active) continue
        p.age += dt
        if (p.age >= p.life) {
          p.active = false
          p.sprite.material.opacity = 0
          continue
        }
        const f = p.age / p.life
        p.sprite.position.addScaledVector(p.vel, dt)
        const s = THREE.MathUtils.lerp(p.s0, p.s1, 1 - Math.pow(1 - f, 2.2))
        p.sprite.scale.set(s, s, 1)
        p.sprite.material.opacity = Math.sin(f * Math.PI) * 0.58
      }

      const spAttr = snowGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < SNOW_COUNT; i++) {
        let y = spAttr.getY(i) - snowSpeeds[i] * dt
        const x = spAttr.getX(i) + Math.sin(tSec * 0.6 + i) * 0.9 * dt
        if (y < -2) y = 115
        spAttr.setXY(i, x, y)
      }
      spAttr.needsUpdate = true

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
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
        const mat = (obj as THREE.Mesh).material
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
      data-corkscrew-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
