import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatQuizTime,
  generateClockQuizQuestion,
  getQuizHandAngles,
} from './clockQuiz.ts'

test('formatQuizTime formats 12-hour times with zero-padded minutes', () => {
  assert.equal(formatQuizTime(12, 0), '12:00')
  assert.equal(formatQuizTime(7, 5), '7:05')
  assert.equal(formatQuizTime(13, 45), '1:45')
  assert.equal(formatQuizTime(0, 55), '12:55')
})

test('getQuizHandAngles places hour hand proportionally between hours', () => {
  const halfPastThree = getQuizHandAngles(3, 30)
  assert.equal(halfPastThree.hourDeg, 105)
  assert.equal(halfPastThree.minuteDeg, 180)
  assert.equal(halfPastThree.secondDeg, 0)
})

test('generateClockQuizQuestion always produces 4 unique options including the answer', () => {
  let seed = 42
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  let prev: string | undefined
  for (let i = 0; i < 40; i++) {
    const q = generateClockQuizQuestion(rng, prev)
    assert.ok(q.hour >= 1 && q.hour <= 12)
    assert.equal(q.minute % 5, 0)
    assert.ok(q.minute >= 0 && q.minute <= 55)
    assert.equal(q.options.length, 4)
    assert.equal(new Set(q.options).size, 4)
    assert.ok(q.options.includes(q.answer))
    if (prev) assert.notEqual(q.answer, prev)
    prev = q.answer
  }
})
