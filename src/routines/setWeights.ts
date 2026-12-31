import type { Exercise } from './types'

type WeightExerciseLike = Pick<Exercise, 'sets' | 'reps' | 'weight' | 'setWeights' | 'supersetWith'>

const isPosNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

const roundWeight = (n: number): number => Math.round(n * 10) / 10

/** Returns the effective set count for an exercise (defaults to fallback when unspecified). */
export const getExerciseSetCount = (
  ex: Pick<Exercise, 'sets' | 'setWeights'>,
  fallback = 0
): number => {
  if (isPosNum(ex.sets)) {
    return Math.min(12, Math.max(1, Math.trunc(ex.sets)))
  }
  if (Array.isArray(ex.setWeights) && ex.setWeights.length > 0) {
    return Math.min(12, ex.setWeights.length)
  }
  return fallback
}

/** Returns the weight (lbs) for a 1-indexed set number, falling back to ex.weight. */
export const getSetWeight = (
  ex: Pick<Exercise, 'weight' | 'setWeights'>,
  setNumber: number
): number | undefined => {
  const idx = setNumber - 1
  if (Array.isArray(ex.setWeights) && idx >= 0 && idx < ex.setWeights.length) {
    const val = ex.setWeights[idx]
    if (isPosNum(val)) return val
  }
  return isPosNum(ex.weight) ? ex.weight : undefined
}

/** Returns an array of effective weights (one entry per set, length = targetSets). */
export const getEffectiveSetWeights = (
  ex: Pick<Exercise, 'sets' | 'weight' | 'setWeights'>,
  targetSets?: number
): (number | undefined)[] => {
  const count = targetSets ?? getExerciseSetCount(ex, 0)
  if (count <= 0) return []
  return Array.from({ length: count }, (_, idx) => getSetWeight(ex, idx + 1))
}

/** True when the exercise has at least two distinct positive weights across its sets. */
export const hasVaryingSetWeights = (
  ex: Pick<Exercise, 'sets' | 'weight' | 'setWeights'>,
  targetSets?: number
): boolean => {
  if (!Array.isArray(ex.setWeights) || ex.setWeights.length < 2) return false
  const effective = getEffectiveSetWeights(ex, targetSets ?? Math.max(ex.setWeights.length, getExerciseSetCount(ex, 0)))
  const distinct = new Set<number>()
  for (const w of effective) {
    if (isPosNum(w)) distinct.add(w)
  }
  return distinct.size > 1
}

/** Highest positive weight across all sets of an exercise (or ex.weight fallback). */
export const getExerciseMaxWeight = (
  ex: Pick<Exercise, 'sets' | 'weight' | 'setWeights'>
): number | undefined => {
  let max: number | undefined
  const count = getExerciseSetCount(ex, 0)
  if (count > 0) {
    for (let s = 1; s <= count; s++) {
      const w = getSetWeight(ex, s)
      if (isPosNum(w) && (max === undefined || w > max)) {
        max = w
      }
    }
  }
  if (Array.isArray(ex.setWeights)) {
    for (const w of ex.setWeights) {
      if (isPosNum(w) && (max === undefined || w > max)) {
        max = w
      }
    }
  }
  if (isPosNum(ex.weight) && (max === undefined || ex.weight > max)) {
    max = ex.weight
  }
  return max
}

/** Lowest positive weight across all sets of an exercise (or ex.weight fallback). */
export const getExerciseMinWeight = (
  ex: Pick<Exercise, 'sets' | 'weight' | 'setWeights'>
): number | undefined => {
  let min: number | undefined
  const count = getExerciseSetCount(ex, 0)
  if (count > 0) {
    for (let s = 1; s <= count; s++) {
      const w = getSetWeight(ex, s)
      if (isPosNum(w) && (min === undefined || w < min)) {
        min = w
      }
    }
  }
  if (min === undefined && isPosNum(ex.weight)) {
    min = ex.weight
  }
  return min
}

/** Human-readable weight summary (e.g. "135–175 lbs" or "135 lbs"). */
export const getExerciseWeightSummary = (
  ex: Pick<Exercise, 'sets' | 'weight' | 'setWeights'>,
  unit = 'lbs'
): string | null => {
  const min = getExerciseMinWeight(ex)
  const max = getExerciseMaxWeight(ex)
  if (!isPosNum(max)) return null
  if (isPosNum(min) && min !== max) {
    return `${min}–${max} ${unit}`
  }
  return `${max} ${unit}`
}

/** Compact per-set sequence string (e.g. "135 / 155 / 175"). */
export const formatPerSetWeightsList = (
  ex: Pick<Exercise, 'sets' | 'weight' | 'setWeights'>,
  targetSets?: number
): string => {
  const weights = getEffectiveSetWeights(ex, targetSets)
  return weights.map((w) => (isPosNum(w) ? String(w) : '—')).join(' / ')
}

/** Single-set volume = reps × (setWeight + supersetPartnerWeight). */
export const calcSingleSetVolume = (ex: WeightExerciseLike, setNumber: number): number => {
  const reps = isPosNum(ex.reps) ? ex.reps : 0
  if (reps <= 0) return 0
  const main = getSetWeight(ex, setNumber) ?? 0
  const partner = isPosNum(ex.supersetWith?.weight) ? ex.supersetWith.weight : 0
  return reps * (main + partner)
}

/** Total volume across all sets of an exercise (handles both uniform & per-set weights). */
export const calcExerciseTotalVolume = (ex: WeightExerciseLike): number => {
  const sets = getExerciseSetCount(ex, 0)
  const reps = isPosNum(ex.reps) ? ex.reps : 0
  if (sets <= 0 || reps <= 0) return 0
  let total = 0
  for (let s = 1; s <= sets; s++) {
    total += calcSingleSetVolume(ex, s)
  }
  return total
}

/** Resizes a per-set weights array when set count changes, carrying forward the last weight. */
export const resizeSetWeights = (
  current: number[] | undefined,
  newCount: number,
  fallbackWeight?: number
): number[] => {
  const safeCount = Math.min(12, Math.max(1, Math.trunc(newCount)))
  const base = Array.isArray(current) ? current.slice(0, safeCount) : []
  const lastValid =
    [...base].reverse().find((w) => isPosNum(w)) ??
    (isPosNum(fallbackWeight) ? fallbackWeight : 0)
  while (base.length < safeCount) {
    base.push(lastValid)
  }
  return base
}

/** Builds a ramp/drop array starting from baseWeight with stepDelta per set (e.g. +10 or -10). */
export const buildRampSetWeights = (
  baseWeight: number | undefined,
  count: number,
  stepDelta: number
): number[] => {
  const safeCount = Math.min(12, Math.max(1, Math.trunc(count)))
  const start = isPosNum(baseWeight) ? baseWeight : stepDelta < 0 ? 135 : 95
  return Array.from({ length: safeCount }, (_, idx) =>
    Math.max(5, roundWeight(start + idx * stepDelta))
  )
}

/**
 * Normalizes per-set weights for clean persistence:
 * - If all set weights are equal, collapses to uniform `weight` with `setWeights: undefined`.
 * - If weights vary, preserves `setWeights` and sets `weight` to the peak working weight
 *   for backward compatibility.
 */
export const normalizeSetWeightsForStorage = (
  rawSetWeights: (number | undefined)[] | undefined,
  fallbackWeight: number | undefined
): { weight: number | undefined; setWeights: number[] | undefined } => {
  if (!Array.isArray(rawSetWeights) || rawSetWeights.length === 0) {
    return {
      weight: isPosNum(fallbackWeight) ? roundWeight(fallbackWeight) : undefined,
      setWeights: undefined,
    }
  }

  const filled = rawSetWeights.map((w) =>
    isPosNum(w) ? roundWeight(w) : isPosNum(fallbackWeight) ? roundWeight(fallbackWeight) : 0
  )
  const positives = filled.filter((w) => w > 0)
  if (positives.length === 0) {
    return { weight: undefined, setWeights: undefined }
  }

  const distinct = new Set(filled)
  if (distinct.size === 1 && positives.length === filled.length) {
    return { weight: positives[0], setWeights: undefined }
  }

  return {
    weight: Math.max(...positives),
    setWeights: filled,
  }
}
