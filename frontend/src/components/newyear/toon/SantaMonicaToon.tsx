import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { SkyPhase } from '../../sky/skyEngine'
import { createFireworks } from './toonFireworks'
import {
  type FillMat,
  type GlowMat,
  type Hex,
  type Pt,
  Bin,
  canvasPlane,
  circle,
  cloud,
  createToonStage,
  easeInOut,
  fillMat,
  glowMat,
  glowQuad,
  lightPoints,
  mulberry32,
  palm,
  poly,
  quadBezier,
  rect,
  ribbon,
  ridge,
  ring,
  roundRect,
  segment,
  setFill,
  srgb,
} from './toonKit'

export interface ToonSceneProps {
  phase: SkyPhase
  paused: boolean
  isNewYearsDay?: boolean
  onSceneComplete?: () => void
}

const DURATION = 14
const HORIZON = 430
const DECK_Y = 330
const WHEEL = { x: 1440, y: 612, r: 226 }

/* ------------------------------------------------------------------------ */
/* Palette — every colour has a night and a day value                        */
/* ------------------------------------------------------------------------ */

const P = {
  skyTop: ['#0a0f2e', '#3f8fd8'],
  skyMid: ['#2a2463', '#7cbcec'],
  skyLow: ['#b4517a', '#cfe7f6'],
  skyGlow: ['#f6a05e', '#fff1d6'],
  farHill: ['#3d3270', '#8fb0cc'],
  farHillLow: ['#5a4682', '#b9cfe0'],
  nearHill: ['#2a2156', '#6f93b3'],
  nearHillLow: ['#3c2d68', '#97b5cc'],
  seaTop: ['#463a7c', '#4aa3cf'],
  seaBottom: ['#120e2c', '#1b6f9e'],
  seaHi: ['#8a77c4', '#c9ecff'],
  sand: ['#4d3c5e', '#e9c48f'],
  sandLow: ['#33284a', '#d9ac72'],
  wetSand: ['#3a2f55', '#b98f62'],
  foam: ['#b9b6e6', '#ffffff'],
  pier: ['#160f2a', '#6e4a35'],
  pierHi: ['#4a3a6e', '#9c7354'],
  piling: ['#120c22', '#563826'],
  rail: ['#2a2048', '#7b5840'],
  wheelSteel: ['#40366e', '#f4f1ea'],
  wheelLeg: ['#2a2350', '#e6e1d6'],
  building: ['#241a40', '#f1e3c8'],
  roof: ['#3a2a5e', '#c0573d'],
  roofHi: ['#55407e', '#de7350'],
  windowLit: ['#ffc46b', '#7aa7c7'],
  coaster: ['#8a6a3c', '#f0b43a'],
  coasterSup: ['#2b2148', '#d9d2c3'],
  palmTrunk: ['#110b20', '#7a5a40'],
  palmFrond: ['#0d0a1c', '#2f6b45'],
  cloudBody: ['#2b2458', '#ffffff'],
  cloudRim: ['#5b4689', '#f3f8ff'],
  boothA: ['#a8445a', '#e2455c'],
  boothB: ['#d9c9b4', '#fff4e3'],
  boothBody: ['#2a2046', '#f7ead2'],
} satisfies Record<string, [Hex, Hex]>

type Key = keyof typeof P

/* ------------------------------------------------------------------------ */
/* Sky + ocean shaders                                                       */
/* ------------------------------------------------------------------------ */

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop, uMid, uLow, uGlow;
  uniform vec3 uFlashColor;
  uniform float uFlash;
  uniform float uHorizon;
  varying vec2 vWorld;
  void main() {
    float h = clamp((vWorld.y - uHorizon) / (1080.0 - uHorizon), 0.0, 1.0);
    vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.42, h));
    c = mix(c, uTop, smoothstep(0.38, 1.0, h));
    float glow = exp(-h * 9.0) * (0.75 + 0.25 * exp(-pow((vWorld.x - 760.0) / 900.0, 2.0)));
    c = mix(c, uGlow, glow * 0.85);
    c += uFlashColor * uFlash * (0.45 + 0.55 * h);
    gl_FragColor = vec4(c, 1.0);
  }
`

const MAX_REFL = 12
const SEA_FRAG = /* glsl */ `
  uniform vec3 uTop, uBottom, uHi;
  uniform float uHorizon;
  uniform float uTime;
  uniform vec4 uRefl[${MAX_REFL}];     // x, halfWidth, yTop, intensity
  uniform vec3 uReflCol[${MAX_REFL}];
  uniform vec3 uFlashColor;
  uniform float uFlash;
  varying vec2 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    float y = vWorld.y;
    float x = vWorld.x;
    float depth = clamp(1.0 - y / uHorizon, 0.0, 1.0);   // 0 at horizon, 1 at bottom
    vec3 c = mix(uTop, uBottom, pow(depth, 0.8));

    // drifting wave dashes (bigger + sparser towards the camera)
    float rowH = mix(5.0, 22.0, depth);
    float row = floor(y / rowH);
    float cellW = mix(60.0, 220.0, depth);
    float shift = uTime * mix(6.0, 22.0, depth) * (mod(row, 2.0) < 1.0 ? 1.0 : -0.6);
    float cell = floor((x + shift + hash(vec2(row, 3.0)) * 400.0) / cellW);
    float fx = fract((x + shift + hash(vec2(row, 3.0)) * 400.0) / cellW);
    float fy = fract(y / rowH);
    float on = step(0.8, hash(vec2(cell, row)));
    float dash = on * smoothstep(0.0, 0.15, fx) * smoothstep(0.75, 0.45, fx) * smoothstep(0.0, 0.3, fy) * smoothstep(0.75, 0.4, fy);
    c = mix(c, uHi, dash * (0.12 + 0.16 * (1.0 - depth)));

    // shimmering light reflections: columns made of horizontal broken strokes
    float s = sin(y * mix(0.9, 0.32, depth) + uTime * 2.4 + sin(x * 0.045 + uTime * 0.9) * 1.6) * 0.5 + 0.5;
    float strokes = smoothstep(0.42, 0.9, s);
    for (int i = 0; i < ${MAX_REFL}; i++) {
      vec4 r = uRefl[i];
      if (r.w <= 0.0) continue;
      float wob = sin(y * 0.11 + uTime * 1.7 + float(i)) * r.y * 0.18 * (0.4 + depth);
      float dx = abs(x - r.x + wob) / (r.y * (0.75 + depth * 0.7));
      float col = exp(-dx * dx * 2.4);
      float below = smoothstep(r.z, r.z - 18.0, y);
      float fade = mix(1.0, 0.35, clamp((r.z - y) / 330.0, 0.0, 1.0));
      c += uReflCol[i] * col * strokes * below * fade * r.w;
    }
    c += uFlashColor * uFlash * 0.22 * (1.0 - depth * 0.6) * (0.6 + 0.4 * strokes);
    gl_FragColor = vec4(c, 1.0);
  }
`

const VIGNETTE_FRAG = /* glsl */ `
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec2 d = (vUv - 0.5) * vec2(1.0, 0.85);
    float v = smoothstep(0.38, 0.85, length(d) * 1.3);
    gl_FragColor = vec4(0.02, 0.0, 0.06, v * uStrength);
  }
`

const WORLD_VERT = /* glsl */ `
  varying vec2 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xy;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

/* Wheel LED show — points live inside the rotating wheel group */
const LED_VERT = /* glsl */ `
  attribute float aSpoke;   // 0..1 around the wheel
  attribute float aRad;     // 0 hub .. 1 rim
  attribute float aSeed;
  uniform float uTime;
  uniform float uPx;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vAlpha;
  vec3 hsv(float h, float s, float v) {
    vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return v * mix(vec3(1.0), k, s);
  }
  void main() {
    float cyc = uTime / 4.5;
    float m = mod(floor(cyc), 4.0);
    float b;
    vec3 col;
    if (m < 0.5) {            // rainbow pinwheel
      col = hsv(fract(aSpoke + uTime * 0.12), 0.65, 1.0);
      b = 0.55 + 0.45 * sin(aSpoke * 6.283 * 3.0 - uTime * 3.0 + aRad * 4.0);
    } else if (m < 1.5) {     // gold radial pulses
      col = mix(vec3(1.0, 0.78, 0.4), vec3(1.0, 0.95, 0.85), aRad);
      b = 0.35 + 0.65 * smoothstep(0.6, 1.0, sin(aRad * 12.0 - uTime * 6.0) * 0.5 + 0.5);
    } else if (m < 2.5) {     // alternating spokes
      float alt = mod(floor(aSpoke * 24.0 + 0.5) + floor(uTime * 2.0), 2.0);
      col = alt < 0.5 ? vec3(1.0, 0.45, 0.62) : vec3(0.45, 0.85, 1.0);
      b = 0.85;
    } else {                  // champagne sparkle
      col = vec3(1.0, 0.9, 0.72);
      float hh = fract(sin(aSeed * 78.233) * 43758.5453);
      b = 0.25 + 0.75 * step(0.72, fract(hh + uTime * 1.3));
    }
    vColor = col;
    vAlpha = b * uIntensity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (3.2 + aRad * 1.6) * uPx * (0.8 + 0.3 * b);
  }
`

const LED_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 8.0);
    float halo = exp(-d * d * 2.2) * 0.5;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.5), (core + halo) * vAlpha);
  }
`

/* ------------------------------------------------------------------------ */
/* Arched neon pier sign (canvas)                                            */
/* ------------------------------------------------------------------------ */

function drawArcText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, radius: number, spread: number) {
  const chars = text.split('')
  const step = spread / Math.max(1, chars.length - 1)
  chars.forEach((ch, i) => {
    const a = -spread / 2 + i * step
    ctx.save()
    ctx.translate(cx + Math.sin(a) * radius, cy - Math.cos(a) * radius)
    ctx.rotate(a)
    ctx.fillText(ch, 0, 0)
    ctx.restore()
  })
}

function drawSign(night: boolean) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const s = w / 340
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.scale(s, s)
    // arched panel (thick band so both neon lines sit inside it)
    ctx.beginPath()
    ctx.moveTo(16, 140)
    ctx.quadraticCurveTo(170, -46, 324, 140)
    ctx.lineTo(296, 146)
    ctx.quadraticCurveTo(170, 58, 44, 146)
    ctx.closePath()
    ctx.fillStyle = night ? '#1b2352' : '#20336e'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = night ? '#d8a24e' : '#e7b75c'
    ctx.stroke()
    // crown plaque
    ctx.beginPath()
    ctx.roundRect(88, 4, 164, 30, 9)
    ctx.fillStyle = night ? '#efe3c8' : '#f6ecd6'
    ctx.fill()
    ctx.strokeStyle = night ? '#d8a24e' : '#e7b75c'
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 18px "Trebuchet MS", sans-serif'
    ctx.fillStyle = '#26315e'
    ctx.fillText('SANTA MONICA', 170, 20)
    // neon lines
    const neon = (text: string, r: number, spread: number, color: string, size: number) => {
      ctx.font = `800 ${size}px "Trebuchet MS", sans-serif`
      if (night) {
        ctx.shadowColor = color
        ctx.shadowBlur = 10
      }
      ctx.fillStyle = night ? color : '#fdf6e8'
      drawArcText(ctx, text, 170, 232, r, spread)
      ctx.shadowBlur = 0
    }
    neon('YACHT HARBOR', 170, 0.66, '#f4f1ff', 17)
    neon('SPORT FISHING · BOATING', 146, 0.98, '#ff9a4d', 13)
    ctx.restore()
  }
}

/* ------------------------------------------------------------------------ */
/* Component                                                                 */
/* ------------------------------------------------------------------------ */

export default function SantaMonicaToon({ phase, paused, isNewYearsDay = false, onSceneComplete }: ToonSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const phaseRef = useRef(phase)
  const completeRef = useRef(onSceneComplete)
  const apiRef = useRef<{ setPaused: (p: boolean) => void; setPhase: (p: SkyPhase) => void } | null>(null)
  completeRef.current = onSceneComplete

  useEffect(() => {
    pausedRef.current = paused
    apiRef.current?.setPaused(paused)
  }, [paused])
  useEffect(() => {
    phaseRef.current = phase
    apiRef.current?.setPhase(phase)
  }, [phase])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const stage = createToonStage(host)
    const { scene, bin, px, time } = stage

    /* themed fills */
    const themed: Array<{ mat: FillMat; top: Key; bottom: Key }> = []
    const F = (top: Key, bottom: Key = top, yTop = 1080, yBottom = 0) => {
      const m = fillMat(bin, P[top][0], P[bottom][0], yTop, yBottom)
      themed.push({ mat: m, top, bottom })
      return m
    }
    const nightOnly: THREE.Object3D[] = []
    const dayOnly: THREE.Object3D[] = []
    const glowMats: Array<{ mat: GlowMat; base: number; pulse: number; phase: number }> = []
    const G = (color: Hex, opacity: number, pulse = 0, falloff = 3.2) => {
      const m = glowMat(bin, color, opacity, falloff)
      glowMats.push({ mat: m, base: opacity, pulse, phase: glowMats.length * 1.3 })
      return m
    }

    // parallax layers (factor = how much the layer follows the camera)
    const L = (f: number) => {
      const g = new THREE.Group()
      g.userData.parallax = f
      scene.add(g)
      return g
    }
    const skyL = L(0.92)
    const cloudL = L(0.8)
    const hillsL = L(0.6)
    const seaL = L(0.35)
    const pierL = L(0.15)
    const fgL = L(0)
    const fxL = L(0.5)
    const overL = L(1)

    /* ---------------- Sky ---------------- */
    const flash = { value: 0 }
    const flashColor = { value: new THREE.Vector3(1, 0.85, 0.7) }
    const skyU = {
      uTop: { value: srgb(P.skyTop[0]) },
      uMid: { value: srgb(P.skyMid[0]) },
      uLow: { value: srgb(P.skyLow[0]) },
      uGlow: { value: srgb(P.skyGlow[0]) },
      uFlash: flash,
      uFlashColor: flashColor,
      uHorizon: { value: HORIZON },
    }
    const skyMat = bin.add(
      new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: WORLD_VERT, fragmentShader: SKY_FRAG, transparent: true, depthTest: false, depthWrite: false }),
    )
    const skyMesh = new THREE.Mesh(bin.add(new THREE.PlaneGeometry(2400, 1080 - HORIZON + 40)), skyMat)
    skyMesh.position.set(960, (1080 + HORIZON - 40) / 2 + 20, 0)
    skyL.add(skyMesh)

    // stars
    const rnd = mulberry32(31)
    const stars = lightPoints(
      bin,
      Array.from({ length: 170 }, () => ({
        x: -200 + rnd() * 2320,
        y: 560 + Math.pow(rnd(), 0.7) * 520,
        color: rnd() < 0.2 ? '#ffe7c2' : '#e8ecff',
        size: 1.6 + rnd() * 2.6,
      })),
      px,
      time,
      { twinkle: 0.55, halo: 0.25, intensity: 0.85 },
    )
    skyL.add(stars)
    nightOnly.push(stars)

    // moon / sun
    const moon = new THREE.Group()
    moon.add(glowQuad(bin, 470, 905, 380, G('#cfc8ff', 0.22, 0.4, 4)))
    moon.add(circle(bin, 470, 905, 40, fillMat(bin, '#fff6e6', '#e9e1ff', 945, 865)))
    moon.add(circle(bin, 482, 916, 9, fillMat(bin, '#e5dcf5', '#e5dcf5', 1080, 0, 0.7)))
    moon.add(circle(bin, 458, 893, 6, fillMat(bin, '#e5dcf5', '#e5dcf5', 1080, 0, 0.6)))
    skyL.add(moon)
    nightOnly.push(moon)
    const sun = new THREE.Group()
    sun.add(glowQuad(bin, 360, 930, 520, glowMat(bin, '#fff3c4', 0.55, 3)))
    sun.add(circle(bin, 360, 930, 46, fillMat(bin, '#fffaf0')))
    skyL.add(sun)
    dayOnly.push(sun)

    /* ---------------- Clouds ---------------- */
    const cloudBody = F('cloudBody')
    const cloudRim = F('cloudRim')
    const clouds = [
      { x: 260, y: 770, w: 380, s: 9, seed: 3 },
      { x: 1180, y: 900, w: 400, s: 6, seed: 7 },
      { x: 1720, y: 800, w: 300, s: 11, seed: 11 },
      { x: 820, y: 700, w: 260, s: 8, seed: 19 },
    ].map((c) => {
      const g = cloud(bin, 0, 0, c.w, cloudBody, cloudRim, c.seed)
      g.position.set(c.x, c.y, 0)
      cloudL.add(g)
      return { g, ...c }
    })

    /* ---------------- Malibu headland ---------------- */
    hillsL.add(
      ridge(
        bin,
        -260,
        1100,
        HORIZON - 4,
        (x) => {
          const f = Math.max(0, 1 - (x + 260) / 1360)
          return HORIZON + Math.pow(f, 1.5) * 175 + Math.sin(x * 0.012) * 10 * f + Math.sin(x * 0.031) * 5 * f
        },
        F('farHill', 'farHillLow', 610, HORIZON),
      ),
    )
    hillsL.add(
      ridge(
        bin,
        -260,
        600,
        HORIZON - 4,
        (x) => {
          const f = Math.max(0, 1 - (x + 260) / 860)
          return HORIZON + Math.pow(f, 1.3) * 120 + Math.sin(x * 0.02 + 1) * 8 * f
        },
        F('nearHill', 'nearHillLow', 560, HORIZON),
      ),
    )
    // distant coast lights along the headland
    const coastLights = lightPoints(
      bin,
      Array.from({ length: 34 }, (_, i) => ({
        x: -200 + i * 22 + rnd() * 10,
        y: HORIZON + 4 + rnd() * 26 * Math.max(0, 1 - i / 34),
        color: rnd() < 0.7 ? '#ffd49a' : '#fff4e0',
        size: 2 + rnd() * 1.5,
      })),
      px,
      time,
      { twinkle: 0.5, halo: 0.4 },
    )
    hillsL.add(coastLights)
    nightOnly.push(coastLights)

    /* ---------------- Ocean ---------------- */
    const refl = Array.from({ length: MAX_REFL }, () => new THREE.Vector4(0, 1, 0, 0))
    const reflCol = Array.from({ length: MAX_REFL }, () => new THREE.Vector3())
    const seaU = {
      uTop: { value: srgb(P.seaTop[0]) },
      uBottom: { value: srgb(P.seaBottom[0]) },
      uHi: { value: srgb(P.seaHi[0]) },
      uHorizon: { value: HORIZON },
      uTime: time,
      uRefl: { value: refl },
      uReflCol: { value: reflCol },
      uFlash: flash,
      uFlashColor: flashColor,
    }
    const seaMat = bin.add(
      new THREE.ShaderMaterial({ uniforms: seaU, vertexShader: WORLD_VERT, fragmentShader: SEA_FRAG, transparent: true, depthTest: false, depthWrite: false }),
    )
    const sea = new THREE.Mesh(bin.add(new THREE.PlaneGeometry(2400, HORIZON + 20)), seaMat)
    sea.position.set(960, HORIZON / 2 - 10, 0)
    seaL.add(sea)
    // static reflection sources (x, halfWidth, yTop, intensity) — night / day intensity
    const staticRefl: Array<{ x: number; w: number; y: number; n: number; d: number; c: Hex }> = [
      { x: WHEEL.x, w: 150, y: 322, n: 0.55, d: 0.18, c: '#ffcf8a' },
      { x: 420, w: 80, y: 322, n: 0.45, d: 0.0, c: '#ff9f5a' },
      { x: 830, w: 110, y: 322, n: 0.4, d: 0.0, c: '#ffc26b' },
      { x: 470, w: 34, y: HORIZON, n: 0.32, d: 0.0, c: '#d9d6ff' },
      { x: 360, w: 70, y: HORIZON, n: 0.0, d: 0.5, c: '#fff6da' },
    ]

    /* ---------------- Beach ---------------- */
    const surfA = new THREE.Group()
    const surfB = new THREE.Group()
    const beachEdge = (off: number): Pt[] =>
      quadBezier([-260, 250 + off], [420 + off * 0.6, 170 + off * 0.4], [1080 + off, -40], 30)
    surfB.add(ribbon(bin, beachEdge(14), 10, fillMat(bin, P.foam[0], P.foam[0], 1080, 0, 0.35)))
    surfA.add(ribbon(bin, beachEdge(4), 7, fillMat(bin, P.foam[0], P.foam[0], 1080, 0, 0.75)))
    const foamMats = [surfA, surfB].map((g) => (g.children[0] as THREE.Mesh).material as FillMat)
    const wet = poly(bin, [[-260, -60], ...beachEdge(-4), [1080, -60]], F('wetSand'))
    const sand = poly(bin, [[-260, -60], ...beachEdge(-26), [1050, -60]], F('sand', 'sandLow', 240, 0))
    seaL.add(wet, surfB, surfA)
    fgL.add(sand)
    // footprints / texture dots on sand
    const sandDots = new THREE.Group()
    const dotMat = fillMat(bin, '#000000', '#000000', 1080, 0, 0.12)
    for (let i = 0; i < 60; i++) {
      const x = -120 + rnd() * 900
      const y = 10 + rnd() * 190
      if (y > 200 - x * 0.22) continue
      sandDots.add(circle(bin, x, y, 2 + rnd() * 3, dotMat, 10))
    }
    fgL.add(sandDots)

    /* ---------------- Pier ---------------- */
    const pierMat = F('pier')
    const pilingMat = F('piling', 'piling')
    const railMat = F('rail')
    const pierHi = F('pierHi')
    for (let x = -40; x <= 1780; x += 54) {
      pierL.add(rect(bin, x, 215, 8, DECK_Y - 215, pilingMat))
    }
    for (let x = -40; x <= 1730; x += 108) {
      pierL.add(segment(bin, [x + 4, 232], [x + 58, DECK_Y - 14], 2.5, pilingMat))
      pierL.add(segment(bin, [x + 58, 232], [x + 4, DECK_Y - 14], 2.5, pilingMat))
    }
    pierL.add(rect(bin, -60, DECK_Y - 18, 1860, 18, pierMat))
    pierL.add(rect(bin, -60, DECK_Y - 2, 1860, 3, pierHi))
    pierL.add(rect(bin, -60, DECK_Y + 22, 1860, 3, railMat))
    for (let x = -50; x <= 1790; x += 26) pierL.add(rect(bin, x, DECK_Y, 2.5, 24, railMat))

    // carousel (Looff Hippodrome)
    const bld = F('building')
    const roof = F('roof', 'roof')
    const roofHi = F('roofHi')
    const lit = F('windowLit')
    pierL.add(rect(bin, 700, DECK_Y, 260, 86, bld))
    pierL.add(poly(bin, [[688, DECK_Y + 86], [972, DECK_Y + 86], [920, DECK_Y + 132], [740, DECK_Y + 132]], roof))
    pierL.add(rect(bin, 688, DECK_Y + 84, 284, 5, roofHi))
    pierL.add(rect(bin, 800, DECK_Y + 132, 60, 30, bld))
    pierL.add(poly(bin, [[792, DECK_Y + 162], [868, DECK_Y + 162], [830, DECK_Y + 190]], roof))
    for (let i = 0; i < 6; i++) {
      pierL.add(roundRect(bin, 716 + i * 40, DECK_Y + 18, 26, 48, 12, lit))
    }
    pierL.add(rect(bin, 812, DECK_Y + 140, 36, 14, lit))
    const carouselGlow = glowQuad(bin, 830, DECK_Y + 50, 380, G('#ffb760', 0.28, 1.1))
    pierL.add(carouselGlow)
    nightOnly.push(carouselGlow)

    // booths
    const boothA = F('boothA')
    const boothB = F('boothB')
    const boothBody = F('boothBody')
    for (let b = 0; b < 3; b++) {
      const bx = 1000 + b * 72
      pierL.add(rect(bin, bx, DECK_Y, 60, 40, boothBody))
      for (let s = 0; s < 6; s++) pierL.add(rect(bin, bx - 4 + s * 11.3, DECK_Y + 40, 11.3, 16, s % 2 ? boothB : boothA))
      pierL.add(poly(bin, [[bx - 4, DECK_Y + 56], [bx + 64, DECK_Y + 56], [bx + 30, DECK_Y + 74]], s0(b) ? boothA : boothB))
      pierL.add(rect(bin, bx + 10, DECK_Y + 8, 40, 20, lit))
    }
    function s0(n: number) {
      return n % 2 === 0
    }

    // lamp posts + string lights
    const lampTops: Pt[] = []
    for (let x = 150; x <= 1760; x += 150) {
      if (x > 1230 && x < 1660) continue
      pierL.add(rect(bin, x - 1.5, DECK_Y, 3, 70, railMat))
      pierL.add(rect(bin, x - 8, DECK_Y + 68, 16, 3, railMat))
      lampTops.push([x, DECK_Y + 72])
    }
    const lampGlobes = lightPoints(
      bin,
      lampTops.flatMap(([x, y]) => [
        { x: x - 7, y: y + 4, color: '#ffe2a8', size: 9, phase: x },
        { x: x + 7, y: y + 4, color: '#ffe2a8', size: 9, phase: x + 1 },
      ]),
      px,
      time,
      { twinkle: 0.05, halo: 0.8 },
    )
    pierL.add(lampGlobes)
    nightOnly.push(lampGlobes)
    const bulbs: Array<{ x: number; y: number; color: Hex; size: number; phase: number }> = []
    const bulbCols = ['#ffd28a', '#ff9fb2', '#9fe0ff', '#fff2d8', '#ffc36b']
    for (let i = 0; i < lampTops.length - 1; i++) {
      const [ax, ay] = lampTops[i]
      const [bx, by] = lampTops[i + 1]
      if (bx - ax > 200) continue
      const wire = quadBezier([ax, ay], [(ax + bx) / 2, ay - 26], [bx, by], 12)
      pierL.add(ribbon(bin, wire, 1.2, railMat))
      for (let k = 1; k < 12; k++) bulbs.push({ x: wire[k][0], y: wire[k][1] - 3, color: bulbCols[(i + k) % bulbCols.length], size: 5.5, phase: i * 3 + k })
    }
    const bulbPts = lightPoints(bin, bulbs, px, time, { twinkle: 0.35, halo: 0.6 })
    pierL.add(bulbPts)
    nightOnly.push(bulbPts)

    /* ---------------- Ferris wheel ---------------- */
    const steel = F('wheelSteel')
    const legMat = F('wheelLeg')
    const wheelAura = glowQuad(bin, WHEEL.x, WHEEL.y, 700, G('#ffcf8a', 0.16, 0.6, 3.6))
    pierL.add(wheelAura)
    nightOnly.push(wheelAura)
    const wheel = new THREE.Group()
    wheel.position.set(WHEEL.x, WHEEL.y, 0)
    pierL.add(wheel)
    const SPOKES = 24
    wheel.add(ring(bin, 0, 0, WHEEL.r - 3.5, WHEEL.r + 3.5, steel))
    wheel.add(ring(bin, 0, 0, WHEEL.r - 22, WHEEL.r - 19, steel))
    wheel.add(ring(bin, 0, 0, 58, 61, steel))
    for (let s = 0; s < SPOKES; s++) {
      const a = (s / SPOKES) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      wheel.add(segment(bin, [ca * 20, sa * 20], [ca * WHEEL.r, sa * WHEEL.r], 2.4, steel))
      const a2 = ((s + 0.5) / SPOKES) * Math.PI * 2
      wheel.add(segment(bin, [ca * (WHEEL.r - 20), sa * (WHEEL.r - 20)], [Math.cos(a2) * WHEEL.r, Math.sin(a2) * WHEEL.r], 1.4, steel))
    }
    // LED show
    {
      const pos: number[] = []
      const spoke: number[] = []
      const rad: number[] = []
      const seed: number[] = []
      for (let s = 0; s < SPOKES; s++) {
        const a = (s / SPOKES) * Math.PI * 2
        for (let k = 1; k <= 9; k++) {
          const f = 0.12 + (k / 9) * 0.88
          pos.push(Math.cos(a) * WHEEL.r * f, Math.sin(a) * WHEEL.r * f, 0)
          spoke.push(s / SPOKES)
          rad.push(f)
          seed.push(rnd() * 100)
        }
      }
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * Math.PI * 2
        pos.push(Math.cos(a) * (WHEEL.r + 1), Math.sin(a) * (WHEEL.r + 1), 0)
        spoke.push(i / 96)
        rad.push(1)
        seed.push(rnd() * 100)
      }
      const g = bin.add(new THREE.BufferGeometry())
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('aSpoke', new THREE.Float32BufferAttribute(spoke, 1))
      g.setAttribute('aRad', new THREE.Float32BufferAttribute(rad, 1))
      g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1))
      const m = bin.add(
        new THREE.ShaderMaterial({
          uniforms: { uTime: time, uPx: px, uIntensity: { value: 1.35 } },
          vertexShader: LED_VERT,
          fragmentShader: LED_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      const leds = new THREE.Points(g, m)
      leds.frustumCulled = false
      wheel.add(leds)
      nightOnly.push(leds)
    }
    // gondolas (hang upright + swing)
    const gondCols: Array<[Hex, Hex]> = [
      ['#c4475f', '#e85d75'],
      ['#d39a2c', '#f2b134'],
      ['#3f9aa5', '#4fb3bf'],
      ['#6a5fd6', '#7a6ff0'],
      ['#d5772e', '#f28c38'],
    ]
    const gondolas: THREE.Group[] = []
    const GONDS = 20
    for (let i = 0; i < GONDS; i++) {
      const a = (i / GONDS) * Math.PI * 2
      const pivot = new THREE.Group()
      pivot.position.set(Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, 0)
      const body = new THREE.Group()
      const [n, d] = gondCols[i % gondCols.length]
      const cm = fillMat(bin, n, n)
      themed.push({ mat: cm, top: 'roof', bottom: 'roof' }) // placeholder replaced below
      themed.pop()
      const gm = { mat: cm, night: n, day: d }
      body.add(segment(bin, [0, 0], [0, -12], 2, steel))
      body.add(roundRect(bin, -15, -36, 30, 24, 7, cm))
      body.add(roundRect(bin, -17, -15, 34, 5, 2.5, cm))
      body.add(rect(bin, -10, -30, 20, 9, lit))
      body.userData.gm = gm
      pivot.add(body)
      wheel.add(pivot)
      gondolas.push(body)
    }
    wheel.add(circle(bin, 0, 0, 22, legMat))
    wheel.add(circle(bin, 0, 0, 9, lit))
    // A-frame legs (static, in front)
    pierL.add(segment(bin, [WHEEL.x - 6, WHEEL.y], [WHEEL.x - 118, DECK_Y], 11, legMat))
    pierL.add(segment(bin, [WHEEL.x + 6, WHEEL.y], [WHEEL.x + 118, DECK_Y], 11, legMat))
    pierL.add(segment(bin, [WHEEL.x - 72, DECK_Y + 110], [WHEEL.x + 72, DECK_Y + 110], 5, legMat))
    pierL.add(circle(bin, WHEEL.x, WHEEL.y, 13, legMat))

    /* ---------------- Coaster ---------------- */
    const coasterMat = F('coaster')
    const supMat = F('coasterSup')
    const track = new THREE.CatmullRomCurve3(
      [
        [1560, DECK_Y + 24],
        [1610, DECK_Y + 70],
        [1650, DECK_Y + 175],
        [1700, DECK_Y + 120],
        [1745, DECK_Y + 64],
        [1800, DECK_Y + 150],
        [1850, DECK_Y + 210],
        [1905, DECK_Y + 120],
        [1960, DECK_Y + 60],
        [2040, DECK_Y + 40],
      ].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    )
    const trackPts: Pt[] = track.getSpacedPoints(160).map((v) => [v.x, v.y])
    trackPts.forEach(([x, y], i) => {
      if (i % 9 === 0 && y > DECK_Y + 30) pierL.add(rect(bin, x - 1.5, DECK_Y, 3, y - DECK_Y, supMat))
    })
    pierL.add(ribbon(bin, trackPts, 6, coasterMat))
    pierL.add(ribbon(bin, trackPts.map(([x, y]) => [x, y - 7] as Pt), 2, coasterMat))
    const train = new THREE.Group()
    const cars: THREE.Group[] = []
    const carMat = fillMat(bin, '#d8435a', '#d8435a')
    for (let c = 0; c < 3; c++) {
      const car = new THREE.Group()
      car.add(roundRect(bin, -13, 2, 26, 13, 4, carMat))
      car.add(circle(bin, -7, 2, 3.5, supMat, 12))
      car.add(circle(bin, 7, 2, 3.5, supMat, 12))
      train.add(car)
      cars.push(car)
    }
    pierL.add(train)
    let trainU = 0

    /* ---------------- Pier sign ---------------- */
    const pillarMat = fillMat(bin, '#d8a24e', '#b47e35', DECK_Y + 170, DECK_Y)
    pierL.add(rect(bin, 270, DECK_Y, 18, 160, pillarMat))
    pierL.add(rect(bin, 552, DECK_Y, 18, 160, pillarMat))
    pierL.add(rect(bin, 266, DECK_Y + 150, 26, 14, pillarMat))
    pierL.add(rect(bin, 548, DECK_Y + 150, 26, 14, pillarMat))
    const signNight = drawSign(true)
    const signDay = drawSign(false)
    const sign = canvasPlane(bin, 340, 150, signNight, 3)
    sign.mesh.position.set(420, DECK_Y + 218, 0)
    pierL.add(sign.mesh)
    const signGlow = glowQuad(bin, 420, DECK_Y + 210, 420, G('#ff9a4d', 0.22, 1.6))
    pierL.add(signGlow)
    nightOnly.push(signGlow)

    /* ---------------- Palms (foreground) ---------------- */
    const trunkMat = F('palmTrunk', 'palmTrunk')
    const frondMat = F('palmFrond')
    const palms = [
      palm(bin, 130, -20, 820, 60, trunkMat, frondMat, 5, 1.15),
      palm(bin, 250, -30, 660, -40, trunkMat, frondMat, 9, 1.0),
      palm(bin, 20, -20, 600, 90, trunkMat, frondMat, 13, 0.95),
    ]
    palms.forEach((p) => fgL.add(p.group))

    /* ---------------- Seagulls (day) ---------------- */
    const gullMat = fillMat(bin, '#3b4a5c', '#3b4a5c')
    const gulls = Array.from({ length: 4 }, (_, i) => {
      const g = new THREE.Group()
      const l = new THREE.Group()
      const r = new THREE.Group()
      l.add(ribbon(bin, quadBezier([0, 0], [-10, 8], [-22, 2], 8), [3, 3, 2.6, 2.2, 2, 1.6, 1.2, 0.8, 0.5], gullMat))
      r.add(ribbon(bin, quadBezier([0, 0], [10, 8], [22, 2], 8), [3, 3, 2.6, 2.2, 2, 1.6, 1.2, 0.8, 0.5], gullMat))
      g.add(l, r)
      g.userData = { l, r, x: 300 + i * 340, y: 780 + (i % 2) * 90, sp: 26 + i * 6, ph: i * 1.7 }
      fxL.add(g)
      dayOnly.push(g)
      return g
    })

    /* ---------------- Fireworks ---------------- */
    const fw = createFireworks(bin, px, {
      zones: [
        [80, 690, 560, 1000],
        [760, 900, 1160, 1040],
        [1230, 880, 1620, 1010],
      ],
      launchY: HORIZON + 10,
      slots: 5,
      cadence: 1.05,
    })
    fxL.add(fw.points)

    /* ---------------- Vignette ---------------- */
    const vig = new THREE.Mesh(
      bin.add(new THREE.PlaneGeometry(2400, 1400)),
      bin.add(
        new THREE.ShaderMaterial({
          uniforms: { uStrength: { value: 0.55 } },
          vertexShader: WORLD_VERT,
          fragmentShader: VIGNETTE_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      ),
    )
    vig.position.set(960, 540, 0)
    overL.add(vig)
    const vigMat = vig.material as THREE.ShaderMaterial

    /* ---------------- Theme switching ---------------- */
    let isDay = false
    const applyPhase = (p: SkyPhase) => {
      isDay = p === 'day' || p === 'dawn'
      const k = isDay ? 1 : 0
      for (const t of themed) setFill(t.mat, P[t.top][k], P[t.bottom][k])
      for (const g of gondolas) {
        const gm = g.userData.gm as { mat: FillMat; night: Hex; day: Hex }
        setFill(gm.mat, isDay ? gm.day : gm.night)
      }
      skyU.uTop.value.copy(srgb(P.skyTop[k]))
      skyU.uMid.value.copy(srgb(P.skyMid[k]))
      skyU.uLow.value.copy(srgb(P.skyLow[k]))
      skyU.uGlow.value.copy(srgb(P.skyGlow[k]))
      seaU.uTop.value.copy(srgb(P.seaTop[k]))
      seaU.uBottom.value.copy(srgb(P.seaBottom[k]))
      seaU.uHi.value.copy(srgb(P.seaHi[k]))
      for (const m of foamMats) setFill(m, P.foam[k])
      for (const o of nightOnly) o.visible = !isDay
      for (const o of dayOnly) o.visible = isDay
      sign.redraw(isDay ? signDay : signNight)
      vigMat.uniforms.uStrength.value = isDay ? 0.28 : 0.55
      staticRefl.forEach((r, i) => {
        refl[i].set(r.x, r.w, r.y, isDay ? r.d : r.n)
        reflCol[i].copy(srgb(r.c))
      })
      void isNewYearsDay
    }
    applyPhase(phaseRef.current)

    /* ---------------- Animate ---------------- */
    let completed = false
    const trainLen = track.getLength()
    stage.start((t, dt) => {
      // camera drift + parallax
      const e = easeInOut(t / DURATION)
      const panX = -30 + 60 * e
      const panY = -8 + 14 * e
      const zoom = 1.05 + 0.03 * e
      stage.setView(panX, panY, zoom)
      for (const g of scene.children) {
        const f = (g.userData.parallax as number | undefined) ?? 0
        g.position.x = panX * f
        g.position.y = panY * f * 0.6
      }
      if (!completed && t >= DURATION) {
        completed = true
        completeRef.current?.()
      }

      // wheel
      wheel.rotation.z = -t * 0.075
      for (let i = 0; i < gondolas.length; i++) {
        gondolas[i].rotation.z = -wheel.rotation.z + Math.sin(t * 1.6 + i * 0.9) * 0.06
      }

      // coaster: speed depends on height (slow at crests, fast in dips)
      const pt = track.getPointAt(trainU)
      const h = (pt.y - DECK_Y) / 210
      trainU = (((trainU + (dt * (210 - h * 140)) / trainLen) % 1) + 1) % 1
      cars.forEach((car, ci) => {
        const u = (((trainU - ci * (30 / trainLen)) % 1) + 1) % 1
        const p = track.getPointAt(u)
        const tg = track.getTangentAt(u)
        car.position.set(p.x, p.y, 0)
        car.rotation.z = Math.atan2(tg.y, tg.x)
        car.visible = p.x < 1990
      })

      // clouds drift
      for (const c of clouds) {
        c.g.position.x = ((c.x + t * c.s + 300) % 2500) - 300
      }
      // surf in/out
      const s1 = Math.sin(t * 0.8)
      surfA.position.set(s1 * 10, s1 * 7, 0)
      surfB.position.set(Math.sin(t * 0.8 - 0.9) * 16, Math.sin(t * 0.8 - 0.9) * 11, 0)
      foamMats[0].uniforms.uOpacity.value = 0.6 + 0.25 * (s1 * 0.5 + 0.5)

      palms.forEach((p) => p.update(t))
      for (const gm of glowMats) {
        gm.mat.uniforms.uOpacity.value = gm.pulse > 0 ? gm.base * (0.8 + 0.2 * Math.sin(t * gm.pulse + gm.phase)) : gm.base
      }
      for (const g of gulls) {
        const u = g.userData as { l: THREE.Group; r: THREE.Group; x: number; y: number; sp: number; ph: number }
        g.position.set(((u.x + t * u.sp) % 2300) - 200, u.y + Math.sin(t * 0.7 + u.ph) * 14, 0)
        const flap = Math.sin(t * 6 + u.ph) * 0.45
        u.l.rotation.z = -flap
        u.r.rotation.z = flap
      }

      // fireworks + reflections
      const f = fw.update(t, !isDay)
      flash.value = f.flash
      flashColor.value.set(f.color.r, f.color.g, f.color.b)
      for (let i = staticRefl.length; i < MAX_REFL; i++) refl[i].w = 0
      f.bursts.slice(0, MAX_REFL - staticRefl.length).forEach((b, i) => {
        const slot = staticRefl.length + i
        refl[slot].set(b.x, 60, HORIZON, b.k * 0.7)
        reflCol[slot].set(b.color.r, b.color.g, b.color.b)
      })
    })

    apiRef.current = {
      setPaused: (p) => stage.setPaused(p),
      setPhase: (p) => applyPhase(p),
    }
    if (pausedRef.current) stage.setPaused(true)

    return () => {
      apiRef.current = null
      stage.dispose()
      void bin
      void Bin
    }
  }, [isNewYearsDay])

  return <div ref={hostRef} className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none" />
}
