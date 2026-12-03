import {
  POLAR_SCENES,
  buildAlpineRange,
  buildSnowSpruce,
  buildWalkingPassenger,
  elSVG,
  f1,
  mulberry,
  type WalkingPassengerHandles,
} from './polarExpressScenes'
import {
  CONSIST_FRONT_X,
  CONSIST_REAR_X,
  buildBerkshireConsist,
  buildTrack,
  type ConsistHandles,
} from './polarExpressTrain'

export interface PolarExpressDynamicState {
  ornamentCount: number
  choresAllDone: boolean
  isEve: boolean
  isXmasDay: boolean
}

export interface PolarExpressEngineOptions {
  initialScene?: number
  initialPaused?: boolean
  state: PolarExpressDynamicState
  onSceneChange?: (idx: number) => void
}

export interface PolarExpressController {
  goToScene: (idx: number) => void
  advanceScene: () => void
  updateState: (state: PolarExpressDynamicState) => void
  setPaused: (paused: boolean) => void
  destroy: () => void
}

const REL_TREE_ORNAMENTS: Array<[number, number, string, number]> = [
  [0, -258, '#ef4444', 6.5],
  [-24, -222, '#facc15', 6],
  [24, -216, '#38bdf8', 6],
  [-2, -196, '#fb7185', 6.5],
  [-42, -178, '#fde047', 6.5],
  [40, -174, '#22c55e', 6],
  [-15, -156, '#f8fafc', 6],
  [18, -152, '#ef4444', 6.5],
  [-62, -134, '#38bdf8', 6.5],
  [62, -130, '#facc15', 6.5],
  [-32, -118, '#fb7185', 6.5],
  [4, -114, '#fde047', 7],
  [38, -110, '#ef4444', 6.5],
  [-78, -88, '#facc15', 7],
  [-45, -82, '#22c55e', 6.5],
  [-12, -76, '#38bdf8', 7],
  [24, -76, '#f43f5e', 7],
  [58, -82, '#f8fafc', 6.5],
  [82, -88, '#ef4444', 6.5],
  [-92, -46, '#fb7185', 7],
  [-54, -38, '#fde047', 7.5],
  [-14, -34, '#ef4444', 7],
  [28, -34, '#38bdf8', 7],
  [72, -42, '#facc15', 7.5],
]

const easeOutCubic = (u: number) => 1 - Math.pow(1 - u, 3)
const easeInCubic = (u: number) => u * u * u

function stepPassengerStride(p: WalkingPassengerHandles, phase: number, isWalking: boolean) {
  const swing = isWalking ? Math.sin(phase) * 5.2 : 0
  p.legL.setAttribute('x2', f1(-2 + swing))
  p.legR.setAttribute('x2', f1(2 - swing))
  p.armCarry.setAttribute('transform', `translate(4, -22) rotate(${f1(swing * 2.2)})`)
}

interface Boarder {
  p: WalkingPassengerHandles
  door: number // index into consist.doorLocalX
  offset: number // start distance to the right of the door (screen px)
  dy: number // start depth below rail (screen px, foreground)
  delay: number
}

/**
 * Walks a passenger from the foreground up to a coach door, steps up and fades
 * inside. `t` is seconds since boarding began; returns nothing, drives the DOM.
 */
function driveBoarder(b: Boarder, t: number, tSec: number, doorX: number, railY: number, walkDur: number) {
  const startX = doorX + b.offset
  const startY = railY + b.dy
  const bt = t - b.delay
  if (t < 0) {
    b.p.root.style.opacity = '0'
    return
  }
  if (bt < 0) {
    // Waiting on the platform, fading in as the doors open
    b.p.root.style.opacity = f1(Math.min(1, t / 0.6))
    b.p.root.setAttribute('transform', `translate(${f1(startX)}, ${f1(startY)}) scale(-1, 1)`)
    stepPassengerStride(b.p, 0, false)
    return
  }
  if (bt >= walkDur) {
    b.p.root.style.opacity = '0'
    return
  }
  const p = bt / walkDur
  const px = startX + (doorX - startX) * p
  const stepUp = p > 0.82 ? ((p - 0.82) / 0.18) * 14 : 0
  const py = startY + (railY - 4 - startY) * Math.min(1, p / 0.82) - stepUp
  const bob = -Math.abs(Math.sin(tSec * 7.4)) * 2.2
  b.p.root.style.opacity = f1(p > 0.9 ? 1 - (p - 0.9) / 0.1 : 1)
  b.p.root.setAttribute('transform', `translate(${f1(px)}, ${f1(py + bob)}) scale(-1, 1)`)
  stepPassengerStride(b.p, tSec * 7.4, true)
}

/**
 * Steps a passenger out of an open coach door down onto the North Pole platform,
 * walks them right toward the plaza Christmas tree, and lets them gather there.
 */
function driveDisembarker(
  b: Boarder,
  t: number,
  tSec: number,
  doorX: number,
  railY: number,
  targetX: number,
  walkDur: number,
) {
  const bt = t - b.delay
  if (t < 0 || bt < 0) {
    b.p.root.style.opacity = '0'
    return
  }
  const endY = railY + b.dy
  if (bt >= walkDur) {
    // Arrived at the plaza — stand admiring the Christmas tree
    b.p.root.style.opacity = '1'
    b.p.root.setAttribute('transform', `translate(${f1(targetX)}, ${f1(endY)}) scale(1, 1)`)
    stepPassengerStride(b.p, 0, false)
    return
  }
  const p = bt / walkDur
  // First 14%: step out of the glowing doorway down onto the platform
  const stepFrac = Math.min(1, p / 0.14)
  const walkFrac = Math.max(0, (p - 0.14) / 0.86)
  const px = doorX + (targetX - doorX) * walkFrac
  const py = railY - 16 + (endY - (railY - 16)) * stepFrac
  const bob = -Math.abs(Math.sin(tSec * 7.4)) * 2.2
  const fadeIn = Math.min(1, p / 0.08)
  b.p.root.style.opacity = f1(fadeIn)
  b.p.root.setAttribute('transform', `translate(${f1(px)}, ${f1(py + bob)}) scale(1, 1)`)
  stepPassengerStride(b.p, tSec * 7.4, true)
}

export function mountPolarExpress(host: HTMLElement, options: PolarExpressEngineOptions): PolarExpressController {
  let activeIdx = ((options.initialScene ?? 0) % POLAR_SCENES.length + POLAR_SCENES.length) % POLAR_SCENES.length
  let isPaused = Boolean(options.initialPaused)
  let dynState: PolarExpressDynamicState = { ...options.state }
  let destroyed = false
  let rafId = 0

  const skyDecor = host.querySelector('#peSkyDecor') as SVGGElement
  const sceneRoot = host.querySelector('#peSceneRoot') as SVGGElement
  const fxCanvas = host.querySelector('canvas.polar-fx-canvas') as HTMLCanvasElement | null
  const fxCtx = fxCanvas ? fxCanvas.getContext('2d') : null

  // =========================================================================
  // 1. SHARED SKY: stars, aurora, moon, Christmas Eve sleigh (isolated SVG layer)
  // =========================================================================
  let sleighGroup: SVGGElement | null = null
  {
    const r = mulberry(1225)
    const starsG = elSVG('g', { style: 'opacity: var(--pe-stars-op)' })
    let whiteStarsD = ''
    let goldStarsD = ''
    for (let i = 0; i < 95; i++) {
      const cx = 18 + r() * 1884
      const cy = 16 + r() * 510
      const rad = 0.7 + r() * 1.4
      const circleD = `M${f1(cx - rad)},${f1(cy)} a${f1(rad)},${f1(rad)} 0 1,0 ${f1(rad * 2)},0 a${f1(rad)},${f1(rad)} 0 1,0 ${f1(-rad * 2)},0 `
      if (i % 5 === 0) goldStarsD += circleD
      else whiteStarsD += circleD
    }
    starsG.appendChild(elSVG('path', { d: whiteStarsD, fill: '#f8fafc', opacity: 0.72 }))
    starsG.appendChild(elSVG('path', { d: goldStarsD, fill: '#fef08a', opacity: 0.85 }))
    skyDecor.appendChild(starsG)

    // Multi-layered GPU-friendly Aurora Borealis (zero blur filters, zero masks, zero blend modes, zero per-ray animations)
    const auroraG = elSVG('g', { style: 'opacity: var(--pe-aurora-op)' })

    // 1. Soft atmospheric sky glow
    const auroraGlow = elSVG('g', { class: 'pe-aurora-glow' })
    auroraGlow.appendChild(elSVG('ellipse', { cx: 680, cy: 235, rx: 640, ry: 210, fill: 'url(#peAuroraGlowGreen)' }))
    auroraGlow.appendChild(elSVG('ellipse', { cx: 1320, cy: 190, rx: 560, ry: 185, fill: 'url(#peAuroraGlowViolet)' }))
    auroraG.appendChild(auroraGlow)

    const buildAuroraCurtain = (opts: {
      cls: string
      fill: string
      rayFill: string
      rim: boolean
      xStart: number
      xEnd: number
      steps: number
      rayCount: number
      seed: number
      baseY: (x: number) => number
      heightAt: (x: number) => number
      tiltX: number
    }) => {
      const cg = elSVG('g', { class: opts.cls })
      const topPts: Array<[number, number]> = []
      const botPts: Array<[number, number]> = []
      for (let i = 0; i <= opts.steps; i++) {
        const t = i / opts.steps
        const x = opts.xStart + (opts.xEnd - opts.xStart) * t
        const by = opts.baseY(x)
        const h = opts.heightAt(x)
        botPts.push([x, by])
        topPts.push([x + opts.tiltX, Math.min(-40, by - h * 1.45)])
      }
      let ribbonD = `M${f1(botPts[0][0])},${f1(botPts[0][1])}`
      for (let i = 1; i < botPts.length; i++) ribbonD += ` L${f1(botPts[i][0])},${f1(botPts[i][1])}`
      for (let i = topPts.length - 1; i >= 0; i--) ribbonD += ` L${f1(topPts[i][0])},${f1(topPts[i][1])}`
      ribbonD += ' Z'
      cg.appendChild(elSVG('path', { d: ribbonD, fill: opts.fill }))

      // Soft feathered vertical magnetic-field rays collapsed into 2 static paths (outer feather + bright core)
      const rr = mulberry(opts.seed)
      let outerRaysD = ''
      let innerRaysD = ''
      for (let i = 0; i < opts.rayCount; i++) {
        const u = (i + 0.5) / opts.rayCount
        const edgeFade = Math.sin(u * Math.PI)
        if (edgeFade < 0.18) continue
        const rx = opts.xStart + 90 + (opts.xEnd - opts.xStart - 180) * u + (rr() - 0.5) * 38
        const by = opts.baseY(rx)
        const rh = opts.heightAt(rx) * (0.75 + rr() * 0.65) * (0.65 + 0.35 * edgeFade)
        const rw = (18 + rr() * 30) * (0.7 + 0.3 * edgeFade)
        outerRaysD += `M${f1(rx - rw * 0.85)},${f1(by + 6)} L${f1(rx + rw * 0.85)},${f1(by + 6)} L${f1(rx + opts.tiltX + rw * 0.42)},${f1(by - rh)} L${f1(rx + opts.tiltX - rw * 0.42)},${f1(by - rh)} Z `
        innerRaysD += `M${f1(rx - rw * 0.32)},${f1(by + 4)} L${f1(rx + rw * 0.32)},${f1(by + 4)} L${f1(rx + opts.tiltX + rw * 0.14)},${f1(by - rh * 0.92)} L${f1(rx + opts.tiltX - rw * 0.14)},${f1(by - rh * 0.92)} Z `
      }
      cg.appendChild(elSVG('path', { d: outerRaysD, fill: opts.rayFill, opacity: 0.34 }))
      cg.appendChild(elSVG('path', { d: innerRaysD, fill: opts.rayFill, opacity: 0.66 }))

      if (opts.rim) {
        let rimD = `M${f1(botPts[0][0])},${f1(botPts[0][1] - 4)}`
        for (let i = 1; i < botPts.length; i++) rimD += ` L${f1(botPts[i][0])},${f1(botPts[i][1] - 4)}`
        cg.appendChild(elSVG('path', { d: rimD, stroke: 'url(#peAuroraRim)', 'stroke-width': 24, 'stroke-linecap': 'round', fill: 'none', opacity: 0.14 }))
        cg.appendChild(elSVG('path', { d: rimD, stroke: 'url(#peAuroraRim)', 'stroke-width': 10, 'stroke-linecap': 'round', fill: 'none', opacity: 0.26 }))
        cg.appendChild(elSVG('path', { d: rimD, stroke: 'url(#peAuroraRim)', 'stroke-width': 2.5, 'stroke-linecap': 'round', fill: 'none', opacity: 0.54 }))
      }
      return cg
    }

    // 2. Primary sweeping emerald -> teal -> violet curtain
    auroraG.appendChild(
      buildAuroraCurtain({
        cls: 'pe-aurora-a',
        fill: 'url(#peAuroraCurtainA)',
        rayFill: 'url(#peAuroraRayA)',
        rim: true,
        xStart: -100,
        xEnd: 2020,
        steps: 36,
        rayCount: 22,
        seed: 701,
        baseY: (x) => 330 - Math.sin(x * 0.0031 + 0.4) * 74 - Math.cos(x * 0.0072) * 28,
        heightAt: (x) => 195 + Math.sin(x * 0.0044 + 1.1) * 58,
        tiltX: -22,
      }),
    )

    // 3. Secondary higher counter-drifting cyan -> indigo -> magenta veil
    auroraG.appendChild(
      buildAuroraCurtain({
        cls: 'pe-aurora-b',
        fill: 'url(#peAuroraCurtainB)',
        rayFill: 'url(#peAuroraRayB)',
        rim: false,
        xStart: -60,
        xEnd: 1980,
        steps: 32,
        rayCount: 16,
        seed: 709,
        baseY: (x) => 258 + Math.sin(x * 0.0027 + 2.2) * 62 - Math.cos(x * 0.0061) * 22,
        heightAt: (x) => 170 + Math.cos(x * 0.0039) * 48,
        tiltX: 18,
      }),
    )
    skyDecor.appendChild(auroraG)

    const moonG = elSVG('g', { style: 'opacity: var(--pe-moon-op)' })
    moonG.appendChild(elSVG('circle', { cx: 1560, cy: 170, r: 112, fill: 'url(#peMoonHalo)' }))
    moonG.appendChild(elSVG('circle', { cx: 1560, cy: 170, r: 38, fill: '#fefce8' }))
    moonG.appendChild(elSVG('circle', { cx: 1548, cy: 160, r: 7, fill: '#fde68a', opacity: 0.35 }))
    moonG.appendChild(elSVG('circle', { cx: 1572, cy: 180, r: 5, fill: '#fde68a', opacity: 0.3 }))
    skyDecor.appendChild(moonG)

    sleighGroup = elSVG('g', { class: 'pe-sleigh-flight', style: dynState.isEve ? '' : 'display: none' })
    const sg = elSVG('g', { transform: 'translate(0, 148) scale(0.92)' })
    sg.appendChild(elSVG('path', { d: 'M0,22 Q28,28 56,10 L60,26 L8,28 Z', fill: '#991b1b', stroke: '#fde047', 'stroke-width': 1 }))
    for (let d = 0; d < 4; d++) {
      const dx = 82 + d * 34
      const dy = 6 - d * 2.5
      sg.appendChild(elSVG('ellipse', { cx: dx, cy: dy + 8, rx: 11, ry: 4.8, fill: '#1e293b' }))
      sg.appendChild(elSVG('path', { d: `M${dx + 8},${dy + 4} L${dx + 13},${dy - 4}`, stroke: '#fde68a', 'stroke-width': 1.4 }))
      if (d === 3) sg.appendChild(elSVG('circle', { cx: dx + 15, cy: dy - 1, r: 3.5, fill: '#ef4444' }))
    }
    sg.appendChild(elSVG('path', { d: 'M56,14 Q120,12 194,4', stroke: '#fde047', 'stroke-width': 1, 'stroke-dasharray': '3 3', fill: 'none' }))
    sleighGroup.appendChild(sg)
    skyDecor.appendChild(sleighGroup)
  }

  // =========================================================================
  // 2. STEAM + SPARK POOLS (2D Canvas overlay — zero SVG DOM mutations!)
  // =========================================================================
  interface CloudPuff {
    active: boolean
    gold: boolean
    x: number
    y: number
    vx: number
    vy: number
    s0: number
    s1: number
    rot: number
    vrot: number
    age: number
    life: number
  }
  interface SparkDot {
    active: boolean
    x: number
    y: number
    vx: number
    vy: number
    age: number
    life: number
    ice: boolean
  }

  const makePuff = (gold: boolean): CloudPuff => ({
    active: false,
    gold,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    s0: 0.4,
    s1: 1.8,
    rot: 0,
    vrot: 0,
    age: 0,
    life: 1.8,
  })
  const whitePool: CloudPuff[] = Array.from({ length: 24 }, () => makePuff(false))
  const goldPool: CloudPuff[] = Array.from({ length: 10 }, () => makePuff(true))
  const allPuffs = [...whitePool, ...goldPool]
  const sparkPool: SparkDot[] = Array.from({ length: 28 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    age: 0,
    life: 0.7,
    ice: false,
  }))

  const spawnSteam = (x: number, y: number, vx: number, vy: number, s0 = 0.42, s1 = 1.9, life = 1.9, gold = false) => {
    const slot = (gold ? goldPool : whitePool).find((p) => !p.active)
    if (!slot) return
    Object.assign(slot, { active: true, x, y, vx, vy, s0, s1, life, age: 0, rot: (Math.random() - 0.5) * 0.7, vrot: (Math.random() - 0.5) * 0.45 })
  }
  const spawnSpark = (x: number, y: number, vx: number, vy: number, ice = false) => {
    const slot = sparkPool.find((s) => !s.active)
    if (!slot) return
    Object.assign(slot, { active: true, x, y, vx, vy, age: 0, life: ice ? 0.9 : 0.6, ice })
  }
  const clearParticles = () => {
    for (const p of allPuffs) p.active = false
    for (const s of sparkPool) s.active = false
    if (fxCtx && fxCanvas) fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height)
  }
  const gold = () => dynState.choresAllDone && Math.random() < 0.5

  /** Drives wheels, rods and the gentle coach ride for one consist. */
  const stepKinematics = (c: ConsistHandles, distPx: number, moving: boolean) => {
    if (!moving && distPx > 0) return
    const driveRad = distPx / 22
    const driveDeg = ((driveRad * 180) / Math.PI) % 360
    for (const dw of c.driveWheels) dw.setAttribute('transform', `rotate(${f1(driveDeg)})`)
    const cx = Math.cos(driveRad) * 9.5
    const cy = Math.sin(driveRad) * 9.5
    c.sideRod.setAttribute('transform', `translate(${f1(cx)}, ${f1(cy)})`)
    const crossX = 204 + cx * 0.92
    c.mainRod.setAttribute('x1', f1(176 + cx))
    c.mainRod.setAttribute('y1', f1(-22 + cy))
    c.mainRod.setAttribute('x2', f1(crossX))
    c.mainRod.setAttribute('y2', '-25')
    c.crosshead.setAttribute('x', f1(crossX - 6))
    c.pistonRod.setAttribute('x1', f1(crossX))
    c.valveRod.setAttribute('x1', f1(196 + Math.cos(driveRad + Math.PI / 2) * 5.2))
    // Coach bodies bob on their springs only (wheels stay on the rail)
    for (let i = 0; i < c.cars.length; i++) {
      const bob = moving ? Math.sin(distPx * 0.042 - i * 1.1) * 0.9 : 0
      c.cars[i].el.setAttribute('transform', `translate(${c.cars[i].bx}, ${f1(bob)})`)
    }
  }

  /**
   * A "rig" is the one place a train lives in a scene: a group holding the
   * track and the consist in the same transform, so rails and wheels always
   * line up regardless of scale, slope or position.
   */
  interface TrainRig {
    rig: SVGGElement
    trainHost: SVGGElement
    consist: ConsistHandles
    ties: SVGGElement
    tieSpacing: number
    rebuild: (st: PolarExpressDynamicState) => void
    /** Screen position of a consist-local point given the train's local x offset. */
    toScreen: (lx: number, ly: number, trainX: number) => [number, number]
  }

  const makeRig = (o: {
    originX: number
    originY: number
    scale: number
    rotateDeg?: number
    trackX0: number
    trackX1: number
    ballast?: boolean
    consistId?: string
  }): TrainRig => {
    const rot = o.rotateDeg ?? 0
    const rig = elSVG('g', { transform: `translate(${o.originX}, ${o.originY}) rotate(${rot}) scale(${o.scale})` })
    const track = buildTrack(o.trackX0, o.trackX1, { ballast: o.ballast })
    rig.appendChild(track.root)
    const trainHost = elSVG('g')
    rig.appendChild(trainHost)
    const mount = (st: PolarExpressDynamicState) => {
      trainHost.innerHTML = ''
      const c = buildBerkshireConsist(st.ornamentCount)
      if (o.consistId) c.root.setAttribute('id', o.consistId)
      trainHost.appendChild(c.root)
      return c
    }
    const handles: TrainRig = {
      rig,
      trainHost,
      consist: mount(dynState),
      ties: track.ties,
      tieSpacing: track.spacing,
      rebuild: (st) => {
        handles.consist = mount(st)
      },
      toScreen: (lx, ly, trainX) => {
        const rad = (rot * Math.PI) / 180
        const x = (lx + trainX) * o.scale
        const y = ly * o.scale
        return [o.originX + x * Math.cos(rad) - y * Math.sin(rad), o.originY + x * Math.sin(rad) + y * Math.cos(rad)]
      },
    }
    return handles
  }

  const placeTrain = (r: TrainRig, trainX: number) => {
    r.trainHost.setAttribute('transform', `translate(${f1(trainX)}, 0)`)
  }

  // =========================================================================
  // 3. SCENES
  // =========================================================================
  interface SceneInstance {
    group: SVGGElement
    update: (dt: number, tSec: number, sceneElapsed: number) => void
    onEnter?: () => void
    rebuildDynamic?: (st: PolarExpressDynamicState) => void
  }
  const scenes: SceneInstance[] = []
  const celebrationLayers: SVGGElement[] = []
  const makeCelebrationGroup = (): SVGGElement => {
    const cg = elSVG('g', { style: dynState.choresAllDone ? '' : 'display: none' })
    celebrationLayers.push(cg)
    return cg
  }
  const addSparkle = (parent: SVGElement, x: number, y: number, idx: number, r = 10.5, fill?: string) => {
    const rad = r * 1.12
    const ir = rad * 0.22
    const sp = elSVG('path', {
      class: 'pe-eiffel-spark',
      d: `M${f1(x)},${f1(y - rad)} L${f1(x + ir)},${f1(y - ir)} L${f1(x + rad)},${f1(y)} L${f1(x + ir)},${f1(y + ir)} L${f1(x)},${f1(y + rad)} L${f1(x - ir)},${f1(y + ir)} L${f1(x - rad)},${f1(y)} L${f1(x - ir)},${f1(y - ir)} Z`,
      fill: fill ?? (idx % 3 === 0 ? '#fef08a' : '#ffffff'),
    })
    sp.style.setProperty('--sp-dur', `${(0.58 + (idx % 5) * 0.09).toFixed(2)}s`)
    sp.style.setProperty('--sp-del', `${((idx * 0.11) % 0.88).toFixed(2)}s`)
    parent.appendChild(sp)
  }

  // -------------------------------------------------------------------------
  // SCENE 01 — 11:55 PM HOMETOWN PICKUP: arrive, kids board, depart
  // -------------------------------------------------------------------------
  {
    const g = elSVG('g', { style: 'display: none' })
    const S = 0.86
    const RAIL_Y = 952

    buildAlpineRange(g, {
      x0: -40,
      x1: 1960,
      baseY: 860,
      peaks: [
        { x: 240, topY: 705, halfW: 380 },
        { x: 960, topY: 735, halfW: 480 },
        { x: 1680, topY: 695, halfW: 400 },
      ],
      seed: 101,
      litFill: 'var(--pe-mtn-far)',
      shadeFill: 'var(--pe-mtn-shade)',
      snowFill: 'var(--pe-snow)',
      mistOpacity: 0.45,
    })

    const build3DHouse = (hx: number, hy: number, w: number, h: number, frontFill: string, sideFill: string, hasTree: boolean) => {
      const hg = elSVG('g', { transform: `translate(${hx}, ${hy})` })
      const sideW = 34
      hg.appendChild(elSVG('rect', { x: w * 0.72, y: -h - 54, width: 22, height: 52, fill: '#5c1f1a' }))
      hg.appendChild(elSVG('circle', { class: 'pe-house-smoke-1', cx: w * 0.72 + 11, cy: -h - 60, r: 9, fill: '#cbd5e1' }))
      hg.appendChild(elSVG('circle', { class: 'pe-house-smoke-2', cx: w * 0.72 + 15, cy: -h - 64, r: 8, fill: '#f1f5f9' }))
      hg.appendChild(elSVG('polygon', { points: `${w},${-h} ${w + sideW},${-h - 14} ${w + sideW},-12 ${w},0`, fill: sideFill, stroke: '#090f1a', 'stroke-width': 1.3 }))
      hg.appendChild(elSVG('rect', { x: 0, y: -h, width: w, height: h, rx: 2, fill: frontFill, stroke: '#090f1a', 'stroke-width': 1.5 }))
      for (let sy = -h + 14; sy < 0; sy += 12) {
        hg.appendChild(elSVG('line', { x1: 2, y1: sy, x2: w - 2, y2: sy, stroke: '#090f1a', 'stroke-width': 0.8, opacity: 0.22 }))
      }
      hg.appendChild(elSVG('polygon', { points: `${w * 0.5},${-h - 68} ${w * 0.5 + sideW},${-h - 80} ${w + sideW + 12},${-h - 8} ${w + 16},${-h + 6}`, fill: '#1e293b' }))
      hg.appendChild(elSVG('polygon', { points: `${w * 0.5},${-h - 68} ${w * 0.5 + sideW},${-h - 80} ${w + sideW + 10},${-h - 10} ${w + 14},${-h + 4}`, style: 'fill: var(--pe-snow)', opacity: 0.82 }))
      hg.appendChild(elSVG('polygon', { points: `${-16},${-h + 6} ${w * 0.5},${-h - 68} ${w + 16},${-h + 6}`, fill: frontFill, stroke: '#090f1a', 'stroke-width': 1.4 }))
      hg.appendChild(elSVG('path', { d: `M${-16},${-h + 6} L${w * 0.5},${-h - 68} L${w + 16},${-h + 6} L${w + 8},${-h + 12} L${w * 0.5},${-h - 54} L${-8},${-h + 12} Z`, style: 'fill: var(--pe-snow)' }))
      let icicles = ''
      for (let ix = -8; ix <= w + 8; ix += 11) {
        const len = 6 + ((ix * 7) % 9)
        icicles += `M${ix},${-h + 10} L${ix + 2},${-h + 10 + len} L${ix + 4},${-h + 10} `
      }
      hg.appendChild(elSVG('path', { d: icicles, fill: '#e0f2fe', opacity: 0.85 }))
      hg.appendChild(elSVG('circle', { cx: w * 0.5, cy: -h - 22, r: 10, fill: 'url(#peWinInteriorGrad)', stroke: '#f8fafc', 'stroke-width': 1.6 }))
      ;[w * 0.14, w * 0.58].forEach((wx, ci) => {
        hg.appendChild(elSVG('rect', { x: wx, y: -h + 24, width: 38, height: 42, rx: 2, fill: 'url(#peWinInteriorGrad)', stroke: '#f8fafc', 'stroke-width': 2 }))
        hg.appendChild(elSVG('path', { d: `M${wx + 19},${-h + 24} V${-h + 66} M${wx},${-h + 45} H${wx + 38}`, stroke: '#451a03', 'stroke-width': 1.6 }))
        hg.appendChild(elSVG('rect', { x: wx, y: -68, width: 42, height: 46, rx: 2, fill: 'url(#peWinInteriorGrad)', stroke: '#f8fafc', 'stroke-width': 2 }))
        if (hasTree && ci === 0) {
          hg.appendChild(elSVG('polygon', { points: `${wx + 21},-62 ${wx + 10},-28 ${wx + 32},-28`, fill: '#15803d' }))
          hg.appendChild(elSVG('circle', { cx: wx + 21, cy: -63, r: 2.5, fill: '#ef4444' }))
        }
        hg.appendChild(elSVG('path', { d: `M${wx + 21},-68 V-22 M${wx},-45 H${wx + 42}`, stroke: '#451a03', 'stroke-width': 1.6 }))
      })
      hg.appendChild(elSVG('rect', { x: w * 0.41, y: -52, width: 28, height: 52, rx: 2, fill: '#451a03', stroke: '#f8fafc', 'stroke-width': 1.5 }))
      hg.appendChild(elSVG('circle', { cx: w * 0.41 + 14, cy: -34, r: 6.5, fill: 'none', stroke: '#15803d', 'stroke-width': 3 }))
      g.appendChild(hg)
    }

    // Snowy front yards behind the line
    g.appendChild(elSVG('path', { d: 'M0,868 Q620,852 1920,876 L1920,1080 L0,1080 Z', style: 'fill: var(--pe-snow-mid)' }))
    const houseSpecs: Array<[number, number, number, number, string, string, boolean]> = [
      [28, 900, 192, 168, '#334155', '#1e293b', true],
      [278, 892, 158, 144, '#6b2722', '#421613', false],
      [1510, 894, 168, 150, '#3b4252', '#1f2530', false],
      [1722, 904, 178, 170, '#4f3829', '#2e1f16', true],
    ]
    houseSpecs.forEach(([hx, hy, w, h, fFill, sFill, hasTree]) => {
      build3DHouse(hx, hy, w, h, fFill, sFill, hasTree)
    })
    const yardSpruces = [258, 492, 1482, 1704]
    for (const sx of yardSpruces) {
      buildSnowSpruce(g, sx, 906, 134, '#0f2c22', '#1b4a38', 'var(--pe-snow)', 0.88)
    }
    for (const lx of [560, 1180]) {
      const lg = elSVG('g', { transform: `translate(${lx}, 800)` })
      lg.appendChild(elSVG('polygon', { points: '-8,0 8,0 60,124 -60,124', fill: 'url(#peLampCone)', style: 'opacity: var(--pe-lantern-op)' }))
      lg.appendChild(elSVG('rect', { x: -3, y: 0, width: 6, height: 124, fill: '#0f172a' }))
      lg.appendChild(elSVG('circle', { cx: 0, cy: -8, r: 44, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
      lg.appendChild(elSVG('polygon', { points: '-8,0 8,0 11,-14 -11,-14', fill: '#fef3c7', stroke: '#0f172a', 'stroke-width': 1.4 }))
      g.appendChild(lg)
    }

    // Scene 01 celebration lights: shimmering house rooflines, yard trees, and streetlamps
    const s1Celeb = makeCelebrationGroup()
    const bulbPalette = ['#fef08a', '#f87171', '#34d399', '#ffffff', '#fde047']
    let s1Idx = 0
    houseSpecs.forEach(([hx, hy, w, h]) => {
      // Shimmering roofline bulbs + sparkles along front gable slopes
      for (let step = 0; step <= 6; step++) {
        const t = step / 6
        const lx = hx - 12 + t * (w * 0.5 + 12)
        const ly = hy - h + 6 - t * 70
        const rx = hx + w * 0.5 + t * (w * 0.5 + 12)
        const ry = hy - h - 64 + t * 70
        s1Celeb.appendChild(elSVG('circle', { cx: f1(lx), cy: f1(ly), r: 2.3, fill: bulbPalette[s1Idx % bulbPalette.length], opacity: 0.92 }))
        if (step % 2 === 0) addSparkle(s1Celeb, lx, ly, s1Idx, 8.5, bulbPalette[s1Idx % bulbPalette.length])
        s1Idx++
        if (step > 0) {
          s1Celeb.appendChild(elSVG('circle', { cx: f1(rx), cy: f1(ry), r: 2.3, fill: bulbPalette[s1Idx % bulbPalette.length], opacity: 0.92 }))
          if (step % 2 === 0) addSparkle(s1Celeb, rx, ry, s1Idx, 8.5, bulbPalette[s1Idx % bulbPalette.length])
          s1Idx++
        }
      }
      // Eaves string lights across house front
      for (let ex = 8; ex <= w - 8; ex += 24) {
        s1Celeb.appendChild(elSVG('circle', { cx: f1(hx + ex), cy: f1(hy - h + 8), r: 2, fill: '#fef08a', opacity: 0.88 }))
        if (s1Idx % 2 === 0) addSparkle(s1Celeb, hx + ex, hy - h + 8, s1Idx, 7.2)
        s1Idx++
      }
    })
    // Yard spruces decked with twinkling lights + star topper
    yardSpruces.forEach((sx, ti) => {
      addSparkle(s1Celeb, sx, 906 - 138, s1Idx++, 11, '#fef08a')
      for (let k = 0; k < 6; k++) {
        const py = 906 - 115 + k * 17
        const spread = 8 + k * 5.2
        const px = sx + Math.sin(k * 2.1 + ti) * spread
        addSparkle(s1Celeb, px, py, s1Idx++, 7.5, k % 2 === 0 ? '#fef08a' : '#ffffff')
      }
    })
    // Gas streetlamp celebratory starbursts
    for (const lx of [560, 1180]) {
      addSparkle(s1Celeb, lx, 792, s1Idx++, 15, '#fef08a')
      addSparkle(s1Celeb, lx + 6, 788, s1Idx++, 8, '#ffffff')
    }
    g.appendChild(s1Celeb)

    const rig = makeRig({ originX: 0, originY: RAIL_Y, scale: S, trackX0: -40, trackX1: 1960 / S + 40 })
    g.appendChild(rig.rig)

    // Foreground snowbank (in front of the rails, behind the kids)
    g.appendChild(elSVG('path', { d: 'M0,985 Q760,968 1920,992 L1920,1080 L0,1080 Z', style: 'fill: var(--pe-snow)' }))

    const kidsLayer = elSVG('g')
    const kidSpecs: Array<[string, string, string, boolean]> = [
      ['#1d4ed8', '#93c5fd', '#5c3317', false],
      ['#be123c', '#fde047', '#881337', true],
      ['#047857', '#fca5a5', '#064e3b', false],
      ['#b45309', '#fef3c7', '#78350f', true],
    ]
    const kids: Boarder[] = kidSpecs.map(([coat, scarf, hat, gift], i) => ({
      p: buildWalkingPassenger({ coatColor: coat, scarfColor: scarf, hatColor: hat, scale: 1.0, hasGift: gift, isChild: true }),
      door: i < 2 ? 1 : 2,
      offset: 110 + (i % 2) * 55,
      dy: 46 + (i % 2) * 10,
      delay: 0.4 + i * 1.3,
    }))
    kids.forEach((k) => {
      k.p.root.style.opacity = '0'
      kidsLayer.appendChild(k.p.root)
    })
    g.appendChild(kidsLayer)

    // Front picket fence at the very bottom of the frame (collapsed into 2 paths)
    const fenceG = elSVG('g')
    let railsD = ''
    let picketsD = ''
    for (const [x0, x1] of [[18, 360], [1560, 1900]]) {
      railsD += `M${x0},1030 H${x1} M${x0},1048 H${x1} `
      for (let px = x0; px <= x1; px += 22) {
        picketsD += `M${px},1062 L${px},1020 L${px + 4},1014 L${px + 8},1020 L${px + 8},1062 Z `
      }
    }
    fenceG.appendChild(elSVG('path', { d: railsD, stroke: '#cbd5e1', 'stroke-width': 3, fill: 'none' }))
    fenceG.appendChild(elSVG('path', { d: picketsD, fill: '#e2e8f0' }))
    g.appendChild(fenceG)

    // Local train x (in rig units). The cowcatcher stops right of centre so all coaches show.
    const START = -CONSIST_FRONT_X - 80
    const STOP = 1480 / S - CONSIST_FRONT_X
    const END = 1960 / S - CONSIST_REAR_X + 40
    const T_ARRIVE = 6.5
    const T_BOARD = 11
    const T_DEPART = 6.5
    const CYCLE = T_ARRIVE + T_BOARD + T_DEPART + 2
    let prevX = START
    let dist = 0
    let steamAcc = 0

    scenes.push({
      group: g,
      onEnter: () => {
        prevX = START
      },
      rebuildDynamic: (st) => rig.rebuild(st),
      update: (dt, tSec, elapsed) => {
        const cycle = elapsed % CYCLE
        let x = STOP
        let boarding = false
        if (cycle < T_ARRIVE) x = START + (STOP - START) * easeOutCubic(cycle / T_ARRIVE)
        else if (cycle < T_ARRIVE + T_BOARD) boarding = true
        else if (cycle < T_ARRIVE + T_BOARD + T_DEPART) x = STOP + (END - STOP) * easeInCubic((cycle - T_ARRIVE - T_BOARD) / T_DEPART)
        else x = END
        if (cycle < dt * 1.5) prevX = x // loop restart is off-screen; don't count the jump
        const dx = Math.abs(x - prevX)
        prevX = x
        dist += dx
        const vel = dt > 0 ? (dx * S) / dt : 0

        placeTrain(rig, x)
        stepKinematics(rig.consist, dist, vel > 2)
        for (const d of rig.consist.boardingDoors) d.style.opacity = boarding ? '1' : '0'

        const tBoard = cycle - T_ARRIVE
        kids.forEach((k) => {
          if (!boarding) {
            k.p.root.style.opacity = '0'
            return
          }
          const [doorX] = rig.toScreen(rig.consist.doorLocalX[k.door], 0, x)
          driveBoarder(k, tBoard, tSec, doorX, RAIL_Y, 3.8)
        })

        steamAcc += dt
        if (steamAcc > (vel > 2 ? 0.13 : 0.36)) {
          steamAcc = 0
          const [sx, sy] = rig.toScreen(rig.consist.stackLocal[0], rig.consist.stackLocal[1], x)
          spawnSteam(sx, sy, -30 - vel * 0.35, -50 - Math.random() * 18, 0.42, 1.85, 2.1, gold())
          if (vel > 25) {
            const [cx, cy] = rig.toScreen(rig.consist.cylinderLocal[0], rig.consist.cylinderLocal[1], x)
            spawnSteam(cx, cy, 50 + Math.random() * 30, -12, 0.42, 1.5, 1.3, false)
          }
        }
      },
    })
  }

  // -------------------------------------------------------------------------
  // SCENE 02 — CARIBOU FOREST RUN: camera tracks the train, world scrolls
  // -------------------------------------------------------------------------
  {
    const g = elSVG('g', { style: 'display: none' })
    const S = 1.0
    const RAIL_Y = 950

    const farRange = elSVG('g')
    for (const base of [0, 1920]) {
      buildAlpineRange(farRange, {
        x0: base,
        x1: base + 1920,
        baseY: 870,
        peaks: [
          { x: base + 220, topY: 500, halfW: 340 },
          { x: base + 690, topY: 555, halfW: 360 },
          { x: base + 1240, topY: 490, halfW: 390 },
          { x: base + 1740, topY: 540, halfW: 340 },
        ],
        seed: 201,
        litFill: 'var(--pe-mtn-lit)',
        shadeFill: 'var(--pe-mtn-shade)',
        snowFill: 'var(--pe-snow)',
        mistOpacity: 0.62,
      })
    }
    g.appendChild(farRange)

    const forest = elSVG('g')
    const s2ForestCeleb = makeCelebrationGroup()
    let s2Idx = 0
    for (const base of [0, 1920]) {
      const r = mulberry(222)
      for (let i = 0; i < 26; i++) {
        const tx = base + i * 74 + (r() - 0.5) * 26
        const ty = 904 + (i % 2) * 8
        const th = 88 + r() * 64
        buildSnowSpruce(forest, tx, ty, th, '#0e281f', '#1a4736', 'var(--pe-snow)', 0.85)
        // Enchanted holiday tree glints scrolling seamlessly with the spruce forest
        if (i % 2 === 0) {
          addSparkle(s2ForestCeleb, tx, ty - th - 4, s2Idx++, 9.5, '#fef08a')
          addSparkle(s2ForestCeleb, tx - th * 0.14, ty - th * 0.52, s2Idx++, 7, '#ffffff')
          addSparkle(s2ForestCeleb, tx + th * 0.16, ty - th * 0.28, s2Idx++, 7.5, '#fde047')
        }
      }
      const herd = elSVG('g', { fill: '#141e2e' })
      ;[260, 325, 392, 1380, 1445, 1510].forEach((cx, i) => {
        const d = elSVG('g', { transform: `translate(${base + cx}, ${912 + (i % 2) * 6})` })
        d.appendChild(elSVG('ellipse', { cx: 0, cy: -14, rx: 18, ry: 8.5 }))
        d.appendChild(elSVG('path', { d: 'M-12,-8 L-14,8 M-6,-8 L-5,8 M9,-8 L8,8 M14,-8 L16,8', stroke: '#141e2e', 'stroke-width': 2.4 }))
        d.appendChild(elSVG('path', { d: 'M12,-18 L19,-32', stroke: '#141e2e', 'stroke-width': 5, 'stroke-linecap': 'round' }))
        d.appendChild(elSVG('ellipse', { cx: 22, cy: -33, rx: 6.5, ry: 3.8 }))
        d.appendChild(elSVG('path', { d: 'M19,-36 L14,-50 M14,-44 L8,-47 M21,-36 L26,-49', stroke: '#cbd5e1', 'stroke-width': 1.8, fill: 'none' }))
        herd.appendChild(d)
        // Golden magic stardust above the caribou antlers
        if (i % 2 === 0) {
          addSparkle(s2ForestCeleb, base + cx + 20, 912 + (i % 2) * 6 - 58, s2Idx++, 10, '#fef08a')
        }
      })
      forest.appendChild(herd)
    }
    forest.appendChild(s2ForestCeleb)
    g.appendChild(forest)
    // Gentle sky stardust ribbon celebrating across the northern pines
    const s2SkyCeleb = makeCelebrationGroup()
    for (let i = 0; i < 14; i++) {
      const sx = 120 + i * 130 + ((i * 37) % 45)
      const sy = 210 + Math.sin(i * 0.7) * 85
      addSparkle(s2SkyCeleb, sx, sy, s2Idx++, i % 3 === 0 ? 11 : 7.5, i % 2 === 0 ? '#fef08a' : '#bae6fd')
    }
    g.appendChild(s2SkyCeleb)
    g.appendChild(elSVG('path', { d: 'M0,912 Q520,898 1080,910 T1920,906 L1920,1080 L0,1080 Z', style: 'fill: var(--pe-snow-mid)' }))

    // Lineside telegraph poles just beyond the far rail (behind the train)
    const poles = elSVG('g', { opacity: 0.9 })
    for (let px = 0; px <= 2400; px += 400) {
      poles.appendChild(elSVG('rect', { x: px, y: 790, width: 5, height: 150, fill: '#0b1220' }))
      poles.appendChild(elSVG('rect', { x: px - 15, y: 804, width: 35, height: 4, fill: '#0b1220' }))
      poles.appendChild(elSVG('path', { d: `M${px + 2.5},806 Q${px + 202},826 ${px + 402},806`, stroke: '#94a3b8', 'stroke-width': 1.1, fill: 'none' }))
    }
    g.appendChild(poles)

    const rig = makeRig({ originX: 0, originY: RAIL_Y, scale: S, trackX0: -40, trackX1: 1980 })
    g.appendChild(rig.rig)
    g.appendChild(elSVG('rect', { x: 0, y: RAIL_Y + 20, width: 1920, height: 120, style: 'fill: var(--pe-snow-shadow)' }))
    // Scene 02–06 remain detached until activateScene mounts the active one!

    const TRAIN_X = 1560 - CONSIST_FRONT_X
    placeTrain(rig, TRAIN_X)
    let dist = 0
    let lastChuff = 0
    scenes.push({
      group: g,
      rebuildDynamic: (st) => {
        rig.rebuild(st)
        placeTrain(rig, TRAIN_X)
      },
      update: (dt) => {
        dist += 265 * dt
        stepKinematics(rig.consist, dist, true)
        farRange.setAttribute('transform', `translate(${f1(-(dist * 0.08) % 1920)}, 0)`)
        forest.setAttribute('transform', `translate(${f1(-(dist * 0.4) % 1920)}, 0)`)
        rig.ties.setAttribute('transform', `translate(${f1(-dist % rig.tieSpacing)}, 0)`)
        poles.setAttribute("transform", `translate(${f1(-(dist * 0.85) % 400)}, 0)`)
        const chuff = Math.floor(dist / 36)
        if (chuff !== lastChuff) {
          lastChuff = chuff
          const [sx, sy] = rig.toScreen(rig.consist.stackLocal[0], rig.consist.stackLocal[1], TRAIN_X)
          spawnSteam(sx, sy, -170 - Math.random() * 45, -56 - Math.random() * 22, 0.42, 1.95, 1.9, gold())
          if (Math.random() < 0.4) spawnSpark(sx - 6, sy + 4, -195 - Math.random() * 65, -75 - Math.random() * 40)
        }
      },
    })
  }

  // -------------------------------------------------------------------------
  // SCENE 03 — GLACIER GULCH: downhill ledge, trestle and track tilt together
  // -------------------------------------------------------------------------
  {
    const g = elSVG('g', { style: 'display: none' })
    const S = 0.9
    const ANGLE = 8

    const peaks = elSVG('g')
    for (const base of [0, 1920]) {
      buildAlpineRange(peaks, {
        x0: base,
        x1: base + 1920,
        baseY: 1040,
        peaks: [
          { x: base + 240, topY: 320, halfW: 410 },
          { x: base + 940, topY: 470, halfW: 450 },
          { x: base + 1620, topY: 340, halfW: 420 },
        ],
        seed: 301,
        litFill: '#4a6b8c',
        shadeFill: '#122238',
        snowFill: 'var(--pe-snow)',
        mistOpacity: 0.55,
      })
    }
    g.appendChild(peaks)

    // Everything on the ledge shares one rotated frame
    const ledge = elSVG('g', { transform: `translate(960, 880) rotate(${ANGLE})` })
    ledge.appendChild(elSVG('rect', { x: -1200, y: 14, width: 2400, height: 300, fill: '#152236' }))
    const trestle = elSVG('g')
    const s3TrestleCeleb = makeCelebrationGroup()
    let s3Idx = 0
    let trLeftD = ''
    let trRightD = ''
    let trBraceTopD = ''
    let trBraceBotD = ''
    let trSwagsD = ''
    for (let tx = -1300; tx <= 1430; tx += 130) {
      trLeftD += `M${tx},16 L${tx - 26},200 `
      trRightD += `M${tx + 34},16 L${tx + 52},200 `
      trBraceTopD += `M${tx - 14},70 L${tx + 42},70 `
      trBraceBotD += `M${tx - 20},128 L${tx + 47},128 `
      // Festive glowing golden light swags & glints along the mountain trestle
      trSwagsD += `M${tx + 12},22 Q${tx + 72},44 ${tx + 132},22 `
      s3TrestleCeleb.appendChild(elSVG('circle', { cx: tx + 12, cy: 20, r: 2.6, fill: '#fef9c3' }))
      addSparkle(s3TrestleCeleb, tx + 12, 20, s3Idx++, 10, '#fef08a')
      addSparkle(s3TrestleCeleb, tx + 72, 33, s3Idx++, 8, '#ffffff')
    }
    trestle.appendChild(elSVG('path', { d: trLeftD, stroke: '#334155', 'stroke-width': 6.5, fill: 'none' }))
    trestle.appendChild(elSVG('path', { d: trRightD, stroke: '#1e293b', 'stroke-width': 5.5, fill: 'none' }))
    trestle.appendChild(elSVG('path', { d: trBraceTopD, stroke: '#475569', 'stroke-width': 3.5, fill: 'none' }))
    trestle.appendChild(elSVG('path', { d: trBraceBotD, stroke: '#334155', 'stroke-width': 3.5, fill: 'none' }))
    s3TrestleCeleb.appendChild(elSVG('path', { d: trSwagsD, stroke: '#fde047', 'stroke-width': 1.5, 'stroke-dasharray': '3 7', fill: 'none', opacity: 0.9 }))
    trestle.appendChild(s3TrestleCeleb)
    ledge.appendChild(trestle)
    g.appendChild(ledge)

    const ORIGIN_X = 960
    const ORIGIN_Y = 880
    const rig = makeRig({ originX: ORIGIN_X, originY: ORIGIN_Y, scale: S, rotateDeg: ANGLE, trackX0: -1300 / S, trackX1: 1300 / S })
    g.appendChild(rig.rig)

    // Tunnel portal at the uphill (left) end, sharing the ledge's rotation
    const portal = elSVG('g', { transform: `translate(960, 880) rotate(${ANGLE}) translate(-1010, -170)` })
    portal.appendChild(elSVG('path', { d: 'M-160,184 L-160,-30 L130,0 L130,184 Z', fill: '#1e293b', stroke: '#0f172a', 'stroke-width': 2 }))
    portal.appendChild(elSVG('path', { d: 'M30,174 L30,60 A48,50 0 0,1 120,60 L120,174 Z', fill: '#050811' }))
    portal.appendChild(elSVG('polygon', { points: '63,6 87,6 83,26 67,26', fill: '#64748b', stroke: '#cbd5e1', 'stroke-width': 1 }))
    portal.appendChild(elSVG('path', { d: 'M38,56 L42,76 L46,56 M70,52 L74,78 L78,52 M100,56 L104,72 L108,56', fill: '#bae6fd' }))
    // Diamond-ice glints sparkling on Flat Top Tunnel icicles & keystone
    const s3PortalCeleb = makeCelebrationGroup()
    addSparkle(s3PortalCeleb, 42, 74, s3Idx++, 10.5, '#e0f2fe')
    addSparkle(s3PortalCeleb, 74, 76, s3Idx++, 12, '#ffffff')
    addSparkle(s3PortalCeleb, 104, 70, s3Idx++, 10, '#bae6fd')
    addSparkle(s3PortalCeleb, 75, 15, s3Idx++, 11, '#fef08a')
    portal.appendChild(s3PortalCeleb)
    g.appendChild(portal)
    // Shimmering snow-ridge starlight along the alpine peaks
    const s3PeakCeleb = makeCelebrationGroup()
    for (const base of [0, 1920]) {
      addSparkle(s3PeakCeleb, base + 240, 326, s3Idx++, 12, '#ffffff')
      addSparkle(s3PeakCeleb, base + 940, 476, s3Idx++, 10, '#e0f2fe')
      addSparkle(s3PeakCeleb, base + 1620, 346, s3Idx++, 12, '#fef08a')
    }
    peaks.appendChild(s3PeakCeleb)
    // Scene 02–06 remain detached until activateScene mounts the active one!

    const TRAIN_X = 560 / S - CONSIST_FRONT_X
    placeTrain(rig, TRAIN_X)
    let dist = 0
    let fxAcc = 0
    scenes.push({
      group: g,
      rebuildDynamic: (st) => {
        rig.rebuild(st)
        placeTrain(rig, TRAIN_X)
      },
      update: (dt) => {
        dist += 320 * dt
        stepKinematics(rig.consist, dist, true)
        peaks.setAttribute('transform', `translate(${f1(-(dist * 0.07) % 1920)}, 0)`)
        trestle.setAttribute('transform', `translate(${f1(-(dist * S) % 130)}, 0)`)
        rig.ties.setAttribute('transform', `translate(${f1(-dist % rig.tieSpacing)}, 0)`)
        fxAcc += dt
        if (fxAcc > 0.09) {
          fxAcc = 0
          const [sx, sy] = rig.toScreen(rig.consist.stackLocal[0], rig.consist.stackLocal[1], TRAIN_X)
          spawnSteam(sx, sy, -175 - Math.random() * 40, -70 - Math.random() * 22, 0.38, 1.75, 1.5, gold())
          // Brake-shoe sparks at a random driver, right where wheel meets rail
          const [bx, by] = rig.toScreen(-14 + Math.random() * 138, -1, TRAIN_X)
          spawnSpark(bx, by, -150 - Math.random() * 80, -30 - Math.random() * 40)
        }
      },
    })
  }

  // -------------------------------------------------------------------------
  // SCENE 04 — FROZEN ICE LAKE: track laid across the ice, clean reflection
  // -------------------------------------------------------------------------
  {
    const g = elSVG('g', { style: 'display: none' })
    const S = 0.82
    const RAIL_Y = 930
    const ICE_TOP = 770

    const glacier = elSVG('g')
    for (const base of [0, 1920]) {
      buildAlpineRange(glacier, {
        x0: base,
        x1: base + 1920,
        baseY: ICE_TOP + 4,
        peaks: [
          { x: base + 230, topY: 505, halfW: 360 },
          { x: base + 780, topY: 560, halfW: 410 },
          { x: base + 1360, topY: 490, halfW: 390 },
          { x: base + 1810, topY: 545, halfW: 310 },
        ],
        seed: 401,
        litFill: '#6aa6dc',
        shadeFill: '#1b385e',
        snowFill: '#f0f9ff',
        mistOpacity: 0.55,
      })
    }
    g.appendChild(glacier)

    g.appendChild(elSVG('rect', { x: 0, y: ICE_TOP, width: 1920, height: 1080 - ICE_TOP, fill: 'url(#peIceLakeGrad)' }))
    g.appendChild(elSVG('rect', { x: 0, y: ICE_TOP, width: 1920, height: 1080 - ICE_TOP, fill: 'url(#peIceSheen)' }))

    // Far ice texture: long low snow streaks that read as a flat plane at a grazing angle
    const farIce = elSVG('g')
    const s4FarCeleb = makeCelebrationGroup()
    let s4Idx = 0
    for (const base of [0, 1920]) {
      const r = mulberry(431)
      for (let i = 0; i < 18; i++) {
        const x = base + r() * 1920
        const y = ICE_TOP + 14 + r() * (RAIL_Y - ICE_TOP - 50)
        const depth = (y - ICE_TOP) / (RAIL_Y - ICE_TOP)
        const w = 60 + depth * 180 + r() * 80
        farIce.appendChild(elSVG('ellipse', { cx: f1(x), cy: f1(y), rx: f1(w), ry: f1(1.5 + depth * 3), fill: '#e0f2fe', opacity: f1(0.12 + depth * 0.14) }))
        if (i % 2 === 0) {
          addSparkle(s4FarCeleb, x, y, s4Idx++, 7.5 + depth * 3.5, i % 4 === 0 ? '#fef08a' : '#e0f2fe')
        }
      }
    }
    farIce.appendChild(s4FarCeleb)
    g.appendChild(farIce)

    // Celebratory Aurora Borealis stardust shimmering across the Arctic sky
    const s4AuroraCeleb = makeCelebrationGroup()
    const auroraCols = ['#6ee7b7', '#7dd3fc', '#ddd6fe', '#fef08a', '#ffffff']
    for (let i = 0; i < 20; i++) {
      const ax = 90 + i * 94 + ((i * 29) % 36)
      const ay = 165 + Math.sin(i * 0.52) * 95 + (i % 3) * 28
      addSparkle(s4AuroraCeleb, ax, ay, s4Idx++, i % 3 === 0 ? 12 : 8.5, auroraCols[i % auroraCols.length])
    }
    g.appendChild(s4AuroraCeleb)

    const glint = elSVG('g', { class: 'pe-glitter', opacity: 0.38 })
    let glintD = ''
    for (let y = ICE_TOP + 10; y < 1070; y += 15) {
      const spread = 30 + ((y - ICE_TOP) / (1080 - ICE_TOP)) * 190
      glintD += `M${f1(1560 - spread * 0.6)},${y} H${f1(1560 + spread * 0.6)} `
    }
    glint.appendChild(elSVG('path', { d: glintD, stroke: '#bae6fd', 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none' }))
    g.appendChild(glint)

    // Mirror reflection: a live <use> of the real consist, flipped about the rail line
    const reflection = elSVG('g', { opacity: 0.26 })
    const reflUse = elSVG('use', { href: '#peIceConsist' })
    reflection.appendChild(reflUse)
    g.appendChild(reflection)
    // Frost glaze softens the reflection so it sits *under* the ice
    g.appendChild(elSVG('rect', { x: 0, y: RAIL_Y, width: 1920, height: 1080 - RAIL_Y, fill: '#7dd3fc', opacity: 0.08 }))

    // Near-ice detail: subtle hairline cracks + snow drifts, flattened into the plane
    const nearIce = elSVG('g', { fill: 'none', 'stroke-linecap': 'round' })
    const s4NearCeleb = makeCelebrationGroup()
    for (const base of [0, 1920]) {
      const r = mulberry(444)
      for (let i = 0; i < 7; i++) {
        const x = base + i * 280 + r() * 120
        const y = RAIL_Y + 30 + r() * 100
        let d = `M${f1(x)},${f1(y)}`
        let cx = x
        let cy = y
        for (let k = 0; k < 5; k++) {
          cx += 30 + r() * 40
          cy += (r() - 0.5) * 8
          d += ` L${f1(cx)},${f1(cy)}`
        }
        nearIce.appendChild(elSVG('path', { d, stroke: '#0c2340', 'stroke-width': 2.2, opacity: 0.3 }))
        nearIce.appendChild(elSVG('path', { d, stroke: '#e0f2fe', 'stroke-width': 1, opacity: 0.45 }))
        nearIce.appendChild(elSVG('ellipse', { cx: f1(x + 90), cy: f1(y + 24), rx: f1(70 + r() * 60), ry: 5, fill: '#f0f9ff', opacity: 0.22 }))
        // Diamond-dust sparkles along foreground ice facets
        addSparkle(s4NearCeleb, x + 60, y + 6, s4Idx++, 10.5, '#ffffff')
        addSparkle(s4NearCeleb, x + 150, y + 22, s4Idx++, 8.5, '#bae6fd')
      }
    }
    nearIce.appendChild(s4NearCeleb)
    g.appendChild(nearIce)

    const rig = makeRig({ originX: 0, originY: RAIL_Y, scale: S, trackX0: -40, trackX1: 1960 / S + 40, ballast: false, consistId: 'peIceConsist' })
    // Light snow dusting along the track on the ice
    g.appendChild(elSVG('rect', { x: 0, y: RAIL_Y - 9, width: 1920, height: 22, fill: '#e0f2fe', opacity: 0.18 }))
    g.appendChild(rig.rig)
    // Scene 02–06 remain detached until activateScene mounts the active one!

    const TRAIN_X = 1520 / S - CONSIST_FRONT_X
    const placeAll = () => {
      placeTrain(rig, TRAIN_X)
      // Reflection mirrors the consist in rig space: same translate/scale, flipped Y
      reflection.setAttribute('transform', `translate(0, ${RAIL_Y}) scale(${S}, ${-S}) translate(${f1(TRAIN_X)}, 0)`)
    }
    placeAll()
    let dist = 0
    let fxAcc = 0
    scenes.push({
      group: g,
      rebuildDynamic: (st) => {
        rig.rebuild(st)
        placeAll()
      },
      update: (dt) => {
        dist += 290 * dt
        stepKinematics(rig.consist, dist, true)
        glacier.setAttribute('transform', `translate(${f1(-(dist * 0.08) % 1920)}, 0)`)
        farIce.setAttribute('transform', `translate(${f1(-(dist * 0.45) % 1920)}, 0)`)
        nearIce.setAttribute('transform', `translate(${f1(-(dist * S * 1.2) % 1920)}, 0)`)
        rig.ties.setAttribute('transform', `translate(${f1(-dist % rig.tieSpacing)}, 0)`)
        fxAcc += dt
        if (fxAcc > 0.1) {
          fxAcc = 0
          const [sx, sy] = rig.toScreen(rig.consist.stackLocal[0], rig.consist.stackLocal[1], TRAIN_X)
          spawnSteam(sx, sy, -170 - Math.random() * 45, -50 - Math.random() * 20, 0.4, 1.85, 1.8, gold())
          // Powder snow kicked off the rails by the pilot
          const [px, py] = rig.toScreen(CONSIST_FRONT_X - 10, -4, TRAIN_X)
          spawnSpark(px, py, -60 - Math.random() * 90, -40 - Math.random() * 30, true)
        }
      },
    })
  }

  // -------------------------------------------------------------------------
  // SCENE 05 — GRAND ILLUMINATED VIADUCT: train crosses the full span
  // -------------------------------------------------------------------------
  {
    const g = elSVG('g', { style: 'display: none' })
    const S = 0.74
    const DECK_Y = 786

    buildAlpineRange(g, {
      x0: -40,
      x1: 1960,
      baseY: 965,
      peaks: [
        { x: 160, topY: 425, halfW: 360 },
        { x: 640, topY: 550, halfW: 380 },
        { x: 1210, topY: 530, halfW: 410 },
        { x: 1750, topY: 435, halfW: 380 },
      ],
      seed: 501,
      litFill: 'var(--pe-mtn-lit)',
      shadeFill: 'var(--pe-mtn-shade)',
      snowFill: 'var(--pe-snow)',
      mistOpacity: 0.62,
    })

    g.appendChild(elSVG('path', { d: 'M0,928 Q420,965 760,995 L0,1015 Z', style: 'fill: var(--pe-snow-shadow)' }))
    g.appendChild(elSVG('path', { d: 'M1920,924 Q1480,965 1160,995 L1920,1015 Z', style: 'fill: var(--pe-snow-shadow)' }))
    for (const [tx, ty, h] of [[85, 945, 74], [148, 954, 62], [1740, 952, 68], [1825, 944, 78]]) {
      buildSnowSpruce(g, tx, ty, h, '#0f2820', '#1a4234', 'var(--pe-snow)', 0.72)
    }
    for (const [vx, vy] of [[245, 955], [305, 962], [1560, 958], [1625, 952]]) {
      g.appendChild(elSVG('rect', { x: vx, y: vy, width: 28, height: 18, fill: '#2c1e1b' }))
      g.appendChild(elSVG('polygon', { points: `${vx - 4},${vy + 2} ${vx + 14},${vy - 11} ${vx + 32},${vy + 2}`, style: 'fill: var(--pe-snow)' }))
      g.appendChild(elSVG('rect', { x: vx + 6, y: vy + 5, width: 5, height: 6, fill: '#fde047' }))
      g.appendChild(elSVG('rect', { x: vx + 17, y: vy + 5, width: 5, height: 6, fill: '#fde047' }))
    }
    g.appendChild(elSVG('rect', { x: 0, y: 995, width: 1920, height: 85, fill: '#081529' }))
    const riverRefl = elSVG('g', { class: 'pe-glitter', opacity: 0.6 })
    let riverReflD = ''
    for (let i = 0; i < 9; i++) {
      const rx = 108 + i * 212
      for (let ry = 1006; ry < 1072; ry += 11) {
        riverReflD += `M${rx - 44},${ry} H${rx + 44} `
      }
    }
    riverRefl.appendChild(elSVG('path', { d: riverReflD, stroke: '#fde047', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.45, fill: 'none' }))
    g.appendChild(riverRefl)

    const viaduct = elSVG('g')
    for (let i = 0; i < 9; i++) {
      const acx = 108 + i * 212
      viaduct.appendChild(elSVG('path', { d: `M${acx - 74},1028 L${acx - 74},892 A74,82 0 0,1 ${acx + 74},892 L${acx + 74},1028 L${acx + 56},1028 L${acx + 56},896 A58,74 0 0,0 ${acx - 56},896 L${acx - 56},1028 Z`, fill: '#0f172a', opacity: 0.85 }))
    }
    let bridgeD = `M-40,${DECK_Y + 10} L1960,${DECK_Y + 10} L1960,1028 `
    for (let i = 8; i >= 0; i--) {
      const cx = 108 + i * 212
      bridgeD += `L${cx + 74},1028 L${cx + 74},892 A74,82 0 0,0 ${cx - 74},892 L${cx - 74},1028 `
    }
    bridgeD += 'L-40,1028 Z'
    viaduct.appendChild(elSVG('path', { d: bridgeD, fill: 'url(#peViaductStone)', stroke: '#0f172a', 'stroke-width': 1.8 }))
    for (let i = 0; i <= 9; i++) {
      const px = i * 212 + 2
      viaduct.appendChild(elSVG('polygon', { points: `${px - 15},${DECK_Y + 12} ${px + 15},${DECK_Y + 12} ${px + 22},1028 ${px - 22},1028`, fill: '#334155', stroke: '#1e293b', 'stroke-width': 1.2 }))
      viaduct.appendChild(elSVG('polygon', { points: `${px + 2},${DECK_Y + 12} ${px + 15},${DECK_Y + 12} ${px + 22},1028 ${px + 4},1028`, fill: '#1e293b', opacity: 0.65 }))
      viaduct.appendChild(elSVG('polygon', { points: `${px - 26},1028 ${px},1014 ${px + 26},1028`, fill: '#bae6fd', opacity: 0.72 }))
      if (i < 9) {
        const acx = 108 + i * 212
        viaduct.appendChild(elSVG('path', { d: `M${acx - 78},892 A78,86 0 0,1 ${acx + 78},892`, stroke: '#7c2d26', 'stroke-width': 6.5, fill: 'none' }))
        viaduct.appendChild(elSVG('polygon', { points: `${acx - 6},${DECK_Y + 15} ${acx + 6},${DECK_Y + 15} ${acx + 4},${DECK_Y + 29} ${acx - 4},${DECK_Y + 29}`, fill: '#cbd5e1' }))
        viaduct.appendChild(elSVG('path', { d: `M${px + 14},${DECK_Y + 16} Q${acx},${DECK_Y + 44} ${px + 198},${DECK_Y + 16}`, stroke: '#fde047', 'stroke-width': 1.6, 'stroke-dasharray': '3 7', fill: 'none' }))
      }
    }
    g.appendChild(viaduct)

    // Far parapet (behind the train) with lamp posts
    const farParapet = elSVG('g')
    farParapet.appendChild(elSVG('rect', { x: -40, y: DECK_Y - 18, width: 2000, height: 6, fill: '#3b4a5f' }))
    for (let i = 0; i <= 9; i++) {
      const px = i * 212 + 2
      farParapet.appendChild(elSVG('line', { x1: px, y1: DECK_Y - 14, x2: px, y2: DECK_Y - 40, stroke: '#0f172a', 'stroke-width': 2.2 }))
      farParapet.appendChild(elSVG('circle', { cx: px, cy: DECK_Y - 42, r: 18, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
      farParapet.appendChild(elSVG('circle', { cx: px, cy: DECK_Y - 42, r: 3.8, fill: '#fef9c3' }))
    }
    g.appendChild(farParapet)

    const rig = makeRig({ originX: 0, originY: DECK_Y, scale: S, trackX0: -60, trackX1: 1960 / S + 60 })
    g.appendChild(rig.rig)
    // Near stone parapet lip with snow, in front of the wheels' lower edge
    g.appendChild(elSVG('rect', { x: -40, y: DECK_Y + 6, width: 2000, height: 8, fill: '#526278' }))
    g.appendChild(elSVG('rect', { x: -40, y: DECK_Y + 4, width: 2000, height: 3, style: 'fill: var(--pe-snow)' }))

    // Scene 05 celebration: Eiffel-Tower light show along all 9 viaduct catenary swags, 10 parapet lamps, valley cottages & river
    const s5Celeb = makeCelebrationGroup()
    let s5Idx = 0
    for (let i = 0; i <= 9; i++) {
      const px = i * 212 + 2
      // Parapet lamp starbursts
      addSparkle(s5Celeb, px, DECK_Y - 42, s5Idx++, 13.5, '#fef08a')
      if (i < 9) {
        const acx = 108 + i * 212
        // 5 shimmering glints along each catenary light swag: Q(px+14, DECK_Y+16) -> (acx, DECK_Y+44) -> (px+198, DECK_Y+16)
        const p0x = px + 14
        const p0y = DECK_Y + 16
        const p1x = acx
        const p1y = DECK_Y + 44
        const p2x = px + 198
        const p2y = DECK_Y + 16
        for (let k = 1; k <= 5; k++) {
          const t = k / 6
          const mt = 1 - t
          const sx = mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x
          const sy = mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y
          addSparkle(s5Celeb, sx, sy, s5Idx++, k === 3 ? 10.5 : 8, k % 2 === 0 ? '#ffffff' : '#fef08a')
        }
        // Matching twinkling reflections in the canyon river below each arch
        addSparkle(s5Celeb, acx - 18, 1020 + (i % 3) * 14, s5Idx++, 8.5, '#fef08a')
        addSparkle(s5Celeb, acx + 22, 1044 + ((i + 1) % 2) * 14, s5Idx++, 7, '#ffffff')
      }
    }
    for (const [vx, vy] of [[245, 955], [305, 962], [1560, 958], [1625, 952]]) {
      addSparkle(s5Celeb, vx + 14, vy - 11, s5Idx++, 7.5, '#fef08a')
    }
    g.appendChild(s5Celeb)
    // Scene 02–06 remain detached until activateScene mounts the active one!

    const ENTER = -CONSIST_FRONT_X - 60
    const EXIT = 1960 / S - CONSIST_REAR_X + 60
    const SPEED = 85 // local units / s (~63 screen px/s: a stately crossing)
    let x = 0
    let puffAcc = 0
    scenes.push({
      group: g,
      onEnter: () => {
        // Start with the whole train on the bridge, rear car just inside the left edge
        x = 1190 / S - CONSIST_FRONT_X
      },
      rebuildDynamic: (st) => rig.rebuild(st),
      update: (dt) => {
        x += SPEED * dt
        if (x > EXIT) x = ENTER
        placeTrain(rig, x)
        stepKinematics(rig.consist, x, true)
        puffAcc += dt
        if (puffAcc > 0.12) {
          puffAcc = 0
          const [sx, sy] = rig.toScreen(rig.consist.stackLocal[0], rig.consist.stackLocal[1], x)
          if (sx > -40 && sx < 1960) spawnSteam(sx, sy, -50 - Math.random() * 24, -46 - Math.random() * 18, 0.34, 1.6, 2.3, gold())
        }
      },
    })
  }

  // -------------------------------------------------------------------------
  // SCENE 06 — NORTH POLE GRAND STATION: arrive, passengers board, simmer
  // -------------------------------------------------------------------------
  {
    const g = elSVG('g', { style: 'display: none' })
    const S = 0.96
    const RAIL_Y = 953

    buildAlpineRange(g, {
      x0: -40,
      x1: 1960,
      baseY: 890,
      peaks: [
        { x: 260, topY: 510, halfW: 360 },
        { x: 960, topY: 560, halfW: 420 },
        { x: 1580, topY: 485, halfW: 410 },
      ],
      seed: 601,
      litFill: 'var(--pe-mtn-lit)',
      shadeFill: 'var(--pe-mtn-shade)',
      snowFill: 'var(--pe-snow)',
      mistOpacity: 0.55,
    })

    const station = elSVG('g')
    station.appendChild(elSVG('rect', { x: 1242, y: 540, width: 92, height: 380, fill: 'url(#peBrickGrad)', stroke: '#230b09', 'stroke-width': 1.8 }))
    station.appendChild(elSVG('polygon', { points: '1334,540 1358,552 1358,920 1334,920', fill: 'url(#peBrickShade)', stroke: '#1c0907', 'stroke-width': 1.4 }))
    for (let qy = 555; qy < 900; qy += 28) {
      station.appendChild(elSVG('rect', { x: 1242, y: qy, width: 10, height: 12, fill: '#cbd5e1', opacity: 0.65 }))
      station.appendChild(elSVG('rect', { x: 1324, y: qy, width: 10, height: 12, fill: '#cbd5e1', opacity: 0.65 }))
    }
    station.appendChild(elSVG('polygon', { points: '1234,542 1288,414 1342,542', fill: '#115e59', stroke: '#0f172a', 'stroke-width': 1.6 }))
    station.appendChild(elSVG('polygon', { points: '1288,414 1362,550 1342,542', fill: '#0b3d3a' }))
    station.appendChild(elSVG('path', { d: 'M1234,542 L1288,414 L1342,542 L1330,546 L1288,440 L1246,546 Z', style: 'fill: var(--pe-snow)', opacity: 0.86 }))
    station.appendChild(elSVG('circle', { cx: 1288, cy: 408, r: 6.5, fill: 'url(#peBrassGrad)' }))
    station.appendChild(elSVG('circle', { cx: 1288, cy: 598, r: 36, fill: 'url(#peWarmHalo)', opacity: 0.72 }))
    station.appendChild(elSVG('circle', { cx: 1288, cy: 598, r: 26, fill: '#fef9c3', stroke: 'url(#peBrassGrad)', 'stroke-width': 3.5 }))
    station.appendChild(elSVG('line', { x1: 1288, y1: 598, x2: 1288, y2: 579, stroke: '#1e293b', 'stroke-width': 2.6, 'stroke-linecap': 'round' }))
    station.appendChild(elSVG('line', { x1: 1288, y1: 598, x2: 1274, y2: 586, stroke: '#1e293b', 'stroke-width': 2.2, 'stroke-linecap': 'round' }))

    station.appendChild(elSVG('rect', { x: 58, y: 695, width: 1188, height: 230, fill: 'url(#peBrickGrad)', stroke: '#230b09', 'stroke-width': 1.8 }))
    for (let px = 86; px < 1230; px += 124) {
      station.appendChild(elSVG('rect', { x: px, y: 698, width: 12, height: 220, fill: 'url(#peBrickShade)', opacity: 0.65 }))
    }
    station.appendChild(elSVG('polygon', { points: '42,698 96,632 1212,632 1254,698', fill: '#1e293b' }))
    station.appendChild(elSVG('path', { d: 'M42,698 L1254,698', stroke: 'var(--pe-snow)', 'stroke-width': 7 }))
    station.appendChild(elSVG('polygon', { points: '545,698 650,598 755,698', fill: 'url(#peBrickGrad)', stroke: '#cbd5e1', 'stroke-width': 2 }))
    station.appendChild(elSVG('path', { d: 'M542,698 L650,595 L758,698', stroke: 'var(--pe-snow)', 'stroke-width': 6, fill: 'none' }))
    station.appendChild(elSVG('circle', { cx: 650, cy: 662, r: 22, fill: 'url(#peWinInteriorGrad)', stroke: '#451a03', 'stroke-width': 2.5 }))
    station.appendChild(elSVG('path', { d: 'M650,640 V684 M628,662 H672 M635,647 L665,677 M665,647 L635,677', stroke: '#7c2d26', 'stroke-width': 1.5 }))
    for (let wi = 0; wi < 9; wi++) {
      const wx = 104 + wi * 124
      if (wx > 565 && wx < 695) continue
      station.appendChild(elSVG('path', { d: `M${wx - 3},868 L${wx - 3},750 A31,31 0 0,1 ${wx + 59},750 L${wx + 59},868 Z`, fill: '#240b09' }))
      station.appendChild(elSVG('path', { d: `M${wx},865 L${wx},752 A28,28 0 0,1 ${wx + 56},752 L${wx + 56},865 Z`, fill: 'url(#peWinInteriorGrad)', style: 'opacity: var(--pe-win-op)', stroke: '#cbd5e1', 'stroke-width': 1.8 }))
      station.appendChild(elSVG('path', { d: `M${wx + 28},724 V865 M${wx},785 H${wx + 56} M${wx},825 H${wx + 56}`, stroke: '#451a03', 'stroke-width': 1.6 }))
    }

    // Canopy over the platform
    station.appendChild(elSVG('polygon', { points: '36,794 1362,794 1384,815 18,815', fill: '#0f2942', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.8 }))
    station.appendChild(elSVG('line', { x1: 20, y1: 793, x2: 1380, y2: 793, stroke: 'var(--pe-snow)', 'stroke-width': 5.5 }))
    for (let cx = 110; cx <= 1310; cx += 200) {
      station.appendChild(elSVG('rect', { x: cx - 4.5, y: 815, width: 9, height: 100, fill: '#1e293b', stroke: '#475569', 'stroke-width': 1 }))
      station.appendChild(elSVG('path', { d: `M${cx - 34},815 Q${cx - 8},819 ${cx - 4},845 M${cx + 34},815 Q${cx + 8},819 ${cx + 4},845`, stroke: 'url(#peBrassGrad)', 'stroke-width': 1.8, fill: 'none' }))
      if (cx < 1300) {
        station.appendChild(elSVG('polygon', { points: `${cx + 95},828 ${cx + 105},828 ${cx + 158},932 ${cx + 42},932`, fill: 'url(#peLampCone)', style: 'opacity: var(--pe-lantern-op)' }))
        station.appendChild(elSVG('circle', { cx: cx + 100, cy: 828, r: 22, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
        station.appendChild(elSVG('circle', { cx: cx + 100, cy: 826, r: 4.5, fill: '#fef9c3' }))
      }
      station.appendChild(elSVG('circle', { cx, cy: 842, r: 9, fill: 'none', stroke: '#15803d', 'stroke-width': 3.5 }))
      station.appendChild(elSVG('circle', { cx, cy: 833, r: 2.5, fill: '#ef4444' }))
    }
    station.appendChild(elSVG('rect', { x: 536, y: 818, width: 228, height: 24, rx: 4, fill: '#0f172a', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.6 }))
    const stBoard = elSVG('text', { x: 650, y: 834, 'text-anchor': 'middle', fill: '#fef08a', 'font-family': 'Georgia, serif', 'font-size': 12, 'font-weight': 700, 'letter-spacing': 2.2 })
    stBoard.textContent = 'NORTH POLE CENTRAL'
    station.appendChild(stBoard)
    // Far platform behind the train
    station.appendChild(elSVG('rect', { x: 0, y: 912, width: 1500, height: 30, fill: '#3b4658' }))
    station.appendChild(elSVG('rect', { x: 0, y: 910, width: 1500, height: 3, fill: '#cbd5e1', opacity: 0.6 }))

    // Scene 06 station celebration: canopy cornice, lanterns, central gable, rose window & clocktower spire
    const s6StationCeleb = makeCelebrationGroup()
    let s6Idx = 0
    // Canopy cornice shimmering string lights
    for (let x = 48; x <= 1352; x += 68) {
      s6StationCeleb.appendChild(elSVG('circle', { cx: x, cy: 794, r: 2.3, fill: '#fef08a', opacity: 0.92 }))
      addSparkle(s6StationCeleb, x, 794, s6Idx++, 9, s6Idx % 3 === 0 ? '#ffffff' : '#fef08a')
    }
    // Hanging platform lanterns starbursts
    for (let cx = 110; cx < 1300; cx += 200) {
      addSparkle(s6StationCeleb, cx + 100, 826, s6Idx++, 12.5, '#fef08a')
    }
    // Central gable roofline & stained-glass rose window sparkles
    for (let step = 0; step <= 4; step++) {
      const t = step / 4
      addSparkle(s6StationCeleb, 545 + t * 105, 698 - t * 100, s6Idx++, 8.5, '#fef08a')
      if (step > 0) addSparkle(s6StationCeleb, 650 + t * 105, 598 + t * 100, s6Idx++, 8.5, '#ffffff')
    }
    addSparkle(s6StationCeleb, 650, 662, s6Idx++, 14, '#fef08a')
    // Clocktower spire & illuminated clockface glints
    addSparkle(s6StationCeleb, 1288, 406, s6Idx++, 15, '#fef08a')
    for (let k = 1; k <= 4; k++) {
      const t = k / 5
      const sy = 414 + t * 128
      const dx = t * 52
      addSparkle(s6StationCeleb, 1288 - dx, sy, s6Idx++, 8.5, '#ffffff')
      addSparkle(s6StationCeleb, 1288 + dx, sy, s6Idx++, 8.5, '#fef08a')
    }
    addSparkle(s6StationCeleb, 1288, 572, s6Idx++, 9, '#fef08a')
    addSparkle(s6StationCeleb, 1288, 624, s6Idx++, 9, '#ffffff')
    station.appendChild(s6StationCeleb)
    g.appendChild(station)

    // Snow plaza to the right
    g.appendChild(elSVG('path', { d: 'M1380,930 Q1650,912 1920,936 L1920,1080 L1340,1080 Z', style: 'fill: var(--pe-snow-mid)' }))

    const rig = makeRig({ originX: 0, originY: RAIL_Y, scale: S, trackX0: -40, trackX1: 1480 / S })
    g.appendChild(rig.rig)
    // Terminus buffer stop: the line ends here, before the plaza
    const buffer = elSVG('g', { transform: `translate(1486, ${RAIL_Y})` })
    buffer.appendChild(elSVG('path', { d: 'M-22,2 L-4,-30 L10,2', stroke: 'url(#peBrassGrad)', 'stroke-width': 4.5, fill: 'none' }))
    buffer.appendChild(elSVG('rect', { x: -14, y: -34, width: 18, height: 10, rx: 2, fill: '#b91c1c', stroke: '#fde047', 'stroke-width': 1 }))
    buffer.appendChild(elSVG('circle', { cx: -5, cy: -40, r: 4, fill: '#ef4444' }))
    buffer.appendChild(elSVG('circle', { cx: -5, cy: -40, r: 12, fill: 'url(#peWarmHalo)', opacity: 0.5 }))
    g.appendChild(buffer)

    // Near (boarding) platform in front of the train
    g.appendChild(elSVG('rect', { x: 0, y: RAIL_Y + 16, width: 1520, height: 26, fill: '#526074' }))
    g.appendChild(elSVG('rect', { x: 0, y: RAIL_Y + 14, width: 1520, height: 4, fill: '#fde047', opacity: 0.55 }))
    g.appendChild(elSVG('rect', { x: 0, y: RAIL_Y + 42, width: 1920, height: 100, style: 'fill: var(--pe-snow-shadow)' }))

    const passengerLayer = elSVG('g')
    const paxSpecs: Array<[string, string, string, number, boolean, boolean]> = [
      ['#991b1b', '#fde047', '#7f1d1d', 1.04, true, false],
      ['#1d4ed8', '#f8fafc', '#1e3a8a', 0.86, false, true],
      ['#065f46', '#fb7185', '#047857', 1.02, false, false],
      ['#7c2d12', '#fde68a', '#451a03', 1.0, true, false],
      ['#be185d', '#f8fafc', '#831843', 0.86, false, true],
      ['#334155', '#38bdf8', '#0f172a', 1.04, false, false],
    ]
    const pax: Boarder[] = paxSpecs.map(([coat, scarf, hat, sc, giftPx, child], i) => ({
      p: buildWalkingPassenger({ coatColor: coat, scarfColor: scarf, hatColor: hat, scale: sc, hasGift: giftPx, isChild: child }),
      door: i % 2 === 0 ? 2 : 1,
      // Destination X along the North Pole plaza facing the Hero Christmas Tree
      offset: 1498 + i * 19,
      dy: 28 + (i % 2) * 8,
      delay: 0.35 + i * 1.15,
    }))
    pax.forEach((b) => {
      b.p.root.style.opacity = '0'
      passengerLayer.appendChild(b.p.root)
    })
    g.appendChild(passengerLayer)

    // Hero Advent tree on the plaza
    const treeHost = elSVG('g', { transform: 'translate(1700, 1000)' })
    g.appendChild(treeHost)
    const rebuildTree = (st: PolarExpressDynamicState) => {
      treeHost.innerHTML = ''
      treeHost.appendChild(elSVG('ellipse', { cx: 0, cy: 6, rx: 132, ry: 18, fill: '#09111e', opacity: 0.36 }))
      treeHost.appendChild(elSVG('circle', { cx: 0, cy: -145, r: 175, fill: 'url(#peWarmHalo)', opacity: 0.16 }))
      treeHost.appendChild(elSVG('rect', { x: -16, y: -38, width: 32, height: 42, rx: 3, fill: '#4a2811' }))
      const tiers = [
        { top: -298, bot: -185, hw: 76, fill: '#14532d' },
        { top: -236, bot: -118, hw: 102, fill: '#166534' },
        { top: -172, bot: -54, hw: 126, fill: '#15803d' },
        { top: -114, bot: -8, hw: 148, fill: '#14532d' },
      ]
      tiers.forEach((tr) => {
        treeHost.appendChild(elSVG('path', { d: `M0,${tr.top} Q${-tr.hw * 0.45},${(tr.top + tr.bot) / 2} ${-tr.hw},${tr.bot} Q0,${tr.bot + 14} ${tr.hw},${tr.bot} Q${tr.hw * 0.45},${(tr.top + tr.bot) / 2} 0,${tr.top} Z`, fill: tr.fill }))
        treeHost.appendChild(elSVG('path', { d: `M${-tr.hw + 8},${tr.bot - 2} Q0,${tr.bot + 10} ${tr.hw - 8},${tr.bot - 2}`, stroke: 'var(--pe-snow)', 'stroke-width': 5.5, 'stroke-linecap': 'round', fill: 'none', opacity: 0.78 }))
      })
      treeHost.appendChild(elSVG('path', { d: 'M-48,-205 Q0,-182 48,-205 M-78,-136 Q0,-104 78,-136 M-108,-64 Q0,-26 108,-64', stroke: '#fde68a', 'stroke-width': 2.4, 'stroke-dasharray': '3 9', fill: 'none' }))
      REL_TREE_ORNAMENTS.slice(0, st.ornamentCount).forEach(([ox, oy, col, rad]) => {
        treeHost.appendChild(elSVG('circle', { cx: ox, cy: oy, r: rad, fill: col }))
        treeHost.appendChild(elSVG('circle', { cx: ox - rad * 0.3, cy: oy - rad * 0.3, r: rad * 0.3, fill: '#fff', opacity: 0.75 }))
      })
      const starG = elSVG('g', { transform: 'translate(0, -306)' })
      starG.appendChild(elSVG('circle', { r: 38, fill: 'url(#peWarmHalo)' }))
      starG.appendChild(elSVG('polygon', { points: '0,-21 5,-6 21,-6 8,3 13,19 0,9 -13,19 -8,3 -21,-6 -5,-6', fill: '#fef08a', stroke: '#f59e0b', 'stroke-width': 1.5 }))
      treeHost.appendChild(starG)
      if (st.choresAllDone) {
        addSparkle(treeHost, 0, -306, 0, 18, '#fef08a')
        for (let s = 0; s < 36; s++) {
          const py = -278 + (s / 36) * 260
          const spread = ((py + 298) / 295) * 130
          const px = Math.sin(s * 2.399) * spread
          addSparkle(treeHost, px, py, s + 1, s % 4 === 0 ? 11.5 : 9, s % 3 === 0 ? '#fef08a' : '#ffffff')
        }
      }
      if (st.isXmasDay || st.choresAllDone) {
        const pg = elSVG('g', { transform: 'translate(-85, -24)' })
        pg.appendChild(elSVG('rect', { x: 0, y: 0, width: 34, height: 28, rx: 3, fill: '#dc2626' }))
        pg.appendChild(elSVG('rect', { x: 14, y: 0, width: 6, height: 28, fill: '#fde047' }))
        if (st.isXmasDay) {
          pg.appendChild(elSVG('rect', { x: 132, y: 4, width: 38, height: 26, rx: 3, fill: '#2563eb' }))
          pg.appendChild(elSVG('rect', { x: 148, y: 4, width: 6, height: 26, fill: '#f8fafc' }))
        }
        treeHost.appendChild(pg)
      }
    }
    rebuildTree(dynState)
    // Scene 02–06 remain detached until activateScene mounts the active one!

    const START = -CONSIST_FRONT_X - 80
    const STOP = 1360 / S - CONSIST_FRONT_X
    const T_ARRIVE = 7
    let prevX = START
    let dist = 0
    let steamAcc = 0

    scenes.push({
      group: g,
      onEnter: () => {
        prevX = START
      },
      rebuildDynamic: (st) => {
        rig.rebuild(st)
        rebuildTree(st)
      },
      update: (dt, tSec, elapsed) => {
        const arriving = elapsed < T_ARRIVE
        const x = arriving ? START + (STOP - START) * easeOutCubic(elapsed / T_ARRIVE) : STOP
        const dx = Math.abs(x - prevX)
        prevX = x
        dist += dx
        const vel = dt > 0 ? (dx * S) / dt : 0
        placeTrain(rig, x)
        stepKinematics(rig.consist, dist, arriving)
        for (const d of rig.consist.boardingDoors) d.style.opacity = arriving ? '0' : '1'

        const tDisembark = arriving ? -1 : elapsed - T_ARRIVE
        pax.forEach((b) => {
          const [doorX] = rig.toScreen(rig.consist.doorLocalX[b.door], 0, x)
          const walkDur = Math.max(4.5, (b.offset - doorX) / 145)
          driveDisembarker(b, tDisembark, tSec, doorX, RAIL_Y, b.offset, walkDur)
        })

        steamAcc += dt
        const [sx, sy] = rig.toScreen(rig.consist.stackLocal[0], rig.consist.stackLocal[1], x)
        if (arriving && steamAcc > 0.14) {
          steamAcc = 0
          spawnSteam(sx, sy, -25 - vel * 0.3, -50 - Math.random() * 18, 0.4, 1.85, 2.1, gold())
          const [cx, cy] = rig.toScreen(rig.consist.cylinderLocal[0], rig.consist.cylinderLocal[1], x)
          if (elapsed > 2.5) spawnSteam(cx, cy, 60 + Math.random() * 40, -10, 0.45, 1.7, 1.6, false)
          if (elapsed > 2.5 && elapsed < 6.2 && Math.random() < 0.5) {
            const [bx, by] = rig.toScreen(-14 + Math.random() * 138, -1, x)
            spawnSpark(bx, by, -60 - Math.random() * 40, -18 - Math.random() * 22)
          }
        } else if (!arriving && steamAcc > 0.34) {
          steamAcc = 0
          spawnSteam(sx, sy, -8 + (Math.random() - 0.5) * 14, -44 - Math.random() * 14, 0.4, 1.8, 2.5, gold())
        }
      },
    })
  }

  // =========================================================================
  // 4. SCENE SWITCHING + MASTER LOOP
  // =========================================================================
  let sceneElapsed = 0
  const activateScene = (nextIdx: number) => {
    const cleanIdx = ((nextIdx % scenes.length) + scenes.length) % scenes.length
    const nextGroup = scenes[cleanIdx].group
    nextGroup.style.display = ''
    sceneRoot.replaceChildren(nextGroup)
    activeIdx = cleanIdx
    sceneElapsed = 0
    clearParticles()
    scenes[cleanIdx].onEnter?.()
    options.onSceneChange?.(cleanIdx)
  }
  activateScene(activeIdx)

  const stepParticles = (dt: number) => {
    if (!fxCtx || !fxCanvas) return
    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height)
    fxCtx.save()
    fxCtx.scale(0.5, 0.5)

    for (const p of allPuffs) {
      if (!p.active) continue
      p.age += dt
      if (p.age >= p.life) {
        p.active = false
        continue
      }
      const prog = p.age / p.life
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 0.985
      p.rot += p.vrot * dt
      const sc = p.s0 + (p.s1 - p.s0) * (1 - Math.pow(1 - prog, 2.2))
      const alpha = (1 - prog) * 0.78

      fxCtx.save()
      fxCtx.translate(p.x, p.y)
      fxCtx.rotate(p.rot)
      fxCtx.scale(sc, sc)
      fxCtx.globalAlpha = alpha
      // Volumetric 3-lobe sculpted steam cloud (shadow belly + bright lit crest)
      fxCtx.fillStyle = p.gold ? '#f59e0b' : '#94a3b8'
      fxCtx.beginPath()
      fxCtx.arc(-5, 3, 12, 0, Math.PI * 2)
      fxCtx.arc(7, 2, 11, 0, Math.PI * 2)
      fxCtx.fill()
      fxCtx.fillStyle = p.gold ? '#fef08a' : '#f1f5f9'
      fxCtx.beginPath()
      fxCtx.arc(-6, -3, 11, 0, Math.PI * 2)
      fxCtx.arc(5, -4, 12, 0, Math.PI * 2)
      fxCtx.arc(0, -8, 9, 0, Math.PI * 2)
      fxCtx.fill()
      fxCtx.restore()
    }

    for (const s of sparkPool) {
      if (!s.active) continue
      s.age += dt
      if (s.age >= s.life) {
        s.active = false
        continue
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vy += (s.ice ? 52 : 140) * dt
      fxCtx.globalAlpha = 1 - s.age / s.life
      fxCtx.fillStyle = s.ice ? '#e0f2fe' : '#fb923c'
      fxCtx.beginPath()
      fxCtx.arc(s.x, s.y, s.ice ? 2.6 : 2.1, 0, Math.PI * 2)
      fxCtx.fill()
    }
    fxCtx.restore()
  }

  let lastNow = performance.now()
  let simTime = 0
  const tick = (now: number) => {
    if (destroyed || isPaused) {
      rafId = 0
      return
    }
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
    lastNow = now
    simTime += dt
    sceneElapsed += dt
    scenes[activeIdx]?.update(dt, simTime, sceneElapsed)
    stepParticles(dt)
    rafId = requestAnimationFrame(tick)
  }

  scenes[activeIdx]?.update(0.016, 0.5, 0)
  if (!isPaused) rafId = requestAnimationFrame(tick)

  return {
    goToScene(targetIdx) {
      if (!destroyed) activateScene(targetIdx)
    },
    advanceScene() {
      if (!destroyed) activateScene(activeIdx + 1)
    },
    updateState(nextState) {
      if (destroyed) return
      const changed =
        nextState.ornamentCount !== dynState.ornamentCount ||
        nextState.choresAllDone !== dynState.choresAllDone ||
        nextState.isEve !== dynState.isEve ||
        nextState.isXmasDay !== dynState.isXmasDay
      dynState = { ...nextState }
      if (sleighGroup) sleighGroup.style.display = dynState.isEve ? '' : 'none'
      for (const layer of celebrationLayers) {
        layer.style.display = dynState.choresAllDone ? '' : 'none'
      }
      if (changed) {
        scenes.forEach((s) => s.rebuildDynamic?.(dynState))
        scenes[activeIdx]?.update(0, simTime, sceneElapsed)
      }
    },
    setPaused(paused) {
      if (destroyed || isPaused === paused) return
      isPaused = paused
      if (!isPaused && !rafId) {
        lastNow = performance.now()
        rafId = requestAnimationFrame(tick)
      } else if (isPaused && rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    },
    destroy() {
      destroyed = true
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    },
  }
}
