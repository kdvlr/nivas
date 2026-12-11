import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatFullScreenClockParts,
  getClockHandAngles,
  isSchoolMorningHours,
  isWeekdayEveningClockHours,
  resolveIdleScreenMode,
  toLocalDateKey,
} from './schoolMorningClock.ts'

test('isSchoolMorningHours matches [06:00, 08:00) local time strictly', () => {
  assert.equal(isSchoolMorningHours(new Date(2026, 11, 8, 5, 59, 59)), false)
  assert.equal(isSchoolMorningHours(new Date(2026, 11, 8, 6, 0, 0)), true)
  assert.equal(isSchoolMorningHours(new Date(2026, 11, 8, 7, 30, 0)), true)
  assert.equal(isSchoolMorningHours(new Date(2026, 11, 8, 7, 59, 59)), true)
  assert.equal(isSchoolMorningHours(new Date(2026, 11, 8, 8, 0, 0)), false)
  assert.equal(isSchoolMorningHours(new Date(2026, 11, 8, 19, 0, 0)), false)
})

test('isWeekdayEveningClockHours matches Mon-Fri [18:30, 20:00) local time strictly', () => {
  // 2026-12-08 is Tuesday
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 8, 18, 29, 59)), false)
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 8, 18, 30, 0)), true)
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 8, 18, 45, 0)), true)
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 8, 19, 45, 0)), true)
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 8, 19, 59, 59)), true)
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 8, 20, 0, 0)), false)
  // 2026-12-12 is Saturday, 2026-12-13 is Sunday
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 12, 18, 45, 0)), false)
  assert.equal(isWeekdayEveningClockHours(new Date(2026, 11, 13, 19, 30, 0)), false)
})

test('resolveIdleScreenMode shows school-clock on weekdays 6:30pm-8pm regardless of school-day status', () => {
  const tuesdayEvening = new Date(2026, 11, 8, 18, 45, 0)
  assert.equal(
    resolveIdleScreenMode({
      now: tuesdayEvening,
      isSchoolDay: false,
      schoolDayDate: toLocalDateKey(tuesdayEvening),
      isTimerActive: false,
      kidsNuggetsDisplayed: false,
      lyricsFullscreen: false,
      slideshowActive: true,
    }),
    'school-clock',
  )

  // Weekend evening still shows slideshow
  const saturdayEvening = new Date(2026, 11, 12, 19, 15, 0)
  assert.equal(
    resolveIdleScreenMode({
      now: saturdayEvening,
      isSchoolDay: false,
      schoolDayDate: toLocalDateKey(saturdayEvening),
      isTimerActive: false,
      kidsNuggetsDisplayed: false,
      lyricsFullscreen: false,
      slideshowActive: true,
    }),
    'slideshow',
  )
})

test('resolveIdleScreenMode shows school-clock instead of slideshow on school mornings 6am-8am when no timer is active', () => {
  const morning = new Date(2026, 11, 8, 7, 15, 0)
  const mode = resolveIdleScreenMode({
    now: morning,
    isSchoolDay: true,
    schoolDayDate: toLocalDateKey(morning),
    isTimerActive: false,
    kidsNuggetsDisplayed: false,
    lyricsFullscreen: false,
    slideshowActive: true,
  })
  assert.equal(mode, 'school-clock')
})

test('resolveIdleScreenMode suppresses both clock and slideshow when a timer is active', () => {
  const morning = new Date(2026, 11, 8, 6, 30, 0)
  const mode = resolveIdleScreenMode({
    now: morning,
    isSchoolDay: true,
    schoolDayDate: toLocalDateKey(morning),
    isTimerActive: true,
    kidsNuggetsDisplayed: false,
    lyricsFullscreen: false,
    slideshowActive: true,
  })
  assert.equal(mode, 'none')
})

test('resolveIdleScreenMode allows slideshow on non-school days and outside 6am-8am', () => {
  const holidayMorning = new Date(2026, 11, 8, 7, 15, 0)
  assert.equal(
    resolveIdleScreenMode({
      now: holidayMorning,
      isSchoolDay: false,
      schoolDayDate: toLocalDateKey(holidayMorning),
      isTimerActive: false,
      kidsNuggetsDisplayed: false,
      lyricsFullscreen: false,
      slideshowActive: true,
    }),
    'slideshow',
  )

  const afterEight = new Date(2026, 11, 8, 8, 0, 0)
  assert.equal(
    resolveIdleScreenMode({
      now: afterEight,
      isSchoolDay: true,
      schoolDayDate: toLocalDateKey(afterEight),
      isTimerActive: false,
      kidsNuggetsDisplayed: false,
      lyricsFullscreen: false,
      slideshowActive: true,
    }),
    'slideshow',
  )

  const staleDate = new Date(2026, 11, 12, 7, 0, 0) // Saturday with stale Friday payload
  assert.equal(
    resolveIdleScreenMode({
      now: staleDate,
      isSchoolDay: true,
      schoolDayDate: '2026-12-11',
      isTimerActive: false,
      kidsNuggetsDisplayed: false,
      lyricsFullscreen: false,
      slideshowActive: true,
    }),
    'slideshow',
  )
})

test('formatFullScreenClockParts formats clean time, period, and full date', () => {
  const parts = formatFullScreenClockParts(new Date(2026, 11, 8, 7, 42, 0), 'en-US')
  assert.equal(parts.timeText, '7:42')
  assert.equal(parts.periodText, 'AM')
  assert.equal(parts.dateText, 'Tuesday, December 8, 2026')
})

test('getClockHandAngles computes accurate hour, minute, and second angles', () => {
  const exactTenThirty = getClockHandAngles(new Date(2026, 11, 8, 10, 30, 0))
  assert.equal(exactTenThirty.hourDeg, 315)
  assert.equal(exactTenThirty.minuteDeg, 180)
  assert.equal(exactTenThirty.secondDeg, 0)

  const withSeconds = getClockHandAngles(new Date(2026, 11, 8, 3, 15, 30))
  assert.equal(withSeconds.secondDeg, 180)
  assert.equal(withSeconds.minuteDeg, 93)
  assert.ok(Math.abs(withSeconds.hourDeg - (90 + 7.5 + 0.25)) < 1e-9)
})
