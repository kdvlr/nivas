import { isInThanksgivingWeek } from '../../lib/thanksgivingWeek.ts'
// The sky engine asks for overrides many times per animation frame. Parsing
// up to three URLSearchParams per call added up on the tablet, so results are
// memoized per URL; any navigation (new href) invalidates the cache.
let cachedHref: string | null = null
let cachedParams = new Map<string, string | null>()

/**
 * Read a query param from anywhere in the URL.
 *
 * The app is hash-routed, so overrides normally arrive inside the fragment
 * ("#/photos?sky=night&fx=high") where `location.search` is empty. Check the
 * real query string first, then fall back to whatever follows the first "?".
 */
export const getQueryParam = (key: string): string | null => {
  if (typeof window === 'undefined') return null
  const href = window.location.href
  if (href !== cachedHref) {
    cachedHref = href
    cachedParams = new Map()
  }
  if (cachedParams.has(key)) return cachedParams.get(key) ?? null
  const value = readQueryParam(key)
  cachedParams.set(key, value)
  return value
}

const readQueryParam = (key: string): string | null => {
  const searchQP = new URLSearchParams(window.location.search)
  if (searchQP.has(key)) return searchQP.get(key)
  const hash = window.location.hash
  const hashQIdx = hash.indexOf('?')
  if (hashQIdx !== -1) {
    const hashQP = new URLSearchParams(hash.substring(hashQIdx))
    if (hashQP.has(key)) return hashQP.get(key)
  }
  const qIdx = window.location.href.indexOf('?')
  if (qIdx !== -1) {
    const qp = new URLSearchParams(window.location.href.substring(qIdx))
    if (qp.has(key)) return qp.get(key)
  }
  return null
}

let cachedHolidayOverride: string | null = null

export const getHolidayOverride = (): string | null => {
  const current = getQueryParam('holiday') || getQueryParam('season')
  if (current) {
    cachedHolidayOverride = current
    return current
  }
  return cachedHolidayOverride
}

export function getSeasonalDate(now: Date = new Date()): Date {
  const override = getHolidayOverride()
  if (override) {
    const o = override.toLowerCase()
    if (o === 'swara' || o === 'birthday' || o === 'bday' || o === 'swarabday' || o === 'oct31' || o === 'halloweenbday') {
      return new Date(2026, 9, 31)
    }
    if (o === 'october' || o === 'oct' || o === 'halloween' || o === 'spooky' || o === 'skeleton') {
      return new Date(2026, 9, 15)
    }
    if (o === 'november' || o === 'nov' || o === 'autumn') {
      return new Date(2026, 10, 15)
    }
    if (o === 'diwali') {
      return new Date(2026, 10, 8)
    }
    if (o === 'thanksgiving' || o === 'turkey') {
      return new Date(2026, 10, 26)
    }
    if (o === 'december' || o === 'dec' || o === 'elves' || o === 'elf') {
      return new Date(2026, 11, 15)
    }
    if (o === 'xmaseve' || o === 'christmaseve') {
      return new Date(2026, 11, 24, 20, 0, 0)
    }
    if (o === 'christmas' || o === 'dec25' || o === 'santa') {
      return new Date(2026, 11, 25)
    }
    if (o === 'dec26' || o === 'tiredelves') {
      return new Date(2026, 11, 26)
    }
    if (o === 'jan1') {
      return new Date(2027, 0, 1)
    }
    if (o === 'newyear' || o === 'la' || o === 'fireworks' || o === 'balldrop' || o === 'nye') {
      return new Date(2026, 11, 31)
    }
  }
  return now
}

export function isSwaraBirthday(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (override === 'swara' || override === 'birthday' || override === 'bday' || override === 'swarabday' || override === 'oct31' || override === 'halloweenbday') return true
  if (getQueryParam('bday') === '1' || getQueryParam('birthday') === '1' || getQueryParam('fanfare') === '1') return true
  // Swara's Birthday celebration: Oct 30 through Oct 31
  return date.getMonth() === 9 && (date.getDate() === 30 || date.getDate() === 31)
}

export function isOctober(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  return date.getMonth() === 9
}

export function isNovember(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  return date.getMonth() === 10
}

export function isDiwaliSeason(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (override === 'diwali') return true
  if (date.getMonth() !== 10) return false // November only (0-indexed: month 10 = November)

  const day = date.getDate()
  // Starts from Nov 6 at 6:00 PM (18:00) and ends when Nov 9 starts (midnight 00:00:00)
  if (day === 6) {
    return date.getHours() >= 18
  }
  return day === 7 || day === 8
}

export function isThanksgivingWeek(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (override === 'thanksgiving' || override === 'turkey') return true
  // Sunday before → Sunday after the fourth Thursday (not a fixed Nov 22–30 window).
  return isInThanksgivingWeek(date)
}

export function isDecember(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  return date.getMonth() === 11
}

export function isChristmasSeason(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (override === 'christmas' || override === 'santa' || override === 'dec25' || override === 'xmaseve' || override === 'christmaseve') return true
  // Christmas season with string lights & Polar Express runs Dec 1 through Dec 25 (removed on Dec 26)
  return date.getMonth() === 11 && date.getDate() >= 1 && date.getDate() <= 25
}

export function isElfSeason(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (
    override === 'elves' ||
    override === 'elf' ||
    override === 'xmaseve' ||
    override === 'christmaseve' ||
    override === 'christmas' ||
    override === 'santa' ||
    override === 'dec25' ||
    override === 'xmasday' ||
    override === 'christmasday' ||
    override === 'dec26' ||
    override === 'tiredelves'
  ) {
    return true
  }
  // Elves run Dec 1 through Dec 30 (Dec 1–24 busy Scout Elves; Dec 25–30 off-duty tired/napping elves; removed Dec 31)
  return date.getMonth() === 11 && date.getDate() >= 1 && date.getDate() <= 30
}

export function isChristmasDay(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  return date.getMonth() === 11 && date.getDate() === 25
}

export function isNewYearsDay(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (override === 'jan1') return true
  return date.getMonth() === 0 && date.getDate() === 1
}

export function isNewYearSeason(d?: Date): boolean {
  const date = d ?? getSeasonalDate()
  const override = getHolidayOverride()?.toLowerCase()
  if (override === 'newyear' || override === 'la' || override === 'balldrop' || override === 'nye' || override === 'jan1') return true
  const m = date.getMonth()
  const day = date.getDate()
  // Dec 31 through Jan 2 (inclusive): LA New Year Trip & Ball Drop
  return (m === 11 && day >= 31) || (m === 0 && day <= 2)
}
