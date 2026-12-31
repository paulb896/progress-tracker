import React from 'react'
import type { Exercise } from '../routines/types'
import { makeId } from '../routines/id'
import { EXERCISE_PRESETS, findExercisePreset, type ExercisePreset, type MuscleGroup } from '../exercises/presets'
import { resolveImageUrl } from '../app/resolveImageUrl'
import { getPeriodicElement } from '../app/periodicTable'

const MUSCLE_FILTERS: Array<'All' | MuscleGroup> = [
  'All',
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Quads',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Core',
]

type QuickScheme = {
  label: string
  sets: string
  reps: string
  timeSeconds?: number
}

const QUICK_SCHEMES: QuickScheme[] = [
  { label: '3×10', sets: '3', reps: '10' },
  { label: '4×12', sets: '4', reps: '12' },
  { label: '5×5', sets: '5', reps: '5' },
  { label: '3×15', sets: '3', reps: '15' },
  { label: '3×45s', sets: '3', reps: '', timeSeconds: 45 },
]

export type InsertPosition = 'end' | 'next'
export type ExercisePickerMode = 'add' | 'swap' | 'superset'

type AddExerciseDialogProps = {
  open: boolean
  mode?: ExercisePickerMode
  targetExerciseName?: string
  initialMuscleFilter?: 'All' | MuscleGroup
  existingExerciseNames: string[]
  hasActiveSpotlight: boolean
  onClose: () => void
  onAddExercise: (exercise: Exercise, position: InsertPosition) => void
  onSelectReplacement?: (name: string, imageUrl?: string) => void
}

const parseOptionalPositiveInt = (raw: string): number | undefined => {
  const n = Number(raw.trim())
  if (!Number.isFinite(n) || n <= 0) return undefined
  return Math.trunc(n)
}

const parseOptionalPositiveNumber = (raw: string): number | undefined => {
  const n = Number(raw.trim())
  if (!Number.isFinite(n) || n <= 0) return undefined
  return n
}

export const AddExerciseDialog = ({
  open,
  mode = 'add',
  targetExerciseName,
  initialMuscleFilter = 'All',
  existingExerciseNames,
  hasActiveSpotlight,
  onClose,
  onAddExercise,
  onSelectReplacement,
}: AddExerciseDialogProps) => {
  const dialogRef = React.useRef<HTMLDialogElement | null>(null)
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)
  const pressedOutsideRef = React.useRef(false)

  const [query, setQuery] = React.useState('')
  const [muscleFilter, setMuscleFilter] = React.useState<'All' | MuscleGroup>('All')
  const [setsInput, setSetsInput] = React.useState('3')
  const [repsInput, setRepsInput] = React.useState('10')
  const [weightInput, setWeightInput] = React.useState('')
  const [timeSeconds, setTimeSeconds] = React.useState<number | undefined>(undefined)
  const [insertPosition, setInsertPosition] = React.useState<InsertPosition>('end')
  const [addedCountThisOpen, setAddedCountThisOpen] = React.useState(0)
  const [recentlyAddedName, setRecentlyAddedName] = React.useState<string | null>(null)

  const searchId = React.useId()
  const titleId = React.useId()
  const setsId = React.useId()
  const repsId = React.useId()
  const weightId = React.useId()

  // Sync open state with native <dialog> showModal() / close()
  React.useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
      setAddedCountThisOpen(0)
      setRecentlyAddedName(null)
      setQuery('')
      setMuscleFilter(initialMuscleFilter)
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus()
      })
    } else if (dialog.open) {
      dialog.close()
    }
  }, [initialMuscleFilter, open])

  // Clear "just added" micro-badge after a brief moment
  React.useEffect(() => {
    if (!recentlyAddedName) return
    const t = window.setTimeout(() => setRecentlyAddedName(null), 1800)
    return () => window.clearTimeout(t)
  }, [recentlyAddedName])

  const existingSet = React.useMemo(
    () => new Set(existingExerciseNames.map((n) => n.trim().toLowerCase())),
    [existingExerciseNames]
  )

  const trimmedQuery = query.trim()
  const normalizedQuery = trimmedQuery.toLowerCase()

  const filteredPresets = React.useMemo(() => {
    const targetLower = targetExerciseName?.trim().toLowerCase()
    return EXERCISE_PRESETS.filter((preset) => {
      if ((mode === 'swap' || mode === 'superset') && targetLower && preset.name.trim().toLowerCase() === targetLower) {
        return false
      }
      if (muscleFilter !== 'All' && !preset.muscles?.includes(muscleFilter)) {
        return false
      }
      if (!normalizedQuery) return true
      if (preset.name.toLowerCase().includes(normalizedQuery)) return true
      if (preset.muscles?.some((m) => m.toLowerCase().includes(normalizedQuery))) return true
      return false
    })
  }, [mode, muscleFilter, normalizedQuery, targetExerciseName])

  const exactPresetMatch = React.useMemo(
    () => (trimmedQuery ? findExercisePreset(trimmedQuery) : undefined),
    [trimmedQuery]
  )

  const buildExercise = React.useCallback(
    (name: string, preset?: ExercisePreset): Exercise => {
      const matched = preset ?? findExercisePreset(name)
      return {
        id: makeId(),
        name: name.trim(),
        imageUrls: matched?.imageUrl ? [matched.imageUrl] : undefined,
        sets: parseOptionalPositiveInt(setsInput) ?? 3,
        reps: parseOptionalPositiveInt(repsInput),
        weight: parseOptionalPositiveNumber(weightInput),
        timeSeconds,
      }
    },
    [repsInput, setsInput, timeSeconds, weightInput]
  )

  const handlePickPreset = (preset: ExercisePreset) => {
    if (mode === 'swap' || mode === 'superset') {
      onSelectReplacement?.(preset.name, preset.imageUrl)
      onClose()
      return
    }
    const ex = buildExercise(preset.name, preset)
    onAddExercise(ex, hasActiveSpotlight ? insertPosition : 'end')
    setAddedCountThisOpen((c) => c + 1)
    setRecentlyAddedName(preset.name)
  }

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!trimmedQuery) return
    if (mode === 'swap' || mode === 'superset') {
      onSelectReplacement?.(trimmedQuery, exactPresetMatch?.imageUrl)
      onClose()
      return
    }
    const ex = buildExercise(trimmedQuery, exactPresetMatch)
    onAddExercise(ex, hasActiveSpotlight ? insertPosition : 'end')
    setAddedCountThisOpen((c) => c + 1)
    setRecentlyAddedName(trimmedQuery)
    setQuery('')
    searchInputRef.current?.focus()
  }

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pressedOutsideRef.current = isPointerOutside(e)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pressedOutsideRef.current && isPointerOutside(e)) {
      onClose()
    }
    pressedOutsideRef.current = false
  }

  const dialogTitle =
    mode === 'swap'
      ? `Swap “${targetExerciseName ?? 'exercise'}”`
      : mode === 'superset'
        ? `Superset with “${targetExerciseName ?? 'exercise'}”`
        : 'Add exercise'

  const dialogSubtitle =
    mode === 'swap'
      ? 'Machine taken? Pick an alternative below — your sets, reps, and weight stay intact.'
      : mode === 'superset'
        ? 'Pair a second exercise to train back-to-back with zero rest.'
        : 'Tap any preset to add immediately, or type a custom exercise name.'

  const actionVerb = mode === 'swap' ? 'Swap' : mode === 'superset' ? 'Pair' : '+ Add'

  return (
    <dialog
      ref={dialogRef}
      className="ses-dialog ses-addDialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="ses-addDialogInner">
        <header className="ses-addDialogHeader">
          <div>
            <h1 id={titleId} className="ses-addDialogTitle">
              {dialogTitle}
            </h1>
            <p className="ses-addDialogSub">{dialogSubtitle}</p>
          </div>
          <button
            type="button"
            className="ses-dialogCloseBtn"
            onClick={onClose}
            aria-label="Close exercise picker dialog"
          >
            ✕
          </button>
        </header>

        {/* Search + Custom Exercise Entry */}
        <search className="ses-addSearchArea">
          <form className="ses-addSearchForm" onSubmit={handleCustomSubmit}>
            <label htmlFor={searchId} className="ses-srOnly">
              Search presets or enter custom exercise name
            </label>
            <div className="ses-addSearchRow">
              <span className="ses-addSearchIcon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                ref={searchInputRef}
                id={searchId}
                name="exerciseSearch"
                type="search"
                className="ses-addSearchInput"
                placeholder="Search 235+ exercises or type a custom name..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                autoFocus
              />
              {trimmedQuery ? (
                <button type="submit" className="ses-addCustomSubmitBtn">
                  {mode === 'swap' ? `Swap to “${trimmedQuery}”` : mode === 'superset' ? `Pair “${trimmedQuery}”` : `+ Add “${trimmedQuery}”`}
                </button>
              ) : null}
            </div>
          </form>

          {/* Muscle Group Filter Pills */}
          <div className="ses-addMuscleFilters" role="group" aria-label="Filter presets by muscle group">
            {MUSCLE_FILTERS.map((muscle) => (
              <button
                key={muscle}
                type="button"
                className={`ses-addMuscleChip ${muscleFilter === muscle ? 'is-active' : ''}`}
                onClick={() => setMuscleFilter(muscle)}
                aria-pressed={muscleFilter === muscle}
              >
                {muscle}
              </button>
            ))}
          </div>
        </search>

        {/* Quick Target Defaults (only in Add mode) */}
        {mode === 'add' ? (
          <div className="ses-addDefaultsBar">
            <div className="ses-addDefaultsFields">
              <div className="ses-addMiniField">
                <label htmlFor={setsId}>Sets</label>
                <input
                  id={setsId}
                  name="sets"
                  type="text"
                  inputMode="numeric"
                  className="ses-addMiniInput"
                  value={setsInput}
                  onChange={(e) => setSetsInput(e.target.value)}
                  placeholder="3"
                />
              </div>
              <div className="ses-addMiniField">
                <label htmlFor={repsId}>Reps</label>
                <input
                  id={repsId}
                  name="reps"
                  type="text"
                  inputMode="numeric"
                  className="ses-addMiniInput"
                  value={repsInput}
                  onChange={(e) => {
                    setRepsInput(e.target.value)
                    if (e.target.value.trim()) setTimeSeconds(undefined)
                  }}
                  placeholder="10"
                />
              </div>
              <div className="ses-addMiniField">
                <label htmlFor={weightId}>Lbs</label>
                <input
                  id={weightId}
                  name="weight"
                  type="text"
                  inputMode="decimal"
                  className="ses-addMiniInput"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder="Opt"
                />
              </div>

              <div className="ses-addSchemeChips" role="group" aria-label="Quick set and rep presets">
                {QUICK_SCHEMES.map((scheme) => {
                  const isActive =
                    setsInput === scheme.sets &&
                    repsInput === scheme.reps &&
                    timeSeconds === scheme.timeSeconds
                  return (
                    <button
                      key={scheme.label}
                      type="button"
                      className={`ses-addSchemeChip ${isActive ? 'is-active' : ''}`}
                      onClick={() => {
                        setSetsInput(scheme.sets)
                        setRepsInput(scheme.reps)
                        setTimeSeconds(scheme.timeSeconds)
                      }}
                    >
                      {scheme.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {hasActiveSpotlight ? (
              <div className="ses-addPositionToggle" role="group" aria-label="Insert position">
                <button
                  type="button"
                  className={`ses-addPosBtn ${insertPosition === 'next' ? 'is-active' : ''}`}
                  onClick={() => setInsertPosition('next')}
                  aria-pressed={insertPosition === 'next'}
                >
                  Up next
                </button>
                <button
                  type="button"
                  className={`ses-addPosBtn ${insertPosition === 'end' ? 'is-active' : ''}`}
                  onClick={() => setInsertPosition('end')}
                  aria-pressed={insertPosition === 'end'}
                >
                  End of list
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Preset Grid */}
        <div className="ses-addPresetList" role="region" aria-label="Exercise library">
          {trimmedQuery && !exactPresetMatch ? (
            <button
              type="button"
              className="ses-addCustomCard"
              onClick={() => {
                if (mode === 'swap' || mode === 'superset') {
                  onSelectReplacement?.(trimmedQuery, undefined)
                  onClose()
                  return
                }
                const ex = buildExercise(trimmedQuery)
                onAddExercise(ex, hasActiveSpotlight ? insertPosition : 'end')
                setAddedCountThisOpen((c) => c + 1)
                setRecentlyAddedName(trimmedQuery)
                setQuery('')
                searchInputRef.current?.focus()
              }}
            >
              <span className="ses-addCustomCardIcon" aria-hidden="true">+</span>
              <span className="ses-addCustomCardText">
                <strong>
                  {mode === 'swap'
                    ? `Swap to custom “${trimmedQuery}”`
                    : mode === 'superset'
                      ? `Pair custom “${trimmedQuery}”`
                      : `Create custom exercise “${trimmedQuery}”`}
                </strong>
                {mode === 'add' ? (
                  <small>
                    {parseOptionalPositiveInt(setsInput) ?? 3} sets
                    {parseOptionalPositiveInt(repsInput) ? ` × ${parseOptionalPositiveInt(repsInput)} reps` : ''}
                    {parseOptionalPositiveNumber(weightInput) ? ` @ ${parseOptionalPositiveNumber(weightInput)} lbs` : ''}
                    {timeSeconds ? ` · ${timeSeconds}s hold` : ''}
                  </small>
                ) : (
                  <small>Use your custom exercise name immediately</small>
                )}
              </span>
              <span className="ses-addCardAction">{mode === 'swap' ? 'Swap' : mode === 'superset' ? 'Pair' : 'Add'}</span>
            </button>
          ) : null}

          {filteredPresets.length > 0 ? (
            <div className="ses-addPresetGrid">
              {filteredPresets.map((preset) => {
                const el = getPeriodicElement(preset.name)
                const alreadyInRoutine = existingSet.has(preset.name.trim().toLowerCase())
                const justAdded = recentlyAddedName === preset.name
                return (
                  <button
                    key={preset.name}
                    type="button"
                    className={`ses-addPresetCard ${alreadyInRoutine ? 'is-in-session' : ''} ${justAdded ? 'is-just-added' : ''}`}
                    style={{ '--element-color': el.color } as React.CSSProperties}
                    onClick={() => handlePickPreset(preset)}
                    aria-label={
                      mode === 'swap'
                        ? `Swap to ${preset.name}`
                        : mode === 'superset'
                          ? `Pair superset ${preset.name}`
                          : `Add ${preset.name} to session`
                    }
                  >
                    <div className="ses-addPresetMedia" aria-hidden="true">
                      {preset.imageUrl ? (
                        <img src={resolveImageUrl(preset.imageUrl)} alt="" loading="lazy" />
                      ) : (
                        <span className="ses-addPresetSym">{el.symbol}</span>
                      )}
                    </div>
                    <div className="ses-addPresetInfo">
                      <span className="ses-addPresetName">{preset.name}</span>
                      <span className="ses-addPresetMeta">
                        {preset.muscles?.slice(0, 2).join(' · ') ?? 'General'}
                        {alreadyInRoutine && mode === 'add' ? ' · In session' : ''}
                      </span>
                    </div>
                    <span className="ses-addPresetBtn" aria-hidden="true">
                      {justAdded ? '✓ Added' : actionVerb}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="ses-addEmpty">
              No matching presets. Press <strong>Enter</strong> or tap above to use “{trimmedQuery}”.
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="ses-addDialogFooter">
          <span className="ses-addDialogStatus" role="status" aria-live="polite">
            {recentlyAddedName
              ? `Added "${recentlyAddedName}" to your session`
              : addedCountThisOpen > 0
                ? `${addedCountThisOpen} ${addedCountThisOpen === 1 ? 'exercise' : 'exercises'} added`
                : `${filteredPresets.length} exercises available`}
          </span>
          <button type="button" className="ses-addDoneBtn" onClick={onClose}>
            {mode === 'add'
              ? addedCountThisOpen > 0
                ? `Done (${addedCountThisOpen} added)`
                : 'Done'
              : 'Cancel'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
