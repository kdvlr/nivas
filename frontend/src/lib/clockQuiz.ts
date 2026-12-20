/**
 * Pure helper utilities for the interactive Analog Clock & Quiz Mode.
 * Supports 3-stage dial clue cycling ('full' -> 'no-numbers' -> 'cardinal-only'),
 * a completely unmarked 'blank' dial for Extra Hard quiz mode, and
 * Normal vs Hard vs Extra Hard quiz difficulty with pedagogically smart distractors.
 */

export type ClockDialMode = 'full' | 'no-numbers' | 'cardinal-only' | 'blank'
export type ClockQuizDifficulty = 'normal' | 'hard' | 'extra-hard'

export interface ClockQuizQuestion {
  hour: number // 1..12
  minute: number // 0, 5, 10, ..., 55
  answer: string // e.g. "7:40"
  options: string[] // 4 unique shuffled options including `answer`
}

export function getNextClockDialMode(mode: ClockDialMode): ClockDialMode {
  if (mode === 'full') return 'no-numbers'
  if (mode === 'no-numbers') return 'cardinal-only'
  return 'full'
}

export function formatQuizTime(hour: number, minute: number): string {
  const h = ((hour - 1) % 12 + 12) % 12 + 1
  const m = ((minute % 60) + 60) % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

export function getQuizHandAngles(hour: number, minute: number): {
  hourDeg: number
  minuteDeg: number
  secondDeg: number
} {
  const h = hour % 12
  return {
    hourDeg: h * 30 + minute * 0.5,
    minuteDeg: minute * 6,
    secondDeg: 0,
  }
}

const HARD_NON_CARDINAL_MINUTES = [5, 10, 20, 25, 35, 40, 50, 55] as const

export function generateClockQuizQuestion(
  rng: () => number = Math.random,
  previousAnswer?: string,
  difficulty: ClockQuizDifficulty = 'normal',
): ClockQuizQuestion {
  let hour = 1
  let minute = 0
  let answer = '1:00'

  const isHardTier = difficulty === 'hard' || difficulty === 'extra-hard'

  // Avoid repeating the exact same question back-to-back
  for (let attempt = 0; attempt < 8; attempt++) {
    hour = Math.floor(rng() * 12) + 1
    if (isHardTier) {
      // Non-cardinal 5-minute marks land in the blank spaces between 12, 3, 6, and 9
      minute = HARD_NON_CARDINAL_MINUTES[Math.floor(rng() * HARD_NON_CARDINAL_MINUTES.length)]
    } else {
      minute = Math.floor(rng() * 12) * 5
    }
    answer = formatQuizTime(hour, minute)
    if (answer !== previousAnswer) break
  }

  const distractors = new Set<string>()
  const addIfNew = (h: number, m: number) => {
    const formatted = formatQuizTime(h, m)
    if (formatted !== answer) {
      distractors.add(formatted)
    }
  }

  if (isHardTier) {
    // Tighter distractors for Hard & Extra Hard Modes:
    // 1. Off-by-one hour trap (next hour when minute >= 35, else previous hour)
    addIfNew(minute >= 35 ? hour + 1 : hour - 1, minute)
    // 2 & 3. Both adjacent +/- 5 minute ticks around the unmarked target
    addIfNew(hour, minute + 5)
    addIfNew(hour, minute - 5)
  } else {
    // 1. Classic teaching trap: next hour when minute >= 35, else previous hour
    addIfNew(minute >= 35 ? hour + 1 : hour - 1, minute)

    // 2. Classic 5-minute slip (+/- 5 mins)
    addIfNew(hour, minute + (rng() < 0.5 ? 5 : -5))

    // 3. Swapped-hand or opposite-minute distractor
    const swappedHour = minute === 0 ? 12 : Math.floor(minute / 5)
    const swappedMin = (hour % 12) * 5
    addIfNew(swappedHour, swappedMin)
  }

  // 4. Fallbacks in case any candidate collided (e.g., 6:30 or 12:00)
  const fallbackOffsets: [number, number][] = [
    [0, 10],
    [0, -10],
    [1, 5],
    [-1, -5],
    [2, 15],
  ]
  for (const [dh, dm] of fallbackOffsets) {
    if (distractors.size >= 3) break
    addIfNew(hour + dh, minute + dm)
  }

  const options = [answer, ...Array.from(distractors).slice(0, 3)]

  // Fisher-Yates shuffle
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[options[i], options[j]] = [options[j], options[i]]
  }

  return { hour, minute, answer, options }
}
