import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatFullScreenClockParts,
  isSchoolMorningHours,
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
