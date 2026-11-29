import { MAX_FARM_INSTANCES, type FarmInstance } from './pet'

export const HILLSIDE_X_MIN = 8
export const HILLSIDE_X_MAX = 92
export const HILLSIDE_Y_MIN = 38
export const HILLSIDE_Y_MAX = 82
export const HILLSIDE_SCALE_MIN = 0.78
export const HILLSIDE_SCALE_MAX = 1.15

const STAGE_ASPECT_Y = 4 / 3
const MIN_STAGE_DIST = 10.5
const REPULSION_PASSES = 32

export interface FarmHillsidePlacement {
  instance: FarmInstance
  xPercent: number
  yPercent: number
  scale: number
  zIndex: number
  flipX: boolean
  breatheDurationSec: number
  breatheDelaySec: number
}

/** Computes a deterministic unsigned 32-bit FNV-1a hash for `input`. */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/** Avalanche-mixes a 32-bit hash and normalizes to [0, 1) so sequential IDs decorrelate cleanly. */
function hashToUnit(hash: number): number {
  let x = hash >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x85ebca6b) >>> 0
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35) >>> 0
  x ^= x >>> 16
  return (x >>> 0) / 0x100000000
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/**
 * Deterministically places up to 36 farm animal instances onto the 3:4 hillside band
 * with minimum-distance repulsion, depth scaling (0.78..1.15), zIndex sorting, and breathing cadence.
 */
export function layoutFarmHillside(instances: readonly FarmInstance[]): FarmHillsidePlacement[] {
  const capped = instances.slice(0, MAX_FARM_INSTANCES)
  if (capped.length === 0) return []

  const points = capped.map((inst) => {
    const ux = hashToUnit(fnv1a32(`${inst.id}:x`))
    const uy = hashToUnit(fnv1a32(`${inst.id}:y`))
    const flipMix = hashToUnit(fnv1a32(`${inst.id}:flip`))
    const breatheMix = hashToUnit(fnv1a32(`${inst.id}:breathe`))
    const delayMix = hashToUnit(fnv1a32(`${inst.id}:delay`))

    const breatheDurationSec = roundTo(3.1 + breatheMix * 1.3, 2)
    const breatheDelaySec = -roundTo(delayMix * breatheDurationSec, 2)

    return {
      inst,
      x: HILLSIDE_X_MIN + ux * (HILLSIDE_X_MAX - HILLSIDE_X_MIN),
      y: HILLSIDE_Y_MIN + uy * (HILLSIDE_Y_MAX - HILLSIDE_Y_MIN),
      flipX: flipMix >= 0.5,
      breatheDurationSec,
      breatheDelaySec,
    }
  })

  for (let pass = 0; pass < REPULSION_PASSES; pass++) {
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]!
        const b = points[j]!
        const dx = a.x - b.x
        const dy = (a.y - b.y) * STAGE_ASPECT_Y
        const dist = Math.hypot(dx, dy)
        if (dist >= MIN_STAGE_DIST) continue

        let ux: number
        let uy: number
        if (dist < 1e-4) {
          // Golden-angle fallback avoids dividing by zero if two IDs hash identically.
          const angle = ((i + 1) * 2.399963 + j * 0.71) % (Math.PI * 2)
          ux = Math.cos(angle)
          uy = Math.sin(angle)
        } else {
          ux = dx / dist
          uy = dy / dist
        }

        const push = (MIN_STAGE_DIST - dist) * 0.42
        const stepX = ux * push
        const stepY = (uy * push) / STAGE_ASPECT_Y
        a.x = clamp(a.x + stepX, HILLSIDE_X_MIN, HILLSIDE_X_MAX)
        a.y = clamp(a.y + stepY, HILLSIDE_Y_MIN, HILLSIDE_Y_MAX)
        b.x = clamp(b.x - stepX, HILLSIDE_X_MIN, HILLSIDE_X_MAX)
        b.y = clamp(b.y - stepY, HILLSIDE_Y_MIN, HILLSIDE_Y_MAX)
      }
    }
  }

  const rounded = points.map((p) => {
    const xPercent = clamp(roundTo(p.x, 2), HILLSIDE_X_MIN, HILLSIDE_X_MAX)
    const yPercent = clamp(roundTo(p.y, 2), HILLSIDE_Y_MIN, HILLSIDE_Y_MAX)
    const depthRatio = clamp((yPercent - HILLSIDE_Y_MIN) / (HILLSIDE_Y_MAX - HILLSIDE_Y_MIN), 0, 1)
    const scale = clamp(
      roundTo(HILLSIDE_SCALE_MIN + depthRatio * (HILLSIDE_SCALE_MAX - HILLSIDE_SCALE_MIN), 3),
      HILLSIDE_SCALE_MIN,
      HILLSIDE_SCALE_MAX,
    )
    return { ...p, xPercent, yPercent, scale }
  })

  const order = rounded
    .map((p, idx) => ({ y: p.yPercent, idx }))
    .sort((a, b) => a.y - b.y || a.idx - b.idx)

  const zIndices = new Array<number>(rounded.length)
  order.forEach((entry, rank) => {
    zIndices[entry.idx] = rank + 1
  })

  return rounded.map((p, idx) => ({
    instance: p.inst,
    xPercent: p.xPercent,
    yPercent: p.yPercent,
    scale: p.scale,
    zIndex: zIndices[idx]!,
    flipX: p.flipX,
    breatheDurationSec: p.breatheDurationSec,
    breatheDelaySec: p.breatheDelaySec,
  }))
}
