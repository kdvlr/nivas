import { useEffect, useState } from 'react'
import {
  formatFullScreenClockParts,
  getClockHandAngles,
} from '../lib/schoolMorningClock'
import { useTimer } from '../context/TimerContext'

interface FullScreenClockProps {
  now: Date
  onDismiss: () => void
}

const DIAL_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const isHour = idx % 5 === 0
  return { idx, angle: idx * 6, isHour }
})

const CLOCK_CENTER = 220

const DIAL_NUMBERS = Array.from({ length: 12 }, (_, idx) => {
  const hour = idx === 0 ? 12 : idx
  const minute = idx * 5
  const angleRad = ((idx * 30 - 90) * Math.PI) / 180
  const hourRadius = 188
  const minuteRadius = 125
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
 * mornings (6:00 AM - 8:00 AM) when no timer is active. Follows the app's
 * light/dark appearance automatically via Tailwind's `.dark` class.
 */
export default function FullScreenClock({ now, onDismiss }: FullScreenClockProps) {
  const [liveNow, setLiveNow] = useState<Date>(() => new Date())
  let timerCtx: ReturnType<typeof useTimer> | null = null
  try {
    timerCtx = useTimer()
  } catch {
    // Graceful fallback if rendered outside TimerProvider
  }
  const isCreateModalOpen = Boolean(timerCtx?.isCreateModalOpen)

  const handleOpenTimer = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (timerCtx) {
      timerCtx.openCreateModal()
    } else {
      window.dispatchEvent(new CustomEvent('open-create-timer'))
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
  const { hourDeg, minuteDeg, secondDeg } = getClockHandAngles(liveNow)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isCreateModalOpen) return
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        onDismiss()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onDismiss, isCreateModalOpen])

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Current time ${timeText} ${periodText}, ${dateText}. Tap clock or time to set a timer, or tap background to return to dashboard.`}
      onClick={onDismiss}
      className="fixed inset-0 z-[90] flex flex-col md:flex-row items-center justify-center md:justify-evenly gap-7 md:gap-8 bg-transparent text-[var(--on-surface)] select-none px-5 py-8 md:px-10 overflow-hidden transition-colors duration-300"
    >
      {/* Left: Crisp Minimalist Analog Clock (tap to set a timer) */}
      <button
        type="button"
        onClick={handleOpenTimer}
        title="Click to set a timer"
        aria-label="Open timer"
        className="shrink-0 flex items-center justify-center w-[min(76vw,44vh)] h-[min(76vw,44vh)] md:w-[min(44vw,85vh)] md:h-[min(44vw,85vh)] rounded-full cursor-pointer transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985] focus:outline-none"
        style={{ boxShadow: 'var(--clk-dial-shadow, var(--shadow-1))' }}
      >
        <svg viewBox="0 0 440 440" className="w-full h-full overflow-visible" aria-hidden="true">
          <ClockFace hourDeg={hourDeg} minuteDeg={minuteDeg} secondDeg={secondDeg} />
        </svg>
      </button>

      {/* Right: Bold Digital Time + Inline AM/PM (tap to set a timer), and Larger Today's Date */}
      <div className="flex flex-col items-center justify-center text-center min-w-0 max-w-full">
        <button
          type="button"
          onClick={handleOpenTimer}
          title="Click to set a timer"
          aria-label={`Current time ${timeText} ${periodText}. Open timer.`}
          className="flex items-baseline justify-center gap-2 sm:gap-3.5 whitespace-nowrap cursor-pointer rounded-3xl px-3 py-1 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] focus:outline-none"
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
                color: 'var(--clock-minute, var(--primary))',
              }}
            >
              {periodText}
            </span>
          )}
        </button>

        <div
          className="mt-5 md:mt-8 font-semibold tracking-tight leading-tight text-[var(--on-surface-var)] max-w-full"
          style={{ fontSize: 'clamp(1.45rem, min(3.4vw, 6.4vh), 4.5rem)' }}
        >
          {dateText}
        </div>
      </div>
    </div>
  )
}

function ClockFace({
  hourDeg,
  minuteDeg,
  secondDeg,
}: {
  hourDeg: number
  minuteDeg: number
  secondDeg: number
}) {
  const hourRot = `rotate(${hourDeg} 220 220)`
  const minRot = `rotate(${minuteDeg} 220 220)`
  const secRot = `rotate(${secondDeg} 220 220)`

  return (
    <>
      <defs>
        {/* Sculpted Bezel Frame */}
        <linearGradient id="clkBezelGrad" x1="16%" y1="10%" x2="84%" y2="90%">
          <stop offset="0%" stopColor="var(--clk-bezel-hi)" />
          <stop offset="46%" stopColor="var(--clk-bezel-mid)" />
          <stop offset="100%" stopColor="var(--clk-bezel-lo)" />
        </linearGradient>

        {/* Recessed Dial Dish */}
        <radialGradient id="clkDialDishGrad" cx="40%" cy="35%" r="66%">
          <stop offset="0%" stopColor="var(--clk-dial-top)" />
          <stop offset="68%" stopColor="var(--clk-dial-mid)" />
          <stop offset="100%" stopColor="var(--clk-dial-edge)" />
        </radialGradient>

        {/* Soft Recessed Dish Edge Shadow */}
        <radialGradient id="clkInnerRimShadow" cx="50%" cy="50%" r="50%">
          <stop offset="86%" stopColor="#000000" stopOpacity="0" />
          <stop offset="96%" stopColor="#000000" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.20" />
        </radialGradient>

        {/* Smooth Satin Wood Tonal Wash (Woodland only) */}
        <linearGradient id="clkWoodSatinGrain" x1="0%" y1="12%" x2="100%" y2="88%">
          <stop offset="0%" stopColor="var(--clk-dial-grain)" stopOpacity="0.06" />
          <stop offset="18%" stopColor="var(--clk-dial-grain)" stopOpacity="0" />
          <stop offset="34%" stopColor="var(--clk-dial-grain)" stopOpacity="0.08" />
          <stop offset="52%" stopColor="var(--clk-dial-grain)" stopOpacity="0.01" />
          <stop offset="70%" stopColor="var(--clk-dial-grain)" stopOpacity="0.07" />
          <stop offset="86%" stopColor="var(--clk-dial-grain)" stopOpacity="0" />
          <stop offset="100%" stopColor="var(--clk-dial-grain)" stopOpacity="0.05" />
        </linearGradient>

        {/* Clean Minimal Frosted Glass Light Sweep (Glass only) */}
        <linearGradient id="clkGlassFaceSweep" x1="14%" y1="8%" x2="68%" y2="62%">
          <stop offset="0%" stopColor="var(--clk-glass-glint-hi)" />
          <stop offset="45%" stopColor="var(--clk-glass-glint-mid)" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>

        {/* Sculpted 3D Hand Gradients */}
        <linearGradient id="clkHourLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--clk-hour-lit)" />
          <stop offset="100%" stopColor="var(--clk-hour-base)" />
        </linearGradient>
        <linearGradient id="clkHourRightGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--clk-hour-base)" />
          <stop offset="100%" stopColor="var(--clk-hour-shade)" />
        </linearGradient>

        <linearGradient id="clkMinLeftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--clk-min-lit)" />
          <stop offset="100%" stopColor="var(--clk-min-base)" />
        </linearGradient>
        <linearGradient id="clkMinRightGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--clk-min-base)" />
          <stop offset="100%" stopColor="var(--clk-min-shade)" />
        </linearGradient>

        <linearGradient id="clkSecGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--clk-sec-lit)" />
          <stop offset="55%" stopColor="var(--clk-sec-base)" />
          <stop offset="100%" stopColor="var(--clk-sec-shade)" />
        </linearGradient>

        {/* 3-Tier Stacked Center Pinion Hubs */}
        <radialGradient id="clkHourHubGrad" cx="38%" cy="34%" r="68%">
          <stop offset="0%" stopColor="var(--clk-hour-lit)" />
          <stop offset="60%" stopColor="var(--clk-hour-base)" />
          <stop offset="100%" stopColor="var(--clk-hour-shade)" />
        </radialGradient>
        <radialGradient id="clkMinHubGrad" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="var(--clk-cap-hi)" />
          <stop offset="58%" stopColor="var(--clk-cap-mid)" />
          <stop offset="100%" stopColor="var(--clk-cap-lo)" />
        </radialGradient>
        <radialGradient id="clkSecPinGrad" cx="38%" cy="34%" r="68%">
          <stop offset="0%" stopColor="var(--clk-sec-lit)" />
          <stop offset="58%" stopColor="var(--clk-sec-base)" />
          <stop offset="100%" stopColor="var(--clk-sec-shade)" />
        </radialGradient>
      </defs>

      {/* 1. Outer Bezel & Recessed Dial Dish */}
      <circle cx="220" cy="220" r="218" fill="url(#clkBezelGrad)" />
      <circle
        cx="220"
        cy="220"
        r="211.5"
        fill="url(#clkDialDishGrad)"
        style={{ stroke: 'var(--clk-rim-stroke)' }}
        strokeWidth="1.2"
      />
      <circle cx="220" cy="220" r="211" fill="url(#clkWoodSatinGrain)" className="clk-wood-only" pointerEvents="none" />
      <circle cx="220" cy="220" r="211" fill="url(#clkGlassFaceSweep)" className="clk-glass-only" pointerEvents="none" />
      <circle cx="220" cy="220" r="211" fill="url(#clkInnerRimShadow)" pointerEvents="none" />

      {/* 2. Outer Ring: Hour numbers 1-12 outside the tick indicators */}
      <g className="tabular-nums">
        {DIAL_NUMBERS.map(({ hour, hourX, hourY }) => (
          <text
            key={`h-${hour}`}
            x={hourX}
            y={hourY}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="26"
            fontWeight="800"
            style={{ fill: 'var(--on-surface)' }}
          >
            {hour}
          </text>
        ))}
      </g>

      {/* 3. Middle Ring: 60 Tick indicators */}
      <g>
        {DIAL_TICKS.map(({ idx, angle, isHour }) => (
          <g key={idx}>
            {isHour && (
              <line
                x1="220"
                y1="54"
                x2="220"
                y2="72"
                stroke="#000000"
                strokeOpacity="0.18"
                strokeWidth="6"
                strokeLinecap="round"
                transform={`translate(1.0, 1.4) rotate(${angle} 220 220)`}
              />
            )}
            <line
              x1="220"
              y1={isHour ? 54 : 56}
              x2="220"
              y2={isHour ? 72 : 66}
              style={{ stroke: isHour ? 'var(--on-surface)' : 'var(--outline)' }}
              strokeWidth={isHour ? 5.6 : 2.2}
              strokeLinecap="round"
              className="clk-glass-tick"
              transform={`rotate(${angle} 220 220)`}
            />
          </g>
        ))}
      </g>

      {/* 4. Inner Ring: Minute numbers 0-55 inside the tick indicators */}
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
            style={{ fill: 'var(--clock-minute, var(--primary))' }}
          >
            {minute}
          </text>
        ))}
      </g>

      {/* ================================================================ */}
      {/* LAYER 1: HOUR HAND (Lowest Z-plane, closest to dial face)        */}
      {/* ================================================================ */}
      <g transform="translate(3.4, 4.8)">
        <g transform={hourRot}>
          <g style={{ opacity: 'var(--clk-shadow-soft)' }}>
            <path d="M 211.5,244 L 210.8,127 Q 210.8,116 220,116 Q 229.2,116 229.2,127 L 228.5,244 Q 220,253 211.5,244 Z" fill="#000000" />
            <circle cx="220" cy="220" r="20.5" fill="#000000" />
          </g>
          <g style={{ opacity: 'var(--clk-shadow-mid)' }}>
            <path d="M 213,242.5 L 212.4,128 Q 212.4,118 220,118 Q 227.6,118 227.6,128 L 227,242.5 Q 220,250 213,242.5 Z" fill="#000000" />
            <circle cx="220" cy="220" r="19" fill="#000000" />
          </g>
          <g style={{ opacity: 'var(--clk-shadow-core)' }}>
            <path d="M 214.4,241 L 213.8,129 Q 213.8,120 220,120 Q 226.2,120 226.2,129 L 225.6,241 Q 220,247.5 214.4,241 Z" fill="#000000" />
            <circle cx="220" cy="220" r="17.8" fill="#000000" />
          </g>
        </g>
      </g>

      {/* Hour hand 3D sidewall thickness */}
      <g transform="translate(1.8, 2.3)" className="clk-glass-wall">
        <g transform={hourRot}>
          <circle cx="220" cy="220" r="18" style={{ fill: 'var(--clk-hour-wall)' }} />
          <path
            d="M 213.5,241.5 L 212.8,128.5 Q 212.8,118.5 220,118.5 Q 227.2,118.5 227.2,128.5 L 226.5,241.5 Q 220,248.5 213.5,241.5 Z"
            style={{ fill: 'var(--clk-hour-wall)' }}
          />
        </g>
      </g>

      <g transform={hourRot}>
        <circle cx="220" cy="220" r="18" fill="url(#clkHourHubGrad)" className="clk-glass-body" />
        <path
          d="M 220,118.5 Q 212.8,118.5 212.8,128.5 L 213.5,241.5 Q 216.8,247 220,247 Z"
          fill="url(#clkHourLeftGrad)"
          className="clk-glass-body"
        />
        <path
          d="M 220,118.5 Q 227.2,118.5 227.2,128.5 L 226.5,241.5 Q 223.2,247 220,247 Z"
          fill="url(#clkHourRightGrad)"
          className="clk-glass-body"
        />
        <line
          x1="220"
          y1="122"
          x2="220"
          y2="243"
          style={{ stroke: 'var(--clk-hour-ridge)' }}
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.7"
        />
      </g>

      {/* ================================================================ */}
      {/* LAYER 2: MINUTE HAND (Middle Z-plane, floating ABOVE hour hand)  */}
      {/* ================================================================ */}
      <g transform="translate(7.0, 9.8)">
        <g transform={minRot}>
          <g style={{ opacity: 'var(--clk-shadow-soft)' }}>
            <path d="M 213.2,250 L 213.5,73 Q 213.5,63 220,63 Q 226.5,63 226.5,73 L 226.8,250 Q 220,257.5 213.2,250 Z" fill="#000000" />
            <circle cx="220" cy="220" r="17" fill="#000000" />
          </g>
          <g style={{ opacity: 'var(--clk-shadow-mid)' }}>
            <path d="M 214.5,248.5 L 214.8,74 Q 214.8,65 220,65 Q 225.2,65 225.2,74 L 225.5,248.5 Q 220,255 214.5,248.5 Z" fill="#000000" />
            <circle cx="220" cy="220" r="15.6" fill="#000000" />
          </g>
          <g style={{ opacity: 'var(--clk-shadow-core)' }}>
            <path d="M 215.7,247 L 216,75 Q 216,66.5 220,66.5 Q 224,66.5 224,75 L 224.3,247 Q 220,252.5 215.7,247 Z" fill="#000000" />
            <circle cx="220" cy="220" r="14.3" fill="#000000" />
          </g>
        </g>
      </g>

      {/* Inter-tier contact shadow of minute hub on top of hour collar */}
      <circle cx="222.2" cy="223.0" r="14.8" fill="#000000" style={{ opacity: 'var(--clk-ao-alpha)' }} />
      <circle cx="220" cy="220" r="14.7" fill="none" stroke="#000000" strokeWidth="1.3" style={{ opacity: 'var(--clk-ao-alpha)' }} />

      {/* Minute hand 3D sidewall thickness */}
      <g transform="translate(1.8, 2.3)" className="clk-glass-wall">
        <g transform={minRot}>
          <circle cx="220" cy="220" r="14" style={{ fill: 'var(--clk-min-wall)' }} />
          <path
            d="M 215,247.5 L 215.3,73.5 Q 215.3,64.5 220,64.5 Q 224.7,64.5 224.7,73.5 L 225,247.5 Q 220,253 215,247.5 Z"
            style={{ fill: 'var(--clk-min-wall)' }}
          />
        </g>
      </g>

      <g transform={minRot}>
        <circle cx="220" cy="220" r="14" fill="url(#clkMinHubGrad)" className="clk-glass-body" />
        <path
          d="M 220,64.5 Q 215.2,64.5 215.2,73.5 L 214.9,247.5 Q 217.5,252 220,252 Z"
          fill="url(#clkMinLeftGrad)"
          className="clk-glass-body"
        />
        <path
          d="M 220,64.5 Q 224.8,64.5 224.8,73.5 L 225.1,247.5 Q 222.5,252 220,252 Z"
          fill="url(#clkMinRightGrad)"
          className="clk-glass-body"
        />
        <line
          x1="220"
          y1="68"
          x2="220"
          y2="249"
          style={{ stroke: 'var(--clk-min-ridge)' }}
          strokeWidth="1.0"
          strokeLinecap="round"
          opacity="0.7"
        />
        <circle cx="220" cy="220" r="13.8" fill="url(#clkMinHubGrad)" className="clk-glass-body" />
        <circle cx="220" cy="220" r="8.2" style={{ fill: 'var(--clk-cap-core)' }} opacity="0.86" />
      </g>

      {/* ================================================================ */}
      {/* LAYER 3: SECOND HAND (Top Z-plane, floating ABOVE both hands!)   */}
      {/* ================================================================ */}
      <g transform="translate(11.0, 15.0)">
        <g transform={secRot}>
          <g style={{ opacity: 'var(--clk-shadow-soft)' }}>
            <line x1="220" y1="268" x2="220" y2="59" stroke="#000000" strokeWidth="7.4" strokeLinecap="round" />
            <circle cx="220" cy="253" r="6.3" fill="none" stroke="#000000" strokeWidth="5.8" />
            <circle cx="220" cy="220" r="8.5" fill="#000000" />
          </g>
          <g style={{ opacity: 'var(--clk-shadow-mid)' }}>
            <line x1="220" y1="267" x2="220" y2="60" stroke="#000000" strokeWidth="4.6" strokeLinecap="round" />
            <circle cx="220" cy="253" r="5.8" fill="none" stroke="#000000" strokeWidth="3.8" />
            <circle cx="220" cy="220" r="7.0" fill="#000000" />
          </g>
          <g style={{ opacity: 'var(--clk-shadow-core)' }}>
            <line x1="220" y1="266" x2="220" y2="61" stroke="#000000" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="220" cy="253" r="5.5" fill="none" stroke="#000000" strokeWidth="2.3" />
            <circle cx="220" cy="220" r="5.8" fill="#000000" />
          </g>
        </g>
      </g>

      {/* Inter-tier contact shadow of top dowel pin on top of minute hub */}
      <circle cx="221.6" cy="222.3" r="7.0" fill="#000000" style={{ opacity: 'var(--clk-ao-alpha)' }} />

      {/* Second hand 3D sidewall thickness */}
      <g transform="translate(0.9, 1.2)" className="clk-glass-wall">
        <g transform={secRot}>
          <path d="M 218.4,247 L 219.1,60.5 Q 220,58.5 220.9,60.5 L 221.6,247 Z" style={{ fill: 'var(--clk-sec-wall)' }} />
          <circle cx="220" cy="253" r="5.5" fill="none" style={{ stroke: 'var(--clk-sec-wall)' }} strokeWidth="2.9" />
          <line x1="220" y1="258.5" x2="220" y2="266.5" style={{ stroke: 'var(--clk-sec-wall)' }} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      </g>

      <g transform={secRot}>
        <path d="M 218.4,247 L 219.1,60.5 Q 220,58.5 220.9,60.5 L 221.6,247 Z" fill="url(#clkSecGrad)" className="clk-glass-body" />
        <circle cx="220" cy="253" r="5.5" fill="none" stroke="url(#clkSecGrad)" strokeWidth="2.8" />
        <line x1="220" y1="258.5" x2="220" y2="266.5" stroke="url(#clkSecGrad)" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="220" cy="220" r="6.6" fill="url(#clkSecPinGrad)" className="clk-glass-body" />
        <circle cx="218.3" cy="218.1" r="1.9" fill="#ffffff" opacity="0.65" className="clk-glass-only" />
        <circle cx="220" cy="220" r="1.7" style={{ fill: 'var(--clk-cap-core)' }} opacity="0.52" />
      </g>
    </>
  )
}
