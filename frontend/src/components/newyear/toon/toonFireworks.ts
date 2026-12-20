import * as THREE from 'three'
import { Bin, mulberry32 } from './toonKit'

/**
 * GPU fireworks for toon scenes (design-px space, y up).
 * CPU only re-seeds a burst slot on launch; all motion runs in the vertex shader.
 */

const SPARKS = 90
const TRAIL = 8
const RISE = 1.1

const VERT = /* glsl */ `
  attribute vec2 aOrigin;
  attribute vec2 aLaunch;
  attribute vec2 aVel;
  attribute float aStart;
  attribute vec3 aColor;
  attribute float aTrail;
  attribute float aKind;
  attribute float aSeed;
  attribute float aRocket;
  uniform float uTime;
  uniform float uPx;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float t = uTime - aStart - aTrail * 0.028;
    vec2 p = vec2(-9999.0);
    float a = 0.0;
    float size = 0.0;
    vec3 col = aColor;
    if (t >= 0.0 && t < ${RISE.toFixed(2)}) {
      if (aRocket > 0.5) {
        float k = t / ${RISE.toFixed(2)};
        float e = 1.0 - pow(1.0 - k, 2.4);
        p = mix(aLaunch, aOrigin, e);
        p.x += sin(t * 11.0 + aSeed * 6.0) * 2.0;
        a = (1.0 - aTrail * 0.11) * 0.9;
        size = 4.5 - aTrail * 0.4;
        col = vec3(1.0, 0.82, 0.55);
      }
    } else if (t >= ${RISE.toFixed(2)}) {
      float ts = t - ${RISE.toFixed(2)};
      bool willow = aKind > 1.5 && aKind < 2.5;
      float drag = willow ? 1.15 : 2.2;
      float life = willow ? 3.6 : 2.3;
      float grav = willow ? 55.0 : 34.0;
      vec2 disp = aVel * (1.0 - exp(-drag * ts)) / drag;
      disp.y -= grav * ts * ts;
      p = aOrigin + disp;
      float lf = clamp(ts / life, 0.0, 1.0);
      a = pow(1.0 - lf, 1.4) * (1.0 - aTrail * 0.105);
      if (willow) {
        col = mix(aColor, vec3(1.0, 0.62, 0.22), lf);
        a *= 0.78 + 0.22 * sin(ts * 34.0 + aSeed * 50.0);
      }
      if (aKind > 0.5 && aKind < 1.5 && lf > 0.45) {
        a *= step(0.45, fract(sin(aSeed * 91.7 + floor(ts * 16.0)) * 43758.5453)) * 0.9 + 0.1;
      }
      col = mix(vec3(1.0, 0.97, 0.9), col, smoothstep(0.0, 0.22, ts));
      size = (6.0 - aTrail * 0.55) * (1.0 + 0.9 * (1.0 - smoothstep(0.0, 0.3, ts)));
      if (lf >= 1.0) a = 0.0;
    }
    vColor = col;
    vAlpha = a;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
    gl_PointSize = a > 0.002 ? max(size * uPx, 1.0) : 0.0;
  }
`

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 4.2);
    float hot = exp(-d * d * 18.0);
    gl_FragColor = vec4(mix(vColor * 1.6, vec3(1.0, 0.98, 0.94), hot * 0.55), core * vAlpha);
  }
`

export interface FireworksOpts {
  /** Design-px rects [x0, y0, x1, y1] where shells burst. */
  zones: Array<[number, number, number, number]>
  launchY: number
  slots?: number
  cadence?: number
  palette?: string[]
  scale?: number
}

export interface Fireworks {
  points: THREE.Points
  /** Advance scheduling; returns current sky-flash intensity + colour + active bursts. */
  update: (t: number, enabled: boolean) => { flash: number; color: THREE.Color; bursts: Array<{ x: number; y: number; color: THREE.Color; k: number }> }
}

const DEFAULT_PALETTE = ['#ffd27a', '#ff7aa8', '#8fd6ff', '#ffffff', '#c59bff', '#ff9d5c', '#9dffc2']

export function createFireworks(bin: Bin, px: { value: number }, opts: FireworksOpts): Fireworks {
  const slots = Math.max(1, Math.min(8, opts.slots ?? 5))
  const cadence = opts.cadence ?? 1.1
  const scale = opts.scale ?? 1
  const verts = slots * SPARKS * TRAIL
  const d = {
    origin: new Float32Array(verts * 2),
    launch: new Float32Array(verts * 2),
    vel: new Float32Array(verts * 2),
    start: new Float32Array(verts).fill(-999),
    color: new Float32Array(verts * 3),
    trail: new Float32Array(verts),
    kind: new Float32Array(verts),
    seed: new Float32Array(verts),
    rocket: new Float32Array(verts),
  }
  for (let v = 0; v < verts; v++) {
    d.trail[v] = v % TRAIL
    d.rocket[v] = Math.floor(v / TRAIL) % SPARKS === 0 ? 1 : 0
  }
  const geo = bin.add(new THREE.BufferGeometry())
  const attrs = {
    origin: new THREE.BufferAttribute(d.origin, 2),
    launch: new THREE.BufferAttribute(d.launch, 2),
    vel: new THREE.BufferAttribute(d.vel, 2),
    start: new THREE.BufferAttribute(d.start, 1),
    color: new THREE.BufferAttribute(d.color, 3),
    kind: new THREE.BufferAttribute(d.kind, 1),
    seed: new THREE.BufferAttribute(d.seed, 1),
  }
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3))
  geo.setAttribute('aOrigin', attrs.origin)
  geo.setAttribute('aLaunch', attrs.launch)
  geo.setAttribute('aVel', attrs.vel)
  geo.setAttribute('aStart', attrs.start)
  geo.setAttribute('aColor', attrs.color)
  geo.setAttribute('aTrail', new THREE.BufferAttribute(d.trail, 1))
  geo.setAttribute('aKind', attrs.kind)
  geo.setAttribute('aSeed', attrs.seed)
  geo.setAttribute('aRocket', new THREE.BufferAttribute(d.rocket, 1))
  const timeU = { value: 0 }
  const mat = bin.add(
    new THREE.ShaderMaterial({
      uniforms: { uTime: timeU, uPx: px },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false

  const burstAt = new Array<number>(slots).fill(-999)
  const life = new Array<number>(slots).fill(0)
  const slotColor = Array.from({ length: slots }, () => new THREE.Color())
  const slotPos = Array.from({ length: slots }, () => ({ x: 0, y: 0 }))
  const rnd = mulberry32(4242)
  const palette = (opts.palette ?? DEFAULT_PALETTE).map((h) => new THREE.Color(h))
  const gold = new THREE.Color('#ffc46b')
  let next = 0.3

  const launch = (now: number) => {
    let slot = -1
    for (let s = 0; s < slots; s++) {
      if (now > burstAt[s] + life[s] + 0.3) {
        slot = s
        break
      }
    }
    if (slot < 0) return
    const z = opts.zones[Math.floor(rnd() * opts.zones.length)]
    const ox = z[0] + rnd() * (z[2] - z[0])
    const oy = z[1] + rnd() * (z[3] - z[1])
    const lx = ox + (rnd() - 0.5) * 60
    const kind = Math.floor(rnd() * 4)
    const c1 = palette[Math.floor(rnd() * palette.length)]
    const c2 = palette[Math.floor(rnd() * palette.length)]
    const speed = (250 + rnd() * 90) * scale
    const tilt = rnd() * Math.PI
    const squash = 0.35 + rnd() * 0.4
    for (let sp = 0; sp < SPARKS; sp++) {
      let vx: number
      let vy: number
      if (kind === 3) {
        const a = (sp / SPARKS) * Math.PI * 2
        const j = 0.94 + rnd() * 0.12
        const ex = Math.cos(a) * j
        const ey = Math.sin(a) * squash * j
        vx = (ex * Math.cos(tilt) - ey * Math.sin(tilt)) * speed
        vy = (ex * Math.sin(tilt) + ey * Math.cos(tilt)) * speed
      } else {
        const u = rnd() * 2 - 1
        const th = rnd() * Math.PI * 2
        const r = Math.sqrt(1 - u * u)
        const sv = speed * (kind === 2 ? 0.8 : 0.92 + rnd() * 0.16)
        vx = r * Math.cos(th) * sv
        vy = r * Math.sin(th) * sv
      }
      const col = kind === 2 ? gold : sp % 3 === 0 ? c2 : c1
      const seed = rnd() * 100
      for (let tr = 0; tr < TRAIL; tr++) {
        const v = (slot * SPARKS + sp) * TRAIL + tr
        d.origin.set([ox, oy], v * 2)
        d.launch.set([lx, opts.launchY], v * 2)
        d.vel.set([vx, vy], v * 2)
        d.start[v] = now
        d.color.set([col.r, col.g, col.b], v * 3)
        d.kind[v] = kind
        d.seed[v] = seed
      }
    }
    burstAt[slot] = now + RISE
    life[slot] = kind === 2 ? 3.6 : 2.3
    slotColor[slot].copy(kind === 2 ? gold : c1)
    slotPos[slot] = { x: ox, y: oy }
    for (const a of Object.values(attrs)) a.needsUpdate = true
  }

  const flashColor = new THREE.Color()
  const update = (t: number, enabled: boolean) => {
    timeU.value = t
    points.visible = enabled
    const bursts: Array<{ x: number; y: number; color: THREE.Color; k: number }> = []
    if (!enabled) return { flash: 0, color: flashColor.set(1, 0.85, 0.7), bursts }
    if (t >= next) {
      launch(t)
      next = t + cadence * (0.55 + rnd() * 0.9)
    }
    let flash = 0
    let r = 0
    let g = 0
    let b = 0
    for (let s = 0; s < slots; s++) {
      const since = t - burstAt[s]
      if (since >= 0 && since < life[s]) {
        const k = Math.exp(-since * 2.2)
        flash += k * 0.12
        r += slotColor[s].r * k
        g += slotColor[s].g * k
        b += slotColor[s].b * k
        bursts.push({ x: slotPos[s].x, y: slotPos[s].y, color: slotColor[s], k })
      }
    }
    const sum = r + g + b
    if (sum > 0) flashColor.setRGB(r / sum * 3, g / sum * 3, b / sum * 3)
    else flashColor.set(1, 0.85, 0.7)
    return { flash: Math.min(0.25, flash), color: flashColor, bursts }
  }

  return { points, update }
}
