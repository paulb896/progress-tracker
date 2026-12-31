import React from 'react'
import './App.css'
import { ThreeDemo } from './ThreeDemo'
import { usePathRoute } from './app/usePathRoute'
import { HomeView } from './screens/HomeView'
import { HowToView } from './screens/HowToView'
import { StatsView } from './screens/StatsView'
import { CreateRoutineView } from './screens/CreateRoutineView'
import { RunRoutineView } from './screens/RunRoutineView'
import { CompletionDetailView } from './screens/CompletionDetailView'
import { GameView } from './screens/GameView'
import { BeatGameView } from './screens/BeatGameView'
import { BreakoutGameView } from './screens/BreakoutGameView'
import { useRoutines } from './routines/useRoutines'
import { useCompletions } from './completions/useCompletions'
import { makeId } from './routines/id'
import { ScenarioGifCursor } from './components/ScenarioGifCursor'
import { useCurrentWorkout } from './workout/useCurrentWorkout'
import { getPeriodicElement } from './app/periodicTable'
import { instantiateTemplateRoutine } from './routines/templates'

const ThemeToggle = ({ theme, onToggle }: { theme: 'light' | 'dark'; onToggle: () => void }) => {
  return (
    <button
      type="button"
      className="themeToggleBtn"
      onClick={onToggle}
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
    >
      {theme === 'light' ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
        </svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4"/>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
        </svg>
      )}
    </button>
  )
}

function App() {
  const { route, navigate } = usePathRoute()
  const { routines, upsertRoutine, deleteRoutine } = useRoutines()
  const { completions, addCompletion, removeCompletion, updateCompletion } = useCompletions()
  const { currentWorkout, startWorkout, updateWorkoutProgress, clearCurrentWorkout } = useCurrentWorkout()

  const [theme, setTheme] = React.useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme')
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  })
  const [showBubbleCancelConfirm, setShowBubbleCancelConfirm] = React.useState(false)

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('theme', theme)

    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver
    if (isAutomated) {
      document.documentElement.classList.add('is-automated')
    }
  }, [theme])

  const toggleTheme = React.useCallback(() => {
    const nextTheme = theme === 'light' ? 'dark' : 'light'
    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver
    if (!isAutomated && 'startViewTransition' in document) {
      ;(document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(() => {
        setTheme(nextTheme)
      })
    } else {
      setTheme(nextTheme)
    }
  }, [theme])

  const routineForRun = route.name === 'run' ? routines.find((r) => r.id === route.routineId) ?? null : null
  const routineForEdit = route.name === 'edit' ? routines.find((r) => r.id === route.routineId) ?? null : null
  const activeWorkoutRoutine = currentWorkout ? routines.find((r) => r.id === currentWorkout.routineId) ?? null : null
  const completionHistoryForEdit = routineForEdit ? completions.filter((c) => c.routineId === routineForEdit.id) : []
  const completionForView =
    route.name === 'completed' ? completions.find((c) => c.id === route.completionId) ?? null : null

  const isWide =
    route.name === 'run' ||
    route.name === 'stats' ||
    route.name === 'beat' ||
    route.name === 'game' ||
    route.name === 'breakout'
  const activeWorkoutDoneCount = activeWorkoutRoutine
    ? activeWorkoutRoutine.exercises.reduce((acc, ex) => acc + (currentWorkout?.doneByExerciseId[ex.id] ? 1 : 0), 0)
    : 0
  const activeWorkoutTotalCount = activeWorkoutRoutine?.exercises.length ?? 0
  const showActiveWorkoutBubble =
    route.name !== 'run' &&
    route.name !== 'edit' &&
    route.name !== 'create' &&
    !!activeWorkoutRoutine

  const isEndingWorkoutRef = React.useRef(false)

  const cancelCurrentWorkout = React.useCallback(() => {
    isEndingWorkoutRef.current = true
    clearCurrentWorkout()
    navigate({ name: 'home' })
  }, [clearCurrentWorkout, navigate])

  const routineForRunId = routineForRun?.id

  const handleDoneByExerciseIdChange = React.useCallback(
    (doneByExerciseId: Record<string, boolean>) => {
      if (isEndingWorkoutRef.current || !routineForRunId) return
      updateWorkoutProgress(routineForRunId, doneByExerciseId)
    },
    [routineForRunId, updateWorkoutProgress]
  )

  React.useEffect(() => {
    if (route.name !== 'run') {
      isEndingWorkoutRef.current = false
      return
    }

    if (isEndingWorkoutRef.current) return

    if (routineForRunId) {
      startWorkout(routineForRunId)
      return
    }

    if (currentWorkout?.routineId === route.routineId) {
      clearCurrentWorkout()
    }
  }, [clearCurrentWorkout, currentWorkout?.routineId, route, routineForRunId, startWorkout])

  React.useEffect(() => {
    if (currentWorkout && !activeWorkoutRoutine) {
      clearCurrentWorkout()
    }
  }, [activeWorkoutRoutine, clearCurrentWorkout, currentWorkout])

  return (
    <div className={`app ${isWide ? 'app--wide' : ''}`}>
      <ThemeToggle theme={theme} onToggle={toggleTheme} />
      <ScenarioGifCursor />
      {route.name === 'home' ? (
        <HomeView
          routines={routines}
          completions={completions}
          onCreate={() => navigate({ name: 'create' })}
          onHowTo={() => navigate({ name: 'howto' })}
          onStats={() => navigate({ name: 'stats' })}
          onPlayGame={() => navigate({ name: 'game' })}
          onPlayBeatGame={() => navigate({ name: 'beat' })}
          onPlayBreakoutGame={() => navigate({ name: 'breakout' })}
          onEdit={(routineId) => navigate({ name: 'edit', routineId })}
          onRun={(routineId) => {
            isEndingWorkoutRef.current = false
            startWorkout(routineId)
            navigate({ name: 'run', routineId })
          }}
          onStartTemplate={(template) => {
            const routine = instantiateTemplateRoutine(template)
            upsertRoutine(routine)
            isEndingWorkoutRef.current = false
            startWorkout(routine.id)
            navigate({ name: 'run', routineId: routine.id })
          }}
          onViewCompletion={(completionId) => navigate({ name: 'completed', completionId })}
          onDelete={(routineId) => {
            deleteRoutine(routineId)
            if (currentWorkout?.routineId === routineId) {
              clearCurrentWorkout()
            }
            navigate({ name: 'home' })
          }}
          headerRight={
            <div className="headerCube" aria-label="3D barbell reactor mini game">
              <ThreeDemo theme={theme} onOpenBeatGame={() => navigate({ name: 'beat' })} />
            </div>
          }
        />
      ) : null}

      {route.name === 'howto' ? (
        <main className="content">
          <HowToView onBack={() => navigate({ name: 'home' })} />
        </main>
      ) : null}

      {route.name === 'stats' ? (
        <main className="content">
          <StatsView
            completions={completions}
            onBack={() => navigate({ name: 'home' })}
            onViewCompletion={(completionId) => navigate({ name: 'completed', completionId })}
          />
        </main>
      ) : null}

      {route.name === 'create' ? (
        <main className="content">
          <CreateRoutineView
            onCancel={() => navigate({ name: 'home' })}
            onSave={(routine) => {
              upsertRoutine(routine)
              isEndingWorkoutRef.current = false
              startWorkout(routine.id)
              navigate({ name: 'run', routineId: routine.id })
            }}
          />
        </main>
      ) : null}

      {route.name === 'edit' ? (
        <main className="content">
          {routineForEdit ? (
            <CreateRoutineView
              initialRoutine={routineForEdit}
              completionHistory={completionHistoryForEdit}
              onCancel={() => navigate({ name: 'home' })}
              onSave={(routine) => {
                upsertRoutine(routine)
                isEndingWorkoutRef.current = false
                startWorkout(routine.id)
                navigate({ name: 'run', routineId: routine.id })
              }}
            />
          ) : (
            <div className="panel">
              <div className="panelTitleRow">
                <div className="panelTitle">Routine not found</div>
                <button type="button" className="button secondary" onClick={() => navigate({ name: 'home' })}>
                  Back
                </button>
              </div>
              <div className="panelBody">
                <div className="empty">That routine may have been deleted.</div>
              </div>
            </div>
          )}
        </main>
      ) : null}

      {route.name === 'run' ? (
        <main className="content">
          {routineForRun ? (
            <RunRoutineView
              routine={routineForRun}
              completions={completions}
              onBack={() => navigate({ name: 'home' })}
              onCancelWorkout={cancelCurrentWorkout}
              onComplete={() => {
                const startMs =
                  currentWorkout?.routineId === routineForRun.id
                    ? Date.parse(currentWorkout.startedAt)
                    : NaN
                const durationSeconds = Number.isFinite(startMs)
                  ? Math.max(1, Math.round((Date.now() - startMs) / 1000))
                  : undefined
                addCompletion({
                  id: makeId(),
                  routineId: routineForRun.id,
                  routineName: routineForRun.name,
                  exerciseCount: routineForRun.exercises.length,
                  exercises: routineForRun.exercises,
                  completedAt: new Date().toISOString(),
                  durationSeconds,
                })
                cancelCurrentWorkout()
              }}
              onUpdateRoutine={(nextRoutine) => upsertRoutine(nextRoutine)}
              initialDoneByExerciseId={
                currentWorkout?.routineId === routineForRun.id ? currentWorkout.doneByExerciseId : undefined
              }
              onDoneByExerciseIdChange={handleDoneByExerciseIdChange}
              startedAt={currentWorkout?.routineId === routineForRun.id ? currentWorkout.startedAt : undefined}
            />
          ) : (
            <div className="panel">
              <div className="panelTitleRow">
                <div className="panelTitle">Routine not found</div>
                <button type="button" className="button secondary" onClick={() => navigate({ name: 'home' })}>
                  Back
                </button>
              </div>
              <div className="panelBody">
                <div className="empty">That routine may have been deleted.</div>
              </div>
            </div>
          )}
        </main>
      ) : null}

      {route.name === 'completed' ? (
        <main className="content">
          {completionForView ? (
            <CompletionDetailView
              completion={completionForView}
              onBack={() => navigate({ name: 'home' })}
              onDelete={(completionId) => {
                removeCompletion(completionId)
                navigate({ name: 'home' })
              }}
              onUpdate={(updated) => {
                updateCompletion(updated)
              }}
            />
          ) : (
            <div className="panel">
              <div className="panelTitleRow">
                <div className="panelTitle">Completion not found</div>
                <button type="button" className="button secondary" onClick={() => navigate({ name: 'home' })}>
                  Back
                </button>
              </div>
              <div className="panelBody">
                <div className="empty">That completion may have been cleared from local history.</div>
              </div>
            </div>
          )}
        </main>
      ) : null}

      {route.name === 'game' ? (
        <main className="content">
          <GameView onBack={() => navigate({ name: 'home' })} />
        </main>
      ) : null}

      {route.name === 'beat' ? (
        <main className="content">
          <BeatGameView onBack={() => navigate({ name: 'home' })} />
        </main>
      ) : null}

      {route.name === 'breakout' ? (
        <main className="content">
          <BreakoutGameView onBack={() => navigate({ name: 'home' })} />
        </main>
      ) : null}

      {showActiveWorkoutBubble && activeWorkoutRoutine ? (
        (() => {
          const bubbleEl = getPeriodicElement(activeWorkoutRoutine.name)
          const bubblePct =
            activeWorkoutTotalCount > 0
              ? Math.round((activeWorkoutDoneCount / activeWorkoutTotalCount) * 100)
              : 0
          return (
            <div
              className="currentWorkoutBubble"
              role="group"
              aria-label="Active workout actions"
              style={{ '--element-color': bubbleEl.color } as React.CSSProperties}
            >
              <button
                type="button"
                className="currentWorkoutBubbleResume"
                aria-label={`Resume active workout: ${activeWorkoutRoutine.name}`}
                onClick={() => navigate({ name: 'run', routineId: activeWorkoutRoutine.id })}
              >
                <div className="currentWorkoutBubbleTop">
                  <div className="currentWorkoutBubbleTile" aria-hidden="true">
                    <span className="currentWorkoutBubbleTileNum">#{bubbleEl.atomicNumber}</span>
                    <span className="currentWorkoutBubbleTileSym">{bubbleEl.symbol}</span>
                  </div>
                  <div className="currentWorkoutBubbleInfo">
                    <span className="currentWorkoutBubbleLabel">
                      <span className="currentWorkoutBubbleDot" aria-hidden="true" />
                      Resume workout
                    </span>
                    <span className="currentWorkoutBubbleName">{activeWorkoutRoutine.name}</span>
                    <span className="currentWorkoutBubbleMeta">
                      {activeWorkoutDoneCount}/{activeWorkoutTotalCount} complete ({bubblePct}%)
                    </span>
                  </div>
                </div>
                <div className="currentWorkoutBubbleProgress" aria-hidden="true">
                  <div
                    className="currentWorkoutBubbleProgressFill"
                    style={{ width: `${bubblePct}%` }}
                  />
                </div>
              </button>
              <button
                type="button"
                className="currentWorkoutBubbleCancel"
                onClick={() => {
                  const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver
                  if (isAutomated) {
                    cancelCurrentWorkout()
                  } else {
                    setShowBubbleCancelConfirm(true)
                  }
                }}
                aria-label={`Cancel active workout: ${activeWorkoutRoutine.name}`}
              >
                Cancel workout
              </button>
            </div>
          )
        })()
      ) : null}

      {showBubbleCancelConfirm && activeWorkoutRoutine ? (
        <div className="modalOverlay" onClick={() => setShowBubbleCancelConfirm(false)}>
          <div 
            className="modalContent pt-cell" 
            onClick={(e) => e.stopPropagation()} 
            style={{ 
              width: '90%', 
              maxWidth: 400, 
              padding: 24, 
              display: 'flex', 
              flexDirection: 'column', 
              alignItems: 'center', 
              '--element-color': '#ff4757',
              justifyContent: 'space-between',
              minHeight: 280
            } as React.CSSProperties}
          >
            <div className="pt-header" style={{ marginBottom: 12 }}>
              <span className="pt-number">99</span>
              <span className="pt-group" style={{ color: '#ff4757', fontWeight: 800 }}>ALKALI METAL • WARNING</span>
            </div>
            
            <div className="pt-symbol" style={{ fontSize: 48, margin: '8px 0', textShadow: '0 0 16px rgba(255, 71, 87, 0.4)' }}>Cn</div>
            
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, marginBottom: 8, fontFamily: "'Share Tech Mono', monospace" }}>ABORT SESSION?</h2>
              <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.4, margin: 0 }}>
                Cancel active session "{activeWorkoutRoutine.name}"? All current exercise checks and progress will be permanently lost.
              </p>
            </div>

            <div style={{ display: 'flex', gap: 12, width: '100%' }}>
              <button 
                type="button" 
                className="button danger" 
                style={{ flex: 1 }} 
                onClick={() => {
                  setShowBubbleCancelConfirm(false)
                  cancelCurrentWorkout()
                }}
              >
                Yes, Abort (Cn)
              </button>
              <button 
                type="button" 
                className="button secondary" 
                style={{ flex: 1 }} 
                onClick={() => setShowBubbleCancelConfirm(false)}
              >
                No, Resume
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default App
