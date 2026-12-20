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

function makeStreakTexture(innerCol: string, midCol: string, outerCol: string): THREE.CanvasTexture {
  const W = 256
  const H = 64
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, W, H)

  const gH = ctx.createLinearGradient(0, H / 2, W, H / 2)
  gH.addColorStop(0, outerCol)
  gH.addColorStop(0.22, midCol)
  gH.addColorStop(0.5, innerCol)
  gH.addColorStop(0.78, midCol)
  gH.addColorStop(1, outerCol)

  ctx.save()
  ctx.scale(1, 0.24)
  ctx.fillStyle = gH
  ctx.beginPath()
  ctx.ellipse(W / 2, H / 2 / 0.24, W * 0.48, H * 0.45, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function makeSoftMoonTexture(): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const cx = S / 2
  const cy = S / 2
  const r = S * 0.4

  const halo = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, S * 0.49)
  halo.addColorStop(0, 'rgba(235, 244, 255, 0.58)')
  halo.addColorStop(0.5, 'rgba(176, 206, 246, 0.18)')
  halo.addColorStop(1, 'rgba(118, 160, 224, 0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.49, 0, Math.PI * 2)
  ctx.fill()

  const disc = ctx.createRadialGradient(cx - 16, cy - 14, 8, cx, cy, r)
  disc.addColorStop(0, '#fffdf8')
  disc.addColorStop(0.68, '#eef4ff')
  disc.addColorStop(0.92, '#c8d8ee')
  disc.addColorStop(1, 'rgba(182, 204, 235, 0.08)')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2)
  ctx.clip()
  const maria: Array<[number, number, number, number, number]> = [
    [98, 108, 34, 24, 0.13],
    [152, 134, 38, 28, 0.12],
    [122, 168, 30, 20, 0.1],
    [164, 92, 24, 18, 0.09],
  ]
  for (const [mx, my, rx, ry, op] of maria) {
    const mg = ctx.createRadialGradient(mx, my, 2, mx, my, rx)
    mg.addColorStop(0, `rgba(105, 130, 168, ${op})`)
    mg.addColorStop(1, 'rgba(105, 130, 168, 0)')
    ctx.save()
    ctx.translate(mx, my)
    ctx.scale(1, ry / rx)
    ctx.fillStyle = mg
    ctx.beginPath()
    ctx.arc(0, 0, rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

type FacadeStyle = 'blueSteel' | 'warmBronze' | 'artDeco' | 'residential'

interface FacadeTextureSet {
  nightMap: THREE.CanvasTexture
  dayMap: THREE.CanvasTexture
  emissiveMap: THREE.CanvasTexture
}

/**
 * High-resolution 512x1024 architectural curtain-wall facade generator.
 * 68–76% of floors remain softly dark & reflective of the twilight sky, with
 * fine mullions, spandrel bands, mechanical louver floors, and realistic
 * clustered office suites + interior blind gradients (no blocky checkerboards!).
 */
function makeArchitecturalFacadeTextures(style: FacadeStyle, seed: number): FacadeTextureSet {
  const W = 512
  const H = 1024
  const rnd = mulberry32(seed)

  const cNight = document.createElement('canvas')
  cNight.width = W
  cNight.height = H
  const gn = cNight.getContext('2d')!

  const cDay = document.createElement('canvas')
  cDay.width = W
  cDay.height = H
  const gd = cDay.getContext('2d')!

  const cEm = document.createElement('canvas')
  cEm.width = W
  cEm.height = H
  const ge = cEm.getContext('2d')!
  ge.fillStyle = '#000000'
  ge.fillRect(0, 0, W, H)

  // Architectural facade base gradients (twilight sky reflection top -> warm city bounce bottom)
  const bgN = gn.createLinearGradient(0, 0, 0, H)
  const bgD = gd.createLinearGradient(0, 0, 0, H)

  if (style === 'blueSteel') {
    bgN.addColorStop(0, '#1e304c')
    bgN.addColorStop(0.45, '#152238')
    bgN.addColorStop(0.82, '#1c243a')
    bgN.addColorStop(1, '#282538')

    bgD.addColorStop(0, '#9cc6ea')
    bgD.addColorStop(0.42, '#6c9cc8')
    bgD.addColorStop(0.78, '#537ea8')
    bgD.addColorStop(1, '#44658a')
  } else if (style === 'warmBronze') {
    bgN.addColorStop(0, '#2c2832')
    bgN.addColorStop(0.45, '#1f1c26')
    bgN.addColorStop(0.82, '#2a2229')
    bgN.addColorStop(1, '#332629')

    bgD.addColorStop(0, '#c8b29b')
    bgD.addColorStop(0.45, '#9d8774')
    bgD.addColorStop(0.8, '#7b6859')
    bgD.addColorStop(1, '#605147')
  } else if (style === 'artDeco') {
    bgN.addColorStop(0, '#5a565d')
    bgN.addColorStop(0.45, '#43414c')
    bgN.addColorStop(0.82, '#3a3642')
    bgN.addColorStop(1, '#362e38')

    bgD.addColorStop(0, '#e9e2d6')
    bgD.addColorStop(0.5, '#d1c8ba')
    bgD.addColorStop(1, '#b0a79a')
  } else {
    // residential glass & balcony slabs
    bgN.addColorStop(0, '#263348')
    bgN.addColorStop(0.5, '#1c2536')
    bgN.addColorStop(1, '#292634')

    bgD.addColorStop(0, '#b5cfe6')
    bgD.addColorStop(0.5, '#89a7c2')
    bgD.addColorStop(1, '#6e8398')
  }

  gn.fillStyle = bgN
  gn.fillRect(0, 0, W, H)
  gd.fillStyle = bgD
  gd.fillRect(0, 0, W, H)

  const cols = style === 'artDeco' ? 20 : style === 'residential' ? 16 : 26
  const rows = style === 'residential' ? 52 : 64
  const padX = style === 'artDeco' ? 12 : 6
  const padY = 8
  const cellW = (W - padX * 2) / cols
  const cellH = (H - padY * 2) / rows

  // Fine vertical structural mullions / limestone piers
  for (let c = 0; c <= cols; c++) {
    const x = padX + c * cellW
    const isMajorPier = style === 'artDeco' && c % 4 === 0
    const mw = isMajorPier ? 4.4 : style === 'artDeco' ? 2.4 : 1.4
    gn.fillStyle = isMajorPier
      ? 'rgba(195, 184, 174, 0.24)'
      : style === 'artDeco'
        ? 'rgba(170, 162, 155, 0.16)'
        : 'rgba(160, 190, 225, 0.11)'
    gn.fillRect(x - mw * 0.5, 0, mw, H)

    gd.fillStyle = isMajorPier
      ? 'rgba(255, 251, 244, 0.65)'
      : style === 'artDeco'
        ? 'rgba(248, 242, 232, 0.45)'
        : 'rgba(232, 244, 255, 0.34)'
    gd.fillRect(x - mw * 0.5, 0, mw, H)
  }

  // Horizontal spandrel bands & balcony slabs
  for (let r = 0; r < rows; r++) {
    const y = padY + r * cellH
    const spandrelRatio = style === 'residential' ? 0.34 : style === 'artDeco' ? 0.3 : 0.26
    const sh = cellH * spandrelRatio
    const sy = y + cellH - sh

    if (style === 'residential') {
      gn.fillStyle = 'rgba(210, 204, 215, 0.14)'
      gn.fillRect(0, sy, W, sh * 0.45)
      gn.fillStyle = 'rgba(10, 14, 24, 0.52)'
      gn.fillRect(0, sy + sh * 0.45, W, sh * 0.55)

      gd.fillStyle = 'rgba(242, 244, 248, 0.52)'
      gd.fillRect(0, sy, W, sh * 0.55)
      gd.fillStyle = 'rgba(70, 86, 108, 0.32)'
      gd.fillRect(0, sy + sh * 0.55, W, sh * 0.45)
    } else {
      gn.fillStyle = style === 'artDeco' ? 'rgba(34, 32, 42, 0.42)' : 'rgba(9, 14, 25, 0.58)'
      gn.fillRect(0, sy, W, sh)
      gd.fillStyle = style === 'artDeco' ? 'rgba(140, 132, 120, 0.35)' : 'rgba(54, 78, 108, 0.38)'
      gd.fillRect(0, sy, W, sh)
    }
  }

  // Organic office-suite & apartment lighting (68–76% dark & reflective)
  const mechFloor1 = Math.floor(rows * 0.28)
  const mechFloor2 = Math.floor(rows * 0.64)

  for (let r = 0; r < rows; r++) {
    const isMechanical = r === mechFloor1 || r === mechFloor2 || r === 0
    const floorRoll = rnd()
    // Realistic occupancy: most floors quiet, some with active suites
    const floorActive = !isMechanical && floorRoll < (style === 'residential' ? 0.52 : 0.44)
    const floorTemp = rnd() // floor-level color temperature bias

    // Create 1-3 realistic lit office suite spans per active floor
    const suiteMask = new Uint8Array(cols)
    if (floorActive) {
      const suiteCount = style === 'residential' ? 1 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 2)
      for (let s = 0; s < suiteCount; s++) {
        const start = Math.floor(rnd() * cols)
        const span = style === 'residential' ? 1 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 5)
        for (let k = 0; k < span; k++) {
          suiteMask[(start + k) % cols] = 1
        }
      }
    }

    const vFrac = r / rows
    for (let c = 0; c < cols; c++) {
      const insetX = style === 'artDeco' ? 2.8 : 1.6
      const wx = padX + c * cellW + insetX
      const wy = padY + r * cellH + 1.2
      const ww = Math.max(2, cellW - insetX * 2)
      const wh = Math.max(2, cellH * (style === 'residential' ? 0.62 : 0.68))

      // Subtle twilight sky-reflection on unlit glass
      const refJitter = (rnd() - 0.5) * 14
      if (isMechanical) {
        gn.fillStyle = '#0d121e'
        gn.fillRect(wx, wy, ww, wh)
        // Fine louver lines
        gn.fillStyle = 'rgba(130, 145, 170, 0.14)'
        gn.fillRect(wx, wy + wh * 0.3, ww, 1)
        gn.fillRect(wx, wy + wh * 0.65, ww, 1)

        gd.fillStyle = '#48586c'
        gd.fillRect(wx, wy, ww, wh)
        continue
      }

      // Unlit night glass reflects indigo-violet twilight near top, subtle warm rose/amber lower down
      const rN = Math.round(20 + vFrac * 24 + refJitter * 0.6)
      const gN = Math.round(28 + vFrac * 16 + refJitter * 0.6)
      const bN = Math.round(52 - vFrac * 8 + refJitter)
      gn.fillStyle = `rgb(${Math.max(8, rN)},${Math.max(12, gN)},${Math.max(22, bN)})`
      gn.fillRect(wx, wy, ww, wh)

      // Sunlit reflective daytime glass
      const dayRef = rnd()
      if (style === 'blueSteel') {
        gd.fillStyle = dayRef < 0.25 ? '#c6e4fb' : dayRef < 0.68 ? '#6da2d4' : '#4a79aa'
      } else if (style === 'warmBronze') {
        gd.fillStyle = dayRef < 0.28 ? '#d5c1a8' : dayRef < 0.68 ? '#87786a' : '#685b51'
      } else if (style === 'artDeco') {
        gd.fillStyle = dayRef < 0.35 ? '#7591ac' : dayRef < 0.75 ? '#5b728c' : '#96adc2'
      } else {
        gd.fillStyle = dayRef < 0.3 ? '#bdd7ee' : dayRef < 0.7 ? '#7a9ab8' : '#58728c'
      }
      gd.fillRect(wx, wy, ww, wh)

      const isLit = suiteMask[c] === 1 && rnd() < 0.84
      if (isLit) {
        const tone = floorTemp * 0.65 + rnd() * 0.35
        let topCol = '#fff1d0'
        let botCol = '#e6b872'
        let emCol = '#ffd488'

        if (tone < 0.34) {
          // Warm architectural tungsten (2700K–3000K)
          topCol = '#ffefd0'
          botCol = '#d8a662'
          emCol = '#ffca7a'
        } else if (tone < 0.62) {
          // Soft champagne / halogen
          topCol = '#fff6e4'
          botCol = '#e4c898'
          emCol = '#ffe0a8'
        } else if (tone < 0.84) {
          // Clean modern office white (4000K)
          topCol = '#eef5ff'
          botCol = '#b8cde4'
          emCol = '#cfe4ff'
        } else {
          // Cool twilight fluorescent accent (5500K)
          topCol = '#d8ecff'
          botCol = '#90badc'
          emCol = '#9ed2ff'
        }

        // Interior depth: ceiling light brighter at top, occasional half-drawn blind
        const blindFrac = rnd() < 0.28 ? 0.48 + rnd() * 0.25 : 1.0
        const litH = wh * blindFrac

        const wg = gn.createLinearGradient(wx, wy, wx, wy + litH)
        wg.addColorStop(0, topCol)
        wg.addColorStop(1, botCol)
        gn.fillStyle = wg
        gn.fillRect(wx, wy, ww, litH)

        const bright = 0.38 + rnd() * 0.48
        ge.globalAlpha = bright
        ge.fillStyle = emCol
        ge.fillRect(wx, wy, ww, litH)
        ge.globalAlpha = 1
      }
    }
  }

  // Subtle architectural glass reflection sweep across both night (twilight sheen) and day (sun glint)
  const nightSheen = gn.createLinearGradient(0, 0, W * 0.9, H * 0.75)
  nightSheen.addColorStop(0, 'rgba(135, 165, 225, 0.09)')
  nightSheen.addColorStop(0.4, 'rgba(215, 130, 155, 0.04)')
  nightSheen.addColorStop(0.75, 'rgba(255, 185, 120, 0.07)')
  nightSheen.addColorStop(1, 'rgba(0, 0, 0, 0)')
  gn.fillStyle = nightSheen
  gn.fillRect(0, 0, W, H)

  const daySheen = gd.createLinearGradient(0, 0, W, H * 0.8)
  daySheen.addColorStop(0, 'rgba(255, 252, 242, 0.36)')
  daySheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.05)')
  daySheen.addColorStop(0.58, 'rgba(255, 236, 198, 0.2)')
  daySheen.addColorStop(1, 'rgba(255, 255, 255, 0)')
  gd.fillStyle = daySheen
  gd.fillRect(0, 0, W, H)

  const wrap = (canvas: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 4
    return tex
  }

  return { nightMap: wrap(cNight), dayMap: wrap(cDay), emissiveMap: wrap(cEm) }
}

/**
 * High-res 512x1024 authentic historic warm cream travertine/limestone texture
 * for LA City Hall with fluted Art Deco vertical pilasters and subtle recessed windows.
 */
function makeCityHallShaftTextures(): {
  dayMap: THREE.CanvasTexture
  nightMap: THREE.CanvasTexture
  emissiveMap: THREE.CanvasTexture
} {
  const W = 512
  const H = 1024
  const rnd = mulberry32(1928) // LA City Hall completed 1928

  const cDay = document.createElement('canvas')
  cDay.width = W
  cDay.height = H
  const gd = cDay.getContext('2d')!

  const cNight = document.createElement('canvas')
  cNight.width = W
  cNight.height = H
  const gn = cNight.getContext('2d')!

  const cEm = document.createElement('canvas')
  cEm.width = W
  cEm.height = H
  const ge = cEm.getContext('2d')!
  ge.fillStyle = '#000000'
  ge.fillRect(0, 0, W, H)

  // Warm California travertine / limestone stone gradient
  const baseD = gd.createLinearGradient(0, 0, 0, H)
  baseD.addColorStop(0, '#f7f1e6')
  baseD.addColorStop(0.55, '#e7dfd0')
  baseD.addColorStop(1, '#cfc5b4')
  gd.fillStyle = baseD
  gd.fillRect(0, 0, W, H)

  const baseN = gn.createLinearGradient(0, 0, 0, H)
  baseN.addColorStop(0, '#c8bfb2')
  baseN.addColorStop(0.5, '#aba195')
  baseN.addColorStop(0.85, '#8c8279')
  baseN.addColorStop(1, '#6f6762')
  gn.fillStyle = baseN
  gn.fillRect(0, 0, W, H)

  // Subtle architectural stone-course texture lines
  for (let y = 0; y < H; y += 16) {
    gd.fillStyle = 'rgba(130, 120, 105, 0.08)'
    gd.fillRect(0, y, W, 1)
    gn.fillStyle = 'rgba(30, 26, 28, 0.14)'
    gn.fillRect(0, y, W, 1)
  }

  // 5 iconic Art Deco vertical recessed window bays separated by fluted travertine pilasters
  const bays = 5
  const margin = 44
  const bayW = (W - margin * 2) / bays
  for (let b = 0; b < bays; b++) {
    const bx = margin + b * bayW + 14
    const bw = bayW - 28

    // Fluted pilaster highlight & shadow groove on either side of each bay
    gd.fillStyle = 'rgba(255, 253, 248, 0.65)'
    gd.fillRect(bx - 10, 48, 5, H - 72)
    gd.fillStyle = 'rgba(115, 106, 94, 0.25)'
    gd.fillRect(bx - 5, 48, 3, H - 72)

    gn.fillStyle = 'rgba(245, 232, 210, 0.22)'
    gn.fillRect(bx - 10, 48, 5, H - 72)
    gn.fillStyle = 'rgba(20, 18, 26, 0.35)'
    gn.fillRect(bx - 5, 48, 3, H - 72)

    // Recessed dark bronze/glass window channel
    gd.fillStyle = '#53606e'
    gd.fillRect(bx, 68, bw, H - 108)
    gn.fillStyle = '#1e2230'
    gn.fillRect(bx, 68, bw, H - 108)

    const floors = 18
    const fh = (H - 108) / floors
    for (let f = 0; f < floors; f++) {
      const fy = 68 + f * fh
      // Subtle daytime sky glint in recessed windows
      gd.fillStyle = rnd() < 0.45 ? 'rgba(165, 192, 218, 0.45)' : 'rgba(120, 145, 172, 0.35)'
      gd.fillRect(bx + 4, fy + 5, bw - 8, fh * 0.56)

      // Sparse warm tungsten interior lights at night (~28% lit)
      if (rnd() < 0.28) {
        const wCol = rnd() < 0.6 ? 'rgba(255, 224, 158, 0.72)' : 'rgba(255, 206, 128, 0.58)'
        gn.fillStyle = wCol
        gn.fillRect(bx + 4, fy + 5, bw - 8, fh * 0.56)
        ge.fillStyle = '#ffd588'
        ge.globalAlpha = 0.55 + rnd() * 0.3
        ge.fillRect(bx + 4, fy + 5, bw - 8, fh * 0.56)
        ge.globalAlpha = 1
      }

      // Carved stone spandrel divider
      gd.fillStyle = '#d4cbbd'
      gd.fillRect(bx, fy + fh * 0.68, bw, fh * 0.32)
      gn.fillStyle = '#7e766e'
      gn.fillRect(bx, fy + fh * 0.68, bw, fh * 0.32)
    }
  }

  // Carved Art Deco top frieze & cornice shadow
  gd.fillStyle = '#dcd3c4'
  gd.fillRect(0, 0, W, 48)
  gd.fillStyle = 'rgba(90, 82, 72, 0.28)'
  gd.fillRect(0, 48, W, 8)

  gn.fillStyle = '#9a9186'
  gn.fillRect(0, 0, W, 48)
  gn.fillStyle = 'rgba(20, 18, 24, 0.45)'
  gn.fillRect(0, 48, W, 8)

  // Subtle architectural warm-gold uplight gradient baked softly into emissive map (top crown + base wash)
  const uplight = ge.createLinearGradient(0, 0, 0, H)
  uplight.addColorStop(0, 'rgba(255, 226, 175, 0.24)')
  uplight.addColorStop(0.18, 'rgba(210, 185, 235, 0.10)')
  uplight.addColorStop(0.65, 'rgba(180, 155, 210, 0.04)')
  uplight.addColorStop(1, 'rgba(255, 214, 150, 0.16)')
  ge.fillStyle = uplight
  ge.fillRect(0, 0, W, H)

  const makeTex = (canvas: HTMLCanvasElement) => {
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }

  return { dayMap: makeTex(cDay), nightMap: makeTex(cNight), emissiveMap: makeTex(cEm) }
}

/**
 * High-res 512x512 painterly alpha-cutout serrated California Fan Palm (Washingtonia robusta)
 * frond texture with graceful drooping pleated leaflets and warm twilight rim-light edges.
 */
function makePalmFrondTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, W, H)

  const baseX = W * 0.5
  const baseY = H * 0.96
  const hubX = W * 0.5
  const hubY = H * 0.58

  // Slender petiole stem
  const stemGrad = ctx.createLinearGradient(baseX, baseY, hubX, hubY)
  stemGrad.addColorStop(0, '#2a2a24')
  stemGrad.addColorStop(1, '#3a4a2e')
  ctx.strokeStyle = stemGrad
  ctx.lineWidth = 11
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(baseX, baseY)
  ctx.lineTo(hubX, hubY + 12)
  ctx.stroke()

  // Radiating serrated fan leaflets
  const leafletCount = 37
  const rnd = mulberry32(4102)
  for (let i = 0; i < leafletCount; i++) {
    const t = i / (leafletCount - 1)
    const ang = -Math.PI * 0.94 + t * Math.PI * 0.88
    const centerBoost = 1 - Math.abs(t - 0.5) * 0.42
    const len = (145 + centerBoost * 88) * (0.9 + rnd() * 0.16)
    const droop = 16 + Math.abs(Math.cos(ang)) * 34

    const tipX = hubX + Math.cos(ang) * len
    const tipY = hubY + Math.sin(ang) * len + droop
    const ctrlX = hubX + Math.cos(ang) * len * 0.58
    const ctrlY = hubY + Math.sin(ang) * len * 0.52 - 14

    // Tapered blade polygon for crisp serrated fan-palm silhouette
    const perpX = -Math.sin(ang)
    const perpY = Math.cos(ang)
    const halfW = 5.4 - Math.abs(t - 0.5) * 1.8

    const grad = ctx.createLinearGradient(hubX, hubY, tipX, tipY)
    grad.addColorStop(0, '#18241b')
    grad.addColorStop(0.55, '#2b4228')
    grad.addColorStop(0.88, '#4e6b38')
    grad.addColorStop(1, '#7c844a') // catches warm golden-coral twilight rim light

    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(hubX + perpX * halfW, hubY + perpY * halfW)
    ctx.quadraticCurveTo(ctrlX + perpX * halfW * 0.72, ctrlY + perpY * halfW * 0.72, tipX, tipY)
    ctx.quadraticCurveTo(ctrlX - perpX * halfW * 0.72, ctrlY - perpY * halfW * 0.72, hubX - perpX * halfW, hubY - perpY * halfW)
    ctx.closePath()
    ctx.fill()
  }

  // Central palmate fan web where leaflets fuse
  const hubGrad = ctx.createRadialGradient(hubX, hubY, 4, hubX, hubY, 54)
  hubGrad.addColorStop(0, '#1a271c')
  hubGrad.addColorStop(0.75, '#263a24')
  hubGrad.addColorStop(1, 'rgba(38, 58, 36, 0)')
  ctx.fillStyle = hubGrad
  ctx.beginPath()
  ctx.arc(hubX, hubY, 54, 0, Math.PI * 2)
  ctx.fill()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function makeFreewayRoadTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  ctx.fillStyle = '#1b1f2a'
  ctx.fillRect(0, 0, W, H)

  const rnd = mulberry32(110)
  for (let i = 0; i < 650; i++) {
    const v = 22 + Math.floor(rnd() * 16)
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 7})`
    ctx.fillRect(rnd() * W, rnd() * H, 2, 2)
  }

  // Subtle weathered highway lane markings
  ctx.fillStyle = 'rgba(220, 212, 195, 0.32)'
  ctx.fillRect(14, 0, 3, H)
  ctx.fillRect(W - 17, 0, 3, H)

  ctx.fillStyle = 'rgba(230, 178, 72, 0.48)'
  ctx.fillRect(W * 0.5 - 4, 0, 2, H)
  ctx.fillRect(W * 0.5 + 2, 0, 2, H)

  ctx.fillStyle = 'rgba(215, 224, 240, 0.22)'
  for (let y = 12; y < H; y += 36) {
    ctx.fillRect(W * 0.27, y, 2, 16)
    ctx.fillRect(W * 0.73, y, 2, 16)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 18)
  tex.anisotropy = 4
  return tex
}

interface PhaseTheme {
  top: number
  upper: number
  mid: number
  horizon: number
  horizonGlow: number
  fog: number
  fogDensity: number
  stars: number
  cloudAlpha: number
  cloudTint: number
  cloudHighlight: number
  keyColor: number
  keyInt: number
  fillColor: number
  fillInt: number
  rimColor: number
  rimInt: number
  hemiSky: number
  hemiGround: number
  hemiInt: number
  windowEmissive: number
  isDayMode: boolean
  crownGlow: number
  spotlightAlpha: number
  mountainFar: number
  mountainNear: number
  mountainRim: number
  snowCapAlpha: number
  hazeColor: number
  hazeWarm: number
  hazeAlpha: number
  basinBase: number
  basinMist: number
  basinLights: number
  celestialOp: number
  sunMode: number
  fireworksActive: boolean
  freewayGlow: number
  palmTint: number
  palmEmissive: number
  palmEmissiveInt: number
  distantTowerColor: number
}

const THEMES: Record<SkyPhase, PhaseTheme> = {
  night: {
    top: 0x06081a,
    upper: 0x121536,
    mid: 0x34214c,
    horizon: 0x7a3d58,
    horizonGlow: 0xe68452,
    fog: 0x1a1732,
    fogDensity: 0.0046,
    stars: 0.92,
    cloudAlpha: 0.3,
    cloudTint: 0x201d42,
    cloudHighlight: 0xa6657c,
    keyColor: 0x8eb2f2,
    keyInt: 0.85,
    fillColor: 0xf09a68,
    fillInt: 0.72,
    rimColor: 0xffc07c,
    rimInt: 1.15,
    hemiSky: 0x4b5c9e,
    hemiGround: 0x281c36,
    hemiInt: 0.78,
    windowEmissive: 1.05,
    isDayMode: false,
    crownGlow: 0.95,
    spotlightAlpha: 0.22,
    mountainFar: 0x1a1c3d,
    mountainNear: 0x241e44,
    mountainRim: 0x9c5a72,
    snowCapAlpha: 0.08,
    hazeColor: 0x3b2650,
    hazeWarm: 0xc97458,
    hazeAlpha: 0.44,
    basinBase: 0x0b0d1b,
    basinMist: 0x3a2448,
    basinLights: 1.0,
    celestialOp: 0.88,
    sunMode: 0,
    fireworksActive: true,
    freewayGlow: 1.0,
    palmTint: 0x26302a,
    palmEmissive: 0x5c2c24,
    palmEmissiveInt: 0.14,
    distantTowerColor: 0x1e203c,
  },
  dusk: {
    top: 0x12163c,
    upper: 0x36245c,
    mid: 0x863b6b,
    horizon: 0xe57c52,
    horizonGlow: 0xffc876,
    fog: 0x492b4e,
    fogDensity: 0.004,
    stars: 0.45,
    cloudAlpha: 0.56,
    cloudTint: 0x5b3062,
    cloudHighlight: 0xffb874,
    keyColor: 0xffa66b,
    keyInt: 1.45,
    fillColor: 0x8c78cc,
    fillInt: 0.78,
    rimColor: 0xffcc84,
    rimInt: 1.5,
    hemiSky: 0xc47392,
    hemiGround: 0x38223e,
    hemiInt: 0.98,
    windowEmissive: 0.92,
    isDayMode: false,
    crownGlow: 0.88,
    spotlightAlpha: 0.16,
    mountainFar: 0x3a2a5c,
    mountainNear: 0x4c3064,
    mountainRim: 0xffa26b,
    snowCapAlpha: 0.22,
    hazeColor: 0x6f3e64,
    hazeWarm: 0xf29c62,
    hazeAlpha: 0.52,
    basinBase: 0x1c152b,
    basinMist: 0x7c455c,
    basinLights: 0.82,
    celestialOp: 0.85,
    sunMode: 0.55,
    fireworksActive: true,
    freewayGlow: 0.92,
    palmTint: 0x2a3228,
    palmEmissive: 0x8a422c,
    palmEmissiveInt: 0.22,
    distantTowerColor: 0x34284c,
  },
  dawn: {
    top: 0x223b70,
    upper: 0x525086,
    mid: 0xa46686,
    horizon: 0xf4ae78,
    horizonGlow: 0xffe4ad,
    fog: 0x7e6480,
    fogDensity: 0.0034,
    stars: 0.2,
    cloudAlpha: 0.58,
    cloudTint: 0x936d8a,
    cloudHighlight: 0xffdca8,
    keyColor: 0xffcb98,
    keyInt: 1.6,
    fillColor: 0x8bb4e6,
    fillInt: 0.85,
    rimColor: 0xffe2aa,
    rimInt: 1.25,
    hemiSky: 0xe6adb2,
    hemiGround: 0x554460,
    hemiInt: 1.1,
    windowEmissive: 0.42,
    isDayMode: false,
    crownGlow: 0.42,
    spotlightAlpha: 0.04,
    mountainFar: 0x5f5888,
    mountainNear: 0x6f628e,
    mountainRim: 0xffcfa0,
    snowCapAlpha: 0.5,
    hazeColor: 0xa87e96,
    hazeWarm: 0xffcc98,
    hazeAlpha: 0.46,
    basinBase: 0x3b3550,
    basinMist: 0xb48a96,
    basinLights: 0.34,
    celestialOp: 0.78,
    sunMode: 0.8,
    fireworksActive: false,
    freewayGlow: 0.42,
    palmTint: 0x45583a,
    palmEmissive: 0x704c34,
    palmEmissiveInt: 0.12,
    distantTowerColor: 0x5a5476,
  },
  day: {
    top: 0x2060b0,
    upper: 0x498fd4,
    mid: 0x8cc2ec,
    horizon: 0xf8e5c8,
    horizonGlow: 0xfff5de,
    fog: 0xb6d0e6,
    fogDensity: 0.0025,
    stars: 0.0,
    cloudAlpha: 0.65,
    cloudTint: 0xe8f0fa,
    cloudHighlight: 0xfff8e6,
    keyColor: 0xfff2d8,
    keyInt: 2.15,
    fillColor: 0x84b8ee,
    fillInt: 0.98,
    rimColor: 0xffe2a8,
    rimInt: 1.1,
    hemiSky: 0xa6d2fc,
    hemiGround: 0x7e7a86,
    hemiInt: 1.35,
    windowEmissive: 0.0,
    isDayMode: true,
    crownGlow: 0.16,
    spotlightAlpha: 0.0,
    mountainFar: 0x7692be,
    mountainNear: 0x607ca8,
    mountainRim: 0xfff4dc,
    snowCapAlpha: 0.92,
    hazeColor: 0xcce0f0,
    hazeWarm: 0xfcead0,
    hazeAlpha: 0.36,
    basinBase: 0x788492,
    basinMist: 0xd8e2ea,
    basinLights: 0.0,
    celestialOp: 0.82,
    sunMode: 1.0,
    fireworksActive: false,
    freewayGlow: 0.15,
    palmTint: 0x5a7a42,
    palmEmissive: 0x2a381e,
    palmEmissiveInt: 0.05,
    distantTowerColor: 0x869eb8,
  },
}

// Cinematic weeping-willow gold, champagne-silver, rose-gold, & soft sunset palettes
const FIREWORK_PALETTES: Array<[number, number]> = [
  [0xffe8a6, 0xd89c42], // Champagne Gold Willow
  [0xfff5e4, 0xd8c6b2], // Pale Silver-Champagne
  [0xffc6b8, 0xe8889a], // Rose-Gold Blush
  [0xffd699, 0xf29464], // Sunset Coral-Gold
  [0xd6ecff, 0x94c4f4], // Soft Twilight Ice-Blue
]

export default function DowntownLA3D({
  phase,
  paused,
  isNewYearsDay = false,
  onSceneComplete,
}: LASceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const isNewYearsDayRef = useRef(isNewYearsDay)
  const phaseRef = useRef<SkyPhase>(phase)
  const onSceneCompleteRef = useRef(onSceneComplete)
  const applyThemeRef = useRef<((p: SkyPhase, nyd: boolean) => void) | null>(null)
  const resumeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onSceneCompleteRef.current = onSceneComplete
  }, [onSceneComplete])

  useEffect(() => {
    pausedRef.current = paused
    if (!paused) resumeRef.current?.()
  }, [paused])

  useEffect(() => {
    phaseRef.current = phase
    isNewYearsDayRef.current = isNewYearsDay
    applyThemeRef.current?.(phase, isNewYearsDay)
  }, [phase, isNewYearsDay])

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
    const fog = new THREE.FogExp2(0x1a1732, 0.0046)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.5, 950)
    camera.position.set(-4.5, 16.5, 90)
    camera.lookAt(0, 18.2, -12)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    // Shared luminous sprite textures
    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 250, 232, 1)'],
        [0.24, 'rgba(255, 212, 128, 0.72)'],
        [0.58, 'rgba(255, 152, 72, 0.18)'],
        [1, 'rgba(255, 120, 50, 0)'],
      ]),
    )
    const rubyGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 224, 228, 1)'],
        [0.26, 'rgba(255, 62, 82, 0.78)'],
        [0.6, 'rgba(200, 22, 52, 0.2)'],
        [1, 'rgba(160, 10, 34, 0)'],
      ]),
    )
    const coolGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 255, 255, 1)'],
        [0.25, 'rgba(218, 238, 255, 0.68)'],
        [0.58, 'rgba(150, 200, 250, 0.18)'],
        [1, 'rgba(110, 175, 245, 0)'],
      ]),
    )
    const sparkTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 255, 255, 1)'],
          [0.28, 'rgba(255, 250, 234, 0.85)'],
          [0.65, 'rgba(255, 224, 170, 0.2)'],
          [1, 'rgba(255, 200, 120, 0)'],
        ],
        64,
      ),
    )
    const headRibbonTex = trackTex(
      makeStreakTexture('rgba(255, 248, 218, 0.94)', 'rgba(255, 198, 96, 0.52)', 'rgba(255, 140, 42, 0)'),
    )
    const tailRibbonTex = trackTex(
      makeStreakTexture('rgba(255, 205, 212, 0.94)', 'rgba(235, 42, 68, 0.56)', 'rgba(175, 12, 38, 0)'),
    )
    const softMoonTex = trackTex(makeSoftMoonTexture())

    // =========================================================================
    // 1. 35MM LA MAGIC-HOUR SKY DOME + PAINTERLY BACKLIT CLOUDS
    // =========================================================================
    const skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(0x06081a) },
      uUpperColor: { value: new THREE.Color(0x121536) },
      uMidColor: { value: new THREE.Color(0x34214c) },
      uHorizonColor: { value: new THREE.Color(0x7a3d58) },
      uHorizonGlow: { value: new THREE.Color(0xe68452) },
      uCloudAlpha: { value: 0.3 },
      uCloudTint: { value: new THREE.Color(0x201d42) },
      uCloudHighlight: { value: new THREE.Color(0xa6657c) },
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
        uniform vec3 uUpperColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uHorizonGlow;
        uniform float uCloudAlpha;
        uniform vec3 uCloudTint;
        uniform vec3 uCloudHighlight;
        varying vec3 vDir;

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
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = rot * p * 2.04 + vec2(11.3, 6.7);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          // Rich 4-band LA magic-hour sky gradient
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.18, h));
          col = mix(col, uUpperColor, smoothstep(0.16, 0.44, h));
          col = mix(col, uTopColor, smoothstep(0.40, 0.86, h));

          // Directional warm LA sunset afterglow behind the western horizon
          vec3 sunDir = normalize(vec3(-0.24, 0.06, -0.96));
          float sunAlign = max(0.0, dot(normalize(vDir), sunDir));
          float horizBand = exp(-pow(h * 6.8, 2.0)) * smoothstep(-0.3, 0.7, -vDir.z);
          float sunSpread = pow(sunAlign, 4.0) * exp(-h * 4.5);
          col = mix(col, uHorizonGlow, clamp(horizBand * 0.45 + sunSpread * 0.55, 0.0, 0.85));

          // Layered painterly backlit California clouds
          if (uCloudAlpha > 0.01 && h > 0.04 && h < 0.76) {
            vec2 uv = vec2(vDir.x / (h + 0.28), vDir.z / (h + 0.28)) * 0.95;
            uv.x += uTime * 0.012;
            float n1 = fbm(uv * 1.25);
            float n2 = fbm(uv * 2.35 - vec2(uTime * 0.006, 2.4));
            float wisp = smoothstep(0.46, 0.80, n1 * 0.68 + n2 * 0.36);
            float fade = smoothstep(0.04, 0.18, h) * (1.0 - smoothstep(0.48, 0.76, h));
            // Backlit golden-coral rim along lower/sun-facing cloud edges
            float rim = smoothstep(0.38, 0.76, n2) * (0.55 + 0.45 * pow(sunAlign, 2.0));
            vec3 cCol = mix(uCloudTint, uCloudHighlight, rim * 0.92);
            col = mix(col, cCol, wisp * fade * uCloudAlpha);
          }

          // Subtle filmic dither to prevent gradient banding
          col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(460, 32, 22), skyMat))

    // Delicate twilight stars
    const STAR_COUNT = isAndroid ? 360 : 680
    const starGeo = new THREE.BufferGeometry()
    const starPos = new Float32Array(STAR_COUNT * 3)
    const starCol = new Float32Array(STAR_COUNT * 3)
    const starRnd = mulberry32(2026)
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.18 + starRnd() * 0.82)
      const r = 395
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const tint = starRnd()
      const lum = 0.5 + starRnd() * 0.5
      const c =
        tint < 0.25
          ? new THREE.Color(0xffe9b8)
          : tint < 0.55
            ? new THREE.Color(0xcce2ff)
            : new THREE.Color(0xffffff)
      starCol[i * 3] = c.r * lum
      starCol[i * 3 + 1] = c.g * lum
      starCol[i * 3 + 2] = c.b * lum
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 1.7,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Soft textured Moon (Night) / Warm California Sun (Day/Dusk/Dawn)
    const celestialHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const celestialHalo = new THREE.Sprite(celestialHaloMat)
    celestialHalo.position.set(-88, 84, -245)
    celestialHalo.scale.set(92, 92, 1)
    scene.add(celestialHalo)

    const celestialSpriteMat = new THREE.SpriteMaterial({
      map: softMoonTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      fog: false,
    })
    const celestialSprite = new THREE.Sprite(celestialSpriteMat)
    celestialSprite.position.set(-88, 84, -238)
    celestialSprite.scale.set(14.0, 14.0, 1)
    scene.add(celestialSprite)

    // =========================================================================
    // 2. 35MM WARM-VS-COOL CINEMA LIGHTING
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(0x4b5c9e, 0x281c36, 0.78)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0x8eb2f2, 0.85)
    keyLight.position.set(-68, 92, 52)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xf09a68, 0.72)
    fillLight.position.set(72, 38, 46)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xffc07c, 1.15)
    rimLight.position.set(-18, 48, -95)
    scene.add(rimLight)

    // =========================================================================
    // 3. SCULPTED SAN GABRIEL MOUNTAINS (Smooth Atmospheric Ridges + Snow Crests)
    // =========================================================================
    interface MountainRangeHandle {
      uniforms: {
        uBaseColor: { value: THREE.Color }
        uHazeColor: { value: THREE.Color }
        uRimColor: { value: THREE.Color }
        uSnowAlpha: { value: number }
      }
    }

    function buildMountainRange(
      zPos: number,
      width: number,
      baseY: number,
      peakScale: number,
      seed: number,
      hazeStrength: number,
      allowSnow: boolean,
    ): MountainRangeHandle {
      const segX = isAndroid ? 76 : 112
      const segZ = 16
      const geo = new THREE.PlaneGeometry(width, 54, segX, segZ)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position
      const rnd = mulberry32(seed)
      const ph1 = rnd() * 6.28
      const ph2 = rnd() * 6.28
      const ph3 = rnd() * 6.28

      let maxH = 1
      const heights = new Float32Array(pos.count)
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i)
        const vz = pos.getZ(i)
        const nx = vx / (width * 0.5)
        const nz = (vz + 27) / 54
        const ridgeEnv = Math.pow(Math.sin(nz * Math.PI), 0.85)
        const edgeFade = 1 - Math.pow(Math.abs(nx), 2.4) * 0.38

        // Majestic San Gabriel peaks (Mt. Wilson / Mt. Baldy silhouette cadence)
        const broad =
          0.38 +
          Math.sin(nx * 2.5 + ph1) * 0.24 +
          Math.cos(nx * 5.2 + ph2) * 0.2 +
          Math.sin(nx * 8.8 + ph3) * 0.1
        const detail =
          Math.abs(Math.sin(nx * 13.5 + vz * 0.05 + ph2)) * 0.11 +
          Math.cos(nx * 24.0 - vz * 0.09) * 0.038 +
          Math.sin(nx * 38.0 + vz * 0.06) * 0.016
        const h = Math.max(0, (broad + detail) * peakScale * ridgeEnv * edgeFade)
        heights[i] = h
        if (h > maxH) maxH = h
        pos.setY(i, baseY + h)
      }
      const normHeight = new Float32Array(pos.count)
      for (let i = 0; i < pos.count; i++) normHeight[i] = heights[i] / maxH
      geo.setAttribute('aHeight', new THREE.BufferAttribute(normHeight, 1))
      geo.computeVertexNormals()

      const uniforms = {
        uBaseColor: { value: new THREE.Color(0x1a1c3d) },
        uHazeColor: { value: new THREE.Color(0x3b2650) },
        uRimColor: { value: new THREE.Color(0x9c5a72) },
        uSnowAlpha: { value: allowSnow ? 0.08 : 0.0 },
        uHazeStrength: { value: hazeStrength },
      }

      const mat = new THREE.ShaderMaterial({
        uniforms,
        fog: false,
        vertexShader: `
          attribute float aHeight;
          varying float vHeight;
          varying vec3 vNormal;
          varying vec3 vWorldPos;
          void main() {
            vHeight = aHeight;
            vNormal = normalize(normalMatrix * normal);
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uBaseColor;
          uniform vec3 uHazeColor;
          uniform vec3 uRimColor;
          uniform float uSnowAlpha;
          uniform float uHazeStrength;
          varying float vHeight;
          varying vec3 vNormal;
          varying vec3 vWorldPos;

          void main() {
            // Soft directional slope shading
            vec3 lightDir = normalize(vec3(-0.35, 0.65, -0.68));
            float ndl = dot(normalize(vNormal), lightDir) * 0.5 + 0.5;
            vec3 col = uBaseColor * (0.76 + ndl * 0.42);

            // Subtle snow-dusted high crests (crisp in day, faint silver-violet at night)
            if (uSnowAlpha > 0.01) {
              float snowNoise = sin(vWorldPos.x * 0.16) * 0.05 + cos(vWorldPos.x * 0.34) * 0.03;
              float snowMask = smoothstep(0.64 + snowNoise, 0.84 + snowNoise, vHeight) * smoothstep(0.38, 0.8, vNormal.y);
              col = mix(col, vec3(0.95, 0.96, 1.0), snowMask * uSnowAlpha);
            }

            // Warm magic-hour backlit rim along highest ridge crests
            float crestRim = smoothstep(0.45, 0.96, vHeight) * smoothstep(0.15, 0.85, ndl);
            col = mix(col, uRimColor, crestRim * 0.28);

            // Smooth atmospheric valley haze rising from foothills
            float valleyHaze = pow(1.0 - clamp(vHeight, 0.0, 1.0), 1.65) * uHazeStrength;
            col = mix(col, uHazeColor, clamp(valleyHaze, 0.0, 0.92));

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })

      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.z = zPos
      scene.add(mesh)
      return { uniforms }
    }

    const sanGabrielFar = buildMountainRange(-138, 390, -14, 38, 801, 0.78, true)
    const sanGabrielNear = buildMountainRange(-102, 340, -14, 21, 809, 0.86, false)

    // =========================================================================
    // 3B. LAYERED TRANSLUCENT ATMOSPHERIC HAZE PLANES (Pixar Aerial Perspective)
    // =========================================================================
    interface HazePlaneHandle {
      uniforms: {
        uColor: { value: THREE.Color }
        uWarmColor: { value: THREE.Color }
        uAlpha: { value: number }
      }
      alphaScale: number
    }
    const hazePlanes: HazePlaneHandle[] = []

    function addAtmosphericHazePlane(zPos: number, yPos: number, width: number, height: number, alphaScale: number) {
      const uniforms = {
        uColor: { value: new THREE.Color(0x3b2650) },
        uWarmColor: { value: new THREE.Color(0xc97458) },
        uAlpha: { value: 0.44 * alphaScale },
      }
      const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform vec3 uWarmColor;
          uniform float uAlpha;
          varying vec2 vUv;
          void main() {
            float xFade = sin(vUv.x * 3.14159265);
            float yFade = pow(1.0 - vUv.y, 1.85) * smoothstep(0.0, 0.22, vUv.y);
            float centerWarm = exp(-pow((vUv.x - 0.46) * 2.4, 2.0));
            vec3 col = mix(uColor, uWarmColor, centerWarm * 0.48 * (1.0 - vUv.y * 0.45));
            gl_FragColor = vec4(col, xFade * yFade * uAlpha);
          }
        `,
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat)
      mesh.position.set(0, yPos, zPos)
      scene.add(mesh)
      hazePlanes.push({ uniforms, alphaScale })
    }

    // 3 layered atmospheric haze curtains: foothills, distant skyline, and DTLA base mist
    addAtmosphericHazePlane(-84, 8, 340, 62, 1.0)
    addAtmosphericHazePlane(-46, 5, 260, 48, 0.72)
    addAtmosphericHazePlane(-24, 1, 210, 34, 0.46)

    // =========================================================================
    // 3C. ORGANIC TWINKLING LA BASIN CITY-LIGHTS CARPET (NO Stark Yellow Grid!)
    // =========================================================================
    const basinUniforms = {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(0x0b0d1b) },
      uMistColor: { value: new THREE.Color(0x3a2448) },
      uLightStrength: { value: 1.0 },
    }
    const basinMat = new THREE.ShaderMaterial({
      uniforms: basinUniforms,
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
        uniform float uTime;
        uniform vec3 uBaseColor;
        uniform vec3 uMistColor;
        uniform float uLightStrength;
        varying vec3 vWorldPos;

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
          vec2 p = vWorldPos.xz;
          float distZ = clamp((-p.y - 6.0) / 118.0, 0.0, 1.0);
          float edgeX = smoothstep(48.0, 155.0, abs(p.x));
          float mistAmt = clamp(pow(distZ, 0.9) * 0.92 + edgeX * 0.42, 0.0, 1.0);
          vec3 col = mix(uBaseColor, uMistColor, mistAmt);

          // Soft urban neighborhood variation in daylight
          float hood = (vnoise(p * 0.09) - 0.5) * 0.06;
          col += hood * (1.0 - mistAmt);

          if (uLightStrength > 0.02) {
            // Organic urban density clusters (prevents rigid artificial grid look)
            float density = smoothstep(0.24, 0.78, vnoise(p * 0.055 + vec2(3.1, 7.4)));
            float fadeNear = smoothstep(38.0, -2.0, p.y);
            float fadeFar = 1.0 - smoothstep(-18.0, -118.0, p.y);
            float basinMask = fadeNear * fadeFar * uLightStrength;

            // Fine high-frequency twinkling pinpoint city lights (Layer 1: primary)
            vec2 cell1 = floor(p * 0.95);
            vec2 f1 = fract(p * 0.95) - 0.5;
            float r1 = hash(cell1);
            vec2 jitter1 = vec2(hash(cell1 + 19.1), hash(cell1 + 47.3)) - 0.5;
            float d1 = length(f1 - jitter1 * 0.42);
            float sparkle1 = 0.0;
            if (r1 > 0.56) {
              float tw = 0.68 + 0.32 * sin(uTime * (1.8 + r1 * 3.8) + r1 * 62.8);
              sparkle1 = smoothstep(0.18, 0.02, d1) * tw * (0.45 + 0.55 * density);
            }

            // Finer distant stardust city shimmer (Layer 2: dense micro-lights)
            vec2 cell2 = floor(p * 2.1 + vec2(11.7, 5.3));
            vec2 f2 = fract(p * 2.1 + vec2(11.7, 5.3)) - 0.5;
            float r2 = hash(cell2);
            float sparkle2 = 0.0;
            if (r2 > 0.72) {
              float tw2 = 0.6 + 0.4 * sin(uTime * (2.6 + r2 * 4.2) + r2 * 41.0);
              sparkle2 = smoothstep(0.22, 0.03, length(f2)) * tw2 * 0.65;
            }

            // Faint, broken-up distant boulevard warmth (softly masked by density, never stark lines)
            vec2 bUv = abs(fract(p * 0.065) - 0.5);
            float blvd = max(smoothstep(0.025, 0.0, bUv.x), smoothstep(0.025, 0.0, bUv.y));
            float blvdBreak = smoothstep(0.35, 0.75, vnoise(p * 0.22));
            col += vec3(0.95, 0.62, 0.36) * blvd * blvdBreak * 0.08 * basinMask * (1.0 - distZ * 0.6);

            // Realistic LA sodium-amber, warm tungsten, ruby brake-light, & cool LED tints
            vec3 lightCol1 = r1 > 0.93
              ? vec3(1.0, 0.36, 0.42)
              : r1 > 0.84
                ? vec3(0.76, 0.88, 1.0)
                : r1 > 0.68
                  ? vec3(1.0, 0.86, 0.64)
                  : vec3(1.0, 0.70, 0.38);

            vec3 lightCol2 = r2 > 0.88
              ? vec3(0.84, 0.92, 1.0)
              : vec3(1.0, 0.76, 0.48);

            // Soft ambient urban ground glow under dense pockets
            col += vec3(0.65, 0.36, 0.28) * density * 0.09 * basinMask;
            col += lightCol1 * sparkle1 * 0.92 * basinMask;
            col += lightCol2 * sparkle2 * 0.55 * basinMask;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 270), basinMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -14, -22)
    scene.add(ground)

    // =========================================================================
    // 4. ARCHITECTURAL-GRADE DOWNTOWN LA SKYLINE
    // =========================================================================
    interface ManagedTowerMat {
      mat: THREE.MeshStandardMaterial
      nightMap: THREE.CanvasTexture
      dayMap: THREE.CanvasTexture
      nightTint: number
      dayTint: number
    }
    const managedTowerMats: ManagedTowerMat[] = []

    const texBlueSteel = makeArchitecturalFacadeTextures('blueSteel', 101)
    const texWarmBronze = makeArchitecturalFacadeTextures('warmBronze', 202)
    const texArtDeco = makeArchitecturalFacadeTextures('artDeco', 303)
    const texResidential = makeArchitecturalFacadeTextures('residential', 404)
    for (const set of [texBlueSteel, texWarmBronze, texArtDeco, texResidential]) {
      trackTex(set.nightMap)
      trackTex(set.dayMap)
      trackTex(set.emissiveMap)
    }

    function makeSharedFacadeMaterial(
      set: FacadeTextureSet,
      nightTint: number,
      dayTint: number,
      roughness: number,
      metalness: number,
      repX = 1,
      repY = 1,
    ): THREE.MeshStandardMaterial {
      const nm = set.nightMap.clone()
      nm.needsUpdate = true
      nm.repeat.set(repX, repY)
      trackTex(nm)

      const dm = set.dayMap.clone()
      dm.needsUpdate = true
      dm.repeat.set(repX, repY)
      trackTex(dm)

      const em = set.emissiveMap.clone()
      em.needsUpdate = true
      em.repeat.set(repX, repY)
      trackTex(em)

      const mat = new THREE.MeshStandardMaterial({
        color: nightTint,
        map: nm,
        emissive: 0xffe4be,
        emissiveMap: em,
        emissiveIntensity: 1.05,
        roughness,
        metalness,
      })
      managedTowerMats.push({ mat, nightMap: nm, dayMap: dm, nightTint, dayTint })
      return mat
    }

    const skylineGroup = new THREE.Group()
    skylineGroup.position.y = -14
    scene.add(skylineGroup)

    // -------------------------------------------------------------------------
    // LANDMARK 1: U.S. BANK TOWER (Right Wing — Stepped Art Deco Cylinder + Illuminated Vertical-Fin Crown)
    // -------------------------------------------------------------------------
    const usBankGroup = new THREE.Group()
    usBankGroup.position.set(24.5, 0, -15.5)
    skylineGroup.add(usBankGroup)

    const usBankMat = makeSharedFacadeMaterial(texArtDeco, 0xc8c4cc, 0xf2eee6, 0.32, 0.42, 2.5, 2.0)
    const usBankTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd8d2cb,
      roughness: 0.42,
      metalness: 0.36,
    })

    // Authentic multi-stepped cylindrical/octagonal setbacks
    const usTiers: Array<[number, number, number]> = [
      [5.35, 19.5, 9.75],
      [4.5, 12.8, 25.9],
      [3.65, 9.4, 37.0],
      [2.85, 6.4, 44.9],
    ]
    for (const [rad, h, cy] of usTiers) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.02, h, 24), usBankMat)
      body.position.y = cy
      usBankGroup.add(body)

      const ledge = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.045, rad * 1.045, 0.36, 24), usBankTrimMat)
      ledge.position.y = cy + h * 0.5
      usBankGroup.add(ledge)
    }

    // Iconic delicately illuminated white-gold vertical-fin crown
    const crownBaseY = 48.2
    const usCrownCoreMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xffe6b2,
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.12,
      transparent: true,
      opacity: 0.92,
    })
    const crownCore = new THREE.Mesh(new THREE.CylinderGeometry(2.42, 2.66, 3.1, 24, 1, true), usCrownCoreMat)
    crownCore.position.y = crownBaseY + 1.55
    usBankGroup.add(crownCore)

    const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(2.46, 2.46, 0.34, 24), usBankTrimMat)
    crownCap.position.y = crownBaseY + 3.15
    usBankGroup.add(crownCap)

    // 24 crisp vertical architectural fins around the crown in 1 InstancedMesh
    const CROWN_FINS = 24
    const finGeo = new THREE.BoxGeometry(0.14, 3.45, 0.32)
    const finMat = new THREE.MeshStandardMaterial({
      color: 0xfff8eb,
      emissive: 0xffdf9e,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.45,
    })
    const crownFinsInst = new THREE.InstancedMesh(finGeo, finMat, CROWN_FINS)
    const tmpM = new THREE.Object3D()
    for (let i = 0; i < CROWN_FINS; i++) {
      const ang = (i / CROWN_FINS) * Math.PI * 2
      tmpM.position.set(Math.cos(ang) * 2.62, crownBaseY + 1.6, Math.sin(ang) * 2.62)
      tmpM.rotation.set(0, -ang, 0)
      tmpM.scale.set(1, 1, 1)
      tmpM.updateMatrix()
      crownFinsInst.setMatrixAt(i, tmpM.matrix)
    }
    crownFinsInst.instanceMatrix.needsUpdate = true
    usBankGroup.add(crownFinsInst)

    const usCrownGlowMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xfff1cc,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const usCrownGlow = new THREE.Sprite(usCrownGlowMat)
    usCrownGlow.position.set(0, crownBaseY + 1.9, 0)
    usCrownGlow.scale.set(14.5, 9.5, 1)
    usBankGroup.add(usCrownGlow)

    // -------------------------------------------------------------------------
    // LANDMARK 2: WILSHIRE GRAND CENTER (Left Wing — Curved Glass Sail + Cyan-to-Gold Crest + Spire)
    // -------------------------------------------------------------------------
    const wilshireGroup = new THREE.Group()
    wilshireGroup.position.set(-24.5, 0, -14.5)
    skylineGroup.add(wilshireGroup)

    const wilshireMat = makeSharedFacadeMaterial(texBlueSteel, 0x9abde0, 0xd8eefc, 0.18, 0.72, 1.4, 1.8)
    const sailGeo = new THREE.BoxGeometry(8.0, 46, 5.0, 10, 22, 6)
    const sAttr = sailGeo.attributes.position
    for (let i = 0; i < sAttr.count; i++) {
      const x = sAttr.getX(i)
      const y = sAttr.getY(i)
      const z = sAttr.getZ(i)
      const ny = (y + 23) / 46
      const taperX = 1 - Math.pow(ny, 2.2) * 0.24
      const taperZ = 1 - Math.pow(ny, 1.8) * 0.38
      const sailCurveX = Math.sin(ny * Math.PI * 0.85) * 0.78
      const roofArch = ny > 0.76 ? ((x / 4.0) * 1.7 + Math.cos((x / 4.0) * 1.2) * 1.45) * ((ny - 0.76) / 0.24) : 0
      sAttr.setXYZ(i, x * taperX + sailCurveX, y + 23 + roofArch, z * taperZ)
    }
    sailGeo.computeVertexNormals()
    wilshireGroup.add(new THREE.Mesh(sailGeo, wilshireMat))

    // Subtle glowing cyan-to-warm-gold top crest ribbon
    const crestUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
    }
    const ledCrestMat = new THREE.ShaderMaterial({
      uniforms: crestUniforms,
      toneMapped: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float wave = 0.5 + 0.5 * sin(vUv.x * 3.14159 - uTime * 0.45);
          vec3 cyanCol = vec3(0.42, 0.86, 1.0);
          vec3 goldCol = vec3(1.0, 0.84, 0.48);
          vec3 col = mix(cyanCol, goldCol, wave) * (0.65 + 0.55 * uIntensity);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const crestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.5, 45.6, 1.65),
      new THREE.Vector3(0.0, 48.0, 1.65),
      new THREE.Vector3(3.3, 48.7, 1.55),
      new THREE.Vector3(3.3, 48.7, -1.55),
      new THREE.Vector3(0.0, 48.0, -1.65),
      new THREE.Vector3(-2.5, 45.6, -1.65),
    ])
    wilshireGroup.add(new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 32, 0.22, 8, false), ledCrestMat))

    const wilshireCrestGlowMat = new THREE.SpriteMaterial({
      map: coolGlowTex,
      color: 0x9ce2ff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const wilshireCrestGlow = new THREE.Sprite(wilshireCrestGlowMat)
    wilshireCrestGlow.position.set(1.1, 48.2, 0)
    wilshireCrestGlow.scale.set(13.5, 5.8, 1)
    wilshireGroup.add(wilshireCrestGlow)

    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      emissive: 0xaad6ff,
      emissiveIntensity: 1.15,
      roughness: 0.2,
      metalness: 0.7,
    })
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.3, 13.8, 10), spireMat)
    spire.position.set(2.75, 55.2, 0)
    wilshireGroup.add(spire)

    const spireBeaconMat = new THREE.SpriteMaterial({
      map: rubyGlowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const spireBeacon = new THREE.Sprite(spireBeaconMat)
    spireBeacon.position.set(2.75, 62.2, 0)
    spireBeacon.scale.set(3.2, 3.2, 1)
    wilshireGroup.add(spireBeacon)

    // -------------------------------------------------------------------------
    // LANDMARK 3: LA CITY HALL (Authentic Warm Cream Travertine + Tasteful Subtle Uplighting)
    // -------------------------------------------------------------------------
    const cityHallGroup = new THREE.Group()
    cityHallGroup.position.set(12.8, 0, -5.5)
    skylineGroup.add(cityHallGroup)

    const chShaftTex = makeCityHallShaftTextures()
    trackTex(chShaftTex.dayMap)
    trackTex(chShaftTex.nightMap)
    trackTex(chShaftTex.emissiveMap)

    const cityHallShaftMat = new THREE.MeshStandardMaterial({
      color: 0xeee6d8,
      map: chShaftTex.nightMap,
      emissive: 0xffe4bc,
      emissiveMap: chShaftTex.emissiveMap,
      emissiveIntensity: 0.95,
      roughness: 0.56,
      metalness: 0.06,
    })
    const cityHallStoneMat = new THREE.MeshStandardMaterial({
      color: 0xe4dac9,
      emissive: 0x8f7a9e, // ultra-subtle warm-gold/lavender architectural bounce, NEVER neon pink!
      emissiveIntensity: 0.12,
      roughness: 0.58,
      metalness: 0.05,
    })

    // Civic plinth base + mid terrace
    const chBase = new THREE.Mesh(new THREE.BoxGeometry(8.2, 6.0, 6.0), cityHallShaftMat)
    chBase.position.y = 3.0
    cityHallGroup.add(chBase)

    const chBaseCornice = new THREE.Mesh(new THREE.BoxGeometry(8.55, 0.4, 6.35), cityHallStoneMat)
    chBaseCornice.position.y = 6.15
    cityHallGroup.add(chBaseCornice)

    const chMid = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.0, 4.8), cityHallShaftMat)
    chMid.position.y = 8.8
    cityHallGroup.add(chMid)

    const chMidCornice = new THREE.Mesh(new THREE.BoxGeometry(5.95, 0.42, 5.15), cityHallStoneMat)
    chMidCornice.position.y = 11.45
    cityHallGroup.add(chMidCornice)

    // Iconic fluted Art Deco limestone tower shaft
    const chShaft = new THREE.Mesh(new THREE.BoxGeometry(3.8, 11.4, 3.8), cityHallShaftMat)
    chShaft.position.y = 17.3
    cityHallGroup.add(chShaft)

    // 4 sculpted corner pilasters + 12 perimeter colonnade columns combined into 2 compact InstancedMeshes
    const pilasterInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 11.5, 0.32), cityHallStoneMat, 4)
    let pIdx = 0
    for (const sx of [-1.88, 1.88]) {
      for (const sz of [-1.88, 1.88]) {
        tmpM.position.set(sx, 17.3, sz)
        tmpM.rotation.set(0, 0, 0)
        tmpM.scale.set(1, 1, 1)
        tmpM.updateMatrix()
        pilasterInst.setMatrixAt(pIdx++, tmpM.matrix)
      }
    }
    pilasterInst.instanceMatrix.needsUpdate = true
    cityHallGroup.add(pilasterInst)

    // 27th-floor observation deck colonnade (warm uplit gallery behind crisp columns)
    const chDeckFloor = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.48, 4.25), cityHallStoneMat)
    chDeckFloor.position.y = 23.15
    cityHallGroup.add(chDeckFloor)

    const chDeckCoreMat = new THREE.MeshStandardMaterial({
      color: 0x2c2a34,
      emissive: 0xffd594,
      emissiveIntensity: 0.72,
      roughness: 0.45,
    })
    const chDeckCore = new THREE.Mesh(new THREE.BoxGeometry(2.95, 1.35, 2.95), chDeckCoreMat)
    chDeckCore.position.y = 24.0
    cityHallGroup.add(chDeckCore)

    const colCoords: Array<[number, number]> = []
    for (const o of [-1.75, -0.6, 0.6, 1.75]) {
      colCoords.push([o, -1.75], [o, 1.75])
      if (Math.abs(o) < 1.7) colCoords.push([-1.75, o], [1.75, o])
    }
    const colInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.11, 0.13, 1.4, 8),
      cityHallStoneMat,
      colCoords.length,
    )
    colCoords.forEach(([cx, cz], i) => {
      tmpM.position.set(cx, 24.0, cz)
      tmpM.rotation.set(0, 0, 0)
      tmpM.scale.set(1, 1, 1)
      tmpM.updateMatrix()
      colInst.setMatrixAt(i, tmpM.matrix)
    })
    colInst.instanceMatrix.needsUpdate = true
    cityHallGroup.add(colInst)

    const chDeckCap = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.5, 4.32), cityHallStoneMat)
    chDeckCap.position.y = 24.85
    cityHallGroup.add(chDeckCap)

    // Iconic 4-tier stepped pyramid roof + Lindbergh Beacon
    const pyramidSteps: Array<[number, number, number]> = [
      [3.42, 0.92, 25.54],
      [2.62, 0.92, 26.44],
      [1.86, 0.9, 27.32],
      [1.14, 0.82, 28.14],
    ]
    for (const [w, h, y] of pyramidSteps) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), cityHallStoneMat)
      step.position.y = y
      cityHallGroup.add(step)
    }

    const chTip = new THREE.Mesh(new THREE.ConeGeometry(0.64, 1.4, 4), cityHallStoneMat)
    chTip.rotation.y = Math.PI / 4
    chTip.position.y = 29.2
    cityHallGroup.add(chTip)

    const lindberghBeaconMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffe8b8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const lindberghBeacon = new THREE.Sprite(lindberghBeaconMat)
    lindberghBeacon.position.set(0, 29.95, 0)
    lindberghBeacon.scale.set(3.2, 3.2, 1)
    cityHallGroup.add(lindberghBeacon)

    // Tasteful subtle warm-gold & soft-lavender architectural crown halo
    const cityHallGlowMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffd8a8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const cityHallGlow = new THREE.Sprite(cityHallGlowMat)
    cityHallGlow.position.set(0, 24.5, 1.4)
    cityHallGlow.scale.set(11.5, 13.5, 1)
    cityHallGroup.add(cityHallGlow)

    // -------------------------------------------------------------------------
    // LAYERED INSTANCED DTLA SKYLINE (44 Midground Towers + 38 Distant Silhouette Towers!)
    // -------------------------------------------------------------------------
    interface TowerSpec {
      x: number
      z: number
      w: number
      d: number
      h: number
      style: FacadeStyle
      penthouse?: boolean
      accentBand?: boolean
      beacon?: boolean
      tintVar: number
    }

    const skyRnd = mulberry32(90012)
    const dtlaTowers: TowerSpec[] = [
      // Left Financial District Wing (tall framing silhouette)
      { x: -52, z: -28, w: 7.4, d: 6.4, h: 25, style: 'blueSteel', penthouse: true, tintVar: 0.92 },
      { x: -45, z: -22, w: 6.8, d: 6.0, h: 31, style: 'warmBronze', penthouse: true, beacon: true, tintVar: 0.96 },
      { x: -39, z: -15, w: 6.2, d: 5.8, h: 34, style: 'blueSteel', accentBand: true, tintVar: 1.0 },
      { x: -35, z: -26, w: 7.6, d: 6.4, h: 37, style: 'artDeco', penthouse: true, beacon: true, tintVar: 0.94 },
      { x: -31, z: -8, w: 5.4, d: 4.8, h: 19, style: 'residential', tintVar: 1.0 },
      { x: -17.5, z: -21, w: 6.2, d: 5.6, h: 31, style: 'blueSteel', penthouse: true, tintVar: 0.95 },
      { x: -14.2, z: -11, w: 5.0, d: 4.6, h: 20, style: 'warmBronze', tintVar: 0.98 },
      { x: -20.5, z: -32, w: 7.0, d: 6.0, h: 27, style: 'residential', penthouse: true, tintVar: 0.9 },
      { x: -47, z: -12, w: 5.6, d: 5.0, h: 22, style: 'residential', tintVar: 0.96 },

      // Center Stepping Midground (intentionally lower 9–16 units so center sky stays airy & cinematic!)
      { x: -9.5, z: -24, w: 6.2, d: 5.4, h: 16.5, style: 'blueSteel', penthouse: true, tintVar: 0.92 },
      { x: -6.2, z: -14, w: 5.0, d: 4.6, h: 12.2, style: 'artDeco', tintVar: 0.95 },
      { x: -2.2, z: -22, w: 6.4, d: 5.2, h: 13.8, style: 'warmBronze', tintVar: 0.94 },
      { x: 1.8, z: -12, w: 4.8, d: 4.4, h: 10.6, style: 'residential', tintVar: 0.98 },
      { x: 5.2, z: -20, w: 5.8, d: 5.0, h: 15.2, style: 'blueSteel', penthouse: true, tintVar: 0.92 },
      { x: 8.6, z: -29, w: 6.6, d: 5.6, h: 17.5, style: 'warmBronze', tintVar: 0.88 },
      { x: -11.5, z: -34, w: 6.8, d: 5.8, h: 19.5, style: 'artDeco', tintVar: 0.86 },

      // Right Bunker Hill / Civic Center Wing (framing U.S. Bank & City Hall)
      { x: 17.8, z: -23, w: 6.4, d: 5.8, h: 33, style: 'blueSteel', accentBand: true, beacon: true, tintVar: 0.96 },
      { x: 33.8, z: -19, w: 7.2, d: 6.2, h: 36, style: 'warmBronze', penthouse: true, beacon: true, tintVar: 0.98 },
      { x: 41.5, z: -25, w: 7.4, d: 6.4, h: 30, style: 'blueSteel', penthouse: true, tintVar: 0.92 },
      { x: 31.8, z: -8.5, w: 5.2, d: 4.6, h: 20, style: 'residential', tintVar: 1.0 },
      { x: 39.8, z: -12, w: 5.8, d: 5.2, h: 23, style: 'artDeco', accentBand: true, tintVar: 0.96 },
      { x: 48.5, z: -20, w: 6.6, d: 5.8, h: 25, style: 'warmBronze', penthouse: true, tintVar: 0.9 },
      { x: 54.0, z: -30, w: 7.2, d: 6.2, h: 22, style: 'blueSteel', tintVar: 0.88 },
    ]

    // Add 22 varied midground filler towers receding into the wings & mid-depth for authentic urban density
    const styles: FacadeStyle[] = ['blueSteel', 'warmBronze', 'artDeco', 'residential']
    for (let i = 0; i < 22; i++) {
      const side = i % 2 === 0 ? -1 : 1
      const x = side * (16 + skyRnd() * 48)
      const z = -26 - skyRnd() * 19
      const distFromCenter = Math.abs(x)
      const h = (distFromCenter < 38 ? 16 : 12) + skyRnd() * 16
      dtlaTowers.push({
        x,
        z,
        w: 4.8 + skyRnd() * 3.4,
        d: 4.4 + skyRnd() * 2.8,
        h,
        style: styles[Math.floor(skyRnd() * styles.length)],
        penthouse: skyRnd() < 0.55,
        beacon: h > 27 && skyRnd() < 0.4,
        tintVar: 0.82 + skyRnd() * 0.18,
      })
    }

    const styleMats: Record<FacadeStyle, THREE.MeshStandardMaterial> = {
      blueSteel: makeSharedFacadeMaterial(texBlueSteel, 0x9ec0e2, 0xdcf0ff, 0.2, 0.65, 1.0, 1.2),
      warmBronze: makeSharedFacadeMaterial(texWarmBronze, 0xc9b09c, 0xead8c6, 0.34, 0.42, 1.0, 1.2),
      artDeco: makeSharedFacadeMaterial(texArtDeco, 0xcac4bc, 0xf2ece2, 0.44, 0.25, 1.0, 1.2),
      residential: makeSharedFacadeMaterial(texResidential, 0xb8c8dc, 0xe2eef8, 0.3, 0.48, 1.0, 1.2),
    }

    // Group midground towers by architectural style -> 4 InstancedMeshes total!
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1)
    const penthouseSpecs: Array<{ x: number; y: number; z: number; w: number; h: number; d: number }> = []
    const accentSpecs: Array<{ x: number; y: number; z: number; w: number; d: number }> = []
    const beaconPositions: number[] = []

    for (const st of styles) {
      const groupTowers = dtlaTowers.filter((t) => t.style === st)
      if (groupTowers.length === 0) continue
      const inst = new THREE.InstancedMesh(unitBoxGeo, styleMats[st], groupTowers.length)
      const tintCol = new THREE.Color()
      groupTowers.forEach((t, idx) => {
        tmpM.position.set(t.x, t.h * 0.5, t.z)
        tmpM.rotation.set(0, 0, 0)
        tmpM.scale.set(t.w, t.h, t.d)
        tmpM.updateMatrix()
        inst.setMatrixAt(idx, tmpM.matrix)
        tintCol.setRGB(t.tintVar, t.tintVar, Math.min(1, t.tintVar * 1.03))
        inst.setColorAt(idx, tintCol)

        if (t.penthouse) {
          penthouseSpecs.push({
            x: t.x,
            y: t.h + 1.15,
            z: t.z,
            w: t.w * 0.64,
            h: 2.3,
            d: t.d * 0.64,
          })
        }
        if (t.accentBand) {
          accentSpecs.push({ x: t.x, y: t.h - 0.55, z: t.z, w: t.w + 0.14, d: t.d + 0.14 })
        }
        if (t.beacon) {
          beaconPositions.push(t.x, t.h + (t.penthouse ? 2.8 : 0.9), t.z)
        }
      })
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      skylineGroup.add(inst)
    }

    // Rooftop mechanical penthouses (1 InstancedMesh)
    const penthouseMat = new THREE.MeshStandardMaterial({
      color: 0x2d3346,
      roughness: 0.65,
      metalness: 0.35,
    })
    if (penthouseSpecs.length > 0) {
      const phInst = new THREE.InstancedMesh(unitBoxGeo, penthouseMat, penthouseSpecs.length)
      penthouseSpecs.forEach((p, idx) => {
        tmpM.position.set(p.x, p.y, p.z)
        tmpM.rotation.set(0, 0, 0)
        tmpM.scale.set(p.w, p.h, p.d)
        tmpM.updateMatrix()
        phInst.setMatrixAt(idx, tmpM.matrix)
      })
      phInst.instanceMatrix.needsUpdate = true
      skylineGroup.add(phInst)
    }

    // Subtle glowing rooftop crown strips (1 InstancedMesh)
    const towerAccentMat = new THREE.MeshBasicMaterial({
      color: 0xffe4ad,
      transparent: true,
      opacity: 0.82,
      toneMapped: false,
    })
    if (accentSpecs.length > 0) {
      const accInst = new THREE.InstancedMesh(unitBoxGeo, towerAccentMat, accentSpecs.length)
      accentSpecs.forEach((a, idx) => {
        tmpM.position.set(a.x, a.y, a.z)
        tmpM.rotation.set(0, 0, 0)
        tmpM.scale.set(a.w, 0.32, a.d)
        tmpM.updateMatrix()
        accInst.setMatrixAt(idx, tmpM.matrix)
      })
      accInst.instanceMatrix.needsUpdate = true
      skylineGroup.add(accInst)
    }

    // Faint red rooftop aviation beacons (1 Points draw call)
    const beaconGeo = new THREE.BufferGeometry()
    beaconGeo.setAttribute('position', new THREE.Float32BufferAttribute(beaconPositions, 3))
    const aviationBeaconMat = new THREE.PointsMaterial({
      size: 2.1,
      map: rubyGlowTex,
      color: 0xff3b52,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    skylineGroup.add(new THREE.Points(beaconGeo, aviationBeaconMat))

    // Distant Atmospheric Silhouette Towers receding into twilight haze (38 towers in 1 InstancedMesh!)
    const DISTANT_COUNT = 38
    const distantMat = new THREE.MeshLambertMaterial({
      color: 0x1e203c,
    })
    const distantInst = new THREE.InstancedMesh(unitBoxGeo, distantMat, DISTANT_COUNT)
    const distRnd = mulberry32(7104)
    for (let i = 0; i < DISTANT_COUNT; i++) {
      const x = -78 + (i / (DISTANT_COUNT - 1)) * 156 + (distRnd() - 0.5) * 4.5
      const z = -49 - distRnd() * 24
      const centerDip = Math.abs(x) < 16 ? 0.58 : 1.0
      const h = (8 + distRnd() * 19) * centerDip
      const w = 4.5 + distRnd() * 4.2
      const d = 4.2 + distRnd() * 3.5
      tmpM.position.set(x, h * 0.5, z)
      tmpM.rotation.set(0, 0, 0)
      tmpM.scale.set(w, h, d)
      tmpM.updateMatrix()
      distantInst.setMatrixAt(i, tmpM.matrix)
    }
    distantInst.instanceMatrix.needsUpdate = true
    skylineGroup.add(distantInst)

    // =========================================================================
    // 5. SWEEPING 110 FREEWAY INTERCHANGE + LONG-EXPOSURE LIGHT RIBBONS
    // =========================================================================
    const freewayCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-78, -8.8, 11),
      new THREE.Vector3(-36, -6.2, 26),
      new THREE.Vector3(0, -5.2, 31),
      new THREE.Vector3(36, -6.0, 25),
      new THREE.Vector3(78, -8.5, 10),
    ])

    const FW_SEGS = 64
    const FW_HALF_W = 4.6
    const fwPositions: number[] = []
    const fwUVs: number[] = []
    const fwIndices: number[] = []
    const upVec = new THREE.Vector3(0, 1, 0)
    const fwSide = new THREE.Vector3()
    for (let i = 0; i <= FW_SEGS; i++) {
      const u = i / FW_SEGS
      const pt = freewayCurve.getPointAt(u)
      const tan = freewayCurve.getTangentAt(u).normalize()
      fwSide.crossVectors(tan, upVec).normalize()

      const left = pt.clone().addScaledVector(fwSide, -FW_HALF_W)
      const right = pt.clone().addScaledVector(fwSide, FW_HALF_W)
      fwPositions.push(left.x, left.y, left.z, right.x, right.y, right.z)
      fwUVs.push(0, u, 1, u)

      if (i < FW_SEGS) {
        const a = i * 2
        const b = a + 1
        const c = a + 2
        const d = a + 3
        fwIndices.push(a, c, b, b, c, d)
      }
    }
    const fwGeo = new THREE.BufferGeometry()
    fwGeo.setAttribute('position', new THREE.Float32BufferAttribute(fwPositions, 3))
    fwGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fwUVs, 2))
    fwGeo.setIndex(fwIndices)
    fwGeo.computeVertexNormals()

    const fwMat = new THREE.MeshStandardMaterial({
      map: trackTex(makeFreewayRoadTexture()),
      roughness: 0.72,
      metalness: 0.16,
    })
    scene.add(new THREE.Mesh(fwGeo, fwMat))

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x4c5160,
      roughness: 0.85,
      metalness: 0.08,
    })
    for (const sideSign of [-1, 1]) {
      const railPts: THREE.Vector3[] = []
      for (let i = 0; i <= 32; i++) {
        const u = i / 32
        const pt = freewayCurve.getPointAt(u)
        const tan = freewayCurve.getTangentAt(u).normalize()
        fwSide.crossVectors(tan, upVec).normalize()
        railPts.push(pt.clone().addScaledVector(fwSide, sideSign * (FW_HALF_W + 0.14)).add(new THREE.Vector3(0, 0.42, 0)))
      }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 44, 0.34, 6, false), concreteMat))
    }

    // Instanced concrete viaduct piers (1 draw call)
    const pierUs = [0.16, 0.32, 0.5, 0.68, 0.84]
    const pierInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.92, 1.12, 12, 8), concreteMat, pierUs.length)
    pierUs.forEach((u, idx) => {
      const pt = freewayCurve.getPointAt(u)
      tmpM.position.set(pt.x, pt.y - 6.2, pt.z)
      tmpM.rotation.set(0, 0, 0)
      tmpM.scale.set(1, 1, 1)
      tmpM.updateMatrix()
      pierInst.setMatrixAt(idx, tmpM.matrix)
    })
    pierInst.instanceMatrix.needsUpdate = true
    scene.add(pierInst)

    // Silky continuous long-exposure light-stream ribbons (custom flowing shader!)
    const ribbonUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.55 },
    }
    const makeFlowRibbonMat = (colorHex: number, dir: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: ribbonUniforms.uTime,
          uOpacity: ribbonUniforms.uOpacity,
          uColor: { value: new THREE.Color(colorHex) },
          uDir: { value: dir },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uOpacity;
          uniform vec3 uColor;
          uniform float uDir;
          varying vec2 vUv;
          void main() {
            float flow1 = 0.55 + 0.45 * sin(vUv.x * 26.0 - uTime * 2.6 * uDir);
            float flow2 = 0.65 + 0.35 * sin(vUv.x * 54.0 - uTime * 4.1 * uDir + 1.4);
            float edge = sin(vUv.x * 3.14159265);
            float intensity = (0.38 + 0.62 * flow1 * flow2) * smoothstep(0.0, 0.12, edge);
            gl_FragColor = vec4(uColor * (1.1 + flow1 * 0.45), intensity * uOpacity);
          }
        `,
      })

    const headRibbonTubeMat = makeFlowRibbonMat(0xffc96b, 1.0)
    const tailRibbonTubeMat = makeFlowRibbonMat(0xf02a4b, -1.0)

    for (const [laneOff, mat] of [
      [1.25, headRibbonTubeMat],
      [2.6, headRibbonTubeMat],
      [-1.25, tailRibbonTubeMat],
      [-2.6, tailRibbonTubeMat],
    ] as const) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 40; i++) {
        const u = i / 40
        const pt = freewayCurve.getPointAt(u)
        const tan = freewayCurve.getTangentAt(u).normalize()
        fwSide.crossVectors(tan, upVec).normalize()
        pts.push(pt.clone().addScaledVector(fwSide, laneOff).add(new THREE.Vector3(0, 0.25, 0)))
      }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 52, 0.085, 6, false), mat))
    }

    // Crisp moving golden-amber headlight & deep-crimson taillight streaks
    const STREAM_COUNT = isAndroid ? 26 : 42
    const headGeo = new THREE.PlaneGeometry(0.3, 8.2)
    headGeo.rotateX(-Math.PI / 2)
    const headMat = new THREE.MeshBasicMaterial({
      map: headRibbonTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
    const headInst = new THREE.InstancedMesh(headGeo, headMat, STREAM_COUNT)
    scene.add(headInst)

    const tailGeo = new THREE.PlaneGeometry(0.32, 9.0)
    tailGeo.rotateX(-Math.PI / 2)
    const tailMat = new THREE.MeshBasicMaterial({
      map: tailRibbonTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
    const tailInst = new THREE.InstancedMesh(tailGeo, tailMat, STREAM_COUNT)
    scene.add(tailInst)

    interface TrafficStreak {
      u: number
      speed: number
      laneOffset: number
    }
    const trRnd = mulberry32(405)
    const headStreaks: TrafficStreak[] = []
    const tailStreaks: TrafficStreak[] = []
    for (let i = 0; i < STREAM_COUNT; i++) {
      headStreaks.push({
        u: (i / STREAM_COUNT + trRnd() * 0.04) % 1,
        speed: 0.052 + trRnd() * 0.028,
        laneOffset: 1.15 + (i % 2) * 1.5,
      })
      tailStreaks.push({
        u: (i / STREAM_COUNT + trRnd() * 0.04) % 1,
        speed: 0.048 + trRnd() * 0.03,
        laneOffset: -(1.15 + (i % 2) * 1.5),
      })
    }

    // =========================================================================
    // 6. SILHOUETTED CALIFORNIA FAN PALMS (Framing Left & Right Foreground Edges)
    // =========================================================================
    const palmFrondTex = trackTex(makePalmFrondTexture())
    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x3b2f2a,
      roughness: 0.92,
      metalness: 0.04,
    })
    const palmFrondMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      color: 0x26302a,
      emissive: 0x5c2c24,
      emissiveIntensity: 0.14,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.04,
    })

    const frondGeo = new THREE.PlaneGeometry(5.8, 5.8, 2, 4)
    const fp = frondGeo.attributes.position
    for (let i = 0; i < fp.count; i++) {
      const fy = fp.getY(i)
      const fNorm = (fy + 2.9) / 5.8
      fp.setZ(i, -Math.pow(fNorm, 2.0) * 1.65)
      fp.setY(i, fy + 2.6)
    }
    frondGeo.computeVertexNormals()

    const palmDefs: Array<[number, number, number, number, number, number, number]> = [
      // Left edge framing palms
      [-34.5, -14, 42, 34, 4.4, -1.2, 601],
      [-40.5, -14, 34, 38, 3.8, 1.0, 602],
      [-28.5, -14, 49, 27, 3.1, -1.5, 603],
      [-44.5, -14, 51, 32, 4.9, -0.8, 604],
      // Right edge framing palms
      [34.5, -14, 42, 35, -4.5, -1.2, 611],
      [40.5, -14, 33, 39, -3.6, 1.1, 612],
      [29.0, -14, 49, 28, -3.0, -1.5, 613],
      [44.5, -14, 51, 33, -4.7, -0.9, 614],
    ]

    const FRONDS_PER_PALM = 14
    const TOTAL_FRONDS = palmDefs.length * FRONDS_PER_PALM
    const frondInst = new THREE.InstancedMesh(frondGeo, palmFrondMat, TOTAL_FRONDS)
    scene.add(frondInst)

    interface PalmCrownMeta {
      crownPos: THREE.Vector3
      baseRotZ: number
      baseRotX: number
      phase: number
      swayAmp: number
      fronds: Array<{ ang: number; pitch: number; scale: number; instanceIdx: number }>
    }
    const animatedPalms: PalmCrownMeta[] = []
    let frondCursor = 0

    for (const [x, y, z, height, leanX, leanZ, seed] of palmDefs) {
      const rnd = mulberry32(seed)
      const p0 = new THREE.Vector3(x, y, z)
      const p1 = new THREE.Vector3(x + leanX * 0.28, y + height * 0.36, z + leanZ * 0.3)
      const p2 = new THREE.Vector3(x + leanX * 0.72, y + height * 0.72, z + leanZ * 0.7)
      const p3 = new THREE.Vector3(x + leanX, y + height, z + leanZ)
      const trunkCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3])

      const trunkGeo = new THREE.TubeGeometry(trunkCurve, 18, 0.36, 7, false)
      const tp = trunkGeo.attributes.position
      const centerPt = new THREE.Vector3()
      for (let i = 0; i < tp.count; i++) {
        const vy = tp.getY(i)
        const frac = THREE.MathUtils.clamp((vy - y) / height, 0, 1)
        trunkCurve.getPointAt(frac, centerPt)
        const scale = THREE.MathUtils.lerp(1.25, 0.52, frac)
        tp.setXYZ(
          i,
          centerPt.x + (tp.getX(i) - centerPt.x) * scale,
          tp.getY(i),
          centerPt.z + (tp.getZ(i) - centerPt.z) * scale,
        )
      }
      trunkGeo.computeVertexNormals()
      scene.add(new THREE.Mesh(trunkGeo, palmTrunkMat))

      const fronds: PalmCrownMeta['fronds'] = []
      for (let i = 0; i < FRONDS_PER_PALM; i++) {
        const ang = (i / FRONDS_PER_PALM) * Math.PI * 2 + rnd() * 0.22
        const tier = i % 3
        const pitch = tier === 0 ? 0.48 : tier === 1 ? 0.92 : 1.32
        fronds.push({
          ang,
          pitch: pitch + (rnd() - 0.5) * 0.14,
          scale: 0.84 + rnd() * 0.34,
          instanceIdx: frondCursor++,
        })
      }

      animatedPalms.push({
        crownPos: p3,
        baseRotZ: -leanX * 0.024,
        baseRotX: leanZ * 0.02,
        phase: rnd() * Math.PI * 2,
        swayAmp: 0.042 + rnd() * 0.022,
        fronds,
      })
    }

    // =========================================================================
    // 7. SUBTLE HOLLYWOOD / DTLA PREMIERE SPOTLIGHTS
    // =========================================================================
    const spotlightUniforms = { uOpacity: { value: 0.22 } }
    const spotlightMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: spotlightUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float fadeUp = pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.16, vUv.y);
          float edgeSoft = pow(sin(vUv.x * 3.14159265), 1.4);
          vec3 col = mix(vec3(1.0, 0.92, 0.72), vec3(0.78, 0.88, 1.0), vUv.y);
          gl_FragColor = vec4(col, fadeUp * edgeSoft * uOpacity);
        }
      `,
    })

    const spotlights: Array<{ group: THREE.Group; baseAngle: number; amp: number; speed: number; phase: number }> = []
    const beamGeo = new THREE.ConeGeometry(6.5, 96, 16, 1, true)
    beamGeo.translate(0, 48, 0)
    for (const [sx, sz, baseA, amp, spd, ph] of [
      [-30, -30, -0.2, 0.25, 0.42, 0.0],
      [-13, -32, 0.15, 0.22, 0.38, 1.9],
      [14, -32, -0.16, 0.24, 0.4, 3.5],
      [31, -30, 0.2, 0.26, 0.45, 5.2],
    ] as const) {
      const g = new THREE.Group()
      g.position.set(sx, -12, sz)
      g.add(new THREE.Mesh(beamGeo, spotlightMat))
      scene.add(g)
      spotlights.push({ group: g, baseAngle: baseA, amp, speed: spd, phase: ph })
    }

    // =========================================================================
    // 8. DELICATE CINEMATIC 3D FIREWORKS (Weeping-Willow Gold & Champagne-Silver)
    // =========================================================================
    const MAX_BURSTS = isAndroid ? 3 : 4
    const RAYS_PER_BURST = isAndroid ? 52 : 84
    const TRAIL_SEGMENTS = isAndroid ? 5 : 7 // Crisp spark head + fine weeping-willow trailing filaments
    const POINTS_PER_BURST = RAYS_PER_BURST * TRAIL_SEGMENTS
    const TOTAL_FW_SPARKS = MAX_BURSTS * POINTS_PER_BURST

    const fwSparkGeo = new THREE.BufferGeometry()
    const fwSparkPos = new Float32Array(TOTAL_FW_SPARKS * 3)
    const fwSparkCol = new Float32Array(TOTAL_FW_SPARKS * 3)
    const fwSparkSize = new Float32Array(TOTAL_FW_SPARKS)
    fwSparkGeo.setAttribute('position', new THREE.BufferAttribute(fwSparkPos, 3))
    fwSparkGeo.setAttribute('color', new THREE.BufferAttribute(fwSparkCol, 3))
    fwSparkGeo.setAttribute('aSize', new THREE.BufferAttribute(fwSparkSize, 1))

    const fwSparkMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: `
        attribute float aSize;
        attribute vec3 color;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (290.0 / max(1.0, -mvPosition.z)), 1.0, 14.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = exp(-d * d * 24.0);
          float halo = pow(max(0.0, 1.0 - d * 2.0), 2.2) * 0.45;
          float alpha = core + halo;
          gl_FragColor = vec4(vColor * (1.0 + core * 0.6), alpha);
        }
      `,
    })
    const fwPoints = new THREE.Points(fwSparkGeo, fwSparkMat)
    fwPoints.frustumCulled = false
    scene.add(fwPoints)

    interface FireworkBurst {
      active: boolean
      age: number
      life: number
      kind: 'willow' | 'chrysanthemum'
      origin: THREE.Vector3
      vel: Float32Array
      baseColor: Float32Array
      smokeSprite: THREE.Sprite
    }

    const fwBursts: FireworkBurst[] = []
    for (let b = 0; b < MAX_BURSTS; b++) {
      const smoke = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      )
      smoke.scale.set(18, 18, 1)
      scene.add(smoke)
      fwBursts.push({
        active: false,
        age: 0,
        life: 3.1,
        kind: 'willow',
        origin: new THREE.Vector3(),
        vel: new Float32Array(RAYS_PER_BURST * 3),
        baseColor: new Float32Array(RAYS_PER_BURST * 3),
        smokeSprite: smoke,
      })
    }

    let fwCursor = 0
    let fwSpawnTimer = 0.8
    const fwRnd = mulberry32(20260101)
    const tmpCol1 = new THREE.Color()
    const tmpCol2 = new THREE.Color()

    const spawnFireworkBurst = (xOverride?: number, yOverride?: number, forceWillow?: boolean) => {
      const burst = fwBursts[fwCursor]
      fwCursor = (fwCursor + 1) % MAX_BURSTS
      burst.active = true
      burst.age = 0
      const isWillow = forceWillow ?? fwRnd() < 0.62
      burst.kind = isWillow ? 'willow' : 'chrysanthemum'
      burst.life = isWillow ? 3.4 : 2.65

      const bx = xOverride ?? (fwRnd() < 0.5 ? -28 + fwRnd() * 20 : 8 + fwRnd() * 22)
      const by = yOverride ?? 25 + fwRnd() * 15
      const bz = -46 - fwRnd() * 14
      burst.origin.set(bx, by, bz)

      const palette = isWillow
        ? FIREWORK_PALETTES[fwRnd() < 0.72 ? 0 : 1]
        : FIREWORK_PALETTES[1 + Math.floor(fwRnd() * (FIREWORK_PALETTES.length - 1))]
      tmpCol1.setHex(palette[0])
      tmpCol2.setHex(palette[1])

      burst.smokeSprite.position.set(bx, by, bz)
      burst.smokeSprite.material.color.copy(tmpCol1)

      const baseSpeed = isWillow ? 18.5 : 22.5
      for (let i = 0; i < RAYS_PER_BURST; i++) {
        const u = (i + 0.5) / RAYS_PER_BURST
        const phi = Math.acos(1 - 2 * u) + (fwRnd() - 0.5) * 0.12
        const theta = Math.PI * (1 + Math.sqrt(5)) * i + (fwRnd() - 0.5) * 0.14
        const spd = baseSpeed * (isWillow ? 0.62 + fwRnd() * 0.46 : 0.8 + fwRnd() * 0.25)

        const idx3 = i * 3
        burst.vel[idx3] = Math.sin(phi) * Math.cos(theta) * spd
        burst.vel[idx3 + 1] = Math.cos(phi) * spd + (isWillow ? 3.8 : 1.4)
        burst.vel[idx3 + 2] = Math.sin(phi) * Math.sin(theta) * spd

        const mixT = fwRnd()
        burst.baseColor[idx3] = THREE.MathUtils.lerp(tmpCol1.r, tmpCol2.r, mixT)
        burst.baseColor[idx3 + 1] = THREE.MathUtils.lerp(tmpCol1.g, tmpCol2.g, mixT)
        burst.baseColor[idx3 + 2] = THREE.MathUtils.lerp(tmpCol1.b, tmpCol2.b, mixT)
      }
    }

    // Pre-seed two delicate already-blooming bursts behind the skyline
    if (THEMES[phase].fireworksActive) {
      spawnFireworkBurst(-14, 34, true)
      fwBursts[0].age = 0.9
      spawnFireworkBurst(11, 37, false)
      fwBursts[1].age = 0.65
    }

    // =========================================================================
    // 9. SUBTLE GOLDEN NEW YEAR'S DAY CONFETTI (Active in `day` when `isNewYearsDay`)
    // =========================================================================
    const CONFETTI_COUNT = isAndroid ? 80 : 140
    const confettiGeo = new THREE.PlaneGeometry(0.52, 0.28)
    const confettiMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    })
    const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, CONFETTI_COUNT)
    confettiMesh.visible = false
    scene.add(confettiMesh)

    const confettiColors = [0xffdf82, 0xfff4d6, 0xf2c278, 0xffc8c8, 0xe8d5a8]
    const confRnd = mulberry32(1012026)
    const confettiData = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
      const c = new THREE.Color(confettiColors[i % confettiColors.length])
      confettiMesh.setColorAt(i, c)
      return {
        x: (confRnd() - 0.5) * 92,
        y: -8 + confRnd() * 66,
        z: -6 + confRnd() * 62,
        fallSpeed: 1.8 + confRnd() * 2.2,
        swayPhase: confRnd() * Math.PI * 2,
        rotSpeedX: 1.2 + confRnd() * 2.2,
        rotSpeedY: 1.0 + confRnd() * 2.1,
        rotSpeedZ: 0.7 + confRnd() * 1.8,
      }
    })
    if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true

    // =========================================================================
    // 10. THEME APPLICATION
    // =========================================================================
    let fireworksEnabled = THEMES[phase].fireworksActive

    const applyTheme = (p: SkyPhase, nyd: boolean) => {
      const th = THEMES[p] ?? THEMES.night
      fireworksEnabled = th.fireworksActive

      skyUniforms.uTopColor.value.setHex(th.top)
      skyUniforms.uUpperColor.value.setHex(th.upper)
      skyUniforms.uMidColor.value.setHex(th.mid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uHorizonGlow.value.setHex(th.horizonGlow)
      skyUniforms.uCloudAlpha.value = th.cloudAlpha
      skyUniforms.uCloudTint.value.setHex(th.cloudTint)
      skyUniforms.uCloudHighlight.value.setHex(th.cloudHighlight)

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      sanGabrielFar.uniforms.uBaseColor.value.setHex(th.mountainFar)
      sanGabrielFar.uniforms.uHazeColor.value.setHex(th.hazeColor)
      sanGabrielFar.uniforms.uRimColor.value.setHex(th.mountainRim)
      sanGabrielFar.uniforms.uSnowAlpha.value = th.snowCapAlpha

      sanGabrielNear.uniforms.uBaseColor.value.setHex(th.mountainNear)
      sanGabrielNear.uniforms.uHazeColor.value.setHex(th.hazeColor)
      sanGabrielNear.uniforms.uRimColor.value.setHex(th.mountainRim)

      for (const hp of hazePlanes) {
        hp.uniforms.uColor.value.setHex(th.hazeColor)
        hp.uniforms.uWarmColor.value.setHex(th.hazeWarm)
        hp.uniforms.uAlpha.value = th.hazeAlpha * hp.alphaScale
      }

      basinUniforms.uBaseColor.value.setHex(th.basinBase)
      basinUniforms.uMistColor.value.setHex(th.basinMist)
      basinUniforms.uLightStrength.value = th.basinLights

      starMat.opacity = th.stars
      keyLight.color.setHex(th.keyColor)
      keyLight.intensity = th.keyInt
      fillLight.color.setHex(th.fillColor)
      fillLight.intensity = th.fillInt
      rimLight.color.setHex(th.rimColor)
      rimLight.intensity = th.rimInt
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiInt

      for (const tm of managedTowerMats) {
        tm.mat.map = th.isDayMode ? tm.dayMap : tm.nightMap
        tm.mat.color.setHex(th.isDayMode ? tm.dayTint : tm.nightTint)
        tm.mat.emissiveIntensity = th.windowEmissive
        tm.mat.needsUpdate = true
      }

      distantMat.color.setHex(th.distantTowerColor)
      towerAccentMat.opacity = th.isDayMode ? 0.0 : 0.78 * th.crownGlow
      aviationBeaconMat.opacity = th.isDayMode ? 0.0 : 0.85

      cityHallShaftMat.map = th.isDayMode ? chShaftTex.dayMap : chShaftTex.nightMap
      cityHallShaftMat.emissiveIntensity = th.isDayMode ? 0.0 : 0.95 * th.crownGlow
      cityHallShaftMat.needsUpdate = true
      cityHallStoneMat.emissiveIntensity = th.isDayMode ? 0.0 : 0.12 * th.crownGlow
      chDeckCoreMat.emissiveIntensity = th.isDayMode ? 0.0 : 0.72 * th.crownGlow
      cityHallGlowMat.opacity = th.isDayMode ? 0.0 : th.crownGlow * 0.24
      lindberghBeaconMat.opacity = th.isDayMode ? 0.1 : 0.85

      usCrownCoreMat.emissiveIntensity = th.isDayMode ? 0.18 : 0.45 + th.crownGlow * 1.25
      finMat.emissiveIntensity = th.isDayMode ? 0.05 : 0.25 + th.crownGlow * 0.55
      usCrownGlowMat.opacity = th.isDayMode ? 0.1 : th.crownGlow * 0.68

      crestUniforms.uIntensity.value = th.isDayMode ? 0.2 : th.crownGlow
      wilshireCrestGlowMat.opacity = th.isDayMode ? 0.08 : th.crownGlow * 0.58
      spireMat.emissiveIntensity = th.isDayMode ? 0.12 : 0.3 + th.crownGlow * 1.0
      spireBeacon.visible = !th.isDayMode

      spotlightUniforms.uOpacity.value = th.spotlightAlpha

      palmFrondMat.color.setHex(th.palmTint)
      palmFrondMat.emissive.setHex(th.palmEmissive)
      palmFrondMat.emissiveIntensity = th.palmEmissiveInt

      celestialHaloMat.opacity = th.celestialOp * (th.sunMode > 0.5 ? 0.82 : 0.48)
      celestialSpriteMat.opacity = th.celestialOp
      if (th.sunMode > 0.5) {
        celestialHalo.scale.set(160, 160, 1)
        celestialSprite.scale.set(20, 20, 1)
        celestialSpriteMat.color.setHex(0xfff6d8)
        celestialHaloMat.color.setHex(0xffd27a)
      } else {
        celestialHalo.scale.set(80, 80, 1)
        celestialSprite.scale.set(14.5, 14.5, 1)
        celestialSpriteMat.color.setHex(0xeef5ff)
        celestialHaloMat.color.setHex(0x9ec4f8)
      }

      headMat.opacity = th.isDayMode ? 0.18 : 0.92
      tailMat.opacity = th.isDayMode ? 0.18 : 0.92
      ribbonUniforms.uOpacity.value = th.isDayMode ? 0.0 : 0.56 * th.freewayGlow

      fwPoints.visible = fireworksEnabled
      for (const b of fwBursts) {
        if (!fireworksEnabled) {
          b.active = false
          b.smokeSprite.material.opacity = 0
        }
      }

      confettiMesh.visible = p === 'day' && nyd
    }

    applyThemeRef.current = applyTheme
    applyTheme(phaseRef.current, isNewYearsDayRef.current)

    // =========================================================================
    // 11. RESIZE OBSERVER (Cached Dimensions — ZERO Layout Thrashing in rAF)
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
    // 12. CINEMATIC 35MM ANIMATION LOOP (14s Gentle Drift -> onSceneComplete)
    // =========================================================================
    const SCENE_DURATION_SEC = 14.0
    let sceneElapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false

    const dummy = new THREE.Object3D()
    const palmPivot = new THREE.Object3D()
    const frondLocal = new THREE.Object3D()
    frondLocal.rotation.order = 'YXZ'
    const palmMat4 = new THREE.Matrix4()
    const tmpPt = new THREE.Vector3()
    const tmpTan = new THREE.Vector3()
    const tmpSide = new THREE.Vector3()
    const tmpLook = new THREE.Vector3()
    const tmpCrestGlowCol = new THREE.Color()
    const crestCyan = new THREE.Color(0x6cd8ff)
    const crestGold = new THREE.Color(0xffd27a)

    const tick = (now: number) => {
      if (destroyed || pausedRef.current) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
      lastNow = now
      sceneElapsed += dt
      const tSec = now * 0.001

      skyUniforms.uTime.value = tSec
      basinUniforms.uTime.value = tSec
      ribbonUniforms.uTime.value = tSec
      crestUniforms.uTime.value = tSec

      // 1) Gentle 35mm cinema crane/dolly drift over 14 seconds
      const pRaw = Math.min(1, sceneElapsed / SCENE_DURATION_SEC)
      const pSmooth = pRaw * pRaw * (3 - 2 * pRaw)
      const camX = THREE.MathUtils.lerp(-4.6, 4.6, pSmooth) + Math.sin(tSec * 0.22) * 0.45
      const camY = THREE.MathUtils.lerp(15.6, 18.8, pSmooth) + Math.cos(tSec * 0.18) * 0.3
      const camZ = THREE.MathUtils.lerp(91.0, 83.8, pSmooth)
      camera.position.set(camX, camY, camZ)
      camera.lookAt(camX * 0.24, 18.0, -12)

      if (!hasCompleted && sceneElapsed >= SCENE_DURATION_SEC) {
        hasCompleted = true
        onSceneCompleteRef.current?.()
      }

      // 2) Wilshire Grand subtle cyan-to-gold crest glow + aviation beacon pulse
      const crestMix = 0.5 + 0.5 * Math.sin(tSec * 0.45)
      tmpCrestGlowCol.copy(crestCyan).lerp(crestGold, crestMix)
      wilshireCrestGlowMat.color.copy(tmpCrestGlowCol)
      const beaconPulse = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(tSec * 3.1))
      spireBeaconMat.opacity = beaconPulse
      if (!THEMES[phaseRef.current].isDayMode) {
        aviationBeaconMat.opacity = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 2.6 + 1.1))
      }

      // 3) Gentle California breeze swaying instanced fan-palm crowns
      for (const palm of animatedPalms) {
        palmPivot.position.copy(palm.crownPos)
        palmPivot.rotation.set(
          palm.baseRotX + Math.cos(tSec * 0.88 + palm.phase) * palm.swayAmp * 0.7,
          0,
          palm.baseRotZ + Math.sin(tSec * 1.1 + palm.phase) * palm.swayAmp + Math.sin(tSec * 2.1 + palm.phase) * 0.012,
        )
        palmPivot.updateMatrix()

        for (const f of palm.fronds) {
          frondLocal.position.set(0, 0, 0)
          frondLocal.rotation.set(f.pitch, f.ang, 0)
          frondLocal.scale.set(f.scale, f.scale, f.scale)
          frondLocal.updateMatrix()
          palmMat4.multiplyMatrices(palmPivot.matrix, frondLocal.matrix)
          frondInst.setMatrixAt(f.instanceIdx, palmMat4)
        }
      }
      frondInst.instanceMatrix.needsUpdate = true

      // 4) Subtle sweeping premiere spotlights
      for (const sl of spotlights) {
        sl.group.rotation.z = sl.baseAngle + Math.sin(tSec * sl.speed + sl.phase) * sl.amp
        sl.group.rotation.x = Math.cos(tSec * sl.speed * 0.7 + sl.phase) * 0.1
      }

      // 5) Silky flowing long-exposure 110 Freeway headlight & taillight streams
      for (let i = 0; i < STREAM_COUNT; i++) {
        const hs = headStreaks[i]
        hs.u = (hs.u + dt * hs.speed) % 1
        freewayCurve.getPointAt(hs.u, tmpPt)
        freewayCurve.getTangentAt(hs.u, tmpTan).normalize()
        tmpSide.crossVectors(tmpTan, upVec).normalize()
        dummy.position.copy(tmpPt).addScaledVector(tmpSide, hs.laneOffset)
        dummy.position.y += 0.28
        tmpLook.copy(dummy.position).add(tmpTan)
        dummy.lookAt(tmpLook)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        headInst.setMatrixAt(i, dummy.matrix)

        const ts = tailStreaks[i]
        ts.u = (ts.u - dt * ts.speed + 1) % 1
        freewayCurve.getPointAt(ts.u, tmpPt)
        freewayCurve.getTangentAt(ts.u, tmpTan).normalize()
        tmpSide.crossVectors(tmpTan, upVec).normalize()
        dummy.position.copy(tmpPt).addScaledVector(tmpSide, ts.laneOffset)
        dummy.position.y += 0.28
        tmpLook.copy(dummy.position).add(tmpTan)
        dummy.lookAt(tmpLook)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        tailInst.setMatrixAt(i, dummy.matrix)
      }
      headInst.instanceMatrix.needsUpdate = true
      tailInst.instanceMatrix.needsUpdate = true

      // 6) Delicate Weeping-Willow Gold & Champagne-Silver Fireworks (night/dusk)
      if (fireworksEnabled) {
        fwSpawnTimer -= dt
        if (fwSpawnTimer <= 0) {
          spawnFireworkBurst()
          fwSpawnTimer = 1.05 + fwRnd() * 1.1
        }

        const posArr = fwSparkGeo.attributes.position.array as Float32Array
        const colArr = fwSparkGeo.attributes.color.array as Float32Array
        const sizeArr = fwSparkGeo.attributes.aSize.array as Float32Array

        for (let b = 0; b < MAX_BURSTS; b++) {
          const burst = fwBursts[b]
          const basePoint = b * POINTS_PER_BURST
          if (!burst.active) {
            for (let i = 0; i < POINTS_PER_BURST; i++) {
              posArr[(basePoint + i) * 3 + 1] = -9999
              sizeArr[basePoint + i] = 0
            }
            burst.smokeSprite.material.opacity = 0
            continue
          }

          burst.age += dt
          if (burst.age >= burst.life) {
            burst.active = false
            burst.smokeSprite.material.opacity = 0
            for (let i = 0; i < POINTS_PER_BURST; i++) {
              posArr[(basePoint + i) * 3 + 1] = -9999
              sizeArr[basePoint + i] = 0
            }
            continue
          }

          const f = burst.age / burst.life
          const drag = burst.kind === 'willow' ? 0.54 : 0.68
          const grav = burst.kind === 'willow' ? 6.8 : 4.6
          const fade = Math.pow(Math.max(0, 1 - f), 1.45)

          // Soft atmospheric burst glow & lingering smoke haze (never a blocky blob)
          const flashEnv = f < 0.14 ? Math.sin((f / 0.14) * Math.PI) * 0.28 : Math.max(0, 0.11 * (1 - f))
          burst.smokeSprite.material.opacity = flashEnv
          const smokeS = 14 + f * 34
          burst.smokeSprite.scale.set(smokeS, smokeS, 1)

          const trailStep = burst.kind === 'willow' ? 0.068 : 0.048
          for (let r = 0; r < RAYS_PER_BURST; r++) {
            const r3 = r * 3
            const vx = burst.vel[r3]
            const vy = burst.vel[r3 + 1]
            const vz = burst.vel[r3 + 2]
            const cr = burst.baseColor[r3]
            const cg = burst.baseColor[r3 + 1]
            const cb = burst.baseColor[r3 + 2]
            const glitter = f > 0.38 ? 0.5 + 0.5 * Math.sin(tSec * 22 + r * 2.1 + b * 7) : 1.0

            for (let s = 0; s < TRAIL_SEGMENTS; s++) {
              const pIdx = basePoint + r * TRAIL_SEGMENTS + s
              const out3 = pIdx * 3
              const tSample = Math.max(0, burst.age - s * trailStep)
              const tEff = (1 - Math.exp(-tSample * drag * 1.95)) / (drag * 1.95)
              posArr[out3] = burst.origin.x + vx * tEff
              posArr[out3 + 1] = burst.origin.y + vy * tEff - 0.5 * grav * tSample * tSample
              posArr[out3 + 2] = burst.origin.z + vz * tEff

              const trailFalloff = Math.pow(0.66, s)
              const lum = fade * glitter * trailFalloff
              colArr[out3] = cr * lum
              colArr[out3 + 1] = cg * lum
              colArr[out3 + 2] = cb * lum
              sizeArr[pIdx] = (s === 0 ? 2.8 : 2.1 * Math.pow(0.84, s)) * (0.45 + 0.55 * fade)
            }
          }
        }
        fwSparkGeo.attributes.position.needsUpdate = true
        fwSparkGeo.attributes.color.needsUpdate = true
        fwSparkGeo.attributes.aSize.needsUpdate = true
      }

      // 7) Subtle Golden New Year's Day Confetti (Jan 1 daytime)
      if (confettiMesh.visible) {
        for (let i = 0; i < CONFETTI_COUNT; i++) {
          const cf = confettiData[i]
          cf.y -= cf.fallSpeed * dt
          if (cf.y < -10) cf.y = 58
          const swayX = cf.x + Math.sin(tSec * 1.15 + cf.swayPhase) * 1.6
          dummy.position.set(swayX, cf.y, cf.z)
          dummy.rotation.set(
            tSec * cf.rotSpeedX + cf.swayPhase,
            tSec * cf.rotSpeedY,
            tSec * cf.rotSpeedZ,
          )
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          confettiMesh.setMatrixAt(i, dummy.matrix)
        }
        confettiMesh.instanceMatrix.needsUpdate = true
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
      data-downtown-la-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
