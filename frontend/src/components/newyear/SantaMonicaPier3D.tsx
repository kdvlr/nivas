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
 * Painterly volumetric California cumulus cloud sprite map:
 * R = density/body, G = bottom warm rim-light mask, B = top highlight, A = soft alpha.
 */
function makePainterlyCloudTexture(seed = 3107): THREE.CanvasTexture {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(seed)

  ctx.clearRect(0, 0, W, H)

  // Soft billowing cumulus puffs: lower puffs carry stronger warm rim (G channel),
  // upper puffs carry deeper body shadow (R channel).
  const puffs: Array<{ x: number; y: number; rx: number; ry: number; rim: number; alpha: number }> = []
  for (let i = 0; i < 34; i++) {
    const t = i / 33
    const cx = W * (0.14 + t * 0.72) + (rnd() - 0.5) * 44
    const arch = Math.sin(t * Math.PI)
    const cy = H * (0.64 - arch * 0.24) + (rnd() - 0.5) * 34
    const rx = (56 + arch * 54) * (0.72 + rnd() * 0.52)
    const ry = rx * (0.48 + rnd() * 0.26)
    const rim = THREE.MathUtils.clamp((cy - H * 0.34) / (H * 0.42), 0, 1)
    puffs.push({ x: cx, y: cy, rx, ry, rim, alpha: 0.24 + rnd() * 0.22 })
  }
  // Flat soft sea-breeze cloud base
  for (let i = 0; i < 12; i++) {
    const t = i / 11
    const cx = W * (0.16 + t * 0.68)
    const cy = H * (0.68 + (rnd() - 0.5) * 0.06)
    puffs.push({ x: cx, y: cy, rx: 74 + rnd() * 34, ry: 26 + rnd() * 14, rim: 0.92, alpha: 0.28 })
  }

  for (const p of puffs) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.scale(1, p.ry / p.rx)
    const g = ctx.createRadialGradient(0, 0, p.rx * 0.08, 0, 0, p.rx)
    const rCh = Math.round(180 + (1 - p.rim) * 65)
    const gCh = Math.round(60 + p.rim * 195)
    const bCh = Math.round(140 + (1 - p.rim) * 100)
    g.addColorStop(0, `rgba(${rCh},${gCh},${bCh},${p.alpha.toFixed(3)})`)
    g.addColorStop(0.55, `rgba(${rCh},${gCh},${bCh},${(p.alpha * 0.52).toFixed(3)})`)
    g.addColorStop(1, `rgba(${rCh},${gCh},${bCh},0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, p.rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

/**
 * High-res 512x512 weathered silver-brown California driftwood plank texture
 * + matching damp specular roughness map so warm pier lamps shimmer on the deck.
 */
function makePierPlankTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!

  const rCanv = document.createElement('canvas')
  rCanv.width = W
  rCanv.height = H
  const rctx = rCanv.getContext('2d')!

  const rnd = mulberry32(4102)

  // Deep dark weathered gap base
  ctx.fillStyle = '#181412'
  ctx.fillRect(0, 0, W, H)
  rctx.fillStyle = '#e8e8e8'
  rctx.fillRect(0, 0, W, H)

  const plankCount = 18
  const ph = H / plankCount
  for (let i = 0; i < plankCount; i++) {
    const y = i * ph
    // Weathered silver-brown coastal driftwood palette
    const shade = 0.72 + rnd() * 0.34
    const silver = rnd() * 18
    const r = Math.min(255, Math.round(118 * shade + silver))
    const g = Math.min(255, Math.round(98 * shade + silver * 0.92))
    const b = Math.min(255, Math.round(82 * shade + silver * 0.85))

    const grad = ctx.createLinearGradient(0, y, 0, y + ph)
    grad.addColorStop(0, `rgb(${Math.min(255, r + 10)},${Math.min(255, g + 9)},${Math.min(255, b + 8)})`)
    grad.addColorStop(0.45, `rgb(${r},${g},${b})`)
    grad.addColorStop(1, `rgb(${Math.max(0, r - 22)},${Math.max(0, g - 20)},${Math.max(0, b - 18)})`)
    ctx.fillStyle = grad
    ctx.fillRect(0, y + 1.6, W, ph - 3.2)

    // Matching roughness: damp sea-mist sheen patches (darker = glossier specular)
    const dampness = 110 + Math.round(rnd() * 88)
    rctx.fillStyle = `rgb(${dampness},${dampness},${dampness})`
    rctx.fillRect(0, y + 1.6, W, ph - 3.2)

    // Fine coastal wood grain fibers
    ctx.lineWidth = 1.0
    for (let s = 0; s < 8; s++) {
      const gy = y + 3 + rnd() * (ph - 6)
      ctx.strokeStyle =
        rnd() > 0.35 ? `rgba(34, 26, 22, ${0.14 + rnd() * 0.18})` : `rgba(182, 168, 152, ${0.08 + rnd() * 0.1})`
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.bezierCurveTo(W * 0.33, gy + (rnd() - 0.5) * 3, W * 0.66, gy + (rnd() - 0.5) * 3, W, gy)
      ctx.stroke()
    }

    // Cross-butt joint seam & recessed dark nail heads
    const seamX = Math.floor(rnd() * W)
    ctx.fillStyle = 'rgba(18, 14, 12, 0.85)'
    ctx.fillRect(seamX, y + 1.6, 2.2, ph - 3.2)
    ctx.fillStyle = 'rgba(26, 20, 18, 0.72)'
    for (const nx of [seamX - 7, seamX + 9]) {
      const px = ((nx % W) + W) % W
      ctx.beginPath()
      ctx.arc(px, y + ph * 0.32, 1.5, 0, Math.PI * 2)
      ctx.arc(px, y + ph * 0.68, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Subtle organic damp specular blotches from ocean mist
  for (let i = 0; i < 16; i++) {
    const bx = rnd() * W
    const by = rnd() * H
    const br = 40 + rnd() * 90
    const rg = rctx.createRadialGradient(bx, by, 4, bx, by, br)
    rg.addColorStop(0, 'rgba(62,62,62,0.55)')
    rg.addColorStop(1, 'rgba(160,160,160,0)')
    rctx.fillStyle = rg
    rctx.beginPath()
    rctx.arc(bx, by, br, 0, Math.PI * 2)
    rctx.fill()
  }

  const map = new THREE.CanvasTexture(c)
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.RepeatWrapping
  map.repeat.set(11, 2.4)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4

  const roughnessMap = new THREE.CanvasTexture(rCanv)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.repeat.set(11, 2.4)

  return { map, roughnessMap }
}

/**
 * Weathered coastal timber piling bark/grain texture.
 */
function makePilingWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(9912)
  ctx.fillStyle = '#473c35'
  ctx.fillRect(0, 0, 128, 256)
  for (let x = 0; x < 128; x += 4) {
    const shade = 0.72 + rnd() * 0.36
    ctx.fillStyle = `rgb(${Math.round(78 * shade)},${Math.round(66 * shade)},${Math.round(58 * shade)})`
    ctx.fillRect(x, 0, 4, 256)
  }
  // Vertical weathering cracks
  for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = `rgba(18, 14, 12, ${0.25 + rnd() * 0.35})`
    ctx.lineWidth = 1.2
    const x = rnd() * 128
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + (rnd() - 0.5) * 6, 256)
    ctx.stroke()
  }
  // Mossy dark-olive waterline gradient at bottom
  const mg = ctx.createLinearGradient(0, 170, 0, 256)
  mg.addColorStop(0, 'rgba(20, 32, 24, 0)')
  mg.addColorStop(0.55, 'rgba(22, 38, 28, 0.75)')
  mg.addColorStop(1, 'rgba(12, 22, 18, 0.95)')
  ctx.fillStyle = mg
  ctx.fillRect(0, 170, 128, 86)

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Architecturally faithful arched blue-and-gold neon "SANTA MONICA" pier sign texture + emissive map.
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
    // Dark enameled steel arch body
    g.beginPath()
    g.moveTo(46, H - 18)
    g.quadraticCurveTo(W * 0.5, -22, W - 46, H - 18)
    g.lineTo(W - 104, H - 18)
    g.quadraticCurveTo(W * 0.5, 132, 104, H - 18)
    g.closePath()

    if (!isEmissive) {
      const bg = g.createLinearGradient(0, 20, 0, H)
      bg.addColorStop(0, '#0c4f7a')
      bg.addColorStop(0.5, '#093457')
      bg.addColorStop(1, '#061f38')
      g.fillStyle = bg
      g.fill()
      // Subtle dark structural border
      g.lineWidth = 10
      g.strokeStyle = '#0f1722'
      g.stroke()
    } else {
      g.fillStyle = '#041222'
      g.fill()
    }

    // Crisp neon outer gold tube & inner coral-amber tube
    g.lineWidth = isEmissive ? 7 : 8
    g.strokeStyle = isEmissive ? '#ffd97d' : '#fff0c4'
    if (isEmissive) {
      g.shadowColor = '#ffae38'
      g.shadowBlur = 14
    }
    g.beginPath()
    g.moveTo(56, H - 22)
    g.quadraticCurveTo(W * 0.5, -6, W - 56, H - 22)
    g.stroke()

    g.lineWidth = isEmissive ? 4.5 : 5
    g.strokeStyle = isEmissive ? '#ff7c57' : '#ff9473'
    if (isEmissive) {
      g.shadowColor = '#ff5c38'
      g.shadowBlur = 10
    }
    g.beginPath()
    g.moveTo(100, H - 22)
    g.quadraticCurveTo(W * 0.5, 126, W - 100, H - 22)
    g.stroke()

    // Crisp glowing neon lettering "SANTA MONICA"
    const text = 'SANTA MONICA'
    g.font = '800 64px "Trebuchet MS", "Avenir Next", "Arial Rounded MT Bold", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const startT = 0.14
    const endT = 0.86
    for (let i = 0; i < text.length; i++) {
      const t = startT + (i / (text.length - 1)) * (endT - startT)
      const px = (1 - t) * (1 - t) * 70 + 2 * (1 - t) * t * (W * 0.5) + t * t * (W - 70)
      const py = (1 - t) * (1 - t) * (H - 30) + 2 * (1 - t) * t * 46 + t * t * (H - 30)
      const dx = 2 * (1 - t) * (W * 0.5 - 70) + 2 * t * (W - 70 - W * 0.5)
      const dy = 2 * (1 - t) * (46 - (H - 30)) + 2 * t * (H - 30 - 46)
      const ang = Math.atan2(dy, dx)

      g.save()
      g.translate(px, py + 10)
      g.rotate(ang)
      if (isEmissive) {
        g.shadowColor = '#ffaa33'
        g.shadowBlur = 18
        g.fillStyle = '#fff7d6'
      } else {
        g.lineWidth = 6
        g.strokeStyle = '#071c30'
        g.strokeText(text[i], 0, 0)
        g.fillStyle = '#fff9e6'
      }
      g.fillText(text[i], 0, 0)
      g.restore()
    }

    // Art Deco neon cyan-blue subtitle bar cleanly below the arch
    const pillW = 468
    const pillH = 42
    const pillX = (W - pillW) * 0.5
    const pillY = H - 102
    g.fillStyle = isEmissive ? '#051c30' : '#082c4a'
    g.beginPath()
    g.roundRect(pillX, pillY, pillW, pillH, 21)
    g.fill()
    g.lineWidth = 3.2
    g.strokeStyle = isEmissive ? '#60e6ff' : '#8bf0ff'
    if (isEmissive) {
      g.shadowColor = '#28c8f0'
      g.shadowBlur = 12
    }
    g.stroke()

    g.font = '700 22px "Trebuchet MS", "Avenir Next", sans-serif'
    g.fillStyle = isEmissive ? '#82f2ff' : '#b2f7ff'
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
 * Authentic architectural seaside pavilion facade with detailed mullioned glowing windows,
 * weathered timber clapboard/stucco siding, warm interior depth & vintage pendant silhouettes.
 */
function makeSeasidePavilionTextures(
  wallHex: string,
  trimHex: string,
  windowBays: number,
  seed: number,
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
  const rnd = mulberry32(seed)

  ectx.fillStyle = '#000000'
  ectx.fillRect(0, 0, W, H)

  // Weathered coastal clapboard / stucco wall
  ctx.fillStyle = wallHex
  ctx.fillRect(0, 0, W, H)

  // Subtle horizontal clapboard siding shadow lines
  for (let y = 0; y < H; y += 10) {
    ctx.fillStyle = 'rgba(20, 18, 24, 0.14)'
    ctx.fillRect(0, y, W, 2)
    ctx.fillStyle = 'rgba(255, 246, 232, 0.06)'
    ctx.fillRect(0, y + 2, W, 1.5)
  }

  // Wainscot base & cornice trim
  ctx.fillStyle = trimHex
  ctx.fillRect(0, 0, W, 22)
  ctx.fillRect(0, H - 46, W, 46)
  ctx.fillStyle = 'rgba(18, 14, 14, 0.35)'
  ctx.fillRect(0, 22, W, 5)
  ctx.fillRect(0, H - 50, W, 4)

  // Mullioned warm-amber glowing seaside windows
  const marginX = 28
  const gap = 22
  const bayW = (W - marginX * 2 - gap * (windowBays - 1)) / windowBays
  const winY = 42
  const winH = 148

  for (let i = 0; i < windowBays; i++) {
    const wx = marginX + i * (bayW + gap)

    // Warm interior depth gradient (amber top → deeper honey bottom)
    const wg = ctx.createLinearGradient(0, winY, 0, winY + winH)
    wg.addColorStop(0, '#ffe4a3')
    wg.addColorStop(0.45, '#f2ab55')
    wg.addColorStop(1, '#8c4a26')
    ctx.fillStyle = wg
    ctx.beginPath()
    ctx.roundRect(wx, winY, bayW, winH, [18, 18, 2, 2])
    ctx.fill()

    // Emissive glow with subtle interior vignette
    const eg = ectx.createRadialGradient(
      wx + bayW * 0.5,
      winY + winH * 0.42,
      6,
      wx + bayW * 0.5,
      winY + winH * 0.5,
      bayW * 0.82,
    )
    const warmth = 0.78 + rnd() * 0.22
    eg.addColorStop(0, `rgba(255, 226, 152, ${warmth.toFixed(2)})`)
    eg.addColorStop(0.65, `rgba(235, 148, 66, ${(warmth * 0.65).toFixed(2)})`)
    eg.addColorStop(1, 'rgba(110, 52, 22, 0.22)')
    ectx.fillStyle = eg
    ectx.beginPath()
    ectx.roundRect(wx + 2, winY + 2, bayW - 4, winH - 4, [16, 16, 2, 2])
    ectx.fill()

    // Interior silhouettes (hanging vintage pendant lamp + subtle counter/railing)
    ctx.fillStyle = 'rgba(38, 22, 18, 0.55)'
    ctx.fillRect(wx + bayW * 0.5 - 1.2, winY, 2.4, 34)
    ctx.beginPath()
    ctx.arc(wx + bayW * 0.5, winY + 38, 9, Math.PI, 0)
    ctx.fill()
    ctx.fillStyle = 'rgba(32, 20, 18, 0.45)'
    ctx.fillRect(wx + 4, winY + winH - 28, bayW - 8, 28)

    // Crisp dark architectural window mullions & frame (masks emissive too!)
    for (const [g, isE] of [
      [ctx, false],
      [ectx, true],
    ] as const) {
      g.strokeStyle = isE ? '#000000' : '#242024'
      g.lineWidth = 6
      g.beginPath()
      g.roundRect(wx, winY, bayW, winH, [18, 18, 2, 2])
      g.stroke()

      g.lineWidth = 3
      // Vertical mullion
      g.beginPath()
      g.moveTo(wx + bayW * 0.5, winY)
      g.lineTo(wx + bayW * 0.5, winY + winH)
      // Horizontal transoms
      g.moveTo(wx, winY + winH * 0.36)
      g.lineTo(wx + bayW, winY + winH * 0.36)
      g.moveTo(wx, winY + winH * 0.68)
      g.lineTo(wx + bayW, winY + winH * 0.68)
      g.stroke()
    }
  }

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const emissiveMap = new THREE.CanvasTexture(e)
  emissiveMap.colorSpace = THREE.SRGBColorSpace
  return { map, emissiveMap }
}

/**
 * Vintage muted coastal striped canvas awning with soft fabric folds & scalloped valance shadow.
 */
function makeCoastalAwningTexture(stripeA: string, stripeB: string): THREE.CanvasTexture {
  const W = 256
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const count = 10
  const sw = W / count
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB
    ctx.fillRect(i * sw, 0, sw, H)
    // Soft fabric fold shading per stripe
    const fg = ctx.createLinearGradient(i * sw, 0, (i + 1) * sw, 0)
    fg.addColorStop(0, 'rgba(0,0,0,0.16)')
    fg.addColorStop(0.45, 'rgba(255,255,255,0.06)')
    fg.addColorStop(1, 'rgba(0,0,0,0.2)')
    ctx.fillStyle = fg
    ctx.fillRect(i * sw, 0, sw, H)
  }
  // Subtle underside shadow fade toward front edge
  const vg = ctx.createLinearGradient(0, 0, 0, H)
  vg.addColorStop(0, 'rgba(0,0,0,0.22)')
  vg.addColorStop(0.75, 'rgba(0,0,0,0.04)')
  vg.addColorStop(1, 'rgba(0,0,0,0.28)')
  ctx.fillStyle = vg
  ctx.fillRect(0, 0, W, H)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * High-res fibrous ringed California fan palm bark texture.
 */
function makePalmBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 512
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(884)
  ctx.fillStyle = '#5a4a3e'
  ctx.fillRect(0, 0, 256, 512)
  for (let y = 0; y < 512; y += 16) {
    const tone = 0.76 + rnd() * 0.36
    const r = Math.round(108 * tone)
    const g = Math.round(90 * tone)
    const b = Math.round(76 * tone)
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(0, y, 256, 11)
    // Leaf-scar ring shadow & slight diagonal criss-cross fibers
    ctx.fillStyle = 'rgba(28, 20, 15, 0.58)'
    ctx.fillRect(0, y + 11, 256, 5)
    ctx.strokeStyle = 'rgba(155, 134, 114, 0.22)'
    ctx.lineWidth = 1.5
    for (let x = 0; x < 256; x += 24) {
      ctx.beginPath()
      ctx.moveTo(x, y + 2)
      ctx.lineTo(x + 12, y + 10)
      ctx.lineTo(x + 24, y + 2)
      ctx.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 5)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * High-res 512x512 alpha-cutout painterly California palm frond texture:
 * individually drawn tapered, serrated palm leaflets fanning organically off a central rachis,
 * catching warm golden-coral coastal rim light along the leaflet edges!
 */
function makePalmFrondTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(6142)

  ctx.clearRect(0, 0, W, H)

  // Central tapered woody-green rachis spine along X = 18..496, Y = H/2
  const midY = H * 0.5
  ctx.strokeStyle = '#5c6b3a'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(14, midY)
  ctx.lineTo(W - 22, midY)
  ctx.stroke()

  // Draw 46 pairs of organic serrated palm leaflets along both sides of the spine
  const pairCount = 46
  for (let i = 0; i < pairCount; i++) {
    const u = i / (pairCount - 1) // 0 = base, 1 = tip
    const baseX = 24 + u * (W - 58)
    const envelope = Math.sin(Math.pow(u, 0.72) * Math.PI)
    const leafLen = (36 + envelope * 195) * (0.86 + rnd() * 0.26)
    const sweepX = (22 + u * 54) * (0.85 + rnd() * 0.3)

    for (const side of [-1, 1]) {
      const tipX = Math.min(W - 6, baseX + sweepX)
      const tipY = midY + side * leafLen
      const ctrlX = baseX + sweepX * 0.42
      const ctrlY = midY + side * leafLen * 0.58
      const halfW = (4.2 + envelope * 3.8) * (1 - u * 0.28)

      // Rich painterly California palm green with warm golden-olive rim highlights
      const lg = ctx.createLinearGradient(baseX, midY, tipX, tipY)
      const shade = 0.8 + rnd() * 0.32
      lg.addColorStop(0, `rgb(${Math.round(46 * shade)},${Math.round(72 * shade)},${Math.round(40 * shade)})`)
      lg.addColorStop(0.58, `rgb(${Math.round(64 * shade)},${Math.round(96 * shade)},${Math.round(48 * shade)})`)
      lg.addColorStop(1, `rgb(${Math.round(126 * shade)},${Math.round(132 * shade)},${Math.round(68 * shade)})`)

      ctx.fillStyle = lg
      ctx.beginPath()
      ctx.moveTo(baseX - halfW * 0.7, midY)
      ctx.quadraticCurveTo(ctrlX - halfW * 0.5, ctrlY, tipX, tipY)
      ctx.quadraticCurveTo(ctrlX + halfW * 0.85, ctrlY, baseX + halfW * 0.9, midY)
      ctx.closePath()
      ctx.fill()

      // Fine sunlit midrib highlight on each leaflet
      ctx.strokeStyle = 'rgba(210, 198, 128, 0.22)'
      ctx.lineWidth = 1.0
      ctx.beginPath()
      ctx.moveTo(baseX, midY)
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
      ctx.stroke()
    }
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Build a tall, slender, realistic California fan palm (curved ringed trunk +
 * merged single-draw-call alpha-cutout serrated frond crown).
 */
function buildCaliforniaPalm(
  barkMat: THREE.Material,
  frondMat: THREE.Material,
  crownBaseMat: THREE.Material,
  height: number,
  leanX: number,
  leanZ: number,
  seed: number,
): { group: THREE.Group; crown: THREE.Group; phase: number } {
  const rnd = mulberry32(seed)
  const group = new THREE.Group()

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(leanX * 0.22, height * 0.35, leanZ * 0.22),
    new THREE.Vector3(leanX * 0.65, height * 0.72, leanZ * 0.62),
    new THREE.Vector3(leanX, height, leanZ),
  ])

  // Authentic slender Washingtonia robusta trunk (tapered 0.38 -> 0.16)
  const segs = 16
  const radSegs = 8
  const trunkGeo = new THREE.TubeGeometry(curve, segs, 0.36, radSegs, false)
  const pos = trunkGeo.attributes.position
  const center = new THREE.Vector3()
  const v = new THREE.Vector3()
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    curve.getPoint(t, center)
    // Slight root flare at very bottom, slender graceful shaft up to crown
    const flare = t < 0.12 ? (1 - t / 0.12) * 0.32 : 0
    const taper = THREE.MathUtils.lerp(1.0, 0.44, Math.pow(t, 0.85)) + flare
    for (let j = 0; j <= radSegs; j++) {
      const idx = i * (radSegs + 1) + j
      v.fromBufferAttribute(pos, idx)
      v.sub(center).multiplyScalar(taper).add(center)
      pos.setXYZ(idx, v.x, v.y, v.z)
    }
  }
  trunkGeo.computeVertexNormals()
  group.add(new THREE.Mesh(trunkGeo, barkMat))

  const crown = new THREE.Group()
  crown.position.set(leanX, height, leanZ)
  group.add(crown)

  // Compact fibrous petiole/crown collar
  const collar = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), crownBaseMat)
  collar.scale.set(1, 1.35, 1)
  collar.position.y = -0.25
  crown.add(collar)

  // Merge all 14 arched alpha-cutout fronds into a SINGLE BufferGeometry (1 draw call per palm!)
  const verts: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  let vertOffset = 0

  const frondCount = 14
  const steps = 7
  for (let i = 0; i < frondCount; i++) {
    const tier = i < 5 ? 0 : i < 10 ? 1 : 2 // drooping lower, arching mid, upright upper
    const tierCount = tier === 2 ? 4 : 5
    const idxInTier = tier === 0 ? i : tier === 1 ? i - 5 : i - 10
    const angle = (idxInTier / tierCount) * Math.PI * 2 + tier * 0.72 + (rnd() - 0.5) * 0.28
    const fLen = (tier === 0 ? 5.2 : tier === 1 ? 4.8 : 3.7) * (0.86 + rnd() * 0.26)
    const archY = tier === 0 ? 0.45 : tier === 1 ? 1.55 : 2.35
    const droopY = tier === 0 ? -3.1 : tier === 1 ? -1.55 : -0.45
    const maxHalfW = (tier === 0 ? 1.65 : tier === 1 ? 1.55 : 1.25) * (0.9 + rnd() * 0.2)
    const twist = (rnd() - 0.5) * 0.35

    const cosA = Math.cos(angle)
    const sinA = Math.sin(angle)

    for (let s = 0; s <= steps; s++) {
      const u = s / steps
      const r = u * fLen
      const y = Math.sin(u * Math.PI * 0.75) * archY + u * u * droopY
      const hw = maxHalfW
      const vDroop = -hw * 0.22
      const tw = twist * u

      // 3 vertices across frond width (left edge, center spine, right edge)
      const localPts: Array<[number, number, number, number]> = [
        [r, y + vDroop + tw, -hw, 0],
        [r, y + 0.08, 0, 0.5],
        [r, y + vDroop - tw, hw, 1],
      ]
      for (const [lx, ly, lz, vCoord] of localPts) {
        const wx = lx * cosA - lz * sinA
        const wz = lx * sinA + lz * cosA
        verts.push(wx, ly, wz)
        uvs.push(u, vCoord)
      }
      if (s < steps) {
        const base = vertOffset + s * 3
        const next = vertOffset + (s + 1) * 3
        indices.push(base, base + 1, next, base + 1, next + 1, next)
        indices.push(base + 1, base + 2, next + 1, base + 2, next + 2, next + 1)
      }
    }
    vertOffset += (steps + 1) * 3
  }

  const frondsGeo = new THREE.BufferGeometry()
  frondsGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  frondsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  frondsGeo.setIndex(indices)
  frondsGeo.computeVertexNormals()
  crown.add(new THREE.Mesh(frondsGeo, frondMat))

  return { group, crown, phase: rnd() * Math.PI * 2 }
}

const THEMES = {
  night: {
    top: 0x050a1c,
    upperMid: 0x101c42,
    lowerMid: 0x2c244c,
    horizon: 0x6e3b56,
    glow: 0xe88a68,
    fog: 0x121c38,
    fogDensity: 0.0038,
    stars: 0.96,
    sunKey: 0x8fb4f5,
    sunInt: 0.95,
    rimColor: 0xff9a6c,
    rimInt: 0.85,
    warmInt: 2.35,
    hemiSky: 0x3b4e86,
    hemiGround: 0x1a1524,
    hemiInt: 0.95,
    waterDeep: 0x051326,
    waterShallow: 0x143852,
    waterSpec: 0xffd394,
    moonOp: 0.95,
    sunOp: 0.0,
    lightsOn: 1.0,
    fireworksOn: 1.0,
    cloudShadow: 0x181c3a,
    cloudRim: 0xc87464,
    cloudOp: 0.44,
    headland: 0x131b34,
    mist: 0x2a2748,
    mistOp: 0.24,
    sandDry: 0x5c4a3c,
    sandWet: 0x242028,
  },
  dusk: {
    top: 0x141b48,
    upperMid: 0x4b3166,
    lowerMid: 0xa64b68,
    horizon: 0xf4936b,
    glow: 0xffcc7e,
    fog: 0x4b3252,
    fogDensity: 0.0036,
    stars: 0.52,
    sunKey: 0xffa86e,
    sunInt: 1.75,
    rimColor: 0xffbe73,
    rimInt: 1.35,
    warmInt: 2.05,
    hemiSky: 0xda847a,
    hemiGround: 0x2a1f36,
    hemiInt: 1.12,
    waterDeep: 0x102242,
    waterShallow: 0x2d5872,
    waterSpec: 0xffbc75,
    moonOp: 0.22,
    sunOp: 0.88,
    lightsOn: 0.94,
    fireworksOn: 0.92,
    cloudShadow: 0x493158,
    cloudRim: 0xffae78,
    cloudOp: 0.62,
    headland: 0x342848,
    mist: 0xb86f70,
    mistOp: 0.28,
    sandDry: 0x9c765a,
    sandWet: 0x473842,
  },
  day: {
    top: 0x1c6db8,
    upperMid: 0x4da2df,
    lowerMid: 0x8ccaf0,
    horizon: 0xfbe8cc,
    glow: 0xfff4d6,
    fog: 0xa4d3ed,
    fogDensity: 0.0024,
    stars: 0.0,
    sunKey: 0xfff4d8,
    sunInt: 2.4,
    rimColor: 0xffe4b5,
    rimInt: 0.8,
    warmInt: 0.42,
    hemiSky: 0x92d4ff,
    hemiGround: 0x8e795c,
    hemiInt: 1.4,
    waterDeep: 0x0b5882,
    waterShallow: 0x269eb3,
    waterSpec: 0xfff8de,
    moonOp: 0.0,
    sunOp: 0.95,
    lightsOn: 0.22,
    fireworksOn: 0.0,
    cloudShadow: 0xb6cde0,
    cloudRim: 0xfff8ed,
    cloudOp: 0.68,
    headland: 0x6f96b8,
    mist: 0xdcebf5,
    mistOp: 0.22,
    sandDry: 0xd9bc92,
    sandWet: 0x8f7758,
  },
}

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
    renderer.toneMappingExposure = 1.12
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(THEMES.night.fog, THEMES.night.fogDensity)
    scene.fog = fog

    // 36° vertical FOV (~38mm cinema lens) for majestic coastal compression & depth
    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.5, 800)
    camera.position.set(-25.5, 10.6, 52.5)
    camera.lookAt(5.8, 11.4, -13.0)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 248, 220, 1)'],
        [0.2, 'rgba(255, 206, 115, 0.72)'],
        [0.52, 'rgba(240, 134, 68, 0.20)'],
        [1, 'rgba(240, 96, 48, 0)'],
      ]),
    )
    const moonHaloTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 252, 240, 1)'],
        [0.14, 'rgba(235, 244, 255, 0.85)'],
        [0.36, 'rgba(170, 204, 255, 0.24)'],
        [1, 'rgba(110, 150, 220, 0)'],
      ]),
    )
    const sunHaloTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 252, 232, 1)'],
        [0.18, 'rgba(255, 214, 138, 0.88)'],
        [0.48, 'rgba(255, 146, 84, 0.28)'],
        [1, 'rgba(244, 102, 62, 0)'],
      ]),
    )
    const cloudTex = trackTex(makePainterlyCloudTexture(3107))
    const cloudTexB = trackTex(makePainterlyCloudTexture(7823))

    const dummy = new THREE.Object3D()

    // =========================================================================
    // 1. CINEMATIC CALIFORNIA COASTAL SKY DOME + VOLUMETRIC CLOUDS + STARS
    // =========================================================================
    const skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color(THEMES.night.top) },
      uUpperMidColor: { value: new THREE.Color(THEMES.night.upperMid) },
      uLowerMidColor: { value: new THREE.Color(THEMES.night.lowerMid) },
      uHorizonColor: { value: new THREE.Color(THEMES.night.horizon) },
      uGlowColor: { value: new THREE.Color(THEMES.night.glow) },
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
        uniform vec3 uUpperMidColor;
        uniform vec3 uLowerMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowColor;
        varying vec3 vDir;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);

          // 4-stop velvety California twilight-to-zenith gradient
          vec3 col = mix(uHorizonColor, uLowerMidColor, smoothstep(0.0, 0.14, h));
          col = mix(col, uUpperMidColor, smoothstep(0.11, 0.36, h));
          col = mix(col, uTopColor, smoothstep(0.32, 0.82, h));

          // Luminous Pacific horizon afterglow (backlighting the pier & palms)
          vec3 glowDir = normalize(vec3(-0.18, 0.045, -0.98));
          float sunDot = max(dot(d, glowDir), 0.0);
          float horizonBand = exp(-h * 7.5);
          col += uGlowColor * pow(sunDot, 4.0) * 0.44 * (0.35 + 0.65 * horizonBand);
          col += uGlowColor * pow(sunDot, 18.0) * 0.28 * horizonBand;

          // Subtle film dither to eliminate sky gradient banding
          col += (hash(gl_FragCoord.xy) - 0.5) * 0.004;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(380, 32, 24), skyMat))

    // Twinkling multi-hued stars (custom GLSL Points)
    const starCount = isAndroid ? 360 : 720
    const starPos = new Float32Array(starCount * 3)
    const starCol = new Float32Array(starCount * 3)
    const starSeed = new Float32Array(starCount)
    const starRnd = mulberry32(1909)
    const starPalette = [
      new THREE.Color(0xfff4e0),
      new THREE.Color(0xdceaff),
      new THREE.Color(0xffe4b8),
      new THREE.Color(0xffffff),
    ]
    for (let i = 0; i < starCount; i++) {
      const theta = starRnd() * Math.PI * 2
      const elev = 0.09 + Math.pow(starRnd(), 0.72) * 0.82
      const rad = 340
      const rHoriz = Math.cos(elev * Math.PI * 0.5) * rad
      starPos[i * 3] = Math.cos(theta) * rHoriz
      starPos[i * 3 + 1] = Math.sin(elev * Math.PI * 0.5) * rad
      starPos[i * 3 + 2] = Math.sin(theta) * rHoriz
      const c = starPalette[i % starPalette.length]
      starCol[i * 3] = c.r
      starCol[i * 3 + 1] = c.g
      starCol[i * 3 + 2] = c.b
      starSeed[i] = starRnd() * 6.283
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    starGeo.setAttribute('aSeed', new THREE.BufferAttribute(starSeed, 1))
    const starUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: THEMES.night.stars },
      uPixelRatio: { value: renderer.getPixelRatio() },
    }
    const starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: starUniforms,
      vertexShader: `
        attribute vec3 color;
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          float tw = 0.62 + 0.38 * sin(uTime * (1.4 + fract(aSeed) * 2.2) + aSeed * 11.0);
          vAlpha = tw * smoothstep(28.0, 95.0, position.y);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (1.3 + fract(aSeed * 3.7) * 1.9) * uPixelRatio;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 5.5);
          gl_FragColor = vec4(vColor, core * vAlpha * uOpacity);
        }
      `,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Moon & Setting Sun sprites
    const moonMat = new THREE.SpriteMaterial({
      map: moonHaloTex,
      transparent: true,
      opacity: THEMES.night.moonOp,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    })
    const moonSprite = new THREE.Sprite(moonMat)
    moonSprite.position.set(-48, 86, -240)
    moonSprite.scale.set(34, 34, 1)
    scene.add(moonSprite)

    const sunMat = new THREE.SpriteMaterial({
      map: sunHaloTex,
      transparent: true,
      opacity: THEMES.night.sunOp,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    })
    const sunSprite = new THREE.Sprite(sunMat)
    sunSprite.position.set(-42, 24, -245)
    sunSprite.scale.set(66, 66, 1)
    scene.add(sunSprite)

    // Layered painterly volumetric clouds (rim-lit undersides + drifting motion)
    const cloudUniforms = {
      uMap: { value: cloudTex },
      uShadowColor: { value: new THREE.Color(THEMES.night.cloudShadow) },
      uRimColor: { value: new THREE.Color(THEMES.night.cloudRim) },
      uOpacity: { value: THEMES.night.cloudOp },
    }
    const cloudMatA = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: cloudUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uShadowColor;
        uniform vec3 uRimColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec4 s = texture2D(uMap, vUv);
          if (s.a < 0.01) discard;
          // G channel encodes lower rim-lit belly; blend warm golden/coral rim onto cool cloud body
          vec3 col = mix(uShadowColor, uRimColor, smoothstep(0.28, 0.92, s.g));
          gl_FragColor = vec4(col, s.a * uOpacity);
        }
      `,
    })
    const cloudMatB = cloudMatA.clone()
    cloudMatB.uniforms = {
      uMap: { value: cloudTexB },
      uShadowColor: cloudUniforms.uShadowColor,
      uRimColor: cloudUniforms.uRimColor,
      uOpacity: cloudUniforms.uOpacity,
    }

    interface CloudItem {
      mesh: THREE.Mesh
      baseX: number
      speed: number
      wrapMin: number
      wrapMax: number
    }
    const clouds: CloudItem[] = []
    const cloudSpecs: Array<[number, number, number, number, number, number, boolean]> = [
      [-155, 58, -235, 118, 42, 0.65, true],
      [-68, 44, -225, 110, 38, 0.82, false],
      [28, 62, -242, 134, 46, 0.58, true],
      [124, 48, -230, 122, 42, 0.74, false],
      [-120, 32, -205, 88, 30, 0.95, false],
      [-18, 28, -200, 96, 32, 0.88, true],
      [88, 34, -210, 102, 34, 0.78, false],
      [-180, 82, -255, 140, 48, 0.52, true],
      [62, 86, -260, 148, 50, 0.48, false],
      [182, 68, -245, 128, 44, 0.62, true],
    ]
    const cloudPlaneGeo = new THREE.PlaneGeometry(1, 1)
    for (const [cx, cy, cz, cw, ch, spd, useA] of cloudSpecs) {
      const m = new THREE.Mesh(cloudPlaneGeo, useA ? cloudMatA : cloudMatB)
      m.position.set(cx, cy, cz)
      m.scale.set(cw, ch, 1)
      m.lookAt(0, cy * 0.75, 45)
      scene.add(m)
      clouds.push({ mesh: m, baseX: cx, speed: spd, wrapMin: -230, wrapMax: 240 })
    }

    // =========================================================================
    // 2. DISTANT MALIBU / SANTA MONICA BAY HEADLAND SILHOUETTE + COASTAL MIST
    // =========================================================================
    const headlandShape = new THREE.Shape()
    headlandShape.moveTo(-270, -2)
    const ridgePts: Array<[number, number]> = [
      [-270, 18],
      [-235, 24],
      [-198, 20],
      [-165, 25],
      [-128, 17],
      [-92, 19],
      [-58, 12],
      [-28, 8.5],
      [-4, 4.5],
      [22, 1.2],
      [42, -2],
    ]
    for (const [rx, ry] of ridgePts) headlandShape.lineTo(rx, ry)
    headlandShape.closePath()
    const headlandGeo = new THREE.ShapeGeometry(headlandShape)
    const headlandUniforms = {
      uColor: { value: new THREE.Color(THEMES.night.headland) },
      uHorizonColor: { value: new THREE.Color(THEMES.night.horizon) },
    }
    const headlandMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: headlandUniforms,
      vertexShader: `
        varying vec2 vWorldXY;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXY = wp.xy;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uHorizonColor;
        varying vec2 vWorldXY;
        void main() {
          // Fade coastal mountain ridges softly into horizon mist
          float mist = smoothstep(22.0, 0.0, vWorldXY.y);
          vec3 col = mix(uColor, uHorizonColor, mist * 0.62);
          float alpha = smoothstep(42.0, -40.0, vWorldXY.x) * 0.78;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
    const headlandMesh = new THREE.Mesh(headlandGeo, headlandMat)
    headlandMesh.position.set(-18, -0.5, -205)
    scene.add(headlandMesh)

    // Soft Pacific horizon sea-mist ribbon for true 35mm atmospheric depth
    const mistUniforms = {
      uColor: { value: new THREE.Color(THEMES.night.mist) },
      uOpacity: { value: THEMES.night.mistOp },
    }
    const mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: mistUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float vFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
          float hFade = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
          gl_FragColor = vec4(uColor, vFade * hFade * uOpacity);
        }
      `,
    })
    const horizonMist = new THREE.Mesh(new THREE.PlaneGeometry(440, 26), mistMat)
    horizonMist.position.set(10, 7.5, -168)
    scene.add(horizonMist)

    // =========================================================================
    // 3. LIGHTING (GOLDEN/BLUE-HOUR CALIFORNIA KEY + WARM PIER PRACTICALS)
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(THEMES.night.hemiSky, THEMES.night.hemiGround, THEMES.night.hemiInt)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(THEMES.night.sunKey, THEMES.night.sunInt)
    keyLight.position.set(-48, 36, -68)
    scene.add(keyLight)

    // Warm coastal rim light catching palm fronds, pier edges, and pavilion eaves
    const rimLight = new THREE.DirectionalLight(THEMES.night.rimColor, THEMES.night.rimInt)
    rimLight.position.set(-34, 14, -46)
    scene.add(rimLight)

    const pierWarmLight = new THREE.PointLight(0xffb463, THEMES.night.warmInt, 65, 1.35)
    pierWarmLight.position.set(2, 12.5, -9.5)
    scene.add(pierWarmLight)

    const wheelWarmLight = new THREE.PointLight(0xffc97a, THEMES.night.warmInt * 1.1, 78, 1.3)
    wheelWarmLight.position.set(23.5, 22, -7.5)
    scene.add(wheelWarmLight)

    // =========================================================================
    // 4. PHOTOREALISTIC-STYLIZED PACIFIC OCEAN (CUSTOM GLSL SHADER)
    // =========================================================================
    const oceanUniforms = {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(THEMES.night.waterDeep) },
      uShallowColor: { value: new THREE.Color(THEMES.night.waterShallow) },
      uSkyHorizon: { value: new THREE.Color(THEMES.night.horizon) },
      uSkyMid: { value: new THREE.Color(THEMES.night.upperMid) },
      uSpecColor: { value: new THREE.Color(THEMES.night.waterSpec) },
      uWheelColor: { value: new THREE.Color(0xffcf82) },
      uFogColor: { value: new THREE.Color(THEMES.night.fog) },
      uFogDensity: { value: THEMES.night.fogDensity },
      uLightsOn: { value: THEMES.night.lightsOn },
      uFireworkFlash: { value: 0 },
      uFireworkX: { value: 18 },
      uFireworkColor: { value: new THREE.Color(0xffd27d) },
    }
    const oceanMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWaveH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float shoreX = -18.5 + sin(wp.z * 0.042) * 3.8 + wp.z * 0.16;
          float shoreDist = max(0.0, wp.x - shoreX);
          float swellMask = smoothstep(0.0, 14.0, shoreDist);

          float w1 = sin(wp.x * 0.16 - uTime * 1.15 + wp.z * 0.06) * 0.24;
          float w2 = cos(wp.z * 0.21 + uTime * 0.85 - wp.x * 0.09) * 0.14;
          float w3 = sin((wp.x + wp.z * 0.7) * 0.42 - uTime * 1.9) * 0.055;
          float h = (w1 + w2 + w3) * swellMask;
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
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyMid;
        uniform vec3 uSpecColor;
        uniform vec3 uWheelColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uLightsOn;
        uniform float uFireworkFlash;
        uniform float uFireworkX;
        uniform vec3 uFireworkColor;
        varying vec3 vWorldPos;
        varying float vWaveH;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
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
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p = p * 2.04 + vec2(13.1, 7.7);
            a *= 0.5;
          }
          return v;
        }

        // Delicate wave-broken vertical reflection glint column (NEVER a blurry neon smear!)
        float shimmerGlint(vec2 p, float srcX, float srcZ, float widthX, float lenZ, vec3 n, float t) {
          float dx = (p.x - srcX) / widthX;
          // Reflections stretch toward the viewer (+z) from the light source
          float dz = (p.y - srcZ) / lenZ;
          if (dz < -0.15) return 0.0;
          float colMask = exp(-dx * dx * 1.65) * exp(-max(0.0, dz) * 1.15) * smoothstep(-0.15, 0.08, dz);
          // Crisp horizontal ripple breaks driven by analytical wave normal tilt
          float ripple = sin(p.y * 2.4 + n.z * 9.5 - t * 2.6) * 0.5 + 0.5;
          float micro = sin(p.y * 5.8 - n.x * 11.0 + t * 3.8) * 0.5 + 0.5;
          float sliver = pow(ripple * 0.65 + micro * 0.35, 3.2);
          return colMask * sliver;
        }

        void main() {
          vec2 wp = vWorldPos.xz;
          float shoreX = -18.5 + sin(wp.y * 0.042) * 3.8 + wp.y * 0.16;
          float shoreDist = wp.x - shoreX;
          if (shoreDist < -2.2) discard;

          // Multi-directional analytical wave + micro-ripple normal
          vec2 p1 = wp * 0.24 + vec2(-uTime * 0.36, uTime * 0.18);
          vec2 p2 = wp * 0.62 + vec2(uTime * 0.42, -uTime * 0.31);
          float r1 = fbm(p1);
          float r2 = fbm(p2);
          float nx = (r1 - 0.5) * 0.26 + (r2 - 0.5) * 0.22 + cos(wp.x * 0.16 - uTime * 1.15) * 0.10;
          float nz = (r2 - 0.5) * 0.32 - (r1 - 0.5) * 0.18 + sin(wp.y * 0.22 + uTime * 0.9) * 0.12;
          vec3 N = normalize(vec3(nx, 1.0, nz));
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Schlick Fresnel sky reflection
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

          // Water body color: coastal shallow turquoise-slate near beach -> deep Pacific indigo
          float shallowMix = 1.0 - smoothstep(0.0, 26.0, max(0.0, shoreDist));
          vec3 waterBody = mix(uDeepColor, uShallowColor, shallowMix * 0.72);
          vec3 skyRefl = mix(uSkyMid, uSkyHorizon, pow(1.0 - NdotV, 1.45));
          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.88, 0.0, 0.92));

          // Crisp glittering golden moon/sunset sun-path sparkles across the Pacific
          vec3 L = normalize(vec3(-0.22, 0.20, -0.95));
          vec3 H = normalize(L + V);
          float NdotH = max(dot(N, H), 0.0);
          float broadSpec = pow(NdotH, 34.0) * 0.42;
          float glitter = pow(NdotH, 210.0) * 2.2;
          col += uSpecColor * (broadSpec + glitter);

          // Delicate shimmering light glints from Ferris wheel, pier lamps & Santa Monica sign
          if (uLightsOn > 0.02) {
            // Ferris wheel warm champagne & accent glints (broken into fine wave slivers)
            float wGlint1 = shimmerGlint(wp, 23.5, -12.6, 8.5, 42.0, N, uTime);
            float wGlint2 = shimmerGlint(wp, 18.0, -12.6, 5.5, 34.0, N, uTime * 1.15);
            col += mix(vec3(1.0, 0.86, 0.58), uWheelColor, 0.45) * (wGlint1 * 0.72 + wGlint2 * 0.36) * uLightsOn;

            // Warm golden boardwalk lamp reflection streaks along the pier
            float pierGlint =
              shimmerGlint(wp, -4.0, -9.0, 4.5, 28.0, N, uTime * 0.92) +
              shimmerGlint(wp, 6.5, -9.0, 5.0, 30.0, N, uTime * 1.04) +
              shimmerGlint(wp, 15.0, -9.0, 4.2, 26.0, N, uTime * 0.98);
            col += vec3(1.0, 0.78, 0.44) * pierGlint * 0.42 * uLightsOn;

            // Subtle Santa Monica sign cyan-gold glint near shore
            float signGlint = shimmerGlint(wp, -12.5, -11.5, 3.6, 22.0, N, uTime * 0.96);
            col += vec3(0.55, 0.88, 1.0) * signGlint * 0.28 * uLightsOn;

            // Firework momentary glints on the wave crests
            if (uFireworkFlash > 0.01) {
              float fwG = shimmerGlint(wp, uFireworkX, -22.0, 14.0, 55.0, N, uTime * 1.3);
              col += uFireworkColor * fwG * uFireworkFlash * 0.85;
            }
          }

          // Layered translucent California shoreline surf foam curling onto wet sand
          float foamNoise = fbm(wp * 0.42 + vec2(-uTime * 0.25, uTime * 0.12));
          float swashPhase = sin(shoreDist * 0.78 - uTime * 1.45 + foamNoise * 3.8);
          float surfLine1 = smoothstep(0.62, 0.92, swashPhase) * smoothstep(16.0, 1.5, shoreDist) * smoothstep(-1.5, 0.5, shoreDist);
          float lacyEdge = smoothstep(2.4, -0.4, shoreDist + (foamNoise - 0.5) * 2.2) * (0.45 + 0.55 * foamNoise);
          float foamMask = clamp(surfLine1 * 0.65 + lacyEdge * 0.82, 0.0, 0.9);
          vec3 foamCol = mix(vec3(0.88, 0.92, 0.96), uSkyHorizon * 1.15, 0.35);
          col = mix(col, foamCol, foamMask * 0.86);

          // Soft alpha feathering at the very edge of the swash zone
          float alpha = smoothstep(-2.0, 0.9, shoreDist + (foamNoise - 0.5) * 1.6);

          // Exponential distance fog matching Three.js FogExp2
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
    const oceanGeo = new THREE.PlaneGeometry(360, 280, isAndroid ? 72 : 120, isAndroid ? 56 : 88)
    oceanGeo.rotateX(-Math.PI / 2)
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat)
    oceanMesh.position.set(28, 0, -48)
    scene.add(oceanMesh)

    // =========================================================================
    // 5. GOLDEN CALIFORNIA BEACH & REFLECTIVE WET-SAND SWASH ZONE (CUSTOM GLSL)
    // =========================================================================
    const beachGeo = new THREE.PlaneGeometry(84, 175, 48, 48)
    beachGeo.rotateX(-Math.PI / 2)
    const bPos = beachGeo.attributes.position
    for (let i = 0; i < bPos.count; i++) {
      const lx = bPos.getX(i)
      const lz = bPos.getZ(i)
      const wx = lx - 44
      const wz = lz - 12
      const shoreX = -18.5 + Math.sin(wz * 0.042) * 3.8 + wz * 0.16
      const distInland = shoreX - wx
      // Smooth coastal berm slope: below water at ocean side, gently rising to +3.2m inland
      let y = -0.65
      if (distInland > -6) {
        const t = THREE.MathUtils.clamp((distInland + 6) / 38, 0, 1)
        y = -0.65 + Math.pow(t, 1.15) * 4.1 + Math.sin(wx * 0.12 + wz * 0.09) * 0.12
      }
      bPos.setY(i, y)
    }
    beachGeo.computeVertexNormals()

    const beachUniforms = {
      uTime: { value: 0 },
      uDrySand: { value: new THREE.Color(THEMES.night.sandDry) },
      uWetSand: { value: new THREE.Color(THEMES.night.sandWet) },
      uSkyHorizon: { value: new THREE.Color(THEMES.night.horizon) },
      uFogColor: { value: new THREE.Color(THEMES.night.fog) },
      uFogDensity: { value: THEMES.night.fogDensity },
      uLightsOn: { value: THEMES.night.lightsOn },
    }
    const beachMat = new THREE.ShaderMaterial({
      uniforms: beachUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDrySand;
        uniform vec3 uWetSand;
        uniform vec3 uSkyHorizon;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uLightsOn;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        void main() {
          vec2 wp = vWorldPos.xz;
          float shoreX = -18.5 + sin(wp.y * 0.042) * 3.8 + wp.y * 0.16;
          float inland = shoreX - wp.x;

          // Subtle coastal wind-rippled sand grain
          float ripple = sin(wp.x * 1.4 + sin(wp.y * 0.5) * 1.2) * 0.04;
          float grain = (hash(floor(wp * 6.0)) - 0.5) * 0.045;

          // Wet reflective swash sand near waterline -> warm dry golden-umber sand inland
          float wetMask = 1.0 - smoothstep(0.0, 7.5, inland);
          vec3 sand = mix(uDrySand, uWetSand, wetMask) + ripple + grain;

          // Soft grazing sky & warm pier glow reflection on wet swash sand
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(vNormal, V), 0.0), 3.2);
          sand = mix(sand, uSkyHorizon * 0.78, wetMask * fresnel * 0.62);

          // Warm golden spill from pier lamps & Santa Monica sign onto nearby beach sand
          float dPier = length(wp - vec2(-16.0, -11.0));
          sand += vec3(1.0, 0.72, 0.42) * exp(-dPier * 0.055) * 0.24 * uLightsOn;

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          sand = mix(sand, uFogColor, clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(sand, 1.0);
        }
      `,
    })
    const beachMesh = new THREE.Mesh(beachGeo, beachMat)
    beachMesh.position.set(-44, 0, -12)
    scene.add(beachMesh)

    // =========================================================================
    // 6. WEATHERED SANTA MONICA PIER DECK, PILINGS & AUTHENTIC ARCHITECTURE
    // =========================================================================
    const pierGroup = new THREE.Group()
    scene.add(pierGroup)

    const PIER_Y = 6.4
    const PIER_Z = -12.2
    const PIER_W = 12.6
    const PIER_START_X = -26.0
    const PIER_END_X = 46.5
    const PIER_LEN = PIER_END_X - PIER_START_X
    const PIER_MID_X = (PIER_START_X + PIER_END_X) * 0.5

    const { map: plankMap, roughnessMap: plankRough } = makePierPlankTextures()
    trackTex(plankMap)
    trackTex(plankRough)

    const deckMat = new THREE.MeshStandardMaterial({
      map: plankMap,
      roughnessMap: plankRough,
      roughness: 0.72,
      metalness: 0.06,
    })
    const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(PIER_LEN, 0.52, PIER_W), deckMat)
    deckMesh.position.set(PIER_MID_X, PIER_Y - 0.26, PIER_Z)
    pierGroup.add(deckMesh)

    // Weathered dark coastal timber curb & fascia beams along front/back deck edges
    const darkTimberMat = new THREE.MeshStandardMaterial({
      color: 0x352c28,
      roughness: 0.88,
      metalness: 0.04,
    })
    const fasciaGeo = new THREE.BoxGeometry(PIER_LEN + 0.3, 0.68, 0.42)
    const frontFascia = new THREE.Mesh(fasciaGeo, darkTimberMat)
    frontFascia.position.set(PIER_MID_X, PIER_Y - 0.42, PIER_Z + PIER_W * 0.5 + 0.08)
    const backFascia = new THREE.Mesh(fasciaGeo, darkTimberMat)
    backFascia.position.set(PIER_MID_X, PIER_Y - 0.42, PIER_Z - PIER_W * 0.5 - 0.08)
    pierGroup.add(frontFascia, backFascia)

    // Weathered timber pilings with mossy dark waterline bases (InstancedMesh)
    const pilingTex = trackTex(makePilingWoodTexture())
    const pilingMat = new THREE.MeshStandardMaterial({
      map: pilingTex,
      roughness: 0.92,
      metalness: 0.02,
    })
    const bentCount = 15
    const rowsPerBent = 3
    const pilingCount = bentCount * rowsPerBent
    const pilingGeo = new THREE.CylinderGeometry(0.24, 0.28, 8.6, 8)
    const pilingInst = new THREE.InstancedMesh(pilingGeo, pilingMat, pilingCount)

    // Subtle shadowed longitudinal stringers & slender X-bracing underneath deck
    const braceGeo = new THREE.BoxGeometry(0.14, 0.14, 1.0)
    const braceInst = new THREE.InstancedMesh(braceGeo, darkTimberMat, bentCount * 2)
    const capGeo = new THREE.BoxGeometry(0.36, 0.38, PIER_W + 0.4)
    const capInst = new THREE.InstancedMesh(capGeo, darkTimberMat, bentCount)

    let pIdx = 0
    let bIdx = 0
    for (let i = 0; i < bentCount; i++) {
      const x = PIER_START_X + 2.5 + (i / (bentCount - 1)) * (PIER_LEN - 4.5)
      // Transverse timber pile cap beam under deck
      dummy.position.set(x, PIER_Y - 0.72, PIER_Z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      capInst.setMatrixAt(i, dummy.matrix)

      const zOffsets = [-PIER_W * 0.44, 0, PIER_W * 0.44]
      for (const dz of zOffsets) {
        dummy.position.set(x, PIER_Y - 4.7, PIER_Z + dz)
        dummy.rotation.set(0, (i + pIdx) * 0.7, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        pilingInst.setMatrixAt(pIdx++, dummy.matrix)
      }

      // Slender dark diagonal bracing tucked beneath the front bay
      for (const dir of [-1, 1]) {
        dummy.position.set(x, PIER_Y - 2.65, PIER_Z + PIER_W * 0.22)
        dummy.rotation.set(dir * 0.56, 0, 0)
        dummy.scale.set(1, 1, 5.9)
        dummy.updateMatrix()
        braceInst.setMatrixAt(bIdx++, dummy.matrix)
      }
    }
    pilingInst.instanceMatrix.needsUpdate = true
    capInst.instanceMatrix.needsUpdate = true
    braceInst.instanceMatrix.needsUpdate = true
    pierGroup.add(pilingInst, capInst, braceInst)

    // Boardwalk front timber railings (InstancedMesh posts + continuous top/mid rails)
    const postCount = 34
    const postGeo = new THREE.BoxGeometry(0.14, 1.15, 0.14)
    const postInst = new THREE.InstancedMesh(postGeo, darkTimberMat, postCount)
    for (let i = 0; i < postCount; i++) {
      const x = PIER_START_X + 1.0 + (i / (postCount - 1)) * (PIER_LEN - 2.0)
      dummy.position.set(x, PIER_Y + 0.58, PIER_Z + PIER_W * 0.5 - 0.12)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      postInst.setMatrixAt(i, dummy.matrix)
    }
    postInst.instanceMatrix.needsUpdate = true
    pierGroup.add(postInst)

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(PIER_LEN - 1.5, 0.11, 0.18), darkTimberMat)
    topRail.position.set(PIER_MID_X, PIER_Y + 1.14, PIER_Z + PIER_W * 0.5 - 0.12)
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(PIER_LEN - 1.5, 0.08, 0.12), darkTimberMat)
    midRail.position.set(PIER_MID_X, PIER_Y + 0.62, PIER_Z + PIER_W * 0.5 - 0.12)
    pierGroup.add(topRail, midRail)

    // =========================================================================
    // 7. ARCHITECTURALLY FAITHFUL ARCHED "SANTA MONICA" NEON PIER SIGN
    // =========================================================================
    const signGroup = new THREE.Group()
    signGroup.position.set(-13.2, PIER_Y, PIER_Z + 0.4)
    signGroup.rotation.y = 0.26
    pierGroup.add(signGroup)

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1b2330,
      metalness: 0.78,
      roughness: 0.34,
    })

    // Slender dark steel structural pylon legs framing the boardwalk
    const pylonGeo = new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8)
    for (const sx of [-4.6, 4.6]) {
      const pylon = new THREE.Mesh(pylonGeo, steelMat)
      pylon.position.set(sx, 3.1, 0)
      signGroup.add(pylon)
      // Base pedestal collar
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.55, 8), steelMat)
      base.position.set(sx, 0.28, 0)
      signGroup.add(base)
    }

    const { map: signMap, emissiveMap: signEmissive } = makeSantaMonicaSignTextures()
    trackTex(signMap)
    trackTex(signEmissive)
    const signBoardMat = new THREE.MeshStandardMaterial({
      map: signMap,
      emissiveMap: signEmissive,
      emissive: new THREE.Color(0xfff4d4),
      emissiveIntensity: 1.85,
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.38,
      metalness: 0.18,
      side: THREE.DoubleSide,
    })
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 4.0), signBoardMat)
    signBoard.position.set(0, 6.95, 0)
    signGroup.add(signBoard)

    // =========================================================================
    // 8. AUTHENTIC SILHOUETTE-RICH SEASIDE PAVILIONS (LOOFF HIPPODROME & ARCADE)
    // =========================================================================
    const pavilionEmissiveMats: THREE.MeshStandardMaterial[] = []
    const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x262c3a, roughness: 0.76, metalness: 0.12 })
    const roofTerraMat = new THREE.MeshStandardMaterial({ color: 0x7c3e32, roughness: 0.78, metalness: 0.08 })
    const trimCreamMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb8, roughness: 0.75 })
    const awningTexRed = trackTex(makeCoastalAwningTexture('#9e3c32', '#efe4cf'))
    const awningTexTeal = trackTex(makeCoastalAwningTexture('#235466', '#efe4cf'))
    const awningMatRed = new THREE.MeshStandardMaterial({ map: awningTexRed, roughness: 0.85, side: THREE.DoubleSide })
    const awningMatTeal = new THREE.MeshStandardMaterial({ map: awningTexTeal, roughness: 0.85, side: THREE.DoubleSide })

    // 8A. Historic Looff Hippodrome / Carousel Pavilion (warm stucco, hipped roof + glowing cupola turret!)
    {
      const g = new THREE.Group()
      g.position.set(-2.6, PIER_Y, PIER_Z - 3.3)
      pierGroup.add(g)

      const { map, emissiveMap } = makeSeasidePavilionTextures('#cbbba6', '#4a3d38', 4, 2101)
      trackTex(map)
      trackTex(emissiveMap)
      const frontMat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        emissive: new THREE.Color(0xffc978),
        emissiveIntensity: 1.45,
        roughness: 0.78,
      })
      pavilionEmissiveMats.push(frontMat)
      const sideMat = new THREE.MeshStandardMaterial({ color: 0x9b8c7c, roughness: 0.85 })

      const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.4, 4.8), [
        sideMat,
        sideMat,
        roofSlateMat,
        sideMat,
        frontMat,
        sideMat,
      ])
      body.position.y = 2.2
      g.add(body)

      // Architectural hipped roof with overhanging eaves
      const hipRoof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 2.5, 4), roofTerraMat)
      hipRoof.rotation.y = Math.PI / 4
      hipRoof.scale.set(1.06, 1.0, 0.58)
      hipRoof.position.y = 5.55
      g.add(hipRoof)

      // Octagonal Carousel Cupola Lantern Turret at peak
      const cupolaGlassMat = new THREE.MeshStandardMaterial({
        color: 0xffe4a8,
        emissive: new THREE.Color(0xffbe5c),
        emissiveIntensity: 1.6,
        roughness: 0.3,
      })
      pavilionEmissiveMats.push(cupolaGlassMat)
      const cupolaBody = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.22, 1.35, 8), cupolaGlassMat)
      cupolaBody.position.y = 6.95
      const cupolaRoof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.35, 8), roofSlateMat)
      cupolaRoof.position.y = 8.25
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.1, 6), steelMat)
      finial.position.y = 9.2
      g.add(cupolaBody, cupolaRoof, finial)

      // Softly angled striped seaside canvas awning
      const awning = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 1.6), awningMatRed)
      awning.position.set(0, 3.15, 3.05)
      awning.rotation.x = -0.92
      g.add(awning)
    }

    // 8B. Seaside Arcade & Boardwalk Shops (2 stepped coastal silhouettes with pitched roofs)
    const shopSpecs: Array<{
      x: number
      w: number
      h: number
      d: number
      wall: string
      trim: string
      bays: number
      seed: number
      awningMat: THREE.Material
      roofMat: THREE.Material
    }> = [
      {
        x: 6.4,
        w: 6.8,
        h: 3.85,
        d: 4.4,
        wall: '#9aa8b0',
        trim: '#2c3844',
        bays: 3,
        seed: 2202,
        awningMat: awningMatTeal,
        roofMat: roofSlateMat,
      },
      {
        x: 12.6,
        w: 4.8,
        h: 3.35,
        d: 4.0,
        wall: '#c8b49c',
        trim: '#4a352c',
        bays: 2,
        seed: 2303,
        awningMat: awningMatRed,
        roofMat: roofTerraMat,
      },
    ]

    for (const sp of shopSpecs) {
      const g = new THREE.Group()
      g.position.set(sp.x, PIER_Y, PIER_Z - 3.45)
      pierGroup.add(g)

      const { map, emissiveMap } = makeSeasidePavilionTextures(sp.wall, sp.trim, sp.bays, sp.seed)
      trackTex(map)
      trackTex(emissiveMap)
      const frontMat = new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        emissive: new THREE.Color(0xffc978),
        emissiveIntensity: 1.4,
        roughness: 0.78,
      })
      pavilionEmissiveMats.push(frontMat)
      const sideMat = new THREE.MeshStandardMaterial({ color: sp.wall, roughness: 0.86 })

      const body = new THREE.Mesh(new THREE.BoxGeometry(sp.w, sp.h, sp.d), [
        sideMat,
        sideMat,
        sp.roofMat,
        sideMat,
        frontMat,
        sideMat,
      ])
      body.position.y = sp.h * 0.5
      g.add(body)

      // Crisp overhanging pitched gable/hipped roof
      const roof = new THREE.Mesh(new THREE.ConeGeometry(sp.w * 0.74, 1.75, 4), sp.roofMat)
      roof.rotation.y = Math.PI / 4
      roof.scale.set(1.06, 1.0, (sp.d / sp.w) * 1.15)
      roof.position.y = sp.h + 0.85
      g.add(roof)

      // Subtle cornice fascia strip
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.25, 0.22, sp.d + 0.25), trimCreamMat)
      cornice.position.y = sp.h - 0.04
      g.add(cornice)

      // Coastal striped awning
      const awning = new THREE.Mesh(new THREE.PlaneGeometry(sp.w * 0.88, 1.35), sp.awningMat)
      awning.position.set(0, sp.h * 0.68, sp.d * 0.5 + 0.52)
      awning.rotation.x = -0.95
      g.add(awning)
    }

    // =========================================================================
    // 9. VINTAGE DOUBLE-GLOBE PIER LAMPS & CATENARY EDISON STRING LIGHTS
    // =========================================================================
    const lampXs = [-21.5, -16.5, -7.8, 1.8, 10.2, 16.5, 31.5, 38.5, 44.5]
    const lampPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.085, 3.6, 6), steelMat, lampXs.length)
    const globeMat = new THREE.MeshStandardMaterial({
      color: 0xfff4d6,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
    const globeInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), globeMat, lampXs.length * 2)
    const lampHaloPositions: number[] = []

    lampXs.forEach((lx, i) => {
      const lz = PIER_Z + PIER_W * 0.5 - 0.55
      dummy.position.set(lx, PIER_Y + 1.8, lz)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      lampPoleInst.setMatrixAt(i, dummy.matrix)

      for (const side of [-1, 1]) {
        const gx = lx + side * 0.28
        const gy = PIER_Y + 3.65
        dummy.position.set(gx, gy, lz)
        dummy.updateMatrix()
        globeInst.setMatrixAt(i * 2 + (side === -1 ? 0 : 1), dummy.matrix)
      }
      lampHaloPositions.push(lx, PIER_Y + 3.65, lz)
    })
    lampPoleInst.instanceMatrix.needsUpdate = true
    globeInst.instanceMatrix.needsUpdate = true
    pierGroup.add(lampPoleInst, globeInst)

    // Catenary Edison string lights draped gracefully along the boardwalk
    const stringSpans: Array<[THREE.Vector3, THREE.Vector3]> = [
      [new THREE.Vector3(-16.5, PIER_Y + 3.55, PIER_Z + 5.7), new THREE.Vector3(-7.8, PIER_Y + 3.55, PIER_Z + 5.7)],
      [new THREE.Vector3(-7.8, PIER_Y + 3.55, PIER_Z + 5.7), new THREE.Vector3(1.8, PIER_Y + 3.55, PIER_Z + 5.7)],
      [new THREE.Vector3(1.8, PIER_Y + 3.55, PIER_Z + 5.7), new THREE.Vector3(10.2, PIER_Y + 3.55, PIER_Z + 5.7)],
      [new THREE.Vector3(10.2, PIER_Y + 3.55, PIER_Z + 5.7), new THREE.Vector3(16.5, PIER_Y + 3.55, PIER_Z + 5.7)],
      // Diagonal overhead boardwalk festoons
      [new THREE.Vector3(-7.8, PIER_Y + 3.6, PIER_Z + 5.7), new THREE.Vector3(-2.6, PIER_Y + 4.3, PIER_Z - 0.8)],
      [new THREE.Vector3(1.8, PIER_Y + 3.6, PIER_Z + 5.7), new THREE.Vector3(6.4, PIER_Y + 3.9, PIER_Z - 1.1)],
    ]
    const wireVerts: number[] = []
    const edisonPositions: number[] = []
    const bulbsPerSpan = 10
    for (const [a, b] of stringSpans) {
      const segs = 14
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs
        const t1 = (s + 1) / segs
        const p0 = new THREE.Vector3().lerpVectors(a, b, t0)
        const p1 = new THREE.Vector3().lerpVectors(a, b, t1)
        p0.y -= Math.sin(t0 * Math.PI) * 0.72
        p1.y -= Math.sin(t1 * Math.PI) * 0.72
        wireVerts.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z)
      }
      for (let k = 1; k < bulbsPerSpan; k++) {
        const t = k / bulbsPerSpan
        const p = new THREE.Vector3().lerpVectors(a, b, t)
        p.y -= Math.sin(t * Math.PI) * 0.72 + 0.06
        edisonPositions.push(p.x, p.y, p.z)
      }
    }
    const wireGeo = new THREE.BufferGeometry()
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3))
    pierGroup.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1e2028 })))

    // Combine pier lamp halos + Edison bulb bokeh points into 1 custom additive Points shader!
    const allHaloPos = new Float32Array(lampHaloPositions.length + edisonPositions.length)
    const allHaloSize = new Float32Array((lampHaloPositions.length + edisonPositions.length) / 3)
    const lampCount = lampHaloPositions.length / 3
    allHaloPos.set(lampHaloPositions, 0)
    allHaloPos.set(edisonPositions, lampHaloPositions.length)
    for (let i = 0; i < allHaloSize.length; i++) {
      allHaloSize[i] = i < lampCount ? 3.8 : 1.05
    }
    const pierGlowGeo = new THREE.BufferGeometry()
    pierGlowGeo.setAttribute('position', new THREE.BufferAttribute(allHaloPos, 3))
    pierGlowGeo.setAttribute('aSize', new THREE.BufferAttribute(allHaloSize, 1))
    const pierGlowUniforms = {
      uOpacity: { value: THEMES.night.lightsOn },
      uPixelRatio: { value: renderer.getPixelRatio() },
    }
    const pierGlowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: pierGlowUniforms,
      vertexShader: `
        attribute float aSize;
        uniform float uPixelRatio;
        varying float vIsLamp;
        void main() {
          vIsLamp = step(2.0, aSize);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * 155.0 * uPixelRatio / max(1.0, -mv.z), 2.0, 56.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vIsLamp;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 12.0);
          float halo = exp(-d * d * 3.0) * (vIsLamp > 0.5 ? 0.52 : 0.42);
          vec3 col = mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.96, 0.84), core);
          gl_FragColor = vec4(col, (core * 0.95 + halo) * uOpacity);
        }
      `,
    })
    pierGroup.add(new THREE.Points(pierGlowGeo, pierGlowMat))

    // =========================================================================
    // 10. ARCHITECTURAL-GRADE PACIFIC PARK FERRIS WHEEL
    // =========================================================================
    const wheelGroup = new THREE.Group()
    wheelGroup.position.set(23.5, PIER_Y, PIER_Z - 0.5)
    wheelGroup.rotation.y = -0.16
    pierGroup.add(wheelGroup)

    const HUB_Y = 15.6
    const WHEEL_R = 13.6
    const WHEEL_DEPTH = 0.82
    const SPOKE_COUNT = 20

    // Slender structural A-frame legs with crisp cross-ties & diagonal X-bracing
    const legGeo = new THREE.CylinderGeometry(0.17, 0.24, 17.6, 8)
    const aFrameGroup = new THREE.Group()
    wheelGroup.add(aFrameGroup)

    const legConfigs: Array<[number, number, number]> = [
      [-4.6, 1.55, 0.275],
      [4.6, 1.55, -0.275],
      [-4.6, -1.55, 0.275],
      [4.6, -1.55, -0.275],
    ]
    for (const [bx, bz, tiltZ] of legConfigs) {
      const leg = new THREE.Mesh(legGeo, steelMat)
      leg.position.set(bx * 0.5, HUB_Y * 0.5, bz)
      leg.rotation.z = tiltZ
      aFrameGroup.add(leg)
    }
    // Horizontal A-frame tie beams
    for (const ty of [4.2, 9.2]) {
      const span = THREE.MathUtils.lerp(8.6, 1.4, ty / HUB_Y)
      for (const bz of [-1.55, 1.55]) {
        const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, span, 6), steelMat)
        tie.rotation.z = Math.PI / 2
        tie.position.set(0, ty, bz)
        aFrameGroup.add(tie)
      }
    }

    // Central rotating wheel assembly
    const wheelSpinner = new THREE.Group()
    wheelSpinner.position.set(0, HUB_Y, 0)
    wheelGroup.add(wheelSpinner)

    // Ultra-fine concentric dual-plane steel truss rims (NO thick plastic pipes!)
    const rimSpecs: Array<[number, number]> = [
      [WHEEL_R, 0.095],
      [WHEEL_R - 0.55, 0.072],
      [WHEEL_R * 0.72, 0.068],
      [WHEEL_R * 0.42, 0.058],
    ]
    for (const [rad, tube] of rimSpecs) {
      const tGeo = new THREE.TorusGeometry(rad, tube, 8, 64)
      for (const zSign of [-1, 1]) {
        const rim = new THREE.Mesh(tGeo, steelMat)
        rim.position.z = zSign * WHEEL_DEPTH
        wheelSpinner.add(rim)
      }
    }

    // Instanced ultra-fine radial spokes + diagonal truss web struts + cross-ties (1 draw call!)
    const rodCount = SPOKE_COUNT * 2 + SPOKE_COUNT * 2 + SPOKE_COUNT * 2
    const rodGeo = new THREE.CylinderGeometry(0.042, 0.042, 1.0, 5)
    const rodInst = new THREE.InstancedMesh(rodGeo, steelMat, rodCount)
    let rIdx = 0
    const pA = new THREE.Vector3()
    const pB = new THREE.Vector3()
    const dirV = new THREE.Vector3()
    const upY = new THREE.Vector3(0, 1, 0)
    const quat = new THREE.Quaternion()

    const placeRod = (a: THREE.Vector3, b: THREE.Vector3, thickness = 1.0) => {
      dirV.subVectors(b, a)
      const len = dirV.length()
      dummy.position.addVectors(a, b).multiplyScalar(0.5)
      quat.setFromUnitVectors(upY, dirV.normalize())
      dummy.quaternion.copy(quat)
      dummy.scale.set(thickness, len, thickness)
      dummy.updateMatrix()
      rodInst.setMatrixAt(rIdx++, dummy.matrix)
    }

    for (let i = 0; i < SPOKE_COUNT; i++) {
      const a0 = (i / SPOKE_COUNT) * Math.PI * 2
      const a1 = ((i + 1) / SPOKE_COUNT) * Math.PI * 2
      const c0 = Math.cos(a0)
      const s0 = Math.sin(a0)
      const c1 = Math.cos(a1)
      const s1 = Math.sin(a1)

      // Front & back radial tension spokes
      for (const zSign of [-1, 1]) {
        pA.set(c0 * 1.1, s0 * 1.1, zSign * WHEEL_DEPTH)
        pB.set(c0 * WHEEL_R, s0 * WHEEL_R, zSign * WHEEL_DEPTH)
        placeRod(pA, pB, 0.95)
      }
      // Cross-laced truss diagonals between outer & inner rim
      pA.set(c0 * (WHEEL_R - 0.55), s0 * (WHEEL_R - 0.55), WHEEL_DEPTH)
      pB.set(c1 * WHEEL_R, s1 * WHEEL_R, -WHEEL_DEPTH)
      placeRod(pA, pB, 0.72)

      pA.set(c0 * WHEEL_R, s0 * WHEEL_R, WHEEL_DEPTH)
      pB.set(c1 * (WHEEL_R - 0.55), s1 * (WHEEL_R - 0.55), -WHEEL_DEPTH)
      placeRod(pA, pB, 0.72)

      // Transverse axle pins at gondola mount & mid-rim
      pA.set(c0 * WHEEL_R, s0 * WHEEL_R, -WHEEL_DEPTH)
      pB.set(c0 * WHEEL_R, s0 * WHEEL_R, WHEEL_DEPTH)
      placeRod(pA, pB, 1.15)

      pA.set(c0 * WHEEL_R * 0.72, s0 * WHEEL_R * 0.72, -WHEEL_DEPTH)
      pB.set(c0 * WHEEL_R * 0.72, s0 * WHEEL_R * 0.72, WHEEL_DEPTH)
      placeRod(pA, pB, 0.82)
    }
    rodInst.instanceMatrix.needsUpdate = true
    wheelSpinner.add(rodInst)

    // Refined architectural hub housing with warm glowing concentric ring
    const hubDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 3.3, 18), steelMat)
    hubDrum.rotation.x = Math.PI / 2
    wheelSpinner.add(hubDrum)

    const hubRingMat = new THREE.MeshStandardMaterial({
      color: 0xfff2cc,
      emissive: new THREE.Color(0xffbd59),
      emissiveIntensity: 1.85,
      roughness: 0.25,
    })
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.12, 8, 28), hubRingMat)
    hubRing.position.z = 1.68
    wheelSpinner.add(hubRing)

    // 20 sleek glass-and-steel gondolas (4 InstancedMeshes = 4 draw calls total!)
    const gondolaBodyMat = new THREE.MeshStandardMaterial({
      color: 0x263447,
      metalness: 0.62,
      roughness: 0.32,
    })
    const gondolaCanopyMat = new THREE.MeshStandardMaterial({
      color: 0xebe4d8,
      roughness: 0.55,
      metalness: 0.15,
    })
    const gondolaWindowMat = new THREE.MeshStandardMaterial({
      color: 0xffefc4,
      emissive: new THREE.Color(0xffb85c),
      emissiveIntensity: 1.45,
      roughness: 0.2,
    })
    const gHangerInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.032, 0.032, 0.75, 5), steelMat, SPOKE_COUNT)
    const gCanopyInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.62, 0.24, 10), gondolaCanopyMat, SPOKE_COUNT)
    const gWindowInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.56, 0.52, 0.56, 10), gondolaWindowMat, SPOKE_COUNT)
    const gBodyInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.54, 0.36, 0.58, 10), gondolaBodyMat, SPOKE_COUNT)
    // Add gondolas directly to wheelGroup (positioned around hub in tick so they stay effortlessly upright!)
    wheelGroup.add(gHangerInst, gCanopyInst, gWindowInst, gBodyInst)

    // 320 delicate pinpoint incandescent/LED bokeh lights on the Ferris wheel (1 GLSL Points draw call!)
    const SPOKE_LEDS = 11
    const RIM_LEDS = 100
    const LED_TOTAL = SPOKE_COUNT * SPOKE_LEDS + RIM_LEDS
    const ledPos = new Float32Array(LED_TOTAL * 3)
    const ledCol = new Float32Array(LED_TOTAL * 3)
    const ledMeta: Array<{ spoke: number; ring: number; isRim: boolean }> = []
    let lIdx = 0
    for (let s = 0; s < SPOKE_COUNT; s++) {
      const ang = (s / SPOKE_COUNT) * Math.PI * 2
      for (let r = 0; r < SPOKE_LEDS; r++) {
        const rad = THREE.MathUtils.lerp(2.2, WHEEL_R - 0.55, r / (SPOKE_LEDS - 1))
        ledPos[lIdx * 3] = Math.cos(ang) * rad
        ledPos[lIdx * 3 + 1] = Math.sin(ang) * rad
        ledPos[lIdx * 3 + 2] = WHEEL_DEPTH + 0.08
        ledMeta.push({ spoke: s, ring: r, isRim: false })
        lIdx++
      }
    }
    for (let k = 0; k < RIM_LEDS; k++) {
      const ang = (k / RIM_LEDS) * Math.PI * 2
      ledPos[lIdx * 3] = Math.cos(ang) * WHEEL_R
      ledPos[lIdx * 3 + 1] = Math.sin(ang) * WHEEL_R
      ledPos[lIdx * 3 + 2] = WHEEL_DEPTH + 0.1
      ledMeta.push({ spoke: (k / RIM_LEDS) * SPOKE_COUNT, ring: SPOKE_LEDS, isRim: true })
      lIdx++
    }
    const ledGeo = new THREE.BufferGeometry()
    ledGeo.setAttribute('position', new THREE.BufferAttribute(ledPos, 3))
    ledGeo.setAttribute('color', new THREE.BufferAttribute(ledCol, 3))
    const ledUniforms = {
      uOpacity: { value: THEMES.night.lightsOn },
      uPixelRatio: { value: renderer.getPixelRatio() },
    }
    const ledMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: ledUniforms,
      vertexShader: `
        attribute vec3 color;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(380.0 * uPixelRatio / max(1.0, -mv.z), 5.0, 22.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 10.0);
          float bokeh = exp(-d * d * 2.6) * 0.82;
          vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.72);
          gl_FragColor = vec4(col * 1.25, (core + bokeh) * (0.28 + 0.72 * uOpacity));
        }
      `,
    })
    wheelSpinner.add(new THREE.Points(ledGeo, ledMat))

    // Subtle atmospheric warm aura behind the Ferris wheel
    const wheelHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xffc675,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const wheelHalo = new THREE.Sprite(wheelHaloMat)
    wheelHalo.position.set(0, HUB_Y, -1.2)
    wheelHalo.scale.set(36, 36, 1)
    wheelGroup.add(wheelHalo)

    // =========================================================================
    // 11. PACIFIC PARK WEST COASTER SILHOUETTE (DELICATE STEEL TRACK + TRAIN)
    // =========================================================================
    const coasterCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(28.5, PIER_Y + 2.2, PIER_Z - 4.2),
        new THREE.Vector3(33.5, PIER_Y + 7.8, PIER_Z - 4.5),
        new THREE.Vector3(39.0, PIER_Y + 4.4, PIER_Z - 3.6),
        new THREE.Vector3(44.2, PIER_Y + 6.8, PIER_Z + 0.2),
        new THREE.Vector3(41.8, PIER_Y + 3.2, PIER_Z + 3.6),
        new THREE.Vector3(35.0, PIER_Y + 5.6, PIER_Z + 3.0),
        new THREE.Vector3(29.8, PIER_Y + 1.8, PIER_Z + 1.2),
      ],
      true,
    )
    const coasterTrackGeo = new THREE.TubeGeometry(coasterCurve, 72, 0.11, 6, true)
    pierGroup.add(new THREE.Mesh(coasterTrackGeo, steelMat))

    const coasterSupCount = 16
    const coasterSupInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 1.0, 5), steelMat, coasterSupCount)
    const tmpP = new THREE.Vector3()
    for (let i = 0; i < coasterSupCount; i++) {
      coasterCurve.getPointAt(i / coasterSupCount, tmpP)
      const h = Math.max(0.5, tmpP.y - PIER_Y)
      dummy.position.set(tmpP.x, PIER_Y + h * 0.5, tmpP.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, h, 1)
      dummy.updateMatrix()
      coasterSupInst.setMatrixAt(i, dummy.matrix)
    }
    coasterSupInst.instanceMatrix.needsUpdate = true
    pierGroup.add(coasterSupInst)

    const coasterCarMat = new THREE.MeshStandardMaterial({
      color: 0xd95f4a,
      emissive: new THREE.Color(0xff9c5a),
      emissiveIntensity: 0.65,
      roughness: 0.4,
    })
    const coasterCarGeo = new THREE.BoxGeometry(0.62, 0.38, 0.92)
    const coasterCars: THREE.Mesh[] = []
    for (let c = 0; c < 4; c++) {
      const car = new THREE.Mesh(coasterCarGeo, coasterCarMat)
      pierGroup.add(car)
      coasterCars.push(car)
    }

    // =========================================================================
    // 12. REALISTIC SCULPTED CALIFORNIA FAN PALMS (ALPHA-CUTOUT SERRATED FRONDS)
    // =========================================================================
    const palmBarkTex = trackTex(makePalmBarkTexture())
    const palmFrondTex = trackTex(makePalmFrondTexture())
    const palmBarkMat = new THREE.MeshStandardMaterial({
      map: palmBarkTex,
      roughness: 0.92,
      metalness: 0.02,
    })
    const palmFrondMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
    })
    const crownBaseMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.92 })

    const palmSpecs: Array<[number, number, number, number, number, number, number]> = [
      // [x, y, z, height, leanX, leanZ, seed] — framing the left beach foreground cleanly
      [-33.5, 2.2, 22.5, 16.4, 2.8, 0.4, 501],
      [-29.2, 1.7, 14.5, 14.2, 3.2, -0.6, 502],
      [-37.5, 2.6, 9.0, 18.2, 2.1, 0.7, 503],
      [-26.4, 1.2, 29.5, 12.8, 2.3, -0.8, 504],
    ]
    const palms = palmSpecs.map(([x, y, z, h, lx, lz, seed]) => {
      const p = buildCaliforniaPalm(palmBarkMat, palmFrondMat, crownBaseMat, h, lx, lz, seed)
      p.group.position.set(x, y, z)
      scene.add(p.group)
      return p
    })

    // =========================================================================
    // 13. CINEMATIC MULTI-STAGE 3D FIREWORKS (RISING EMBER + WILLOW STREAMS + SMOKE)
    // =========================================================================
    const FW_BURSTS = isAndroid ? 3 : 4
    const FW_RAYS_PER_BURST = isAndroid ? 64 : 96
    const FW_TRAIL_STEPS = 5
    const FW_RISER_STEPS = 6
    const FW_PARTICLES_PER_BURST = FW_RAYS_PER_BURST * FW_TRAIL_STEPS + FW_RISER_STEPS
    const FW_TOTAL = FW_BURSTS * FW_PARTICLES_PER_BURST

    const fwPos = new Float32Array(FW_TOTAL * 3)
    const fwCol = new Float32Array(FW_TOTAL * 3)
    const fwSize = new Float32Array(FW_TOTAL)
    const fwRayPos = new Float32Array(FW_BURSTS * FW_RAYS_PER_BURST * 3)
    const fwRayVel = new Float32Array(FW_BURSTS * FW_RAYS_PER_BURST * 3)
    const fwRayCol = new Float32Array(FW_BURSTS * FW_RAYS_PER_BURST * 3)

    const fwGeo = new THREE.BufferGeometry()
    fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3))
    fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3))
    fwGeo.setAttribute('aSize', new THREE.BufferAttribute(fwSize, 1))

    const fwUniforms = {
      uPixelRatio: { value: renderer.getPixelRatio() },
    }
    const fwMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: fwUniforms,
      vertexShader: `
        attribute vec3 color;
        attribute float aSize;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * 185.0 * uPixelRatio / max(1.0, -mv.z), 1.2, 16.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 14.0);
          float halo = exp(-d * d * 3.2) * 0.45;
          vec3 c = vColor * (0.65 + 0.85 * core) + vec3(core * 0.25);
          gl_FragColor = vec4(c, core + halo);
        }
      `,
    })
    const fwPoints = new THREE.Points(fwGeo, fwMat)
    fwPoints.frustumCulled = false
    scene.add(fwPoints)

    // Tasteful Pixar/film firework color pairings (champagne gold, coral-rose, pale cyan, pearl)
    const fwPalettes: Array<[number, number]> = [
      [0xffe4a0, 0xffaa62], // champagne willow gold
      [0xff9e7d, 0xfff3d8], // coral-peach & pearl
      [0x8ae8e8, 0xffe8b0], // seafoam aqua & warm gold
      [0xffcc70, 0xff8ea6], // golden amber & rose
    ]
    const fwRnd = mulberry32(2027)

    interface FireworkBurst {
      origin: THREE.Vector3
      launchY: number
      age: number
      riseDur: number
      life: number
      isWillow: boolean
      colorHex: number
      smokeSprite: THREE.Sprite
      initialized: boolean
    }

    const bursts: FireworkBurst[] = []
    for (let b = 0; b < FW_BURSTS; b++) {
      // Soft wispy translucent smoke-cloud illumination (uses painterly cloud texture, NEVER a solid orb!)
      const smMat = new THREE.SpriteMaterial({
        map: cloudTex,
        color: 0xffd288,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const smokeSprite = new THREE.Sprite(smMat)
      smokeSprite.scale.set(28, 16, 1)
      scene.add(smokeSprite)
      bursts.push({
        origin: new THREE.Vector3(),
        launchY: PIER_Y + 2,
        age: -b * 1.15,
        riseDur: 0.72,
        life: 3.1,
        isWillow: b % 2 === 0,
        colorHex: 0xffe4a0,
        smokeSprite,
        initialized: false,
      })
    }

    const resetBurst = (b: number) => {
      const burst = bursts[b]
      const pal = fwPalettes[Math.floor(fwRnd() * fwPalettes.length)]
      const cA = new THREE.Color(pal[0])
      const cB = new THREE.Color(pal[1])

      const bx = -4 + fwRnd() * 48
      const by = 26 + fwRnd() * 16
      const bz = -30 - fwRnd() * 26
      burst.origin.set(bx, by, bz)
      burst.launchY = PIER_Y + 1.5
      burst.riseDur = 0.65 + fwRnd() * 0.25
      burst.age = 0
      burst.life = 2.6 + fwRnd() * 1.1
      burst.isWillow = fwRnd() > 0.38
      burst.colorHex = pal[0]
      burst.initialized = true

      burst.smokeSprite.position.set(bx, by, bz - 1.5)
      burst.smokeSprite.material.color.setHex(pal[0])

      const rayStart = b * FW_RAYS_PER_BURST
      for (let i = 0; i < FW_RAYS_PER_BURST; i++) {
        const rIdx = (rayStart + i) * 3
        const u = fwRnd() * 2 - 1
        const theta = fwRnd() * Math.PI * 2
        const s = Math.sqrt(Math.max(0, 1 - u * u))
        const dx = s * Math.cos(theta)
        const dy = u
        const dz = s * Math.sin(theta)
        const speed = (burst.isWillow ? 9.2 : 12.8) * (0.68 + fwRnd() * 0.44)
        fwRayPos[rIdx] = bx + dx * 0.6
        fwRayPos[rIdx + 1] = by + dy * 0.6
        fwRayPos[rIdx + 2] = bz + dz * 0.6
        fwRayVel[rIdx] = dx * speed
        fwRayVel[rIdx + 1] = dy * speed + (burst.isWillow ? 2.6 : 1.1)
        fwRayVel[rIdx + 2] = dz * speed

        const mixC = fwRnd() > 0.35 ? cA : cB
        fwRayCol[rIdx] = mixC.r
        fwRayCol[rIdx + 1] = mixC.g
        fwRayCol[rIdx + 2] = mixC.b
      }
    }

    // Pre-seed two delicate bursts mid-bloom for immediate night/dusk magic
    for (let b = 0; b < Math.min(2, FW_BURSTS); b++) {
      resetBurst(b)
      const preT = b === 0 ? 0.62 : 0.34
      bursts[b].age = bursts[b].riseDur + preT
      const rayStart = b * FW_RAYS_PER_BURST
      for (let i = 0; i < FW_RAYS_PER_BURST; i++) {
        const rIdx = (rayStart + i) * 3
        fwRayPos[rIdx] += fwRayVel[rIdx] * preT * 0.78
        fwRayPos[rIdx + 1] += fwRayVel[rIdx + 1] * preT * 0.78 - 2.1 * preT * preT
        fwRayPos[rIdx + 2] += fwRayVel[rIdx + 2] * preT * 0.78
      }
    }

    // =========================================================================
    // 14. DAYTIME GLIDING PELICANS + OPTIONAL NEW YEAR'S DAY CONFETTI
    // =========================================================================
    const pelicanMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.68, side: THREE.DoubleSide })
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xe69524, roughness: 0.5 })
    interface Pelican {
      group: THREE.Group
      leftWing: THREE.Mesh
      rightWing: THREE.Mesh
      speed: number
      baseY: number
      phase: number
    }
    const pelicans: Pelican[] = []
    const wingGeoR = new THREE.BoxGeometry(1.45, 0.06, 0.36)
    wingGeoR.translate(0.72, 0, 0)
    const wingGeoL = new THREE.BoxGeometry(1.45, 0.06, 0.36)
    wingGeoL.translate(-0.72, 0, 0)

    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group()
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.55, 4, 6), pelicanMat)
      body.rotation.x = Math.PI / 2
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.4, 5), beakMat)
      beak.rotation.x = Math.PI / 2
      beak.position.z = 0.48
      const rightWing = new THREE.Mesh(wingGeoR, pelicanMat)
      const leftWing = new THREE.Mesh(wingGeoL, pelicanMat)
      g.add(body, beak, rightWing, leftWing)
      g.rotation.y = Math.PI * 0.44
      g.position.set(-42 + i * 24, 17 + (i % 3) * 4.2, -20 - i * 9)
      scene.add(g)
      pelicans.push({
        group: g,
        leftWing,
        rightWing,
        speed: 4.0 + i * 0.55,
        baseY: 17 + (i % 3) * 4.2,
        phase: i * 1.5,
      })
    }

    const CONFETTI_COUNT = isAndroid ? 80 : 140
    const confettiInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.3, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xffe484, side: THREE.DoubleSide, transparent: true, opacity: 0.86 }),
      CONFETTI_COUNT,
    )
    const confettiData = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
      const r = mulberry32(9000 + i)
      const cPalette = [0xffe082, 0xff9e7d, 0x7de8e0, 0xfff8e6, 0xf5b041]
      confettiInst.setColorAt(i, new THREE.Color(cPalette[i % cPalette.length]))
      return {
        x: (r() - 0.5) * 90,
        y: r() * 40,
        z: -24 + r() * 62,
        vy: 1.3 + r() * 1.6,
        sway: r() * Math.PI * 2,
        rotSpeed: 1.4 + r() * 2.4,
      }
    })
    if (confettiInst.instanceColor) confettiInst.instanceColor.needsUpdate = true
    confettiInst.visible = false
    scene.add(confettiInst)

    // =========================================================================
    // 15. THEME APPLICATION (NIGHT / DUSK / DAY)
    // =========================================================================
    let currentThemeKey: ThemeKey = 'night'
    let fireworksEnabled = 1.0

    const applyTheme = (p: SkyPhase) => {
      const key: ThemeKey = p === 'night' ? 'night' : p === 'dusk' || p === 'dawn' ? 'dusk' : 'day'
      currentThemeKey = key
      const th = THEMES[key]

      skyUniforms.uTopColor.value.setHex(th.top)
      skyUniforms.uUpperMidColor.value.setHex(th.upperMid)
      skyUniforms.uLowerMidColor.value.setHex(th.lowerMid)
      skyUniforms.uHorizonColor.value.setHex(th.horizon)
      skyUniforms.uGlowColor.value.setHex(th.glow)

      cloudUniforms.uShadowColor.value.setHex(th.cloudShadow)
      cloudUniforms.uRimColor.value.setHex(th.cloudRim)
      cloudUniforms.uOpacity.value = th.cloudOp

      headlandUniforms.uColor.value.setHex(th.headland)
      headlandUniforms.uHorizonColor.value.setHex(th.horizon)
      mistUniforms.uColor.value.setHex(th.mist)
      mistUniforms.uOpacity.value = th.mistOp

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      starUniforms.uOpacity.value = th.stars
      moonMat.opacity = th.moonOp
      sunMat.opacity = th.sunOp

      keyLight.color.setHex(th.sunKey)
      keyLight.intensity = th.sunInt
      rimLight.color.setHex(th.rimColor)
      rimLight.intensity = th.rimInt
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiInt
      pierWarmLight.intensity = th.warmInt
      wheelWarmLight.intensity = th.warmInt * 1.1

      oceanUniforms.uDeepColor.value.setHex(th.waterDeep)
      oceanUniforms.uShallowColor.value.setHex(th.waterShallow)
      oceanUniforms.uSkyHorizon.value.setHex(th.horizon)
      oceanUniforms.uSkyMid.value.setHex(th.upperMid)
      oceanUniforms.uSpecColor.value.setHex(th.waterSpec)
      oceanUniforms.uFogColor.value.setHex(th.fog)
      oceanUniforms.uFogDensity.value = th.fogDensity
      oceanUniforms.uLightsOn.value = th.lightsOn

      beachUniforms.uDrySand.value.setHex(th.sandDry)
      beachUniforms.uWetSand.value.setHex(th.sandWet)
      beachUniforms.uSkyHorizon.value.setHex(th.horizon)
      beachUniforms.uFogColor.value.setHex(th.fog)
      beachUniforms.uFogDensity.value = th.fogDensity
      beachUniforms.uLightsOn.value = th.lightsOn

      signBoardMat.emissiveIntensity = 0.25 + th.lightsOn * 1.6
      globeMat.emissiveIntensity = 0.35 + th.lightsOn * 2.0
      hubRingMat.emissiveIntensity = 0.35 + th.lightsOn * 1.55
      gondolaWindowMat.emissiveIntensity = 0.28 + th.lightsOn * 1.35
      pierGlowUniforms.uOpacity.value = th.lightsOn
      ledUniforms.uOpacity.value = th.lightsOn
      wheelHaloMat.opacity = th.lightsOn * 0.28
      for (const bm of pavilionEmissiveMats) bm.emissiveIntensity = 0.22 + th.lightsOn * 1.28

      fireworksEnabled = th.fireworksOn
      fwPoints.visible = fireworksEnabled > 0.05
      if (!fwPoints.visible) {
        for (const b of bursts) b.smokeSprite.material.opacity = 0
        oceanUniforms.uFireworkFlash.value = 0
      }

      const showPelicans = key === 'day' || key === 'dusk'
      for (const pel of pelicans) pel.group.visible = showPelicans
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

    // =========================================================================
    // 16. RESIZE OBSERVER (CACHED DIMS, ZERO LAYOUT THRASHING IN rAF)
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
    // 17. ANIMATION LOOP (14s CINEMA CRANE DRIFT + CONTINUOUS GENTLE AMBIENCE)
    // =========================================================================
    let elapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false
    const tmpColor = new THREE.Color()
    const cGold = new THREE.Color(0xffe6a8)
    const cCoral = new THREE.Color(0xff9c6e)
    const cAqua = new THREE.Color(0x7de8e0)
    const cPearl = new THREE.Color(0xfff8ee)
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
      starUniforms.uTime.value = elapsed
      oceanUniforms.uTime.value = elapsed
      beachUniforms.uTime.value = elapsed

      // Gentle 35mm cinema crane drift
      const drift = Math.sin(elapsed * 0.2)
      const drift2 = Math.cos(elapsed * 0.15)
      camera.position.set(
        -25.5 + drift * 4.8,
        10.5 + Math.sin(elapsed * 0.28) * 0.8,
        52.5 - drift2 * 3.6,
      )
      camTarget.set(5.8 + drift * 1.2, 11.4 + Math.sin(elapsed * 0.24) * 0.4, -13.0)
      camera.lookAt(camTarget)

      // Slowly drift painterly volumetric clouds across the California sky
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > cl.wrapMax) cl.mesh.position.x = cl.wrapMin
      }

      // Rotate Pacific Park Ferris wheel & keep all 20 instanced gondolas perfectly upright
      const wheelAngle = elapsed * 0.21
      wheelSpinner.rotation.z = wheelAngle
      for (let i = 0; i < SPOKE_COUNT; i++) {
        const ang = (i / SPOKE_COUNT) * Math.PI * 2 + wheelAngle
        const gx = Math.cos(ang) * WHEEL_R
        const gy = HUB_Y + Math.sin(ang) * WHEEL_R

        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(1, 1, 1)

        dummy.position.set(gx, gy - 0.36, 0)
        dummy.updateMatrix()
        gHangerInst.setMatrixAt(i, dummy.matrix)

        dummy.position.set(gx, gy - 0.72, 0)
        dummy.updateMatrix()
        gCanopyInst.setMatrixAt(i, dummy.matrix)

        dummy.position.set(gx, gy - 1.08, 0)
        dummy.updateMatrix()
        gWindowInst.setMatrixAt(i, dummy.matrix)

        dummy.position.set(gx, gy - 1.56, 0)
        dummy.updateMatrix()
        gBodyInst.setMatrixAt(i, dummy.matrix)
      }
      gHangerInst.instanceMatrix.needsUpdate = true
      gCanopyInst.instanceMatrix.needsUpdate = true
      gWindowInst.instanceMatrix.needsUpdate = true
      gBodyInst.instanceMatrix.needsUpdate = true

      // Tasteful Pixar Ferris wheel bokeh light choreography (warm champagne, coral-amber, pale turquoise, pearl)
      const ledColAttr = ledGeo.attributes.color as THREE.BufferAttribute
      const patternPhase = (elapsed * 0.14) % 3
      for (let i = 0; i < LED_TOTAL; i++) {
        const { spoke, ring, isRim } = ledMeta[i]
        if (isRim) {
          const twinkle = 0.78 + 0.22 * Math.sin(elapsed * 4.2 + i * 0.65)
          tmpColor.copy(cGold).lerp(cPearl, 0.35 + 0.3 * Math.sin(elapsed * 2.0 + i * 0.3))
          tmpColor.multiplyScalar(twinkle)
        } else if (patternPhase < 1) {
          // Warm champagne-to-coral sweeping spiral
          const w = 0.5 + 0.5 * Math.sin((spoke / SPOKE_COUNT) * Math.PI * 4 + ring * 0.45 - elapsed * 2.8)
          tmpColor.copy(cCoral).lerp(cGold, w)
          tmpColor.multiplyScalar(0.68 + 0.32 * w)
        } else if (patternPhase < 2) {
          // Outward golden-aqua coastal pulse
          const pulse = 0.5 + 0.5 * Math.sin(ring * 0.68 - elapsed * 3.6)
          tmpColor.copy(cAqua).lerp(cGold, pulse)
          tmpColor.multiplyScalar(0.62 + 0.38 * pulse)
        } else {
          // Delicate pearl-champagne shimmer
          const sh = 0.5 + 0.5 * Math.sin(elapsed * 3.8 + spoke * 0.9 + ring * 0.5)
          tmpColor.copy(cGold).lerp(cPearl, sh * 0.7)
          tmpColor.multiplyScalar(0.7 + 0.3 * sh)
        }
        ledCol[i * 3] = tmpColor.r
        ledCol[i * 3 + 1] = tmpColor.g
        ledCol[i * 3 + 2] = tmpColor.b
      }
      ledColAttr.needsUpdate = true

      // Subtle ocean glint tint sync (always stays within warm champagne / coral / seafoam)
      const tintWave = 0.5 + 0.5 * Math.sin(elapsed * 0.55)
      tmpColor.copy(cGold).lerp(patternPhase >= 1 && patternPhase < 2 ? cAqua : cCoral, tintWave * 0.42)
      oceanUniforms.uWheelColor.value.lerp(tmpColor, 0.06)
      wheelHaloMat.color.lerp(tmpColor, 0.06)

      // Gliding West Coaster train
      for (let c = 0; c < coasterCars.length; c++) {
        const u = (elapsed * 0.075 - c * 0.022 + 10) % 1
        const uNext = (u + 0.01) % 1
        coasterCurve.getPointAt(u, coasterPos)
        coasterCurve.getPointAt(uNext, coasterLook)
        coasterCars[c].position.copy(coasterPos).setY(coasterPos.y + 0.24)
        coasterCars[c].lookAt(coasterLook.x, coasterLook.y + 0.24, coasterLook.z)
      }

      // Gentle California ocean breeze swaying palm crowns
      for (const p of palms) {
        p.crown.rotation.z = Math.sin(elapsed * 0.95 + p.phase) * 0.055
        p.crown.rotation.x = Math.cos(elapsed * 0.75 + p.phase * 1.2) * 0.038
      }

      // Multi-stage 3D Fireworks update (rising ember tail -> willow/chrysanthemum streams -> wispy smoke glow)
      if (fireworksEnabled > 0.05) {
        let maxFlash = 0
        let flashX = 18
        let flashHex = 0xffe4a0
        const posAttr = fwGeo.attributes.position as THREE.BufferAttribute
        const colAttr = fwGeo.attributes.color as THREE.BufferAttribute
        const sizeAttr = fwGeo.attributes.aSize as THREE.BufferAttribute

        for (let b = 0; b < FW_BURSTS; b++) {
          const burst = bursts[b]
          burst.age += dt
          const pStart = b * FW_PARTICLES_PER_BURST
          const rayStart = b * FW_RAYS_PER_BURST

          if (burst.age < 0) {
            for (let i = 0; i < FW_PARTICLES_PER_BURST; i++) fwPos[(pStart + i) * 3 + 1] = -999
            burst.smokeSprite.material.opacity = 0
            continue
          }
          if (!burst.initialized || burst.age >= burst.riseDur + burst.life) {
            resetBurst(b)
          }

          const riserOffset = FW_RAYS_PER_BURST * FW_TRAIL_STEPS
          if (burst.age < burst.riseDur) {
            // Stage 1: Delicate rising golden ember tail
            const rt = burst.age / burst.riseDur
            const eased = 1 - Math.pow(1 - rt, 2.1)
            const curY = THREE.MathUtils.lerp(burst.launchY, burst.origin.y, eased)
            for (let i = 0; i < riserOffset; i++) fwPos[(pStart + i) * 3 + 1] = -999
            for (let s = 0; s < FW_RISER_STEPS; s++) {
              const idx = pStart + riserOffset + s
              const lag = s * 0.035
              const st = Math.max(0, rt - lag)
              const sy = THREE.MathUtils.lerp(burst.launchY, burst.origin.y, 1 - Math.pow(1 - st, 2.1))
              fwPos[idx * 3] = burst.origin.x + Math.sin(st * 18 + b) * 0.18
              fwPos[idx * 3 + 1] = sy
              fwPos[idx * 3 + 2] = burst.origin.z
              const lum = (1 - s / FW_RISER_STEPS) * fireworksEnabled * 0.95
              fwCol[idx * 3] = 1.0 * lum
              fwCol[idx * 3 + 1] = 0.86 * lum
              fwCol[idx * 3 + 2] = 0.54 * lum
              fwSize[idx] = s === 0 ? 1.45 : 0.85 * (1 - s / FW_RISER_STEPS)
            }
            burst.smokeSprite.material.opacity = 0
            continue
          }

          // Hide riser once burst detonates
          for (let s = 0; s < FW_RISER_STEPS; s++) fwPos[(pStart + riserOffset + s) * 3 + 1] = -999

          const burstAge = burst.age - burst.riseDur
          const f = burstAge / burst.life
          const drag = burst.isWillow ? 0.966 : 0.96
          const grav = burst.isWillow ? -5.4 : -3.2
          const fade = Math.max(0, 1 - Math.pow(f, 1.55)) * fireworksEnabled

          // Soft translucent smoke-cloud illumination (expands gently & drifts with breeze)
          const smokeOp = Math.sin(Math.min(1, f * 2.2) * Math.PI) * 0.17 * fireworksEnabled * (1 - f * 0.7)
          burst.smokeSprite.material.opacity = Math.max(0, smokeOp)
          burst.smokeSprite.position.x = burst.origin.x + burstAge * 0.85
          burst.smokeSprite.scale.set(22 + f * 26, 13 + f * 15, 1)

          const flashStr = Math.max(0, 1 - f * 3.8) * fireworksEnabled
          if (flashStr > maxFlash) {
            maxFlash = flashStr
            flashX = burst.origin.x
            flashHex = burst.colorHex
          }

          const dragPow = Math.pow(drag, dt * 60)
          const trailDt = burst.isWillow ? 0.085 : 0.062
          for (let i = 0; i < FW_RAYS_PER_BURST; i++) {
            const rIdx = (rayStart + i) * 3
            fwRayVel[rIdx] *= dragPow
            fwRayVel[rIdx + 1] = fwRayVel[rIdx + 1] * dragPow + grav * dt
            fwRayVel[rIdx + 2] *= dragPow

            fwRayPos[rIdx] += fwRayVel[rIdx] * dt
            fwRayPos[rIdx + 1] += fwRayVel[rIdx + 1] * dt
            fwRayPos[rIdx + 2] += fwRayVel[rIdx + 2] * dt

            // Strobe glitter twinkle on willow tips as they droop
            const twinkle = f > 0.35 ? 0.52 + 0.48 * Math.sin(elapsed * 26 + i * 3.7) : 1.0
            for (let tStep = 0; tStep < FW_TRAIL_STEPS; tStep++) {
              const pIdx = pStart + i * FW_TRAIL_STEPS + tStep
              const idx3 = pIdx * 3
              const lag = tStep * trailDt
              fwPos[idx3] = fwRayPos[rIdx] - fwRayVel[rIdx] * lag
              fwPos[idx3 + 1] = fwRayPos[rIdx + 1] - fwRayVel[rIdx + 1] * lag + 0.5 * grav * lag * lag
              fwPos[idx3 + 2] = fwRayPos[rIdx + 2] - fwRayVel[rIdx + 2] * lag

              const tFrac = 1 - tStep / FW_TRAIL_STEPS
              const lum = fade * twinkle * Math.pow(tFrac, 1.55)
              fwCol[idx3] = fwRayCol[rIdx] * lum
              fwCol[idx3 + 1] = fwRayCol[rIdx + 1] * lum
              fwCol[idx3 + 2] = fwRayCol[rIdx + 2] * lum
              fwSize[pIdx] = (tStep === 0 ? 1.55 : 1.05 * tFrac) * (0.65 + 0.35 * fade)
            }
          }
        }
        posAttr.needsUpdate = true
        colAttr.needsUpdate = true
        sizeAttr.needsUpdate = true

        oceanUniforms.uFireworkFlash.value = THREE.MathUtils.lerp(oceanUniforms.uFireworkFlash.value, maxFlash, 0.22)
        oceanUniforms.uFireworkX.value = THREE.MathUtils.lerp(oceanUniforms.uFireworkX.value, flashX, 0.15)
        tmpColor.setHex(flashHex)
        oceanUniforms.uFireworkColor.value.lerp(tmpColor, 0.18)
      }

      // Daytime gliding pelicans
      if (currentThemeKey === 'day' || currentThemeKey === 'dusk') {
        for (const pel of pelicans) {
          pel.group.position.x += pel.speed * dt
          if (pel.group.position.x > 64) pel.group.position.x = -62
          pel.group.position.y = pel.baseY + Math.sin(elapsed * 1.3 + pel.phase) * 1.0
          const flap = Math.sin(elapsed * 4.2 + pel.phase) * 0.38
          pel.rightWing.rotation.z = flap
          pel.leftWing.rotation.z = -flap
        }
      }

      // Floating New Year's Day confetti (daytime NYD only)
      const showConfetti = isNYDRef.current && currentThemeKey === 'day'
      confettiInst.visible = showConfetti
      if (showConfetti) {
        for (let i = 0; i < CONFETTI_COUNT; i++) {
          const cf = confettiData[i]
          cf.y -= cf.vy * dt
          if (cf.y < 1) cf.y = 40
          dummy.position.set(cf.x + Math.sin(elapsed * 1.2 + cf.sway) * 1.7, cf.y, cf.z)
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
