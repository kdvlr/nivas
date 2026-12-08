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

/**
 * Clean full-screen analog + digital clock & today's date shown on school
 * mornings (6:00 AM - 8:00 AM) when no timer is active.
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
      className="fixed inset-0 z-[100] flex flex-col md:flex-row items-center justify-center md:justify-evenly gap-8 md:gap-10 bg-[#f6f8f7] text-[#073b42] select-none cursor-none px-6 py-8 md:px-12 overflow-hidden"
    >
      {/* Left: Crisp Minimalist Analog Clock */}
      <div className="shrink-0 flex items-center justify-center w-[min(76vw,44vh)] h-[min(76vw,44vh)] md:w-[min(46vw,84vh)] md:h-[min(46vw,84vh)]">
        <svg viewBox="0 0 400 400" className="w-full h-full" aria-hidden="true">
          <ClockFace hourDeg={hourDeg} minuteDeg={minuteDeg} secondDeg={secondDeg} />
        </svg>
      </div>

      {/* Right: Bold Digital Time, AM/PM, and Today's Date */}
      <div className="flex flex-col items-center justify-center text-center min-w-0">
        <div
          className="font-extrabold tabular-nums tracking-[-0.03em] leading-[0.95] text-[#073b42] whitespace-nowrap"
          style={{ fontSize: 'clamp(4.5rem, min(16.5vw, 29vh), 21rem)' }}
        >
          {timeText}
        </div>

        {periodText && (
          <div
            className="mt-2 md:mt-4 font-extrabold tracking-[0.06em] text-[#d46421] uppercase leading-none"
            style={{ fontSize: 'clamp(1.6rem, min(4.2vw, 7.5vh), 5.25rem)' }}
          >
            {periodText}
          </div>
        )}

        <div
          className="mt-4 md:mt-7 font-semibold tracking-tight text-[#3d5a5f] max-w-full"
          style={{ fontSize: 'clamp(1.1rem, min(2.6vw, 4.6vh), 3.1rem)' }}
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
        cx="200"
        cy="200"
        r="192"
        fill="#ffffff"
        stroke="#b8c4c2"
        strokeWidth="2.5"
      />

      {/* 60 Ticks: 12 bold rounded teal hour ticks + 48 fine gray minute ticks */}
      <g>
        {DIAL_TICKS.map(({ idx, angle, isHour }) => (
          <line
            key={idx}
            x1="200"
            y1={isHour ? 24 : 26}
            x2="200"
            y2={isHour ? 48 : 37}
            stroke={isHour ? '#073b42' : '#7a8a8c'}
            strokeWidth={isHour ? 6.5 : 2.4}
            strokeLinecap="round"
            transform={`rotate(${angle} 200 200)`}
          />
        ))}
      </g>

      {/* Hour Hand: thick dark teal with short counterweight */}
      <line
        x1="200"
        y1="224"
        x2="200"
        y2="98"
        stroke="#073b42"
        strokeWidth="13.5"
        strokeLinecap="round"
        transform={`rotate(${hourDeg} 200 200)`}
      />

      {/* Minute Hand: sleek burnt orange */}
      <line
        x1="200"
        y1="228"
        x2="200"
        y2="56"
        stroke="#d46421"
        strokeWidth="8.5"
        strokeLinecap="round"
        transform={`rotate(${minuteDeg} 200 200)`}
      />

      {/* Center Cap (orange ring + dark teal core, matching reference) */}
      <circle cx="200" cy="200" r="14" fill="#d46421" />
      <circle cx="200" cy="200" r="6.5" fill="#073b42" />

      {/* Second Hand: crisp slender crimson with counterweight tail & pin */}
      <g transform={`rotate(${secondDeg} 200 200)`}>
        <line
          x1="200"
          y1="242"
          x2="200"
          y2="46"
          stroke="#dc2626"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="200" cy="200" r="4" fill="#dc2626" />
        <circle cx="200" cy="200" r="1.6" fill="#ffffff" />
      </g>
    </>
  )
}
