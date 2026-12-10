import { useEffect, useMemo } from 'react'
import { Alignment, Fit, Layout, useRive } from '@rive-app/react-webgl2'
import { fireTabletConfetti, getOptimalDpr } from '../../lib/confettiEngine'
import { playJeepBounceCue } from './riveAudio'
import { fetchAndCacheRiv, getCachedRivBuffer } from './riveRuntime'

const RIVE_SRC = '/celebrations/rive/safari_jeep.riv'

/**
 * Full-frame widescreen stage for the 3D Rive Rubber-Duck Jeep (`safari_jeep.riv`).
 *
 * Uses `Fit.Contain` so the entire Jeep, fishing rod, and 3D rubber duck stay 100%
 * inside the frame, softly feathered horizontally into a color-matched, parallax-scrolling
 * rugged mountain & rocky off-road environment with kicking dust and foreground boulders.
 * All motion uses compositor-only CSS transforms (zero blur filters) for 60 FPS on Android.
 */
export default function SafariJeepStage() {
  const cachedBuffer = useMemo(() => getCachedRivBuffer(RIVE_SRC), [])

  useEffect(() => {
    if (!cachedBuffer) {
      fetchAndCacheRiv(RIVE_SRC)
    }
  }, [cachedBuffer])

  const layout = useMemo(
    () =>
      new Layout({
        fit: Fit.Contain,
        alignment: Alignment.BottomCenter,
      }),
    [],
  )

  const { rive, RiveComponent } = useRive(
    {
      ...(cachedBuffer ? { buffer: cachedBuffer } : { src: RIVE_SRC }),
      animations: ['bouncing', 'windshield_wipers'],
      autoplay: true,
      layout,
    },
    {
      useDevicePixelRatio: true,
      customDevicePixelRatio: getOptimalDpr(),
      shouldResizeCanvasToContainer: true,
      useOffscreenRenderer: true,
    },
  )

  useEffect(() => {
    if (!rive) return
    const handleVisibility = () => {
      try {
        if (document.hidden) rive.pause()
        else rive.play()
      } catch {}
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [rive])

  useEffect(() => {
    playJeepBounceCue()
    const id = window.setTimeout(() => {
      fireTabletConfetti({
        particleCount: 55,
        spread: 85,
        origin: { x: 0.18, y: 0.78 },
        colors: ['#fde047', '#fb923c', '#34d399', '#ffffff'],
      })
      fireTabletConfetti({
        particleCount: 55,
        spread: 85,
        origin: { x: 0.82, y: 0.78 },
        colors: ['#fde047', '#fb923c', '#34d399', '#ffffff'],
      })
    }, 350)
    return () => window.clearTimeout(id)
  }, [])

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none pointer-events-none"
      style={{
        // Exact vertical sky-to-horizon match to safari_jeep.riv (#32f1ec -> #51a8bb -> #262e42 at 79%)
        background:
          'linear-gradient(180deg, #32f1ec 0%, #37e2e4 32%, #47c0ce 64%, #52a4b8 78.5%, #262e42 79%, #1d2435 100%)',
      }}
    >
      <style>{`
        @keyframes sjScrollSlow {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(-50%, 0, 0); }
        }
        @keyframes sjScrollMid {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(-50%, 0, 0); }
        }
        @keyframes sjScrollFast {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(-50%, 0, 0); }
        }
        @keyframes sjJeepDrive {
          0%, 100% { transform: translate3d(-10px, 0px, 0) rotate(-0.6deg); }
          25% { transform: translate3d(6px, -6px, 0) rotate(0.9deg); }
          50% { transform: translate3d(14px, -2px, 0) rotate(-0.4deg); }
          75% { transform: translate3d(-2px, -8px, 0) rotate(0.7deg); }
        }
        @keyframes sjDustPuff {
          0% { transform: translate3d(0, 0, 0) scale(0.45); opacity: 0; }
          18% { opacity: 0.55; }
          100% { transform: translate3d(-220px, -42px, 0) scale(1.9); opacity: 0; }
        }
        @keyframes sjPebbleKick {
          0% { transform: translate3d(0, 0, 0); opacity: 0; }
          12% { opacity: 0.9; }
          55% { transform: translate3d(-110px, -48px, 0); opacity: 0.85; }
          100% { transform: translate3d(-200px, 14px, 0); opacity: 0; }
        }
        .sj-scroll-clouds { animation: sjScrollSlow 14s linear infinite; will-change: transform; }
        .sj-scroll-far { animation: sjScrollSlow 9s linear infinite; will-change: transform; }
        .sj-scroll-mid { animation: sjScrollMid 4.2s linear infinite; will-change: transform; }
        .sj-scroll-ground { animation: sjScrollFast 1.55s linear infinite; will-change: transform; }
        .sj-scroll-fg { animation: sjScrollFast 1.05s linear infinite; will-change: transform; }
        .sj-jeep-drive { animation: sjJeepDrive 1.35s ease-in-out infinite; will-change: transform; }
      `}</style>

      {/* 1. SCROLLING WIND RIBBONS & CLOUDS IN UPPER SKY */}
      <div className="absolute inset-x-0 top-0 h-[36%] w-[200%] flex sj-scroll-clouds opacity-55">
        {[0, 1].map((k) => (
          <svg key={k} viewBox="0 0 1200 260" preserveAspectRatio="none" className="w-1/2 h-full shrink-0">
            <path
              d="M 0,72 Q 300,40 600,68 T 1200,72 L 1200,90 Q 900,112 600,86 T 0,90 Z"
              fill="#a5f3fc"
              opacity="0.45"
            />
            <path
              d="M 140,145 C 110,145 110,118 142,116 C 150,90 190,86 208,106 C 228,90 262,98 264,120 C 288,120 290,145 264,145 Z"
              fill="#ecfeff"
              opacity="0.7"
            />
            <path
              d="M 760,124 C 734,124 734,102 762,100 C 770,76 804,74 820,90 C 836,76 866,84 868,104 C 888,104 890,124 868,124 Z"
              fill="#ecfeff"
              opacity="0.62"
            />
          </svg>
        ))}
      </div>

      {/* 2. FAR PARALLAX RUGGED MOUNTAINS (exact #4e8da4 match to safari_jeep.riv peaks) */}
      <div className="absolute inset-x-0 bottom-[20%] h-[36%] w-[200%] flex sj-scroll-far">
        {[0, 1].map((k) => (
          <svg key={k} viewBox="0 0 1200 320" preserveAspectRatio="none" className="w-1/2 h-full shrink-0">
            <path
              d="M 0,320 L 0,220 L 110,148 L 235,215 L 385,96 L 520,210 L 670,132 L 795,216 L 955,82 L 1110,206 L 1200,220 L 1200,320 Z"
              fill="#4b94aa"
              opacity="0.78"
            />
          </svg>
        ))}
      </div>

      {/* 3. MID-DISTANCE RUGGED CRAGS & BOULDER RIDGES */}
      <div className="absolute inset-x-0 bottom-[20%] h-[24%] w-[200%] flex sj-scroll-mid">
        {[0, 1].map((k) => (
          <svg key={k} viewBox="0 0 1200 220" preserveAspectRatio="none" className="w-1/2 h-full shrink-0">
            <path
              d="M 0,220 L 0,164 L 78,122 L 154,162 L 265,112 L 360,156 L 472,98 L 584,158 L 712,118 L 818,162 L 948,104 L 1068,154 L 1200,164 L 1200,220 Z"
              fill="#3d7a92"
              opacity="0.68"
            />
            {/* Rugged pine / scrub silhouettes along the rocky ridge */}
            <g fill="#2b5d73" opacity="0.72">
              <polygon points="186,158 198,120 210,158" />
              <polygon points="204,158 214,130 224,158" />
              <polygon points="622,156 635,116 648,156" />
              <polygon points="1096,156 1108,122 1120,156" />
            </g>
          </svg>
        ))}
      </div>

      {/* 4. CENTERED 3D RIVE RUBBER-DUCK JEEP (100% inside frame, softly feathered edges!) */}
      <div className="absolute inset-0 flex items-end justify-center">
        <div
          className="relative h-full w-[100vh] max-w-[98vw] sj-jeep-drive"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, black 13%, black 87%, transparent 100%), linear-gradient(to bottom, transparent 0%, transparent 12%, black 22%, black 100%)',
            WebkitMaskComposite: 'source-in',
            maskImage:
              'linear-gradient(to right, transparent 0%, black 13%, black 87%, transparent 100%), linear-gradient(to bottom, transparent 0%, transparent 12%, black 22%, black 100%)',
            maskComposite: 'intersect',
          }}
        >
          <RiveComponent className="h-full w-full block" />
        </div>
      </div>

      {/* 5. BILLOWING OFF-ROAD DUST CLOUDS & KICKING GRAVEL BEHIND THE JEEP TIRES */}
      <div className="absolute left-[46%] bottom-[17%] z-10">
        {[0, 0.24, 0.48, 0.72, 0.96, 1.2].map((delay, i) => (
          <div
            key={`dust-${i}`}
            className="absolute rounded-full"
            style={{
              width: `${34 + (i % 3) * 14}px`,
              height: `${34 + (i % 3) * 14}px`,
              left: `${-110 - (i % 2) * 32}px`,
              top: `${-12 + (i % 3) * 8}px`,
              background:
                'radial-gradient(circle, rgba(226, 232, 240, 0.65) 0%, rgba(148, 163, 184, 0.35) 60%, rgba(148, 163, 184, 0) 100%)',
              animation: `sjDustPuff 1.35s ease-out ${delay}s infinite`,
              willChange: 'transform, opacity',
            }}
          />
        ))}
        {[0, 0.19, 0.38, 0.57, 0.76, 0.95].map((delay, i) => (
          <div
            key={`pebble-${i}`}
            className="absolute rounded-full"
            style={{
              width: `${6 + (i % 3) * 3}px`,
              height: `${6 + (i % 3) * 3}px`,
              left: `${-95 - (i % 2) * 45}px`,
              top: `${4 + (i % 2) * 6}px`,
              backgroundColor: i % 2 === 0 ? '#94a3b8' : '#fde047',
              animation: `sjPebbleKick 0.95s ease-out ${delay}s infinite`,
              willChange: 'transform, opacity',
            }}
          />
        ))}
      </div>

      {/* 6. SCROLLING RUGGED ROCKY TRAIL BUMPS ALONG HORIZON & FOREGROUND */}
      <div className="absolute inset-x-0 bottom-0 h-[23%] w-[200%] flex z-10 sj-scroll-ground">
        {[0, 1].map((k) => (
          <svg key={k} viewBox="0 0 1200 180" preserveAspectRatio="none" className="w-1/2 h-full shrink-0">
            {/* Bumpy rocky rim right along the tire line */}
            <path
              d="M 0,24 Q 65,6 130,22 Q 210,32 290,14 Q 365,2 440,22 Q 525,30 610,12 Q 690,24 770,18 Q 855,4 940,22 Q 1035,32 1120,14 Q 1165,10 1200,24 L 1200,180 L 0,180 Z"
              fill="#242c3e"
              opacity="0.72"
            />
            {/* Scattered rugged trail stones */}
            <g fill="#36425c" opacity="0.75">
              <ellipse cx="145" cy="72" rx="22" ry="9" />
              <ellipse cx="378" cy="96" rx="30" ry="11" />
              <ellipse cx="624" cy="68" rx="18" ry="8" />
              <ellipse cx="862" cy="102" rx="26" ry="10" />
              <ellipse cx="1090" cy="76" rx="22" ry="9" />
            </g>
          </svg>
        ))}
      </div>

      {/* 7. FAST FOREGROUND BOULDERS RUSHING PAST BOTTOM EDGE (depth & speed!) */}
      <div className="absolute inset-x-0 bottom-0 h-[13%] w-[200%] flex z-20 sj-scroll-fg">
        {[0, 1].map((k) => (
          <svg key={k} viewBox="0 0 1200 110" preserveAspectRatio="none" className="w-1/2 h-full shrink-0">
            <path d="M 90,110 L 118,52 L 166,46 L 204,110 Z" fill="#141926" />
            <path d="M 122,56 L 162,50 L 176,82 L 136,86 Z" fill="#232c40" opacity="0.8" />
            <path d="M 480,110 L 502,64 L 548,58 L 578,110 Z" fill="#141926" />
            <path d="M 830,110 L 864,42 L 922,38 L 966,110 Z" fill="#141926" />
            <path d="M 868,48 L 916,44 L 932,84 L 882,88 Z" fill="#232c40" opacity="0.8" />
          </svg>
        ))}
      </div>
    </div>
  )
}
