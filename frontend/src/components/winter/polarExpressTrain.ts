import { elSVG, f1 } from './polarExpressScenes'

export interface ConsistHandles {
  root: SVGGElement
  driveWheels: SVGGElement[]
  smallWheels: SVGGElement[]
  sideRod: SVGGElement
  mainRod: SVGLineElement
  crosshead: SVGRectElement
  pistonRod: SVGLineElement
  valveRod: SVGLineElement
  cars: Array<{ el: SVGGElement; bx: number; by: number }>
  boardingDoors: SVGGElement[]
  /** Consist-local x of each coach's boarding step (observation, passenger, dining). */
  doorLocalX: number[]
  stackLocal: [number, number]
  cylinderLocal: [number, number]
}

/** Total consist extent in local units: rear of observation car to cowcatcher tip. */
export const CONSIST_REAR_X = -1346
export const CONSIST_FRONT_X = 206

export interface TrackHandles {
  root: SVGGElement
  ties: SVGGElement
  spacing: number
}

/**
 * Shared track bed used by every scene so the one train model always sits on
 * real rails. Local rail-top is y = 0, which is exactly where the consist's
 * wheels touch, so a train placed in the same transform can never float.
 * The far rail and angled ties give a slight above-the-horizon ground plane.
 */
export function buildTrack(
  x0: number,
  x1: number,
  opts: { ballast?: boolean; spacing?: number } = {},
): TrackHandles {
  const spacing = opts.spacing ?? 34
  const root = elSVG('g')
  if (opts.ballast !== false) {
    root.appendChild(elSVG('polygon', { points: `${x0},-10 ${x1},-10 ${x1},18 ${x0},18`, fill: '#1a2332' }))
    root.appendChild(elSVG('rect', { x: x0, y: -12, width: x1 - x0, height: 4, style: 'fill: var(--pe-snow)', opacity: 0.85 }))
    root.appendChild(elSVG('rect', { x: x0, y: 15, width: x1 - x0, height: 5, style: 'fill: var(--pe-snow)', opacity: 0.7 }))
  }
  // Far rail sits slightly "up" the ground plane, partly hidden behind the train
  root.appendChild(elSVG('rect', { x: x0, y: -8, width: x1 - x0, height: 2.4, fill: '#94a3b8', opacity: 0.75 }))
  const ties = elSVG('g')
  let tiesD = ''
  for (let x = x0 - spacing * 2; x <= x1 + spacing * 2; x += spacing) {
    tiesD += `M${f1(x)},-6 L${f1(x + 15)},-6 L${f1(x + 19)},6 L${f1(x + 3)},6 Z `
  }
  ties.appendChild(elSVG('path', { d: tiesD, fill: '#3a2416' }))
  root.appendChild(ties)
  // Near rail: polished head with dark web shadow; wheels rest on its top edge (y = 0)
  root.appendChild(elSVG('rect', { x: x0, y: 0, width: x1 - x0, height: 3, fill: '#dbe4ee' }))
  root.appendChild(elSVG('rect', { x: x0, y: 3, width: x1 - x0, height: 2, fill: '#334155' }))
  return { root, ties, spacing }
}

/**
 * Builds the museum-grade side/angled Pere Marquette No. 1225 (2-8-4 Berkshire)
 * with 3D crowned roofs, cast underframe shadows, openable station boarding vestibules,
 * Hot Chocolate dining car, Golden Ticket coach, Observation car with rooftop Hobo,
 * Advent parcel car, Coal Tender, and full Walschaerts valve-gear kinematics.
 * Rail top is y = 0; consist spans x = -1340 .. +210.
 */
export function buildBerkshireConsist(parcelCount: number, omitMovingGear = false): ConsistHandles {
  const root = elSVG('g')
  const driveWheels: SVGGElement[] = []
  const smallWheels: SVGGElement[] = []
  const cars: Array<{ el: SVGGElement; bx: number; by: number }> = []
  const boardingDoors: SVGGElement[] = []
  const doorLocalX: number[] = []

  // Soft rail contact shadow grounding the entire consist on track
  root.appendChild(elSVG('ellipse', { cx: -560, cy: 2, rx: 770, ry: 7, fill: '#020611', opacity: 0.45 }))

  const makeSmallWheel = (r = 11.5) => {
    const wg = elSVG('g')
    wg.appendChild(elSVG('circle', { r, fill: '#111827', stroke: '#cbd5e1', 'stroke-width': 2.2 }))
    wg.appendChild(elSVG('line', { x1: -(r - 2), y1: 0, x2: r - 2, y2: 0, stroke: '#94a3b8', 'stroke-width': 1.5 }))
    wg.appendChild(elSVG('line', { x1: 0, y1: -(r - 2), x2: 0, y2: r - 2, stroke: '#94a3b8', 'stroke-width': 1.5 }))
    wg.appendChild(elSVG('circle', { r: 3.2, fill: 'url(#peBrassGrad)' }))
    smallWheels.push(wg)
    return wg
  }

  const makePullmanBogie = (cx: number) => {
    const bg = elSVG('g', { transform: `translate(${cx}, -12)` })
    bg.appendChild(elSVG('rect', { x: -35, y: -7, width: 70, height: 7, rx: 2, fill: '#0b111d', stroke: '#475569', 'stroke-width': 1 }))
    bg.appendChild(elSVG('path', { d: 'M-24,-1 Q0,5 24,-1', stroke: '#64748b', 'stroke-width': 1.8, fill: 'none' }))
    if (!omitMovingGear) {
      for (const wx of [-22, 0, 22]) {
        const wrap = elSVG('g', { transform: `translate(${wx}, 0)` })
        wrap.appendChild(makeSmallWheel(11))
        bg.appendChild(wrap)
      }
    }
    return bg
  }

  const buildPullmanCoach = (
    bx: number,
    kind: 'observation' | 'passenger' | 'dining',
  ) => {
    const cg = elSVG('g', { transform: `translate(${bx}, 0)` })
    // Heavy coupler & accordion vestibule bellows
    cg.appendChild(elSVG('rect', { x: 252, y: -23, width: 32, height: 7, rx: 2, fill: '#090f1a' }))
    cg.appendChild(elSVG('rect', { x: 256, y: -96, width: 12, height: 75, rx: 2, fill: '#151e2e', stroke: '#090f1a', 'stroke-width': 1.2 }))
    for (let fy = -92; fy < -24; fy += 8) {
      cg.appendChild(elSVG('line', { x1: 257, y1: fy, x2: 267, y2: fy, stroke: '#334155', 'stroke-width': 1 }))
    }

    // Heavy iron underframe, air reservoirs & battery boxes
    cg.appendChild(elSVG('rect', { x: 16, y: -25, width: 228, height: 9, rx: 2, fill: '#0a101c' }))
    cg.appendChild(elSVG('rect', { x: 96, y: -20, width: 66, height: 10, rx: 2, fill: '#162032', stroke: '#334155', 'stroke-width': 1 }))

    // Main Pullman Midnight-Navy Body + Crimson Window Belt + 3D Eave Shadow
    cg.appendChild(elSVG('rect', { x: 6, y: -98, width: 250, height: 75, rx: 4, fill: 'url(#pePullmanNavy)', stroke: '#060c16', 'stroke-width': 1.6 }))
    cg.appendChild(elSVG('rect', { x: 7, y: -80, width: 248, height: 35, fill: 'url(#pePullmanCrimson)' }))
    cg.appendChild(elSVG('rect', { x: 7, y: -96, width: 248, height: 5, fill: '#020611', opacity: 0.42 }))
    // Brushed gold pinstripes
    cg.appendChild(elSVG('line', { x1: 8, y1: -80, x2: 254, y2: -80, stroke: '#eab308', 'stroke-width': 1.6 }))
    cg.appendChild(elSVG('line', { x1: 8, y1: -45, x2: 254, y2: -45, stroke: '#eab308', 'stroke-width': 1.6 }))
    cg.appendChild(elSVG('line', { x1: 8, y1: -28, x2: 254, y2: -28, stroke: '#eab308', 'stroke-width': 1.1, opacity: 0.72 }))

    // 3D Crowned Clerestory Roof + Torpedo Vents + Snow Pillow
    cg.appendChild(elSVG('path', { d: 'M-2,-98 Q131,-116 264,-98 Z', fill: 'url(#peRoofCrown)', stroke: '#090f1a', 'stroke-width': 1.2 }))
    cg.appendChild(elSVG('rect', { x: 24, y: -112, width: 214, height: 9, rx: 3, fill: '#283548', stroke: '#0f172a', 'stroke-width': 1 }))
    for (const vx of [52, 108, 164, 212]) {
      cg.appendChild(elSVG('rect', { x: vx, y: -116, width: 9, height: 4, rx: 1.5, fill: '#475569' }))
    }
    cg.appendChild(
      elSVG('path', {
        d: 'M4,-99 Q131,-114 258,-99',
        stroke: 'var(--pe-snow)',
        'stroke-width': 4.4,
        'stroke-linecap': 'round',
        fill: 'none',
        opacity: 0.92,
      }),
    )

    // Warm Boarding Vestibule Door (illuminates & drops golden light spill onto platform when stopped!)
    const bDoor = elSVG('g', { style: 'opacity: 0; transition: opacity 0.45s ease' })
    const dx = kind === 'observation' ? 236 : 12
    bDoor.appendChild(elSVG('polygon', { points: `${dx},-24 ${dx + 16},-24 ${dx + 34},6 ${dx - 18},6`, fill: 'url(#peLampCone)' }))
    bDoor.appendChild(elSVG('rect', { x: dx, y: -82, width: 16, height: 58, rx: 2, fill: 'url(#peWinInteriorGrad)', stroke: '#eab308', 'stroke-width': 1.2 }))
    // Brass fold-down boarding step-box
    bDoor.appendChild(elSVG('rect', { x: dx + 1, y: -11, width: 14, height: 7, rx: 1, fill: 'url(#peBrassGrad)', stroke: '#451a03', 'stroke-width': 0.9 }))
    cg.appendChild(bDoor)
    boardingDoors.push(bDoor)
    doorLocalX.push(bx + dx + 8)

    // 5 Recessed Arched Pullman Windows with Interior Storytelling
    const winXs = [32, 74, 116, 158, 200]
    winXs.forEach((wx, wi) => {
      // Recessed outer bevel
      cg.appendChild(
        elSVG('path', {
          d: `M${wx - 1},-49 L${wx - 1},-70 Q${wx - 1},-77 ${wx + 7},-77 L${wx + 25},-77 Q${wx + 33},-77 ${wx + 33},-70 L${wx + 33},-49 Z`,
          fill: '#230909',
        }),
      )
      cg.appendChild(
        elSVG('path', {
          d: `M${wx},-50 L${wx},-69 Q${wx},-75 ${wx + 7},-75 L${wx + 25},-75 Q${wx + 32},-75 ${wx + 32},-69 L${wx + 32},-50 Z`,
          fill: 'url(#peWinInteriorGrad)',
          style: 'opacity: var(--pe-win-op)',
        }),
      )
      cg.appendChild(elSVG('line', { x1: wx + 16, y1: -75, x2: wx + 16, y2: -50, stroke: '#451a03', 'stroke-width': 1.4 }))
      cg.appendChild(
        elSVG('path', {
          d: `M${wx + 1},-73 Q${wx + 6},-63 ${wx + 1},-53 M${wx + 31},-73 Q${wx + 26},-63 ${wx + 31},-53`,
          stroke: '#7f1d1d',
          'stroke-width': 2.2,
          fill: 'none',
          opacity: 0.62,
        }),
      )

      if (kind === 'dining') {
        if (wi === 1 || wi === 3) {
          cg.appendChild(elSVG('circle', { cx: wx + 11, cy: -59, r: 4, fill: '#451a03', opacity: 0.8 }))
          cg.appendChild(elSVG('rect', { x: wx + 8, y: -70, width: 6, height: 7, rx: 2, fill: '#ffffff' }))
          cg.appendChild(elSVG('line', { x1: wx + 15, y1: -57, x2: wx + 27, y2: -57, stroke: '#451a03', 'stroke-width': 1.8 }))
          cg.appendChild(elSVG('rect', { x: wx + 20, y: -62, width: 4, height: 4.5, rx: 0.8, fill: '#ffffff' }))
        } else {
          cg.appendChild(elSVG('polygon', { points: `${wx + 12},-56 ${wx + 20},-56 ${wx + 18},-63 ${wx + 14},-63`, fill: '#fffbeb' }))
          cg.appendChild(elSVG('circle', { cx: wx + 7, cy: -56, r: 3.6, fill: '#451a03', opacity: 0.72 }))
          cg.appendChild(elSVG('circle', { cx: wx + 25, cy: -56, r: 3.6, fill: '#451a03', opacity: 0.72 }))
        }
      } else if (kind === 'passenger') {
        if (wi === 2) {
          cg.appendChild(elSVG('circle', { cx: wx + 10, cy: -60, r: 4.2, fill: '#1e293b', opacity: 0.88 }))
          cg.appendChild(elSVG('rect', { x: wx + 6, y: -66, width: 9, height: 2.5, fill: '#0f172a' }))
          cg.appendChild(elSVG('rect', { x: wx + 19, y: -62, width: 7, height: 4, rx: 0.6, fill: '#fef08a', stroke: '#ca8a04', 'stroke-width': 0.6 }))
        } else {
          cg.appendChild(elSVG('circle', { cx: wx + 10, cy: -56, r: 3.8, fill: '#451a03', opacity: 0.7 }))
          cg.appendChild(elSVG('circle', { cx: wx + 23, cy: -57, r: 3.5, fill: '#451a03', opacity: 0.7 }))
        }
      } else {
        cg.appendChild(elSVG('polygon', { points: `${wx + 12},-55 ${wx + 20},-55 ${wx + 18},-62 ${wx + 14},-62`, fill: '#fef9c3' }))
      }
    })

    if (kind === 'observation') {
      cg.appendChild(elSVG('path', { d: 'M-16,-98 L8,-98 L8,-92 L-14,-92 Z', fill: '#7f1d1d' }))
      cg.appendChild(elSVG('path', { d: 'M-14,-53 L8,-53 M-14,-53 L-14,-24 M-6,-53 L-6,-24 M2,-53 L2,-24', stroke: 'url(#peBrassGrad)', 'stroke-width': 2 }))
      cg.appendChild(elSVG('circle', { cx: -14, cy: -39, r: 9.5, fill: '#fef3c7', stroke: 'url(#peBrassGrad)', 'stroke-width': 2 }))
      cg.appendChild(elSVG('circle', { cx: -14, cy: -63, r: 18, fill: 'url(#peWarmHalo)', style: 'opacity: var(--pe-lantern-op)' }))
      cg.appendChild(elSVG('circle', { cx: -14, cy: -63, r: 3.8, fill: '#ef4444', stroke: '#fde047', 'stroke-width': 1 }))

      // Rooftop Hobo + Flickering Tin-Can Campfire
      const hobo = elSVG('g', { transform: 'translate(136, -113)' })
      hobo.appendChild(elSVG('circle', { cx: 18, cy: -6, r: 20, fill: 'url(#peWarmHalo)', opacity: 0.76 }))
      hobo.appendChild(elSVG('rect', { x: 14, y: -4, width: 8, height: 5, rx: 1, fill: '#334155' }))
      hobo.appendChild(elSVG('path', { class: 'pe-hobo-fire', d: 'M18,-16 C22,-10 22,-5 18,-4 C14,-5 14,-10 18,-16 Z', fill: '#fb923c' }))
      hobo.appendChild(elSVG('path', { d: 'M-8,1 L4,1 L2,-12 L-6,-12 Z', fill: '#1e293b' }))
      hobo.appendChild(elSVG('circle', { cx: -2, cy: -15, r: 4, fill: '#334155' }))
      hobo.appendChild(elSVG('rect', { x: -6, y: -23, width: 8, height: 6, rx: 1, fill: '#0f172a' }))
      hobo.appendChild(elSVG('line', { x1: 1, y1: -10, x2: 11, y2: -8, stroke: '#334155', 'stroke-width': 2.2, 'stroke-linecap': 'round' }))
      cg.appendChild(hobo)
    }

    cg.appendChild(makePullmanBogie(52))
    cg.appendChild(makePullmanBogie(210))

    root.appendChild(cg)
    cars.push({ el: cg, bx, by: 0 })
  }

  buildPullmanCoach(-1330, 'observation')
  buildPullmanCoach(-1052, 'passenger')
  buildPullmanCoach(-774, 'dining')

  // Heavyweight Express Baggage / Advent Parcel Car (x = -496)
  {
    const bg = elSVG('g', { transform: 'translate(-496, 0)' })
    bg.appendChild(elSVG('rect', { x: 198, y: -23, width: 32, height: 7, rx: 2, fill: '#090f1a' }))
    bg.appendChild(elSVG('rect', { x: 6, y: -94, width: 196, height: 72, rx: 4, fill: 'url(#pePullmanNavy)', stroke: '#060c16', 'stroke-width': 1.6 }))
    bg.appendChild(elSVG('rect', { x: 7, y: -76, width: 194, height: 31, fill: 'url(#pePullmanCrimson)' }))
    bg.appendChild(elSVG('line', { x1: 8, y1: -76, x2: 200, y2: -76, stroke: '#eab308', 'stroke-width': 1.5 }))
    bg.appendChild(elSVG('line', { x1: 8, y1: -45, x2: 200, y2: -45, stroke: '#eab308', 'stroke-width': 1.5 }))
    bg.appendChild(elSVG('path', { d: 'M0,-94 Q104,-109 208,-94 Z', fill: 'url(#peRoofCrown)' }))
    bg.appendChild(elSVG('path', { d: 'M6,-95 Q104,-107 202,-95', stroke: 'var(--pe-snow)', 'stroke-width': 4, fill: 'none' }))
    bg.appendChild(elSVG('rect', { x: 58, y: -80, width: 92, height: 52, rx: 2, fill: '#231208', stroke: '#eab308', 'stroke-width': 1.4 }))
    bg.appendChild(elSVG('rect', { x: 60, y: -78, width: 88, height: 48, fill: 'url(#peWinInteriorGrad)', opacity: 0.78 }))
    const giftColors = ['#dc2626', '#16a34a', '#2563eb', '#d97706', '#9333ea']
    const shownBoxes = Math.min(8, Math.max(2, Math.ceil((parcelCount / 24) * 8)))
    for (let i = 0; i < shownBoxes; i++) {
      const col = i % 4
      const row = Math.floor(i / 4)
      const gx = 65 + col * 20
      const gy = -47 - row * 16
      bg.appendChild(elSVG('rect', { x: gx, y: gy, width: 17, height: 15, rx: 1.5, fill: giftColors[i % giftColors.length] }))
      bg.appendChild(elSVG('rect', { x: gx + 7, y: gy, width: 3, height: 15, fill: '#fef08a' }))
    }
    bg.appendChild(elSVG('circle', { cx: 32, cy: -60, r: 8, fill: 'none', stroke: '#15803d', 'stroke-width': 3.5 }))
    bg.appendChild(elSVG('circle', { cx: 32, cy: -68, r: 2.5, fill: '#ef4444' }))
    bg.appendChild(makePullmanBogie(44))
    bg.appendChild(makePullmanBogie(162))
    root.appendChild(bg)
    cars.push({ el: bg, bx: -496, by: 0 })
  }

  // Heavy Riveted Pere Marquette Coal Tender (x = -274)
  {
    const tg = elSVG('g', { transform: 'translate(-274, 0)' })
    tg.appendChild(elSVG('rect', { x: 158, y: -24, width: 28, height: 7, rx: 2, fill: '#090f1a' }))
    tg.appendChild(elSVG('path', { d: 'M16,-88 C32,-108 68,-114 104,-106 C126,-104 142,-96 152,-88 Z', fill: '#090d14' }))
    tg.appendChild(elSVG('path', { d: 'M32,-92 C54,-106 86,-106 118,-96 Z', fill: '#1e293b', opacity: 0.72 }))
    tg.appendChild(elSVG('rect', { x: 6, y: -88, width: 156, height: 66, rx: 3, fill: 'url(#peBoilerGrad)', stroke: '#070a10', 'stroke-width': 1.6 }))
    tg.appendChild(elSVG('rect', { x: 12, y: -82, width: 144, height: 54, rx: 2, fill: 'none', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.1, opacity: 0.85 }))
    const label = elSVG('text', {
      x: 84,
      y: -51,
      'text-anchor': 'middle',
      fill: '#fef08a',
      'font-family': 'Georgia, serif',
      'font-size': 12.5,
      'font-weight': 700,
      'letter-spacing': 2.2,
    })
    label.textContent = 'POLAR EXPRESS'
    tg.appendChild(label)
    tg.appendChild(makePullmanBogie(42))
    tg.appendChild(makePullmanBogie(126))
    root.appendChild(tg)
    cars.push({ el: tg, bx: -274, by: 0 })
  }

  // PERE MARQUETTE NO. 1225 — 2-8-4 BERKSHIRE STEAM LOCOMOTIVE (x = -98)
  const loco = elSVG('g', { transform: 'translate(-98, 0)' })
  loco.appendChild(
    elSVG('polygon', {
      points: '274,-92 790,-188 790,16 274,-74',
      fill: 'url(#peHeadlightCone)',
      style: 'opacity: var(--pe-headlight-op)',
    }),
  )
  loco.appendChild(elSVG('rect', { x: 6, y: -34, width: 266, height: 12, rx: 2, fill: '#0b111d', stroke: '#1e293b', 'stroke-width': 1 }))
  loco.appendChild(elSVG('ellipse', { cx: 48, cy: -19, rx: 28, ry: 7.5, fill: '#ea580c', opacity: 0.6 }))

  // Engineer's Cab
  loco.appendChild(elSVG('rect', { x: 2, y: -118, width: 68, height: 86, rx: 4, fill: 'url(#peBoilerGrad)', stroke: '#05080f', 'stroke-width': 1.6 }))
  loco.appendChild(elSVG('path', { d: 'M-6,-118 Q36,-130 74,-118 L68,-125 Q36,-134 0,-125 Z', fill: 'url(#peRoofCrown)' }))
  loco.appendChild(elSVG('path', { d: 'M-4,-120 Q36,-130 72,-120', stroke: 'var(--pe-snow)', 'stroke-width': 3.6, fill: 'none' }))
  loco.appendChild(elSVG('rect', { x: 16, y: -106, width: 38, height: 32, rx: 5, fill: 'url(#peWinInteriorGrad)', stroke: '#451a03', 'stroke-width': 1.8 }))
  loco.appendChild(elSVG('circle', { cx: 24, cy: -84, r: 12, fill: '#ea580c', opacity: 0.65 }))
  loco.appendChild(elSVG('circle', { cx: 39, cy: -88, r: 5.5, fill: '#1e293b' }))
  loco.appendChild(elSVG('path', { d: 'M34,-93 L47,-92 L44,-96 L35,-96 Z', fill: '#0f172a' }))
  const numText = elSVG('text', {
    x: 36,
    y: -51,
    'text-anchor': 'middle',
    fill: '#fde047',
    'font-family': 'Georgia, serif',
    'font-size': 13,
    'font-weight': 700,
    'letter-spacing': 1.2,
  })
  numText.textContent = '1225'
  loco.appendChild(numText)
  loco.appendChild(elSVG('polygon', { points: '82,-64 88,-68 94,-64 88,-60', fill: '#dc2626', stroke: '#fde047', 'stroke-width': 0.8 }))

  // Cylindrical Boiler + Riveted Smokebox
  loco.appendChild(elSVG('rect', { x: 68, y: -110, width: 152, height: 72, rx: 5, fill: 'url(#peBoilerGrad)', stroke: '#05080f', 'stroke-width': 1.6 }))
  loco.appendChild(elSVG('rect', { x: 216, y: -108, width: 54, height: 70, rx: 6, fill: 'url(#peSmokeboxGrad)', stroke: '#090d16', 'stroke-width': 1.6 }))
  loco.appendChild(elSVG('line', { x1: 74, y1: -96, x2: 212, y2: -96, stroke: '#94a3b8', 'stroke-width': 2.4, opacity: 0.38, 'stroke-linecap': 'round' }))
  for (const bx of [104, 142, 180, 215]) {
    loco.appendChild(elSVG('rect', { x: bx, y: -110, width: 4, height: 72, fill: 'url(#peBrassGrad)' }))
  }
  loco.appendChild(elSVG('rect', { x: 68, y: -48, width: 198, height: 4.5, fill: '#1e293b' }))
  loco.appendChild(elSVG('line', { x1: 68, y1: -46, x2: 266, y2: -46, stroke: '#f8fafc', 'stroke-width': 1.3, opacity: 0.88 }))
  loco.appendChild(elSVG('line', { x1: 72, y1: -89, x2: 262, y2: -89, stroke: 'url(#peBrassGrad)', 'stroke-width': 1.9 }))

  // Domes, Swinging Bell, Whistle & Crowned Stack
  loco.appendChild(elSVG('path', { d: 'M112,-110 C112,-128 144,-128 144,-110 Z', fill: '#1e293b', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.2 }))
  loco.appendChild(elSVG('path', { d: 'M166,-110 C166,-126 196,-126 196,-110 Z', fill: '#1e293b', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.2 }))
  const bellG = elSVG('g', { transform: 'translate(206, -120)' })
  bellG.appendChild(elSVG('path', { d: 'M-5,10 L-4,0 L4,0 L5,10', fill: 'none', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.6 }))
  bellG.appendChild(elSVG('path', { class: 'pe-bell-swing', d: 'M-5,8 L5,8 L3,1 L-3,1 Z', fill: 'url(#peBrassGrad)' }))
  loco.appendChild(bellG)
  loco.appendChild(elSVG('rect', { x: 96, y: -122, width: 3.5, height: 12, rx: 1, fill: 'url(#peBrassGrad)' }))
  loco.appendChild(elSVG('polygon', { points: '231,-108 253,-108 257,-134 227,-134', fill: 'url(#peSmokeboxGrad)', stroke: '#0f172a', 'stroke-width': 1.4 }))
  loco.appendChild(elSVG('rect', { x: 225, y: -137, width: 34, height: 4.5, rx: 2, fill: 'url(#peBrassGrad)' }))

  // Headlamp, Holiday Wreath & Slatted Cowcatcher Pilot
  loco.appendChild(elSVG('rect', { x: 252, y: -116, width: 18, height: 8, rx: 1.5, fill: '#0f172a', stroke: '#eab308', 'stroke-width': 0.9 }))
  loco.appendChild(elSVG('rect', { x: 266, y: -93, width: 14, height: 18, rx: 3, fill: 'url(#peBrassGrad)', stroke: '#451a03', 'stroke-width': 1 }))
  loco.appendChild(elSVG('circle', { cx: 279, cy: -84, r: 7, fill: '#ffffff' }))
  loco.appendChild(elSVG('circle', { cx: 270, cy: -66, r: 8.5, fill: 'none', stroke: '#15803d', 'stroke-width': 3.5 }))
  loco.appendChild(elSVG('circle', { cx: 270, cy: -74, r: 2.6, fill: '#ef4444' }))
  loco.appendChild(elSVG('polygon', { points: '266,-36 304,-4 266,-4', fill: '#1e293b', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.5 }))
  loco.appendChild(elSVG('line', { x1: 275, y1: -4, x2: 266, y2: -28, stroke: '#94a3b8', 'stroke-width': 1.4 }))
  loco.appendChild(elSVG('line', { x1: 286, y1: -4, x2: 266, y2: -20, stroke: '#94a3b8', 'stroke-width': 1.4 }))

  if (!omitMovingGear) {
    for (const tx of [18, 46]) {
      const tw = elSVG('g', { transform: `translate(${tx}, -13)` })
      tw.appendChild(makeSmallWheel(12))
      loco.appendChild(tw)
    }
  }

  const driverXs = [84, 130, 176, 222]
  if (!omitMovingGear) {
    driverXs.forEach((dx) => {
      const wrap = elSVG('g', { transform: `translate(${dx}, -22)` })
      const dw = elSVG('g')
      dw.appendChild(elSVG('circle', { r: 22, fill: '#7f1d1d', stroke: '#e2e8f0', 'stroke-width': 3 }))
      dw.appendChild(elSVG('circle', { r: 18, fill: '#111827' }))
      dw.appendChild(elSVG('path', { d: 'M-15,-9 A17,17 0 0,1 -15,9 Z', fill: '#991b1b' }))
      const spokes = elSVG('g', { stroke: '#cbd5e1', 'stroke-width': 1.7 })
      for (let a = 0; a < 180; a += 30) {
        const rad = (a * Math.PI) / 180
        spokes.appendChild(
          elSVG('line', {
            x1: f1(-Math.cos(rad) * 18),
            y1: f1(-Math.sin(rad) * 18),
            x2: f1(Math.cos(rad) * 18),
            y2: f1(Math.sin(rad) * 18),
          }),
        )
      }
      dw.appendChild(spokes)
      dw.appendChild(elSVG('circle', { r: 5.5, fill: 'url(#peBrassGrad)' }))
      wrap.appendChild(dw)
      loco.appendChild(wrap)
      driveWheels.push(dw)
    })
  }

  if (!omitMovingGear) {
    const pw = elSVG('g', { transform: 'translate(274, -11)' })
    pw.appendChild(makeSmallWheel(10.5))
    loco.appendChild(pw)
  }

  loco.appendChild(elSVG('line', { x1: 184, y1: -31, x2: 234, y2: -31, stroke: '#94a3b8', 'stroke-width': 2 }))
  loco.appendChild(elSVG('line', { x1: 184, y1: -19, x2: 234, y2: -19, stroke: '#94a3b8', 'stroke-width': 2 }))
  loco.appendChild(elSVG('rect', { x: 232, y: -35, width: 34, height: 21, rx: 3, fill: 'url(#peSmokeboxGrad)', stroke: 'url(#peBrassGrad)', 'stroke-width': 1.4 }))
  loco.appendChild(elSVG('rect', { x: 236, y: -41, width: 24, height: 6, rx: 1.5, fill: '#1e293b', stroke: 'url(#peBrassGrad)', 'stroke-width': 1 }))

  const valveRod = elSVG('line', { x1: 196, y1: -38, x2: 236, y2: -38, stroke: '#cbd5e1', 'stroke-width': 2.2 })
  const pistonRod = elSVG('line', { x1: 204, y1: -25, x2: 234, y2: -25, stroke: '#f8fafc', 'stroke-width': 3.4 })
  const crosshead = elSVG('rect', { x: 198, y: -30, width: 12, height: 10, rx: 2, fill: 'url(#peSteelRod)', stroke: '#334155', 'stroke-width': 1.1 })
  const mainRod = elSVG('line', { x1: 176, y1: -22, x2: 204, y2: -25, stroke: 'url(#peSteelRod)', 'stroke-width': 4.8, 'stroke-linecap': 'round' })
  const sideRod = elSVG('g')
  sideRod.appendChild(elSVG('rect', { x: 80, y: -25, width: 146, height: 5.5, rx: 2.5, fill: 'url(#peSteelRod)', stroke: '#475569', 'stroke-width': 1 }))
  for (const dx of driverXs) {
    sideRod.appendChild(elSVG('circle', { cx: dx, cy: -22, r: 3.2, fill: '#eab308' }))
  }

  if (!omitMovingGear) {
    loco.append(valveRod, pistonRod, crosshead, mainRod, sideRod)
  }
  root.appendChild(loco)
  cars.push({ el: loco, bx: -98, by: 0 })

  return {
    root,
    driveWheels,
    smallWheels,
    sideRod,
    mainRod,
    crosshead,
    pistonRod,
    valveRod,
    cars,
    boardingDoors,
    doorLocalX,
    stackLocal: [144, -137],
    cylinderLocal: [152, -14],
  }
}

