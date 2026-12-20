import { useEffect, useRef, useState } from 'react'
import {
  formatFullScreenClockParts,
  getClockHandAngles,
} from '../lib/schoolMorningClock'
import {
  generateClockQuizQuestion,
  getNextClockDialMode,
  getQuizHandAngles,
  type ClockDialMode,
  type ClockQuizDifficulty,
  type ClockQuizQuestion,
} from '../lib/clockQuiz'
import { fireTabletConfetti } from '../lib/confettiEngine'
import { useTimer } from '../context/TimerContext'

interface FullScreenClockProps {
  now: Date
  onDismiss: () => void
}

type ThemeName = 'material' | 'woodland' | 'glass'

interface ClockPalette {
  dialTop: string
  dialMid: string
  dialEdge: string
  dialGrain: string
  bezelHi: string
  bezelMid: string
  bezelLo: string
  bezelInnerRadius: number
  bezelChamfer: string
  rimStroke: string
  onSurface: string
  outline: string
  minuteAccent: string
  hourLit: string
  hourBase: string
  hourShade: string
  hourWall: string
  hourRidge: string
  minLit: string
  minBase: string
  minShade: string
  minWall: string
  minRidge: string
  secLit: string
  secBase: string
  secShade: string
  secWall: string
  capHi: string
  capMid: string
  capLo: string
  capCore: string
  shadowSoft: number
  shadowMid: number
  shadowCore: number
  aoAlpha: number
  dialShadow: string
  isWood: boolean
  isGlass: boolean
  glassGlintHi: string
  glassGlintMid: string
}

const CLOCK_PALETTES: Record<`${ThemeName}-${'light' | 'dark'}`, ClockPalette> = {
  'material-light': {
    dialTop: '#fbf6e9',
    dialMid: '#f4ecda',
    dialEdge: '#e2d6bc',
    dialGrain: '#b8a382',
    bezelHi: '#e9dec8',
    bezelMid: '#c9b594',
    bezelLo: '#8e7655',
    bezelInnerRadius: 211.5,
    bezelChamfer: '#b59e7c',
    rimStroke: '#b59e7c',
    onSurface: '#2a2619',
    outline: '#97907a',
    minuteAccent: '#00796b',
    hourLit: '#5c4936',
    hourBase: '#3e3022',
    hourShade: '#281e15',
    hourWall: '#1a130d',
    hourRidge: 'rgba(255, 240, 218, 0.22)',
    minLit: '#2a9b8c',
    minBase: '#137366',
    minShade: '#0b4f46',
    minWall: '#073832',
    minRidge: 'rgba(220, 255, 248, 0.28)',
    secLit: '#e85862',
    secBase: '#cc3640',
    secShade: '#96222a',
    secWall: '#6b171d',
    capHi: '#3aa899',
    capMid: '#16786b',
    capLo: '#0a463e',
    capCore: '#241b12',
    shadowSoft: 0.048,
    shadowMid: 0.082,
    shadowCore: 0.135,
    aoAlpha: 0.26,
    dialShadow: '0 22px 54px rgba(58, 44, 24, 0.18), 0 6px 18px rgba(58, 44, 24, 0.11)',
    isWood: false,
    isGlass: false,
    glassGlintHi: 'rgba(255, 255, 255, 0)',
    glassGlintMid: 'rgba(255, 255, 255, 0)',
  },
  'material-dark': {
    dialTop: '#232c26',
    dialMid: '#1b221e',
    dialEdge: '#111714',
    dialGrain: '#49594f',
    bezelHi: '#48544a',
    bezelMid: '#2b352e',
    bezelLo: '#101613',
    bezelInnerRadius: 211.5,
    bezelChamfer: '#37443c',
    rimStroke: '#37443c',
    onSurface: '#dfe5df',
    outline: '#75847b',
    minuteAccent: '#62dbc4',
    hourLit: '#f4efe3',
    hourBase: '#dfd7c7',
    hourShade: '#b4a995',
    hourWall: '#7b7263',
    hourRidge: 'rgba(255, 252, 244, 0.36)',
    minLit: '#89e0ce',
    minBase: '#58bfa9',
    minShade: '#308775',
    minWall: '#1c584c',
    minRidge: 'rgba(226, 255, 248, 0.34)',
    secLit: '#f27482',
    secBase: '#dc4b5d',
    secShade: '#9b2636',
    secWall: '#6b1623',
    capHi: '#8ae2d0',
    capMid: '#4fb39e',
    capLo: '#1d574c',
    capCore: '#121a16',
    shadowSoft: 0.12,
    shadowMid: 0.19,
    shadowCore: 0.3,
    aoAlpha: 0.54,
    dialShadow: '0 26px 64px rgba(0, 0, 0, 0.62), 0 6px 20px rgba(0, 0, 0, 0.45)',
    isWood: false,
    isGlass: false,
    glassGlintHi: 'rgba(255, 255, 255, 0)',
    glassGlintMid: 'rgba(255, 255, 255, 0)',
  },
  'woodland-light': {
    // Thicker natural White Oak frame + smooth pale birch dial
    dialTop: '#faf5eb',
    dialMid: '#f1e8d9',
    dialEdge: '#dfd0ba',
    dialGrain: '#b89872',
    bezelHi: '#f3e7d3',
    bezelMid: '#d8c09c',
    bezelLo: '#9d7f57',
    bezelInnerRadius: 204.5,
    bezelChamfer: '#bfa37b',
    rimStroke: '#b2946d',
    onSurface: '#3e2723',
    outline: '#8d6e63',
    minuteAccent: '#c86428',
    hourLit: '#6d4736',
    hourBase: '#4a2e22',
    hourShade: '#301c14',
    hourWall: '#1f110b',
    hourRidge: 'rgba(255, 232, 208, 0.24)',
    minLit: '#de7e42',
    minBase: '#bc5d24',
    minShade: '#863c12',
    minWall: '#5b2609',
    minRidge: 'rgba(255, 234, 208, 0.30)',
    secLit: '#e6555e',
    secBase: '#c7323c',
    secShade: '#8f1d26',
    secWall: '#631218',
    capHi: '#e49158',
    capMid: '#bc5d24',
    capLo: '#662a0a',
    capCore: '#2c1810',
    shadowSoft: 0.052,
    shadowMid: 0.088,
    shadowCore: 0.145,
    aoAlpha: 0.28,
    dialShadow: '0 22px 54px rgba(62, 39, 25, 0.20), 0 6px 18px rgba(62, 39, 25, 0.12)',
    isWood: true,
    isGlass: false,
    glassGlintHi: 'rgba(255, 255, 255, 0)',
    glassGlintMid: 'rgba(255, 255, 255, 0)',
  },
  'woodland-dark': {
    // Thicker oiled American Walnut frame + smooth deep walnut dial
    dialTop: '#362922',
    dialMid: '#2a1f1a',
    dialEdge: '#1b1410',
    dialGrain: '#695042',
    bezelHi: '#7d563e',
    bezelMid: '#4f3323',
    bezelLo: '#1f130c',
    bezelInnerRadius: 204.5,
    bezelChamfer: '#62422e',
    rimStroke: '#382418',
    onSurface: '#efebe9',
    outline: '#a1887f',
    minuteAccent: '#e88c4a',
    hourLit: '#f8efe2',
    hourBase: '#e7d8c3',
    hourShade: '#bfa98e',
    hourWall: '#7e6b56',
    hourRidge: 'rgba(255, 250, 240, 0.38)',
    minLit: '#f4a466',
    minBase: '#d97c3a',
    minShade: '#9e4f1c',
    minWall: '#68310e',
    minRidge: 'rgba(255, 232, 206, 0.34)',
    secLit: '#f2727e',
    secBase: '#dc4856',
    secShade: '#9c2430',
    secWall: '#6b151f',
    capHi: '#f5ae76',
    capMid: '#d67a39',
    capLo: '#703410',
    capCore: '#1d1410',
    shadowSoft: 0.13,
    shadowMid: 0.21,
    shadowCore: 0.33,
    aoAlpha: 0.58,
    dialShadow: '0 26px 64px rgba(0, 0, 0, 0.68), 0 6px 20px rgba(0, 0, 0, 0.50)',
    isWood: true,
    isGlass: false,
    glassGlintHi: 'rgba(255, 255, 255, 0)',
    glassGlintMid: 'rgba(255, 255, 255, 0)',
  },
  'glass-light': {
    dialTop: 'rgba(255, 255, 255, 0.78)',
    dialMid: 'rgba(236, 246, 255, 0.64)',
    dialEdge: 'rgba(196, 220, 244, 0.72)',
    dialGrain: '#ffffff',
    bezelHi: 'rgba(255, 255, 255, 0.96)',
    bezelMid: 'rgba(196, 222, 246, 0.72)',
    bezelLo: 'rgba(112, 154, 194, 0.78)',
    bezelInnerRadius: 211.5,
    bezelChamfer: 'rgba(255, 255, 255, 0.82)',
    rimStroke: 'rgba(255, 255, 255, 0.82)',
    onSurface: '#16283a',
    outline: '#7e94a8',
    minuteAccent: '#007aff',
    hourLit: '#527ea8',
    hourBase: '#1f4264',
    hourShade: '#0e253b',
    hourWall: '#0a1b2c',
    hourRidge: 'rgba(236, 248, 255, 0.72)',
    minLit: '#7ec4ff',
    minBase: '#147ef2',
    minShade: '#004ea8',
    minWall: '#003575',
    minRidge: 'rgba(235, 248, 255, 0.82)',
    secLit: '#ff7e95',
    secBase: '#e62e4d',
    secShade: '#a1142c',
    secWall: '#730b1d',
    capHi: '#a6d8ff',
    capMid: '#1c82f2',
    capLo: '#0a4287',
    capCore: '#0e2238',
    shadowSoft: 0.045,
    shadowMid: 0.08,
    shadowCore: 0.13,
    aoAlpha: 0.24,
    dialShadow:
      '0 24px 58px rgba(22, 58, 96, 0.20), 0 6px 18px rgba(22, 58, 96, 0.12), inset 0 1px 1px rgba(255, 255, 255, 0.85)',
    isWood: false,
    isGlass: true,
    glassGlintHi: 'rgba(255, 255, 255, 0.56)',
    glassGlintMid: 'rgba(255, 255, 255, 0.16)',
  },
  'glass-dark': {
    dialTop: 'rgba(44, 68, 98, 0.68)',
    dialMid: 'rgba(22, 36, 56, 0.62)',
    dialEdge: 'rgba(10, 18, 32, 0.78)',
    dialGrain: '#ffffff',
    bezelHi: 'rgba(164, 206, 250, 0.62)',
    bezelMid: 'rgba(62, 92, 128, 0.54)',
    bezelLo: 'rgba(12, 22, 38, 0.82)',
    bezelInnerRadius: 211.5,
    bezelChamfer: 'rgba(186, 220, 255, 0.34)',
    rimStroke: 'rgba(186, 220, 255, 0.34)',
    onSurface: '#e2eaf4',
    outline: '#7590ab',
    minuteAccent: '#64b1ff',
    hourLit: '#ffffff',
    hourBase: '#c6dcf2',
    hourShade: '#7ca0c4',
    hourWall: '#48698a',
    hourRidge: 'rgba(255, 255, 255, 0.88)',
    minLit: '#b8e0ff',
    minBase: '#4fa8ff',
    minShade: '#1a64ba',
    minWall: '#0f3f7a',
    minRidge: 'rgba(240, 250, 255, 0.90)',
    secLit: '#ff8ca0',
    secBase: '#f43f5e',
    secShade: '#9f1239',
    secWall: '#6b0c27',
    capHi: '#c4e4ff',
    capMid: '#4ea6ff',
    capLo: '#124482',
    capCore: '#07101e',
    shadowSoft: 0.13,
    shadowMid: 0.2,
    shadowCore: 0.32,
    aoAlpha: 0.56,
    dialShadow: '0 28px 68px rgba(0, 0, 0, 0.68), 0 6px 22px rgba(24, 96, 184, 0.22)',
    isWood: false,
    isGlass: true,
    glassGlintHi: 'rgba(210, 236, 255, 0.24)',
    glassGlintMid: 'rgba(180, 220, 255, 0.06)',
  },
}

function readActivePaletteKey(): `${ThemeName}-${'light' | 'dark'}` {
  if (typeof document === 'undefined') return 'material-light'
  const root = document.documentElement
  const rawTheme = root.dataset.theme
  const theme: ThemeName =
    rawTheme === 'woodland' || rawTheme === 'glass' ? rawTheme : 'material'
  const mode = root.classList.contains('dark') ? 'dark' : 'light'
  return `${theme}-${mode}`
}

const DIAL_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const isHour = idx % 5 === 0
  const isCardinal = idx % 15 === 0
  return { idx, angle: idx * 6, isHour, isCardinal }
})

const CLOCK_CENTER = 220

const DIAL_NUMBERS = Array.from({ length: 12 }, (_, idx) => {
  const hour = idx === 0 ? 12 : idx
  const minute = idx * 5
  const angleRad = ((idx * 30 - 90) * Math.PI) / 180
  const hourRadius = 183
  const minuteRadius = 124
  return {
    hour,
    minute,
    hourX: +(CLOCK_CENTER + hourRadius * Math.cos(angleRad)).toFixed(2),
    hourY: +(CLOCK_CENTER + hourRadius * Math.sin(angleRad)).toFixed(2),
    minX: +(CLOCK_CENTER + minuteRadius * Math.cos(angleRad)).toFixed(2),
    minY: +(CLOCK_CENTER + minuteRadius * Math.sin(angleRad)).toFixed(2),
  }
})

/**
 * Clean full-screen analog + digital clock & today's date shown on school
 * mornings (6:00 AM - 8:00 AM) and weekday evenings (7:00 PM - 8:00 PM) when
 * no timer is active. Resolves concrete SVG colors in JS (avoiding CSS vars in
 * SVG gradients/opacities) so Android WebView / Skia renders with zero artifacts.
 */
function playQuizTone(correct: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes = correct ? [523.25, 659.25, 783.99] : [260, 210]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = correct ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.08)
      gain.gain.setValueAtTime(0.001, now + idx * 0.08)
      gain.gain.linearRampToValueAtTime(0.12, now + idx * 0.08 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now + idx * 0.08)
      osc.stop(now + idx * 0.08 + 0.24)
    })
  } catch {
    // Audio optional
  }
}

export default function FullScreenClock({ now, onDismiss }: FullScreenClockProps) {
  const [liveNow, setLiveNow] = useState<Date>(() => new Date())
  const [paletteKey, setPaletteKey] = useState<`${ThemeName}-${'light' | 'dark'}`>(
    readActivePaletteKey,
  )
  const [dialMode, setDialMode] = useState<ClockDialMode>('full')
  const [quizMode, setQuizMode] = useState(false)
  const [quizDifficulty, setQuizDifficulty] = useState<ClockQuizDifficulty>('normal')
  const [quizPeekNumbers, setQuizPeekNumbers] = useState(false)
  const [question, setQuestion] = useState<ClockQuizQuestion>(() => generateClockQuizQuestion())
  const [wrongChoices, setWrongChoices] = useState<string[]>([])
  const [solved, setSolved] = useState(false)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const nextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  let timerCtx: ReturnType<typeof useTimer> | null = null
  try {
    timerCtx = useTimer()
  } catch {
    // Graceful fallback if rendered outside TimerProvider
  }
  const isCreateModalOpen = Boolean(timerCtx?.isCreateModalOpen)

  // Observe <html> theme & dark-mode class changes reactively
  useEffect(() => {
    const sync = () => setPaletteKey(readActivePaletteKey())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      if (nextTimerRef.current) clearTimeout(nextTimerRef.current)
    }
  }, [])

  const handleOpenTimer = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (quizMode) return
    if (timerCtx) {
      timerCtx.openCreateModal()
    } else {
      window.dispatchEvent(new CustomEvent('open-create-timer'))
    }
  }

  const handleCycleDialMode = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDialMode((prev) => getNextClockDialMode(prev))
  }

  const loadNextQuestion = (
    prevAnswer?: string,
    difficulty: ClockQuizDifficulty = quizDifficulty,
  ) => {
    if (nextTimerRef.current) {
      clearTimeout(nextTimerRef.current)
      nextTimerRef.current = null
    }
    setQuestion(generateClockQuizQuestion(Math.random, prevAnswer, difficulty))
    setWrongChoices([])
    setSolved(false)
    setQuizPeekNumbers(false)
  }

  const handleStartQuiz = (
    e: React.MouseEvent,
    difficulty: ClockQuizDifficulty = quizDifficulty,
  ) => {
    e.stopPropagation()
    setQuizMode(true)
    setQuizDifficulty(difficulty)
    setDialMode('full')
    setScore(0)
    setStreak(0)
    loadNextQuestion(undefined, difficulty)
  }

  const handleSwitchDifficulty = (
    e: React.MouseEvent,
    nextDifficulty: ClockQuizDifficulty,
  ) => {
    e.stopPropagation()
    if (nextDifficulty === quizDifficulty) return
    setQuizDifficulty(nextDifficulty)
    loadNextQuestion(question.answer, nextDifficulty)
  }

  const handleExitQuiz = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (nextTimerRef.current) {
      clearTimeout(nextTimerRef.current)
      nextTimerRef.current = null
    }
    setQuizMode(false)
    setQuizPeekNumbers(false)
  }

  const handleSelectOption = (e: React.MouseEvent, option: string) => {
    e.stopPropagation()
    if (solved || wrongChoices.includes(option)) return

    if (option === question.answer) {
      setSolved(true)
      setScore((s) => s + 1)
      setStreak((st) => st + 1)
      playQuizTone(true)
      fireTabletConfetti({
        particleCount: 45,
        spread: 75,
        origin: { x: 0.72, y: 0.52 },
        colors: ['#34d399', '#fde047', '#38bdf8', '#fb923c'],
      })
      nextTimerRef.current = setTimeout(() => {
        loadNextQuestion(question.answer)
      }, 1450)
    } else {
      setWrongChoices((prev) => [...prev, option])
      setStreak(0)
      playQuizTone(false)
    }
  }

  // Keep the second hand ticking once per second aligned to the second boundary,
  // pausing cleanly whenever the document is hidden.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      if (document.hidden) return
      const d = new Date()
      setLiveNow(d)
      timer = setTimeout(schedule, 1000 - (d.getTime() % 1000) + 15)
    }
    schedule()
    const onVis = () => {
      if (timer) clearTimeout(timer)
      if (!document.hidden) schedule()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [now])

  const { timeText, periodText, dateText } = formatFullScreenClockParts(liveNow)
  const liveAngles = getClockHandAngles(liveNow)
  const quizAngles = getQuizHandAngles(question.hour, question.minute)
  const { hourDeg, minuteDeg, secondDeg } = quizMode ? quizAngles : liveAngles
  const activeDialMode: ClockDialMode = quizMode
    ? quizPeekNumbers
      ? 'full'
      : quizDifficulty === 'extra-hard'
        ? 'blank'
        : quizDifficulty === 'hard'
          ? 'cardinal-only'
          : 'no-numbers'
    : dialMode
  const hideDigital = dialMode !== 'full'
  const showSecondHand = !quizMode
  const palette = CLOCK_PALETTES[paletteKey]

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isCreateModalOpen) return
      if (e.key === 'Escape') {
        if (quizMode) {
          setQuizMode(false)
          return
        }
        onDismiss()
      } else if (!quizMode && (e.key === ' ' || e.key === 'Enter')) {
        onDismiss()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onDismiss, isCreateModalOpen, quizMode])

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={
        quizMode
          ? 'Analog clock quiz mode'
          : `Current time ${timeText} ${periodText}, ${dateText}. Tap clock to set a timer, tap digital time to hide numbers, or tap background to return to dashboard.`
      }
      onClick={() => {
        if (!quizMode) onDismiss()
      }}
      className="fixed inset-0 z-[90] flex flex-col md:flex-row items-center justify-center md:justify-evenly gap-6 md:gap-8 bg-transparent text-[var(--on-surface)] select-none px-5 py-6 md:px-10 overflow-hidden transition-colors duration-300"
    >
      {/* Left: 3D Layered Analog Clock (tap to set a timer when not in quiz mode) */}
      <button
        type="button"
        onClick={handleOpenTimer}
        title={quizMode ? 'Read the analog clock!' : 'Click to set a timer'}
        aria-label={quizMode ? 'Quiz analog clock' : 'Open timer'}
        className={`shrink-0 flex items-center justify-center w-[min(74vw,42vh)] h-[min(74vw,42vh)] md:w-[min(44vw,85vh)] md:h-[min(44vw,85vh)] rounded-full transition-transform duration-200 focus:outline-none ${
          quizMode ? 'cursor-default' : 'cursor-pointer hover:scale-[1.015] active:scale-[0.985]'
        }`}
        style={{
          boxShadow: palette.dialShadow,
          transform: 'translateZ(0)',
        }}
      >
        <svg
          viewBox="0 0 440 440"
          className="w-full h-full block overflow-hidden rounded-full"
          shapeRendering="geometricPrecision"
          aria-hidden="true"
        >
          <ClockFace
            hourDeg={hourDeg}
            minuteDeg={minuteDeg}
            secondDeg={secondDeg}
            p={palette}
            paletteKey={paletteKey}
            dialMode={activeDialMode}
            showSecondHand={showSecondHand}
          />
        </svg>
      </button>

      {/* Right: Live Digital Time + Date + Quiz Mode button, OR Interactive Multiple-Choice Quiz */}
      {quizMode ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-col items-center justify-center text-center w-full max-w-[540px] gap-4 md:gap-5 px-2"
        >
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <div
              role="group"
              aria-label="Quiz difficulty"
              className="inline-flex items-center rounded-full p-1"
              style={{
                background: 'var(--sc-high)',
                border: '1px solid var(--outline-var)',
              }}
            >
              <button
                type="button"
                onClick={(e) => handleSwitchDifficulty(e, 'normal')}
                className="px-3.5 py-1 rounded-full text-sm md:text-base font-bold cursor-pointer transition-all"
                style={
                  quizDifficulty === 'normal'
                    ? {
                        background: 'var(--primary)',
                        color: 'var(--on-primary)',
                      }
                    : {
                        background: 'transparent',
                        color: 'var(--on-surface-var)',
                      }
                }
              >
                Normal
              </button>
              <button
                type="button"
                onClick={(e) => handleSwitchDifficulty(e, 'hard')}
                className="px-3.5 py-1 rounded-full text-sm md:text-base font-bold cursor-pointer transition-all"
                style={
                  quizDifficulty === 'hard'
                    ? {
                        background: 'var(--primary)',
                        color: 'var(--on-primary)',
                      }
                    : {
                        background: 'transparent',
                        color: 'var(--on-surface-var)',
                      }
                }
              >
                🔥 Hard
              </button>
              <button
                type="button"
                onClick={(e) => handleSwitchDifficulty(e, 'extra-hard')}
                className="px-3.5 py-1 rounded-full text-sm md:text-base font-bold cursor-pointer transition-all"
                style={
                  quizDifficulty === 'extra-hard'
                    ? {
                        background: 'var(--primary)',
                        color: 'var(--on-primary)',
                      }
                    : {
                        background: 'transparent',
                        color: 'var(--on-surface-var)',
                      }
                }
              >
                ⚡ Extra Hard
              </button>
            </div>
            <span
              className="px-4 py-1.5 rounded-full text-sm md:text-base font-bold"
              style={{
                background: 'var(--sc-high)',
                color: 'var(--on-surface)',
              }}
            >
              ⭐ Score: {score}
            </span>
            {streak > 0 && (
              <span
                className="px-4 py-1.5 rounded-full text-sm md:text-base font-bold"
                style={{
                  background: 'var(--tertiary-container)',
                  color: 'var(--on-tertiary-container)',
                }}
              >
                🔥 Streak: {streak}
              </span>
            )}
          </div>

          <h2
            className="font-extrabold tracking-tight text-[var(--on-surface)]"
            style={{ fontSize: 'clamp(1.8rem, min(4vw, 6.2vh), 3.2rem)' }}
          >
            {solved ? 'Spot on! 🎉' : 'What time is it?'}
          </h2>

          <div className="grid grid-cols-2 gap-3.5 md:gap-4 w-full">
            {question.options.map((opt) => {
              const isCorrectChoice = solved && opt === question.answer
              const isWrongChoice = wrongChoices.includes(opt)
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={solved || isWrongChoice}
                  onClick={(e) => handleSelectOption(e, opt)}
                  className={`rounded-3xl py-5 md:py-6 px-4 font-extrabold tabular-nums tracking-tight transition-all duration-200 cursor-pointer focus:outline-none ${
                    isCorrectChoice
                      ? 'scale-[1.03] bg-emerald-500 text-white shadow-lg ring-4 ring-emerald-300/60'
                      : isWrongChoice
                        ? 'opacity-40 bg-rose-500/20 text-rose-500 line-through cursor-not-allowed'
                        : 'hover:scale-[1.02] active:scale-[0.97]'
                  }`}
                  style={
                    isCorrectChoice || isWrongChoice
                      ? { fontSize: 'clamp(1.75rem, min(4.2vw, 7vh), 3.4rem)' }
                      : {
                          fontSize: 'clamp(1.75rem, min(4.2vw, 7vh), 3.4rem)',
                          background: 'var(--sc-lowest)',
                          color: 'var(--on-surface)',
                          border: '2px solid var(--outline-var)',
                          boxShadow: 'var(--shadow-1)',
                        }
                  }
                >
                  {opt}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setQuizPeekNumbers((v) => !v)
              }}
              className="px-4 py-2.5 rounded-full text-sm md:text-base font-bold cursor-pointer transition-transform active:scale-95"
              style={{
                background: quizPeekNumbers ? 'var(--primary-container)' : 'var(--sc)',
                color: quizPeekNumbers ? 'var(--on-primary-container)' : 'var(--on-surface-var)',
                border: '1px solid var(--outline-var)',
              }}
            >
              {quizPeekNumbers ? '🙈 Hide Numbers' : '💡 Peek Numbers'}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                loadNextQuestion(question.answer)
              }}
              className="px-5 py-2.5 rounded-full text-sm md:text-base font-bold cursor-pointer transition-transform active:scale-95"
              style={{
                background: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              Next Time →
            </button>

            <button
              type="button"
              onClick={handleExitQuiz}
              className="px-4 py-2.5 rounded-full text-sm md:text-base font-bold cursor-pointer transition-transform active:scale-95"
              style={{
                background: 'var(--sc)',
                color: 'var(--on-surface-var)',
                border: '1px solid var(--outline-var)',
              }}
            >
              ✕ Back to Clock
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center text-center min-w-0 max-w-full">
          <button
            type="button"
            onClick={handleCycleDialMode}
            title={
              dialMode === 'full'
                ? 'Tap to hide digital time and clock numbers'
                : dialMode === 'no-numbers'
                  ? 'Tap again to keep only 12, 3, 6, and 9 ticks'
                  : 'Tap to reveal digital time, numbers, and all ticks'
            }
            aria-label={
              dialMode === 'full'
                ? `Current time ${timeText} ${periodText}. Tap to hide digital time and clock numbers.`
                : dialMode === 'no-numbers'
                  ? 'Numbers hidden. Tap to remove ticks except 12, 3, 6, and 9.'
                  : 'Only 12, 3, 6, and 9 ticks shown. Tap to restore full clock.'
            }
            className={`flex items-baseline justify-center gap-2 sm:gap-3.5 whitespace-nowrap cursor-pointer rounded-3xl px-3 py-1 transition-all duration-300 focus:outline-none ${
              hideDigital
                ? 'opacity-0 hover:opacity-15'
                : 'opacity-100 hover:scale-[1.02] active:scale-[0.98]'
            }`}
          >
            <span
              className="font-extrabold tabular-nums tracking-[-0.03em] leading-[0.95] text-[var(--on-surface)]"
              style={{ fontSize: 'clamp(4rem, min(13.5vw, 25vh), 18rem)' }}
            >
              {timeText}
            </span>
            {periodText && (
              <span
                className="font-extrabold tracking-[0.04em] uppercase leading-none"
                style={{
                  fontSize: 'clamp(1.6rem, min(4vw, 7.5vh), 5.25rem)',
                  color: palette.minuteAccent,
                }}
              >
                {periodText}
              </span>
            )}
          </button>

          <div
            onClick={hideDigital ? handleCycleDialMode : undefined}
            className={`mt-5 md:mt-8 font-semibold tracking-tight leading-tight text-[var(--on-surface-var)] max-w-full ${
              hideDigital ? 'cursor-pointer' : ''
            }`}
            style={{ fontSize: 'clamp(1.45rem, min(3.4vw, 6.4vh), 4.5rem)' }}
          >
            {dateText}
          </div>

          <button
            type="button"
            onClick={(e) => handleStartQuiz(e, 'normal')}
            className="mt-6 md:mt-8 inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-base md:text-lg font-bold cursor-pointer transition-all duration-200 hover:scale-[1.04] active:scale-[0.96] focus:outline-none"
            style={{
              background: 'var(--sc)',
              color: 'var(--on-surface)',
              border: '1px solid var(--outline-var)',
              boxShadow: 'var(--shadow-1)',
            }}
          >
            <span>🎯</span>
            <span>Quiz Mode</span>
          </button>
        </div>
      )}
    </div>
  )
}

function ClockFace({
  hourDeg,
  minuteDeg,
  secondDeg,
  p,
  paletteKey,
  dialMode,
  showSecondHand,
}: {
  hourDeg: number
  minuteDeg: number
  secondDeg: number
  p: ClockPalette
  paletteKey: string
  dialMode: ClockDialMode
  showSecondHand: boolean
}) {
  const showNumbers = dialMode === 'full'
  const visibleTicks =
    dialMode === 'blank'
      ? []
      : dialMode === 'cardinal-only'
        ? DIAL_TICKS.filter((t) => t.isCardinal)
        : DIAL_TICKS
  const hourRot = `rotate(${hourDeg} 220 220)`
  const minRot = `rotate(${minuteDeg} 220 220)`
  const secRot = `rotate(${secondDeg} 220 220)`

  const bodyOpacity = p.isGlass ? 0.72 : 1
  const wallOpacity = p.isGlass ? 0.45 : 1
  const tickOpacity = p.isGlass ? 0.56 : 1

  // Keying defs by paletteKey guarantees Chromium/Skia flushes cached gradient shaders cleanly on theme switch
  return (
    <>
      <defs key={paletteKey}>
        {/* Sculpted Bezel Frame (Walnut / White Oak in Woodland, Frosted in Glass, Matte in Material) */}
        <linearGradient id="clkBezelGrad" x1="16%" y1="10%" x2="84%" y2="90%">
          <stop offset="0%" stopColor={p.bezelHi} />
          <stop offset="46%" stopColor={p.bezelMid} />
          <stop offset="100%" stopColor={p.bezelLo} />
        </linearGradient>

        {/* Recessed Dial Dish */}
        <radialGradient id="clkDialDishGrad" cx="40%" cy="35%" r="66%">
          <stop offset="0%" stopColor={p.dialTop} />
          <stop offset="68%" stopColor={p.dialMid} />
          <stop offset="100%" stopColor={p.dialEdge} />
        </radialGradient>

        {/* Soft Recessed Dish Edge Shadow */}
        <radialGradient id="clkInnerRimShadow" cx="50%" cy="50%" r="50%">
          <stop offset="86%" stopColor="#000000" stopOpacity="0" />
          <stop offset="96%" stopColor="#000000" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
        </radialGradient>

        {/* Smooth Satin Wood Tonal Wash (Woodland only) */}
        <linearGradient id="clkWoodSatinGrain" x1="0%" y1="12%" x2="100%" y2="88%">
          <stop offset="0%" stopColor={p.dialGrain} stopOpacity="0.06" />
          <stop offset="18%" stopColor={p.dialGrain} stopOpacity="0" />
          <stop offset="34%" stopColor={p.dialGrain} stopOpacity="0.08" />
          <stop offset="52%" stopColor={p.dialGrain} stopOpacity="0.01" />
          <stop offset="70%" stopColor={p.dialGrain} stopOpacity="0.07" />
          <stop offset="86%" stopColor={p.dialGrain} stopOpacity="0" />
          <stop offset="100%" stopColor={p.dialGrain} stopOpacity="0.05" />
        </linearGradient>

        {/* Clean Minimal Frosted Glass Light Sweep (Glass only) */}
        <linearGradient id="clkGlassFaceSweep" x1="14%" y1="8%" x2="68%" y2="62%">
          <stop offset="0%" stopColor={p.glassGlintHi} />
          <stop offset="45%" stopColor={p.glassGlintMid} />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>

        {/* Sculpted 3D Hand Gradients */}
        <linearGradient id="clkHourLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={p.hourLit} />
          <stop offset="100%" stopColor={p.hourBase} />
        </linearGradient>
        <linearGradient id="clkHourRightGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={p.hourBase} />
          <stop offset="100%" stopColor={p.hourShade} />
        </linearGradient>

        <linearGradient id="clkMinLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={p.minLit} />
          <stop offset="100%" stopColor={p.minBase} />
        </linearGradient>
        <linearGradient id="clkMinRightGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={p.minBase} />
          <stop offset="100%" stopColor={p.minShade} />
        </linearGradient>

        <linearGradient id="clkSecGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={p.secLit} />
          <stop offset="55%" stopColor={p.secBase} />
          <stop offset="100%" stopColor={p.secShade} />
        </linearGradient>

        {/* 3-Tier Stacked Center Pinion Hubs */}
        <radialGradient id="clkHourHubGrad" cx="38%" cy="34%" r="68%">
          <stop offset="0%" stopColor={p.hourLit} />
          <stop offset="60%" stopColor={p.hourBase} />
          <stop offset="100%" stopColor={p.hourShade} />
        </radialGradient>
        <radialGradient id="clkMinHubGrad" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor={p.capHi} />
          <stop offset="58%" stopColor={p.capMid} />
          <stop offset="100%" stopColor={p.capLo} />
        </radialGradient>
        <radialGradient id="clkSecPinGrad" cx="38%" cy="34%" r="68%">
          <stop offset="0%" stopColor={p.secLit} />
          <stop offset="58%" stopColor={p.secBase} />
          <stop offset="100%" stopColor={p.secShade} />
        </radialGradient>
      </defs>

      {/* 1. Outer Bezel & Recessed Dial Dish */}
      <circle cx="220" cy="220" r="219" fill="url(#clkBezelGrad)" />
      {p.isWood && (
        <circle
          cx="220"
          cy="220"
          r={p.bezelInnerRadius + 2}
          fill="none"
          stroke={p.bezelChamfer}
          strokeWidth="2.5"
          opacity="0.55"
        />
      )}
      <circle
        cx="220"
        cy="220"
        r={p.bezelInnerRadius}
        fill="url(#clkDialDishGrad)"
        stroke={p.rimStroke}
        strokeWidth="1.2"
      />
      {p.isWood && (
        <circle
          cx="220"
          cy="220"
          r={p.bezelInnerRadius - 0.5}
          fill="url(#clkWoodSatinGrain)"
          pointerEvents="none"
        />
      )}
      {p.isGlass && (
        <circle
          cx="220"
          cy="220"
          r={p.bezelInnerRadius - 0.5}
          fill="url(#clkGlassFaceSweep)"
          pointerEvents="none"
        />
      )}
      <circle
        cx="220"
        cy="220"
        r={p.bezelInnerRadius - 0.5}
        fill="url(#clkInnerRimShadow)"
        pointerEvents="none"
      />

      {/* 2. Outer Ring: Hour numbers 1-12 outside the tick indicators */}
      {showNumbers && (
        <g className="tabular-nums">
          {DIAL_NUMBERS.map(({ hour, hourX, hourY }) => (
            <text
              key={`h-${hour}`}
              x={hourX}
              y={hourY}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="25"
              fontWeight="800"
              fill={p.onSurface}
            >
              {hour}
            </text>
          ))}
        </g>
      )}

      {/* 3. Middle Ring: 60 Tick indicators (or 12, 3, 6, 9 only in cardinal-only mode) */}
      <g>
        {visibleTicks.map(({ idx, angle, isHour }) => (
          <g key={idx}>
            {isHour && (
              <line
                x1="220"
                y1="56"
                x2="220"
                y2="73"
                stroke="#000000"
                strokeOpacity={0.18}
                strokeWidth="6"
                strokeLinecap="round"
                transform={`translate(1.0, 1.4) rotate(${angle} 220 220)`}
              />
            )}
            <line
              x1="220"
              y1={isHour ? 56 : 58}
              x2="220"
              y2={isHour ? 73 : 68}
              stroke={isHour ? p.onSurface : p.outline}
              strokeOpacity={tickOpacity}
              strokeWidth={isHour ? 5.6 : 2.2}
              strokeLinecap="round"
              transform={`rotate(${angle} 220 220)`}
            />
          </g>
        ))}
      </g>

      {/* 4. Inner Ring: Minute numbers 0-55 inside the tick indicators */}
      {showNumbers && (
        <g className="tabular-nums">
          {DIAL_NUMBERS.map(({ hour, minute, minX, minY }) => (
            <text
              key={`m-${hour}`}
              x={minX}
              y={minY}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="16.5"
              fontWeight="700"
              fill={p.minuteAccent}
            >
              {minute}
            </text>
          ))}
        </g>
      )}

      {/* ================================================================ */}
      {/* LAYER 1: HOUR HAND (Lowest Z-plane, closest to dial face)        */}
      {/* ================================================================ */}
      <g transform="translate(3.4, 4.8)">
        <g transform={hourRot}>
          <g opacity={p.shadowSoft}>
            <path d="M 211.5,244 L 210.8,127 Q 210.8,116 220,116 Q 229.2,116 229.2,127 L 228.5,244 Q 220,253 211.5,244 Z" fill="#000000" />
            <circle cx="220" cy="220" r="20.5" fill="#000000" />
          </g>
          <g opacity={p.shadowMid}>
            <path d="M 213,242.5 L 212.4,128 Q 212.4,118 220,118 Q 227.6,118 227.6,128 L 227,242.5 Q 220,250 213,242.5 Z" fill="#000000" />
            <circle cx="220" cy="220" r="19" fill="#000000" />
          </g>
          <g opacity={p.shadowCore}>
            <path d="M 214.4,241 L 213.8,129 Q 213.8,120 220,120 Q 226.2,120 226.2,129 L 225.6,241 Q 220,247.5 214.4,241 Z" fill="#000000" />
            <circle cx="220" cy="220" r="17.8" fill="#000000" />
          </g>
        </g>
      </g>

      {/* Hour hand 3D sidewall thickness */}
      <g transform="translate(1.8, 2.3)" opacity={wallOpacity}>
        <g transform={hourRot}>
          <circle cx="220" cy="220" r="18" fill={p.hourWall} />
          <path
            d="M 213.5,241.5 L 212.8,128.5 Q 212.8,118.5 220,118.5 Q 227.2,118.5 227.2,128.5 L 226.5,241.5 Q 220,248.5 213.5,241.5 Z"
            fill={p.hourWall}
          />
        </g>
      </g>

      <g transform={hourRot}>
        <circle cx="220" cy="220" r="18" fill="url(#clkHourHubGrad)" fillOpacity={bodyOpacity} />
        <path
          d="M 220,118.5 Q 212.8,118.5 212.8,128.5 L 213.5,241.5 Q 216.8,247 220,247 Z"
          fill="url(#clkHourLeftGrad)"
          fillOpacity={bodyOpacity}
        />
        <path
          d="M 220,118.5 Q 227.2,118.5 227.2,128.5 L 226.5,241.5 Q 223.2,247 220,247 Z"
          fill="url(#clkHourRightGrad)"
          fillOpacity={bodyOpacity}
        />
        <line
          x1="220"
          y1="122"
          x2="220"
          y2="243"
          stroke={p.hourRidge}
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity={0.7}
        />
      </g>

      {/* ================================================================ */}
      {/* LAYER 2: MINUTE HAND (Middle Z-plane, floating ABOVE hour hand)  */}
      {/* ================================================================ */}
      <g transform="translate(7.0, 9.8)">
        <g transform={minRot}>
          <g opacity={p.shadowSoft}>
            <path d="M 213.2,250 L 213.5,73 Q 213.5,63 220,63 Q 226.5,63 226.5,73 L 226.8,250 Q 220,257.5 213.2,250 Z" fill="#000000" />
            <circle cx="220" cy="220" r="17" fill="#000000" />
          </g>
          <g opacity={p.shadowMid}>
            <path d="M 214.5,248.5 L 214.8,74 Q 214.8,65 220,65 Q 225.2,65 225.2,74 L 225.5,248.5 Q 220,255 214.5,248.5 Z" fill="#000000" />
            <circle cx="220" cy="220" r="15.6" fill="#000000" />
          </g>
          <g opacity={p.shadowCore}>
            <path d="M 215.7,247 L 216,75 Q 216,66.5 220,66.5 Q 224,66.5 224,75 L 224.3,247 Q 220,252.5 215.7,247 Z" fill="#000000" />
            <circle cx="220" cy="220" r="14.3" fill="#000000" />
          </g>
        </g>
      </g>

      {/* Inter-tier contact shadow of minute hub on top of hour collar */}
      <circle cx="222.2" cy="223.0" r="14.8" fill="#000000" opacity={p.aoAlpha} />
      <circle cx="220" cy="220" r="14.7" fill="none" stroke="#000000" strokeWidth="1.3" opacity={p.aoAlpha} />

      {/* Minute hand 3D sidewall thickness */}
      <g transform="translate(1.8, 2.3)" opacity={wallOpacity}>
        <g transform={minRot}>
          <circle cx="220" cy="220" r="14" fill={p.minWall} />
          <path
            d="M 215,247.5 L 215.3,73.5 Q 215.3,64.5 220,64.5 Q 224.7,64.5 224.7,73.5 L 225,247.5 Q 220,253 215,247.5 Z"
            fill={p.minWall}
          />
        </g>
      </g>

      <g transform={minRot}>
        <circle cx="220" cy="220" r="14" fill="url(#clkMinHubGrad)" fillOpacity={bodyOpacity} />
        <path
          d="M 220,64.5 Q 215.2,64.5 215.2,73.5 L 214.9,247.5 Q 217.5,252 220,252 Z"
          fill="url(#clkMinLeftGrad)"
          fillOpacity={bodyOpacity}
        />
        <path
          d="M 220,64.5 Q 224.8,64.5 224.8,73.5 L 225.1,247.5 Q 222.5,252 220,252 Z"
          fill="url(#clkMinRightGrad)"
          fillOpacity={bodyOpacity}
        />
        <line
          x1="220"
          y1="68"
          x2="220"
          y2="249"
          stroke={p.minRidge}
          strokeWidth="1.0"
          strokeLinecap="round"
          opacity={0.7}
        />
        <circle cx="220" cy="220" r="13.8" fill="url(#clkMinHubGrad)" fillOpacity={bodyOpacity} />
        <circle cx="220" cy="220" r="8.2" fill={p.capCore} opacity={0.86} />
      </g>

      {/* ================================================================ */}
      {/* LAYER 3: SECOND HAND (Top Z-plane, hidden in Quiz Mode)          */}
      {/* ================================================================ */}
      {showSecondHand && (
        <>
          <g transform="translate(11.0, 15.0)">
            <g transform={secRot}>
              <g opacity={p.shadowSoft}>
                <path d="M 216.6,247.5 L 217.4,59.5 Q 220,56.5 222.6,59.5 L 223.4,247.5 Z" fill="#000000" />
                <circle cx="220" cy="253" r="5.5" fill="none" stroke="#000000" strokeWidth="5.2" />
                <line x1="220" y1="259.5" x2="220" y2="267.5" stroke="#000000" strokeWidth="5.0" strokeLinecap="round" />
                <circle cx="220" cy="220" r="8.5" fill="#000000" />
              </g>
              <g opacity={p.shadowMid}>
                <path d="M 217.5,247.5 L 218.2,60 Q 220,57.5 221.8,60 L 222.5,247.5 Z" fill="#000000" />
                <circle cx="220" cy="253" r="5.5" fill="none" stroke="#000000" strokeWidth="3.8" />
                <line x1="220" y1="259" x2="220" y2="267" stroke="#000000" strokeWidth="3.6" strokeLinecap="round" />
                <circle cx="220" cy="220" r="7.0" fill="#000000" />
              </g>
              <g opacity={p.shadowCore}>
                <path d="M 218.3,247.5 L 219.0,60.5 Q 220,58.5 221.0,60.5 L 221.7,247.5 Z" fill="#000000" />
                <circle cx="220" cy="253" r="5.5" fill="none" stroke="#000000" strokeWidth="2.8" />
                <line x1="220" y1="258.5" x2="220" y2="266.5" stroke="#000000" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="220" cy="220" r="5.8" fill="#000000" />
              </g>
            </g>
          </g>

          {/* Inter-tier contact shadow of top dowel pin on top of minute hub */}
          <circle cx="221.6" cy="222.3" r="7.0" fill="#000000" opacity={p.aoAlpha} />

          {/* Second hand 3D sidewall thickness */}
          <g transform="translate(0.9, 1.2)" opacity={wallOpacity}>
            <g transform={secRot}>
              <path d="M 218.4,247 L 219.1,60.5 Q 220,58.5 220.9,60.5 L 221.6,247 Z" fill={p.secWall} />
              <circle cx="220" cy="253" r="5.5" fill="none" stroke={p.secWall} strokeWidth="2.9" />
              <line x1="220" y1="258.5" x2="220" y2="266.5" stroke={p.secWall} strokeWidth="2.6" strokeLinecap="round" />
            </g>
          </g>

          <g transform={secRot}>
            <path d="M 218.4,247 L 219.1,60.5 Q 220,58.5 220.9,60.5 L 221.6,247 Z" fill="url(#clkSecGrad)" fillOpacity={bodyOpacity} />
            <circle cx="220" cy="253" r="5.5" fill="none" stroke="url(#clkSecGrad)" strokeWidth="2.8" />
            <line x1="220" y1="258.5" x2="220" y2="266.5" stroke="url(#clkSecGrad)" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="220" cy="220" r="6.6" fill="url(#clkSecPinGrad)" fillOpacity={bodyOpacity} />
            {p.isGlass && <circle cx="218.3" cy="218.1" r="1.9" fill="#ffffff" opacity={0.65} />}
            <circle cx="220" cy="220" r="1.7" fill={p.capCore} opacity={0.52} />
          </g>
        </>
      )}
    </>
  )
}
