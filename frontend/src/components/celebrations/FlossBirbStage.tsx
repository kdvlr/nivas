import { useEffect, useRef } from 'react'
import { fireTabletConfetti } from '../../lib/confettiEngine'
import { playBirbDanceCue } from './riveAudio'

/**
 * 3D Plush-Shaded Dancing Birb doing the Floss!
 *
 * Matches the exact iconic icy-blue round 3D Birb aesthetic (spherical radial
 * shading, cyan goggle mask, emerald-rimmed eyes, brown beak, scalloped white
 * belly bib, plush cyan wings, brown feet) while performing the authentic
 * 6-beat Backpack-Kid Floss:
 *   Right (Front) -> Left (Front) -> Right (Behind Back!) ->
 *   Left (Front)  -> Right (Front) -> Left (Behind Back!)
 *
 * Uses pure SVG vector gradients and transform updates (zero SVG blur filters)
 * for artifact-free 60 FPS performance on Android Mali-G52 and iPad.
 */
export default function FlossBirbStage() {
  const hipsGroupRef = useRef<SVGGElement>(null)
  const headFeaturesRef = useRef<SVGGElement>(null)
  const crestRef = useRef<SVGGElement>(null)
  const armLeftFrontRef = useRef<SVGGElement>(null)
  const armRightFrontRef = useRef<SVGGElement>(null)
  const armLeftBackRef = useRef<SVGGElement>(null)
  const armRightBackRef = useRef<SVGGElement>(null)
  const legLeftRef = useRef<SVGPathElement>(null)
  const legRightRef = useRef<SVGPathElement>(null)
  const beakLowerRef = useRef<SVGPathElement>(null)
  const shadowRef = useRef<SVGEllipseElement>(null)
  const spotlightLRef = useRef<SVGPolygonElement>(null)
  const spotlightRRef = useRef<SVGPolygonElement>(null)
  const notesRef = useRef<SVGGElement>(null)

  useEffect(() => {
    playBirbDanceCue()
    const burst1 = window.setTimeout(() => {
      fireTabletConfetti({
        particleCount: 55,
        spread: 85,
        origin: { x: 0.18, y: 0.78 },
        colors: ['#38bdf8', '#fde047', '#f472b6', '#ffffff'],
      })
      fireTabletConfetti({
        particleCount: 55,
        spread: 85,
        origin: { x: 0.82, y: 0.78 },
        colors: ['#38bdf8', '#fde047', '#f472b6', '#ffffff'],
      })
    }, 250)

    const burst2 = window.setTimeout(() => {
      fireTabletConfetti({
        particleCount: 45,
        spread: 90,
        origin: { x: 0.5, y: 0.62 },
        colors: ['#22d3ee', '#fde047', '#fb7185', '#a78bfa'],
      })
    }, 2350)

    return () => {
      window.clearTimeout(burst1)
      window.clearTimeout(burst2)
    }
  }, [])

  useEffect(() => {
    let rafId = 0
    const start = performance.now()
    // 144 BPM energetic floss groove: each beat = 0.416s
    const BPM = 144
    const beatsPerSec = BPM / 60

    // 6-beat authentic Floss cycle:
    // beat 0: arms RIGHT (front), hips LEFT
    // beat 1: arms LEFT  (front), hips RIGHT
    // beat 2: arms RIGHT (BACK),  hips LEFT
    // beat 3: arms LEFT  (front), hips RIGHT
    // beat 4: arms RIGHT (front), hips LEFT
    // beat 5: arms LEFT  (BACK),  hips RIGHT
    const beatTargets = [
      { armDir: 1, behind: false },
      { armDir: -1, behind: false },
      { armDir: 1, behind: true },
      { armDir: -1, behind: false },
      { armDir: 1, behind: false },
      { armDir: -1, behind: true },
    ]

    const easeInOutCubic = (x: number) =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2

    const tick = (now: number) => {
      if (!document.hidden) {
        const t = (now - start) / 1000
        const totalBeats = t * beatsPerSec
        const idx = Math.floor(totalBeats) % 6
        const prevIdx = (idx + 5) % 6
        const frac = totalBeats - Math.floor(totalBeats)
        const e = easeInOutCubic(frac)

        const from = beatTargets[prevIdx]
        const to = beatTargets[idx]

        // Smooth arm swing from -1 (full left) to +1 (full right)
        const swing = from.armDir + (to.armDir - from.armDir) * e
        // Hips pop strongly OPPOSITE to the arms — the signature Floss silhouette!
        const hipX = -swing * 34
        const hipY = Math.abs(Math.sin(totalBeats * Math.PI)) * -10
        const bodyTilt = -swing * 9.5

        // Switch front/back wing visibility cleanly at the midpoint of the swing
        const isBehind = frac < 0.5 ? from.behind : to.behind

        if (hipsGroupRef.current) {
          hipsGroupRef.current.setAttribute(
            'transform',
            `translate(${hipX.toFixed(1)}, ${hipY.toFixed(1)}) rotate(${bodyTilt.toFixed(2)} 250 250)`,
          )
        }

        // Secondary head-face & crest bounce lag
        if (headFeaturesRef.current) {
          const lookX = swing * 7
          const bobY = Math.sin(totalBeats * Math.PI * 2 - 0.5) * 2.5
          headFeaturesRef.current.setAttribute(
            'transform',
            `translate(${lookX.toFixed(1)}, ${bobY.toFixed(1)})`,
          )
        }
        if (crestRef.current) {
          const crestRot = swing * 12 + Math.sin(t * 14) * 3
          crestRef.current.setAttribute('transform', `rotate(${crestRot.toFixed(1)} 250 112)`)
        }

        // Beak happy bounce
        if (beakLowerRef.current) {
          const open = 1 + Math.abs(Math.sin(totalBeats * Math.PI)) * 5.5
          beakLowerRef.current.setAttribute('transform', `translate(0, ${open.toFixed(1)})`)
        }

        // Articulated Floss Wing-Arms:
        // Left shoulder at (142, 272), Right shoulder at (358, 272).
        // When swing = +1 (arms RIGHT):
        //   Left wing swings across body to the right (rotate ~ -72deg + slight reach x)
        //   Right wing swings outward to the right (rotate ~ -52deg)
        // When swing = -1 (arms LEFT):
        //   Right wing swings across body to the left (rotate ~ +72deg)
        //   Left wing swings outward to the left (rotate ~ +52deg)
        const leftRot = swing > 0 ? -swing * 58 : -swing * 44
        const rightRot = swing < 0 ? -swing * 58 : -swing * 44
        const leftShiftX = swing * 20
        const rightShiftX = swing * 20

        const leftTransform = `translate(${(hipX + leftShiftX).toFixed(1)}, ${(hipY + 26).toFixed(1)}) rotate(${leftRot.toFixed(1)} 148 264)`
        const rightTransform = `translate(${(hipX + rightShiftX).toFixed(1)}, ${(hipY + 26).toFixed(1)}) rotate(${rightRot.toFixed(1)} 352 264)`

        if (armLeftFrontRef.current && armLeftBackRef.current) {
          armLeftFrontRef.current.setAttribute('transform', leftTransform)
          armLeftBackRef.current.setAttribute('transform', leftTransform)
          // When swinging RIGHT behind back, left arm crosses behind; when swinging LEFT behind back, right arm crosses behind
          const leftBehind = isBehind && swing > 0
          armLeftFrontRef.current.setAttribute('opacity', leftBehind ? '0' : '1')
          armLeftBackRef.current.setAttribute('opacity', leftBehind ? '1' : '0')
        }

        if (armRightFrontRef.current && armRightBackRef.current) {
          armRightFrontRef.current.setAttribute('transform', rightTransform)
          armRightBackRef.current.setAttribute('transform', rightTransform)
          const rightBehind = isBehind && swing < 0
          armRightFrontRef.current.setAttribute('opacity', rightBehind ? '0' : '1')
          armRightBackRef.current.setAttribute('opacity', rightBehind ? '1' : '0')
        }

        // Dynamic planted legs connecting moving hips to planted brown feet!
        const hipLeftX = 208 + hipX * 0.85
        const hipRightX = 292 + hipX * 0.85
        const hipTopY = 368 + hipY
        if (legLeftRef.current) {
          legLeftRef.current.setAttribute(
            'd',
            `M ${hipLeftX.toFixed(1)},${hipTopY.toFixed(1)} Q ${((hipLeftX + 206) / 2).toFixed(1)},408 204,432`,
          )
        }
        if (legRightRef.current) {
          legRightRef.current.setAttribute(
            'd',
            `M ${hipRightX.toFixed(1)},${hipTopY.toFixed(1)} Q ${((hipRightX + 294) / 2).toFixed(1)},408 296,432`,
          )
        }

        // Ground shadow tracks hip sway
        if (shadowRef.current) {
          shadowRef.current.setAttribute('cx', (250 + hipX * 0.45).toFixed(1))
          shadowRef.current.setAttribute('rx', (130 - Math.abs(hipY) * 1.4).toFixed(1))
        }

        // Sweeping dance-party spotlights
        if (spotlightLRef.current && spotlightRRef.current) {
          const sweep = Math.sin(t * 2.2) * 14
          spotlightLRef.current.setAttribute('transform', `rotate(${(-14 + sweep).toFixed(1)} 0 0)`)
          spotlightRRef.current.setAttribute('transform', `rotate(${(14 - sweep).toFixed(1)} 500 0)`)
        }

        // Bouncing floating music notes
        if (notesRef.current) {
          const ny = Math.sin(totalBeats * Math.PI) * -9
          notesRef.current.setAttribute('transform', `translate(0, ${ny.toFixed(1)})`)
        }
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [])

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden select-none pointer-events-none">
      {/* Glowing radial dance-floor halo */}
      <div
        className="pointer-events-none absolute h-[74vmin] w-[74vmin] rounded-full opacity-90"
        style={{
          background:
            'radial-gradient(circle, rgba(254, 249, 195, 0.55) 0%, rgba(125, 211, 252, 0.28) 45%, rgba(30, 27, 75, 0) 72%)',
        }}
      />

      <div className="relative z-10 mt-14 h-[76vh] w-[84vw] max-w-[820px] max-h-[760px] flex items-center justify-center">
        <svg
          viewBox="0 0 500 500"
          className="h-full w-full block overflow-visible"
          shapeRendering="geometricPrecision"
          aria-hidden="true"
        >
          <defs>
            {/* Spherical 3D Plush Birb Body Gradient (matches birb.riv icy cyan!) */}
            <radialGradient id="birbBody3d" cx="38%" cy="28%" r="68%">
              <stop offset="0%" stopColor="#e8fdff" />
              <stop offset="38%" stopColor="#b5f4ff" />
              <stop offset="72%" stopColor="#6ed3ed" />
              <stop offset="100%" stopColor="#2f7099" />
            </radialGradient>

            {/* Glossy Cyan Wing & Crest 3D Gradient */}
            <radialGradient id="birbWing3d" cx="35%" cy="26%" r="72%">
              <stop offset="0%" stopColor="#5ff7ff" />
              <stop offset="48%" stopColor="#08c8ff" />
              <stop offset="100%" stopColor="#0277bd" />
            </radialGradient>

            {/* Cyan Face Mask 3D Gradient */}
            <linearGradient id="birbMask3d" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#26e8ff" />
              <stop offset="55%" stopColor="#00b8ff" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>

            {/* White Belly Bib 3D Gradient */}
            <radialGradient id="birbBelly3d" cx="46%" cy="24%" r="74%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="68%" stopColor="#e8f1f8" />
              <stop offset="100%" stopColor="#9fb8cc" />
            </radialGradient>

            {/* Plush 3D Brown Beak & Feet */}
            <radialGradient id="birbBeak3d" cx="38%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#b38262" />
              <stop offset="58%" stopColor="#7c4e32" />
              <stop offset="100%" stopColor="#422616" />
            </radialGradient>
            <linearGradient id="birbFoot3d" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#946040" />
              <stop offset="65%" stopColor="#6b4026" />
              <stop offset="100%" stopColor="#422514" />
            </linearGradient>

            {/* Dance Floor Glow */}
            <radialGradient id="birbFloorShadow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0f172a" stopOpacity="0.65" />
              <stop offset="58%" stopColor="#94a3b8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#94a3b8" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="discoBeamL" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="discoBeamR" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f472b6" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#f472b6" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle Sweeping Party Spotlights */}
          <polygon ref={spotlightLRef} points="0,0 190,480 40,480" fill="url(#discoBeamL)" />
          <polygon ref={spotlightRRef} points="500,0 460,480 310,480" fill="url(#discoBeamR)" />

          {/* Floating Music Notes */}
          <g ref={notesRef} opacity="0.88">
            <text x="68" y="138" fontSize="34" fill="#fde047" fontWeight="900">♪</text>
            <text x="412" y="122" fontSize="38" fill="#f472b6" fontWeight="900">♫</text>
            <text x="424" y="218" fontSize="26" fill="#67e8f9" fontWeight="900">✦</text>
            <text x="64" y="226" fontSize="24" fill="#fde047" fontWeight="900">✦</text>
          </g>

          {/* Soft 3D Ground Shadow */}
          <ellipse ref={shadowRef} cx="250" cy="442" rx="130" ry="30" fill="url(#birbFloorShadow)" />

          {/* Planted 3D Brown Legs & Feet (anchored to dance floor while hips swing!) */}
          <path
            ref={legLeftRef}
            d="M 208,368 Q 206,408 204,432"
            fill="none"
            stroke="url(#birbFoot3d)"
            strokeWidth="22"
            strokeLinecap="round"
          />
          <path
            ref={legRightRef}
            d="M 292,368 Q 294,408 296,432"
            fill="none"
            stroke="url(#birbFoot3d)"
            strokeWidth="22"
            strokeLinecap="round"
          />
          {/* Left 3-toed foot */}
          <g transform="translate(198, 434)">
            <ellipse cx="-16" cy="4" rx="18" ry="11" fill="url(#birbFoot3d)" />
            <ellipse cx="4" cy="7" rx="18" ry="11" fill="url(#birbFoot3d)" />
            <ellipse cx="20" cy="4" rx="15" ry="10" fill="url(#birbFoot3d)" />
          </g>
          {/* Right 3-toed foot */}
          <g transform="translate(302, 434)">
            <ellipse cx="-20" cy="4" rx="15" ry="10" fill="url(#birbFoot3d)" />
            <ellipse cx="-4" cy="7" rx="18" ry="11" fill="url(#birbFoot3d)" />
            <ellipse cx="16" cy="4" rx="18" ry="11" fill="url(#birbFoot3d)" />
          </g>

          {/* ============================================================== */}
          {/* BACK-SWINGING FLOSS WINGS (rendered BEHIND Birb's round body!) */}
          {/* ============================================================== */}
          <g ref={armLeftBackRef} opacity="0">
            <path
              d="M 148,264 C 118,288 106,344 128,378 C 142,396 164,386 168,360 C 174,332 174,290 162,262 Z"
              fill="url(#birbWing3d)"
              stroke="#0369a1"
              strokeWidth="2"
            />
          </g>
          <g ref={armRightBackRef} opacity="0">
            <path
              d="M 352,264 C 382,288 394,344 372,378 C 358,396 336,386 332,360 C 326,332 326,290 338,262 Z"
              fill="url(#birbWing3d)"
              stroke="#0369a1"
              strokeWidth="2"
            />
          </g>

          {/* ============================================================== */}
          {/* ROUND 3D PLUSH BIRB BODY & FACE (swings opposite the arms!)    */}
          {/* ============================================================== */}
          <g ref={hipsGroupRef}>
            {/* Plush Cyan Head Crest & Side Tuft */}
            <g ref={crestRef}>
              <path
                d="M 226,128 C 216,84 252,58 282,70 C 296,76 292,102 278,112 C 290,112 292,126 276,132 Z"
                fill="url(#birbWing3d)"
              />
              <path
                d="M 326,142 C 352,118 378,136 372,166 C 368,180 352,184 342,174 Z"
                fill="url(#birbWing3d)"
              />
            </g>

            {/* Spherical 3D Plush Body */}
            <circle cx="250" cy="252" r="128" fill="url(#birbBody3d)" />

            {/* Soft Scalloped White Belly Bib */}
            <path
              d="M 142,318 C 154,296 176,288 192,296 C 212,324 268,326 294,296 C 314,286 340,298 356,320 C 332,364 294,381 250,381 C 204,381 164,362 142,318 Z"
              fill="url(#birbBelly3d)"
            />

            {/* Face Group (Mask, Emerald-Rimmed Eyes, Happy 3D Beak) */}
            <g ref={headFeaturesRef}>
              {/* Subtle soft shadow under cyan mask */}
              <path
                d="M 196,174 C 156,174 140,204 144,234 C 148,266 176,282 212,276 C 228,273 238,266 250,266 C 262,266 272,273 288,276 C 324,282 352,266 356,234 C 360,204 344,174 304,174 C 282,174 264,186 250,196 C 236,186 218,174 196,174 Z"
                fill="#0c4a6e"
                opacity="0.22"
                transform="translate(2, 5)"
              />
              {/* Glossy Cyan Goggle Mask */}
              <path
                d="M 196,174 C 156,174 140,204 144,234 C 148,266 176,282 212,276 C 228,273 238,266 250,266 C 262,266 272,273 288,276 C 324,282 352,266 356,234 C 360,204 344,174 304,174 C 282,174 264,186 250,196 C 236,186 218,174 196,174 Z"
                fill="url(#birbMask3d)"
              />

              {/* Left Eye with Emerald Rim + Glossy Catchlight */}
              <circle cx="196" cy="222" r="24" fill="#10b981" />
              <circle cx="196" cy="222" r="21" fill="#1e242b" />
              <circle cx="203" cy="212" r="6.5" fill="#ffffff" />
              <circle cx="189" cy="230" r="2.6" fill="#ffffff" opacity="0.5" />

              {/* Right Eye with Emerald Rim + Glossy Catchlight */}
              <circle cx="304" cy="222" r="24" fill="#10b981" />
              <circle cx="304" cy="222" r="21" fill="#1e242b" />
              <circle cx="311" cy="212" r="6.5" fill="#ffffff" />
              <circle cx="297" cy="230" r="2.6" fill="#ffffff" opacity="0.5" />

              {/* Happy Open 3D Brown Beak */}
              <ellipse cx="250" cy="272" rx="22" ry="13" fill="#2a150b" />
              <path
                ref={beakLowerRef}
                d="M 228,270 Q 250,294 272,270 Q 250,278 228,270 Z"
                fill="url(#birbBeak3d)"
              />
              <path
                d="M 222,268 C 226,242 274,242 278,268 Q 250,279 222,268 Z"
                fill="url(#birbBeak3d)"
              />
            </g>
          </g>

          {/* ============================================================== */}
          {/* FRONT-SWINGING FLOSS WINGS (rendered IN FRONT of white belly!) */}
          {/* ============================================================== */}
          <g ref={armLeftFrontRef}>
            <path
              d="M 148,264 C 118,288 106,344 128,378 C 142,396 164,386 168,360 C 174,332 174,290 162,262 Z"
              fill="url(#birbWing3d)"
              stroke="#0284c7"
              strokeWidth="1.5"
            />
            <path
              d="M 136,288 Q 128,334 140,368"
              fill="none"
              stroke="#a5f3fc"
              strokeWidth="3.5"
              strokeLinecap="round"
              opacity="0.55"
            />
          </g>
          <g ref={armRightFrontRef}>
            <path
              d="M 352,264 C 382,288 394,344 372,378 C 358,396 336,386 332,360 C 326,332 326,290 338,262 Z"
              fill="url(#birbWing3d)"
              stroke="#0284c7"
              strokeWidth="1.5"
            />
            <path
              d="M 364,288 Q 372,334 360,368"
              fill="none"
              stroke="#a5f3fc"
              strokeWidth="3.5"
              strokeLinecap="round"
              opacity="0.55"
            />
          </g>
        </svg>
      </div>
    </div>
  )
}
