import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { SkyPhase } from '../sky/skyEngine'

export interface GrandViaduct3DProps {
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

function makeRadialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [offset, color] of stops) grd.addColorStop(offset, color)
  g.fillStyle = grd
  g.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * High-detail weathered Romanesque red-brick masonry texture with subtle frost & warm mortar courses.
 */
function makeWeatheredBrickTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#2d1418'
  g.fillRect(0, 0, 512, 512)
  const rnd = mulberry32(9217)
  const rows = 32
  const cols = 14
  const rh = 512 / rows
  const cw = 512 / cols
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5)
    for (let col = -1; col <= cols; col++) {
      const shade = 0.74 + rnd() * 0.5
      const red = Math.min(255, Math.round(172 * shade))
      const grn = Math.min(255, Math.round(76 * shade))
      const blu = Math.min(255, Math.round(68 * shade))
      g.fillStyle = `rgb(${red},${grn},${blu})`
      g.fillRect(col * cw + off + 1.15, r * rh + 1.15, cw - 2.3, rh - 2.3)
      if (rnd() < 0.28) {
        g.fillStyle = 'rgba(216, 236, 255, 0.15)'
        g.fillRect(col * cw + off + 1.15, r * rh + 1.15, cw - 2.3, 1.5)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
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

function makeRoofSnowTexture(seed: number, snowAmount = 0.82, withFootprints = false): THREE.CanvasTexture {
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

  if (withFootprints) {
    for (let i = 0; i < 8; i++) {
      const fx = 58 + i * 26
      const fy = 128 + (i % 2 === 0 ? -10 : 10) + (rnd() - 0.5) * 2.5
      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)'
      ctx.beginPath()
      ctx.ellipse(fx - 1.5, fy - 1.2, 8.2, 4.6, 0.08, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(30, 58, 102, 0.72)'
      ctx.beginPath()
      ctx.ellipse(fx, fy, 7.5, 4.2, 0.08, 0, Math.PI * 2)
      ctx.fill()
    }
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

    const clerestory = absX < halfW * 0.56 ? 0.17 * Math.pow(Math.cos((absX / (halfW * 0.56)) * Math.PI * 0.5), 1.35) : 0
    const dune =
      Math.sin(vz * f1 + ph1) * 0.075 +
      Math.cos(vz * f2 + vx * 2.2 + ph2) * 0.052 +
      Math.sin(vz * 3.8 - ph3) * 0.024

    const distEnd = Math.max(0, halfLen - Math.abs(vz))
    const endPillow = distEnd < 0.42 ? Math.pow(distEnd / 0.42, 0.52) : 1.0

    const eaveScallop = (1 - crownFrac) * (0.045 * Math.sin(vz * 3.1 + ph3) + 0.03 * Math.cos(vz * 5.4 + ph4))
    const eaveDroop = (1 - crownFrac) * (0.04 * Math.sin(vz * 2.9 + ph4) - 0.02)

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

function makeObservationRearTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const nav = ctx.createLinearGradient(0, 0, 0, H)
  nav.addColorStop(0, '#1e3a63')
  nav.addColorStop(0.5, '#122645')
  nav.addColorStop(1, '#081224')
  ctx.fillStyle = nav
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#7f1d1d'
  ctx.fillRect(0, 44, W, 118)
  ctx.fillStyle = '#eab308'
  ctx.fillRect(0, 42, W, 4)
  ctx.fillRect(0, 162, W, 4)

  // Center mahogany vestibule door + flanking arched observation windows
  const drawGlowPane = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = '#240808'
    ctx.beginPath()
    ctx.roundRect(x - 3, y - 3, w + 6, h + 6, [12, 12, 3, 3])
    ctx.fill()
    const wg = ctx.createLinearGradient(0, y, 0, y + h)
    wg.addColorStop(0, '#fffbeb')
    wg.addColorStop(0.5, '#fde047')
    wg.addColorStop(1, '#d97706')
    ctx.fillStyle = wg
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, [9, 9, 2, 2])
    ctx.fill()
  }
  drawGlowPane(32, 60, 48, 82)
  drawGlowPane(176, 60, 48, 82)
  // Center door frame + upper glass window
  ctx.fillStyle = '#1e110a'
  ctx.fillRect(96, 54, 64, 186)
  ctx.strokeStyle = '#eab308'
  ctx.lineWidth = 3
  ctx.strokeRect(98, 56, 60, 182)
  drawGlowPane(106, 66, 44, 72)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeObservationRearEmissiveTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#ffc94a'
  for (const [x, y, w, h] of [
    [32, 60, 48, 82],
    [176, 60, 48, 82],
    [106, 66, 44, 72],
  ] as const) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, [9, 9, 2, 2])
    ctx.fill()
  }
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

/**
 * Multi-lobed turbulent cumulus steam puff sprite + vertical golden ice reflection streak texture.
 */
function makeCumulusSteamTexture(): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const g = c.getContext('2d')!
  const rnd = mulberry32(5512)
  const lobes: Array<[number, number, number, number]> = [
    [128, 134, 86, 0.52],
    [94, 126, 66, 0.48],
    [162, 132, 64, 0.46],
    [116, 102, 62, 0.54],
    [148, 108, 56, 0.48],
    [82, 148, 50, 0.36],
    [172, 150, 50, 0.35],
  ]
  for (const [lx, ly, lr, op] of lobes) {
    const grd = g.createRadialGradient(lx - lr * 0.18, ly - lr * 0.22, lr * 0.08, lx, ly, lr)
    grd.addColorStop(0, `rgba(245, 250, 255, ${op})`)
    grd.addColorStop(0.45, `rgba(176, 202, 234, ${(op * 0.72).toFixed(3)})`)
    grd.addColorStop(0.78, `rgba(104, 136, 182, ${(op * 0.28).toFixed(3)})`)
    grd.addColorStop(1, 'rgba(82, 114, 160, 0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(lx, ly, lr, 0, Math.PI * 2)
    g.fill()
  }
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2
    const d = 24 + rnd() * 52
    const lx = 128 + Math.cos(a) * d
    const ly = 126 + Math.sin(a) * d * 0.85
    const lr = 24 + rnd() * 34
    const isTopLeft = lx < 138 && ly < 132
    const grd = g.createRadialGradient(lx, ly, 2, lx, ly, lr)
    grd.addColorStop(0, isTopLeft ? 'rgba(255, 255, 255, 0.36)' : 'rgba(142, 172, 212, 0.22)')
    grd.addColorStop(1, 'rgba(110, 144, 188, 0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(lx, ly, lr, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeIceReflectionStreakTexture(): THREE.CanvasTexture {
  const W = 128
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const rnd = mulberry32(7731)
  for (let y = 6; y < H - 6; y += 3.5) {
    const t = y / H
    const env = Math.sin(t * Math.PI) * (1 - t * 0.38)
    if (env <= 0.02) continue
    const w = (11 + (1 - Math.abs(t - 0.34)) * 34) * (0.55 + rnd() * 0.65)
    const xOff = (rnd() - 0.5) * 7
    const alpha = env * (0.34 + rnd() * 0.46)
    const grd = g.createLinearGradient(W / 2 + xOff - w, y, W / 2 + xOff + w, y)
    grd.addColorStop(0, 'rgba(245, 158, 11, 0)')
    grd.addColorStop(0.28, `rgba(251, 191, 36, ${(alpha * 0.68).toFixed(3)})`)
    grd.addColorStop(0.5, `rgba(255, 248, 205, ${Math.min(1, alpha * 1.1).toFixed(3)})`)
    grd.addColorStop(0.72, `rgba(251, 191, 36, ${(alpha * 0.68).toFixed(3)})`)
    grd.addColorStop(1, 'rgba(245, 158, 11, 0)')
    g.fillStyle = grd
    g.fillRect(W / 2 + xOff - w, y, w * 2, 2.5)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeColossalMoonTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const g = c.getContext('2d')!
  const cx = 256
  const cy = 256
  const r = 212

  // Tight misty corona strictly reaching 0 at r = 252 (zero square edges!)
  const mist = g.createRadialGradient(cx, cy, r * 0.82, cx, cy, 252)
  mist.addColorStop(0, 'rgba(235, 248, 255, 0.9)')
  mist.addColorStop(0.42, 'rgba(155, 208, 250, 0.36)')
  mist.addColorStop(1, 'rgba(22, 58, 112, 0)')
  g.fillStyle = mist
  g.beginPath()
  g.arc(cx, cy, 252, 0, Math.PI * 2)
  g.fill()

  // Luminous lunar disc
  const disc = g.createRadialGradient(cx - 28, cy - 16, 24, cx, cy, r)
  disc.addColorStop(0, '#ffffff')
  disc.addColorStop(0.6, '#eff8ff')
  disc.addColorStop(0.88, '#cce3f8')
  disc.addColorStop(1, 'rgba(175, 212, 246, 0.14)')
  g.fillStyle = disc
  g.beginPath()
  g.arc(cx, cy, r, 0, Math.PI * 2)
  g.fill()

  // Subtle lunar maria & craters
  g.save()
  g.beginPath()
  g.arc(cx, cy, r - 3, 0, Math.PI * 2)
  g.clip()
  const maria: Array<[number, number, number, number, number]> = [
    [180, 288, 82, 54, 0.16],
    [296, 314, 92, 62, 0.15],
    [236, 382, 70, 44, 0.14],
    [338, 225, 58, 42, 0.12],
    [148, 210, 64, 48, 0.11],
  ]
  for (const [mx, my, rx, ry, op] of maria) {
    const mg = g.createRadialGradient(mx, my, 4, mx, my, rx)
    mg.addColorStop(0, `rgba(98, 138, 186, ${op})`)
    mg.addColorStop(1, 'rgba(98, 138, 186, 0)')
    g.save()
    g.translate(mx, my)
    g.scale(1, ry / rx)
    g.fillStyle = mg
    g.beginPath()
    g.arc(0, 0, rx, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  g.restore()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * PAINTERLY, DREAMY, INCANDESCENT NORTH POLE METROPOLIS (matching viaduct_ref.jpg upper-right):
 * - Canvas 1600x800 with horizonY = 640 (v_horizon = 0.20, placed strictly at y = 0 sea shoreline!)
 * - Every radial gradient terminates strictly inside canvas bounds + explicit soft edge vignette
 *   so ZERO rectangular billboard cutoff lines can ever appear in the night sky!
 * - Multi-spired Victorian Capitol/Cathedral crown (slender needle spire + flanking turrets),
 *   soft hazy rose-gold & violet-amber terraced architecture veiled in golden mist,
 *   harbour starburst beacons along the shoreline, and matching water reflections!
 */
function makeRadiantNorthPoleCityTexture(): { baseTex: THREE.CanvasTexture; bloomTex: THREE.CanvasTexture; reflectTex: THREE.CanvasTexture } {
  const W = 1600
  const H = 800
  const cx = W * 0.5
  const horizonY = 640 // 0.80 * H -> UV v = 0.20
  const rnd = mulberry32(20041225)

  const cBase = document.createElement('canvas')
  cBase.width = W
  cBase.height = H
  const g = cBase.getContext('2d')!

  // 1) Lush golden-amber, peach-rose & lavender-violet twilight dome strictly inside [y >= 60]
  const skyDome = g.createRadialGradient(cx, horizonY - 12, 10, cx, horizonY - 8, 560)
  skyDome.addColorStop(0, 'rgba(255, 248, 215, 0.92)')
  skyDome.addColorStop(0.18, 'rgba(255, 206, 126, 0.66)')
  skyDome.addColorStop(0.42, 'rgba(232, 142, 106, 0.30)')
  skyDome.addColorStop(0.68, 'rgba(116, 98, 162, 0.09)')
  skyDome.addColorStop(1, 'rgba(6, 18, 42, 0)')
  g.fillStyle = skyDome
  g.beginPath()
  g.arc(cx, horizonY, 560, Math.PI, Math.PI * 2)
  g.fill()

  // Wide low horizon glow hugging the island wings
  const wingGlow = g.createRadialGradient(cx, horizonY - 4, 20, cx, horizonY - 4, 730)
  wingGlow.addColorStop(0, 'rgba(255, 224, 152, 0.55)')
  wingGlow.addColorStop(0.55, 'rgba(235, 152, 104, 0.22)')
  wingGlow.addColorStop(0.85, 'rgba(120, 108, 168, 0.06)')
  wingGlow.addColorStop(1, 'rgba(6, 18, 42, 0)')
  g.save()
  g.translate(cx, horizonY - 4)
  g.scale(1, 0.32)
  g.fillStyle = wingGlow
  g.beginPath()
  g.arc(0, 0, 730, Math.PI, Math.PI * 2)
  g.fill()
  g.restore()

  // 2) Soft atmospheric Arctic island landmass silhouette (misty slate-violet & warm amber-rose, NO harsh black cartoon outlines!)
  const islandGrad = g.createLinearGradient(cx, horizonY - 175, cx, horizonY + 4)
  islandGrad.addColorStop(0, 'rgba(168, 122, 118, 0.55)')
  islandGrad.addColorStop(0.55, 'rgba(98, 76, 108, 0.82)')
  islandGrad.addColorStop(1, 'rgba(42, 48, 82, 0.92)')
  g.fillStyle = islandGrad
  g.beginPath()
  g.moveTo(cx - 690, horizonY + 2)
  for (let s = -40; s <= 40; s++) {
    const t = s / 40
    const dist = Math.abs(t)
    const ridgeH = Math.pow(Math.max(0, 1 - dist), 1.92) * 148 + (1 - dist) * 14
    const jag = Math.sin(s * 1.9) * 3.5 + Math.cos(s * 3.1) * 2.2
    g.lineTo(cx + t * 690, horizonY - Math.max(1.5, ridgeH + jag))
  }
  g.lineTo(cx + 690, horizonY + 2)
  g.closePath()
  g.fill()

  // 3) Painterly terraced Victorian factories, guildhalls, and warm mansard roofs (soft atmospheric colors!)
  const bldCount = 440
  for (let i = 0; i < bldCount; i++) {
    const t = (i / (bldCount - 1)) * 2 - 1
    const dist = Math.abs(t)
    const bx = cx + t * 675 + (rnd() - 0.5) * 14
    const env = Math.pow(Math.max(0, 1 - dist), 1.88)
    const tierBase = Math.pow(rnd(), 0.92) * (env * 138 + (1 - dist) * 10)
    const bh = 5 + (0.35 + 0.65 * rnd()) * (16 + env * 22)
    const bw = 6 + rnd() * 15
    const by = horizonY - tierBase - bh

    // Soft hazy rose-taupe, warm amber, and twilight slate-lavender facades
    const warmth = Math.pow(1 - dist, 1.15) * (0.45 + rnd() * 0.55)
    const isCool = rnd() < 0.24
    const rCol = Math.round(isCool ? 74 + warmth * 85 : 96 + warmth * 148)
    const gCol = Math.round(isCool ? 78 + warmth * 88 : 70 + warmth * 116)
    const bCol = Math.round(isCool ? 116 + warmth * 82 : 94 + warmth * 74)
    g.fillStyle = `rgba(${rCol},${gCol},${bCol},${(0.58 + rnd() * 0.32).toFixed(2)})`
    g.fillRect(bx - bw * 0.5, by, bw, bh)

    // Soft slate-lavender / dusty-plum pitched roof
    g.fillStyle = `rgba(${Math.round(64 + env * 58)}, ${Math.round(58 + env * 46)}, ${Math.round(92 + env * 44)}, 0.72)`
    g.beginPath()
    g.moveTo(bx - bw * 0.55, by)
    g.lineTo(bx, by - (2.2 + rnd() * 5.5))
    g.lineTo(bx + bw * 0.55, by)
    g.closePath()
    g.fill()

    // Glowing warm golden window rows
    const rows = Math.max(1, Math.floor(bh / 5.5))
    for (let r = 0; r < rows; r++) {
      if (rnd() < 0.84) {
        g.fillStyle = rnd() < 0.58 ? 'rgba(255, 252, 230, 0.88)' : 'rgba(253, 216, 102, 0.82)'
        g.fillRect(bx - bw * 0.36, by + 2 + r * 5.2, bw * 0.72, 2.2)
      }
    }
  }

  // 4) Grand Multi-Spired North Pole Capitol / Cathedral Crown at the summit (delicate needle spire + flanking turrets, NOT a blob!)
  const crownBaseY = horizonY - 142
  const turrets: Array<[number, number, number]> = [
    [-34, 10, 22],
    [-18, 13, 34],
    [0, 18, 62],   // slender central cathedral spire!
    [18, 13, 34],
    [34, 10, 22],
  ]
  for (const [ox, tw, th] of turrets) {
    const tx = cx + ox
    // Illuminated colonnade base
    const cg = g.createLinearGradient(tx, crownBaseY - th, tx, crownBaseY + 10)
    cg.addColorStop(0, 'rgba(255, 252, 232, 0.95)')
    cg.addColorStop(0.55, 'rgba(255, 214, 135, 0.85)')
    cg.addColorStop(1, 'rgba(218, 148, 98, 0.6)')
    g.fillStyle = cg
    g.fillRect(tx - tw * 0.42, crownBaseY - th * 0.38, tw * 0.84, th * 0.38 + 8)
    // Slender Gothic needle spire
    g.beginPath()
    g.moveTo(tx - tw * 0.36, crownBaseY - th * 0.38)
    g.lineTo(tx, crownBaseY - th)
    g.lineTo(tx + tw * 0.36, crownBaseY - th * 0.38)
    g.closePath()
    g.fill()
  }

  // 5) Dreamy golden-peach & rose-amber atmospheric mist veiling the terraced streets (additive!)
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let tier = 0; tier < 16; tier++) {
    const f = tier / 15
    const ty = horizonY - 6 - f * 142
    const tw = Math.pow(1 - f, 0.96) * 580 + 24
    const th = 15 + (1 - f) * 24
    const tg = g.createRadialGradient(cx, ty, 2, cx, ty, tw)
    tg.addColorStop(0, `rgba(255, 238, 185, ${(0.24 + f * 0.08).toFixed(3)})`)
    tg.addColorStop(0.38, 'rgba(255, 184, 92, 0.16)')
    tg.addColorStop(0.75, 'rgba(232, 126, 94, 0.065)')
    tg.addColorStop(1, 'rgba(180, 80, 60, 0)')
    g.save()
    g.translate(cx, ty)
    g.scale(1, th / tw)
    g.fillStyle = tg
    g.beginPath()
    g.arc(0, 0, tw, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }

  // 2,600 crisp sparkling pinpoint lights (warm ivory, champagne gold, peach, and subtle ice-cyan jewels like viaduct_ref.jpg!)
  const lightCols = ['#ffffff', '#fffbeb', '#fef08a', '#fde047', '#fbbf24', '#fed7aa', '#fecdd3', '#bae6fd']
  for (let i = 0; i < 2600; i++) {
    const t = rnd() * 2 - 1
    const dist = Math.abs(t)
    const lx = cx + t * 675
    const envH = Math.pow(Math.max(0, 1 - dist), 1.88) * 150 + (1 - dist) * 12 + 2
    const ly = horizonY - 1.5 - Math.pow(rnd(), 0.86) * envH
    const rad = 0.7 + rnd() * 1.85
    g.fillStyle = lightCols[Math.floor(rnd() * lightCols.length)]
    g.globalAlpha = 0.68 + rnd() * 0.32
    g.beginPath()
    g.arc(lx, ly, rad, 0, Math.PI * 2)
    g.fill()
  }
  g.globalAlpha = 1

  const drawCityStarburst = (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    radius: number,
    spikeLen: number,
    coolTint = false,
  ) => {
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius)
    sg.addColorStop(0, 'rgba(255, 255, 255, 0.98)')
    sg.addColorStop(0.24, coolTint ? 'rgba(224, 244, 255, 0.82)' : 'rgba(255, 246, 198, 0.82)')
    sg.addColorStop(0.58, coolTint ? 'rgba(125, 211, 252, 0.26)' : 'rgba(251, 191, 36, 0.26)')
    sg.addColorStop(1, 'rgba(245, 158, 11, 0)')
    ctx.fillStyle = sg
    ctx.beginPath()
    ctx.arc(sx, sy, radius, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = 'rgba(255, 254, 245, 0.88)'
    ctx.beginPath()
    ctx.moveTo(sx - spikeLen, sy)
    ctx.lineTo(sx, sy - 1.0)
    ctx.lineTo(sx + spikeLen, sy)
    ctx.lineTo(sx, sy + 1.0)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(sx, sy - spikeLen * 0.65)
    ctx.lineTo(sx + 1.0, sy)
    ctx.lineTo(sx, sy + spikeLen * 0.65)
    ctx.lineTo(sx - 1.0, sy)
    ctx.closePath()
    ctx.fill()
  }

  // Prominent harbour & causeway-portal beacon flares right along the shoreline (matching viaduct_ref.jpg!)
  const harbourBeacons = [-0.82, -0.64, -0.46, -0.31, -0.18, -0.06, 0.08, 0.22, 0.36, 0.51, 0.67, 0.83]
  for (let i = 0; i < harbourBeacons.length; i++) {
    const t = harbourBeacons[i]
    const bx = cx + t * 650
    const by = horizonY - 4 - (i % 3) * 2.5
    const isPortal = Math.abs(t + 0.24) < 0.22 || Math.abs(t - 0.36) < 0.06
    drawCityStarburst(g, bx, by, isPortal ? 22 : 14, isPortal ? 32 : 18, i % 4 === 1)
  }

  // Mid-tier plaza & cathedral pinnacle starlights (crisp and delicate, never bloated!)
  for (let i = 0; i < 24; i++) {
    const t = (rnd() * 2 - 1) * 0.76
    const dist = Math.abs(t)
    const envH = Math.pow(Math.max(0, 1 - dist), 1.85) * 140
    drawCityStarburst(g, cx + t * 610, horizonY - 12 - rnd() * envH, 9 + rnd() * 11, 11 + rnd() * 15, rnd() < 0.18)
  }
  // Delicate diamond starlight crowning the slender cathedral needle spire
  drawCityStarburst(g, cx, crownBaseY - 63, 19, 32, false)
  g.restore()

  // Soft shoreline Arctic mist hugging the water's edge + guaranteed 0-alpha border feather!
  const waterEdgeFade = g.createLinearGradient(0, horizonY - 4, 0, horizonY + 14)
  waterEdgeFade.addColorStop(0, 'rgba(0, 0, 0, 1)')
  waterEdgeFade.addColorStop(0.45, 'rgba(0, 0, 0, 0.65)')
  waterEdgeFade.addColorStop(1, 'rgba(0, 0, 0, 0)')
  g.save()
  g.globalCompositeOperation = 'destination-in'
  // Vertical mask: 0 at y=0..32, 1 through city & shoreline, smooth fade below horizonY + 8
  const vMask = g.createLinearGradient(0, 0, 0, H)
  vMask.addColorStop(0, 'rgba(0,0,0,0)')
  vMask.addColorStop(0.08, 'rgba(0,0,0,1)')
  vMask.addColorStop((horizonY + 6) / H, 'rgba(0,0,0,1)')
  vMask.addColorStop((horizonY + 18) / H, 'rgba(0,0,0,0)')
  vMask.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = vMask
  g.fillRect(0, 0, W, H)

  // Horizontal mask: 0 at x=0..44 and x=1556..1600
  const hMask = g.createLinearGradient(0, 0, W, 0)
  hMask.addColorStop(0, 'rgba(0,0,0,0)')
  hMask.addColorStop(0.045, 'rgba(0,0,0,1)')
  hMask.addColorStop(0.955, 'rgba(0,0,0,1)')
  hMask.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = hMask
  g.fillRect(0, 0, W, H)
  g.restore()
  void waterEdgeFade

  // Additive outer atmospheric golden bloom (512x320, cy=250, radius strictly 222 < 250!)
  const cBloom = document.createElement('canvas')
  cBloom.width = 512
  cBloom.height = 320
  const gb = cBloom.getContext('2d')!
  const bGrd = gb.createRadialGradient(256, 250, 10, 256, 250, 222)
  bGrd.addColorStop(0, 'rgba(255, 244, 196, 0.88)')
  bGrd.addColorStop(0.26, 'rgba(255, 202, 108, 0.58)')
  bGrd.addColorStop(0.56, 'rgba(238, 138, 90, 0.24)')
  bGrd.addColorStop(0.84, 'rgba(124, 96, 158, 0.065)')
  bGrd.addColorStop(1, 'rgba(10, 22, 48, 0)')
  gb.fillStyle = bGrd
  gb.beginPath()
  gb.arc(256, 250, 222, 0, Math.PI * 2)
  gb.fill()

  // Painterly horizontal broken water-ripple shimmer reflections (never perspective-fanning Z-rays!)
  const cRef = document.createElement('canvas')
  cRef.width = 1024
  cRef.height = 512
  const gr = cRef.getContext('2d')!
  for (let y = 2; y < 485; y += 3.2) {
    const yf = y / 485
    const depthFade = Math.pow(1 - yf, 1.55)
    // Width of reflection envelope narrows with distance from shoreline, matching city pyramid
    const maxSpan = 450 * Math.pow(1 - yf * 0.72, 0.85)
    const segs = 5 + Math.floor((1 - yf) * 9)
    for (let s = 0; s < segs; s++) {
      const t = (rnd() * 2 - 1)
      // Bias reflection energy toward center city core & harbour beacons
      const centerWeight = Math.pow(1 - Math.abs(t), 1.35)
      if (yf > 0.25 + centerWeight * 0.75) continue
      const rx = 512 + t * maxSpan
      const rw = (16 + rnd() * 48) * (0.45 + 0.55 * centerWeight)
      const alpha = depthFade * (0.14 + 0.34 * centerWeight) * (0.6 + rnd() * 0.4)
      const rg = gr.createLinearGradient(rx - rw, y, rx + rw, y)
      rg.addColorStop(0, 'rgba(245, 158, 11, 0)')
      rg.addColorStop(0.25, `rgba(251, 191, 36, ${(alpha * 0.55).toFixed(3)})`)
      rg.addColorStop(0.5, `rgba(255, 246, 205, ${Math.min(0.95, alpha * 0.95).toFixed(3)})`)
      rg.addColorStop(0.75, `rgba(251, 191, 36, ${(alpha * 0.55).toFixed(3)})`)
      rg.addColorStop(1, 'rgba(245, 158, 11, 0)')
      gr.fillStyle = rg
      gr.fillRect(rx - rw, y, rw * 2, 2.2 + rnd() * 1.4)
    }
  }
  // Soft shoreline harbour beacon shimmer puddles right near the water's edge
  for (let i = 0; i < harbourBeacons.length; i++) {
    const t = harbourBeacons[i]
    const rx = 512 + t * 425
    const maxY = 55 + (1 - Math.abs(t)) * 135
    for (let y = 1; y < maxY; y += 3.5) {
      const yf = y / maxY
      const rw = (10 + (1 - yf) * 16) * (0.7 + rnd() * 0.5)
      const a = Math.pow(1 - yf, 1.4) * (i % 4 === 1 ? 0.42 : 0.48)
      const bg = gr.createLinearGradient(rx - rw, y, rx + rw, y)
      bg.addColorStop(0, 'rgba(255, 240, 190, 0)')
      bg.addColorStop(0.5, i % 4 === 1 ? `rgba(210, 240, 255, ${a.toFixed(3)})` : `rgba(255, 250, 224, ${a.toFixed(3)})`)
      bg.addColorStop(1, 'rgba(255, 240, 190, 0)')
      gr.fillStyle = bg
      gr.fillRect(rx - rw, y, rw * 2, 2.1)
    }
  }

  const baseTex = new THREE.CanvasTexture(cBase)
  baseTex.colorSpace = THREE.SRGBColorSpace
  const bloomTex = new THREE.CanvasTexture(cBloom)
  bloomTex.colorSpace = THREE.SRGBColorSpace
  const reflectTex = new THREE.CanvasTexture(cRef)
  reflectTex.colorSpace = THREE.SRGBColorSpace
  return { baseTex, bloomTex, reflectTex }
}

const THEMES = {
  night: { top: 0x030b1c, mid: 0x0b2046, horizon: 0x1a3c6b, fog: 0x0f274a, moon: 2.25, hemi: 1.18, lamp: 1.0, moonOp: 1.0, beam: 0.54 },
  dusk: { top: 0x101736, mid: 0x3b2f60, horizon: 0xb97160, fog: 0x282b50, moon: 1.45, hemi: 1.25, lamp: 0.92, moonOp: 0.85, beam: 0.34 },
  day: { top: 0x245a9a, mid: 0x6ba2d6, horizon: 0xdceefb, fog: 0x8bb6db, moon: 2.2, hemi: 1.5, lamp: 0.38, moonOp: 0.25, beam: 0.12 },
} as const

export default function GrandViaduct3D({ phase, paused, onComplete }: GrandViaduct3DProps) {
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
    const maxDpr = isAndroid ? 0.9 : 1.5
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr))
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.16
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x0f274a, 0.00165)
    scene.fog = fog

    // 35° Telephoto Cinema Lens matching Jim Sullivan's Polar Express viaduct painting!
    const camera = new THREE.PerspectiveCamera(
      35,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.8,
      1400,
    )

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    const bulbFlareTex = trackTex(makeRadialTexture([
      [0, 'rgba(255, 255, 250, 1)'],
      [0.14, 'rgba(255, 244, 185, 0.94)'],
      [0.36, 'rgba(255, 196, 68, 0.48)'],
      [0.7, 'rgba(245, 130, 20, 0.14)'],
      [1, 'rgba(234, 88, 12, 0)'],
    ], 128))
    const warmGlowTex = trackTex(makeRadialTexture([
      [0, 'rgba(255, 250, 215, 0.95)'],
      [0.26, 'rgba(255, 202, 82, 0.58)'],
      [0.62, 'rgba(245, 138, 24, 0.16)'],
      [1, 'rgba(234, 88, 12, 0)'],
    ], 128))
    const snowTex = trackTex(makeRadialTexture([
      [0, 'rgba(255, 255, 255, 1)'],
      [0.45, 'rgba(232, 245, 255, 0.8)'],
      [1, 'rgba(195, 225, 255, 0)'],
    ], 64))
    const steamTex = trackTex(makeCumulusSteamTexture())
    const iceStreakTex = trackTex(makeIceReflectionStreakTexture())
    const brickTex = trackTex(makeWeatheredBrickTexture())
    const moonTex = trackTex(makeColossalMoonTexture())
    const cityTextures = makeRadiantNorthPoleCityTexture()
    trackTex(cityTextures.baseTex)
    trackTex(cityTextures.bloomTex)
    trackTex(cityTextures.reflectTex)

    // =========================================================================
    // 1. RICH PRUSSIAN ARCTIC SKY + COLOSSAL TOP-LEFT MOON + MOONLIT MIST WISPS
    // =========================================================================
    const skyUniforms = {
      uTop: { value: new THREE.Color(0x030b1c) },
      uMid: { value: new THREE.Color(0x0b2046) },
      uHorizon: { value: new THREE.Color(0x1a3c6b) },
      uTime: { value: 0 },
    }
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform float uTime;
        varying vec3 vPos;
        void main() {
          vec3 d = normalize(vPos);
          float h = clamp(d.y * 2.0, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
          col = mix(col, uTop, smoothstep(0.18, 0.82, h));
          // Focused silver-cyan moonlight aura in upper-left quadrant
          float mGlow = max(0.0, dot(d, normalize(vec3(-0.27, 0.25, -0.93))));
          col += vec3(0.20, 0.39, 0.58) * pow(mGlow, 4.6) * 0.58;
          // Subtle warm golden-rose horizon bounce behind the North Pole city on upper-right
          float cGlow = max(0.0, dot(d, normalize(vec3(0.15, 0.045, -0.988))));
          col += vec3(0.36, 0.22, 0.15) * pow(cGlow, 11.0) * 0.44;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 28, 18), skyMat))

    // Crisp pinpoint Arctic stars (kept subtle so snowfall & city sparkles stay clean!)
    const starRnd = mulberry32(9909)
    const starCount = isAndroid ? 180 : 380
    const starPos = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      const th = starRnd() * Math.PI * 2
      const ph = Math.acos(0.05 + starRnd() * 0.62)
      const r = 740
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th)
      starPos[i * 3 + 1] = r * Math.cos(ph)
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe6f2ff, size: 1.35, transparent: true, opacity: 0.58, fog: false })))

    // Colossal Super-Moon high-left so its cratered luminous bottom ~25% limb crowns the top-left sky!
    const moonMat = new THREE.MeshBasicMaterial({
      map: moonTex,
      transparent: true,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
    const moonDisc = new THREE.Mesh(new THREE.PlaneGeometry(305, 305), moonMat)
    moonDisc.position.set(-108, 206, -380)
    scene.add(moonDisc)

    const moonHaloTex = trackTex(makeRadialTexture([
      [0, 'rgba(220, 242, 255, 0.48)'],
      [0.34, 'rgba(120, 186, 242, 0.20)'],
      [0.68, 'rgba(38, 92, 165, 0.05)'],
      [1, 'rgba(10, 26, 58, 0)'],
    ], 256))
    const moonHaloMat = new THREE.MeshBasicMaterial({
      map: moonHaloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
    const moonHalo = new THREE.Mesh(new THREE.PlaneGeometry(490, 490), moonHaloMat)
    moonHalo.position.set(-108, 198, -386)
    scene.add(moonHalo)

    // Wispy moonlit Arctic night clouds drifting softly beneath the Moon's glowing rim
    for (const [cxOff, cyOff, wScale, op] of [
      [-155, 76, 125, 0.16],
      [-74, 82, 105, 0.14],
      [-28, 66, 95, 0.11],
    ] as const) {
      const wisp = new THREE.Mesh(
        new THREE.PlaneGeometry(wScale, wScale * 0.28),
        new THREE.MeshBasicMaterial({
          map: steamTex,
          color: 0xaad6ff,
          transparent: true,
          opacity: op,
          fog: false,
          depthWrite: false,
        }),
      )
      wisp.position.set(cxOff, cyOff, -372)
      scene.add(wisp)
    }

    // Lighting — Moon from upper-left casting real scalloped arch shadows onto the right ice!
    const hemiLight = new THREE.HemisphereLight(0xaad6ff, 0x162f52, 1.28)
    scene.add(hemiLight)

    const moonDirLight = new THREE.DirectionalLight(0xe6f4ff, 2.22)
    moonDirLight.position.set(-145, 105, -25)
    moonDirLight.target.position.set(10, 0, -85)
    scene.add(moonDirLight)
    scene.add(moonDirLight.target)

    moonDirLight.castShadow = true
    const shadowRes = isAndroid ? 1024 : 2048
    moonDirLight.shadow.mapSize.set(shadowRes, shadowRes)
    moonDirLight.shadow.camera.near = 20
    moonDirLight.shadow.camera.far = 420
    moonDirLight.shadow.camera.left = -165
    moonDirLight.shadow.camera.right = 165
    moonDirLight.shadow.camera.top = 135
    moonDirLight.shadow.camera.bottom = -135
    moonDirLight.shadow.bias = -0.0008
    moonDirLight.shadow.radius = 2.8

    const cityWarmDir = new THREE.DirectionalLight(0xffb85c, 0.78)
    cityWarmDir.position.set(60, 26, -280)
    scene.add(cityWarmDir)

    const trainWarmGlow = new THREE.PointLight(0xffb84d, 6.2, 72, 1.35)
    scene.add(trainWarmGlow)
    const locoHeadlightPoint = new THREE.PointLight(0xfff4c2, 8.5, 68, 1.35)
    scene.add(locoHeadlightPoint)

    // =========================================================================
    // 2. HIGH-CONTRAST PAINTERLY ARCTIC ICE SEA (Moonlit Sastrugi + Glossy Channels + Scalloped Shadows!)
    // =========================================================================
    const seaGeo = new THREE.CircleGeometry(920, 96)
    seaGeo.rotateX(-Math.PI / 2)
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.08,
    })
    seaMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSeaWorld;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvSeaWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSeaWorld;
          float sHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float sNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
              mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          float sFbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 5; i++) {
              v += a * sNoise(p);
              p = p * 2.06 + vec2(3.1, 1.7);
              a *= 0.5;
            }
            return v;
          }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 sp = vSeaWorld.xz;
          // Painterly diagonal wind-carved sastrugi snow ridges & dark glossy Arctic ice leads!
          vec2 rotP = vec2(sp.x * 0.94 - sp.y * 0.34, sp.x * 0.34 + sp.y * 0.94);
          vec2 warp = vec2(sFbm(rotP * 0.015), sFbm(rotP * 0.02 + vec2(5.2, 2.8)));
          float iceSheet = sFbm(vec2(rotP.x * 0.022, rotP.y * 0.062) + warp * 1.4);
          float sastrugi = sFbm(vec2(rotP.x * 0.036, rotP.y * 0.125) + warp * 0.9);
          float fineDetail = sNoise(vec2(rotP.x * 0.22, rotP.y * 0.52));
          float snowDrift = smoothstep(0.46, 0.72, sastrugi + fineDetail * 0.13);
          float snowCrest = smoothstep(0.64, 0.82, sastrugi + fineDetail * 0.14);

          // Chiaroscuro: shimmering moonlit silver-aquamarine on far left, dark sapphire ice channel
          // near the viaduct piers (so golden pier reflections blaze!), and deep cobalt on the right!
          float moonPath = exp(-pow((sp.x + 68.0) * 0.013, 2.0)) * exp(-pow((sp.y + 45.0) * 0.004, 2.0));
          float pierChannel = exp(-pow((sp.x + 12.0) * 0.038, 2.0));
          float rightShade = smoothstep(-18.0, 92.0, sp.x);
          float harbourDark = exp(-pow((sp.x - 48.0) * 0.011, 2.0)) * smoothstep(-175.0, -290.0, sp.y);

          vec3 darkCobaltIce = vec3(0.035, 0.088, 0.205);
          vec3 sapphireIce   = vec3(0.065, 0.19, 0.38);
          vec3 moonAquaIce   = vec3(0.24, 0.60, 0.84);
          vec3 driftedSnow   = vec3(0.56, 0.74, 0.92);

          vec3 seaCol = mix(sapphireIce, darkCobaltIce, clamp(rightShade * 0.78 + (1.0 - iceSheet) * 0.36, 0.0, 1.0));
          seaCol = mix(seaCol, moonAquaIce, clamp(moonPath * (0.68 + iceSheet * 0.36) * (1.0 - pierChannel * 0.55), 0.0, 0.88));
          // Dark glassy ice lead alongside the viaduct piers so the golden fairy-light reflections pop!
          seaCol = mix(seaCol, vec3(0.045, 0.115, 0.25), pierChannel * (1.0 - snowDrift * 0.65) * 0.58);
          // Crisp moonlit snow-crust drifts & sastrugi ridges
          seaCol = mix(seaCol, driftedSnow * (0.45 + (1.0 - rightShade) * 0.38 + moonPath * 0.34), snowDrift * (1.0 - harbourDark * 0.88) * 0.74);
          seaCol += vec3(0.22, 0.32, 0.44) * snowCrest * (1.0 - rightShade * 0.65) * (1.0 - harbourDark) * 0.42;
          seaCol = mix(seaCol, vec3(0.026, 0.068, 0.16), harbourDark * 0.78);

          // Crisp silver-blue pack-ice pressure ridges
          float ridgeLine = 1.0 - smoothstep(0.0, 0.028, abs(iceSheet - 0.50));
          seaCol += vec3(0.26, 0.52, 0.74) * ridgeLine * (1.0 - rightShade * 0.55) * 0.42;

          diffuseColor.rgb = seaCol;
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(0.18, 0.88, snowDrift);
          `,
        )
    }
    const seaMesh = new THREE.Mesh(seaGeo, seaMat)
    seaMesh.position.set(0, 0, -130)
    seaMesh.receiveShadow = true
    scene.add(seaMesh)

    // =========================================================================
    // 3. SPRAWLING INCANDESCENT NORTH POLE CITY (Shoreline-Aligned, Zero Sky Edge!)
    // =========================================================================
    const CITY_X = 48
    const CITY_Z = -308
    // 1) Rich golden sky & horizon halo rendered strictly BEHIND cityBillboard
    const cityBloomMat = new THREE.MeshBasicMaterial({
      map: cityTextures.bloomTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.86,
    })
    const cityBloomPlane = new THREE.Mesh(new THREE.PlaneGeometry(320, 200), cityBloomMat)
    cityBloomPlane.position.set(CITY_X, 55.2, CITY_Z - 4)
    cityBloomPlane.renderOrder = -2
    scene.add(cityBloomPlane)

    // 2) Crisp multi-spired North Pole metropolis billboard
    const cityBaseMat = new THREE.MeshBasicMaterial({
      map: cityTextures.baseTex,
      transparent: true,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
    const cityBillboard = new THREE.Mesh(new THREE.PlaneGeometry(245, 122.5), cityBaseMat)
    cityBillboard.position.set(CITY_X, 35.8, CITY_Z)
    cityBillboard.renderOrder = -1
    scene.add(cityBillboard)

    // 3) Distance-adaptive foreground golden mist veil: extra dreamy & incandescent from afar (t1),
    // gently parting as the train approaches (t3) so every spire and window stays razor-crisp!
    const cityVeilMat = new THREE.MeshBasicMaterial({
      map: cityTextures.bloomTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.28,
    })
    const cityVeilPlane = new THREE.Mesh(new THREE.PlaneGeometry(250, 156.25), cityVeilMat)
    cityVeilPlane.position.set(CITY_X, 43.2, CITY_Z + 1.5)
    cityVeilPlane.renderOrder = 0
    scene.add(cityVeilPlane)

    const cityRefMat = new THREE.MeshBasicMaterial({
      map: cityTextures.reflectTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      opacity: 1.0,
    })
    const cityRefCarpet = new THREE.Mesh(new THREE.PlaneGeometry(235, 155), cityRefMat)
    cityRefCarpet.rotation.x = -Math.PI / 2
    cityRefCarpet.position.set(CITY_X, 0.09, CITY_Z + 75.0)
    scene.add(cityRefCarpet)

    // =========================================================================
    // 4. TRUE CURVED 3D ROMANESQUE S-CURVE VIADUCT (Warm Fairy-Light Masonry Bounce + Stone Archivolts!)
    // =========================================================================
    const BASE_DECK_Y = 18.0
    const viaductCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-12.0, BASE_DECK_Y, 124),
        new THREE.Vector3(6.5, BASE_DECK_Y, 80),
        new THREE.Vector3(4.5, BASE_DECK_Y, 40),
        new THREE.Vector3(-18.5, BASE_DECK_Y, -10),
        new THREE.Vector3(-5.5, BASE_DECK_Y, -54),
        new THREE.Vector3(20.5, BASE_DECK_Y, -100),
        new THREE.Vector3(7.5, 17.4, -152),
        new THREE.Vector3(23.0, 15.2, -212),
        new THREE.Vector3(36.0, 12.6, -260),
        new THREE.Vector3(CITY_X - 4.0, 10.4, CITY_Z + 5),
      ],
      false,
      'catmullrom',
      0.5,
    )
    const CURVE_LEN = viaductCurve.getLength()

    const UP = new THREE.Vector3(0, 1, 0)
    const getViaductFrame = (u: number) => {
      const clamped = THREE.MathUtils.clamp(u, 0, 1)
      const pos = viaductCurve.getPointAt(clamped)
      const tangent = viaductCurve.getTangentAt(clamped).normalize()
      const right = new THREE.Vector3().crossVectors(tangent, UP).normalize()
      return { pos, tangent, right }
    }

    const SPAN_COUNT = 38
    const SPAN_LEN = CURVE_LEN / SPAN_COUNT
    const PIER_HALF = 1.05
    const BASE_ARCH_R = Math.max(2.2, SPAN_LEN * 0.5 - PIER_HALF)
    const HALF_W = 2.35
    const SLICES_PER_SPAN = 28
    const TOTAL_SLICES = SPAN_COUNT * SLICES_PER_SPAN

    const archMetricsAt = (u: number, deckY: number) => {
      const scale = deckY / BASE_DECK_Y
      const archR = Math.min(BASE_ARCH_R, BASE_ARCH_R * (0.68 + 0.32 * scale))
      const springY = Math.max(3.6, deckY - 8.6 * scale)
      const s = u * CURVE_LEN
      const spanIdx = Math.min(SPAN_COUNT - 1, Math.floor(s / SPAN_LEN))
      const localS = s - (spanIdx + 0.5) * SPAN_LEN
      const pierDist = Math.min(s - spanIdx * SPAN_LEN, (spanIdx + 1) * SPAN_LEN - s)
      if (Math.abs(localS) < archR) {
        const dy = Math.sqrt(Math.max(0, archR * archR - localS * localS))
        return { y: springY + dy, inArch: true, archR, springY, pierDist, localS }
      }
      return { y: -0.3, inArch: false, archR, springY, pierDist, localS }
    }

    {
      const posArr: number[] = []
      const uvArr: number[] = []
      const colArr: number[] = []
      const idxArr: number[] = []
      let vCount = 0

      // Rich warm fairy-light masonry palette: glowing golden-terracotta near arch rings, cornice & pier lights,
      // weathered burnt-crimson in mid-spandrels, and deep moonlit plum-maroon at lower waterline & deep vaults!
      const cGoldBounce = new THREE.Color(0xffb469)
      const cWarmBrick = new THREE.Color(0xc45c4c)
      const cDeepWaterline = new THREE.Color(0x3a1c2e)
      const cDarkVault = new THREE.Color(0x281119)
      const tmpC = new THREE.Color()

      const brickColorAt = (y: number, yTop: number, yBot: number, inArch: boolean, pierDist: number) => {
        const distArch = inArch ? Math.max(0, y - yBot) : 99
        const distTop = Math.max(0, yTop - y)
        const distPierLight = Math.max(0, pierDist - 0.35)
        const lightGlow = Math.max(
          Math.exp(-distArch * 1.15) * 0.95,
          Math.exp(-distTop * 1.45) * 0.78,
          Math.exp(-distPierLight * 1.35) * 0.72,
        )
        const heightNorm = THREE.MathUtils.clamp(y / Math.max(1, yTop), 0, 1)
        tmpC.copy(cDeepWaterline).lerp(cWarmBrick, Math.pow(heightNorm, 0.65))
        tmpC.lerp(cGoldBounce, THREE.MathUtils.clamp(lightGlow, 0, 1))
        return tmpC.clone()
      }

      const pushQuad = (
        p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3,
        u0: number, v0: number, u1: number, v1: number,
        c0: THREE.Color, c1: THREE.Color, c2: THREE.Color, c3: THREE.Color,
      ) => {
        posArr.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z)
        uvArr.push(u0, v0, u1, v0, u1, v1, u0, v1)
        colArr.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c2.r, c2.g, c2.b, c3.r, c3.g, c3.b)
        idxArr.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3)
        vCount += 4
      }

      const frames: Array<{ pos: THREE.Vector3; right: THREE.Vector3; yTop: number; yBot: number; inArch: boolean; pierDist: number; s: number }> = []
      for (let i = 0; i <= TOTAL_SLICES; i++) {
        const u = i / TOTAL_SLICES
        const f = getViaductFrame(u)
        const ab = archMetricsAt(u, f.pos.y)
        frames.push({
          pos: f.pos,
          right: f.right,
          yTop: f.pos.y - 0.18,
          yBot: ab.y,
          inArch: ab.inArch,
          pierDist: ab.pierDist,
          s: u * CURVE_LEN,
        })
      }

      const V_BANDS = 5
      for (let i = 0; i < TOTAL_SLICES; i++) {
        const f0 = frames[i]
        const f1 = frames[i + 1]
        const u0 = f0.s * 0.14
        const u1 = f1.s * 0.14

        // Subdivide outer brick walls into 5 vertical bands so warm fairy-light bounce falls off smoothly!
        for (let b = 0; b < V_BANDS; b++) {
          const tA = b / V_BANDS
          const tB = (b + 1) / V_BANDS
          const y0A = THREE.MathUtils.lerp(f0.yBot, f0.yTop, tA)
          const y0B = THREE.MathUtils.lerp(f0.yBot, f0.yTop, tB)
          const y1A = THREE.MathUtils.lerp(f1.yBot, f1.yTop, tA)
          const y1B = THREE.MathUtils.lerp(f1.yBot, f1.yTop, tB)

          const c0A = brickColorAt(y0A, f0.yTop, f0.yBot, f0.inArch, f0.pierDist)
          const c0B = brickColorAt(y0B, f0.yTop, f0.yBot, f0.inArch, f0.pierDist)
          const c1A = brickColorAt(y1A, f1.yTop, f1.yBot, f1.inArch, f1.pierDist)
          const c1B = brickColorAt(y1B, f1.yTop, f1.yBot, f1.inArch, f1.pierDist)

          const l0A = f0.pos.clone().addScaledVector(f0.right, -HALF_W); l0A.y = y0A
          const l0B = f0.pos.clone().addScaledVector(f0.right, -HALF_W); l0B.y = y0B
          const l1A = f1.pos.clone().addScaledVector(f1.right, -HALF_W); l1A.y = y1A
          const l1B = f1.pos.clone().addScaledVector(f1.right, -HALF_W); l1B.y = y1B
          pushQuad(l1B, l1A, l0A, l0B, u1, y1B * 0.14, u0, y0A * 0.14, c1B, c1A, c0A, c0B)

          const r0A = f0.pos.clone().addScaledVector(f0.right, HALF_W); r0A.y = y0A
          const r0B = f0.pos.clone().addScaledVector(f0.right, HALF_W); r0B.y = y0B
          const r1A = f1.pos.clone().addScaledVector(f1.right, HALF_W); r1A.y = y1A
          const r1B = f1.pos.clone().addScaledVector(f1.right, HALF_W); r1B.y = y1B
          pushQuad(r0B, r0A, r1A, r1B, u0, y0B * 0.14, u1, y1A * 0.14, c0B, c0A, c1A, c1B)
        }

        // Underside curved Romanesque arch vault soffit (warm golden rim at outer edges, deep shadow inside)
        if (f0.yBot > 0 || f1.yBot > 0) {
          const lBot0 = f0.pos.clone().addScaledVector(f0.right, -HALF_W); lBot0.y = f0.yBot
          const lBot1 = f1.pos.clone().addScaledVector(f1.right, -HALF_W); lBot1.y = f1.yBot
          const mBot0 = f0.pos.clone(); mBot0.y = f0.yBot
          const mBot1 = f1.pos.clone(); mBot1.y = f1.yBot
          const rBot0 = f0.pos.clone().addScaledVector(f0.right, HALF_W); rBot0.y = f0.yBot
          const rBot1 = f1.pos.clone().addScaledVector(f1.right, HALF_W); rBot1.y = f1.yBot
          pushQuad(lBot0, lBot1, mBot1, mBot0, u0, 0, u1, 0.5, cGoldBounce, cGoldBounce, cDarkVault, cDarkVault)
          pushQuad(mBot0, mBot1, rBot1, rBot0, u0, 0.5, u1, 1, cDarkVault, cDarkVault, cGoldBounce, cGoldBounce)
        }

        // Top roadbed floor
        const lTop0 = f0.pos.clone().addScaledVector(f0.right, -HALF_W); lTop0.y = f0.yTop
        const lTop1 = f1.pos.clone().addScaledVector(f1.right, -HALF_W); lTop1.y = f1.yTop
        const rTop0 = f0.pos.clone().addScaledVector(f0.right, HALF_W); rTop0.y = f0.yTop
        const rTop1 = f1.pos.clone().addScaledVector(f1.right, HALF_W); rTop1.y = f1.yTop
        pushQuad(lTop0, rTop0, rTop1, lTop1, u0, 0, u1, 1, cDarkVault, cDarkVault, cDarkVault, cDarkVault)
      }

      const vGeo = new THREE.BufferGeometry()
      vGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
      vGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
      vGeo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3))
      vGeo.setIndex(idxArr)
      vGeo.computeVertexNormals()

      const viaductBrickMat = new THREE.MeshStandardMaterial({
        map: brickTex,
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.05,
        emissive: new THREE.Color(0x4a1d10),
        emissiveIntensity: 0.42,
      })
      const viaductMesh = new THREE.Mesh(vGeo, viaductBrickMat)
      viaductMesh.castShadow = true
      viaductMesh.receiveShadow = true
      scene.add(viaductMesh)
    }

    const stoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.76,
      metalness: 0.06,
      emissive: new THREE.Color(0x1e3554),
      emissiveIntensity: 0.22,
    })
    const pilasterMat = new THREE.MeshStandardMaterial({
      map: brickTex,
      color: 0xd88872,
      roughness: 0.76,
      emissive: new THREE.Color(0x4d1e10),
      emissiveIntensity: 0.46,
    })
    const archivoltMat = new THREE.MeshStandardMaterial({
      color: 0xe8a87c,
      roughness: 0.68,
      metalness: 0.08,
      emissive: new THREE.Color(0x6e3112),
      emissiveIntensity: 0.52,
    })

    // Crisp rectangular masonry parapet walls + frosted snow lip following curved deck elevation
    for (const side of [-1, 1]) {
      const pPos: number[] = []
      const pIdx: number[] = []
      const pSegs = 180
      for (let i = 0; i <= pSegs; i++) {
        const { pos, right } = getViaductFrame(i / pSegs)
        const c = pos.clone().addScaledVector(right, side * (HALF_W + 0.06))
        const hw = 0.16
        const tl = c.clone().addScaledVector(right, -hw); tl.y = pos.y + 0.42
        const tr = c.clone().addScaledVector(right, hw); tr.y = pos.y + 0.42
        const br = c.clone().addScaledVector(right, hw); br.y = pos.y - 0.25
        const bl = c.clone().addScaledVector(right, -hw); bl.y = pos.y - 0.25
        pPos.push(tl.x, tl.y, tl.z, tr.x, tr.y, tr.z, br.x, br.y, br.z, bl.x, bl.y, bl.z)
      }
      for (let i = 0; i < pSegs; i++) {
        const b = i * 4
        const n = (i + 1) * 4
        pIdx.push(b, b + 1, n + 1, b, n + 1, n)
        pIdx.push(b + 1, b + 2, n + 2, b + 1, n + 2, n + 1)
        pIdx.push(n, n + 3, b + 3, n, b + 3, b)
      }
      const pGeo = new THREE.BufferGeometry()
      pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3))
      pGeo.setIndex(pIdx)
      pGeo.computeVertexNormals()
      const parapet = new THREE.Mesh(pGeo, pilasterMat)
      parapet.castShadow = true
      parapet.receiveShadow = true
      scene.add(parapet)

      const snowLipPts: THREE.Vector3[] = []
      for (let i = 0; i <= 180; i++) {
        const { pos, right } = getViaductFrame(i / 180)
        const p = pos.clone().addScaledVector(right, side * (HALF_W + 0.06))
        p.y = pos.y + 0.44
        snowLipPts.push(p)
      }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(snowLipPts), 170, 0.1, 5, false), stoneTrimMat))
    }

    // Twin gleaming steel rails + wooden crossties following deck profile
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcde0f5, roughness: 0.28, metalness: 0.82 })
    for (const side of [-1, 1]) {
      const railPts: THREE.Vector3[] = []
      for (let i = 0; i <= 180; i++) {
        const { pos, right } = getViaductFrame(i / 180)
        const p = pos.clone().addScaledVector(right, side * 1.38)
        p.y = pos.y + 0.14
        railPts.push(p)
      }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 170, 0.095, 5, false), railMat))
    }
    {
      const TIE_COUNT = isAndroid ? 170 : 260
      const tieInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(3.45, 0.12, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x3b2318, roughness: 0.9 }),
        TIE_COUNT,
      )
      const tieDummy = new THREE.Object3D()
      const tieX = new THREE.Vector3()
      const tieUp = new THREE.Vector3()
      const tieBasis = new THREE.Matrix4()
      for (let i = 0; i < TIE_COUNT; i++) {
        const u = 0.005 + (i / (TIE_COUNT - 1)) * 0.985
        const { pos, tangent } = getViaductFrame(u)
        tieX.crossVectors(UP, tangent).normalize()
        tieUp.crossVectors(tangent, tieX).normalize()
        tieBasis.makeBasis(tieX, tieUp, tangent)
        tieDummy.position.set(pos.x, pos.y + 0.03, pos.z)
        tieDummy.quaternion.setFromRotationMatrix(tieBasis)
        tieDummy.updateMatrix()
        tieInst.setMatrixAt(i, tieDummy.matrix)
      }
      tieInst.instanceMatrix.needsUpdate = true
      tieInst.receiveShadow = true
      scene.add(tieInst)
    }

    // Seamless Bell-Curve Pier Snowdrifts (zero marshmallow seam!) + Stone Archivolts + ~2,950 Incandescent Fairy Lights!
    const bulbPositions: THREE.Vector3[] = []
    const snowBankMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.03,
      emissive: new THREE.Color(0x142a47),
      emissiveIntensity: 0.20,
    })
    const bankRnd = mulberry32(3319)

    for (let i = 0; i <= SPAN_COUNT; i++) {
      const u = i / SPAN_COUNT
      const { pos, tangent, right } = getViaductFrame(u)
      const yaw = Math.atan2(tangent.x, tangent.z)
      const pilH = Math.max(4.0, pos.y - 0.35)

      // Projecting masonry pilaster buttress between arches
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.64, pilH, HALF_W * 2 + 0.30), pilasterMat)
      pil.position.set(pos.x, pilH * 0.5, pos.z)
      pil.rotation.y = yaw + Math.PI * 0.5
      pil.castShadow = true
      pil.receiveShadow = true
      scene.add(pil)

      // Bell-curve wind-swept snowdrift skirt around each pier base (right-handed +Y upward normals,
      // continuous center crest at rf=0, and feathered icy-blue skirt blending seamlessly into the sea!)
      const radialSegs = 26
      const ringSegs = 6
      const sPos: number[] = []
      const sCol: number[] = []
      const sIdx: number[] = []
      const cCrest = new THREE.Color(0xdcf0ff)
      const cSkirt = new THREE.Color(0x285684)
      const cTmp = new THREE.Color()
      for (let r = 0; r <= ringSegs; r++) {
        const rf = r / ringSegs
        for (let a = 0; a <= radialSegs; a++) {
          const ang = (a / radialSegs) * Math.PI * 2
          const dirX = Math.cos(ang)
          const dirZ = Math.sin(ang)
          const wave = 1.0 + (0.16 * Math.sin(ang * 3.0 + i * 1.1) + 0.10 * Math.cos(ang * 5.0 - i * 0.7)) * rf
          // Smoothly elongate windward (-X) snow tail while keeping rf=0 strictly single-valued at (0, 1.38, 0)!
          const radiusX = rf * (4.3 - 1.5 * dirX) * wave
          const radiusZ = rf * 3.8 * wave
          const bell = Math.pow(Math.max(0, 1 - rf * rf), 2.3)
          const heightScale = 1.38 * (1.0 - 0.28 * rf * dirX)
          const sy = 0.015 + bell * heightScale
          sPos.push(dirX * radiusX, sy, dirZ * radiusZ)
          cTmp.copy(cSkirt).lerp(cCrest, Math.pow(1 - rf, 0.85))
          sCol.push(cTmp.r, cTmp.g, cTmp.b)
        }
      }
      for (let r = 0; r < ringSegs; r++) {
        for (let a = 0; a < radialSegs; a++) {
          const i0 = r * (radialSegs + 1) + a
          const i1 = i0 + 1
          const i2 = i0 + (radialSegs + 1)
          const i3 = i2 + 1
          // Counter-clockwise winding when viewed from +Y so vertex normals point UP (+Y)!
          sIdx.push(i0, i1, i2, i1, i3, i2)
        }
      }
      const driftGeo = new THREE.BufferGeometry()
      driftGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3))
      driftGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3))
      driftGeo.setIndex(sIdx)
      driftGeo.computeVertexNormals()
      const bank = new THREE.Mesh(driftGeo, snowBankMat)
      bank.position.set(pos.x - 0.45, 0, pos.z)
      bank.rotation.y = (bankRnd() - 0.5) * 0.25
      bank.castShadow = false
      bank.receiveShadow = true
      scene.add(bank)

      // Shimmering vertical golden reflection streak on the dark glassy ice lead to the LEFT (-X) of each pier!
      if (u < 0.90) {
        const streak = new THREE.Mesh(
          new THREE.PlaneGeometry(4.6, 19.5),
          new THREE.MeshBasicMaterial({
            map: iceStreakTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            opacity: 0.64,
            depthWrite: false,
            toneMapped: false,
          }),
        )
        streak.rotation.x = -Math.PI / 2
        streak.position.set(pos.x - right.x * 3.5 - 1.2, 0.07, pos.z - right.z * 3.5 + 3.2)
        scene.add(streak)
      }

      // Twin vertical strings of golden fairy lights framing every pier pilaster (thinned over distant final 10% so they don't white-out)
      const bulbStepH = u > 0.86 ? 2.2 : 0.92
      for (const side of [-1, 1]) {
        for (let h = 1.4; h <= pos.y - 0.75; h += bulbStepH) {
          for (const pOff of [-0.35, 0.35]) {
            const bp = pos
              .clone()
              .addScaledVector(tangent, pOff)
              .addScaledVector(right, side * (HALF_W + 0.20))
            bp.y = h
            bulbPositions.push(bp)
          }
        }
      }

      // 3D Raised Romanesque Stone Archivolt Ring + Semicircular Arch Fairy Lights!
      if (i < SPAN_COUNT) {
        const midU = u + 0.5 / SPAN_COUNT
        const midF = getViaductFrame(midU)
        const am = archMetricsAt(midU, midF.pos.y)
        const archSteps = u > 0.86 ? 8 : 18

        for (const side of [-1, 1]) {
          const ringPts: THREE.Vector3[] = []
          for (let a = 0; a <= archSteps; a++) {
            const ang = (a / archSteps) * Math.PI
            const localS = Math.cos(ang) * (am.archR + 0.16)
            const uSample = THREE.MathUtils.clamp(u + (0.5 * SPAN_LEN + localS) / CURVE_LEN, 0, 1)
            const sf = getViaductFrame(uSample)
            const ay = am.springY + Math.sin(ang) * (am.archR + 0.16)
            const rp = sf.pos.clone().addScaledVector(sf.right, side * (HALF_W + 0.05))
            rp.y = ay
            ringPts.push(rp)

            if (a > 0 && a < archSteps) {
              const bp = sf.pos.clone().addScaledVector(sf.right, side * (HALF_W + 0.14))
              bp.y = am.springY + Math.sin(ang) * (am.archR + 0.24)
              bulbPositions.push(bp)
            }
          }
          if (i < 28) {
            const ringTube = new THREE.Mesh(
              new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts), 16, 0.14, 5, false),
              archivoltMat,
            )
            scene.add(ringTube)
          }
        }
      }
    }

    // Continuous cornice fairy lights running the length of the viaduct (gently thinned right at distant city gate)
    const CORNICE_BULBS = isAndroid ? 230 : 380
    for (let i = 0; i <= CORNICE_BULBS; i++) {
      const u = i / CORNICE_BULBS
      if (u > 0.88 && i % 2 === 1) continue
      const { pos, right } = getViaductFrame(u)
      for (const side of [-1, 1]) {
        const bp = pos.clone().addScaledVector(right, side * (HALF_W + 0.26))
        bp.y = pos.y - 0.22
        bulbPositions.push(bp)
      }
    }

    const bulbGeo = new THREE.SphereGeometry(0.075, 5, 4)
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, toneMapped: false })
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbPositions.length)
    const dummy = new THREE.Object3D()
    const flarePosArr = new Float32Array(bulbPositions.length * 3)
    for (let i = 0; i < bulbPositions.length; i++) {
      const p = bulbPositions[i]
      dummy.position.copy(p)
      dummy.updateMatrix()
      bulbInst.setMatrixAt(i, dummy.matrix)
      flarePosArr[i * 3] = p.x
      flarePosArr[i * 3 + 1] = p.y
      flarePosArr[i * 3 + 2] = p.z
    }
    bulbInst.instanceMatrix.needsUpdate = true
    scene.add(bulbInst)

    const flareGeo = new THREE.BufferGeometry()
    flareGeo.setAttribute('position', new THREE.BufferAttribute(flarePosArr, 3))
    const bulbFlareMat = new THREE.PointsMaterial({
      map: bulbFlareTex,
      size: 1.62,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.90,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    scene.add(new THREE.Points(flareGeo, bulbFlareMat))

    // =========================================================================
    // 5. CONSISTENT CORKSCREW MOUNTAIN TRAIN MODEL:
    //    Steam Engine 1225 + 5 Carriages (Coal Tender, Gift Car, and 3 Passenger Cars) + Hero Boy!
    // =========================================================================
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
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0.42 } },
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
      map: warmGlowTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    // Steam Engine: Pere Marquette No. 1225 (identical to CorkscrewMountain3D)
    {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 5.5), matIron)
      frame.position.set(0, 0.76, 0.15)
      frame.castShadow = true
      const firebox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 1.15), matFirebox)
      firebox.position.set(0, 0.56, -1.45)
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.74, 3.55, 18), matIron)
      boiler.rotation.x = Math.PI / 2
      boiler.position.set(0, 1.72, 0.58)
      boiler.castShadow = true
      const smokebox = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.05, 18), matSmokebox)
      smokebox.rotation.x = Math.PI / 2
      smokebox.position.set(0, 1.72, 2.42)
      smokebox.castShadow = true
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
      stack.castShadow = true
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
      cab.castShadow = true
      const cabBaseRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 1.72, 14, 1, false, Math.PI * 0.5, Math.PI), matSmokebox)
      cabBaseRoof.rotation.x = Math.PI / 2
      cabBaseRoof.scale.set(1, 1, 0.28)
      cabBaseRoof.position.set(0, 2.75, -1.82)
      const cabRoofMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeRoofSnowTexture(1225, 0.85)),
        roughness: 0.84,
        metalness: 0.04,
        emissive: new THREE.Color(0x1e3b5e),
        emissiveIntensity: 0.24,
      })
      const cabSnowCap = new THREE.Mesh(buildSculptedRoofSnowGeo(1.74, 0.96, 1225, 0.75, []), cabRoofMat)
      cabSnowCap.position.set(0, 2.76, -1.82)
      cabSnowCap.castShadow = true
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

    // Carriage 1: Coal Tender ("POLAR EXPRESS" + sculpted coal pile + twin bogies)
    const buildTender = () => {
      const g = new THREE.Group()
      const sideMat = new THREE.MeshStandardMaterial({ map: trackTex(makeTenderSideTexture()), roughness: 0.45, metalness: 0.55 })
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.46, 3.7), [sideMat, sideMat, matIron, matIron, matIron, matIron])
      body.position.set(0, 1.38, 0)
      body.castShadow = true
      g.add(body)
      const coalMat = new THREE.MeshStandardMaterial({ color: 0x0a0e16, roughness: 0.95 })
      for (const [cx, cy, cz, rx, ry, rz] of [
        [0, 2.12, 0.28, 0.68, 0.44, 1.22],
        [-0.24, 2.25, -0.05, 0.44, 0.32, 0.58],
        [0.22, 2.28, 0.55, 0.46, 0.34, 0.62],
      ] as const) {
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
        emissiveIntensity: 0.24,
      })
      const tenderRearSnow = new THREE.Mesh(buildSculptedRoofSnowGeo(1.18, 0.84, 1551, 0.65, []), tenderSnowMat)
      tenderRearSnow.position.set(0, 2.08, -1.16)
      tenderRearSnow.castShadow = true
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

    // Carriages 2–5: Gift Car ('baggage') + 3 Passenger Cars ('dining', 'passenger', 'observation')
    const buildPullmanCoach = (
      kind: 'baggage' | 'dining' | 'passenger' | 'observation',
      roofSeed: number,
      withHeroBoy = false,
    ) => {
      const g = new THREE.Group()
      const len = kind === 'baggage' ? 4.35 : 5.3
      const sideMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeCoachSideTexture(kind)),
        emissive: new THREE.Color(0xffb830),
        emissiveMap: trackTex(makeCoachEmissiveTexture(kind)),
        emissiveIntensity: 1.55,
        roughness: 0.46,
        metalness: 0.24,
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
      const rearMat = kind === 'observation'
        ? new THREE.MeshStandardMaterial({
            map: trackTex(makeObservationRearTexture()),
            emissive: new THREE.Color(0xffb830),
            emissiveMap: trackTex(makeObservationRearEmissiveTexture()),
            emissiveIntensity: 1.45,
            roughness: 0.48,
            metalness: 0.22,
          })
        : matNavy
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.66, len), [sideMat, sideMat, matNavy, matIron, matNavy, rearMat])
      body.position.set(0, 1.56, 0)
      body.castShadow = true
      body.receiveShadow = true

      // Underlying dark Pullman steel roof + uniquely sculpted 3D wind-drifted snow blanket on every carriage!
      const baseRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.89, 0.89, len + 0.04, 14, 1, false, Math.PI * 0.5, Math.PI), matSmokebox)
      baseRoof.rotation.x = Math.PI / 2
      baseRoof.scale.set(1, 1, 0.30)
      baseRoof.position.set(0, 2.37, 0)

      const ventZs = withHeroBoy ? ([-1.55, 1.55] as const) : ([-1.4, 0, 1.4] as const)
      const snowAmt = kind === 'baggage' ? 0.78 : kind === 'observation' ? 0.96 : 0.84 + (roofSeed % 3) * 0.05
      const depthScale = kind === 'baggage' ? 0.82 : kind === 'observation' ? 1.12 : 0.92 + (roofSeed % 3) * 0.1
      const coachSnowMat = new THREE.MeshStandardMaterial({
        map: trackTex(makeRoofSnowTexture(roofSeed, snowAmt, withHeroBoy)),
        roughness: 0.84,
        metalness: 0.04,
        emissive: new THREE.Color(0x1e3b5e),
        emissiveIntensity: 0.24,
      })
      const snowBlanket = new THREE.Mesh(buildSculptedRoofSnowGeo(len, 0.95, roofSeed, depthScale, ventZs), coachSnowMat)
      snowBlanket.position.set(0, 2.38, 0)
      snowBlanket.castShadow = true
      snowBlanket.receiveShadow = true
      g.add(body, baseRoof, snowBlanket)
      for (const vz of ventZs) {
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.20, 7), matBrass)
        vent.position.set(0, 2.89, vz)
        g.add(vent)
      }
      const coachHalo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: warmGlowTex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }))
      coachHalo.position.set(0, 1.65, 0)
      coachHalo.scale.set(5.4, 2.6, 1)
      g.add(coachHalo)
      if (kind === 'observation') {
        const deckZ = -len / 2 - 0.34
        const railZ = -len / 2 - 0.64
        const deck = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.12, 0.68), matIron)
        deck.position.set(0, 0.76, deckZ)
        // Ornate open-spindle Victorian brass observation balcony railing + canopy overhang
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.055, 0.055), matBrass)
        topRail.position.set(0, 1.36, railZ)
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.05, 0.05), matBrass)
        botRail.position.set(0, 0.84, railZ)
        g.add(deck, topRail, botRail)
        for (const side of [-0.82, 0.82]) {
          const sideTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.64), matBrass)
          sideTop.position.set(side, 1.36, deckZ)
          g.add(sideTop)
          for (const sz of [-0.52, -0.32, -0.14]) {
            const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 6), matBrass)
            sp.position.set(side, 1.10, -len / 2 + sz)
            g.add(sp)
          }
        }
        for (let bx = -0.78; bx <= 0.79; bx += 0.156) {
          const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 6), matBrass)
          bal.position.set(bx, 1.10, railZ)
          g.add(bal)
        }
        // Illuminated round crimson-and-gold rear drumhead sign + compact tail lantern
        const drumRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16).rotateX(Math.PI / 2), matBrass)
        drumRim.position.set(0, 1.10, railZ - 0.03)
        const drumFace = new THREE.Mesh(
          new THREE.CircleGeometry(0.18, 16),
          new THREE.MeshBasicMaterial({ color: 0xffe49c, side: THREE.DoubleSide, toneMapped: false }),
        )
        drumFace.rotation.y = Math.PI
        drumFace.position.set(0, 1.10, railZ - 0.065)
        const tailLamp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: warmGlowTex,
          transparent: true,
          opacity: 0.75,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }))
        tailLamp.position.set(0, 1.10, railZ - 0.12)
        tailLamp.scale.set(1.35, 1.35, 1)
        g.add(drumRim, drumFace, tailLamp)
      }
      if (withHeroBoy) {
        const boy = new THREE.Group()
        const robeMat = new THREE.MeshStandardMaterial({ color: 0x2d6299, roughness: 0.76, emissive: new THREE.Color(0x102a49), emissiveIntensity: 0.30 })
        const collarMat = new THREE.MeshStandardMaterial({ color: 0x457fb8, roughness: 0.72, emissive: new THREE.Color(0x163459), emissiveIntensity: 0.24 })
        const pjMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.68, emissive: new THREE.Color(0x4a3506), emissiveIntensity: 0.26 })
        const slipperMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.85 })
        const hairMat = new THREE.MeshStandardMaterial({ color: 0x854922, roughness: 0.78, emissive: new THREE.Color(0x2e1708), emissiveIntensity: 0.28 })
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c6a0, roughness: 0.70, emissive: new THREE.Color(0x3b2214), emissiveIntensity: 0.20 })

        for (const [lx, rotZ] of [[-0.19, 0.08], [0.18, -0.07]] as const) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.66, 12), pjMat)
          leg.position.set(lx, 0.31, 0)
          leg.rotation.z = rotZ
          leg.castShadow = true
          boy.add(leg)
          const foot = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), slipperMat)
          foot.scale.set(0.95, 0.55, 1.45)
          foot.position.set(lx * 1.08, 0.03, 0.05)
          boy.add(foot)
        }
        const skirtGeo = new THREE.CylinderGeometry(0.21, 0.56, 0.98, 22, 8, false)
        const sp = skirtGeo.attributes.position
        for (let k = 0; k < sp.count; k++) {
          const sx = sp.getX(k)
          const sy = sp.getY(k)
          const sz = sp.getZ(k)
          const ang = Math.atan2(sz, sx)
          const hemFactor = Math.max(0, (0.49 - sy) / 0.98)
          const fold = 1 + 0.17 * Math.sin(ang * 5.0 + 0.4) * hemFactor + 0.08 * Math.cos(ang * 3.0) * hemFactor
          sp.setXYZ(k, sx * fold + Math.pow(hemFactor, 1.2) * 0.22, sy, sz * fold - Math.pow(hemFactor, 1.2) * 0.16)
        }
        skirtGeo.computeVertexNormals()
        const skirt = new THREE.Mesh(skirtGeo, robeMat)
        skirt.position.set(0, 0.94, 0)
        skirt.castShadow = true
        boy.add(skirt)

        const belt = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.036, 8, 16), collarMat)
        belt.rotation.x = Math.PI / 2
        belt.position.set(0.01, 1.38, 0)
        boy.add(belt)
        const sash = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.03), collarMat)
        sash.position.set(0.25, 1.18, -0.04)
        sash.rotation.z = -0.38
        sash.rotation.x = -0.18
        boy.add(sash)

        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.205, 0.56, 14), robeMat)
        torso.position.set(0, 1.56, 0.02)
        torso.rotation.x = 0.07
        torso.castShadow = true
        boy.add(torso)
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.058, 8, 16), collarMat)
        collar.rotation.x = Math.PI * 0.54
        collar.position.set(0, 1.80, 0.04)
        boy.add(collar)

        for (const side of [-1, 1]) {
          const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), robeMat)
          shoulder.position.set(side * 0.23, 1.72, 0.02)
          boy.add(shoulder)
          const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.098, 0.36, 10), robeMat)
          upperArm.position.set(side * 0.26, 1.54, 0.02)
          upperArm.rotation.z = side * 0.16
          boy.add(upperArm)
          const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.125, 0.36, 10), robeMat)
          forearm.position.set(side * 0.305, 1.20, 0.04)
          forearm.rotation.z = side * 0.10
          forearm.rotation.x = -0.12
          boy.add(forearm)
          const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.024, 6, 12), collarMat)
          cuff.position.set(side * 0.323, 1.03, 0.06)
          cuff.rotation.x = Math.PI * 0.5 - 0.12
          boy.add(cuff)
          const hand = new THREE.Mesh(new THREE.SphereGeometry(0.064, 8, 8), skinMat)
          hand.scale.set(0.85, 1.2, 1.0)
          hand.position.set(side * 0.328, 0.96, 0.07)
          boy.add(hand)
        }
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 8), skinMat)
        neck.position.set(0, 1.88, 0.04)
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 12), skinMat)
        head.position.set(0, 2.04, 0.06)
        const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.222, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68), hairMat)
        hairCap.position.set(0, 2.06, 0.04)
        hairCap.rotation.x = -0.22
        boy.add(neck, head, hairCap)
        for (const [hx, hy, hz, hr] of [
          [0.05, 2.21, -0.02, 0.095],
          [-0.08, 2.18, -0.05, 0.088],
          [0.12, 2.12, -0.08, 0.082],
          [0.0, 2.02, -0.14, 0.09],
        ] as const) {
          const tuft = new THREE.Mesh(new THREE.SphereGeometry(hr, 8, 6), hairMat)
          tuft.scale.set(1.15, 0.85, 1.25)
          tuft.position.set(hx, hy, hz)
          boy.add(tuft)
        }
        const boyRimLight = new THREE.PointLight(0xd8ecff, 1.9, 7.5, 1.6)
        boyRimLight.position.set(-0.8, 1.8, -0.5)
        boy.add(boyRimLight)

        boy.position.set(0, 2.86, -0.15)
        boy.scale.setScalar(0.40)
        g.add(boy)
      }
      g.add(buildBogie(-len * 0.33), buildBogie(len * 0.33))
      return g
    }

    // Exact 6-unit consist matching CorkscrewMountain3D:
    // Steam Engine + 5 Carriages (1 Coal Tender, 1 Gift Car, 3 Passenger Cars)!
    const TRAIN_SCALE = 1.82
    const consist: Array<{ mesh: THREE.Group; arcOffset: number }> = [
      { mesh: locoGroup, arcOffset: 0 },
      { mesh: buildTender(), arcOffset: 5.1 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('baggage', 201), arcOffset: 9.7 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('dining', 307), arcOffset: 15.1 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('passenger', 419), arcOffset: 20.9 * TRAIN_SCALE },
      { mesh: buildPullmanCoach('observation', 523, true), arcOffset: 26.7 * TRAIN_SCALE },
    ]
    for (const c of consist) {
      c.mesh.scale.setScalar(TRAIN_SCALE)
      scene.add(c.mesh)
    }

    // Voluminous Cumulus Steam Plume billowing up-left in the Arctic wind
    const STEAM_POOL = isAndroid ? 36 : 68
    const steamPuffs = Array.from({ length: STEAM_POOL }, () => {
      const m = new THREE.SpriteMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const sp = new THREE.Sprite(m)
      scene.add(sp)
      return { sprite: sp, active: false, age: 0, life: 3.4, vel: new THREE.Vector3(), s0: 2.2, s1: 16.5, rotSpeed: 0 }
    })
    let steamIdx = 0
    const spawnSteam = (pos: THREE.Vector3) => {
      const p = steamPuffs[steamIdx]
      steamIdx = (steamIdx + 1) % STEAM_POOL
      p.active = true
      p.age = 0
      p.life = 3.0 + Math.random() * 1.6
      p.s0 = 2.0 + Math.random() * 1.1
      p.s1 = 13.5 + Math.random() * 7.5
      p.rotSpeed = (Math.random() - 0.5) * 0.45
      p.sprite.material.rotation = Math.random() * Math.PI * 2
      p.sprite.position.copy(pos)
      p.vel.set(-8.6 - Math.random() * 3.8, 3.6 + Math.random() * 2.0, -0.6 + (Math.random() - 0.5) * 1.4)
    }
    {
      const initLocoF = getViaductFrame(0.30)
      const initStack = initLocoF.pos.clone().add(new THREE.Vector3(0, 3.35 * TRAIN_SCALE, 0))
      for (let k = 0; k < 22; k++) {
        const ageSim = (k / 22) * 2.8
        spawnSteam(initStack)
        const p = steamPuffs[(steamIdx - 1 + STEAM_POOL) % STEAM_POOL]
        p.age = ageSim
        p.sprite.position.addScaledVector(p.vel, ageSim)
      }
    }

    // Subtle, delicate 3D Arctic Snowfall (never giant bokeh blobs blocking the painting!)
    const SNOW_COUNT = isAndroid ? 300 : 620
    const snowPositions = new Float32Array(SNOW_COUNT * 3)
    const snowSpeeds = new Float32Array(SNOW_COUNT)
    const sRnd = mulberry32(2026)
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPositions[i * 3] = (sRnd() - 0.5) * 240
      snowPositions[i * 3 + 1] = sRnd() * 95
      snowPositions[i * 3 + 2] = 95 - sRnd() * 355
      snowSpeeds[i] = 2.6 + sRnd() * 4.4
    }
    const snowGeo = new THREE.BufferGeometry()
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3))
    const snowMat = new THREE.PointsMaterial({
      map: snowTex,
      size: 0.92,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    scene.add(new THREE.Points(snowGeo, snowMat))

    const applyTheme = (p: SkyPhase) => {
      const key = p === 'night' ? 'night' : p === 'day' ? 'day' : 'dusk'
      const th = THEMES[key]
      skyUniforms.uTop.value.setHex(th.top)
      skyUniforms.uMid.value.setHex(th.mid)
      skyUniforms.uHorizon.value.setHex(th.horizon)
      fog.color.setHex(th.fog)
      moonDirLight.intensity = th.moon
      hemiLight.intensity = th.hemi
      moonMat.opacity = th.moonOp
      moonHaloMat.opacity = th.moonOp
      beamMat.uniforms.uOpacity.value = th.beam
      bulbFlareMat.opacity = 0.90 * th.lamp
      cityBloomMat.opacity = 0.86 * th.lamp
      cityVeilMat.opacity = 0.28 * th.lamp
      cityRefMat.opacity = 1.0 * th.lamp
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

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
    // 6. CHOREOGRAPHED HIGH-HORIZON S-CURVE CINEMA CAMERA & ANIMATION LOOP
    // =========================================================================
    let trainU = 0.30
    const U_COMPLETE = 0.96
    const SCENE_DURATION_SEC = 11.0
    let sceneElapsedSec = 0
    let hasCompleted = false
    let wheelDist = 0
    let steamAcc = 0
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false
    const stackOffset = new THREE.Vector3(0, 3.28, 2.35)
    const headLightOffset = new THREE.Vector3(0, 2.2, 5.2)
    const tmpPos = new THREE.Vector3()
    const xAxis = new THREE.Vector3()
    const upVec = new THREE.Vector3()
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

      const speedU = 0.036
      if (!hasCompleted) {
        sceneElapsedSec += dt
        trainU += dt * speedU
        wheelDist += dt * speedU * CURVE_LEN
        if (sceneElapsedSec >= SCENE_DURATION_SEC || trainU >= U_COMPLETE) {
          hasCompleted = true
          onCompleteRef.current?.()
        }
      }

      for (const w of spinningWheels) {
        w.mesh.rotation.x = wheelDist / (w.radius * TRAIN_SCALE)
      }
      const crankAng = wheelDist / (0.54 * TRAIN_SCALE)
      for (const sr of sideRods) {
        sr.mesh.position.y = sr.baseY + Math.sin(crankAng) * 0.16
        sr.mesh.position.z = sr.baseZ + Math.cos(crankAng) * 0.16
      }

      for (let i = 0; i < consist.length; i++) {
        const car = consist[i]
        const carU = trainU - car.arcOffset / CURVE_LEN
        if (carU < 0.0 || carU > 1.0) {
          car.mesh.visible = false
          continue
        }
        car.mesh.visible = true
        const { pos, tangent } = getViaductFrame(carU)
        car.mesh.position.set(pos.x, pos.y + 0.18, pos.z)
        xAxis.crossVectors(UP, tangent).normalize()
        upVec.crossVectors(tangent, xAxis).normalize()
        basis.makeBasis(xAxis, upVec, tangent)
        car.mesh.quaternion.setFromRotationMatrix(basis)

        if (i === 0) {
          tmpPos.copy(headLightOffset).multiplyScalar(TRAIN_SCALE).applyQuaternion(car.mesh.quaternion).add(car.mesh.position)
          locoHeadlightPoint.position.copy(tmpPos)
          const gateFade = 1 - THREE.MathUtils.smoothstep(carU, 0.80, 0.94)
          const key = phase === 'night' ? 'night' : phase === 'day' ? 'day' : 'dusk'
          beamMat.uniforms.uOpacity.value = THEMES[key].beam * gateFade
          lampFlareMat.opacity = Math.min(1, THEMES[key].lamp) * (0.35 + 0.65 * gateFade)
          steamAcc += dt
          if (steamAcc > 0.065) {
            steamAcc = 0
            tmpPos.copy(stackOffset).multiplyScalar(TRAIN_SCALE).applyQuaternion(car.mesh.quaternion).add(car.mesh.position)
            spawnSteam(tmpPos)
          }
        } else if (i === 3) {
          trainWarmGlow.position.set(pos.x, pos.y + 3.4, pos.z)
        }
      }

      // 3/4 side-rear cinema crane camera pacing the 6-unit consist (Steam Engine + Coal + Gift + 3 Passenger cars)
      // so all 5 distinct carriages (including the glowing Gift Car!) + Hero Boy + blazing North Pole stay clearly framed!
      const prog = THREE.MathUtils.clamp((trainU - 0.30) / (U_COMPLETE - 0.30), 0, 1)
      const smoothP = prog * prog * (3 - 2 * prog)
      const lampScale = THEMES[phase === 'night' ? 'night' : phase === 'day' ? 'day' : 'dusk'].lamp
      cityVeilMat.opacity = THREE.MathUtils.lerp(0.30, 0.08, smoothP) * lampScale
      const obsCarU = THREE.MathUtils.clamp(trainU - consist[5].arcOffset / CURVE_LEN, 0.06, 0.80)
      const camTrackU = Math.max(0.015, obsCarU - 0.038)
      const camF = getViaductFrame(camTrackU)

      camera.position.set(
        THREE.MathUtils.lerp(camF.pos.x + 8.2, camF.pos.x + 9.8, smoothP),
        THREE.MathUtils.lerp(camF.pos.y + 7.6, camF.pos.y + 10.4, smoothP),
        camF.pos.z + 15.0,
      )
      camera.lookAt(
        THREE.MathUtils.lerp(-2.5, 21.0, smoothP),
        THREE.MathUtils.lerp(9.2, 10.8, smoothP),
        THREE.MathUtils.lerp(camF.pos.z - 135.0, CITY_Z + 48.0, 0.40),
      )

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
        p.sprite.material.rotation += p.rotSpeed * dt
        const s = THREE.MathUtils.lerp(p.s0, p.s1, 1 - Math.pow(1 - f, 2.1))
        p.sprite.scale.set(s, s * 0.88, 1)
        p.sprite.material.opacity = Math.sin(Math.pow(f, 0.75) * Math.PI) * 0.64
      }

      const spAttr = snowGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < SNOW_COUNT; i++) {
        let y = spAttr.getY(i) - snowSpeeds[i] * dt
        const x = spAttr.getX(i) + Math.sin(tSec * 0.55 + i) * 0.72 * dt
        if (y < 0.5) y = 94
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
      data-viaduct-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
