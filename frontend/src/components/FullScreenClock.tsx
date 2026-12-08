import { useEffect, useState } from 'react'
import {
  formatFullScreenClockParts,
  getClockHandAngles,
} from '../lib/schoolMorningClock'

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
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        onDismiss()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onDismiss])

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Current time ${timeText} ${periodText}, ${dateText}. Tap to return to dashboard.`}
      onClick={onDismiss}
      className="fixed inset-0 z-[100] flex flex-col md:flex-row items-center justify-center md:justify-evenly gap-7 md:gap-8 bg-[#f6f8f7] dark:bg-[#090e14] text-[#073b42] dark:text-[#e6f4f5] select-none cursor-none px-5 py-8 md:px-10 overflow-hidden transition-colors duration-300"
    >
      {/* Left: Crisp Minimalist Analog Clock */}
      <div className="shrink-0 flex items-center justify-center w-[min(76vw,44vh)] h-[min(76vw,44vh)] md:w-[min(44vw,85vh)] md:h-[min(44vw,85vh)]">
        <svg viewBox="0 0 440 440" className="w-full h-full" aria-hidden="true">
          <ClockFace hourDeg={hourDeg} minuteDeg={minuteDeg} secondDeg={secondDeg} />
        </svg>
      </div>

      {/* Right: Bold Digital Time + Inline AM/PM, and Larger Today's Date */}
      <div className="flex flex-col items-center justify-center text-center min-w-0 max-w-full">
        <div className="flex items-baseline justify-center gap-2 sm:gap-3.5 whitespace-nowrap">
          <span
            className="font-extrabold tabular-nums tracking-[-0.03em] leading-[0.95] text-[#073b42] dark:text-[#e6f4f5]"
            style={{ fontSize: 'clamp(4rem, min(13.5vw, 25vh), 18rem)' }}
          >
            {timeText}
          </span>
          {periodText && (
            <span
              className="font-extrabold tracking-[0.04em] text-[#d46421] dark:text-[#f5823b] uppercase leading-none"
              style={{ fontSize: 'clamp(1.6rem, min(4vw, 7.5vh), 5.25rem)' }}
            >
              {periodText}
            </span>
          )}
        </div>

        <div
          className="mt-5 md:mt-8 font-semibold tracking-tight leading-tight text-[#3d5a5f] dark:text-[#9cb4be] max-w-full"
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
  return (
    <>
      {/* Outer Dial Circle */}
      <circle
        cx="220"
        cy="220"
        r="214"
        className="fill-white dark:fill-[#111a24] stroke-[#b8c4c2] dark:stroke-[#2a394a]"
        strokeWidth="2.5"
      />

      {/* Outer Ring: Hour numbers 1-12 outside the tick indicators (hour-hand color) */}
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
            className="fill-[#073b42] dark:fill-[#e6f4f5]"
          >
            {hour}
          </text>
        ))}
      </g>

      {/* Middle Ring: 60 Tick indicators between hour numbers (outer) and minute numbers (inner) */}
      <g>
        {DIAL_TICKS.map(({ idx, angle, isHour }) => (
          <line
            key={idx}
            x1="220"
            y1={isHour ? 54 : 56}
            x2="220"
            y2={isHour ? 72 : 66}
            className={
              isHour
                ? 'stroke-[#073b42] dark:stroke-[#e6f4f5]'
                : 'stroke-[#7a8a8c] dark:stroke-[#52667a]'
            }
            strokeWidth={isHour ? 5.5 : 2.2}
            strokeLinecap="round"
            transform={`rotate(${angle} 220 220)`}
          />
        ))}
      </g>

      {/* Inner Ring: Minute numbers 0-55 inside the tick indicators (minute-hand color) */}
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
            className="fill-[#d46421] dark:fill-[#f5823b]"
          >
            {minute}
          </text>
        ))}
      </g>

      {/* Hour Hand: thick rounded */}
      <line
        x1="220"
        y1="244"
        x2="220"
        y2="124"
        className="stroke-[#073b42] dark:stroke-[#e6f4f5]"
        strokeWidth="13"
        strokeLinecap="round"
        transform={`rotate(${hourDeg} 220 220)`}
      />

      {/* Minute Hand: sleek burnt orange reaching the tick ring */}
      <line
        x1="220"
        y1="248"
        x2="220"
        y2="68"
        className="stroke-[#d46421] dark:stroke-[#f5823b]"
        strokeWidth="8"
        strokeLinecap="round"
        transform={`rotate(${minuteDeg} 220 220)`}
      />

      {/* Center Cap */}
      <circle cx="220" cy="220" r="14" className="fill-[#d46421] dark:fill-[#f5823b]" />
      <circle cx="220" cy="220" r="6.5" className="fill-[#073b42] dark:fill-[#0e1720]" />

      {/* Second Hand: crisp slender red with counterweight tail & pin */}
      <g transform={`rotate(${secondDeg} 220 220)`}>
        <line
          x1="220"
          y1="264"
          x2="220"
          y2="62"
          className="stroke-[#dc2626] dark:stroke-[#f43f5e]"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="220" cy="220" r="4" className="fill-[#dc2626] dark:fill-[#f43f5e]" />
        <circle cx="220" cy="220" r="1.6" fill="#ffffff" />
      </g>
    </>
  )
}
