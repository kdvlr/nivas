// Shared SVG materials, 3D atmospheric layers, continuous fractal alpine ranges,
// dense snow-laden forests, sculpted multi-lobe steam clouds, and articulated
// walking/boarding passenger builders for the Polar Express stage.

export interface PolarSceneMeta {
  idx: number
  id: 'hometown' | 'caribou' | 'glacier' | 'corkscrew' | 'icelake' | 'viaduct' | 'station'
  code: string
  name: string
  cameraLabel: string
  accent: string
}

export const POLAR_SCENES: PolarSceneMeta[] = [
  {
    idx: 0,
    id: 'hometown',
    code: '01',
    name: '11:55 PM Hometown Pickup',
    cameraLabel: '3/4 Snowy Street · Boarding',
    accent: '#fbbf24',
  },
  {
    idx: 1,
    id: 'caribou',
    code: '02',
    name: 'Caribou Forest Run',
    cameraLabel: 'High-Speed 5-Layer Tracking',
    accent: '#34d399',
  },
  {
    idx: 2,
    id: 'glacier',
    code: '03',
    name: 'Glacier Gulch Cliff Grade',
    cameraLabel: 'Steep Diagonal Pass · Sparks',
    accent: '#60a5fa',
  },
  {
    idx: 3,
    id: 'corkscrew',
    code: '04',
    name: 'Corkscrew Mountain Spiral',
    cameraLabel: '3-Tier Alpine Corkscrew · Wrap-Around',
    accent: '#a78bfa',
  },
  {
    idx: 4,
    id: 'icelake',
    code: '05',
    name: 'Frozen Ice Lake Drift',
    cameraLabel: '3D Open Ice · Live Cracks',
    accent: '#38bdf8',
  },
  {
    idx: 5,
    id: 'viaduct',
    code: '06',
    name: 'Grand Illuminated Viaduct',
    cameraLabel: '3D 9-Arch Canyon Crossing',
    accent: '#f59e0b',
  },
  {
    idx: 6,
    id: 'station',
    code: '07',
    name: 'North Pole Grand Station',
    cameraLabel: 'Platform Arrival · Disembarking',
    accent: '#fb7185',
  },
]

export const SVG_NS = 'http://www.w3.org/2000/svg'

export function elSVG<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v))
  }
  return node
}

export function mulberry(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const f1 = (n: number): string => n.toFixed(1)
export const polyD = (pts: number[][]): string =>
  'M' + pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' L') + ' Z'

export function jaggedLine(
  a: [number, number],
  b: [number, number],
  rand: () => number,
  rough: number,
  depth: number,
  sag = 0,
): [number, number][] {
  let pts: [number, number][] = [a, b]
  let amp = Math.hypot(b[0] - a[0], b[1] - a[1]) * rough
  for (let d = 0; d < depth; d++) {
    const next: [number, number][] = [pts[0]]
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1]
      const q = pts[i]
      const dx = q[0] - p[0]
      const dy = q[1] - p[1]
      const len = Math.hypot(dx, dy) || 1
      const off = (rand() * 2 - 1) * amp
      next.push([(p[0] + q[0]) / 2 - (dy / len) * off, (p[1] + q[1]) / 2 + (dx / len) * off], q)
    }
    pts = next
    amp *= 0.52
  }
  if (sag) {
    const n = pts.length - 1
    pts = pts.map((p, i) => [p[0], p[1] + Math.sin((Math.PI * i) / n) * sag])
  }
  return pts
}

export function cutAbove(poly: [number, number][], y: number): [number, number][] {
  const out: [number, number][] = [poly[0]]
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1]
    const b = poly[i]
    if (b[1] < y) {
      out.push(b)
      continue
    }
    const t = (y - a[1]) / (b[1] - a[1] || 1)
    out.push([a[0] + (b[0] - a[0]) * t, y])
    break
  }
  return out
}

/**
 * Builds a continuous horizon-to-horizon alpine mountain range (overlapping peaks,
 * ridges, sunlit snow slopes, shadowed rock faces, granite striations, and valley mist).
 */
export function buildAlpineRange(
  parent: SVGElement,
  opts: {
    x0: number
    x1: number
    baseY: number
    peaks: Array<{ x: number; topY: number; halfW: number }>
    seed: number
    litFill: string
    shadeFill: string
    snowFill: string
    mistOpacity?: number
    /** Make the range horizontally seamless across [x0, x1] for scrolling tiles. */
    wrap?: boolean
  },
) {
  const r = mulberry(opts.seed)
  const g = elSVG('g')
  const minTop = Math.min(...opts.peaks.map((p) => p.topY))
  const span = opts.x1 - opts.x0
  const wrap = Boolean(opts.wrap)
  // Snap a frequency to an integer number of cycles across the span so tiles join perfectly
  const fq = (f: number) => (wrap ? (Math.max(1, Math.round((f * span) / (Math.PI * 2))) * Math.PI * 2) / span : f)
  const noise = (x: number, amp: number) =>
    wrap
      ? (Math.sin(x * fq(0.041) + opts.seed) * 0.6 + Math.sin(x * fq(0.093) + opts.seed * 2.1) * 0.4) * amp * 0.5
      : (r() - 0.5) * amp

  // Distant hazy back-range (atmospheric perspective layer) peeking between hero peaks
  {
    const backPts: [number, number][] = [[opts.x0, opts.baseY]]
    const backTop = minTop + (opts.baseY - minTop) * 0.32
    const step = wrap ? span / Math.round(span / 40) : 0
    let x = opts.x0
    while (x <= opts.x1 + (wrap ? 0.5 : 40)) {
      const amp = (opts.baseY - backTop) * 0.5
      const y =
        backTop +
        amp * 0.55 +
        Math.sin(x * fq(0.0062) + opts.seed * 0.37) * amp * 0.42 +
        Math.sin(x * fq(0.017) + opts.seed) * amp * 0.16 +
        noise(x, 18)
      backPts.push([x, y])
      x += wrap ? step : 26 + r() * 30
    }
    backPts.push([opts.x1, opts.baseY])
    g.appendChild(elSVG('path', { d: polyD(backPts), fill: opts.litFill, opacity: 0.5 }))
    // Moonlit snow dusting on the back-range crests
    let crest = ''
    for (let i = 1; i < backPts.length - 2; i++) {
      const a = backPts[i]
      const b = backPts[i + 1]
      if (b[1] < a[1] - 6) crest += `M${f1(a[0])},${f1(a[1] + 2)} L${f1(b[0])},${f1(b[1])} `
    }
    g.appendChild(elSVG('path', { d: crest, style: 'stroke: var(--pe-snow)', 'stroke-width': 2.2, fill: 'none', opacity: 0.38, 'stroke-linecap': 'round' }))
    g.appendChild(elSVG('rect', { x: opts.x0, y: backTop - 40, width: opts.x1 - opts.x0, height: opts.baseY - backTop + 40, fill: 'url(#peMtnHaze)', opacity: 0.9 }))
  }

  // Continuous distant sub-ridge connecting all peaks so there are no empty triangular gaps
  const ridgePts: [number, number][] = [[opts.x0, opts.baseY]]
  for (let x = opts.x0; x <= opts.x1 + 0.5; x += wrap ? span / Math.round(span / 48) : 48) {
    const wave =
      opts.baseY -
      110 -
      Math.sin(x * fq(0.0045) + opts.seed) * 48 -
      Math.cos(x * fq(0.011) + opts.seed * 1.7) * 26 +
      noise(x, 26)
    ridgePts.push([x, wave])
  }
  ridgePts.push([opts.x1, opts.baseY])
  g.appendChild(elSVG('path', { d: polyD(ridgePts), fill: opts.shadeFill, opacity: 0.86 }))

  // Hero sculpted fractal peaks along the range (duplicated one span left/right when wrapping)
  const peakList = wrap
    ? opts.peaks.flatMap((p, idx) => [-span, 0, span].map((off) => ({ ...p, x: p.x + off, idx })))
    : opts.peaks.map((p, idx) => ({ ...p, idx }))
  peakList.forEach((pk) => {
    const idx = pk.idx
    const pr = mulberry(opts.seed + idx * 31 + 7)
    const apex: [number, number] = [pk.x, pk.topY]
    const L = jaggedLine(apex, [pk.x - pk.halfW, opts.baseY], pr, 0.11, 5, 14)
    const R = jaggedLine(apex, [pk.x + pk.halfW, opts.baseY], pr, 0.11, 5, 14)
    const spine = jaggedLine(apex, [pk.x + (pr() - 0.42) * pk.halfW * 0.34, opts.baseY], pr, 0.09, 5, 0)
    // Secondary buttress ridge on the shadow face for a 3-facet sculpted look
    const spine2 = jaggedLine(
      [pk.x + pk.halfW * 0.06, pk.topY + (opts.baseY - pk.topY) * 0.18],
      [pk.x + pk.halfW * (0.48 + pr() * 0.18), opts.baseY],
      pr,
      0.1,
      4,
      0,
    )

    g.appendChild(elSVG('path', { d: polyD([...L, ...R.slice().reverse()]), fill: opts.shadeFill }))
    // Mid-tone shadow buttress facet (reflected skylight)
    g.appendChild(elSVG('path', { d: polyD([...spine2, ...R.slice().reverse()]), fill: opts.litFill, opacity: 0.32 }))
    g.appendChild(elSVG('path', { d: polyD([...L, ...spine.slice().reverse()]), fill: opts.litFill }))

    // Irregular diagonal alpine snowfield (not a flat horizontal cut!)
    const snowYLeft = pk.topY + (opts.baseY - pk.topY) * (0.48 + pr() * 0.16)
    const snowYMid = pk.topY + (opts.baseY - pk.topY) * (0.58 + pr() * 0.14)
    const snowYRight = pk.topY + (opts.baseY - pk.topY) * (0.34 + pr() * 0.14)

    const sL = cutAbove(L, snowYLeft)
    const sS = cutAbove(spine, snowYMid)
    const sR = cutAbove(R, snowYRight)
    if (sL.length > 1 && sS.length > 1) {
      // Organic lower snow edge with melting fingers instead of a straight diagonal cut
      const edge = jaggedLine(sL[sL.length - 1], sS[sS.length - 1], pr, 0.2, 4)
      const litSnow = polyD([...sL, ...edge.slice(1, -1), ...sS.slice().reverse()])
      g.appendChild(elSVG('path', { d: litSnow, fill: opts.snowFill, opacity: 0.9 }))
      g.appendChild(elSVG('path', { d: litSnow, fill: 'url(#peSnowFace)' }))
      // Thin wind-blown snow streaks trailing below the main snowfield
      let streaks = ''
      for (let k = 2; k < edge.length - 2; k += 3) {
        const [ex, ey] = edge[k]
        const len = 14 + pr() * 34
        streaks += `M${f1(ex - 3)},${f1(ey - 2)} L${f1(ex + 3)},${f1(ey - 2)} L${f1(ex - len * 0.35)},${f1(ey + len)} Z `
      }
      g.appendChild(elSVG('path', { d: streaks, fill: opts.snowFill, opacity: 0.55 }))
    }
    if (sR.length > 1 && sS.length > 1) {
      const edgeR = jaggedLine(sS[sS.length - 1], sR[sR.length - 1], pr, 0.2, 4)
      g.appendChild(elSVG('path', { d: polyD([...sS, ...edgeR.slice(1, -1), ...sR.slice().reverse()]), fill: opts.snowFill, opacity: 0.28 }))
    }

    // Crisp moonlit rim-light along the sunward ridge line
    const rimN = Math.max(2, Math.floor(L.length * 0.55))
    let rimD = `M${f1(L[0][0])},${f1(L[0][1])}`
    for (let i = 1; i < rimN; i++) rimD += ` L${f1(L[i][0])},${f1(L[i][1])}`
    g.appendChild(elSVG('path', { d: rimD, stroke: '#ffffff', 'stroke-width': 2, fill: 'none', opacity: 0.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
    const spineN = Math.max(2, Math.floor(spine.length * 0.4))
    let spineD = `M${f1(spine[0][0])},${f1(spine[0][1])}`
    for (let i = 1; i < spineN; i++) spineD += ` L${f1(spine[i][0])},${f1(spine[i][1])}`
    g.appendChild(elSVG('path', { d: spineD, stroke: '#ffffff', 'stroke-width': 1.2, fill: 'none', opacity: 0.28, 'stroke-linejoin': 'round' }))
  })

  // Atmospheric depth haze settling into the lower valleys of the hero range
  g.appendChild(
    elSVG('rect', {
      x: opts.x0,
      y: minTop + (opts.baseY - minTop) * 0.25,
      width: opts.x1 - opts.x0,
      height: (opts.baseY - minTop) * 0.75 + 4,
      fill: 'url(#peMtnHaze)',
      opacity: 0.55,
    }),
  )

  // Atmospheric valley mist ribbon separating this mountain plane from the foreground
  if ((opts.mistOpacity ?? 0.55) > 0) {
    g.appendChild(
      elSVG('rect', {
        x: opts.x0,
        y: opts.baseY - 125,
        width: opts.x1 - opts.x0,
        height: 145,
        fill: 'url(#peValleyMist)',
        opacity: opts.mistOpacity ?? 0.55,
      }),
    )
  }

  parent.appendChild(g)
}

/** Multi-tiered snow-laden spruce tree with organic drooping boughs & deep snow caps. */
export function buildSnowSpruce(
  parent: SVGElement,
  x: number,
  baseY: number,
  height: number,
  foliageDark: string,
  foliageLit: string,
  snowFill: string,
  snowOpacity = 0.88,
) {
  const g = elSVG('g', { transform: `translate(${f1(x)}, ${f1(baseY)})` })
  const trunkW = Math.max(3, height * 0.068)
  g.appendChild(
    elSVG('rect', {
      x: f1(-trunkW / 2),
      y: f1(-height * 0.16),
      width: f1(trunkW),
      height: f1(height * 0.17),
      fill: '#23150e',
    }),
  )
  const tiers = 5
  let darkD = ''
  let litD = ''
  let snowD = ''
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers
    const top = -height + frac * height * 0.64
    const bot = top + height * (0.28 + frac * 0.07)
    const hw = height * (0.14 + frac * 0.19)
    darkD += `M0,${f1(top)} Q${f1(-hw * 0.48)},${f1((top + bot) * 0.52)} ${f1(-hw)},${f1(bot)} Q0,${f1(bot + 6)} ${f1(hw)},${f1(bot)} Q${f1(hw * 0.48)},${f1((top + bot) * 0.52)} 0,${f1(top)} Z `
    litD += `M0,${f1(top)} Q${f1(-hw * 0.48)},${f1((top + bot) * 0.52)} ${f1(-hw)},${f1(bot)} Q${f1(-hw * 0.35)},${f1(bot + 4)} 0,${f1(bot + 3)} Z `
    if (snowOpacity > 0.05) {
      snowD += `M${f1(-hw * 0.88)},${f1(bot - 1.5)} Q${f1(-hw * 0.35)},${f1(bot + 4.5)} 0,${f1(bot + 1)} Q${f1(hw * 0.35)},${f1(bot + 4)} ${f1(hw * 0.85)},${f1(bot - 1.5)} `
    }
  }
  g.appendChild(elSVG('path', { d: darkD, fill: foliageDark }))
  g.appendChild(elSVG('path', { d: litD, fill: foliageLit, opacity: 0.72 }))
  if (snowD) {
    g.appendChild(
      elSVG('path', {
        d: snowD,
        stroke: snowFill,
        'stroke-width': f1(Math.max(2.2, height * 0.036)),
        'stroke-linecap': 'round',
        fill: 'none',
        opacity: snowOpacity,
      }),
    )
  }
  parent.appendChild(g)
}

/** Creates a sculpted 4-lobe billowing volumetric steam cloud (lit crest + shadow belly). */
export function buildSculptedSteamCloud(gold = false): SVGGElement {
  const g = elSVG('g')
  const belly = gold ? '#d97706' : '#64748b'
  const mid = gold ? '#fde047' : '#cbd5e1'
  const crest = gold ? '#fefce8' : '#f8fafc'

  g.appendChild(elSVG('circle', { cx: -10, cy: 6, r: 15, fill: belly, opacity: 0.45 }))
  g.appendChild(elSVG('circle', { cx: 10, cy: 5, r: 14, fill: belly, opacity: 0.4 }))
  g.appendChild(elSVG('circle', { cx: -7, cy: 0, r: 16, fill: mid, opacity: 0.78 }))
  g.appendChild(elSVG('circle', { cx: 9, cy: -2, r: 14, fill: mid, opacity: 0.74 }))
  g.appendChild(elSVG('circle', { cx: 0, cy: -8, r: 15, fill: crest, opacity: 0.92 }))
  g.appendChild(elSVG('circle', { cx: -13, cy: -4, r: 10, fill: crest, opacity: 0.82 }))
  return g
}

export interface WalkingPassengerHandles {
  root: SVGGElement
  legL: SVGLineElement
  legR: SVGLineElement
  armCarry: SVGGElement
}

/**
 * Builds an articulated walking passenger (child in robe/pajamas or winter traveler
 * in coat, fluttering scarf, knit hat, and optional suitcase/gift box) for boarding!
 */
export function buildWalkingPassenger(opts: {
  coatColor: string
  scarfColor: string
  hatColor: string
  scale?: number
  hasGift?: boolean
  isChild?: boolean
}): WalkingPassengerHandles {
  const s = opts.scale ?? 1
  const root = elSVG('g')
  const inner = elSVG('g', { transform: `scale(${f1(s)})` })

  // Ground contact shadow
  inner.appendChild(elSVG('ellipse', { cx: 0, cy: 2, rx: 10, ry: 3, fill: '#09111e', opacity: 0.36 }))

  // Articulated legs (pivoted at hip y = -14)
  const legL = elSVG('line', { x1: -2, y1: -14, x2: -4, y2: 1, stroke: '#1e293b', 'stroke-width': 3.4, 'stroke-linecap': 'round' })
  const legR = elSVG('line', { x1: 2, y1: -14, x2: 4, y2: 1, stroke: '#0f172a', 'stroke-width': 3.4, 'stroke-linecap': 'round' })
  inner.append(legL, legR)

  // Winter Coat / Bathrobe Torso (3D shaded)
  const bodyH = opts.isChild ? 20 : 25
  inner.appendChild(
    elSVG('path', {
      d: `M-8,-12 L8,-12 L5.5,${-12 - bodyH} L-5.5,${-12 - bodyH} Z`,
      fill: opts.coatColor,
      stroke: '#0f172a',
      'stroke-width': 0.9,
    }),
  )
  // Fluttering scarf tail
  inner.appendChild(
    elSVG('path', {
      d: `M-2,${-11 - bodyH} Q-10,${-9 - bodyH} -14,${-5 - bodyH}`,
      stroke: opts.scarfColor,
      'stroke-width': 3.2,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
  )
  inner.appendChild(elSVG('rect', { x: -5.5, y: -13 - bodyH, width: 11, height: 3.5, rx: 1.5, fill: opts.scarfColor }))

  // Head & Knit Winter Hat / Hair
  const headY = -18 - bodyH
  inner.appendChild(elSVG('circle', { cx: 0.5, cy: headY, r: opts.isChild ? 5.2 : 5.6, fill: '#fed7aa' }))
  inner.appendChild(elSVG('path', { d: `M-5,${headY - 1.5} Q0.5,${headY - 10} 6,${headY - 1.5} Z`, fill: opts.hatColor }))
  inner.appendChild(elSVG('circle', { cx: 0.5, cy: headY - 7.5, r: 2.1, fill: '#f8fafc' }))

  // Swinging arm holding suitcase or wrapped gift
  const armCarry = elSVG('g', { transform: `translate(4, ${-9 - bodyH * 0.65})` })
  armCarry.appendChild(elSVG('line', { x1: 0, y1: 0, x2: 5, y2: 9, stroke: opts.coatColor, 'stroke-width': 3, 'stroke-linecap': 'round' }))
  if (opts.hasGift) {
    armCarry.appendChild(elSVG('rect', { x: 2, y: 7, width: 9, height: 8, rx: 1.2, fill: '#dc2626', stroke: '#fde047', 'stroke-width': 0.9 }))
    armCarry.appendChild(elSVG('line', { x1: 6.5, y1: 7, x2: 6.5, y2: 15, stroke: '#fde047', 'stroke-width': 1.5 }))
  } else {
    // Classic brown leather suitcase
    armCarry.appendChild(elSVG('rect', { x: 1, y: 8, width: 10, height: 7, rx: 1.2, fill: '#78350f', stroke: '#d97706', 'stroke-width': 0.8 }))
  }
  inner.appendChild(armCarry)

  root.appendChild(inner)
  return { root, legL, legR, armCarry }
}

export const POLAR_EXPRESS_CSS = `
.polar-express-stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #040814;
  pointer-events: none;
  user-select: none;
}
.polar-express-stage.is-paused * {
  animation-play-state: paused !important;
}
.polar-express-stage .polar-stage-canvas {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 1920px;
  height: 1080px;
  transform-origin: center center;
  overflow: hidden;
  contain: strict;
}
.polar-express-stage svg.polar-sky-svg,
.polar-express-stage svg.polar-scene-svg,
.polar-express-stage canvas.polar-fx-canvas,
.polar-express-stage canvas.polar-main-canvas {
  position: absolute;
  left: 0;
  top: 0;
  width: 1920px;
  height: 1080px;
  display: block;
}
.polar-express-stage canvas.polar-main-canvas {
  will-change: transform;
}
.polar-express-stage.theme-day {
  --pe-sky-1: #1c3f6e;
  --pe-sky-2: #487bb0;
  --pe-sky-3: #95c2e6;
  --pe-sky-4: #e4f1fb;
  --pe-win-glow: #fef3c7;
  --pe-win-op: 0.78;
  --pe-headlight-op: 0.30;
  --pe-lantern-op: 0.45;
  --pe-stars-op: 0;
  --pe-aurora-op: 0;
  --pe-moon-op: 0.22;
  --pe-mtn-lit: #9fb8d1;
  --pe-mtn-shade: #4c6988;
  --pe-mtn-far: #6d89a8;
  --pe-snow: #f8fbff;
  --pe-snow-mid: #d4e4f4;
  --pe-snow-shadow: #92b0ce;
}
.polar-express-stage.theme-dusk {
  --pe-sky-1: #0c142c;
  --pe-sky-2: #272f5f;
  --pe-sky-3: #7d476c;
  --pe-sky-4: #dc9270;
  --pe-win-glow: #fde68a;
  --pe-win-op: 0.96;
  --pe-headlight-op: 0.88;
  --pe-lantern-op: 0.92;
  --pe-stars-op: 0.54;
  --pe-aurora-op: 0.46;
  --pe-moon-op: 0.84;
  --pe-mtn-lit: #7c7498;
  --pe-mtn-shade: #232d4c;
  --pe-mtn-far: #353f64;
  --pe-snow: #e7eef8;
  --pe-snow-mid: #9db3cd;
  --pe-snow-shadow: #445b7c;
}
.polar-express-stage.theme-night {
  --pe-sky-1: #020611;
  --pe-sky-2: #081329;
  --pe-sky-3: #122647;
  --pe-sky-4: #1f3961;
  --pe-win-glow: #fde047;
  --pe-win-op: 0.98;
  --pe-headlight-op: 0.96;
  --pe-lantern-op: 0.98;
  --pe-stars-op: 0.95;
  --pe-aurora-op: 0.88;
  --pe-moon-op: 0.96;
  --pe-mtn-lit: #365076;
  --pe-mtn-shade: #0e1c32;
  --pe-mtn-far: #192b47;
  --pe-snow: #d8e6f6;
  --pe-snow-mid: #7d9bc0;
  --pe-snow-shadow: #294163;
}

@keyframes peBellSwing {
  0%, 100% { transform: rotate(-16deg); }
  50% { transform: rotate(16deg); }
}
@keyframes peAuroraWave {
  0%, 100% { transform: translate3d(-44px, 4px, 0); opacity: 0.84; }
  50% { transform: translate3d(44px, -10px, 0); opacity: 1; }
}
@keyframes peAuroraWaveB {
  0%, 100% { transform: translate3d(38px, -6px, 0); opacity: 0.78; }
  50% { transform: translate3d(-42px, 8px, 0); opacity: 0.96; }
}
@keyframes peAuroraGlowBreathe {
  0%, 100% { opacity: 0.56; }
  50% { opacity: 0.88; }
}
@keyframes peChimneySmoke {
  0% { transform: translate3d(0, 0, 0) scale(0.45); opacity: 0.72; }
  100% { transform: translate3d(26px, -68px, 0) scale(1.85); opacity: 0; }
}
@keyframes peCampfireFlicker {
  0%, 100% { opacity: 0.82; }
  50% { opacity: 1; }
}
@keyframes peWaterGlitter {
  0%, 100% { opacity: 0.48; }
  50% { opacity: 0.92; }
}
@keyframes peEiffelGlint {
  0%, 70%, 100% { opacity: 0.08; }
  84% { opacity: 1; }
}
@keyframes peSleighSky {
  0% { transform: translate3d(-260px, 20px, 0) rotate(-3deg); }
  50% { transform: translate3d(960px, -22px, 0) rotate(1deg); }
  100% { transform: translate3d(2180px, -48px, 0) rotate(-2deg); }
}
@keyframes peMistDrift {
  0%, 100% { transform: translateX(-32px); opacity: 0.42; }
  50% { transform: translateX(32px); opacity: 0.74; }
}
.pe-bell-swing { transform-box: fill-box; transform-origin: 50% 0%; animation: peBellSwing 0.9s ease-in-out infinite; }
.pe-aurora-a { animation: peAuroraWave 18s ease-in-out infinite; will-change: transform, opacity; }
.pe-aurora-b { animation: peAuroraWaveB 24s ease-in-out -7s infinite; will-change: transform, opacity; }
.pe-aurora-glow { animation: peAuroraGlowBreathe 14s ease-in-out infinite; }
.pe-house-smoke-1 { animation: peChimneySmoke 4.4s ease-out infinite; }
.pe-house-smoke-2 { animation: peChimneySmoke 4.4s ease-out 2.2s infinite; }
.pe-hobo-fire { animation: peCampfireFlicker 0.55s ease-in-out infinite; }
.pe-glitter { animation: peWaterGlitter 3.2s ease-in-out infinite; }
.pe-eiffel-spark { animation: peEiffelGlint var(--sp-dur, 0.72s) ease-in-out var(--sp-del, 0s) infinite; }
.pe-sleigh-flight { animation: peSleighSky 28s linear infinite; }
.pe-mist-drift { animation: peMistDrift 14s ease-in-out infinite; }
`

export const POLAR_SHARED_DEFS = `<defs>
  <filter id="peBloom" x="-30%" y="-60%" width="160%" height="220%">
    <feGaussianBlur stdDeviation="9" />
  </filter>
  <filter id="peBloomWide" x="-40%" y="-80%" width="180%" height="260%">
    <feGaussianBlur stdDeviation="22" />
  </filter>
  <filter id="peSoft" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur stdDeviation="3" />
  </filter>
  <linearGradient id="peMtnHaze" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" style="stop-color: var(--pe-sky-4); stop-opacity: 0" />
    <stop offset="55%" style="stop-color: var(--pe-sky-4); stop-opacity: 0.18" />
    <stop offset="100%" style="stop-color: var(--pe-sky-4); stop-opacity: 0.62" />
  </linearGradient>
  <linearGradient id="peSnowFace" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" style="stop-color: #ffffff; stop-opacity: 0.55" />
    <stop offset="45%" style="stop-color: var(--pe-snow); stop-opacity: 0" />
    <stop offset="100%" style="stop-color: var(--pe-snow-shadow); stop-opacity: 0.45" />
  </linearGradient>
  <radialGradient id="peHorizonGlow" cx="50%" cy="100%" r="75%">
    <stop offset="0%" style="stop-color: var(--pe-sky-4); stop-opacity: 0.85" />
    <stop offset="45%" style="stop-color: var(--pe-sky-3); stop-opacity: 0.35" />
    <stop offset="100%" style="stop-color: var(--pe-sky-2); stop-opacity: 0" />
  </radialGradient>
  <radialGradient id="peMilkyWay" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#c7d2fe" stop-opacity="0.16" />
    <stop offset="40%" stop-color="#a5b4fc" stop-opacity="0.08" />
    <stop offset="100%" stop-color="#1e1b4b" stop-opacity="0" />
  </radialGradient>
  <radialGradient id="peMoonDisc" cx="38%" cy="34%" r="70%">
    <stop offset="0%" stop-color="#fffef5" />
    <stop offset="55%" stop-color="#f6f1d8" />
    <stop offset="100%" stop-color="#d9d2b4" />
  </radialGradient>
  <radialGradient id="peMoonHaloWide" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.30" />
    <stop offset="35%" stop-color="#bae6fd" stop-opacity="0.10" />
    <stop offset="100%" stop-color="#bae6fd" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="peGroundSnow" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" style="stop-color: var(--pe-snow-mid)" />
    <stop offset="35%" style="stop-color: var(--pe-snow)" />
    <stop offset="100%" style="stop-color: var(--pe-snow-mid)" />
  </linearGradient>
  <linearGradient id="peGroundShade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" style="stop-color: var(--pe-snow-shadow); stop-opacity: 0.0" />
    <stop offset="100%" style="stop-color: var(--pe-snow-shadow); stop-opacity: 0.75" />
  </linearGradient>
  <linearGradient id="peSkyGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" style="stop-color: var(--pe-sky-1)" />
    <stop offset="38%" style="stop-color: var(--pe-sky-2)" />
    <stop offset="76%" style="stop-color: var(--pe-sky-3)" />
    <stop offset="100%" style="stop-color: var(--pe-sky-4)" />
  </linearGradient>
  <radialGradient id="peAuroraGlowGreen" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#34d399" stop-opacity="0.30" />
    <stop offset="46%" stop-color="#06b6d4" stop-opacity="0.12" />
    <stop offset="100%" stop-color="#020611" stop-opacity="0" />
  </radialGradient>
  <radialGradient id="peAuroraGlowViolet" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#c084fc" stop-opacity="0.26" />
    <stop offset="50%" stop-color="#6366f1" stop-opacity="0.10" />
    <stop offset="100%" stop-color="#020611" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="peAuroraCurtainA" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0%" stop-color="#4ade80" stop-opacity="0" />
    <stop offset="12%" stop-color="#34d399" stop-opacity="0.64" />
    <stop offset="28%" stop-color="#2dd4bf" stop-opacity="0.40" />
    <stop offset="48%" stop-color="#38bdf8" stop-opacity="0.17" />
    <stop offset="68%" stop-color="#a78bfa" stop-opacity="0.06" />
    <stop offset="84%" stop-color="#c084fc" stop-opacity="0" />
    <stop offset="100%" stop-color="#c084fc" stop-opacity="0" />
  </linearGradient>
  <linearGradient id="peAuroraCurtainB" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0%" stop-color="#2dd4bf" stop-opacity="0" />
    <stop offset="14%" stop-color="#22d3ee" stop-opacity="0.46" />
    <stop offset="36%" stop-color="#818cf8" stop-opacity="0.28" />
    <stop offset="58%" stop-color="#e879f9" stop-opacity="0.13" />
    <stop offset="78%" stop-color="#f472b6" stop-opacity="0" />
    <stop offset="100%" stop-color="#f472b6" stop-opacity="0" />
  </linearGradient>
  <linearGradient id="peAuroraRayA" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0%" stop-color="#86efac" stop-opacity="0" />
    <stop offset="10%" stop-color="#6ee7b7" stop-opacity="0.54" />
    <stop offset="32%" stop-color="#2dd4bf" stop-opacity="0.28" />
    <stop offset="62%" stop-color="#818cf8" stop-opacity="0.10" />
    <stop offset="86%" stop-color="#c084fc" stop-opacity="0" />
    <stop offset="100%" stop-color="#c084fc" stop-opacity="0" />
  </linearGradient>
  <linearGradient id="peAuroraRayB" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0%" stop-color="#67e8f9" stop-opacity="0" />
    <stop offset="12%" stop-color="#38bdf8" stop-opacity="0.42" />
    <stop offset="40%" stop-color="#a78bfa" stop-opacity="0.21" />
    <stop offset="72%" stop-color="#e879f9" stop-opacity="0.08" />
    <stop offset="92%" stop-color="#f472b6" stop-opacity="0" />
    <stop offset="100%" stop-color="#f472b6" stop-opacity="0" />
  </linearGradient>
  <linearGradient id="peAuroraRim" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#34d399" stop-opacity="0" />
    <stop offset="14%" stop-color="#86efac" stop-opacity="0.82" />
    <stop offset="50%" stop-color="#5eead4" stop-opacity="0.90" />
    <stop offset="86%" stop-color="#67e8f9" stop-opacity="0.66" />
    <stop offset="100%" stop-color="#c084fc" stop-opacity="0" />
  </linearGradient>
  <radialGradient id="peMoonHalo" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#fefce8" stop-opacity="0.96" />
    <stop offset="28%" stop-color="#fde68a" stop-opacity="0.38" />
    <stop offset="100%" stop-color="#fde68a" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="peValleyMist" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#dbeafe" stop-opacity="0" />
    <stop offset="55%" stop-color="#bfdbfe" stop-opacity="0.22" />
    <stop offset="100%" stop-color="#93c5fd" stop-opacity="0.46" />
  </linearGradient>
  <radialGradient id="peWarmHalo" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95" />
    <stop offset="42%" stop-color="#f59e0b" stop-opacity="0.44" />
    <stop offset="100%" stop-color="#ea580c" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="peLampCone" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#fef08a" stop-opacity="0.52" />
    <stop offset="65%" stop-color="#f59e0b" stop-opacity="0.16" />
    <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
  </linearGradient>
  <linearGradient id="peHeadlightCone" x1="0" y1="0.5" x2="1" y2="0.5">
    <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.94" />
    <stop offset="42%" stop-color="#fde047" stop-opacity="0.36" />
    <stop offset="100%" stop-color="#fef08a" stop-opacity="0" />
  </linearGradient>
  <radialGradient id="peFrontHeadlight" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#ffffff" stop-opacity="1" />
    <stop offset="30%" stop-color="#fef08a" stop-opacity="0.78" />
    <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="peWinInteriorGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#fffbeb" />
    <stop offset="42%" stop-color="#fde047" />
    <stop offset="100%" stop-color="#d97706" />
  </linearGradient>
  <linearGradient id="peBoilerGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#2c3748" />
    <stop offset="16%" stop-color="#5a6b82" />
    <stop offset="34%" stop-color="#202835" />
    <stop offset="72%" stop-color="#0f141c" />
    <stop offset="100%" stop-color="#06090e" />
  </linearGradient>
  <linearGradient id="peSmokeboxGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#475569" />
    <stop offset="22%" stop-color="#7588a0" />
    <stop offset="56%" stop-color="#253040" />
    <stop offset="100%" stop-color="#0d121a" />
  </linearGradient>
  <linearGradient id="peBrassGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#fef9c3" />
    <stop offset="28%" stop-color="#eab308" />
    <stop offset="70%" stop-color="#a16207" />
    <stop offset="100%" stop-color="#5c3606" />
  </linearGradient>
  <linearGradient id="peSteelRod" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#f8fafc" />
    <stop offset="48%" stop-color="#94a3b8" />
    <stop offset="100%" stop-color="#334155" />
  </linearGradient>
  <linearGradient id="pePullmanNavy" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#23436e" />
    <stop offset="42%" stop-color="#142947" />
    <stop offset="100%" stop-color="#081221" />
  </linearGradient>
  <linearGradient id="pePullmanCrimson" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#a61e1e" />
    <stop offset="48%" stop-color="#7f1d1d" />
    <stop offset="100%" stop-color="#450a0a" />
  </linearGradient>
  <linearGradient id="peRoofCrown" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#475569" />
    <stop offset="45%" stop-color="#1e293b" />
    <stop offset="100%" stop-color="#0f172a" />
  </linearGradient>
  <linearGradient id="peIceLakeGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#0d233d" />
    <stop offset="26%" stop-color="#1a436e" />
    <stop offset="62%" stop-color="#235c8f" />
    <stop offset="88%" stop-color="#14375c" />
    <stop offset="100%" stop-color="#0a1d33" />
  </linearGradient>
  <linearGradient id="peIceSheen" x1="0" y1="0" x2="1" y2="0.4">
    <stop offset="0%" stop-color="#bae6fd" stop-opacity="0" />
    <stop offset="35%" stop-color="#e0f2fe" stop-opacity="0.16" />
    <stop offset="65%" stop-color="#7dd3fc" stop-opacity="0.12" />
    <stop offset="100%" stop-color="#bae6fd" stop-opacity="0" />
  </linearGradient>
  <linearGradient id="peViaductStone" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#526278" />
    <stop offset="52%" stop-color="#374559" />
    <stop offset="100%" stop-color="#1e293b" />
  </linearGradient>
  <linearGradient id="peBrickGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#87332b" />
    <stop offset="55%" stop-color="#61211b" />
    <stop offset="100%" stop-color="#3d130f" />
  </linearGradient>
  <linearGradient id="peBrickShade" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#4d1a15" />
    <stop offset="100%" stop-color="#260c0a" />
  </linearGradient>
</defs>`

export const POLAR_BASE_SVG = `<canvas class="polar-main-canvas"></canvas>`
