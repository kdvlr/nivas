import type { PlateGrade, PlateSceneConfig } from './plateTypes'
import santamonicaNight from './plates/santamonica_night.jpg'
import santamonicaDay from './plates/santamonica_day.jpg'
import griffithNight from './plates/griffith_night.jpg'
import griffithDay from './plates/griffith_day.jpg'
import dtlaNight from './plates/dtla_night.jpg'
import dtlaDay from './plates/dtla_day.jpg'
import roseparadeNight from './plates/roseparade_night.jpg'
import roseparadeDay from './plates/roseparade_day.jpg'

/**
 * Plate images are 1344x756 (16:9). Measure coordinates as px / 1344 and px / 756.
 *
 * Keep fireworks zones, beams and glows OUT of the centred photo frame, which
 * covers roughly image x 0.36–0.64, y 0.24–0.58, and the clock widget
 * covers the top-right corner (x > 0.86, y < 0.2).
 */
const PLATE_ASPECT = 1344 / 756

const NIGHT_GRADE: PlateGrade = {
  exposure: 1.02,
  lift: [0.01, 0.008, 0.024],
  gamma: [1.0, 1.0, 1.02],
  gain: [1.03, 1.0, 1.02],
  saturation: 1.08,
  vignette: 0.38,
  grain: 0.024,
  bloom: 0.95,
  bloomThreshold: 0.42,
  twinkle: 0.45,
}

const DAY_GRADE: PlateGrade = {
  exposure: 1.02,
  lift: [0.0, 0.0, 0.01],
  gamma: [1.02, 1.02, 1.0],
  gain: [1.02, 1.01, 0.99],
  saturation: 1.06,
  vignette: 0.22,
  grain: 0.016,
  bloom: 0.4,
  bloomThreshold: 0.8,
  twinkle: 0.3,
}

const LED_PALETTE = ['#ffd28a', '#ffb36b', '#ff8fb1', '#8fe3ff', '#fff4e0', '#c8a2ff']
const NYE_CONFETTI = ['#ffd27a', '#f5e6c8', '#ff8fb1', '#ffffff', '#7fd9d2', '#ffb36b']

/* ------------------------------------------------------------------------ */
/* LA 01 · Santa Monica Pier  (REFERENCE SCENE — fully aligned)              */
/* ------------------------------------------------------------------------ */
const SM_WATER = {
  y: 0.715,
  amp: 2.6,
  excludes: [
    [0.0, 0.58, 0.935, 0.736], // pier deck + piling tops
    [0.0, 0.736, 0.2, 1.0], // dry sand, bottom-left
    [0.2, 0.87, 0.34, 1.0], // dry sand wedge
  ] as Array<[number, number, number, number]>,
}

export const SANTA_MONICA_PLATE: PlateSceneConfig = {
  id: 'santamonica',
  aspect: PLATE_ASPECT,
  durationMs: 14000,
  camera: { zoomFrom: 1.02, zoomTo: 1.09, panFrom: [-0.01, 0.0], panTo: [0.018, -0.006] },
  night: { image: santamonicaNight, grade: NIGHT_GRADE, water: SM_WATER },
  day: { image: santamonicaDay, grade: DAY_GRADE, water: SM_WATER },
  rings: [
    {
      // Pacific Park Ferris wheel rim (ellipse centre 1053,360 px; rx 103 px, ry 116 px; hub 1061,359 px)
      cx: 0.7835,
      cy: 0.4762,
      rx: 0.0769,
      ry: 0.1534,
      hubX: 0.7892,
      hubY: 0.4753,
      count: 72,
      size: 4.2,
      colors: LED_PALETTE,
      intensity: 1.0,
    },
  ],
  glows: [
    { x: 0.231, y: 0.44, radius: 0.1, color: '#ffb86b', opacity: 0.16, pulse: 1.1 }, // pier sign neon
    { x: 0.7892, y: 0.4753, radius: 0.19, color: '#ffcf7a', opacity: 0.12, pulse: 0.6 }, // wheel aura
  ],
  fireworks: {
    zones: [
      [0.06, 0.06, 0.32, 0.3],
      [0.64, 0.05, 0.84, 0.22],
      [0.37, 0.04, 0.63, 0.15],
    ],
    launchY: 0.69,
    slots: 5,
    cadence: 1.05,
    scale: 1.0,
    reflect: true,
  },
  confetti: { count: 120, colors: NYE_CONFETTI, kind: 'confetti', size: 12 },
}

/* ------------------------------------------------------------------------ */
/* LA 02 · Griffith Observatory & Hollywood Sign  (TODO: fine-tune overlays) */
/* ------------------------------------------------------------------------ */
export const GRIFFITH_PLATE: PlateSceneConfig = {
  id: 'griffith',
  aspect: PLATE_ASPECT,
  durationMs: 14000,
  camera: { zoomFrom: 1.02, zoomTo: 1.08, panFrom: [0.01, 0.0], panTo: [-0.012, -0.008] },
  night: { image: griffithNight, grade: { ...NIGHT_GRADE, twinkle: 0.55 } },
  day: { image: griffithDay, grade: DAY_GRADE },
  beams: [
    { x: 0.5, y: 0.64, length: 0.75, width: 0.07, angle: -18, sweep: 14, speed: 0.35, color: '#fff1d6', opacity: 0.1 },
    { x: 0.6, y: 0.66, length: 0.8, width: 0.07, angle: 16, sweep: 12, speed: 0.28, phase: 2.1, color: '#fff1d6', opacity: 0.09 },
  ],
  glows: [
    { x: 0.896, y: 0.512, radius: 0.09, color: '#ffe7c2', opacity: 0.12, pulse: 0.5 }, // HOLLYWOOD sign wash
  ],
  fireworks: {
    zones: [
      [0.05, 0.06, 0.33, 0.3],
      [0.66, 0.06, 0.84, 0.3],
      [0.37, 0.04, 0.63, 0.15],
    ],
    launchY: 0.6,
    slots: 5,
    cadence: 1.1,
    scale: 0.9,
  },
  confetti: { count: 90, colors: NYE_CONFETTI, kind: 'confetti', size: 11 },
}

/* ------------------------------------------------------------------------ */
/* LA 03 · Downtown LA Skyline  (TODO: fine-tune overlays)                   */
/* ------------------------------------------------------------------------ */
export const DTLA_PLATE: PlateSceneConfig = {
  id: 'dtla',
  aspect: PLATE_ASPECT,
  durationMs: 14000,
  camera: { zoomFrom: 1.03, zoomTo: 1.09, panFrom: [0.0, 0.01], panTo: [0.0, -0.01] },
  night: { image: dtlaNight, grade: { ...NIGHT_GRADE, twinkle: 0.5 } },
  day: { image: dtlaDay, grade: DAY_GRADE },
  beams: [
    { x: 0.42, y: 0.7, length: 0.8, width: 0.05, angle: -14, sweep: 12, speed: 0.32, color: '#fff1d6', opacity: 0.14 },
    { x: 0.66, y: 0.72, length: 0.8, width: 0.05, angle: 12, sweep: 14, speed: 0.27, phase: 1.7, color: '#fff1d6', opacity: 0.13 },
  ],
  glows: [
    { x: 0.755, y: 0.405, radius: 0.05, color: '#fff4d6', opacity: 0.18, pulse: 0.8 }, // U.S. Bank Tower crown
    { x: 0.247, y: 0.375, radius: 0.045, color: '#bfe8ff', opacity: 0.16, pulse: 0.9 }, // Wilshire Grand crest
  ],
  fireworks: {
    zones: [
      [0.06, 0.05, 0.3, 0.26],
      [0.68, 0.05, 0.84, 0.26],
      [0.37, 0.04, 0.63, 0.15],
    ],
    launchY: 0.6,
    slots: 6,
    cadence: 0.95,
    scale: 1.0,
  },
  confetti: { count: 110, colors: NYE_CONFETTI, kind: 'confetti', size: 12 },
}

/* ------------------------------------------------------------------------ */
/* LA 04 · Pasadena Rose Parade  (TODO: fine-tune overlays)                  */
/* ------------------------------------------------------------------------ */
export const ROSE_PARADE_PLATE: PlateSceneConfig = {
  id: 'roseparade',
  aspect: PLATE_ASPECT,
  durationMs: 14000,
  camera: { zoomFrom: 1.02, zoomTo: 1.08, panFrom: [0.0, -0.01], panTo: [0.0, 0.01] },
  night: { image: roseparadeNight, grade: { ...NIGHT_GRADE, twinkle: 0.55 } },
  day: { image: roseparadeDay, grade: { ...DAY_GRADE, twinkle: 0.2 } },
  glows: [
    { x: 0.765, y: 0.62, radius: 0.12, color: '#ffc95c', opacity: 0.14, pulse: 0.7 }, // sunburst float
    { x: 0.27, y: 0.66, radius: 0.12, color: '#fff0e0', opacity: 0.1, pulse: 0.6 }, // swan float
  ],
  fireworks: {
    zones: [
      [0.05, 0.05, 0.33, 0.26],
      [0.66, 0.05, 0.84, 0.24],
      [0.37, 0.03, 0.63, 0.13],
    ],
    launchY: 0.45,
    slots: 5,
    cadence: 1.1,
    scale: 0.95,
  },
  confetti: { count: 70, colors: ['#be123c', '#e11d48', '#fb7185', '#fecdd3', '#fff1f2', '#f59e0b'], kind: 'petals', size: 24 },
}

export const LA_PLATES: PlateSceneConfig[] = [SANTA_MONICA_PLATE, GRIFFITH_PLATE, DTLA_PLATE, ROSE_PARADE_PLATE]
