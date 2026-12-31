import type { Exercise } from '../routines/types'
import type { RoutineCompletion } from '../completions/types'
import { calcExerciseTotalVolume as calcVolume, getExerciseMaxWeight } from '../routines/setWeights'

export type ExerciseLastPerformance = {
  sets?: number
  reps?: number
  weight?: number
  setWeights?: number[]
  timeSeconds?: number
  completedAt: string
}

export type ExerciseHistorySummary = {
  last: ExerciseLastPerformance | null
  bestWeight: number | null
  best1RM: number | null
  bestVolume: number | null
  sessionsCount: number
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Epley estimated 1-Rep Max. */
export const estimate1RM = (weight: number | undefined, reps: number | undefined): number | null => {
  if (!isNum(weight) || weight <= 0) return null
  const clampedReps = isNum(reps) && reps > 1 ? Math.min(20, reps) : 1
  return clampedReps > 1 ? Math.round(weight * (1 + clampedReps / 30)) : Math.round(weight)
}

/** Total volume for a single exercise (supports both uniform & per-set weights). */
export const calcExerciseTotalVolume = (
  ex: Pick<Exercise, 'sets' | 'reps' | 'weight' | 'setWeights' | 'supersetWith'>
): number => calcVolume(ex)

/**
 * Builds a lookup map of normalized exercise name -> historical performance & PR stats
 * across all past completed workouts (completions are assumed newest-first, or sorted by completedAt).
 */
export const buildExerciseHistoryMap = (
  completions: RoutineCompletion[]
): Map<string, ExerciseHistorySummary> => {
  const map = new Map<string, ExerciseHistorySummary>()
  if (!completions.length) return map

  const sorted = [...completions].sort((a, b) => b.completedAt.localeCompare(a.completedAt))

  for (const completion of sorted) {
    if (!completion.exercises?.length) continue
    const seenInThisSession = new Set<string>()

    for (const ex of completion.exercises) {
      const key = ex.name.trim().toLowerCase()
      if (!key) continue

      const existing = map.get(key) ?? {
        last: null,
        bestWeight: null,
        best1RM: null,
        bestVolume: null,
        sessionsCount: 0,
      }

      if (!existing.last) {
        existing.last = {
          sets: ex.sets,
          reps: ex.reps,
          weight: ex.weight,
          setWeights: ex.setWeights,
          timeSeconds: ex.timeSeconds,
          completedAt: completion.completedAt,
        }
      }

      if (!seenInThisSession.has(key)) {
        existing.sessionsCount += 1
        seenInThisSession.add(key)
      }

      const maxWeight = getExerciseMaxWeight(ex)
      if (isNum(maxWeight) && maxWeight > 0) {
        if (existing.bestWeight === null || maxWeight > existing.bestWeight) {
          existing.bestWeight = maxWeight
        }
      }

      const est = estimate1RM(maxWeight, ex.reps)
      if (est !== null && (existing.best1RM === null || est > existing.best1RM)) {
        existing.best1RM = est
      }

      const vol = calcExerciseTotalVolume(ex)
      if (vol > 0 && (existing.bestVolume === null || vol > existing.bestVolume)) {
        existing.bestVolume = vol
      }

      map.set(key, existing)
    }
  }

  return map
}

export type PRStatus = {
  isWeightPR: boolean
  is1RMPR: boolean
  isAnyPR: boolean
}

/** Checks whether the current exercise target beats historical all-time records. */
export const detectLivePR = (
  ex: Exercise,
  history: ExerciseHistorySummary | undefined
): PRStatus => {
  if (!history || history.sessionsCount === 0) {
    return { isWeightPR: false, is1RMPR: false, isAnyPR: false }
  }
  const peakWeight = getExerciseMaxWeight(ex)
  const currentWeight = isNum(peakWeight) && peakWeight > 0 ? peakWeight : null
  const current1RM = estimate1RM(peakWeight, ex.reps)

  const isWeightPR =
    currentWeight !== null &&
    history.bestWeight !== null &&
    currentWeight > history.bestWeight

  const is1RMPR =
    current1RM !== null &&
    history.best1RM !== null &&
    current1RM > history.best1RM

  return {
    isWeightPR,
    is1RMPR,
    isAnyPR: isWeightPR || is1RMPR,
  }
}

export type WarmupStep = {
  label: string
  pct: number
  weight: number
  reps: number
}

const roundToNearest5 = (n: number) => Math.max(45, Math.round(n / 5) * 5)

/** Computes a practical 3-step progressive warm-up ramp for working weights >= 65 lbs. */
export const computeWarmupRamp = (workingWeight: number | undefined): WarmupStep[] => {
  if (!isNum(workingWeight) || workingWeight < 65) return []
  const w1 = workingWeight >= 95 ? roundToNearest5(workingWeight * 0.5) : Math.max(20, Math.round((workingWeight * 0.5) / 5) * 5)
  const w2 = workingWeight >= 95 ? roundToNearest5(workingWeight * 0.7) : Math.max(w1 + 5, Math.round((workingWeight * 0.7) / 5) * 5)
  const w3 = workingWeight >= 95 ? roundToNearest5(workingWeight * 0.85) : Math.max(w2 + 5, Math.round((workingWeight * 0.85) / 5) * 5)

  const steps: WarmupStep[] = [
    { label: 'Warm-up 1', pct: 50, weight: Math.min(w1, workingWeight - 10), reps: 8 },
    { label: 'Warm-up 2', pct: 70, weight: Math.min(w2, workingWeight - 5), reps: 5 },
    { label: 'Warm-up 3', pct: 85, weight: Math.min(w3, workingWeight - 5), reps: 2 },
  ]

  // Deduplicate identical weights for lighter loads
  const deduped: WarmupStep[] = []
  for (const step of steps) {
    if (step.weight > 0 && step.weight < workingWeight && !deduped.some((d) => d.weight === step.weight)) {
      deduped.push(step)
    }
  }
  return deduped
}

/** Synthesizes a clean, pleasant chime via Web Audio API + optional haptic pulse. */
export const playTimerChime = (kind: 'rest' | 'hold' | 'pr' = 'rest'): void => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'pr' ? [80, 40, 120] : [110, 60, 110])
    }
  } catch {
    // Ignore vibration errors
  }

  try {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return

    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes =
      kind === 'pr'
        ? [523.25, 659.25, 783.99, 1046.5] // C5-E5-G5-C6 triumph arpeggio
        : kind === 'hold'
          ? [659.25, 880] // E5-A5 crisp finish
          : [587.33, 880] // D5-A5 gentle fifth chime

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.11)

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11)
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.28)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.11)
      osc.stop(now + idx * 0.11 + 0.3)
    })

    window.setTimeout(() => {
      ctx.close().catch(() => {})
    }, 900)
  } catch {
    // Ignore audio context autoplay restrictions
  }
}
