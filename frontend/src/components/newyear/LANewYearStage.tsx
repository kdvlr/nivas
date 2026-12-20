import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { getQueryParam } from '../sky/queryParam'
import type { SkyPhase } from '../sky/skyEngine'

const SantaMonicaPier3D = lazy(() => import('./SantaMonicaPier3D'))
const GriffithHollywood3D = lazy(() => import('./GriffithHollywood3D'))
const DowntownLA3D = lazy(() => import('./DowntownLA3D'))
const RoseParadeLA3D = lazy(() => import('./RoseParadeLA3D'))

export interface LANewYearStageProps {
  phase: SkyPhase
  paused: boolean
  isNewYearsDay?: boolean
}

interface LASceneMeta {
  id: string
  code: string
  name: string
  emoji: string
  accent: string
}

const LA_SCENES: LASceneMeta[] = [
  { id: 'santamonica', code: 'LA 01', name: 'Santa Monica Pier', emoji: '🎡', accent: '#38bdf8' },
  { id: 'griffith', code: 'LA 02', name: 'Griffith & Hollywood', emoji: '🔭', accent: '#fbbf24' },
  { id: 'dtla', code: 'LA 03', name: 'Downtown LA', emoji: '🎆', accent: '#c084fc' },
  { id: 'roseparade', code: 'LA 04', name: 'Pasadena Rose Parade', emoji: '🌹', accent: '#fb7185' },
]

function readSceneOverride(): number | null {
  const raw = getQueryParam('lascene') ?? getQueryParam('scene')
  if (raw !== null && raw !== '') {
    const n = Number(raw)
    if (Number.isFinite(n) && n >= 0) {
      return Math.floor(n) % LA_SCENES.length
    }
  }
  return null
}

function LANewYearStageInner({ phase, paused, isNewYearsDay = false }: LANewYearStageProps) {
  const initialOverride = readSceneOverride()
  const [sceneIdx, setSceneIdx] = useState<number>(initialOverride ?? 0)
  const [veilFlash, setVeilFlash] = useState(false)
  const lockedByQueryRef = useRef<boolean>(initialOverride !== null)
  const transitioningRef = useRef<boolean>(false)
  const timersRef = useRef<number[]>([])

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id)
    }
    timersRef.current = []
  }, [])

  useEffect(() => {
    return () => {
      clearTimers()
    }
  }, [clearTimers])

  const transitionToScene = useCallback(
    (computeNext: (prev: number) => number) => {
      if (transitioningRef.current) return
      transitioningRef.current = true
      clearTimers()
      setVeilFlash(true)

      const tSwitch = window.setTimeout(() => {
        setSceneIdx((prev) => computeNext(prev))
      }, 220)

      const tClear = window.setTimeout(() => {
        setVeilFlash(false)
        transitioningRef.current = false
      }, 540)

      timersRef.current.push(tSwitch, tClear)
    },
    [clearTimers],
  )

  const handleSceneComplete = useCallback(() => {
    if (lockedByQueryRef.current) return
    transitionToScene((prev) => (prev + 1) % LA_SCENES.length)
  }, [transitionToScene])

  const handleSelectScene = useCallback(
    (e: React.MouseEvent, targetIdx: number) => {
      e.stopPropagation()
      const normalized = ((targetIdx % LA_SCENES.length) + LA_SCENES.length) % LA_SCENES.length
      if (normalized === sceneIdx && !transitioningRef.current) return
      transitionToScene(() => normalized)
    },
    [sceneIdx, transitionToScene],
  )

  const activeScene = LA_SCENES[sceneIdx] ?? LA_SCENES[0]
  const stageBg =
    phase === 'day'
      ? 'linear-gradient(180deg, #1e64b4 0%, #5ea4dc 55%, #f5cfa0 100%)'
      : phase === 'dusk' || phase === 'dawn'
        ? 'linear-gradient(180deg, #1b1742 0%, #6d3b68 50%, #e8845a 100%)'
        : 'linear-gradient(180deg, #06091a 0%, #101738 60%, #1d2248 100%)'

  return (
    <>
      <div
        className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none"
        data-la-scene={`la-newyear-${activeScene.id}`}
        style={{ zIndex: 1, background: stageBg }}
        aria-hidden="true"
      >
        {/* Strictly mount ONE 3D WebGL scene at a time so Android WebView stays within context limits */}
        <Suspense fallback={null}>
          {sceneIdx === 0 && (
            <SantaMonicaPier3D
              phase={phase}
              paused={paused}
              isNewYearsDay={isNewYearsDay}
              onSceneComplete={handleSceneComplete}
            />
          )}
          {sceneIdx === 1 && (
            <GriffithHollywood3D
              phase={phase}
              paused={paused}
              isNewYearsDay={isNewYearsDay}
              onSceneComplete={handleSceneComplete}
            />
          )}
          {sceneIdx === 2 && (
            <DowntownLA3D
              phase={phase}
              paused={paused}
              isNewYearsDay={isNewYearsDay}
              onSceneComplete={handleSceneComplete}
            />
          )}
          {sceneIdx === 3 && (
            <RoseParadeLA3D
              phase={phase}
              paused={paused}
              isNewYearsDay={isNewYearsDay}
              onSceneComplete={handleSceneComplete}
            />
          )}
        </Suspense>

        {/* Soft Golden-Twilight Scene Transition Veil */}
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            zIndex: 5,
            background:
              phase === 'day'
                ? 'radial-gradient(circle at 50% 60%, rgba(254, 243, 199, 0.34), rgba(15, 23, 42, 0.45))'
                : 'radial-gradient(circle at 50% 60%, rgba(251, 191, 36, 0.22), rgba(6, 9, 26, 0.68))',
            opacity: veilFlash ? 1 : 0,
          }}
        />
      </div>

      {/* Subtle Bottom-Left LA Landmark Pill (matching PolarExpressStage's clean aesthetic) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-4 sm:bottom-[20px] sm:left-[28px] z-30 flex items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-2 rounded-full pointer-events-auto select-none max-w-[calc(100vw-180px)] overflow-hidden"
        style={{
          background: 'rgba(10, 14, 28, 0.80)',
          border: '1px solid rgba(251, 191, 36, 0.36)',
          color: '#f8f4ea',
          fontSize: '12px',
          fontWeight: 600,
          letterSpacing: '0.05em',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.44)',
        }}
      >
        <button
          type="button"
          onClick={(e) => handleSelectScene(e, (sceneIdx + 1) % LA_SCENES.length)}
          title="Click to cycle Los Angeles landmark"
          className="flex items-center gap-2 uppercase tracking-wider cursor-pointer hover:text-amber-200 transition-colors truncate"
        >
          <span className="truncate">
            {activeScene.emoji} {activeScene.name}
          </span>
        </button>

        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          {LA_SCENES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Jump to ${s.name}`}
              title={`${s.code} · ${s.name}`}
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
                        ? 'rgba(251, 191, 36, 0.55)'
                        : 'rgba(255, 255, 255, 0.24)',
                  transition: 'all 0.4s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
            </button>
          ))}
        </div>

        <span className="hidden lg:inline text-white/40">·</span>

        <span className="hidden lg:inline text-amber-200 shrink-0">
          {isNewYearsDay ? '🥂 HAPPY NEW YEAR 2027!' : "✨ LA NEW YEAR'S EVE"}
        </span>
      </div>
    </>
  )
}

export const LANewYearStage = React.memo(LANewYearStageInner)
