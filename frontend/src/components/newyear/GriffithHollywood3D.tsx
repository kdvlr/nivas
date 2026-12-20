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

function hash2(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

function fbm(x: number, z: number, oct = 4): number {
  let v = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < oct; i++) {
    v += amp * noise2(x * freq, z * freq)
    freq *= 2.03
    amp *= 0.5
  }
  return v
}

function makeRadialTexture(stops: Array<[number, string]>, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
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

function makeStarSparkTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const half = size / 2
  const g = ctx.createRadialGradient(half, half, 0, half, half, half)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.24, 'rgba(255,250,235,0.85)')
  g.addColorStop(0.56, 'rgba(255,220,175,0.22)')
  g.addColorStop(1, 'rgba(255,200,150,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  ctx.strokeStyle = 'rgba(255,255,255,0.65)'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(half, size * 0.12)
  ctx.lineTo(half, size * 0.88)
  ctx.moveTo(size * 0.12, half)
  ctx.lineTo(size * 0.88, half)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function makeArtDecoConcreteTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(1935)

  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0, '#f6f0e4')
  grad.addColorStop(0.55, '#ece3d2')
  grad.addColorStop(1, '#ded1bc')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  ctx.strokeStyle = 'rgba(130, 114, 92, 0.2)'
  ctx.lineWidth = 2
  for (let y = 0; y < S; y += 64) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(S, y)
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.34)'
  ctx.lineWidth = 1.5
  for (let y = 2; y < S; y += 64) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(S, y)
    ctx.stroke()
  }

  for (let x = 0; x < S; x += 32) {
    ctx.fillStyle = x % 64 === 0 ? 'rgba(120, 106, 86, 0.09)' : 'rgba(255, 255, 255, 0.07)'
    ctx.fillRect(x, 0, 3, S)
  }

  for (let i = 0; i < 650; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 4 + rnd() * 18
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255, 252, 244, 0.045)' : 'rgba(145, 128, 102, 0.04)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeVerdigrisCopperTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(2026)

  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0, '#72c2b2')
  grad.addColorStop(0.35, '#4ea394')
  grad.addColorStop(0.72, '#347d72')
  grad.addColorStop(1, '#245b54')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  for (let i = 0; i < 520; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 6 + rnd() * 26
    const pick = rnd()
    ctx.fillStyle =
      pick < 0.45
        ? 'rgba(148, 224, 206, 0.09)'
        : pick < 0.8
          ? 'rgba(32, 92, 86, 0.11)'
          : 'rgba(155, 114, 72, 0.07)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const ribs = 24
  for (let i = 0; i < ribs; i++) {
    const x = (i / ribs) * S
    ctx.fillStyle = 'rgba(18, 52, 48, 0.42)'
    ctx.fillRect(x, 0, 3, S)
    ctx.fillStyle = 'rgba(176, 238, 224, 0.28)'
    ctx.fillRect(x + 3, 0, 2, S)
  }

  for (let y = 64; y < S; y += 72) {
    ctx.fillStyle = 'rgba(20, 56, 52, 0.22)'
    ctx.fillRect(0, y, S, 2)
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeChaparralTexture(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const rnd = mulberry32(818)

  const bg = ctx.createLinearGradient(0, 0, S, S)
  bg.addColorStop(0, '#5f7045')
  bg.addColorStop(0.45, '#4e613b')
  bg.addColorStop(0.75, '#6d7045')
  bg.addColorStop(1, '#415132')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, S, S)

  const palette = [
    'rgba(128, 142, 80, 0.24)',
    'rgba(82, 104, 60, 0.28)',
    'rgba(162, 138, 82, 0.22)',
    'rgba(56, 74, 44, 0.28)',
    'rgba(142, 114, 76, 0.16)',
    'rgba(102, 124, 74, 0.22)',
  ]
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const rx = 5 + rnd() * 20
    const ry = 3 + rnd() * 12
    ctx.fillStyle = palette[Math.floor(rnd() * palette.length)]
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 6)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeCloudTexture(size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const puffs = [
    [0.5, 0.56, 0.28],
    [0.34, 0.58, 0.22],
    [0.66, 0.58, 0.23],
    [0.44, 0.44, 0.21],
    [0.58, 0.46, 0.20],
    [0.24, 0.62, 0.16],
    [0.76, 0.62, 0.15],
  ]
  for (const [px, py, pr] of puffs) {
    const cx = px * size
    const cy = py * size
    const r = pr * size
    const g = ctx.createRadialGradient(cx, cy - r * 0.18, r * 0.08, cx, cy, r)
    g.addColorStop(0, 'rgba(255, 252, 248, 0.92)')
    g.addColorStop(0.55, 'rgba(250, 242, 236, 0.52)')
    g.addColorStop(1, 'rgba(245, 235, 230, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Builds crisp, authentic 3D HOLLYWOOD letters using smooth ExtrudeGeometry
 * for curved O and D letters and clean beveled bars for H, L, Y, W,
 * complete with rear steel support lattice posts.
 */
function buildHollywoodLetter(
  char: string,
  letterMat: THREE.Material,
  trussMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group()
  const H = 4.6
  const W = char === 'W' ? 3.85 : char === 'O' ? 3.25 : char === 'D' ? 3.1 : 2.85
  const T = 0.62
  const D = 0.34

  const addBar = (x: number, y: number, w: number, h: number, rotZ = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, D), letterMat)
    m.position.set(x, y, 0)
    m.rotation.z = rotZ
    g.add(m)
  }

  const extrudeOpts: THREE.ExtrudeGeometryOptions = {
    depth: D,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 16,
  }

  switch (char) {
    case 'H':
      addBar(-W * 0.36, 0, T, H)
      addBar(W * 0.36, 0, T, H)
      addBar(0, 0.06, W * 0.72, T * 0.92)
      break
    case 'O': {
      // Smooth rounded stadium/oval O matching authentic Hollywood sign proportions
      const rx = W * 0.48
      const ry = H * 0.5
      const irx = rx - T
      const iry = ry - T
      const shape = new THREE.Shape()
      shape.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0)
      const hole = new THREE.Path()
      hole.absellipse(0, 0, irx, iry, 0, Math.PI * 2, true, 0)
      shape.holes.push(hole)
      const geo = new THREE.ExtrudeGeometry(shape, extrudeOpts)
      geo.translate(0, 0, -D * 0.5)
      g.add(new THREE.Mesh(geo, letterMat))
      break
    }
    case 'L':
      addBar(-W * 0.34, 0, T, H)
      addBar(0.06, -H * 0.43, W * 0.84, T)
      break
    case 'Y':
      addBar(0, -H * 0.23, T, H * 0.56)
      addBar(-W * 0.22, H * 0.22, T * 0.96, H * 0.56, 0.46)
      addBar(W * 0.22, H * 0.22, T * 0.96, H * 0.56, -0.46)
      break
    case 'W':
      addBar(-W * 0.38, 0, T * 0.9, H, 0.11)
      addBar(-W * 0.13, -0.1, T * 0.88, H * 0.94, -0.16)
      addBar(W * 0.13, -0.1, T * 0.88, H * 0.94, 0.16)
      addBar(W * 0.38, 0, T * 0.9, H, -0.11)
      break
    case 'D': {
      // Smooth rounded D with straight left spine and sweeping right curve
      const hh = H * 0.5
      const hw = W * 0.48
      const shape = new THREE.Shape()
      shape.moveTo(-hw, -hh)
      shape.lineTo(hw * 0.05, -hh)
      shape.bezierCurveTo(hw * 1.15, -hh, hw * 1.15, hh, hw * 0.05, hh)
      shape.lineTo(-hw, hh)
      shape.closePath()

      const hole = new THREE.Path()
      const ih = hh - T
      hole.moveTo(-hw + T, -ih)
      hole.lineTo(hw * 0.02, -ih)
      hole.bezierCurveTo(hw * 0.72, -ih, hw * 0.72, ih, hw * 0.02, ih)
      hole.lineTo(-hw + T, ih)
      hole.closePath()
      shape.holes.push(hole)

      const geo = new THREE.ExtrudeGeometry(shape, extrudeOpts)
      geo.translate(0, 0, -D * 0.5)
      g.add(new THREE.Mesh(geo, letterMat))
      break
    }
  }

  // Steel support posts behind each letter anchoring into Mount Lee
  for (const sx of [-W * 0.28, W * 0.28]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, H * 1.4, 0.14), trussMat)
    post.position.set(sx, -H * 0.22, -0.42)
    g.add(post)
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.11, H * 1.12, 0.11), trussMat)
    brace.position.set(sx, -H * 0.35, -1.08)
    brace.rotation.x = 0.52
    g.add(brace)
  }

  return g
}

interface ThemePalette {
  skyTop: number
  skyMid: number
  skyHorizon: number
  horizonGlow: number
  fog: number
  fogDensity: number
  keyColor: number
  keyIntensity: number
  fillColor: number
  fillIntensity: number
  rimColor: number
  rimIntensity: number
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  starOpacity: number
  cityOpacity: number
  searchlightOpacity: number
  fireworkWeight: number
  windowEmissive: number
  signEmissive: number
  lampOpacity: number
  cloudOpacity: number
  cloudColor: number
  celestialOpacity: number
  isDay: boolean
}

const THEMES: Record<'night' | 'dusk' | 'day', ThemePalette> = {
  night: {
    skyTop: 0x090b22,
    skyMid: 0x23174c,
    skyHorizon: 0x6f3168,
    horizonGlow: 0xde7a5c,
    fog: 0x1c153a,
    fogDensity: 0.0033,
    keyColor: 0xa6beff,
    keyIntensity: 1.1,
    fillColor: 0xffaa6e,
    fillIntensity: 0.9,
    rimColor: 0xe886bc,
    rimIntensity: 1.0,
    hemiSky: 0x423b82,
    hemiGround: 0x422a20,
    hemiIntensity: 1.0,
    starOpacity: 0.95,
    cityOpacity: 1.0,
    searchlightOpacity: 0.32,
    fireworkWeight: 1.0,
    windowEmissive: 1.45,
    signEmissive: 0.95,
    lampOpacity: 0.92,
    cloudOpacity: 0.08,
    cloudColor: 0x4b3b6e,
    celestialOpacity: 0.85,
    isDay: false,
  },
  dusk: {
    skyTop: 0x181c4a,
    skyMid: 0x6d336e,
    skyHorizon: 0xe87b64,
    horizonGlow: 0xffc06e,
    fog: 0x4c2d54,
    fogDensity: 0.003,
    keyColor: 0xffb37a,
    keyIntensity: 1.55,
    fillColor: 0x8d82d6,
    fillIntensity: 0.95,
    rimColor: 0xff8c66,
    rimIntensity: 1.15,
    hemiSky: 0x8c5a8f,
    hemiGround: 0x543a2a,
    hemiIntensity: 1.18,
    starOpacity: 0.62,
    cityOpacity: 0.92,
    searchlightOpacity: 0.25,
    fireworkWeight: 0.9,
    windowEmissive: 1.25,
    signEmissive: 0.8,
    lampOpacity: 0.84,
    cloudOpacity: 0.48,
    cloudColor: 0xffb199,
    celestialOpacity: 0.72,
    isDay: false,
  },
  day: {
    skyTop: 0x2674c4,
    skyMid: 0x6bb4e8,
    skyHorizon: 0xdff0fa,
    horizonGlow: 0xfff1d2,
    fog: 0xa6cde8,
    fogDensity: 0.0022,
    keyColor: 0xfff3d6,
    keyIntensity: 2.35,
    fillColor: 0x9ecbf5,
    fillIntensity: 1.05,
    rimColor: 0xffe4b8,
    rimIntensity: 0.7,
    hemiSky: 0x8cc7f5,
    hemiGround: 0x8c7b58,
    hemiIntensity: 1.48,
    starOpacity: 0.0,
    cityOpacity: 0.06,
    searchlightOpacity: 0.0,
    fireworkWeight: 0.0,
    windowEmissive: 0.14,
    signEmissive: 0.12,
    lampOpacity: 0.1,
    cloudOpacity: 0.84,
    cloudColor: 0xfffaf2,
    celestialOpacity: 0.85,
    isDay: true,
  },
}

const FIREWORK_PALETTES = [
  [0xffdf6b, 0xff9b3d, 0xfff5d6], // Champagne Gold
  [0xff5ca8, 0xff9ad5, 0xffd1e8], // Hollywood Rose Magenta
  [0x4ce8ff, 0x8bf2ff, 0xe0fcff], // Pacific Cyan
  [0xff6b57, 0xffb347, 0xffe7a8], // Sunset Coral Amber
  [0xb882ff, 0xe0b3ff, 0xfff0ff], // La La Land Lavender
  [0x5ef2a8, 0xa8ffd4, 0xf2fff8], // Emerald Spark
]

export default function GriffithHollywood3D({
  phase,
  paused,
  isNewYearsDay = false,
  onSceneComplete,
}: LASceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const isNewYearsDayRef = useRef(isNewYearsDay)
  const onSceneCompleteRef = useRef(onSceneComplete)
  const applyThemeRef = useRef<((p: SkyPhase) => void) | null>(null)
  const resumeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    onSceneCompleteRef.current = onSceneComplete
  }, [onSceneComplete])

  useEffect(() => {
    isNewYearsDayRef.current = isNewYearsDay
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35))
    const initW = container.clientWidth || window.innerWidth
    const initH = Math.max(1, container.clientHeight || window.innerHeight)
    renderer.setSize(initW, initH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(0x1c153a, 0.0033)
    scene.fog = fog

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 950)
    camera.position.set(-7, 23, 74)
    camera.lookAt(3, 16, -20)

    const texturesToDispose: THREE.Texture[] = []
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t)
      return t
    }

    // Shared procedural textures
    const concreteTex = trackTex(makeArtDecoConcreteTexture())
    const copperTex = trackTex(makeVerdigrisCopperTexture())
    const chaparralTex = trackTex(makeChaparralTexture())
    const cloudTex = trackTex(makeCloudTexture(256))
    const sparkTex = trackTex(makeStarSparkTexture(64))
    const warmGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 244, 195, 1)'],
        [0.25, 'rgba(255, 206, 120, 0.65)'],
        [0.62, 'rgba(255, 148, 64, 0.18)'],
        [1, 'rgba(255, 120, 40, 0)'],
      ]),
    )
    const coolGlowTex = trackTex(
      makeRadialTexture([
        [0, 'rgba(255, 252, 244, 0.96)'],
        [0.34, 'rgba(232, 236, 255, 0.48)'],
        [0.68, 'rgba(182, 198, 255, 0.12)'],
        [1, 'rgba(120, 150, 255, 0)'],
      ]),
    )

    // -------------------------------------------------------------------------
    // 1. SKY DOME (La La Land twilight / night / sunlit California day shader)
    // -------------------------------------------------------------------------
    const skyUniforms = {
      uTopColor: { value: new THREE.Color(0x090b22) },
      uMidColor: { value: new THREE.Color(0x23174c) },
      uHorizonColor: { value: new THREE.Color(0x6f3168) },
      uHorizonGlow: { value: new THREE.Color(0xde7a5c) },
      uTime: { value: 0 },
    }
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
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
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uHorizonGlow;
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.15 + 0.08, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
          col = mix(col, uTopColor, smoothstep(0.28, 0.82, h));
          float band = exp(-pow((h - 0.08) * 5.8, 2.0));
          float azimuthGlow = 0.65 + 0.35 * sin(dir.x * 2.2 + 0.6);
          col += uHorizonGlow * band * 0.42 * azimuthGlow;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), skyMat)
    scene.add(skyDome)

    // Soft luminous Moon (night/dusk) or Sun glow (day)
    const celestialGroup = new THREE.Group()
    celestialGroup.position.set(-76, 95, -270)
    const celestialCoreMat = new THREE.SpriteMaterial({
      map: coolGlowTex,
      color: 0xfff8e8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      fog: false,
    })
    const celestialCore = new THREE.Sprite(celestialCoreMat)
    celestialCore.scale.set(17, 17, 1)
    const celestialHaloMat = new THREE.SpriteMaterial({
      map: warmGlowTex,
      color: 0xdcc8ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    const celestialHalo = new THREE.Sprite(celestialHaloMat)
    celestialHalo.scale.set(62, 62, 1)
    celestialGroup.add(celestialCore, celestialHalo)
    scene.add(celestialGroup)

    // Crisp twinkling starfield
    const STAR_COUNT = isAndroid ? 480 : 900
    const starRnd = mulberry32(4201)
    const starPos = new Float32Array(STAR_COUNT * 3)
    const starCol = new Float32Array(STAR_COUNT * 3)
    const starTints = [0xffffff, 0xffe8c2, 0xcadfff, 0xffd2ec]
    const tmpColor = new THREE.Color()
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = starRnd() * Math.PI * 2
      const phi = Math.acos(0.14 + starRnd() * 0.84)
      const r = 390 + starRnd() * 45
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPos[i * 3 + 1] = r * Math.cos(phi) + 10
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      tmpColor.setHex(starTints[Math.floor(starRnd() * starTints.length)])
      const bright = 0.6 + starRnd() * 0.4
      starCol[i * 3] = tmpColor.r * bright
      starCol[i * 3 + 1] = tmpColor.g * bright
      starCol[i * 3 + 2] = tmpColor.b * bright
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
    const starMat = new THREE.PointsMaterial({
      size: 2.5,
      map: sparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Soft painted California clouds (day & dusk)
    const cloudRnd = mulberry32(551)
    const cloudMat = new THREE.SpriteMaterial({
      map: cloudTex,
      color: 0xffb199,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      fog: false,
    })
    const clouds: Array<{ sprite: THREE.Sprite; baseX: number; speed: number }> = []
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(cloudMat)
      const bx = -190 + i * 30 + (cloudRnd() - 0.5) * 18
      const by = 44 + cloudRnd() * 46
      const bz = -175 - cloudRnd() * 90
      sp.position.set(bx, by, bz)
      const sx = 46 + cloudRnd() * 54
      const sy = sx * (0.42 + cloudRnd() * 0.16)
      sp.scale.set(sx, sy, 1)
      scene.add(sp)
      clouds.push({ sprite: sp, baseX: bx, speed: 0.55 + cloudRnd() * 0.75 })
    }

    // -------------------------------------------------------------------------
    // 2. THREE-POINT PIXAR LIGHTING
    // -------------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight(0x423b82, 0x422a20, 1.0)
    scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight(0xa6beff, 1.1)
    keyLight.position.set(-45, 75, 58)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xffaa6e, 0.9)
    fillLight.position.set(62, 26, 48)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xe886bc, 1.0)
    rimLight.position.set(18, 42, -95)
    scene.add(rimLight)

    const obsWarmLight = new THREE.PointLight(0xffb866, 26, 54, 1.6)
    obsWarmLight.position.set(-19, 20.5, 22)
    scene.add(obsWarmLight)

    const signWarmLight = new THREE.PointLight(0xffe1a8, 34, 62, 1.35)
    signWarmLight.position.set(36, 33, -34)
    scene.add(signWarmLight)

    // -------------------------------------------------------------------------
    // 3. TERRAIN: OBSERVATORY PROMONTORY + OPEN LA BASIN VISTA + MOUNT LEE RIDGE
    // -------------------------------------------------------------------------
    const chaparralMat = new THREE.MeshStandardMaterial({
      map: chaparralTex,
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
    })

    const buildHillMesh = (
      width: number,
      depth: number,
      segX: number,
      segZ: number,
      heightFn: (x: number, z: number) => number,
      colorFn: (x: number, y: number, z: number) => THREE.Color,
    ): THREE.Mesh => {
      const geo = new THREE.PlaneGeometry(width, depth, segX, segZ)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position as THREE.BufferAttribute
      const colors = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        const y = heightFn(x, z)
        pos.setY(i, y)
        const c = colorFn(x, y, z)
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      return new THREE.Mesh(geo, chaparralMat)
    }

    // 3a. Compact Foreground-Left Mount Hollywood Promontory (leaves center-bottom valley wide open!)
    const getObsHillHeight = (wx: number, wz: number): number => {
      const dx = (wx - -25) / 21.5
      const dz = (wz - 16) / 21.5
      const d2 = dx * dx + dz * dz
      const plateau = Math.exp(-Math.pow(d2, 1.65)) * 18.2
      const flatTop = Math.min(plateau, 14.8)
      const slopeNoise = (fbm(wx * 0.08 + 3.1, wz * 0.08 + 1.7, 3) - 0.5) * 1.6 * Math.min(1, d2 * 1.4)
      return -4.2 + flatTop + slopeNoise
    }

    const obsHill = buildHillMesh(
      76,
      68,
      46,
      40,
      (lx, lz) => {
        const base = getObsHillHeight(lx - 25, lz + 16)
        // Smooth skirt edge falloff below basin floor so no hard seam ever shows
        const edge = Math.max(Math.abs(lx) / 38, Math.abs(lz) / 34)
        const skirt = THREE.MathUtils.smoothstep(edge, 0.72, 1.0) * 3.8
        return base - skirt
      },
      (_x, y) => {
        const t = THREE.MathUtils.clamp((y + 4) / 15, 0, 1)
        return new THREE.Color().setRGB(0.72 + t * 0.24, 0.76 + t * 0.2, 0.62 + t * 0.16)
      },
    )
    obsHill.position.set(-25, 0, 16)
    scene.add(obsHill)

    // 3b. Right / Upper-Right Mount Lee Ridge — sculpted broader crest & pulled cleanly behind the valley vista
    const getMountLeeHeight = (wx: number, wz: number): number => {
      // Broad elongated horizontal ridge crest from wx = 20 to 56 around wz = -46
      const along = THREE.MathUtils.clamp((wx - 22) / 34, 0, 1)
      const ridgeCenterZ = THREE.MathUtils.lerp(-49, -41, along)
      const dx = (wx - 38) / 26.5
      const dz = (wz - ridgeCenterZ) / 14.5
      // Broad soft plateau-like ridge across the sign so HOLLYWOOD sits gracefully along the crest
      const ridgeCore = Math.exp(-(Math.pow(dx * dx, 1.15) * 0.75 + dz * dz * 1.55)) * 33.2
      const eastShoulder = Math.exp(-(((wx - 64) / 22) ** 2 + ((wz + 38) / 18) ** 2)) * 23.5
      const undul = (fbm(wx * 0.06 + 9.2, wz * 0.06 + 4.4, 4) - 0.5) * 2.4
      return -5.0 + Math.max(ridgeCore, eastShoulder * 0.92) + undul
    }

    const mountLee = buildHillMesh(
      116,
      66,
      58,
      36,
      (lx, lz) => {
        const base = getMountLeeHeight(lx + 40, lz - 46)
        const edge = Math.max(Math.abs(lx) / 58, Math.abs(lz) / 33)
        const skirt = THREE.MathUtils.smoothstep(edge, 0.72, 1.0) * 3.8
        return base - skirt
      },
      (_x, y) => {
        const t = THREE.MathUtils.clamp((y + 5) / 32, 0, 1)
        return new THREE.Color().setRGB(0.74 + t * 0.24, 0.78 + t * 0.2, 0.62 + t * 0.18)
      },
    )
    mountLee.position.set(40, 0, -46)
    scene.add(mountLee)

    // 3c. Distant Santa Monica / Verdugo Silhouette Hills across far back horizon
    const farHills = buildHillMesh(
      340,
      78,
      64,
      18,
      (x, z) => {
        const ridge = Math.exp(-Math.pow(z / 26, 2))
        const wave =
          Math.sin(x * 0.024 + 0.8) * 8.0 +
          Math.cos(x * 0.048 - 1.2) * 4.5 +
          (fbm(x * 0.03 + 2, z * 0.03 + 7, 3) - 0.5) * 6.5
        const valleyDip = 1 - 0.48 * Math.exp(-Math.pow((x + 6) / 56, 2))
        return -5 + Math.max(0, (16 + wave) * ridge * valleyDip)
      },
      (_x, y) => {
        const t = THREE.MathUtils.clamp((y + 5) / 22, 0, 1)
        return new THREE.Color().setRGB(0.54 + t * 0.24, 0.56 + t * 0.22, 0.65 + t * 0.2)
      },
    )
    farHills.position.set(-8, -1, -148)
    scene.add(farHills)

    // -------------------------------------------------------------------------
    // 4. GRIFFITH OBSERVATORY (Left / Lower-Left Hero Landmark)
    // -------------------------------------------------------------------------
    const obsGroup = new THREE.Group()
    obsGroup.position.set(-23.5, 10.6, 16.0)
    obsGroup.rotation.y = 0.44

    const matLimestone = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xf7f1e6,
      roughness: 0.7,
      metalness: 0.05,
    })
    const matTrim = new THREE.MeshStandardMaterial({
      color: 0xe6dbc8,
      roughness: 0.6,
      metalness: 0.08,
    })
    const matDarkBronze = new THREE.MeshStandardMaterial({
      color: 0x3b322b,
      roughness: 0.45,
      metalness: 0.55,
    })
    const matCopper = new THREE.MeshStandardMaterial({
      map: copperTex,
      roughness: 0.4,
      metalness: 0.48,
      emissive: new THREE.Color(0x163833),
      emissiveIntensity: 0.35,
    })
    const matObsWindow = new THREE.MeshStandardMaterial({
      color: 0xffdf99,
      emissive: new THREE.Color(0xffaa38),
      emissiveIntensity: 1.45,
      roughness: 0.25,
      metalness: 0.1,
    })
    const matPaving = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xd8cbb8,
      roughness: 0.84,
      metalness: 0.03,
    })

    // Terraced Promenade Plinth & Curved Front Apron
    const terraceBase = new THREE.Mesh(new THREE.BoxGeometry(26.6, 2.2, 16.0), matPaving)
    terraceBase.position.set(0, 0.2, 1.8)
    obsGroup.add(terraceBase)

    const frontApron = new THREE.Mesh(
      new THREE.CylinderGeometry(11.2, 12.2, 2.0, 28, 1, false, -Math.PI * 0.5, Math.PI),
      matPaving,
    )
    frontApron.rotation.y = Math.PI
    frontApron.position.set(0, 0.1, 8.0)
    obsGroup.add(frontApron)

    // Continuous Art Deco Balustrades + Coping Rails
    for (const bx of [-12.4, 12.4]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.05, 15.6), matTrim)
      sideWall.position.set(bx, 1.65, 1.8)
      obsGroup.add(sideWall)
    }
    const balPts: THREE.Vector3[] = []
    for (let i = -5; i <= 5; i++) {
      const ang = (i / 5) * 1.18
      const px = Math.sin(ang) * 10.9
      const pz = 7.9 + Math.cos(ang) * 10.9 * 0.48
      balPts.push(new THREE.Vector3(px, 2.05, pz))
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.08, 0.42), matTrim)
      post.position.set(px, 1.6, pz)
      obsGroup.add(post)
    }
    // Connecting stone balustrade rail between posts
    for (let i = 0; i < balPts.length - 1; i++) {
      const a = balPts[i]
      const b = balPts[i + 1]
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
      const len = a.distanceTo(b)
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.12, 0.2, 0.34), matTrim)
      topRail.position.copy(mid)
      topRail.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
      const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(len + 0.06, 0.72, 0.24), matLimestone)
      lowerWall.position.set(mid.x, 1.56, mid.z)
      lowerWall.rotation.y = topRail.rotation.y
      obsGroup.add(topRail, lowerWall)
    }

    // Central Rotunda Drum + Iconic Large Planetarium Dome
    const centralBase = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.4, 4.8, 28), matLimestone)
    centralBase.position.set(0, 3.6, -0.5)
    obsGroup.add(centralBase)

    const centralCornice = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.2, 0.55, 28), matTrim)
    centralCornice.position.set(0, 6.1, -0.5)
    const centralBelt = new THREE.Mesh(new THREE.CylinderGeometry(5.35, 5.35, 0.26, 28), matDarkBronze)
    centralBelt.position.set(0, 5.75, -0.5)
    obsGroup.add(centralCornice, centralBelt)

    const centralDome = new THREE.Mesh(
      new THREE.SphereGeometry(4.95, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
      matCopper,
    )
    centralDome.position.set(0, 6.2, -0.5)
    obsGroup.add(centralDome)

    const centralFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.42, 0.9, 12), matDarkBronze)
    centralFinial.position.set(0, 11.25, -0.5)
    obsGroup.add(centralFinial)

    // Main Art Deco Horizontal Wings with Stepped Cornices & Relief Bands
    const mainWing = new THREE.Mesh(new THREE.BoxGeometry(22.2, 4.1, 6.2), matLimestone)
    mainWing.position.set(0, 3.3, 0.4)
    const wingRoofParapet = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.46, 6.7), matTrim)
    wingRoofParapet.position.set(0, 5.45, 0.4)
    const wingUpperStep = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.24, 6.45), matLimestone)
    wingUpperStep.position.set(0, 5.76, 0.4)
    const wingFrieze = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.18, 6.36), matDarkBronze)
    wingFrieze.position.set(0, 5.05, 0.4)
    const wingPlinthBand = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.35, 6.42), matTrim)
    wingPlinthBand.position.set(0, 1.45, 0.4)
    obsGroup.add(mainWing, wingRoofParapet, wingUpperStep, wingFrieze, wingPlinthBand)

    // Stepped Art Deco Entrance Pavilion & Colonnade
    const entryBlock = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.9, 3.4), matLimestone)
    entryBlock.position.set(0, 3.7, 3.8)
    const entrySteppedTop = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 3.1), matTrim)
    entrySteppedTop.position.set(0, 6.45, 3.8)
    const entryCrown = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.42, 2.7), matLimestone)
    entryCrown.position.set(0, 7.05, 3.8)
    const entryFrieze = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.24, 3.52), matDarkBronze)
    entryFrieze.position.set(0, 5.5, 3.8)
    obsGroup.add(entryBlock, entrySteppedTop, entryCrown, entryFrieze)

    // Grand entrance bronze-framed glowing portal with crisp Art Deco mullions
    const entryPortalFrame = new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.3, 0.35), matDarkBronze)
    entryPortalFrame.position.set(0, 2.95, 5.48)
    const entryPortalGlass = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.75, 0.38), matObsWindow)
    entryPortalGlass.position.set(0, 2.9, 5.5)
    obsGroup.add(entryPortalFrame, entryPortalGlass)
    // Vertical & horizontal bronze mullions on entrance portal
    for (const mx of [-0.72, 0, 0.72]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.85, 0.44), matDarkBronze)
      m.position.set(mx, 2.9, 5.52)
      obsGroup.add(m)
    }
    for (const my of [2.4, 3.45]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.09, 0.44), matDarkBronze)
      m.position.set(0, my, 5.52)
      obsGroup.add(m)
    }

    // Fluted Art Deco Pilasters flanking entrance
    for (const px of [-2.85, -2.05, 2.05, 2.85]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.9, 0.45), matTrim)
      pilaster.position.set(px, 3.7, 5.55)
      obsGroup.add(pilaster)
    }

    // Two Flanking Telescope Domes (East & West)
    for (const side of [-1, 1]) {
      const dx = side * 9.8
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.85, 4.4, 22), matLimestone)
      tower.position.set(dx, 3.45, 0.8)
      const cornice = new THREE.Mesh(new THREE.CylinderGeometry(2.92, 2.75, 0.45, 22), matTrim)
      cornice.position.set(dx, 5.72, 0.8)
      const sideDome = new THREE.Mesh(
        new THREE.SphereGeometry(2.55, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
        matCopper,
      )
      sideDome.position.set(dx, 5.85, 0.8)
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.45, 2.55), matDarkBronze)
      slit.position.set(dx, 7.1, 1.45)
      slit.rotation.x = -0.25
      obsGroup.add(tower, cornice, sideDome, slit)
    }

    // Warm-Lit Arched Art Deco Windows with recessed frames & bronze mullions
    const windowXs = [-7.1, -5.5, -4.1, 4.1, 5.5, 7.1]
    for (const wx of windowXs) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.16, 0.38), matTrim)
      sill.position.set(wx, 2.22, 3.58)
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.24, 0.24), matDarkBronze)
      frame.position.set(wx, 3.35, 3.52)
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.96, 0.28), matObsWindow)
      pane.position.set(wx, 3.35, 3.54)
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.28, 12), matObsWindow)
      arch.rotation.x = Math.PI / 2
      arch.position.set(wx, 4.3, 3.54)
      // Crisp bronze vertical + horizontal window mullions
      const vMullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.32, 0.34), matDarkBronze)
      vMullion.position.set(wx, 3.5, 3.56)
      const hMullion1 = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.34), matDarkBronze)
      hMullion1.position.set(wx, 3.25, 3.56)
      const hMullion2 = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.34), matDarkBronze)
      hMullion2.position.set(wx, 4.02, 3.56)
      obsGroup.add(sill, frame, pane, arch, vMullion, hMullion1, hMullion2)
    }

    // Astronomers Monument Obelisk positioned cleanly on front apron without blocking doorway
    const obeliskBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 0.65, 6), matTrim)
    obeliskBase.position.set(2.4, 1.55, 9.8)
    const obeliskShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, 3.6, 6), matLimestone)
    obeliskShaft.position.set(2.4, 3.65, 9.8)
    const armillarySphere = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 16), matDarkBronze)
    armillarySphere.position.set(2.4, 5.75, 9.8)
    armillarySphere.rotation.y = 0.5
    obsGroup.add(obeliskBase, obeliskShaft, armillarySphere)

    // Warm Terrace Art Deco Globe Lamp Posts + Additive Glow Sprites
    const lampGlowSprites: THREE.Sprite[] = []
    const lampPositions: Array<[number, number, number]> = [
      [-10.2, 1.3, 6.2],
      [-6.8, 1.3, 9.1],
      [-3.1, 1.3, 10.4],
      [3.6, 1.3, 10.3],
      [6.8, 1.3, 9.1],
      [10.2, 1.3, 6.2],
    ]
    const matLampGlobe = new THREE.MeshBasicMaterial({ color: 0xfff0c2 })
    for (const [lx, ly, lz] of lampPositions) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.3, 8), matDarkBronze)
      pole.position.set(lx, ly + 1.15, lz)
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), matLampGlobe)
      globe.position.set(lx, ly + 2.4, lz)
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      glow.position.set(lx, ly + 2.4, lz)
      glow.scale.set(3.4, 3.4, 1)
      lampGlowSprites.push(glow)
      obsGroup.add(pole, globe, glow)
    }

    const domeHalos: Array<[number, number, number, number]> = [
      [0, 5.2, 5.8, 9.5],
      [0, 8.2, 0.2, 13.5],
      [-9.8, 6.4, 1.2, 7.2],
      [9.8, 6.4, 1.2, 7.2],
    ]
    for (const [hx, hy, hz, hs] of domeHalos) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xffcc88,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      sp.position.set(hx, hy, hz)
      sp.scale.set(hs, hs * 0.72, 1)
      lampGlowSprites.push(sp)
      obsGroup.add(sp)
    }

    scene.add(obsGroup)

    // -------------------------------------------------------------------------
    // 5. HOLLYWOOD SIGN ON MOUNT LEE (Right / Upper-Right Hero Landmark)
    // -------------------------------------------------------------------------
    const signGroup = new THREE.Group()
    const matSignWhite = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff1d6),
      emissiveIntensity: 0.95,
      roughness: 0.36,
      metalness: 0.05,
    })
    const matSignTruss = new THREE.MeshStandardMaterial({
      color: 0x5c636e,
      roughness: 0.75,
      metalness: 0.45,
    })

    // Additive warm uplight cone shader for each HOLLYWOOD letter base
    const signBeamUniforms = {
      uOpacity: { value: 0.38 },
      uColor: { value: new THREE.Color(0xffdfa6) },
    }
    const signBeamMat = new THREE.ShaderMaterial({
      uniforms: signBeamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(vNormalView, vViewDir)), 1.35);
          float along = smoothstep(0.0, 0.16, vUv.y) * pow(1.0 - vUv.y, 1.3);
          gl_FragColor = vec4(uColor, edge * along * uOpacity);
        }
      `,
    })
    const signBeamGeo = new THREE.ConeGeometry(2.15, 7.6, 12, 1, true)
    signBeamGeo.rotateX(Math.PI)
    signBeamGeo.translate(0, 3.8, 0)

    const letters = 'HOLLYWOOD'.split('')
    const signUplights: THREE.Sprite[] = []
    letters.forEach((ch, idx) => {
      const u = idx / (letters.length - 1)
      const wx = THREE.MathUtils.lerp(20.5, 55.5, u)
      const wz = THREE.MathUtils.lerp(-47.5, -39.5, u) + Math.sin(u * Math.PI) * 1.8
      const groundY = getMountLeeHeight(wx, wz)
      // Gentle, natural Hollywood Hills crest contour
      const wy = Math.max(groundY + 2.35, 25.0 + Math.sin(u * Math.PI) * 2.8)

      const letterMesh = buildHollywoodLetter(ch, matSignWhite, matSignTruss)
      letterMesh.position.set(wx, wy, wz)
      letterMesh.rotation.y = -0.3 + (u - 0.5) * 0.12
      letterMesh.scale.setScalar(0.98)
      signGroup.add(letterMesh)

      // Soft warm uplight glow sprite at letter base
      const uplight = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: warmGlowTex,
          color: 0xffe4b5,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
      uplight.position.set(wx, wy - 1.5, wz + 0.95)
      uplight.scale.set(5.4, 3.8, 1)
      signUplights.push(uplight)
      signGroup.add(uplight)

      // Tapered upward architectural spotlight cone washing the letter face
      const beam = new THREE.Mesh(signBeamGeo, signBeamMat)
      beam.position.set(wx, wy - 2.6, wz + 1.25)
      beam.rotation.x = -0.22
      signGroup.add(beam)
    })
    scene.add(signGroup)

    // -------------------------------------------------------------------------
    // 6. CALIFORNIA FLORA: INSTANCED CHAPARRAL SHRUBS, CYPRESSES & PALMS
    // -------------------------------------------------------------------------
    const floraRnd = mulberry32(310)
    const matCypressDark = new THREE.MeshStandardMaterial({ color: 0x2a4a31, roughness: 0.86 })
    const matCypressMid = new THREE.MeshStandardMaterial({ color: 0x385e3c, roughness: 0.86 })
    const matShrubInstanced = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })
    const shrubColors = [
      new THREE.Color(0x526b40), // coastal sage
      new THREE.Color(0x677c49), // sunlit olive chaparral
      new THREE.Color(0x455c38), // hillside scrub oak
    ]
    const matPalmTrunk = new THREE.MeshStandardMaterial({ color: 0x564332, roughness: 0.9 })
    const matPalmFrond = new THREE.MeshStandardMaterial({
      color: 0x2f5434,
      roughness: 0.8,
      side: THREE.DoubleSide,
    })

    const addCypress = (x: number, y: number, z: number, scale = 1) => {
      const g = new THREE.Group()
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.4, 6), matPalmTrunk)
      trunk.position.y = 0.7
      const matC = floraRnd() > 0.45 ? matCypressDark : matCypressMid
      const lower = new THREE.Mesh(new THREE.ConeGeometry(0.86, 4.6, 8), matC)
      lower.position.y = 3.1
      const mid = new THREE.Mesh(new THREE.ConeGeometry(0.7, 4.0, 8), matC)
      mid.position.y = 4.6
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.44, 2.8, 8), matC)
      tip.position.y = 6.0
      g.add(trunk, lower, mid, tip)
      g.position.set(x, y, z)
      g.scale.set(scale, scale * (0.9 + floraRnd() * 0.4), scale)
      scene.add(g)
    }

    // Collect instanced shrub puffs (1 single draw call for all organic multi-lobed chaparral bushes!)
    const shrubMatrices: THREE.Matrix4[] = []
    const shrubInstanceColors: THREE.Color[] = []
    const dummyObj = new THREE.Object3D()

    const pushChaparralCluster = (x: number, y: number, z: number, scale = 1) => {
      const col = shrubColors[Math.floor(floraRnd() * shrubColors.length)]
      const lobes = 3 + Math.floor(floraRnd() * 3)
      for (let l = 0; l < lobes; l++) {
        const ang = (l / lobes) * Math.PI * 2 + floraRnd() * 0.6
        const dist = l === 0 ? 0 : (0.45 + floraRnd() * 0.42) * scale
        const r = (l === 0 ? 0.82 : 0.48 + floraRnd() * 0.34) * scale
        dummyObj.position.set(
          x + Math.cos(ang) * dist,
          y - 0.18 + r * 0.46 + (l === 0 ? 0.1 : 0),
          z + Math.sin(ang) * dist,
        )
        dummyObj.scale.set(
          r * (1.0 + floraRnd() * 0.28),
          r * (0.76 + floraRnd() * 0.24),
          r * (1.0 + floraRnd() * 0.28),
        )
        dummyObj.rotation.set(floraRnd() * 1.2, floraRnd() * Math.PI, floraRnd() * 0.6)
        dummyObj.updateMatrix()
        shrubMatrices.push(dummyObj.matrix.clone())
        shrubInstanceColors.push(col)
      }
    }

    // Collect instanced palm frond blades (1 single draw call for all 4 foreground palms!)
    const frondMatrices: THREE.Matrix4[] = []
    const palmRoot = new THREE.Object3D()
    const palmBranch = new THREE.Object3D()
    const palmBlade = new THREE.Object3D()
    palmRoot.add(palmBranch)
    palmBranch.add(palmBlade)

    const addCaliforniaPalm = (x: number, y: number, z: number, height: number, leanX: number, leanZ: number) => {
      const g = new THREE.Group()
      const segs = 8
      let cx = 0
      let cy = 0
      let cz = 0
      for (let i = 0; i < segs; i++) {
        const t = i / segs
        const segH = height / segs
        const rBot = 0.42 * (1 - t * 0.45)
        const rTop = 0.42 * (1 - (t + 1 / segs) * 0.45)
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH + 0.16, 7), matPalmTrunk)
        const nx = cx + leanX * t * 0.44
        const nz = cz + leanZ * t * 0.44
        seg.position.set((cx + nx) * 0.5, cy + segH * 0.5, (cz + nz) * 0.5)
        seg.rotation.z = -(nx - cx) / segH
        seg.rotation.x = (nz - cz) / segH
        g.add(seg)
        cx = nx
        cy += segH
        cz = nz
      }
      g.position.set(x, y, z)
      scene.add(g)

      palmRoot.position.set(x + cx, y + cy, z + cz)
      const frondCount = 13
      for (let f = 0; f < frondCount; f++) {
        const ang = (f / frondCount) * Math.PI * 2 + (floraRnd() - 0.5) * 0.18
        const arch = 0.22 + (f % 3) * 0.24
        palmBranch.rotation.set(0, ang, 0)

        palmBlade.position.set(2.0, Math.sin(arch) * 0.85, 0)
        palmBlade.rotation.set(0, 0, -Math.PI * 0.5 + arch)
        palmBlade.scale.set(0.32 * 0.76, 4.4, 0.92 * 0.76)
        palmRoot.updateMatrixWorld(true)
        frondMatrices.push(palmBlade.matrixWorld.clone())

        palmBlade.position.set(4.3, Math.sin(arch) * 0.72 - 0.5, 0)
        palmBlade.rotation.set(0, 0, -Math.PI * 0.5 - 0.38)
        palmBlade.scale.set(0.28 * 0.5, 2.8, 0.78 * 0.5)
        palmRoot.updateMatrixWorld(true)
        frondMatrices.push(palmBlade.matrixWorld.clone())
      }
    }

    // Cypress clusters flanking Griffith Observatory & Mount Lee ridges
    const cypressSpots: Array<[number, number, number, number]> = [
      [-37.5, getObsHillHeight(-37.5, 13), 13, 1.35],
      [-35.5, getObsHillHeight(-35.5, 18), 18, 1.1],
      [-39.2, getObsHillHeight(-39.2, 21), 21, 1.3],
      [-11.0, getObsHillHeight(-11.0, 10), 10, 1.15],
      [-9.2, getObsHillHeight(-9.2, 14), 14, 0.95],
      [-30.0, getObsHillHeight(-30.0, 6), 6, 1.2],
      [-16.5, getObsHillHeight(-16.5, 4), 4, 1.05],
      [15.5, getMountLeeHeight(15.5, -42), -42, 1.15],
      [18.2, getMountLeeHeight(18.2, -39), -39, 0.95],
      [58.5, getMountLeeHeight(58.5, -36), -36, 1.25],
      [61.5, getMountLeeHeight(61.5, -39), -39, 1.05],
    ]
    for (const [x, y, z, s] of cypressSpots) addCypress(x, y, z, s)

    // Organic multi-lobed chaparral shrubs dotting the Observatory slope & Mount Lee (kept clear of HOLLYWOOD letters!)
    for (let i = 0; i < 40; i++) {
      if (i < 16) {
        const sx = -40 + floraRnd() * 30
        const sz = 4 + floraRnd() * 26
        if (Math.hypot(sx + 23.5, sz - 16) < 12.8) continue
        const sy = getObsHillHeight(sx, sz)
        if (sy < 0.5) continue
        pushChaparralCluster(sx, sy, sz, 0.78 + floraRnd() * 0.72)
      } else {
        const sx = 17 + floraRnd() * 44
        const sz = -52 + floraRnd() * 20
        // Keep clear of the HOLLYWOOD sign corridor so NO shrub ever overlaps any letter!
        const signU = THREE.MathUtils.clamp((sx - 20.5) / 35.0, 0, 1)
        const signZ = THREE.MathUtils.lerp(-47.5, -39.5, signU) + Math.sin(signU * Math.PI) * 1.8
        if (sx >= 18 && sx <= 58 && Math.abs(sz - signZ) < 6.8) continue
        const sy = getMountLeeHeight(sx, sz)
        if (sy < 3.5 || sy > 21.5) continue
        pushChaparralCluster(sx, sy, sz, 0.9 + floraRnd() * 0.8)
      }
    }

    if (shrubMatrices.length > 0) {
      const shrubInstMesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1.0, 1),
        matShrubInstanced,
        shrubMatrices.length,
      )
      for (let i = 0; i < shrubMatrices.length; i++) {
        shrubInstMesh.setMatrixAt(i, shrubMatrices[i])
        shrubInstMesh.setColorAt(i, shrubInstanceColors[i])
      }
      shrubInstMesh.instanceMatrix.needsUpdate = true
      if (shrubInstMesh.instanceColor) shrubInstMesh.instanceColor.needsUpdate = true
      scene.add(shrubInstMesh)
    }

    // Iconic California Fan Palms visibly framing the extreme left & right 1920x1080 edges
    addCaliforniaPalm(-28.5, 2.5, 46.5, 19.5, 2.2, -0.4)
    addCaliforniaPalm(-32.0, 1.0, 42.0, 17.5, 2.8, 0.3)
    addCaliforniaPalm(25.5, 0.0, 45.5, 20.5, -2.5, -0.4)
    addCaliforniaPalm(29.8, -1.2, 41.5, 18.2, -2.1, 0.5)

    if (frondMatrices.length > 0) {
      const frondInstMesh = new THREE.InstancedMesh(
        new THREE.ConeGeometry(1.0, 1.0, 4),
        matPalmFrond,
        frondMatrices.length,
      )
      for (let i = 0; i < frondMatrices.length; i++) {
        frondInstMesh.setMatrixAt(i, frondMatrices[i])
      }
      frondInstMesh.instanceMatrix.needsUpdate = true
      scene.add(frondInstMesh)
    }

    // -------------------------------------------------------------------------
    // 7. SWEEPING TWINKLING LA BASIN VALLEY CITY LIGHTS (Wide-Open Vista!)
    // -------------------------------------------------------------------------
    const CITY_COUNT = isAndroid ? 2600 : 4800
    const cityRnd = mulberry32(213)
    const cityPos = new Float32Array(CITY_COUNT * 3)
    const cityCol = new Float32Array(CITY_COUNT * 3)
    const cityPhase = new Float32Array(CITY_COUNT)
    const citySize = new Float32Array(CITY_COUNT)

    const cityPalette = [
      0xffd07b, // Warm gold streetlight
      0xffaa4c, // Amber sodium vapor
      0xfff3d4, // Crisp warm white
      0xff6b52, // Ruby taillight / boulevard neon
      0x99d0ff, // Occasional cool downtown LED
    ]

    for (let i = 0; i < CITY_COUNT; i++) {
      let cx = 0
      let cz = 0
      const mode = cityRnd()
      if (mode < 0.58) {
        // Structured LA grid boulevards sweeping right through the open center-right valley!
        const onHorizontal = cityRnd() < 0.55
        if (onHorizontal) {
          const avenue = Math.floor(cityRnd() * 22)
          cz = 8 - avenue * 5.6 + (cityRnd() - 0.5) * 0.85
          cx = -25 + cityRnd() * 145
        } else {
          const street = Math.floor(cityRnd() * 24)
          cx = -18 + street * 6.4 + (cityRnd() - 0.5) * 0.85
          cz = 10 - cityRnd() * 120
        }
      } else if (mode < 0.84) {
        // Organic glowing Hollywood / Silver Lake / Los Feliz basin clusters
        cx = -22 + cityRnd() * 135
        cz = 12 - cityRnd() * 125
      } else {
        // Downtown LA skyline cluster glowing in the center-left distant valley
        cx = -8 + (cityRnd() - 0.5) * 32
        cz = -62 - cityRnd() * 44
      }

      // Keep valley lights cleanly out of the foreground Observatory hill & Mount Lee core
      if (cx < -5 && cz > -4) {
        cx += 26
      }
      if (cx > 15 && cz > -62 && cz < -30) {
        cz += 34
      }

      // Gentle upward horizon slope so the sweeping LA Basin carpet is lush and visible from camera!
      const distSlope = THREE.MathUtils.clamp((-cz + 12) / 130, 0, 1) * 5.2
      const cy = -2.2 + distSlope + (mode >= 0.84 ? cityRnd() * 4.4 : (cityRnd() - 0.5) * 0.65)
      cityPos[i * 3] = cx
      cityPos[i * 3 + 1] = cy
      cityPos[i * 3 + 2] = cz

      const cHex =
        mode >= 0.84 && cityRnd() < 0.38
          ? 0xfff0cc
          : cityPalette[Math.floor(Math.pow(cityRnd(), 1.35) * cityPalette.length)]
      tmpColor.setHex(cHex)
      const bright = 0.7 + cityRnd() * 0.45
      cityCol[i * 3] = tmpColor.r * bright
      cityCol[i * 3 + 1] = tmpColor.g * bright
      cityCol[i * 3 + 2] = tmpColor.b * bright

      cityPhase[i] = cityRnd() * Math.PI * 2
      citySize[i] = (mode >= 0.84 ? 2.6 : 1.9) + cityRnd() * 2.2
    }

    const cityGeo = new THREE.BufferGeometry()
    cityGeo.setAttribute('position', new THREE.BufferAttribute(cityPos, 3))
    cityGeo.setAttribute('color', new THREE.BufferAttribute(cityCol, 3))
    cityGeo.setAttribute('aPhase', new THREE.BufferAttribute(cityPhase, 1))
    cityGeo.setAttribute('aSize', new THREE.BufferAttribute(citySize, 1))

    const cityUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uMap: { value: sparkTex },
    }
    const cityMat = new THREE.ShaderMaterial({
      uniforms: cityUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aPhase;
        attribute float aSize;
        attribute vec3 color;
        uniform float uTime;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = color;
          vTwinkle = 0.68 + 0.32 * sin(uTime * 2.2 + aPhase);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (220.0 / max(14.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * uOpacity * vTwinkle;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vColor * tex.rgb * 1.4, alpha);
        }
      `,
    })
    scene.add(new THREE.Points(cityGeo, cityMat))

    // Softly sunk LA Basin valley floor well below hill skirts (zero hard rectangular seams!)
    const valleyFloorMat = new THREE.MeshStandardMaterial({
      color: 0x1e132b,
      roughness: 0.95,
      metalness: 0.0,
    })
    const valleyFloor = new THREE.Mesh(new THREE.PlaneGeometry(520, 380), valleyFloorMat)
    valleyFloor.rotation.x = -Math.PI / 2
    valleyFloor.position.set(0, -6.2, -45)
    scene.add(valleyFloor)

    // -------------------------------------------------------------------------
    // 8. HOLLYWOOD-PREMIERE SWEEPING SEARCHLIGHT BEAMS (Additive Soft Cones)
    // -------------------------------------------------------------------------
    const searchlightUniforms = {
      uOpacity: { value: 0.32 },
      uColor: { value: new THREE.Color(0xfff0cc) },
    }
    const searchlightMat = new THREE.ShaderMaterial({
      uniforms: searchlightUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(vNormalView, vViewDir)), 1.75);
          float along = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.55);
          float alpha = edge * along * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })

    const beamGeo = new THREE.ConeGeometry(6.8, 122, 20, 1, true)
    beamGeo.rotateX(Math.PI)
    beamGeo.translate(0, 61, 0)

    const searchlightConfigs = [
      { pos: [-16, -2, -54], baseZ: -0.26, ampZ: 0.36, speed: 0.42, phase: 0.0 },
      { pos: [0, -2, -62], baseZ: 0.14, ampZ: 0.42, speed: 0.36, phase: 1.8 },
      { pos: [16, -2, -56], baseZ: -0.2, ampZ: 0.4, speed: 0.48, phase: 3.1 },
      { pos: [38, 4, -56], baseZ: 0.24, ampZ: 0.34, speed: 0.39, phase: 4.5 },
    ]
    const searchlights = searchlightConfigs.map((cfg) => {
      const m = new THREE.Mesh(beamGeo, searchlightMat)
      m.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2])
      scene.add(m)
      return { mesh: m, ...cfg }
    })

    // -------------------------------------------------------------------------
    // 9. 3D PIXAR-STYLE CELEBRATION FIREWORKS (Night & Dusk ONLY — Off in Day!)
    // -------------------------------------------------------------------------
    interface FireworkSlot {
      points: THREE.Points
      geo: THREE.BufferGeometry
      mat: THREE.PointsMaterial
      flash: THREE.Sprite
      flashMat: THREE.SpriteMaterial
      baseVel: Float32Array
      origin: THREE.Vector3
      age: number
      duration: number
      delay: number
    }

    const FW_SLOTS = isAndroid ? 4 : 6
    const FW_PARTICLES = isAndroid ? 80 : 120
    const fwRnd = mulberry32(2027)
    const fireworks: FireworkSlot[] = []

    const fwAnchors: Array<[number, number, number]> = [
      [-16, 48, -72],
      [10, 52, -82],
      [36, 54, -68],
      [-2, 44, -92],
      [24, 46, -78],
      [-28, 42, -68],
    ]

    const resetFirework = (fw: FireworkSlot, slotIdx: number, immediate = false) => {
      const anchor = fwAnchors[(slotIdx + Math.floor(fwRnd() * fwAnchors.length)) % fwAnchors.length]
      fw.origin.set(
        anchor[0] + (fwRnd() - 0.5) * 14,
        anchor[1] + (fwRnd() - 0.5) * 10,
        anchor[2] + (fwRnd() - 0.5) * 12,
      )
      fw.age = immediate ? fwRnd() * 1.4 : 0
      fw.duration = 2.6 + fwRnd() * 1.1
      fw.delay = immediate ? 0 : 0.35 + fwRnd() * 1.35

      const pal = FIREWORK_PALETTES[Math.floor(fwRnd() * FIREWORK_PALETTES.length)]
      const posAttr = fw.geo.attributes.position as THREE.BufferAttribute
      const colAttr = fw.geo.attributes.color as THREE.BufferAttribute
      const burstRadius = 13.0 + fwRnd() * 7.0

      for (let i = 0; i < FW_PARTICLES; i++) {
        const u = fwRnd()
        const v = fwRnd()
        const theta = u * Math.PI * 2
        const phi = Math.acos(2 * v - 1)
        const shell = i < FW_PARTICLES * 0.3 ? 0.56 : 1.0
        const spd = burstRadius * shell * (0.8 + fwRnd() * 0.3)
        fw.baseVel[i * 3] = Math.sin(phi) * Math.cos(theta) * spd
        fw.baseVel[i * 3 + 1] = Math.cos(phi) * spd
        fw.baseVel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd

        posAttr.setXYZ(i, fw.origin.x, fw.origin.y, fw.origin.z)
        tmpColor.setHex(pal[i % pal.length])
        colAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b)
      }
      posAttr.needsUpdate = true
      colAttr.needsUpdate = true
      fw.flash.position.copy(fw.origin)
      fw.flashMat.color.setHex(pal[0])
    }

    for (let s = 0; s < FW_SLOTS; s++) {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 3), 3))
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FW_PARTICLES * 3), 3))
      const mat = new THREE.PointsMaterial({
        size: 2.7,
        map: sparkTex,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const points = new THREE.Points(geo, mat)
      scene.add(points)

      const flashMat = new THREE.SpriteMaterial({
        map: warmGlowTex,
        color: 0xffdf80,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
      const flash = new THREE.Sprite(flashMat)
      flash.scale.set(22, 22, 1)
      scene.add(flash)

      const fw: FireworkSlot = {
        points,
        geo,
        mat,
        flash,
        flashMat,
        baseVel: new Float32Array(FW_PARTICLES * 3),
        origin: new THREE.Vector3(),
        age: 0,
        duration: 2.8,
        delay: 0,
      }
      resetFirework(fw, s, s < 3)
      fireworks.push(fw)
    }

    // -------------------------------------------------------------------------
    // 10. THEME APPLICATION (Night / Dusk / Dawn / Day)
    // -------------------------------------------------------------------------
    let currentFireworkWeight = 1.0
    const applyTheme = (p: SkyPhase) => {
      const key: 'night' | 'dusk' | 'day' =
        p === 'night' ? 'night' : p === 'dusk' || p === 'dawn' ? 'dusk' : 'day'
      const th = THEMES[key]

      skyUniforms.uTopColor.value.setHex(th.skyTop)
      skyUniforms.uMidColor.value.setHex(th.skyMid)
      skyUniforms.uHorizonColor.value.setHex(th.skyHorizon)
      skyUniforms.uHorizonGlow.value.setHex(th.horizonGlow)

      fog.color.setHex(th.fog)
      fog.density = th.fogDensity

      keyLight.color.setHex(th.keyColor)
      keyLight.intensity = th.keyIntensity
      fillLight.color.setHex(th.fillColor)
      fillLight.intensity = th.fillIntensity
      rimLight.color.setHex(th.rimColor)
      rimLight.intensity = th.rimIntensity
      hemiLight.color.setHex(th.hemiSky)
      hemiLight.groundColor.setHex(th.hemiGround)
      hemiLight.intensity = th.hemiIntensity

      obsWarmLight.intensity = th.isDay ? 2 : 26
      signWarmLight.intensity = th.isDay ? 4 : 34

      starMat.opacity = th.starOpacity
      cityUniforms.uOpacity.value = th.cityOpacity
      searchlightUniforms.uOpacity.value = th.searchlightOpacity
      signBeamUniforms.uOpacity.value = th.isDay ? 0.0 : 0.38
      // Strictly disable fireworks during broad daylight!
      currentFireworkWeight = th.isDay ? 0.0 : th.fireworkWeight

      matObsWindow.emissiveIntensity = th.windowEmissive
      matSignWhite.emissiveIntensity = th.signEmissive
      matCopper.emissiveIntensity = th.isDay ? 0.08 : 0.35

      for (const sp of lampGlowSprites) {
        ;(sp.material as THREE.SpriteMaterial).opacity = th.lampOpacity * (sp.scale.x > 6 ? 0.45 : 1)
      }
      for (const sp of signUplights) {
        ;(sp.material as THREE.SpriteMaterial).opacity = th.isDay ? 0.0 : th.lampOpacity * 0.65
      }

      cloudMat.opacity = th.cloudOpacity
      cloudMat.color.setHex(th.cloudColor)

      celestialCoreMat.opacity = th.celestialOpacity
      celestialHaloMat.opacity = th.isDay ? 0.55 : th.celestialOpacity * 0.38
      celestialHaloMat.color.setHex(th.isDay ? 0xffe6a3 : 0xdcc8ff)
      valleyFloorMat.color.setHex(th.isDay ? 0x73856d : key === 'dusk' ? 0x321d38 : 0x1b1228)
    }
    applyThemeRef.current = applyTheme
    applyTheme(phase)

    // -------------------------------------------------------------------------
    // 11. RESIZE OBSERVER (Cached Dimensions — ZERO Layout Thrashing in rAF)
    // -------------------------------------------------------------------------
    let cachedW = initW
    let cachedH = initH
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth
      const h = Math.max(1, container.clientHeight || window.innerHeight)
      if (w === cachedW && h === cachedH) return
      cachedW = w
      cachedH = h
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null
    ro?.observe(container)
    window.addEventListener('resize', handleResize)

    // -------------------------------------------------------------------------
    // 12. CINEMATIC PIXAR CAMERA DRIFT & ANIMATION LOOP (~14s scene cycle)
    // -------------------------------------------------------------------------
    const SCENE_DURATION = 14.0
    let elapsed = 0
    let hasCompleted = false
    let lastNow = performance.now()
    let rafId = 0
    let destroyed = false

    const camStart = new THREE.Vector3(-7.5, 22.8, 74.5)
    const camEnd = new THREE.Vector3(5.5, 25.4, 67.5)
    const lookStart = new THREE.Vector3(2.5, 16.0, -22.0)
    const lookEnd = new THREE.Vector3(5.5, 17.5, -26.0)
    const tmpLook = new THREE.Vector3()

    const tick = (now: number) => {
      if (destroyed || pausedRef.current) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
      lastNow = now
      elapsed += dt

      skyUniforms.uTime.value = elapsed
      cityUniforms.uTime.value = elapsed

      const rawU = Math.min(1, elapsed / SCENE_DURATION)
      const smoothU = rawU * rawU * (3 - 2 * rawU)
      const hoverX = Math.sin(elapsed * 0.25) * 0.75
      const hoverY = Math.cos(elapsed * 0.2) * 0.32
      camera.position.lerpVectors(camStart, camEnd, smoothU)
      camera.position.x += hoverX
      camera.position.y += hoverY
      tmpLook.lerpVectors(lookStart, lookEnd, smoothU)
      camera.lookAt(tmpLook)

      if (!hasCompleted && elapsed >= SCENE_DURATION) {
        hasCompleted = true
        onSceneCompleteRef.current?.()
      }

      for (const c of clouds) {
        c.sprite.position.x += c.speed * dt
        if (c.sprite.position.x > 220) c.sprite.position.x = -220
      }

      for (const sl of searchlights) {
        sl.mesh.rotation.z = sl.baseZ + Math.sin(elapsed * sl.speed + sl.phase) * sl.ampZ
        sl.mesh.rotation.x = 0.08 + Math.cos(elapsed * sl.speed * 0.7 + sl.phase) * 0.07
      }

      const fwBoost = isNewYearsDayRef.current ? 1.15 : 1.0
      const fwVis = Math.min(1, currentFireworkWeight * fwBoost)
      for (let s = 0; s < fireworks.length; s++) {
        const fw = fireworks[s]
        if (fwVis <= 0.01) {
          fw.mat.opacity = 0
          fw.flashMat.opacity = 0
          fw.points.visible = false
          fw.flash.visible = false
          continue
        }
        fw.points.visible = true
        fw.flash.visible = true
        if (fw.delay > 0) {
          fw.delay -= dt
          fw.mat.opacity = 0
          fw.flashMat.opacity = 0
          continue
        }
        fw.age += dt
        if (fw.age >= fw.duration) {
          resetFirework(fw, s, false)
          continue
        }
        const f = fw.age / fw.duration
        const drag = 1 - Math.exp(-fw.age * 2.15)
        const grav = 0.5 * 3.8 * fw.age * fw.age
        const posAttr = fw.geo.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < FW_PARTICLES; i++) {
          const vx = fw.baseVel[i * 3]
          const vy = fw.baseVel[i * 3 + 1]
          const vz = fw.baseVel[i * 3 + 2]
          posAttr.setXYZ(
            i,
            fw.origin.x + vx * drag,
            fw.origin.y + vy * drag - grav,
            fw.origin.z + vz * drag,
          )
        }
        posAttr.needsUpdate = true

        const fadeIn = Math.min(1, f * 9.0)
        const fadeOut = Math.pow(1 - f, 1.45)
        const twinkle = 0.85 + 0.15 * Math.sin(elapsed * 18 + s * 2.3)
        fw.mat.opacity = fadeIn * fadeOut * twinkle * fwVis

        const flashAmt = Math.max(0, 1 - f * 5.2)
        fw.flashMat.opacity = flashAmt * flashAmt * 0.82 * fwVis
        const flashScale = 14 + f * 30
        fw.flash.scale.set(flashScale, flashScale, 1)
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
    if (!pausedRef.current) {
      rafId = requestAnimationFrame(tick)
    }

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
      data-griffith-hollywood-3d="1"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 2 }}
    />
  )
}
