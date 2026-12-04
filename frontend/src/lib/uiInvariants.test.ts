import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const srcRoot = resolve(import.meta.dirname, '..')
const readSrc = (rel: string) => readFileSync(resolve(srcRoot, rel), 'utf8')

test('iOS standalone PWA viewport rule stays in index.css', () => {
  const css = readSrc('index.css')
  assert.match(
    css,
    /@media\s+all\s+and\s+\(display-mode:\s*standalone\)\s*\{[^}]*height:\s*100vh\s*!important;[^}]*min-height:\s*100vh\s*!important;/s,
    'index.css must retain the display-mode: standalone 100vh rule to avoid WebKit ~90px bottom gap',
  )
})

test('index.css must not globally freeze animations via prefers-reduced-motion', () => {
  const css = readSrc('index.css')
  assert.doesNotMatch(
    css,
    /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/,
    'Global prefers-reduced-motion rules freeze animations on Android kiosks with animator_duration_scale=0',
  )
})

test('App.tsx keeps MotionConfig reducedMotion="never" and docked nav sizing', () => {
  const app = readSrc('App.tsx')
  assert.match(app, /<MotionConfig\s+reducedMotion="never">/)
  assert.match(app, /h-\[3\.25rem\]\s+sm:h-16\s+lg:h-auto/)
  assert.match(app, /h-full\s+lg:h-auto/)
})

test('Home.tsx mobile Slide 1 keeps h-full so Schedule bottom corners are not clipped', () => {
  const home = readSrc('views/Home.tsx')
  assert.match(
    home,
    /Slide 1:[^\n]*\n\s*<div className="h-full shrink-0 w-full flex flex-col/,
  )
})

test('useLockScreenRemote.ts mounts silent anchor in document.body with AirPlay/RemotePlayback disabled', () => {
  const hook = readSrc('lib/useLockScreenRemote.ts')
  assert.match(hook, /document\.body\.appendChild\(audio\)/)
  assert.match(hook, /audio\.disableRemotePlayback\s*=\s*true/)
  assert.match(hook, /setAttribute\(\s*['"]x-webkit-airplay['"]\s*,\s*['"]deny['"]\s*\)/)
})
