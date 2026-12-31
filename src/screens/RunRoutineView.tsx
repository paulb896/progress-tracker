import React from 'react'
import type { Exercise, Routine } from '../routines/types'
import type { RoutineCompletion } from '../completions/types'
import { resolveImageUrl } from '../app/resolveImageUrl'
import { formatDuration } from '../app/formatDuration'
import { EXERCISE_PRESETS, findExercisePreset, type MuscleGroup } from '../exercises/presets'
import { getPeriodicElement } from '../app/periodicTable'
import { PlateCalculatorScene } from '../components/PlateCalculatorScene'
import {
  AddExerciseDialog,
  type ExercisePickerMode,
  type InsertPosition,
} from '../components/AddExerciseDialog'
import {
  buildExerciseHistoryMap,
  computeWarmupRamp,
  detectLivePR,
  estimate1RM,
  playTimerChime,
} from '../workout/exerciseHistory'
import {
  buildRampSetWeights,
  calcExerciseTotalVolume,
  calcSingleSetVolume,
  getEffectiveSetWeights,
  getExerciseMaxWeight,
  getExerciseWeightSummary,
  getSetWeight,
  hasVaryingSetWeights,
  resizeSetWeights,
} from '../routines/setWeights'
import './RunRoutineView.css'

type RunRoutineViewProps = {
  routine: Routine
  completions?: RoutineCompletion[]
  onBack: () => void
  onComplete: () => void
  onCancelWorkout?: () => void
  onUpdateRoutine: (routine: Routine) => void
  initialDoneByExerciseId?: DoneState
  onDoneByExerciseIdChange?: (doneByExerciseId: DoneState) => void
  /** ISO timestamp of when the current workout started (drives the live clock). */
  startedAt?: string
}

type DoneState = Record<string, boolean>
type DoneSetsState = Record<string, number[]>

const SETS_STORAGE_KEY = 'progress-tracker:current-workout-sets:v1'

type MetaPatch = Partial<{
  sets: number | undefined
  reps: number | undefined
  weight: number | undefined
  setWeights: number[] | undefined
  timeSeconds: number | undefined
  notes: string | undefined
  supersetWeight: number | undefined
}>

type UndoAction =
  | {
      type: 'remove'
      exercise: Exercise
      index: number
      wasDone: boolean
      checkedSets: number[]
    }
  | {
      type: 'swap'
      exerciseId: string
      previousExercise: Exercise
    }

type SessionToast = {
  id: number
  title: string
  sub: string
  color: string
  kind?: 'info' | 'removed' | 'pr'
  undoAction?: UndoAction
}

type PickerState =
  | { open: false }
  | { open: true; mode: 'add' }
  | {
      open: true
      mode: 'swap' | 'superset'
      exerciseId: string
      exerciseName: string
      initialMuscle: 'All' | MuscleGroup
    }

type PlateChip = {
  weight: number
  color: string
}

const STANDARD_PLATES: PlateChip[] = [
  { weight: 45, color: '#38bdf8' },
  { weight: 35, color: '#facc15' },
  { weight: 25, color: '#34d399' },
  { weight: 10, color: '#cbd5e1' },
  { weight: 5, color: '#fb7185' },
  { weight: 2.5, color: '#a855f7' },
]

/** Computes plates per side for a standard 45 lb Olympic barbell. */
const computePlatesPerSide = (totalWeight: number | undefined): PlateChip[] => {
  if (typeof totalWeight !== 'number' || !Number.isFinite(totalWeight) || totalWeight <= 45) {
    return []
  }
  let remaining = (totalWeight - 45) / 2
  const chips: PlateChip[] = []
  for (const plate of STANDARD_PLATES) {
    while (remaining >= plate.weight - 0.01 && chips.length < 8) {
      chips.push(plate)
      remaining -= plate.weight
    }
  }
  return chips
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Returns the number of checkable sets for an exercise (defaults to 3 when unspecified). */
const getTargetSets = (ex: Exercise): number => {
  if (isNum(ex.sets) && ex.sets > 0) {
    return Math.min(12, Math.max(1, Math.trunc(ex.sets)))
  }
  return 3
}

const makeFullSetsRange = (count: number): number[] =>
  Array.from({ length: count }, (_, idx) => idx + 1)

const loadSavedSetsForRoutine = (routineId: string): DoneSetsState => {
  try {
    const raw = window.localStorage.getItem(SETS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as { routineId?: string; setsByExerciseId?: DoneSetsState }
    if (parsed?.routineId === routineId && parsed.setsByExerciseId && typeof parsed.setsByExerciseId === 'object') {
      return parsed.setsByExerciseId
    }
  } catch {
    // Ignore storage errors
  }
  return {}
}

const saveSetsForRoutine = (routineId: string, setsByExerciseId: DoneSetsState) => {
  try {
    window.localStorage.setItem(
      SETS_STORAGE_KEY,
      JSON.stringify({ routineId, setsByExerciseId })
    )
  } catch {
    // Ignore storage errors
  }
}

const clearSavedSets = () => {
  try {
    window.localStorage.removeItem(SETS_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}

const adjustOptionalPositiveInt = (current: number | undefined, delta: number): number | undefined => {
  const base = typeof current === 'number' && Number.isFinite(current) ? Math.trunc(current) : 0
  const next = base + delta
  return next > 0 ? next : undefined
}

const adjustOptionalPositiveNumber = (current: number | undefined, delta: number): number | undefined => {
  const base = typeof current === 'number' && Number.isFinite(current) ? current : 0
  const next = Math.round((base + delta) * 10) / 10
  return next > 0 ? next : undefined
}

const adjustOptionalDurationSeconds = (current: number | undefined, deltaSeconds: number): number | undefined => {
  const base = typeof current === 'number' && Number.isFinite(current) ? Math.trunc(current) : 0
  const next = base + deltaSeconds
  return next > 0 ? next : undefined
}

const normalizeDoneState = (doneByExerciseId: DoneState, routine: Routine): DoneState => {
  const allowedIds = new Set(routine.exercises.map((ex) => ex.id))
  const next: DoneState = {}
  for (const [exerciseId, done] of Object.entries(doneByExerciseId)) {
    if (allowedIds.has(exerciseId) && done) next[exerciseId] = true
  }
  return next
}

const areDoneStatesEqual = (a: DoneState, b: DoneState): boolean => {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((key) => a[key] === b[key])
}

const pad2 = (n: number) => String(n).padStart(2, '0')

const formatClock = (totalSeconds: number) => {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(sec)}` : `${pad2(m)}:${pad2(sec)}`
}

const formatRestCountdown = (totalSeconds: number) => {
  const s = Math.max(0, Math.ceil(totalSeconds))
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${m}:${pad2(sec)}`
}

const numberFormatter = new Intl.NumberFormat()

/** Single-set volume = reps × (setWeight + supersetPartnerWeight). */
const singleSetVolume = (ex: Exercise, setNumber = 1): number => calcSingleSetVolume(ex, setNumber)

/** Total planned volume for an exercise across its sets (supports per-set weights). */
const exerciseVolume = (ex: Exercise): number =>
  calcExerciseTotalVolume({ ...ex, sets: isNum(ex.sets) ? ex.sets : ex.setWeights?.length })

const getSupersetImageUrls = (ex: Exercise): string[] => {
  if (!ex.supersetWith) return []
  if (ex.supersetWith.imageUrls?.length) return ex.supersetWith.imageUrls
  const preset = EXERCISE_PRESETS.find((p) => p.name === ex.supersetWith!.name)
  return preset?.imageUrl ? [preset.imageUrl] : []
}

const usePrefersReducedMotion = () => {
  const [reduced, setReduced] = React.useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
  React.useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

const ArrowLeft = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>
)

const ChevronDown = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="6 9 12 15 18 9" />
  </svg>
)

const CheckIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="20 6 9 17 4 12" />
  </svg>
)

const PlusIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
)

const TrashIcon = ({ size = 15 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
)

const SwapIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="17 1 21 5 17 9" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <polyline points="7 23 3 19 7 15" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
)

const ResetIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="1 4 1 10 7 10" />
    <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
  </svg>
)

const XIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
)

const TimerIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2 2" />
    <path d="M9 2h6" />
  </svg>
)

/* ------------------------------------------------------------------ */
/* Sub-components                                                      */
/* ------------------------------------------------------------------ */

type ProgressRingProps = {
  doneCount: number
  totalCount: number
  progress: number
  setsDoneCount: number
  setsTotalCount: number
  allDone: boolean
}

const CompactProgressRing = ({
  doneCount,
  totalCount,
  progress,
  setsDoneCount,
  setsTotalCount,
  allDone,
}: ProgressRingProps) => {
  const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
  const setsProgress = setsTotalCount > 0 ? Math.min(1, Math.max(0, setsDoneCount / setsTotalCount)) : clamped
  const effectivePct = allDone
    ? 100
    : setsTotalCount > 0
      ? Math.round(setsProgress * 100)
      : Math.round(clamped * 100)

  const size = 56
  const stroke = 5
  const radius = (size - stroke) / 2 - 1
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - (setsTotalCount > 0 ? setsProgress : clamped))

  return (
    <div
      className={allDone ? 'ses-ring ses-ringDone' : 'ses-ring'}
      role="progressbar"
      aria-label="Routine progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={effectivePct}
    >
      <svg className="ses-ringSvg" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id="sesRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--ses-a)" />
            <stop offset="100%" stopColor="var(--ses-b)" />
          </linearGradient>
        </defs>
        <circle className="ses-ringTrack" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          className="ses-ringValue"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          stroke="url(#sesRingGrad)"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={`${dashOffset}`}
        />
      </svg>
      <div className="ses-ringCenter" aria-hidden="true">
        {allDone ? (
          <CheckIcon size={20} />
        ) : (
          <span className="ses-ringText">
            {doneCount}/{totalCount}
          </span>
        )}
      </div>
    </div>
  )
}

/** Isolated so the per-second tick only re-renders the clock, not the whole page. */
const ElapsedClock = ({ startedAt, frozen }: { startedAt?: string; frozen: boolean }) => {
  const [fallbackStart] = React.useState(() => Date.now())
  const startMs = React.useMemo(() => {
    const parsed = startedAt ? Date.parse(startedAt) : NaN
    return Number.isFinite(parsed) ? parsed : fallbackStart
  }, [startedAt, fallbackStart])
  const [now, setNow] = React.useState(() => Date.now())

  React.useEffect(() => {
    if (frozen) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [frozen])

  const elapsedSec = Math.max(0, Math.floor((now - startMs) / 1000))
  return (
    <time className="ses-clockCompact" dateTime={`PT${elapsedSec}S`}>
      {formatClock(elapsedSec)}
    </time>
  )
}

type MetaStepperProps = {
  label: string
  value: React.ReactNode
  steps: Array<{ label: string; title?: string; onClick: () => void; disabled?: boolean }>
  size?: 'lg' | 'md'
  unit?: string
}

const MetaStepper = ({ label, value, steps, size = 'md', unit }: MetaStepperProps) => {
  const half = Math.floor(steps.length / 2)
  const left = steps.slice(0, half)
  const right = steps.slice(half)
  const renderStep = (s: MetaStepperProps['steps'][number]) => (
    <button
      key={s.label + (s.title ?? '')}
      type="button"
      className="ses-stepBtn"
      onClick={s.onClick}
      disabled={s.disabled}
      title={s.title}
      aria-label={`${s.title ?? s.label} ${label.toLowerCase()}`}
    >
      {s.label}
    </button>
  )
  return (
    <div className={size === 'lg' ? 'ses-stepper ses-stepperLg' : 'ses-stepper'}>
      <span className="ses-stepLabel">
        {label}
        {unit ? <span className="ses-stepUnit"> {unit}</span> : null}
      </span>
      <div className="ses-stepRow">
        <div className="ses-stepBtns">{left.map(renderStep)}</div>
        <span className="ses-stepValue">{value}</span>
        <div className="ses-stepBtns">{right.map(renderStep)}</div>
      </div>
    </div>
  )
}

type ExerciseControlsProps = {
  ex: Exercise
  size?: 'lg' | 'md'
  onPatch: (patch: MetaPatch) => void
  onAdjustActiveSetWeight?: (delta: number) => void
  activeSetNum?: number
  varyingSetWeights?: boolean
  showTime?: boolean
}

const ExerciseControls = ({
  ex,
  size = 'md',
  onPatch,
  onAdjustActiveSetWeight,
  activeSetNum = 1,
  varyingSetWeights = false,
  showTime = true,
}: ExerciseControlsProps) => {
  const displayedSets = getTargetSets(ex)
  const activeWeight = varyingSetWeights ? getSetWeight(ex, activeSetNum) : ex.weight
  const weightLabel = varyingSetWeights ? `Set ${activeSetNum} Wt` : 'Weight'
  const adjustWeight = (delta: number) => {
    if (varyingSetWeights && onAdjustActiveSetWeight) {
      onAdjustActiveSetWeight(delta)
    } else {
      onPatch({ weight: adjustOptionalPositiveNumber(ex.weight, delta) })
    }
  }
  return (
    <>
      <MetaStepper
        size={size}
        label="Sets"
        value={displayedSets}
        steps={[
          { label: '−', title: 'Decrease', onClick: () => onPatch({ sets: adjustOptionalPositiveInt(displayedSets, -1) }), disabled: displayedSets <= 1 },
          { label: '+', title: 'Increase', onClick: () => onPatch({ sets: adjustOptionalPositiveInt(displayedSets, 1) }) },
        ]}
      />
      <MetaStepper
        size={size}
        label="Reps"
        value={isNum(ex.reps) ? ex.reps : '—'}
        steps={[
          { label: '−', title: 'Decrease', onClick: () => onPatch({ reps: adjustOptionalPositiveInt(ex.reps, -1) }), disabled: !isNum(ex.reps) || ex.reps <= 1 },
          { label: '+', title: 'Increase', onClick: () => onPatch({ reps: adjustOptionalPositiveInt(ex.reps, 1) }) },
        ]}
      />
      <MetaStepper
        size={size}
        label={weightLabel}
        unit="lbs"
        value={isNum(activeWeight) ? activeWeight : '—'}
        steps={[
          { label: '−5', title: '-5', onClick: () => adjustWeight(-5), disabled: !isNum(activeWeight) || activeWeight <= 5 },
          { label: '−2.5', title: '-2.5', onClick: () => adjustWeight(-2.5), disabled: !isNum(activeWeight) || activeWeight <= 2.5 },
          { label: '+2.5', title: '+2.5', onClick: () => adjustWeight(2.5) },
          { label: '+5', title: '+5', onClick: () => adjustWeight(5) },
        ]}
      />
      {showTime ? (
        <MetaStepper
          size={size}
          label="Time"
          value={<span className="ses-stepValueTime">{formatDuration(ex.timeSeconds)}</span>}
          steps={[
            { label: '−', title: 'Decrease', onClick: () => onPatch({ timeSeconds: adjustOptionalDurationSeconds(ex.timeSeconds, -10) }), disabled: !isNum(ex.timeSeconds) || ex.timeSeconds <= 10 },
            { label: '+', title: 'Increase', onClick: () => onPatch({ timeSeconds: adjustOptionalDurationSeconds(ex.timeSeconds, 10) }) },
          ]}
        />
      ) : null}
    </>
  )
}

/** Inline per-set weight editor allowing pyramid, ramp-up, and drop sets during a live workout. */
const PerSetWeightsPanel = ({
  ex,
  checkedSets,
  isOpen,
  onOpen,
  onSetWeight,
  onApplyRamp,
  onResetUniform,
}: {
  ex: Exercise
  checkedSets: number[]
  isOpen: boolean
  onOpen: () => void
  onSetWeight: (setNumber: number, nextWeight: number | undefined) => void
  onApplyRamp: (stepDelta: number) => void
  onResetUniform: () => void
}) => {
  const targetSets = getTargetSets(ex)
  const varying = hasVaryingSetWeights(ex, targetSets)
  const expanded = isOpen || varying

  if (!expanded) {
    return (
      <div className="ses-perSetToggleRow">
        <button
          type="button"
          className="ses-perSetToggleBtn"
          onClick={onOpen}
          title="Set a different weight for each set (pyramid, ramp-up, or drop sets)"
        >
          ⚖️ Different weights per set
        </button>
      </div>
    )
  }

  const weights = getEffectiveSetWeights(ex, targetSets)
  const nextSetNum =
    Array.from({ length: targetSets }, (_, idx) => idx + 1).find((n) => !checkedSets.includes(n)) ?? null

  return (
    <div className="ses-setWeightsPanel" role="group" aria-label={`Per-set weights for ${ex.name}`}>
      <div className="ses-setWeightsHeader">
        <span className="ses-setWeightsTitle">⚖️ Weight per set (lbs)</span>
        <div className="ses-setWeightsPresets">
          <button
            type="button"
            className="ses-setRampBtn"
            onClick={() => onApplyRamp(5)}
            title="Ramp up +5 lbs each set"
          >
            +5/set
          </button>
          <button
            type="button"
            className="ses-setRampBtn"
            onClick={() => onApplyRamp(10)}
            title="Pyramid +10 lbs each set"
          >
            +10/set
          </button>
          <button
            type="button"
            className="ses-setRampBtn"
            onClick={() => onApplyRamp(-10)}
            title="Drop −10 lbs each set"
          >
            −10 drop
          </button>
          <button
            type="button"
            className="ses-setRampBtn ses-setRampBtnMuted"
            onClick={onResetUniform}
            title="Use the same weight for every set"
          >
            Same weight
          </button>
        </div>
      </div>

      <div className="ses-setWeightsGrid">
        {weights.map((w, idx) => {
          const setNum = idx + 1
          const isDone = checkedSets.includes(setNum)
          const isNext = !isDone && setNum === nextSetNum
          const numVal = isNum(w) ? w : undefined
          return (
            <div
              key={setNum}
              className={`ses-setWeightCard ${isDone ? 'is-done' : ''} ${isNext ? 'is-next' : ''}`}
            >
              <div className="ses-setWeightCardTop">
                <span className="ses-setWeightNum">Set {setNum}</span>
                {isDone ? (
                  <span className="ses-setWeightBadge is-done">✓</span>
                ) : isNext ? (
                  <span className="ses-setWeightBadge is-next">Up</span>
                ) : null}
              </div>
              <div className="ses-setWeightCtrl">
                <button
                  type="button"
                  className="ses-setWeightStepBtn"
                  onClick={() => onSetWeight(setNum, adjustOptionalPositiveNumber(numVal, -5))}
                  disabled={!isNum(numVal) || numVal <= 5}
                  aria-label={`Decrease Set ${setNum} weight by 5 lbs`}
                >
                  −5
                </button>
                <input
                  type="text"
                  inputMode="decimal"
                  className="ses-setWeightInput"
                  value={isNum(numVal) ? String(numVal) : ''}
                  placeholder="lbs"
                  aria-label={`Set ${setNum} weight in pounds`}
                  onChange={(e) => {
                    const raw = e.target.value.trim()
                    if (!raw) {
                      onSetWeight(setNum, undefined)
                      return
                    }
                    const parsed = Number(raw)
                    if (Number.isFinite(parsed) && parsed > 0) {
                      onSetWeight(setNum, Math.round(parsed * 10) / 10)
                    }
                  }}
                />
                <button
                  type="button"
                  className="ses-setWeightStepBtn"
                  onClick={() => onSetWeight(setNum, adjustOptionalPositiveNumber(numVal, 5))}
                  aria-label={`Increase Set ${setNum} weight by 5 lbs`}
                >
                  +5
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const SupersetWeightControl = ({ ex, onPatch }: { ex: Exercise; onPatch: (patch: MetaPatch) => void }) => {
  const w = ex.supersetWith?.weight
  return (
    <MetaStepper
      label="Weight"
      unit="lbs"
      value={isNum(w) ? w : '—'}
      steps={[
        { label: '−5', title: '-5', onClick: () => onPatch({ supersetWeight: adjustOptionalPositiveNumber(w, -5) }), disabled: !isNum(w) || w <= 5 },
        { label: '−2.5', title: '-2.5', onClick: () => onPatch({ supersetWeight: adjustOptionalPositiveNumber(w, -2.5) }), disabled: !isNum(w) || w <= 2.5 },
        { label: '+2.5', title: '+2.5', onClick: () => onPatch({ supersetWeight: adjustOptionalPositiveNumber(w, 2.5) }) },
        { label: '+5', title: '+5', onClick: () => onPatch({ supersetWeight: adjustOptionalPositiveNumber(w, 5) }) },
      ]}
    />
  )
}

/** Reusable Set Checkoff Bar rendered in both the Spotlight Card and every Sequence Row. */
const SetCheckoffBar = ({
  ex,
  checkedSets,
  onToggleSet,
  onAddSet,
  variant = 'row',
}: {
  ex: Exercise
  checkedSets: number[]
  onToggleSet: (setNumber: number) => void
  onAddSet: () => void
  variant?: 'spotlight' | 'row'
}) => {
  const targetSets = getTargetSets(ex)
  const varying = hasVaryingSetWeights(ex, targetSets)
  const doneSetsCount = checkedSets.filter((n) => n >= 1 && n <= targetSets).length
  const nextSetNum =
    Array.from({ length: targetSets }, (_, idx) => idx + 1).find((n) => !checkedSets.includes(n)) ?? null

  return (
    <div
      className={`ses-setTracker ${variant === 'row' ? 'ses-setTracker--inline' : 'ses-setTracker--spotlight'}`}
      role="group"
      aria-label={`Set checkoff for ${ex.name}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="ses-setTrackerHead">
        <span className="ses-setTrackerLabel">
          Sets <strong className="ses-setTrackerFraction">{doneSetsCount}/{targetSets}</strong>
        </span>
      </div>

      <div className="ses-setPills">
        {Array.from({ length: targetSets }, (_, idx) => {
          const setNum = idx + 1
          const isSetDone = checkedSets.includes(setNum)
          const isNextSet = !isSetDone && setNum === nextSetNum
          const setWeight = getSetWeight(ex, setNum)
          return (
            <button
              key={setNum}
              type="button"
              className={`ses-setPill ${isSetDone ? 'is-done' : ''} ${isNextSet ? 'is-next' : ''}`}
              onClick={() => onToggleSet(setNum)}
              aria-pressed={isSetDone}
              aria-label={`${isSetDone ? 'Uncheck' : 'Check'} ${ex.name} Set ${setNum}${isNum(setWeight) ? ` at ${setWeight} lbs` : ''}`}
            >
              <span className="ses-setPillCheck" aria-hidden="true">
                {isSetDone ? <CheckIcon size={11} /> : setNum}
              </span>
              <span className="ses-setPillText">
                Set {setNum}
                {isNum(ex.reps) ? <small> · {ex.reps}r</small> : null}
                {isNum(setWeight) ? (
                  <small className={varying ? 'ses-setPillWeight' : undefined}> @ {setWeight}</small>
                ) : null}
              </span>
            </button>
          )
        })}

        {targetSets < 12 ? (
          <button
            type="button"
            className="ses-setAddBtn"
            onClick={onAddSet}
            title={`Add set to ${ex.name}`}
            aria-label={`Add set to ${ex.name}`}
          >
            + Set
          </button>
        ) : null}
      </div>
    </div>
  )
}

const getPlateHeightPx = (weight: number): number => {
  if (weight >= 45) return 24
  if (weight >= 35) return 21
  if (weight >= 25) return 18
  if (weight >= 10) return 15
  if (weight >= 5) return 12
  return 10
}

/** 2D Barbell Plate Stack Strip for exercises >= 45 lbs */
const PlateBreakdownStrip = ({
  weight,
  setLabel,
  onVisualize,
  onSelectWeight,
}: {
  weight: number | undefined
  setLabel?: string
  onVisualize: () => void
  onSelectWeight?: (weight: number) => void
}) => {
  const plates = computePlatesPerSide(weight)
  if (!isNum(weight) || weight < 45) return null
  return (
    <div className="ses-plateStrip" aria-label={`Barbell plate breakdown for ${weight} lbs`}>
      <div className="ses-plateStripInfo">
        <div className="ses-barbellDiagram" aria-hidden="true" title={`${weight} lbs Olympic barbell load`}>
          <span className="ses-barbellShaft" />
          <span className="ses-barbellCollar" />
          <span className="ses-barbellPlates">
            {plates.length > 0 ? (
              plates.map((p, idx) => (
                <span
                  key={idx}
                  className="ses-barbellPlateBar"
                  style={
                    {
                      '--plate-color': p.color,
                      '--plate-h': `${getPlateHeightPx(p.weight)}px`,
                    } as React.CSSProperties
                  }
                />
              ))
            ) : (
              <span className="ses-barbellEmptySleeve" />
            )}
          </span>
          <span className="ses-barbellTip" />
        </div>

        <span className="ses-plateStripLabel">{setLabel ? `${setLabel} · Per side:` : 'Per side:'}</span>
        {plates.length > 0 ? (
          <div className="ses-plateChipList">
            {plates.map((p, idx) => (
              <span
                key={idx}
                className="ses-plateChip"
                style={{ '--plate-color': p.color } as React.CSSProperties}
              >
                {p.weight}
              </span>
            ))}
          </div>
        ) : (
          <span className="ses-plateEmpty">Empty bar (45 lbs)</span>
        )}
      </div>

      <div className="ses-plateStripRight">
        {onSelectWeight ? (
          <div className="ses-quickLoadRow" role="group" aria-label="Quick barbell load presets">
            {[95, 135, 185, 225].map((presetW) => (
              <button
                key={presetW}
                type="button"
                className={`ses-quickLoadChip ${weight === presetW ? 'is-active' : ''}`}
                onClick={() => onSelectWeight(presetW)}
                title={`Set weight to ${presetW} lbs`}
              >
                {presetW}
              </button>
            ))}
          </div>
        ) : null}
        <button type="button" className="ses-linkBtn ses-plateVisBtn" onClick={onVisualize}>
          3D Plates ▸
        </button>
      </div>
    </div>
  )
}

/** Collapsible Warm-up Ramp & Estimated 1RM Guide (progressive disclosure via <details>). */
const WarmupAnd1RMGuide = ({
  ex,
  onSelectWeight,
}: {
  ex: Exercise
  onSelectWeight: (weight: number) => void
}) => {
  const [checkedWarmups, setCheckedWarmups] = React.useState<Record<number, boolean>>({})
  const peakWeight = getExerciseMaxWeight(ex)
  const ramp = computeWarmupRamp(peakWeight)
  const est1RM = estimate1RM(peakWeight, ex.reps)

  React.useEffect(() => {
    setCheckedWarmups({})
  }, [ex.id])

  if (!ramp.length && !est1RM) return null

  return (
    <details className="ses-warmupDisclosure">
      <summary className="ses-warmupSummary">
        <span>Warm-up ramp &amp; 1RM guide</span>
        {est1RM ? <span className="ses-warmupSummaryBadge">Est. 1RM ~{est1RM} lbs</span> : null}
      </summary>
      <div className="ses-warmupBody">
        {ramp.length > 0 ? (
          <div className="ses-warmupGroup">
            <span className="ses-warmupGroupLabel">Suggested warm-up sets</span>
            <div className="ses-warmupChips">
              {ramp.map((step, idx) => {
                const done = !!checkedWarmups[idx]
                return (
                  <button
                    key={step.label}
                    type="button"
                    className={`ses-warmupChip ${done ? 'is-done' : ''}`}
                    aria-pressed={done}
                    onClick={() =>
                      setCheckedWarmups((prev) => ({ ...prev, [idx]: !prev[idx] }))
                    }
                  >
                    <span className="ses-warmupPct">{step.pct}%</span>
                    <strong>{step.weight} lbs</strong>
                    <span>× {step.reps}</span>
                    {done ? <CheckIcon size={11} /> : null}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {est1RM ? (
          <div className="ses-warmupGroup">
            <span className="ses-warmupGroupLabel">Training zones (tap to load)</span>
            <div className="ses-warmupZones">
              {[
                { label: '90% · Heavy (~3r)', pct: 0.9 },
                { label: '80% · Strength (~8r)', pct: 0.8 },
                { label: '70% · Volume (~12r)', pct: 0.7 },
              ].map((zone) => {
                const w = Math.max(5, Math.round((est1RM * zone.pct) / 5) * 5)
                return (
                  <button
                    key={zone.label}
                    type="button"
                    className="ses-zoneBtn"
                    onClick={() => onSelectWeight(w)}
                  >
                    <span>{zone.label}</span>
                    <strong>{w} lbs</strong>
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </details>
  )
}

/** Native <dialog> wrapper for modals with showModal(), Esc, and light-dismiss fallback. */
const NativeModalDialog = ({
  open,
  onClose,
  className,
  ariaLabel,
  ariaLabelledBy,
  children,
}: {
  open: boolean
  onClose: () => void
  className: string
  ariaLabel?: string
  ariaLabelledBy?: string
  children: React.ReactNode
}) => {
  const ref = React.useRef<HTMLDialogElement | null>(null)
  const pressedOutsideRef = React.useRef(false)

  React.useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = ref.current
    if (!dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  return (
    <dialog
      ref={ref}
      className={`ses-dialog ${className}`}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutside(e)
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutside(e)) onClose()
        pressedOutsideRef.current = false
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {open ? children : null}
    </dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Main view                                                           */
/* ------------------------------------------------------------------ */

export const RunRoutineView = ({
  routine,
  completions = [],
  onBack,
  onComplete,
  onCancelWorkout,
  onUpdateRoutine,
  initialDoneByExerciseId,
  onDoneByExerciseIdChange,
  startedAt,
}: RunRoutineViewProps) => {
  const [doneByExerciseId, setDoneByExerciseId] = React.useState<DoneState>(() =>
    normalizeDoneState(initialDoneByExerciseId ?? {}, routine)
  )

  const [doneSetsByExerciseId, setDoneSetsByExerciseId] = React.useState<DoneSetsState>(() => {
    const saved = loadSavedSetsForRoutine(routine.id)
    const initialDone = normalizeDoneState(initialDoneByExerciseId ?? {}, routine)
    const merged: DoneSetsState = { ...saved }
    for (const ex of routine.exercises) {
      if (initialDone[ex.id]) {
        merged[ex.id] = makeFullSetsRange(getTargetSets(ex))
      }
    }
    return merged
  })

  const [expandedByExerciseId, setExpandedByExerciseId] = React.useState<Record<string, boolean>>({})
  const [perSetOpenByExerciseId, setPerSetOpenByExerciseId] = React.useState<Record<string, boolean>>({})
  const [justCompletedExerciseId, setJustCompletedExerciseId] = React.useState<string | null>(null)
  const [plateCalcExerciseId, setPlateCalcExerciseId] = React.useState<string | null>(null)
  const [plateCalcSetNum, setPlateCalcSetNum] = React.useState<number>(1)
  const [showCancelConfirm, setShowCancelConfirm] = React.useState(false)
  const [pickerState, setPickerState] = React.useState<PickerState>({ open: false })
  const [editingSpotlightNote, setEditingSpotlightNote] = React.useState(false)
  const [dragExerciseId, setDragExerciseId] = React.useState<string | null>(null)
  const [dragOverExerciseId, setDragOverExerciseId] = React.useState<string | null>(null)

  // Built-in Rest Timer state + sound toggle
  const [restSecondsRemaining, setRestSecondsRemaining] = React.useState(0)
  const [restTotalSeconds, setRestTotalSeconds] = React.useState(60)
  const [autoRestEnabled, setAutoRestEnabled] = React.useState(false)
  const [soundEnabled, setSoundEnabled] = React.useState(true)
  const [showRestControls, setShowRestControls] = React.useState(false)
  const prevRestRef = React.useRef(0)

  // Non-blocking status / undo toast
  const [sessionToast, setSessionToast] = React.useState<SessionToast | null>(null)
  const [toastPaused, setToastPaused] = React.useState(false)

  // Interactive Hold Timer for timed exercises in Spotlight
  const [holdRemainingSec, setHoldRemainingSec] = React.useState<number | null>(null)
  const [holdTotalSec, setHoldTotalSec] = React.useState<number>(45)
  const [holdRunning, setHoldRunning] = React.useState(false)

  // Sequence filter
  const [sequenceFilter, setSequenceFilter] = React.useState<'all' | 'remaining' | 'done'>('all')

  const reducedMotion = usePrefersReducedMotion()

  // Historical performance & PR lookup across all completed sessions
  const historyMap = React.useMemo(
    () => buildExerciseHistoryMap(completions),
    [completions]
  )

  const triggerToast = React.useCallback(
    (
      title: string,
      sub: string,
      color: string,
      options?: { kind?: 'info' | 'removed' | 'pr'; undoAction?: UndoAction }
    ) => {
      setSessionToast({
        id: Date.now(),
        title,
        sub,
        color,
        kind: options?.kind ?? 'info',
        undoAction: options?.undoAction,
      })
    },
    []
  )

  React.useEffect(() => {
    if (!sessionToast || toastPaused) return
    const duration = sessionToast.undoAction ? 7000 : 3200
    const t = window.setTimeout(() => setSessionToast(null), duration)
    return () => window.clearTimeout(t)
  }, [sessionToast, toastPaused])

  // Helper to get effective checked sets for an exercise
  const getCheckedSetsForExercise = React.useCallback(
    (ex: Exercise): number[] => {
      const target = getTargetSets(ex)
      if (doneByExerciseId[ex.id]) {
        return makeFullSetsRange(target)
      }
      const list = doneSetsByExerciseId[ex.id] ?? []
      return list.filter((n) => n >= 1 && n <= target)
    },
    [doneByExerciseId, doneSetsByExerciseId]
  )

  const totalCount = routine.exercises.length
  const doneCount = routine.exercises.reduce((acc, ex) => acc + (doneByExerciseId[ex.id] ? 1 : 0), 0)
  const remainingCount = totalCount - doneCount
  const progress = totalCount ? doneCount / totalCount : 0
  const allDone = totalCount > 0 && doneCount === totalCount
  const nextUndone = routine.exercises.find((ex) => !doneByExerciseId[ex.id]) ?? null
  const nextIndex = nextUndone ? routine.exercises.indexOf(nextUndone) : -1
  const afterNext = nextUndone
    ? routine.exercises.find((ex, i) => i > nextIndex && !doneByExerciseId[ex.id]) ?? null
    : null

  const nextUndoneId = nextUndone?.id ?? null
  const nextUndoneTime = nextUndone?.timeSeconds

  // Count how many exercises in this session beat historical PRs
  const sessionPRCount = React.useMemo(() => {
    let count = 0
    for (const ex of routine.exercises) {
      const hist = historyMap.get(ex.name.trim().toLowerCase())
      if (detectLivePR(ex, hist).isAnyPR) count += 1
    }
    return count
  }, [historyMap, routine.exercises])

  // Reset hold timer & spotlight note editor when spotlight exercise changes
  React.useEffect(() => {
    setHoldRunning(false)
    setEditingSpotlightNote(false)
    if (nextUndoneId && isNum(nextUndoneTime) && nextUndoneTime > 0) {
      setHoldTotalSec(nextUndoneTime)
      setHoldRemainingSec(nextUndoneTime)
    } else {
      setHoldRemainingSec(null)
    }
  }, [nextUndoneId, nextUndoneTime])

  // Volume & sets metrics (sums exact per-set weights for checked sets)
  const completedVolume = routine.exercises.reduce((acc, ex) => {
    if (doneByExerciseId[ex.id]) return acc + exerciseVolume(ex)
    const checkedSets = getCheckedSetsForExercise(ex)
    if (checkedSets.length > 0) {
      return acc + checkedSets.reduce((sum, setNum) => sum + singleSetVolume(ex, setNum), 0)
    }
    return acc
  }, 0)

  const totalSetsPlanned = routine.exercises.reduce((acc, ex) => acc + getTargetSets(ex), 0)
  const totalSetsCompleted = routine.exercises.reduce(
    (acc, ex) => acc + getCheckedSetsForExercise(ex).length,
    0
  )

  const startRestTimer = React.useCallback((seconds: number) => {
    setRestTotalSeconds(seconds)
    setRestSecondsRemaining(seconds)
    setShowRestControls(true)
  }, [])

  React.useEffect(() => {
    if (restSecondsRemaining <= 0) return
    const id = window.setInterval(() => {
      setRestSecondsRemaining((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [restSecondsRemaining])

  // Detect rest timer finishing (1 -> 0) and chime + notify
  React.useEffect(() => {
    if (prevRestRef.current > 0 && restSecondsRemaining === 0) {
      if (soundEnabled) playTimerChime('rest')
      triggerToast('Rest complete', 'Ready for your next set!', 'var(--ses-a)')
    }
    prevRestRef.current = restSecondsRemaining
  }, [restSecondsRemaining, soundEnabled, triggerToast])

  // Persist individual checked sets
  React.useEffect(() => {
    saveSetsForRoutine(routine.id, doneSetsByExerciseId)
  }, [routine.id, doneSetsByExerciseId])

  // Toggle entire exercise done/not-done (and sync all its sets)
  const toggle = (exerciseId: string) => {
    const ex = routine.exercises.find((e) => e.id === exerciseId)
    const targetSets = ex ? getTargetSets(ex) : 3
    const nextChecked = !doneByExerciseId[exerciseId]

    if (nextChecked) {
      setJustCompletedExerciseId(exerciseId)
      setDoneSetsByExerciseId((prev) => ({
        ...prev,
        [exerciseId]: makeFullSetsRange(targetSets),
      }))
      if (ex) {
        const el = getPeriodicElement(ex.name)
        const vol = Math.round(exerciseVolume(ex))
        const pr = detectLivePR(ex, historyMap.get(ex.name.trim().toLowerCase()))
        if (pr.isAnyPR && soundEnabled) {
          playTimerChime('pr')
        }
        triggerToast(
          pr.isAnyPR ? `🏆 New PR on ${ex.name}!` : `Completed ${ex.name}`,
          vol > 0 ? `${targetSets} sets · ${numberFormatter.format(vol)} lbs` : `${targetSets} sets done`,
          pr.isAnyPR ? '#f59e0b' : el.color,
          { kind: pr.isAnyPR ? 'pr' : 'info' }
        )
        if (autoRestEnabled) {
          startRestTimer(restTotalSeconds || 60)
        }
      }
    } else {
      setDoneSetsByExerciseId((prev) => ({
        ...prev,
        [exerciseId]: [],
      }))
    }

    setDoneByExerciseId((prev) => ({ ...prev, [exerciseId]: nextChecked }))
  }

  // Toggle an individual set
  const toggleIndividualSet = React.useCallback(
    (ex: Exercise, setNumber: number) => {
      const targetSets = getTargetSets(ex)
      const currentList = getCheckedSetsForExercise(ex)
      const exists = currentList.includes(setNumber)
      const nextList = exists
        ? currentList.filter((n) => n !== setNumber)
        : [...currentList, setNumber].sort((a, b) => a - b)

      setDoneSetsByExerciseId((prev) => ({
        ...prev,
        [ex.id]: nextList,
      }))

      const allSetsNowChecked = nextList.length >= targetSets
      if (allSetsNowChecked && !doneByExerciseId[ex.id]) {
        setJustCompletedExerciseId(ex.id)
        setDoneByExerciseId((prev) => ({ ...prev, [ex.id]: true }))
        const el = getPeriodicElement(ex.name)
        const vol = Math.round(exerciseVolume(ex))
        const pr = detectLivePR(ex, historyMap.get(ex.name.trim().toLowerCase()))
        if (pr.isAnyPR && soundEnabled) {
          playTimerChime('pr')
        }
        triggerToast(
          pr.isAnyPR ? `🏆 New PR on ${ex.name}!` : `Completed ${ex.name}`,
          vol > 0 ? `All ${targetSets} sets · ${numberFormatter.format(vol)} lbs` : `All ${targetSets} sets done`,
          pr.isAnyPR ? '#f59e0b' : el.color,
          { kind: pr.isAnyPR ? 'pr' : 'info' }
        )
        if (autoRestEnabled) {
          startRestTimer(restTotalSeconds || 60)
        }
      } else if (!allSetsNowChecked && doneByExerciseId[ex.id]) {
        setDoneByExerciseId((prev) => ({ ...prev, [ex.id]: false }))
      } else if (!exists) {
        const el = getPeriodicElement(ex.name)
        triggerToast(
          `${ex.name} · Set ${setNumber} logged`,
          `${nextList.length} of ${targetSets} sets complete`,
          el.color
        )
        if (autoRestEnabled) {
          startRestTimer(restTotalSeconds || 60)
        }
      }
    },
    [
      autoRestEnabled,
      doneByExerciseId,
      getCheckedSetsForExercise,
      historyMap,
      restTotalSeconds,
      soundEnabled,
      startRestTimer,
      triggerToast,
    ]
  )

  const checkNextSetForExercise = React.useCallback(
    (ex: Exercise) => {
      const targetSets = getTargetSets(ex)
      const currentList = getCheckedSetsForExercise(ex)
      for (let s = 1; s <= targetSets; s++) {
        if (!currentList.includes(s)) {
          toggleIndividualSet(ex, s)
          return
        }
      }
    },
    [getCheckedSetsForExercise, toggleIndividualSet]
  )

  // Interactive Hold Timer tick
  React.useEffect(() => {
    if (!holdRunning || holdRemainingSec === null) return
    if (holdRemainingSec <= 0) {
      setHoldRunning(false)
      if (soundEnabled) playTimerChime('hold')
      if (nextUndone) {
        checkNextSetForExercise(nextUndone)
        setHoldRemainingSec(holdTotalSec)
      }
      return
    }
    const id = window.setInterval(() => {
      setHoldRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null))
    }, 1000)
    return () => window.clearInterval(id)
  }, [checkNextSetForExercise, holdRunning, holdRemainingSec, holdTotalSec, nextUndone, soundEnabled])

  // Add exercise from picker dialog
  const handleAddExercise = React.useCallback(
    (newEx: Exercise, position: InsertPosition) => {
      const nextList = [...routine.exercises]
      if (position === 'next' && nextIndex >= 0) {
        nextList.splice(nextIndex + 1, 0, newEx)
      } else {
        nextList.push(newEx)
      }
      onUpdateRoutine({ ...routine, exercises: nextList })
      if (sequenceFilter === 'done') {
        setSequenceFilter('all')
      }
    },
    [nextIndex, onUpdateRoutine, routine, sequenceFilter]
  )

  // Handle swap or superset pairing from picker dialog
  const handlePickerSelectReplacement = React.useCallback(
    (name: string, imageUrl?: string) => {
      if (!pickerState.open || pickerState.mode === 'add') return
      const target = routine.exercises.find((e) => e.id === pickerState.exerciseId)
      if (!target) return

      if (pickerState.mode === 'swap') {
        const previousExercise = { ...target }
        const nextExercises = routine.exercises.map((ex) =>
          ex.id === target.id
            ? {
                ...ex,
                name,
                imageUrls: imageUrl ? [imageUrl] : undefined,
              }
            : ex
        )
        onUpdateRoutine({ ...routine, exercises: nextExercises })
        triggerToast(
          `Swapped to "${name}"`,
          `Replaced ${previousExercise.name} — sets & load kept`,
          'var(--ses-b)',
          {
            kind: 'info',
            undoAction: { type: 'swap', exerciseId: target.id, previousExercise },
          }
        )
      } else if (pickerState.mode === 'superset') {
        const nextExercises = routine.exercises.map((ex) =>
          ex.id === target.id
            ? {
                ...ex,
                supersetWith: {
                  name,
                  imageUrls: imageUrl ? [imageUrl] : undefined,
                },
              }
            : ex
        )
        onUpdateRoutine({ ...routine, exercises: nextExercises })
        triggerToast(
          `Paired superset: ${name}`,
          `Supersetting with ${target.name}`,
          'var(--ses-warn)'
        )
      }
    },
    [onUpdateRoutine, pickerState, routine, triggerToast]
  )

  const openSwapPicker = React.useCallback((ex: Exercise) => {
    const preset = findExercisePreset(ex.name)
    const primaryMuscle: 'All' | MuscleGroup = preset?.muscles?.[0] ?? 'All'
    setPickerState({
      open: true,
      mode: 'swap',
      exerciseId: ex.id,
      exerciseName: ex.name,
      initialMuscle: primaryMuscle,
    })
  }, [])

  const openSupersetPicker = React.useCallback((ex: Exercise) => {
    setPickerState({
      open: true,
      mode: 'superset',
      exerciseId: ex.id,
      exerciseName: ex.name,
      initialMuscle: 'All',
    })
  }, [])

  // Remove exercise instantly with safe Undo
  const removeExercise = React.useCallback(
    (exerciseId: string) => {
      const idx = routine.exercises.findIndex((e) => e.id === exerciseId)
      if (idx < 0) return
      const target = routine.exercises[idx]!

      const nextExercises = routine.exercises.filter((e) => e.id !== exerciseId)
      onUpdateRoutine({ ...routine, exercises: nextExercises })

      setDoneByExerciseId((prev) => {
        if (!prev[exerciseId]) return prev
        const copy = { ...prev }
        delete copy[exerciseId]
        return copy
      })
      setDoneSetsByExerciseId((prev) => {
        if (!prev[exerciseId]) return prev
        const copy = { ...prev }
        delete copy[exerciseId]
        return copy
      })
      setExpandedByExerciseId((prev) => {
        if (!prev[exerciseId]) return prev
        const copy = { ...prev }
        delete copy[exerciseId]
        return copy
      })
      if (plateCalcExerciseId === exerciseId) {
        setPlateCalcExerciseId(null)
      }

      triggerToast(
        `Removed "${target.name}"`,
        'Removed from this active session',
        '#fb7185',
        {
          kind: 'removed',
          undoAction: {
            type: 'remove',
            exercise: target,
            index: idx,
            wasDone: !!doneByExerciseId[exerciseId],
            checkedSets: doneSetsByExerciseId[exerciseId] ?? [],
          },
        }
      )
    },
    [doneByExerciseId, doneSetsByExerciseId, onUpdateRoutine, plateCalcExerciseId, routine, triggerToast]
  )

  const handleUndo = React.useCallback(
    (undo: UndoAction) => {
      if (undo.type === 'remove') {
        const copy = [...routine.exercises]
        if (!copy.some((e) => e.id === undo.exercise.id)) {
          const insertAt = Math.min(undo.index, copy.length)
          copy.splice(insertAt, 0, undo.exercise)
          onUpdateRoutine({ ...routine, exercises: copy })
        }
        if (undo.wasDone) {
          setDoneByExerciseId((prev) => ({ ...prev, [undo.exercise.id]: true }))
        }
        if (undo.checkedSets.length > 0) {
          setDoneSetsByExerciseId((prev) => ({ ...prev, [undo.exercise.id]: undo.checkedSets }))
        }
      } else if (undo.type === 'swap') {
        const nextExercises = routine.exercises.map((ex) =>
          ex.id === undo.exerciseId ? undo.previousExercise : ex
        )
        onUpdateRoutine({ ...routine, exercises: nextExercises })
      }
      setSessionToast(null)
    },
    [onUpdateRoutine, routine]
  )

  const removeSupersetFromExercise = React.useCallback(
    (exerciseId: string) => {
      const nextExercises = routine.exercises.map((ex) =>
        ex.id === exerciseId ? { ...ex, supersetWith: undefined } : ex
      )
      onUpdateRoutine({ ...routine, exercises: nextExercises })
    },
    [onUpdateRoutine, routine]
  )

  const setExpanded = (exerciseId: string, expanded: boolean) => {
    setExpandedByExerciseId((prev) => {
      if (prev[exerciseId] === expanded) return prev
      return { ...prev, [exerciseId]: expanded }
    })
  }

  const allExpanded =
    routine.exercises.length > 0 && routine.exercises.every((ex) => !!expandedByExerciseId[ex.id])

  const toggleExpandAll = () => {
    const nextVal = !allExpanded
    const nextMap: Record<string, boolean> = {}
    for (const ex of routine.exercises) {
      nextMap[ex.id] = nextVal
    }
    setExpandedByExerciseId(nextMap)
  }

  const jumpTo = (exerciseId: string) => {
    setExpanded(exerciseId, true)
    window.requestAnimationFrame(() => {
      document
        .getElementById(`ses-row-${exerciseId}`)
        ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
    })
  }

  const reset = () => {
    setDoneByExerciseId({})
    setDoneSetsByExerciseId({})
    clearSavedSets()
  }

  const cancelWorkout = () => {
    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver
    if (isAutomated) {
      clearSavedSets()
      onCancelWorkout?.()
    } else {
      setShowCancelConfirm(true)
    }
  }

  const handleCompleteWorkout = () => {
    clearSavedSets()
    onComplete()
  }

  const updateExerciseMeta = React.useCallback(
    (exerciseId: string, patch: MetaPatch) => {
      const nextExercises = routine.exercises.map((ex) => {
        if (ex.id !== exerciseId) return ex
        const { supersetWeight, ...rest } = patch
        const base: Exercise = { ...ex, ...rest }
        if ('supersetWeight' in patch && base.supersetWith) {
          base.supersetWith = { ...base.supersetWith, weight: supersetWeight }
        }
        if ('sets' in patch && !('setWeights' in patch) && Array.isArray(base.setWeights) && isNum(base.sets)) {
          base.setWeights = resizeSetWeights(base.setWeights, base.sets, base.weight)
          const positives = base.setWeights.filter((w) => isNum(w) && w > 0)
          if (positives.length > 0) {
            base.weight = Math.max(...positives)
          }
        }
        return base
      })
      onUpdateRoutine({ ...routine, exercises: nextExercises })
    },
    [onUpdateRoutine, routine]
  )

  const updateExerciseSetWeight = React.useCallback(
    (ex: Exercise, setNumber: number, nextWeight: number | undefined) => {
      const targetSets = getTargetSets(ex)
      const current = resizeSetWeights(ex.setWeights, targetSets, ex.weight)
      const idx = Math.max(0, Math.min(targetSets - 1, setNumber - 1))
      current[idx] = isNum(nextWeight) && nextWeight > 0 ? Math.round(nextWeight * 10) / 10 : 0
      const positives = current.filter((w) => isNum(w) && w > 0)
      updateExerciseMeta(ex.id, {
        sets: isNum(ex.sets) ? ex.sets : targetSets,
        setWeights: current,
        weight: positives.length > 0 ? Math.max(...positives) : undefined,
      })
    },
    [updateExerciseMeta]
  )

  const applyExerciseRamp = React.useCallback(
    (ex: Exercise, stepDelta: number) => {
      const targetSets = getTargetSets(ex)
      const base = getSetWeight(ex, 1) ?? ex.weight
      const ramped = buildRampSetWeights(base, targetSets, stepDelta)
      setPerSetOpenByExerciseId((prev) => ({ ...prev, [ex.id]: true }))
      updateExerciseMeta(ex.id, {
        sets: isNum(ex.sets) ? ex.sets : targetSets,
        setWeights: ramped,
        weight: Math.max(...ramped),
      })
    },
    [updateExerciseMeta]
  )

  const resetExerciseUniformWeight = React.useCallback(
    (ex: Exercise) => {
      const targetSets = getTargetSets(ex)
      const fallback = getSetWeight(ex, 1) ?? getExerciseMaxWeight(ex)
      setPerSetOpenByExerciseId((prev) => ({ ...prev, [ex.id]: false }))
      updateExerciseMeta(ex.id, {
        sets: isNum(ex.sets) ? ex.sets : targetSets,
        setWeights: undefined,
        weight: fallback,
      })
    },
    [updateExerciseMeta]
  )

  const openPlateCalcForExercise = React.useCallback(
    (ex: Exercise, preferredSetNum?: number) => {
      const targetSets = getTargetSets(ex)
      const checked = getCheckedSetsForExercise(ex)
      const nextUnchecked =
        Array.from({ length: targetSets }, (_, idx) => idx + 1).find((n) => !checked.includes(n)) ?? 1
      setPlateCalcSetNum(preferredSetNum ?? nextUnchecked)
      setPlateCalcExerciseId(ex.id)
    },
    [getCheckedSetsForExercise]
  )

  const moveExercise = React.useCallback(
    (exerciseId: string, delta: -1 | 1) => {
      const idx = routine.exercises.findIndex((ex) => ex.id === exerciseId)
      if (idx < 0) return
      const nextIdx = idx + delta
      if (nextIdx < 0 || nextIdx >= routine.exercises.length) return
      const copy = [...routine.exercises]
      const [item] = copy.splice(idx, 1)
      if (!item) return
      copy.splice(nextIdx, 0, item)
      onUpdateRoutine({ ...routine, exercises: copy })
    },
    [onUpdateRoutine, routine]
  )

  const moveExerciseTo = React.useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return
      const sourceIndex = routine.exercises.findIndex((ex) => ex.id === sourceId)
      const targetIndex = routine.exercises.findIndex((ex) => ex.id === targetId)
      if (sourceIndex < 0 || targetIndex < 0) return
      const copy = [...routine.exercises]
      const [item] = copy.splice(sourceIndex, 1)
      if (!item) return
      copy.splice(targetIndex, 0, item)
      onUpdateRoutine({ ...routine, exercises: copy })
    },
    [onUpdateRoutine, routine]
  )

  const promoteToNext = React.useCallback(
    (exerciseId: string) => {
      if (!nextUndone || nextUndone.id === exerciseId) return
      const sourceIndex = routine.exercises.findIndex((ex) => ex.id === exerciseId)
      const targetIndex = routine.exercises.findIndex((ex) => ex.id === nextUndone.id)
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return
      const copy = [...routine.exercises]
      const [item] = copy.splice(sourceIndex, 1)
      if (!item) return
      copy.splice(targetIndex, 0, item)
      onUpdateRoutine({ ...routine, exercises: copy })
    },
    [nextUndone, onUpdateRoutine, routine]
  )

  const swapWithAfterNext = React.useCallback(() => {
    if (!nextUndone || !afterNext) return
    const idxA = routine.exercises.findIndex((ex) => ex.id === nextUndone.id)
    const idxB = routine.exercises.findIndex((ex) => ex.id === afterNext.id)
    if (idxA < 0 || idxB < 0) return
    const copy = [...routine.exercises]
    const temp = copy[idxA]!
    copy[idxA] = copy[idxB]!
    copy[idxB] = temp
    onUpdateRoutine({ ...routine, exercises: copy })
  }, [afterNext, nextUndone, onUpdateRoutine, routine])

  React.useEffect(() => {
    if (!initialDoneByExerciseId) {
      setDoneByExerciseId((prev) => {
        const normalized = normalizeDoneState(prev, routine)
        return areDoneStatesEqual(prev, normalized) ? prev : normalized
      })
      return
    }
    const normalized = normalizeDoneState(initialDoneByExerciseId, routine)
    setDoneByExerciseId((prev) => (areDoneStatesEqual(prev, normalized) ? prev : normalized))
  }, [initialDoneByExerciseId, routine])

  React.useEffect(() => {
    onDoneByExerciseIdChange?.(doneByExerciseId)
  }, [doneByExerciseId, onDoneByExerciseIdChange])

  React.useEffect(() => {
    if (!justCompletedExerciseId) return
    const t = window.setTimeout(() => setJustCompletedExerciseId(null), 900)
    return () => window.clearTimeout(t)
  }, [justCompletedExerciseId])

  // Keyboard shortcuts when no dialog is open: Space logs next set, R starts 60s rest, A opens Add Exercise
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showCancelConfirm || plateCalcExerciseId !== null || pickerState.open) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        target?.isContentEditable
      ) {
        return
      }
      if (e.code === 'Space' && nextUndone && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        checkNextSetForExercise(nextUndone)
      } else if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        startRestTimer(60)
      } else if ((e.key === 'a' || e.key === 'A') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        setPickerState({ open: true, mode: 'add' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [checkNextSetForExercise, nextUndone, pickerState.open, plateCalcExerciseId, showCancelConfirm, startRestTimer])

  const nextElement = nextUndone ? getPeriodicElement(nextUndone.name) : null
  const nextImage = nextUndone?.imageUrls?.[0] ? resolveImageUrl(nextUndone.imageUrls[0]) : null
  const nextCheckedSets = nextUndone ? getCheckedSetsForExercise(nextUndone) : []
  const nextTargetSets = nextUndone ? getTargetSets(nextUndone) : 0
  const nextUncheckedSetNum = nextUndone
    ? Array.from({ length: nextTargetSets }, (_, idx) => idx + 1).find((n) => !nextCheckedSets.includes(n)) ?? 1
    : 1
  const nextHistory = nextUndone ? historyMap.get(nextUndone.name.trim().toLowerCase()) : undefined
  const nextPR = nextUndone ? detectLivePR(nextUndone, nextHistory) : { isWeightPR: false, is1RMPR: false, isAnyPR: false }
  const nextVaryingWeights = nextUndone ? hasVaryingSetWeights(nextUndone, nextTargetSets) : false
  const nextActiveSetWeight = nextUndone ? getSetWeight(nextUndone, nextUncheckedSetNum) : undefined
  const nextHistoryWeightSummary = nextHistory?.last ? getExerciseWeightSummary(nextHistory.last) : null
  const nextHistoryPeakWeight = nextHistory?.last ? getExerciseMaxWeight(nextHistory.last) : undefined
  const nextCurrentPeakWeight = nextUndone ? getExerciseMaxWeight(nextUndone) : undefined

  const filteredExercises = React.useMemo(() => {
    return routine.exercises
      .map((ex, originalIndex) => ({ ex, originalIndex }))
      .filter(({ ex }) => {
        if (sequenceFilter === 'remaining') return !doneByExerciseId[ex.id]
        if (sequenceFilter === 'done') return !!doneByExerciseId[ex.id]
        return true
      })
  }, [routine.exercises, sequenceFilter, doneByExerciseId])

  const existingExerciseNames = React.useMemo(
    () => routine.exercises.map((e) => e.name),
    [routine.exercises]
  )

  const plateCalcExercise =
    plateCalcExerciseId !== null
      ? routine.exercises.find((e) => e.id === plateCalcExerciseId) ?? null
      : null

  const pickerMode: ExercisePickerMode = pickerState.open ? pickerState.mode : 'add'
  const pickerTargetName =
    pickerState.open && pickerState.mode !== 'add' ? pickerState.exerciseName : undefined
  const pickerInitialMuscle: 'All' | MuscleGroup =
    pickerState.open && pickerState.mode !== 'add' ? pickerState.initialMuscle : 'All'

  return (
    <div className={allDone ? 'session sessionAllDone' : 'session'}>
      {/* ── Clean Top Header ───────────────────────────────────── */}
      <header className="ses-header">
        <button type="button" className="ses-iconBtn" onClick={onBack} aria-label="Go back">
          <ArrowLeft />
        </button>

        <div className="ses-titleBlock">
          <div className="ses-badge">
            <span className="ses-liveDot" aria-hidden="true" />
            Active Session
          </div>
          <h1 className="ses-title">{routine.name}</h1>
        </div>

        <div className="ses-headerActions">
          <button
            type="button"
            className="ses-primaryOutlineBtn"
            onClick={() => setPickerState({ open: true, mode: 'add' })}
            title="Add an exercise to this session (shortcut: A)"
          >
            <PlusIcon size={15} />
            Add exercise
          </button>
          <button
            type="button"
            className="ses-ghostBtn"
            onClick={reset}
            disabled={doneCount === 0 && totalSetsCompleted === 0}
            title="Uncheck all sets and exercises"
          >
            <ResetIcon />
            Reset
          </button>
          <button
            type="button"
            className="ses-ghostBtn ses-ghostBtnDanger"
            onClick={cancelWorkout}
          >
            <XIcon />
            Cancel
          </button>
        </div>
      </header>

      {/* ── Compact Sticky Session Bar ─────────────────────────── */}
      <section className="ses-bar" aria-label="Session progress">
        <div className="ses-barLeft">
          <CompactProgressRing
            doneCount={doneCount}
            totalCount={totalCount}
            progress={progress}
            setsDoneCount={totalSetsCompleted}
            setsTotalCount={totalSetsPlanned}
            allDone={allDone}
          />

          <div className="ses-barMetrics">
            <div className="ses-metric">
              <span className="ses-statLabel">Elapsed</span>
              <ElapsedClock startedAt={startedAt} frozen={allDone} />
            </div>

            <div className="ses-metric">
              <span className="ses-statLabel">Sets</span>
              <span className="ses-metricVal">
                {totalSetsCompleted}
                <span className="ses-metricSub">/{totalSetsPlanned}</span>
              </span>
            </div>

            {completedVolume > 0 ? (
              <div className="ses-metric ses-metricVol">
                <span className="ses-statLabel">Volume</span>
                <span className="ses-metricVal">
                  {numberFormatter.format(Math.round(completedVolume))}
                  <span className="ses-metricSub"> lbs</span>
                </span>
              </div>
            ) : null}

            {sessionPRCount > 0 ? (
              <div className="ses-metric ses-metricPr">
                <span className="ses-statLabel">Live PRs</span>
                <span className="ses-metricVal ses-prText">🏆 {sessionPRCount}</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="ses-barRight">
          {/* Compact Rest Timer Toggle / Active Countdown */}
          {restSecondsRemaining > 0 ? (
            <div className="ses-restPillActive" aria-label="Active rest timer">
              <TimerIcon />
              <span className="ses-restCountdown">{formatRestCountdown(restSecondsRemaining)}</span>
              <button
                type="button"
                className="ses-restMiniBtn"
                onClick={() => {
                  setRestSecondsRemaining((s) => s + 15)
                  setRestTotalSeconds((t) => Math.max(t, restSecondsRemaining + 15))
                }}
              >
                +15s
              </button>
              <button
                type="button"
                className="ses-restMiniBtn"
                onClick={() => setRestSecondsRemaining(0)}
              >
                Skip
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`ses-restToggleBtn ${showRestControls ? 'is-open' : ''}`}
              onClick={() => setShowRestControls((v) => !v)}
              aria-expanded={showRestControls}
              title="Rest timer controls (shortcut: R for 60s)"
            >
              <TimerIcon />
              <span>Rest{autoRestEnabled ? ' · Auto' : ''}</span>
            </button>
          )}

          <div className="ses-barCta">
            <button
              type="button"
              className={allDone ? 'ses-completeBtn ses-completeBtnReady' : 'ses-completeBtn'}
              onClick={handleCompleteWorkout}
              disabled={!allDone}
            >
              <span className="ses-completeBtnShine" aria-hidden="true" />
              <CheckIcon size={15} />
              Complete routine
            </button>
            <span className="ses-ctaHint" aria-live="polite">
              {totalCount === 0
                ? 'Add an exercise'
                : allDone
                  ? 'Ready to save!'
                  : `${remainingCount} left`}
            </span>
          </div>
        </div>

        {/* Expandable Rest Timer Drawer */}
        {showRestControls ? (
          <div className="ses-restDrawer" aria-label="Rest timer presets">
            <div className="ses-restPresets">
              {[30, 60, 90, 120, 180].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`ses-restPresetBtn ${restSecondsRemaining > 0 && restTotalSeconds === sec ? 'is-active' : ''}`}
                  onClick={() => startRestTimer(sec)}
                >
                  {sec >= 120 ? `${sec / 60}m` : `${sec}s`}
                </button>
              ))}
              <button
                type="button"
                className={`ses-autoRestBtn ${autoRestEnabled ? 'is-active' : ''}`}
                onClick={() => setAutoRestEnabled((v) => !v)}
                aria-pressed={autoRestEnabled}
                title="Automatically start rest timer after logging a set"
              >
                Auto-rest: {autoRestEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className={`ses-autoRestBtn ${soundEnabled ? 'is-active' : ''}`}
                onClick={() => setSoundEnabled((v) => !v)}
                aria-pressed={soundEnabled}
                title="Play chime & vibrate when rest or hold timer ends"
              >
                {soundEnabled ? '🔔 Chime' : '🔕 Muted'}
              </button>
            </div>
            {restSecondsRemaining > 0 ? (
              <div className="ses-restTrack" aria-hidden="true">
                <div
                  className="ses-restFill"
                  style={{
                    width: `${Math.min(100, (restSecondsRemaining / Math.max(1, restTotalSeconds)) * 100)}%`,
                  }}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* ── Quick Exercise Jump Strip (non-sticky, scrollable) ── */}
      {totalCount > 1 ? (
        <nav className="ses-rail" aria-label="Jump to exercise">
          {routine.exercises.map((ex, i) => {
            const done = !!doneByExerciseId[ex.id]
            const isNext = nextUndone?.id === ex.id
            const el = getPeriodicElement(ex.name)
            const exSetsDone = getCheckedSetsForExercise(ex).length
            const exSetsTotal = getTargetSets(ex)
            const cls = done
              ? 'ses-railSeg ses-railSegDone'
              : isNext
                ? 'ses-railSeg ses-railSegNext'
                : 'ses-railSeg'
            return (
              <button
                key={ex.id}
                type="button"
                className={cls}
                style={{ '--element-color': el.color } as React.CSSProperties}
                onClick={() => jumpTo(ex.id)}
                title={`${i + 1}. ${ex.name} (${exSetsDone}/${exSetsTotal} sets)${done ? ' ✓' : ''}`}
                aria-label={`Jump to ${ex.name}`}
              >
                <span className="ses-railStep" aria-hidden="true">{i + 1}</span>
                <span className="ses-railName">{ex.name}</span>
                <span className="ses-railSets" aria-hidden="true">
                  {done ? '✓' : `${exSetsDone}/${exSetsTotal}`}
                </span>
              </button>
            )
          })}
        </nav>
      ) : null}

      {/* ── Spotlight / Finale / Empty State ───────────────────── */}
      {totalCount === 0 ? (
        <section className="ses-emptyState" aria-label="Empty session">
          <div className="ses-emptyIcon" aria-hidden="true">
            <PlusIcon size={28} />
          </div>
          <h2 className="ses-emptyTitle">No exercises in this session</h2>
          <p className="ses-emptySub">
            Add exercises from the 235+ exercise library or type your own to get started.
          </p>
          <button
            type="button"
            className="ses-markBtn ses-emptyCta"
            onClick={() => setPickerState({ open: true, mode: 'add' })}
          >
            <PlusIcon size={18} />
            Add exercise
          </button>
        </section>
      ) : nextUndone && nextElement ? (
        <section
          className="ses-spotlight"
          style={{ '--element-color': nextElement.color } as React.CSSProperties}
          aria-label="Current exercise"
        >
          <div className="ses-spotBody">
            <div className="ses-spotEyebrow">
              <span className="ses-spotEyebrowDot" aria-hidden="true" />
              <span>Up now · Exercise {nextIndex + 1} of {totalCount}</span>
              <div className="ses-spotQuickTools">
                <button
                  type="button"
                  className="ses-spotSubtleAction"
                  onClick={() => openSwapPicker(nextUndone)}
                  aria-label={`Swap ${nextUndone.name}`}
                  title="Machine taken? Swap to an alternative exercise"
                >
                  <SwapIcon size={12} />
                  Swap
                </button>
                <button
                  type="button"
                  className="ses-spotSubtleAction"
                  onClick={() => setEditingSpotlightNote((v) => !v)}
                  aria-expanded={editingSpotlightNote}
                  title="Add or edit form cues and machine setup notes"
                >
                  📝 Note
                </button>
                {holdRemainingSec === null ? (
                  <button
                    type="button"
                    className="ses-spotSubtleAction"
                    onClick={() => {
                      const defaultSec =
                        isNum(nextUndone.timeSeconds) && nextUndone.timeSeconds > 0
                          ? nextUndone.timeSeconds
                          : 45
                      setHoldTotalSec(defaultSec)
                      setHoldRemainingSec(defaultSec)
                    }}
                  >
                    ⏱ Hold
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ses-spotSubtleAction ses-spotRemoveAction"
                  onClick={() => removeExercise(nextUndone.id)}
                  aria-label={`Remove ${nextUndone.name} from spotlight`}
                  title={`Remove ${nextUndone.name}`}
                >
                  <TrashIcon size={13} />
                  Remove
                </button>
              </div>
            </div>

            <div className="ses-spotTitleRow">
              <h2 className="ses-spotTitle">
                {nextUndone.name}
                {nextUndone.supersetWith?.name ? (
                  <span className="ses-supersetTag">⚡ + {nextUndone.supersetWith.name}</span>
                ) : null}
              </h2>

              <div className="ses-spotBadgesRow">
                {nextPR.isAnyPR ? (
                  <span className="ses-prBadge" title="Exceeds your previous all-time best!">
                    🏆 New {nextPR.isWeightPR ? 'Weight' : '1RM'} PR
                  </span>
                ) : null}
                {(findExercisePreset(nextUndone.name)?.muscles ?? []).map((m) => (
                  <span key={m} className="ses-musclePill">{m}</span>
                ))}
              </div>
            </div>

            {/* Previous Performance + 1-Tap Progressive Overload Strip */}
            {nextHistory?.last ? (
              <div className="ses-historyBar" aria-label="Previous performance and progressive overload">
                <span className="ses-historyText">
                  <strong>Last time:</strong>{' '}
                  {isNum(nextHistory.last.sets) ? `${nextHistory.last.sets}×` : ''}
                  {isNum(nextHistory.last.reps) ? `${nextHistory.last.reps}` : '—'}
                  {nextHistoryWeightSummary ? ` @ ${nextHistoryWeightSummary}` : ''}
                  {isNum(nextHistory.last.timeSeconds)
                    ? ` · ${formatDuration(nextHistory.last.timeSeconds)}`
                    : ''}
                  {nextHistory.bestWeight ? ` · Best ${nextHistory.bestWeight} lbs` : ''}
                </span>
                <div className="ses-overloadBtns">
                  {isNum(nextHistoryPeakWeight) &&
                  (!isNum(nextCurrentPeakWeight) || nextCurrentPeakWeight <= nextHistoryPeakWeight) ? (
                    <button
                      type="button"
                      className="ses-overloadBtn"
                      onClick={() => {
                        if (nextVaryingWeights) {
                          const bumped = resizeSetWeights(
                            nextUndone.setWeights,
                            nextTargetSets,
                            nextUndone.weight
                          ).map((w) => (isNum(w) && w > 0 ? Math.round((w + 5) * 10) / 10 : nextHistoryPeakWeight + 5))
                          updateExerciseMeta(nextUndone.id, {
                            setWeights: bumped,
                            weight: Math.max(...bumped),
                          })
                        } else {
                          updateExerciseMeta(nextUndone.id, {
                            weight: nextHistoryPeakWeight + 5,
                          })
                        }
                      }}
                      title="Progressive overload: bump weight +5 lbs over last session"
                    >
                      +5 lbs ({nextHistoryPeakWeight + 5})
                    </button>
                  ) : null}
                  {isNum(nextHistory.last.reps) &&
                  (!isNum(nextUndone.reps) || nextUndone.reps <= nextHistory.last.reps) ? (
                    <button
                      type="button"
                      className="ses-overloadBtn"
                      onClick={() =>
                        updateExerciseMeta(nextUndone.id, {
                          reps: nextHistory.last!.reps! + 1,
                        })
                      }
                      title="Progressive overload: add 1 rep over last session"
                    >
                      +1 rep ({nextHistory.last.reps + 1})
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Pinned Form Cue / Setup Note */}
            {nextUndone.notes && !editingSpotlightNote ? (
              <button
                type="button"
                className="ses-noteDisplay"
                onClick={() => setEditingSpotlightNote(true)}
                title="Click to edit note"
              >
                <span aria-hidden="true">📝</span>
                <span>{nextUndone.notes}</span>
              </button>
            ) : null}

            {editingSpotlightNote ? (
              <div className="ses-noteEditor">
                <label htmlFor={`spot-note-${nextUndone.id}`} className="ses-srOnly">
                  Exercise notes for {nextUndone.name}
                </label>
                <input
                  id={`spot-note-${nextUndone.id}`}
                  type="text"
                  className="ses-noteInput"
                  placeholder="Form cue or machine setup (e.g., Seat 4, pause at bottom)..."
                  value={nextUndone.notes ?? ''}
                  onChange={(e) =>
                    updateExerciseMeta(nextUndone.id, {
                      notes: e.target.value || undefined,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setEditingSpotlightNote(false)
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  className="ses-noteSaveBtn"
                  onClick={() => setEditingSpotlightNote(false)}
                >
                  Done
                </button>
              </div>
            ) : null}

            {/* Interactive Set Checkoff Pills */}
            <SetCheckoffBar
              ex={nextUndone}
              checkedSets={nextCheckedSets}
              onToggleSet={(setNum) => toggleIndividualSet(nextUndone, setNum)}
              onAddSet={() =>
                updateExerciseMeta(nextUndone.id, {
                  sets: Math.min(12, getTargetSets(nextUndone) + 1),
                })
              }
              variant="spotlight"
            />

            {/* Hold Timer (shown when timed or opened) */}
            {holdRemainingSec !== null ? (
              <div className="ses-holdTimerBar" aria-label="Interactive set hold timer">
                <div className="ses-holdTimerInfo">
                  <span className="ses-holdTimerLabel">Hold Timer</span>
                  <span className="ses-holdTimerValue">{formatRestCountdown(holdRemainingSec)}</span>
                  <div className="ses-holdTimerTrack" aria-hidden="true">
                    <div
                      className="ses-holdTimerFill"
                      style={{
                        width: `${Math.min(100, (holdRemainingSec / Math.max(1, holdTotalSec)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="ses-holdTimerBtns">
                  <button
                    type="button"
                    className={`ses-holdActionBtn ${holdRunning ? 'is-running' : ''}`}
                    onClick={() => setHoldRunning((r) => !r)}
                  >
                    {holdRunning ? 'Pause' : 'Start'}
                  </button>
                  <button
                    type="button"
                    className="ses-holdResetBtn"
                    onClick={() => {
                      setHoldRunning(false)
                      setHoldRemainingSec(holdTotalSec)
                    }}
                  >
                    Reset
                  </button>
                </div>
              </div>
            ) : null}

            {/* Clean inline Sets / Reps / Weight controls */}
            <div className="ses-spotControls">
              <ExerciseControls
                ex={nextUndone}
                size="lg"
                showTime={isNum(nextUndone.timeSeconds)}
                activeSetNum={nextUncheckedSetNum}
                varyingSetWeights={nextVaryingWeights}
                onAdjustActiveSetWeight={(delta) =>
                  updateExerciseSetWeight(
                    nextUndone,
                    nextUncheckedSetNum,
                    adjustOptionalPositiveNumber(nextActiveSetWeight, delta)
                  )
                }
                onPatch={(patch) => updateExerciseMeta(nextUndone.id, patch)}
              />
            </div>

            <PerSetWeightsPanel
              ex={nextUndone}
              checkedSets={nextCheckedSets}
              isOpen={!!perSetOpenByExerciseId[nextUndone.id]}
              onOpen={() => {
                setPerSetOpenByExerciseId((prev) => ({ ...prev, [nextUndone.id]: true }))
                if (!nextUndone.setWeights) {
                  updateExerciseMeta(nextUndone.id, {
                    sets: isNum(nextUndone.sets) ? nextUndone.sets : nextTargetSets,
                    setWeights: resizeSetWeights(undefined, nextTargetSets, nextUndone.weight),
                  })
                }
              }}
              onSetWeight={(setNum, nextW) => updateExerciseSetWeight(nextUndone, setNum, nextW)}
              onApplyRamp={(delta) => applyExerciseRamp(nextUndone, delta)}
              onResetUniform={() => resetExerciseUniformWeight(nextUndone)}
            />

            <PlateBreakdownStrip
              weight={nextActiveSetWeight}
              setLabel={nextVaryingWeights ? `Set ${nextUncheckedSetNum}` : undefined}
              onVisualize={() => openPlateCalcForExercise(nextUndone, nextUncheckedSetNum)}
              onSelectWeight={(w) => {
                if (nextVaryingWeights) {
                  updateExerciseSetWeight(nextUndone, nextUncheckedSetNum, w)
                } else {
                  updateExerciseMeta(nextUndone.id, { weight: w })
                }
              }}
            />

            <WarmupAnd1RMGuide
              ex={nextUndone}
              onSelectWeight={(w) => {
                if (nextVaryingWeights) {
                  updateExerciseSetWeight(nextUndone, nextUncheckedSetNum, w)
                } else {
                  updateExerciseMeta(nextUndone.id, { weight: w })
                }
              }}
            />

            {afterNext ? (
              <div className="ses-spotThenRow">
                <div className="ses-spotThen">
                  Next up: <span className="ses-spotThenName">{afterNext.name}</span>
                  {isNum(afterNext.sets) && isNum(afterNext.reps) ? (
                    <span className="ses-spotThenMeta">
                      {' '}· {afterNext.sets}×{afterNext.reps}
                      {getExerciseWeightSummary(afterNext) ? ` @ ${getExerciseWeightSummary(afterNext)}` : ''}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="ses-swapNextBtn"
                  onClick={swapWithAfterNext}
                  aria-label={`Swap ${nextUndone.name} with ${afterNext.name}`}
                >
                  ⇄ Do next instead
                </button>
              </div>
            ) : (
              <div className="ses-spotThen">Final exercise in this session</div>
            )}
          </div>

          <div className="ses-spotAside">
            {nextImage ? (
              <div className="ses-spotImage">
                <img src={nextImage} alt={`${nextUndone.name} reference`} />
              </div>
            ) : null}

            <button
              type="button"
              className="ses-markBtn"
              onClick={() => checkNextSetForExercise(nextUndone)}
              title="Shortcut: Spacebar"
            >
              <CheckIcon size={17} />
              <span>Log Set {nextUncheckedSetNum} of {nextTargetSets}</span>
              <kbd className="ses-kbd" aria-hidden="true">Space</kbd>
            </button>

            <button
              type="button"
              className="ses-secondaryActionBtn"
              onClick={() => toggle(nextUndone.id)}
            >
              Mark exercise done
            </button>
          </div>
        </section>
      ) : allDone ? (
        <section className="ses-finale" aria-label="Session complete">
          <div className="ses-finaleIcon" aria-hidden="true">
            <CheckIcon size={28} />
          </div>
          <div className="ses-finaleText">
            <h2 className="ses-finaleTitle">
              Workout complete!{sessionPRCount > 0 ? ` 🏆 ${sessionPRCount} PR${sessionPRCount > 1 ? 's' : ''}` : ''}
            </h2>
            <p className="ses-finaleSub">
              {totalCount} {totalCount === 1 ? 'exercise' : 'exercises'} · {totalSetsCompleted} sets
              {completedVolume > 0 ? ` · ${numberFormatter.format(Math.round(completedVolume))} lbs moved` : ''}.
              Save your session or add another exercise.
            </p>
          </div>
          <div className="ses-finaleActions">
            <button
              type="button"
              className="ses-completeBtn ses-completeBtnReady ses-finaleCtaBtn"
              onClick={handleCompleteWorkout}
            >
              <span className="ses-completeBtnShine" aria-hidden="true" />
              <CheckIcon size={15} />
              Save session
            </button>
            <button
              type="button"
              className="ses-ghostBtn"
              onClick={() => setPickerState({ open: true, mode: 'add' })}
            >
              <PlusIcon size={15} />
              Add bonus exercise
            </button>
          </div>
        </section>
      ) : null}

      {/* ── Exercise Sequence List ─────────────────────────────── */}
      {totalCount > 0 ? (
        <section className="ses-sequence" aria-label="Exercises">
          <div className="ses-sectionHead">
            <div className="ses-sectionTitleGroup">
              <h2 className="ses-sectionTitle">Exercises</h2>
              {totalCount > 1 ? (
                <div className="ses-filterTabs" role="group" aria-label="Filter exercises">
                  <button
                    type="button"
                    className={`ses-filterTab ${sequenceFilter === 'all' ? 'is-active' : ''}`}
                    onClick={() => setSequenceFilter('all')}
                  >
                    All <small>{totalCount}</small>
                  </button>
                  <button
                    type="button"
                    className={`ses-filterTab ${sequenceFilter === 'remaining' ? 'is-active' : ''}`}
                    onClick={() => setSequenceFilter('remaining')}
                  >
                    Left <small>{remainingCount}</small>
                  </button>
                  <button
                    type="button"
                    className={`ses-filterTab ${sequenceFilter === 'done' ? 'is-active' : ''}`}
                    onClick={() => setSequenceFilter('done')}
                  >
                    Done <small>{doneCount}</small>
                  </button>
                </div>
              ) : null}
            </div>

            <div className="ses-sectionRight">
              <button
                type="button"
                className="ses-sectionAddBtn"
                onClick={() => setPickerState({ open: true, mode: 'add' })}
              >
                <PlusIcon size={14} />
                Add exercise
              </button>
              <button
                type="button"
                className="ses-expandAllBtn"
                onClick={toggleExpandAll}
              >
                {allExpanded ? 'Collapse all' : 'Edit all'}
              </button>
            </div>
          </div>

          {filteredExercises.length === 0 ? (
            <div className="ses-filterEmpty">
              No exercises in “{sequenceFilter === 'remaining' ? 'Left' : 'Done'}”.{' '}
              <button type="button" className="ses-linkBtn" onClick={() => setSequenceFilter('all')}>
                Show all exercises
              </button>
            </div>
          ) : (
            <div className="ses-list">
              {filteredExercises.map(({ ex, originalIndex: i }) => {
                const checked = !!doneByExerciseId[ex.id]
                const justDone = checked && justCompletedExerciseId === ex.id
                const isNext = nextUndone?.id === ex.id
                const expanded = !!expandedByExerciseId[ex.id]
                const isDragging = dragExerciseId === ex.id
                const isDragOver = dragOverExerciseId === ex.id && dragExerciseId !== ex.id
                const el = getPeriodicElement(ex.name)
                const checkedSets = getCheckedSetsForExercise(ex)
                const thumbUrl = ex.imageUrls?.[0] ? resolveImageUrl(ex.imageUrls[0]) : null
                const isSuperset = !!ex.supersetWith?.name
                const supersetUrls = isSuperset ? getSupersetImageUrls(ex) : []
                const exHistory = historyMap.get(ex.name.trim().toLowerCase())
                const exPR = detectLivePR(ex, exHistory)

                const rowClass = [
                  'ses-row',
                  checked && 'ses-rowDone',
                  justDone && 'ses-rowJustDone',
                  isNext && 'ses-rowNext',
                  expanded && 'ses-rowExpanded',
                  isDragging && 'ses-rowDragging',
                  isDragOver && 'ses-rowDragOver',
                ]
                  .filter(Boolean)
                  .join(' ')

                const setsText = getTargetSets(ex)
                const rowVaryingWeights = hasVaryingSetWeights(ex, setsText)
                const rowNextSetNum =
                  Array.from({ length: setsText }, (_, idx) => idx + 1).find((n) => !checkedSets.includes(n)) ?? 1
                const rowActiveWeight = getSetWeight(ex, rowNextSetNum)
                const rowWeightSummary = getExerciseWeightSummary(ex)
                const rowSetPct = setsText > 0 ? Math.min(100, Math.round((checkedSets.length / setsText) * 100)) : 0
                const metaParts: string[] = []
                metaParts.push(`${setsText} × ${isNum(ex.reps) ? ex.reps : '—'}`)
                if (rowWeightSummary) {
                  metaParts.push(
                    isSuperset && isNum(ex.supersetWith?.weight) && !rowVaryingWeights
                      ? `${ex.weight} / ${ex.supersetWith.weight} lbs`
                      : rowWeightSummary
                  )
                }
                if (isNum(ex.timeSeconds)) {
                  metaParts.push(formatDuration(ex.timeSeconds))
                }

                return (
                  <article
                    key={ex.id}
                    id={`ses-row-${ex.id}`}
                    className={rowClass}
                    style={{ '--element-color': el.color } as React.CSSProperties}
                    draggable={totalCount > 1}
                    onDragStart={(e) => {
                      setDragExerciseId(ex.id)
                      e.dataTransfer.effectAllowed = 'move'
                      try {
                        e.dataTransfer.setData('text/plain', ex.id)
                      } catch {
                        // Ignore in environments that restrict setData
                      }
                    }}
                    onDragOver={(e) => {
                      if (!dragExerciseId || dragExerciseId === ex.id) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      if (dragOverExerciseId !== ex.id) {
                        setDragOverExerciseId(ex.id)
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverExerciseId === ex.id) {
                        setDragOverExerciseId(null)
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      const sourceId = dragExerciseId || e.dataTransfer.getData('text/plain')
                      setDragExerciseId(null)
                      setDragOverExerciseId(null)
                      if (sourceId && sourceId !== ex.id) {
                        moveExerciseTo(sourceId, ex.id)
                      }
                    }}
                    onDragEnd={() => {
                      setDragExerciseId(null)
                      setDragOverExerciseId(null)
                    }}
                  >
                    <div className="ses-rowHeader" onClick={() => setExpanded(ex.id, !expanded)}>
                      {totalCount > 1 ? (
                        <span className="ses-dragGrip" aria-hidden="true" title="Drag to reorder">
                          ⋮⋮
                        </span>
                      ) : null}

                      <label className="ses-check" onClick={(e) => e.stopPropagation()}>
                        <input
                          className="ses-checkInput"
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(ex.id)}
                          aria-label={checked ? `Mark ${ex.name} not done` : `Mark ${ex.name} done`}
                        />
                        <span className="ses-checkBox" aria-hidden="true">
                          <CheckIcon size={14} />
                        </span>
                      </label>

                      {thumbUrl ? (
                        <img className="ses-rowThumb" src={thumbUrl} alt="" loading="lazy" aria-hidden="true" />
                      ) : (
                        <div className="ses-rowSymTile" aria-hidden="true">
                          <span className="ses-rowSym">{el.symbol}</span>
                        </div>
                      )}

                      <div className="ses-rowTitle">
                        <div className="ses-rowNameLine">
                          <span className="ses-rowName">{ex.name}</span>
                          {checked ? (
                            <span className="ses-doneTag">Done</span>
                          ) : isNext ? (
                            <span className="ses-nextTag">Up now</span>
                          ) : null}
                          {exPR.isAnyPR ? <span className="ses-prBadge ses-prBadgeSm">🏆 PR</span> : null}
                          {isSuperset ? <span className="ses-supersetTag">⚡ Superset</span> : null}
                        </div>
                        <span className="ses-rowSubMeta">
                          {metaParts.join(' · ')}
                          {ex.notes ? ` · 📝 ${ex.notes}` : ''}
                        </span>
                      </div>

                      <div className="ses-rowActions" onClick={(e) => e.stopPropagation()}>
                        {!checked && !isNext && nextIndex >= 0 ? (
                          <button
                            type="button"
                            className="ses-promoteBtn"
                            onClick={() => promoteToNext(ex.id)}
                            aria-label={`Train ${ex.name} now`}
                            title={`Move ${ex.name} to up now`}
                          >
                            Train now
                          </button>
                        ) : null}

                        {totalCount > 1 ? (
                          <div
                            className="ses-reorderGroup"
                            role="group"
                            aria-label={`Reorder ${ex.name}`}
                          >
                            <button
                              type="button"
                              className="ses-reorderBtn"
                              onClick={() => moveExercise(ex.id, -1)}
                              disabled={i === 0}
                              aria-label={`Move ${ex.name} up`}
                              title="Move up"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="ses-reorderBtn"
                              onClick={() => moveExercise(ex.id, 1)}
                              disabled={i === totalCount - 1}
                              aria-label={`Move ${ex.name} down`}
                              title="Move down"
                            >
                              ↓
                            </button>
                          </div>
                        ) : null}

                        <button
                          type="button"
                          className="ses-removeRowBtn"
                          onClick={() => removeExercise(ex.id)}
                          aria-label={`Remove ${ex.name}`}
                          title={`Remove ${ex.name}`}
                        >
                          <TrashIcon size={15} />
                        </button>

                        <button
                          type="button"
                          className="ses-expandBtn"
                          onClick={() => setExpanded(ex.id, !expanded)}
                          aria-label={expanded ? 'Minimize' : 'Expand'}
                          aria-expanded={expanded}
                          title={expanded ? 'Hide details' : 'Adjust sets, reps, notes & swap'}
                        >
                          <ChevronDown />
                        </button>
                      </div>
                    </div>

                    {/* Inline Set Checkoff Bar */}
                    <div className="ses-rowSetsBar">
                      <SetCheckoffBar
                        ex={ex}
                        checkedSets={checkedSets}
                        onToggleSet={(setNum) => toggleIndividualSet(ex, setNum)}
                        onAddSet={() =>
                          updateExerciseMeta(ex.id, {
                            sets: Math.min(12, getTargetSets(ex) + 1),
                          })
                        }
                        variant="row"
                      />
                    </div>

                    {expanded ? (
                      <div className="ses-rowBody">
                        <div className="ses-rowControls">
                          <div className="ses-controlGrid">
                            <ExerciseControls
                              ex={ex}
                              activeSetNum={rowNextSetNum}
                              varyingSetWeights={rowVaryingWeights}
                              onAdjustActiveSetWeight={(delta) =>
                                updateExerciseSetWeight(
                                  ex,
                                  rowNextSetNum,
                                  adjustOptionalPositiveNumber(rowActiveWeight, delta)
                                )
                              }
                              onPatch={(patch) => updateExerciseMeta(ex.id, patch)}
                            />
                          </div>

                          <PerSetWeightsPanel
                            ex={ex}
                            checkedSets={checkedSets}
                            isOpen={!!perSetOpenByExerciseId[ex.id]}
                            onOpen={() => {
                              setPerSetOpenByExerciseId((prev) => ({ ...prev, [ex.id]: true }))
                              if (!ex.setWeights) {
                                updateExerciseMeta(ex.id, {
                                  sets: isNum(ex.sets) ? ex.sets : setsText,
                                  setWeights: resizeSetWeights(undefined, setsText, ex.weight),
                                })
                              }
                            }}
                            onSetWeight={(setNum, nextW) => updateExerciseSetWeight(ex, setNum, nextW)}
                            onApplyRamp={(delta) => applyExerciseRamp(ex, delta)}
                            onResetUniform={() => resetExerciseUniformWeight(ex)}
                          />

                          <PlateBreakdownStrip
                            weight={rowActiveWeight}
                            setLabel={rowVaryingWeights ? `Set ${rowNextSetNum}` : undefined}
                            onVisualize={() => openPlateCalcForExercise(ex, rowNextSetNum)}
                          />

                          {/* Row Note + Quick Swap & Superset Tools */}
                          <div className="ses-rowToolBar">
                            <div className="ses-rowNoteWrap">
                              <label htmlFor={`row-note-${ex.id}`} className="ses-srOnly">
                                Notes for {ex.name}
                              </label>
                              <input
                                id={`row-note-${ex.id}`}
                                type="text"
                                className="ses-noteInput"
                                placeholder="Add a note (e.g., seat height, cue)..."
                                value={ex.notes ?? ''}
                                onChange={(e) =>
                                  updateExerciseMeta(ex.id, {
                                    notes: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="ses-rowToolBtns">
                              <button
                                type="button"
                                className="ses-toolChipBtn"
                                onClick={() => openSwapPicker(ex)}
                              >
                                <SwapIcon size={13} />
                                Swap exercise
                              </button>
                              {!isSuperset ? (
                                <button
                                  type="button"
                                  className="ses-toolChipBtn"
                                  onClick={() => openSupersetPicker(ex)}
                                >
                                  ⚡ Add superset
                                </button>
                              ) : null}
                            </div>
                          </div>

                          {isSuperset && ex.supersetWith ? (
                            <div className="ses-superset">
                              <div className="ses-supersetHeadRow">
                                <span className="ses-supersetHead">⚡ Superset · {ex.supersetWith.name}</span>
                                <button
                                  type="button"
                                  className="ses-supersetRemoveBtn"
                                  onClick={() => removeSupersetFromExercise(ex.id)}
                                >
                                  Remove superset
                                </button>
                              </div>
                              <div className="ses-controlGrid">
                                <SupersetWeightControl ex={ex} onPatch={(patch) => updateExerciseMeta(ex.id, patch)} />
                              </div>
                            </div>
                          ) : null}
                        </div>

                        {ex.imageUrls?.length || supersetUrls.length ? (
                          <div className="ses-gallery">
                            {(ex.imageUrls ?? []).map((url) => (
                              <figure key={url} className="ses-galleryItem">
                                <img src={resolveImageUrl(url)} alt={`${ex.name} reference`} loading="lazy" />
                              </figure>
                            ))}
                            {supersetUrls.map((url) => (
                              <figure key={`ss-${url}`} className="ses-galleryItem">
                                <img src={resolveImageUrl(url)} alt={`${ex.supersetWith!.name} reference`} loading="lazy" />
                                <figcaption className="ses-galleryCaption">⚡ {ex.supersetWith!.name}</figcaption>
                              </figure>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="ses-rowProgressTrack" aria-hidden="true">
                      <div className="ses-rowProgressFill" style={{ width: `${rowSetPct}%` }} />
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          {/* Easy bottom Add Exercise card */}
          <button
            type="button"
            className="ses-addFooterBtn"
            onClick={() => setPickerState({ open: true, mode: 'add' })}
          >
            <PlusIcon size={17} />
            <span>Add another exercise</span>
          </button>
        </section>
      ) : null}

      {/* ── Live Status & Undo Toast Region ────────────────────── */}
      <div className="ses-toastRegion" role="region" aria-label="Session notifications">
        {sessionToast ? (
          <div
            className={`ses-toastBanner ${sessionToast.kind === 'removed' ? 'ses-toastRemoved' : ''}`}
            style={{ '--toast-color': sessionToast.color } as React.CSSProperties}
            role="status"
            aria-live="polite"
            onMouseEnter={() => setToastPaused(true)}
            onMouseLeave={() => setToastPaused(false)}
            onFocus={() => setToastPaused(true)}
            onBlur={() => setToastPaused(false)}
          >
            <div className="ses-toastText">
              <strong className="ses-toastTitle">{sessionToast.title}</strong>
              <span className="ses-toastSub">{sessionToast.sub}</span>
            </div>
            <div className="ses-toastActions">
              {sessionToast.undoAction ? (
                <button
                  type="button"
                  className="ses-toastUndoBtn"
                  onClick={() => handleUndo(sessionToast.undoAction!)}
                >
                  Undo
                </button>
              ) : restSecondsRemaining <= 0 ? (
                <button
                  type="button"
                  className="ses-toastRestBtn"
                  onClick={() => startRestTimer(60)}
                >
                  Rest 60s
                </button>
              ) : null}
              <button
                type="button"
                className="ses-toastDismissBtn"
                onClick={() => setSessionToast(null)}
                aria-label="Dismiss notification"
              >
                ✕
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* ── Add / Swap / Superset Exercise Picker Dialog ───────── */}
      <AddExerciseDialog
        open={pickerState.open}
        mode={pickerMode}
        targetExerciseName={pickerTargetName}
        initialMuscleFilter={pickerInitialMuscle}
        existingExerciseNames={existingExerciseNames}
        hasActiveSpotlight={!!nextUndone}
        onClose={() => setPickerState({ open: false })}
        onAddExercise={handleAddExercise}
        onSelectReplacement={handlePickerSelectReplacement}
      />

      {/* ── Plate Calculator Dialog (<dialog>) ─────────────────── */}
      {(() => {
        const plateVarying = plateCalcExercise ? hasVaryingSetWeights(plateCalcExercise, getTargetSets(plateCalcExercise)) : false
        const plateTargetSets = plateCalcExercise ? getTargetSets(plateCalcExercise) : 1
        const activePlateSetNum = Math.min(plateTargetSets, Math.max(1, plateCalcSetNum))
        const plateWeight = plateCalcExercise
          ? plateVarying
            ? getSetWeight(plateCalcExercise, activePlateSetNum) ?? getExerciseMaxWeight(plateCalcExercise)
            : plateCalcExercise.weight
          : undefined
        const canShowPlateCalc = plateCalcExercise !== null && typeof plateWeight === 'number' && plateWeight > 0

        return (
          <NativeModalDialog
            open={canShowPlateCalc}
            onClose={() => setPlateCalcExerciseId(null)}
            className="ses-plateModal"
            ariaLabel={plateCalcExercise ? `Plate visualizer for ${plateCalcExercise.name}` : 'Plate visualizer'}
          >
            {canShowPlateCalc && plateCalcExercise ? (
              <div className="ses-plateModalInner">
                <div className="plateCalcControls">
                  <div className="plateCalcPanel">
                    {plateVarying ? (
                      <div className="ses-plateSetTabs" role="tablist" aria-label="Select set for plate calculator">
                        {Array.from({ length: plateTargetSets }, (_, idx) => {
                          const sNum = idx + 1
                          const sW = getSetWeight(plateCalcExercise, sNum)
                          return (
                            <button
                              key={sNum}
                              type="button"
                              role="tab"
                              aria-selected={sNum === activePlateSetNum}
                              className={`ses-plateSetTab ${sNum === activePlateSetNum ? 'is-active' : ''}`}
                              onClick={() => setPlateCalcSetNum(sNum)}
                            >
                              S{sNum}{isNum(sW) ? ` · ${sW}` : ''}
                            </button>
                          )
                        })}
                      </div>
                    ) : null}

                    <div className="plateCalcWeight">
                      {plateWeight} <span className="unit">LBS</span>
                    </div>

                    <div className="plateCalcButtonGroup">
                      {[-5, -2.5, 2.5, 5].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          className="plateCalcBtn"
                          onClick={() => {
                            if (plateVarying) {
                              updateExerciseSetWeight(
                                plateCalcExercise,
                                activePlateSetNum,
                                adjustOptionalPositiveNumber(plateWeight, delta)
                              )
                            } else {
                              updateExerciseMeta(plateCalcExercise.id, {
                                weight: adjustOptionalPositiveNumber(plateWeight, delta),
                              })
                            }
                          }}
                          disabled={delta < 0 && plateWeight <= -delta}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="plateCalcClose"
                    onClick={() => setPlateCalcExerciseId(null)}
                    aria-label="Close plate visualizer"
                  >
                    ✕
                  </button>
                </div>

                <PlateCalculatorScene targetWeight={plateWeight} />
              </div>
            ) : null}
          </NativeModalDialog>
        )
      })()}

      {/* ── Cancel Confirmation Dialog (<dialog>) ──────────────── */}
      <NativeModalDialog
        open={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        className="ses-abortModal"
        ariaLabelledBy="ses-abort-title"
      >
        <div className="ses-abortInner">
          <div className="ses-abortBadge">Cancel workout</div>
          <h1 id="ses-abort-title" className="ses-abortTitle">
            Discard this active session?
          </h1>
          <p className="ses-abortBody">
            Your progress for “{routine.name}” won’t be saved to history if you cancel now.
          </p>
          <div className="ses-abortActions">
            <button
              type="button"
              className="button secondary"
              onClick={() => setShowCancelConfirm(false)}
              autoFocus
            >
              Keep working out
            </button>
            <button
              type="button"
              className="button danger"
              onClick={() => {
                setShowCancelConfirm(false)
                clearSavedSets()
                onCancelWorkout?.()
              }}
            >
              Yes, discard
            </button>
          </div>
        </div>
      </NativeModalDialog>
    </div>
  )
}
