import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import './GameView.css'
import { PHYSICS_CONSTANTS } from './game/momentumEngine'
import {
  MomentumScene,
  type HudSnapshot,
  type InputControlsRef,
  type RunSummary,
} from './game/MomentumScene'
import {
  BOOSTER_CATALOG,
  DIFFICULTY_CATALOG,
  POWERUP_META,
  SKIN_CATALOG,
  UPGRADE_CATALOG,
  buildRunLoadout,
  calculateRunPointsReward,
  getDifficultyConfig,
  loadMomentumStore,
  saveMomentumStore,
  type BoosterId,
  type DifficultyId,
  type MomentumStoreState,
  type PowerupKind,
  type RunLoadout,
  type SkinId,
  type UpgradeId,
} from './game/momentumStore'
import { MomentumStoreModal } from './game/MomentumStoreModal'
import { gameAudio } from './game/gameAudio'

const HIGH_SCORE_KEY = 'gym_press_momentum_highscore'

const CONFETTI_ITEMS = Array.from({ length: 20 }, (_, idx) => {
  const emojis = ['🎉', '🏆', '⚡', '🔥', '🏁']
  return {
    id: idx,
    emoji: emojis[idx % emojis.length],
    leftPct: ((idx * 37 + 11) % 94) + 3,
    delaySec: ((idx * 17) % 24) / 10,
    durationSec: 2.6 + ((idx * 13) % 16) / 10,
  }
})

const POWERUP_LIST: PowerupKind[] = [
  'doubleJump',
  'dash',
  'freeze',
  'doubleBounce',
  'magnet',
  'overdrive',
]

interface GameCanvasProps {
  isPlaying: boolean
  isGameOver: boolean
  runId: number
  loadout: RunLoadout
  inputRef: React.MutableRefObject<InputControlsRef>
  onHudUpdate: (snapshot: HudSnapshot) => void
  onFeedback: (text: string, color: string) => void
  onGameOver: (summary: RunSummary) => void
}

const GameCanvas = React.memo(
  ({
    isPlaying,
    isGameOver,
    runId,
    loadout,
    inputRef,
    onHudUpdate,
    onFeedback,
    onGameOver,
  }: GameCanvasProps) => {
    return (
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [4.5, 2.6, 16.5], fov: 44, near: 0.1, far: 165 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <MomentumScene
          isPlaying={isPlaying}
          isGameOver={isGameOver}
          runId={runId}
          loadout={loadout}
          inputRef={inputRef}
          onHudUpdate={onHudUpdate}
          onFeedback={onFeedback}
          onGameOver={onGameOver}
        />
      </Canvas>
    )
  }
)

type GameViewProps = {
  onBack: () => void
}

function makeInitialHud(loadout: RunLoadout): HudSnapshot {
  const upg = loadout.upgrades
  const diff = loadout.difficulty
  return {
    score: 0,
    distance: 0,
    combo: 1,
    speed: PHYSICS_CONSTANTS.START_SPEED * diff.speedScale,
    maxSpeedCap: (PHYSICS_CONSTANTS.MAX_SPEED + upg.kineticReactor * 1.6) * diff.speedScale,
    timeLeft: diff.startTime + upg.chronoBattery * 5,
    grounded: true,
    isPumping: false,
    inLoop: false,
    onSkyRail: false,
    loopsCleared: 0,
    shields: diff.maxShields,
    maxShields: diff.maxShields,
    damageFlash: false,
    orbsCollected: 0,
    powerupsCollected: 0,
    airJumpCharges: Math.max(1, upg.airThrusters),
    dashCharges: Math.max(1, upg.dashCapacitor) + (loadout.activeBoosters.headstartDash ? 2 : 0),
    bounceCharges: loadout.activeBoosters.powerupSurge ? 3 + upg.elasticCore : 0,
    dashTimer: 0,
    freezeTimer: 0,
    freezeMax: 6.0 + upg.chronoCore * 1.5,
    magnetTimer: 0,
    magnetMax: 10.0 + upg.fluxMagnet * 2.0,
    overdriveTimer: 0,
    overdriveMax: 8.5 + upg.kineticReactor * 1.2,
  }
}

export const GameView = ({ onBack }: GameViewProps) => {
  const [store, setStore] = useState<MomentumStoreState>(() => loadMomentumStore())
  const [isStoreOpen, setIsStoreOpen] = useState(false)

  const [isPlaying, setIsPlaying] = useState(false)
  const [isGameOver, setIsGameOver] = useState(false)
  const [isVictory, setIsVictory] = useState(false)
  const [runId, setRunId] = useState(0)
  const [isMuted, setIsMuted] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const stageRef = useRef<HTMLElement | null>(null)
  const isNativeFullscreenRef = useRef(false)

  const previewLoadout = useMemo(() => buildRunLoadout(store), [store])
  const [activeRunLoadout, setActiveRunLoadout] = useState<RunLoadout>(() => previewLoadout)
  const effectiveLoadout = isPlaying ? activeRunLoadout : previewLoadout

  const [hud, setHud] = useState<HudSnapshot>(() => makeInitialHud(previewLoadout))
  const [lastRunSummary, setLastRunSummary] = useState<
    (RunSummary & {
      pointsEarned: number
      doublePointsApplied: boolean
      difficultyLabel: string
      difficultyColor: string
      pointsMult: number
    }) | null
  >(null)
  const [feedback, setFeedback] = useState<{ id: number; text: string; color: string } | null>(null)

  const selectedDiffConfig = getDifficultyConfig(store.selectedDifficulty)
  const currentDiffHighScore = store.highScoresByDifficulty[store.selectedDifficulty] ?? 0
  const currentDiffHighScoreRef = useRef(currentDiffHighScore)
  useEffect(() => {
    currentDiffHighScoreRef.current = currentDiffHighScore
  }, [currentDiffHighScore])

  useEffect(() => {
    saveMomentumStore(store)
  }, [store])

  const inputRef = useRef<InputControlsRef>({ pump: false, hopQueued: false, dashQueued: false })
  const isPlayingRef = useRef(isPlaying)
  const isGameOverRef = useRef(isGameOver)
  const isStoreOpenRef = useRef(isStoreOpen)
  const activeRunLoadoutRef = useRef(activeRunLoadout)
  const feedbackTimerRef = useRef<number | null>(null)
  const feedbackSeqRef = useRef(0)

  useEffect(() => {
    isPlayingRef.current = isPlaying
  }, [isPlaying])

  useEffect(() => {
    isGameOverRef.current = isGameOver
  }, [isGameOver])

  useEffect(() => {
    isStoreOpenRef.current = isStoreOpen
  }, [isStoreOpen])

  useEffect(() => {
    activeRunLoadoutRef.current = activeRunLoadout
  }, [activeRunLoadout])

  const canAffordAnyUpgrade = useMemo(() => {
    return UPGRADE_CATALOG.some((u) => {
      const lv = store.upgrades[u.id]
      return lv < u.maxLevel && store.points >= u.costs[lv]
    })
  }, [store.points, store.upgrades])

  const setPumpActive = useCallback((active: boolean) => {
    if (active && (!isPlayingRef.current || isGameOverRef.current || isStoreOpenRef.current)) return
    if (inputRef.current.pump === active) return
    inputRef.current.pump = active
    setHud((prev) => (prev.isPumping === active ? prev : { ...prev, isPumping: active }))
  }, [])

  const triggerHop = useCallback(() => {
    if (!isPlayingRef.current || isGameOverRef.current || isStoreOpenRef.current) return
    inputRef.current.hopQueued = true
  }, [])

  const triggerDash = useCallback(() => {
    if (!isPlayingRef.current || isGameOverRef.current || isStoreOpenRef.current) return
    inputRef.current.dashQueued = true
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPlayingRef.current || isGameOverRef.current || isStoreOpenRef.current) return
      if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault()
        setPumpActive(true)
      } else if ((e.code === 'ArrowUp' || e.code === 'KeyW') && !e.repeat) {
        e.preventDefault()
        triggerHop()
      } else if (
        (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE' || e.code === 'ArrowRight') &&
        !e.repeat
      ) {
        e.preventDefault()
        triggerDash()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS') {
        setPumpActive(false)
      }
    }

    const releaseAll = () => {
      inputRef.current.pump = false
      inputRef.current.hopQueued = false
      inputRef.current.dashQueued = false
      gameAudio.stopPump()
      setHud((prev) => (prev.isPumping ? { ...prev, isPumping: false } : prev))
    }

    const handleVisibility = () => {
      if (document.hidden) releaseAll()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', releaseAll)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', releaseAll)
      document.removeEventListener('visibilitychange', handleVisibility)
      releaseAll()
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [setPumpActive, triggerHop, triggerDash])

  const handleHudUpdate = useCallback((snapshot: HudSnapshot) => {
    setHud(snapshot)
  }, [])

  const handleFeedback = useCallback((text: string, color: string) => {
    feedbackSeqRef.current += 1
    setFeedback({ id: feedbackSeqRef.current, text, color })
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null)
      feedbackTimerRef.current = null
    }, 950)
  }, [])

  const handleGameOver = useCallback((summary: RunSummary) => {
    inputRef.current.pump = false
    inputRef.current.hopQueued = false
    inputRef.current.dashQueued = false
    gameAudio.stopPump()

    const runLoadout = activeRunLoadoutRef.current
    const runDiff = runLoadout.difficulty
    const doublePointsApplied = runLoadout.activeBoosters.doublePoints
    const baseReward = calculateRunPointsReward(
      summary.finalScore,
      summary.orbsCollected,
      summary.powerupsCollected,
      doublePointsApplied,
      runDiff.pointsMultiplier
    )
    const bonusExtras =
      (summary.loopsCleared * 60 + summary.hazardsSmashed * 35) *
      (doublePointsApplied ? 2 : 1)
    const pointsEarned = Math.round(baseReward + bonusExtras)

    const isNewDiffRecord = summary.finalScore > currentDiffHighScoreRef.current

    setStore((prev) => {
      const prevDiffBest = prev.highScoresByDifficulty[runDiff.id] ?? 0
      return {
        ...prev,
        points: prev.points + pointsEarned,
        totalPointsEarned: prev.totalPointsEarned + pointsEarned,
        highScoresByDifficulty: {
          ...prev.highScoresByDifficulty,
          [runDiff.id]: Math.max(prevDiffBest, summary.finalScore),
        },
      }
    })

    setLastRunSummary({
      ...summary,
      pointsEarned,
      doublePointsApplied,
      difficultyLabel: runDiff.label,
      difficultyColor: runDiff.color,
      pointsMult: runDiff.pointsMultiplier,
    })
    setIsPlaying(false)
    setIsGameOver(true)
    setIsVictory(isNewDiffRecord)
    setHud((prev) => ({
      ...prev,
      score: summary.finalScore,
      distance: summary.finalDistance,
      orbsCollected: summary.orbsCollected,
      powerupsCollected: summary.powerupsCollected,
      loopsCleared: summary.loopsCleared,
      timeLeft: summary.wrecked ? prev.timeLeft : 0,
      isPumping: false,
      damageFlash: false,
    }))

    if (isNewDiffRecord) {
      try {
        const legacySaved = parseInt(localStorage.getItem(HIGH_SCORE_KEY) || '0', 10)
        if (summary.finalScore > legacySaved) {
          localStorage.setItem(HIGH_SCORE_KEY, String(summary.finalScore))
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, [])

  const handleSelectDifficulty = useCallback((diffId: DifficultyId) => {
    setStore((prev) => ({ ...prev, selectedDifficulty: diffId }))
  }, [])

  const startRide = useCallback(() => {
    gameAudio.init()
    setIsStoreOpen(false)
    inputRef.current.pump = false
    inputRef.current.hopQueued = false
    inputRef.current.dashQueued = false

    const nextLoadout = buildRunLoadout(store)

    const consumedAny =
      nextLoadout.activeBoosters.headstartDash ||
      nextLoadout.activeBoosters.doublePoints ||
      nextLoadout.activeBoosters.powerupSurge

    if (consumedAny) {
      setStore((prev) => {
        const nextBoosters = { ...prev.boosters }
        const nextArmed = { ...prev.armedBoosters }
        for (const b of BOOSTER_CATALOG) {
          if (nextLoadout.activeBoosters[b.id] && nextBoosters[b.id] > 0) {
            nextBoosters[b.id] -= 1
            if (nextBoosters[b.id] <= 0) {
              nextArmed[b.id] = false
            }
          }
        }
        return { ...prev, boosters: nextBoosters, armedBoosters: nextArmed }
      })
    }

    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
    }
    setFeedback(null)
    setIsGameOver(false)
    setIsVictory(false)
    setLastRunSummary(null)
    setActiveRunLoadout(nextLoadout)
    activeRunLoadoutRef.current = nextLoadout
    setHud(makeInitialHud(nextLoadout))
    setRunId((prev) => prev + 1)
    setIsPlaying(true)
  }, [store])

  const handleBuyUpgrade = useCallback((id: UpgradeId) => {
    gameAudio.init()
    const def = UPGRADE_CATALOG.find((u) => u.id === id)
    if (!def) return
    setStore((prev) => {
      const lv = prev.upgrades[id]
      if (lv >= def.maxLevel) return prev
      const cost = def.costs[lv]
      if (prev.points < cost) return prev
      gameAudio.playPurchase()
      return {
        ...prev,
        points: prev.points - cost,
        upgrades: { ...prev.upgrades, [id]: lv + 1 },
      }
    })
  }, [])

  const handleBuyBooster = useCallback((id: BoosterId) => {
    gameAudio.init()
    const def = BOOSTER_CATALOG.find((b) => b.id === id)
    if (!def) return
    setStore((prev) => {
      if (prev.points < def.cost) return prev
      gameAudio.playPurchase()
      return {
        ...prev,
        points: prev.points - def.cost,
        boosters: { ...prev.boosters, [id]: prev.boosters[id] + 1 },
        armedBoosters: { ...prev.armedBoosters, [id]: true },
      }
    })
  }, [])

  const handleToggleArmBooster = useCallback((id: BoosterId) => {
    setStore((prev) => {
      if (prev.boosters[id] <= 0) return prev
      return {
        ...prev,
        armedBoosters: { ...prev.armedBoosters, [id]: !prev.armedBoosters[id] },
      }
    })
  }, [])

  const handleBuyOrEquipSkin = useCallback((id: SkinId) => {
    gameAudio.init()
    const def = SKIN_CATALOG.find((s) => s.id === id)
    if (!def) return
    setStore((prev) => {
      if (prev.unlockedSkins.includes(id)) {
        return { ...prev, equippedSkin: id }
      }
      if (prev.points < def.cost) return prev
      gameAudio.playPurchase()
      return {
        ...prev,
        points: prev.points - def.cost,
        unlockedSkins: [...prev.unlockedSkins, id],
        equippedSkin: id,
      }
    })
  }, [])

  const toggleMute = useCallback(() => {
    const next = !gameAudio.isMuted()
    gameAudio.setMuted(next)
    setIsMuted(next)
  }, [])

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false)
    isNativeFullscreenRef.current = false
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
      const req = el.requestFullscreen
        ? el.requestFullscreen()
        : el.webkitRequestFullscreen?.()
      if (req && typeof (req as Promise<void>).then === 'function') {
        ;(req as Promise<void>)
          .then(() => {
            isNativeFullscreenRef.current = true
          })
          .catch(() => {
            // Stay cleanly in CSS immersive fullscreen fallback (e.g. iOS Safari / embedded webview)
            isNativeFullscreenRef.current = false
          })
      }
    } catch {
      isNativeFullscreenRef.current = false
    }
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen()
    } else {
      enterFullscreen()
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen])

  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null }
    const onFsChange = () => {
      const activeNative = !!(doc.fullscreenElement || doc.webkitFullscreenElement)
      if (activeNative) {
        isNativeFullscreenRef.current = true
        setIsFullscreen(true)
      } else if (isNativeFullscreenRef.current) {
        isNativeFullscreenRef.current = false
        setIsFullscreen(false)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !isStoreOpenRef.current) {
        exitFullscreen()
      }
    }

    document.addEventListener('fullscreenchange', onFsChange)
    document.addEventListener('webkitfullscreenchange', onFsChange)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      document.removeEventListener('webkitfullscreenchange', onFsChange)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [exitFullscreen, isFullscreen])

  useEffect(() => {
    if (!isFullscreen) return
    const prevOverflow = document.body.style.overflow
    const prevOverscroll = document.documentElement.style.overscrollBehavior
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overscrollBehavior = 'none'
    const rafId = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'))
    })
    return () => {
      window.cancelAnimationFrame(rafId)
      document.body.style.overflow = prevOverflow
      document.documentElement.style.overscrollBehavior = prevOverscroll
      window.requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'))
      })
    }
  }, [isFullscreen])

  useEffect(() => {
    return () => {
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
          // Ignore unmount cleanup errors
        }
      }
    }
  }, [])

  const openStore = useCallback(() => {
    inputRef.current.pump = false
    gameAudio.stopPump()
    if (isFullscreen) {
      exitFullscreen()
    }
    setIsStoreOpen(true)
  }, [exitFullscreen, isFullscreen])

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isPlayingRef.current || isGameOverRef.current || isStoreOpenRef.current) return
      if ((e.target as HTMLElement)?.closest('button')) return
      e.currentTarget.setPointerCapture?.(e.pointerId)
      setPumpActive(true)
    },
    [setPumpActive]
  )

  const handleCanvasPointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
      setPumpActive(false)
    },
    [setPumpActive]
  )

  const kmh = Math.round(hud.speed * 4.2)
  const speedPct = Math.min(100, Math.round((hud.speed / Math.max(24, hud.maxSpeedCap)) * 100))
  const isFrozen = hud.freezeTimer > 0
  const isOverdrive = hud.overdriveTimer > 0
  const isDashing = hud.dashTimer > 0
  const isFever = hud.combo >= 5

  const armedBoosterLabels = BOOSTER_CATALOG.filter(
    (b) => store.armedBoosters[b.id] && store.boosters[b.id] > 0
  )

  return (
    <div className="momentumGamePage">
      {/* Compact Header */}
      <header className="momentumGameHeader">
        <div className="momentumGameHeaderLeft">
          <button
            type="button"
            className="iconButton"
            onClick={() => {
              gameAudio.stopPump()
              onBack()
            }}
            aria-label="Go back"
          >
            ←
          </button>
          <div className="runHeaderContent">
            <div className="heroBadge">Chrome Sphere Lab</div>
            <h1 className="runPageTitle textGradient">Chrome Sphere Momentum</h1>
          </div>
        </div>
        <div className="momentumGameHeaderActions">
          <button
            type="button"
            className={`momentumStoreLaunchBtn${canAffordAnyUpgrade ? ' has-upgrade' : ''}`}
            onClick={openStore}
            disabled={isPlaying}
            title={isPlaying ? 'Finish current run to visit the Store' : 'Open Momentum Upgrade Store'}
          >
            <span aria-hidden="true">🛒</span>
            <span>{store.points.toLocaleString()} PTS</span>
            {canAffordAnyUpgrade && <span className="momentumStoreBadgeDot" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="momentumSoundBtn"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute game audio' : 'Mute game audio'}
          >
            <span aria-hidden="true">{isMuted ? '🔇' : '🔊'}</span>
            <span>{isMuted ? 'MUTED' : 'SFX'}</span>
          </button>
          <button
            type="button"
            className={`momentumFullscreenBtn${isFullscreen ? ' is-active' : ''}`}
            onClick={toggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen mode' : 'Enter fullscreen mode'}
            title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Play in fullscreen'}
          >
            <span aria-hidden="true">{isFullscreen ? '✕' : '⛶'}</span>
            <span>{isFullscreen ? 'EXIT' : 'FULL'}</span>
          </button>
        </div>
      </header>

      {/* Main Layout: Stage + Docked Controls on Left/Top, Telemetry Sidebar on Right/Below */}
      <div className="momentumLayout">
        {/* Unified 3D Viewport + Flush Mobile/Desktop Control Dock */}
        <section
          ref={stageRef}
          className={`momentumStageColumn${isFullscreen ? ' is-fullscreen' : ''}${
            hud.damageFlash
              ? ' is-damaged'
              : isDashing
                ? ' is-dashing'
                : isFrozen
                  ? ' is-frozen'
                  : isOverdrive
                    ? ' is-overdrive'
                    : hud.onSkyRail
                      ? ' is-skyrail'
                      : ''
          }`}
          aria-label="Chrome Sphere Momentum game viewport and controls"
        >
          <div
            id="game-canvas-container"
            className={`game-canvas-frame${
              hud.damageFlash
                ? ' is-damaged'
                : isDashing
                  ? ' is-dashing'
                  : isFrozen
                    ? ' is-frozen'
                    : isOverdrive
                      ? ' is-overdrive'
                      : ''
            }`}
            onPointerDown={handleCanvasPointerDown}
            onPointerUp={handleCanvasPointerEnd}
            onPointerCancel={handleCanvasPointerEnd}
            onLostPointerCapture={() => setPumpActive(false)}
          >
            <GameCanvas
              isPlaying={isPlaying}
              isGameOver={isGameOver}
              runId={runId}
              loadout={effectiveLoadout}
              inputRef={inputRef}
              onHudUpdate={handleHudUpdate}
              onFeedback={handleFeedback}
              onGameOver={handleGameOver}
            />

            {/* Top-Left Velocity, Difficulty, Combo & Route Indicator */}
            {isPlaying && (
              <div className="game-hud-glass">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span
                    className="game-diff-hud-pill"
                    style={{ '--diff-color': effectiveLoadout.difficulty.color } as React.CSSProperties}
                  >
                    {effectiveLoadout.difficulty.label.toUpperCase()} · {effectiveLoadout.difficulty.scoreMultiplier}×
                  </span>
                  {hud.combo > 1 && (
                    <span className={`game-combo-badge-inline${isFever ? ' is-fever' : ''}`}>
                      {isFever ? `🔥 ×${hud.combo}` : `×${hud.combo}`}
                    </span>
                  )}
                </div>
                <div
                  className={`game-speed-value${isDashing ? ' is-dashing' : hud.speed > 17 ? ' is-fast' : ''}`}
                >
                  {kmh} <span className="game-speed-unit">km/h</span>
                </div>
                <div className="game-speed-bar">
                  <div
                    className="game-speed-bar-fill"
                    style={{
                      width: `${speedPct}%`,
                      background: isDashing
                        ? 'linear-gradient(90deg, #fb923c, #fde047)'
                        : hud.onSkyRail
                          ? 'linear-gradient(90deg, #f472b6, #fde047)'
                          : hud.speed > 20
                            ? 'linear-gradient(90deg, #34d399, #22d3ee)'
                            : hud.speed > 13
                              ? '#06b6d4'
                              : 'rgba(148, 163, 184, 0.55)',
                    }}
                  />
                </div>
                <div className="game-status-row">
                  <span className={`game-status-indicator${hud.isPumping || isDashing ? ' is-active' : ''}`}>
                    <span className="game-status-dot" aria-hidden="true" />
                    {isDashing ? 'DASHING' : hud.isPumping ? (hud.grounded ? 'PUMPING' : 'DIVING') : 'COASTING'}
                  </span>
                  {hud.inLoop ? (
                    <span className="game-route-tag is-loop">360° LOOP</span>
                  ) : hud.onSkyRail ? (
                    <span className="game-route-tag">SKY RAIL</span>
                  ) : !hud.grounded ? (
                    <span className="game-flight-tag">AIR</span>
                  ) : null}
                </div>
              </div>
            )}

            {/* Top-Right Shields (Hypernova), Orbs, Time & Score */}
            {isPlaying && (
              <div className="game-hud-top-right">
                {hud.maxShields > 0 && (
                  <div className="game-shield-pill" aria-label={`Hull shields remaining: ${hud.shields} of ${hud.maxShields}`}>
                    {Array.from({ length: hud.maxShields }).map((_, i) => (
                      <span
                        key={i}
                        className={`game-shield-pip${i >= hud.shields ? ' is-lost' : ''}`}
                        aria-hidden="true"
                      >
                        🛡️
                      </span>
                    ))}
                  </div>
                )}
                <div className="game-mini-pill">
                  <div className="game-mini-pill-label">Orbs</div>
                  <div className="game-mini-pill-value" style={{ color: '#fde047' }}>
                    {hud.orbsCollected}
                  </div>
                </div>
                <div className={`game-mini-pill${isFrozen ? ' is-frozen' : ''}`}>
                  <div className="game-mini-pill-label">{isFrozen ? '❄️ Frozen' : 'Time'}</div>
                  <div
                    className={`game-mini-pill-value${
                      isFrozen ? ' is-frozen' : hud.timeLeft < 10 ? ' is-urgent' : ''
                    }`}
                  >
                    {hud.timeLeft}s
                  </div>
                </div>
                <div className={`game-mini-pill${isOverdrive ? ' is-overdrive' : ''}`}>
                  <div className="game-mini-pill-label">{isOverdrive ? '🔥 2×' : 'Score'}</div>
                  <div className="game-mini-pill-value">{hud.score}</div>
                </div>
              </div>
            )}

            {/* Bottom-Left Active Powerups Bar */}
            {isPlaying && (
              <div className="game-powerup-bar" aria-label="Active powerups">
                {hud.airJumpCharges > 0 && (
                  <div className="game-powerup-chip" style={{ '--chip-color': '#22d3ee' } as React.CSSProperties}>
                    <span aria-hidden="true">🪽</span>
                    <span>AIR ×{hud.airJumpCharges}</span>
                  </div>
                )}
                {hud.dashCharges > 0 && (
                  <div className="game-powerup-chip" style={{ '--chip-color': '#fb923c' } as React.CSSProperties}>
                    <span aria-hidden="true">🚀</span>
                    <span>DASH ×{hud.dashCharges}</span>
                  </div>
                )}
                {hud.bounceCharges > 0 && (
                  <div className="game-powerup-chip" style={{ '--chip-color': '#f472b6' } as React.CSSProperties}>
                    <span aria-hidden="true">🔮</span>
                    <span>BOUNCE ×{hud.bounceCharges}</span>
                  </div>
                )}
                {hud.freezeTimer > 0 && (
                  <div className="game-powerup-chip" style={{ '--chip-color': '#67e8f9' } as React.CSSProperties}>
                    <span aria-hidden="true">❄️</span>
                    <span>FREEZE {hud.freezeTimer.toFixed(1)}s</span>
                    <span
                      className="game-powerup-chip-bar"
                      style={{ width: `${Math.min(100, (hud.freezeTimer / Math.max(1, hud.freezeMax)) * 100)}%` }}
                    />
                  </div>
                )}
                {hud.magnetTimer > 0 && (
                  <div className="game-powerup-chip" style={{ '--chip-color': '#a855f7' } as React.CSSProperties}>
                    <span aria-hidden="true">🧲</span>
                    <span>MAGNET {hud.magnetTimer.toFixed(1)}s</span>
                    <span
                      className="game-powerup-chip-bar"
                      style={{ width: `${Math.min(100, (hud.magnetTimer / Math.max(1, hud.magnetMax)) * 100)}%` }}
                    />
                  </div>
                )}
                {hud.overdriveTimer > 0 && (
                  <div className="game-powerup-chip" style={{ '--chip-color': '#34d399' } as React.CSSProperties}>
                    <span aria-hidden="true">🔥</span>
                    <span>2× OVERDRIVE {hud.overdriveTimer.toFixed(1)}s</span>
                    <span
                      className="game-powerup-chip-bar"
                      style={{
                        width: `${Math.min(100, (hud.overdriveTimer / Math.max(1, hud.overdriveMax)) * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Landing / Loop / Sky-Rail / Powerup Feedback */}
            {feedback && (
              <div
                key={feedback.id}
                className="game-feedback-banner"
                style={{
                  color: feedback.color,
                  textShadow: `0 0 18px ${feedback.color}`,
                }}
              >
                {feedback.text}
              </div>
            )}

            {/* Victory Confetti */}
            {isGameOver && isVictory && (
              <div className="game-confetti-layer" aria-hidden="true">
                {CONFETTI_ITEMS.map((item) => (
                  <span
                    key={item.id}
                    className="game-confetti-piece"
                    style={{
                      left: `${item.leftPct}%`,
                      animationDuration: `${item.durationSec}s`,
                      animationDelay: `${item.delaySec}s`,
                    }}
                  >
                    {item.emoji}
                  </span>
                ))}
              </div>
            )}

            {/* Floating Mobile-Friendly Fullscreen Toggle Button */}
            <button
              type="button"
              className={`game-fullscreen-fab${isFullscreen ? ' is-active' : ''}`}
              onClick={toggleFullscreen}
              aria-pressed={isFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen'}
            >
              <span aria-hidden="true">{isFullscreen ? '✕' : '⛶'}</span>
              {isFullscreen ? <span className="game-fullscreen-fab-label">EXIT</span> : null}
            </button>

            {/* Start / Game Over Overlay */}
            {!isPlaying && (
              <div className="game-overlay-frost">
                {isGameOver && lastRunSummary ? (
                  <>
                    <div className={`game-over-card${isVictory ? ' victory' : ''}`}>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: '0.14em',
                          textTransform: 'uppercase',
                          color: lastRunSummary.wrecked
                            ? '#fb7185'
                            : isVictory
                              ? '#34d399'
                              : lastRunSummary.difficultyColor,
                          marginBottom: 4,
                        }}
                      >
                        {lastRunSummary.wrecked
                          ? `💥 HULL BREACHED · ${lastRunSummary.difficultyLabel.toUpperCase()}`
                          : isVictory
                            ? `✦ NEW ${lastRunSummary.difficultyLabel.toUpperCase()} RECORD ✦`
                            : `${lastRunSummary.difficultyLabel.toUpperCase()} RUN COMPLETE`}
                      </div>
                      <div
                        style={{
                          fontSize: 38,
                          fontWeight: 900,
                          fontFamily: "'Share Tech Mono', monospace",
                          color: lastRunSummary.wrecked ? '#fb7185' : isVictory ? '#34d399' : '#e0f2fe',
                          lineHeight: 1,
                          margin: '4px 0 6px',
                        }}
                      >
                        {lastRunSummary.wrecked ? '💥' : isVictory ? 'Hs' : 'Gp'}
                      </div>
                      <div
                        style={{
                          fontSize: 13.5,
                          fontWeight: 800,
                          color: lastRunSummary.wrecked ? '#fda4af' : isVictory ? '#6ee7b7' : '#22d3ee',
                          marginBottom: 14,
                        }}
                      >
                        {lastRunSummary.wrecked
                          ? 'WRECKED — SHIELDS DEPLETED'
                          : isVictory
                            ? '🏆 NEW HIGH SCORE!'
                            : 'TIME EXPIRED'}
                      </div>

                      <div className="game-over-stats">
                        <div className="game-over-stat-box">
                          <div className="game-hud-label">DIST</div>
                          <div className="game-over-stat-val">{lastRunSummary.finalDistance}m</div>
                        </div>
                        <div className="game-over-stat-box">
                          <div className="game-hud-label">SCORE</div>
                          <div className="game-over-stat-val">{lastRunSummary.finalScore}</div>
                        </div>
                        <div className="game-over-stat-box">
                          <div className="game-hud-label">
                            {lastRunSummary.hazardsSmashed > 0 ? 'LOOPS / SMASH' : 'LOOPS / ORBS'}
                          </div>
                          <div className="game-over-stat-val" style={{ color: '#fde047' }}>
                            {lastRunSummary.hazardsSmashed > 0
                              ? `${lastRunSummary.loopsCleared}🔄 · ${lastRunSummary.hazardsSmashed}💥`
                              : `${lastRunSummary.loopsCleared}🔄 · ${lastRunSummary.orbsCollected}`}
                          </div>
                        </div>
                      </div>

                      <div className="game-reward-banner">
                        <span>
                          ⚡ {lastRunSummary.pointsMult}× PTS{lastRunSummary.doublePointsApplied ? ' · 2× CHIP' : ''}
                        </span>
                        <span>+{lastRunSummary.pointsEarned.toLocaleString()} PTS</span>
                      </div>
                    </div>

                    {/* Quick Difficulty Switcher right on Game Over */}
                    <div className="game-diff-section" style={{ marginTop: 12, marginBottom: 4 }}>
                      <div className="game-diff-grid">
                        {DIFFICULTY_CATALOG.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            className={`game-diff-btn${store.selectedDifficulty === d.id ? ' is-selected' : ''}`}
                            style={{ '--diff-color': d.color } as React.CSSProperties}
                            onClick={() => handleSelectDifficulty(d.id)}
                          >
                            <span className="game-diff-name">{d.label}</span>
                            <span className="game-diff-mult">{d.badge}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="game-overlay-actions" style={{ marginTop: 10 }}>
                      <button type="button" className="game-btn-primary" onClick={startRide}>
                        ↻ Ride ({selectedDiffConfig.label})
                      </button>
                      <button type="button" className="game-btn-secondary" onClick={openStore}>
                        🛒 Store ({store.points.toLocaleString()} Pts)
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="game-title-neon">CHROME SPHERE RIDER</div>
                    <p className="game-intro-copy">
                      Whip through <strong>360° loops</strong>, jump onto magenta <strong>Sky-Rails</strong>, and smash
                      crimson hazards with <strong>Hyper Dash</strong> or <strong>Overdrive</strong>!
                    </p>

                    {/* Difficulty Level Selector */}
                    <div className="game-diff-section">
                      <div className="game-diff-grid" role="radiogroup" aria-label="Select difficulty">
                        {DIFFICULTY_CATALOG.map((d) => {
                          const selected = store.selectedDifficulty === d.id
                          return (
                            <button
                              key={d.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              className={`game-diff-btn${selected ? ' is-selected' : ''}`}
                              style={{ '--diff-color': d.color } as React.CSSProperties}
                              onClick={() => handleSelectDifficulty(d.id)}
                            >
                              <span className="game-diff-name">{d.label}</span>
                              <span className="game-diff-mult">{d.badge}</span>
                            </button>
                          )
                        })}
                      </div>
                      <div
                        className="game-diff-tagline"
                        style={{ '--diff-color': selectedDiffConfig.color } as React.CSSProperties}
                      >
                        <strong style={{ color: selectedDiffConfig.color }}>
                          {selectedDiffConfig.label.toUpperCase()}:
                        </strong>{' '}
                        {selectedDiffConfig.tagline}
                      </div>
                    </div>

                    <div className="game-powerup-legend" aria-label="Powerups on track">
                      {POWERUP_LIST.map((kind) => {
                        const meta = POWERUP_META[kind]
                        return (
                          <span
                            key={kind}
                            className="game-powerup-pill"
                            style={{ '--pill-color': meta.color } as React.CSSProperties}
                          >
                            <span aria-hidden="true">{meta.icon}</span>
                            <span>{meta.name}</span>
                          </span>
                        )
                      })}
                    </div>

                    {armedBoosterLabels.length > 0 && (
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#6ee7b7',
                          marginBottom: 10,
                          fontFamily: "'Share Tech Mono', monospace",
                        }}
                      >
                        ARMED: {armedBoosterLabels.map((b) => `${b.icon} ${b.name}`).join(' · ')}
                      </div>
                    )}

                    <div className="game-overlay-actions">
                      <button type="button" className="game-btn-primary" onClick={startRide}>
                        ▶ Begin {selectedDiffConfig.label}
                      </button>
                      <button type="button" className="game-btn-secondary" onClick={openStore}>
                        🛒 Store ({store.points.toLocaleString()} Pts)
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Flush Ergonomic Action Control Dock — RIGHT beneath the 3D viewport! */}
          <div className="momentumControlDock" role="group" aria-label="Game action controls">
            <div className="momentumControlDeckGrid">
              <button
                type="button"
                className={`game-pump-btn${hud.isPumping ? ' active' : ''}`}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                  setPumpActive(true)
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId)
                  }
                  setPumpActive(false)
                }}
                onPointerCancel={() => setPumpActive(false)}
                onLostPointerCapture={() => setPumpActive(false)}
              >
                {hud.isPumping ? '⚡ PUMPING' : '⚡ PUMP / DIVE'}
              </button>

              <button
                type="button"
                className="game-hop-btn"
                onPointerDown={(e) => {
                  e.preventDefault()
                  triggerHop()
                }}
                aria-label="Hop or double jump"
              >
                <span>🪽 {hud.grounded ? 'HOP' : 'AIR'}</span>
                <span className="game-charge-pill">×{hud.airJumpCharges}</span>
              </button>

              <button
                type="button"
                className={`game-dash-btn${hud.dashCharges > 0 && isPlaying ? ' is-ready' : ''}`}
                disabled={!isPlaying || hud.dashCharges <= 0}
                onPointerDown={(e) => {
                  e.preventDefault()
                  triggerDash()
                }}
                aria-label="Hyper dash"
              >
                <span>🚀 DASH</span>
                <span className="game-charge-pill">×{hud.dashCharges}</span>
              </button>
            </div>
            <div className="game-key-hint">
              <strong>Space / ↓</strong> Pump &amp; Dive · <strong>W / ↑</strong> Hop / Double Jump ·{' '}
              <strong>Shift / E / →</strong> Hyper Dash
            </div>
          </div>
        </section>

        {/* Right Sidebar (Desktop) / Compact Stats Below Controls (Mobile) */}
        <aside className="game-sidebar">
          <div className="game-hud-card">
            <div className="game-hud-card-top">
              <span style={{ fontSize: 10, fontWeight: 700, color: '#22d3ee' }}>Fm · 100</span>
              <span className="game-hud-label">MOMENTUM LAB</span>
            </div>

            <div className="game-combo-block">
              <div className="game-hud-label" style={{ marginBottom: 4 }}>
                {isFever ? '🔥 FLOW FEVER (1.25×)' : 'FLOW MULTIPLIER'}
              </div>
              <div className={`game-combo-value${hud.combo > 1 ? ' is-boosted' : ''}`}>×{hud.combo}</div>
            </div>

            <div className="game-stat-row">
              <div className="game-stat-col">
                <div className="game-hud-label">Distance</div>
                <div className="game-hud-value" style={{ color: '#22d3ee' }}>
                  {hud.distance}m
                </div>
              </div>
              <div className="game-stat-col">
                <div className="game-hud-label">Loops</div>
                <div className="game-hud-value" style={{ color: '#f472b6' }}>
                  {hud.loopsCleared}
                </div>
              </div>
              <div className="game-stat-col">
                <div className="game-hud-label">Score</div>
                <div className="game-hud-value">{hud.score}</div>
              </div>
            </div>
          </div>

          <div className="game-hud-card">
            <div className="game-hud-card-top">
              <span style={{ fontSize: 10, fontWeight: 700, color: selectedDiffConfig.color }}>
                {selectedDiffConfig.label.toUpperCase()} BEST · {currentDiffHighScore}
              </span>
              <span className="game-hud-label">ARMORY &amp; HAZARDS</span>
            </div>

            <div className="game-wallet-row">
              <div>
                <div className="game-hud-label" style={{ color: '#fde68a' }}>
                  STORE POINTS
                </div>
                <div className="game-wallet-pts">⚡ {store.points.toLocaleString()}</div>
              </div>
              <button
                type="button"
                className="game-wallet-store-btn"
                onClick={openStore}
                disabled={isPlaying}
              >
                {isPlaying ? 'IN RUN' : '🛒 STORE'}
              </button>
            </div>

            <div className="game-route-guide">
              <div className="game-route-guide-row">
                <span aria-hidden="true">🔴</span>
                <span>
                  <strong style={{ color: '#fb7185' }}>Laser Barriers &amp; Mines:</strong> Hop over, take Sky-Rails, or{' '}
                  <strong>SMASH</strong> with Dash / Overdrive!
                </span>
              </div>
              <div className="game-route-guide-row">
                <span aria-hidden="true">🔄</span>
                <span>
                  <strong style={{ color: '#22d3ee' }}>360° Loops:</strong> Build speed on Apex/Hypernova to whip
                  upside-down through golden orb rings.
                </span>
              </div>
              <div className="game-route-guide-row">
                <span aria-hidden="true">✨</span>
                <span>
                  <strong style={{ color: '#f472b6' }}>Sky-Rails:</strong> Double-jump up onto magenta expressways
                  for bonus powerups &amp; Sky Portals.
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Momentum Upgrade Store Modal */}
      <MomentumStoreModal
        open={isStoreOpen}
        store={store}
        onClose={() => setIsStoreOpen(false)}
        onBuyUpgrade={handleBuyUpgrade}
        onBuyBooster={handleBuyBooster}
        onToggleArmBooster={handleToggleArmBooster}
        onBuyOrEquipSkin={handleBuyOrEquipSkin}
      />
    </div>
  )
}
