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
  gH.addColorStop(0.28, midCol)
  gH.addColorStop(0.5, innerCol)
  gH.addColorStop(0.72, midCol)
  gH.addColorStop(1, outerCol)

  ctx.save()
  ctx.scale(1, 0.28)
  ctx.fillStyle = gH
  ctx.beginPath()
  ctx.ellipse(W / 2, H / 2 / 0.28, W * 0.48, H * 0.46, 0, 0, Math.PI * 2)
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
  const r = S * 0.42

  // Soft outer lunar mist
  const halo = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, S * 0.49)
  halo.addColorStop(0, 'rgba(235, 245, 255, 0.65)')
  halo.addColorStop(0.5, 'rgba(180, 210, 248, 0.22)')
  halo.addColorStop(1, 'rgba(120, 165, 230, 0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(cx, cy, S * 0.49, 0, Math.PI * 2)
  ctx.fill()

  // Lunar disc with gentle limb shading
  const disc = ctx.createRadialGradient(cx - 18, cy - 14, 8, cx, cy, r)
  disc.addColorStop(0, '#ffffff')
  disc.addColorStop(0.68, '#eef5ff')
  disc.addColorStop(0.92, '#c8daf0')
  disc.addColorStop(1, 'rgba(185, 208, 238, 0.1)')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()

  // Subtle lunar maria
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2)
  ctx.clip()
  const maria: Array<[number, number, number, number, number]> = [
    [98, 108, 34, 24, 0.14],
    [152, 134, 38, 28, 0.13],
    [122, 168, 30, 20, 0.11],
    [164, 92, 24, 18, 0.1],
  ]
  for (const [mx, my, rx, ry, op] of maria) {
    const mg = ctx.createRadialGradient(mx, my, 2, mx, my, rx)
    mg.addColorStop(0, `rgba(110, 136, 175, ${op})`)
    mg.addColorStop(1, 'rgba(110, 136, 175, 0)')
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

type TowerStyle = 'artdeco' | 'modernGlass' | 'cityHall' | 'warmBronze' | 'slateBlue'

interface TowerTextureSet {
  nightMap: THREE.CanvasTexture
  dayMap: THREE.CanvasTexture
  emissiveMap: THREE.CanvasTexture
}

function makeWindowGridTextures(style: TowerStyle, seed: number): TowerTextureSet {
  const W = 256
  const H = 512
  const rnd = mulberry32(seed)

  // Night diffuse canvas
  const cNight = document.createElement('canvas')
  cNight.width = W
  cNight.height = H
  const gn = cNight.getContext('2d')!

  // Day reflective sunlit glass/stone canvas
  const cDay = document.createElement('canvas')
  cDay.width = W
  cDay.height = H
  const gd = cDay.getContext('2d')!

  // Night emissive window-grid canvas
  const cEm = document.createElement('canvas')
  cEm.width = W
  cEm.height = H
  const ge = cEm.getContext('2d')!
  ge.fillStyle = '#000000'
  ge.fillRect(0, 0, W, H)

  // Night architectural base gradient
  const bgN = gn.createLinearGradient(0, 0, 0, H)
  const bgD = gd.createLinearGradient(0, 0, 0, H)
  if (style === 'artdeco') {
    bgN.addColorStop(0, '#8f8b85')
    bgN.addColorStop(0.5, '#68676a')
    bgN.addColorStop(1, '#3b3f4c')

    bgD.addColorStop(0, '#eee9df')
    bgD.addColorStop(0.5, '#d8d2c6')
    bgD.addColorStop(1, '#b6b0a6')
  } else if (style === 'modernGlass') {
    bgN.addColorStop(0, '#3a5c84')
    bgN.addColorStop(0.5, '#223a58')
    bgN.addColorStop(1, '#121f35')

    bgD.addColorStop(0, '#9bd0f7')
    bgD.addColorStop(0.45, '#68a4d8')
    bgD.addColorStop(1, '#4b7eb0')
  } else if (style === 'cityHall') {
    bgN.addColorStop(0, '#dbd4c8')
    bgN.addColorStop(0.55, '#bfb6a7')
    bgN.addColorStop(1, '#8d8578')

    bgD.addColorStop(0, '#faf6ee')
    bgD.addColorStop(0.55, '#ebe4d6')
    bgD.addColorStop(1, '#cfc6b6')
  } else if (style === 'warmBronze') {
    bgN.addColorStop(0, '#6a584c')
    bgN.addColorStop(0.5, '#463a35')
    bgN.addColorStop(1, '#262022')

    bgD.addColorStop(0, '#d8c2a8')
    bgD.addColorStop(0.5, '#b69c82')
    bgD.addColorStop(1, '#8c7662')
  } else {
    bgN.addColorStop(0, '#445d7c')
    bgN.addColorStop(0.5, '#293b54')
    bgN.addColorStop(1, '#162133')

    bgD.addColorStop(0, '#a6c6e4')
    bgD.addColorStop(0.5, '#789cc0')
    bgD.addColorStop(1, '#58789a')
  }
  gn.fillStyle = bgN
  gn.fillRect(0, 0, W, H)
  gd.fillStyle = bgD
  gd.fillRect(0, 0, W, H)

  const cols = style === 'cityHall' ? 8 : style === 'artdeco' ? 12 : 10
  const rows = style === 'cityHall' ? 22 : 34
  const padX = style === 'cityHall' ? 10 : 6
  const padY = 8
  const cellW = (W - padX * 2) / cols
  const cellH = (H - padY * 2) / rows

  // Vertical mullions / pilasters
  gn.fillStyle = style === 'cityHall' ? 'rgba(255,252,245,0.28)' : 'rgba(255,255,255,0.1)'
  gd.fillStyle = style === 'cityHall' ? 'rgba(255,255,255,0.52)' : 'rgba(235,246,255,0.34)'
  for (let c = 0; c <= cols; c++) {
    const x = padX + c * cellW
    gn.fillRect(x - 1.2, 0, 2.4, H)
    gd.fillRect(x - 1.2, 0, 2.4, H)
  }

  // Horizontal spandrels
  gn.fillStyle = style === 'cityHall' ? 'rgba(110,100,88,0.22)' : 'rgba(10,16,28,0.42)'
  gd.fillStyle = style === 'cityHall' ? 'rgba(150,140,126,0.26)' : 'rgba(72,96,126,0.28)'
  for (let r = 0; r < rows; r++) {
    const y = padY + r * cellH
    gn.fillRect(0, y + cellH * 0.72, W, cellH * 0.28)
    gd.fillRect(0, y + cellH * 0.74, W, cellH * 0.26)
  }

  // Window panes
  for (let r = 0; r < rows; r++) {
    const floorLitBias = rnd() < 0.26 ? 0.72 : rnd() < 0.55 ? 0.44 : 0.18
    const isMechanicalFloor = style !== 'cityHall' && (r === 8 || r === 20)
    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 2.2
      const wy = padY + r * cellH + 1.8
      const ww = cellW - 4.4
      const wh = cellH * 0.62

      // Unlit night glass
      gn.fillStyle = style === 'cityHall' ? '#494d58' : '#142238'
      gn.fillRect(wx, wy, ww, wh)

      // Sunlit reflective day glass (blue-silver-gold sky reflection variety!)
      const dayRef = rnd()
      if (style === 'cityHall') {
        gd.fillStyle = dayRef < 0.5 ? '#5d6c7e' : '#738598'
      } else if (style === 'warmBronze') {
        gd.fillStyle = dayRef < 0.3 ? '#d8c09c' : dayRef < 0.7 ? '#7f93a8' : '#a89680'
      } else if (style === 'artdeco') {
        gd.fillStyle = dayRef < 0.35 ? '#86a6c4' : dayRef < 0.75 ? '#6d8aa8' : '#b8c8d8'
      } else {
        gd.fillStyle = dayRef < 0.28 ? '#cfe8ff' : dayRef < 0.65 ? '#6ea6da' : '#4f82b5'
      }
      gd.fillRect(wx, wy, ww, wh)

      if (isMechanicalFloor) continue

      const litProb = style === 'cityHall' ? floorLitBias * 0.68 : floorLitBias
      if (rnd() < litProb) {
        const tone = rnd()
        let col = '#ffd87a'
        let emCol = '#ffbe42'
        if (tone < 0.25) {
          col = '#fff6d8'
          emCol = '#ffe599'
        } else if (tone < 0.55) {
          col = '#ffca66'
          emCol = '#ffaa33'
        } else if (tone < 0.75) {
          col = '#ffd2a8'
          emCol = '#ff9855'
        } else if (tone < 0.9) {
          col = '#d4eeff'
          emCol = '#93d2ff'
        } else {
          col = '#ffe1f2'
          emCol = '#ff9fd8'
        }

        const wg = gn.createLinearGradient(wx, wy, wx, wy + wh)
        wg.addColorStop(0, col)
        wg.addColorStop(1, emCol)
        gn.fillStyle = wg
        gn.fillRect(wx, wy, ww, wh)

        const bright = 0.6 + rnd() * 0.4
        ge.globalAlpha = bright
        ge.fillStyle = emCol
        ge.fillRect(wx, wy, ww, wh)
        ge.globalAlpha = 1
      }
    }
  }

  // Sunlit diagonal glass reflection sweep on day texture
  const sheen = gd.createLinearGradient(0, 0, W, H * 0.85)
  sheen.addColorStop(0, 'rgba(255,252,240,0.34)')
  sheen.addColorStop(0.28, 'rgba(255,255,255,0.06)')
  sheen.addColorStop(0.58, 'rgba(255,232,188,0.18)')
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  gd.fillStyle = sheen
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
 * Dedicated Art Deco fluted limestone + vertical recessed window strip texture for LA City Hall's upper shaft.
 */
function makeCityHallShaftTextures(): { dayMap: THREE.CanvasTexture; nightMap: THREE.CanvasTexture } {
  const W = 256
  const H = 512

  const render = (isDay: boolean) => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d')!

    const base = ctx.createLinearGradient(0, 0, 0, H)
    if (isDay) {
      base.addColorStop(0, '#fcf8f0')
      base.addColorStop(0.55, '#ece5d8')
      base.addColorStop(1, '#d2c9b9')
    } else {
      base.addColorStop(0, '#f2ebe0')
      base.addColorStop(0.55, '#d8cfc0')
      base.addColorStop(1, '#aca395')
    }
    ctx.fillStyle = base
    ctx.fillRect(0, 0, W, H)

    // 5 crisp Art Deco vertical recessed window bays separated by fluted limestone ribs
    const bays = 5
    const margin = 24
    const bayW = (W - margin * 2) / bays
    for (let b = 0; b < bays; b++) {
      const bx = margin + b * bayW + 6
      const bw = bayW - 12

      // Recessed dark window channel
      ctx.fillStyle = isDay ? '#566474' : '#2a2e3e'
      ctx.fillRect(bx, 34, bw, H - 56)

      // Horizontal floor spandrels inside each bay
      const floors = 14
      const fh = (H - 56) / floors
      for (let f = 0; f < floors; f++) {
        const fy = 34 + f * fh
        // Subtle warm lit office window at night or reflective glass in day
        if (!isDay && (f + b * 3) % 3 !== 0) {
          ctx.fillStyle = (f + b) % 2 === 0 ? 'rgba(255, 226, 154, 0.72)' : 'rgba(255, 198, 118, 0.56)'
          ctx.fillRect(bx + 2, fy + 3, bw - 4, fh * 0.54)
        } else if (isDay) {
          ctx.fillStyle = 'rgba(165, 195, 224, 0.55)'
          ctx.fillRect(bx + 2, fy + 3, bw - 4, fh * 0.54)
        }
        // Carved stone spandrel divider
        ctx.fillStyle = isDay ? '#d8d0c2' : '#9c9488'
        ctx.fillRect(bx, fy + fh * 0.66, bw, fh * 0.34)
      }

      // Highlighted vertical stone rib edge
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)'
      ctx.fillRect(bx - 4, 14, 3, H - 24)
    }

    // Art Deco top cornice band & arched frieze
    ctx.fillStyle = isDay ? '#dfd7c8' : '#b2a99c'
    ctx.fillRect(0, 0, W, 24)
    ctx.fillStyle = 'rgba(80, 72, 64, 0.3)'
    ctx.fillRect(0, 24, W, 4)

    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }

  return { dayMap: render(true), nightMap: render(false) }
}

function makePalmFrondTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, W, H)

  const baseX = W * 0.5
  const baseY = H * 0.94

  ctx.strokeStyle = '#486634'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(baseX, baseY)
  ctx.lineTo(baseX, H * 0.44)
  ctx.stroke()

  const leafletCount = 25
  for (let i = 0; i < leafletCount; i++) {
    const t = i / (leafletCount - 1)
    const ang = -Math.PI * 0.88 + t * Math.PI * 0.76
    const centerBoost = 1 - Math.abs(t - 0.5) * 0.48
    const len = (90 + centerBoost * 58) * (0.94 + ((i * 37) % 10) * 0.012)
    const cx = baseX
    const cy = H * 0.56
    const tipX = cx + Math.cos(ang) * len
    const tipY = cy + Math.sin(ang) * len
    const ctrlX = cx + Math.cos(ang) * len * 0.52
    const ctrlY = cy + Math.sin(ang) * len * 0.52 - 11

    const grad = ctx.createLinearGradient(cx, cy, tipX, tipY)
    grad.addColorStop(0, '#2c4c26')
    grad.addColorStop(0.52, '#487434')
    grad.addColorStop(1, '#7ba448')
    ctx.strokeStyle = grad
    ctx.lineWidth = 6.2 - Math.abs(t - 0.5) * 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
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

  ctx.fillStyle = '#232734'
  ctx.fillRect(0, 0, W, H)

  const rnd = mulberry32(110)
  for (let i = 0; i < 600; i++) {
    const v = 28 + Math.floor(rnd() * 22)
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 8})`
    ctx.fillRect(rnd() * W, rnd() * H, 2, 2)
  }

  ctx.fillStyle = 'rgba(235, 224, 196, 0.48)'
  ctx.fillRect(14, 0, 3.5, H)
  ctx.fillRect(W - 18, 0, 3.5, H)

  ctx.fillStyle = 'rgba(245, 190, 65, 0.65)'
  ctx.fillRect(W * 0.5 - 4.5, 0, 2.5, H)
  ctx.fillRect(W * 0.5 + 2, 0, 2.5, H)

  ctx.fillStyle = 'rgba(225, 232, 245, 0.36)'
  for (let y = 12; y < H; y += 36) {
    ctx.fillRect(W * 0.27, y, 2.5, 18)
    ctx.fillRect(W * 0.73, y, 2.5, 18)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 16)
  tex.anisotropy = 4
  return tex
}

interface PhaseTheme {
  top: number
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
  snowCapAlpha: number
  basinBase: number
  basinMist: number
  basinLights: number
  celestialOp: number
  sunMode: number
  fireworksActive: boolean
  freewayGlow: number
}

const THEMES: Record<SkyPhase, PhaseTheme> = {
  night: {
    top: 0x05081a,
    mid: 0x131a40,
    horizon: 0x3f2656,
    horizonGlow: 0xde784c,
    fog: 0x181736,
    fogDensity: 0.0042,
    stars: 0.95,
    cloudAlpha: 0.22,
    cloudTint: 0x22264d,
    cloudHighlight: 0x7a5fa0,
    keyColor: 0x92b8ff,
    keyInt: 1.05,
    fillColor: 0xffa05c,
    fillInt: 0.98,
    rimColor: 0xffca7a,
    rimInt: 1.2,
    hemiSky: 0x4f64ad,
    hemiGround: 0x2c1d3d,
    hemiInt: 0.88,
    windowEmissive: 1.5,
    isDayMode: false,
    crownGlow: 1.0,
    spotlightAlpha: 0.3,
    mountainFar: 0x1b2048,
    mountainNear: 0x25244f,
    snowCapAlpha: 0.06,
    basinBase: 0x0e1022,
    basinMist: 0x3a254e,
    basinLights: 1.0,
    celestialOp: 0.9,
    sunMode: 0,
    fireworksActive: true,
    freewayGlow: 1.0,
  },
  dusk: {
    top: 0x141744,
    mid: 0x5c2f6b,
    horizon: 0xeb844c,
    horizonGlow: 0xffc268,
    fog: 0x422a52,
    fogDensity: 0.0036,
    stars: 0.55,
    cloudAlpha: 0.48,
    cloudTint: 0x6b3a6e,
    cloudHighlight: 0xffb36c,
    keyColor: 0xffa86a,
    keyInt: 1.65,
    fillColor: 0x8878d8,
    fillInt: 0.85,
    rimColor: 0xffcf82,
    rimInt: 1.45,
    hemiSky: 0xc97b9e,
    hemiGround: 0x3b2546,
    hemiInt: 1.05,
    windowEmissive: 1.3,
    isDayMode: false,
    crownGlow: 0.9,
    spotlightAlpha: 0.22,
    mountainFar: 0x423069,
    mountainNear: 0x523772,
    snowCapAlpha: 0.2,
    basinBase: 0x231a34,
    basinMist: 0x7a4864,
    basinLights: 0.82,
    celestialOp: 0.86,
    sunMode: 0.55,
    fireworksActive: true,
    freewayGlow: 0.9,
  },
  dawn: {
    top: 0x253e78,
    mid: 0x8f5b8a,
    horizon: 0xf7b279,
    horizonGlow: 0xffe0a3,
    fog: 0x765e82,
    fogDensity: 0.0032,
    stars: 0.28,
    cloudAlpha: 0.55,
    cloudTint: 0x99708e,
    cloudHighlight: 0xffd7a6,
    keyColor: 0xffc996,
    keyInt: 1.75,
    fillColor: 0x8db6e8,
    fillInt: 0.9,
    rimColor: 0xffe2a8,
    rimInt: 1.25,
    hemiSky: 0xebb0b5,
    hemiGround: 0x584664,
    hemiInt: 1.15,
    windowEmissive: 0.58,
    isDayMode: false,
    crownGlow: 0.48,
    spotlightAlpha: 0.06,
    mountainFar: 0x625a8a,
    mountainNear: 0x706290,
    snowCapAlpha: 0.48,
    basinBase: 0x443d58,
    basinMist: 0xb68a98,
    basinLights: 0.35,
    celestialOp: 0.75,
    sunMode: 0.8,
    fireworksActive: false,
    freewayGlow: 0.45,
  },
  day: {
    top: 0x2268b8,
    mid: 0x69aee8,
    horizon: 0xfce7c8,
    horizonGlow: 0xfff6df,
    fog: 0xb2cfe8,
    fogDensity: 0.0026,
    stars: 0.0,
    cloudAlpha: 0.7,
    cloudTint: 0xe8f1fc,
    cloudHighlight: 0xfff8e4,
    keyColor: 0xfff2d8,
    keyInt: 2.3,
    fillColor: 0x86bcf2,
    fillInt: 1.05,
    rimColor: 0xffe0a2,
    rimInt: 1.15,
    hemiSky: 0xa4d4ff,
    hemiGround: 0x7b7888,
    hemiInt: 1.4,
    windowEmissive: 0.0,
    isDayMode: true,
    crownGlow: 0.22,
    spotlightAlpha: 0.0,
    mountainFar: 0x6c88b8,
    mountainNear: 0x5872a4,
    snowCapAlpha: 0.94,
    basinBase: 0x7b8896,
    basinMist: 0xd8e2ea,
    basinLights: 0.0,
    celestialOp: 0.84,
    sunMode: 1.0,
    fireworksActive: false,
    freewayGlow: 0.2,
  },
}

const FIREWORK_PALETTES: Array<[number, number]> = [
  [0xffe384, 0xff9f38], // Champagne Gold Willow
  [0xff74cc, 0xffd6f0], // Grand Park Rose-Magenta
  [0x66e8ff, 0xd0f7ff], // Pacific Cyan
  [0xc096ff, 0xf2d8ff], // Twilight Violet
  [0xff8566, 0xffe494], // Sunset Coral-Gold
  [0x78f5bc, 0xdcffec], // Emerald Spark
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35))
    const initW = container.clientWidth || window.innerWidth
    const initH = Math.max(1, container.clientHeight || window.innerHeight)
    renderer.setSize(initW, initH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x181736, 0.0042)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 950)
    camera.position.set(-4.5, 16.5, 90)
    camera.lookAt(0, 18.5, -10)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    // Shared luminous textures
    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 250, 224, 1)'],
        [0.24, 'rgba(255, 206, 102, 0.78)'],
        [0.58, 'rgba(255, 146, 52, 0.22)'],
        [1, 'rgba(255, 120, 40, 0)'],
      ]),
    )
    const rubyGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 224, 228, 1)'],
        [0.26, 'rgba(255, 68, 92, 0.82)'],
        [0.6, 'rgba(215, 24, 58, 0.22)'],
        [1, 'rgba(180, 10, 40, 0)'],
      ]),
    )
    const coolGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 255, 255, 1)'],
        [0.25, 'rgba(215, 238, 255, 0.74)'],
        [0.58, 'rgba(145, 200, 255, 0.2)'],
        [1, 'rgba(110, 175, 255, 0)'],
      ]),
    )
    const sparkTex = trackTex(
      makeRadialTexture(
        [
          [0, 'rgba(255, 255, 255, 1)'],
          [0.32, 'rgba(255, 250, 230, 0.86)'],
          [0.7, 'rgba(255, 220, 160, 0.24)'],
          [1, 'rgba(255, 200, 120, 0)'],
        ],
        64,
      ),
    )
    const headRibbonTex = trackTex(
      makeStreakTexture('rgba(255, 252, 225, 0.95)', 'rgba(255, 206, 100, 0.58)', 'rgba(255, 150, 40, 0)'),
    )
    const tailRibbonTex = trackTex(
      makeStreakTexture('rgba(255, 210, 218, 0.95)', 'rgba(255, 58, 86, 0.62)', 'rgba(200, 16, 48, 0)'),
    )
    const softMoonTex = trackTex(makeSoftMoonTexture())

    // =========================================================================
    // 1. SKY DOME (California Sunset / Twilight / Midnight / Sunlit Day + Clouds)
    // =========================================================================
    const skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(0x05081a) },
      uMidColor: { value: new THREE.Color(0x131a40) },
      uHorizonColor: { value: new THREE.Color(0x3f2656) },
      uHorizonGlow: { value: new THREE.Color(0xde784c) },
      uCloudAlpha: { value: 0.22 },
      uCloudTint: { value: new THREE.Color(0x22264d) },
      uCloudHighlight: { value: new THREE.Color(0x7a5fa0) },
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
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = p * 2.03 + vec2(13.1, 7.7);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
          col = mix(col, uTopColor, smoothstep(0.30, 0.85, h));

          float horizBand = exp(-pow(h * 7.8, 2.0)) * smoothstep(-0.2, 0.65, -vDir.z);
          col = mix(col, uHorizonGlow, horizBand * 0.42);

          if (uCloudAlpha > 0.01 && h > 0.06 && h < 0.78) {
            vec2 uv = vec2(vDir.x / (h + 0.32), vDir.z / (h + 0.32)) * 1.15;
            uv.x += uTime * 0.016;
            float n = fbm(uv * 1.35);
            float n2 = fbm(uv * 2.4 - vec2(uTime * 0.008, 2.1));
            float cloud = smoothstep(0.47, 0.78, n * 0.72 + n2 * 0.35);
            float fade = smoothstep(0.06, 0.22, h) * (1.0 - smoothstep(0.55, 0.78, h));
            float rim = smoothstep(0.42, 0.78, n2);
            vec3 cCol = mix(uCloudTint, uCloudHighlight, rim * 0.82);
            col = mix(col, cCol, cloud * fade * uCloudAlpha);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(460, 28, 20), skyMat))

    // Twinkling stars
    const STAR_COUNT = isAndroid ? 420 : 750
    const starGeo = new THREE.BufferGeometry()
    const starPos = new Float32Array(STAR_COUNT * 3)
    const starCol = new Float32Array(STAR_COUNT * 3)
    const starRnd = mulberry32(2026)
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.14 + starRnd() * 0.86)
      const r = 390
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi)
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      const tint = starRnd()
      const c =
        tint < 0.25
          ? new THREE.Color(0xffe7a8)
          : tint < 0.55
            ? new THREE.Color(0xcce2ff)
            : new THREE.Color(0xffffff)
      starCol[i * 3] = c.r
      starCol[i * 3 + 1] = c.g
      starCol[i * 3 + 2] = c.b
    }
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

    // Soft textured Moon (Night) / Warm California Sun (Day/Dusk/Dawn)
    const celestialHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const celestialHalo = new THREE.Sprite(celestialHaloMat)
    celestialHalo.position.set(-54, 74, -242)
    celestialHalo.scale.set(95, 95, 1)
    scene.add(celestialHalo)

    const celestialSpriteMat = new THREE.SpriteMaterial({
      map: softMoonTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    })
    const celestialSprite = new THREE.Sprite(celestialSpriteMat)
    celestialSprite.position.set(-54, 74, -236)
    celestialSprite.scale.set(17, 17, 1)
    scene.add(celestialSprite)

    // =========================================================================
    // 2. WARM-VS-COOL 3-POINT PIXAR LIGHTING
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(0x4f64ad, 0x2c1d3d, 0.88)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0x92b8ff, 1.05)
    keyLight.position.set(-65, 95, 55)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xffa05c, 0.98)
    fillLight.position.set(70, 42, 48)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xffca7a, 1.2)
    rimLight.position.set(12, 55, -80)
    scene.add(rimLight)

    // =========================================================================
    // 3. DISTANT SAN GABRIEL MOUNTAINS (Painterly Multi-Ridge + Snow-Dusted Crests)
    // =========================================================================
    function buildMountainRange(
      zPos: number,
      width: number,
      baseY: number,
      peakScale: number,
      seed: number,
      withSnow: boolean,
    ): { mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; snowMesh?: THREE.Mesh; snowMat?: THREE.MeshLambertMaterial } {
      const segX = 88
      const segZ = 12
      const geo = new THREE.PlaneGeometry(width, 48, segX, segZ)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position
      const rnd = mulberry32(seed)
      const ph1 = rnd() * 6.28
      const ph2 = rnd() * 6.28
      const ph3 = rnd() * 6.28

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i)
        const vz = pos.getZ(i)
        const nx = vx / (width * 0.5)
        const nz = (vz + 24) / 48
        const ridgeEnv = Math.sin(nz * Math.PI)
        const edgeFade = 1 - Math.pow(Math.abs(nx), 2.5) * 0.35
        // Layered San Gabriel silhouettes with natural peaks & saddles
        const broad = 0.42 + Math.sin(nx * 2.8 + ph1) * 0.24 + Math.cos(nx * 5.4 + ph2) * 0.22
        const crags =
          Math.abs(Math.sin(nx * 9.5 + ph3)) * 0.16 +
          Math.cos(nx * 18.0 + vz * 0.12) * 0.055 +
          Math.sin(nx * 29.0 - vz * 0.08) * 0.025
        const h = Math.max(0, (broad + crags) * peakScale * ridgeEnv * edgeFade)
        pos.setY(i, baseY + h)
      }
      geo.computeVertexNormals()

      const mat = new THREE.MeshLambertMaterial({
        color: 0x1b2048,
        flatShading: true,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.z = zPos
      scene.add(mesh)

      if (!withSnow) return { mesh, mat }

      // Snow-dusted upper crest cap (only along highest jagged ridges!)
      const snowGeo = geo.clone()
      const sPos = snowGeo.attributes.position
      const snowLine = baseY + peakScale * 0.66
      for (let i = 0; i < sPos.count; i++) {
        const sx = sPos.getX(i)
        const sy = sPos.getY(i)
        const jitter = Math.sin(sx * 0.18) * 1.4 + Math.cos(sx * 0.37) * 0.8
        if (sy < snowLine + jitter) {
          sPos.setY(i, sy - 2.6)
        } else {
          sPos.setY(i, sy + 0.14)
        }
      }
      snowGeo.computeVertexNormals()
      const snowMat = new THREE.MeshLambertMaterial({
        color: 0xf6faff,
        emissive: 0x3b4d68,
        emissiveIntensity: 0.12,
        flatShading: true,
        transparent: true,
        opacity: 0.06,
      })
      const snowMesh = new THREE.Mesh(snowGeo, snowMat)
      snowMesh.position.z = zPos + 0.25
      scene.add(snowMesh)

      return { mesh, mat, snowMesh, snowMat }
    }

    const sanGabrielFar = buildMountainRange(-132, 360, -14, 34, 801, true)
    const sanGabrielNear = buildMountainRange(-96, 320, -14, 20, 809, false)

    // =========================================================================
    // 3B. TWINKLING LA BASIN CITY-LIGHTS CARPET + ATMOSPHERIC HORIZON MIST
    // =========================================================================
    const basinUniforms = {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(0x0e1022) },
      uMistColor: { value: new THREE.Color(0x3a254e) },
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

        void main() {
          vec2 p = vWorldPos.xz;
          // Soft receding distance mist so ground melts seamlessly into foothills & horizon
          float distZ = clamp((-p.y - 10.0) / 115.0, 0.0, 1.0);
          float edgeX = smoothstep(55.0, 155.0, abs(p.x));
          float mistAmt = clamp(distZ * 0.88 + edgeX * 0.35, 0.0, 1.0);
          vec3 col = mix(uBaseColor, uMistColor, mistAmt);

          // Subtle daytime boulevard / urban block texture variation
          vec2 blockId = floor(p * 0.16);
          float blockShade = (hash(blockId) - 0.5) * 0.08;
          col += blockShade * (1.0 - mistAmt);

          // Twinkling LA Basin street-grid & sparkling city lights carpet (night / dusk / dawn)
          if (uLightStrength > 0.02) {
            // Major glowing boulevard avenues (grid lines)
            vec2 gUv = abs(fract(p * 0.085) - 0.5);
            float roadX = smoothstep(0.06, 0.0, gUv.x);
            float roadZ = smoothstep(0.06, 0.0, gUv.y);
            float roads = max(roadX, roadZ);

            // Fine twinkling city light clusters
            vec2 cell = floor(p * 0.65);
            vec2 f = fract(p * 0.65) - 0.5;
            float r = hash(cell);
            float sparkle = 0.0;
            if (r > 0.68) {
              float d = length(f);
              float tw = 0.65 + 0.35 * sin(uTime * (2.2 + r * 4.5) + r * 62.8);
              sparkle = smoothstep(0.28, 0.02, d) * tw;
            }

            vec3 lightCol = r > 0.90
              ? vec3(1.0, 0.42, 0.48)
              : r > 0.80
                ? vec3(0.75, 0.88, 1.0)
                : vec3(1.0, 0.82, 0.46);

            float fadeNear = smoothstep(32.0, -5.0, p.y);
            float fadeFar = 1.0 - smoothstep(-25.0, -118.0, p.y);
            float basinMask = fadeNear * fadeFar * uLightStrength;

            col += vec3(1.0, 0.72, 0.38) * roads * 0.22 * basinMask;
            col += lightCol * sparkle * 0.95 * basinMask;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(380, 260), basinMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -14, -22)
    scene.add(ground)

    // Soft atmospheric horizon mist sprites hugging the foothills
    const horizonMistSprites: THREE.Sprite[] = []
    for (const [mx, my, mz, sx, sy] of [
      [-65, -2, -78, 130, 34],
      [0, -1, -82, 165, 36],
      [65, -2, -78, 130, 34],
    ] as const) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0x624478,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      sp.position.set(mx, my, mz)
      sp.scale.set(sx, sy, 1)
      scene.add(sp)
      horizonMistSprites.push(sp)
    }

    // =========================================================================
    // 4. DOWNTOWN LA SKYLINE (Wings Framing Airy Center for Polaroid Photos!)
    // =========================================================================
    interface ManagedTowerMat {
      mat: THREE.MeshStandardMaterial
      nightMap: THREE.CanvasTexture
      dayMap: THREE.CanvasTexture
      nightTint: number
      dayTint: number
    }
    const managedTowerMats: ManagedTowerMat[] = []

    const texArtDeco = makeWindowGridTextures('artdeco', 101)
    const texModernGlass = makeWindowGridTextures('modernGlass', 202)
    const texCityHall = makeWindowGridTextures('cityHall', 303)
    const texWarmBronze = makeWindowGridTextures('warmBronze', 404)
    const texSlateBlue = makeWindowGridTextures('slateBlue', 505)
    for (const set of [texArtDeco, texModernGlass, texCityHall, texWarmBronze, texSlateBlue]) {
      trackTex(set.nightMap)
      trackTex(set.dayMap)
      trackTex(set.emissiveMap)
    }

    const uvRnd = mulberry32(7712)
    function makeTowerMaterial(
      set: TowerTextureSet,
      nightTint: number,
      dayTint: number,
      roughness = 0.34,
      metalness = 0.45,
      repX = 1,
      repY = 1,
    ): THREE.MeshStandardMaterial {
      const offX = uvRnd()
      const offY = uvRnd()

      const nm = set.nightMap.clone()
      nm.needsUpdate = true
      nm.repeat.set(repX, repY)
      nm.offset.set(offX, offY)
      trackTex(nm)

      const dm = set.dayMap.clone()
      dm.needsUpdate = true
      dm.repeat.set(repX, repY)
      dm.offset.set(offX, offY)
      trackTex(dm)

      const em = set.emissiveMap.clone()
      em.needsUpdate = true
      em.repeat.set(repX, repY)
      em.offset.set(offX, offY)
      trackTex(em)

      const mat = new THREE.MeshStandardMaterial({
        color: nightTint,
        map: nm,
        emissive: 0xffe4b5,
        emissiveMap: em,
        emissiveIntensity: 1.5,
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
    // LANDMARK 1: U.S. BANK TOWER (Right Hero Wing — Stepped Art Deco Cylinder + Glowing Crown)
    // -------------------------------------------------------------------------
    const usBankGroup = new THREE.Group()
    usBankGroup.position.set(25, 0, -16)
    skylineGroup.add(usBankGroup)

    const usBankMat = makeTowerMaterial(texArtDeco, 0xd8d4cc, 0xf2eee6, 0.36, 0.38, 3, 2.4)
    const usBankTrimMat = new THREE.MeshStandardMaterial({
      color: 0xe8e2d8,
      roughness: 0.42,
      metalness: 0.32,
    })

    const usTiers: Array<[number, number, number]> = [
      [5.4, 20, 10],
      [4.45, 13, 26.5],
      [3.55, 9.5, 37.75],
      [2.75, 6.2, 45.6],
    ]
    for (const [rad, h, cy] of usTiers) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.03, h, 12), usBankMat)
      body.position.y = cy
      usBankGroup.add(body)

      const ledge = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.05, rad * 1.05, 0.45, 12), usBankTrimMat)
      ledge.position.y = cy + h * 0.5
      usBankGroup.add(ledge)
    }

    const crownBaseY = 49.0
    const usCrownGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: 0xffdf9a,
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.15,
    })
    const crownRing = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.75, 3.0, 16, 1, true), usCrownGlassMat)
    crownRing.position.y = crownBaseY + 1.5
    usBankGroup.add(crownRing)

    const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 0.4, 16), usBankTrimMat)
    crownCap.position.y = crownBaseY + 3.05
    usBankGroup.add(crownCap)

    const crownRibGeo = new THREE.BoxGeometry(0.24, 3.4, 0.32)
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2
      const rib = new THREE.Mesh(crownRibGeo, usBankTrimMat)
      rib.position.set(Math.cos(ang) * 2.68, crownBaseY + 1.55, Math.sin(ang) * 2.68)
      rib.rotation.y = -ang
      usBankGroup.add(rib)
    }

    const usCrownGlowMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xfff0c2,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const usCrownGlow = new THREE.Sprite(usCrownGlowMat)
    usCrownGlow.position.set(0, crownBaseY + 1.8, 0)
    usCrownGlow.scale.set(15.5, 11.5, 1)
    usBankGroup.add(usCrownGlow)

    // -------------------------------------------------------------------------
    // LANDMARK 2: WILSHIRE GRAND CENTER (Left Hero Wing — Curved Glass Sail + LED Crest + Spire)
    // -------------------------------------------------------------------------
    const wilshireGroup = new THREE.Group()
    wilshireGroup.position.set(-25, 0, -15)
    skylineGroup.add(wilshireGroup)

    const wilshireMat = makeTowerMaterial(texModernGlass, 0xb8dcf7, 0xd8eefc, 0.2, 0.68, 2.2, 2.8)
    const sailGeo = new THREE.BoxGeometry(8.2, 46, 5.2, 8, 18, 4)
    const sAttr = sailGeo.attributes.position
    for (let i = 0; i < sAttr.count; i++) {
      const x = sAttr.getX(i)
      const y = sAttr.getY(i)
      const z = sAttr.getZ(i)
      const ny = (y + 23) / 46
      const taperX = 1 - Math.pow(ny, 2.2) * 0.24
      const taperZ = 1 - Math.pow(ny, 1.8) * 0.36
      const sailCurveX = Math.sin(ny * Math.PI * 0.85) * 0.75
      const roofArch = ny > 0.78 ? ((x / 4.1) * 1.6 + Math.cos((x / 4.1) * 1.2) * 1.4) * ((ny - 0.78) / 0.22) : 0
      sAttr.setXYZ(i, x * taperX + sailCurveX, y + 23 + roofArch, z * taperZ)
    }
    sailGeo.computeVertexNormals()
    wilshireGroup.add(new THREE.Mesh(sailGeo, wilshireMat))

    const ledCrestMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      toneMapped: false,
    })
    const crestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.6, 45.6, 1.8),
      new THREE.Vector3(0.0, 48.0, 1.8),
      new THREE.Vector3(3.4, 48.6, 1.7),
      new THREE.Vector3(3.4, 48.6, -1.7),
      new THREE.Vector3(0.0, 48.0, -1.8),
      new THREE.Vector3(-2.6, 45.6, -1.8),
    ])
    wilshireGroup.add(new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 28, 0.3, 8, false), ledCrestMat))

    const wilshireCrestGlowMat = new THREE.SpriteMaterial({
      map: coolGlowTex,
      color: 0xffc857,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const wilshireCrestGlow = new THREE.Sprite(wilshireCrestGlowMat)
    wilshireCrestGlow.position.set(1.2, 48.2, 0)
    wilshireCrestGlow.scale.set(14, 7.0, 1)
    wilshireGroup.add(wilshireCrestGlow)

    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: 0xaad8ff,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.65,
    })
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.36, 13.5, 10), spireMat)
    spire.position.set(2.8, 55.0, 0)
    wilshireGroup.add(spire)

    const spireBeaconMat = new THREE.SpriteMaterial({
      map: rubyGlowTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const spireBeacon = new THREE.Sprite(spireBeaconMat)
    spireBeacon.position.set(2.8, 61.9, 0)
    spireBeacon.scale.set(3.8, 3.8, 1)
    wilshireGroup.add(spireBeacon)

    // -------------------------------------------------------------------------
    // LANDMARK 3: LA CITY HALL (Art Deco Fluted Shaft, Colonnade Deck, Stepped Pyramid + Grand Park Wash)
    // -------------------------------------------------------------------------
    const cityHallGroup = new THREE.Group()
    cityHallGroup.position.set(13.2, 0, -6)
    skylineGroup.add(cityHallGroup)

    const cityHallBaseMat = makeTowerMaterial(texCityHall, 0xf2ece2, 0xfaf6ee, 0.45, 0.12, 1.5, 1.4)
    const chShaftTex = makeCityHallShaftTextures()
    trackTex(chShaftTex.dayMap)
    trackTex(chShaftTex.nightMap)

    const cityHallShaftMat = new THREE.MeshStandardMaterial({
      color: 0xf8f3ea,
      map: chShaftTex.nightMap,
      emissive: 0xff6ec7,
      emissiveIntensity: 0.38,
      roughness: 0.44,
      metalness: 0.1,
    })
    const cityHallStoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf6efe3,
      emissive: 0xff6ec7,
      emissiveIntensity: 0.42,
      roughness: 0.4,
      metalness: 0.12,
    })

    // Civic plinth base + mid terrace
    const chBase = new THREE.Mesh(new THREE.BoxGeometry(8.2, 6.2, 6.0), cityHallBaseMat)
    chBase.position.y = 3.1
    cityHallGroup.add(chBase)

    const chBaseCornice = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.42, 6.3), cityHallStoneTrimMat)
    chBaseCornice.position.y = 6.3
    cityHallGroup.add(chBaseCornice)

    const chMid = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.0, 4.8), cityHallBaseMat)
    chMid.position.y = 8.9
    cityHallGroup.add(chMid)

    const chMidCornice = new THREE.Mesh(new THREE.BoxGeometry(5.95, 0.45, 5.15), cityHallStoneTrimMat)
    chMidCornice.position.y = 11.5
    cityHallGroup.add(chMidCornice)

    // Iconic fluted Art Deco tower shaft with recessed vertical window strips!
    const chShaft = new THREE.Mesh(new THREE.BoxGeometry(3.8, 11.4, 3.8), cityHallShaftMat)
    chShaft.position.y = 17.3
    cityHallGroup.add(chShaft)

    // 4 sculpted 3D corner pilasters & central vertical ribs along the shaft
    const pilasterGeo = new THREE.BoxGeometry(0.32, 11.5, 0.32)
    for (const sx of [-1.88, 1.88]) {
      for (const sz of [-1.88, 1.88]) {
        const pil = new THREE.Mesh(pilasterGeo, cityHallStoneTrimMat)
        pil.position.set(sx, 17.3, sz)
        cityHallGroup.add(pil)
      }
    }

    // Observation deck colonnade (27th floor perimeter columns + dark recessed gallery)
    const chDeckFloor = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.5, 4.25), cityHallStoneTrimMat)
    chDeckFloor.position.y = 23.15
    cityHallGroup.add(chDeckFloor)

    const chDeckCore = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 1.35, 3.0),
      new THREE.MeshStandardMaterial({ color: 0x2c3040, emissive: 0xffd280, emissiveIntensity: 0.45, roughness: 0.5 }),
    )
    chDeckCore.position.y = 24.0
    cityHallGroup.add(chDeckCore)

    const colGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.4, 6)
    const colOffsets = [-1.75, -0.6, 0.6, 1.75]
    for (const o of colOffsets) {
      for (const side of [-1.75, 1.75]) {
        const c1 = new THREE.Mesh(colGeo, cityHallStoneTrimMat)
        c1.position.set(o, 24.0, side)
        cityHallGroup.add(c1)
        if (Math.abs(o) < 1.7) {
          const c2 = new THREE.Mesh(colGeo, cityHallStoneTrimMat)
          c2.position.set(side, 24.0, o)
          cityHallGroup.add(c2)
        }
      }
    }

    const chDeckCap = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.52, 4.3), cityHallStoneTrimMat)
    chDeckCap.position.y = 24.85
    cityHallGroup.add(chDeckCap)

    // Iconic stepped pyramid crown (4 crisp setback tiers + Lindbergh Beacon!)
    const pyramidSteps: Array<[number, number, number]> = [
      [3.45, 0.95, 25.55],
      [2.65, 0.95, 26.48],
      [1.88, 0.92, 27.38],
      [1.15, 0.85, 28.22],
    ]
    for (const [w, h, y] of pyramidSteps) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), cityHallStoneTrimMat)
      step.position.y = y
      cityHallGroup.add(step)
    }

    const chTip = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.45, 4), cityHallStoneTrimMat)
    chTip.rotation.y = Math.PI / 4
    chTip.position.y = 29.3
    cityHallGroup.add(chTip)

    const lindberghBeaconMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const lindberghBeacon = new THREE.Sprite(lindberghBeaconMat)
    lindberghBeacon.position.set(0, 30.1, 0)
    lindberghBeacon.scale.set(3.4, 3.4, 1)
    cityHallGroup.add(lindberghBeacon)

    // Subtle Grand Park NYE color-wash halo around City Hall
    const cityHallGlowMat = new THREE.SpriteMaterial({
      map: coolGlowTex,
      color: 0xff70c8,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const cityHallGlow = new THREE.Sprite(cityHallGlowMat)
    cityHallGlow.position.set(0, 22.5, 1.6)
    cityHallGlow.scale.set(13.5, 17.5, 1)
    cityHallGroup.add(cityHallGlow)

    // -------------------------------------------------------------------------
    // SURROUNDING STYLIZED DTLA SKYLINE (Tall on Left/Right Wings, Low/Airy in Center!)
    // -------------------------------------------------------------------------
    interface TowerSpec {
      x: number
      z: number
      w: number
      d: number
      h: number
      style: 'modernGlass' | 'artdeco' | 'warmBronze' | 'slateBlue'
      roof: 'flat' | 'stepped' | 'slanted' | 'spire' | 'crown'
    }

    const dtlaTowers: TowerSpec[] = [
      // Left wing
      { x: -45, z: -24, w: 7.2, d: 6.4, h: 28, style: 'slateBlue', roof: 'stepped' },
      { x: -37, z: -18, w: 6.8, d: 6.0, h: 35, style: 'warmBronze', roof: 'crown' },
      { x: -34, z: -28, w: 8.0, d: 6.8, h: 31, style: 'modernGlass', roof: 'flat' },
      { x: -17, z: -22, w: 6.2, d: 5.8, h: 30, style: 'slateBlue', roof: 'slanted' },
      { x: -14, z: -11, w: 5.2, d: 4.8, h: 21, style: 'warmBronze', roof: 'stepped' },
      { x: -30, z: -7, w: 5.6, d: 5.0, h: 19, style: 'artdeco', roof: 'flat' },

      // Center lower skyline (deliberately low 10–15 units so center Polaroid photos float in airy sky!)
      { x: -7.5, z: -19, w: 6.0, d: 5.2, h: 15.5, style: 'slateBlue', roof: 'flat' },
      { x: -1.5, z: -23, w: 6.8, d: 5.4, h: 13.0, style: 'modernGlass', roof: 'stepped' },
      { x: 4.8, z: -20, w: 5.8, d: 5.2, h: 14.5, style: 'warmBronze', roof: 'flat' },
      { x: -4.2, z: -11, w: 4.8, d: 4.2, h: 10.5, style: 'artdeco', roof: 'flat' },
      { x: 3.2, z: -10, w: 5.0, d: 4.4, h: 11.2, style: 'slateBlue', roof: 'flat' },

      // Right wing
      { x: 18.5, z: -24, w: 6.6, d: 6.0, h: 33, style: 'modernGlass', roof: 'slanted' },
      { x: 34.5, z: -20, w: 7.4, d: 6.4, h: 36, style: 'warmBronze', roof: 'stepped' },
      { x: 42.5, z: -26, w: 7.8, d: 6.6, h: 29, style: 'slateBlue', roof: 'spire' },
      { x: 32.0, z: -9, w: 5.4, d: 4.8, h: 20, style: 'modernGlass', roof: 'flat' },
      { x: 41.0, z: -12, w: 6.0, d: 5.4, h: 23, style: 'artdeco', roof: 'crown' },
    ]

    const styleTexMap = {
      artdeco: texArtDeco,
      modernGlass: texModernGlass,
      warmBronze: texWarmBronze,
      slateBlue: texSlateBlue,
    }
    const styleNightTintMap = {
      artdeco: 0xd0cbc2,
      modernGlass: 0x9ec4e8,
      warmBronze: 0xc9a892,
      slateBlue: 0x8ea8c9,
    }
    const styleDayTintMap = {
      artdeco: 0xf4f0e8,
      modernGlass: 0xdcf0ff,
      warmBronze: 0xeedac6,
      slateBlue: 0xd0e4f8,
    }
    const towerRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b445c,
      roughness: 0.6,
      metalness: 0.3,
    })
    const towerAccentLightMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      toneMapped: false,
    })

    for (const t of dtlaTowers) {
      const mat = makeTowerMaterial(
        styleTexMap[t.style],
        styleNightTintMap[t.style],
        styleDayTintMap[t.style],
        t.style === 'modernGlass' ? 0.22 : 0.4,
        t.style === 'modernGlass' ? 0.62 : 0.3,
        Math.max(1, Math.round(t.w / 3.5)),
        Math.max(1, Math.round(t.h / 12)),
      )
      const g = new THREE.Group()
      g.position.set(t.x, 0, t.z)

      const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), mat)
      body.position.y = t.h * 0.5
      g.add(body)

      const cap = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.28, 0.45, t.d + 0.28), towerRoofMat)
      cap.position.y = t.h + 0.22
      g.add(cap)

      if (t.roof === 'stepped') {
        const tier = new THREE.Mesh(new THREE.BoxGeometry(t.w * 0.68, 3.2, t.d * 0.68), mat)
        tier.position.y = t.h + 1.6
        g.add(tier)
      } else if (t.roof === 'slanted') {
        const slant = new THREE.Mesh(new THREE.CylinderGeometry(0.1, t.w * 0.68, 3.6, 4), mat)
        slant.rotation.y = Math.PI / 4
        slant.position.y = t.h + 1.8
        g.add(slant)
      } else if (t.roof === 'crown') {
        const lightBand = new THREE.Mesh(
          new THREE.BoxGeometry(t.w + 0.12, 0.5, t.d + 0.12),
          towerAccentLightMat,
        )
        lightBand.position.y = t.h - 0.6
        g.add(lightBand)
      } else if (t.roof === 'spire') {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 6.5, 6), towerRoofMat)
        mast.position.y = t.h + 3.4
        g.add(mast)
      }

      skylineGroup.add(g)
    }

    const cityGlowSprites: THREE.Sprite[] = []
    for (const [gx, gy, gz, sx, sy] of [
      [-24, 6, -26, 48, 28],
      [0, 3, -28, 56, 24],
      [25, 7, -26, 50, 28],
    ] as const) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xffa858,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      sp.position.set(gx, gy, gz)
      sp.scale.set(sx, sy, 1)
      skylineGroup.add(sp)
      cityGlowSprites.push(sp)
    }

    // =========================================================================
    // 5. SWEEPING CURVED LA FREEWAY OVERPASS + SLEEK GLOWING LIGHT RIBBONS
    // =========================================================================
    const freewayCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-76, -8.8, 12),
      new THREE.Vector3(-36, -6.2, 26),
      new THREE.Vector3(0, -5.2, 31),
      new THREE.Vector3(36, -6.0, 25),
      new THREE.Vector3(76, -8.5, 10),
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
      roughness: 0.78,
      metalness: 0.12,
    })
    scene.add(new THREE.Mesh(fwGeo, fwMat))

    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x626675,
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
        railPts.push(pt.clone().addScaledVector(fwSide, sideSign * (FW_HALF_W + 0.15)).add(new THREE.Vector3(0, 0.45, 0)))
      }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 44, 0.36, 6, false), concreteMat))
    }

    for (const u of [0.16, 0.32, 0.5, 0.68, 0.84]) {
      const pt = freewayCurve.getPointAt(u)
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 12, 8), concreteMat)
      pier.position.set(pt.x, pt.y - 6.2, pt.z)
      scene.add(pier)
    }

    // Continuous faint glowing lane-ribbon guide tubes (gives true long-exposure LA freeway feel at night!)
    const headBaseTubeMat = new THREE.MeshBasicMaterial({
      color: 0xffcf70,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const tailBaseTubeMat = new THREE.MeshBasicMaterial({
      color: 0xff2f52,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    for (const [laneOff, mat] of [
      [1.3, headBaseTubeMat],
      [2.65, headBaseTubeMat],
      [-1.3, tailBaseTubeMat],
      [-2.65, tailBaseTubeMat],
    ] as const) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 36; i++) {
        const u = i / 36
        const pt = freewayCurve.getPointAt(u)
        const tan = freewayCurve.getTangentAt(u).normalize()
        fwSide.crossVectors(tan, upVec).normalize()
        pts.push(pt.clone().addScaledVector(fwSide, laneOff).add(new THREE.Vector3(0, 0.26, 0)))
      }
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.06, 5, false), mat))
    }

    // Sleek, thin animated golden headlight & ruby taillight ribbons!
    const STREAM_COUNT = isAndroid ? 28 : 44
    const headGeo = new THREE.PlaneGeometry(0.32, 7.2)
    headGeo.rotateX(-Math.PI / 2)
    const headMat = new THREE.MeshBasicMaterial({
      map: headRibbonTex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
    const headInst = new THREE.InstancedMesh(headGeo, headMat, STREAM_COUNT)
    scene.add(headInst)

    const tailGeo = new THREE.PlaneGeometry(0.34, 8.0)
    tailGeo.rotateX(-Math.PI / 2)
    const tailMat = new THREE.MeshBasicMaterial({
      map: tailRibbonTex,
      transparent: true,
      opacity: 0.95,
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
        speed: 0.055 + trRnd() * 0.032,
        laneOffset: 1.15 + (i % 2) * 1.55,
      })
      tailStreaks.push({
        u: (i / STREAM_COUNT + trRnd() * 0.04) % 1,
        speed: 0.052 + trRnd() * 0.034,
        laneOffset: -(1.15 + (i % 2) * 1.55),
      })
    }

    // Soft additive light-ribbon bokeh sprites skating along the freeway
    const FW_GLOW_COUNT = isAndroid ? 10 : 14
    const fwGlowSprites: Array<{ sprite: THREE.Sprite; u: number; speed: number; dir: 1 | -1; lane: number }> = []
    for (let i = 0; i < FW_GLOW_COUNT; i++) {
      const isHead = i % 2 === 0
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: isHead ? warmGlowTex : rubyGlowTex,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      sp.scale.set(4.6, 1.5, 1)
      scene.add(sp)
      fwGlowSprites.push({
        sprite: sp,
        u: i / FW_GLOW_COUNT,
        speed: 0.062 + (i % 3) * 0.012,
        dir: isHead ? 1 : -1,
        lane: isHead ? 1.85 : -1.85,
      })
    }

    // =========================================================================
    // 6. ICONIC LA CALIFORNIA FAN PALMS (Flanking Left & Right Foreground Edges!)
    // =========================================================================
    const palmFrondTex = trackTex(makePalmFrondTexture())
    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x5c4638,
      roughness: 0.9,
      metalness: 0.04,
    })
    const palmFrondMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      color: 0x7aa850,
      alphaTest: 0.24,
      side: THREE.DoubleSide,
      roughness: 0.64,
      metalness: 0.05,
    })

    interface AnimatedPalm {
      crownGroup: THREE.Group
      baseRotZ: number
      baseRotX: number
      phase: number
      swayAmp: number
    }
    const animatedPalms: AnimatedPalm[] = []

    function buildCaliforniaPalm(
      x: number,
      y: number,
      z: number,
      height: number,
      leanX: number,
      leanZ: number,
      seed: number,
    ) {
      const rnd = mulberry32(seed)
      const palmGroup = new THREE.Group()
      palmGroup.position.set(x, y, z)
      scene.add(palmGroup)

      const p0 = new THREE.Vector3(0, 0, 0)
      const p1 = new THREE.Vector3(leanX * 0.28, height * 0.36, leanZ * 0.3)
      const p2 = new THREE.Vector3(leanX * 0.72, height * 0.72, leanZ * 0.7)
      const p3 = new THREE.Vector3(leanX, height, leanZ)
      const trunkCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3])

      const trunkGeo = new THREE.TubeGeometry(trunkCurve, 16, 0.42, 7, false)
      const tp = trunkGeo.attributes.position
      const centerPt = new THREE.Vector3()
      for (let i = 0; i < tp.count; i++) {
        const vy = tp.getY(i)
        const frac = THREE.MathUtils.clamp(vy / height, 0, 1)
        trunkCurve.getPointAt(frac, centerPt)
        const scale = THREE.MathUtils.lerp(1.22, 0.56, frac)
        tp.setXYZ(
          i,
          centerPt.x + (tp.getX(i) - centerPt.x) * scale,
          tp.getY(i),
          centerPt.z + (tp.getZ(i) - centerPt.z) * scale,
        )
      }
      trunkGeo.computeVertexNormals()
      palmGroup.add(new THREE.Mesh(trunkGeo, palmTrunkMat))

      const crownGroup = new THREE.Group()
      crownGroup.position.copy(p3)
      palmGroup.add(crownGroup)

      const frondGeo = new THREE.PlaneGeometry(5.6, 5.6, 2, 4)
      const fp = frondGeo.attributes.position
      for (let i = 0; i < fp.count; i++) {
        const fy = fp.getY(i)
        const fNorm = (fy + 2.8) / 5.6
        fp.setZ(i, -Math.pow(fNorm, 2.0) * 1.55)
        fp.setY(i, fy + 2.5)
      }
      frondGeo.computeVertexNormals()

      const frondCount = 12
      for (let i = 0; i < frondCount; i++) {
        const ang = (i / frondCount) * Math.PI * 2 + rnd() * 0.25
        const tier = i % 3
        const pitch = tier === 0 ? 0.5 : tier === 1 ? 0.94 : 1.34
        const fMesh = new THREE.Mesh(frondGeo, palmFrondMat)
        fMesh.rotation.order = 'YXZ'
        fMesh.rotation.y = ang
        fMesh.rotation.x = pitch + (rnd() - 0.5) * 0.14
        const s = 0.85 + rnd() * 0.34
        fMesh.scale.set(s, s, s)
        crownGroup.add(fMesh)
      }

      animatedPalms.push({
        crownGroup,
        baseRotZ: -leanX * 0.025,
        baseRotX: leanZ * 0.02,
        phase: rnd() * Math.PI * 2,
        swayAmp: 0.045 + rnd() * 0.025,
      })
    }

    // Left foreground boulevard palms
    buildCaliforniaPalm(-34, -14, 42, 33, 4.2, -1.2, 601)
    buildCaliforniaPalm(-40, -14, 34, 37, 3.6, 1.0, 602)
    buildCaliforniaPalm(-28, -14, 48, 27, 3.2, -1.6, 603)
    buildCaliforniaPalm(-44, -14, 50, 31, 4.8, -0.8, 604)

    // Right foreground boulevard palms
    buildCaliforniaPalm(34, -14, 42, 34, -4.4, -1.2, 611)
    buildCaliforniaPalm(40, -14, 33, 38, -3.5, 1.1, 612)
    buildCaliforniaPalm(28.5, -14, 49, 28, -3.1, -1.5, 613)
    buildCaliforniaPalm(44, -14, 51, 32, -4.6, -0.9, 614)

    // =========================================================================
    // 7. SWEEPING HOLLYWOOD / DTLA NYE SPOTLIGHTS
    // =========================================================================
    const spotlightUniforms = {
      uOpacity: { value: 0.3 },
    }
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
          float fadeUp = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.14, vUv.y);
          float edgeSoft = sin(vUv.x * 3.14159265);
          vec3 col = mix(vec3(1.0, 0.90, 0.65), vec3(0.75, 0.88, 1.0), vUv.y);
          gl_FragColor = vec4(col, fadeUp * edgeSoft * uOpacity);
        }
      `,
    })

    const spotlights: Array<{ group: THREE.Group; baseAngle: number; amp: number; speed: number; phase: number }> = []
    const beamGeo = new THREE.ConeGeometry(7.2, 92, 16, 1, true)
    beamGeo.translate(0, 46, 0)
    for (const [sx, sz, baseA, amp, spd, ph] of [
      [-30, -28, -0.22, 0.28, 0.48, 0.0],
      [-14, -30, 0.16, 0.24, 0.42, 1.8],
      [14, -30, -0.18, 0.26, 0.46, 3.4],
      [32, -28, 0.22, 0.28, 0.52, 5.1],
    ] as const) {
      const g = new THREE.Group()
      g.position.set(sx, -12, sz)
      g.add(new THREE.Mesh(beamGeo, spotlightMat))
      scene.add(g)
      spotlights.push({ group: g, baseAngle: baseA, amp, speed: spd, phase: ph })
    }

    // =========================================================================
    // 8. DELICATE GRAND 3D FIREWORKS (Trailing Willow & Chrysanthemum Arcs!)
    // =========================================================================
    const MAX_BURSTS = isAndroid ? 3 : 4
    const RAYS_PER_BURST = isAndroid ? 48 : 72
    const TRAIL_SEGMENTS = 4 // Head + 3 delicate trailing embers per ray!
    const POINTS_PER_BURST = RAYS_PER_BURST * TRAIL_SEGMENTS
    const TOTAL_FW_SPARKS = MAX_BURSTS * POINTS_PER_BURST

    const fwSparkGeo = new THREE.BufferGeometry()
    const fwSparkPos = new Float32Array(TOTAL_FW_SPARKS * 3)
    const fwSparkCol = new Float32Array(TOTAL_FW_SPARKS * 3)
    fwSparkGeo.setAttribute('position', new THREE.BufferAttribute(fwSparkPos, 3))
    fwSparkGeo.setAttribute('color', new THREE.BufferAttribute(fwSparkCol, 3))

    const fwSparkMat = new THREE.PointsMaterial({
      size: 1.75,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const fwPoints = new THREE.Points(fwSparkGeo, fwSparkMat)
    fwPoints.frustumCulled = false
    scene.add(fwPoints)

    interface FireworkBurst {
      active: boolean
      age: number
      life: number
      kind: 'chrysanthemum' | 'willow'
      origin: THREE.Vector3
      vel: Float32Array // RAYS_PER_BURST * 3
      baseColor: Float32Array // RAYS_PER_BURST * 3
      flashSprite: THREE.Sprite
    }

    const fwBursts: FireworkBurst[] = []
    for (let b = 0; b < MAX_BURSTS; b++) {
      const flash = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      )
      flash.scale.set(16, 16, 1)
      scene.add(flash)
      fwBursts.push({
        active: false,
        age: 0,
        life: 2.8,
        kind: 'chrysanthemum',
        origin: new THREE.Vector3(),
        vel: new Float32Array(RAYS_PER_BURST * 3),
        baseColor: new Float32Array(RAYS_PER_BURST * 3),
        flashSprite: flash,
      })
    }

    let fwCursor = 0
    let fwSpawnTimer = 0.65
    const fwRnd = mulberry32(20260101)
    const tmpCol1 = new THREE.Color()
    const tmpCol2 = new THREE.Color()

    const spawnFireworkBurst = (xOverride?: number, yOverride?: number, forceWillow?: boolean) => {
      const burst = fwBursts[fwCursor]
      fwCursor = (fwCursor + 1) % MAX_BURSTS
      burst.active = true
      burst.age = 0
      const isWillow = forceWillow ?? fwRnd() < 0.48
      burst.kind = isWillow ? 'willow' : 'chrysanthemum'
      burst.life = isWillow ? 3.2 : 2.55

      const bx = xOverride ?? (fwRnd() < 0.5 ? -30 + fwRnd() * 22 : 8 + fwRnd() * 24)
      const by = yOverride ?? 26 + fwRnd() * 16
      const bz = -42 - fwRnd() * 14
      burst.origin.set(bx, by, bz)

      const palette = isWillow
        ? FIREWORK_PALETTES[0]
        : FIREWORK_PALETTES[1 + Math.floor(fwRnd() * (FIREWORK_PALETTES.length - 1))]
      tmpCol1.setHex(palette[0])
      tmpCol2.setHex(palette[1])

      burst.flashSprite.position.set(bx, by, bz)
      burst.flashSprite.material.color.copy(tmpCol1)

      const baseSpeed = isWillow ? 19.5 : 24.0
      for (let i = 0; i < RAYS_PER_BURST; i++) {
        const u = (i + 0.5) / RAYS_PER_BURST
        const phi = Math.acos(1 - 2 * u) + (fwRnd() - 0.5) * 0.14
        const theta = Math.PI * (1 + Math.sqrt(5)) * i + (fwRnd() - 0.5) * 0.18
        const spd = baseSpeed * (isWillow ? 0.65 + fwRnd() * 0.5 : 0.8 + fwRnd() * 0.28)

        const idx3 = i * 3
        burst.vel[idx3] = Math.sin(phi) * Math.cos(theta) * spd
        burst.vel[idx3 + 1] = Math.cos(phi) * spd + (isWillow ? 3.5 : 1.2)
        burst.vel[idx3 + 2] = Math.sin(phi) * Math.sin(theta) * spd

        const mixT = fwRnd()
        burst.baseColor[idx3] = THREE.MathUtils.lerp(tmpCol1.r, tmpCol2.r, mixT)
        burst.baseColor[idx3 + 1] = THREE.MathUtils.lerp(tmpCol1.g, tmpCol2.g, mixT)
        burst.baseColor[idx3 + 2] = THREE.MathUtils.lerp(tmpCol1.b, tmpCol2.b, mixT)
      }
    }

    // Pre-seed two grand, already-blooming bursts (1 gold willow + 1 chrysanthemum) so frame 0 is lush!
    if (THEMES[phase].fireworksActive) {
      spawnFireworkBurst(-16, 36, true)
      fwBursts[0].age = 0.85
      spawnFireworkBurst(12, 39, false)
      fwBursts[1].age = 0.6
    }

    // =========================================================================
    // 9. NEW YEAR'S DAY FLOATING CONFETTI (Active in `day` when `isNewYearsDay`)
    // =========================================================================
    const CONFETTI_COUNT = isAndroid ? 90 : 160
    const confettiGeo = new THREE.PlaneGeometry(0.65, 0.34)
    const confettiMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    })
    const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, CONFETTI_COUNT)
    confettiMesh.visible = false
    scene.add(confettiMesh)

    const confettiColors = [0xffd15c, 0xff6ea8, 0x59d8ff, 0xa882ff, 0xfff8e7, 0xff8f52]
    const confRnd = mulberry32(1012026)
    const confettiData = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
      const c = new THREE.Color(confettiColors[i % confettiColors.length])
      confettiMesh.setColorAt(i, c)
      return {
        x: (confRnd() - 0.5) * 96,
        y: -8 + confRnd() * 68,
        z: -6 + confRnd() * 64,
        fallSpeed: 2.2 + confRnd() * 2.6,
        swayPhase: confRnd() * Math.PI * 2,
        rotSpeedX: 1.4 + confRnd() * 2.8,
        rotSpeedY: 1.2 + confRnd() * 2.6,
        rotSpeedZ: 0.8 + confRnd() * 2.2,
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
      skyUniforms.uMidColor.value.setHex(th.mid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uHorizonGlow.value.setHex(th.horizonGlow)
      skyUniforms.uCloudAlpha.value = th.cloudAlpha
      skyUniforms.uCloudTint.value.setHex(th.cloudTint)
      skyUniforms.uCloudHighlight.value.setHex(th.cloudHighlight)

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      basinUniforms.uBaseColor.value.setHex(th.basinBase)
      basinUniforms.uMistColor.value.setHex(th.basinMist)
      basinUniforms.uLightStrength.value = th.basinLights
      for (const sp of horizonMistSprites) {
        sp.material.color.setHex(th.isDayMode ? 0xdbe8f6 : th.basinMist)
        sp.material.opacity = th.isDayMode ? 0.28 : 0.34
      }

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

      // Swap tower facades cleanly between sunlit reflective day glass & glowing night windows!
      for (const tm of managedTowerMats) {
        tm.mat.map = th.isDayMode ? tm.dayMap : tm.nightMap
        tm.mat.color.setHex(th.isDayMode ? tm.dayTint : tm.nightTint)
        tm.mat.emissiveIntensity = th.windowEmissive
        tm.mat.needsUpdate = true
      }

      cityHallShaftMat.map = th.isDayMode ? chShaftTex.dayMap : chShaftTex.nightMap
      cityHallShaftMat.emissiveIntensity = th.isDayMode ? 0.0 : 0.36 * th.crownGlow
      cityHallShaftMat.needsUpdate = true
      cityHallStoneTrimMat.emissiveIntensity = th.isDayMode ? 0.0 : 0.42 * th.crownGlow
      cityHallGlowMat.opacity = th.isDayMode ? 0.0 : th.crownGlow * 0.56
      lindberghBeaconMat.opacity = th.isDayMode ? 0.15 : 0.9

      usCrownGlassMat.emissiveIntensity = th.isDayMode ? 0.25 : 0.65 + th.crownGlow * 1.65
      usCrownGlowMat.opacity = th.isDayMode ? 0.18 : th.crownGlow * 0.9
      wilshireCrestGlowMat.opacity = th.isDayMode ? 0.14 : th.crownGlow * 0.78
      spireMat.emissiveIntensity = th.isDayMode ? 0.15 : 0.35 + th.crownGlow * 1.4
      spireBeacon.visible = !th.isDayMode

      spotlightUniforms.uOpacity.value = th.spotlightAlpha
      sanGabrielFar.mat.color.setHex(th.mountainFar)
      sanGabrielNear.mat.color.setHex(th.mountainNear)
      if (sanGabrielFar.snowMat) sanGabrielFar.snowMat.opacity = th.snowCapAlpha

      celestialHaloMat.opacity = th.celestialOp * (th.sunMode > 0.5 ? 0.86 : 0.52)
      celestialSpriteMat.opacity = th.celestialOp
      if (th.sunMode > 0.5) {
        celestialHalo.scale.set(165, 165, 1)
        celestialSprite.scale.set(22, 22, 1)
        celestialSpriteMat.color.setHex(0xfff6d8)
        celestialHaloMat.color.setHex(0xffd27a)
      } else {
        celestialHalo.scale.set(84, 84, 1)
        celestialSprite.scale.set(15.5, 15.5, 1)
        celestialSpriteMat.color.setHex(0xeef5ff)
        celestialHaloMat.color.setHex(0x9ec4f8)
      }

      for (const sp of cityGlowSprites) {
        sp.material.opacity = th.isDayMode ? 0.08 : th.crownGlow * 0.36
      }

      headMat.opacity = th.isDayMode ? 0.22 : 0.95
      tailMat.opacity = th.isDayMode ? 0.22 : 0.95
      headBaseTubeMat.opacity = th.isDayMode ? 0.0 : 0.22 * th.freewayGlow
      tailBaseTubeMat.opacity = th.isDayMode ? 0.0 : 0.24 * th.freewayGlow
      for (const fg of fwGlowSprites) {
        fg.sprite.material.opacity = th.isDayMode ? 0.1 : th.freewayGlow * 0.62
      }

      fwPoints.visible = fireworksEnabled
      for (const b of fwBursts) {
        if (!fireworksEnabled) {
          b.active = false
          b.flashSprite.material.opacity = 0
        }
      }

      confettiMesh.visible = p === 'day' && nyd
    }

    applyThemeRef.current = applyTheme
    applyTheme(phaseRef.current, isNewYearsDayRef.current)

    // =========================================================================
    // 11. RESIZE OBSERVER (Cached Dimensions — ZERO Layout Thrashing in rAF!)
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
    // 12. CINEMATIC PIXAR ANIMATION LOOP (~14s Drift -> onSceneComplete)
    // =========================================================================
    const SCENE_DURATION_SEC = 14.0
    let sceneElapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false

    const dummy = new THREE.Object3D()
    const tmpPt = new THREE.Vector3()
    const tmpTan = new THREE.Vector3()
    const tmpSide = new THREE.Vector3()
    const tmpLook = new THREE.Vector3()
    const tmpLedColor = new THREE.Color()
    const tmpWashColor = new THREE.Color()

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

      // 1) Gentle cinematic Pixar camera drift over 14 seconds
      const pRaw = Math.min(1, sceneElapsed / SCENE_DURATION_SEC)
      const pSmooth = pRaw * pRaw * (3 - 2 * pRaw)
      const camX = THREE.MathUtils.lerp(-4.8, 4.8, pSmooth) + Math.sin(tSec * 0.24) * 0.55
      const camY = THREE.MathUtils.lerp(15.8, 19.2, pSmooth) + Math.cos(tSec * 0.2) * 0.35
      const camZ = THREE.MathUtils.lerp(91.5, 84.0, pSmooth)
      camera.position.set(camX, camY, camZ)
      camera.lookAt(camX * 0.25, 18.2, -12)

      if (!hasCompleted && sceneElapsed >= SCENE_DURATION_SEC) {
        hasCompleted = true
        onSceneCompleteRef.current?.()
      }

      // 2) Wilshire Grand animated color-shifting LED crest + pulsing spire beacon
      const crestHue = (tSec * 0.085) % 1
      tmpLedColor.setHSL(crestHue, 0.85, 0.65)
      ledCrestMat.color.copy(tmpLedColor)
      wilshireCrestGlowMat.color.copy(tmpLedColor)
      spireBeaconMat.opacity = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 3.4))

      // 3) LA City Hall festive Grand Park NYE color-wash lighting
      const washHue = (0.86 + Math.sin(tSec * 0.38) * 0.16 + 1) % 1
      tmpWashColor.setHSL(washHue, 0.82, 0.62)
      cityHallShaftMat.emissive.copy(tmpWashColor)
      cityHallStoneTrimMat.emissive.copy(tmpWashColor)
      cityHallGlowMat.color.copy(tmpWashColor)

      // 4) Gentle warm California breeze swaying the foreground fan palms
      for (const palm of animatedPalms) {
        palm.crownGroup.rotation.z =
          palm.baseRotZ + Math.sin(tSec * 1.15 + palm.phase) * palm.swayAmp + Math.sin(tSec * 2.3 + palm.phase) * 0.014
        palm.crownGroup.rotation.x = palm.baseRotX + Math.cos(tSec * 0.92 + palm.phase) * palm.swayAmp * 0.7
      }

      // 5) Sweeping Hollywood / DTLA spotlights
      for (const sl of spotlights) {
        sl.group.rotation.z = sl.baseAngle + Math.sin(tSec * sl.speed + sl.phase) * sl.amp
        sl.group.rotation.x = Math.cos(tSec * sl.speed * 0.7 + sl.phase) * 0.12
      }

      // 6) Flowing golden headlights & ruby taillights along the curved freeway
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
        dummy.updateMatrix()
        tailInst.setMatrixAt(i, dummy.matrix)
      }
      headInst.instanceMatrix.needsUpdate = true
      tailInst.instanceMatrix.needsUpdate = true

      for (const fg of fwGlowSprites) {
        fg.u = (fg.u + dt * fg.speed * fg.dir + 1) % 1
        freewayCurve.getPointAt(fg.u, tmpPt)
        freewayCurve.getTangentAt(fg.u, tmpTan).normalize()
        tmpSide.crossVectors(tmpTan, upVec).normalize()
        fg.sprite.position.copy(tmpPt).addScaledVector(tmpSide, fg.lane)
        fg.sprite.position.y += 0.5
      }

      // 7) Delicate Grand 3D Fireworks with Trailing Arcs (night & dusk)
      if (fireworksEnabled) {
        fwSpawnTimer -= dt
        if (fwSpawnTimer <= 0) {
          spawnFireworkBurst()
          fwSpawnTimer = 0.85 + fwRnd() * 0.9
        }

        const posArr = fwSparkGeo.attributes.position.array as Float32Array
        const colArr = fwSparkGeo.attributes.color.array as Float32Array
        for (let b = 0; b < MAX_BURSTS; b++) {
          const burst = fwBursts[b]
          const baseIdx = b * POINTS_PER_BURST * 3
          if (!burst.active) {
            for (let i = 0; i < POINTS_PER_BURST; i++) {
              posArr[baseIdx + i * 3 + 1] = -9999
            }
            burst.flashSprite.material.opacity = 0
            continue
          }

          burst.age += dt
          if (burst.age >= burst.life) {
            burst.active = false
            burst.flashSprite.material.opacity = 0
            for (let i = 0; i < POINTS_PER_BURST; i++) {
              posArr[baseIdx + i * 3 + 1] = -9999
            }
            continue
          }

          const f = burst.age / burst.life
          const drag = burst.kind === 'willow' ? 0.56 : 0.7
          const grav = burst.kind === 'willow' ? 6.4 : 4.4
          const fade = Math.pow(Math.max(0, 1 - f), 1.38)

          // Soft brief detonation flash (never a solid yellow orb!)
          const flashEnv = f < 0.12 ? Math.sin((f / 0.12) * Math.PI) : 0
          burst.flashSprite.material.opacity = flashEnv * 0.42
          const flashS = 10 + f * 32
          burst.flashSprite.scale.set(flashS, flashS, 1)

          const trailStep = burst.kind === 'willow' ? 0.085 : 0.06
          for (let r = 0; r < RAYS_PER_BURST; r++) {
            const r3 = r * 3
            const vx = burst.vel[r3]
            const vy = burst.vel[r3 + 1]
            const vz = burst.vel[r3 + 2]
            const cr = burst.baseColor[r3]
            const cg = burst.baseColor[r3 + 1]
            const cb = burst.baseColor[r3 + 2]
            const glitter = f > 0.42 ? 0.55 + 0.45 * Math.sin(tSec * 24 + r * 1.9 + b * 7) : 1.0

            for (let s = 0; s < TRAIL_SEGMENTS; s++) {
              const out3 = baseIdx + (r * TRAIL_SEGMENTS + s) * 3
              const tSample = Math.max(0, burst.age - s * trailStep)
              const tEff = (1 - Math.exp(-tSample * drag * 1.9)) / (drag * 1.9)
              posArr[out3] = burst.origin.x + vx * tEff
              posArr[out3 + 1] = burst.origin.y + vy * tEff - 0.5 * grav * tSample * tSample
              posArr[out3 + 2] = burst.origin.z + vz * tEff

              const trailFalloff = Math.pow(0.62, s)
              const lum = fade * glitter * trailFalloff
              colArr[out3] = cr * lum
              colArr[out3 + 1] = cg * lum
              colArr[out3 + 2] = cb * lum
            }
          }
        }
        fwSparkGeo.attributes.position.needsUpdate = true
        fwSparkGeo.attributes.color.needsUpdate = true
      }

      // 8) New Year's Day festive floating confetti (daytime)
      if (confettiMesh.visible) {
        for (let i = 0; i < CONFETTI_COUNT; i++) {
          const cf = confettiData[i]
          cf.y -= cf.fallSpeed * dt
          if (cf.y < -10) cf.y = 58
          const swayX = cf.x + Math.sin(tSec * 1.2 + cf.swayPhase) * 1.8
          dummy.position.set(swayX, cf.y, cf.z)
          dummy.rotation.set(
            tSec * cf.rotSpeedX + cf.swayPhase,
            tSec * cf.rotSpeedY,
            tSec * cf.rotSpeedZ,
          )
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
