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
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#060912] text-white select-none cursor-none px-4 sm:px-8 text-center overflow-hidden"
    >
      <div className="flex items-baseline justify-center gap-3 sm:gap-6 max-w-full">
        <span
          className="font-bold tabular-nums tracking-tight leading-[0.95] text-white whitespace-nowrap"
          style={{ fontSize: 'min(25vw, 52vh)' }}
        >
          {timeText}
        </span>
        {periodText && (
          <span
            className="font-semibold tracking-wide text-slate-300/85 uppercase whitespace-nowrap"
            style={{ fontSize: 'min(7vw, 14vh)' }}
          >
            {periodText}
          </span>
        )}
      </div>

      <div
        className="mt-5 sm:mt-8 font-medium tracking-tight text-slate-300/90 max-w-full"
        style={{ fontSize: 'clamp(1.25rem, min(5vw, 10vh), 6rem)' }}
      >
        {dateText}
      </div>
    </div>
  )
}
