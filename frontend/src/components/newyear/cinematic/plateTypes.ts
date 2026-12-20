/**
 * Cinematic Matte-Plate scene configuration.
 *
 * ALL coordinates are in IMAGE space: x and y in [0, 1], origin TOP-LEFT of the
 * painted plate (exactly how you would measure them in an image editor:
 * x = px / imageWidth, y = py / imageHeight).
 */

export type RGB = [number, number, number]

export interface PlateGrade {
  /** Multiplies colour before grading (1 = neutral). */
  exposure: number
  /** Shadow lift added towards this colour (0..~0.08 per channel). */
  lift: RGB
  /** Per-channel gamma (1 = neutral, >1 brightens mids). */
  gamma: RGB
  /** Per-channel gain (1 = neutral). */
  gain: RGB
  /** Saturation (1 = neutral). */
  saturation: number
  /** Edge vignette strength (0..1). */
  vignette: number
  /** Film grain strength (0..0.08). */
  grain: number
  /** Mip-bloom strength (0..2). */
  bloom: number
  /** Luminance threshold for bloom (0..1). */
  bloomThreshold: number
  /** Point-light twinkle strength (0..0.6). Only isolated bright pixels twinkle. */
  twinkle: number
}

export interface PlateMood {
  /** Bundled image URL (import it so Vite hashes & caches it). */
  image: string
  grade: PlateGrade
  /** Optional animated water ripples for this plate. */
  water?: PlateWater
}

/** Animated water reflections: horizontal ripple distortion below `y`. */
export interface PlateWater {
  /** Water line (image y). Everything below ripples. */
  y: number
  /** Max ripple amplitude in screen pixels at the bottom of the frame (1..6). */
  amp: number
  /** Optional image-space rects [x0, y0, x1, y1] that must NOT ripple (piers, boats...). */
  excludes?: Array<[number, number, number, number]>
}

/** Static LED dots laid out on an ellipse (+ optional spokes) with animated colour-chase shows. */
export interface PlateRing {
  cx: number
  cy: number
  /** Horizontal radius (image x units). */
  rx: number
  /** Vertical radius (image y units). */
  ry: number
  /** Number of LEDs on the rim. */
  count: number
  /** Optional hub position if it differs from the rim-ellipse centre (perspective). */
  hubX?: number
  hubY?: number
  /** Optional spokes from hub to rim. Only use if they line up with painted spokes. */
  spokes?: number
  /** Rotate spoke layout (degrees) to align with painted spokes. */
  spokeOffsetDeg?: number
  /** LEDs per spoke. */
  spokeDots?: number
  /** LED size in px at 1080p. */
  size: number
  /** Palette (hex strings) cycled by the chase show. */
  colors: string[]
  /** Brightness multiplier (0..1.5). */
  intensity?: number
}

export interface PlateFireworks {
  /** Image-space rects [x0, y0, x1, y1] where shells burst. Keep them out of the photo area. */
  zones: Array<[number, number, number, number]>
  /** Image y the shells launch from (usually the horizon). */
  launchY: number
  /** Concurrent burst slots (3..7). */
  slots: number
  /** Mean seconds between launches. */
  cadence: number
  /** Overall spark scale (1 = default). */
  scale?: number
  /** Mirror bursts into the water (requires `water`). */
  reflect?: boolean
  /** Palette of burst colours (hex). */
  palette?: string[]
}

export interface PlateBeam {
  /** Origin (image space). */
  x: number
  y: number
  /** Beam length in image-height units. */
  length: number
  /** Beam half-width at the far end in image-height units. */
  width: number
  /** Base angle in degrees (0 = straight up, negative = lean left). */
  angle: number
  /** Sweep amplitude in degrees. */
  sweep: number
  /** Sweep speed (radians / second). */
  speed: number
  phase?: number
  color?: string
  opacity?: number
}

export interface PlateGlow {
  x: number
  y: number
  /** Radius in image-height units. */
  radius: number
  color: string
  /** Base opacity. */
  opacity: number
  /** Pulse speed (0 = steady). */
  pulse?: number
}

export interface PlateConfetti {
  count: number
  colors: string[]
  /** 'confetti' = flat spinning chips, 'petals' = soft rose petals. */
  kind?: 'confetti' | 'petals'
  size?: number
}

export interface PlateCamera {
  /** Zoom at start / end (1 = exact cover-fit; keep >= 1). */
  zoomFrom: number
  zoomTo: number
  /** Pan in image units relative to centre at start / end (clamped automatically). */
  panFrom: [number, number]
  panTo: [number, number]
}

export interface PlateSceneConfig {
  id: string
  /** Day plate (used for 'day' and 'dawn'). */
  day: PlateMood
  /** Night plate (used for 'night'). */
  night: PlateMood
  /** Optional dusk plate; otherwise night image with dusk grade. */
  dusk?: PlateMood
  /** Native pixel aspect of the plate images (width / height). */
  aspect: number
  camera: PlateCamera
  durationMs: number
  /** Night / dusk only. */
  rings?: PlateRing[]
  /** Night / dusk only. */
  fireworks?: PlateFireworks
  /** Night / dusk only. */
  beams?: PlateBeam[]
  /** Night / dusk only. */
  glows?: PlateGlow[]
  /** Day only. */
  confetti?: PlateConfetti
}
