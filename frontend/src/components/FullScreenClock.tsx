import { useEffect } from 'react'
import { formatFullScreenClockParts } from '../lib/schoolMorningClock'

interface FullScreenClockProps {
  now: Date
  onDismiss: () => void
}

/**
 * Minimal full-screen clock & today's date shown on school mornings (6:00 AM - 8:00 AM)
 * when no timer is active, replacing the photo/seasonal slideshow.
 */
export default function FullScreenClock({ now, onDismiss }: FullScreenClockProps) {
  const { timeText, periodText, dateText } = formatFullScreenClockParts(now)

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
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#060912] text-white select-none cursor-none px-6 text-center"
    >
      <div className="flex items-baseline justify-center gap-3 sm:gap-5">
        <span
          className="font-bold tabular-nums tracking-tight leading-none text-white"
          style={{ fontSize: 'clamp(5.25rem, 22vw, 17.5rem)' }}
        >
          {timeText}
        </span>
        {periodText && (
          <span
            className="font-semibold tracking-wide text-slate-300/85 uppercase"
            style={{ fontSize: 'clamp(1.75rem, 5.5vw, 4.5rem)' }}
          >
            {periodText}
          </span>
        )}
      </div>

      <div
        className="mt-4 sm:mt-7 font-medium tracking-tight text-slate-300/90"
        style={{ fontSize: 'clamp(1.35rem, 3.8vw, 3.25rem)' }}
      >
        {dateText}
      </div>
    </div>
  )
}
