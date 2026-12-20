import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  BOTTOM_ELF_SCHEDULE_MS,
  christmasPhotoYear,
  computeDailyChoresComplete,
  getAdventOrnamentCount,
  getDaysUntilChristmas,
  getSantaRouteStop,
  isChristmasDayActive,
  isChristmasEveEvening,
  isOffDutyElfPeriod,
  pickBottomElfLeftPercent,
  pickChristmasTopElfMode,
  pickFrameElfPlacement,
} from './decemberMagic.ts'
import {
  isChristmasSeason,
  isElfSeason,
  isNewYearSeason,
  isNewYearsDay,
} from '../components/sky/queryParam.ts'

describe('December & Christmas slideshow helpers', () => {
  it('grows ornaments from 1 on Dec 1 to 24 on Dec 24 and Dec 25', () => {
    assert.equal(getAdventOrnamentCount(new Date(2026, 11, 1)), 1)
    assert.equal(getAdventOrnamentCount(new Date(2026, 11, 12)), 12)
    assert.equal(getAdventOrnamentCount(new Date(2026, 11, 24)), 24)
    assert.equal(getAdventOrnamentCount(new Date(2026, 11, 25)), 24)
    assert.equal(getDaysUntilChristmas(new Date(2026, 11, 1)), 24)
    assert.equal(getDaysUntilChristmas(new Date(2026, 11, 24)), 1)
    assert.equal(getDaysUntilChristmas(new Date(2026, 11, 25)), 0)
  })

  it('activates Christmas Eve evening after 5pm and Christmas Day on Dec 25', () => {
    assert.equal(isChristmasEveEvening(new Date(2026, 11, 24, 15, 0)), false)
    assert.equal(isChristmasEveEvening(new Date(2026, 11, 24, 17, 0)), true)
    assert.equal(isChristmasEveEvening(new Date(2026, 11, 25, 19, 0)), false)
    assert.equal(isChristmasDayActive(new Date(2026, 11, 25, 8, 0)), true)
    assert.equal(isChristmasEveEvening(new Date(2026, 11, 10, 10, 0), null, 'xmaseve'), true)
    assert.equal(isChristmasDayActive(new Date(2026, 11, 10, 10, 0), null, 'christmas'), true)
  })

  it('advances Santa route across the 7 evening hours on Christmas Eve', () => {
    assert.equal(getSantaRouteStop(new Date(2026, 11, 24, 17, 0)).idx, 0)
    assert.equal(getSantaRouteStop(new Date(2026, 11, 24, 20, 0)).label, 'Paris & London')
    assert.equal(getSantaRouteStop(new Date(2026, 11, 24, 23, 30)).idx, 6)
  })

  it('identifies past Christmas memories (Dec 15-31 of prior years)', () => {
    const now = new Date(2026, 11, 10)
    assert.equal(christmasPhotoYear('2024-12-25T10:00:00Z', now), 2024)
    assert.equal(christmasPhotoYear('2023-12-18T18:00:00Z', now), 2023)
    assert.equal(christmasPhotoYear('2024-12-05T10:00:00Z', now), null)
    assert.equal(christmasPhotoYear('2026-12-20T10:00:00Z', now), null)
  })

  it('triggers shimmer only when Swara and Dhruv same-day Daily Chore Check items are complete', () => {
    const today = '2026-12-10'
    assert.deepEqual(computeDailyChoresComplete([], today), { total: 0, done: 0, allDone: false })
    assert.deepEqual(
      computeDailyChoresComplete(
        [
          { title: 'Daily Chore Check', assigned_to: 'Swara', due_date: today, coins: 1, completed: true },
          { title: 'daily chore check', assigned_to: 'Dhruv', due_date: today, coins: 1, completed: false },
          { title: 'Daily Chore Check', assigned_to: 'Kiran', due_date: today, coins: 1, completed: true },
          { title: 'Homework', assigned_to: 'Swara', due_date: today, coins: 5, completed: false },
          { title: 'Room Not Clean', assigned_to: 'Dhruv', due_date: today, coins: -5, completed: false },
        ],
        today,
      ),
      { total: 2, done: 1, allDone: false },
    )
    assert.deepEqual(
      computeDailyChoresComplete(
        [
          { title: 'Daily Chore Check', assigned_to: 'Swara', due_date: today, coins: 1, completed: true },
          { title: '  Daily Chore Check ', assigned_to: ' dhruv ', due_date: today, coins: 1, completed: true },
          { title: 'Daily Chore Check', assigned_to: 'Kiran', due_date: today, coins: 1, completed: false },
          { title: 'Homework', assigned_to: 'Swara', due_date: today, coins: 5, completed: false },
          { title: 'Room Not Clean', assigned_to: 'Dhruv', due_date: today, coins: -5, completed: false },
          { title: 'Daily Chore Check', assigned_to: 'Swara', due_date: '2026-12-15', coins: 1, completed: false },
        ],
        today,
      ),
      { total: 2, done: 2, allDone: true },
    )
  })

  it('spawns sitting elves on top (~20%) and peeking elves strictly on the bottom border (~20%) across the full width', () => {
    const counts: Record<string, number> = { none: 0, top: 0, bottom: 0, left: 0, right: 0 }
    for (let s = 0; s < 100; s++) {
      counts[pickFrameElfPlacement(s)] += 1
    }
    assert.equal(counts.none, 60)
    assert.equal(counts.top, 20)
    assert.equal(counts.bottom, 20)
    assert.equal(counts.left, 0)
    assert.equal(counts.right, 0)
    assert.equal(pickFrameElfPlacement(1, 'left'), 'left')
    assert.equal(pickFrameElfPlacement(1, 'right'), 'right')
    assert.equal(pickFrameElfPlacement(7, 'none'), 'none')

    const positions = Array.from({ length: 40 }, (_, i) => pickBottomElfLeftPercent(i))
    assert.ok(Math.min(...positions) >= 14 && Math.min(...positions) < 25)
    assert.ok(Math.max(...positions) <= 86 && Math.max(...positions) > 75)
    assert.ok(new Set(positions).size > 20)
    assert.ok(pickBottomElfLeftPercent(0, { hasChristmasRibbon: true }) >= 34)
    assert.ok(pickBottomElfLeftPercent(99, { hasVideoBadge: true }) <= 78)

    assert.equal(BOTTOM_ELF_SCHEDULE_MS[0][1], 'peek')
    assert.equal(BOTTOM_ELF_SCHEDULE_MS.at(-1)?.[1], 'gone')
    assert.ok((BOTTOM_ELF_SCHEDULE_MS.at(-1)?.[0] ?? 0) < 9000)
  })

  it('makes elves much more common on Christmas Day (90%) with cocoa and sleeping top variants', () => {
    const counts: Record<string, number> = { none: 0, top: 0, bottom: 0, left: 0, right: 0 }
    for (let s = 0; s < 100; s++) {
      counts[pickFrameElfPlacement(s, null, true)] += 1
    }
    assert.equal(counts.none, 10)
    assert.equal(counts.top, 60)
    assert.equal(counts.bottom, 30)
    assert.equal(counts.left, 0)
    assert.equal(counts.right, 0)

    assert.equal(pickChristmasTopElfMode(0), 'cocoa')
    assert.equal(pickChristmasTopElfMode(1), 'cocoa')
    assert.equal(pickChristmasTopElfMode(2), 'sleeping')
    assert.equal(pickChristmasTopElfMode(3), 'lying')
    assert.equal(pickChristmasTopElfMode(4), 'lying')
    assert.equal(pickChristmasTopElfMode(1, 'sleeping'), 'sleeping')
    assert.equal(pickChristmasTopElfMode(0, 'lying'), 'lying')
    assert.equal(pickChristmasTopElfMode(3, 'cocoa'), 'cocoa')
  })

  it('keeps off-duty tired elves active Dec 25-30 while disabling Polar Express on Dec 26-30, then switches to LA New Year Dec 31-Jan 2', () => {
    const dec24 = new Date(2026, 11, 24, 12, 0)
    const dec25 = new Date(2026, 11, 25, 12, 0)
    const dec26 = new Date(2026, 11, 26, 12, 0)
    const dec30 = new Date(2026, 11, 30, 23, 0)
    const dec31 = new Date(2026, 11, 31, 12, 0)
    const jan1 = new Date(2027, 0, 1, 12, 0)
    const jan2 = new Date(2027, 0, 2, 12, 0)
    const jan3 = new Date(2027, 0, 3, 12, 0)

    // Dec 24: busy Scout Elves + Christmas season
    assert.equal(isChristmasSeason(dec24), true)
    assert.equal(isElfSeason(dec24), true)
    assert.equal(isOffDutyElfPeriod(dec24), false)
    assert.equal(isNewYearSeason(dec24), false)

    // Dec 25: Christmas Day + off-duty elves
    assert.equal(isChristmasSeason(dec25), true)
    assert.equal(isElfSeason(dec25), true)
    assert.equal(isOffDutyElfPeriod(dec25), true)
    assert.equal(isNewYearSeason(dec25), false)

    // Dec 26 - Dec 30: Polar Express OFF, tired/off-duty elves ON, LA New Year OFF
    for (const d of [dec26, dec30]) {
      assert.equal(isChristmasSeason(d), false)
      assert.equal(isElfSeason(d), true)
      assert.equal(isOffDutyElfPeriod(d), true)
      assert.equal(isNewYearSeason(d), false)
    }
    assert.equal(isOffDutyElfPeriod(dec24, null, 'dec26'), true)
    assert.equal(isOffDutyElfPeriod(dec24, null, 'tiredelves'), true)

    // Dec 31 - Jan 2: LA New Year ON, Polar Express OFF, elves OFF
    for (const d of [dec31, jan1, jan2]) {
      assert.equal(isChristmasSeason(d), false)
      assert.equal(isElfSeason(d), false)
      assert.equal(isOffDutyElfPeriod(d), false)
      assert.equal(isNewYearSeason(d), true)
    }
    assert.equal(isNewYearsDay(dec31), false)
    assert.equal(isNewYearsDay(jan1), true)
    assert.equal(isNewYearsDay(jan2), false)

    // Jan 3: back to normal
    assert.equal(isNewYearSeason(jan3), false)
    assert.equal(isElfSeason(jan3), false)
  })
})
