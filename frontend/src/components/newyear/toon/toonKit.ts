import * as THREE from 'three'

/**
 * Toon Kit — helpers for building animated flat-illustration scenes in Three.js.
 *
 * Design space is a 1920x1080 canvas with y pointing UP (0 = bottom edge).
 * Every material here is a custom ShaderMaterial that outputs raw sRGB colours,
 * so hex values look exactly like they do in a design tool.
 */

export const DESIGN_W = 1920
export const DESIGN_H = 1080

export type Hex = string

export function srgb(hex: Hex): THREE.Vector3 {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

export function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ------------------------------------------------------------------------ */
/* Disposal tracking                                                         */
/* ------------------------------------------------------------------------ */

export class Bin {
  private items: Array<{ dispose: () => void }> = []
  add<T extends { dispose: () => void }>(o: T): T {
    this.items.push(o)
    return o
  }
  dispose() {
    for (const i of this.items) i.dispose()
    this.items = []
  }
}

/* ------------------------------------------------------------------------ */
/* Materials                                                                 */
/* ------------------------------------------------------------------------ */

const FILL_VERT = /* glsl */ `
  varying vec2 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xy;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const FILL_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform float uYTop;
  uniform float uYBottom;
  uniform float uOpacity;
  varying vec2 vWorld;
  void main() {
    float t = clamp((vWorld.y - uYBottom) / max(0.001, uYTop - uYBottom), 0.0, 1.0);
    gl_FragColor = vec4(mix(uBottom, uTop, t), uOpacity);
  }
`

export interface FillMat extends THREE.ShaderMaterial {
  uniforms: {
    uTop: { value: THREE.Vector3 }
    uBottom: { value: THREE.Vector3 }
    uYTop: { value: number }
    uYBottom: { value: number }
    uOpacity: { value: number }
  }
}

/** Flat colour, or a vertical WORLD-space gradient from `bottom` (at yBottom) to `top` (at yTop). */
export function fillMat(bin: Bin, top: Hex, bottom: Hex = top, yTop = 1080, yBottom = 0, opacity = 1): FillMat {
  return bin.add(
    new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: srgb(top) },
        uBottom: { value: srgb(bottom) },
        uYTop: { value: yTop },
        uYBottom: { value: yBottom },
        uOpacity: { value: opacity },
      },
      vertexShader: FILL_VERT,
      fragmentShader: FILL_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  ) as FillMat
}

export function setFill(m: FillMat, top: Hex, bottom: Hex = top) {
  m.uniforms.uTop.value.copy(srgb(top))
  m.uniforms.uBottom.value.copy(srgb(bottom))
}

const GLOW_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const GLOW_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uFalloff;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float g = exp(-d * d * uFalloff) * (1.0 - smoothstep(0.85, 1.0, d));
    gl_FragColor = vec4(uColor, g * uOpacity);
  }
`

export interface GlowMat extends THREE.ShaderMaterial {
  uniforms: { uColor: { value: THREE.Vector3 }; uOpacity: { value: number }; uFalloff: { value: number } }
}

export function glowMat(bin: Bin, color: Hex, opacity: number, falloff = 3.2): GlowMat {
  return bin.add(
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: srgb(color) }, uOpacity: { value: opacity }, uFalloff: { value: falloff } },
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  ) as GlowMat
}

/* ------------------------------------------------------------------------ */
/* Geometry helpers                                                          */
/* ------------------------------------------------------------------------ */

export type Pt = [number, number]

/** Filled polygon from a list of points. */
export function poly(bin: Bin, pts: Pt[], mat: THREE.Material, z = 0): THREE.Mesh {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
  const geo = bin.add(new THREE.ShapeGeometry(shape, 1))
  const m = new THREE.Mesh(geo, mat)
  m.position.z = z
  return m
}

export function rect(bin: Bin, x: number, y: number, w: number, h: number, mat: THREE.Material): THREE.Mesh {
  return poly(bin, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], mat)
}

export function roundRect(bin: Bin, x: number, y: number, w: number, h: number, r: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape()
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  const geo = bin.add(new THREE.ShapeGeometry(s, 4))
  return new THREE.Mesh(geo, mat)
}

export function circle(bin: Bin, cx: number, cy: number, r: number, mat: THREE.Material, segs = 48): THREE.Mesh {
  const geo = bin.add(new THREE.CircleGeometry(r, segs))
  const m = new THREE.Mesh(geo, mat)
  m.position.set(cx, cy, 0)
  return m
}

export function ring(bin: Bin, cx: number, cy: number, rIn: number, rOut: number, mat: THREE.Material, segs = 128): THREE.Mesh {
  const geo = bin.add(new THREE.RingGeometry(rIn, rOut, segs))
  const m = new THREE.Mesh(geo, mat)
  m.position.set(cx, cy, 0)
  return m
}

/** Thick line segment as a quad. */
export function segment(bin: Bin, a: Pt, b: Pt, width: number, mat: THREE.Material): THREE.Mesh {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * width * 0.5
  const ny = (dx / len) * width * 0.5
  return poly(bin, [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], mat)
}

/** Ribbon along a polyline with per-point width (tapers, palm trunks, coaster track...). */
export function ribbon(bin: Bin, pts: Pt[], widths: number | number[], mat: THREE.Material): THREE.Mesh {
  const n = pts.length
  const pos = new Float32Array(n * 2 * 3)
  const idx: number[] = []
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(n - 1, i + 1)]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy) || 1
    const w = (Array.isArray(widths) ? widths[i] : widths) * 0.5
    const nx = (-dy / len) * w
    const ny = (dx / len) * w
    pos.set([p[0] + nx, p[1] + ny, 0, p[0] - nx, p[1] - ny, 0], i * 6)
    if (i < n - 1) {
      const k = i * 2
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const geo = bin.add(new THREE.BufferGeometry())
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(idx)
  return new THREE.Mesh(geo, mat)
}

export function quadBezier(a: Pt, c: Pt, b: Pt, steps: number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]])
  }
  return out
}

/** Smooth ridge-line silhouette (mountains, hills) closed down to `baseY`. */
export function ridge(
  bin: Bin,
  x0: number,
  x1: number,
  baseY: number,
  heightAt: (x: number) => number,
  mat: THREE.Material,
  steps = 120,
): THREE.Mesh {
  const pts: Pt[] = [[x0, baseY]]
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps
    pts.push([x, heightAt(x)])
  }
  pts.push([x1, baseY])
  return poly(bin, pts, mat)
}

export function glowQuad(bin: Bin, x: number, y: number, size: number, mat: THREE.Material): THREE.Mesh {
  const geo = bin.add(new THREE.PlaneGeometry(size, size))
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, 0)
  return m
}

/* ------------------------------------------------------------------------ */
/* Twinkling point lights (stars, string lights, LEDs)                       */
/* ------------------------------------------------------------------------ */

const PTS_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPx;
  uniform float uTwinkle;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (1.3 + fract(aPhase * 7.3) * 3.0) + aPhase * 6.283));
    vColor = aColor;
    vAlpha = tw * uIntensity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPx * (0.8 + 0.2 * tw);
  }
`

const PTS_FRAG = /* glsl */ `
  uniform float uHalo;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 10.0);
    float halo = exp(-d * d * 2.6) * uHalo;
    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.93), core * 0.6);
    gl_FragColor = vec4(col, (core + halo) * vAlpha);
  }
`

export interface LightPoint {
  x: number
  y: number
  color: Hex
  size: number
  phase?: number
}

export function lightPoints(
  bin: Bin,
  pts: LightPoint[],
  px: { value: number },
  time: { value: number },
  opts: { twinkle?: number; halo?: number; intensity?: number } = {},
): THREE.Points {
  const n = pts.length
  const pos = new Float32Array(n * 3)
  const col = new Float32Array(n * 3)
  const size = new Float32Array(n)
  const phase = new Float32Array(n)
  pts.forEach((p, i) => {
    pos.set([p.x, p.y, 0], i * 3)
    const c = srgb(p.color)
    col.set([c.x, c.y, c.z], i * 3)
    size[i] = p.size
    phase[i] = p.phase ?? Math.random()
  })
  const geo = bin.add(new THREE.BufferGeometry())
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
  const mat = bin.add(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: time,
        uPx: px,
        uTwinkle: { value: opts.twinkle ?? 0.3 },
        uHalo: { value: opts.halo ?? 0.35 },
        uIntensity: { value: opts.intensity ?? 1 },
      },
      vertexShader: PTS_VERT,
      fragmentShader: PTS_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  const p = new THREE.Points(geo, mat)
  p.frustumCulled = false
  return p
}

/* ------------------------------------------------------------------------ */
/* Palm tree (swaying)                                                       */
/* ------------------------------------------------------------------------ */

export interface Palm {
  group: THREE.Group
  crown: THREE.Group
  fronds: THREE.Group[]
  update: (t: number) => void
}

export function palm(
  bin: Bin,
  baseX: number,
  baseY: number,
  height: number,
  lean: number,
  trunkMat: THREE.Material,
  frondMat: THREE.Material,
  seed = 1,
  scale = 1,
): Palm {
  const rnd = mulberry32(seed)
  const group = new THREE.Group()
  const top: Pt = [baseX + lean, baseY + height]
  const ctrl: Pt = [baseX + lean * 0.15, baseY + height * 0.55]
  const trunkPts = quadBezier([baseX, baseY], ctrl, top, 24)
  const widths = trunkPts.map((_, i) => (22 - (i / 24) * 10) * scale)
  group.add(ribbon(bin, trunkPts, widths, trunkMat))

  const crown = new THREE.Group()
  crown.position.set(top[0], top[1], 0)
  group.add(crown)
  const fronds: THREE.Group[] = []
  const count = 13
  for (let i = 0; i < count; i++) {
    // spread fronds around the crown, biased sideways (palms read best in profile)
    const ang = (i / count) * Math.PI * 2 + rnd() * 0.25
    const len = (175 + rnd() * 70) * scale
    const dir = Math.cos(ang)
    const up = Math.sin(ang)
    const lift = up > 0 ? up * 0.55 : up * 0.25
    const end: Pt = [dir * len * 0.92, lift * len - len * (0.42 + 0.3 * Math.abs(dir))]
    const mid: Pt = [dir * len * 0.5, lift * len * 0.6 + 26 * scale]
    const spine = quadBezier([0, 0], mid, end, 30)
    const tris: number[] = []
    // spine (thin tapered stalk)
    for (let k = 0; k < spine.length - 1; k++) {
      const a = spine[k]
      const b = spine[k + 1]
      const w = 3.2 * scale * (1 - k / spine.length) + 0.6
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l = Math.hypot(dx, dy) || 1
      const nx = (-dy / l) * w * 0.5
      const ny = (dx / l) * w * 0.5
      tris.push(a[0] + nx, a[1] + ny, b[0] + nx, b[1] + ny, a[0] - nx, a[1] - ny)
      tris.push(b[0] + nx, b[1] + ny, b[0] - nx, b[1] - ny, a[0] - nx, a[1] - ny)
    }
    // drooping leaflets on both sides
    for (let k = 2; k < spine.length - 1; k++) {
      const p = spine[k]
      const q = spine[k + 1]
      const tx = q[0] - p[0]
      const ty = q[1] - p[1]
      const tl = Math.hypot(tx, ty) || 1
      const ux = tx / tl
      const uy = ty / tl
      const f = k / (spine.length - 1)
      const leafLen = (len * 0.34) * Math.sin(Math.PI * Math.min(1, f * 1.08)) * (0.85 + rnd() * 0.3) + 8 * scale
      const baseW = 10 * scale * (1 - f * 0.55)
      for (const side of [1, -1]) {
        // normal to the spine, then bent towards gravity + slightly forward
        let dx = -uy * side * 0.62 + ux * 0.42
        let dy = ux * side * 0.62 + uy * 0.42 - 0.75
        const dl = Math.hypot(dx, dy) || 1
        dx /= dl
        dy /= dl
        const tipX = p[0] + dx * leafLen
        const tipY = p[1] + dy * leafLen
        tris.push(p[0] - ux * baseW, p[1] - uy * baseW, p[0] + ux * baseW, p[1] + uy * baseW, tipX, tipY)
      }
    }
    const geo = bin.add(new THREE.BufferGeometry())
    const pos = new Float32Array((tris.length / 2) * 3)
    for (let v = 0; v < tris.length / 2; v++) pos.set([tris[v * 2], tris[v * 2 + 1], 0], v * 3)
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const fg = new THREE.Group()
    fg.add(new THREE.Mesh(geo, frondMat))
    crown.add(fg)
    fronds.push(fg)
  }
  // coconuts
  for (let c = 0; c < 3; c++) crown.add(circle(bin, (c - 1) * 9 * scale, -10 * scale - (c % 2) * 6 * scale, 8 * scale, trunkMat, 16))
  const phase = rnd() * 10
  const update = (t: number) => {
    const sway = Math.sin(t * 0.9 + phase) * 0.035 + Math.sin(t * 2.3 + phase) * 0.01
    crown.rotation.z = sway
    fronds.forEach((f, i) => {
      f.rotation.z = Math.sin(t * 1.4 + phase + i * 0.7) * 0.045
    })
  }
  return { group, crown, fronds, update }
}

/* ------------------------------------------------------------------------ */
/* Cloud (flat cluster of overlapping circles, two-tone)                     */
/* ------------------------------------------------------------------------ */

export function cloud(bin: Bin, cx: number, cy: number, w: number, bodyMat: THREE.Material, rimMat: THREE.Material, seed = 3): THREE.Group {
  const rnd = mulberry32(seed)
  const g = new THREE.Group()
  const blobs = 6
  const rim = new THREE.Group()
  const body = new THREE.Group()
  for (let i = 0; i < blobs; i++) {
    const f = i / (blobs - 1)
    const bx = cx - w / 2 + f * w
    const r = (0.16 + Math.sin(Math.PI * f) * 0.22 + rnd() * 0.06) * w * 0.5
    const by = cy + Math.sin(Math.PI * f) * r * 0.45
    rim.add(circle(bin, bx, by + r * 0.12, r, rimMat, 40))
    body.add(circle(bin, bx, by - r * 0.05, r * 0.98, bodyMat, 40))
  }
  // flat base
  body.add(rect(bin, cx - w / 2, cy - w * 0.06, w, w * 0.08, bodyMat))
  g.add(rim, body)
  return g
}

/* ------------------------------------------------------------------------ */
/* Canvas text sign → texture                                                */
/* ------------------------------------------------------------------------ */

const TEX_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uMap, vUv);
    gl_FragColor = vec4(c.rgb, c.a * uOpacity);
  }
`

export function canvasPlane(
  bin: Bin,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void,
  res = 2,
  additive = false,
): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; redraw: (d: typeof draw) => void } {
  const c = document.createElement('canvas')
  c.width = Math.round(w * res)
  c.height = Math.round(h * res)
  const ctx = c.getContext('2d')!
  draw(ctx, c.width, c.height)
  const tex = bin.add(new THREE.CanvasTexture(c))
  tex.colorSpace = THREE.NoColorSpace
  tex.premultiplyAlpha = false
  const mat = bin.add(
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex }, uOpacity: { value: 1 } },
      vertexShader: GLOW_VERT,
      fragmentShader: TEX_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  )
  const geo = bin.add(new THREE.PlaneGeometry(w, h))
  const mesh = new THREE.Mesh(geo, mat)
  const redraw = (d: typeof draw) => {
    ctx.clearRect(0, 0, c.width, c.height)
    d(ctx, c.width, c.height)
    tex.needsUpdate = true
  }
  return { mesh, mat, redraw }
}

/* ------------------------------------------------------------------------ */
/* Stage: renderer + cover-fit camera + loop                                 */
/* ------------------------------------------------------------------------ */

export interface ToonStage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.OrthographicCamera
  bin: Bin
  /** Multiply design-px point sizes by this (device px per design px). */
  px: { value: number }
  time: { value: number }
  /** Camera drift in design px (x, y) + zoom >= 1. */
  setView: (panX: number, panY: number, zoom: number) => void
  start: (update: (t: number, dt: number) => void) => void
  resume: () => void
  setPaused: (p: boolean) => void
  dispose: () => void
}

const IS_ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

export function createToonStage(host: HTMLElement): ToonStage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  const dpr = IS_ANDROID ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
  renderer.setPixelRatio(dpr)
  renderer.setClearColor(0x000000, 1)
  renderer.sortObjects = false
  const el = renderer.domElement
  el.style.position = 'absolute'
  el.style.inset = '0'
  el.style.width = '100%'
  el.style.height = '100%'
  el.style.display = 'block'
  host.appendChild(el)

  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(0, DESIGN_W, DESIGN_H, 0, -100, 100)
  const bin = new Bin()
  const px = { value: 1 }
  const time = { value: 0 }

  let vpW = 1
  let vpH = 1
  let view = { panX: 0, panY: 0, zoom: 1.05 }
  const applyView = () => {
    const A = DESIGN_W / DESIGN_H
    const av = vpW / vpH
    let visW: number
    let visH: number
    if (av >= A) {
      visW = DESIGN_W
      visH = DESIGN_W / av
    } else {
      visH = DESIGN_H
      visW = DESIGN_H * av
    }
    visW /= view.zoom
    visH /= view.zoom
    const cx = THREE.MathUtils.clamp(DESIGN_W / 2 + view.panX, visW / 2, DESIGN_W - visW / 2)
    const cy = THREE.MathUtils.clamp(DESIGN_H / 2 + view.panY, visH / 2, DESIGN_H - visH / 2)
    camera.left = cx - visW / 2
    camera.right = cx + visW / 2
    camera.bottom = cy - visH / 2
    camera.top = cy + visH / 2
    camera.updateProjectionMatrix()
    px.value = (vpH / visH) * dpr
  }
  const resize = () => {
    const r = host.getBoundingClientRect()
    vpW = Math.max(1, Math.round(r.width || window.innerWidth))
    vpH = Math.max(1, Math.round(r.height || window.innerHeight))
    renderer.setSize(vpW, vpH, false)
    applyView()
  }
  resize()
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  ro?.observe(host)
  window.addEventListener('resize', resize)

  let raf = 0
  let paused = false
  let disposed = false
  let last = 0
  let cb: ((t: number, dt: number) => void) | null = null

  const frame = (now: number) => {
    raf = 0
    if (disposed || paused || !cb) return
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    time.value += dt
    cb(time.value, dt)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(frame)
  }
  const resume = () => {
    if (raf || disposed || paused || !cb) return
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  return {
    renderer,
    scene,
    camera,
    bin,
    px,
    time,
    setView: (panX, panY, zoom) => {
      view = { panX, panY, zoom: Math.max(1, zoom) }
      applyView()
    },
    start: (update) => {
      cb = update
      resume()
    },
    resume,
    setPaused: (p) => {
      paused = p
      if (!p) resume()
    },
    dispose: () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      ro?.disconnect()
      window.removeEventListener('resize', resize)
      bin.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      el.remove()
    },
  }
}

export function easeInOut(t: number): number {
  const c = Math.min(1, Math.max(0, t))
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2
}
