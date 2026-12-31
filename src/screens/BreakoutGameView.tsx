import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import './BreakoutGameView.css'
import { ARENA_CONSTANTS, STAGE_NAMES } from './breakout/breakoutEngine'
import {
  BreakoutScene,
  type BreakoutControlsRef,
  type BreakoutHudSnapshot,
  type BreakoutRunSummary,
} from './breakout/BreakoutScene'
import {
  BALL_FINISHES,
  BREAKOUT_DIFFICULTIES,
  BREAKOUT_POWERUPS,
  BREAKOUT_UPGRADES,
  SPORT_THEMES,
  TOTAL_HANDCRAFTED_STAGES,
  buildBreakoutLoadout,
  getBreakoutDifficulty,
  getSportTheme,
  loadBreakoutStore,
  saveBreakoutStore,
  type BallFinishId,
  type BreakoutDifficultyId,
  type BreakoutPowerupKind,
  type BreakoutRunLoadout,
  type BreakoutStoreState,
  type BreakoutUpgradeId,
  type SportThemeId,
} from './breakout/breakoutStore'
import { stadiumAudio } from './breakout/breakoutAudio'

const POWERUP_KEYS: BreakoutPowerupKind[] = [
  'multiball',
  'fireball',
  'wide',
  'catch',
  'laser',
  'shield',
]

function makeInitialHud(loadout: BreakoutRunLoadout, stageNum = 1): BreakoutHudSnapshot {
  const lives = loadout.difficulty.startLives + loadout.upgrades.rosterLives
  return {
    score: 0,
    stage: stageNum,
    stageName: STAGE_NAMES[(stageNum - 1) % STAGE_NAMES.length] ?? 'Kickoff Banner',
    combo: 0,
    lives,
    maxLives: lives,
    bricksRemaining: 43,
    activeBalls: 1,
    feverCharge: 0,
    feverTimer: 0,
    fireballTimer: 0,
    wideTimer: 0,
    catchTimer: 0,
    laserTimer: 0,
    shieldActive: false,
    smashReady: true,
    dashReady: true,
    hasStuckBall: true,
    bonusRingActive: false,
    damageFlash: false,
  }
}

const BreakoutCanvas = React.memo(
  ({
    isPlaying,
    isPaused,
    isGameOver,
    runId,
    startStage,
    loadout,
    controlsRef,
    reducedMotion,
    onHudUpdate,
    onFeedback,
    onGameOver,
  }: {
    isPlaying: boolean
    isPaused: boolean
    isGameOver: boolean
    runId: number
    startStage: number
    loadout: BreakoutRunLoadout
    controlsRef: React.MutableRefObject<BreakoutControlsRef>
    reducedMotion: boolean
    onHudUpdate: (hud: BreakoutHudSnapshot) => void
    onFeedback: (text: string, color: string) => void
    onGameOver: (summary: BreakoutRunSummary) => void
  }) => {
    return (
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 13.6, 11.4], fov: 44, near: 0.1, far: 95 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <BreakoutScene
          isPlaying={isPlaying}
          isPaused={isPaused}
          isGameOver={isGameOver}
          runId={runId}
          startStage={startStage}
          loadout={loadout}
          controlsRef={controlsRef}
          reducedMotion={reducedMotion}
          onHudUpdate={onHudUpdate}
          onFeedback={onFeedback}
          onGameOver={onGameOver}
        />
      </Canvas>
    )
  }
)

export const BreakoutGameView = ({ onBack }: { onBack: () => void }) => {
  const [store, setStore] = useState<BreakoutStoreState>(() => loadBreakoutStore())
  const [isShopOpen, setIsShopOpen] = useState(false)
  const [shopTab, setShopTab] = useState<'upgrades' | 'finishes'>('upgrades')

  const [isPlaying, setIsPlaying] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [isGameOver, setIsGameOver] = useState(false)
  const [runId, setRunId] = useState(0)
  const [isMuted, setIsMuted] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)

  const previewLoadout = useMemo(() => buildBreakoutLoadout(store), [store])
  const [activeLoadout, setActiveLoadout] = useState<BreakoutRunLoadout>(() => previewLoadout)
  const effectiveLoadout = isPlaying ? activeLoadout : previewLoadout

  const [hud, setHud] = useState<BreakoutHudSnapshot>(() =>
    makeInitialHud(previewLoadout, store.selectedStartStage)
  )
  const [feedback, setFeedback] = useState<{ id: number; text: string; color: string } | null>(null)
  const [lastSummary, setLastSummary] = useState<
    (BreakoutRunSummary & { pointsEarned: number; isNewRecord: boolean; diffLabel: string }) | null
  >(null)

  const stageRef = useRef<HTMLElement | null>(null)
  const shopDialogRef = useRef<HTMLDialogElement | null>(null)
  const isNativeFsRef = useRef(false)
  const controlsRef = useRef<BreakoutControlsRef>({
    pointerX: null,
    moveDir: 0,
    smashQueued: false,
    feverQueued: false,
    dashQueued: false,
  })
  const keysDownRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false })
  const feedbackTimerRef = useRef<number | null>(null)
  const feedbackSeqRef = useRef(0)

  const activeLoadoutRef = useRef(activeLoadout)
  const highScoreRef = useRef(store.highScoresByDifficulty[store.selectedDifficulty] ?? 0)
  const isPlayingRef = useRef(isPlaying)
  const isPausedRef = useRef(isPaused)
  const isGameOverRef = useRef(isGameOver)
  const isShopOpenRef = useRef(isShopOpen)

  useEffect(() => {
    isPausedRef.current = isPaused
  }, [isPaused])

  useEffect(() => {
    activeLoadoutRef.current = activeLoadout
  }, [activeLoadout])

  useEffect(() => {
    highScoreRef.current = store.highScoresByDifficulty[store.selectedDifficulty] ?? 0
  }, [store.highScoresByDifficulty, store.selectedDifficulty])

  useEffect(() => {
    isPlayingRef.current = isPlaying
  }, [isPlaying])

  useEffect(() => {
    isGameOverRef.current = isGameOver
  }, [isGameOver])

  useEffect(() => {
    isShopOpenRef.current = isShopOpen
  }, [isShopOpen])

  useEffect(() => {
    saveBreakoutStore(store)
  }, [store])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  // Native <dialog> open/close sync + Safari light-dismiss fallback when closedby is absent
  useEffect(() => {
    const dialog = shopDialogRef.current
    if (!dialog) return
    if (isShopOpen) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [isShopOpen])

  useEffect(() => {
    const dialog = shopDialogRef.current
    if (!dialog) return
    const onClose = () => {
      dialog.returnValue = ''
      setIsShopOpen(false)
    }
    dialog.addEventListener('close', onClose)

    // Fallback for browsers without <dialog closedby="any"> support (e.g., Safari)
    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const onPointerDown = (e: PointerEvent) => {
      if ('closedBy' in HTMLDialogElement.prototype) return
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if ('closedBy' in HTMLDialogElement.prototype) return
      if (pressedOutside && isOutside(e)) dialog.close()
      pressedOutside = false
    }
    dialog.addEventListener('pointerdown', onPointerDown)
    dialog.addEventListener('pointerup', onPointerUp)

    return () => {
      dialog.removeEventListener('close', onClose)
      dialog.removeEventListener('pointerdown', onPointerDown)
      dialog.removeEventListener('pointerup', onPointerUp)
    }
  }, [])

  const canAffordShop = useMemo(() => {
    const upg = BREAKOUT_UPGRADES.some((u) => {
      const lv = store.upgrades[u.id]
      return lv < u.maxLevel && store.points >= u.costs[lv]
    })
    const fin = BALL_FINISHES.some(
      (f) => !store.unlockedFinishes.includes(f.id) && store.points >= f.cost
    )
    return upg || fin
  }, [store.points, store.unlockedFinishes, store.upgrades])

  // Keyboard controls (A/D, ArrowLeft/ArrowRight, Space for Serve & Power Smash)
  useEffect(() => {
    const syncDir = () => {
      controlsRef.current.moveDir =
        (keysDownRef.current.right ? 1 : 0) - (keysDownRef.current.left ? 1 : 0)
      if (controlsRef.current.moveDir !== 0) {
        controlsRef.current.pointerX = null
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPlayingRef.current || isGameOverRef.current || isShopOpenRef.current) return
      if (e.code === 'KeyP' && !e.repeat) {
        setIsPaused((p) => !p)
        return
      }
      if (isPausedRef.current) return
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault()
        keysDownRef.current.left = true
        syncDir()
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault()
        keysDownRef.current.right = true
        syncDir()
      } else if ((e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') && !e.repeat) {
        e.preventDefault()
        controlsRef.current.smashQueued = true
      } else if (e.code === 'KeyF' && !e.repeat) {
        e.preventDefault()
        controlsRef.current.feverQueued = true
      } else if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        e.preventDefault()
        controlsRef.current.dashQueued = true
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        keysDownRef.current.left = false
        syncDir()
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keysDownRef.current.right = false
        syncDir()
      }
    }
    const release = () => {
      keysDownRef.current.left = false
      keysDownRef.current.right = false
      controlsRef.current.moveDir = 0
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
    }
  }, [])

  // Fullscreen management (Native API + CSS 100dvh fallback)
  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false)
    isNativeFsRef.current = false
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null
      webkitExitFullscreen?: () => Promise<void> | void
    }
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      try {
        const res = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.()
        if (res && typeof (res as Promise<void>).catch === 'function') {
          ;(res as Promise<void>).catch(() => {})
        }
      } catch {
        // Ignore native exit errors
      }
    }
  }, [])

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true)
    const el = stageRef.current as (HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void
    }) | null
    if (!el) return
    try {
      const req = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()
      if (req && typeof (req as Promise<void>).then === 'function') {
        ;(req as Promise<void>)
          .then(() => {
            isNativeFsRef.current = true
          })
          .catch(() => {
            isNativeFsRef.current = false
          })
      }
    } catch {
      isNativeFsRef.current = false
    }
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) exitFullscreen()
    else enterFullscreen()
  }, [enterFullscreen, exitFullscreen, isFullscreen])

  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null }
    const onFsChange = () => {
      const native = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
      if (native) {
        isNativeFsRef.current = true
        setIsFullscreen(true)
      } else if (isNativeFsRef.current) {
        isNativeFsRef.current = false
        setIsFullscreen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !isShopOpenRef.current) {
        exitFullscreen()
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    document.addEventListener('webkitfullscreenchange', onFsChange)
    window.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      document.removeEventListener('webkitfullscreenchange', onFsChange)
      window.removeEventListener('keydown', onEsc)
    }
  }, [exitFullscreen, isFullscreen])

  useEffect(() => {
    if (!isFullscreen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const raf = window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')))
    return () => {
      window.cancelAnimationFrame(raf)
      document.body.style.overflow = prevOverflow
      window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')))
    }
  }, [isFullscreen])

  const handleFeedback = useCallback((text: string, color: string) => {
    feedbackSeqRef.current += 1
    setFeedback({ id: feedbackSeqRef.current, text, color })
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null)
      feedbackTimerRef.current = null
    }, 950)
  }, [])

  const handleGameOver = useCallback((summary: BreakoutRunSummary) => {
    const runDiff = activeLoadoutRef.current.difficulty
    const basePts = Math.max(
      25,
      Math.round((summary.finalScore / 22 + summary.bricksBroken * 2 + summary.powerSmashes * 12) * runDiff.pointsMult)
    )
    const isNewRecord = summary.finalScore > highScoreRef.current

    setStore((prev) => ({
      ...prev,
      points: prev.points + basePts,
      totalPointsEarned: prev.totalPointsEarned + basePts,
      highestStageReached: Math.max(prev.highestStageReached, summary.stageReached),
      highScoresByDifficulty: {
        ...prev.highScoresByDifficulty,
        [runDiff.id]: Math.max(prev.highScoresByDifficulty[runDiff.id] ?? 0, summary.finalScore),
      },
    }))

    setLastSummary({
      ...summary,
      pointsEarned: basePts,
      isNewRecord,
      diffLabel: runDiff.label,
    })
    setIsPlaying(false)
    setIsGameOver(true)
  }, [])

  const startMatch = useCallback(() => {
    stadiumAudio.init()
    setIsShopOpen(false)
    setIsPaused(false)
    const nextLoadout = buildBreakoutLoadout(store)
    controlsRef.current.pointerX = 0
    controlsRef.current.moveDir = 0
    controlsRef.current.smashQueued = false
    controlsRef.current.feverQueued = false
    controlsRef.current.dashQueued = false
    setActiveLoadout(nextLoadout)
    activeLoadoutRef.current = nextLoadout
    setLastSummary(null)
    setFeedback(null)
    setIsGameOver(false)
    setHud(makeInitialHud(nextLoadout, store.selectedStartStage))
    setRunId((n) => n + 1)
    setIsPlaying(true)
  }, [store])

  const triggerSmashOrServe = useCallback(() => {
    stadiumAudio.init()
    if (!isPlayingRef.current || isPausedRef.current || isGameOverRef.current || isShopOpenRef.current) return
    controlsRef.current.smashQueued = true
  }, [])

  const triggerFever = useCallback(() => {
    stadiumAudio.init()
    if (!isPlayingRef.current || isPausedRef.current || isGameOverRef.current || isShopOpenRef.current) return
    controlsRef.current.feverQueued = true
  }, [])

  const stepStartStage = useCallback((delta: number) => {
    setStore((prev) => {
      const next = ((prev.selectedStartStage - 1 + delta + TOTAL_HANDCRAFTED_STAGES) % TOTAL_HANDCRAFTED_STAGES) + 1
      return { ...prev, selectedStartStage: next }
    })
  }, [])

  // Thumb slider trackpad pointer mapping (zero finger occlusion on phones!)
  const updateFromTrackpad = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPlayingRef.current || isGameOverRef.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
    controlsRef.current.pointerX = (frac * 2 - 1) * (ARENA_CONSTANTS.HALF_W - 0.5)
  }, [])

  const handleSelectSport = useCallback((sportId: SportThemeId) => {
    stadiumAudio.init()
    stadiumAudio.playPaddleHit(sportId, false)
    const nextSport = getSportTheme(sportId)
    setStore((prev) => ({ ...prev, selectedSport: sportId }))
    setActiveLoadout((prev) => ({ ...prev, sport: nextSport }))
  }, [])

  const handleSelectDifficulty = useCallback((diffId: BreakoutDifficultyId) => {
    setStore((prev) => ({ ...prev, selectedDifficulty: diffId }))
  }, [])

  const handleBuyUpgrade = useCallback((id: BreakoutUpgradeId) => {
    stadiumAudio.init()
    const def = BREAKOUT_UPGRADES.find((u) => u.id === id)
    if (!def) return
    setStore((prev) => {
      const lv = prev.upgrades[id]
      if (lv >= def.maxLevel) return prev
      const cost = def.costs[lv]
      if (prev.points < cost) return prev
      stadiumAudio.playPurchase()
      return {
        ...prev,
        points: prev.points - cost,
        upgrades: { ...prev.upgrades, [id]: lv + 1 },
      }
    })
  }, [])

  const handleBuyOrEquipFinish = useCallback((id: BallFinishId) => {
    stadiumAudio.init()
    const def = BALL_FINISHES.find((f) => f.id === id)
    if (!def) return
    setStore((prev) => {
      if (prev.unlockedFinishes.includes(id)) {
        return { ...prev, equippedFinish: id }
      }
      if (prev.points < def.cost) return prev
      stadiumAudio.playPurchase()
      return {
        ...prev,
        points: prev.points - def.cost,
        unlockedFinishes: [...prev.unlockedFinishes, id],
        equippedFinish: id,
      }
    })
  }, [])

  const toggleMute = useCallback(() => {
    const next = !stadiumAudio.isMuted()
    stadiumAudio.setMuted(next)
    setIsMuted(next)
  }, [])

  const selectedSport = getSportTheme(store.selectedSport)
  const selectedDiff = getBreakoutDifficulty(store.selectedDifficulty)
  const diffBest = store.highScoresByDifficulty[store.selectedDifficulty] ?? 0
  const startVerb =
    selectedSport.id === 'basketball'
      ? 'TIP-OFF'
      : selectedSport.id === 'tennis'
        ? 'FIRST SERVE'
        : selectedSport.id === 'hockey'
          ? 'FACEOFF'
          : 'KICKOFF'

  return (
    <div className="breakoutPage">
      {/* Compact Header */}
      <header className="breakoutHeader">
        <div className="breakoutHeaderLeft">
          <button type="button" className="iconButton" onClick={onBack} aria-label="Go back">
            ←
          </button>
          <div className="runHeaderContent">
            <div className="heroBadge">3D Sports Breakout Lab</div>
            <h1 className="runPageTitle textGradient">Stadium Breaker Pro</h1>
          </div>
        </div>

        <div className="breakoutHeaderActions">
          <button
            type="button"
            className={`breakoutShopBtn${canAffordShop ? ' has-upgrade' : ''}`}
            onClick={() => {
              stadiumAudio.init()
              if (isFullscreen) exitFullscreen()
              setIsShopOpen(true)
            }}
            title="Open Pro Shop (Upgrades & 3D Ball Finishes)"
          >
            <span aria-hidden="true">🛒</span>
            <span>{store.points.toLocaleString()} PTS</span>
            {canAffordShop && <span className="breakoutDot" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="breakoutSoundBtn"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute stadium audio' : 'Mute stadium audio'}
          >
            <span aria-hidden="true">{isMuted ? '🔇' : '🔊'}</span>
            <span>{isMuted ? 'MUTED' : 'SFX'}</span>
          </button>
          <button
            type="button"
            className={`breakoutFullscreenBtn${isFullscreen ? ' is-active' : ''}`}
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen mode' : 'Enter fullscreen mode'}
            title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Play in fullscreen'}
          >
            <span aria-hidden="true">{isFullscreen ? '✕' : '⛶'}</span>
            <span>{isFullscreen ? 'EXIT' : 'FULL'}</span>
          </button>
        </div>
      </header>

      <div className="breakoutLayout">
        {/* Left/Top: 3D Championship Arena + Docked Ergonomic Controls */}
        <section
          ref={stageRef}
          className={`breakoutStageColumn${isFullscreen ? ' is-fullscreen' : ''}${
            hud.damageFlash
              ? ' is-damaged'
              : hud.feverTimer > 0
                ? ' is-fever'
                : hud.fireballTimer > 0
                  ? ' is-blaze'
                  : ''
          }`}
          style={
            {
              '--sport-sky': effectiveLoadout.sport.skyTopColor,
              '--sport-horizon': effectiveLoadout.sport.skyHorizonColor,
              '--sport-primary': effectiveLoadout.sport.primaryColor,
            } as React.CSSProperties
          }
          aria-label="Stadium Breaker Pro 3D arena and controls"
        >
          <div className="breakoutCanvasFrame">
            <BreakoutCanvas
              isPlaying={isPlaying}
              isPaused={isShopOpen || isPaused}
              isGameOver={isGameOver}
              runId={runId}
              startStage={store.selectedStartStage}
              loadout={effectiveLoadout}
              controlsRef={controlsRef}
              reducedMotion={reducedMotion}
              onHudUpdate={setHud}
              onFeedback={handleFeedback}
              onGameOver={handleGameOver}
            />

            {/* Top-Left Score, Stage & Combo HUD */}
            {isPlaying && (
              <div className="breakoutHudLeft">
                <div className="breakoutHudBadgeRow">
                  <span
                    className="breakoutStagePill"
                    style={{ '--sport-color': effectiveLoadout.sport.primaryColor } as React.CSSProperties}
                  >
                    {effectiveLoadout.sport.icon} STG {hud.stage} · {effectiveLoadout.difficulty.label.toUpperCase()}
                  </span>
                  {hud.combo >= 2 && <span className="breakoutComboPill">🔥 ×{hud.combo}</span>}
                </div>
                <div className="breakoutScoreNum">{hud.score.toLocaleString()}</div>
                <div className="breakoutStageSub">{hud.stageName}</div>
              </div>
            )}

            {/* Top-Right Lives, Remaining Bricks & Pause Button HUD */}
            {isPlaying && (
              <div className="breakoutHudRight">
                <div className="breakoutStatBox">
                  <span className="breakoutStatLabel">Balls</span>
                  <span className="breakoutStatVal">
                    {effectiveLoadout.sport.icon.repeat(Math.max(0, Math.min(5, hud.lives)))}
                    {hud.lives > 5 ? `×${hud.lives}` : ''}
                  </span>
                </div>
                <div className="breakoutStatBox">
                  <span className="breakoutStatLabel">Targets</span>
                  <span className="breakoutStatVal">{hud.bricksRemaining}</span>
                </div>
                <button
                  type="button"
                  className="breakoutPauseBtn"
                  onClick={() => setIsPaused((p) => !p)}
                  aria-label={isPaused ? 'Resume match' : 'Pause match'}
                  title={isPaused ? 'Resume (P)' : 'Pause (P)'}
                >
                  {isPaused ? '▶' : '⏸'}
                </button>
              </div>
            )}

            {/* Active Timed Powerup & Bonus Ring Chips */}
            {isPlaying && (
              <div className="breakoutPowerupStrip">
                {hud.feverTimer > 0 && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#fbbf24' } as React.CSSProperties}>
                    🔥 FEVER 2× {hud.feverTimer.toFixed(1)}s
                    <span className="breakoutPowerupChipBar" style={{ width: `${Math.min(100, (hud.feverTimer / 8.5) * 100)}%` }} />
                  </span>
                )}
                {hud.bonusRingActive && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#fde047' } as React.CSSProperties}>
                    🎯 GOLDEN RING LIVE!
                  </span>
                )}
                {hud.fireballTimer > 0 && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#f97316' } as React.CSSProperties}>
                    🔥 BLAZE {hud.fireballTimer.toFixed(1)}s
                    <span className="breakoutPowerupChipBar" style={{ width: `${Math.min(100, (hud.fireballTimer / 10) * 100)}%` }} />
                  </span>
                )}
                {hud.wideTimer > 0 && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#34d399' } as React.CSSProperties}>
                    ↔️ WIDE {hud.wideTimer.toFixed(1)}s
                    <span className="breakoutPowerupChipBar" style={{ width: `${Math.min(100, (hud.wideTimer / 14) * 100)}%` }} />
                  </span>
                )}
                {hud.catchTimer > 0 && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#c084fc' } as React.CSSProperties}>
                    🧲 CATCH {hud.catchTimer.toFixed(1)}s
                    <span className="breakoutPowerupChipBar" style={{ width: `${Math.min(100, (hud.catchTimer / 14) * 100)}%` }} />
                  </span>
                )}
                {hud.laserTimer > 0 && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#fb7185' } as React.CSSProperties}>
                    ⚡ LASERS {hud.laserTimer.toFixed(1)}s
                    <span className="breakoutPowerupChipBar" style={{ width: `${Math.min(100, (hud.laserTimer / 10) * 100)}%` }} />
                  </span>
                )}
                {hud.shieldActive && (
                  <span className="breakoutPowerupChip" style={{ '--chip-color': '#fbbf24' } as React.CSSProperties}>
                    🛡️ GOAL SHIELD ARMED
                  </span>
                )}
              </div>
            )}

            {/* Floating Event Feedback Banner */}
            {feedback && (
              <div
                key={feedback.id}
                className="breakoutFeedbackBanner"
                style={{ color: feedback.color }}
              >
                {feedback.text}
              </div>
            )}

            {/* Fullscreen Expand / Exit FAB */}
            <button
              type="button"
              className={`breakoutFsFab${isFullscreen ? ' is-active' : ''}`}
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen mode' : 'Enter fullscreen mode'}
            >
              <span aria-hidden="true">{isFullscreen ? '✕' : '⛶'}</span>
              <span>{isFullscreen ? 'EXIT' : 'FULL'}</span>
            </button>

            {/* Pause Overlay (Switch Sport Live, Resume or Restart!) */}
            {isPlaying && isPaused && (
              <div className="breakoutOverlay">
                <div className="breakoutOverlayTitle">MATCH PAUSED</div>
                <div className="breakoutPickerBlock">
                  <span className="breakoutPickerLabel">Switch Sport Venue Live</span>
                  <div className="breakoutGrid4">
                    {SPORT_THEMES.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        className={`breakoutChoiceBtn${effectiveLoadout.sport.id === sp.id ? ' is-selected' : ''}`}
                        style={{ '--choice-color': sp.primaryColor } as React.CSSProperties}
                        onClick={() => handleSelectSport(sp.id)}
                      >
                        <span className="breakoutChoiceName">
                          {sp.icon} {sp.shortLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="breakoutOverlayActions">
                  <button type="button" className="breakoutPrimaryCta" onClick={() => setIsPaused(false)}>
                    ▶ RESUME MATCH
                  </button>
                  <button type="button" className="breakoutSecondaryCta" onClick={startMatch}>
                    ↻ RESTART
                  </button>
                </div>
              </div>
            )}

            {/* Start / Pre-Match Menu Overlay */}
            {!isPlaying && !isGameOver && (
              <div className="breakoutOverlay">
                <div className="breakoutOverlayTitle">STADIUM BREAKER PRO</div>
                <p className="breakoutOverlayCopy">
                  Smash beveled stadium walls with realistic 3D spinning match balls, timed{' '}
                  <strong>Power Smashes</strong>, explosive pyro cores, and championship power-ups!
                </p>

                {/* 4 Realistic Sports Arenas */}
                <div className="breakoutPickerBlock">
                  <span className="breakoutPickerLabel">Choose Stadium Sport</span>
                  <div className="breakoutGrid4" role="radiogroup" aria-label="Select sport venue">
                    {SPORT_THEMES.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        role="radio"
                        aria-checked={store.selectedSport === sp.id}
                        className={`breakoutChoiceBtn${store.selectedSport === sp.id ? ' is-selected' : ''}`}
                        style={{ '--choice-color': sp.primaryColor } as React.CSSProperties}
                        onClick={() => handleSelectSport(sp.id)}
                      >
                        <span className="breakoutChoiceName">
                          {sp.icon} {sp.shortLabel}
                        </span>
                        <span className="breakoutChoiceSub">{sp.venueName.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>
                  <div
                    className="breakoutTagline"
                    style={{ '--choice-color': selectedSport.primaryColor } as React.CSSProperties}
                  >
                    {selectedSport.icon} {selectedSport.name}: {selectedSport.tagline}
                  </div>
                </div>

                {/* 4 Difficulty Tiers */}
                <div className="breakoutPickerBlock">
                  <span className="breakoutPickerLabel">League Difficulty</span>
                  <div className="breakoutGrid4" role="radiogroup" aria-label="Select difficulty">
                    {BREAKOUT_DIFFICULTIES.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        role="radio"
                        aria-checked={store.selectedDifficulty === d.id}
                        className={`breakoutChoiceBtn${store.selectedDifficulty === d.id ? ' is-selected' : ''}`}
                        style={{ '--choice-color': d.color } as React.CSSProperties}
                        onClick={() => handleSelectDifficulty(d.id)}
                      >
                        <span className="breakoutChoiceName">{d.label}</span>
                        <span className="breakoutChoiceSub">{d.badge}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stage Selector (All 8 Handcrafted Stadium Formations!) */}
                <div className="breakoutPickerBlock">
                  <div className="breakoutStageSelectRow">
                    <button
                      type="button"
                      className="breakoutStageStepBtn"
                      onClick={() => stepStartStage(-1)}
                      aria-label="Previous starting stage"
                    >
                      ◀
                    </button>
                    <span className="breakoutStageSelectInfo">
                      STAGE {store.selectedStartStage} / {TOTAL_HANDCRAFTED_STAGES} ·{' '}
                      {STAGE_NAMES[store.selectedStartStage - 1]?.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      className="breakoutStageStepBtn"
                      onClick={() => stepStartStage(1)}
                      aria-label="Next starting stage"
                    >
                      ▶
                    </button>
                  </div>
                </div>

                <div className="breakoutPowerupLegend" aria-hidden="true">
                  {POWERUP_KEYS.map((k) => {
                    const meta = BREAKOUT_POWERUPS[k]
                    return (
                      <span
                        key={k}
                        className="breakoutLegendPill"
                        style={{ '--pill-color': meta.color } as React.CSSProperties}
                      >
                        {meta.icon} {meta.shortLabel}
                      </span>
                    )
                  })}
                </div>

                <div className="breakoutOverlayActions">
                  <button type="button" className="breakoutPrimaryCta" onClick={startMatch}>
                    ▶ {startVerb} ({selectedDiff.label.toUpperCase()})
                  </button>
                  <button
                    type="button"
                    className="breakoutSecondaryCta"
                    onClick={() => {
                      stadiumAudio.init()
                      setIsShopOpen(true)
                    }}
                  >
                    🛒 PRO SHOP ({store.points.toLocaleString()} PTS)
                  </button>
                </div>
              </div>
            )}

            {/* Game Over Summary Overlay */}
            {!isPlaying && isGameOver && lastSummary && (
              <div className="breakoutOverlay">
                <div className="breakoutOverlayTitle">
                  {lastSummary.isNewRecord ? '🏆 NEW STADIUM RECORD!' : 'FINAL WHISTLE'}
                </div>
                <div className="breakoutSummaryGrid">
                  <div className="breakoutSummaryBox">
                    <span>Score</span>
                    <strong>{lastSummary.finalScore.toLocaleString()}</strong>
                  </div>
                  <div className="breakoutSummaryBox">
                    <span>Stage</span>
                    <strong>STG {lastSummary.stageReached}</strong>
                  </div>
                  <div className="breakoutSummaryBox">
                    <span>Pro PTS</span>
                    <strong style={{ color: '#34d399' }}>+{lastSummary.pointsEarned}</strong>
                  </div>
                  <div className="breakoutSummaryBox">
                    <span>Shattered</span>
                    <strong>{lastSummary.bricksBroken}</strong>
                  </div>
                  <div className="breakoutSummaryBox">
                    <span>Max Combo</span>
                    <strong>{lastSummary.maxCombo}×</strong>
                  </div>
                  <div className="breakoutSummaryBox">
                    <span>Bullseyes</span>
                    <strong>🎯 {lastSummary.bullseyesHit}</strong>
                  </div>
                </div>

                <div className="breakoutOverlayActions">
                  <button type="button" className="breakoutPrimaryCta" onClick={startMatch}>
                    ▶ PLAY AGAIN
                  </button>
                  <button
                    type="button"
                    className="breakoutSecondaryCta"
                    onClick={() => {
                      stadiumAudio.init()
                      setIsShopOpen(true)
                    }}
                  >
                    🛒 PRO SHOP ({store.points.toLocaleString()} PTS)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Flush Bottom Ergonomic Thumb Trackpad, Fever Overdrive & Power Smash Deck */}
          <div className="breakoutControlDock">
            <div className="breakoutDockRow">
              <div
                className="breakoutThumbTrack"
                role="slider"
                aria-label="Slide to steer striker paddle"
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-valuenow={0}
                tabIndex={0}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                  updateFromTrackpad(e)
                }}
                onPointerMove={(e) => {
                  if (e.buttons > 0 || e.pointerType === 'touch') {
                    updateFromTrackpad(e)
                  }
                }}
              >
                <span className="breakoutThumbTrackLabel">◄ SLIDE THUMB TO STEER ►</span>
              </div>

              <button
                type="button"
                className={`breakoutFeverBtn${
                  hud.feverTimer > 0 ? ' is-active' : hud.feverCharge >= 100 ? ' is-ready' : ''
                }`}
                disabled={hud.feverCharge < 100 && hud.feverTimer <= 0}
                onClick={triggerFever}
                title="Ignite Stadium Fever (2× Score + Blaze Ball + Wide + Shield) [Key: F]"
              >
                <span>🔥 FEVER</span>
                <small>
                  {hud.feverTimer > 0
                    ? `${hud.feverTimer.toFixed(1)}s`
                    : hud.feverCharge >= 100
                      ? 'IGNITE [F]'
                      : `${hud.feverCharge}%`}
                </small>
                <span
                  className="breakoutFeverBar"
                  style={{
                    width: `${
                      hud.feverTimer > 0
                        ? Math.min(100, Math.round((hud.feverTimer / 8.5) * 100))
                        : hud.feverCharge
                    }%`,
                  }}
                />
              </button>

              <button
                type="button"
                className={`breakoutSmashBtn${hud.hasStuckBall || hud.smashReady ? ' is-ready' : ''}`}
                onPointerDown={(e) => {
                  e.preventDefault()
                  triggerSmashOrServe()
                }}
                onClick={triggerSmashOrServe}
              >
                {hud.hasStuckBall
                  ? `🚀 SERVE ${effectiveLoadout.sport.icon}`
                  : hud.smashReady
                    ? '⚡ SMASH'
                    : 'WAIT...'}
              </button>
            </div>
            <div className="breakoutKeyHint">
              Mouse / Drag / A-D to Steer · Space: Serve &amp; Power Smash · Shift: Quick-Dash · F: Stadium Fever · P: Pause
            </div>
          </div>
        </section>

        {/* Right Telemetry & Field Guide Sidebar */}
        <aside className="breakoutSidebar">
          <div className="breakoutSideCard">
            <div className="breakoutSideHeader">
              <span>{selectedSport.venueName}</span>
              <span>{selectedDiff.label.toUpperCase()} BEST</span>
            </div>
            <div className="breakoutSideBigVal">{diffBest.toLocaleString()}</div>
            <div className="breakoutSideMetaGrid">
              <div>
                <span>Top Stage</span>
                <strong>STG {store.highestStageReached}</strong>
              </div>
              <div>
                <span>Pro Points</span>
                <strong>{store.points.toLocaleString()}</strong>
              </div>
              <div>
                <span>Finish</span>
                <strong>{effectiveLoadout.ballFinish.icon}</strong>
              </div>
            </div>
            <button
              type="button"
              className="breakoutPrimaryCta"
              style={{ width: '100%', minHeight: 40, fontSize: 12 }}
              onClick={() => {
                stadiumAudio.init()
                setIsShopOpen(true)
              }}
            >
              🛒 OPEN PRO SHOP
            </button>
          </div>

          <div className="breakoutSideCard">
            <div className="breakoutSideHeader">
              <span>CHAMPIONSHIP FIELD GUIDE</span>
              <span>8 STAGES</span>
            </div>
            <div className="breakoutGuideList">
              <div className="breakoutGuideRow">
                <span>🔥</span>
                <span>
                  <strong>Stadium Fever (F):</strong> Fill 100% Fever to unleash 8.5s of 2× Score, Blaze Shots, Wide Guard &amp; Goal Shield!
                </span>
              </div>
              <div className="breakoutGuideRow">
                <span>🎯</span>
                <span>
                  <strong>Golden Bonus Ring:</strong> Thread a ball through the drifting midfield hoop for +400 PTS, +35% Fever &amp; an instant powerup!
                </span>
              </div>
              <div className="breakoutGuideRow">
                <span>⚡</span>
                <span>
                  <strong>Power Smash &amp; Dash:</strong> Time <strong>Space</strong> on impact for 2× golden shots; tap <strong>Shift</strong> to quick-dash dive!
                </span>
              </div>
              <div className="breakoutGuideRow">
                <span>💥</span>
                <span>
                  <strong>Pyro Cores &amp; Goalies:</strong> Detonate orange cores for 3×3 chain blasts and bank around patrolling chrome goalies!
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Native <dialog closedby="any"> Pro Shop Modal */}
      <dialog
        ref={shopDialogRef}
        className="breakoutShopDialog"
        aria-labelledby="breakout-shop-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="breakoutShopHead">
          <h1 id="breakout-shop-title" className="breakoutShopTitle">
            🛒 PRO SHOP · {store.points.toLocaleString()} PTS
          </h1>
          <form method="dialog">
            <button type="submit" className="breakoutShopCloseBtn" aria-label="Close Pro Shop">
              ✕
            </button>
          </form>
        </div>

        <div className="breakoutShopTabs">
          <button
            type="button"
            className={`breakoutShopTab${shopTab === 'upgrades' ? ' is-active' : ''}`}
            onClick={() => setShopTab('upgrades')}
          >
            ⚡ Striker Upgrades
          </button>
          <button
            type="button"
            className={`breakoutShopTab${shopTab === 'finishes' ? ' is-active' : ''}`}
            onClick={() => setShopTab('finishes')}
          >
            ✨ 3D Ball Finishes
          </button>
        </div>

        <div className="breakoutShopBody">
          {shopTab === 'upgrades'
            ? BREAKOUT_UPGRADES.map((u) => {
                const lv = store.upgrades[u.id]
                const maxed = lv >= u.maxLevel
                const cost = maxed ? 0 : u.costs[lv]
                const canBuy = !maxed && store.points >= cost
                return (
                  <div key={u.id} className="breakoutShopItem">
                    <div className="breakoutShopItemInfo">
                      <div className="breakoutShopItemName">
                        {u.icon} {u.name} · Lv {lv}/{u.maxLevel}
                      </div>
                      <div className="breakoutShopItemDesc">
                        {u.effectLabel(lv)} — {u.shortDesc}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`breakoutBuyBtn${canBuy ? ' is-buyable' : ''}`}
                      disabled={maxed || !canBuy}
                      onClick={() => handleBuyUpgrade(u.id)}
                    >
                      {maxed ? 'MAXED' : `${cost} PTS`}
                    </button>
                  </div>
                )
              })
            : BALL_FINISHES.map((f) => {
                const owned = store.unlockedFinishes.includes(f.id)
                const equipped = store.equippedFinish === f.id
                const canBuy = !owned && store.points >= f.cost
                return (
                  <div key={f.id} className={`breakoutShopItem${equipped ? ' is-equipped' : ''}`}>
                    <span
                      className="breakoutSwatch"
                      style={{ background: f.previewGradient }}
                      aria-hidden="true"
                    />
                    <div className="breakoutShopItemInfo">
                      <div className="breakoutShopItemName">
                        {f.icon} {f.name}
                      </div>
                      <div className="breakoutShopItemDesc">{f.description}</div>
                    </div>
                    <button
                      type="button"
                      className={`breakoutBuyBtn${canBuy ? ' is-buyable' : ''}`}
                      disabled={equipped || (!owned && !canBuy)}
                      onClick={() => handleBuyOrEquipFinish(f.id)}
                    >
                      {equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `${f.cost} PTS`}
                    </button>
                  </div>
                )
              })}
        </div>
      </dialog>
    </div>
  )
}
