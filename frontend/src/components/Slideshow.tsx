import React, { useState, useEffect, useMemo, useRef, useId, useCallback } from 'react'
import { motion, AnimatePresence, useIsPresent } from 'framer-motion'
import { getPlayableSlideIndices, isMediaAutoplayable } from '../lib/slideshowVideoHelper'
import { autumnVisits } from '../lib/autumnAmbience'
import { playBalloonPopSound } from '../lib/useAudioChime'
import Icon from './Icon'
import { AutumnLeafTopper, DiyaTopper, ThanksgivingTopper } from './SeasonalPhotoToppers'
import { WoodlandBackdrop } from './fall/WoodlandBackdrop'
import { WoodlandStage, GratitudeNote } from './fall/WoodlandStage'
import { HarvestExpressStage } from './thanksgiving/HarvestExpressStage'
import { PolarExpressStage } from './winter/PolarExpressStage'
import { LANewYearStage } from './newyear/LANewYearStage'
import {
  ChristmasRibbon,
  GingerbreadTopper,
  HollyBowTopper,
  JingleBellTopper,
  SnowflakeWreathTopper,
} from './winter/HolidayToppers'
import {
  BOTTOM_ELF_SCHEDULE_MS,
  BottomElfPhase,
  ChristmasTopElfMode,
  christmasPhotoYear,
  computeDailyChoresComplete,
  isChristmasEveEvening,
  isOffDutyElfPeriod,
  pickBottomElfLeftPercent,
  pickChristmasTopElfMode,
  pickFrameElfPlacement,
} from '../lib/decemberMagic'
import type { ChoreScheduleItem } from '../lib/chores'
import { CornHuskTopper, MiniPumpkinTopper, PineConeTopper, ThanksgivingRibbon } from './fall/FallToppers'
import { isAutumnScene, isFrostyWoodland, isWindyWoodland, thanksgivingPhotoYear } from './fall/fallDates'
import { DiwaliHorizon } from './DiwaliHorizon'
import { DiwaliMarigoldBanner } from './DiwaliMarigoldBanner'
import { Peacock } from './Peacock'
import { diwaliTheme } from '../lib/diwaliTheme'
import { api } from '../lib/api'
import { useClock, useData } from '../lib/hooks'
import { cachedFormatter, getTzDateString } from './TopClockHeader'
import { startStarCanvas, startFxCanvas, SkyPhase, SkyKind, SkyState } from './sky/skyEngine'
import { useQuality, Quality } from './sky/useQuality'
import { KINDS, getKindOverride, getPhaseOverride, hasSkyOverride } from './sky/overrides'
import {
  getHolidayOverride,
  getQueryParam,
  getSeasonalDate,
  isOctober,
  isSwaraBirthday,
  isNovember,
  isDiwaliSeason,
  isThanksgivingWeek,
  isDecember,
  isChristmasSeason,
  isElfSeason,
  isChristmasDay,
  isNewYearsDay,
  isNewYearSeason,
} from './sky/queryParam'
import AmbientCalendarOverlay, { ReminderPayload } from './AmbientCalendarOverlay'
import MiniPlayerBar, { Track } from './ytmusic/MiniPlayerBar'

interface MediaItem {
  url: string
  displayUrl?: string
  videoUrl?: string
  posterUrl?: string
  playbackUrl?: string
  media_bytes?: number
  type: 'image' | 'video' | 'live_photo'
  name: string
  orientation?: 'portrait' | 'landscape'
  width?: number
  height?: number
  date_taken?: string | null
  location_name?: string | null
}

interface Slide {
  id: string
  type: 'single' | 'pair'
  items: MediaItem[]
}

interface SlideshowProps {
  photos: MediaItem[]
  onDismiss: () => void
  currentTrack?: Track | null
  queue?: Track[]
  isPlaying?: boolean
  durationSeconds?: number
  onTogglePlay?: () => void
  onNextTrack?: () => void
  onPrevTrack?: () => void
  onSeek?: (seconds: number) => void
  onOpenFullPlayer?: () => void
  onClose?: () => void
}

interface WeatherDay {
  sunrise?: string
  sunset?: string
}

interface WeatherResp {
  configured: boolean
  unit?: string
  current: { kind?: string; temp?: number; wind?: number } | null
  daily: WeatherDay[]
}

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
  } catch (e) {
    return ''
  }
}

const hashStr = (s: string) => s.split('').reduce((a, c) => ((a * 31 + c.charCodeAt(0)) >>> 0) % 100000, 7)

// Dev/test override: append ?sky=night&skyfx=rainy anywhere in the URL to preview any sky state.
export { getQueryParam }

// Override parsing lives in sky/overrides so the app shell can check it
// without pulling this (lazy-loaded) module into the main bundle.
export { hasSkyOverride }

const toKind = (k?: string | null): SkyKind => {
  if (k === 'sunny') return 'clear'
  return KINDS.find((x) => x === k) ?? 'clear'
}

const minsOf = (d: Date) => d.getHours() * 60 + d.getMinutes()

function computePhase(now: Date, sunrise: Date | null, sunset: Date | null): SkyPhase {
  const m = minsOf(now)
  const sr = sunrise ? minsOf(sunrise) : 6 * 60 + 45
  const ss = sunset ? minsOf(sunset) : 19 * 60 + 45
  if (m >= sr - 35 && m < sr + 50) return 'dawn'
  if (m >= sr + 50 && m < ss - 50) return 'day'
  if (m >= ss - 50 && m < ss + 35) return 'dusk'
  return 'night'
}

const SKY_GRADIENTS: Record<SkyPhase, { clear: string; overcast: string }> = {
  dawn: {
    clear: 'linear-gradient(180deg, #232a54 0%, #5b4a7e 34%, #c96f6f 62%, #f2ac6a 82%, #ffd9a3 100%)',
    overcast: 'linear-gradient(180deg, #2b3148 0%, #55516b 45%, #8a6f72 78%, #b78d77 100%)',
  },
  day: {
    clear: 'linear-gradient(180deg, #2f6fbd 0%, #5c9ede 45%, #a7d3f2 80%, #dcedfb 100%)',
    overcast: 'linear-gradient(180deg, #55677d 0%, #7e93a6 50%, #b3c1cc 100%)',
  },
  dusk: {
    clear: 'linear-gradient(180deg, #191f4d 0%, #53407e 35%, #b25f68 62%, #e8894f 82%, #ffbd74 100%)',
    overcast: 'linear-gradient(180deg, #232741 0%, #4c4262 48%, #7d5a5e 78%, #a97e63 100%)',
  },
  night: {
    clear: 'linear-gradient(180deg, #040815 0%, #0a1128 45%, #141d3d 80%, #1d2848 100%)',
    overcast: 'linear-gradient(180deg, #05070f 0%, #0b0f1e 50%, #141a2e 100%)',
  },
}

const BALLOON_COLORS = ['#f87171', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#c084fc', '#f472b6']

function Balloon({ color }: { color: string }) {
  return (
    <svg width="106" height="181" viewBox="0 0 88 150" className="pointer-events-none" aria-hidden="true">
      <path
        d="M44 4 C20 4 8 24 8 44 C8 68 28 86 44 86 C60 86 80 68 80 44 C80 24 68 4 44 4 Z"
        fill={color}
      />
      <ellipse cx="30" cy="30" rx="9" ry="15" fill="white" opacity="0.28" transform="rotate(-18 30 30)" />
      <path d="M39 86 L49 86 L44 97 Z" fill={color} />
      <path d="M44 97 C 39 113, 50 126, 44 148" stroke="rgba(255,255,255,0.7)" strokeWidth="1.6" fill="none" />
    </svg>
  )
}

const PUMPKIN_PALETTES = [
  // Classic harvest orange
  { base: '#ea580c', mid: '#f97316', light: '#fb923c', rib: '#c2410c' },
  // Deep autumnal gourd
  { base: '#c2410c', mid: '#ea580c', light: '#f97316', rib: '#9a3412' },
  // Golden autumn squash
  { base: '#d97706', mid: '#f59e0b', light: '#fbbf24', rib: '#b45309' },
]

function Pumpkin({ seed = 0 }: { seed?: number }) {
  const p = PUMPKIN_PALETTES[Math.abs(seed) % PUMPKIN_PALETTES.length]
  return (
    <svg width="112" height="181" viewBox="0 0 96 155" className="pointer-events-none" aria-hidden="true">
      {/* Stem & tendril */}
      <path d="M48 30 C46 17 53 10 59 8 C57 8 51 13 48 20 C46 24 45 30 45 30 Z" fill="#2d6a4f" />
      <path
        d="M51 14 C54 12 57 13 58 15 C59 18 57 20 55 20 C53 20 51 18 52 16"
        stroke="#52b788"
        strokeWidth="1.2"
        fill="none"
        strokeLinecap="round"
      />

      {/* Pumpkin Lobes */}
      <ellipse cx="27" cy="59" rx="16" ry="24" fill={p.base} />
      <ellipse cx="69" cy="59" rx="16" ry="24" fill={p.base} />
      <ellipse cx="37" cy="61" rx="17" ry="26" fill={p.mid} />
      <ellipse cx="59" cy="61" rx="17" ry="26" fill={p.mid} />
      <ellipse cx="48" cy="62" rx="17" ry="27" fill={p.light} />

      {/* Rib Creases */}
      <path d="M37 36 C31 46 30 73 37 85" stroke={p.rib} strokeWidth="1.5" fill="none" opacity="0.65" />
      <path d="M59 36 C65 46 66 73 59 85" stroke={p.rib} strokeWidth="1.5" fill="none" opacity="0.65" />
      <path d="M48 35 C47 45 47 75 48 88" stroke={p.rib} strokeWidth="1.1" fill="none" opacity="0.4" />

      {/* Highlight on front lobe */}
      <ellipse cx="42" cy="50" rx="6" ry="13" fill="white" opacity="0.25" transform="rotate(-18 42 50)" />

      {/* Tether Knot & String lifting photo */}
      <ellipse cx="48" cy="89" rx="4" ry="2.5" fill={p.rib} />
      <path d="M48 89 C44 107 52 126 48 153" stroke="rgba(255,255,255,0.72)" strokeWidth="1.6" fill="none" />
    </svg>
  )
}

const JACK_PARTY_HAT_PALETTES = [
  { cone: '#ec4899', stroke: '#db2777', stripe1: '#38bdf8', stripe2: '#facc15', stripe3: '#a855f7', pom: '#fde047', brim: '#fef08a' }, // Magenta / Rainbow
  { cone: '#8b5cf6', stroke: '#6d28d9', stripe1: '#ec4899', stripe2: '#facc15', stripe3: '#38bdf8', pom: '#f43f5e', brim: '#e0e7ff' }, // Violet / Pink
  { cone: '#06b6d4', stroke: '#0e7490', stripe1: '#f43f5e', stripe2: '#facc15', stripe3: '#a855f7', pom: '#facc15', brim: '#cffafe' }, // Cyan / Fiesta
  { cone: '#f59e0b', stroke: '#b45309', stripe1: '#ec4899', stripe2: '#38bdf8', stripe3: '#10b981', pom: '#ec4899', brim: '#fef3c7' }, // Golden / Confetti
]

function JackOLantern({
  seed = 0,
  hasBirthdayCandle = false,
  hasPartyHat = false,
}: {
  seed?: number
  hasBirthdayCandle?: boolean
  hasPartyHat?: boolean
}) {
  const gradId = useId()
  const hat = JACK_PARTY_HAT_PALETTES[Math.abs(seed) % JACK_PARTY_HAT_PALETTES.length]
  const tilt = (seed % 2 === 0 ? 1 : -1) * (7 + (Math.abs(seed) % 4))
  return (
    <svg
      width="112"
      height="181"
      viewBox="0 0 96 155"
      className="pointer-events-none filter drop-shadow-[0_4px_8px_rgba(0,0,0,0.35)]"
      style={{ willChange: 'transform' }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="50%" cy="55%" r="50%">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="30%" stopColor="#fef08a" />
          <stop offset="68%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#d97706" />
        </radialGradient>
      </defs>

      {/* Soft warm aura glow behind lantern */}
      <circle cx="48" cy="62" r="42" fill="rgba(251, 146, 60, 0.22)" />

      {/* Stem or Festive Birthday Candle (when not wearing party hat) */}
      {!hasPartyHat && (
        hasBirthdayCandle ? (
          <g>
            {/* Candle stick */}
            <rect x="45.5" y="10" width="5" height="22" rx="1.5" fill="#f43f5e" />
            {/* Diagonal stripes on candle */}
            <path d="M 45.5 14 L 50.5 12" stroke="#fef08a" strokeWidth="1.6" />
            <path d="M 45.5 20 L 50.5 18" stroke="#fef08a" strokeWidth="1.6" />
            <path d="M 45.5 26 L 50.5 24" stroke="#fef08a" strokeWidth="1.6" />
            {/* Wick */}
            <line x1="48" y1="10" x2="48" y2="6" stroke="#451a03" strokeWidth="1.2" strokeLinecap="round" />
            {/* Candle Flame Glow */}
            <circle cx="48" cy="2" r="7" fill="rgba(250, 204, 21, 0.35)" />
            {/* Flame Tear */}
            <path d="M 48 -3 C 51 1, 51 5, 48 6 C 45 5, 45 1, 48 -3 Z" fill="#facc15" />
            <path d="M 48 0 C 49.5 2, 49.5 4, 48 5 C 46.5 4, 46.5 2, 48 0 Z" fill="#ffffff" />
            {/* Sparkle stars */}
            <circle cx="42" cy="-1" r="0.8" fill="#fde047" opacity="0.85" />
            <circle cx="54" cy="1" r="0.8" fill="#fde047" opacity="0.85" />
          </g>
        ) : (
          /* Stem */
          <path d="M48 30 C46 17 53 10 59 8 C57 8 51 13 48 20 C46 24 45 30 45 30 Z" fill="#1e3a1f" />
        )
      )}

      {/* Darker Night Pumpkin Lobes */}
      <ellipse cx="27" cy="59" rx="16" ry="24" fill="#9a3412" />
      <ellipse cx="69" cy="59" rx="16" ry="24" fill="#9a3412" />
      <ellipse cx="37" cy="61" rx="17" ry="26" fill="#c2410c" />
      <ellipse cx="59" cy="61" rx="17" ry="26" fill="#c2410c" />
      <ellipse cx="48" cy="62" rx="17" ry="27" fill="#ea580c" />

      {/* Rib Shadows */}
      <path d="M37 36 C31 46 30 73 37 85" stroke="#7c2d12" strokeWidth="1.6" fill="none" opacity="0.75" />
      <path d="M59 36 C65 46 66 73 59 85" stroke="#7c2d12" strokeWidth="1.6" fill="none" opacity="0.75" />

      {/* Festive Birthday Cone Party Hat */}
      {hasPartyHat && (
        <g transform={`translate(48, 36) rotate(${tilt})`}>
          {/* Streamer ribbons trailing from tip */}
          <path d="M 0 -28 Q -5 -22 -10 -15" stroke="#f472b6" strokeWidth="1.2" fill="none" opacity="0.85" strokeLinecap="round" />
          <path d="M 0 -28 Q 5 -20 9 -12" stroke="#38bdf8" strokeWidth="1.2" fill="none" opacity="0.85" strokeLinecap="round" />

          {/* Fluffy Pom-pom on cone tip */}
          <circle cx="0" cy="-28" r="3.5" fill={hat.pom} stroke="#ca8a04" strokeWidth="0.8" />
          <circle cx="-1" cy="-29" r="1.2" fill="#ffffff" opacity="0.8" />

          {/* Main Cone */}
          <path d="M -13 0 L 0 -27 L 13 0 Z" fill={hat.cone} stroke={hat.stroke} strokeWidth="1" />

          {/* Festive Colorful Diagonal Stripes */}
          <path d="M -9 -7 L 0 -27 L 3 -19 Z" fill={hat.stripe1} />
          <path d="M -5 -15 L 0 -27 L -1 -11 Z" fill={hat.stripe2} />
          <path d="M 4 -7 L 0 -27 L 9 0 Z" fill={hat.stripe3} />

          {/* Sparkles on hat */}
          <circle cx="-1" cy="-7" r="1.1" fill="#ffffff" />
          <circle cx="3" cy="-14" r="0.9" fill="#fef08a" />

          {/* Hat Brim Ruffle Trim */}
          <ellipse cx="0" cy="0" rx="13.5" ry="3" fill={hat.brim} stroke={hat.stroke} strokeWidth="0.6" />
          {/* Polka dots on brim */}
          <circle cx="-7" cy="0" r="1" fill={hat.cone} />
          <circle cx="0" cy="0.4" r="1" fill={hat.stripe1} />
          <circle cx="7" cy="0" r="1" fill={hat.stripe3} />
        </g>
      )}

      {/* Glowing Carved Eyes */}
      <polygon points="32,50 43,55 36,63" fill={`url(#${gradId})`} />
      <polygon points="64,50 53,55 60,63" fill={`url(#${gradId})`} />

      {/* Glowing Carved Nose */}
      <polygon points="48,60 43,68 53,68" fill={`url(#${gradId})`} />

      {/* Glowing Carved Toothy Mouth */}
      <path
        d="M26 72 
           L32 77 L32 74 
           L39 78 L39 74 
           L48 80 
           L57 74 L57 78 
           L64 74 L64 77 
           L70 72 
           C65 84 57 88 48 88 
           C39 88 31 84 26 72 Z"
        fill={`url(#${gradId})`}
      />

      {/* Tether Knot & String lifting photo */}
      <ellipse cx="48" cy="89" rx="4" ry="2.5" fill="#7c2d12" />
      <path d="M48 89 C44 107 52 126 48 153" stroke="rgba(255,255,255,0.72)" strokeWidth="1.6" fill="none" />
    </svg>
  )
}

function BirthdayBow({ seed = 0 }: { seed?: number }) {
  const BOW_COLORS = [
    { main: '#ec4899', light: '#f472b6', dark: '#db2777' }, // Pink
    { main: '#f59e0b', light: '#fbbf24', dark: '#d97706' }, // Gold
    { main: '#a855f7', light: '#c084fc', dark: '#9333ea' }, // Violet
    { main: '#06b6d4', light: '#38bdf8', dark: '#0891b2' }, // Cyan
  ]
  const c = BOW_COLORS[Math.abs(seed) % BOW_COLORS.length]

  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      className="pointer-events-none filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.25)]"
      aria-hidden="true"
    >
      <path d="M 22 22 Q 14 30 10 40 L 16 38 L 22 24 Z" fill={c.dark} />
      <path d="M 22 22 Q 30 30 34 40 L 28 38 L 22 24 Z" fill={c.main} />

      <path
        d="M 22 22 C 12 12, 4 14, 4 22 C 4 28, 14 26, 22 22 Z"
        fill={c.light}
        stroke={c.dark}
        strokeWidth="0.8"
      />
      <path d="M 18 20 C 12 18, 8 20, 8 22" stroke={c.dark} strokeWidth="0.8" fill="none" />

      <path
        d="M 22 22 C 32 12, 40 14, 40 22 C 40 28, 30 26, 22 22 Z"
        fill={c.main}
        stroke={c.dark}
        strokeWidth="0.8"
      />
      <path d="M 26 20 C 32 18, 36 20, 36 22" stroke={c.dark} strokeWidth="0.8" fill="none" />

      <circle cx="22" cy="22" r="4.2" fill={c.dark} />
      <circle cx="21" cy="21" r="3.2" fill={c.light} />
      <circle cx="20.5" cy="20.5" r="1.2" fill="#ffffff" opacity="0.8" />
    </svg>
  )
}

function BirthdayCrownTopper({ seed = 0 }: { seed?: number }) {
  const crownId = useMemo(() => `bday_crown_${seed}`, [seed])
  return (
    <div className="relative flex flex-col items-center pointer-events-none select-none filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.38)]">
      <svg
        width="116"
        height="76"
        viewBox="0 0 116 76"
        className="pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${crownId}_gold`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="20%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#facc15" />
            <stop offset="75%" stopColor="#eab308" />
            <stop offset="100%" stopColor="#a16207" />
          </linearGradient>
          <linearGradient id={`${crownId}_gem_pink`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffe4e6" />
            <stop offset="40%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#9f1239" />
          </linearGradient>
          <linearGradient id={`${crownId}_gem_blue`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="40%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>
          <linearGradient id={`${crownId}_ribbon`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#be123c" />
            <stop offset="50%" stopColor="#ec4899" />
            <stop offset="100%" stopColor="#be123c" />
          </linearGradient>
        </defs>

        {/* Crown Arches & Spires */}
        {/* Base back shadow */}
        <path d="M 18 52 Q 58 46 98 52 L 100 58 Q 58 52 16 58 Z" fill="#713f12" />

        {/* Outer Filigree Peaks */}
        <path d="M 20 52 Q 18 38 26 30 Q 32 38 30 52 Z" fill={`url(#${crownId}_gold)`} stroke="#a16207" strokeWidth="0.8" />
        <path d="M 96 52 Q 98 38 90 30 Q 84 38 86 52 Z" fill={`url(#${crownId}_gold)`} stroke="#a16207" strokeWidth="0.8" />

        {/* Mid Peaks */}
        <path d="M 30 52 Q 34 30 44 20 Q 50 32 46 52 Z" fill={`url(#${crownId}_gold)`} stroke="#a16207" strokeWidth="0.8" />
        <path d="M 86 52 Q 82 30 72 20 Q 66 32 70 52 Z" fill={`url(#${crownId}_gold)`} stroke="#a16207" strokeWidth="0.8" />

        {/* Center Majestic Spire */}
        <path d="M 46 52 Q 50 24 58 8 Q 66 24 70 52 Z" fill={`url(#${crownId}_gold)`} stroke="#a16207" strokeWidth="0.9" />

        {/* Open Filigree Heart in Center */}
        <path
          d="M 58 26 C 54 20, 48 22, 50 28 C 51 34, 58 39, 58 42 C 58 39, 65 34, 66 28 C 68 22, 62 20, 58 26 Z"
          fill={`url(#${crownId}_gem_pink)`}
          stroke="#fff1f2"
          strokeWidth="0.8"
        />

        {/* Curved Base Tiara Band */}
        <path d="M 16 51 Q 58 45 100 51 L 98 57 Q 58 51 18 57 Z" fill={`url(#${crownId}_gold)`} stroke="#854d0e" strokeWidth="0.8" />

        {/* Pearl row along base band */}
        {[22, 31, 40, 49, 58, 67, 76, 85, 94].map((cx, i) => (
          <circle key={i} cx={cx} cy={51.5 + Math.sin((i / 8) * Math.PI) * -2.5} r="2.2" fill="#fffbeb" stroke="#ca8a04" strokeWidth="0.5" />
        ))}

        {/* Jewels on Spire Tips */}
        <circle cx="26" cy="30" r="3.2" fill={`url(#${crownId}_gem_blue)`} stroke="#ffffff" strokeWidth="0.6" />
        <circle cx="90" cy="30" r="3.2" fill={`url(#${crownId}_gem_blue)`} stroke="#ffffff" strokeWidth="0.6" />
        <circle cx="44" cy="20" r="3.8" fill={`url(#${crownId}_gem_pink)`} stroke="#ffffff" strokeWidth="0.7" />
        <circle cx="72" cy="20" r="3.8" fill={`url(#${crownId}_gem_pink)`} stroke="#ffffff" strokeWidth="0.7" />

        {/* Top Majestic Star / Diamond on center spire */}
        <g transform="translate(58, 8)">
          <path d="M 0 -7 L 2 -2 L 7 0 L 2 2 L 0 7 L -2 2 L -7 0 L -2 -2 Z" fill="#ffffff" stroke="#fef08a" strokeWidth="0.6" />
          <circle cx="0" cy="0" r="1.8" fill="#fde047" />
        </g>

        {/* Shimmering Star Sparkles */}
        <g style={{ animation: 'crownTwinkle 2s ease-in-out infinite' }}>
          <path d="M 40 14 L 41 16 L 43 17 L 41 18 L 40 20 L 39 18 L 37 17 L 39 16 Z" fill="#ffffff" opacity="0.9" />
          <path d="M 76 14 L 77 16 L 79 17 L 77 18 L 76 20 L 75 18 L 73 17 L 75 16 Z" fill="#ffffff" opacity="0.9" />
        </g>

        {/* Pink Satin Ribbon Banner Underneath */}
        <g transform="translate(16, 58)">
          <polygon points="-6,10 0,2 14,2 14,14 0,14" fill="#9f1239" />
          <polygon points="90,10 84,2 70,2 70,14 84,14" fill="#9f1239" />
          <rect x="6" y="1" width="72" height="15" rx="3.5" fill={`url(#${crownId}_ribbon)`} stroke="#fde047" strokeWidth="0.9" />
          <text
            x="42"
            y="11.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="7"
            fontWeight="900"
            fontFamily="sans-serif"
            letterSpacing="0.8"
            style={{ textShadow: '0 1px 2px rgba(159, 18, 57, 0.6)' }}
          >
            👑 BIRTHDAY GIRL 👑
          </text>
        </g>
      </svg>
      <style>{`
        @keyframes crownTwinkle {
          0%, 100% { opacity: 0.3; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.15); }
        }
      `}</style>
    </div>
  )
}

interface PopBurst {
  id: number
  x: number
  y: number
  color: string
  text: string
}

const BALLOON_POP_MESSAGES = [
  'Pop! 🎈',
  'Happy 9th Birthday! 🎂',
  'Princess Swara! 👑',
  'Make a Wish! ⭐',
  'Superstar! 🌟',
  'Yay Swara! 💖',
  'So Awesome! ✨',
]

function FloatingBirthdayBalloons({ onPop }: { onPop?: () => void }) {
  const [poppedMap, setPoppedMap] = useState<Record<number, boolean>>({})
  const [popBursts, setPopBursts] = useState<PopBurst[]>([])
  const burstsTimerRef = useRef<ReturnType<typeof setTimeout>[]>([])

  const balloons = useMemo(
    () => [
      { id: 0, left: '8%', delay: '0s', dur: '16s', scale: 0.95, color: '#ec4899', shine: '#fbcfe8' },
      { id: 1, left: '22%', delay: '5s', dur: '19s', scale: 1.1, color: '#38bdf8', shine: '#bae6fd' },
      { id: 2, left: '38%', delay: '9s', dur: '17s', scale: 0.9, color: '#f43f5e', shine: '#ffe4e6' },
      { id: 3, left: '62%', delay: '13s', dur: '18s', scale: 1.05, color: '#a855f7', shine: '#f3e8ff' },
      { id: 4, left: '76%', delay: '2s', dur: '17s', scale: 1.0, color: '#facc15', shine: '#fef9c3' },
      { id: 5, left: '88%', delay: '8s', dur: '18s', scale: 0.9, color: '#34d399', shine: '#d1fae5' },
    ],
    [],
  )

  const bows = useMemo(
    () => [
      { left: '16%', delay: '3s', dur: '21s', scale: 0.9, seed: 0 },
      { left: '82%', delay: '7s', dur: '23s', scale: 0.95, seed: 1 },
      { left: '48%', delay: '12s', dur: '25s', scale: 0.85, seed: 2 },
    ],
    [],
  )

  const handlePop = (id: number, color: string, e: React.MouseEvent | React.TouchEvent | React.PointerEvent) => {
    e.stopPropagation()
    if (poppedMap[id]) return

    onPop?.()
    playBalloonPopSound()

    let clientX = window.innerWidth / 2
    let clientY = window.innerHeight / 2
    if ('clientX' in e && typeof e.clientX === 'number' && e.clientX > 0) {
      clientX = e.clientX
      clientY = e.clientY
    } else if ('touches' in e && e.touches.length > 0) {
      clientX = e.touches[0].clientX
      clientY = e.touches[0].clientY
    } else {
      const target = e.currentTarget as HTMLElement
      const rect = target.getBoundingClientRect()
      clientX = rect.left + rect.width / 2
      clientY = rect.top + rect.height / 2
    }

    const burstId = Date.now() + Math.random()
    const msg = BALLOON_POP_MESSAGES[Math.floor(Math.random() * BALLOON_POP_MESSAGES.length)]

    setPoppedMap((prev) => ({ ...prev, [id]: true }))
    setPopBursts((prev) => [...prev, { id: burstId, x: clientX, y: clientY, color, text: msg }])

    // Respawns balloon after 4s
    const respawnTimer = setTimeout(() => {
      setPoppedMap((prev) => ({ ...prev, [id]: false }))
    }, 4000)

    // Cleans up burst after 1.8s
    const burstCleanupTimer = setTimeout(() => {
      setPopBursts((prev) => prev.filter((b) => b.id !== burstId))
    }, 1800)

    burstsTimerRef.current.push(respawnTimer, burstCleanupTimer)
  }

  useEffect(() => {
    return () => {
      burstsTimerRef.current.forEach(clearTimeout)
    }
  }, [])

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-20 select-none">
      {balloons.map((b) => {
        const isPopped = Boolean(poppedMap[b.id])
        return (
          <div
            key={b.id}
            className={`absolute -bottom-40 transition-transform ${
              isPopped
                ? 'opacity-0 pointer-events-none scale-0'
                : 'pointer-events-auto cursor-pointer active:scale-90'
            }`}
            style={{
              left: b.left,
              animation: isPopped ? 'none' : `floatUpBalloon ${b.dur} linear infinite`,
              animationDelay: b.delay,
              transform: isPopped ? 'scale(0)' : `scale(${b.scale})`,
            }}
            onPointerDown={(e) => {
              e.stopPropagation()
            }}
            onTouchStart={(e) => {
              e.stopPropagation()
              handlePop(b.id, b.color, e)
            }}
            onTouchEnd={(e) => {
              e.stopPropagation()
            }}
            onClick={(e) => {
              e.stopPropagation()
              handlePop(b.id, b.color, e)
            }}
            title="Tap to pop!"
          >
            <svg
              width="70"
              height="180"
              viewBox="0 0 70 180"
              className="filter drop-shadow-[0_6px_12px_rgba(0,0,0,0.25)] hover:brightness-110 transition-all"
            >
              <path
                d="M 35 10 C 14 10, 4 30, 4 52 C 4 76, 26 95, 33 100 L 32 105 L 38 105 L 37 100 C 44 95, 66 76, 66 52 C 66 30, 56 10, 35 10 Z"
                fill={b.color}
              />
              <ellipse cx="24" cy="38" rx="8" ry="16" fill={b.shine} opacity="0.45" transform="rotate(-25 24 38)" />
              <circle cx="20" cy="24" r="3" fill="#ffffff" opacity="0.75" />
              <polygon points="32,104 38,104 35,108" fill={b.color} />
              <path
                d="M 35 108 Q 30 120 40 135 T 32 155 T 42 175"
                stroke="rgba(255,255,255,0.7)"
                strokeWidth="1.4"
                fill="none"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )
      })}

      {bows.map((b, i) => (
        <div
          key={`bow-${i}`}
          className="absolute -bottom-24"
          style={{
            left: b.left,
            animation: `floatUpBalloon ${b.dur} linear infinite`,
            animationDelay: b.delay,
            transform: `scale(${b.scale})`,
          }}
        >
          <BirthdayBow seed={b.seed} />
        </div>
      ))}

      {/* Pop Particle & Message Bursts */}
      {popBursts.map((p) => (
        <div
          key={p.id}
          className="fixed pointer-events-none z-50 -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${p.x}px`, top: `${p.y}px` }}
        >
          {/* Confetti Sparks Ring */}
          {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg, idx) => (
            <div
              key={idx}
              className="absolute w-2 h-2 rounded-full"
              style={{
                backgroundColor: idx % 2 === 0 ? p.color : '#fde047',
                boxShadow: `0 0 6px ${p.color}`,
                animation: `balloonPopSpark 0.75s cubic-bezier(0.2, 0.9, 0.3, 1) forwards`,
                ['--angle' as string]: `${deg}deg`,
              }}
            />
          ))}
          {/* Celebratory Message Pill */}
          <div
            className="whitespace-nowrap px-3.5 py-1.5 rounded-full font-black text-xs sm:text-sm tracking-wide shadow-xl border border-pink-300/80 bg-white/95 text-pink-600"
            style={{ animation: 'balloonMsgFloat 1.6s ease-out forwards' }}
          >
            {p.text}
          </div>
        </div>
      ))}

      <style>{`
        @keyframes floatUpBalloon {
          0% { transform: translateY(0) rotate(0deg); opacity: 0; }
          5% { opacity: 0.95; }
          90% { opacity: 0.95; }
          100% { transform: translateY(-130vh) rotate(8deg); opacity: 0; }
        }
        @keyframes balloonPopSpark {
          0% { transform: rotate(var(--angle)) translateX(0) scale(1.4); opacity: 1; }
          100% { transform: rotate(var(--angle)) translateX(48px) scale(0.2); opacity: 0; }
        }
        @keyframes balloonMsgFloat {
          0% { transform: translateY(0) scale(0.6); opacity: 0; }
          15% { transform: translateY(-12px) scale(1.1); opacity: 1; }
          30% { transform: translateY(-20px) scale(1); opacity: 1; }
          80% { transform: translateY(-42px) scale(0.98); opacity: 0.95; }
          100% { transform: translateY(-56px) scale(0.9); opacity: 0; }
        }
      `}</style>
    </div>
  )
}

function NewYearBallDropTopper({ seed = 0 }: { seed?: number }) {
  const p = seed % 3
  const spireGradId = useMemo(() => `ny_spire_${seed}`, [seed])
  const baseGradId = useMemo(() => `ny_base_${seed}`, [seed])
  const auraGradId = useMemo(() => `ny_aura_${seed}`, [seed])

  // Sparkle tone themes:
  // 0: Classic Waterford Crystal (Diamond / Ice Blue / Silver)
  // 1: Champagne Gold (24K Gold / Warm Amber / Diamond)
  // 2: Prismatic Neon Aurora (Cyan / Magenta / Diamond)
  const theme = useMemo(() => {
    if (p === 1) {
      return {
        aura: 'rgba(245, 158, 11, 0.45)',
        baseCore: '#fef08a',
        baseRim: '#b45309',
        facet1: '#fde047',
        facet2: '#f59e0b',
        facet3: '#ffffff',
        accentGlint: '#fbbf24',
        ribbon1: '#f59e0b',
        ribbon2: '#d97706',
      }
    }
    if (p === 2) {
      return {
        aura: 'rgba(236, 72, 153, 0.4)',
        baseCore: '#e0e7ff',
        baseRim: '#4338ca',
        facet1: '#38bdf8',
        facet2: '#ec4899',
        facet3: '#ffffff',
        accentGlint: '#a855f7',
        ribbon1: '#a855f7',
        ribbon2: '#38bdf8',
      }
    }
    return {
      aura: 'rgba(186, 230, 253, 0.45)',
      baseCore: '#ffffff',
      baseRim: '#334155',
      facet1: '#e0f2fe',
      facet2: '#cbd5e1',
      facet3: '#ffffff',
      accentGlint: '#38bdf8',
      ribbon1: '#e2e8f0',
      ribbon2: '#94a3b8',
    }
  }, [p])

  return (
    <svg
      width="70"
      height="112"
      viewBox="0 0 96 155"
      className="pointer-events-none filter drop-shadow-[0_6px_16px_rgba(0,0,0,0.35)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={spireGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>

        <radialGradient id={baseGradId} cx="35%" cy="32%" r="65%">
          <stop offset="0%" stopColor={theme.baseCore} />
          <stop offset="60%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor={theme.baseRim} />
        </radialGradient>

        <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={theme.aura} />
          <stop offset="65%" stopColor={theme.aura} stopOpacity="0.4" />
          <stop offset="100%" stopColor={theme.aura} stopOpacity="0" />
        </radialGradient>
      </defs>

      <style>{`
        @keyframes nyGlintSpin {
          0% { transform: rotate(0deg) scale(0.85); opacity: 0.7; }
          50% { transform: rotate(90deg) scale(1.35); opacity: 1; }
          100% { transform: rotate(180deg) scale(0.85); opacity: 0.7; }
        }
        @keyframes nyFacetTwinkle1 {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 0.98; }
        }
        @keyframes nyFacetTwinkle2 {
          0%, 100% { opacity: 0.9; }
          50% { opacity: 0.35; }
        }
        @keyframes nyFacetTwinkle3 {
          0%, 100% { opacity: 0.8; }
          25% { opacity: 0.3; }
          75% { opacity: 1; }
        }
        @keyframes nyBeaconPulse {
          0%, 100% { transform: scale(1); opacity: 0.6; }
          50% { transform: scale(1.45); opacity: 1; }
        }
        @keyframes nyStreamerWave {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(2.5deg); }
        }
      `}</style>

      {/* --- 1. Top Spire & Mast Flagpole --- */}
      <line x1="48" y1="2" x2="48" y2="28" stroke={`url(#${spireGradId})`} strokeWidth="3.2" strokeLinecap="round" />
      <line x1="48" y1="4" x2="48" y2="28" stroke="#ffffff" strokeWidth="1" strokeLinecap="round" opacity="0.8" />
      {/* Finial Beacon Light */}
      <g transform="translate(48, 5)">
        <circle cx="0" cy="0" r="7" fill={theme.accentGlint} opacity="0.4" style={{ animation: 'nyBeaconPulse 1.6s ease-in-out infinite' }} />
        <circle cx="0" cy="0" r="3.2" fill="#ffffff" />
        <circle cx="0" cy="0" r="1.5" fill="#fef08a" />
      </g>
      {/* Spire Collar */}
      <ellipse cx="48" cy="27" rx="7" ry="2.6" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.8" />

      {/* --- 2. The Geodesic Crystal Ball (Waterford Crystal Ball Drop) --- */}
      {/* Radiant Glowing Aura Behind Sphere */}
      <circle cx="48" cy="58" r="33" fill={`url(#${auraGradId})`} />

      {/* Base Spherical Core */}
      <circle cx="48" cy="58" r="26.5" fill={`url(#${baseGradId})`} stroke="#e2e8f0" strokeWidth="1" />

      {/* Geodesic Crystalline Facet Lattice */}
      <g stroke="#ffffff" strokeWidth="0.65" strokeLinejoin="round" opacity="0.95">
        {/* Top Dome Facets */}
        <polygon points="48,31.5 41,39 48,43" fill="#ffffff" opacity="0.9" style={{ animation: 'nyFacetTwinkle1 1.4s ease-in-out infinite' }} />
        <polygon points="48,31.5 48,43 55,39" fill={theme.facet1} opacity="0.85" style={{ animation: 'nyFacetTwinkle2 1.8s ease-in-out infinite' }} />
        <polygon points="48,31.5 55,39 65,42" fill={theme.facet2} opacity="0.75" />
        <polygon points="48,31.5 31,42 41,39" fill={theme.facet1} opacity="0.8" />
        <polygon points="48,31.5 24,46 31,42" fill={theme.facet2} opacity="0.7" />
        <polygon points="48,31.5 65,42 72,46" fill="#ffffff" opacity="0.85" />

        {/* Upper Equator Row */}
        <polygon points="41,39 48,43 42,52" fill={theme.facet3} opacity="0.95" />
        <polygon points="48,43 55,39 54,52" fill="#ffffff" opacity="0.9" style={{ animation: 'nyFacetTwinkle3 1.2s ease-in-out infinite' }} />
        <polygon points="48,43 42,52 54,52" fill={theme.facet1} opacity="0.9" style={{ animation: 'nyFacetTwinkle1 1.5s ease-in-out infinite' }} />
        <polygon points="31,42 41,39 33,52" fill={theme.facet2} opacity="0.8" />
        <polygon points="41,39 42,52 33,52" fill="#ffffff" opacity="0.85" />
        <polygon points="55,39 65,42 63,52" fill={theme.facet2} opacity="0.8" />
        <polygon points="55,39 54,52 63,52" fill="#ffffff" opacity="0.85" />
        <polygon points="24,46 31,42 24,56" fill={theme.facet1} opacity="0.75" />
        <polygon points="31,42 33,52 24,56" fill={theme.facet3} opacity="0.8" />
        <polygon points="65,42 72,46 72,56" fill={theme.facet1} opacity="0.75" />
        <polygon points="65,42 63,52 72,56" fill={theme.facet3} opacity="0.8" />

        {/* Equator Center Belt */}
        <polygon points="24,56 33,52 34,64" fill="#ffffff" opacity="0.9" style={{ animation: 'nyFacetTwinkle2 1.6s ease-in-out infinite' }} />
        <polygon points="33,52 42,52 39,64" fill={theme.facet1} opacity="0.85" />
        <polygon points="33,52 39,64 34,64" fill={theme.facet2} opacity="0.8" />
        <polygon points="42,52 54,52 48,64" fill="#ffffff" opacity="0.95" style={{ animation: 'nyFacetTwinkle1 1.3s ease-in-out infinite' }} />
        <polygon points="42,52 48,64 39,64" fill={theme.facet3} opacity="0.9" />
        <polygon points="54,52 63,52 57,64" fill={theme.facet1} opacity="0.85" />
        <polygon points="54,52 48,64 57,64" fill={theme.facet2} opacity="0.85" style={{ animation: 'nyFacetTwinkle3 1.7s ease-in-out infinite' }} />
        <polygon points="63,52 72,56 62,64" fill="#ffffff" opacity="0.9" />
        <polygon points="63,52 62,64 57,64" fill={theme.facet3} opacity="0.8" />

        {/* Lower Equator & Lower Dome */}
        <polygon points="34,64 39,64 41,74" fill={theme.facet2} opacity="0.8" />
        <polygon points="39,64 48,64 45,74" fill="#ffffff" opacity="0.9" style={{ animation: 'nyFacetTwinkle2 1.5s ease-in-out infinite' }} />
        <polygon points="39,64 45,74 41,74" fill={theme.facet1} opacity="0.85" />
        <polygon points="48,64 57,64 51,74" fill="#ffffff" opacity="0.9" style={{ animation: 'nyFacetTwinkle1 1.6s ease-in-out infinite' }} />
        <polygon points="48,64 51,74 45,74" fill={theme.facet3} opacity="0.85" />
        <polygon points="57,64 62,64 55,74" fill={theme.facet2} opacity="0.8" />
        <polygon points="57,64 55,74 51,74" fill={theme.facet1} opacity="0.85" />

        {/* Bottom Cap Facets */}
        <polygon points="41,74 45,74 48,84.5" fill="#ffffff" opacity="0.9" />
        <polygon points="45,74 51,74 48,84.5" fill={theme.facet1} opacity="0.85" />
        <polygon points="51,74 55,74 48,84.5" fill={theme.facet2} opacity="0.8" />
        <polygon points="34,64 41,74 48,84.5" fill={theme.facet3} opacity="0.75" />
        <polygon points="55,74 62,64 48,84.5" fill={theme.facet3} opacity="0.75" />
      </g>

      {/* Gloss Specular Arc on Left Edge */}
      <path
        d="M 27 44 C 23 52 23 64 27 72"
        stroke="#ffffff"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
        opacity="0.85"
      />

      {/* --- 3. Dazzling Starburst Glints (Diamond Reflections) --- */}
      {/* Major 8-Point Diamond Star Glint (Upper Left, x=36, y=46) */}
      <g transform="translate(36, 46)">
        <g style={{ animation: 'nyGlintSpin 3.2s ease-in-out infinite' }}>
          <path
            d="M 0 -11 Q 0 0 -11 0 Q 0 0 0 11 Q 0 0 11 0 Q 0 0 0 -11 Z"
            fill="#ffffff"
          />
          <path
            d="M -6 -6 Q 0 0 6 -6 Q 0 0 6 6 Q 0 0 -6 6 Q 0 0 -6 -6 Z"
            fill={theme.accentGlint}
            opacity="0.75"
          />
          <circle cx="0" cy="0" r="2.2" fill="#ffffff" />
        </g>
      </g>

      {/* Secondary 4-Point Star Glint (Right Equator, x=58, y=60) */}
      <g transform="translate(58, 60)">
        <g style={{ animation: 'nyGlintSpin 2.6s ease-in-out infinite', animationDelay: '0.9s' }}>
          <path
            d="M 0 -8 Q 0 0 -8 0 Q 0 0 0 8 Q 0 0 8 0 Q 0 0 0 -8 Z"
            fill="#ffffff"
          />
          <circle cx="0" cy="0" r="1.6" fill={theme.accentGlint} />
        </g>
      </g>

      {/* Tertiary 4-Point Star Glint (Top Center, x=48, y=36) */}
      <g transform="translate(48, 36)">
        <g style={{ animation: 'nyGlintSpin 2.2s ease-in-out infinite', animationDelay: '1.5s' }}>
          <path
            d="M 0 -6 Q 0 0 -6 0 Q 0 0 0 6 Q 0 0 6 0 Q 0 0 0 -6 Z"
            fill="#ffffff"
          />
          <circle cx="0" cy="0" r="1.2" fill="#ffffff" />
        </g>
      </g>

      {/* Scattered Diamond Sparkle Dust */}
      <circle cx="21" cy="42" r="1.2" fill="#ffffff" opacity="0.8" style={{ animation: 'nyFacetTwinkle1 1.5s infinite' }} />
      <circle cx="74" cy="48" r="1.4" fill={theme.accentGlint} opacity="0.85" style={{ animation: 'nyFacetTwinkle2 1.7s infinite' }} />
      <circle cx="26" cy="74" r="1.3" fill="#ffffff" opacity="0.75" style={{ animation: 'nyFacetTwinkle3 1.9s infinite' }} />
      <circle cx="70" cy="68" r="1.1" fill={theme.accentGlint} opacity="0.8" style={{ animation: 'nyFacetTwinkle1 2.1s infinite' }} />

      {/* --- 4. Base Collar & Celebratory New Year Streamers --- */}
      <ellipse cx="48" cy="86" rx="7.5" ry="2.8" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.8" />

      {/* Metallic Party Ribbon Streamers */}
      <g style={{ animation: 'nyStreamerWave 4.5s ease-in-out infinite', transformOrigin: '48px 88px' }}>
        {/* Left Curled Ribbon */}
        <path
          d="M 45 88 Q 32 96 28 108 Q 24 118 30 126"
          stroke={theme.ribbon1}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M 46 89 Q 34 97 30 109"
          stroke="#ffffff"
          strokeWidth="0.8"
          strokeLinecap="round"
          fill="none"
          opacity="0.85"
        />

        {/* Right Curled Ribbon */}
        <path
          d="M 51 88 Q 64 96 68 108 Q 72 118 66 126"
          stroke={theme.ribbon2}
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M 50 89 Q 62 97 66 109"
          stroke="#ffffff"
          strokeWidth="0.8"
          strokeLinecap="round"
          fill="none"
          opacity="0.85"
        />

        {/* Center Rosette Knot Medallion */}
        <circle cx="48" cy="89.5" r="4.2" fill={theme.ribbon1} stroke="#ffffff" strokeWidth="1" />
        <circle cx="48" cy="89.5" r="2" fill="#ffffff" />
      </g>

      {/* --- 5. Suspension Cable Lifting Photo Card --- */}
      {/* Anchor knot at bottom of ribbons */}
      <ellipse cx="48" cy="94" rx="3.5" ry="2" fill="#94a3b8" />
      {/* Metallic Twisted Silver/Gold Cable */}
      <path
        d="M 48 94 C 44 114 52 134 48 153"
        stroke="rgba(255,255,255,0.9)"
        strokeWidth="1.8"
        fill="none"
      />
      <path
        d="M 48 94 C 44 114 52 134 48 153"
        stroke={theme.accentGlint}
        strokeWidth="1.8"
        strokeDasharray="3 3"
        fill="none"
        opacity="0.75"
      />
    </svg>
  )
}

function CandyCane({ seed = 0 }: { seed?: number }) {
  const flip = seed % 2 === 0
  const canePath = flip
    ? 'M 36 94 L 36 38 C 36 12, 68 12, 68 36'
    : 'M 60 94 L 60 38 C 60 12, 28 12, 28 36'

  // Safe sanitized mask ID with NO colons (Android WebView / WebKit compatibility)
  const maskId = useMemo(() => `cc_mask_${seed}_${flip ? 'l' : 'r'}`, [seed, flip])

  return (
    <svg
      width="112"
      height="181"
      viewBox="0 0 96 155"
      className="pointer-events-none filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.3)]"
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <path
            d={canePath}
            stroke="white"
            strokeWidth="16"
            strokeLinecap="round"
            fill="none"
          />
        </mask>
      </defs>

      {/* Guaranteed base path with direct red and white stripes */}
      <path
        d={canePath}
        stroke="#dc2626"
        strokeWidth="16"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={canePath}
        stroke="#ffffff"
        strokeWidth="16"
        strokeDasharray="12 12"
        strokeLinecap="butt"
        fill="none"
      />

      {/* Masked diagonal peppermint candy stripes with green pin-stripe accents */}
      <g mask={`url(#${maskId})`}>
        <rect x="0" y="0" width="96" height="155" fill="#ffffff" />
        {[-36, -20, -4, 12, 28, 44, 60, 76, 92, 108, 124].map((offset) => (
          <g key={offset} transform="rotate(-35 48 48)">
            <rect
              x="-20"
              y={offset}
              width="140"
              height="8"
              fill="#dc2626"
            />
            <rect
              x="-20"
              y={offset + 9.5}
              width="140"
              height="2"
              fill="#15803d"
            />
          </g>
        ))}
        {/* Gloss highlight */}
        <path
          d={flip ? 'M 33 92 L 33 38 C 33 15, 65 15, 65 34' : 'M 63 92 L 63 38 C 63 15, 31 15, 31 34'}
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.75"
        />
      </g>

      {/* Satin Ribbon Bow tied around the cane at y=62 */}
      <g transform={`translate(${flip ? 36 : 60}, 62)`}>
        <path d="M -4 2 Q -12 16 -16 28 L -8 24 Q -6 14 -2 4 Z" fill="#15803d" />
        <path d="M 4 2 Q 12 16 16 28 L 8 24 Q 6 14 2 4 Z" fill="#15803d" />
        <path d="M 0 0 C -18 -12, -22 10, 0 2 Z" fill="#16a34a" />
        <path d="M 0 0 C 18 -12, 22 10, 0 2 Z" fill="#16a34a" />
        <ellipse cx="0" cy="1" rx="4.5" ry="3.5" fill="#eab308" stroke="#ca8a04" strokeWidth="0.8" />
      </g>

      {/* Tether knot and string lifting photo card */}
      <ellipse cx={flip ? 36 : 60} cy="92" rx="3.5" ry="2" fill="#b91c1c" />
      <path
        d={`M ${flip ? 36 : 60} 93 C 44 112 52 130 48 153`}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="1.6"
        fill="none"
      />
    </svg>
  )
}

function ParadeSvg({ celebrating }: { celebrating: boolean }) {
  return (
    <div className="relative filter drop-shadow-[0_8px_16px_rgba(0,0,0,0.3)]">
      <svg
        width="420"
        height="125"
        viewBox="0 0 420 125"
        className="pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="wagon_red" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f87171" />
            <stop offset="40%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#b91c1c" />
          </linearGradient>
          <linearGradient id="puppy_gold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="40%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <linearGradient id="cake_strawb" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f472b6" />
            <stop offset="100%" stopColor="#db2777" />
          </linearGradient>
        </defs>

        {/* Wagon Pull Cord */}
        <path
          d="M 330 76 Q 300 84 275 88"
          stroke="#ca8a04"
          strokeWidth="2.2"
          strokeDasharray="4 2"
          fill="none"
        />

        {/* 1. TRAILING DACHSHUND PUPPY */}
        <g transform="translate(20, 30)">
          {/* Heart Balloon */}
          <g style={{ animation: 'paradeBalloonWobble 3s ease-in-out infinite' }}>
            <path
              d="M 68 8 C 68 -2, 58 -8, 52 -2 C 46 -8, 36 -2, 36 8 C 36 18, 52 30, 52 30 C 52 30, 68 18, 68 8 Z"
              fill="#f43f5e"
            />
            <path d="M 52 30 Q 58 45 68 62" stroke="rgba(255,255,255,0.7)" strokeWidth="1.2" fill="none" />
          </g>
          {/* Dachshund Body */}
          <g style={{ animation: celebrating ? 'paradeHappyHop 0.5s ease-in-out infinite' : 'paradeTrot 0.45s ease-in-out infinite' }}>
            {/* Tail */}
            <path
              d="M 12 56 Q 2 45 6 36"
              stroke="#78350f"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
              style={{ transformOrigin: '12px 56px', animation: 'paradeTailWag 0.25s ease-in-out infinite alternate' }}
            />
            {/* Long Brown Body */}
            <rect x="12" y="52" width="54" height="20" rx="9" fill="#92400e" />
            {/* Paws */}
            <rect x="18" y="70" width="7" height="12" rx="3" fill="#78350f" />
            <rect x="29" y="70" width="7" height="12" rx="3" fill="#92400e" />
            <rect x="48" y="70" width="7" height="12" rx="3" fill="#78350f" />
            <rect x="58" y="70" width="7" height="12" rx="3" fill="#92400e" />
            {/* Head */}
            <circle cx="68" cy="48" r="13" fill="#92400e" />
            <path d="M 66 42 Q 60 38 60 54 Q 66 56 68 50" fill="#78350f" />
            <circle cx="74" cy="46" r="2.2" fill="#0f172a" />
            <circle cx="75" cy="45" r="0.8" fill="#ffffff" />
            {/* Snout & Nose */}
            <ellipse cx="78" cy="51" rx="6" ry="4" fill="#78350f" />
            <circle cx="82" cy="50" r="1.8" fill="#0f172a" />
            {/* Pink Bowtie */}
            <polygon points="65,58 72,55 72,61" fill="#ec4899" />
            <polygon points="79,58 72,55 72,61" fill="#ec4899" />
            <circle cx="72" cy="58" r="2" fill="#f43f5e" />
          </g>
        </g>

        {/* 2. THE CLASSIC RED WAGON */}
        <g transform="translate(110, 0)">
          {/* Bobbing Balloon tied to Wagon */}
          <g style={{ animation: 'paradeBalloonWobble 3.5s ease-in-out infinite' }}>
            <ellipse cx="8" cy="24" rx="11" ry="14" fill="#ec4899" />
            <ellipse cx="5" cy="20" rx="3" ry="6" fill="#fbcfe8" opacity="0.6" transform="rotate(-20 5 20)" />
            <polygon points="6,38 10,38 8,42" fill="#ec4899" />
            <path d="M 8 42 Q 4 58 12 72" stroke="rgba(255,255,255,0.75)" strokeWidth="1.2" fill="none" />
          </g>

          {/* Cargo: 2-Tier Birthday Cake */}
          <g transform="translate(24, 28)">
            {/* Bottom tier */}
            <rect x="0" y="24" width="56" height="20" rx="3" fill="#fbcfe8" stroke="#f472b6" strokeWidth="1.2" />
            <path d="M 0 28 Q 6 34 12 28 Q 18 34 24 28 Q 30 34 36 28 Q 42 34 48 28 Q 54 34 56 28 L 56 24 L 0 24 Z" fill="url(#cake_strawb)" />
            {/* Top tier */}
            <rect x="9" y="8" width="38" height="17" rx="3" fill="#ffffff" stroke="#f472b6" strokeWidth="1.2" />
            <path d="M 9 12 Q 15 17 21 12 Q 27 17 33 12 Q 39 17 47 12 L 47 8 L 9 8 Z" fill="url(#cake_strawb)" />
            {/* Candles */}
            {[17, 28, 39].map((cx, i) => (
              <g key={i} transform={`translate(${cx}, 0)`}>
                <rect x="-1.5" y="0" width="3" height="8" rx="0.5" fill={i === 1 ? '#38bdf8' : '#facc15'} />
                <path
                  d="M 0 -4 Q 2.5 -1 0 1 Q -2.5 -1 0 -4 Z"
                  fill="#f97316"
                  style={{ animation: 'paradeFlame 0.6s ease-in-out infinite alternate' }}
                />
                <circle cx="0" cy="-1" r="1.2" fill="#fef08a" />
              </g>
            ))}
          </g>

          {/* Cargo: Wrapped Gift Boxes */}
          <g transform="translate(86, 32)">
            <rect x="0" y="16" width="24" height="24" rx="2" fill="#c084fc" />
            <rect x="10" y="16" width="4" height="24" fill="#fde047" />
            <rect x="0" y="26" width="24" height="4" fill="#fde047" />
            <rect x="22" y="12" width="24" height="28" rx="2" fill="#38bdf8" />
            <rect x="32" y="12" width="4" height="28" fill="#f43f5e" />
            <rect x="22" y="24" width="24" height="4" fill="#f43f5e" />
            <rect x="8" y="0" width="20" height="17" rx="2" fill="#f472b6" />
            <rect x="16" y="0" width="4" height="17" fill="#ffffff" />
            <rect x="8" y="7" width="20" height="3" fill="#ffffff" />
            <ellipse cx="14" cy="-1" rx="4" ry="2" fill="#ffffff" transform="rotate(-30 14 -1)" />
            <ellipse cx="22" cy="-1" rx="4" ry="2" fill="#ffffff" transform="rotate(30 22 -1)" />
          </g>

          {/* 3. DRUMMER KITTEN */}
          <g transform="translate(122, 28)">
            <ellipse cx="14" cy="30" rx="11" ry="14" fill="#ea580c" />
            <ellipse cx="14" cy="32" rx="7" ry="10" fill="#fff7ed" />
            <circle cx="14" cy="14" r="10" fill="#ea580c" />
            <polygon points="6,8 3,0 11,5" fill="#ea580c" />
            <polygon points="5,7 4,2 9,5" fill="#fbcfe8" />
            <polygon points="22,8 25,0 17,5" fill="#ea580c" />
            <polygon points="23,7 24,2 19,5" fill="#fbcfe8" />
            <circle cx="11" cy="13" r="1.5" fill="#0f172a" />
            <circle cx="17" cy="13" r="1.5" fill="#0f172a" />
            <circle cx="14" cy="16" r="1" fill="#f43f5e" />
            <polygon points="10,6 14,-6 18,6" fill="#38bdf8" />
            <circle cx="14" cy="-6" r="2" fill="#fde047" />

            {/* Drum & Drumsticks */}
            <g transform="translate(4, 28)">
              <ellipse cx="10" cy="12" rx="10" ry="4" fill="#94a3b8" stroke="#475569" strokeWidth="1" />
              <rect x="0" y="12" width="20" height="10" fill="#f43f5e" />
              <ellipse cx="10" cy="22" rx="10" ry="4" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
              <line
                x1="4"
                y1="6"
                x2="9"
                y2="12"
                stroke="#facc15"
                strokeWidth="1.8"
                style={{ transformOrigin: '4px 6px', animation: 'paradeDrumL 0.25s ease-in-out infinite alternate' }}
              />
              <line
                x1="16"
                y1="6"
                x2="11"
                y2="12"
                stroke="#facc15"
                strokeWidth="1.8"
                style={{ transformOrigin: '16px 6px', animation: 'paradeDrumR 0.25s ease-in-out infinite alternate' }}
              />
            </g>

            {/* Floating Musical Notes */}
            <g style={{ animation: 'paradeMusicFloat 2s ease-out infinite' }}>
              <text x="22" y="4" fill="#ec4899" fontSize="11" fontWeight="bold">♪</text>
              <text x="28" y="-6" fill="#38bdf8" fontSize="13" fontWeight="bold">♫</text>
            </g>
          </g>

          {/* Red Wooden Wagon Body */}
          <rect x="12" y="70" width="144" height="30" rx="5" fill="url(#wagon_red)" stroke="#991b1b" strokeWidth="2" />
          <line x1="14" y1="80" x2="154" y2="80" stroke="#7f1d1d" strokeWidth="1" opacity="0.6" />
          <line x1="14" y1="90" x2="154" y2="90" stroke="#7f1d1d" strokeWidth="1" opacity="0.6" />
          <rect x="152" y="78" width="12" height="6" rx="2" fill="#475569" />

          {/* Yellow Spoke Wheels */}
          <g transform="translate(36, 102)">
            <circle cx="0" cy="0" r="15" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
            <circle cx="0" cy="0" r="11" fill="none" stroke="#eab308" strokeWidth="1.2" />
            <g style={{ animation: 'paradeWheelSpin 1.4s linear infinite' }}>
              <line x1="-11" y1="0" x2="11" y2="0" stroke="#a16207" strokeWidth="1.4" />
              <line x1="0" y1="-11" x2="0" y2="11" stroke="#a16207" strokeWidth="1.4" />
              <line x1="-8" y1="-8" x2="8" y2="8" stroke="#a16207" strokeWidth="1.4" />
              <line x1="-8" y1="8" x2="8" y2="-8" stroke="#a16207" strokeWidth="1.4" />
            </g>
            <circle cx="0" cy="0" r="4.5" fill="#f1f5f9" stroke="#475569" strokeWidth="1.2" />
          </g>
          <g transform="translate(132, 102)">
            <circle cx="0" cy="0" r="15" fill="#facc15" stroke="#ca8a04" strokeWidth="2.5" />
            <circle cx="0" cy="0" r="11" fill="none" stroke="#eab308" strokeWidth="1.2" />
            <g style={{ animation: 'paradeWheelSpin 1.4s linear infinite' }}>
              <line x1="-11" y1="0" x2="11" y2="0" stroke="#a16207" strokeWidth="1.4" />
              <line x1="0" y1="-11" x2="0" y2="11" stroke="#a16207" strokeWidth="1.4" />
              <line x1="-8" y1="-8" x2="8" y2="8" stroke="#a16207" strokeWidth="1.4" />
              <line x1="-8" y1="8" x2="8" y2="-8" stroke="#a16207" strokeWidth="1.4" />
            </g>
            <circle cx="0" cy="0" r="4.5" fill="#f1f5f9" stroke="#475569" strokeWidth="1.2" />
          </g>
        </g>

        {/* 4. LEADING GOLDEN RETRIEVER PUPPY */}
        <g transform="translate(295, 26)">
          <g style={{ animation: celebrating ? 'paradeHappyHop 0.5s ease-in-out infinite' : 'paradeTrot 0.45s ease-in-out infinite' }}>
            <path
              d="M 12 52 Q -2 40 4 28"
              stroke="#d97706"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
              style={{ transformOrigin: '12px 52px', animation: 'paradeTailWag 0.22s ease-in-out infinite alternate' }}
            />
            <rect x="18" y="66" width="9" height="18" rx="4" fill="#d97706" />
            <rect x="29" y="66" width="9" height="18" rx="4" fill="#f59e0b" />
            <ellipse cx="44" cy="54" rx="28" ry="18" fill="url(#puppy_gold)" />
            <rect x="58" y="66" width="9" height="18" rx="4" fill="#d97706" />
            <rect x="69" y="66" width="9" height="18" rx="4" fill="#f59e0b" />
            <circle cx="82" cy="40" r="16" fill="url(#puppy_gold)" />
            <path
              d="M 76 34 Q 68 28 66 48 Q 74 54 78 44"
              fill="#d97706"
              style={{ transformOrigin: '76px 34px', animation: 'paradeEarFlap 0.45s ease-in-out infinite alternate' }}
            />
            <ellipse cx="94" cy="44" rx="8" ry="6" fill="#fde68a" />
            <circle cx="98" cy="42" r="2.5" fill="#0f172a" />
            <circle cx="88" cy="36" r="2.6" fill="#0f172a" />
            <circle cx="89" cy="35" r="0.9" fill="#ffffff" />
            <path d="M 94 48 C 94 54 99 54 99 48" fill="#f43f5e" />
            <polygon points="68,52 86,52 77,66" fill="#06b6d4" />
            <circle cx="77" cy="58" r="1.2" fill="#ffffff" />
            <polygon points="78,26 84,6 90,26" fill="#a855f7" />
            <line x1="80" y1="21" x2="88" y2="21" stroke="#ec4899" strokeWidth="2.5" />
            <line x1="81" y1="14" x2="87" y2="14" stroke="#facc15" strokeWidth="2" />
            <circle cx="84" cy="5" r="3" fill="#facc15" />
          </g>
        </g>
      </svg>

      <style>{`
        @keyframes paradeTrot {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        @keyframes paradeHappyHop {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-7px) scale(1.03); }
        }
        @keyframes paradeTailWag {
          0% { transform: rotate(-18deg); }
          100% { transform: rotate(24deg); }
        }
        @keyframes paradeEarFlap {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(-14deg); }
        }
        @keyframes paradeWheelSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes paradeBalloonWobble {
          0%, 100% { transform: rotate(-5deg) translateY(0); }
          50% { transform: rotate(6deg) translateY(-5px); }
        }
        @keyframes paradeFlame {
          0% { transform: scale(0.85); opacity: 0.85; }
          100% { transform: scale(1.2); opacity: 1; }
        }
        @keyframes paradeDrumL {
          0% { transform: rotate(-15deg); }
          100% { transform: rotate(15deg); }
        }
        @keyframes paradeDrumR {
          0% { transform: rotate(15deg); }
          100% { transform: rotate(-15deg); }
        }
        @keyframes paradeMusicFloat {
          0% { transform: translate(0, 0) scale(0.8); opacity: 0; }
          40% { opacity: 1; }
          100% { transform: translate(12px, -24px) scale(1.2); opacity: 0; }
        }
      `}</style>
    </div>
  )
}

function BirthdayParade() {
  const [active, setActive] = useState(false)
  const [phase, setPhase] = useState<'entering' | 'celebrating' | 'exiting'>('entering')
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  const clearAllTimers = () => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
  }

  const trigger = useCallback(() => {
    clearAllTimers()
    const qp = getQueryParam('parade')
    if (qp === 'freeze') {
      setPhase('celebrating')
      setActive(true)
      return
    }

    setPhase('entering')
    setActive(true)

    // Schedule phases:
    // 0s - 4.8s: entering (trots to mid-screen)
    // 4.8s - 8.5s: celebrating (pauses, puppy bobs, kitten drums, speech bubble appears)
    // 8.5s - 13.5s: exiting (trots off screen)
    timersRef.current.push(
      setTimeout(() => {
        setPhase('celebrating')
      }, 4800),
      setTimeout(() => {
        setPhase('exiting')
      }, 8500),
      setTimeout(() => {
        setActive(false)
        timersRef.current.push(
          setTimeout(trigger, 120_000 + Math.random() * 60_000),
        )
      }, 13500),
    )
  }, [])

  useEffect(() => {
    const qp = getQueryParam('parade')
    if (qp) {
      trigger()
      return () => clearAllTimers()
    }

    const handleCustom = () => trigger()
    window.addEventListener('trigger-parade', handleCustom)

    const initialTimer = setTimeout(trigger, 5000)
    timersRef.current.push(initialTimer)

    return () => {
      window.removeEventListener('trigger-parade', handleCustom)
      clearAllTimers()
    }
  }, [trigger])

  if (!active) return null

  const isFreeze = getQueryParam('parade') === 'freeze'
  const screenW = typeof window !== 'undefined' ? window.innerWidth : 1920
  const midX = Math.round(screenW * 0.35)

  let targetX = midX
  let animDuration = 0.5
  let animEase: any = 'linear'

  if (isFreeze) {
    targetX = midX
  } else if (phase === 'entering') {
    targetX = midX
    animDuration = 4.8
    animEase = [0.25, 0.1, 0.25, 1.0]
  } else if (phase === 'celebrating') {
    targetX = midX
    animDuration = 0.1
  } else if (phase === 'exiting') {
    targetX = screenW + 450
    animDuration = 5.0
    animEase = [0.4, 0.0, 0.6, 1.0]
  }

  return (
    <motion.div
      initial={isFreeze ? { x: midX } : phase === 'entering' ? { x: -450 } : undefined}
      animate={{ x: targetX }}
      transition={{ duration: animDuration, ease: animEase }}
      className="fixed bottom-2 pointer-events-none z-30 select-none"
    >
      <div className="relative">
        {phase === 'celebrating' && (
          <div className="absolute -top-16 left-[48%] -translate-x-1/2 z-40 whitespace-nowrap px-4 py-2 rounded-2xl bg-gradient-to-r from-pink-500 via-purple-500 to-amber-500 text-white font-black text-xs sm:text-sm shadow-2xl border-2 border-white animate-bounce">
            🎉 Happy 9th Birthday Swara! 🎂
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-x-8 border-x-transparent border-t-8 border-t-purple-500" />
          </div>
        )}

        <ParadeSvg celebrating={phase === 'celebrating'} />
      </div>
    </motion.div>
  )
}

function StringLights({ animate = true }: { animate?: boolean }) {
  const bulbs = useMemo(() => {
    const colors = [
      { fill: '#ef4444', glow: 'rgba(239,68,68,0.9)' },
      { fill: '#22c55e', glow: 'rgba(34,197,94,0.9)' },
      { fill: '#eab308', glow: 'rgba(234,179,8,0.95)' },
      { fill: '#3b82f6', glow: 'rgba(59,130,246,0.9)' },
      { fill: '#f97316', glow: 'rgba(249,115,22,0.9)' },
      { fill: '#ec4899', glow: 'rgba(236,72,153,0.9)' },
    ]
    const list = []
    const totalBulbs = 36
    const numScallops = 18
    const scallopWidth = 1920 / numScallops
    for (let i = 0; i <= totalBulbs; i++) {
      const px = (i / totalBulbs) * 1920
      const scallopIdx = Math.floor(px / scallopWidth)
      const xInScallop = (px - scallopIdx * scallopWidth) / scallopWidth
      const py = 6 + 18 * Math.sin(xInScallop * Math.PI)
      const color = colors[i % colors.length]
      list.push({
        id: i,
        px: Math.round(px),
        py: Math.round(py),
        color,
        bucket: i % 3,
      })
    }
    return list
  }, [])

  const buckets = [0, 1, 2]

  return (
    <div className="absolute top-0 left-0 right-0 h-16 pointer-events-none z-[2] select-none overflow-hidden">
      <svg
        viewBox="0 0 1920 60"
        preserveAspectRatio="none"
        className="w-full h-full"
        aria-hidden="true"
      >
        <style>{`
          @keyframes stringBulbTwinkle {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.3; }
          }
          .sl-grp-0 { will-change: opacity; animation: stringBulbTwinkle 2.1s ease-in-out infinite; }
          .sl-grp-1 { will-change: opacity; animation: stringBulbTwinkle 2.1s ease-in-out -0.7s infinite; }
          .sl-grp-2 { will-change: opacity; animation: stringBulbTwinkle 2.1s ease-in-out -1.4s infinite; }
        `}</style>
        {/* Scalloped pine-green cord */}
        <path
          d={Array.from({ length: 18 }, (_, i) => {
            const startX = i * (1920 / 18)
            const endX = (i + 1) * (1920 / 18)
            const midX = (startX + endX) / 2
            return `${i === 0 ? `M ${startX} 6` : ''} Q ${midX} 26, ${endX} 6`
          }).join(' ')}
          stroke="#14532d"
          strokeWidth="2.5"
          fill="none"
        />
        {/* Batch 37 bulbs into 3 shared animated groups (or static when paused/low quality) */}
        {buckets.map((bucketIdx) => (
          <g key={bucketIdx} className={animate ? `sl-grp-${bucketIdx}` : undefined}>
            {bulbs
              .filter((b) => b.bucket === bucketIdx)
              .map((b) => (
                <g key={b.id} transform={`translate(${b.px}, ${b.py})`}>
                  <rect x="-3" y="0" width="6" height="5" rx="1" fill="#166534" />
                  <path
                    d="M 0 3 C -6.5 7.5, -6.5 18, 0 24.5 C 6.5 18, 6.5 7.5, 0 3 Z"
                    fill={b.color.glow}
                    opacity="0.32"
                  />
                  <path
                    d="M 0 4 C -5 8, -5 17, 0 23 C 5 17, 5 8, 0 4 Z"
                    fill={b.color.fill}
                  />
                  <ellipse cx="-1.2" cy="11" rx="1.4" ry="3.5" fill="white" opacity="0.65" />
                </g>
              ))}
          </g>
        ))}
      </svg>
    </div>
  )
}

function SittingElf({
  seed = 0,
  flip = false,
  christmasMode = null,
}: {
  seed?: number
  flip?: boolean
  christmasMode?: ChristmasTopElfMode | null
}) {
  const isAlt = seed % 2 === 1
  const tunicColor = isAlt ? '#dc2626' : '#16a34a'
  const collarColor = isAlt ? '#16a34a' : '#dc2626'
  const hatTrim = isAlt ? '#16a34a' : '#dc2626'
  const hatMain = isAlt ? '#dc2626' : '#16a34a'
  const isCocoa = christmasMode === 'cocoa'
  const isSleeping = christmasMode === 'sleeping'

  return (
    <svg
      width="78"
      height="88"
      viewBox="0 0 78 88"
      className="pointer-events-none select-none overflow-visible filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.35)]"
      style={{ transform: flip ? 'scaleX(-1)' : undefined }}
      aria-hidden="true"
    >
      <style>{`
        @keyframes elfLegLeft {
          0%, 100% { transform: rotate(-16deg); }
          50% { transform: rotate(14deg); }
        }
        @keyframes elfLegRight {
          0%, 100% { transform: rotate(14deg); }
          50% { transform: rotate(-16deg); }
        }
        @keyframes elfHandWave {
          0%, 65%, 100% { transform: rotate(0deg); }
          72% { transform: rotate(-28deg); }
          78% { transform: rotate(12deg); }
          84% { transform: rotate(-24deg); }
          90% { transform: rotate(8deg); }
        }
        @keyframes elfBellJiggle {
          0%, 75%, 100% { transform: rotate(0deg); }
          80% { transform: rotate(-18deg); }
          85% { transform: rotate(18deg); }
          90% { transform: rotate(-12deg); }
          95% { transform: rotate(6deg); }
        }
        @keyframes elfTorsoSway {
          0%, 100% { transform: rotate(-1.5deg); }
          50% { transform: rotate(1.5deg); }
        }
        @keyframes elfCocoaSip {
          0%, 45%, 100% { transform: translate(0px, 0px) rotate(0deg); }
          62%, 78% { transform: translate(6px, -7px) rotate(-14deg); }
        }
        @keyframes elfCocoaSteam {
          0% { transform: translateY(0px) scaleX(1); opacity: 0.75; }
          50% { transform: translateY(-6px) scaleX(1.15); opacity: 0.45; }
          100% { transform: translateY(-13px) scaleX(0.9); opacity: 0; }
        }
        @keyframes elfSleepBreath {
          0%, 100% { transform: translateY(0px) rotate(-9deg); }
          50% { transform: translateY(1.6px) rotate(-12deg); }
        }
        @keyframes elfSleepZ {
          0% { transform: translate(0px, 0px) scale(0.75); opacity: 0; }
          25% { opacity: 0.95; }
          80% { opacity: 0.65; }
          100% { transform: translate(8px, -16px) scale(1.15); opacity: 0; }
        }
      `}</style>

      {/* Dangling Legs (relaxed and still when sleeping, gently kicking with cocoa or normal) */}
      <g
        style={{
          transformOrigin: '30px 50px',
          animation: isSleeping ? undefined : `elfLegLeft ${isCocoa ? '3.4s' : '2.2s'} ease-in-out infinite`,
        }}
      >
        <path d="M 30 50 L 30 68" stroke="#dc2626" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M 30 53 L 30 55" stroke="#ffffff" strokeWidth="5.5" />
        <path d="M 30 61 L 30 63" stroke="#ffffff" strokeWidth="5.5" />
        <path d="M 27 68 Q 23 71 18 70 Q 14 67 17 64 Q 22 65 28 66 Z" fill="#15803d" />
        <circle cx="15" cy="65" r="1.8" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      </g>

      <g
        style={{
          transformOrigin: '48px 50px',
          animation: isSleeping ? undefined : `elfLegRight ${isCocoa ? '3.4s' : '2.2s'} ease-in-out infinite`,
        }}
      >
        <path d="M 48 50 L 48 68" stroke="#dc2626" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M 48 53 L 48 55" stroke="#ffffff" strokeWidth="5.5" />
        <path d="M 48 61 L 48 63" stroke="#ffffff" strokeWidth="5.5" />
        <path d="M 45 68 Q 41 71 36 70 Q 32 67 35 64 Q 40 65 46 66 Z" fill="#15803d" />
        <circle cx="33" cy="65" r="1.8" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      </g>

      {/* Torso & Head resting on top of the photo card */}
      <g
        style={{
          transformOrigin: '39px 52px',
          animation: isSleeping ? 'elfSleepBreath 3.8s ease-in-out infinite' : 'elfTorsoSway 3.2s ease-in-out infinite',
        }}
      >
        {/* Tunic & buttocks resting on frame */}
        <path d="M 23 38 Q 20 52 24 53 L 54 53 Q 58 52 55 38 Z" fill={tunicColor} />
        {/* Black belt with gold buckle */}
        <rect x="23" y="47" width="32" height="5" fill="#18181b" />
        <rect x="35" y="46" width="8" height="7" rx="1.5" fill="#facc15" stroke="#18181b" strokeWidth="1" />

        {/* Scalloped festive collar with golden bells */}
        <path d="M 25 37 L 29 43 L 39 38 L 49 43 L 53 37 Z" fill={collarColor} />
        <circle cx="29" cy="43" r="1.2" fill="#facc15" />
        <circle cx="49" cy="43" r="1.2" fill="#facc15" />

        {/* Arms: Hot Cocoa mug on Christmas Day, folded cozy nap arms when sleeping, or classic wave */}
        {isCocoa ? (
          <g>
            {/* Right arm resting warmly on lap */}
            <path d="M 53 40 Q 59 46 53 51" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
            <circle cx="53" cy="51" r="3" fill="#fde68a" />
            {/* Left arm lifting a steaming holiday mug of hot cocoa + marshmallows! */}
            <g style={{ transformOrigin: '25px 40px', animation: 'elfCocoaSip 4.2s ease-in-out infinite' }}>
              <path d="M 25 40 Q 17 44 23 48" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
              {/* Mug handle */}
              <path d="M 15 44 C 11.5 44, 11.5 50, 15 50" stroke="#f8fafc" strokeWidth="2" fill="none" />
              {/* Festive red holiday mug with white snowflake stripe */}
              <rect x="15" y="42" width="13" height="11" rx="2.2" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="0.9" />
              <line x1="15.5" y1="47.5" x2="27.5" y2="47.5" stroke="#fef08a" strokeWidth="1.4" strokeDasharray="2 2" />
              {/* Rich hot cocoa surface + 3 fluffy mini marshmallows */}
              <ellipse cx="21.5" cy="42.4" rx="5.6" ry="1.8" fill="#5c2d16" />
              <circle cx="19" cy="41.8" r="1.6" fill="#ffffff" />
              <circle cx="22" cy="41.2" r="1.7" fill="#fffbeb" />
              <circle cx="24.5" cy="42" r="1.4" fill="#ffffff" />
              {/* Rising warm cocoa steam wisps */}
              <path
                d="M 19 39 Q 17.5 36 19.5 33"
                stroke="#f8fafc"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
                style={{ animation: 'elfCocoaSteam 2.2s ease-out infinite' }}
              />
              <path
                d="M 23.5 39 Q 25 35.5 23 32.5"
                stroke="#fef3c7"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
                style={{ animation: 'elfCocoaSteam 2.2s ease-out 1.1s infinite' }}
              />
              <circle cx="25" cy="48" r="2.8" fill="#fde68a" />
            </g>
          </g>
        ) : isSleeping ? (
          <g>
            {/* Cozy folded resting arms while napping tired from Christmas */}
            <path d="M 25 40 Q 22 48 31 50" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
            <path d="M 53 40 Q 56 48 47 50" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
            <circle cx="32" cy="50" r="2.9" fill="#fde68a" />
            <circle cx="46" cy="50" r="2.9" fill="#fde68a" />
          </g>
        ) : (
          <g>
            <path d="M 25 40 Q 18 46 22 52" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
            <circle cx="22" cy="52" r="3" fill="#fde68a" />
            <g style={{ transformOrigin: '53px 40px', animation: 'elfHandWave 4.5s ease-in-out infinite' }}>
              <path d="M 53 40 Q 61 46 56 52" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
              <circle cx="56" cy="52" r="3" fill="#fde68a" />
            </g>
          </g>
        )}

        {/* Pointy Elf Ears */}
        <path d="M 27 28 C 17 26, 14 20, 26 23 Z" fill="#fde68a" />
        <path d="M 51 28 C 61 26, 64 20, 52 23 Z" fill="#fde68a" />

        {/* Head & Face */}
        <ellipse cx="39" cy="29" rx="12" ry="12.5" fill="#fde68a" />
        {/* Rosy cheeks */}
        <circle cx="31" cy="32" r="3" fill="#f43f5e" opacity={isCocoa ? 0.58 : 0.45} />
        <circle cx="47" cy="32" r="3" fill="#f43f5e" opacity={isCocoa ? 0.58 : 0.45} />

        {isSleeping ? (
          <g>
            {/* Peaceful closed sleeping eyes */}
            <path d="M 31 28 Q 34 31 37 28" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <path d="M 41 28 Q 44 31 47 28" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            {/* Tiny peaceful sleeping mouth */}
            <circle cx="39" cy="34.2" r="1.5" fill="#b91c1c" opacity="0.75" />
          </g>
        ) : (
          <g>
            {/* Happy smiling eyes */}
            <path d="M 31 27 Q 34 24 37 27" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            <path d="M 41 27 Q 44 24 47 27" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            {/* Merry smile */}
            <path d="M 35 33 Q 39 37 43 33" stroke="#b91c1c" strokeWidth="1.5" strokeLinecap="round" fill="none" />
          </g>
        )}
        {/* Button nose */}
        <circle cx="39" cy="30" r="1.3" fill="#f59e0b" />

        {/* Floppy Hat */}
        <path d="M 23 23 Q 39 19 55 23" stroke={hatTrim} strokeWidth="5.5" strokeLinecap="round" />
        <path d="M 25 21 C 29 8, 45 4, 61 8 C 66 10, 67 15, 63 19 Z" fill={hatMain} />

        {/* Hat Tip & Gold Jingle Bell */}
        <g
          style={{
            transformOrigin: '63px 19px',
            animation: isSleeping ? undefined : 'elfBellJiggle 3.2s ease-in-out infinite',
          }}
        >
          <circle cx="64" cy="19" r="4" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
          <path d="M 62 19 L 66 19" stroke="#854d0e" strokeWidth="0.8" />
        </g>
      </g>

      {/* Floating Zzz sleep bubbles drifting up when napping tired from Christmas */}
      {isSleeping && (
        <g style={{ transform: flip ? 'scaleX(-1)' : undefined, transformOrigin: '54px 12px' }}>
          <text
            x="52"
            y="14"
            fill="#fef08a"
            fontSize="10"
            fontWeight="800"
            fontFamily="sans-serif"
            style={{ animation: 'elfSleepZ 2.6s ease-out infinite' }}
          >
            z
          </text>
          <text
            x="59"
            y="8"
            fill="#ffffff"
            fontSize="12"
            fontWeight="800"
            fontFamily="sans-serif"
            style={{ animation: 'elfSleepZ 2.6s ease-out 0.85s infinite' }}
          >
            Z
          </text>
          <text
            x="66"
            y="3"
            fill="#fde68a"
            fontSize="9"
            fontWeight="800"
            fontFamily="sans-serif"
            style={{ animation: 'elfSleepZ 2.6s ease-out 1.7s infinite' }}
          >
            z
          </text>
        </g>
      )}
    </svg>
  )
}

/**
 * Christmas Day tired-out Elf lying flat on their back along the top edge of the
 * Polaroid frame, one hand tucked behind their head, one hand resting on their belly,
 * chest rising and falling gently, candy-cane legs stretched out, and Zzz drifting up.
 */
function LyingSleepingElf({
  seed = 0,
  flip = false,
}: {
  seed?: number
  flip?: boolean
}) {
  const isAlt = seed % 2 === 1
  const tunicColor = isAlt ? '#dc2626' : '#16a34a'
  const collarColor = isAlt ? '#16a34a' : '#dc2626'
  const hatTrim = isAlt ? '#16a34a' : '#dc2626'
  const hatMain = isAlt ? '#dc2626' : '#16a34a'

  return (
    <svg
      width="124"
      height="60"
      viewBox="0 0 124 60"
      className="pointer-events-none select-none overflow-visible filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.34)]"
      style={{ transform: flip ? 'scaleX(-1)' : undefined }}
      aria-hidden="true"
    >
      <style>{`
        @keyframes elfLyingBreath {
          0%, 100% { transform: scaleY(1) translateY(0px); }
          50% { transform: scaleY(1.07) translateY(-1.4px); }
        }
        @keyframes elfLyingFootTwitch {
          0%, 82%, 100% { transform: rotate(0deg); }
          90% { transform: rotate(6deg); }
        }
        @keyframes elfLyingZ {
          0% { transform: translate(0px, 0px) scale(0.75); opacity: 0; }
          25% { opacity: 0.95; }
          80% { opacity: 0.65; }
          100% { transform: translate(7px, -17px) scale(1.18); opacity: 0; }
        }
      `}</style>

      {/* Floppy Elf Hat draped lazily to the left along the Polaroid top edge (y=48 is frame top) */}
      <path d="M 32 32 C 18 28, 7 34, 4 44 C 10 47, 22 46, 30 43 Z" fill={hatMain} />
      <circle cx="4.5" cy="44" r="3.8" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
      <path d="M 2.5 44 L 6.5 44" stroke="#854d0e" strokeWidth="0.8" />
      <path d="M 29 29 Q 25 38 29 47" stroke={hatTrim} strokeWidth="5" strokeLinecap="round" fill="none" />

      {/* Back arm tucked comfortably behind head as a pillow */}
      <path d="M 48 45 Q 34 49 26 43" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
      <circle cx="26" cy="43" r="2.8" fill="#fde68a" />

      {/* Stretched-out candy-cane striped legs resting along the right side of the frame */}
      {/* Back leg stretched straight */}
      <g>
        <path d="M 75 43 L 103 44" stroke="#dc2626" strokeWidth="5.4" strokeLinecap="round" />
        <path d="M 81 43.2 L 84 43.3 M 91 43.6 L 94 43.7" stroke="#ffffff" strokeWidth="5.2" />
        <path d="M 103 44 Q 108 42 110 36 Q 114 34 114 39 Q 112 45 104 47 Z" fill="#15803d" />
        <circle cx="113" cy="36" r="1.8" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      </g>
      {/* Front leg lazily bent at knee with cozy curled boot */}
      <g style={{ transformOrigin: '76px 42px', animation: 'elfLyingFootTwitch 5.5s ease-in-out infinite' }}>
        <path d="M 74 41 Q 88 28 100 43" stroke="#dc2626" strokeWidth="5.4" strokeLinecap="round" fill="none" />
        <path d="M 82 35 Q 85 33 88 35" stroke="#ffffff" strokeWidth="5.2" fill="none" />
        <path d="M 93 38 Q 95 40 97 41" stroke="#ffffff" strokeWidth="5.2" fill="none" />
        <path d="M 99 43 Q 105 42 108 35 Q 112 34 112 39 Q 109 46 100 47 Z" fill="#15803d" />
        <circle cx="111" cy="35.5" r="1.8" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      </g>

      {/* Horizontal Torso with gentle slow rise-and-fall sleeping breath */}
      <g style={{ transformOrigin: '60px 47px', animation: 'elfLyingBreath 3.6s ease-in-out infinite' }}>
        {/* Tunic body lying on back */}
        <path d="M 46 34 Q 62 30 78 35 L 78 48 L 46 48 Z" fill={tunicColor} />
        {/* Black belt + gold buckle vertically across resting waist */}
        <rect x="64" y="33" width="5" height="15" fill="#18181b" />
        <rect x="63" y="37.5" width="7" height="6" rx="1.4" fill="#facc15" stroke="#18181b" strokeWidth="0.9" />
        {/* Scalloped collar at neck */}
        <path d="M 46 34 L 51 38 L 47 41 L 51 45 L 46 48 Z" fill={collarColor} />
        {/* Front arm resting lazily across belly */}
        <path d="M 52 38 Q 61 36 69 40" stroke={tunicColor} strokeWidth="4.5" strokeLinecap="round" fill="none" />
        <circle cx="70" cy="40" r="2.9" fill="#fde68a" />
      </g>

      {/* Peaceful Sleeping Head facing up toward the starry sky */}
      <g>
        {/* Pointy elf ear */}
        <path d="M 39 30 C 37 22, 43 20, 44 29 Z" fill="#fde68a" />
        {/* Head */}
        <ellipse cx="38" cy="38" rx="10.5" ry="11" fill="#fde68a" />
        {/* Rosy cheek */}
        <circle cx="40" cy="40" r="3" fill="#f43f5e" opacity="0.45" />
        {/* Button nose pointing up */}
        <circle cx="39" cy="27.5" r="1.5" fill="#f59e0b" />
        {/* Peaceful closed sleeping eye */}
        <path d="M 35 34 Q 38 37 41 34" stroke="#1c1917" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        {/* Cozy relaxed sleeping smile */}
        <path d="M 43 32 Q 45.5 34 44 36.5" stroke="#b91c1c" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      </g>

      {/* Floating Zzz sleep bubbles drifting up from the napping elf */}
      <g style={{ transform: flip ? 'scaleX(-1)' : undefined, transformOrigin: '42px 16px' }}>
        <text
          x="36"
          y="20"
          fill="#fef08a"
          fontSize="10"
          fontWeight="800"
          fontFamily="sans-serif"
          style={{ animation: 'elfLyingZ 2.6s ease-out infinite' }}
        >
          z
        </text>
        <text
          x="44"
          y="13"
          fill="#ffffff"
          fontSize="12"
          fontWeight="800"
          fontFamily="sans-serif"
          style={{ animation: 'elfLyingZ 2.6s ease-out 0.85s infinite' }}
        >
          Z
        </text>
        <text
          x="52"
          y="7"
          fill="#fde68a"
          fontSize="9"
          fontWeight="800"
          fontFamily="sans-serif"
          style={{ animation: 'elfLyingZ 2.6s ease-out 1.7s infinite' }}
        >
          z
        </text>
      </g>
    </svg>
  )
}

/**
 * Polaroid-edge Scout Elf: peeks in from behind the bottom, left, or right Polaroid
 * border with hands resting on the white edge and lower body hidden, glances around,
 * then acts startled at being spotted and ducks back behind the border to vanish.
 */
function EdgePeekingElf({
  seed = 0,
  flip = false,
  edge = 'bottom',
  posClass = 'right-6',
  leftPercent,
  startleParam,
  isChristmasDay = false,
}: {
  seed?: number
  flip?: boolean
  edge?: 'bottom' | 'left' | 'right'
  posClass?: string
  leftPercent?: number
  startleParam?: string | null
  isChristmasDay?: boolean
}) {
  const [phase, setPhase] = useState<BottomElfPhase>('peek')
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    const clearAll = () => {
      timersRef.current.forEach(clearTimeout)
      timersRef.current = []
    }
    clearAll()
    // Optional ?elfphase=surprised preview override for quick testing; default runs full story.
    const forced = startleParam?.toLowerCase() as BottomElfPhase | undefined
    if (forced && (forced === 'peek' || forced === 'lean' || forced === 'surprised' || forced === 'duck')) {
      setPhase(forced)
      return clearAll
    }
    if (isChristmasDay) {
      // On Christmas Day, the hiding elf is off-duty: pops up casually and hangs out waving!
      setPhase('peek')
      timersRef.current.push(setTimeout(() => setPhase('lean'), 650))
      return clearAll
    }
    for (const [ms, nextPhase] of BOTTOM_ELF_SCHEDULE_MS) {
      if (ms === 0) {
        setPhase(nextPhase)
      } else {
        timersRef.current.push(setTimeout(() => setPhase(nextPhase), ms))
      }
    }
    return clearAll
  }, [seed, startleParam, isChristmasDay])

  if (phase === 'gone') return null

  const isAlt = seed % 2 === 1
  const tunicColor = isAlt ? '#dc2626' : '#16a34a'
  const collarColor = isAlt ? '#16a34a' : '#dc2626'
  const hatTrim = isAlt ? '#16a34a' : '#dc2626'
  const hatMain = isAlt ? '#dc2626' : '#16a34a'

  const isSurprised = phase === 'surprised'
  const isDuck = phase === 'duck'
  const isLean = phase === 'lean'
  const isLeft = edge === 'left'
  const isRight = edge === 'right'
  const isSide = isLeft || isRight

  const handleStartle = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isChristmasDay) return
    if (phase === 'surprised' || phase === 'duck') return
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
    setPhase('surprised')
    timersRef.current.push(setTimeout(() => setPhase('duck'), 850))
    timersRef.current.push(setTimeout(() => setPhase('gone'), 1450))
  }

  const useCustomBottomLeft = !isSide && typeof leftPercent === 'number'
  const bottomAnchorClass = useCustomBottomLeft ? '' : posClass
  const bottomAnchorStyle: React.CSSProperties | undefined = useCustomBottomLeft
    ? { left: `${leftPercent}%`, marginLeft: '-46px' }
    : undefined

  const pocketBoxClass = isLeft
    ? `absolute left-0 ${posClass} w-[86px] h-[92px]`
    : isRight
      ? `absolute right-0 ${posClass} w-[86px] h-[92px]`
      : `absolute bottom-0 ${bottomAnchorClass} w-[92px] h-[86px]`

  const handsBoxClass = isLeft
    ? `absolute -left-[8px] ${posClass} w-[20px] h-[92px]`
    : isRight
      ? `absolute -right-[8px] ${posClass} w-[20px] h-[92px]`
      : `absolute -bottom-[8px] ${bottomAnchorClass} w-[92px] h-[20px]`

  const bodyInitial = isLeft ? { x: -82 } : isRight ? { x: 82 } : { y: 82 }
  const bodyAnimate = isLeft
    ? { x: isDuck ? -90 : isSurprised ? 5 : 0, scaleX: isDuck ? 0.86 : isSurprised ? 1.05 : 1, scaleY: isSurprised ? 0.96 : 1 }
    : isRight
      ? { x: isDuck ? 90 : isSurprised ? -5 : 0, scaleX: isDuck ? 0.86 : isSurprised ? 1.05 : 1, scaleY: isSurprised ? 0.96 : 1 }
      : { y: isDuck ? 90 : isSurprised ? -5 : 0, scaleY: isDuck ? 0.86 : isSurprised ? 1.05 : 1, scaleX: isSurprised ? 0.96 : 1 }

  const handsInitial = isLeft ? { x: -10, opacity: 0 } : isRight ? { x: 10, opacity: 0 } : { y: 10, opacity: 0 }
  const handsAnimate = isLeft
    ? { x: isDuck ? -12 : isSurprised ? 4 : 0, opacity: isDuck ? 0 : 1, scaleX: isDuck ? 0.5 : isSurprised ? 1.06 : 1 }
    : isRight
      ? { x: isDuck ? 12 : isSurprised ? -4 : 0, opacity: isDuck ? 0 : 1, scaleX: isDuck ? 0.5 : isSurprised ? 1.06 : 1 }
      : { y: isDuck ? 12 : isSurprised ? -4 : 0, opacity: isDuck ? 0 : 1, scaleY: isDuck ? 0.5 : isSurprised ? 1.06 : 1 }

  const svgRotation = isLeft ? 'rotate(90deg)' : isRight ? 'rotate(-90deg)' : undefined
  const svgTransform = [svgRotation, flip && !isSide ? 'scaleX(-1)' : undefined].filter(Boolean).join(' ') || undefined

  return (
    <>
      {/* Clipped upper body/head pocket flush with the chosen Polaroid border edge */}
      <div
        onClick={handleStartle}
        style={bottomAnchorStyle}
        className={`${pocketBoxClass} overflow-hidden z-10 select-none ${
          isDuck ? 'pointer-events-none' : 'pointer-events-auto cursor-pointer'
        }`}
      >
        <motion.div
          initial={bodyInitial}
          animate={bodyAnimate}
          transition={{
            duration: isDuck ? 0.42 : isSurprised ? 0.18 : 0.85,
            ease: isDuck ? [0.55, 0.05, 0.85, 0.25] : [0.22, 1, 0.36, 1],
          }}
          style={{ transformOrigin: isLeft ? 'left center' : isRight ? 'right center' : 'center bottom' }}
          className="w-full h-full flex items-center justify-center"
        >
          <svg
            width="92"
            height="86"
            viewBox="0 0 92 86"
            className="shrink-0 pointer-events-none select-none filter drop-shadow-[0_3px_8px_rgba(0,0,0,0.38)]"
            style={{ transform: svgTransform }}
            aria-hidden="true"
          >
            <style>{`
              @keyframes bottomElfPeekGlance {
                0%, 100% { transform: rotate(-1.5deg) translateX(0px); }
                30% { transform: rotate(-3deg) translateX(-1.5px); }
                70% { transform: rotate(2.5deg) translateX(1.5px); }
              }
              @keyframes bottomElfEyes {
                0%, 28%, 72%, 100% { transform: translateX(0px); }
                42%, 52% { transform: translateX(-1.5px); }
                82%, 92% { transform: translateX(1.5px); }
              }
              @keyframes bottomElfShockPop {
                0% { transform: scale(0.5); opacity: 0; }
                40% { transform: scale(1.18); opacity: 1; }
                100% { transform: scale(1); opacity: 1; }
              }
              @keyframes bottomElfFriendlyWave {
                0%, 100% { transform: rotate(-14deg); }
                25% { transform: rotate(18deg); }
                50% { transform: rotate(-12deg); }
                75% { transform: rotate(16deg); }
              }
            `}</style>

            {/* Comic surprise shock lines above hat when spotted */}
            {isSurprised && (
              <g style={{ transformOrigin: '46px 14px', animation: 'bottomElfShockPop 0.25s ease-out forwards' }}>
                <path d="M 18 19 L 12 13" stroke="#facc15" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M 15 27 L 8 25" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M 74 19 L 80 13" stroke="#facc15" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M 77 27 L 84 25" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M 46 3 L 46 11" stroke="#fef08a" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="46" cy="14.5" r="1.6" fill="#fef08a" />
              </g>
            )}

            <g
              style={{
                transformOrigin: '46px 86px',
                animation: isLean ? 'bottomElfPeekGlance 3.0s ease-in-out infinite' : undefined,
              }}
            >
              {/* Tunic shoulders & chest rising from behind the Polaroid border (lower half hidden) */}
              <path d="M 22 86 C 23 68, 29 62, 46 62 C 63 62, 69 68, 70 86 Z" fill={tunicColor} />
              {/* Scalloped festive collar with golden bells */}
              <path d="M 29 62 L 35 70 L 46 64 L 57 70 L 63 62 Z" fill={collarColor} />
              <circle cx="35" cy="70" r="1.4" fill="#facc15" />
              <circle cx="57" cy="70" r="1.4" fill="#facc15" />

              {/* Forearms: on Christmas Day, right arm raises up to give a friendly wave! */}
              <path d="M 27 67 Q 22 76 26 86" stroke={tunicColor} strokeWidth="6" strokeLinecap="round" fill="none" />
              {isChristmasDay ? (
                <g style={{ transformOrigin: '66px 68px', animation: 'bottomElfFriendlyWave 1.5s ease-in-out infinite' }}>
                  <path d="M 66 68 Q 79 58 80 44" stroke={tunicColor} strokeWidth="6" strokeLinecap="round" fill="none" />
                  <path d="M 75 46 L 83 45 L 82 50 L 74 50 Z" fill={collarColor} />
                  <ellipse cx="80" cy="41" rx="5.2" ry="4.8" fill="#fde68a" stroke="#d97706" strokeWidth="0.6" />
                  <ellipse cx="75.2" cy="42.5" rx="2.1" ry="1.8" fill="#fde68a" stroke="#d97706" strokeWidth="0.5" />
                </g>
              ) : (
                <path d="M 65 67 Q 70 76 66 86" stroke={tunicColor} strokeWidth="6" strokeLinecap="round" fill="none" />
              )}

              {/* Pointy Elf Ears */}
              <path d="M 32 48 C 20 45, 16 37, 30 41 Z" fill="#fde68a" />
              <path d="M 60 48 C 72 45, 76 37, 62 41 Z" fill="#fde68a" />

              {/* Head & Face */}
              <ellipse cx="46" cy="49" rx="14.5" ry="15" fill="#fde68a" />
              {/* Rosy cheeks */}
              <circle cx="36.5" cy="53" r={isSurprised ? 3.8 : 3.2} fill="#f43f5e" opacity={isSurprised ? 0.65 : 0.45} />
              <circle cx="55.5" cy="53" r={isSurprised ? 3.8 : 3.2} fill="#f43f5e" opacity={isSurprised ? 0.65 : 0.45} />

              {/* Eyes & Mouth switch sharply on surprise */}
              {isSurprised ? (
                <g>
                  <path d="M 36 39 Q 39.5 36.5 43 39" stroke="#78350f" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                  <path d="M 49 39 Q 52.5 36.5 56 39" stroke="#78350f" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                  <circle cx="39.5" cy="45.5" r="3.6" fill="#ffffff" stroke="#1c1917" strokeWidth="1.1" />
                  <circle cx="52.5" cy="45.5" r="3.6" fill="#ffffff" stroke="#1c1917" strokeWidth="1.1" />
                  <circle cx="39.5" cy="45.8" r="1.4" fill="#1c1917" />
                  <circle cx="52.5" cy="45.8" r="1.4" fill="#1c1917" />
                  <ellipse cx="46" cy="56.5" rx="3" ry="3.8" fill="#991b1b" stroke="#7f1d1d" strokeWidth="0.9" />
                </g>
              ) : isChristmasDay ? (
                <g>
                  {/* Warm happy smiling eyes & cheerful Christmas Day grin */}
                  <path d="M 35.5 46.5 Q 39.5 42.5 43.5 46.5" stroke="#1c1917" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                  <path d="M 48.5 46.5 Q 52.5 42.5 56.5 46.5" stroke="#1c1917" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                  <path d="M 40.5 55 Q 46 60.5 51.5 55" stroke="#b91c1c" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                </g>
              ) : (
                <g>
                  <g style={{ animation: isLean ? 'bottomElfEyes 3.0s ease-in-out infinite' : undefined }}>
                    <circle cx="39.5" cy="46.5" r="2.6" fill="#ffffff" />
                    <circle cx="52.5" cy="46.5" r="2.6" fill="#ffffff" />
                    <circle cx="40" cy="46.8" r="1.6" fill="#1c1917" />
                    <circle cx="53" cy="46.8" r="1.6" fill="#1c1917" />
                    <circle cx="40.6" cy="46.1" r="0.55" fill="#ffffff" />
                    <circle cx="53.6" cy="46.1" r="0.55" fill="#ffffff" />
                  </g>
                  <path d="M 41.5 55.5 Q 46 59 50.5 55.5" stroke="#b91c1c" strokeWidth="1.6" strokeLinecap="round" fill="none" />
                </g>
              )}

              {/* Button nose */}
              <circle cx="46" cy="50.5" r="1.5" fill="#f59e0b" />

              {/* Floppy Hat with Trim & Jingle Bell */}
              <path d="M 28 40 Q 46 35 64 40" stroke={hatTrim} strokeWidth="6" strokeLinecap="round" />
              <path d="M 30 38 C 35 22, 54 17, 71 22 C 77 24, 78 30, 73 34 Z" fill={hatMain} />
              <circle cx="74" cy="34" r="4.2" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
              <path d="M 72 34 L 76 34" stroke="#854d0e" strokeWidth="0.8" />
            </g>
          </svg>
        </motion.div>
      </div>

      {/* Synchronized hands resting directly on the Polaroid border */}
      <motion.div
        initial={handsInitial}
        animate={handsAnimate}
        transition={{
          duration: isDuck ? 0.28 : isSurprised ? 0.16 : 0.6,
          delay: phase === 'peek' ? 0.18 : 0,
          ease: [0.22, 1, 0.36, 1],
        }}
        style={{
          transformOrigin: isLeft ? 'right center' : isRight ? 'left center' : 'center top',
          ...bottomAnchorStyle,
        }}
        className={`${handsBoxClass} flex items-center justify-center pointer-events-none z-20 select-none`}
      >
        <svg
          width="92"
          height="20"
          viewBox="0 0 92 20"
          className="shrink-0 filter drop-shadow-[0_2px_2px_rgba(0,0,0,0.22)]"
          style={{ transform: svgTransform }}
          aria-hidden="true"
        >
          <path d="M 21 0 L 31 0 L 30 5 L 22 5 Z" fill={collarColor} />
          <ellipse cx="26" cy="9" rx="6.2" ry="5" fill="#fde68a" stroke="#d97706" strokeWidth="0.6" />
          <ellipse cx="32.2" cy="8.5" rx="2.4" ry="2" fill="#fde68a" stroke="#d97706" strokeWidth="0.5" />
          {!isChristmasDay && (
            <>
              <path d="M 61 0 L 71 0 L 70 5 L 62 5 Z" fill={collarColor} />
              <ellipse cx="66" cy="9" rx="6.2" ry="5" fill="#fde68a" stroke="#d97706" strokeWidth="0.6" />
              <ellipse cx="59.8" cy="8.5" rx="2.4" ry="2" fill="#fde68a" stroke="#d97706" strokeWidth="0.5" />
            </>
          )}
        </svg>
      </motion.div>
    </>
  )
}

type ElfPhase = 'enter' | 'think' | 'write' | 'glance' | 'reveal' | 'celebrate' | 'nod' | 'exit'
type ElfMood = 'happy' | 'sad' | 'angry'

const ELF_MOODS: ElfMood[] = ['happy', 'sad', 'angry']

interface ElfSpot {
  id: string
  style: React.CSSProperties
  enterFrom: { x?: number; y?: number }
  hasLedge: boolean
}

const ELF_SPOTS: ElfSpot[] = [
  { id: 'bottom-left', style: { bottom: 58, left: '16%' }, enterFrom: { y: 140 }, hasLedge: false },
  { id: 'bottom-center', style: { bottom: 6, left: '48%' }, enterFrom: { y: 140 }, hasLedge: false },
  { id: 'bottom-right', style: { bottom: 58, left: '74%' }, enterFrom: { y: 140 }, hasLedge: false },
  { id: 'mid-left', style: { top: '44%', left: 10 }, enterFrom: { x: -120 }, hasLedge: true },
  { id: 'lower-left', style: { top: '68%', left: 14 }, enterFrom: { x: -120 }, hasLedge: true },
  { id: 'upper-left', style: { top: '18%', left: 16 }, enterFrom: { x: -120 }, hasLedge: true },
  { id: 'mid-right', style: { top: '48%', right: 12 }, enterFrom: { x: 120 }, hasLedge: true },
]

const SCOUT_ELF_CSS = `
@keyframes scoutElfBell {
  0%, 100% { transform: rotate(-6deg); }
  50% { transform: rotate(10deg); }
}
@keyframes scoutElfBlink {
  0%, 44%, 48%, 88%, 92%, 100% { transform: scaleY(1); }
  46%, 90% { transform: scaleY(0.08); }
}
@keyframes scoutElfHeadInspect {
  0%, 100% { transform: rotate(0deg); }
  28% { transform: rotate(-4deg); }
  72% { transform: rotate(3.5deg); }
}
@keyframes scoutElfPenTap {
  0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
  40% { transform: translate(-1.5px, -2px) rotate(-6deg); }
  70% { transform: translate(0.5px, 0.5px) rotate(2deg); }
}
@keyframes scoutElfFootTap {
  0%, 100% { transform: rotate(0deg); }
  25% { transform: rotate(-18deg); }
  50% { transform: rotate(0deg); }
  75% { transform: rotate(-15deg); }
}
@keyframes scoutElfSecretScribble {
  0%, 100% { transform: translate(0px, 0px) rotate(-10deg); }
  25% { transform: translate(5px, -2px) rotate(6deg); }
  50% { transform: translate(1.5px, 1.5px) rotate(-14deg); }
  75% { transform: translate(6px, -1px) rotate(8deg); }
}
@keyframes scoutElfBookShield {
  0%, 100% { transform: translateY(0px) rotate(-2deg); }
  50% { transform: translateY(-1.2px) rotate(1deg); }
}
@keyframes scoutElfBreathe {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-1.2px); }
}
@keyframes scoutElfCheerWave {
  0%, 100% { transform: rotate(-16deg); }
  50% { transform: rotate(18deg); }
}
@keyframes scoutElfStarPop {
  0% { transform: translateY(6px) scale(0.5); opacity: 0; }
  30% { opacity: 1; }
  100% { transform: translateY(-18px) scale(1.15); opacity: 0; }
}
`

function ScoutElfSvg({
  phase,
  mood,
  hasLedge,
}: {
  phase: ElfPhase
  mood: ElfMood
  hasLedge: boolean
}) {
  const isThinking = phase === 'think'
  const isWriting = phase === 'write'
  const isGlancing = phase === 'glance'
  const isRevealing = phase === 'reveal' || phase === 'celebrate'
  const isCelebrating = phase === 'celebrate'
  const isShieldingBook = isWriting || isGlancing
  const lookingDown = isWriting

  // Pupils: staring straight ahead at the room during think/glance/nod, glancing down behind the secret book while writing
  const pupilY = lookingDown ? 45.2 : 42.5
  const browOffset = isThinking ? -0.8 : isGlancing ? -1.2 : 0

  return (
    <svg
      width="92"
      height="128"
      viewBox="0 0 116 162"
      className="pointer-events-none select-none overflow-visible"
      style={{ filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.42))' }}
      aria-hidden="true"
    >
      <style>{SCOUT_ELF_CSS}</style>
      <defs>
        <linearGradient id="seSkin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde4c8" />
          <stop offset="100%" stopColor="#f4c49a" />
        </linearGradient>
        <linearGradient id="seTunic" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#16a34a" />
          <stop offset="100%" stopColor="#14532d" />
        </linearGradient>
        <linearGradient id="seHat" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#15803d" />
          <stop offset="100%" stopColor="#0f5132" />
        </linearGradient>
        <linearGradient id="seRed" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <linearGradient id="seBookCover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#b91c1c" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
      </defs>

      {/* Optional snow-dusted wooden perch when standing on side/upper spots */}
      {hasLedge && (
        <g transform="translate(0, 146)">
          <rect x="8" y="3" width="100" height="9" rx="4.5" fill="#5c3a21" stroke="#3b2314" strokeWidth="1.2" />
          <path
            d="M 10 4 Q 32 -1 58 3 Q 84 -1 106 4 L 106 7 Q 82 5 58 7 Q 34 5 10 7 Z"
            fill="#f8fafc"
            opacity="0.95"
          />
        </g>
      )}

      {/* Ground shadow under boots */}
      <ellipse cx="58" cy="148" rx="28" ry="4.5" fill="rgba(0,0,0,0.28)" />

      {/* Full-Body Legs & Curled Elf Boots */}
      <g>
        {/* Left Leg (planted) — red & white striped tights */}
        <path d="M 48 106 L 45 137" stroke="#dc2626" strokeWidth="9" strokeLinecap="round" />
        <path d="M 47.4 112 L 46.8 117 M 46.4 123 L 45.8 128" stroke="#ffffff" strokeWidth="8.6" strokeLinecap="butt" />
        {/* Left Curled Green Boot */}
        <path
          d="M 49 135 L 41 135 L 36 144 C 30 146, 23 144, 21 138 C 20 135, 24 134, 26 138 C 28 140, 33 141, 37 140 L 49 144 Z"
          fill="#15803d"
          stroke="#052e16"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle cx="21.5" cy="136.5" r="2.5" fill="#facc15" stroke="#a16207" strokeWidth="0.7" />

        {/* Right Leg — planted shank + tapping foot while thinking! */}
        <path d="M 68 106 L 71 137" stroke="#dc2626" strokeWidth="9" strokeLinecap="round" />
        <path d="M 68.6 112 L 69.2 117 M 69.6 123 L 70.2 128" stroke="#ffffff" strokeWidth="8.6" strokeLinecap="butt" />
        {/* Right Curled Green Boot (taps rhythmically during 'think' phase!) */}
        <g
          style={{
            transformOrigin: '69px 141px',
            animation: isThinking ? 'scoutElfFootTap 0.62s ease-in-out infinite' : undefined,
          }}
        >
          <path
            d="M 67 135 L 75 135 L 80 144 C 86 146, 93 144, 95 138 C 96 135, 92 134, 90 138 C 88 140, 83 141, 79 140 L 67 144 Z"
            fill="#15803d"
            stroke="#052e16"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <circle cx="94.5" cy="136.5" r="2.5" fill="#facc15" stroke="#a16207" strokeWidth="0.7" />
        </g>
      </g>

      {/* Upper Body & Head (gentle breathing) */}
      <g style={{ animation: 'scoutElfBreathe 3.0s ease-in-out infinite' }}>
        {/* Green Elf Tunic */}
        <path
          d="M 38 68 C 33 82, 31 98, 34 111 L 82 111 C 85 98, 83 82, 78 68 C 72 63, 44 63, 38 68 Z"
          fill="url(#seTunic)"
          stroke="#052e16"
          strokeWidth="1.3"
        />
        {/* Tunic seam & gold buttons */}
        <line x1="58" y1="74" x2="58" y2="109" stroke="#14532d" strokeWidth="1.3" />
        <circle cx="58" cy="84" r="2.1" fill="#facc15" stroke="#a16207" strokeWidth="0.7" />

        {/* Belt & Gold Buckle */}
        <rect x="33" y="94" width="50" height="8.5" rx="1.5" fill="#18181b" />
        <rect x="51" y="92" width="14" height="12.5" rx="2.2" fill="#facc15" stroke="#854d0e" strokeWidth="1.2" />
        <rect x="54.5" y="95" width="7" height="6.5" rx="1" fill="#18181b" />

        {/* Scalloped Red Collar with tiny bells */}
        <path
          d="M 39 66 L 46 77 L 52 70 L 58 79 L 64 70 L 70 77 L 77 66 C 67 62, 49 62, 39 66 Z"
          fill="url(#seRed)"
          stroke="#7f1d1d"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <circle cx="46" cy="78" r="1.8" fill="#fde047" />
        <circle cx="58" cy="80" r="2" fill="#fde047" />
        <circle cx="70" cy="78" r="1.8" fill="#fde047" />

        {/* Head Group */}
        <g
          style={{
            transformOrigin: '58px 64px',
            animation: isThinking ? 'scoutElfHeadInspect 2.6s ease-in-out infinite' : undefined,
            transform: isWriting ? 'translateY(1.5px) rotate(-2deg)' : undefined,
            transition: 'transform 0.3s ease-out',
          }}
        >
          {/* Neck */}
          <rect x="52.5" y="59" width="11" height="9" rx="3.5" fill="#f3bd8d" />

          {/* Pointy Elf Ears */}
          <path d="M 37 44 C 24 40, 21 32, 26 31 C 31 30, 36 35, 39 38 Z" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />
          <path d="M 79 44 C 92 40, 95 32, 90 31 C 85 30, 80 35, 77 38 Z" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />

          {/* Face */}
          <ellipse cx="58" cy="44" rx="20" ry="21.5" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1.1" />

          {/* Hair Tufts */}
          <path
            d="M 39 32 C 43 26, 50 25, 54 30 C 59 25, 67 26, 72 31 C 75 29, 77 32, 77 34 C 71 30, 64 31, 58 29 C 52 31, 45 31, 39 32 Z"
            fill="#92400e"
          />

          {/* Rosy Cheeks */}
          <ellipse
            cx="44.5"
            cy="50"
            rx="4.4"
            ry="2.7"
            fill={mood === 'angry' ? '#ef4444' : '#fb7185'}
            opacity={mood === 'happy' ? 0.52 : mood === 'angry' ? 0.48 : 0.3}
          />
          <ellipse
            cx="71.5"
            cy="50"
            rx="4.4"
            ry="2.7"
            fill={mood === 'angry' ? '#ef4444' : '#fb7185'}
            opacity={mood === 'happy' ? 0.52 : mood === 'angry' ? 0.48 : 0.3}
          />

          {/* Expressive Eyebrows (happy arched, sad tilted out, angry furrowed V) */}
          {mood === 'angry' ? (
            <>
              <path
                d={`M 43.5 ${32.5 + browOffset} L 54.5 ${36.8 + browOffset}`}
                stroke="#78350f"
                strokeWidth="2.3"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={`M 72.5 ${32.5 + browOffset} L 61.5 ${36.8 + browOffset}`}
                stroke="#78350f"
                strokeWidth="2.3"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : mood === 'sad' ? (
            <>
              <path
                d={`M 43.5 ${37.2 + browOffset} Q 49 ${34.5 + browOffset} 54 ${32.5 + browOffset}`}
                stroke="#78350f"
                strokeWidth="1.9"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={`M 62 ${32.5 + browOffset} Q 67 ${34.5 + browOffset} 72.5 ${37.2 + browOffset}`}
                stroke="#78350f"
                strokeWidth="1.9"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : (
            <>
              <path
                d={`M 44 ${34.5 + browOffset} Q 49 ${31 + browOffset} 54 ${34 + browOffset}`}
                stroke="#78350f"
                strokeWidth="1.8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={`M 62 ${34 + browOffset} Q 67 ${31 + browOffset} 72 ${34.5 + browOffset}`}
                stroke="#78350f"
                strokeWidth="1.8"
                strokeLinecap="round"
                fill="none"
              />
            </>
          )}

          {/* Big Attentive Eyes Staring Straight Ahead */}
          <g style={{ transformOrigin: '58px 42.5px', animation: 'scoutElfBlink 4.4s ease-in-out infinite' }}>
            <ellipse cx="49" cy="42.5" rx="4.8" ry="5.3" fill="#ffffff" stroke="#44403c" strokeWidth="0.9" />
            <circle cx="49" cy={pupilY} r="2.9" fill="#1e3a8a" />
            <circle cx="49" cy={pupilY} r="1.6" fill="#0f172a" />
            <circle cx="50.2" cy={pupilY - 1.3} r="1.05" fill="#ffffff" />

            <ellipse cx="67" cy="42.5" rx="4.8" ry="5.3" fill="#ffffff" stroke="#44403c" strokeWidth="0.9" />
            <circle cx="67" cy={pupilY} r="2.9" fill="#1e3a8a" />
            <circle cx="67" cy={pupilY} r="1.6" fill="#0f172a" />
            <circle cx="68.2" cy={pupilY - 1.3} r="1.05" fill="#ffffff" />

            {/* Subtle glossy lower-lid tear shimmer when sad */}
            {mood === 'sad' && (
              <>
                <circle cx="45.8" cy="46.6" r="1.15" fill="#38bdf8" opacity="0.85" />
                <circle cx="70.2" cy="46.6" r="1.15" fill="#38bdf8" opacity="0.85" />
              </>
            )}
          </g>

          {/* Little Nose */}
          <ellipse cx="58" cy="48" rx="2.3" ry="1.7" fill="#f0a875" />

          {/* Expressive Mouth (smiling, sad frown, or angry scowl) */}
          {mood === 'happy' ? (
            <path d="M 50.5 53.5 Q 58 60.5 65.5 53.5" stroke="#991b1b" strokeWidth="2.0" strokeLinecap="round" fill="none" />
          ) : mood === 'sad' ? (
            <path d="M 51.5 57.8 Q 58 52.8 64.5 57.8" stroke="#991b1b" strokeWidth="1.9" strokeLinecap="round" fill="none" />
          ) : (
            <path d="M 51 57.2 Q 58 53.8 65 57.2" stroke="#991b1b" strokeWidth="2.1" strokeLinecap="round" fill="none" />
          )}

          {/* Classic Pointed Elf Hat with Red Brim & Jingle Bell */}
          <path
            d="M 35 31 C 38 14, 52 4, 73 6 C 86 7, 94 15, 96 26 C 88 22, 79 23, 75 30 Z"
            fill="url(#seHat)"
            stroke="#052e16"
            strokeWidth="1.2"
          />
          <path
            d="M 34 32.5 Q 58 24.5 82 32.5 C 82 36, 78 37.5 75 36 Q 58 29.5 41 36 C 38 37.5 34 36 34 32.5 Z"
            fill="url(#seRed)"
            stroke="#7f1d1d"
            strokeWidth="1.1"
          />
          <g style={{ transformOrigin: '95px 26px', animation: 'scoutElfBell 2.4s ease-in-out infinite' }}>
            <circle cx="97" cy="28.5" r="4.8" fill="#facc15" stroke="#a16207" strokeWidth="1.1" />
            <circle cx="95.5" cy="27" r="1.3" fill="#fef9c3" />
          </g>
        </g>

        {/* STATE A: THINKING / STARING — Left hand holds closed secret notebook at waist, right hand holds pen thoughtfully to chin! */}
        {!isShieldingBook && !isRevealing && (
          <g>
            {/* Left arm + closed secret notebook tucked at side */}
            <path d="M 38 76 Q 28 88 36 96" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />
            <g transform="translate(26, 88) rotate(-14)">
              <rect x="0" y="0" width="18" height="23" rx="2.5" fill="url(#seBookCover)" stroke="#450a0a" strokeWidth="1.1" />
              <rect x="15" y="2" width="2.2" height="19" rx="0.8" fill="#fefce8" />
              {/* Tiny gold lock emblem */}
              <rect x="6" y="10" width="5.5" height="4.5" rx="1" fill="#facc15" />
              <path d="M 7.2 10 V 8.5 A 1.5 1.5 0 0 1 10.2 8.5 V 10" stroke="#facc15" strokeWidth="1.1" fill="none" />
            </g>
            <ellipse cx="35" cy="96" rx="5" ry="4.3" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />

            {isThinking ? (
              /* Right arm raised thoughtfully with candy-cane pen tapped against cheek/chin! */
              <g>
                <path d="M 78 76 Q 90 74 79 59" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />
                <g style={{ transformOrigin: '76px 59px', animation: 'scoutElfPenTap 1.35s ease-in-out infinite' }}>
                  {/* Candy-cane pen angled thoughtfully at cheek/chin */}
                  <g transform="translate(65, 55) rotate(22)">
                    <rect x="0" y="-2.2" width="24" height="4.4" rx="1.5" fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.8" />
                    <line x1="5" y1="-2.1" x2="7.5" y2="2.1" stroke="#ffffff" strokeWidth="1.9" />
                    <line x1="11.5" y1="-2.1" x2="14" y2="2.1" stroke="#ffffff" strokeWidth="1.9" />
                    <line x1="18" y1="-2.1" x2="20.5" y2="2.1" stroke="#ffffff" strokeWidth="1.9" />
                    {/* Eraser / blunt end tapping chin */}
                    <rect x="-3.2" y="-2.2" width="3.8" height="4.4" rx="1.2" fill="#f472b6" />
                    {/* Pen tip pointing out */}
                    <polygon points="24,-2.2 30,0 24,2.2" fill="#fde68a" stroke="#b45309" strokeWidth="0.6" />
                    <polygon points="28,-0.8 30,0 28,0.8" fill="#18181b" />
                  </g>
                  <ellipse cx="77" cy="59" rx="5.2" ry="4.4" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />
                </g>
              </g>
            ) : (
              /* Resting right arm on enter/nod/exit */
              <g>
                <path d="M 78 76 Q 87 88 80 96" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />
                <ellipse cx="80" cy="96" rx="5" ry="4.3" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />
              </g>
            )}
          </g>
        )}

        {/* STATE B: SECRET WRITING — Back cover raised toward viewer so what he writes stays completely HIDDEN! */}
        {isShieldingBook && (
          <g style={{ transformOrigin: '58px 86px', animation: 'scoutElfBookShield 2.0s ease-in-out infinite' }}>
            {/* Right arm & top of candy-cane pen scribbling BEHIND the raised notebook cover */}
            <path d="M 78 75 Q 88 82 77 86" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />
            <g
              style={{
                transformOrigin: '66px 70px',
                animation: isWriting ? 'scoutElfSecretScribble 0.48s ease-in-out infinite' : undefined,
                transform: isGlancing ? 'translate(3px, -3px) rotate(10deg)' : undefined,
                transition: 'transform 0.2s ease-out',
              }}
            >
              {/* Only the upper half of the candy-cane pen peeks out above the hidden notebook! */}
              <g transform="translate(65, 72) rotate(-62)">
                <rect x="0" y="-2.2" width="22" height="4.4" rx="1.4" fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.8" />
                <line x1="5" y1="-2.1" x2="7.5" y2="2.1" stroke="#ffffff" strokeWidth="1.9" />
                <line x1="11.5" y1="-2.1" x2="14" y2="2.1" stroke="#ffffff" strokeWidth="1.9" />
                <line x1="17.5" y1="-2.1" x2="20" y2="2.1" stroke="#ffffff" strokeWidth="1.9" />
                <rect x="21.5" y="-2.2" width="3.8" height="4.4" rx="1.2" fill="#f472b6" />
              </g>
            </g>

            {/* Left arm shielding the notebook close to chest */}
            <path d="M 38 75 Q 28 84 38 90" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />

            {/* Raised Red Leather Secret Notebook — BACK COVER faces viewer, hiding the writing! */}
            <g transform="translate(36, 66) rotate(-5)">
              {/* Slight cream page-edge thickness peeking at the very top */}
              <rect x="3" y="-2.5" width="38" height="4" rx="1" fill="#fefce8" stroke="#d6d3d1" strokeWidth="0.7" />
              {/* Solid red leather cover blocking the view */}
              <rect x="0" y="0" width="44" height="33" rx="3.5" fill="url(#seBookCover)" stroke="#450a0a" strokeWidth="1.3" />
              {/* Spine crease & gold border trim */}
              <line x1="6" y1="1" x2="6" y2="32" stroke="#450a0a" strokeWidth="1.3" opacity="0.65" />
              <rect x="9.5" y="3.5" width="30.5" height="26" rx="2" fill="none" stroke="#facc15" strokeWidth="0.9" opacity="0.75" />
              {/* Gold Padlock Emblem ("Secret List") */}
              <g transform="translate(24.5, 16)">
                <path d="M -3.5 -2 V -4.5 A 3.5 3.5 0 0 1 3.5 -4.5 V -2" stroke="#facc15" strokeWidth="1.6" fill="none" />
                <rect x="-5.5" y="-2" width="11" height="8.5" rx="1.8" fill="#facc15" stroke="#854d0e" strokeWidth="0.8" />
                <circle cx="0" cy="2" r="1.2" fill="#7f1d1d" />
              </g>
            </g>

            {/* Left hand clutching the outer cover */}
            <ellipse cx="38" cy="87" rx="5.2" ry="4.4" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />
            {/* Right hand tucked on the side edge */}
            <ellipse cx="78" cy="85" rx="4.8" ry="4.2" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />
          </g>
        )}

        {/* STATE C (CHRISTMAS DAY PAYOFF): Unlocks & flips open his secret notebook facing the viewer — revealing the golden "NICE!" list + celebratory wave & stars! */}
        {isRevealing && (
          <g>
            {/* Left arm proudly holding the OPEN Nice List notebook facing the room */}
            <path d="M 38 76 Q 22 80 28 88" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />
            <g transform="translate(18, 63) rotate(-6)">
              {/* Open Red Leather Book Spine + Two Cream Pages facing the viewer! */}
              <rect x="-2" y="0" width="58" height="36" rx="3.5" fill="url(#seBookCover)" stroke="#450a0a" strokeWidth="1.2" />
              {/* Left cream page */}
              <rect x="2" y="3" width="24" height="30" rx="1.5" fill="#fefce8" stroke="#d6d3d1" strokeWidth="0.7" />
              {/* Right cream page */}
              <rect x="28" y="3" width="24" height="30" rx="1.5" fill="#fffbeb" stroke="#d6d3d1" strokeWidth="0.7" />
              {/* Center spine fold */}
              <line x1="27" y1="2" x2="27" y2="34" stroke="#991b1b" strokeWidth="1.4" />
              {/* Left page: Big Emerald Checkmark + gold star */}
              <path d="M 7 18 L 12 23.5 L 21 12.5" stroke="#16a34a" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <circle cx="14" cy="8" r="2.2" fill="#facc15" />
              {/* Right page: "NICE!" stamp + tidy list lines */}
              <text
                x="40"
                y="16"
                textAnchor="middle"
                fill="#b91c1c"
                fontSize="8.5"
                fontWeight="900"
                fontFamily="Georgia, serif"
              >
                NICE!
              </text>
              <line x1="31.5" y1="21.5" x2="48.5" y2="21.5" stroke="#ca8a04" strokeWidth="1.4" strokeLinecap="round" />
              <line x1="31.5" y1="26" x2="45.5" y2="26" stroke="#ca8a04" strokeWidth="1.4" strokeLinecap="round" />
              <circle cx="47.5" cy="26" r="1.4" fill="#16a34a" />
            </g>
            {/* Left hand supporting the open book */}
            <ellipse cx="26" cy="92" rx="5" ry="4.2" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />

            {/* Right arm raised in a cheerful celebratory wave! */}
            <g
              style={{
                transformOrigin: '78px 74px',
                animation: isCelebrating ? 'scoutElfCheerWave 0.75s ease-in-out infinite' : 'scoutElfCheerWave 1.4s ease-in-out infinite',
              }}
            >
              <path d="M 78 74 Q 95 66 96 48" stroke="#15803d" strokeWidth="8.5" strokeLinecap="round" fill="none" />
              <ellipse cx="96" cy="44" rx="5.5" ry="4.8" fill="url(#seSkin)" stroke="#d4956a" strokeWidth="1" />
            </g>

            {/* Floating celebratory gold stars & confetti popping above the revealed Nice List */}
            {isCelebrating && (
              <g>
                <text x="16" y="54" fill="#facc15" fontSize="13" style={{ animation: 'scoutElfStarPop 1.4s ease-out infinite' }}>★</text>
                <text x="48" y="48" fill="#fef08a" fontSize="11" style={{ animation: 'scoutElfStarPop 1.4s ease-out 0.45s infinite' }}>✦</text>
                <text x="86" y="34" fill="#34d399" fontSize="12" style={{ animation: 'scoutElfStarPop 1.4s ease-out 0.85s infinite' }}>★</text>
              </g>
            )}
          </g>
        )}
      </g>
    </svg>
  )
}

function RunningElf({ isChristmasDay = false }: { isChristmasDay?: boolean }) {
  const [phase, setPhase] = useState<ElfPhase | null>(null)
  const [mood, setMood] = useState<ElfMood>('happy')
  const [spot, setSpot] = useState<ElfSpot>(ELF_SPOTS[1])
  const lastSpotIdRef = useRef<string | null>(null)
  const lastMoodRef = useRef<ElfMood | null>(null)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    const clearAll = () => {
      timersRef.current.forEach(clearTimeout)
      timersRef.current = []
    }

    const scheduleVisit = (delayMs: number) => {
      const startTimer = setTimeout(() => {
        if (document.hidden) {
          scheduleVisit(15_000)
          return
        }
        // Pick a different spot around the screen each visit
        const candidates = ELF_SPOTS.filter((s) => s.id !== lastSpotIdRef.current)
        const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? ELF_SPOTS[0]
        lastSpotIdRef.current = picked.id
        setSpot(picked)

        // On Christmas Day, the notebook elf is always beaming happy!
        const forcedMood = getQueryParam('elfmood') as ElfMood | null
        const pickedMood = isChristmasDay
          ? 'happy'
          : forcedMood && ELF_MOODS.includes(forcedMood)
            ? forcedMood
            : (() => {
                const moodCandidates = ELF_MOODS.filter((m) => m !== lastMoodRef.current)
                return moodCandidates[Math.floor(Math.random() * moodCandidates.length)] ?? 'happy'
              })()
        lastMoodRef.current = pickedMood
        setMood(pickedMood)
        setPhase('enter')

        const steps: Array<[number, ElfPhase | null]> = isChristmasDay
          ? [
              [800, 'reveal'],     // Proudly unlocks & opens the secret notebook to show "✓ NICE!"
              [3400, 'celebrate'], // Cheerful wave + floating gold stars celebrating Christmas!
              [9600, 'nod'],       // Warm beaming nod
              [11200, 'exit'],     // Slide away happily
              [12300, null],       // Unmount until next visit
            ]
          : [
              [850, 'think'],    // Stare straight ahead, pen to chin, tapping foot thoughtfully
              [4400, 'write'],   // Raise secret notebook cover & write out of sight
              [7200, 'glance'],  // Peek suspiciously over the cover at the room
              [8600, 'write'],   // Duck back behind cover to finish secret note
              [10600, 'nod'],    // Close & tuck notebook away with a knowing smirk
              [11900, 'exit'],   // Slide/duck away
              [13000, null],     // Unmount until next visit
            ]

        const nextDelayMin = isChristmasDay ? 18_000 : 42_000
        const nextDelaySpan = isChristmasDay ? 14_000 : 48_000

        steps.forEach(([ms, nextPhase]) => {
          const t = setTimeout(() => {
            setPhase(nextPhase)
            if (nextPhase === null) {
              scheduleVisit(nextDelayMin + Math.random() * nextDelaySpan)
            }
          }, ms)
          timersRef.current.push(t)
        })
      }, delayMs)
      timersRef.current.push(startTimer)
    }

    const immediate = getQueryParam('elf') === '1'
    scheduleVisit(immediate ? 1_500 : isChristmasDay ? 6_000 : 16_000)

    return clearAll
  }, [isChristmasDay])

  const [sparklePoof, setSparklePoof] = useState(false)
  const isEveFarewell = isChristmasEveEvening(getSeasonalDate(), null, getQueryParam('holiday') || getQueryParam('season'))

  if (!phase && !sparklePoof) return null

  const isExiting = phase === 'exit'
  const offX = spot.enterFrom.x ?? 0
  const offY = spot.enterFrom.y ?? 0

  const handleTapElf = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (sparklePoof) return
    setSparklePoof(true)
    setPhase('exit')
    setTimeout(() => {
      setSparklePoof(false)
      setPhase(null)
    }, 650)
  }

  return (
    <div
      className="fixed z-40 select-none pointer-events-auto cursor-pointer"
      style={spot.style}
      onClick={handleTapElf}
      title="Tap the Scout Elf!"
    >
      {sparklePoof && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <motion.span
            initial={{ scale: 0.4, opacity: 1 }}
            animate={{ scale: 1.9, opacity: 0 }}
            transition={{ duration: 0.55 }}
            className="text-4xl"
          >
            ✨❄️✨
          </motion.span>
        </div>
      )}
      {phase && (
        <motion.div
          key={spot.id}
          initial={{ x: offX, y: offY, opacity: 0.2 }}
          animate={{
            x: isExiting ? offX : 0,
            y: isExiting ? offY : 0,
            opacity: isExiting ? 0 : 1,
          }}
          transition={{
            duration: isExiting ? 0.55 : 0.8,
            ease: isExiting ? [0.4, 0, 1, 1] : [0.22, 1, 0.36, 1],
          }}
        >
          <ScoutElfSvg phase={phase} mood={mood} hasLedge={spot.hasLedge} />
          {isEveFarewell && (
            <div className="absolute -bottom-1 right-0 text-xl pointer-events-none" title="Heading back to the North Pole!">
              🧳
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}

function Spider({
  scale = 1,
  hourglassColor = '#ef4444',
  isBirthday = false,
  variant = 0,
  withSunglasses = false,
}: {
  scale?: number
  hourglassColor?: string
  isBirthday?: boolean
  variant?: number
  withSunglasses?: boolean
}) {
  // 4 festive color schemes and tilts for the spiders' party hats
  const hatVariants = [
    { primary: '#ec4899', s1: '#38bdf8', s2: '#facc15', s3: '#a855f7', rot: -16, tx: -1.5 },
    { primary: '#8b5cf6', s1: '#facc15', s2: '#38bdf8', s3: '#ec4899', rot: 16, tx: 1.5 },
    { primary: '#06b6d4', s1: '#ec4899', s2: '#facc15', s3: '#a855f7', rot: -14, tx: -1.5 },
    { primary: '#f97316', s1: '#8b5cf6', s2: '#38bdf8', s3: '#facc15', rot: 18, tx: 1.5 },
  ]
  const hv = hatVariants[variant % hatVariants.length]

  return (
    <g transform={`scale(${scale})`}>
      {/* Subtle depth shadow behind spider body (zero blur filter cost) */}
      <ellipse cx="1" cy="9" rx="7" ry="9" fill="rgba(0,0,0,0.4)" />

      {/* 8 Creepy jointed spider legs - thin light white outline */}
      <g stroke="rgba(255, 255, 255, 0.85)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {/* Left Legs */}
        <path d="M -2 -4 Q -12 -12 -16 -4 L -14 6" />
        <path d="M -3 -1 Q -16 -6 -20 3 L -16 12" />
        <path d="M -3 3 Q -17 5 -18 14 L -13 22" />
        <path d="M -2 7 Q -14 12 -15 22 L -9 27" />
        {/* Right Legs */}
        <path d="M 2 -4 Q 12 -12 16 -4 L 14 6" />
        <path d="M 3 -1 Q 16 -6 20 3 L 16 12" />
        <path d="M 3 3 Q 17 5 18 14 L 13 22" />
        <path d="M 2 7 Q 14 12 15 22 L 9 27" />
      </g>

      {/* 8 Creepy jointed spider legs - dark body */}
      <g stroke="#18181b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {/* Left Legs */}
        <path d="M -2 -4 Q -12 -12 -16 -4 L -14 6" />
        <path d="M -3 -1 Q -16 -6 -20 3 L -16 12" />
        <path d="M -3 3 Q -17 5 -18 14 L -13 22" />
        <path d="M -2 7 Q -14 12 -15 22 L -9 27" />
        {/* Right Legs */}
        <path d="M 2 -4 Q 12 -12 16 -4 L 14 6" />
        <path d="M 3 -1 Q 16 -6 20 3 L 16 12" />
        <path d="M 3 3 Q 17 5 18 14 L 13 22" />
        <path d="M 2 7 Q 14 12 15 22 L 9 27" />
      </g>

      {/* Spider Abdomen with thin light white outline */}
      <ellipse cx="0" cy="8" rx="6.5" ry="8.5" fill="#18181b" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="1" />
      {/* Hourglass/spooky marking on back */}
      <path
        d="M -2.2 4 L 2.2 4 L 0 8 L 2.2 12 L -2.2 12 L 0 8 Z"
        fill={hourglassColor}
        opacity="0.95"
      />

      {/* Cephalothorax (Head) with thin light white outline */}
      <circle cx="0" cy="-1" r="4.5" fill="#27272a" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="1" />

      {/* Chelicerae / fangs with thin light white outline */}
      <path d="M -1.8 -5 L -1.5 -8 M 1.8 -5 L 1.5 -8" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M -1.8 -5 L -1.5 -8 M 1.8 -5 L 1.5 -8" stroke="#3f3f46" strokeWidth="1.2" strokeLinecap="round" />

      {/* Glowing beady eyes */}
      <g style={{ animation: 'spiderEyesPulse 2.5s ease-in-out infinite' }}>
        <circle cx="-1.8" cy="-2" r="2.0" fill="#ef4444" opacity="0.35" />
        <circle cx="1.8" cy="-2" r="2.0" fill="#ef4444" opacity="0.35" />
        <circle cx="-1.8" cy="-2" r="1.1" fill="#f87171" />
        <circle cx="1.8" cy="-2" r="1.1" fill="#f87171" />
        <circle cx="-3.2" cy="-0.8" r="0.7" fill="#fca5a5" />
        <circle cx="3.2" cy="-0.8" r="0.7" fill="#fca5a5" />
      </g>

      {/* Cool sunglasses for daytime party spiders */}
      {withSunglasses && (
        <g transform="translate(0, -2)">
          <path d="M -3.8 -1.2 L 3.8 -1.2 L 3.2 1.2 L 0.8 1.2 L 0.2 -0.2 L -0.2 -0.2 L -0.8 1.2 L -3.2 1.2 Z" fill="#0f172a" />
          <line x1="-2.8" y1="-0.6" x2="-1.4" y2="0.6" stroke="rgba(255, 255, 255, 0.75)" strokeWidth="0.5" />
          <line x1="1.4" y1="-0.6" x2="2.8" y2="0.6" stroke="rgba(255, 255, 255, 0.75)" strokeWidth="0.5" />
        </g>
      )}

      {/* Festive Striped Party Cone Hat perched on spider's head for Swara's Birthday */}
      {isBirthday && (
        <g transform={`translate(${hv.tx}, -4) rotate(${hv.rot})`}>
          {/* Party Cone Hat */}
          <path d="M -3.8 0 L 0 -13 L 3.8 0 Z" fill={hv.primary} stroke="rgba(255, 255, 255, 0.95)" strokeWidth="0.6" />
          {/* Festive Diagonal Stripes */}
          <path d="M -2.6 -4 L 0 -13 L 1 -8 Z" fill={hv.s1} />
          <path d="M -1.5 0 L 0 -13 L 0 -5 Z" fill={hv.s2} />
          <path d="M 1.5 0 L 0 -13 L 2.8 -4 Z" fill={hv.s3} />
          {/* Hat Base Ruffle Trim */}
          <ellipse cx="0" cy="0" rx="4.0" ry="1.2" fill="#fef08a" stroke="#facc15" strokeWidth="0.5" />
          {/* Fluffy Pom-pom on tip */}
          <circle cx="0" cy="-13" r="1.8" fill="#facc15" stroke="#ffffff" strokeWidth="0.5" />
        </g>
      )}
    </g>
  )
}

function DaytimePartyBuntingAndSpiders({ isBirthday = false }: { isBirthday?: boolean }) {
  // 5 catenary swags spanning across 1920px
  const swags = [
    { startX: 0, endX: 384, sagY: 36 },
    { startX: 384, endX: 768, sagY: 42 },
    { startX: 768, endX: 1152, sagY: 44 },
    { startX: 1152, endX: 1536, sagY: 42 },
    { startX: 1536, endX: 1920, sagY: 36 },
  ]
  const flagColors = ['#ec4899', '#38bdf8', '#facc15', '#a855f7', '#f97316', '#22c55e']

  // Generate pennants along each swag
  const pennants: { id: string; x: number; y: number; rot: number; color: string }[] = []
  swags.forEach((s, sIdx) => {
    const count = 10
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count
      const x = s.startX + u * (s.endX - s.startX)
      // Parabolic dip: at u=0.5, y = sagY
      const y = 4 * s.sagY * u * (1 - u)
      // Tangent angle in degrees
      const slope = (4 * s.sagY * (1 - 2 * u)) / (s.endX - s.startX)
      const rot = Math.atan(slope) * (180 / Math.PI)
      const color = flagColors[(sIdx * count + i) % flagColors.length]
      pennants.push({ id: `${sIdx}-${i}`, x, y, rot, color })
    }
  })

  return (
    <div
      className="absolute top-0 left-0 right-0 h-64 pointer-events-none z-30 select-none overflow-hidden"
      style={{ willChange: 'transform', transform: 'translateZ(0)' }}
    >
      <svg
        viewBox="0 0 1920 256"
        preserveAspectRatio="none"
        className="w-full h-full"
        aria-hidden="true"
      >
        <style>{`
          @keyframes daySpiderFloat1 {
            0%, 100% { transform: translate3d(0, 0, 0); }
            50% { transform: translate3d(0, 36px, 0); }
          }
          @keyframes daySpiderFloat2 {
            0%, 100% { transform: translate3d(0, 0, 0); }
            50% { transform: translate3d(0, 52px, 0); }
          }
          @keyframes daySpiderFloat3 {
            0%, 100% { transform: translate3d(0, 0, 0); }
            50% { transform: translate3d(0, 42px, 0); }
          }
          @keyframes daySpiderFloat4 {
            0%, 100% { transform: translate3d(0, 0, 0); }
            50% { transform: translate3d(0, 34px, 0); }
          }
          @keyframes spiderSway1 {
            0%, 100% { transform: rotate(-5deg); }
            50% { transform: rotate(5deg); }
          }
          @keyframes spiderSway2 {
            0%, 100% { transform: rotate(6deg); }
            50% { transform: rotate(-5deg); }
          }
          @keyframes spiderEyesPulse {
            0%, 100% { opacity: 0.95; }
            50% { opacity: 0.45; }
          }
        `}</style>

        {/* --- Draped Party Bunting Flags --- */}
        <g>
          {pennants.map((p) => (
            <g key={p.id} transform={`translate(${p.x}, ${p.y}) rotate(${p.rot})`}>
              {/* Triangular Pennant Flag */}
              <polygon
                points="-12,0 12,0 0,26"
                fill={p.color}
                stroke="rgba(255, 255, 255, 0.9)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              {/* Inner decorative highlight stripe */}
              <polygon
                points="-6,2 6,2 0,18"
                fill="rgba(255, 255, 255, 0.28)"
              />
            </g>
          ))}

          {/* Draped Rope Cable spanning across swags */}
          <path
            d="M 0 0 Q 192 72, 384 0 M 384 0 Q 576 84, 768 0 M 768 0 Q 960 88, 1152 0 M 1152 0 Q 1344 84, 1536 0 M 1536 0 Q 1728 72, 1920 0"
            stroke="rgba(255, 255, 255, 0.95)"
            strokeWidth="2.2"
            fill="none"
          />
          <path
            d="M 0 0 Q 192 72, 384 0 M 384 0 Q 576 84, 768 0 M 768 0 Q 960 88, 1152 0 M 1152 0 Q 1344 84, 1536 0 M 1536 0 Q 1728 72, 1920 0"
            stroke="#e2e8f0"
            strokeWidth="1.2"
            strokeDasharray="4,4"
            fill="none"
          />

          {/* Rosette Bows at Swag Anchors */}
          {[384, 768, 1152, 1536].map((rx) => (
            <g key={rx} transform={`translate(${rx}, 0)`}>
              <circle cx="0" cy="2" r="6" fill="#f43f5e" stroke="#fff" strokeWidth="1" />
              <circle cx="0" cy="2" r="2.8" fill="#fef08a" />
              <path d="M -3 4 L -7 16 L -2 14 L 0 6" fill="#f43f5e" />
              <path d="M 3 4 L 7 16 L 2 14 L 0 6" fill="#f43f5e" />
            </g>
          ))}
        </g>

        {/* --- SPIDER 1 (Left near corner, x = 220) --- */}
        <g transform="translate(220, 36)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'daySpiderFloat1 7.2s ease-in-out infinite' }}>
            <line x1="0" y1="0" x2="0" y2="75" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="1.2" />
            <g transform="translate(0, 75)">
              <g style={{ transformOrigin: '0 0', animation: 'spiderSway1 3.2s ease-in-out infinite' }}>
                <Spider scale={1.05} hourglassColor="#ec4899" isBirthday={isBirthday} variant={0} withSunglasses={true} />
              </g>
            </g>
          </g>
        </g>

        {/* --- SPIDER 2 (Center-Left, x = 680) --- */}
        <g transform="translate(680, 42)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'daySpiderFloat2 9.5s ease-in-out infinite', animationDelay: '1.2s' }}>
            <line x1="0" y1="0" x2="0" y2="100" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="1.2" />
            <g transform="translate(0, 100)">
              <g style={{ transformOrigin: '0 0', animation: 'spiderSway2 3.6s ease-in-out infinite' }}>
                <Spider scale={1.22} hourglassColor="#38bdf8" isBirthday={isBirthday} variant={1} withSunglasses={true} />
              </g>
            </g>
          </g>
        </g>

        {/* --- SPIDER 3 (Center-Right, x = 1260) --- */}
        <g transform="translate(1260, 42)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'daySpiderFloat3 8.6s ease-in-out infinite', animationDelay: '3.0s' }}>
            <line x1="0" y1="0" x2="0" y2="88" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="1.2" />
            <g transform="translate(0, 88)">
              <g style={{ transformOrigin: '0 0', animation: 'spiderSway1 2.9s ease-in-out infinite' }}>
                <Spider scale={1.15} hourglassColor="#facc15" isBirthday={isBirthday} variant={2} withSunglasses={true} />
              </g>
            </g>
          </g>
        </g>

        {/* --- SPIDER 4 (Right near corner, x = 1710) --- */}
        <g transform="translate(1710, 36)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'daySpiderFloat4 7.8s ease-in-out infinite', animationDelay: '0.6s' }}>
            <line x1="0" y1="0" x2="0" y2="80" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="1.2" />
            <g transform="translate(0, 80)">
              <g style={{ transformOrigin: '0 0', animation: 'spiderSway2 3.4s ease-in-out infinite' }}>
                <Spider scale={1.0} hourglassColor="#a855f7" isBirthday={isBirthday} variant={3} withSunglasses={true} />
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  )
}

function SpookyWebsAndSpiders({ isBirthday = false }: { isBirthday?: boolean }) {
  return (
    <div
      className="absolute top-0 left-0 right-0 h-[480px] pointer-events-none z-30 select-none overflow-hidden"
      style={{ willChange: 'transform', transform: 'translateZ(0)' }}
    >
      <svg
        viewBox="0 0 1920 480"
        preserveAspectRatio="none"
        className="w-full h-full"
        aria-hidden="true"
      >
        <style>{`
          @keyframes spiderFloat1 {
            0%, 100% { transform: translate3d(0, 28px, 0); }
            45%, 60% { transform: translate3d(0, 220px, 0); }
            82% { transform: translate3d(0, 48px, 0); }
          }
          @keyframes spiderFloat2 {
            0%, 100% { transform: translate3d(0, 35px, 0); }
            42%, 65% { transform: translate3d(0, 330px, 0); }
            80% { transform: translate3d(0, 65px, 0); }
          }
          @keyframes spiderFloat3 {
            0%, 100% { transform: translate3d(0, 24px, 0); }
            40%, 62% { transform: translate3d(0, 275px, 0); }
            78% { transform: translate3d(0, 52px, 0); }
          }
          @keyframes spiderFloat4 {
            0%, 100% { transform: translate3d(0, 30px, 0); }
            46%, 64% { transform: translate3d(0, 215px, 0); }
            84% { transform: translate3d(0, 58px, 0); }
          }
          @keyframes spiderSway1 {
            0%, 100% { transform: rotate(-5deg); }
            50% { transform: rotate(5deg); }
          }
          @keyframes spiderSway2 {
            0%, 100% { transform: rotate(6deg); }
            50% { transform: rotate(-5deg); }
          }
          @keyframes spiderEyesPulse {
            0%, 100% { opacity: 0.95; }
            50% { opacity: 0.45; }
          }
        `}</style>

        {/* --- Cobweb in Top-Left Corner --- */}
        <g stroke="rgba(241, 245, 249, 0.42)" strokeWidth="1.2" fill="none">
          <line x1="0" y1="0" x2="0" y2="180" />
          <line x1="0" y1="0" x2="45" y2="165" />
          <line x1="0" y1="0" x2="90" y2="135" />
          <line x1="0" y1="0" x2="135" y2="95" />
          <line x1="0" y1="0" x2="170" y2="50" />
          <line x1="0" y1="0" x2="195" y2="0" />

          <path d="M 0 38 Q 12 36, 26 26 Q 36 12, 42 0" />
          <path d="M 0 78 Q 24 72, 48 55 Q 68 32, 85 0" />
          <path d="M 0 125 Q 36 116, 75 92 Q 112 55, 138 0" />
          <path d="M 0 175 Q 45 160, 90 132 Q 135 90, 188 0" />
        </g>

        {/* --- Cobweb in Top-Right Corner --- */}
        <g stroke="rgba(241, 245, 249, 0.42)" strokeWidth="1.2" fill="none">
          <line x1="1920" y1="0" x2="1920" y2="170" />
          <line x1="1920" y1="0" x2="1875" y2="155" />
          <line x1="1920" y1="0" x2="1830" y2="125" />
          <line x1="1920" y1="0" x2="1785" y2="88" />
          <line x1="1920" y1="0" x2="1750" y2="45" />
          <line x1="1920" y1="0" x2="1730" y2="0" />

          <path d="M 1920 35 Q 1908 34, 1895 24 Q 1885 10, 1880 0" />
          <path d="M 1920 72 Q 1898 68, 1874 52 Q 1855 30, 1840 0" />
          <path d="M 1920 118 Q 1886 110, 1848 85 Q 1815 50, 1790 0" />
          <path d="M 1920 165 Q 1878 152, 1832 122 Q 1788 84, 1735 0" />
        </g>

        {/* Gossamer Ceiling Silk Droops */}
        <path
          d="M 195 0 Q 360 22, 520 0 M 520 0 Q 720 28, 920 0 M 920 0 Q 1160 26, 1400 0 M 1400 0 Q 1565 24, 1730 0"
          stroke="rgba(241, 245, 249, 0.32)"
          strokeWidth="1.1"
          fill="none"
        />

        {/* --- SPIDER 1 (Left near corner, x = 240) --- */}
        <g transform="translate(240, 0)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'spiderFloat1 8.5s ease-in-out infinite' }}>
            <line x1="0" y1="-500" x2="0" y2="0" stroke="rgba(241, 245, 249, 0.65)" strokeWidth="1.2" />
            <g style={{ transformOrigin: '0 0', animation: 'spiderSway1 3.2s ease-in-out infinite' }}>
              <Spider scale={1.05} hourglassColor="#ef4444" isBirthday={isBirthday} variant={0} />
            </g>
          </g>
        </g>

        {/* --- SPIDER 2 (Center-Left, x = 680) --- */}
        <g transform="translate(680, 0)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'spiderFloat2 11s ease-in-out infinite', animationDelay: '1.8s' }}>
            <line x1="0" y1="-500" x2="0" y2="0" stroke="rgba(241, 245, 249, 0.65)" strokeWidth="1.2" />
            <g style={{ transformOrigin: '0 0', animation: 'spiderSway2 3.6s ease-in-out infinite' }}>
              <Spider scale={1.25} hourglassColor="#f97316" isBirthday={isBirthday} variant={1} />
            </g>
          </g>
        </g>

        {/* --- SPIDER 3 (Center-Right, x = 1260) --- */}
        <g transform="translate(1260, 0)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'spiderFloat3 9.8s ease-in-out infinite', animationDelay: '4.2s' }}>
            <line x1="0" y1="-500" x2="0" y2="0" stroke="rgba(241, 245, 249, 0.65)" strokeWidth="1.2" />
            <g style={{ transformOrigin: '0 0', animation: 'spiderSway1 2.9s ease-in-out infinite' }}>
              <Spider scale={1.15} hourglassColor="#ef4444" isBirthday={isBirthday} variant={2} />
            </g>
          </g>
        </g>

        {/* --- SPIDER 4 (Right near corner, x = 1710) --- */}
        <g transform="translate(1710, 0)" style={{ willChange: 'transform' }}>
          <g style={{ animation: 'spiderFloat4 8.2s ease-in-out infinite', animationDelay: '0.8s' }}>
            <line x1="0" y1="-500" x2="0" y2="0" stroke="rgba(241, 245, 249, 0.65)" strokeWidth="1.2" />
            <g style={{ transformOrigin: '0 0', animation: 'spiderSway2 3.4s ease-in-out infinite' }}>
              <Spider scale={1.0} hourglassColor="#eab308" isBirthday={isBirthday} variant={3} />
            </g>
          </g>
        </g>
      </svg>
    </div>
  )
}

const ZOMBIE_STYLE_KEYFRAMES = `
  @keyframes zombieStroll {
    0% { transform: translate3d(-70px, 84px, 0) scaleX(1); }
    7% { transform: translate3d(280px, 68px, 0) scaleX(1); }
    15% { transform: translate3d(600px, 80px, 0) scaleX(1); }
    23% { transform: translate3d(920px, 88px, 0) scaleX(1); }
    31% { transform: translate3d(1240px, 72px, 0) scaleX(1); }
    39% { transform: translate3d(1560px, 62px, 0) scaleX(1); }
    46% { transform: translate3d(1880px, 74px, 0) scaleX(1); }
    48% { transform: translate3d(1990px, 78px, 0) scaleX(1); }
    49% { transform: translate3d(1990px, 78px, 0) scaleX(-1); }
    51% { transform: translate3d(1990px, 78px, 0) scaleX(-1); }
    58% { transform: translate3d(1650px, 64px, 0) scaleX(-1); }
    66% { transform: translate3d(1300px, 72px, 0) scaleX(-1); }
    74% { transform: translate3d(950px, 86px, 0) scaleX(-1); }
    82% { transform: translate3d(600px, 80px, 0) scaleX(-1); }
    90% { transform: translate3d(260px, 68px, 0) scaleX(-1); }
    97% { transform: translate3d(-70px, 84px, 0) scaleX(-1); }
    99% { transform: translate3d(-70px, 84px, 0) scaleX(1); }
    100% { transform: translate3d(-70px, 84px, 0) scaleX(1); }
  }
  @keyframes zombieLurchStep {
    0% { transform: translate3d(0px, 0px, 0) rotate(0deg); }
    18% { transform: translate3d(14px, 5px, 0) rotate(9deg); }
    34% { transform: translate3d(16px, 4px, 0) rotate(7deg); }
    50% { transform: translate3d(12px, 1px, 0) rotate(2deg); }
    70% { transform: translate3d(5px, -3px, 0) rotate(-4deg); }
    88% { transform: translate3d(1px, -1px, 0) rotate(-1deg); }
    100% { transform: translate3d(0px, 0px, 0) rotate(0deg); }
  }
  @keyframes zombieSteppingLeg {
    0% { transform: rotate(-20deg); }
    18% { transform: rotate(-30deg); }
    38% { transform: rotate(12deg); }
    65% { transform: rotate(20deg); }
    85% { transform: rotate(4deg); }
    100% { transform: rotate(-20deg); }
  }
  @keyframes zombieDraggingLeg {
    0% { transform: rotate(18deg); }
    25% { transform: rotate(26deg); }
    55% { transform: rotate(12deg); }
    78% { transform: rotate(-10deg); }
    92% { transform: rotate(-4deg); }
    100% { transform: rotate(18deg); }
  }
  @keyframes zombieArmsSwing {
    0% { transform: rotate(-4deg); }
    18% { transform: rotate(12deg); }
    38% { transform: rotate(6deg); }
    65% { transform: rotate(-9deg); }
    85% { transform: rotate(-2deg); }
    100% { transform: rotate(-4deg); }
  }
  @keyframes zombieHeadJolt {
    0% { transform: rotate(-4deg); }
    18% { transform: rotate(13deg) translateY(1.5px); }
    35% { transform: rotate(8deg); }
    65% { transform: rotate(-9deg) translateY(-1px); }
    85% { transform: rotate(-2deg); }
    100% { transform: rotate(-4deg); }
  }
  @keyframes zombieShadowPulse {
    0%, 100% { transform: scale(1); opacity: 0.28; }
    18% { transform: scale(1.2, 1.15); opacity: 0.40; }
    65% { transform: scale(0.85, 0.85); opacity: 0.18; }
  }
  /* --- Chased Cake With Legs Keyframes --- */
  @keyframes cakeStroll {
      0.0% { transform: translate3d(50px, 78px, 0) scaleX(1); }
      1.6% { transform: translate3d(50px, 78px, 0) scaleX(1); }
      3.8% { transform: translate3d(270px, 68px, 0) scaleX(1); }
      5.9% { transform: translate3d(270px, 68px, 0) scaleX(1); }
      8.2% { transform: translate3d(500px, 76px, 0) scaleX(1); }
     11.4% { transform: translate3d(500px, 76px, 0) scaleX(1); }
     13.8% { transform: translate3d(740px, 84px, 0) scaleX(1); }
     17.4% { transform: translate3d(740px, 84px, 0) scaleX(1); }
     19.8% { transform: translate3d(980px, 86px, 0) scaleX(1); }
     23.4% { transform: translate3d(980px, 86px, 0) scaleX(1); }
     25.8% { transform: translate3d(1220px, 73px, 0) scaleX(1); }
     29.4% { transform: translate3d(1220px, 73px, 0) scaleX(1); }
     31.8% { transform: translate3d(1460px, 65px, 0) scaleX(1); }
     35.4% { transform: translate3d(1460px, 65px, 0) scaleX(1); }
     37.8% { transform: translate3d(1700px, 68px, 0) scaleX(1); }
     41.2% { transform: translate3d(1700px, 68px, 0) scaleX(1); }
     43.6% { transform: translate3d(1940px, 76px, 0) scaleX(1); }
     46.3% { transform: translate3d(1940px, 76px, 0) scaleX(1); }
     48.0% { transform: translate3d(2100px, 80px, 0) scaleX(1); }
     48.5% { transform: translate3d(2100px, 80px, 0) scaleX(1); }
     49.0% { transform: translate3d(2100px, 80px, 0) scaleX(-1); }
     50.5% { transform: translate3d(1870px, 74px, 0) scaleX(-1); }
     52.5% { transform: translate3d(1870px, 74px, 0) scaleX(-1); }
     54.9% { transform: translate3d(1630px, 64px, 0) scaleX(-1); }
     57.5% { transform: translate3d(1630px, 64px, 0) scaleX(-1); }
     59.9% { transform: translate3d(1390px, 68px, 0) scaleX(-1); }
     62.9% { transform: translate3d(1390px, 68px, 0) scaleX(-1); }
     65.3% { transform: translate3d(1150px, 75px, 0) scaleX(-1); }
     68.4% { transform: translate3d(1150px, 75px, 0) scaleX(-1); }
     70.8% { transform: translate3d(910px, 87px, 0) scaleX(-1); }
     73.9% { transform: translate3d(910px, 87px, 0) scaleX(-1); }
     76.3% { transform: translate3d(670px, 82px, 0) scaleX(-1); }
     79.4% { transform: translate3d(670px, 82px, 0) scaleX(-1); }
     81.8% { transform: translate3d(430px, 74px, 0) scaleX(-1); }
     84.9% { transform: translate3d(430px, 74px, 0) scaleX(-1); }
     87.3% { transform: translate3d(190px, 70px, 0) scaleX(-1); }
     90.5% { transform: translate3d(190px, 70px, 0) scaleX(-1); }
     92.5% { transform: translate3d(-140px, 84px, 0) scaleX(-1); }
     97.5% { transform: translate3d(-140px, 84px, 0) scaleX(-1); }
     98.0% { transform: translate3d(-140px, 84px, 0) scaleX(1); }
     99.0% { transform: translate3d(50px, 78px, 0) scaleX(1); }
    100.0% { transform: translate3d(50px, 78px, 0) scaleX(1); }
  }
  @keyframes cakeLegsVis {
      0.0%,   1.5% { opacity: 0; transform: scaleY(0); }
      1.6%,   3.7% { opacity: 1; transform: scaleY(1); }
      3.8%,   5.8% { opacity: 0; transform: scaleY(0); }
      5.9%,   8.1% { opacity: 1; transform: scaleY(1); }
      8.2%,  11.3% { opacity: 0; transform: scaleY(0); }
     11.4%,  13.7% { opacity: 1; transform: scaleY(1); }
     13.8%,  17.3% { opacity: 0; transform: scaleY(0); }
     17.4%,  19.7% { opacity: 1; transform: scaleY(1); }
     19.8%,  23.3% { opacity: 0; transform: scaleY(0); }
     23.4%,  25.7% { opacity: 1; transform: scaleY(1); }
     25.8%,  29.3% { opacity: 0; transform: scaleY(0); }
     29.4%,  31.7% { opacity: 1; transform: scaleY(1); }
     31.8%,  35.3% { opacity: 0; transform: scaleY(0); }
     35.4%,  37.7% { opacity: 1; transform: scaleY(1); }
     37.8%,  41.1% { opacity: 0; transform: scaleY(0); }
     41.2%,  43.5% { opacity: 1; transform: scaleY(1); }
     43.6%,  46.2% { opacity: 0; transform: scaleY(0); }
     46.3%,  47.9% { opacity: 1; transform: scaleY(1); }
     48.0%,  52.4% { opacity: 0; transform: scaleY(0); }
     52.5%,  54.8% { opacity: 1; transform: scaleY(1); }
     54.9%,  57.4% { opacity: 0; transform: scaleY(0); }
     57.5%,  59.8% { opacity: 1; transform: scaleY(1); }
     59.9%,  62.8% { opacity: 0; transform: scaleY(0); }
     62.9%,  65.2% { opacity: 1; transform: scaleY(1); }
     65.3%,  68.3% { opacity: 0; transform: scaleY(0); }
     68.4%,  70.7% { opacity: 1; transform: scaleY(1); }
     70.8%,  73.8% { opacity: 0; transform: scaleY(0); }
     73.9%,  76.2% { opacity: 1; transform: scaleY(1); }
     76.3%,  79.3% { opacity: 0; transform: scaleY(0); }
     79.4%,  81.7% { opacity: 1; transform: scaleY(1); }
     81.8%,  84.8% { opacity: 0; transform: scaleY(0); }
     84.9%,  87.2% { opacity: 1; transform: scaleY(1); }
     87.3%,  90.4% { opacity: 0; transform: scaleY(0); }
     90.5%,  92.4% { opacity: 1; transform: scaleY(1); }
     92.5%, 100.0% { opacity: 0; transform: scaleY(0); }
  }
  @keyframes cakeCalmVis {
      0.0%,   1.5% { opacity: 1; }
      1.6%,   3.7% { opacity: 0; }
      3.8%,   5.8% { opacity: 1; }
      5.9%,   8.1% { opacity: 0; }
      8.2%,  11.3% { opacity: 1; }
     11.4%,  13.7% { opacity: 0; }
     13.8%,  17.3% { opacity: 1; }
     17.4%,  19.7% { opacity: 0; }
     19.8%,  23.3% { opacity: 1; }
     23.4%,  25.7% { opacity: 0; }
     25.8%,  29.3% { opacity: 1; }
     29.4%,  31.7% { opacity: 0; }
     31.8%,  35.3% { opacity: 1; }
     35.4%,  37.7% { opacity: 0; }
     37.8%,  41.1% { opacity: 1; }
     41.2%,  43.5% { opacity: 0; }
     43.6%,  46.2% { opacity: 1; }
     46.3%,  47.9% { opacity: 0; }
     48.0%,  52.4% { opacity: 1; }
     52.5%,  54.8% { opacity: 0; }
     54.9%,  57.4% { opacity: 1; }
     57.5%,  59.8% { opacity: 0; }
     59.9%,  62.8% { opacity: 1; }
     62.9%,  65.2% { opacity: 0; }
     65.3%,  68.3% { opacity: 1; }
     68.4%,  70.7% { opacity: 0; }
     70.8%,  73.8% { opacity: 1; }
     73.9%,  76.2% { opacity: 0; }
     76.3%,  79.3% { opacity: 1; }
     79.4%,  81.7% { opacity: 0; }
     81.8%,  84.8% { opacity: 1; }
     84.9%,  87.2% { opacity: 0; }
     87.3%,  90.4% { opacity: 1; }
     90.5%,  92.4% { opacity: 0; }
     92.5%, 100.0% { opacity: 1; }
  }
  @keyframes cakePanicVis {
      0.0%,   1.5% { opacity: 0; }
      1.6%,   3.7% { opacity: 1; }
      3.8%,   5.8% { opacity: 0; }
      5.9%,   8.1% { opacity: 1; }
      8.2%,  11.3% { opacity: 0; }
     11.4%,  13.7% { opacity: 1; }
     13.8%,  17.3% { opacity: 0; }
     17.4%,  19.7% { opacity: 1; }
     19.8%,  23.3% { opacity: 0; }
     23.4%,  25.7% { opacity: 1; }
     25.8%,  29.3% { opacity: 0; }
     29.4%,  31.7% { opacity: 1; }
     31.8%,  35.3% { opacity: 0; }
     35.4%,  37.7% { opacity: 1; }
     37.8%,  41.1% { opacity: 0; }
     41.2%,  43.5% { opacity: 1; }
     43.6%,  46.2% { opacity: 0; }
     46.3%,  47.9% { opacity: 1; }
     48.0%,  52.4% { opacity: 0; }
     52.5%,  54.8% { opacity: 1; }
     54.9%,  57.4% { opacity: 0; }
     57.5%,  59.8% { opacity: 1; }
     59.9%,  62.8% { opacity: 0; }
     62.9%,  65.2% { opacity: 1; }
     65.3%,  68.3% { opacity: 0; }
     68.4%,  70.7% { opacity: 1; }
     70.8%,  73.8% { opacity: 0; }
     73.9%,  76.2% { opacity: 1; }
     76.3%,  79.3% { opacity: 0; }
     79.4%,  81.7% { opacity: 1; }
     81.8%,  84.8% { opacity: 0; }
     84.9%,  87.2% { opacity: 1; }
     87.3%,  90.4% { opacity: 0; }
     90.5%,  92.4% { opacity: 1; }
     92.5%, 100.0% { opacity: 0; }
  }
  @keyframes cakePanicTilt {
      0.0%,   1.4% { transform: rotate(0deg); }
      1.6% { transform: rotate(14deg) scale(1.08, 0.92); }
      1.7%,   3.6% { transform: rotate(14deg); }
      3.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
      3.8%,   5.7% { transform: rotate(0deg); }
      5.9% { transform: rotate(14deg) scale(1.08, 0.92); }
      6.0%,   8.0% { transform: rotate(14deg); }
      8.1% { transform: rotate(-6deg) scale(1.12, 0.88); }
      8.2%,  11.2% { transform: rotate(0deg); }
     11.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     11.5%,  13.6% { transform: rotate(14deg); }
     13.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     13.8%,  17.2% { transform: rotate(0deg); }
     17.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     17.5%,  19.6% { transform: rotate(14deg); }
     19.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     19.8%,  23.2% { transform: rotate(0deg); }
     23.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     23.5%,  25.6% { transform: rotate(14deg); }
     25.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     25.8%,  29.2% { transform: rotate(0deg); }
     29.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     29.5%,  31.6% { transform: rotate(14deg); }
     31.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     31.8%,  35.2% { transform: rotate(0deg); }
     35.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     35.5%,  37.6% { transform: rotate(14deg); }
     37.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     37.8%,  41.0% { transform: rotate(0deg); }
     41.2% { transform: rotate(14deg) scale(1.08, 0.92); }
     41.3%,  43.4% { transform: rotate(14deg); }
     43.5% { transform: rotate(-6deg) scale(1.12, 0.88); }
     43.6%,  46.1% { transform: rotate(0deg); }
     46.3% { transform: rotate(14deg) scale(1.08, 0.92); }
     46.4%,  47.8% { transform: rotate(14deg); }
     47.9% { transform: rotate(-6deg) scale(1.12, 0.88); }
     48.0%,  52.3% { transform: rotate(0deg); }
     52.5% { transform: rotate(14deg) scale(1.08, 0.92); }
     52.6%,  54.7% { transform: rotate(14deg); }
     54.8% { transform: rotate(-6deg) scale(1.12, 0.88); }
     54.9%,  57.3% { transform: rotate(0deg); }
     57.5% { transform: rotate(14deg) scale(1.08, 0.92); }
     57.6%,  59.7% { transform: rotate(14deg); }
     59.8% { transform: rotate(-6deg) scale(1.12, 0.88); }
     59.9%,  62.7% { transform: rotate(0deg); }
     62.9% { transform: rotate(14deg) scale(1.08, 0.92); }
     63.0%,  65.1% { transform: rotate(14deg); }
     65.2% { transform: rotate(-6deg) scale(1.12, 0.88); }
     65.3%,  68.2% { transform: rotate(0deg); }
     68.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     68.5%,  70.6% { transform: rotate(14deg); }
     70.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     70.8%,  73.7% { transform: rotate(0deg); }
     73.9% { transform: rotate(14deg) scale(1.08, 0.92); }
     74.0%,  76.1% { transform: rotate(14deg); }
     76.2% { transform: rotate(-6deg) scale(1.12, 0.88); }
     76.3%,  79.2% { transform: rotate(0deg); }
     79.4% { transform: rotate(14deg) scale(1.08, 0.92); }
     79.5%,  81.6% { transform: rotate(14deg); }
     81.7% { transform: rotate(-6deg) scale(1.12, 0.88); }
     81.8%,  84.7% { transform: rotate(0deg); }
     84.9% { transform: rotate(14deg) scale(1.08, 0.92); }
     85.0%,  87.1% { transform: rotate(14deg); }
     87.2% { transform: rotate(-6deg) scale(1.12, 0.88); }
     87.3%,  90.3% { transform: rotate(0deg); }
     90.5% { transform: rotate(14deg) scale(1.08, 0.92); }
     90.6%,  92.3% { transform: rotate(14deg); }
     92.4% { transform: rotate(-6deg) scale(1.12, 0.88); }
     92.5%, 100.0% { transform: rotate(0deg); }
  }
  @keyframes cakeLegsPatter {
    0%   { transform: rotate(-35deg); }
    100% { transform: rotate(35deg); }
  }
  @keyframes cakeFlameWiggle {
    0%, 100% { transform: scale(1) rotate(0deg); }
    50%      { transform: scale(1.08, 0.92) rotate(-3deg); }
  }
  /* Leisurely 16s demo chase loop for ?zombie=chase or ?cake=chase */
  @keyframes zombieChaseDemo {
    0%   { transform: translate3d(480px, 80px, 0) scaleX(1); }
    100% { transform: translate3d(1280px, 80px, 0) scaleX(1); }
  }
  @keyframes cakeDemoWorld {
    0%, 14%   { transform: translate3d(620px, 78px, 0) scaleX(1); }
    32%, 48%  { transform: translate3d(840px, 84px, 0) scaleX(1); }
    66%, 80%  { transform: translate3d(1060px, 74px, 0) scaleX(1); }
    96%, 100% { transform: translate3d(1280px, 66px, 0) scaleX(1); }
  }
  @keyframes cakeDemoLegsVis {
    0%, 13.9%    { opacity: 0; transform: scaleY(0); }
    14%, 31.8%   { opacity: 1; transform: scaleY(1); }
    32%, 47.9%   { opacity: 0; transform: scaleY(0); }
    48%, 65.8%   { opacity: 1; transform: scaleY(1); }
    66%, 79.9%   { opacity: 0; transform: scaleY(0); }
    80%, 95.8%   { opacity: 1; transform: scaleY(1); }
    96%, 100%    { opacity: 0; transform: scaleY(0); }
  }
  @keyframes cakeDemoCalmVis {
    0%, 13.9%    { opacity: 1; }
    14%, 31.8%   { opacity: 0; }
    32%, 47.9%   { opacity: 1; }
    48%, 65.8%   { opacity: 0; }
    66%, 79.9%   { opacity: 1; }
    80%, 95.8%   { opacity: 0; }
    96%, 100%    { opacity: 1; }
  }
  @keyframes cakeDemoPanicVis {
    0%, 13.9%    { opacity: 0; }
    14%, 31.8%   { opacity: 1; }
    32%, 47.9%   { opacity: 0; }
    48%, 65.8%   { opacity: 1; }
    66%, 79.9%   { opacity: 0; }
    80%, 95.8%   { opacity: 1; }
    96%, 100%    { opacity: 0; }
  }
  @keyframes cakeDemoPanicTilt {
    0%, 13.5%    { transform: rotate(0deg); }
    14%          { transform: rotate(14deg) scale(1.08, 0.92); }
    14.1%, 31%   { transform: rotate(14deg); }
    31.5%        { transform: rotate(-6deg) scale(1.12, 0.88); }
    32%, 47.5%   { transform: rotate(0deg); }
    48%          { transform: rotate(14deg) scale(1.08, 0.92); }
    48.1%, 65%   { transform: rotate(14deg); }
    65.5%        { transform: rotate(-6deg) scale(1.12, 0.88); }
    66%, 79.5%   { transform: rotate(0deg); }
    80%          { transform: rotate(14deg) scale(1.08, 0.92); }
    80.1%, 95%   { transform: rotate(14deg); }
    95.5%        { transform: rotate(-6deg) scale(1.12, 0.88); }
    96%, 100%    { transform: rotate(0deg); }
  }
`

function ShamblingZombie({ isNight = false, isBirthday = false }: { isNight?: boolean; isBirthday?: boolean }) {
  const isZombieMid =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('zombie') === 'mid'
  const isChaseDemo =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('zombie') === 'chase' ||
     new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('cake') === 'chase')

  return (
    <g
      style={{
        willChange: 'transform',
        animation: isZombieMid ? 'none' : isChaseDemo ? 'zombieChaseDemo 16s linear infinite' : 'zombieStroll 200s linear infinite',
        transform: isZombieMid ? 'translate3d(680px, 80px, 0)' : undefined,
      }}
    >
      <g transform="scale(0.85)">
        {/* Zombie Stumbling / Lurching Body Cadence */}
        <g style={{ animation: 'zombieLurchStep 2.8s ease-in-out infinite', transformOrigin: '0 36px' }}>
          {/* Shadow underneath with ground impact pulse */}
          <ellipse
            cx="2"
            cy="40"
            rx="14"
            ry="4"
            fill="rgba(0, 0, 0, 0.28)"
            style={{ animation: 'zombieShadowPulse 2.8s ease-in-out infinite', transformOrigin: '2px 40px' }}
          />

          {/* Back Arm (Left Arm, reaching forward) */}
          <g style={{ transformOrigin: '-2px 8px', animation: 'zombieArmsSwing 2.8s ease-in-out infinite' }}>
            {isNight ? (
              // Night: Cozy Striped Pajama Sleeve
              <>
                <path d="M -4 6 L 6 5 L 5 11 L -5 10 Z" fill="#38bdf8" />
                <path d="M -4 7.5 L 5.5 6.5" stroke="#0284c7" strokeWidth="1" />
                <path d="M -4.5 9.5 L 5 8.5" stroke="#ffffff" strokeWidth="0.8" />
                <rect x="3.5" y="4.5" width="2.5" height="6.5" rx="1" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.5" />
                <path d="M 5 8 L 14 7 L 24 9" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" fill="none" />
                <path d="M 24 9 L 28 8 M 24 9 L 28 10 M 24 9 L 27 12" stroke="#4ade80" strokeWidth="1.2" strokeLinecap="round" />
              </>
            ) : (
              // Daytime: Tattered Purple Shirt Sleeve
              <>
                <path d="M -4 6 L 6 5 L 5 11 L -5 10 Z" fill="#581c87" />
                <path d="M 0 8 L 14 7 L 24 9" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" fill="none" />
                <path d="M 24 9 L 28 8 M 24 9 L 28 10 M 24 9 L 27 12" stroke="#4ade80" strokeWidth="1.2" strokeLinecap="round" />
              </>
            )}
          </g>

          {/* Left Leg (Dragging Rear Leg) */}
          <g style={{ transformOrigin: '-3px 22px', animation: 'zombieDraggingLeg 2.8s ease-in-out infinite' }}>
            {isNight ? (
              // Night: Striped Pajama Pants Leg & Fuzzy Bunny Slipper
              <>
                <line x1="-3" y1="22" x2="-5" y2="34" stroke="#38bdf8" strokeWidth="4.8" strokeLinecap="round" />
                <line x1="-3.4" y1="25" x2="-4.4" y2="25" stroke="#ffffff" strokeWidth="1" />
                <line x1="-3.8" y1="29" x2="-4.8" y2="29" stroke="#0284c7" strokeWidth="1" />
                <rect x="-7" y="32" width="4.5" height="3" rx="1" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.5" />
                <line x1="-5" y1="34" x2="-6" y2="38" stroke="#4ade80" strokeWidth="2.4" strokeLinecap="round" />
                <ellipse cx="-5.5" cy="40.5" rx="5" ry="2.8" fill="#f472b6" stroke="#db2777" strokeWidth="0.5" />
                <path d="M -8.5 39 C -10 36, -9 35, -8 37 Z" fill="#fbcfe8" stroke="#db2777" strokeWidth="0.4" />
                <path d="M -7.5 39 C -8 35, -7 34, -6.5 37 Z" fill="#fbcfe8" stroke="#db2777" strokeWidth="0.4" />
                <circle cx="-10" cy="40.5" r="0.8" fill="#fda4af" />
              </>
            ) : (
              // Daytime: Ragged Dark Pants & Worn Shoe
              <>
                <line x1="-3" y1="22" x2="-5" y2="34" stroke="#334155" strokeWidth="4.2" strokeLinecap="round" />
                <path d="M -8 33 L -2 33 L -3 36 L -5 34 L -7 36 Z" fill="#334155" />
                <line x1="-5" y1="34" x2="-6" y2="39" stroke="#4ade80" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M -9 39 L -2 39 C 0 39, 0 42, -4 42 L -9 42 Z" fill="#78350f" />
              </>
            )}
          </g>

          {/* Right Leg (Stepping Front Leg) */}
          <g style={{ transformOrigin: '3px 22px', animation: 'zombieSteppingLeg 2.8s ease-in-out infinite' }}>
            {isNight ? (
              // Night: Striped Pajama Pants Leg & Fuzzy Bunny Slipper
              <>
                <line x1="3" y1="22" x2="6" y2="34" stroke="#38bdf8" strokeWidth="5.0" strokeLinecap="round" />
                <line x1="3.5" y1="25" x2="4.5" y2="25" stroke="#ffffff" strokeWidth="1" />
                <line x1="4.5" y1="29" x2="5.5" y2="29" stroke="#0284c7" strokeWidth="1" />
                <rect x="2.5" y="26" width="3.5" height="3" rx="0.8" fill="#facc15" stroke="#ca8a04" strokeWidth="0.4" />
                <line x1="2.5" y1="27.5" x2="6" y2="27.5" stroke="#ca8a04" strokeWidth="0.3" strokeDasharray="0.8,0.8" />
                <rect x="3.8" y="32" width="4.8" height="3" rx="1" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.5" />
                <line x1="6" y1="34" x2="7" y2="38" stroke="#4ade80" strokeWidth="2.4" strokeLinecap="round" />
                <ellipse cx="6" cy="40.5" rx="5.2" ry="2.8" fill="#f472b6" stroke="#db2777" strokeWidth="0.5" />
                <path d="M 9.5 39 C 11 36, 10 35, 9 37 Z" fill="#fbcfe8" stroke="#db2777" strokeWidth="0.4" />
                <path d="M 8.5 39 C 9 35, 8 34, 7.5 37 Z" fill="#fbcfe8" stroke="#db2777" strokeWidth="0.4" />
                <circle cx="11" cy="40.5" r="0.8" fill="#fda4af" />
              </>
            ) : (
              // Daytime: Ragged Pants & Shoe
              <>
                <line x1="3" y1="22" x2="6" y2="34" stroke="#475569" strokeWidth="4.5" strokeLinecap="round" />
                <circle cx="4.5" cy="28" r="1.5" fill="#4ade80" />
                <path d="M 1 33 L 7 33 L 6 36 L 4 34 L 2 36 Z" fill="#475569" />
                <line x1="6" y1="34" x2="7" y2="39" stroke="#4ade80" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M 2 39 L 9 39 C 11 39, 11 42, 7 42 L 2 42 Z" fill="#581c87" />
              </>
            )}
          </g>

          {/* Torso / Shirt */}
          {isNight ? (
            // Night: Cozy Striped Pajama Shirt with Buttons and Pocket
            <g>
              <path
                d="M -7 6 L 7 6 L 8.5 23 L -7.5 23 Z"
                fill="#38bdf8"
                stroke="#0284c7"
                strokeWidth="0.8"
              />
              <path d="M -7 9 L 7 9" stroke="#ffffff" strokeWidth="1.2" />
              <path d="M -7 13 L 7.5 13" stroke="#0284c7" strokeWidth="1.2" />
              <path d="M -7.2 17 L 8 17" stroke="#ffffff" strokeWidth="1.2" />
              <path d="M -7.4 21 L 8.3 21" stroke="#0284c7" strokeWidth="1.2" />
              <line x1="0" y1="6" x2="0" y2="23" stroke="#f8fafc" strokeWidth="1.6" />
              <circle cx="0" cy="9" r="0.9" fill="#facc15" stroke="#ca8a04" strokeWidth="0.3" />
              <circle cx="0" cy="13" r="0.9" fill="#facc15" stroke="#ca8a04" strokeWidth="0.3" />
              <circle cx="0" cy="17" r="0.9" fill="#facc15" stroke="#ca8a04" strokeWidth="0.3" />
              <circle cx="0" cy="21" r="0.9" fill="#facc15" stroke="#ca8a04" strokeWidth="0.3" />
              <path d="M -5 6 L 0 9 L 5 6" stroke="#f8fafc" strokeWidth="1.4" fill="none" strokeLinecap="round" />
              <rect x="2.5" y="11" width="3.5" height="3.5" rx="0.6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.4" />
              <path d="M 4 12.2 C 3.5 12.2, 3.2 12.8, 3.8 13.5 C 4.5 13.5, 4.8 12.8, 4.2 12.4" fill="#facc15" />
            </g>
          ) : (
            // Daytime: Tattered Purple Tunic
            <>
              <path
                d="M -7 6 L 7 6 L 9 22 L 5 21 L 2 24 L -1 21 L -5 23 L -8 21 Z"
                fill="#7c3aed"
                stroke="#581c87"
                strokeWidth="0.8"
              />
              <path d="M 0 11 L 3 14 L -1 16 Z" fill="#4c1d95" />
              <line x1="0" y1="13" x2="2.5" y2="13" stroke="#f8fafc" strokeWidth="0.9" />
            </>
          )}

          {/* Front Arm (Right Arm, reaching forward with inertia delay) */}
          <g style={{ transformOrigin: '2px 8px', animation: 'zombieArmsSwing 2.8s ease-in-out infinite', animationDelay: '0.2s' }}>
            {isNight ? (
              // Night: Striped Pajama Sleeve
              <>
                <path d="M 0 6 L 8 6 L 7 12 L -1 11 Z" fill="#38bdf8" />
                <path d="M 0 8 L 7.5 8" stroke="#ffffff" strokeWidth="1" />
                <path d="M -0.5 10.5 L 7 10.5" stroke="#0284c7" strokeWidth="1" />
                <rect x="5.5" y="5.5" width="2.5" height="6.5" rx="1" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.5" />
                <path d="M 7 9 L 18 8 L 27 10" stroke="#4ade80" strokeWidth="3.2" strokeLinecap="round" fill="none" />
                <path d="M 27 10 L 31 9 M 27 10 L 31 11 M 27 10 L 30 13" stroke="#4ade80" strokeWidth="1.2" strokeLinecap="round" />
              </>
            ) : (
              // Daytime: Tattered Purple Sleeve
              <>
                <path d="M 0 6 L 8 6 L 7 12 L -1 11 Z" fill="#6d28d9" />
                <path d="M 4 9 L 18 8 L 27 10" stroke="#4ade80" strokeWidth="3.2" strokeLinecap="round" fill="none" />
                <path d="M 27 10 L 31 9 M 27 10 L 31 11 M 27 10 L 30 13" stroke="#4ade80" strokeWidth="1.2" strokeLinecap="round" />
              </>
            )}
          </g>

          {/* Zombie Head (with head loll & jolt animation) */}
          <g style={{ transformOrigin: '0 6px', animation: 'zombieHeadJolt 2.8s ease-in-out infinite' }}>
            <rect x="-7.5" y="-9" width="15" height="15" rx="3.5" fill="#4ade80" stroke="#22c55e" strokeWidth="0.9" />
            <path d="M -8.5 -8 C -7 -13, -3 -11, -1 -14 C 1 -11, 4 -14, 7.5 -9 L 8.5 -5 L -8.5 -5 Z" fill="#1e1b4b" />
            <path d="M 0 -6 L 4 -4 M 1 -6.5 L 1 -4 M 3 -5.5 L 3 -3" stroke="#166534" strokeWidth="0.8" strokeLinecap="round" />

            {/* Mismatched Goofy Zombie Eyes (only during daytime when not wearing sleep mask over eyes) */}
            {!isNight && (
              <>
                <circle cx="-3" cy="-1.5" r="2.8" fill="#fef08a" stroke="#1e293b" strokeWidth="0.6" />
                <circle cx="-2.5" cy="-1.5" r="1.1" fill="#0f172a" />
                <circle cx="3.2" cy="-1.2" r="2.2" fill="#fef08a" stroke="#1e293b" strokeWidth="0.6" />
                <circle cx="3.4" cy="-1.0" r="0.9" fill="#0f172a" />
                <path d="M 1.2 -2.5 Q 3.2 -1.8 5.2 -2.5" stroke="#166534" strokeWidth="0.8" strokeLinecap="round" fill="none" />
              </>
            )}

            {/* Crooked Open Mouth with Cute Single Tooth */}
            <path d="M -3 3.5 Q 0 6.5 4 3.5 Z" fill="#0f172a" />
            <rect x="-1" y="3.2" width="1.6" height="2" fill="#ffffff" rx="0.3" />

            {isNight && (
              // Night: Cute Satin Sleep Mask covering his eyes!
              <g transform="translate(0, -0.8) rotate(-1)">
                {/* Elastic strap wrapping around head */}
                <path d="M -8.2 0 L -7.2 0 M 7.2 0 L 8.2 0" stroke="#0284c7" strokeWidth="0.9" strokeLinecap="round" />

                {/* Soft contoured sleep mask covering both eyes */}
                <path
                  d="M -7.5 -0.8
                     C -7.5 -4.2, -3.8 -4.6, -1.2 -3.4
                     C -0.6 -3.1, 0.6 -3.1, 1.2 -3.4
                     C 3.8 -4.6, 7.5 -4.2, 7.5 -0.8
                     C 7.5 2.0, 5.6 3.2, 2.6 3.2
                     C 1.4 3.2, 0.8 1.8, 0 1.8
                     C -0.8 1.8, -1.4 3.2, -2.6 3.2
                     C -5.6 3.2, -7.5 2.0, -7.5 -0.8 Z"
                  fill="#38bdf8"
                  stroke="#0284c7"
                  strokeWidth="0.5"
                />

                {/* Cute sleepy closed eyelashes embroidered on mask */}
                <path d="M -5.2 0 Q -3.3 1.5 -1.4 0" stroke="#0f172a" strokeWidth="0.55" fill="none" strokeLinecap="round" />
                <path d="M -5.0 0.1 L -5.7 -0.5" stroke="#0f172a" strokeWidth="0.45" strokeLinecap="round" />

                <path d="M 1.4 0 Q 3.3 1.5 5.2 0" stroke="#0f172a" strokeWidth="0.55" fill="none" strokeLinecap="round" />
                <path d="M 5.0 0.1 L 5.7 -0.5" stroke="#0f172a" strokeWidth="0.45" strokeLinecap="round" />

                {/* Swara's Birthday festive mini ribbon bow pinned to the mask */}
                {isBirthday && (
                  <g transform="translate(6, -2.8)">
                    <circle cx="0" cy="0" r="1.4" fill="#ec4899" />
                    <path d="M -1.8 -1.2 L 1.8 1.2 M -1.8 1.2 L 1.8 -1.2" stroke="#facc15" strokeWidth="0.6" />
                  </g>
                )}
              </g>
            )}

            {isBirthday && (
              // Birthday Party Cone Hat (wears it DAY AND NIGHT!)
              <g transform="translate(1, -9) rotate(14)">
                <path d="M -4.5 0 L 0 -14 L 4.5 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.6" />
                <path d="M -3 -4 L 0 -14 L 1 -9 Z" fill="#38bdf8" />
                <path d="M -1.5 0 L 0 -14 L 0 -6 Z" fill="#facc15" />
                <circle cx="0" cy="-14" r="1.8" fill="#facc15" />
              </g>
            )}
          </g>
        </g>
      </g>
    </g>
  )
}

function ChasedCake({ isNight = false, isBirthday = false }: { isNight?: boolean; isBirthday?: boolean }) {
  const [clicked, setClicked] = useState(false)
  const isCakeDisabled =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('cake') === '0' ||
     new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('nocake') === '1')
  const isZombieMid =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('zombie') === 'mid'
  const isChaseDemo =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('zombie') === 'chase' ||
     new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('cake') === 'chase')

  if (isCakeDisabled) return null

  return (
    <g
      onClick={() => {
        setClicked(true)
        setTimeout(() => setClicked(false), 2400)
      }}
      style={{
        cursor: 'pointer',
        willChange: 'transform',
        animation: isZombieMid ? 'none' : isChaseDemo ? 'cakeDemoWorld 16s linear infinite' : 'cakeStroll 200s linear infinite',
        transform: isZombieMid ? 'translate3d(760px, 80px, 0)' : undefined,
      }}
    >
      <g transform="scale(0.85)">
        <g
          style={{
            transformOrigin: '0 20px',
            animation: clicked
              ? 'cakePanicTilt 2s ease-in-out infinite'
              : isZombieMid
              ? 'none'
              : isChaseDemo
              ? 'cakeDemoPanicTilt 16s linear infinite'
              : 'cakePanicTilt 200s linear infinite',
          }}
        >
          {/* Shadow underneath */}
          <ellipse cx="0" cy="22" rx="20" ry="5" fill="rgba(0, 0, 0, 0.28)" />

          {/* SPROUTED RUNNING LEGS (hidden scaleY(0) / opacity 0 when calm & settled) */}
          <g
            style={{
              transformOrigin: '0 18px',
              animation: clicked
                ? 'none'
                : isZombieMid
                ? 'none'
                : isChaseDemo
                ? 'cakeDemoLegsVis 16s linear infinite'
                : 'cakeLegsVis 200s linear infinite',
              opacity: clicked ? 1 : undefined,
              transform: clicked ? 'scaleY(1)' : undefined,
            }}
          >
            {/* Left Leg */}
            <g style={{ transformOrigin: '-6px 18px', animation: 'cakeLegsPatter 0.16s ease-in-out infinite alternate' }}>
              <path d="M -6 18 L -8 29" stroke="#ec4899" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M -5.8 21 L -7.8 21 M -6.4 25 L -8.4 25" stroke="#ffffff" strokeWidth="1.1" />
              <ellipse cx="-10" cy="31" rx="5.2" ry="2.8" fill="#dc2626" stroke="#991b1b" strokeWidth="0.5" />
              <path d="M -14 31 C -14 29, -12 28, -10 29 L -10 33 L -13 33 Z" fill="#ffffff" />
            </g>
            {/* Right Leg */}
            <g style={{ transformOrigin: '6px 18px', animation: 'cakeLegsPatter 0.16s ease-in-out infinite alternate-reverse' }}>
              <path d="M 6 18 L 8 29" stroke="#ec4899" strokeWidth="4.2" strokeLinecap="round" />
              <path d="M 6.2 21 L 8.2 21 M 6.8 25 L 8.8 25" stroke="#ffffff" strokeWidth="1.1" />
              <ellipse cx="10" cy="31" rx="5.2" ry="2.8" fill="#dc2626" stroke="#991b1b" strokeWidth="0.5" />
              <path d="M 7 31 C 7 29, 9 28, 11 29 L 11 33 L 8 33 Z" fill="#ffffff" />
            </g>
            {/* Cartoon dust puffs kicked behind running feet */}
            <circle cx="-20" cy="27" r="3" fill="#e2e8f0" opacity="0.6" />
            <circle cx="-25" cy="24" r="2" fill="#e2e8f0" opacity="0.4" />
          </g>

          {/* Golden Platter Base */}
          <ellipse cx="0" cy="20" rx="24" ry="5.5" fill="#facc15" stroke="#ca8a04" strokeWidth="0.8" />
          <ellipse cx="0" cy="18.5" rx="21" ry="4.5" fill="#fef08a" />
          {isNight && (
            <ellipse cx="0" cy="20" rx="26" ry="6" fill="rgba(251, 191, 36, 0.16)" />
          )}

          {/* Bottom Tier (Pastel Strawberry Frosting) */}
          <path
            d="M -18 5 C -18 1, 18 1, 18 5 L 18 17 C 18 20, -18 20, -18 17 Z"
            fill="#f472b6"
            stroke="#db2777"
            strokeWidth="0.8"
          />
          {/* Whipped Scallops along bottom of Tier 1 */}
          <path
            d="M -18 17 Q -13.5 19.5 -9 17 Q -4.5 19.5 0 17 Q 4.5 19.5 9 17 Q 13.5 19.5 18 17"
            stroke="#ffffff"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          {/* Sprinkles on Bottom Tier */}
          <rect x="-12" y="8" width="2.2" height="1.1" rx="0.5" fill="#38bdf8" transform="rotate(20 -12 8)" />
          <rect x="-5" y="12" width="2.2" height="1.1" rx="0.5" fill="#facc15" transform="rotate(-15 -5 12)" />
          <rect x="7" y="7" width="2.2" height="1.1" rx="0.5" fill="#a855f7" transform="rotate(35 7 7)" />
          <rect x="12" y="11" width="2.2" height="1.1" rx="0.5" fill="#4ade80" transform="rotate(-25 12 11)" />

          {/* Top Tier (Cream Frosting with Berry Drips) */}
          <path
            d="M -12 -6 C -12 -9, 12 -9, 12 -6 L 12 5 C 12 7.5, -12 7.5, -12 5 Z"
            fill="#fff1f2"
            stroke="#fda4af"
            strokeWidth="0.6"
          />
          <path
            d="M -12 -5 Q -9 1 -7 -5 Q -4 3 -2 -5 Q 1 2 4 -5 Q 8 1 10 -5 Q 12 -1 12 -5 L 12 -7 L -12 -7 Z"
            fill="#e11d48"
          />
          {/* Whipped Cream Rosettes on top */}
          <circle cx="-9" cy="-7" r="2.2" fill="#ffffff" />
          <circle cx="0" cy="-8" r="2.5" fill="#ffffff" />
          <circle cx="9" cy="-7" r="2.2" fill="#ffffff" />

          {/* Birthday Candle */}
          <rect x="-1.8" y="-20" width="3.6" height="13" rx="1" fill="#38bdf8" stroke="#0284c7" strokeWidth="0.5" />
          <path d="M -1.8 -17 L 1.8 -15 M -1.8 -12 L 1.8 -10 M -1.8 -7 L 1.8 -5" stroke="#facc15" strokeWidth="1.1" strokeLinecap="round" />
          <line x1="0" y1="-20" x2="0" y2="-22.5" stroke="#334155" strokeWidth="1" />

          {/* Candle Flame Glow (Extra luminous at night) */}
          <circle
            cx="0"
            cy="-26"
            r={isNight ? 14 : 8}
            fill={isNight ? 'rgba(251, 191, 36, 0.45)' : 'rgba(251, 191, 36, 0.25)'}
          />
          <g style={{ transformOrigin: '0 -22px', animation: 'cakeFlameWiggle 0.6s ease-in-out infinite' }}>
            <path d="M 0 -23 C -2.5 -25.5, -2.5 -29, 0 -31.5 C 2.5 -29, 2.5 -25.5, 0 -23 Z" fill="#f59e0b" />
            <path d="M 0 -24 C -1.3 -26, -1.3 -28, 0 -30 C 1.3 -28, 1.3 -26, 0 -24 Z" fill="#fef08a" />
          </g>

          {/* CALM / SERENE FACE (Shown when settled: innocent cute cake) */}
          <g
            style={{
              animation: clicked
                ? 'none'
                : isZombieMid
                ? 'none'
                : isChaseDemo
                ? 'cakeDemoCalmVis 16s linear infinite'
                : 'cakeCalmVis 200s linear infinite',
              opacity: clicked ? 0 : undefined,
            }}
          >
            <path d="M -7 9 Q -4.5 11.5 -2 9" stroke="#be185d" strokeWidth="0.9" fill="none" strokeLinecap="round" />
            <path d="M 2 9 Q 4.5 11.5 7 9" stroke="#be185d" strokeWidth="0.9" fill="none" strokeLinecap="round" />
            <ellipse cx="-6" cy="10.5" rx="1.6" ry="0.8" fill="#fda4af" opacity="0.75" />
            <ellipse cx="6" cy="10.5" rx="1.6" ry="0.8" fill="#fda4af" opacity="0.75" />
            <path d="M -1.2 11.5 Q 0 13 1.2 11.5" stroke="#be185d" strokeWidth="0.75" fill="none" strokeLinecap="round" />
          </g>

          {/* PANIC / ALARMED FACE (Shown when running: looking back in shock!) */}
          <g
            style={{
              animation: clicked
                ? 'none'
                : isZombieMid
                ? 'none'
                : isChaseDemo
                ? 'cakeDemoPanicVis 16s linear infinite'
                : 'cakePanicVis 200s linear infinite',
              opacity: clicked ? 1 : undefined,
            }}
          >
            <ellipse cx="-5" cy="8" rx="3.8" ry="4.8" fill="#ffffff" stroke="#0f172a" strokeWidth="0.8" />
            <ellipse cx="-6.8" cy="8" rx="1.8" ry="2.2" fill="#0f172a" />
            <circle cx="-7.4" cy="7.2" r="0.7" fill="#ffffff" />
            <ellipse cx="4" cy="8" rx="3.8" ry="4.8" fill="#ffffff" stroke="#0f172a" strokeWidth="0.8" />
            <ellipse cx="2.2" cy="8" rx="1.8" ry="2.2" fill="#0f172a" />
            <circle cx="1.6" cy="7.2" r="0.7" fill="#ffffff" />
            <ellipse cx="-0.8" cy="12.5" rx="1.6" ry="2.2" fill="#0f172a" />
            {/* Flying sweat drop */}
            <path d="M 11 2 C 11 0.5, 13.5 0.5, 13.5 2 C 13.5 3.5, 11 4.5, 11 2 Z" fill="#38bdf8" />
          </g>
        </g>
      </g>
    </g>
  )
}


const MUMMY_STYLE_KEYFRAMES = `
  @keyframes mummyGraveyardPath {
    0%, 3.4% { transform: translate3d(1140px, 88px, 0) scaleX(1); }
    3.5%, 6.4% { transform: translate3d(1156px, 88px, 0) scaleX(1); }
    6.5%, 8.4% { transform: translate3d(1140px, 88px, 0) scaleX(1); }
    8.5%, 9.9% { transform: translate3d(1124px, 88px, 0) scaleX(-1); }

    10% { transform: translate3d(1140px, 88px, 0) scaleX(-1); }
    15% { transform: translate3d(996px, 96px, 0) scaleX(-1); }

    15.1%, 18.4% { transform: translate3d(996px, 96px, 0) scaleX(-1); }
    18.5%, 22.4% { transform: translate3d(974px, 96px, 0) scaleX(-1); }
    22.5%, 23.9% { transform: translate3d(996px, 96px, 0) scaleX(-1); }

    24% { transform: translate3d(996px, 96px, 0) scaleX(-1); }
    29% { transform: translate3d(735px, 100px, 0) scaleX(-1); }

    29.1%, 32.4% { transform: translate3d(735px, 100px, 0) scaleX(-1); }
    32.5%, 36.4% { transform: translate3d(712px, 100px, 0) scaleX(-1); }
    36.5%, 37.9% { transform: translate3d(735px, 100px, 0) scaleX(-1); }

    38% { transform: translate3d(735px, 100px, 0) scaleX(-1); }
    44% { transform: translate3d(380px, 90px, 0) scaleX(-1); }

    44.1%, 47.4% { transform: translate3d(380px, 90px, 0) scaleX(-1); }
    47.5%, 50.9% { transform: translate3d(398px, 90px, 0) scaleX(1); }
    51%, 51.9% { transform: translate3d(380px, 90px, 0) scaleX(-1); }

    52% { transform: translate3d(380px, 90px, 0) scaleX(-1); }
    57% { transform: translate3d(197px, 102px, 0) scaleX(-1); }

    57.1%, 59.9% { transform: translate3d(197px, 102px, 0) scaleX(-1); }
    60%, 62.9% { transform: translate3d(174px, 102px, 0) scaleX(-1); }
    63%, 63.9% { transform: translate3d(174px, 98px, 0) scaleX(-1); }
    64%, 64.9% { transform: translate3d(197px, 102px, 0) scaleX(1); }

    65% { transform: translate3d(197px, 102px, 0) scaleX(1); }
    78% { transform: translate3d(1140px, 88px, 0) scaleX(1); }

    78.1%, 81.4% { transform: translate3d(1140px, 88px, 0) scaleX(1); }
    81.5%, 83.9% { transform: translate3d(1156px, 88px, 0) scaleX(1); }

    84% { transform: translate3d(1140px, 88px, 0) scaleX(1); }
    89% { transform: translate3d(1364px, 104px, 0) scaleX(1); }

    89.1%, 91.9% { transform: translate3d(1364px, 104px, 0) scaleX(1); }
    92%, 94.4% { transform: translate3d(1382px, 104px, 0) scaleX(1); }
    94.5%, 94.9% { transform: translate3d(1364px, 104px, 0) scaleX(-1); }

    95% { transform: translate3d(1364px, 104px, 0) scaleX(-1); }
    100% { transform: translate3d(1140px, 88px, 0) scaleX(1); }
  }

  @keyframes mummyShowCrouch {
    0%, 3.4% { opacity: 1; }
    3.5%, 6.4% { opacity: 0; }
    6.5%, 8.4% { opacity: 1; }
    8.5%, 9.9% { opacity: 0; }
    10%, 14.9% { opacity: 0; }
    15%, 18.4% { opacity: 1; }
    18.5%, 22.4% { opacity: 0; }
    22.5%, 23.9% { opacity: 1; }
    24%, 28.9% { opacity: 0; }
    29%, 32.4% { opacity: 1; }
    32.5%, 36.4% { opacity: 0; }
    36.5%, 37.9% { opacity: 1; }
    38%, 43.9% { opacity: 0; }
    44%, 47.4% { opacity: 1; }
    47.5%, 50.9% { opacity: 0; }
    51%, 51.9% { opacity: 1; }
    52%, 56.9% { opacity: 0; }
    57%, 59.9% { opacity: 1; }
    60%, 62.9% { opacity: 0; }
    63%, 64.9% { opacity: 1; }
    65%, 77.9% { opacity: 0; }
    78%, 81.4% { opacity: 1; }
    81.5%, 83.9% { opacity: 0; }
    84%, 88.9% { opacity: 0; }
    89%, 91.9% { opacity: 1; }
    92%, 94.4% { opacity: 0; }
    94.5%, 94.9% { opacity: 1; }
    95%, 100% { opacity: 0; }
  }

  @keyframes mummyShowPeeker {
    0%, 3.4% { opacity: 0; }
    3.5%, 6.4% { opacity: 1; }
    6.5%, 8.4% { opacity: 0; }
    8.5%, 9.9% { opacity: 1; }
    10%, 14.9% { opacity: 0; }
    15%, 18.4% { opacity: 0; }
    18.5%, 22.4% { opacity: 1; }
    22.5%, 23.9% { opacity: 0; }
    24%, 28.9% { opacity: 0; }
    29%, 32.4% { opacity: 0; }
    32.5%, 36.4% { opacity: 1; }
    36.5%, 37.9% { opacity: 0; }
    38%, 43.9% { opacity: 0; }
    44%, 47.4% { opacity: 0; }
    47.5%, 50.9% { opacity: 1; }
    51%, 51.9% { opacity: 0; }
    52%, 56.9% { opacity: 0; }
    57%, 59.9% { opacity: 0; }
    60%, 62.9% { opacity: 1; }
    63%, 64.9% { opacity: 0; }
    65%, 77.9% { opacity: 0; }
    78%, 81.4% { opacity: 0; }
    81.5%, 83.9% { opacity: 1; }
    84%, 88.9% { opacity: 0; }
    89%, 91.9% { opacity: 0; }
    92%, 94.4% { opacity: 1; }
    94.5%, 94.9% { opacity: 0; }
    95%, 100% { opacity: 0; }
  }

  @keyframes mummyShowRunner {
    0%, 9.9% { opacity: 0; }
    10%, 14.9% { opacity: 1; }
    15%, 23.9% { opacity: 0; }
    24%, 28.9% { opacity: 1; }
    29%, 37.9% { opacity: 0; }
    38%, 43.9% { opacity: 1; }
    44%, 51.9% { opacity: 0; }
    52%, 56.9% { opacity: 1; }
    57%, 64.9% { opacity: 0; }
    65%, 77.9% { opacity: 1; }
    78%, 83.9% { opacity: 0; }
    84%, 88.9% { opacity: 1; }
    89%, 94.9% { opacity: 0; }
    95%, 100% { opacity: 1; }
  }

  @keyframes mummyScamperLegL {
    0%, 100% { transform: rotate(-28deg); }
    50% { transform: rotate(26deg); }
  }

  @keyframes mummyScamperLegR {
    0%, 100% { transform: rotate(26deg); }
    50% { transform: rotate(-28deg); }
  }

  @keyframes mummyArmsPump {
    0%, 100% { transform: rotate(-16deg); }
    50% { transform: rotate(18deg); }
  }

  @keyframes mummyBandageStream {
    0%, 100% { transform: rotate(0deg) scaleY(1); }
    50% { transform: rotate(-8deg) scaleY(1.25); }
  }

  @keyframes mummyRunBob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-3px); }
  }

  @keyframes mummyPeekerBlink {
    0%, 88%, 100% { transform: scaleY(1); }
    92% { transform: scaleY(0.1); }
  }

  @keyframes mummyBandageRest {
    0%, 100% { transform: rotate(0deg); }
    50% { transform: rotate(5deg); }
  }
`

function HideAndSeekMummy({ isBirthday = false }: { isBirthday?: boolean }) {
  const mummyParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search || (window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '')).get('mummy')
      : null

  const isMummyCrouch = mummyParam === 'crouch'
  const isMummyPeek = mummyParam === 'peek'
  const isMummyRun = mummyParam === 'run'

  const outerTransform = isMummyCrouch
    ? 'translate3d(1140px, 88px, 0) scaleX(1)'
    : isMummyPeek
      ? 'translate3d(1156px, 88px, 0) scaleX(1)'
      : isMummyRun
        ? 'translate3d(880px, 98px, 0) scaleX(-1)'
        : undefined

  const outerAnimation = isMummyCrouch || isMummyPeek || isMummyRun ? 'none' : 'mummyGraveyardPath 60s ease-in-out infinite'

  return (
    <g
      style={{
        willChange: 'transform',
        animation: outerAnimation,
        transform: outerTransform,
        transformOrigin: '0 0',
      }}
    >
      <g transform="scale(0.85)">
        {/* --- 1. CROUCH POSE (Hiding low behind headstones) --- */}
        <g
          style={{
            animation: isMummyRun || isMummyPeek ? 'none' : isMummyCrouch ? 'none' : 'mummyShowCrouch 60s step-end infinite',
            opacity: isMummyCrouch ? 1 : isMummyPeek || isMummyRun ? 0 : undefined,
            pointerEvents: 'none',
          }}
        >
          {/* Ground contact shadow (wider & darker when crouching low) */}
          <ellipse cx="0" cy="22" rx="11" ry="3.2" fill="rgba(0,0,0,0.45)" />

          {/* Trailing loose bandage bunched up on ground */}
          <g style={{ transformOrigin: '-2px 19px', animation: 'mummyBandageRest 2.4s ease-in-out infinite' }}>
            <path d="M -2 19 Q -6 22 -11 20 Q -15 22 -18 21" stroke="#f5f5f4" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <path d="M -2 19 Q -6 22 -11 20 Q -15 22 -18 21" stroke="#d6d3d1" strokeWidth="0.8" strokeDasharray="1.5 2" fill="none" />
          </g>

          {/* Bent knees / crouched legs */}
          <path d="M -6 16 L -9 19 L -5 21" stroke="#f5f5f4" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <ellipse cx="-4" cy="21.5" rx="3.5" ry="1.8" fill="#e7e5e4" />

          <path d="M 6 16 L 9 19 L 5 21" stroke="#f5f5f4" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <ellipse cx="4" cy="21.5" rx="3.5" ry="1.8" fill="#e7e5e4" />

          {/* Compact squatted torso (tucked down low) */}
          <rect x="-6" y="9" width="12" height="9" rx="2.5" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="0.7" />
          <path d="M -6 11 L 6 13 M -6 15 L 6 16" stroke="#a8a29e" strokeWidth="0.6" />

          {/* Wrapped arms hugging knees in crouch */}
          <path d="M -6 10 L -9 14 L -5 17" stroke="#f5f5f4" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          <ellipse cx="-5" cy="17" rx="1.8" ry="1.4" fill="#e7e5e4" />
          <path d="M 6 10 L 9 14 L 5 17" stroke="#f5f5f4" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          <ellipse cx="5" cy="17" rx="1.8" ry="1.4" fill="#e7e5e4" />

          {/* Head ducked down low between knees */}
          <g transform="translate(0, 1)">
            <rect x="-7.5" y="-8.5" width="15" height="14.5" rx="3.5" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="0.8" />
            <path d="M -7.5 -5 L 7.5 -4 M -7.5 3 L 7.5 4" stroke="#a8a29e" strokeWidth="0.7" />

            {/* Dark eye slit */}
            <rect x="-6" y="-2" width="12" height="4" rx="1.2" fill="#1c1917" />

            {/* Glowing amber eyes peering up cautiously */}
            <g style={{ transformOrigin: '0 0', animation: 'mummyPeekerBlink 3.6s ease-in-out infinite' }}>
              <ellipse cx="-2.8" cy="-0.6" rx="2.2" ry="1.5" fill="#f59e0b" />
              <circle cx="-2.8" cy="-0.6" r="1.1" fill="#fef08a" />
              <circle cx="-2.6" cy="-0.9" r="0.4" fill="#ffffff" />
              <ellipse cx="2.8" cy="-0.6" rx="2.2" ry="1.5" fill="#f59e0b" />
              <circle cx="2.8" cy="-0.6" r="1.1" fill="#fef08a" />
              <circle cx="3.0" cy="-0.9" r="0.4" fill="#ffffff" />
            </g>

            {/* Top bandage tuft */}
            <path d="M 0 -8.5 C -1 -11, 1 -12, 2 -9" stroke="#f5f5f4" strokeWidth="1.5" strokeLinecap="round" fill="none" />

            {/* Swara's Birthday Festive Party Hat */}
            {isBirthday && (
              <g transform="translate(2, -9) rotate(8)">
                <path d="M -3.5 0 L 0 -11 L 3.5 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.6" />
                <path d="M -2 -3 L 0 -11 L 1 -7 Z" fill="#38bdf8" />
                <circle cx="0" cy="-11" r="1.4" fill="#facc15" />
              </g>
            )}
          </g>
        </g>

        {/* --- 2. PEEKER POSE (Active during peeking stops) --- */}
        <g
          style={{
            animation: isMummyRun || isMummyCrouch ? 'none' : isMummyPeek ? 'none' : 'mummyShowPeeker 60s step-end infinite',
            opacity: isMummyPeek ? 1 : isMummyCrouch || isMummyRun ? 0 : undefined,
            pointerEvents: 'none',
          }}
        >
          {/* Ground contact shadow */}
          <ellipse cx="0" cy="22" rx="9" ry="2.5" fill="rgba(0,0,0,0.4)" />

          {/* Trailing loose bandage ribbon */}
          <g style={{ transformOrigin: '-2px 16px', animation: 'mummyBandageRest 2.4s ease-in-out infinite' }}>
            <path d="M -2 16 Q -8 20 -14 21" stroke="#f5f5f4" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <path d="M -2 16 Q -8 20 -14 21" stroke="#d6d3d1" strokeWidth="0.8" strokeDasharray="1.5 2" fill="none" />
          </g>

          {/* Wrapped Feet */}
          <ellipse cx="-3" cy="21" rx="3" ry="1.8" fill="#e7e5e4" />
          <ellipse cx="3" cy="21" rx="3" ry="1.8" fill="#e7e5e4" />

          {/* Wrapped Torso */}
          <rect x="-5.5" y="4" width="11" height="13" rx="2.5" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="0.7" />
          <path d="M -5.5 7 L 5.5 9 M -5.5 12 L 5.5 13" stroke="#a8a29e" strokeWidth="0.6" />
          <path d="M 5.5 7 L -5.5 10" stroke="#78716c" strokeWidth="0.5" opacity="0.5" />

          {/* Head (peeking & slightly tilted) */}
          <g transform="translate(1, -5) rotate(8)">
            <rect x="-7.5" y="-8.5" width="15" height="14.5" rx="3.5" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="0.8" />
            <path d="M -7.5 -5 L 7.5 -4 M -7.5 3 L 7.5 4" stroke="#a8a29e" strokeWidth="0.7" />
            <path d="M -7.5 -6 L 7.5 -2" stroke="#78716c" strokeWidth="0.5" opacity="0.5" />

            {/* Dark eye slit */}
            <rect x="-6" y="-2" width="12" height="4" rx="1.2" fill="#1c1917" />

            {/* Glowing amber eyes with blinking animation */}
            <g style={{ transformOrigin: '0 0', animation: 'mummyPeekerBlink 3.6s ease-in-out infinite' }}>
              <ellipse cx="-2.8" cy="0" rx="2.2" ry="1.5" fill="#f59e0b" />
              <circle cx="-2.8" cy="0" r="1.1" fill="#fef08a" />
              <circle cx="-2.6" cy="-0.3" r="0.4" fill="#ffffff" />
              <ellipse cx="2.8" cy="0" rx="2.2" ry="1.5" fill="#f59e0b" />
              <circle cx="2.8" cy="0" r="1.1" fill="#fef08a" />
              <circle cx="3.0" cy="-0.3" r="0.4" fill="#ffffff" />
            </g>

            {/* Top bandage tuft */}
            <path d="M 0 -8.5 C -1 -11, 1 -12, 2 -9" stroke="#f5f5f4" strokeWidth="1.5" strokeLinecap="round" fill="none" />

            {/* Swara's Birthday Festive Party Hat */}
            {isBirthday && (
              <g transform="translate(3, -9) rotate(15)">
                <path d="M -3.5 0 L 0 -11 L 3.5 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.6" />
                <path d="M -2 -3 L 0 -11 L 1 -7 Z" fill="#38bdf8" />
                <path d="M -1 0 L 0 -11 L 0 -5 Z" fill="#facc15" />
                <circle cx="0" cy="-11" r="1.4" fill="#facc15" />
              </g>
            )}
          </g>

          {/* Little wrapped hand gripping edge of stone */}
          <ellipse cx="-7" cy="6" rx="2.2" ry="1.6" fill="#e7e5e4" stroke="#a8a29e" strokeWidth="0.5" />
        </g>

        {/* --- 3. RUNNER POSE (Active during high-speed dashes between headstones) --- */}
        <g
          style={{
            animation: isMummyRun ? 'none' : isMummyCrouch || isMummyPeek ? 'none' : 'mummyShowRunner 60s step-end infinite',
            opacity: isMummyRun ? 1 : isMummyCrouch || isMummyPeek ? 0 : undefined,
            pointerEvents: 'none',
          }}
        >
          {/* Elongated sprint shadow */}
          <ellipse cx="-2" cy="18" rx="13" ry="2.6" fill="rgba(0,0,0,0.35)" />

          {/* Trailing loose bandage streaming back horizontally in wind */}
          <g style={{ transformOrigin: '-5px 10px', animation: 'mummyBandageStream 0.18s ease-in-out infinite' }}>
            <path
              d="M -5 10 Q -12 8 -18 12 Q -24 6 -30 10"
              stroke="#f5f5f4"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M -5 10 Q -12 8 -18 12 Q -24 6 -30 10"
              stroke="#d6d3d1"
              strokeWidth="0.8"
              strokeDasharray="1.5 2"
              fill="none"
            />
          </g>

          {/* Scampering Body & Limbs */}
          <g style={{ animation: 'mummyRunBob 0.11s ease-in-out infinite' }}>
            <g transform="rotate(18, 0, 8)">
              {/* Back Arm pumping */}
              <g style={{ transformOrigin: '-4px 4px', animation: 'mummyArmsPump 0.22s ease-in-out infinite' }}>
                <path d="M -4 4 L -11 8 L -16 6" stroke="#f5f5f4" strokeWidth="2.6" strokeLinecap="round" fill="none" />
                <circle cx="-16" cy="6" r="1.5" fill="#e7e5e4" />
              </g>

              {/* Back Leg scampering */}
              <g style={{ transformOrigin: '-3px 12px', animation: 'mummyScamperLegR 0.22s ease-in-out infinite' }}>
                <path d="M -3 12 L -9 17 L -14 16" stroke="#f5f5f4" strokeWidth="3.2" strokeLinecap="round" fill="none" />
                <ellipse cx="-15" cy="16.5" rx="2.5" ry="1.5" fill="#e7e5e4" />
              </g>

              {/* Front Leg scampering */}
              <g style={{ transformOrigin: '3px 12px', animation: 'mummyScamperLegL 0.22s ease-in-out infinite' }}>
                <path d="M 3 12 L 8 16 L 9 20" stroke="#f5f5f4" strokeWidth="3.2" strokeLinecap="round" fill="none" />
                <ellipse cx="9" cy="20.5" rx="2.8" ry="1.6" fill="#e7e5e4" />
              </g>

              {/* Torso */}
              <rect x="-5" y="2" width="10" height="12" rx="2.5" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="0.7" />
              <path d="M -5 5 L 5 7 M -5 9 L 5 11" stroke="#a8a29e" strokeWidth="0.6" />

              {/* Front Arm pumping */}
              <g style={{ transformOrigin: '4px 4px', animation: 'mummyArmsPump 0.22s ease-in-out infinite', animationDelay: '0.11s' }}>
                <path d="M 4 4 L 11 2 L 15 5" stroke="#f5f5f4" strokeWidth="2.6" strokeLinecap="round" fill="none" />
                <circle cx="15" cy="5" r="1.5" fill="#e7e5e4" />
              </g>

              {/* Head leaning forward into sprint */}
              <g transform="translate(2, -6)">
                <rect x="-7" y="-8" width="14" height="14" rx="3.5" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="0.8" />
                <path d="M -7 -4 L 7 -3 M -7 3 L 7 4" stroke="#a8a29e" strokeWidth="0.7" />
                <rect x="-5.5" y="-2" width="11" height="3.8" rx="1.2" fill="#1c1917" />
                <ellipse cx="-2.5" cy="-0.1" rx="2" ry="1.4" fill="#f59e0b" />
                <circle cx="-2.5" cy="-0.1" r="0.9" fill="#fef08a" />
                <ellipse cx="2.5" cy="-0.1" rx="2" ry="1.4" fill="#f59e0b" />
                <circle cx="2.5" cy="-0.1" r="0.9" fill="#fef08a" />
                <path d="M 0 -8 C -1 -10, 1 -11, 2 -8.5" stroke="#f5f5f4" strokeWidth="1.4" strokeLinecap="round" fill="none" />

                {/* Swara's Birthday Festive Party Hat */}
                {isBirthday && (
                  <g transform="translate(1, -9) rotate(26)">
                    <path d="M -3.5 0 L 0 -11 L 3.5 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.6" />
                    <path d="M -2 -3 L 0 -11 L 1 -7 Z" fill="#38bdf8" />
                    <path d="M -1 0 L 0 -11 L 0 -5 Z" fill="#facc15" />
                    <circle cx="0" cy="-11" r="1.4" fill="#facc15" />
                  </g>
                )}
              </g>
            </g>

            {/* Little dust poofs behind running feet */}
            <circle cx="-12" cy="18" r="1.8" fill="#475569" opacity="0.35" />
            <circle cx="-16" cy="16" r="1.2" fill="#475569" opacity="0.25" />
          </g>
        </g>
      </g>
    </g>
  )
}

function DaytimePumpkinPatch({ isBirthday = false }: { isBirthday?: boolean }) {
  const petals = [0, 26, 52, 78, 104, 130, 156, 182, 208, 234, 260, 286, 312, 338]

  return (
    <div
      className="absolute bottom-0 left-0 right-0 h-44 pointer-events-none z-[25] select-none overflow-hidden"
      style={{ willChange: 'transform', transform: 'translateZ(0)' }}
    >
      <svg
        viewBox="0 0 1920 176"
        preserveAspectRatio="none"
        className="w-full h-full"
        aria-hidden="true"
      >
        <style>{`
          @keyframes sunflowerSwayLeft {
            0%, 100% { transform: rotate(0deg); }
            50% { transform: rotate(-5.5deg); }
          }
          @keyframes sunflowerSwayRight {
            0%, 100% { transform: rotate(0deg); }
            50% { transform: rotate(6.5deg); }
          }
          @keyframes daytimeSkeletonWave {
            0%, 100% { transform: rotate(0deg); }
            35% { transform: rotate(-24deg); }
            65% { transform: rotate(18deg); }
          }
          @keyframes daytimeHeartBeat {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.3); }
          }
          @keyframes balloonBob {
            0%, 100% { transform: translateY(0) rotate(0deg); }
            50% { transform: translateY(-4px) rotate(2deg); }
          }
          ${ZOMBIE_STYLE_KEYFRAMES}
          ${MUMMY_STYLE_KEYFRAMES}
        `}</style>

        {/* --- Background Rolling Green Knolls --- */}
        <path
          d="M 0 176 L 0 118 Q 300 96, 600 112 Q 900 126, 1200 102 Q 1500 88, 1920 110 L 1920 176 Z"
          fill="#15803d"
          opacity="0.88"
        />

        {/* --- Meadow Walking Zombie (Shuffling across background ridge behind foreground hill) --- */}
        <ShamblingZombie isNight={false} isBirthday={isBirthday} />
        <ChasedCake isNight={false} isBirthday={isBirthday} />

        {/* --- Foreground Lush Grass Horizon --- */}
        <path
          d="M 0 176 L 0 110 Q 240 92, 480 106 Q 720 118, 960 98 Q 1200 84, 1440 102 Q 1680 112, 1920 96 L 1920 176 Z"
          fill="#166534"
        />

        {/* Grass Blade Tufts along Ridge */}
        {[80, 260, 430, 680, 910, 1120, 1340, 1560, 1790].map((gx, gi) => (
          <g key={gx} transform={`translate(${gx}, ${104 + (gi % 3) * 2})`} stroke="#22c55e" strokeWidth="2" strokeLinecap="round" fill="none">
            <path d="M 0 0 L -4 -9" />
            <path d="M 2 0 L 2 -12" />
            <path d="M 4 0 L 8 -8" />
          </g>
        ))}

        {/* --- Tall Nodding Sunflowers --- */}
        {/* Sunflower 1 (Left, x = 110) */}
        <g transform="translate(110, 85)">
          <path d="M 0 55 Q -6 25 2 0" stroke="#15803d" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M -3 34 C -16 32, -22 24, -12 26 C -4 28, -2 32, -3 34 Z" fill="#16a34a" />
          <path d="M 1 24 C 14 22, 20 14, 10 16 C 3 18, 1 22, 1 24 Z" fill="#16a34a" />
          <g style={{ transformOrigin: '2px 0px', animation: 'sunflowerSwayLeft 5.2s ease-in-out infinite' }}>
            {petals.map((deg, i) => (
              <ellipse key={deg} cx="2" cy="-14" rx="4" ry="9.5" fill={i % 2 === 0 ? '#facc15' : '#eab308'} stroke="#ca8a04" strokeWidth="0.5" transform={`rotate(${deg}, 2, 0)`} />
            ))}
            <circle cx="2" cy="0" r="10.5" fill="#78350f" />
            <circle cx="2" cy="0" r="9.5" fill="#451a03" />
            <circle cx="2" cy="0" r="8" stroke="#b45309" strokeWidth="1.8" strokeDasharray="2,2.5" fill="none" />
          </g>
        </g>

        {/* Sunflower 2 (x = 360) */}
        <g transform="translate(360, 88) scale(0.92)">
          <path d="M 0 55 Q 6 25 -2 0" stroke="#15803d" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M 3 34 C 16 32, 22 24, 12 26 C 4 28, 2 32, 3 34 Z" fill="#16a34a" />
          <path d="M -1 24 C -14 22, -20 14, -10 16 C -3 18, -1 22, -1 24 Z" fill="#16a34a" />
          <g style={{ transformOrigin: '-2px 0px', animation: 'sunflowerSwayRight 4.6s ease-in-out infinite' }}>
            {petals.map((deg, i) => (
              <ellipse key={deg} cx="-2" cy="-14" rx="4" ry="9.5" fill={i % 2 === 0 ? '#facc15' : '#eab308'} stroke="#ca8a04" strokeWidth="0.5" transform={`rotate(${deg}, -2, 0)`} />
            ))}
            <circle cx="-2" cy="0" r="10.5" fill="#78350f" />
            <circle cx="-2" cy="0" r="9.5" fill="#451a03" />
            <circle cx="-2" cy="0" r="8" stroke="#b45309" strokeWidth="1.8" strokeDasharray="2,2.5" fill="none" />
          </g>
        </g>

        {/* Sunflower 3 (Center-Right, x = 1040) */}
        <g transform="translate(1040, 82) scale(1.05)">
          <path d="M 0 55 Q -5 26 2 0" stroke="#15803d" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M -3 34 C -16 32, -22 24, -12 26 C -4 28, -2 32, -3 34 Z" fill="#16a34a" />
          <path d="M 1 24 C 14 22, 20 14, 10 16 C 3 18, 1 22, 1 24 Z" fill="#16a34a" />
          <g style={{ transformOrigin: '2px 0px', animation: 'sunflowerSwayLeft 5.6s ease-in-out infinite' }}>
            {petals.map((deg, i) => (
              <ellipse key={deg} cx="2" cy="-14" rx="4" ry="9.5" fill={i % 2 === 0 ? '#facc15' : '#eab308'} stroke="#ca8a04" strokeWidth="0.5" transform={`rotate(${deg}, 2, 0)`} />
            ))}
            <circle cx="2" cy="0" r="10.5" fill="#78350f" />
            <circle cx="2" cy="0" r="9.5" fill="#451a03" />
            <circle cx="2" cy="0" r="8" stroke="#b45309" strokeWidth="1.8" strokeDasharray="2,2.5" fill="none" />
          </g>
        </g>

        {/* Sunflower 4 (x = 1600) */}
        <g transform="translate(1600, 86) scale(0.95)">
          <path d="M 0 55 Q 6 25 -2 0" stroke="#15803d" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M 3 34 C 16 32, 22 24, 12 26 C 4 28, 2 32, 3 34 Z" fill="#16a34a" />
          <path d="M -1 24 C -14 22, -20 14, -10 16 C -3 18, -1 22, -1 24 Z" fill="#16a34a" />
          <g style={{ transformOrigin: '-2px 0px', animation: 'sunflowerSwayRight 4.9s ease-in-out infinite' }}>
            {petals.map((deg, i) => (
              <ellipse key={deg} cx="-2" cy="-14" rx="4" ry="9.5" fill={i % 2 === 0 ? '#facc15' : '#eab308'} stroke="#ca8a04" strokeWidth="0.5" transform={`rotate(${deg}, -2, 0)`} />
            ))}
            <circle cx="-2" cy="0" r="10.5" fill="#78350f" />
            <circle cx="-2" cy="0" r="9.5" fill="#451a03" />
            <circle cx="-2" cy="0" r="8" stroke="#b45309" strokeWidth="1.8" strokeDasharray="2,2.5" fill="none" />
          </g>
        </g>

        {/* Sunflower 5 (Far Right, x = 1840) */}
        <g transform="translate(1840, 84) scale(1.0)">
          <path d="M 0 55 Q -6 25 2 0" stroke="#15803d" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M -3 34 C -16 32, -22 24, -12 26 C -4 28, -2 32, -3 34 Z" fill="#16a34a" />
          <path d="M 1 24 C 14 22, 20 14, 10 16 C 3 18, 1 22, 1 24 Z" fill="#16a34a" />
          <g style={{ transformOrigin: '2px 0px', animation: 'sunflowerSwayLeft 5.0s ease-in-out infinite' }}>
            {petals.map((deg, i) => (
              <ellipse key={deg} cx="2" cy="-14" rx="4" ry="9.5" fill={i % 2 === 0 ? '#facc15' : '#eab308'} stroke="#ca8a04" strokeWidth="0.5" transform={`rotate(${deg}, 2, 0)`} />
            ))}
            <circle cx="2" cy="0" r="10.5" fill="#78350f" />
            <circle cx="2" cy="0" r="9.5" fill="#451a03" />
            <circle cx="2" cy="0" r="8" stroke="#b45309" strokeWidth="1.8" strokeDasharray="2,2.5" fill="none" />
          </g>
        </g>

        {/* --- Pumpkins & Jack-o'-Lanterns in the Patch --- */}
        {/* Pumpkin Duo (x = 210) */}
        <g transform="translate(210, 134)">
          <path d="M 0 -10 Q 2 -16 6 -18" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <path d="M 0 -10 Q -6 -15 -4 -19 Q -2 -23 -7 -25" stroke="#16a34a" strokeWidth="1.3" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="15" ry="11" fill="#ea580c" stroke="#c2410c" strokeWidth="0.9" />
          <ellipse cx="-7" cy="0" rx="8" ry="10.5" fill="#ea580c" />
          <ellipse cx="7" cy="0" rx="8" ry="10.5" fill="#ea580c" />
          <ellipse cx="0" cy="-5" rx="8" ry="3" fill="#fb923c" opacity="0.6" />
        </g>
        <g transform="translate(232, 138) scale(0.72)">
          <path d="M 0 -10 Q 2 -15 5 -17" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="14" ry="10" fill="#f97316" stroke="#c2410c" strokeWidth="0.9" />
          <ellipse cx="-6" cy="0" rx="7.5" ry="9.5" fill="#f97316" />
          <ellipse cx="6" cy="0" rx="7.5" ry="9.5" fill="#f97316" />
        </g>

        {/* Smiling Jack-o'-Lantern (x = 480) */}
        <g transform="translate(480, 132)">
          <path d="M 0 -11 Q 2 -18 6 -20" stroke="#15803d" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="16" ry="12" fill="#ea580c" stroke="#c2410c" strokeWidth="1" />
          <ellipse cx="-8" cy="0" rx="9" ry="11.5" fill="#ea580c" />
          <ellipse cx="8" cy="0" rx="9" ry="11.5" fill="#ea580c" />
          {/* Happy carved face */}
          <path d="M -7 -2 Q -4 -7 -1 -2" stroke="#431407" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M 1 -2 Q 4 -7 7 -2" stroke="#431407" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M -8 3 Q 0 11 8 3 Z" fill="#431407" />
          <rect x="-3" y="3" width="2.5" height="2.5" fill="#ea580c" />
          <rect x="1" y="3" width="2.5" height="2.5" fill="#ea580c" />
        </g>

        {/* --- SKELETON 1: Lounging Casually Against Giant Pumpkin (x = 830) --- */}
        {/* Giant Pumpkin behind Skeleton */}
        <g transform="translate(868, 126)">
          <path d="M 0 -22 Q 4 -32 10 -36" stroke="#15803d" strokeWidth="4.2" strokeLinecap="round" fill="none" />
          <path d="M 0 -22 Q -8 -30 -6 -38 Q -2 -42 -10 -46" stroke="#16a34a" strokeWidth="2.0" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="30" ry="22" fill="#ea580c" stroke="#c2410c" strokeWidth="1.4" />
          <ellipse cx="-15" cy="0" rx="17" ry="21" fill="#ea580c" />
          <ellipse cx="15" cy="0" rx="17" ry="21" fill="#ea580c" />
          <ellipse cx="-23" cy="1" rx="9" ry="18" fill="#c2410c" />
          <ellipse cx="23" cy="1" rx="9" ry="18" fill="#c2410c" />
          <ellipse cx="0" cy="-11" rx="16" ry="5" fill="#fb923c" opacity="0.6" />
        </g>

        {/* Lounging Skeleton */}
        <g transform="translate(828, 108)">
          {/* Leaning Spine & Ribs */}
          <line x1="0" y1="4" x2="4" y2="24" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
          <path d="M -7 8 Q 0 11 8 8" stroke="#f8fafc" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M -8 13 Q 1 16 9 13" stroke="#f8fafc" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M -7 18 Q 2 21 8 18" stroke="#f8fafc" strokeWidth="1.8" fill="none" strokeLinecap="round" />

          {/* Tiny Beating Heart */}
          <g style={{ animation: 'daytimeHeartBeat 0.7s ease-in-out infinite', transformOrigin: '2px 11px' }}>
            <path d="M 2 9 C 0 7, -2 8, -1 10 C 0 12, 2 14, 2 14 C 2 14, 4 12, 5 10 C 6 8, 4 7, 2 9 Z" fill="#ec4899" />
          </g>

          {/* Relaxed crossed legs */}
          <line x1="4" y1="24" x2="24" y2="30" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
          <path d="M 4 24 L 14 18 L 18 28" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" fill="none" />

          {/* Right Arm draped casually onto the giant pumpkin */}
          <path d="M 6 7 L 18 8 L 30 16" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          {/* Left Arm resting on knee */}
          <path d="M -6 7 L -14 13 L -8 22" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" fill="none" />

          {/* Skull with sunglasses and hat */}
          <g transform="translate(-1, -7) rotate(6)">
            <ellipse cx="0" cy="0" rx="8" ry="9" fill="#f8fafc" />
            <rect x="-4.5" y="6" width="9" height="5" fill="#f8fafc" rx="1" />
            {/* Teeth markings */}
            <path d="M -3 8.5 L 3 8.5 M -2 7 L -2 10 M 0 7 L 0 10 M 2 7 L 2 10" stroke="#09090b" strokeWidth="0.8" />

            {/* Cool Black Sunglasses with Specular Glare */}
            <g transform="translate(0, 0)">
              <path d="M -8 -2 L 8 -2 L 7 3 L 1 3 L 0 0 L -1 0 L -2 3 L -7 3 Z" fill="#0f172a" />
              <line x1="-6" y1="-1" x2="-3.5" y2="1.5" stroke="#ffffff" strokeWidth="0.9" strokeLinecap="round" />
              <line x1="3.5" y1="-1" x2="6" y2="1.5" stroke="#ffffff" strokeWidth="0.9" strokeLinecap="round" />
            </g>

            {/* Hat: Festive Birthday Cone Party Hat vs Jaunty Straw Sun Hat */}
            {isBirthday ? (
              <g transform="translate(0, -9) rotate(-8)">
                <path d="M -6.5 0 L 0 -17 L 6.5 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.8" />
                <path d="M -4.5 -5 L 0 -17 L 1.5 -10 Z" fill="#38bdf8" />
                <path d="M -2.5 0 L 0 -17 L 0 -8 Z" fill="#facc15" />
                <path d="M 2.5 0 L 0 -17 L 4.5 -7 Z" fill="#a855f7" />
                <ellipse cx="0" cy="0" rx="7" ry="1.8" fill="#fef08a" stroke="#facc15" strokeWidth="0.5" />
                <circle cx="0" cy="-17" r="2.5" fill="#facc15" stroke="#eab308" strokeWidth="0.6" />
              </g>
            ) : (
              <g transform="translate(0, -8) rotate(-6)">
                <ellipse cx="0" cy="0" rx="13" ry="3.2" fill="#fef08a" stroke="#eab308" strokeWidth="0.8" />
                <path d="M -7 0 Q 0 -9 7 0 Z" fill="#fde047" stroke="#eab308" strokeWidth="0.8" />
                <path d="M -7 0 Q 0 -1.5 7 0" stroke="#ea580c" strokeWidth="1.8" fill="none" />
              </g>
            )}
          </g>
        </g>

        {/* Smiling Jack-o'-Lantern (x = 1180) */}
        <g transform="translate(1180, 130)">
          <path d="M 0 -11 Q 2 -18 6 -20" stroke="#15803d" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="16" ry="12" fill="#ea580c" stroke="#c2410c" strokeWidth="1" />
          <ellipse cx="-8" cy="0" rx="9" ry="11.5" fill="#ea580c" />
          <ellipse cx="8" cy="0" rx="9" ry="11.5" fill="#ea580c" />
          {/* Happy carved face */}
          <path d="M -7 -2 Q -4 -7 -1 -2" stroke="#431407" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M 1 -2 Q 4 -7 7 -2" stroke="#431407" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M -8 3 Q 0 11 8 3 Z" fill="#431407" />
          <rect x="-3" y="3" width="2.5" height="2.5" fill="#ea580c" />
          <rect x="1" y="3" width="2.5" height="2.5" fill="#ea580c" />
        </g>

        {/* --- SKELETON 2: Sitting Next to Pumpkin & Waving Hello (x = 1420) --- */}
        {/* Pumpkin companion */}
        <g transform="translate(1446, 132) scale(0.95)">
          <path d="M 0 -10 Q 2 -16 5 -18" stroke="#15803d" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="15" ry="11" fill="#ea580c" stroke="#c2410c" strokeWidth="0.9" />
          <ellipse cx="-7" cy="0" rx="8" ry="10.5" fill="#ea580c" />
          <ellipse cx="7" cy="0" rx="8" ry="10.5" fill="#ea580c" />
        </g>

        {/* Waving Skeleton */}
        <g transform="translate(1415, 114)">
          {/* Spine & Ribs */}
          <line x1="0" y1="0" x2="0" y2="20" stroke="#f8fafc" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M -7 5 Q 0 7 7 5" stroke="#f8fafc" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M -8 10 Q 0 12 8 10" stroke="#f8fafc" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M -7 15 Q 0 17 7 15" stroke="#f8fafc" strokeWidth="1.8" fill="none" strokeLinecap="round" />

          {/* Tiny Beating Heart */}
          <g style={{ animation: 'daytimeHeartBeat 0.7s ease-in-out infinite', transformOrigin: '0px 8px' }}>
            <path d="M 0 6 C -2 4, -4 5, -3 7 C -2 9, 0 11, 0 11 C 0 11, 2 9, 3 7 C 4 5, 2 4, 0 6 Z" fill="#ec4899" />
          </g>

          {/* Sitting Legs */}
          <path d="M 0 20 L -8 24 L -16 26 M 0 20 L 8 23 L 14 28" stroke="#f8fafc" strokeWidth="2.6" strokeLinecap="round" fill="none" />

          {/* Left Arm resting on pumpkin */}
          <path d="M 7 4 L 16 9 L 24 16" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" fill="none" />

          {/* Skull with sunglasses and hat */}
          <g transform="translate(0, -9)">
            <ellipse cx="0" cy="0" rx="7.5" ry="8.5" fill="#f8fafc" />
            <rect x="-4" y="6" width="8" height="4.5" fill="#f8fafc" rx="1" />
            <path d="M -2.5 8 L 2.5 8 M -1.5 6.5 L -1.5 9.5 M 0 6.5 L 0 9.5 M 1.5 6.5 L 1.5 9.5" stroke="#09090b" strokeWidth="0.7" />

            {/* Cool Sunglasses */}
            <g transform="translate(0, 0)">
              <path d="M -7 -2 L 7 -2 L 6 3 L 1 3 L 0 0 L -1 0 L -2 3 L -6 3 Z" fill="#0f172a" />
              <line x1="-5" y1="-1" x2="-3" y2="1.5" stroke="#ffffff" strokeWidth="0.8" strokeLinecap="round" />
              <line x1="3" y1="-1" x2="5" y2="1.5" stroke="#ffffff" strokeWidth="0.8" strokeLinecap="round" />
            </g>

            {/* Hat */}
            {isBirthday ? (
              <g transform="translate(0, -8) rotate(10)">
                <path d="M -6 0 L 0 -16 L 6 0 Z" fill="#8b5cf6" stroke="#7c3aed" strokeWidth="0.8" />
                <path d="M -4 -4 L 0 -16 L 1.5 -9 Z" fill="#facc15" />
                <path d="M -2 0 L 0 -16 L 0 -7 Z" fill="#ec4899" />
                <ellipse cx="0" cy="0" rx="6.5" ry="1.6" fill="#fef08a" stroke="#facc15" strokeWidth="0.5" />
                <circle cx="0" cy="-16" r="2.3" fill="#facc15" stroke="#eab308" strokeWidth="0.6" />
              </g>
            ) : (
              <g transform="translate(0, -8) rotate(6)">
                <ellipse cx="0" cy="0" rx="12" ry="3" fill="#fef08a" stroke="#eab308" strokeWidth="0.8" />
                <path d="M -6 0 Q 0 -8 6 0 Z" fill="#fde047" stroke="#eab308" strokeWidth="0.8" />
                <path d="M -6 0 Q 0 -1.5 6 0" stroke="#38bdf8" strokeWidth="1.6" fill="none" />
              </g>
            )}
          </g>

          {/* Right Arm Waving Hello */}
          <g style={{ transformOrigin: '-7px 4px', animation: 'daytimeSkeletonWave 3.5s ease-in-out infinite' }}>
            <path d="M -7 4 L -16 -6 L -20 -18" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            <path d="M -20 -18 L -18 -24 M -20 -18 L -21 -25 M -20 -18 L -24 -23" stroke="#f8fafc" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        </g>

        {/* Pumpkin Trio (Right, x = 1710) */}
        <g transform="translate(1710, 134)">
          <path d="M 0 -11 Q 2 -18 6 -20" stroke="#15803d" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="15" ry="11" fill="#ea580c" stroke="#c2410c" strokeWidth="0.9" />
          <ellipse cx="-7" cy="0" rx="8" ry="10.5" fill="#ea580c" />
          <ellipse cx="7" cy="0" rx="8" ry="10.5" fill="#ea580c" />
        </g>
        <g transform="translate(1732, 138) scale(0.75)">
          <path d="M 0 -10 Q 2 -15 5 -17" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="14" ry="10" fill="#f97316" stroke="#c2410c" strokeWidth="0.9" />
          <ellipse cx="-6" cy="0" rx="7.5" ry="9.5" fill="#f97316" />
          <ellipse cx="6" cy="0" rx="7.5" ry="9.5" fill="#f97316" />
        </g>

        {/* --- Swara's Birthday Celebration Sign & Balloons (Oct 31) --- */}
        {isBirthday && (
          <g transform="translate(630, 110)">
            {/* Wooden Posts */}
            <rect x="-24" y="0" width="4" height="42" fill="#78350f" rx="1" />
            <rect x="20" y="0" width="4" height="42" fill="#78350f" rx="1" />
            {/* Plaque */}
            <rect x="-50" y="-18" width="100" height="26" rx="4" fill="#fef08a" stroke="#d97706" strokeWidth="1.5" />
            <text x="0" y="-4" textAnchor="middle" fill="#b45309" fontSize="8.5" fontWeight="800" fontFamily="sans-serif" letterSpacing="0.8">
              HAPPY BIRTHDAY
            </text>
            <text x="0" y="5.5" textAnchor="middle" fill="#ea580c" fontSize="8" fontWeight="800" fontFamily="sans-serif" letterSpacing="1.2">
              SWARA!
            </text>

            {/* Colorful Helium Party Balloons tied to Sign */}
            <g style={{ transformOrigin: '0 0', animation: 'balloonBob 4s ease-in-out infinite' }}>
              {/* Strings */}
              <path d="M -46 -26 Q -40 -10 -24 0" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="0.9" fill="none" />
              <path d="M -34 -34 Q -30 -14 -22 0" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="0.9" fill="none" />
              <path d="M -40 -46 Q -36 -22 -23 0" stroke="rgba(255, 255, 255, 0.85)" strokeWidth="0.9" fill="none" />

              {/* Pink Balloon */}
              <ellipse cx="-46" cy="-26" rx="6.5" ry="8.5" fill="#ec4899" />
              <ellipse cx="-48" cy="-28" rx="1.5" ry="3.5" fill="rgba(255,255,255,0.4)" />
              {/* Cyan Balloon */}
              <ellipse cx="-34" cy="-34" rx="7" ry="9" fill="#38bdf8" />
              <ellipse cx="-36" cy="-36" rx="1.6" ry="3.8" fill="rgba(255,255,255,0.4)" />
              {/* Gold Balloon */}
              <ellipse cx="-40" cy="-46" rx="6.5" ry="8.5" fill="#facc15" />
              <ellipse cx="-42" cy="-48" rx="1.5" ry="3.5" fill="rgba(255,255,255,0.4)" />
            </g>

            {/* Scattered Confetti Specks in the Grass */}
            {[
              { cx: -80, cy: 30, color: '#ec4899' },
              { cx: -60, cy: 36, color: '#38bdf8' },
              { cx: 30, cy: 34, color: '#facc15' },
              { cx: 55, cy: 28, color: '#a855f7' },
              { cx: 75, cy: 36, color: '#4ade80' },
            ].map((cf, cfi) => (
              <circle key={cfi} cx={cf.cx} cy={cf.cy} r="2" fill={cf.color} />
            ))}
          </g>
        )}
      </svg>
    </div>
  )
}

function SpookyGraveyard({ isBirthday = false }: { isBirthday?: boolean }) {
  return (
    <div
      className="absolute bottom-0 left-0 right-0 h-44 pointer-events-none z-[25] select-none overflow-hidden"
      style={{ willChange: 'transform', transform: 'translateZ(0)' }}
    >
      <svg
        viewBox="0 0 1920 176"
        preserveAspectRatio="none"
        className="w-full h-full"
        aria-hidden="true"
      >
        <style>{`
          @keyframes skeletonArmWave {
            0%, 100% { transform: rotate(0deg); }
            35% { transform: rotate(-24deg); }
            65% { transform: rotate(18deg); }
          }
          @keyframes skeletonLegSwingLeft {
            0%, 100% { transform: rotate(-15deg); }
            50% { transform: rotate(12deg); }
          }
          @keyframes skeletonLegSwingRight {
            0%, 100% { transform: rotate(12deg); }
            50% { transform: rotate(-15deg); }
          }
          @keyframes jackFlicker {
            0%, 100% { opacity: 0.95; }
            30% { opacity: 0.65; }
            65% { opacity: 1; }
            85% { opacity: 0.75; }
          }
          @keyframes ravenHeadTilt {
            0%, 80%, 100% { transform: rotate(0deg); }
            85% { transform: rotate(-18deg); }
            92% { transform: rotate(15deg); }
          }
          @keyframes groundFogDrift {
            0%, 100% { transform: translateX(0); opacity: 0.35; }
            50% { transform: translateX(25px); opacity: 0.55; }
          }
          @keyframes ghostWisp {
            0%, 100% { transform: translate(0, 0); opacity: 0.85; }
            35% { transform: translate(35px, -14px); opacity: 0.96; }
            70% { transform: translate(-25px, -8px); opacity: 0.80; }
          }
          ${ZOMBIE_STYLE_KEYFRAMES}
          ${MUMMY_STYLE_KEYFRAMES}
        `}</style>

        {/* --- Background Rolling Hill Silhouette --- */}
        <path
          d="M 0 176 L 0 120 Q 300 102, 600 115 Q 900 128, 1200 106 Q 1500 92, 1920 110 L 1920 176 Z"
          fill="#060813"
          opacity="0.9"
        />

        {/* --- Victorian Iron Fence with Spiked Spears --- */}
        <g stroke="#1e293b" strokeWidth="2" strokeLinecap="round">
          {[270, 290, 310, 330, 350, 750, 770, 790, 810, 830, 850, 1370, 1390, 1410, 1430, 1530, 1550, 1570].map((fx) => (
            <g key={fx}>
              <line x1={fx} y1="140" x2={fx} y2="108" />
              <path d={`M ${fx - 2} 108 L ${fx} 100 L ${fx + 2} 108 Z`} fill="#1e293b" />
            </g>
          ))}
          <path d="M 265 118 L 355 118 M 265 132 L 355 132" />
          <path d="M 745 118 L 855 118 M 745 132 L 855 132" />
          <path d="M 1365 118 L 1435 118 M 1365 132 L 1435 132" />
          <path d="M 1525 118 L 1575 118 M 1525 132 L 1575 132" />
        </g>

        {/* --- Shambling Pajama Zombie (Sleepwalking across graveyard ridge) --- */}
        <ShamblingZombie isNight={true} isBirthday={isBirthday} />
        <ChasedCake isNight={true} isBirthday={isBirthday} />

        {/* --- Foreground Hill Silhouette --- */}
        <path
          d="M 0 176 L 0 106 Q 240 92, 480 104 Q 720 116, 960 98 Q 1200 84, 1440 102 Q 1680 114, 1920 96 L 1920 176 Z"
          fill="#0a0a0f"
        />

        {/* --- Spooky Gnarly Dead Tree (Left, x = 80) --- */}
        <g fill="#09090b" stroke="#09090b" strokeLinejoin="round" strokeLinecap="round">
          <path d="M 65 176 Q 78 135 84 100 Q 88 70 82 48 Q 92 68 96 100 Q 104 140 112 176 Z" />
          <path d="M 85 85 Q 60 70 42 62 Q 32 58 24 64 M 42 62 Q 40 48 32 38" strokeWidth="3" fill="none" />
          <path d="M 86 65 Q 108 52 135 56 Q 148 58 158 50 M 135 56 Q 145 42 160 38" strokeWidth="2.5" fill="none" />
          <path d="M 82 48 Q 78 30 68 18 Q 62 10 52 8 M 68 18 Q 78 12 85 4" strokeWidth="2" fill="none" />
        </g>

        {/* --- Spooky Gnarly Dead Tree (Right, x = 1840) --- */}
        <g fill="#09090b" stroke="#09090b" strokeLinejoin="round" strokeLinecap="round">
          <path d="M 1822 176 Q 1836 135 1842 100 Q 1845 72 1840 52 Q 1850 72 1854 100 Q 1862 140 1870 176 Z" />
          <path d="M 1842 85 Q 1820 68 1800 62 Q 1785 58 1774 65 M 1800 62 Q 1795 48 1785 40" strokeWidth="3" fill="none" />
          <path d="M 1844 65 Q 1865 52 1888 56 Q 1902 58 1912 50" strokeWidth="2.5" fill="none" />
          <path d="M 1840 52 Q 1834 30 1822 20 Q 1814 12 1804 10 M 1822 20 Q 1832 12 1840 6" strokeWidth="2" fill="none" />
        </g>

        {/* --- Hide-and-Seek Mummy (Dashing and hiding behind headstones) --- */}
        <HideAndSeekMummy isBirthday={isBirthday} />

        {/* --- Tombstones & Headstones --- */}
        {/* Tombstone 1: Classic "R.I.P." Headstone (x = 180, tilted) */}
        <g transform="translate(180, 96) rotate(-5)">
          <path d="M 0 45 L 0 16 C 0 2, 34 2, 34 16 L 34 45 Z" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <path d="M 28 6 L 22 14 L 26 20" stroke="#0f172a" strokeWidth="0.8" fill="none" />
          <text x="17" y="24" textAnchor="middle" fill="#64748b" fontSize="7.5" fontWeight="bold" fontFamily="serif" letterSpacing="1">
            R.I.P.
          </text>
        </g>

        {/* Tombstone 2: Celtic Cross (x = 380) with Perched Raven */}
        <g transform="translate(380, 84)">
          <rect x="-14" y="44" width="28" height="12" fill="#1e293b" />
          <rect x="-11" y="38" width="22" height="7" fill="#334155" />
          <rect x="-4" y="0" width="8" height="40" fill="#334155" />
          <rect x="-14" y="10" width="28" height="7" fill="#334155" />
          <circle cx="0" cy="13.5" r="9" stroke="#475569" strokeWidth="2" fill="none" />
          <g transform="translate(0, -1)" style={{ transformOrigin: '0 0', animation: 'ravenHeadTilt 4s ease-in-out infinite' }}>
            <ellipse cx="2" cy="-4" rx="4.5" ry="3.5" fill="#020617" />
            <ellipse cx="6" cy="-7" rx="2.5" ry="2.5" fill="#020617" />
            <path d="M 8 -7 L 13 -6.5 L 8 -5.5 Z" fill="#020617" />
            <circle cx="6.5" cy="-7.5" r="0.6" fill="#facc15" />
            <path d="M -2 -3 L -8 -1 L -3 -5 Z" fill="#020617" />
          </g>
        </g>

        {/* Tombstone 3: Gothic Arched Headstone (x = 720) */}
        <g transform="translate(720, 94)">
          <path d="M 0 45 L 0 18 C 0 5, 30 5, 30 18 L 30 45 Z" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <path d="M 15 12 L 15 28 M 9 18 L 21 18" stroke="#475569" strokeWidth="1.2" />
        </g>

        {/* Tombstone 4: Weathered Arched Stone with Crack (x = 980) */}
        <g transform="translate(980, 90)">
          <path d="M 0 45 L 0 16 C 0 4, 32 4, 32 16 L 32 45 Z" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <path d="M 8 10 L 14 20 L 11 28" stroke="#0f172a" strokeWidth="0.8" fill="none" />
          <circle cx="16" cy="18" r="4" fill="#334155" />
          <circle cx="14.5" cy="17.5" r="1.1" fill="#0f172a" />
          <circle cx="17.5" cy="17.5" r="1.1" fill="#0f172a" />
        </g>

        {/* Tombstone 5: Obelisk Monument (x = 1140) */}
        <g transform="translate(1140, 80)">
          <rect x="-10" y="52" width="20" height="10" fill="#1e293b" />
          <polygon points="-7,52 7,52 4,6 -4,6" fill="#334155" />
          <polygon points="-4,6 4,6 0,0" fill="#475569" />
        </g>

        {/* Tombstone 6: Tilted Sunken Grave (x = 1350) */}
        <g transform="translate(1350, 98) rotate(10)">
          <path d="M 0 45 L 0 14 C 0 2, 28 2, 28 14 L 28 45 Z" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <text x="14" y="22" textAnchor="middle" fill="#64748b" fontSize="6.5" fontWeight="bold" fontFamily="serif">
            RIP
          </text>
        </g>

        {/* Tombstone 7 & Crypt: Wide stone slab where Skeleton 2 sits (x = 1440) */}
        <g transform="translate(1440, 102)">
          <rect x="0" y="10" width="56" height="30" rx="1" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <rect x="-3" y="6" width="62" height="6" rx="1" fill="#334155" />
        </g>

        {/* Tombstone 8: Rounded Headstone (x = 1620) */}
        <g transform="translate(1620, 92) rotate(-4)">
          <path d="M 0 45 L 0 15 C 0 3, 26 3, 26 15 L 26 45 Z" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <path d="M 13 10 L 13 22 M 8 14 L 18 14" stroke="#475569" strokeWidth="1" />
        </g>

        {/* --- SKELETON 1 (Rising from Grave & Waving Bony Arm, x = 480) --- */}
        <g transform="translate(480, 95)">
          <ellipse cx="0" cy="22" rx="26" ry="7" fill="#1c1917" />

          {/* Ribcage & Spine */}
          <line x1="0" y1="0" x2="0" y2="20" stroke="#f1f5f9" strokeWidth="2.5" />
          <path d="M -7 6 Q 0 8 7 6" stroke="#f1f5f9" strokeWidth="1.8" fill="none" />
          <path d="M -8 11 Q 0 13 8 11" stroke="#f1f5f9" strokeWidth="1.8" fill="none" />
          <path d="M -7 16 Q 0 18 7 16" stroke="#f1f5f9" strokeWidth="1.8" fill="none" />

          {/* Left Arm resting on dirt */}
          <path d="M -8 4 L -16 12 L -22 17" stroke="#f1f5f9" strokeWidth="2" strokeLinecap="round" fill="none" />

          {/* Skull */}
          <ellipse cx="0" cy="-10" rx="8" ry="9" fill="#f1f5f9" />
          <rect x="-4.5" y="-3" width="9" height="5" fill="#f1f5f9" rx="1" />
          <ellipse cx="-2.8" cy="-11" rx="2.2" ry="2.6" fill="#09090b" />
          <ellipse cx="2.8" cy="-11" rx="2.2" ry="2.6" fill="#09090b" />
          <circle cx="-2.8" cy="-11" r="2.2" fill="#84cc16" opacity="0.35" />
          <circle cx="2.8" cy="-11" r="2.2" fill="#84cc16" opacity="0.35" />
          <circle cx="-2.8" cy="-11" r="1.1" fill="#a3e635" />
          <circle cx="2.8" cy="-11" r="1.1" fill="#a3e635" />
          <polygon points="0,-7 -1,-5 1,-5" fill="#09090b" />
          <path d="M -3 -0.5 L 3 -0.5 M -2 -2 L -2 1 M 0 -2 L 0 1 M 2 -2 L 2 1" stroke="#09090b" strokeWidth="0.8" />

          {/* Festive Striped Party Cone Hat on Skull */}
          {isBirthday && (
            <g transform="translate(0, -18) rotate(10)">
              <path d="M -7 0 L 0 -18 L 7 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.8" />
              <path d="M -5 -5 L 0 -18 L 2 -10 Z" fill="#38bdf8" />
              <path d="M -3 0 L 0 -18 L 0 -8 Z" fill="#facc15" />
              <path d="M 3 0 L 0 -18 L 5 -7 Z" fill="#a855f7" />
              <ellipse cx="0" cy="0" rx="7.2" ry="2" fill="#fef08a" stroke="#facc15" strokeWidth="0.5" />
              <circle cx="0" cy="-18" r="2.6" fill="#facc15" stroke="#eab308" strokeWidth="0.6" />
            </g>
          )}

          {/* Right Arm raised from grave, waving clawed hand */}
          <g style={{ transformOrigin: '8px 4px', animation: 'skeletonArmWave 3.6s ease-in-out infinite' }}>
            <path d="M 8 4 L 18 -6 L 22 -18" stroke="#f1f5f9" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            <path d="M 22 -18 L 20 -24 M 22 -18 L 23 -25 M 22 -18 L 26 -23" stroke="#f1f5f9" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        </g>

        {/* --- SKELETON 2 (Sitting on Crypt Slab & Swinging Bony Legs, x = 1468) --- */}
        <g transform="translate(1468, 86)">
          <line x1="0" y1="0" x2="0" y2="18" stroke="#f1f5f9" strokeWidth="2.2" />
          <path d="M -6 5 Q 0 7 6 5" stroke="#f1f5f9" strokeWidth="1.6" fill="none" />
          <path d="M -7 10 Q 0 12 7 10" stroke="#f1f5f9" strokeWidth="1.6" fill="none" />
          <path d="M -6 15 Q 0 17 6 15" stroke="#f1f5f9" strokeWidth="1.6" fill="none" />

          {/* Skull */}
          <ellipse cx="0" cy="-9" rx="7.5" ry="8.5" fill="#f1f5f9" />
          <rect x="-4" y="-2" width="8" height="4.5" fill="#f1f5f9" rx="1" />
          <circle cx="-2.5" cy="-10" r="1.9" fill="#09090b" />
          <circle cx="2.5" cy="-10" r="1.9" fill="#09090b" />
          <circle cx="-2.5" cy="-10" r="2.0" fill="#84cc16" opacity="0.35" />
          <circle cx="2.5" cy="-10" r="2.0" fill="#84cc16" opacity="0.35" />
          <circle cx="-2.5" cy="-10" r="1" fill="#a3e635" />
          <circle cx="2.5" cy="-10" r="1" fill="#a3e635" />
          <polygon points="0,-6 -0.8,-4.5 0.8,-4.5" fill="#09090b" />
          <path d="M -2.5 0 L 2.5 0 M -1.5 -1.5 L -1.5 1 M 0 -1.5 L 0 1 M 1.5 -1.5 L 1.5 1" stroke="#09090b" strokeWidth="0.7" />

          {/* Festive Striped Party Cone Hat on Skull */}
          {isBirthday && (
            <g transform="translate(0, -17) rotate(-12)">
              <path d="M -6.5 0 L 0 -17 L 6.5 0 Z" fill="#8b5cf6" stroke="#7c3aed" strokeWidth="0.8" />
              <path d="M -4.5 -5 L 0 -17 L 1.5 -10 Z" fill="#facc15" />
              <path d="M -2.5 0 L 0 -17 L 0 -8 Z" fill="#ec4899" />
              <path d="M 2.5 0 L 0 -17 L 4.5 -7 Z" fill="#38bdf8" />
              <ellipse cx="0" cy="0" rx="6.8" ry="1.9" fill="#fef08a" stroke="#facc15" strokeWidth="0.5" />
              <circle cx="0" cy="-17" r="2.5" fill="#facc15" stroke="#eab308" strokeWidth="0.6" />
            </g>
          )}

          {/* Arms resting on stone */}
          <path d="M -7 4 L -14 12 L -12 22" stroke="#f1f5f9" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          <path d="M 7 4 L 14 12 L 12 22" stroke="#f1f5f9" strokeWidth="1.8" strokeLinecap="round" fill="none" />

          {/* Dangling Bony Legs swinging */}
          <g style={{ transformOrigin: '-3px 20px', animation: 'skeletonLegSwingLeft 2.4s ease-in-out infinite' }}>
            <path d="M -3 20 L -4 34 L -4 46 M -4 46 L 2 48" stroke="#f1f5f9" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
          <g style={{ transformOrigin: '3px 20px', animation: 'skeletonLegSwingRight 2.4s ease-in-out infinite' }}>
            <path d="M 3 20 L 4 34 L 5 46 M 5 46 L 11 48" stroke="#f1f5f9" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
        </g>

        {/* --- Half-buried skulls in grass --- */}
        <g transform="translate(225, 136)">
          <circle cx="0" cy="0" r="5" fill="#cbd5e1" />
          <circle cx="-1.5" cy="-0.5" r="1.2" fill="#09090b" />
          <circle cx="1.5" cy="-0.5" r="1.2" fill="#09090b" />
          <circle cx="-1.5" cy="-0.5" r="0.6" fill="#a3e635" />
          <circle cx="1.5" cy="-0.5" r="0.6" fill="#a3e635" />
          {isBirthday && (
            <g transform="translate(0, -4.5) rotate(16)">
              <path d="M -3.5 0 L 0 -10 L 3.5 0 Z" fill="#ec4899" stroke="#db2777" strokeWidth="0.6" />
              <path d="M -1.5 0 L 0 -10 L 1.5 0 Z" fill="#facc15" />
              <circle cx="0" cy="-10" r="1.5" fill="#38bdf8" />
            </g>
          )}
        </g>
        <g transform="translate(1180, 128) rotate(-15)">
          <circle cx="0" cy="0" r="4.5" fill="#cbd5e1" />
          <circle cx="-1.4" cy="-0.5" r="1.1" fill="#09090b" />
          <circle cx="1.4" cy="-0.5" r="1.1" fill="#09090b" />
          <circle cx="-1.4" cy="-0.5" r="0.6" fill="#a3e635" />
          <circle cx="1.4" cy="-0.5" r="0.6" fill="#a3e635" />
          {isBirthday && (
            <g transform="translate(0, -4) rotate(-10)">
              <path d="M -3.2 0 L 0 -9.5 L 3.2 0 Z" fill="#06b6d4" stroke="#0891b2" strokeWidth="0.6" />
              <path d="M -1.2 0 L 0 -9.5 L 1.2 0 Z" fill="#facc15" />
              <circle cx="0" cy="-9.5" r="1.4" fill="#ec4899" />
            </g>
          )}
        </g>

        {/* --- Glowing Ground Jack-o'-Lanterns (3 Flickering Pumpkins) --- */}
        <g transform="translate(260, 132)">
          <path d="M 0 -8 Q -1 -12 2 -14" stroke="#15803d" strokeWidth="2" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="11" ry="8.5" fill="#ea580c" stroke="#c2410c" strokeWidth="0.8" />
          <ellipse cx="-4" cy="0" rx="6" ry="8" fill="#ea580c" />
          <ellipse cx="4" cy="0" rx="6" ry="8" fill="#ea580c" />
          <g style={{ animation: 'jackFlicker 2.8s ease-in-out infinite' }}>
            <polygon points="-5,-3 -2,-1 -5,1" fill="#fef08a" />
            <polygon points="5,-3 2,-1 5,1" fill="#fef08a" />
            <polygon points="0,-1 -1.5,1 1.5,1" fill="#fef08a" />
            <path d="M -6 3 L -3 5 L 0 3 L 3 5 L 6 3 Q 0 8 -6 3 Z" fill="#fef08a" />
          </g>
        </g>

        <g transform="translate(880, 126)">
          <path d="M 0 -9 Q 1 -13 -2 -15" stroke="#15803d" strokeWidth="2" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="12" ry="9" fill="#c2410c" stroke="#9a3412" strokeWidth="0.8" />
          <ellipse cx="-4.5" cy="0" rx="7" ry="8.5" fill="#ea580c" />
          <ellipse cx="4.5" cy="0" rx="7" ry="8.5" fill="#ea580c" />
          <g style={{ animation: 'jackFlicker 3.2s ease-in-out infinite', animationDelay: '0.9s' }}>
            <polygon points="-5,-3 -2,-1 -5,1" fill="#fef08a" />
            <polygon points="5,-3 2,-1 5,1" fill="#fef08a" />
            <polygon points="0,-1 -1.5,1 1.5,1" fill="#fef08a" />
            <path d="M -6 3 L -3 5 L 0 3 L 3 5 L 6 3 Q 0 8 -6 3 Z" fill="#fef08a" />
          </g>
        </g>

        <g transform="translate(1700, 128)">
          <path d="M 0 -8 Q -1 -12 2 -14" stroke="#15803d" strokeWidth="2" strokeLinecap="round" fill="none" />
          <ellipse cx="0" cy="0" rx="10.5" ry="8" fill="#ea580c" stroke="#c2410c" strokeWidth="0.8" />
          <ellipse cx="-4" cy="0" rx="5.5" ry="7.5" fill="#ea580c" />
          <ellipse cx="4" cy="0" rx="5.5" ry="7.5" fill="#ea580c" />
          <g style={{ animation: 'jackFlicker 2.6s ease-in-out infinite', animationDelay: '1.5s' }}>
            <polygon points="-4.5,-2.5 -2,-0.5 -4.5,1.5" fill="#fef08a" />
            <polygon points="4.5,-2.5 2,-0.5 4.5,1.5" fill="#fef08a" />
            <path d="M -5 2.5 L -2 4.5 L 0 2.5 L 2 4.5 L 5 2.5 Q 0 7 -5 2.5 Z" fill="#fef08a" />
          </g>
        </g>

        {/* --- Eerie Floating Will-o'-the-Wisp Ghost (x = 610, y = 70) --- */}
        <g transform="translate(610, 70) scale(1.6)">
          <g style={{ animation: 'ghostWisp 6.5s ease-in-out infinite' }}>
            {/* Soft Cyan Outer Glow */}
            <path
              d="M -11 18 C -11 2, -11 -11, 0 -11 C 11 -11, 11 2, 11 18 C 7 14, 3 17, 0 13.5 C -3 17, -7 14, -11 18 Z"
              fill="rgba(34, 211, 238, 0.28)"
            />
            {/* Luminous Inner Body */}
            <path
              d="M -9 16 C -9 3, -9 -9, 0 -9 C 9 -9, 9 3, 9 16 C 6 13, 2 15, 0 12 C -2 15, -6 13, -9 16 Z"
              fill="rgba(207, 250, 254, 0.88)"
            />
            {/* Expressive Eyes */}
            <ellipse cx="-2.6" cy="-1.2" rx="1.1" ry="1.4" fill="#083344" />
            <ellipse cx="2.6" cy="-1.2" rx="1.1" ry="1.4" fill="#083344" />
            {isBirthday ? (
              <>
                {/* Twinkling Eye Sparkles on Birthday */}
                <circle cx="-3" cy="-1.8" r="0.45" fill="#ffffff" />
                <circle cx="2.2" cy="-1.8" r="0.45" fill="#ffffff" />
                {/* Cute Rosy Cheek Blush (Oct 31 Birthday only) */}
                <ellipse cx="-4.8" cy="2.2" rx="1.8" ry="1.1" fill="#f472b6" opacity="0.65" />
                <ellipse cx="4.8" cy="2.2" rx="1.8" ry="1.1" fill="#f472b6" opacity="0.65" />
                {/* Sweet Happy Smile (Oct 31 Birthday only) */}
                <path d="M -1.8 1.8 Q 0 3.6 1.8 1.8" stroke="#083344" strokeWidth="0.6" strokeLinecap="round" fill="none" />
                {/* Cute Ribbon Bow perched on ghost's head (Oct 31 Birthday only) */}
                <g transform="translate(5.5, -8.5) rotate(18)">
                  {/* Ribbon Tails */}
                  <path d="M -0.5 0.5 Q -3 4 -4.5 7 L -2.8 6.2 L 0 1 Z" fill="#be185d" />
                  <path d="M 0.5 0.5 Q 3 4 5 7 L 3.2 6.2 L 0 1 Z" fill="#db2777" />
                  {/* Left Bow Loop */}
                  <path
                    d="M 0 0 C -4.5 -4.5, -7.5 -2.5, -7.5 0 C -7.5 2.5, -4.5 4.5, 0 0 Z"
                    fill="#f472b6"
                    stroke="#db2777"
                    strokeWidth="0.7"
                  />
                  <path d="M -1.2 -0.6 C -3.5 -1.8, -5.2 -0.6, -5.2 0" stroke="#db2777" strokeWidth="0.5" fill="none" />
                  {/* Right Bow Loop */}
                  <path
                    d="M 0 0 C 4.5 -4.5, 7.5 -2.5, 7.5 0 C 7.5 2.5, 4.5 4.5, 0 0 Z"
                    fill="#ec4899"
                    stroke="#db2777"
                    strokeWidth="0.7"
                  />
                  <path d="M 1.2 -0.6 C 3.5 -1.8, 5.2 -0.6, 5.2 0" stroke="#db2777" strokeWidth="0.5" fill="none" />
                  {/* Center Knot */}
                  <ellipse cx="0" cy="0" rx="1.8" ry="1.5" fill="#fbcfe8" stroke="#be185d" strokeWidth="0.7" />
                  <circle cx="-0.5" cy="-0.5" r="0.6" fill="#ffffff" opacity="0.95" />
                </g>
              </>
            ) : null}
          </g>
        </g>

        {/* --- Rolling Eerie Ground Fog / Mist Layers --- */}
        <g style={{ animation: 'groundFogDrift 8s ease-in-out infinite' }}>
          <path
            d="M 0 176 L 0 148 Q 240 138, 480 145 Q 720 152, 960 142 Q 1200 132, 1440 144 Q 1680 152, 1920 140 L 1920 176 Z"
            fill="rgba(168, 85, 247, 0.12)"
          />
          <path
            d="M 0 176 L 0 154 Q 300 146, 600 152 Q 900 158, 1200 148 Q 1500 142, 1920 150 L 1920 176 Z"
            fill="rgba(56, 189, 248, 0.10)"
          />
        </g>
      </svg>
    </div>
  )
}

function DancingSkeletonFigure({
  phase,
  flip = false,
  isBirthday = false,
}: {
  phase: 'entering' | 'dancing' | 'startled' | 'running'
  flip?: boolean
  isBirthday?: boolean
}) {
  const bodyStyle = useMemo<React.CSSProperties>(() => {
    switch (phase) {
      case 'entering':
        return { animation: 'skelWalkBounce 0.36s ease-in-out infinite' }
      case 'dancing':
        return { animation: 'skelDanceBody 0.48s ease-in-out infinite' }
      case 'startled':
        return { transform: 'translateY(-6px)' }
      case 'running':
        return {
          animation: 'skelRunSprint 0.18s ease-in-out infinite',
          transformOrigin: '48px 80px',
        }
      default:
        return {}
    }
  }, [phase])

  const skullStyle = useMemo<React.CSSProperties>(() => {
    switch (phase) {
      case 'entering':
        return { animation: 'skelWalkHead 0.72s ease-in-out infinite', transformOrigin: '48px 38px' }
      case 'dancing':
        return { animation: 'skelDanceHead 0.48s ease-in-out infinite', transformOrigin: '48px 38px' }
      case 'startled':
        return { animation: 'skelStartleHead 0.25s ease-out forwards', transformOrigin: '48px 38px' }
      case 'running':
        return { animation: 'skelRunHead 0.18s ease-in-out infinite', transformOrigin: '48px 38px' }
      default:
        return {}
    }
  }, [phase])

  const ribsStyle = useMemo<React.CSSProperties>(() => {
    if (phase === 'dancing') {
      return { animation: 'skelDanceRibs 0.48s ease-in-out infinite', transformOrigin: '48px 56px' }
    }
    return {}
  }, [phase])

  const leftArmStyle = useMemo<React.CSSProperties>(() => {
    switch (phase) {
      case 'entering':
        return { animation: 'skelWalkArmL 0.36s ease-in-out infinite', transformOrigin: '32px 44px' }
      case 'dancing':
        return { animation: 'skelDanceArmL 0.48s ease-in-out infinite', transformOrigin: '32px 44px' }
      case 'startled':
        return { animation: 'skelStartleArmL 0.2s ease-out forwards', transformOrigin: '32px 44px' }
      case 'running':
        return { animation: 'skelRunArmL 0.18s ease-in-out infinite', transformOrigin: '32px 44px' }
      default:
        return {}
    }
  }, [phase])

  const rightArmStyle = useMemo<React.CSSProperties>(() => {
    switch (phase) {
      case 'entering':
        return { animation: 'skelWalkArmR 0.36s ease-in-out infinite', transformOrigin: '64px 44px' }
      case 'dancing':
        return { animation: 'skelDanceArmR 0.48s ease-in-out infinite', transformOrigin: '64px 44px' }
      case 'startled':
        return { animation: 'skelStartleArmR 0.2s ease-out forwards', transformOrigin: '64px 44px' }
      case 'running':
        return { animation: 'skelRunArmR 0.18s ease-in-out infinite', transformOrigin: '64px 44px' }
      default:
        return {}
    }
  }, [phase])

  const leftLegStyle = useMemo<React.CSSProperties>(() => {
    switch (phase) {
      case 'entering':
        return { animation: 'skelWalkLegL 0.36s ease-in-out infinite', transformOrigin: '42px 80px' }
      case 'dancing':
        return { animation: 'skelDanceLegL 0.48s ease-in-out infinite', transformOrigin: '42px 80px' }
      case 'startled':
        return { transform: 'rotate(-10deg)', transformOrigin: '42px 80px' }
      case 'running':
        return { animation: 'skelRunLegL 0.18s ease-in-out infinite', transformOrigin: '42px 80px' }
      default:
        return {}
    }
  }, [phase])

  const rightLegStyle = useMemo<React.CSSProperties>(() => {
    switch (phase) {
      case 'entering':
        return { animation: 'skelWalkLegR 0.36s ease-in-out infinite', transformOrigin: '54px 80px' }
      case 'dancing':
        return { animation: 'skelDanceLegR 0.48s ease-in-out infinite', transformOrigin: '54px 80px' }
      case 'startled':
        return { transform: 'rotate(10deg)', transformOrigin: '54px 80px' }
      case 'running':
        return { animation: 'skelRunLegR 0.18s ease-in-out infinite', transformOrigin: '54px 80px' }
      default:
        return {}
    }
  }, [phase])

  return (
    <svg
      width={96}
      height={200}
      viewBox="0 -70 96 200"
      className="pointer-events-none select-none overflow-visible"
      style={{
        transform: flip ? 'scaleX(-1)' : undefined,
        transformOrigin: '48px 65px',
        willChange: 'transform',
        overflow: 'visible',
      }}
      aria-hidden="true"
    >
      <style>{`
        @keyframes skelWalkBounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-7px); }
        }
        @keyframes skelWalkLegL {
          0%, 100% { transform: rotate(-24deg); }
          50% { transform: rotate(24deg); }
        }
        @keyframes skelWalkLegR {
          0%, 100% { transform: rotate(24deg); }
          50% { transform: rotate(-24deg); }
        }
        @keyframes skelWalkArmL {
          0%, 100% { transform: rotate(32deg); }
          50% { transform: rotate(-32deg); }
        }
        @keyframes skelWalkArmR {
          0%, 100% { transform: rotate(-32deg); }
          50% { transform: rotate(32deg); }
        }
        @keyframes skelWalkHead {
          0%, 100% { transform: rotate(-6deg); }
          50% { transform: rotate(6deg); }
        }

        @keyframes skelDanceBody {
          0%, 100% { transform: translateY(0) rotate(-7deg); }
          25% { transform: translateY(-12px) rotate(0deg); }
          50% { transform: translateY(0) rotate(7deg); }
          75% { transform: translateY(-12px) rotate(0deg); }
        }
        @keyframes skelDanceRibs {
          0%, 100% { transform: rotate(-10deg) scaleX(0.9); }
          50% { transform: rotate(10deg) scaleX(1.1); }
        }
        @keyframes skelDanceArmL {
          0%, 100% { transform: rotate(-125deg); }
          50% { transform: rotate(-35deg); }
        }
        @keyframes skelDanceArmR {
          0%, 100% { transform: rotate(25deg); }
          50% { transform: rotate(-110deg); }
        }
        @keyframes skelDanceLegL {
          0%, 100% { transform: rotate(-20deg); }
          50% { transform: rotate(38deg); }
        }
        @keyframes skelDanceLegR {
          0%, 100% { transform: rotate(32deg); }
          50% { transform: rotate(-20deg); }
        }
        @keyframes skelDanceHead {
          0%, 100% { transform: rotate(-14deg) translateY(0); }
          50% { transform: rotate(14deg) translateY(-5px); }
        }
        @keyframes skelHeartPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.4); }
        }

        @keyframes skelStartleHead {
          0% { transform: translateY(0); }
          100% { transform: translateY(-12px) rotate(6deg); }
        }
        @keyframes skelJawDrop {
          0% { transform: translateY(0); }
          100% { transform: translateY(6px); }
        }
        @keyframes skelStartleArmL {
          0% { transform: rotate(-30deg); }
          100% { transform: rotate(-130deg); }
        }
        @keyframes skelStartleArmR {
          0% { transform: rotate(30deg); }
          100% { transform: rotate(130deg); }
        }

        @keyframes skelRunSprint {
          0%, 100% { transform: translateY(0) rotate(22deg); }
          50% { transform: translateY(-9px) rotate(26deg); }
        }
        @keyframes skelRunLegL {
          0%, 100% { transform: rotate(-60deg); }
          50% { transform: rotate(55deg); }
        }
        @keyframes skelRunLegR {
          0%, 100% { transform: rotate(55deg); }
          50% { transform: rotate(-60deg); }
        }
        @keyframes skelRunArmL {
          0%, 100% { transform: rotate(75deg); }
          50% { transform: rotate(-75deg); }
        }
        @keyframes skelRunArmR {
          0%, 100% { transform: rotate(-75deg); }
          50% { transform: rotate(75deg); }
        }
        @keyframes skelRunHead {
          0%, 100% { transform: rotate(16deg) translateY(0); }
          50% { transform: rotate(24deg) translateY(-4px); }
        }
        @keyframes skelDustPuff1 {
          0% { opacity: 0.85; transform: translate(0, 0) scale(0.6); }
          100% { opacity: 0; transform: translate(-26px, -10px) scale(1.5); }
        }
        @keyframes skelDustPuff2 {
          0% { opacity: 0.85; transform: translate(0, 0) scale(0.5); }
          100% { opacity: 0; transform: translate(-20px, -14px) scale(1.3); }
        }
      `}</style>

      {/* Trailing Dust Puffs in Running Phase */}
      {phase === 'running' && (
        <g>
          <g style={{ animation: 'skelDustPuff1 0.22s ease-out infinite', transformOrigin: '24px 115px' }}>
            <circle cx="24" cy="115" r="4.5" fill="rgba(241, 245, 249, 0.7)" />
            <circle cx="18" cy="118" r="3" fill="rgba(203, 213, 225, 0.6)" />
          </g>
          <g style={{ animation: 'skelDustPuff2 0.22s ease-out infinite', animationDelay: '0.11s', transformOrigin: '28px 117px' }}>
            <circle cx="28" cy="117" r="4" fill="rgba(241, 245, 249, 0.7)" />
            <circle cx="22" cy="120" r="2.8" fill="rgba(203, 213, 225, 0.6)" />
          </g>
        </g>
      )}

      {/* Main Skeleton Body */}
      <g style={bodyStyle}>
        {/* Left Leg (Behind Pelvis) */}
        <g style={leftLegStyle}>
          <line x1="42" y1="80" x2="38" y2="98" stroke="#f8fafc" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="38" cy="98" r="2.2" fill="#f8fafc" />
          <line x1="38" y1="98" x2="38" y2="115" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" />
          {/* Left Foot */}
          <path d="M 36 115 L 45 115 M 45 115 L 48 113 M 45 115 L 49 115 M 45 115 L 48 117" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>

        {/* Right Leg */}
        <g style={rightLegStyle}>
          <line x1="54" y1="80" x2="58" y2="98" stroke="#f8fafc" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="58" cy="98" r="2.2" fill="#f8fafc" />
          <line x1="58" y1="98" x2="58" y2="115" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" />
          {/* Right Foot */}
          <path d="M 56 115 L 65 115 M 65 115 L 68 113 M 65 115 L 69 115 M 65 115 L 68 117" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>

        {/* Pelvis */}
        <g>
          <path
            d="M 37 70 C 34 74, 38 82, 48 82 C 58 82, 62 74, 59 70 C 54 69, 48 71, 48 71 C 48 71, 42 69, 37 70 Z"
            fill="#f8fafc"
            stroke="#09090b"
            strokeWidth="1.2"
          />
          <ellipse cx="42" cy="76" rx="2.2" ry="3" fill="#09090b" />
          <ellipse cx="54" cy="76" rx="2.2" ry="3" fill="#09090b" />
        </g>

        {/* Spine Column */}
        <line x1="48" y1="42" x2="48" y2="72" stroke="#f8fafc" strokeWidth="4" strokeLinecap="round" />

        {/* Clavicle / Collarbone */}
        <path d="M 32 44 Q 48 46 64 44" stroke="#f8fafc" strokeWidth="3.2" strokeLinecap="round" fill="none" />

        {/* Ribcage */}
        <g style={ribsStyle}>
          <path d="M 36 48 Q 48 51 60 48" stroke="#f8fafc" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M 34 54 Q 48 58 62 54" stroke="#f8fafc" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M 37 61 Q 48 65 59 61" stroke="#f8fafc" strokeWidth="2.2" fill="none" strokeLinecap="round" />

          {/* Tiny Beating Heart */}
          <g style={{ animation: 'skelHeartPulse 0.5s ease-in-out infinite', transformOrigin: '48px 54px' }}>
            <path d="M 48 51 C 46 48, 43 49, 44 52 C 45 55, 48 57, 48 57 C 48 57, 51 55, 52 52 C 53 49, 50 48, 48 51 Z" fill="#ec4899" />
          </g>
        </g>

        {/* Left Arm (Shoulder at 32, 44) */}
        <g style={leftArmStyle}>
          <line x1="32" y1="44" x2="24" y2="58" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="24" cy="58" r="2" fill="#f8fafc" />
          <line x1="24" y1="58" x2="18" y2="72" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" />
          {/* Left Bony Hand */}
          <path d="M 18 72 L 14 75 M 18 72 L 15 78 M 18 72 L 18 80 M 18 72 L 21 78" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Right Arm (Shoulder at 64, 44) */}
        <g style={rightArmStyle}>
          <line x1="64" y1="44" x2="72" y2="58" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="72" cy="58" r="2" fill="#f8fafc" />
          <line x1="72" y1="58" x2="78" y2="72" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" />
          {/* Right Bony Hand */}
          <path d="M 78 72 L 82 75 M 78 72 L 81 78 M 78 72 L 78 80 M 78 72 L 75 78" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Skull Group */}
        <g style={skullStyle}>
          {/* Hat: Festive Birthday Cone Party Hat vs Dapper Top Hat */}
          {isBirthday ? (
            <g transform="translate(0, 0)">
              {/* Fluffy Pom-pom on tip */}
              <circle cx="48" cy="-14" r="3.5" fill="#facc15" stroke="#eab308" strokeWidth="0.8" />
              {/* Cone Hat */}
              <path d="M 37 12 L 48 -13 L 59 12 Z" fill="#ec4899" stroke="#db2777" strokeWidth="1" />
              {/* Festive colorful stripes */}
              <path d="M 40 5 L 48 -13 L 51 -6 Z" fill="#38bdf8" />
              <path d="M 43 12 L 48 -13 L 47 4 Z" fill="#facc15" />
              <path d="M 52 12 L 48 -13 L 56 6 Z" fill="#a855f7" />
              {/* Hat brim ruffle trim */}
              <ellipse cx="48" cy="12" rx="12" ry="2.5" fill="#fef08a" />
            </g>
          ) : (
            <g transform="translate(0, 0)">
              <ellipse cx="48" cy="12" rx="15" ry="3.5" fill="#09090b" />
              <path d="M 38 12 L 40 -2 L 56 -2 L 58 12 Z" fill="#18181b" stroke="#09090b" strokeWidth="1" />
              <ellipse cx="48" cy="-2" rx="8" ry="2.2" fill="#27272a" />
              <path d="M 38.5 10 L 39 5 L 57 5 L 57.5 10 Z" fill="#f97316" />
            </g>
          )}

          {/* Cranium */}
          <ellipse cx="48" cy="24" rx="13" ry="14" fill="#f8fafc" stroke="#09090b" strokeWidth="1.4" />
          <path d="M 38 27 C 37 34, 41 36, 48 36 C 55 36, 59 34, 58 27 Z" fill="#f8fafc" stroke="#09090b" strokeWidth="1.2" />

          {/* Eye Sockets */}
          <ellipse cx="43" cy="23" rx="4" ry="5" fill="#09090b" />
          <ellipse cx="53" cy="23" rx="4" ry="5" fill="#09090b" />

          {/* Glowing Eye Embers */}
          {phase === 'startled' ? (
            <>
              <circle cx="43" cy="23" r="2.8" fill="#facc15" />
              <circle cx="53" cy="23" r="2.8" fill="#facc15" />
            </>
          ) : (
            <>
              <circle cx="43" cy="23" r="1.8" fill="#84cc16" opacity="0.4" />
              <circle cx="53" cy="23" r="1.8" fill="#84cc16" opacity="0.4" />
              <circle cx="43" cy="23" r="1.1" fill="#bef264" />
              <circle cx="53" cy="23" r="1.1" fill="#bef264" />
            </>
          )}

          {/* Nose Cavity */}
          <polygon points="48,27 46.5,31 49.5,31" fill="#09090b" />

          {/* Grinning Upper Teeth */}
          <path d="M 42 35 L 54 35" stroke="#09090b" strokeWidth="1" />
          <line x1="44" y1="33" x2="44" y2="37" stroke="#09090b" strokeWidth="0.8" />
          <line x1="46.5" y1="33" x2="46.5" y2="37" stroke="#09090b" strokeWidth="0.8" />
          <line x1="49.5" y1="33" x2="49.5" y2="37" stroke="#09090b" strokeWidth="0.8" />
          <line x1="52" y1="33" x2="52" y2="37" stroke="#09090b" strokeWidth="0.8" />

          {/* Party Blower in mouth */}
          {isBirthday && (
            <g transform="translate(48, 36)">
              <rect x="-2" y="0" width="4" height="3" fill="#ef4444" rx="0.5" />
              <path d="M 0 2 Q 10 -2 22 1 Q 30 3 36 -1" stroke="#38bdf8" strokeWidth="2.4" fill="none" strokeLinecap="round" />
              <circle cx="36" cy="-1" r="2.2" fill="#facc15" />
              {phase === 'dancing' && (
                <g opacity="0.9">
                  <circle cx="41" cy="-4" r="1.2" fill="#ec4899" />
                  <circle cx="43" cy="2" r="1" fill="#facc15" />
                  <circle cx="46" cy="-2" r="1.3" fill="#38bdf8" />
                  <circle cx="44" cy="-6" r="0.9" fill="#a855f7" />
                </g>
              )}
            </g>
          )}

          {/* Lower Jaw (drops in startled phase) */}
          <g style={phase === 'startled' ? { animation: 'skelJawDrop 0.25s ease-out forwards' } : undefined}>
            <path d="M 42 38 C 42 43, 54 43, 54 38 Z" fill="#f8fafc" stroke="#09090b" strokeWidth="1" />
          </g>
        </g>
      </g>
    </svg>
  )
}

const SKELETON_CONFETTI_PARTICLES = Array.from({ length: 64 }, (_, i) => {
  const fanFraction = (i / 63) * 2 - 1 // -1.0 to +1.0
  const angleDeg = fanFraction * 68 + (((i * 13) % 15) - 7)
  const angleRad = (angleDeg * Math.PI) / 180
  const speed = 190 + ((i * 31) % 150)
  const dxApex = Math.round(Math.sin(angleRad) * speed * 0.95)
  const dyApex = Math.round(-Math.cos(angleRad) * speed * 1.35 - 35) // Launch high up into view
  const dxMid = Math.round(dxApex * 1.15 + (i % 2 === 0 ? 1 : -1) * 28)
  const dyMid = Math.round(dyApex * 0.72) // Slow float at apex
  const dxEnd = Math.round(dxMid * 1.25 + (i % 2 === 0 ? 1 : -1) * 45)
  const dyEnd = Math.round(dyMid + 160 + ((i * 19) % 70)) // Drifts down towards ground level
  const rotApex = (i * 45) % 360
  const rotEnd = rotApex + (i % 2 === 0 ? 1 : -1) * (540 + ((i * 30) % 360))
  const delay = ((i % 12) * 0.02).toFixed(2)
  const duration = (2.8 + (i % 7) * 0.16).toFixed(2)
  const colors = [
    '#ec4899', // bright pink
    '#facc15', // gold shimmer
    '#a855f7', // purple
    '#38bdf8', // sky cyan
    '#34d399', // emerald
    '#fb923c', // orange
    '#f43f5e', // rose
    '#fef08a', // light yellow sparkle
    '#ffffff', // diamond white
  ]
  const color = colors[i % colors.length]
  const shape = i % 4
  const size = 7 + (i % 6)
  return { id: i, dxApex, dyApex, dxMid, dyMid, dxEnd, dyEnd, rotApex, rotEnd, delay, duration, color, shape, size }
})

function SkeletonConfettiBurst({ x }: { x: number }) {
  return (
    <div
      className="fixed pointer-events-none z-30 select-none"
      style={{
        left: `${x}px`,
        bottom: '180px',
        width: 0,
        height: 0,
      }}
      aria-hidden="true"
    >
      <style>{`
        @keyframes skelConfettiFly {
          0% {
            transform: translate3d(0, 0, 0) scale(0) rotate(0deg);
            opacity: 0;
          }
          15% {
            transform: translate3d(var(--dxApex), var(--dyApex), 0) scale(1.3) rotate(var(--rotApex));
            opacity: 1;
          }
          50% {
            transform: translate3d(var(--dxMid), var(--dyMid), 0) scale(1.08) rotate(calc(var(--rotApex) * 1.5));
            opacity: 1;
          }
          80% {
            opacity: 0.92;
          }
          100% {
            transform: translate3d(var(--dxEnd), var(--dyEnd), 0) scale(0.65) rotate(var(--rotEnd));
            opacity: 0;
          }
        }
      `}</style>
      {SKELETON_CONFETTI_PARTICLES.map((p) => (
        <div
          key={p.id}
          className="absolute"
          style={{
            width: `${p.size * (p.shape === 3 ? 2.6 : p.shape === 0 ? 1.6 : 1)}px`,
            height: `${p.size * (p.shape === 3 ? 0.5 : p.shape === 0 ? 0.8 : 1)}px`,
            borderRadius: p.shape === 2 ? '50%' : p.shape === 1 ? '1px' : '2px',
            backgroundColor: p.color,
            boxShadow: `0 0 7px ${p.color}dd`,
            animation: `skelConfettiFly ${p.duration}s cubic-bezier(0.22, 1, 0.36, 1) forwards`,
            animationDelay: `${p.delay}s`,
            ['--dxApex' as string]: `${p.dxApex}px`,
            ['--dyApex' as string]: `${p.dyApex}px`,
            ['--dxMid' as string]: `${p.dxMid}px`,
            ['--dyMid' as string]: `${p.dyMid}px`,
            ['--dxEnd' as string]: `${p.dxEnd}px`,
            ['--dyEnd' as string]: `${p.dyEnd}px`,
            ['--rotApex' as string]: `${p.rotApex}deg`,
            ['--rotEnd' as string]: `${p.rotEnd}deg`,
          }}
        />
      ))}
    </div>
  )
}

function DancingSkeleton({ seasonalDate }: { seasonalDate?: Date }) {
  const [active, setActive] = useState(false)
  const [runId, setRunId] = useState(0)
  const [direction, setDirection] = useState<1 | -1>(1)
  const [phase, setPhase] = useState<'entering' | 'dancing' | 'startled' | 'running'>('entering')
  const [coords, setCoords] = useState<{ startX: number; danceX: number; exitX: number } | null>(null)
  const [showConfetti, setShowConfetti] = useState(false)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  const clearAllTimers = () => {
    timersRef.current.forEach((t) => clearTimeout(t))
    timersRef.current = []
  }

  const isBday = isSwaraBirthday(seasonalDate)

  const trigger = (e?: Event) => {
    clearAllTimers()
    setShowConfetti(false)
    const custom = e as CustomEvent<{ freeze?: boolean; phase?: 'entering' | 'dancing' | 'startled' | 'running'; x?: number }> | undefined
    const isFreeze = Boolean(custom?.detail?.freeze)
    const targetPhase = isFreeze ? (custom?.detail?.phase || 'dancing') : 'entering'
    const w = typeof window !== 'undefined' ? window.innerWidth : 1920
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
    setDirection(dir)
    const danceX = custom?.detail?.x ?? (dir === 1 ? Math.round(w * 0.26) : Math.round(w * 0.52))
    const startX = isFreeze ? danceX : (dir === 1 ? -110 : w + 110)
    const exitX = isFreeze ? danceX : (dir === 1 ? w + 130 : -130)
    setCoords({ startX, danceX, exitX })
    setPhase(targetPhase)
    if (isFreeze && targetPhase === 'startled' && isBday) {
      setShowConfetti(true)
    }
    setRunId((r) => r + 1)
    setActive(true)

    if (isFreeze) return

    timersRef.current.push(
      setTimeout(() => {
        setPhase('dancing')
      }, 2400)
    )
    timersRef.current.push(
      setTimeout(() => {
        setPhase('startled')
        if (isBday) {
          setShowConfetti(true)
        }
      }, 5400)
    )
    timersRef.current.push(
      setTimeout(() => {
        setPhase('running')
      }, 6200)
    )
  }

  useEffect(() => {
    window.addEventListener('trigger-skeleton', trigger)
    const initialTimer = setTimeout(trigger, 6_000)
    timersRef.current.push(initialTimer)

    return () => {
      window.removeEventListener('trigger-skeleton', trigger)
      clearAllTimers()
    }
  }, [])

  const handleAnimationComplete = () => {
    if (coords && coords.startX === coords.exitX) {
      return
    }
    setActive(false)
    clearAllTimers()
    const clearConfettiTimer = setTimeout(() => setShowConfetti(false), 2600)
    timersRef.current.push(clearConfettiTimer)
    const nextTimer = setTimeout(trigger, 25_000 + Math.random() * 30_000)
    timersRef.current.push(nextTimer)
  }

  if ((!active && !showConfetti) || !coords) return null

  return (
    <>
      {active && (
        <motion.div
          key={runId}
          initial={{ x: coords.startX }}
          animate={{
            x: [coords.startX, coords.danceX, coords.danceX, coords.danceX, coords.exitX],
          }}
          transition={{
            duration: 8.0,
            times: [0, 0.30, 0.675, 0.75, 1],
            ease: ['easeOut', 'linear', 'linear', 'easeIn'],
          }}
          onAnimationComplete={handleAnimationComplete}
          className="fixed bottom-3 pointer-events-none z-30 select-none overflow-visible"
          style={{ willChange: 'transform', transform: 'translateZ(0)' }}
        >
          <DancingSkeletonFigure phase={phase} flip={direction === -1} isBirthday={isBday} />
        </motion.div>
      )}
      {showConfetti && <SkeletonConfettiBurst x={coords.danceX + 48} />}
    </>
  )
}

function CloudLayer({ phase, kind, quality }: SkyState) {
  const overcast = kind !== 'clear'
  const lite = quality === 'low'
  const clouds = useMemo(() => {
    const count = lite ? (overcast ? 3 : 2) : overcast ? 9 : phase === 'night' ? 2 : 5
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      top: 2 + Math.random() * 36,
      width: 26 + Math.random() * 28,
      height: 7 + Math.random() * 6,
      dur: 90 + Math.random() * 90,
      delay: -Math.random() * 180,
      opacity: overcast ? 0.45 + Math.random() * 0.3 : 0.22 + Math.random() * 0.25,
    }))
  }, [phase, overcast, lite])

  const color =
    phase === 'night'
      ? '22,30,52'
      : phase === 'dusk'
        ? '255,196,150'
        : phase === 'dawn'
          ? '255,214,180'
          : overcast
            ? '228,234,240'
            : '255,255,255'

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {clouds.map((c) => (
        <div
          key={c.id}
          className="absolute"
          style={{
            top: `${c.top}vh`,
            left: 0,
            width: `${c.width}vmin`,
            height: `${c.height * 1.5}vmin`,
            // Soft-edged puffs via radial gradients — no blur filter, which is
            // expensive to composite on low-end tablet GPUs.
            background: `radial-gradient(closest-side at 32% 58%, rgb(${color}) 0%, rgba(${color},0.55) 48%, transparent 95%), radial-gradient(closest-side at 68% 42%, rgba(${color},0.9) 0%, rgba(${color},0.45) 52%, transparent 95%)`,
            opacity: c.opacity,
            ...(lite
              ? { transform: `translateX(${20 + c.id * 24}vw)` }
              : { animation: `sky-cloud ${c.dur}s linear infinite`, animationDelay: `${c.delay}s` }),
          }}
        />
      ))}
    </div>
  )
}

function CelestialGlow({ phase, kind, hideMoon = false }: SkyState & { hideMoon?: boolean }) {
  const dim = kind === 'clear' ? 1 : kind === 'cloudy' ? 0.45 : 0.2
  if (phase === 'night') {
    // November swaps in the amber harvest moon (FallSkyLayer).
    if (hideMoon) return null
    return (
      <div className="absolute inset-0 pointer-events-none" style={{ opacity: dim }}>
        <div
          className="absolute rounded-full"
          style={{
            right: '13%',
            top: '10%',
            width: '70px',
            height: '70px',
            background: 'radial-gradient(circle at 38% 35%, #fdfbf4, #cfd6e6)',
            boxShadow: '0 0 70px 22px rgba(215,228,255,0.32)',
          }}
        />
      </div>
    )
  }
  const glow =
    phase === 'day'
      ? { right: '6%', top: '4%', size: '46vmin', color: 'rgba(255,250,215,0.85)', mid: 'rgba(255,236,170,0.3)' }
      : phase === 'dawn'
        ? { right: '68%', top: '62%', size: '58vmin', color: 'rgba(255,196,120,0.75)', mid: 'rgba(255,170,110,0.28)' }
        : { right: '16%', top: '58%', size: '64vmin', color: 'rgba(255,168,90,0.8)', mid: 'rgba(255,140,80,0.3)' }
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ opacity: dim }}>
      <div
        className="absolute rounded-full"
        style={{
          right: glow.right,
          top: glow.top,
          width: glow.size,
          height: glow.size,
          background: `radial-gradient(circle, ${glow.color} 0%, ${glow.mid} 32%, transparent 68%)`,
        }}
      />
    </div>
  )
}

interface CleanVideoProps extends React.VideoHTMLAttributes<HTMLVideoElement> {
  src: string
  onReady?: () => void
}

function CleanVideo({ src, onReady, onError, ...props }: CleanVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const disposedRef = useRef(false)

  useEffect(() => {
    disposedRef.current = false
    const el = videoRef.current
    if (el) {
      if (src && el.getAttribute('src') !== src) {
        el.setAttribute('src', src)
      }
      el.muted = true
      el.defaultMuted = true
      const p = el.play()
      if (p !== undefined) {
        p.catch(() => {
          // Autoplay policy prevented playback, silent fallback
        })
      }
    }
    return () => {
      disposedRef.current = true
      if (el) {
        try {
          el.pause()
          el.removeAttribute('src')
          el.load()
        } catch {
          // ignore
        }
      }
    }
  }, [src])

  return (
    <video
      ref={videoRef}
      src={src}
      onPlaying={onReady}
      onCanPlay={onReady}
      onError={(e) => {
        if (!disposedRef.current) onError?.(e)
      }}
      {...props}
    />
  )
}

/**
 * A video's still frame. Prefers the server-built poster JPEG — a few KB and no
 * media pipeline at all. Falls back to a paused video element for libraries
 * whose derivatives haven't been generated (or where ffmpeg is unavailable).
 */
function VideoStill({ item }: { item: MediaItem }) {
  const [posterFailed, setPosterFailed] = useState(false)
  const clip = item.type === 'live_photo' ? item.videoUrl : item.url
  if (item.posterUrl && !posterFailed) {
    return (
      <img
        src={item.posterUrl}
        decoding="async"
        onError={() => setPosterFailed(true)}
        className="w-full h-full object-contain pointer-events-none"
      />
    )
  }
  if (!clip) return null
  return (
    <CleanVideo
      key={clip}
      src={`${clip}#t=0.1`}
      preload="auto"
      muted
      playsInline
      className="w-full h-full object-contain pointer-events-none"
    />
  )
}

interface RigProps {
  item: MediaItem
  phase: SkyPhase
  kind: SkyKind
  index: number
  pair: boolean
  pairIdx: number
  quality: Quality
  videoActive?: boolean
  seasonalDate?: Date
  compactStage?: boolean
  onOpenVideo: (url: string) => void
}

function PhotoRig({ item, phase, kind, index, pair, pairIdx, quality, videoActive = true, seasonalDate, compactStage = false, onOpenVideo }: RigProps) {
  const [mediaFailed, setMediaFailed] = useState(false)
  const [videoReady, setVideoReady] = useState(false)
  const isPresent = useIsPresent()
  // On the lowest tier the perpetual sway is dropped: the entrance drift still
  // reads as floating, but nothing animates once a photo has settled.
  const diwali = isDiwaliSeason(seasonalDate)
  const sway = diwali ? quality === 'high' : quality !== 'low'
  const seed = hashStr(item.url)
  // Two independent 0..1 values per photo so side-by-side pairs get visibly
  // different rise speeds, resting heights, and sway rhythms.
  const f = (seed % 97) / 97
  const g = (Math.floor(seed / 7) % 89) / 89
  const aspect = item.width && item.height ? `${item.width} / ${item.height}` : pair ? '3/4' : '16/9'
  const delay = pairIdx * 0.18 + f * 0.25
  const rainy = kind === 'rainy' || kind === 'stormy'
  const daylight = phase === 'day' || phase === 'dawn'

  // A physical print: opaque paper mat with a phase-tinted ambient glow so the
  // lantern/starlight mood still reads. Box-shadows rasterize once per layer —
  // cheap even on weak GPUs (unlike backdrop blur).
  const ambient =
    phase === 'dusk'
      ? '0 0 24px 4px rgba(255,170,80,0.25), '
      : phase === 'night'
        ? '0 0 24px 4px rgba(150,185,255,0.18), '
        : ''
  const matShadow = `${ambient}0 4px 10px rgba(0,0,0,0.3), 0 16px 36px rgba(0,0,0,0.4)`
  // Original camera clips are never autoplayed. Live Photos always use their
  // lightweight 30fps Main@3.1 derivative; long videos respect quality tier.
  // Never overlap exiting or paired hardware decoders on Android WebViews.
  const seasonalNow = seasonalDate ?? getSeasonalDate()
  const harvestExpress = isThanksgivingWeek(seasonalNow) || compactStage
  const autumnCard = isAutumnScene(seasonalNow) && !harvestExpress
  const autoplayable = isMediaAutoplayable(item, quality)
  const shouldPlayVideo = autoplayable && isPresent && videoActive
  useEffect(() => {
    if (!shouldPlayVideo) setVideoReady(false)
  }, [shouldPlayVideo])
  const tilt = harvestExpress
    ? (pair ? (pairIdx === 0 ? -1.1 : 1.1) : -0.7)
    : ((seed % 44) / 10 - 2.2) * (pairIdx === 1 ? -1 : 1) * (diwali ? 0.35 : autumnCard ? 0.45 : 1)

  const media = (
    <div
      className={`overflow-hidden bg-neutral-100 relative ${autumnCard ? 'rounded-[6px]' : harvestExpress ? 'rounded-[4px]' : ''}`}
      style={{
        aspectRatio: aspect,
        maxHeight: harvestExpress ? (pair ? '44vh' : '48vh') : pair ? '74vh' : daylight ? '78vh' : '82vh',
        maxWidth: harvestExpress ? (pair ? '34vw' : '42vw') : pair ? '42vw' : autumnCard ? '76vw' : '84vw',
      }}
    >
      {mediaFailed ? (
        item.type === 'live_photo' ? (
          <VideoStill item={item} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-400"><Icon name="broken_image" className="text-5xl" /></div>
        )
      ) : item.type === 'image' ? (
        <img src={item.displayUrl || item.url} decoding="async" onError={() => setMediaFailed(true)} className="w-full h-full object-contain pointer-events-none" />
      ) : (item.type === 'live_photo' && item.videoUrl) || item.type === 'video' ? (
        <>
          <VideoStill item={item} />
          {shouldPlayVideo && (
            <CleanVideo
              key={item.type === 'live_photo' ? item.videoUrl : item.url}
              src={item.playbackUrl!}
              onReady={() => setVideoReady(true)}
              onError={() => setMediaFailed(true)}
              autoPlay
              muted
              playsInline
              loop
              className={`absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-200 ${videoReady ? 'opacity-100' : 'opacity-0'}`}
            />
          )}
        </>
      ) : null}
      {(item.type === 'video' || item.type === 'live_photo') && (
        <div className="absolute bottom-2 right-2 z-10 w-8 h-8 rounded-full bg-black/45 border border-white/40 flex items-center justify-center pointer-events-none">
          <Icon name="play_arrow" className="text-white text-lg" />
        </div>
      )}
    </div>
  )

  const ink = useMemo(() => {
    // Choose ink randomly per photo so each print gets its own authentic ballpoint pen note
    const inks = [
      // Classic Ballpoint Blue (rich Bic / Papermate royal ink)
      {
        color: '#1b3f7a',
        shadow: '0 0 0.35px rgba(27, 63, 122, 0.45), 0.2px 0.2px 0.35px rgba(27, 63, 122, 0.35)',
      },
      // Classic Ballpoint Black (graphite/charcoal oil-based ink)
      {
        color: '#22252a',
        shadow: '0 0 0.35px rgba(34, 37, 42, 0.4), 0.2px 0.2px 0.35px rgba(34, 37, 42, 0.3)',
      },
      // Classic Ballpoint Red (crimson annotation ink)
      {
        color: '#962228',
        shadow: '0 0 0.35px rgba(150, 34, 40, 0.45), 0.2px 0.2px 0.35px rgba(150, 34, 40, 0.35)',
      },
    ]
    const inkSeed = hashStr((item.url || '') + (item.date_taken || '') + (item.location_name || '') + 'ballpoint')
    return inks[inkSeed % inks.length]
  }, [item.url, item.date_taken, item.location_name])

  const caption = (item.location_name || item.date_taken) && (
    <div
      style={{
        fontFamily: "'Caveat', cursive",
        color: autumnCard ? '#f5e4c3' : harvestExpress ? '#3f2211' : ink.color,
        textShadow: autumnCard ? '0 1px 3px rgba(15, 8, 4, 0.72)' : harvestExpress ? 'none' : ink.shadow,
      }}
      className={`mt-3 mb-0.5 w-full text-center ${pair ? 'text-[1.65rem] sm:text-[1.85rem]' : 'text-[1.85rem] sm:text-[2.15rem]'} font-medium tracking-normal select-none pointer-events-none flex flex-wrap items-center justify-center gap-x-2 leading-relaxed px-1.5`}
    >
      {item.location_name && <span>{item.location_name}</span>}
      {item.location_name && item.date_taken && <span style={{ opacity: 0.65 }}>-</span>}
      {item.date_taken && <span>{formatDate(item.date_taken)}</span>}
    </div>
  )

  const forcedDecDayRaw = getQueryParam('decday')
  const forcedDecDay = forcedDecDayRaw !== null && forcedDecDayRaw !== '' ? Number(forcedDecDayRaw) : null
  const isOffDutyElf = isOffDutyElfPeriod(seasonalNow, forcedDecDay, getHolidayOverride())
  const hasFrameElf = isElfSeason(seasonalNow) && !isNewYearSeason(seasonalNow)
  const seedOffset = seed + pairIdx * 3 + index
  const elfPlacement = hasFrameElf ? pickFrameElfPlacement(seedOffset, getQueryParam('elfpos'), isOffDutyElf) : 'none'
  const topElfChristmasMode = isOffDutyElf ? pickChristmasTopElfMode(seedOffset, getQueryParam('elfmode')) : null
  const elfSlot = Math.abs(Math.trunc(seedOffset / 3)) % 3
  const topElfPosClass = elfSlot === 0 ? 'left-6' : elfSlot === 1 ? 'left-1/2 -translate-x-1/2' : 'right-6'
  const elfFlip = elfSlot === 0
  const bowPosition = pair ? (pairIdx === 0 ? 'right' : 'left') : 'right'
  const tgPhotoYear = (autumnCard || harvestExpress) ? thanksgivingPhotoYear(item.date_taken, seasonalNow) : null
  const xmasPhotoYear = isChristmasSeason(seasonalNow) ? christmasPhotoYear(item.date_taken, seasonalNow) : null
  const isVideoOrLive = item.type === 'video' || item.type === 'live_photo'
  const bottomElfLeftPercent = pickBottomElfLeftPercent(seedOffset, {
    hasChristmasRibbon: xmasPhotoYear !== null,
    hasVideoBadge: isVideoOrLive,
  })
  const bottomElfPosClass = 'left-1/2 -translate-x-1/2'
  const sideElfPosClass =
    elfPlacement === 'left' && xmasPhotoYear !== null
      ? elfSlot % 2 === 0
        ? 'top-[16%]'
        : 'top-[38%]'
      : elfSlot === 0
        ? 'top-[16%]'
        : elfSlot === 1
          ? 'top-[40%]'
          : 'top-[62%]'

  const card = (
    <div
      className={`relative ${harvestExpress ? 'bg-[#fcf6e8] p-3.5 pb-4 rounded-[8px]' : `bg-[#faf8f5] p-3.5 pb-4 ${autumnCard ? 'rounded-[12px]' : 'rounded-[4px]'}`} border border-neutral-200/60 flex flex-col items-center pointer-events-auto cursor-pointer`}
      style={{
        boxShadow: diwali
          ? `inset 0 0 0 1px #c49a5a, ${matShadow}`
          : harvestExpress
            ? '0 28px 65px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(120, 53, 15, 0.22)'
            : autumnCard
              ? `inset 0 0 0 1px rgba(235, 181, 101, 0.28), 0 24px 56px rgba(8, 5, 3, 0.7), ${matShadow}`
              : matShadow,
        ...(diwali
          ? { backgroundColor: diwaliTheme(phase).frame, borderColor: '#c49a5a' }
          : autumnCard
            ? {
                background: 'linear-gradient(180deg, #3c2617 0%, #26160d 100%)',
                borderColor: 'rgba(235, 181, 101, 0.45)',
              }
            : {}),
        transform: `rotate(${tilt.toFixed(1)}deg)`,
        contain: 'layout style',
      }}
      onClick={(e) => {
        // Prefer the transcoded copy: ~10x smaller and quick to start.
        const full = item.playbackUrl || (item.type === 'live_photo' ? item.videoUrl : item.url)
        if ((item.type === 'video' || item.type === 'live_photo') && full) {
          e.stopPropagation()
          onOpenVideo(full)
        }
      }}
    >
      {elfPlacement === 'top' && (
        <div
          className={`absolute ${topElfChristmasMode === 'lying' ? '-top-[45px]' : '-top-[50px]'} ${topElfPosClass} pointer-events-none z-20 select-none`}
        >
          {topElfChristmasMode === 'lying' ? (
            <LyingSleepingElf seed={seedOffset} flip={elfFlip} />
          ) : (
            <SittingElf seed={seedOffset} flip={elfFlip} christmasMode={topElfChristmasMode} />
          )}
        </div>
      )}
      {isSwaraBirthday(seasonalNow) && (
        <div
          className={`absolute -top-3.5 ${bowPosition === 'left' ? '-left-3.5' : '-right-3.5'} pointer-events-none z-20 select-none`}
        >
          <BirthdayBow seed={seedOffset} />
        </div>
      )}
      {(autumnCard || harvestExpress) && tgPhotoYear !== null && <ThanksgivingRibbon year={tgPhotoYear} />}
      {xmasPhotoYear !== null && <ChristmasRibbon year={xmasPhotoYear} />}
      <div className="relative">
        {media}
        {(elfPlacement === 'bottom' || elfPlacement === 'left' || elfPlacement === 'right') && (
          <EdgePeekingElf
            seed={seedOffset}
            flip={elfFlip}
            edge={elfPlacement}
            posClass={elfPlacement === 'bottom' ? bottomElfPosClass : sideElfPosClass}
            leftPercent={elfPlacement === 'bottom' ? bottomElfLeftPercent : undefined}
            startleParam={getQueryParam('elfphase')}
            isChristmasDay={isOffDutyElf}
          />
        )}
      </div>
      {caption}
    </div>
  )

  // Select the top attachment element based on weather kind & sky phase
  let topElement: React.ReactNode = null

  if (isOctober(seasonalNow)) {
    const isBday = isSwaraBirthday(seasonalNow)
    const isActualBirthdayDay = isBday || getQueryParam('partyhats') === '1'
    if (isBday && isActualBirthdayDay) {
      topElement = (
        <div className="absolute bottom-[calc(100%-58px)] pointer-events-none select-none z-10">
          <JackOLantern seed={seedOffset} hasPartyHat={true} />
        </div>
      )
    } else if (phase === 'dusk' || phase === 'night') {
      topElement = (
        <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
          <JackOLantern seed={seedOffset} />
        </div>
      )
    } else {
      topElement = (
        <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
          <Pumpkin seed={seedOffset} />
        </div>
      )
    }
  } else if (isNovember(seasonalNow)) {
    if (isDiwaliSeason(seasonalNow)) {
      topElement = (
        <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
          <DiyaTopper seed={seedOffset} phase={phase} />
        </div>
      )
    } else if (isThanksgivingWeek(seasonalNow)) {
      topElement = (
        <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
          <ThanksgivingTopper seed={seedOffset} />
        </div>
      )
    } else {
      // Rotate between four rustic toppers so consecutive photos differ.
      const toppers = [AutumnLeafTopper, PineConeTopper, MiniPumpkinTopper, CornHuskTopper]
      const Topper = toppers[Math.abs(seedOffset) % toppers.length]
      topElement = (
        <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
          <Topper seed={seedOffset} />
        </div>
      )
    }
  } else if (isNewYearSeason(seasonalNow)) {
    topElement = (
      <div className="absolute bottom-[calc(100%-22px)] pointer-events-none select-none z-10">
        <NewYearBallDropTopper seed={seedOffset} />
      </div>
    )
  } else if (isChristmasSeason(seasonalNow)) {
    const HolidayTopper = [
      CandyCane,
      HollyBowTopper,
      GingerbreadTopper,
      JingleBellTopper,
      SnowflakeWreathTopper,
    ][Math.abs(seedOffset) % 5]
    topElement = (
      <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
        <HolidayTopper seed={seedOffset} />
      </div>
    )
  } else if (kind === 'snowy') {
    topElement = (
      <div className={`absolute bottom-[calc(100%-16px)] pointer-events-none select-none z-10 text-[96px] ${quality !== 'low' ? 'animate-pulse' : ''}`}>
        ❄️
      </div>
    )
  } else if (rainy) {
    topElement = (
      <div
        className="absolute bottom-[calc(100%-20px)] pointer-events-none select-none z-10 flex items-center justify-center"
        style={{ width: '144px', height: '168px', fontSize: '140px', lineHeight: '168px' }}
      >
        ☂️
      </div>
    )
  } else if (phase === 'night') {
    topElement = (
      <div className="absolute bottom-[calc(100%-16px)] pointer-events-none select-none z-10 text-[92px]">
        🏮
      </div>
    )
  } else if (phase === 'dawn') {
    topElement = (
      <div className="absolute bottom-[calc(100%-16px)] pointer-events-none select-none z-10 text-[92px]">
        🐓
      </div>
    )
  } else if (phase === 'dusk') {
    topElement = (
      <div className="absolute bottom-[calc(100%-16px)] pointer-events-none select-none z-10 text-[92px]">
        🪔
      </div>
    )
  } else {
    // Clear / Sunny / Cloudy Day
    const balloonColor = BALLOON_COLORS[(seed + pairIdx * 3 + index) % BALLOON_COLORS.length]
    topElement = (
      <div className="absolute bottom-[calc(100%-12px)] pointer-events-none select-none z-10">
        <Balloon color={balloonColor} />
      </div>
    )
  }

  if (harvestExpress) {
    // Photo descends into the flatbed, leaves the sky open while the train surges
    // into the next US stop, then glides slowly up as the brass scissor lift rises.
    const enterDelay = (index === 0 ? 0.45 : 2.85) + pairIdx * 0.28
    return (
      <motion.div
        initial={{ y: '34vh', scale: 0.46, opacity: 0 }}
        animate={{ y: '0vh', scale: 1, opacity: 1 }}
        exit={{
          y: '32vh',
          scale: 0.46,
          opacity: 0,
          transition: { duration: 0.85, ease: [0.4, 0, 0.2, 1] },
        }}
        transition={{
          y: { duration: 2.1, ease: [0.16, 1, 0.3, 1], delay: enterDelay },
          scale: { duration: 2.1, ease: [0.16, 1, 0.3, 1], delay: enterDelay },
          opacity: { duration: 1.15, ease: 'easeOut', delay: enterDelay },
        }}
        style={{ transform: 'translateZ(0)', willChange: 'transform, opacity' }}
        className="relative"
      >
        {card}
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ y: `${54 + f * 8}vh`, opacity: 0 }}
      animate={{ y: [`${54 + f * 8}vh`, `${2 + g * 3}vh`, `0vh`], opacity: 1 }}
      exit={{ y: '-125vh', opacity: 0.9, transition: { duration: 1.7, ease: 'easeIn', delay: delay * 0.5 } }}
      transition={{
        y: { duration: 9 + f * 1.5, times: [0, 0.42, 1], ease: ['easeOut', 'easeInOut'], delay },
        opacity: { duration: 1.0, delay },
      }}
      style={{ transform: 'translateZ(0)', willChange: 'transform' }}
      className="relative"
    >
      <motion.div
        animate={sway ? { rotate: [-(1.5 + f * 1.0), 1.5 + g * 1.0] } : undefined}
        transition={{ repeat: Infinity, repeatType: 'mirror', duration: 3.3 + g * 1.4, ease: 'easeInOut', delay: f * 2.2 }}
        style={{ transformOrigin: 'top center', transform: 'translateZ(0)', willChange: 'transform' }}
        className="relative flex flex-col items-center"
      >
        {topElement}
        {card}
      </motion.div>
    </motion.div>
  )
}

// The screensaver re-renders on slide changes and clock minutes; these scene
// layers only depend on their (primitive) props, so skip re-rendering them.
const MemoCelestialGlow = React.memo(CelestialGlow)
const MemoCloudLayer = React.memo(CloudLayer)
const MemoStringLights = React.memo(StringLights)
const MemoDiwaliMarigoldBanner = React.memo(DiwaliMarigoldBanner)
const MemoPhotoRig = React.memo(PhotoRig)
const MemoDaytimePumpkinPatch = React.memo(DaytimePumpkinPatch)
const MemoSpookyGraveyard = React.memo(SpookyGraveyard)
const MemoDiwaliHorizon = React.memo(DiwaliHorizon)
const MemoDaytimePartyBuntingAndSpiders = React.memo(DaytimePartyBuntingAndSpiders)
const MemoSpookyWebsAndSpiders = React.memo(SpookyWebsAndSpiders)
const MemoDancingSkeleton = React.memo(DancingSkeleton)
const MemoFloatingBirthdayBalloons = React.memo(FloatingBirthdayBalloons)
const MemoBirthdayParade = React.memo(BirthdayParade)
const MemoRunningElf = React.memo(RunningElf)
const MemoPeacock = React.memo(Peacock)

export default function Slideshow({
  photos,
  onDismiss,
  currentTrack,
  queue,
  isPlaying,
  durationSeconds,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onSeek,
  onOpenFullPlayer,
  onClose,
}: SlideshowProps) {
  const [currentIdx, setCurrentIdx] = useState(0)
  const [photoEntering, setPhotoEntering] = useState(true)
  useEffect(() => {
    setPhotoEntering(true)
    autumnVisits.defer(performance.now(), 2_000)
    const timer = setTimeout(() => setPhotoEntering(false), 2_000)
    return () => clearTimeout(timer)
  }, [currentIdx])
  const [showPhotos, setShowPhotos] = useState(true)
  const swipeStart = useRef<number | null>(null)
  const [selectedVideo, setSelectedVideo] = useState<string | null>(null)
  const [playerReady, setPlayerReady] = useState(false)
  const [isPortraitViewport, setIsPortraitViewport] = useState(() => window.innerHeight > window.innerWidth)
  // Capture the URL overrides ONCE. The kiosk's idle timer rewrites the hash
  // to "#/home" after a few minutes, which used to erase ?sky=/?skyfx= mid-run
  // and silently drop the sky back to real weather.
  const [override] = useState(() => ({ phase: getPhaseOverride(), kind: getKindOverride() }))
  const [kind, setKind] = useState<SkyKind>(override.kind ?? 'clear')
  const [weatherMeta, setWeatherMeta] = useState<{ tempF: number | null; windSpeed: number }>({ tempF: null, windSpeed: 0 })
  const [sun, setSun] = useState<{ sunrise: Date | null; sunset: Date | null }>({ sunrise: null, sunset: null })
  // Minute-aligned: the overlay shows hh:mm and phase changes are minutes apart.
  const now = useClock()

  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden')
  const [showDebug, setShowDebug] = useState(() => getQueryParam('debug') === '1')
  const { quality, fps, frameTimeMs } = useQuality(!hidden, showDebug)
  const { data: config } = useData<{ secondary_tz: string; secondary_tz_emoji: string }>('/api/setup/config', ['setup'])

  const [overlayVisible, setOverlayVisible] = useState(false)
  const [reminderPayload, setReminderPayload] = useState<ReminderPayload | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null

    const handleShowAgenda = (e: Event) => {
      const customEv = e as CustomEvent<{ reminder?: ReminderPayload }>
      const payload = customEv.detail?.reminder || null
      setReminderPayload(payload)
      setOverlayVisible(true)

      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        setOverlayVisible(false)
      }, payload ? 30000 : 20000)
    }

    window.addEventListener('trigger-calendar-overlay', handleShowAgenda)
    return () => {
      window.removeEventListener('trigger-calendar-overlay', handleShowAgenda)
      if (timer) clearTimeout(timer)
    }
  }, [])

  // Overrides are cached by getHolidayOverride; real dates can still advance overnight.
  const seasonalDate = useMemo(() => getSeasonalDate(now), [now])
  const thanksgivingExpress = isThanksgivingWeek(seasonalDate)
  const autumnScene = isAutumnScene(seasonalDate) && !thanksgivingExpress
  const winterVillage = isChristmasSeason(seasonalDate) && !thanksgivingExpress && !autumnScene
  const laNewYear = isNewYearSeason(seasonalDate) && !winterVillage && !thanksgivingExpress && !autumnScene
  const { data: gratitudeData } = useData<{ notes: GratitudeNote[] }>('/api/setup/gratitude', ['gratitude'])
  const gratitudeNotes = useMemo(() => (autumnScene ? gratitudeData?.notes ?? [] : []), [autumnScene, gratitudeData])
  // Live daily chores status for the December Eiffel Tower Christmas Tree shimmer!
  const { data: choresList } = useData<Array<ChoreScheduleItem & { completed?: boolean; assigned_to?: string | null }>>('/api/chores', ['chores'], 5 * 60 * 1000)
  const todayLocalStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const dailyChoresStatus = useMemo(
    () => (winterVillage && choresList ? computeDailyChoresComplete(choresList, todayLocalStr) : { total: 0, done: 0, allDone: false }),
    [winterVillage, choresList, todayLocalStr],
  )
  const [isOverlayOpen, setIsOverlayOpen] = useState(false)

  useEffect(() => {
    const handleOverlay = (e: Event) => {
      const custom = e as CustomEvent<boolean>
      setIsOverlayOpen(!!custom.detail)
    }
    window.addEventListener('modal-overlay-active', handleOverlay)
    return () => window.removeEventListener('modal-overlay-active', handleOverlay)
  }, [])

  const phase: SkyPhase = override.phase ?? computePhase(now, sun.sunrise, sun.sunset)
  const skyState: SkyState = { phase, kind, quiet: isNovember(seasonalDate) && photoEntering, paused: !!selectedVideo || hidden || isOverlayOpen, quality }
  const stateRef = useRef<SkyState>(skyState)
  stateRef.current = skyState

  const rootRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<HTMLVideoElement>(null)
  const starRef = useRef<HTMLCanvasElement>(null)
  const bgFxRef = useRef<HTMLCanvasElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const handleResize = () => setIsPortraitViewport(window.innerHeight > window.innerWidth)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Stop all sky work when the kiosk screen sleeps or the tab is backgrounded.
  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Real weather drives the sky. Refresh every 15 minutes; tick the clock so
  // time and phase follow the actual sun.
  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const data = await api.get<WeatherResp>('/api/weather')
        if (!alive) return
        if (!override.kind) setKind(toKind(data.current?.kind))
        const rawTemp = data.current?.temp
        const tempF =
          typeof rawTemp === 'number'
            ? data.unit === 'celsius'
              ? Math.round((rawTemp * 9) / 5 + 32)
              : rawTemp
            : null
        setWeatherMeta({ tempF, windSpeed: data.current?.wind ?? 0 })
        const today = data.daily?.[0]
        setSun({
          sunrise: today?.sunrise ? new Date(today.sunrise) : null,
          sunset: today?.sunset ? new Date(today.sunset) : null,
        })
      } catch (e) {
        /* keep defaults */
      }
    }
    load()
    const weatherTimer = setInterval(load, 15 * 60 * 1000)
    return () => {
      alive = false
      clearInterval(weatherTimer)
    }
  }, [])

  const starsHidden = autumnScene || thanksgivingExpress || winterVillage || laNewYear
  const fxHidden = (thanksgivingExpress || laNewYear) && kind !== 'rainy' && kind !== 'stormy' && kind !== 'snowy'
  const starsHiddenRef = useRef(starsHidden)
  starsHiddenRef.current = starsHidden
  const fxHiddenRef = useRef(fxHidden)
  fxHiddenRef.current = fxHidden

  // Keep the engines alive across quality changes. They read the current tier
  // from stateRef, preserving active fireworks and their launch schedule.
  // Pause hidden canvas loops during Thanksgiving/Autumn stages to save tablet GPU/CPU.
  useEffect(() => {
    const stopStars = starRef.current
      ? startStarCanvas(starRef.current, () => ({ ...stateRef.current, paused: stateRef.current.paused || starsHiddenRef.current }))
      : undefined
    const stopFx = fxRef.current
      ? startFxCanvas(fxRef.current, () => ({ ...stateRef.current, paused: stateRef.current.paused || fxHiddenRef.current }), bgFxRef.current)
      : undefined
    return () => {
      stopStars?.()
      stopFx?.()
    }
  }, [])

  // Track shuffle seed so slides re-randomize every time the screensaver mounts or finishes a cycle
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.random())

  // Parse items into slides (landscape/video singly, portraits paired side-by-side)
  const slides = useMemo(() => {
    const list = [...photos]
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]]
    }

    // Thanksgiving week: bring past Thanksgiving photos forward, one in every
    // three slots, so the family's own memories surface during the holiday.
    const seasonalNow = getSeasonalDate()
    if (isThanksgivingWeek(seasonalNow)) {
      const tg = list.filter((p) => thanksgivingPhotoYear(p.date_taken, seasonalNow) !== null)
      if (tg.length) {
        const rest = list.filter((p) => thanksgivingPhotoYear(p.date_taken, seasonalNow) === null)
        list.length = 0
        while (tg.length || rest.length) {
          if (tg.length) list.push(tg.shift()!)
          list.push(...rest.splice(0, 2))
        }
      }
    } else if (isChristmasSeason(seasonalNow)) {
      const xmas = list.filter((p) => christmasPhotoYear(p.date_taken, seasonalNow) !== null)
      if (xmas.length) {
        const rest = list.filter((p) => christmasPhotoYear(p.date_taken, seasonalNow) === null)
        list.length = 0
        while (xmas.length || rest.length) {
          if (xmas.length) list.push(xmas.shift()!)
          list.push(...rest.splice(0, 2))
        }
      }
    }

    const result: Slide[] = []
    const used = new Set<string>()

    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      if (used.has(item.url)) continue

      if (item.orientation === 'portrait' && !isPortraitViewport) {
        let partner: MediaItem | null = null
        for (let j = i + 1; j < list.length; j++) {
          const nextItem = list[j]
          if (nextItem.orientation === 'portrait' && !used.has(nextItem.url)) {
            partner = nextItem
            break
          }
        }
        if (partner) {
          result.push({ id: `${item.url}_${partner.url}`, type: 'pair', items: [item, partner] })
          used.add(item.url)
          used.add(partner.url)
          continue
        }
      }
      result.push({ id: item.url, type: 'single', items: [item] })
      used.add(item.url)
    }

    return result
  }, [photos, shuffleSeed, isPortraitViewport])

  useEffect(() => {
    setCurrentIdx((index) => Math.max(0, Math.min(index, Math.max(0, slides.length - 1))))
  }, [slides.length])

  // Readiness is probed from the element rather than trusted to events. The
  // poster clip has usually already buffered this URL, so `canplay` can fire
  // before React attaches its (non-bubbling, directly-bound) media listeners —
  // miss it and the spinner would latch on forever. Also covers autoplay being
  // refused, which never fires `playing` at all.
  useEffect(() => {
    if (!selectedVideo) return
    setPlayerReady(false)
    const v = playerRef.current
    if (!v) return
    let poll: ReturnType<typeof setInterval> | undefined
    const check = () => {
      if (v.readyState >= 3) {
        setPlayerReady(true)
        if (poll) {
          clearInterval(poll)
          poll = undefined
        }
      }
    }
    check()
    if (v.readyState < 3) {
      poll = setInterval(check, 200)
    }
    // Last resort: never leave a spinner up, even if the browser goes quiet.
    const bail = setTimeout(() => setPlayerReady(true), 3000)
    // Blocked autoplay (common on kiosk browsers with sound) resolves to a
    // rejected promise; show the controls instead of spinning.
    v.play().catch(() => setPlayerReady(true))
    return () => {
      clearInterval(poll)
      clearTimeout(bail)
      v.pause()
      v.removeAttribute('src')
      v.load()
    }
  }, [selectedVideo])

  // While the full-screen player is open, pause the slide's inline clips so
  // they aren't decoding the same (or another) video underneath it — that
  // contention is what makes the tapped video stutter.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const inline = [...root.querySelectorAll('video')].filter((v) => !v.controls)
    if (selectedVideo) {
      inline.forEach((v) => v.pause())
    } else {
      inline.forEach((v) => {
        if (v.autoplay && v.isConnected) v.play().catch(() => {})
      })
    }
  }, [selectedVideo])

  // Warm the browser cache/decoder for the next slide's images so the decode
  // never lands in the middle of the entrance animation. Clean up references
  // on slide change to avoid memory accumulation on Android WebViews.
  useEffect(() => {
    if (!showPhotos || slides.length <= 1) return
    const next = slides[(currentIdx + 1) % slides.length]
    const preloads: HTMLImageElement[] = []
    for (const it of next.items) {
      if (it.type === 'image' || it.type === 'live_photo') {
        const img = new window.Image()
        img.src = it.displayUrl || it.url
        preloads.push(img)
      }
    }
    return () => {
      for (const img of preloads) {
        img.onload = null
        img.onerror = null
        img.src = ''
      }
    }
  }, [currentIdx, slides, showPhotos])

  // Performance telemetry logging for diagnosing Android tablet slowdowns
  useEffect(() => {
    const memoryMb = (performance as any)?.memory ? Math.round((performance as any).memory.usedJSHeapSize / 1048576) : null
    console.info(
      `[Nivas Telemetry] Slide ${slides.length ? currentIdx + 1 : 0}/${slides.length} | FPS: ${fps} (${frameTimeMs}ms) | Quality: ${quality}${memoryMb !== null ? ` | Heap: ${memoryMb}MB` : ''}`
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx, slides.length, quality])

  // Live FPS / frame-time beacon for Apolosign kiosk (or ?telemetry=1), zero React re-renders
  const telemetryMetaRef = useRef({ quality, winterVillage, laNewYear, autumnScene, thanksgivingExpress, shimmer: dailyChoresStatus.allDone })
  telemetryMetaRef.current = { quality, winterVillage, laNewYear, autumnScene, thanksgivingExpress, shimmer: dailyChoresStatus.allDone }

  useEffect(() => {
    if (hidden) return
    const isFullyKiosk = typeof window !== 'undefined' && Boolean((window as any).fully)
    const forceTelemetry = getQueryParam('telemetry') === '1'
    if (!isFullyKiosk && !forceTelemetry) return

    let rafId = 0
    let last = performance.now()
    const warmupUntil = last + 2000
    let windowStart = warmupUntil
    let deltas: number[] = []
    const device = isFullyKiosk ? 'apolosign-kiosk' : 'browser'

    const flush = (now: number) => {
      if (deltas.length < 10) {
        deltas = []
        windowStart = now
        return
      }
      const sorted = [...deltas].sort((a, b) => a - b)
      const n = sorted.length
      const p50 = sorted[Math.floor(n * 0.5)]
      const p95 = sorted[Math.min(n - 1, Math.floor(n * 0.95))]
      const maxMs = sorted[n - 1]
      const meanMs = sorted.reduce((acc, v) => acc + v, 0) / n
      const jankFrames = sorted.filter((d) => d > 33.3).length
      const meta = telemetryMetaRef.current
      const polarEl = document.querySelector<HTMLElement>('[data-polar-scene]')
      const laEl = document.querySelector<HTMLElement>('[data-la-scene]')
      const sceneLabel =
        polarEl?.dataset.polarScene ??
        laEl?.dataset.laScene ??
        (meta.laNewYear ? 'la-newyear' : meta.thanksgivingExpress ? 'thanksgiving-express' : meta.autumnScene ? 'autumn' : meta.winterVillage ? 'winter' : 'slideshow')
      const shimmerActive = polarEl ? polarEl.dataset.polarShimmer === '1' : meta.shimmer
      const heapRaw = (performance as any)?.memory?.usedJSHeapSize
      const payload = {
        device,
        user_agent: navigator.userAgent.slice(0, 280),
        viewport: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}`,
        fps: Math.round((1000 / Math.max(1, p50)) * 10) / 10,
        avg_fps: Math.round((1000 / Math.max(1, meanMs)) * 10) / 10,
        frame_ms_p50: Math.round(p50 * 10) / 10,
        frame_ms_p95: Math.round(p95 * 10) / 10,
        frame_ms_max: Math.round(maxMs * 10) / 10,
        jank_frames: jankFrames,
        sample_frames: n,
        quality: meta.quality,
        scene: sceneLabel,
        shimmer: shimmerActive,
        svg_nodes: document.querySelectorAll('svg *').length,
        dom_nodes: document.getElementsByTagName('*').length,
        heap_mb: typeof heapRaw === 'number' ? Math.round((heapRaw / 1048576) * 10) / 10 : null,
        url: `${window.location.pathname}${window.location.search}${window.location.hash}`.slice(0, 280),
      }
      deltas = []
      windowStart = now
      fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {})
    }

    const tick = (now: number) => {
      const dt = now - last
      last = now
      if (now >= warmupUntil && dt > 0 && dt < 1000) {
        deltas.push(dt)
      }
      if (now - windowStart >= 10000) {
        flush(now)
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [hidden])

  // Advance automatically, paused while a full video is being watched or when photos are hidden
  // (unless Harvest Express is active, where slide ticks advance the train to the next region).
  useEffect(() => {
    if (selectedVideo !== null) return
    if (!showPhotos && !thanksgivingExpress) return
    if (slides.length <= 1 && !thanksgivingExpress) return
    const timer = setInterval(() => {
      let wrapped = false
      setCurrentIdx((prev) => {
        if (slides.length <= 1) return prev + 1
        const next = prev + 1
        if (next >= slides.length) {
          wrapped = true
          return 0
        }
        return next
      })
      if (wrapped) {
        setShuffleSeed(Math.random())
      }
    }, thanksgivingExpress ? 12500 : 9000)
    return () => clearInterval(timer)
  }, [slides.length, selectedVideo, thanksgivingExpress, showPhotos])

  // Keep the seasonal scene mounted while the photo list loads.
  const activeSlide = slides[currentIdx] ?? slides[0]
  const overcast = kind !== 'clear'
  const gradient = isDiwaliSeason(seasonalDate) ? diwaliTheme(phase).sky : SKY_GRADIENTS[phase][overcast ? 'overcast' : 'clear']
  const items = activeSlide?.items ?? []
  const pair = items.length > 1

  // Keep at most 1 active hardware <video> decoder at a time on the slide, and
  // wait briefly after slide mount so entrance frames never contend with MediaCodec.
  const playableIndices = useMemo(
    () => getPlayableSlideIndices(items, quality),
    [items, quality]
  )
  const playableKey = playableIndices.join(',')
  const [activeVideoSlot, setActiveVideoSlot] = useState<number | null>(null)
  useEffect(() => {
    if (!showPhotos || playableIndices.length === 0) {
      setActiveVideoSlot(null)
      return
    }
    setActiveVideoSlot(null)
    const startTimer = setTimeout(() => {
      setActiveVideoSlot(playableIndices[0])
    }, 250)
    let handoffTimer: ReturnType<typeof setTimeout> | undefined
    if (playableIndices.length > 1) {
      handoffTimer = setTimeout(() => {
        setActiveVideoSlot(playableIndices[1])
      }, thanksgivingExpress ? 6000 : 4500)
    }
    return () => {
      clearTimeout(startTimer)
      if (handoffTimer) clearTimeout(handoffTimer)
    }
  }, [currentIdx, showPhotos, playableKey, thanksgivingExpress])

  // Secondary timezone formatting for the clock overlay
  const secondaryTz = config?.secondary_tz || 'Asia/Kolkata'
  const secondaryEmoji = config?.secondary_tz_emoji || '🇮🇳'
  let secondaryFormatted = ''
  try {
    const localDateStr = getTzDateString(now, Intl.DateTimeFormat().resolvedOptions().timeZone)
    const secondaryDateStr = getTzDateString(now, secondaryTz)
    const hasDateDiff = localDateStr !== secondaryDateStr
    const tStr = cachedFormatter(undefined, { timeZone: secondaryTz, hour: 'numeric', minute: '2-digit' }).format(now)
    if (hasDateDiff) {
      const dStr = cachedFormatter('en-US', { timeZone: secondaryTz, month: 'short', day: 'numeric' }).format(now)
      secondaryFormatted = `${tStr} (${dStr})`
    } else {
      secondaryFormatted = tStr
    }
  } catch {}

  const lastBalloonPopTimeRef = useRef<number>(0)
  const handleBalloonPop = useCallback(() => {
    lastBalloonPopTimeRef.current = Date.now()
  }, [])

  const handleRootClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement | null)?.closest('[data-no-slideshow-dismiss]')) {
      return
    }
    // If a balloon was just popped (within the last 800ms), ignore this click
    // so popping a balloon never dismisses the slideshow, while tapping anywhere
    // else on screen continues to exit back to the dashboard as normal.
    if (Date.now() - lastBalloonPopTimeRef.current < 800) {
      return
    }
    onDismiss()
  }

  return (
    <div
      ref={rootRef}
      className={`slideshow-root fixed inset-0 z-[100] overflow-hidden cursor-none select-none ${
        isOverlayOpen ? 'invisible pointer-events-none' : ''
      }`}
      style={isOverlayOpen ? { visibility: 'hidden' } : undefined}
      onClick={handleRootClick}
      onTouchStart={(event) => {
        if (Date.now() - lastBalloonPopTimeRef.current < 800) return
        swipeStart.current = event.changedTouches[0]?.clientX ?? null
      }}
      onTouchEnd={(event) => {
        if (Date.now() - lastBalloonPopTimeRef.current < 800) {
          swipeStart.current = null
          return
        }
        const start = swipeStart.current
        const end = event.changedTouches[0]?.clientX
        swipeStart.current = null
        if (slides.length < 2 || start === null || end === undefined || Math.abs(end - start) < 48) return
        event.stopPropagation()
        setCurrentIdx((index) => end < start ? (index + 1) % slides.length : (index - 1 + slides.length) % slides.length)
      }}
    >
      <style>{'@keyframes sky-cloud { from { transform: translateX(-60vmin); } to { transform: translateX(110vw); } }'}</style>
      {isOverlayOpen && (
        <style>{`
          .slideshow-root, .slideshow-root * {
            animation-play-state: paused !important;
          }
        `}</style>
      )}

      {/* Clock & Date Ambient Glass Overlay */}
      <div className="absolute top-6 right-6 z-40 flex flex-col items-end select-none">
        <div className="bg-black/55 px-5 py-3 rounded-2xl border border-white/15 text-white shadow-2xl flex flex-col items-end pointer-events-auto">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDismiss()
              window.dispatchEvent(new CustomEvent('open-create-timer'))
            }}
            className="text-3xl sm:text-4xl lg:text-5xl font-normal tabular-nums tracking-tight text-white leading-none drop-shadow-md cursor-pointer hover:opacity-85 active:scale-95 transition-all text-right"
            title="Click to set a timer"
          >
            {cachedFormatter(undefined, { hour: 'numeric', minute: '2-digit' }).format(now)}
          </button>
          <div className="text-sm sm:text-base font-medium text-white/80 mt-2 leading-none drop-shadow-sm pointer-events-none">
            {cachedFormatter(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(now)}
          </div>
          {secondaryFormatted && (
            <div className="text-xs sm:text-sm text-white/70 mt-2 leading-none flex items-center gap-1.5 font-light">
              <span>{secondaryEmoji}</span>
              <span>{secondaryFormatted}</span>
            </div>
          )}
          {isSwaraBirthday(seasonalDate) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                window.dispatchEvent(new CustomEvent('trigger-birthday-fanfare'))
              }}
              title="Tap for Birthday Fanfare & Confetti!"
              className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-pink-500/30 via-purple-500/30 to-amber-500/30 text-amber-200 border border-amber-300/40 text-xs font-bold shadow-md tracking-wide animate-pulse pointer-events-auto cursor-pointer hover:scale-105 active:scale-95 transition-transform"
            >
              <span>🎂</span>
              <span>Happy Birthday Swara!</span>
              <span>👑</span>
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation()
              setOverlayVisible(!overlayVisible)
            }}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white/90 transition-all pointer-events-auto border border-white/15 shadow-sm active:scale-95"
          >
            <Icon name="calendar_month" className="text-base text-[var(--primary)] shrink-0" />
            <span>{overlayVisible ? 'Hide Agenda' : 'View Agenda'}</span>
          </button>
        </div>
      </div>

      {/* Motion & Scheduled Reminder Agenda Overlay */}
      <AmbientCalendarOverlay
        visible={overlayVisible}
        onDismiss={() => setOverlayVisible(false)}
        reminderPayload={reminderPayload}
        onOpenDashboard={onDismiss}
      />

      {/* Debug & Telemetry HUD */}
      <div
        className="absolute top-6 left-6 z-50 text-white/50 text-[11px] font-mono tracking-tight cursor-pointer select-none"
        onClick={(e) => {
          e.stopPropagation()
          setShowDebug(!showDebug)
        }}
      >
        {showDebug ? (
          <div className="bg-black/88 p-3 rounded-xl border border-white/20 text-white space-y-1 shadow-2xl pointer-events-auto min-w-[200px]">
            <div className="font-bold text-amber-400 border-b border-white/10 pb-1 mb-1 flex items-center justify-between">
              <span>⚡ Telemetry & HUD</span>
              <span className="text-[9px] text-white/40">Tap to close</span>
            </div>
            <div>FPS: <span className={fps >= 45 ? 'text-emerald-400' : fps >= 30 ? 'text-amber-400' : 'text-rose-400 font-bold'}>{fps}</span> ({frameTimeMs}ms)</div>
            <div>Quality Tier: <span className="text-cyan-400 font-semibold">{quality.toUpperCase()}</span></div>
            <div>Slide: <span className="text-white font-medium">{slides.length ? Math.min(currentIdx + 1, slides.length) : 0} / {slides.length}</span></div>
            {(performance as any)?.memory && (
              <div>JS Heap: <span className="text-purple-300">{Math.round((performance as any).memory.usedJSHeapSize / 1048576)} MB</span></div>
            )}
          </div>
        ) : (
          <span className="hover:text-white/80 transition-colors opacity-40 hover:opacity-100">⚙️ Telemetry</span>
        )}
      </div>

      {/* Sky gradient, crossfading between phases */}
      <AnimatePresence>
        <motion.div
          key={`${phase}-${overcast}`}
          className="absolute inset-0"
          style={{ background: gradient }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 2 }}
        />
      </AnimatePresence>

      {/* Vignette, painted into the same layer as nothing else — kept as a
          sibling of the gradient but non-animating so it rasterizes once. */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.26) 100%)' }}
      />

      {!autumnScene && !thanksgivingExpress && !winterVillage && !laNewYear && <MemoCelestialGlow phase={phase} kind={kind} />}

      {/* Stars + shooting stars (behind photos; woodland, Harvest Express, Winter Village & LA New Year paint their own sky) */}
      <canvas ref={starRef} className={`absolute inset-0 w-full h-full pointer-events-none ${starsHidden ? 'hidden' : ''}`} />

      {!autumnScene && !thanksgivingExpress && !winterVillage && !laNewYear && <MemoCloudLayer phase={phase} kind={kind} quality={quality} />}

      {/* Thanksgiving Week Coast-to-Coast Harvest Express Stage */}
      {thanksgivingExpress && (
        <HarvestExpressStage
          phase={phase}
          paused={!!skyState.paused}
          slideTick={currentIdx}
        />
      )}

      {/* December Polar Express 6-Scene Multi-Camera Railway Stage (Dec 1–25) */}
      {winterVillage && (
        <PolarExpressStage
          phase={phase}
          paused={!!skyState.paused}
          slideTick={currentIdx}
          seasonalDate={seasonalDate}
          choresAllDone={dailyChoresStatus.allDone}
          choresDoneCount={dailyChoresStatus.done}
          choresTotalCount={dailyChoresStatus.total}
        />
      )}

      {/* LA New Year Trip 4-Landmark 3D Pixar Stage (Dec 31–Jan 2) */}
      {laNewYear && (
        <LANewYearStage
          phase={phase}
          paused={!!skyState.paused}
          isNewYearsDay={isNewYearsDay(seasonalDate)}
        />
      )}

      {/* November Storybook Woodland Backdrop (behind photos) */}
      {autumnScene && (
        <WoodlandBackdrop
          phase={phase}
          kind={kind}
          quality={quality}
          paused={!!skyState.paused}
          frosty={isFrostyWoodland(seasonalDate, phase, kind, weatherMeta.tempF)}
        />
      )}

      {/* String lights along the top sky background (behind photos & decorations, Dec 1-25) */}
      {isChristmasSeason(seasonalDate) && <MemoStringLights animate={quality !== 'low' && !skyState.paused} />}

      {/* Diwali Marigold & Mango Leaf Toran banner along the top (starts Nov 6 6pm through Nov 8 or ?holiday=diwali) */}
      {isDiwaliSeason(seasonalDate) && (
        <MemoDiwaliMarigoldBanner phase={phase} quality={quality} paused={skyState.paused} />
      )}

      {/* Background delights & distant bats (flying behind photos) */}
      <canvas ref={bgFxRef} className={`absolute inset-0 w-full h-full pointer-events-none ${thanksgivingExpress || winterVillage || laNewYear ? 'hidden' : ''}`} />

      {/* Photos. Plain sync presence: every layer here is already absolutely
          positioned, so popLayout's layout projection was measuring for
          nothing on every frame. */}
      <AnimatePresence>
        {showPhotos && activeSlide && <motion.div
          key={activeSlide.id}
          className={`absolute inset-0 pointer-events-none flex items-center justify-center ${
            thanksgivingExpress || winterVillage || laNewYear
              ? 'gap-8 px-10 pt-[4vh] pb-[24vh]'
              : 'gap-12 p-10'
          }`}
          animate={{ zIndex: 10 }}
          exit={{ zIndex: 5 }}
        >
          {items.map((item, idx) => (
            <MemoPhotoRig
              key={item.url}
              item={item}
              phase={phase}
              kind={kind}
              index={currentIdx}
              pair={pair}
              pairIdx={idx}
              quality={quality}
              videoActive={activeVideoSlot === idx}
              seasonalDate={seasonalDate}
              compactStage={winterVillage || laNewYear}
              onOpenVideo={setSelectedVideo}
            />
          ))}
        </motion.div>}
      </AnimatePresence>

      {/* Weather + delights (rain, snow, fireflies, birds — in front of photos) */}
      <canvas
        ref={fxRef}
        className={`absolute inset-0 w-full h-full pointer-events-none ${fxHidden ? 'hidden' : ''}`}
        style={{ zIndex: isDiwaliSeason(seasonalDate) ? 26 : 20 }}
      />

      {/* October daytime seasonal delights: pumpkin patch & sunflowers in FOREGROUND */}
      {isOctober(seasonalDate) && (phase === 'day' || phase === 'dawn') && (
        <MemoDaytimePumpkinPatch isBirthday={isSwaraBirthday(seasonalDate)} />
      )}

      {/* October dusk/night spooky delights: graveyard & skeletons in FOREGROUND (photos float up from behind) */}
      {isOctober(seasonalDate) && (phase === 'dusk' || phase === 'night') && (
        <MemoSpookyGraveyard isBirthday={isSwaraBirthday(seasonalDate)} />
      )}

      {/* Diwali Temple & Ghat skyline in FOREGROUND (Nov 6 6pm through Nov 8 or ?holiday=diwali) */}
      {isDiwaliSeason(seasonalDate) && !autumnScene && (
        <MemoDiwaliHorizon
          phase={phase}
          quality={quality}
          paused={!!skyState.paused || photoEntering}
        />
      )}

      {/* November Storybook Woodland Stage in FOREGROUND (framing trunks, critters, weather) */}
      {autumnScene && (
        <WoodlandStage
          phase={phase}
          kind={kind}
          date={seasonalDate}
          quality={quality}
          paused={!!skyState.paused}
          frosty={isFrostyWoodland(seasonalDate, phase, kind, weatherMeta.tempF)}
          windy={isWindyWoodland(kind, weatherMeta.windSpeed)}
          notes={gratitudeNotes}
          onInteract={handleBalloonPop}
        />
      )}

      {/* Swara's Birthday daytime delights: party streamers & sunglasses-wearing acrobatic spiders */}
      {isSwaraBirthday(seasonalDate) && (phase === 'day' || phase === 'dawn') && (
        <MemoDaytimePartyBuntingAndSpiders isBirthday={true} />
      )}

      {/* October dusk/night spooky delights: webs & spiders dangling in FRONT of photos */}
      {isOctober(seasonalDate) && (phase === 'dusk' || phase === 'night') && (
        <MemoSpookyWebsAndSpiders isBirthday={isSwaraBirthday(seasonalDate)} />
      )}

      {/* October Spooky Delight: Dancing and running away skeleton */}
      {isOctober(seasonalDate) && <MemoDancingSkeleton seasonalDate={seasonalDate} />}

      {/* Swara's Birthday Delights (Oct 31): Interactive Tap-to-Pop Floating Birthday Balloons */}
      {(isSwaraBirthday(seasonalDate) || Boolean(getQueryParam('balloons'))) && (
        <MemoFloatingBirthdayBalloons onPop={handleBalloonPop} />
      )}

      {/* Swara's Birthday Parade (Oct 31 or ?parade=1): Puppy & Kitten Birthday Parade */}
      {(isSwaraBirthday(seasonalDate) || Boolean(getQueryParam('parade'))) && <MemoBirthdayParade />}

      {/* Swara's Grand Birthday Fanfare & Confetti Blast is handled globally in App.tsx */}

      {/* Holiday Delights (Scout Elf visits Dec 1–24; tired / off-duty elves Dec 25–30) */}
      {isElfSeason(seasonalDate) && !isNewYearSeason(seasonalDate) && (
        <MemoRunningElf
          isChristmasDay={isOffDutyElfPeriod(
            seasonalDate,
            (() => {
              const raw = getQueryParam('decday')
              return raw !== null && raw !== '' ? Number(raw) : null
            })(),
            getHolidayOverride(),
          )}
        />
      )}

      {/* Indian Festive & Diwali Delights: Regal Strutting & Displaying Peacock */}
      {!skyState.paused && (isDiwaliSeason(seasonalDate) || getQueryParam('peacock') !== null) && (
        <MemoPeacock quality={quality} paused={!!skyState.paused || photoEntering} />
      )}

      {/* Bottom right controls & Now Playing dock */}
      <div className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-[110] flex flex-col items-end gap-3 pointer-events-none">
        {/* Slideshow Controls (positioned above Now Playing when active) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex gap-2 pointer-events-auto"
        >
          <button
            aria-label="Previous slide"
            disabled={slides.length < 2}
            onClick={(e) => {
              e.stopPropagation()
              setCurrentIdx((i) => (i - 1 + slides.length) % slides.length)
            }}
            className="p-3 rounded-full bg-black/60 hover:bg-black/75 active:scale-95 text-white transition cursor-pointer"
          >
            <Icon name="skip_previous" />
          </button>
          <button
            aria-label={showPhotos ? 'Hide photos' : 'Show photos'}
            title={showPhotos ? 'Hide photos' : 'Show photos'}
            onClick={(e) => {
              e.stopPropagation()
              setShowPhotos((value) => !value)
            }}
            className={`p-3 rounded-full active:scale-95 text-white transition cursor-pointer ${
              showPhotos
                ? 'bg-black/60 hover:bg-black/75'
                : 'bg-amber-600/75 hover:bg-amber-600/90 ring-1 ring-amber-300/60'
            }`}
          >
            <Icon name={showPhotos ? 'image' : 'hide_image'} />
          </button>
          <button
            aria-label="Next slide"
            disabled={slides.length < 2}
            onClick={(e) => {
              e.stopPropagation()
              setCurrentIdx((i) => (i + 1) % slides.length)
            }}
            className="p-3 rounded-full bg-black/60 hover:bg-black/75 active:scale-95 text-white transition cursor-pointer"
          >
            <Icon name="skip_next" />
          </button>
        </div>

        {/* Now Playing MiniPlayerBar */}
        {currentTrack && (
          <MiniPlayerBar
            docked
            currentTrack={currentTrack}
            isPlaying={Boolean(isPlaying)}
            durationSeconds={durationSeconds ?? 0}
            onTogglePlay={onTogglePlay ?? (() => {})}
            onNextTrack={onNextTrack ?? (() => {})}
            onPrevTrack={onPrevTrack ?? (() => {})}
            onSeek={onSeek ?? (() => {})}
            onOpenFullPlayer={onOpenFullPlayer ?? onDismiss}
            onClose={onClose}
            slideshowMode
            className="pointer-events-auto shrink-0"
          />
        )}
      </div>

      {selectedVideo && (
        <div
          className="fixed inset-0 z-[130] bg-black flex items-center justify-center cursor-default"
          onClick={(e) => {
            e.stopPropagation()
            setSelectedVideo(null)
          }}
        >
          {!playerReady && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 pointer-events-none">
              <div className="h-10 w-10 rounded-full border-2 border-white/25 border-t-white animate-spin" />
              <span className="text-white/60 text-sm tracking-wide">Loading video…</span>
            </div>
          )}
          <video
            key={selectedVideo}
            ref={playerRef}
            src={selectedVideo}
            controls
            autoPlay
            playsInline
            preload="auto"
            onCanPlay={() => setPlayerReady(true)}
            onLoadedData={() => setPlayerReady(true)}
            onPlaying={() => setPlayerReady(true)}
            className="max-h-[92vh] max-w-[92vw] object-contain rounded-2xl shadow-2xl border border-white/10"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            className="absolute top-6 right-6 z-[140] p-3 rounded-full bg-neutral-900/80 hover:bg-neutral-800 text-white border border-white/10 shadow-lg cursor-pointer flex items-center justify-center"
            onClick={(e) => {
              e.stopPropagation()
              setSelectedVideo(null)
            }}
          >
            <Icon name="close" className="text-xl" />
          </button>
        </div>
      )}

      {!thanksgivingExpress && !winterVillage && !laNewYear && (
        <div className="absolute bottom-6 left-6 text-white/35 text-xs font-light tracking-wider z-30 pointer-events-none">
          Tap screen to return
        </div>
      )}
    </div>
  )
}
