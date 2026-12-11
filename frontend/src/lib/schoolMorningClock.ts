export const SCHOOL_MORNING_START_HOUR = 6
export const SCHOOL_MORNING_END_HOUR = 8
export const WEEKDAY_EVENING_START_MINUTES = 18 * 60 + 30 // 6:30 PM
export const WEEKDAY_EVENING_END_MINUTES = 20 * 60 // 8:00 PM

export interface SchoolDayResponse {
  date: string
  is_school_day: boolean
  reason?: string
}

export type IdleScreenMode = 'none' | 'school-clock' | 'slideshow'

export interface ResolveIdleScreenModeInput {
  now: Date
  isSchoolDay: boolean
  schoolDayDate?: string | null
  isTimerActive: boolean
  kidsNuggetsDisplayed: boolean
  lyricsFullscreen: boolean
  slideshowActive: boolean
  forceSlideshowPreview?: boolean
  forceSchoolClock?: boolean
}

export function toLocalDateKey(now: Date): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** True between 6:00:00 AM (inclusive) and 8:00:00 AM (exclusive) local time. */
export function isSchoolMorningHours(now: Date): boolean {
  const hour = now.getHours()
  return hour >= SCHOOL_MORNING_START_HOUR && hour < SCHOOL_MORNING_END_HOUR
}

/** True Monday-Friday between 6:30:00 PM (inclusive) and 8:00:00 PM (exclusive) local time. */
export function isWeekdayEveningClockHours(now: Date): boolean {
  const day = now.getDay()
  const mins = now.getHours() * 60 + now.getMinutes()
  return (
    day >= 1 &&
    day <= 5 &&
    mins >= WEEKDAY_EVENING_START_MINUTES &&
    mins < WEEKDAY_EVENING_END_MINUTES
  )
}

/**
 * Decides which idle full-screen overlay should be shown:
 * - Never shows while a timer, Kids' Brain Nuggets, or Fullscreen Lyrics is active.
 * - On school days between 6:00 AM and 8:00 AM, or on any weekday between
 *   6:30 PM and 8:00 PM, suppresses the slideshow and shows only the full-screen
 *   clock + today's date.
 */
export function resolveIdleScreenMode({
  now,
  isSchoolDay,
  schoolDayDate,
  isTimerActive,
  kidsNuggetsDisplayed,
  lyricsFullscreen,
  slideshowActive,
  forceSlideshowPreview = false,
  forceSchoolClock = false,
}: ResolveIdleScreenModeInput): IdleScreenMode {
  if (isTimerActive || kidsNuggetsDisplayed || lyricsFullscreen) {
    return 'none'
  }
  if (forceSchoolClock) {
    return 'school-clock'
  }
  if (!slideshowActive) {
    return 'none'
  }
  if (forceSlideshowPreview) {
    return 'slideshow'
  }
  const matchesToday = !schoolDayDate || schoolDayDate === toLocalDateKey(now)
  const isSchoolMorning = isSchoolDay && matchesToday && isSchoolMorningHours(now)
  if (isSchoolMorning || isWeekdayEveningClockHours(now)) {
    return 'school-clock'
  }
  return 'slideshow'
}

export interface FullScreenClockParts {
  timeText: string
  periodText: string
  dateText: string
}

export function formatFullScreenClockParts(now: Date, locale = 'en-US'): FullScreenClockParts {
  const parts = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(now)

  const hour = parts.find((p) => p.type === 'hour')?.value ?? ''
  const minute = parts.find((p) => p.type === 'minute')?.value ?? ''
  const periodText = parts.find((p) => p.type === 'dayPeriod')?.value ?? ''
  const timeText = hour && minute ? `${hour}:${minute}` : now.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })

  const dateText = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(now)

  return { timeText, periodText, dateText }
}

export interface ClockHandAngles {
  hourDeg: number
  minuteDeg: number
  secondDeg: number
}

/** Computes clockwise degrees from 12 o'clock for hour, minute, and second hands. */
export function getClockHandAngles(now: Date): ClockHandAngles {
  const hours = now.getHours() % 12
  const minutes = now.getMinutes()
  const seconds = now.getSeconds()

  const secondDeg = seconds * 6
  const minuteDeg = minutes * 6 + seconds * 0.1
  const hourDeg = hours * 30 + minutes * 0.5 + seconds * (0.5 / 60)

  return { hourDeg, minuteDeg, secondDeg }
}
