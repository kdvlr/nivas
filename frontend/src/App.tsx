import { useEffect, useRef, useState, useCallback, lazy, Suspense } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import {
  PRESS_SPRING,
  EXPRESSIVE_ENTER,
  EFFECTS_DEFAULT,
  SPATIAL_EXPRESSIVE_DEFAULT,
} from './lib/motion'
import { api } from './lib/api'
import { CelebrationProvider } from './components/celebrations/CelebrationContext'
import { RewardCelebrationProvider } from './components/celebrations/RewardCelebrationContext'
import Icon from './components/Icon'
import { useClock, useData } from './lib/hooks'
import { useWaveGesture } from './lib/useWaveGesture'
import { useLockScreenRemote } from './lib/useLockScreenRemote'
import {
  applyTheme,
  getAppearance,
  getStyle,
  setAppearance,
  setStyle,
  watchSystemTheme,
  type Appearance,
  type ThemeStyle,
} from './lib/theme'
import { ensureWsConnected, onWsMessage, onWsOpen, startWs } from './lib/ws'
import Home from './views/Home'
const Calendar = lazy(() => import('./views/Calendar'))
const Chores = lazy(() => import('./views/Chores'))
const ToDos = lazy(() => import('./views/ToDos'))
const Rewards = lazy(() => import('./views/Rewards'))
const Shopping = lazy(() => import('./views/Shopping'))
const Recipes = lazy(() => import('./views/Recipes'))
const Setup = lazy(() => import('./views/Setup'))
const Photos = lazy(() => import('./views/Photos'))
const Cameras = lazy(() => import('./views/Cameras'))
const YTMusic = lazy(() => import('./views/YTMusic'))
import MiniPlayerBar, { Track } from './components/ytmusic/MiniPlayerBar'
import FloatingActionButton from './components/FloatingActionButton'
// The screensaver is ~7k lines of seasonal scenery that only appears after
// 3 idle minutes; keep it out of the startup bundle the tablet must parse.
const Slideshow = lazy(() => import('./components/Slideshow'))
const FullscreenLyrics = lazy(() => import('./components/FullscreenLyrics'))
import { hasSkyOverride } from './components/sky/overrides'
import { getQueryParam } from './components/sky/queryParam'
import { TimerProvider, useIsTimerActive } from './context/TimerContext'
import CreateTimerModal from './components/timer/CreateTimerModal'
import FullScreenTimer from './components/timer/FullScreenTimer'
import MiniTimerCapsule from './components/timer/MiniTimerCapsule'
import MorningKidsBanner from './components/kids/MorningKidsBanner'

const NAV = [
  { id: 'home', label: 'Home', icon: 'home', view: Home, active: 'bg-sky-200 text-sky-950 dark:bg-sky-900 dark:text-sky-100', activeText: 'text-sky-600 dark:text-sky-400' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar_month', view: Calendar, active: 'bg-rose-200 text-rose-950 dark:bg-rose-900 dark:text-rose-100', activeText: 'text-rose-600 dark:text-rose-400' },
  { id: 'chores', label: 'Chores', icon: 'family_star', view: Chores, active: 'bg-amber-200 text-amber-950 dark:bg-amber-900 dark:text-amber-100', activeText: 'text-amber-600 dark:text-amber-400' },
  { id: 'todos', label: 'To-Dos', icon: 'task_alt', view: ToDos, active: 'bg-emerald-200 text-emerald-950 dark:bg-emerald-900 dark:text-emerald-100', activeText: 'text-emerald-600 dark:text-emerald-400' },
  { id: 'ytmusic', label: 'Music', icon: 'graphic_eq', view: YTMusic, active: 'bg-rose-300 text-rose-950 dark:bg-rose-950 dark:text-rose-100', activeText: 'text-rose-600 dark:text-rose-400' },
  { id: 'shopping', label: 'Shopping', icon: 'shopping_cart', view: Shopping, active: 'bg-orange-200 text-orange-950 dark:bg-orange-900 dark:text-orange-100', activeText: 'text-orange-600 dark:text-orange-400' },
  { id: 'recipes', label: 'Recipes', icon: 'restaurant', view: Recipes, active: 'bg-pink-200 text-pink-950 dark:bg-pink-900 dark:text-pink-100', activeText: 'text-pink-600 dark:text-pink-400' },
  { id: 'photos', label: 'Photos', icon: 'photo_library', view: Photos, active: 'bg-indigo-200 text-indigo-950 dark:bg-indigo-900 dark:text-indigo-100', activeText: 'text-indigo-600 dark:text-indigo-400' },
  { id: 'cameras', label: 'Cameras', icon: 'videocam', view: Cameras, active: 'bg-teal-200 text-teal-950 dark:bg-teal-900 dark:text-teal-100', activeText: 'text-teal-600 dark:text-teal-400' },
  { id: 'setup', label: 'Setup', icon: 'settings', view: Setup, active: 'bg-slate-300 text-slate-950 dark:bg-slate-700 dark:text-slate-100', activeText: 'text-slate-600 dark:text-slate-400' },
] as const

function currentRoute() {
  // strip the query string first: "#/photos?sky=day" is still the photos route
  const hash = location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0]
  if (hash === 'rewards') return 'rewards'
  return NAV.some((n) => n.id === hash) ? hash : 'home'
}

const APPEARANCE_META: Record<Appearance, { icon: string; label: string; next: Appearance }> = {
  auto: { icon: 'routine', label: 'Auto', next: 'light' },
  light: { icon: 'light_mode', label: 'Light', next: 'dark' },
  dark: { icon: 'dark_mode', label: 'Dark', next: 'auto' },
}

const APPEARANCE_OPTIONS: { id: Appearance; icon: string; label: string }[] = [
  { id: 'auto', icon: 'routine', label: 'Auto' },
  { id: 'light', icon: 'light_mode', label: 'Light' },
  { id: 'dark', icon: 'dark_mode', label: 'Dark' },
]

const STYLE_OPTIONS: { id: ThemeStyle; icon: string; label: string }[] = [
  { id: 'material', icon: 'palette', label: 'Material' },
  { id: 'glass', icon: 'blur_on', label: 'Glass' },
  { id: 'woodland', icon: 'forest', label: 'Woodland' },
]

/** Segmented control with a spring-animated pill behind the active option. */
function SegmentedRow<T extends string>({
  label,
  options,
  value,
  onSelect,
  pillId,
  inline = false,
}: {
  label: string
  options: { id: T; icon: string; label: string }[]
  value: T
  onSelect: (v: T) => void
  pillId: string
  inline?: boolean
}) {
  return (
    <div className={inline ? "flex items-center justify-between gap-4" : "flex flex-col gap-2"}>
      <span className={inline ? "text-[0.95rem] font-medium text-ink shrink-0 w-24" : "text-xs font-semibold uppercase tracking-wider text-ink-soft"}>{label}</span>
      <div 
        className={`glass-inset flex !rounded-full p-1 overflow-x-auto ${inline ? 'flex-1' : ''} [&::-webkit-scrollbar]:hidden`}
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {options.map((o) => {
          const active = o.id === value
          return (
            <button
              key={o.id}
              onClick={() => onSelect(o.id)}
              className={`relative flex items-center justify-center gap-1.5 rounded-full py-2.5 px-3.5 text-sm font-medium transition-colors duration-200 shrink-0 ${
                active ? 'text-[var(--on-primary)]' : 'text-ink-soft'
              } ${!inline && options.length <= 3 ? 'flex-1' : ''}`}
            >
              {active && (
                <motion.span
                  layoutId={pillId}
                  transition={SPATIAL_EXPRESSIVE_DEFAULT}
                  className="absolute inset-0 rounded-full bg-[var(--primary)]"
                />
              )}
              <Icon name={o.icon} filled={active} className="relative z-10 text-lg" />
              <span className="relative z-10">{o.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

import { playChime } from './lib/useAudioChime'
import TopClockHeader from './components/TopClockHeader'
import FullScreenClock from './components/FullScreenClock'
import AmbientCalendarOverlay, { type ReminderPayload } from './components/AmbientCalendarOverlay'
import BirthdayFanfareOverlay from './components/BirthdayFanfareOverlay'
import { setPlayerElapsed } from './lib/playerProgress'
import {
  resolveIdleScreenMode,
  toLocalDateKey,
  type SchoolDayResponse,
} from './lib/schoolMorningClock'

/** Structural equality for small JSON payloads (track, queue). */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a == null || b == null) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

function AppContent() {
  const isTimerActive = useIsTimerActive()
  const isTimerActiveRef = useRef(isTimerActive)
  isTimerActiveRef.current = isTimerActive

  const slideshowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prevTimerActiveRef = useRef(isTimerActive)

  const [route, setRoute] = useState(currentRoute)
  const [appearance, setAppearanceState] = useState<Appearance>(getAppearance)
  const [style, setStyleState] = useState<ThemeStyle>(getStyle)
  const [moreOpen, setMoreOpen] = useState(false)
  const [slideshowActive, setSlideshowActive] = useState(false)
  const [schoolClockForcedDismissed, setSchoolClockForcedDismissed] = useState(false)
  const slideshowActiveRef = useRef(false)
  slideshowActiveRef.current = slideshowActive

  const [kidsHubOpen, setKidsHubOpen] = useState(false)
  const [kidsNuggetsDisplayed, setKidsNuggetsDisplayed] = useState(false)
  const kidsNuggetsDisplayedRef = useRef(false)
  kidsNuggetsDisplayedRef.current = kidsNuggetsDisplayed
  const [lyricsFullscreen, setLyricsFullscreen] = useState(false)
  const lyricsFullscreenRef = useRef(false)
  lyricsFullscreenRef.current = lyricsFullscreen

  useEffect(() => {
    const handleToggle = () => setKidsHubOpen((prev) => !prev)
    window.addEventListener('toggle-kids-nuggets', handleToggle)
    return () => window.removeEventListener('toggle-kids-nuggets', handleToggle)
  }, [])

  // Arm/re-arm the 3-minute inactivity screensaver timer.
  // Strictly suppressed whenever:
  // 1. A timer is active (countdown or ringing).
  // 2. Kids Brain Nuggets is displayed.
  // 3. Fullscreen Sing-Along Lyrics is open.
  const armSlideshowTimer = useCallback(() => {
    if (slideshowTimerRef.current) {
      clearTimeout(slideshowTimerRef.current)
      slideshowTimerRef.current = null
    }
    if (isTimerActiveRef.current || kidsNuggetsDisplayedRef.current || lyricsFullscreenRef.current) return

    slideshowTimerRef.current = setTimeout(() => {
      if (isTimerActiveRef.current || kidsNuggetsDisplayedRef.current || lyricsFullscreenRef.current) return
      setSlideshowActive(true)
      if (currentRoute() !== 'home') location.hash = '#/home'
    }, 3 * 60 * 1000)
  }, [])
  const alertedSetRef = useRef(new Set<string>())
  const dashboardRef = useRef<HTMLDivElement>(null)
  const resumeVideosRef = useRef<HTMLVideoElement[]>([])

  // The gallery autoplays a muted <video> for every Live Photo scrolled into
  // view. Hiding the dashboard stops it painting but the browser keeps
  // decoding those videos behind the screensaver, which on a large library is
  // a lot of continuous work for something nobody can see. Pause them while
  // the slideshow is up and resume whatever was actually playing on exit
  // (the tiles' IntersectionObservers won't re-fire on their own).
  useEffect(() => {
    const root = dashboardRef.current
    if (!root) return
    if (slideshowActive) {
      const paused: HTMLVideoElement[] = []
      root.querySelectorAll('video').forEach((v) => {
        if (!v.paused) {
          v.pause()
          paused.push(v)
        }
      })
      resumeVideosRef.current = paused
    } else if (resumeVideosRef.current.length) {
      resumeVideosRef.current.forEach((v) => {
        if (v.isConnected) v.play().catch(() => {})
      })
      resumeVideosRef.current = []
    }
  }, [slideshowActive])
  const [photosList, setPhotosList] = useState<any[]>([])
  
  // YouTube Music Pure Server-Side Synchronized Player State
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null)
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  // elapsedSeconds is deliberately NOT App state: see lib/playerProgress.ts.
  const [durationSeconds, setDurationSeconds] = useState<number>(0)
  const [isBuffering, setIsBuffering] = useState<boolean>(false)
  const [playbackError, setPlaybackError] = useState<string | null>(null)
  const [playQueue, setPlayQueue] = useState<Track[]>([])
  const [masterVolume, setMasterVolume] = useState<number>(50)
  const masterVolInteractingRef = useRef<number>(0)
  const masterVolTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The server re-sends the full player state every second while playing.
  // Keep the previous track/queue objects when their content is unchanged so
  // React can bail out instead of re-rendering the whole app each tick.
  const applyPlayerState = useCallback((state: any) => {
    setIsPlaying(Boolean(state.isPlaying))
    setIsBuffering(Boolean(state.isBuffering))
    setPlaybackError(state.playbackError || null)
    const nextTrack: Track | null = state.currentTrack ?? null
    setCurrentTrack((prev) => (sameJson(prev, nextTrack) ? prev : nextTrack))
    setPlayerElapsed(state.elapsedSeconds || 0)
    setDurationSeconds(state.durationSeconds || 0)
    const nextQueue: Track[] = Array.isArray(state.queue) ? state.queue : []
    setPlayQueue((prev) => (sameJson(prev, nextQueue) ? prev : nextQueue))
    if (typeof state.masterVolume === 'number' && Date.now() - masterVolInteractingRef.current > 700) {
      setMasterVolume(Math.round(state.masterVolume))
    }
  }, [])

  const syncPlayerState = useCallback(() => {
    api
      .get<any>('/api/ytmusic/player/state')
      .then((state) => {
        if (state) applyPlayerState(state)
      })
      .catch(() => {})
  }, [applyPlayerState])

  useEffect(() => {
    syncPlayerState()
    const unsubMsg = onWsMessage((message) => {
      if (message.type !== 'player_state' || !message.payload) return
      applyPlayerState(message.payload)
    })
    const unsubOpen = onWsOpen(() => {
      syncPlayerState()
    })
    return () => {
      unsubMsg()
      unsubOpen()
    }
  }, [applyPlayerState, syncPlayerState])

  const handleDismissPlaybackError = useCallback(async () => {
    setPlaybackError(null)
    try {
      await api.post<any>('/api/ytmusic/player/error/dismiss', {})
    } catch {
      // no-op
    }
  }, [])

  const handlePlay = () => {
    api.post<any>('/api/ytmusic/player/resume').then((res) => {
      if (res) setIsPlaying(res.isPlaying)
    }).catch(() => {})
  }

  const handlePause = () => {
    api.post<any>('/api/ytmusic/player/pause').then((res) => {
      if (res) setIsPlaying(res.isPlaying)
    }).catch(() => {})
  }

  const handlePlayTrack = (track: Track, queue?: Track[]) => {
    if (lockScreenRemote.enabled && !lockScreenRemote.isArmed) lockScreenRemote.arm()
    api.post<any>('/api/ytmusic/player/play', {
      videoId: track.videoId,
      title: track.title,
      artist: track.artist,
      thumbnail: track.thumbnail,
      album: track.album,
      duration: track.duration,
      isPureAudio: track.isPureAudio,
      source: track.source,
      fileFormat: track.fileFormat,
      queue,
    }).then((res) => {
      if (res) {
        setIsPlaying(res.isPlaying)
        setCurrentTrack(res.currentTrack)
        setPlayQueue(Array.isArray(res.queue) ? res.queue : [])
      }
    }).catch(() => {})
  }

  const handleTogglePlay = () => {
    if (lockScreenRemote.enabled && !lockScreenRemote.isArmed) lockScreenRemote.arm()
    const endpoint = isPlaying ? '/api/ytmusic/player/pause' : '/api/ytmusic/player/resume'
    api.post<any>(endpoint).then((res) => {
      if (res) setIsPlaying(res.isPlaying)
    }).catch(() => {})
  }

  const handleNextTrack = () => {
    if (lockScreenRemote.enabled && !lockScreenRemote.isArmed) lockScreenRemote.arm()
    api.post<any>('/api/ytmusic/player/next').then((res) => {
      if (res) {
        setIsPlaying(res.isPlaying)
        setCurrentTrack(res.currentTrack)
        setPlayQueue(Array.isArray(res.queue) ? res.queue : [])
      }
    }).catch(() => {})
  }

  const handlePrevTrack = () => {
    if (lockScreenRemote.enabled && !lockScreenRemote.isArmed) lockScreenRemote.arm()
    api.post<any>('/api/ytmusic/player/prev').catch(() => {})
  }

  // Disabled: ambient light fluctuations on the wall tablet's Rockchip lux sensor
  // trigger phantom next/resume requests even when playback is paused/stopped.
  const waveGestureFeedback = useWaveGesture({
    enabled: false,
    isPlaying,
    onWave: handleNextTrack,
    onHover: handleTogglePlay,
  })

  const seekDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    return () => {
      if (seekDebounceRef.current) clearTimeout(seekDebounceRef.current)
    }
  }, [])
  const handleSeek = (secs: number) => {
    if (lockScreenRemote.enabled && !lockScreenRemote.isArmed) lockScreenRemote.arm()
    setPlayerElapsed(secs)
    if (seekDebounceRef.current) {
      clearTimeout(seekDebounceRef.current)
    }
    seekDebounceRef.current = setTimeout(() => {
      api.post<any>('/api/ytmusic/player/seek', { seconds: secs }).catch(() => {})
    }, 120)
  }

  const handleStopPlayer = () => {
    api.post<any>('/api/ytmusic/player/stop').then((res) => {
      if (res) {
        setIsPlaying(false)
        setCurrentTrack(null)
        setPlayerElapsed(0)
        setDurationSeconds(0)
        setPlayQueue([])
      }
    }).catch(() => {
      setIsPlaying(false)
      setCurrentTrack(null)
    })
  }

  const lockScreenRemote = useLockScreenRemote({
    currentTrack,
    isPlaying,
    durationSeconds,
    onPlay: handlePlay,
    onPause: handlePause,
    onNext: handleNextTrack,
    onPrev: handlePrevTrack,
    onSeek: handleSeek,
    onStop: handleStopPlayer,
  })

  // Auto-arm iOS Lock Screen remote on any tap inside the Music view when
  // playback is active (e.g., after another device starts a song, or after
  // watching a local video on this phone).
  useEffect(() => {
    if (!lockScreenRemote.enabled || lockScreenRemote.isArmed) return
    if (!isPlaying || !currentTrack || route !== 'ytmusic') return

    const handleGesture = () => {
      lockScreenRemote.arm()
    }
    window.addEventListener('pointerdown', handleGesture, { passive: true, once: true })
    window.addEventListener('touchstart', handleGesture, { passive: true, once: true })
    return () => {
      window.removeEventListener('pointerdown', handleGesture)
      window.removeEventListener('touchstart', handleGesture)
    }
  }, [lockScreenRemote.enabled, lockScreenRemote.isArmed, lockScreenRemote.arm, isPlaying, currentTrack, route])

  const handleQueueTrack = (track: Track, playNext: boolean) => {
    api.post<any>(playNext ? '/api/ytmusic/player/queue/next' : '/api/ytmusic/player/queue', track)
      .then((res) => setPlayQueue(Array.isArray(res?.queue) ? res.queue : []))
      .catch(() => {})
  }

  const handleQueueChange = (queue: Track[]) => {
    setPlayQueue(queue)
    api.put<any>('/api/ytmusic/player/queue', { queue })
      .then((res) => setPlayQueue(Array.isArray(res?.queue) ? res.queue : []))
      .catch(() => syncPlayerState())
  }

  const handleMasterVolumeChange = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)))
    masterVolInteractingRef.current = Date.now()
    setMasterVolume(clamped)
    if (masterVolTimerRef.current) clearTimeout(masterVolTimerRef.current)
    masterVolTimerRef.current = setTimeout(() => {
      api.post<any>('/api/ytmusic/airplay/volume/master', { volume: clamped }).catch(() => {})
    }, 60)
  }, [])

  // Touch gestures for pull-to-refresh (using ref for touchStart to avoid 60fps state re-renders on touchmove)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const mainRef = useRef<HTMLElement>(null)
  const [pullY, setPullY] = useState(0)
  const [isPulling, setIsPulling] = useState(false)

  const { data: config, reload: reloadConfig } = useData<{
    family_name: string
    secondary_tz: string
    secondary_tz_emoji: string
    appearance?: Appearance
    kiosk_sleep_enabled?: boolean
    kiosk_sleep_start?: string
    kiosk_sleep_end?: string
    kiosk_daytime_screen_off_mins?: number
    kiosk_suppress_night_motion?: boolean
  }>(
    '/api/setup/config',
    ['setup'],
  )

  const now = useClock()
  const todayDateKey = toLocalDateKey(now)
  const { data: schoolDayInfo, reload: reloadSchoolDay } = useData<SchoolDayResponse>(
    `/api/timer/school-day?date=${todayDateKey}`,
    ['calendar', 'setup'],
    15 * 60 * 1000,
  )

  // Seed appearance from server config only on a fresh browser with no local choice yet.
  // Global admin theme broadcasts still take effect immediately via the 'appearance-changed' WS event.
  useEffect(() => {
    if (config?.appearance && !localStorage.getItem('appearance')) {
      setAppearance(config.appearance)
      setAppearanceState(config.appearance)
    }
  }, [config?.appearance])

  // WebSocket refreshes keep config and player state current; reconcile immediately
  // when returning to a visible tab / unlocking an iOS PWA, and verify WS liveness.
  useEffect(() => {
    const reconcile = () => {
      if (document.visibilityState === 'visible') {
        reloadConfig()
        reloadSchoolDay()
        syncPlayerState()
        ensureWsConnected()
      }
    }
    const onFocusOrPageShow = () => {
      syncPlayerState()
      ensureWsConnected()
    }
    document.addEventListener('visibilitychange', reconcile)
    window.addEventListener('pageshow', onFocusOrPageShow)
    window.addEventListener('focus', onFocusOrPageShow)
    window.addEventListener('online', onFocusOrPageShow)
    return () => {
      document.removeEventListener('visibilitychange', reconcile)
      window.removeEventListener('pageshow', onFocusOrPageShow)
      window.removeEventListener('focus', onFocusOrPageShow)
      window.removeEventListener('online', onFocusOrPageShow)
    }
  }, [reloadConfig, reloadSchoolDay, syncPlayerState])

  useEffect(() => {
    applyTheme()
    startWs()
    const unwatch = watchSystemTheme() // follow OS light/dark while in auto
    const onHash = () => setRoute(currentRoute())
    const handleAppChanged = (e: Event) => {
      const customEv = e as CustomEvent<Appearance>
      if (customEv.detail) {
        setAppearanceState(customEv.detail)
        applyTheme()
      }
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('appearance-changed', handleAppChanged)
    return () => {
      unwatch()
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('appearance-changed', handleAppChanged)
    }
  }, [])

  // Timer lifecycle transitions:
  // 1. When a timer starts or is running, ensure slideshow is completely dismissed and cancelled.
  // 2. When a timer finishes and is dismissed (or auto-dismisses after 15m), ensure route is #/home,
  //    and re-arm the 3-minute inactivity timer so the existing logic takes over from that moment.
  useEffect(() => {
    if (isTimerActive) {
      if (slideshowActive) {
        setSlideshowActive(false)
      }
      if (slideshowTimerRef.current) {
        clearTimeout(slideshowTimerRef.current)
        slideshowTimerRef.current = null
      }
    } else if (prevTimerActiveRef.current && !isTimerActive) {
      if (currentRoute() !== 'home') {
        location.hash = '#/home'
      }
      lastMotionTimeRef.current = Date.now()
      armSlideshowTimer()
    }
    prevTimerActiveRef.current = isTimerActive
  }, [isTimerActive, slideshowActive, armSlideshowTimer])

  // Kids Brain Nuggets lifecycle:
  // When Kids Brain Nuggets is displayed, dismiss and disable the photo slideshow.
  // When Kids Brain Nuggets is closed/dismissed, re-arm the inactivity timer so the slideshow resumes.
  useEffect(() => {
    if (kidsNuggetsDisplayed) {
      if (slideshowActive) {
        setSlideshowActive(false)
      }
      if (slideshowTimerRef.current) {
        clearTimeout(slideshowTimerRef.current)
        slideshowTimerRef.current = null
      }
      if (currentRoute() !== 'home') {
        location.hash = '#/home'
      }
    } else if (!isTimerActiveRef.current && !lyricsFullscreenRef.current) {
      armSlideshowTimer()
    }
  }, [kidsNuggetsDisplayed, slideshowActive, armSlideshowTimer])

  // Fullscreen Sing-Along Lyrics lifecycle:
  // Dismiss and suppress the photo slideshow while active; re-arm inactivity timer on close.
  useEffect(() => {
    if (lyricsFullscreen) {
      if (slideshowActive) {
        setSlideshowActive(false)
      }
      if (slideshowTimerRef.current) {
        clearTimeout(slideshowTimerRef.current)
        slideshowTimerRef.current = null
      }
    } else if (!isTimerActiveRef.current && !kidsNuggetsDisplayedRef.current) {
      armSlideshowTimer()
    }
  }, [lyricsFullscreen, slideshowActive, armSlideshowTimer])

  useEffect(() => {
    if (!currentTrack && lyricsFullscreen) {
      setLyricsFullscreen(false)
    }
  }, [currentTrack, lyricsFullscreen])

  // Jump straight into the slideshow if sky override, ?slideshow=1, ?scene, ?peacock, or ?bday=1 / ?zombie / ?cake is present
  useEffect(() => {
    if (
      (route === 'photos' || getQueryParam('slideshow') === '1' || getQueryParam('scene') !== null || getQueryParam('peacock') || getQueryParam('zombie') || getQueryParam('cake')) &&
      (hasSkyOverride() || getQueryParam('slideshow') === '1' || getQueryParam('scene') !== null || getQueryParam('peacock') || getQueryParam('bday') === '1' || getQueryParam('birthday') === '1' || getQueryParam('zombie') || getQueryParam('cake')) &&
      !isTimerActive
    ) {
      setSlideshowActive(true)
    }
  }, [route, isTimerActive])

  // Fetch the photo list for the screensaver.
  //
  // This used to be a single attempt: if it failed, photosList stayed empty for
  // the life of the page and the screensaver silently never rendered (its
  // trigger fires, but there's nothing to show). A wall tablet boots alongside
  // the server and routinely loses this race, so retry with backoff and then
  // Pre-fetch photos list in background for slideshow; back off if backend is warming up,
  // refresh occasionally to pick up newly added photos.
  useEffect(() => {
    let alive = true
    let attempt = 0
    let timer: ReturnType<typeof setTimeout>

    const schedule = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(load, ms)
    }

    async function load() {
      try {
        const res = await fetch('/api/photos')
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!alive) return
        if (!Array.isArray(data) || data.length === 0) throw new Error('empty photo list')
        setPhotosList(data)
        attempt = 0
        schedule(30 * 60 * 1000)
      } catch (err) {
        if (!alive) return
        attempt++
        console.error('Photo list fetch failed (retrying):', err)
        schedule(Math.min(60_000, 2_000 * 2 ** Math.min(attempt, 5)))
      }
    }

    load()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  // 1-Hour and 10-Minute Scheduled Event/Task Reminders
  useEffect(() => {
    const checkReminders = async () => {
      try {
        const today = new Date()
        const localDateKey = (date: Date) =>
          `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
        const todayStr = localDateKey(today)
        // Include tomorrow too: a reminder one hour before a just-after-midnight
        // event must still fire late on the preceding day. Date#setDate handles
        // month/year boundaries, unlike manually adding one to getDate().
        const rangeEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate())
        rangeEnd.setDate(rangeEnd.getDate() + 2)
        const endStr = localDateKey(rangeEnd)

        const events = await api.get<any[]>(`/api/calendar/events?start=${todayStr}T00:00:00&end=${endStr}T00:00:00`).catch(() => [])
        const nowMs = Date.now()

        for (const ev of events || []) {
          if (ev.all_day) continue
          const startMs = new Date(ev.start).getTime()
          const diffMin = Math.round((startMs - nowMs) / (60 * 1000))

          // 1 Hour threshold (58m - 62m)
          if (diffMin >= 58 && diffMin <= 62) {
            const key = `ev_${ev.id}_60m`
            if (!alertedSetRef.current.has(key)) {
              alertedSetRef.current.add(key)
              triggerReminderAlert({
                title: ev.title,
                timeStr: new Date(ev.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                minutesLeft: 60,
                personName: ev.person_name,
                personColor: ev.color,
                type: 'event',
              })
            }
          }

          // 10 Minute threshold (8m - 12m)
          if (diffMin >= 8 && diffMin <= 12) {
            const key = `ev_${ev.id}_10m`
            if (!alertedSetRef.current.has(key)) {
              alertedSetRef.current.add(key)
              triggerReminderAlert({
                title: ev.title,
                timeStr: new Date(ev.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                minutesLeft: 10,
                personName: ev.person_name,
                personColor: ev.color,
                type: 'event',
              })
            }
          }
        }
      } catch (e) {
        console.warn('[Reminders] Error checking reminders:', e)
      }
    }

    function triggerReminderAlert(payload: ReminderPayload) {
      playChime('reminder')
      window.dispatchEvent(new CustomEvent('trigger-calendar-overlay', { detail: { reminder: payload } }))
    }

    const interval = setInterval(checkReminders, 30 * 1000)
    checkReminders()
    return () => clearInterval(interval)
  }, [])

  const lastMotionTimeRef = useRef<number>(Date.now())

  // Screensaver + kiosk return to home logic (display power on/off is managed externally by Home Assistant)
  useEffect(() => {
    const TWO_HOURS_MS = 2 * 60 * 60 * 1000 // 2 hours threshold for wake destination

    armSlideshowTimer()

    function reset() {
      lastMotionTimeRef.current = Date.now()
      armSlideshowTimer()
    }

    function handleKioskMotion() {
      const nowMs = Date.now()
      const elapsedMs = nowMs - lastMotionTimeRef.current
      lastMotionTimeRef.current = nowMs

      // If a timer or kids brain nuggets is active, ensure slideshow remains dismissed
      if (isTimerActiveRef.current || kidsNuggetsDisplayedRef.current) {
        setSlideshowActive(false)
        return
      }

      // If the user is actively interacting with the app (slideshow is NOT active),
      // DO NOT let motion interrupt their search, typing, or view with the slideshow!
      if (!slideshowActiveRef.current) {
        return
      }

      // Over 2 hours of inactivity (e.g. overnight sleep managed by Home Assistant) -> Home Page
      // Under 2 hours of inactivity -> Keep Photos Slideshow active
      if (elapsedMs > TWO_HOURS_MS) {
        setSlideshowActive(false)
        if (currentRoute() !== 'home') location.hash = '#/home'
      } else {
        setSlideshowActive(true)
      }
    }

    for (const ev of ['pointerdown', 'touchstart', 'keydown']) {
      window.addEventListener(ev, reset, { passive: true })
    }

    for (const ev of ['fully-motion', 'fully-screen-on', 'fully-proximity']) {
      window.addEventListener(ev, handleKioskMotion)
    }

    // Automatically bind to Fully Kiosk JavaScript Interface if present
    if (typeof (window as any).fully !== 'undefined') {
      try {
        ;(window as any).fully.bind('onMotion', 'window.dispatchEvent(new Event("fully-motion"))')
        ;(window as any).fully.bind('onScreenOn', 'window.dispatchEvent(new Event("fully-screen-on"))')
        ;(window as any).fully.bind('onProximity', 'window.dispatchEvent(new Event("fully-proximity"))')
      } catch (e) {
        console.warn('[Fully Kiosk] JS binding notice:', e)
      }
    }

    return () => {
      if (slideshowTimerRef.current) {
        clearTimeout(slideshowTimerRef.current)
        slideshowTimerRef.current = null
      }
      for (const ev of ['pointerdown', 'touchstart', 'keydown']) {
        window.removeEventListener(ev, reset)
      }
      for (const ev of ['fully-motion', 'fully-screen-on', 'fully-proximity']) {
        window.removeEventListener(ev, handleKioskMotion)
      }
    }
  }, [armSlideshowTimer])

  const chooseAppearance = (a: Appearance) => {
    setAppearanceState(a)
    setAppearance(a)
    api.post('/api/setup/theme', { appearance: a, reload: false }).catch(() => {})
  }

  const chooseStyle = (s: ThemeStyle) => {
    setStyleState(s)
    setStyle(s)
  }

  const cycleAppearance = () => chooseAppearance(APPEARANCE_META[appearance].next)

  // close the quick-settings sheet whenever navigation happens
  useEffect(() => {
    setMoreOpen(false)
  }, [route])

  const View = route === 'rewards' ? Rewards : (NAV.find((n) => n.id === route)?.view ?? Home)
  const activeNav = route === 'rewards' ? 'chores' : route

  const handleDismissSchoolClock = useCallback(() => {
    setSlideshowActive(false)
    setSchoolClockForcedDismissed(true)
    if (currentRoute() !== 'home') {
      location.hash = '#/home'
    }
    if (getQueryParam('schoolclock') === '1') {
      const url = new URL(window.location.href)
      url.searchParams.delete('schoolclock')
      const cleanedHash = url.hash.replace(/([?&])schoolclock=1(&|$)/, (_, p1, p2) => (p2 === '&' ? p1 : ''))
      window.history.replaceState(null, '', url.pathname + url.search + cleanedHash)
    }
  }, [])

  const explicitSlideshowPreview =
    hasSkyOverride() ||
    getQueryParam('slideshow') === '1' ||
    getQueryParam('scene') !== null ||
    getQueryParam('peacock') !== null ||
    getQueryParam('bday') === '1' ||
    getQueryParam('birthday') === '1' ||
    getQueryParam('zombie') !== null ||
    getQueryParam('cake') !== null
  const forceSchoolClock = !schoolClockForcedDismissed && getQueryParam('schoolclock') === '1'
  const idleScreenMode = resolveIdleScreenMode({
    now,
    isSchoolDay: Boolean(schoolDayInfo?.is_school_day),
    schoolDayDate: schoolDayInfo?.date,
    isTimerActive,
    kidsNuggetsDisplayed,
    lyricsFullscreen,
    slideshowActive,
    forceSlideshowPreview: explicitSlideshowPreview,
    forceSchoolClock,
  })
  const idleOverlayVisible =
    idleScreenMode === 'school-clock' ||
    (idleScreenMode === 'slideshow' &&
      (photosList.length > 0 || hasSkyOverride() || getQueryParam('slideshow') === '1' || getQueryParam('peacock') !== null))

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = { x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY }
  }

  const onTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current
    if (start && mainRef.current && mainRef.current.scrollTop <= 0) {
      const yDiff = e.targetTouches[0].clientY - start.y
      if (yDiff > 0 && yDiff < 200) { // Limit max pull
        setPullY(Math.min(yDiff * 0.4, 80))
      }
    }
  }

  const onTouchEnd = () => {
    if (pullY > 60) {
      setIsPulling(true)
      window.location.reload()
      return
    }
    if (pullY !== 0) setPullY(0)
    touchStartRef.current = null
    if (isPulling) setIsPulling(false)
  }



  return (
    <>
      {/* While the screensaver covers the screen, stop painting the dashboard
            underneath it. `visibility: hidden` keeps the tree mounted (so
            FullCalendar keeps its measured layout) but skips paint and
            compositing for the whole app — the slideshow gets the GPU. */}
        <div
          className="flex h-full max-h-full flex-col lg:flex-row gap-0 p-0 pt-[env(safe-area-inset-top,0px)] lg:gap-4 lg:p-4 lg:pt-[max(1rem,env(safe-area-inset-top,0px))] lg:pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:pl-[max(1rem,env(safe-area-inset-left,0px))] lg:pr-[max(1rem,env(safe-area-inset-right,0px))] overflow-hidden"
          ref={dashboardRef}
          style={idleOverlayVisible ? { visibility: 'hidden' } : undefined}
        >
          <nav className="glass group/nav order-last lg:order-first flex flex-col w-full lg:w-16 hover:lg:w-48 transition-[width] duration-300 ease-in-out lg:h-full shrink-0 lg:items-start lg:justify-start lg:gap-4 !rounded-none lg:!rounded-[var(--shape-card)] border-t border-[var(--outline-var)]/60 lg:border-t-0 pb-[max(0.25rem,env(safe-area-inset-bottom,0px))] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] lg:py-4 lg:px-2 z-20">

            {/* Main Nav Items: fixed-height row so icons stay vertically centered above the home indicator */}
            <div className="flex flex-row lg:flex-col items-center justify-around lg:justify-start gap-0.5 lg:gap-3 w-full h-[3.25rem] sm:h-16 lg:h-auto">
              {NAV.filter(n => n.id !== 'setup').map((n, index) => {
                const isActive = activeNav === n.id
                const mobileHidden = index > 4 ? 'hidden lg:flex' : 'flex'
                return (
                  <a
                    key={n.id}
                    href={`#/${n.id}`}
                    className={`${mobileHidden} h-full lg:h-auto flex-col items-center justify-center lg:justify-start gap-0.5 transition-all duration-200 group text-center lg:text-left flex-1 lg:flex-none lg:w-full overflow-hidden`}
                  >
                    <motion.div
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      transition={PRESS_SPRING}
                      className={`flex flex-col sm:flex-row items-center lg:justify-start justify-center gap-1 sm:gap-2 lg:gap-3 rounded-full lg:rounded-2xl w-14 sm:w-auto lg:w-full py-1 sm:py-2 sm:px-4 lg:py-2.5 lg:px-3 transition-all duration-200 ${
                        isActive ? n.active : 'text-ink-soft group-hover:text-ink group-hover:bg-slate-300/15 dark:group-hover:bg-slate-700/15'
                      }`}
                    >
                      <Icon name={n.icon} filled={isActive} className="text-[1.35rem] sm:text-[1.45rem] lg:text-[1.55rem] shrink-0" />
                      <span className={`hidden sm:inline lg:hidden text-[0.95rem] leading-none whitespace-nowrap ${isActive ? 'font-semibold' : 'font-medium'}`}>{n.label}</span>
                      <span className="hidden text-[0.65rem] lg:text-sm font-semibold lg:block tracking-tight leading-none whitespace-nowrap opacity-0 group-hover/nav:opacity-100 transition-opacity duration-300 w-0 group-hover/nav:w-auto">{n.label}</span>
                    </motion.div>
                    <span className={`sm:hidden text-[11px] leading-tight tracking-tight ${isActive ? 'font-semibold text-ink' : 'font-medium text-ink-soft'}`}>
                      {n.label}
                    </span>
                  </a>
                )
              })}

              {/* Mobile only: quick-settings sheet trigger (desktop has the sidebar tools) */}
              <button
                onClick={() => setMoreOpen(true)}
                className={`lg:hidden h-full flex flex-col items-center justify-center gap-0.5 transition-all duration-200 group text-center flex-1 ${
                  moreOpen || activeNav === 'setup' ? 'text-ink' : 'text-ink-soft hover:text-ink'
                }`}
                title="Settings"
              >
                <motion.div
                  whileTap={{ scale: 0.92 }}
                  transition={PRESS_SPRING}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 w-14 sm:w-auto py-1 sm:py-2 sm:px-4 rounded-full transition-all duration-200 ${
                    moreOpen || activeNav === 'setup'
                      ? 'bg-slate-300 text-slate-950 dark:bg-slate-700 dark:text-slate-100'
                      : ''
                  }`}
                >
                  <Icon name="more_vert" filled={moreOpen || activeNav === 'setup'} className="text-[1.35rem] sm:text-[1.45rem]" />
                  <span className={`hidden sm:inline text-[0.95rem] leading-none ${moreOpen || activeNav === 'setup' ? 'font-semibold' : 'font-medium'}`}>More</span>
                </motion.div>
                <span className={`sm:hidden text-[11px] leading-tight tracking-tight ${moreOpen || activeNav === 'setup' ? 'font-semibold text-ink' : 'font-medium text-ink-soft'}`}>
                  More
                </span>
              </button>
            </div>

            {/* Bottom/Right Tools (Desktop Only) */}
            <div className="hidden lg:flex lg:mt-auto flex-col items-center gap-3 lg:pb-4 w-full">
              <button
                onClick={cycleAppearance}
                className="flex flex-col lg:flex-row items-center lg:justify-start justify-center transition-all duration-200 group text-center lg:text-left w-full cursor-pointer overflow-hidden"
                title="Appearance: follows your device in Auto"
              >
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  transition={PRESS_SPRING}
                  className="flex flex-col lg:flex-row items-center lg:justify-start justify-center gap-1 lg:gap-3 rounded-2xl w-full py-1.5 lg:py-2.5 lg:px-3 transition-all duration-200 text-ink-soft group-hover:text-ink group-hover:bg-slate-300/15 dark:group-hover:bg-slate-700/15"
                >
                  <Icon name={APPEARANCE_META[appearance].icon} className="text-[1.25rem] lg:text-[1.55rem] shrink-0" />
                  <span className="hidden text-[0.65rem] lg:text-sm font-semibold lg:block tracking-tight leading-none whitespace-nowrap opacity-0 lg:scale-95 group-hover/nav:opacity-100 group-hover/nav:scale-100 transition-all duration-300 w-0 group-hover/nav:w-auto">
                    {APPEARANCE_META[appearance].label}
                  </span>
                </motion.div>
              </button>
              {NAV.filter(n => n.id === 'setup').map((n) => {
                const isActive = activeNav === n.id
                return (
                  <a
                    key={n.id}
                    href={`#/${n.id}`}
                    className="flex flex-col lg:flex-row items-center lg:justify-start justify-center transition-all duration-200 group text-center lg:text-left w-full overflow-hidden"
                  >
                    <motion.div
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      transition={PRESS_SPRING}
                      className={`flex flex-col lg:flex-row items-center lg:justify-start justify-center gap-1 lg:gap-3 rounded-2xl w-full py-1.5 lg:py-2.5 lg:px-3 transition-all duration-200 ${
                        isActive ? n.active : 'text-ink-soft group-hover:text-ink group-hover:bg-slate-300/15 dark:group-hover:bg-slate-700/15'
                      }`}
                    >
                      <Icon name={n.icon} filled={isActive} className="text-[1.25rem] lg:text-[1.55rem] shrink-0" />
                      <span className="hidden text-[0.65rem] lg:text-sm font-semibold lg:block tracking-tight leading-none whitespace-nowrap opacity-0 lg:scale-95 group-hover/nav:opacity-100 group-hover/nav:scale-100 transition-all duration-300 w-0 group-hover/nav:w-auto">{n.label}</span>
                    </motion.div>
                  </a>
                )
              })}
            </div>
          </nav>
          <main 
            ref={mainRef}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            className="flex min-w-0 flex-1 flex-col overflow-hidden relative px-2 pt-1.5 pb-1.5 pl-[calc(0.5rem+env(safe-area-inset-left,0px))] pr-[calc(0.5rem+env(safe-area-inset-right,0px))] lg:p-0"
          >
            {pullY > 0 && (
              <div 
                className="absolute left-0 right-0 flex justify-center z-50 pointer-events-none transition-transform duration-100"
                style={{ transform: `translateY(${pullY - 40}px)` }}
              >
                <div 
                  className="glass rounded-full p-2.5 shadow-md flex items-center justify-center transition-transform"
                  style={{ transform: `rotate(${pullY * 2}deg)` }}
                >
                  <Icon 
                    name="refresh" 
                    className={`text-2xl text-ink ${isPulling ? 'animate-spin' : ''}`}
                  />
                </div>
              </div>
            )}
            <AnimatePresence mode="wait">
              <motion.div
                key={route}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={EXPRESSIVE_ENTER}
                className="flex flex-1 flex-col h-full min-h-0 max-h-full overflow-hidden"
              >
                <Suspense
                  fallback={
                    <div className="flex flex-1 items-center justify-center p-12 text-ink-soft">
                      <Icon name="progress_activity" className="animate-spin text-3xl" />
                    </div>
                  }
                >
                  {playbackError && (
                    <div role="alert" className="mb-4 flex items-center justify-between rounded-lg bg-red-950/90 border border-red-800/50 px-4 py-3 text-sm text-red-200">
                      <span>{playbackError}</span>
                      <button
                        type="button"
                        onClick={handleDismissPlaybackError}
                        className="ml-4 shrink-0 rounded px-2.5 py-1 text-xs font-semibold text-red-300 hover:bg-red-900/60 hover:text-white transition-colors cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                  <View
                    now={now}
                    config={config}
                    onStartSlideshow={() => setSlideshowActive(true)}
                    currentTrack={currentTrack}
                    isPlaying={isPlaying}
                    isBuffering={isBuffering}
                    queue={playQueue}
                    durationSeconds={durationSeconds}
                    onPlayTrack={handlePlayTrack}
                    onTogglePlay={handleTogglePlay}
                    onNextTrack={handleNextTrack}
                    onPrevTrack={handlePrevTrack}
                    onSeek={handleSeek}
                    onQueueTrack={handleQueueTrack}
                    onQueueChange={handleQueueChange}
                    masterVolume={masterVolume}
                    onMasterVolumeChange={handleMasterVolumeChange}
                    onOpenLyricsFullscreen={() => setLyricsFullscreen(true)}
                  />
                </Suspense>
              </motion.div>
            </AnimatePresence>
          </main>

          {/* Floating Dock: MiniPlayerBar (left of FAB on both mobile & desktop) + Themed FAB */}
          <div
            className={`fixed bottom-[calc(4.75rem+max(0.25rem,env(safe-area-inset-bottom,0px)))] sm:bottom-[calc(6rem+max(0.25rem,env(safe-area-inset-bottom,0px)))] right-6 sm:right-8 lg:bottom-6 lg:right-6 z-30 flex flex-row items-end gap-2 sm:gap-3 pointer-events-none transition-opacity duration-200 ${
              moreOpen ? 'opacity-0' : 'opacity-100'
            }`}
          >
            {route !== 'ytmusic' && currentTrack && (
              <MiniPlayerBar
                docked
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                durationSeconds={durationSeconds}
                onTogglePlay={handleTogglePlay}
                onNextTrack={handleNextTrack}
                onPrevTrack={handlePrevTrack}
                onSeek={handleSeek}
                onOpenFullPlayer={() => { window.location.hash = '#/ytmusic' }}
                onClose={handleStopPlayer}
                className="pointer-events-auto shrink-0"
              />
            )}
            <FloatingActionButton
              route={route}
              hasPlayer={Boolean(currentTrack)}
              className="pointer-events-auto shrink-0"
            />
          </div>
        </div>

        {/* Mobile quick-settings bottom sheet. Stays mounted; springs on/off
            screen via `animate` (exit-unmount animations proved unreliable
            with layoutId pills inside the sheet). */}
        <motion.div
          initial={false}
          animate={{ opacity: moreOpen ? 1 : 0 }}
          transition={EFFECTS_DEFAULT}
          className={`fixed inset-0 z-40 bg-black/45 backdrop-blur-sm lg:hidden ${moreOpen ? '' : 'pointer-events-none'}`}
          onClick={() => setMoreOpen(false)}
        />
        <motion.div
          initial={false}
          animate={{ y: moreOpen ? '0%' : '115%' }}
          transition={SPATIAL_EXPRESSIVE_DEFAULT}
          drag={moreOpen ? 'y' : false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.55 }}
          onDragEnd={(_, info) => {
            if (info.offset.y > 70 || info.velocity.y > 500) setMoreOpen(false)
          }}
          className={`glass fixed inset-x-0 bottom-0 z-40 !rounded-b-none !rounded-t-3xl p-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] lg:hidden ${moreOpen ? '' : 'pointer-events-none'}`}
        >
          <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-[var(--outline-var)]" />
          <div className="flex flex-col gap-5">
            
            {/* More Views Section (Moved above Theme/Appearance) */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">More Views</span>
              <div className="flex flex-col gap-1">
                {NAV.slice(5).filter(n => n.id !== 'setup').map((n) => (
                  <motion.a
                    key={n.id}
                    href={`#/${n.id}`}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setMoreOpen(false)}
                    className="flex items-center gap-4 rounded-2xl px-5 py-3.5 text-base hover:bg-slate-300/20 dark:hover:bg-slate-700/20"
                  >
                    <Icon name={n.icon} className="text-ink-soft" />
                    <span className="font-medium">{n.label}</span>
                  </motion.a>
                ))}
              </div>
            </div>

            {/* Settings Section */}
            <div className="flex flex-col gap-4 mt-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Settings</span>
              
              <SegmentedRow
                label="Appearance"
                pillId="sheet-appearance-pill"
                options={APPEARANCE_OPTIONS}
                value={appearance}
                onSelect={chooseAppearance}
                inline
              />
              <SegmentedRow
                label="Theme"
                pillId="sheet-style-pill"
                options={STYLE_OPTIONS}
                value={style}
                onSelect={chooseStyle}
                inline
              />

              <motion.a
                href="#/setup"
                whileTap={{ scale: 0.97 }}
                transition={PRESS_SPRING}
                className="btn-glass flex items-center justify-between !rounded-2xl px-5 py-3.5 text-base mt-2"
              >
                <span className="flex items-center gap-3">
                  <Icon name="settings" /> All settings
                </span>
                <Icon name="chevron_right" />
              </motion.a>
            </div>
          </div>
        </motion.div>
        {idleScreenMode === 'school-clock' && (
          <FullScreenClock now={now} onDismiss={handleDismissSchoolClock} />
        )}
        {idleScreenMode === 'slideshow' && (photosList.length > 0 || hasSkyOverride() || getQueryParam('slideshow') === '1' || getQueryParam('peacock') !== null) && (
          <Suspense fallback={null}>
          <Slideshow
            photos={photosList}
            onDismiss={() => setSlideshowActive(false)}
            currentTrack={currentTrack}
            queue={playQueue}
            isPlaying={isPlaying}
            durationSeconds={durationSeconds}
            onTogglePlay={handleTogglePlay}
            onNextTrack={handleNextTrack}
            onPrevTrack={handlePrevTrack}
            onSeek={handleSeek}
            onOpenFullPlayer={() => {
              setSlideshowActive(false)
              window.location.hash = '#/ytmusic'
            }}
            onClose={handleStopPlayer}
          />
          </Suspense>
        )}
        {/* Swara's Birthday Hourly Celebration & Interactive Fanfare */}
        <BirthdayFanfareOverlay />
        {/* Kids Brain Nuggets Floating Window */}
        <MorningKidsBanner
          forceOpen={kidsHubOpen}
          onClose={() => setKidsHubOpen(false)}
          onDisplayChange={setKidsNuggetsDisplayed}
        />
        <CreateTimerModal />
        <FullScreenTimer
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          isBuffering={isBuffering}
          durationSeconds={durationSeconds}
          onTogglePlay={handleTogglePlay}
          onNextTrack={handleNextTrack}
          onPrevTrack={handlePrevTrack}
          onSeek={handleSeek}
          onClose={handleStopPlayer}
        />
        <MiniTimerCapsule />
        {lyricsFullscreen && currentTrack && (
          <Suspense fallback={null}>
            <FullscreenLyrics
              track={currentTrack}
              isPlaying={isPlaying}
              isBuffering={isBuffering}
              durationSeconds={durationSeconds}
              onClose={() => setLyricsFullscreen(false)}
              onTogglePlay={handleTogglePlay}
              onNextTrack={handleNextTrack}
              onPrevTrack={handlePrevTrack}
              onSeek={handleSeek}
            />
          </Suspense>
        )}
        <AnimatePresence>
          {waveGestureFeedback && (
            <motion.div
              key={waveGestureFeedback.label}
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.94 }}
              transition={EXPRESSIVE_ENTER}
              className="pointer-events-none fixed top-6 left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-2.5 rounded-full bg-slate-900/90 dark:bg-slate-100/95 text-white dark:text-slate-950 px-5 py-2.5 shadow-xl backdrop-blur-md text-sm font-medium tracking-wide"
            >
              <Icon name={waveGestureFeedback.icon} className="text-lg" />
              <span>{waveGestureFeedback.label}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="never">
      <CelebrationProvider>
        <RewardCelebrationProvider>
          <TimerProvider>
            <AppContent />
          </TimerProvider>
        </RewardCelebrationProvider>
      </CelebrationProvider>
    </MotionConfig>
  )
}
