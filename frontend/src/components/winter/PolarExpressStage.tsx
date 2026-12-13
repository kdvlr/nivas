import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  CHRISTMAS_GIFT_NOTES,
  getAdventOrnamentCount,
  getDaysUntilChristmas,
  getSantaRouteStop,
  isChristmasDayActive,
  isChristmasEveEvening,
} from '../../lib/decemberMagic'
import { getHolidayOverride, getQueryParam } from '../sky/queryParam'
import type { SkyPhase } from '../sky/skyEngine'
import { POLAR_BASE_SVG, POLAR_EXPRESS_CSS, POLAR_SCENES } from './polarExpressScenes'
import { mountPolarExpress, type PolarExpressController } from './polarExpressEngine'

const CorkscrewMountain3D = lazy(() => import('./CorkscrewMountain3D'))
const GrandViaduct3D = lazy(() => import('./GrandViaduct3D'))

export interface PolarExpressStageProps {
  phase: SkyPhase
  paused: boolean
  slideTick: number
  seasonalDate: Date
  choresAllDone: boolean
  choresDoneCount: number
  choresTotalCount: number
}

function phaseToThemeClass(phase: SkyPhase): string {
  if (phase === 'night') return 'theme-night'
  if (phase === 'dusk' || phase === 'dawn') return 'theme-dusk'
  return 'theme-day'
}

function readInitialSceneIndex(): number {
  const raw = getQueryParam('scene') ?? getQueryParam('region')
  if (raw !== null && raw !== '') {
    const n = Number(raw)
    if (Number.isFinite(n) && n >= 0) {
      return Math.floor(n) % POLAR_SCENES.length
    }
  }
  return 0
}

function PolarExpressStageInner({
  phase,
  paused,
  slideTick,
  seasonalDate,
  choresAllDone,
}: PolarExpressStageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const controllerRef = useRef<PolarExpressController | null>(null)
  const lastTickRef = useRef<number>(slideTick)

  const forcedDayRaw = getQueryParam('decday')
  const forcedDay = forcedDayRaw !== null && forcedDayRaw !== '' ? Number(forcedDayRaw) : null
  const forcedHourRaw = getQueryParam('xmashour')
  const forcedHour = forcedHourRaw !== null && forcedHourRaw !== '' ? Number(forcedHourRaw) : null
  const forcedShimmer = getQueryParam('shimmer') === '1'
  const holidayOverride = getHolidayOverride()

  const ornamentCount = getAdventOrnamentCount(seasonalDate, forcedDay)
  const daysUntil = getDaysUntilChristmas(seasonalDate, forcedDay)
  const isEve = isChristmasEveEvening(seasonalDate, forcedDay, holidayOverride)
  const isXmasDay = isChristmasDayActive(seasonalDate, forcedDay, holidayOverride)
  const santaStop = getSantaRouteStop(seasonalDate, forcedHour)
  const shimmering = choresAllDone || forcedShimmer

  const [sceneIdx, setSceneIdx] = useState<number>(readInitialSceneIndex)
  const activeScene = POLAR_SCENES[sceneIdx] ?? POLAR_SCENES[0]
  const isCorkscrew3D = activeScene.id === 'corkscrew'
  const isViaduct3D = activeScene.id === 'viaduct'
  const is3DScene = isCorkscrew3D || isViaduct3D
  const isSelfTimedScene = is3DScene || activeScene.id === 'icelake'
  const [veilFlash, setVeilFlash] = useState(false)
  const [openedNote, setOpenedNote] = useState<{ emoji: string; title: string; text: string } | null>(null)
  const [giftIndex, setGiftIndex] = useState(0)

  // Inject scoped stylesheet once per document
  useEffect(() => {
    const styleId = 'nivas-polar-express-prod-css'
    let style = document.getElementById(styleId) as HTMLStyleElement | null
    if (!style) {
      style = document.createElement('style')
      style.id = styleId
      document.head.appendChild(style)
    }
    style.textContent = POLAR_EXPRESS_CSS
  }, [])

  // Keep 1920x1080 stage scaled uniformly via ResizeObserver (never read inside rAF)
  useEffect(() => {
    const stage = stageRef.current
    const host = hostRef.current
    if (!stage || !host) return
    const updateScale = () => {
      const w = stage.clientWidth || window.innerWidth || 1920
      const h = stage.clientHeight || window.innerHeight || 1080
      const scale = Math.max(w / 1920, h / 1080)
      host.style.transform = `translate3d(-50%, -50%, 0) scale(${scale})`
    }
    updateScale()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScale) : null
    ro?.observe(stage)
    window.addEventListener('resize', updateScale)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', updateScale)
    }
  }, [])

  const handleAutoAdvance = useCallback(() => {
    setVeilFlash(true)
    setTimeout(() => {
      controllerRef.current?.advanceScene()
    }, 180)
    setTimeout(() => {
      setVeilFlash(false)
    }, 480)
  }, [])

  // Mount procedural 7-angle Polar Express engine once
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    host.innerHTML = POLAR_BASE_SVG

    const ctrl = mountPolarExpress(host, {
      initialScene: sceneIdx,
      initialPaused: paused || is3DScene,
      state: {
        phase,
        ornamentCount,
        choresAllDone: shimmering,
        isEve,
        isXmasDay,
      },
      onSceneChange: (idx) => {
        setSceneIdx(idx)
      },
      onSceneComplete: () => {
        handleAutoAdvance()
      },
    })
    controllerRef.current = ctrl

    return () => {
      ctrl.destroy()
      controllerRef.current = null
      host.innerHTML = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync pause state (video playback, screen sleep, modal overlays, or 3D scene takeover)
  useEffect(() => {
    controllerRef.current?.setPaused(paused || is3DScene)
  }, [paused, is3DScene])

  // Sync dynamic December state (phase, Advent ornaments, Chores 100% Eiffel shimmer, Xmas Eve/Day)
  useEffect(() => {
    controllerRef.current?.updateState({
      phase,
      ornamentCount,
      choresAllDone: shimmering,
      isEve,
      isXmasDay,
    })
  }, [phase, ornamentCount, shimmering, isEve, isXmasDay])

  // Smooth snow-mist transition to the next iconic Polar Express camera angle on every slide advance
  // (Self-timed scenes like 3D Corkscrew Mountain and 8s Frozen Ice Lake Drift advance on completion.)
  useEffect(() => {
    if (slideTick === lastTickRef.current) return
    lastTickRef.current = slideTick
    if (isSelfTimedScene) return
    setVeilFlash(true)
    const tSwitch = setTimeout(() => {
      controllerRef.current?.advanceScene()
    }, 180)
    const tClear = setTimeout(() => {
      setVeilFlash(false)
    }, 480)
    return () => {
      clearTimeout(tSwitch)
      clearTimeout(tClear)
    }
  }, [slideTick, isSelfTimedScene])

  // Auto-dismiss Christmas surprise card after 9s
  useEffect(() => {
    if (!openedNote) return
    const t = setTimeout(() => setOpenedNote(null), 9000)
    return () => clearTimeout(t)
  }, [openedNote])

  const handleSelectScene = (e: React.MouseEvent, targetIdx: number) => {
    e.stopPropagation()
    setVeilFlash(true)
    setTimeout(() => {
      controllerRef.current?.goToScene(targetIdx)
    }, 140)
    setTimeout(() => {
      setVeilFlash(false)
    }, 400)
  }

  const handleOpenGift = (e: React.MouseEvent) => {
    e.stopPropagation()
    const note = CHRISTMAS_GIFT_NOTES[giftIndex % CHRISTMAS_GIFT_NOTES.length]
    setGiftIndex((i) => i + 1)
    setOpenedNote(note)
  }

  return (
    <>
      <div
        ref={stageRef}
        className={`polar-express-stage ${phaseToThemeClass(phase)} ${paused ? 'is-paused' : ''}`}
        data-polar-scene={`${activeScene.code} · ${activeScene.name}`}
        data-polar-shimmer={shimmering ? '1' : '0'}
        style={{ zIndex: 1 }}
        aria-hidden={!isXmasDay}
      >
        <div
          ref={hostRef}
          className="polar-stage-canvas"
          style={{ visibility: is3DScene ? 'hidden' : 'visible' }}
        />

        <Suspense fallback={null}>
          {isCorkscrew3D && (
            <CorkscrewMountain3D
              phase={phase}
              paused={paused}
              onComplete={handleAutoAdvance}
            />
          )}
          {isViaduct3D && (
            <GrandViaduct3D
              phase={phase}
              paused={paused}
              onComplete={handleAutoAdvance}
            />
          )}
        </Suspense>

        {/* Subtle Snow-Squall Camera Cut Veil */}
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            zIndex: 5,
            background: 'radial-gradient(circle at 50% 65%, rgba(226, 238, 252, 0.28), rgba(6, 12, 24, 0.55))',
            opacity: veilFlash ? 1 : 0,
          }}
        />
      </div>

      {/* Bottom-Left Railway Timetable & December Advent / Santa Pill (dots are clickable to jump scenes!) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-4 sm:bottom-[20px] sm:left-[28px] z-30 flex items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-2 rounded-full pointer-events-auto select-none max-w-[calc(100vw-180px)] overflow-hidden"
        style={{
          background: 'rgba(10, 16, 28, 0.82)',
          border: shimmering
            ? '1px solid rgba(254, 240, 138, 0.58)'
            : '1px solid rgba(212, 173, 82, 0.34)',
          color: '#f7f1e5',
          fontSize: '12px',
          fontWeight: 600,
          letterSpacing: '0.05em',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.46)',
        }}
      >
        <button
          type="button"
          onClick={(e) => handleSelectScene(e, (sceneIdx + 1) % POLAR_SCENES.length)}
          title="Click to cycle camera scene"
          className="flex items-center gap-2 uppercase tracking-wider cursor-pointer hover:text-amber-200 transition-colors truncate"
        >
          <span className="truncate">🚂 {activeScene.code} · {activeScene.name}</span>
        </button>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          {POLAR_SCENES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Jump to ${s.name}`}
              title={`${s.code} · ${s.name} (${s.cameraLabel})`}
              onClick={(e) => handleSelectScene(e, i)}
              className="cursor-pointer py-1"
            >
              <div
                style={{
                  width: i === sceneIdx ? '20px' : '7px',
                  height: '6px',
                  borderRadius: '999px',
                  background:
                    i === sceneIdx
                      ? s.accent
                      : i < sceneIdx
                        ? 'rgba(234, 179, 8, 0.55)'
                        : 'rgba(255, 255, 255, 0.24)',
                  transition: 'all 0.4s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </button>
          ))}
        </div>

        <span className="hidden lg:inline text-white/40">·</span>

        {isXmasDay ? (
          <span className="hidden lg:inline text-amber-200 shrink-0">🎄 MERRY CHRISTMAS!</span>
        ) : isEve ? (
          <span className="hidden lg:inline text-amber-200 shrink-0">
            {santaStop.emoji} {santaStop.label}
          </span>
        ) : (
          <span className="hidden lg:inline text-amber-200/90 normal-case tracking-normal font-medium shrink-0">
            {daysUntil === 1 ? 'Christmas Eve!' : `${daysUntil}d to Xmas`} · {ornamentCount}/24
          </span>
        )}
      </div>

      {/* Christmas Day Interactive Tap-to-Open Gift Button */}
      {isXmasDay && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleOpenGift}
          className="pointer-events-auto cursor-pointer absolute bottom-[22px] right-[290px] z-30 flex items-center gap-2 px-4 py-2 rounded-full text-amber-50 font-semibold text-xs tracking-wide shadow-xl hover:brightness-110 active:scale-95 transition-all"
          style={{
            background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
            border: '1px solid rgba(254, 240, 138, 0.55)',
          }}
        >
          <span>🎁</span>
          <span>Tap for a Christmas Surprise!</span>
        </button>
      )}

      {/* Christmas Day Opened Gift Surprise Card */}
      <AnimatePresence>
        {openedNote && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 12 }}
            transition={{ duration: 0.28 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setOpenedNote(null)
            }}
            className="pointer-events-auto cursor-pointer absolute bottom-[84px] right-[290px] z-40 max-w-[360px] rounded-2xl p-4 text-amber-50 shadow-2xl"
            style={{
              background: 'rgba(14, 21, 35, 0.94)',
              border: '1.5px solid rgba(253, 224, 71, 0.55)',
            }}
          >
            <div className="flex items-center gap-2 text-amber-300 font-bold text-sm mb-1">
              <span className="text-xl">{openedNote.emoji}</span>
              <span>{openedNote.title}</span>
            </div>
            <p className="text-sm leading-snug text-amber-50/95">{openedNote.text}</p>
            <div className="text-[10px] text-amber-200/60 mt-2">Tap to close</div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

export const PolarExpressStage = React.memo(PolarExpressStageInner)
