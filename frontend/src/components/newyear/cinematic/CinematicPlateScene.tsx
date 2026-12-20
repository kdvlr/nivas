import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { SkyPhase } from '../../sky/skyEngine'
import type { PlateGrade, PlateMood, PlateSceneConfig } from './plateTypes'

/**
 * Cinematic Matte-Plate renderer.
 *
 * A painted, film-quality matte plate is rendered as a single full-screen quad
 * with a one-pass "lens" shader (mip bloom, point-light twinkle, water ripple,
 * firework sky-flash, colour grade, vignette, grain) plus lightweight GPU
 * overlay layers (fireworks + water reflections, Ferris-wheel LED shows,
 * searchlights, glows, confetti). Camera does a slow cinematic push-in.
 *
 * World space: x in [0, aspect], y in [0, 1] (y up). Configs are authored in
 * IMAGE space (x, y in [0, 1], origin top-left) and converted here.
 */

export interface CinematicPlateSceneProps {
  config: PlateSceneConfig
  phase: SkyPhase
  paused: boolean
  isNewYearsDay?: boolean
  onSceneComplete?: () => void
}

const IS_ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
const LW = 'vec3(0.2126, 0.7152, 0.0722)'
const MAX_EXCLUDES = 6

function hexToVec3(hex: string): THREE.Vector3 {
  const c = new THREE.Color(hex)
  return new THREE.Vector3(c.r, c.g, c.b)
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

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function resolveMood(config: PlateSceneConfig, phase: SkyPhase): { mood: PlateMood; night: boolean } {
  if (phase === 'day' || phase === 'dawn') return { mood: config.day, night: false }
  if (phase === 'dusk') {
    if (config.dusk) return { mood: config.dusk, night: true }
    const g = config.night.grade
    const duskGrade: PlateGrade = {
      ...g,
      exposure: g.exposure * 1.08,
      gain: [g.gain[0] * 1.07, g.gain[1] * 0.99, g.gain[2] * 0.9],
      lift: [g.lift[0] + 0.01, g.lift[1], g.lift[2] - 0.005],
    }
    return { mood: { ...config.night, grade: duskGrade }, night: true }
  }
  return { mood: config.night, night: true }
}

/* ------------------------------------------------------------------------ */
/* Plate (lens) shader                                                       */
/* ------------------------------------------------------------------------ */

const PLATE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const PLATE_FRAG = /* glsl */ `
  uniform sampler2D uPlate;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uFade;
  uniform float uPxToUvX;
  uniform float uWaterY;
  uniform float uWaterAmp;
  uniform vec4 uExcl[${MAX_EXCLUDES}];
  uniform float uExclCount;
  uniform float uExposure;
  uniform vec3 uLift;
  uniform vec3 uGamma;
  uniform vec3 uGain;
  uniform float uSat;
  uniform float uVignette;
  uniform float uGrain;
  uniform float uBloom;
  uniform float uBloomThresh;
  uniform float uTwinkle;
  uniform vec3 uFlashColor;
  uniform float uFlash;
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float insideRect(vec2 img, vec4 r) {
    vec2 a = smoothstep(r.xy - 0.004, r.xy + 0.004, img);
    vec2 b = 1.0 - smoothstep(r.zw - 0.004, r.zw + 0.004, img);
    return a.x * a.y * b.x * b.y;
  }

  void main() {
    vec2 uv = vUv;
    vec2 img = vec2(uv.x, 1.0 - uv.y);

    // --- Animated water ripple (screen-pixel amplitude, grows towards camera) ---
    if (uWaterAmp > 0.0 && img.y > uWaterY) {
      float w = smoothstep(uWaterY, uWaterY + 0.025, img.y);
      for (int i = 0; i < ${MAX_EXCLUDES}; i++) {
        if (float(i) < uExclCount) w *= 1.0 - insideRect(img, uExcl[i]);
      }
      float depth = clamp((img.y - uWaterY) / max(0.001, 1.0 - uWaterY), 0.0, 1.0);
      float k = 140.0 + 260.0 * (1.0 - depth);
      float rip = sin(img.y * k * 3.0 - uTime * 1.9 + sin(img.x * 24.0 + uTime * 0.6) * 2.2) * 0.62
                + sin(img.y * k * 6.7 + uTime * 2.7 + img.x * 9.0) * 0.38;
      uv.x += rip * uWaterAmp * uPxToUvX * w * (0.35 + 0.65 * depth);
    }

    vec3 c = texture2D(uPlate, uv).rgb;

    // --- Mip bloom (single pass, cheap on Mali) ---
    vec3 b1 = texture2D(uPlate, uv, 2.5).rgb;
    vec3 b2 = texture2D(uPlate, uv, 4.5).rgb;
    vec3 b3 = texture2D(uPlate, uv, 6.0).rgb;
    vec3 blur = b1 * 0.45 + b2 * 0.35 + b3 * 0.2;
    float bl = max(dot(blur, ${LW}) - uBloomThresh, 0.0);
    vec3 glow = blur * bl * uBloom * 2.2;

    // --- Point-light twinkle: only isolated bright pixels (lamps, LEDs, windows) ---
    float lum = dot(c, ${LW});
    float pointness = smoothstep(0.05, 0.22, lum - dot(b1, ${LW})) * smoothstep(0.35, 0.75, lum);
    vec2 cell = floor(uv * uResolution / 3.0);
    float h = hash12(cell);
    float tw = sin(uTime * (1.6 + h * 4.5) + h * 37.0) * 0.5 + 0.5;
    c *= 1.0 + uTwinkle * pointness * (tw * 1.4 - 0.55);

    c += glow;

    // --- Firework sky-flash (strongest in the sky, softer on the ground) ---
    c += uFlashColor * uFlash * (0.35 + 0.65 * (1.0 - img.y)) * (0.4 + 0.6 * (1.0 - lum));

    // --- Grade ---
    c *= uExposure;
    c = c * uGain + uLift * (1.0 - c);
    c = pow(max(c, vec3(0.0)), 1.0 / uGamma);
    float l2 = dot(c, ${LW});
    c = mix(vec3(l2), c, uSat);

    // --- Vignette (screen space) + grain ---
    vec2 s = gl_FragCoord.xy / uResolution;
    vec2 d = (s - 0.5) * vec2(1.0, 0.82);
    c *= 1.0 - uVignette * smoothstep(0.32, 0.85, length(d) * 1.25);
    float g = hash12(gl_FragCoord.xy + fract(uTime * 7.31) * 913.0) - 0.5;
    c += g * uGrain;

    gl_FragColor = vec4(c * uFade, 1.0);
  }
`

/* ------------------------------------------------------------------------ */
/* Fireworks (fully GPU-animated; CPU only re-seeds a slot on launch)        */
/* ------------------------------------------------------------------------ */

const FW_SPARKS = 90
const FW_TRAIL = 8
const FW_RISE = 1.05

const FW_VERT = /* glsl */ `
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
  uniform float uScale;
  uniform float uMirror;
  uniform float uWaterY;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vWorldY;

  void main() {
    float t = uTime - aStart - aTrail * 0.028;
    vec2 p = vec2(-10.0);
    float a = 0.0;
    float size = 0.0;
    vec3 col = aColor;

    if (t >= 0.0 && t < ${FW_RISE.toFixed(2)}) {
      if (aRocket > 0.5) {
        float k = t / ${FW_RISE.toFixed(2)};
        float e = 1.0 - pow(1.0 - k, 2.4);
        p = mix(aLaunch, aOrigin, e);
        p.x += sin(t * 11.0 + aSeed * 6.0) * 0.0018;
        a = (1.0 - aTrail * 0.11) * 0.9;
        size = 4.2 - aTrail * 0.4;
        col = vec3(1.0, 0.82, 0.55);
      }
    } else if (t >= ${FW_RISE.toFixed(2)}) {
      float ts = t - ${FW_RISE.toFixed(2)};
      bool willow = aKind > 1.5 && aKind < 2.5;
      float drag = willow ? 1.15 : 2.2;
      float life = willow ? 3.6 : 2.3;
      float grav = willow ? 0.05 : 0.03;
      vec2 disp = aVel * (1.0 - exp(-drag * ts)) / drag;
      disp.y -= grav * ts * ts * uScale;
      p = aOrigin + disp;
      float lf = clamp(ts / life, 0.0, 1.0);
      a = pow(1.0 - lf, 1.4) * (1.0 - aTrail * 0.105);
      if (willow) {
        col = mix(aColor, vec3(1.0, 0.62, 0.22), lf);
        a *= 0.78 + 0.22 * sin(ts * 34.0 + aSeed * 50.0);
      }
      if (aKind > 0.5 && aKind < 1.5 && lf > 0.45) {
        // crackling glitter tail
        a *= step(0.45, fract(sin(aSeed * 91.7 + floor(ts * 16.0)) * 43758.5453)) * 0.9 + 0.1;
      }
      col = mix(vec3(1.0, 0.97, 0.9), col, smoothstep(0.0, 0.22, ts));
      size = (5.6 - aTrail * 0.5) * (1.0 + 0.9 * (1.0 - smoothstep(0.0, 0.3, ts)));
      if (lf >= 1.0) a = 0.0;
    }

    if (uMirror > 0.5) {
      p.y = 2.0 * uWaterY - p.y;
      p.x += sin(p.y * 260.0 + uTime * 3.1) * 0.0035;
      a *= 0.3;
      size *= 1.15;
    }

    vWorldY = p.y;
    vColor = col;
    vAlpha = a;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.5, 1.0);
    gl_PointSize = a > 0.002 ? max(size * uPx, 1.0) : 0.0;
  }
`

const FW_FRAG = /* glsl */ `
  uniform float uMirror;
  uniform float uWaterY;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vWorldY;
  void main() {
    if (uMirror > 0.5 && vWorldY > uWaterY) discard;
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 4.2);
    float hot = exp(-d * d * 18.0);
    gl_FragColor = vec4(mix(vColor * 1.6, vec3(1.0, 0.98, 0.94), hot * 0.55), core * vAlpha);
  }
`

/* ------------------------------------------------------------------------ */
/* LED ring shows                                                            */
/* ------------------------------------------------------------------------ */

const LED_VERT = /* glsl */ `
  attribute float aParam;
  attribute float aRadius;
  attribute float aSeed;
  uniform float uTime;
  uniform float uPx;
  uniform float uSize;
  uniform vec3 uPal[6];
  uniform float uPalN;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vAlpha;

  vec3 pick(float idx) {
    vec3 c = uPal[0];
    for (int i = 0; i < 6; i++) {
      if (float(i) == mod(idx, uPalN)) c = uPal[i];
    }
    return c;
  }

  void main() {
    float cycle = uTime / 7.5;
    float m = mod(floor(cycle), 4.0);
    float mix01 = smoothstep(0.85, 1.0, fract(cycle));
    float bright;
    float idx;
    if (m < 0.5) {
      float s = fract(aParam * 4.0 - uTime * 0.32);
      bright = 0.3 + 0.7 * smoothstep(0.0, 0.12, s) * smoothstep(0.65, 0.25, s);
      idx = floor(aParam * uPalN * 2.0);
    } else if (m < 1.5) {
      bright = 0.35 + 0.65 * (0.5 + 0.5 * sin(aRadius * 14.0 - uTime * 4.2));
      idx = floor(mod(uTime * 0.45, uPalN));
    } else if (m < 2.5) {
      float hh = fract(sin(aSeed * 78.233) * 43758.5453);
      bright = 0.25 + 0.75 * step(0.68, fract(hh + uTime * 0.85));
      idx = floor(hh * uPalN);
    } else {
      idx = floor(aParam * uPalN + uTime * 0.55);
      bright = 0.8 + 0.2 * sin(uTime * 3.0 + aParam * 30.0);
    }
    bright *= 1.0 - mix01 * 0.6;
    vColor = pick(idx);
    vAlpha = bright * uIntensity;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize * uPx * (0.75 + 0.45 * bright);
  }
`

const LED_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 9.0);
    float halo = exp(-d * d * 2.4) * 0.45;
    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.65);
    gl_FragColor = vec4(col * 1.2, (core + halo) * vAlpha);
  }
`

/* ------------------------------------------------------------------------ */
/* Searchlight beams + glows                                                 */
/* ------------------------------------------------------------------------ */

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float along = vUv.y;
    float halfW = mix(0.06, 1.0, along);
    float x = abs(vUv.x - 0.5) * 2.0 / halfW;
    float edge = 1.0 - smoothstep(0.35, 1.0, x);
    float core = exp(-x * x * 5.0) * 0.6;
    float fall = pow(1.0 - along, 1.35) * smoothstep(0.0, 0.04, along);
    float haze = 0.82 + 0.18 * sin(along * 40.0 - uTime * 0.9 + vUv.x * 6.0);
    gl_FragColor = vec4(uColor, (edge * 0.55 + core) * fall * haze * uOpacity);
  }
`

const GLOW_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float g = exp(-d * d * 3.2) * (1.0 - smoothstep(0.8, 1.0, d));
    gl_FragColor = vec4(uColor, g * uOpacity);
  }
`

/* ------------------------------------------------------------------------ */
/* Confetti / petals (GPU-animated)                                          */
/* ------------------------------------------------------------------------ */

const CONF_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aColor;
  attribute vec2 aMotion;
  uniform float uTime;
  uniform float uPx;
  uniform float uSize;
  uniform float uAspect;
  varying vec3 vColor;
  varying float vSpin;
  varying float vAlpha;
  void main() {
    float t = uTime * aMotion.x;
    float y = mod(aStart.y - t * 0.11, 1.3) - 0.15;
    float x = aStart.x + sin(t * 1.3 + aStart.z * 6.28) * 0.025 + t * 0.012;
    x = mod(x, uAspect + 0.1) - 0.05;
    vSpin = uTime * aMotion.y + aStart.z * 6.28;
    vColor = aColor;
    vAlpha = smoothstep(-0.15, 0.0, y) * smoothstep(1.15, 1.0, y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(x, y, 0.6, 1.0);
    gl_PointSize = uSize * uPx * (0.7 + 0.6 * fract(aStart.z * 13.7));
  }
`

const CONF_FRAG = /* glsl */ `
  uniform float uPetals;
  varying vec3 vColor;
  varying float vSpin;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float cs = cos(vSpin), sn = sin(vSpin);
    p = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
    float flip = abs(cos(vSpin * 1.7));
    float a;
    if (uPetals > 0.5) {
      // soft teardrop rose petal with a curled, shaded edge
      vec2 q = p / vec2(0.44, 0.3 + 0.14 * flip);
      q.y += 0.38 * q.x * q.x - 0.12;
      a = 1.0 - smoothstep(0.78, 1.0, length(q));
    } else {
      vec2 q = abs(p) / vec2(0.36, 0.08 + 0.16 * flip);
      a = 1.0 - smoothstep(0.85, 1.0, max(q.x, q.y));
    }
    if (a < 0.01) discard;
    vec3 col = vColor * (0.75 + 0.35 * flip);
    if (uPetals > 0.5) col *= 0.78 + 0.42 * (0.5 - p.y) + 0.12 * (1.0 - length(p) * 2.0);
    gl_FragColor = vec4(col, a * vAlpha * 0.95);
  }
`

/* ------------------------------------------------------------------------ */
/* Component                                                                 */
/* ------------------------------------------------------------------------ */

const DEFAULT_FW_PALETTE = ['#ffd27a', '#ff7aa8', '#8fd6ff', '#ffffff', '#c59bff', '#ff9d5c', '#9dffc2']

export default function CinematicPlateScene({
  config,
  phase,
  paused,
  isNewYearsDay = false,
  onSceneComplete,
}: CinematicPlateSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const completeRef = useRef(onSceneComplete)
  const phaseRef = useRef(phase)
  const resumeRef = useRef<(() => void) | null>(null)
  const applyPhaseRef = useRef<((p: SkyPhase) => void) | null>(null)

  completeRef.current = onSceneComplete

  useEffect(() => {
    pausedRef.current = paused
    if (!paused) resumeRef.current?.()
  }, [paused])

  useEffect(() => {
    phaseRef.current = phase
    applyPhaseRef.current?.(phase)
  }, [phase])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const A = config.aspect
    const toWorld = (x: number, y: number) => new THREE.Vector2(x * A, 1 - y)

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    })
    const dpr = IS_ANDROID ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    renderer.setPixelRatio(dpr)
    renderer.setClearColor(0x000000, 0)
    renderer.domElement.style.position = 'absolute'
    renderer.domElement.style.inset = '0'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
    camera.position.set(A / 2, 0.5, 10)

    const disposables: Array<{ dispose: () => void }> = []
    const track = <T extends { dispose: () => void }>(o: T): T => {
      disposables.push(o)
      return o
    }

    /* ---------------- Plate ---------------- */
    const excl = Array.from({ length: MAX_EXCLUDES }, () => new THREE.Vector4(-1, -1, -1, -1))
    const plateUniforms = {
      uPlate: { value: null as THREE.Texture | null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uFade: { value: 0 },
      uPxToUvX: { value: 0.0005 },
      uWaterY: { value: 2 },
      uWaterAmp: { value: 0 },
      uExcl: { value: excl },
      uExclCount: { value: 0 },
      uExposure: { value: 1 },
      uLift: { value: new THREE.Vector3() },
      uGamma: { value: new THREE.Vector3(1, 1, 1) },
      uGain: { value: new THREE.Vector3(1, 1, 1) },
      uSat: { value: 1 },
      uVignette: { value: 0.3 },
      uGrain: { value: 0.02 },
      uBloom: { value: 0.6 },
      uBloomThresh: { value: 0.5 },
      uTwinkle: { value: 0.3 },
      uFlashColor: { value: new THREE.Vector3(1, 0.8, 0.6) },
      uFlash: { value: 0 },
    }
    const plateMat = track(
      new THREE.ShaderMaterial({
        uniforms: plateUniforms,
        vertexShader: PLATE_VERT,
        fragmentShader: PLATE_FRAG,
        depthTest: false,
        depthWrite: false,
      }),
    )
    const plateGeo = track(new THREE.PlaneGeometry(A, 1))
    const plate = new THREE.Mesh(plateGeo, plateMat)
    plate.position.set(A / 2, 0.5, 0)
    plate.renderOrder = 0
    scene.add(plate)

    /* ---------------- Night overlay group ---------------- */
    const nightGroup = new THREE.Group()
    scene.add(nightGroup)
    const dayGroup = new THREE.Group()
    scene.add(dayGroup)

    const pxUniform = { value: 1 }

    // Glows
    const glowGeo = track(new THREE.PlaneGeometry(1, 1))
    const glowItems: Array<{ mat: THREE.ShaderMaterial; base: number; pulse: number; phase: number }> = []
    for (const [i, g] of (config.glows ?? []).entries()) {
      const mat = track(
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: hexToVec3(g.color) }, uOpacity: { value: g.opacity } },
          vertexShader: BEAM_VERT,
          fragmentShader: GLOW_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      const m = new THREE.Mesh(glowGeo, mat)
      const p = toWorld(g.x, g.y)
      m.position.set(p.x, p.y, 0.2)
      m.scale.set(g.radius * 2, g.radius * 2, 1)
      m.renderOrder = 1
      nightGroup.add(m)
      glowItems.push({ mat, base: g.opacity, pulse: g.pulse ?? 0, phase: i * 1.7 })
    }

    // Searchlight beams
    const beamGeo = track(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0))
    const beamItems: Array<{ mesh: THREE.Mesh; base: number; sweep: number; speed: number; phase: number; mat: THREE.ShaderMaterial }> = []
    for (const [i, b] of (config.beams ?? []).entries()) {
      const mat = track(
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: hexToVec3(b.color ?? '#fff1d6') },
            uOpacity: { value: b.opacity ?? 0.22 },
            uTime: { value: 0 },
          },
          vertexShader: BEAM_VERT,
          fragmentShader: BEAM_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      const mesh = new THREE.Mesh(beamGeo, mat)
      const p = toWorld(b.x, b.y)
      mesh.position.set(p.x, p.y, 0.25)
      mesh.scale.set(b.width * 2, b.length, 1)
      mesh.renderOrder = 2
      nightGroup.add(mesh)
      beamItems.push({
        mesh,
        base: THREE.MathUtils.degToRad(-b.angle),
        sweep: THREE.MathUtils.degToRad(b.sweep),
        speed: b.speed,
        phase: b.phase ?? i * 1.3,
        mat,
      })
    }

    // LED rings
    const ledMats: THREE.ShaderMaterial[] = []
    for (const [ri, r] of (config.rings ?? []).entries()) {
      const positions: number[] = []
      const params: number[] = []
      const radii: number[] = []
      const seeds: number[] = []
      const rnd = mulberry32(911 + ri * 31)
      const c = toWorld(r.cx, r.cy)
      const rxW = r.rx * A
      const ryW = r.ry
      for (let i = 0; i < r.count; i++) {
        const a = (i / r.count) * Math.PI * 2
        positions.push(c.x + Math.cos(a) * rxW, c.y + Math.sin(a) * ryW, 0.3)
        params.push(i / r.count)
        radii.push(1)
        seeds.push(rnd() * 100)
      }
      const spokes = r.spokes ?? 0
      const dots = r.spokeDots ?? 0
      const hub = toWorld(r.hubX ?? r.cx, r.hubY ?? r.cy)
      for (let s = 0; s < spokes; s++) {
        const a = (s / spokes) * Math.PI * 2 + (r.spokeOffsetDeg ?? 0) * (Math.PI / 180)
        const rimX = c.x + Math.cos(a) * rxW
        const rimY = c.y + Math.sin(a) * ryW
        for (let d = 1; d <= dots; d++) {
          const f = d / (dots + 1)
          positions.push(hub.x + (rimX - hub.x) * f, hub.y + (rimY - hub.y) * f, 0.3)
          params.push(s / spokes)
          radii.push(f)
          seeds.push(rnd() * 100)
        }
      }
      const geo = track(new THREE.BufferGeometry())
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geo.setAttribute('aParam', new THREE.Float32BufferAttribute(params, 1))
      geo.setAttribute('aRadius', new THREE.Float32BufferAttribute(radii, 1))
      geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1))
      const pal = r.colors.slice(0, 6).map(hexToVec3)
      while (pal.length < 6) pal.push(pal[pal.length - 1] ?? new THREE.Vector3(1, 1, 1))
      const mat = track(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uPx: pxUniform,
            uSize: { value: r.size },
            uPal: { value: pal },
            uPalN: { value: Math.max(1, Math.min(6, r.colors.length)) },
            uIntensity: { value: r.intensity ?? 1 },
          },
          vertexShader: LED_VERT,
          fragmentShader: LED_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      const pts = new THREE.Points(geo, mat)
      pts.frustumCulled = false
      pts.renderOrder = 3
      nightGroup.add(pts)
      ledMats.push(mat)
    }

    // Fireworks
    const fw = config.fireworks
    const fwSlots = fw ? Math.max(1, Math.min(8, fw.slots)) : 0
    const fwVerts = fwSlots * FW_SPARKS * FW_TRAIL
    const fwData = {
      origin: new Float32Array(fwVerts * 2),
      launch: new Float32Array(fwVerts * 2),
      vel: new Float32Array(fwVerts * 2),
      start: new Float32Array(fwVerts).fill(-999),
      color: new Float32Array(fwVerts * 3),
      trail: new Float32Array(fwVerts),
      kind: new Float32Array(fwVerts),
      seed: new Float32Array(fwVerts),
      rocket: new Float32Array(fwVerts),
    }
    for (let v = 0; v < fwVerts; v++) {
      fwData.trail[v] = v % FW_TRAIL
      const spark = Math.floor(v / FW_TRAIL) % FW_SPARKS
      fwData.rocket[v] = spark === 0 ? 1 : 0
    }
    const fwGeo = track(new THREE.BufferGeometry())
    const fwAttr = {
      origin: new THREE.BufferAttribute(fwData.origin, 2),
      launch: new THREE.BufferAttribute(fwData.launch, 2),
      vel: new THREE.BufferAttribute(fwData.vel, 2),
      start: new THREE.BufferAttribute(fwData.start, 1),
      color: new THREE.BufferAttribute(fwData.color, 3),
      kind: new THREE.BufferAttribute(fwData.kind, 1),
      seed: new THREE.BufferAttribute(fwData.seed, 1),
    }
    fwGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, fwVerts) * 3), 3))
    fwGeo.setAttribute('aOrigin', fwAttr.origin)
    fwGeo.setAttribute('aLaunch', fwAttr.launch)
    fwGeo.setAttribute('aVel', fwAttr.vel)
    fwGeo.setAttribute('aStart', fwAttr.start)
    fwGeo.setAttribute('aColor', fwAttr.color)
    fwGeo.setAttribute('aTrail', new THREE.BufferAttribute(fwData.trail, 1))
    fwGeo.setAttribute('aKind', fwAttr.kind)
    fwGeo.setAttribute('aSeed', fwAttr.seed)
    fwGeo.setAttribute('aRocket', new THREE.BufferAttribute(fwData.rocket, 1))
    const fwScale = fw?.scale ?? 1
    const waterWorldY = (m: PlateMood) => (m.water ? 1 - m.water.y : -10)
    const makeFwMat = (mirror: boolean) =>
      track(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uPx: pxUniform,
            uScale: { value: fwScale },
            uMirror: { value: mirror ? 1 : 0 },
            uWaterY: { value: -10 },
          },
          vertexShader: FW_VERT,
          fragmentShader: FW_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
    const fwMat = makeFwMat(false)
    const fwMirrorMat = makeFwMat(true)
    if (fw && fwSlots > 0) {
      const mirrorPts = new THREE.Points(fwGeo, fwMirrorMat)
      mirrorPts.frustumCulled = false
      mirrorPts.renderOrder = 4
      mirrorPts.visible = !!fw.reflect
      nightGroup.add(mirrorPts)
      const pts = new THREE.Points(fwGeo, fwMat)
      pts.frustumCulled = false
      pts.renderOrder = 5
      nightGroup.add(pts)
    }
    const slotBurstAt = new Array<number>(fwSlots).fill(-999)
    const slotColor = Array.from({ length: fwSlots }, () => new THREE.Color(1, 1, 1))
    const slotLife = new Array<number>(fwSlots).fill(0)
    const fwRnd = mulberry32(4242)
    const palette = (fw?.palette ?? DEFAULT_FW_PALETTE).map((h) => new THREE.Color(h))
    let nextLaunch = 0.25

    const launch = (now: number) => {
      if (!fw) return
      let slot = -1
      for (let s = 0; s < fwSlots; s++) {
        if (now > slotBurstAt[s] + slotLife[s] + 0.3) {
          slot = s
          break
        }
      }
      if (slot < 0) return
      const zone = fw.zones[Math.floor(fwRnd() * fw.zones.length)]
      const ix = zone[0] + fwRnd() * (zone[2] - zone[0])
      const iy = zone[1] + fwRnd() * (zone[3] - zone[1])
      const origin = toWorld(ix, iy)
      const launchPt = toWorld(ix + (fwRnd() - 0.5) * 0.04, fw.launchY)
      const kind = Math.floor(fwRnd() * 4) // 0 peony, 1 glitter, 2 willow, 3 ring
      const c1 = palette[Math.floor(fwRnd() * palette.length)]
      const c2 = palette[Math.floor(fwRnd() * palette.length)]
      const gold = new THREE.Color('#ffc46b')
      const speed = (0.2 + fwRnd() * 0.08) * fwScale
      const tilt = fwRnd() * Math.PI
      const ringSquash = 0.35 + fwRnd() * 0.4
      const start = now
      for (let sp = 0; sp < FW_SPARKS; sp++) {
        let vx: number
        let vy: number
        if (kind === 3) {
          const a = (sp / FW_SPARKS) * Math.PI * 2
          const jitter = 0.94 + fwRnd() * 0.12
          const lx = Math.cos(a) * jitter
          const ly = Math.sin(a) * ringSquash * jitter
          vx = (lx * Math.cos(tilt) - ly * Math.sin(tilt)) * speed
          vy = (lx * Math.sin(tilt) + ly * Math.cos(tilt)) * speed
        } else {
          // uniform sphere projected to screen → natural filled chrysanthemum
          const u = fwRnd() * 2 - 1
          const th = fwRnd() * Math.PI * 2
          const r = Math.sqrt(1 - u * u)
          const sv = speed * (kind === 2 ? 0.8 : 0.92 + fwRnd() * 0.16)
          vx = r * Math.cos(th) * sv
          vy = r * Math.sin(th) * sv
        }
        const col = kind === 2 ? gold : sp % 3 === 0 ? c2 : c1
        const seed = fwRnd() * 100
        for (let tr = 0; tr < FW_TRAIL; tr++) {
          const v = (slot * FW_SPARKS + sp) * FW_TRAIL + tr
          fwData.origin[v * 2] = origin.x
          fwData.origin[v * 2 + 1] = origin.y
          fwData.launch[v * 2] = launchPt.x
          fwData.launch[v * 2 + 1] = launchPt.y
          fwData.vel[v * 2] = vx
          fwData.vel[v * 2 + 1] = vy
          fwData.start[v] = start
          fwData.color[v * 3] = col.r
          fwData.color[v * 3 + 1] = col.g
          fwData.color[v * 3 + 2] = col.b
          fwData.kind[v] = kind
          fwData.seed[v] = seed
        }
      }
      slotBurstAt[slot] = start + FW_RISE
      slotLife[slot] = kind === 2 ? 3.6 : 2.3
      slotColor[slot].copy(kind === 2 ? gold : c1)
      for (const a of Object.values(fwAttr)) a.needsUpdate = true
    }

    /* ---------------- Day confetti ---------------- */
    const conf = config.confetti
    let confMat: THREE.ShaderMaterial | null = null
    let confPts: THREE.Points | null = null
    if (conf && conf.count > 0) {
      const n = conf.count
      const rnd = mulberry32(777)
      const starts = new Float32Array(n * 3)
      const colors = new Float32Array(n * 3)
      const motion = new Float32Array(n * 2)
      const cols = conf.colors.map((h) => new THREE.Color(h))
      for (let i = 0; i < n; i++) {
        starts[i * 3] = rnd() * A
        starts[i * 3 + 1] = rnd() * 1.3
        starts[i * 3 + 2] = rnd()
        const c = cols[Math.floor(rnd() * cols.length)]
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
        motion[i * 2] = 0.55 + rnd() * 0.7
        motion[i * 2 + 1] = (rnd() - 0.5) * 6
      }
      const geo = track(new THREE.BufferGeometry())
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
      geo.setAttribute('aStart', new THREE.BufferAttribute(starts, 3))
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
      geo.setAttribute('aMotion', new THREE.BufferAttribute(motion, 2))
      confMat = track(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uPx: pxUniform,
            uSize: { value: conf.size ?? (conf.kind === 'petals' ? 16 : 12) },
            uAspect: { value: A },
            uPetals: { value: conf.kind === 'petals' ? 1 : 0 },
          },
          vertexShader: CONF_VERT,
          fragmentShader: CONF_FRAG,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      )
      confPts = new THREE.Points(geo, confMat)
      confPts.frustumCulled = false
      confPts.renderOrder = 6
      dayGroup.add(confPts)
    }

    /* ---------------- Mood / texture handling ---------------- */
    const loader = new THREE.TextureLoader()
    const texCache = new Map<string, THREE.Texture>()
    let activeImage = ''
    let fadeStart = -1
    let isNight = true
    let disposed = false

    const applyGrade = (g: PlateGrade) => {
      plateUniforms.uExposure.value = g.exposure
      plateUniforms.uLift.value.set(...g.lift)
      plateUniforms.uGamma.value.set(...g.gamma)
      plateUniforms.uGain.value.set(...g.gain)
      plateUniforms.uSat.value = g.saturation
      plateUniforms.uVignette.value = g.vignette
      plateUniforms.uGrain.value = g.grain
      plateUniforms.uBloom.value = g.bloom
      plateUniforms.uBloomThresh.value = g.bloomThreshold
      plateUniforms.uTwinkle.value = g.twinkle
    }

    const applyWater = (m: PlateMood) => {
      const w = m.water
      plateUniforms.uWaterY.value = w ? w.y : 2
      plateUniforms.uWaterAmp.value = w ? w.amp : 0
      const ex = w?.excludes ?? []
      for (let i = 0; i < MAX_EXCLUDES; i++) {
        const r = ex[i]
        if (r) excl[i].set(r[0], r[1], r[2], r[3])
        else excl[i].set(-1, -1, -1, -1)
      }
      plateUniforms.uExclCount.value = Math.min(MAX_EXCLUDES, ex.length)
      const wy = waterWorldY(m)
      fwMat.uniforms.uWaterY.value = wy
      fwMirrorMat.uniforms.uWaterY.value = wy
    }

    const applyPhase = (p: SkyPhase) => {
      const { mood, night } = resolveMood(config, p)
      isNight = night
      nightGroup.visible = night
      dayGroup.visible = !night && (isNewYearsDay || p === 'day' || p === 'dawn')
      applyGrade(mood.grade)
      applyWater(mood)
      if (mood.image === activeImage) return
      activeImage = mood.image
      const cached = texCache.get(mood.image)
      const useTex = (tex: THREE.Texture) => {
        if (disposed || activeImage !== mood.image) return
        plateUniforms.uPlate.value = tex
        plateUniforms.uFade.value = 0
        fadeStart = -1
        const img = tex.image as { width?: number } | undefined
        texWidth = img?.width ?? 1920
      }
      if (cached) {
        useTex(cached)
        return
      }
      loader.load(mood.image, (tex) => {
        if (disposed) {
          tex.dispose()
          return
        }
        tex.colorSpace = THREE.NoColorSpace
        tex.generateMipmaps = true
        tex.minFilter = THREE.LinearMipmapLinearFilter
        tex.magFilter = THREE.LinearFilter
        tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
        tex.needsUpdate = true
        texCache.set(mood.image, tex)
        useTex(tex)
      })
    }
    let texWidth = 1920
    applyPhaseRef.current = applyPhase
    applyPhase(phaseRef.current)

    /* ---------------- Sizing / camera ---------------- */
    let vpW = 1
    let vpH = 1
    const resize = () => {
      const rect = host.getBoundingClientRect()
      vpW = Math.max(1, Math.round(rect.width || window.innerWidth))
      vpH = Math.max(1, Math.round(rect.height || window.innerHeight))
      renderer.setSize(vpW, vpH, false)
      plateUniforms.uResolution.value.set(vpW * dpr, vpH * dpr)
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    ro?.observe(host)
    window.addEventListener('resize', resize)

    const cam = config.camera
    const updateCamera = (progress: number) => {
      const e = easeInOut(Math.min(1, Math.max(0, progress)))
      const zoom = cam.zoomFrom + (cam.zoomTo - cam.zoomFrom) * e
      const panX = cam.panFrom[0] + (cam.panTo[0] - cam.panFrom[0]) * e
      const panY = cam.panFrom[1] + (cam.panTo[1] - cam.panFrom[1]) * e
      const av = vpW / vpH
      let visW: number
      let visH: number
      if (av >= A) {
        visW = A
        visH = A / av
      } else {
        visH = 1
        visW = av
      }
      visW /= Math.max(1, zoom)
      visH /= Math.max(1, zoom)
      const cx = THREE.MathUtils.clamp(A / 2 + panX * A, visW / 2, A - visW / 2)
      const cy = THREE.MathUtils.clamp(0.5 - panY, visH / 2, 1 - visH / 2)
      camera.position.set(cx, cy, 10)
      camera.left = -visW / 2
      camera.right = visW / 2
      camera.top = visH / 2
      camera.bottom = -visH / 2
      camera.updateProjectionMatrix()
      const pxPerWorld = vpH / visH // CSS px per world unit
      plateUniforms.uPxToUvX.value = 1 / (pxPerWorld * A)
      // Overlay point sizes are authored in px at 1080p of the full plate height
      pxUniform.value = (pxPerWorld / 1080) * dpr
    }

    /* ---------------- Loop ---------------- */
    let raf = 0
    let last = performance.now()
    let sceneTime = 0
    let completed = false

    const frame = (now: number) => {
      raf = 0
      if (disposed) return
      if (pausedRef.current) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      sceneTime += dt

      const progress = (sceneTime * 1000) / config.durationMs
      updateCamera(progress)
      if (!completed && progress >= 1) {
        completed = true
        completeRef.current?.()
      }

      // fade-in once the plate texture is ready
      if (plateUniforms.uPlate.value) {
        if (fadeStart < 0) fadeStart = sceneTime
        plateUniforms.uFade.value = Math.min(1, (sceneTime - fadeStart) / 0.8)
      }

      const t = sceneTime
      plateUniforms.uTime.value = t
      for (const m of ledMats) m.uniforms.uTime.value = t
      for (const b of beamItems) {
        b.mesh.rotation.z = b.base + Math.sin(t * b.speed + b.phase) * b.sweep
        b.mat.uniforms.uTime.value = t
      }
      for (const g of glowItems) {
        g.mat.uniforms.uOpacity.value = g.pulse > 0 ? g.base * (0.75 + 0.25 * Math.sin(t * g.pulse + g.phase)) : g.base
      }

      // fireworks scheduling + sky flash
      let flash = 0
      const fc = new THREE.Vector3()
      if (fw && isNight && plateUniforms.uFade.value > 0.5) {
        if (t >= nextLaunch) {
          launch(t)
          nextLaunch = t + fw.cadence * (0.55 + fwRnd() * 0.9)
        }
        for (let s = 0; s < fwSlots; s++) {
          const since = t - slotBurstAt[s]
          if (since >= 0 && since < 1.5) {
            const k = Math.exp(-since * 4.2) * 0.11
            flash += k
            fc.x += slotColor[s].r * k
            fc.y += slotColor[s].g * k
            fc.z += slotColor[s].b * k
          }
        }
      }
      if (flash > 0) fc.multiplyScalar(1 / flash)
      else fc.set(1, 0.85, 0.7)
      plateUniforms.uFlash.value = Math.min(0.22, flash)
      plateUniforms.uFlashColor.value.copy(fc)
      fwMat.uniforms.uTime.value = t
      fwMirrorMat.uniforms.uTime.value = t
      if (confMat) confMat.uniforms.uTime.value = t

      renderer.render(scene, camera)
      raf = requestAnimationFrame(frame)
    }

    const start = () => {
      if (raf || disposed) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    resumeRef.current = start
    void texWidth
    start()

    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      resumeRef.current = null
      applyPhaseRef.current = null
      ro?.disconnect()
      window.removeEventListener('resize', resize)
      for (const d of disposables) d.dispose()
      for (const tex of texCache.values()) tex.dispose()
      texCache.clear()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
    // Config identity is stable per scene; phase/paused handled via refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, isNewYearsDay])

  return <div ref={hostRef} className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none" />
}
