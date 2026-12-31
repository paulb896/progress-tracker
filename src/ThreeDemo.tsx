import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import './barbellReactor/BarbellReactor.css'
import {
  BARBELL_SKINS,
  DIFF_STORAGE_KEY,
  ENABLED_STORAGE_KEY,
  LIFT_STYLES,
  PRESS_DIFFICULTIES,
  REACTOR_UPGRADES,
  getDifficultyConfig,
  getWeightForLevel,
  getZoneConfig,
  loadArmoryState,
  loadSavedStats,
  pickNextCenter,
  saveArmoryState,
  saveMiniGameStats,
  type BarbellArmoryState,
  type BarbellSkinId,
  type GameMode,
  type LiftStyle,
  type PressDifficulty,
  type ReactorUpgradeId,
  type SavedMiniGameStats,
} from './barbellReactor/barbellStore'
import { barbellAudio } from './barbellReactor/barbellAudio'
import {
  BarbellReactorScene,
  type AnimPhase,
  type BarbellLiveState,
} from './barbellReactor/BarbellReactorScene'

type FloatingPopup = {
  id: number
  text: string
  subtext?: string
  color: string
}

type BlitzSummary = {
  tonnageLbs: number
  reps: number
  pointsEarned: number
  isNewRecord: boolean
}

function canUseWebGL(): boolean {
  if (typeof window === 'undefined') return false
  const win = window as unknown as { __PROGRESS_TRACKER_SCENARIO_GIF__?: boolean }
  if (win.__PROGRESS_TRACKER_SCENARIO_GIF__) return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

class SceneErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true }
  }
  render() {
    if (this.state.hasError) return this.props.fallback
    return this.props.children
  }
}

const BarbellCanvas = React.memo(
  ({
    liveRef,
    liftStyle,
    weightLbs,
    skinId,
    isFullscreen,
    reducedMotion,
  }: {
    liveRef: React.MutableRefObject<BarbellLiveState>
    liftStyle: LiftStyle
    weightLbs: number
    skinId: BarbellSkinId
    isFullscreen: boolean
    reducedMotion: boolean
  }) => {
    return (
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0.65, 1.55, 3.3], fov: 42, near: 0.1, far: 40 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <BarbellReactorScene
          liveRef={liveRef}
          liftStyle={liftStyle}
          weightLbs={weightLbs}
          skinId={skinId}
          isFullscreen={isFullscreen}
          reducedMotion={reducedMotion}
        />
      </Canvas>
    )
  }
)

export function ThreeDemo({
  theme = 'dark',
  onOpenBeatGame,
}: {
  theme?: 'light' | 'dark'
  onOpenBeatGame?: () => void
}) {
  const [enabled, setEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(ENABLED_STORAGE_KEY)
      if (saved === 'false') return false
      if (saved === 'true') return true
    } catch {
      // Ignore storage access errors
    }
    return true
  })

  const [savedStats, setSavedStats] = useState<SavedMiniGameStats>(loadSavedStats)
  const [armory, setArmory] = useState<BarbellArmoryState>(loadArmoryState)
  const [liftStyle, setLiftStyle] = useState<LiftStyle>('ohp')
  const [gameMode, setGameMode] = useState<GameMode>('ladder')
  const [pressDifficulty, setPressDifficulty] = useState<PressDifficulty>(() => {
    try {
      const saved = window.localStorage.getItem(DIFF_STORAGE_KEY)
      if (saved === 'easy' || saved === 'normal' || saved === 'hard' || saved === 'elite') return saved
    } catch {
      // Ignore storage errors
    }
    return 'normal'
  })

  const [level, setLevel] = useState(0)
  const [streak, setStreak] = useState(0)
  const [zoneCenter, setZoneCenter] = useState(0.5)
  const [animPhase, setAnimPhase] = useState<AnimPhase>('READY')
  const [isLockedVisual, setIsLockedVisual] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isArmoryOpen, setIsArmoryOpen] = useState(false)
  const [armoryTab, setArmoryTab] = useState<'skins' | 'upgrades'>('skins')

  // Tactical ability HUD states
  const [chalkRepsLeft, setChalkRepsLeft] = useState(0)
  const [chalkCooldownReps, setChalkCooldownReps] = useState(0)
  const [overdriveCharge, setOverdriveCharge] = useState(0) // 0..100
  const [overdriveSecLeft, setOverdriveSecLeft] = useState(0)
  const [safetyPinsLeft, setSafetyPinsLeft] = useState(() => loadArmoryState().upgrades.safetyPins)

  // 30s Blitz Mode state
  const [blitzActive, setBlitzActive] = useState(false)
  const [blitzTimeLeft, setBlitzTimeLeft] = useState(30)
  const [blitzTonnage, setBlitzTonnage] = useState(0)
  const [blitzSummary, setBlitzSummary] = useState<BlitzSummary | null>(null)

  const [popups, setPopups] = useState<FloatingPopup[]>([])
  const [statusHint, setStatusHint] = useState('Press in the green/gold zone — amber triggers a 3D grind!')
  const [reducedMotion, setReducedMotion] = useState(false)
  const [webglReady] = useState<boolean>(() => canUseWebGL())

  const cardRef = useRef<HTMLDivElement | null>(null)
  const isNativeFsRef = useRef(false)
  const needleCarrierRef = useRef<HTMLDivElement | null>(null)
  const grindFillRef = useRef<HTMLDivElement | null>(null)
  const grindLabelRef = useRef<HTMLSpanElement | null>(null)
  const lastPointerPressRef = useRef(0)

  // Detect prefers-reduced-motion live
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  // Persist armory & audio mute
  useEffect(() => {
    saveArmoryState(armory)
  }, [armory])

  useEffect(() => {
    barbellAudio.setMuted(!soundEnabled)
  }, [soundEnabled])

  const weightLbs = getWeightForLevel(level)
  const overdriveMaxSec = 8 + armory.upgrades.reactorCore * 2
  const overdriveActive = overdriveSecLeft > 0
  const chalkActive = chalkRepsLeft > 0
  const zone = useMemo(
    () =>
      getZoneConfig(
        level,
        zoneCenter,
        pressDifficulty,
        chalkActive,
        armory.upgrades.liquidChalk,
        overdriveActive
      ),
    [level, zoneCenter, pressDifficulty, chalkActive, armory.upgrades.liquidChalk, overdriveActive]
  )
  const currentStyle = LIFT_STYLES.find((s) => s.id === liftStyle) ?? LIFT_STYLES[0]
  const currentDiff = getDifficultyConfig(pressDifficulty)
  const isOnFire = streak >= 3
  const isGrinding = animPhase === 'GRIND'
  const isMissed = animPhase === 'MISS'
  const isSaved = animPhase === 'SAVED'

  const canAffordArmory = useMemo(() => {
    const canBuyUpgrade = REACTOR_UPGRADES.some((u) => {
      const lv = armory.upgrades[u.id]
      return lv < u.maxLevel && armory.points >= u.costs[lv]
    })
    const canBuySkin = BARBELL_SKINS.some(
      (s) => !armory.unlockedSkins.includes(s.id) && armory.points >= s.cost
    )
    return canBuyUpgrade || canBuySkin
  }, [armory.points, armory.unlockedSkins, armory.upgrades])

  // Live 60fps simulation ref shared directly with Three.js BarbellReactorScene (zero React re-renders per frame!)
  const liveRef = useRef<BarbellLiveState>({
    phase: 'READY',
    liftHeight: 0,
    needlePos: 0.5,
    weightLbs: 135,
    streak: 0,
    grindShake: 0,
    overdriveTimer: 0,
    overdriveMax: 8,
    chalkRepsLeft: 0,
    safetyPinsLeft: armory.upgrades.safetyPins,
    lastHitPerfect: false,
    whipPos: 0.008,
    whipVel: 0,
    plateRattle: 0,
    fxQueue: [],
  })

  // Internal engine ref for 60fps timing, grind physics & blitz clock
  const engineRef = useRef({
    phase: 'READY' as AnimPhase,
    animTime: 0,
    grindHeight: 0.48,
    needlePhase: 0,
    needlePos: 0.5,
    level: 0,
    streak: 0,
    zoneCenter: 0.5,
    pendingNextLevel: 0,
    difficulty: pressDifficulty,
    bestPrLbs: savedStats.bestPrLbs,
    bestBlitzLbs: armory.bestBlitzLbs,
    chalkRepsLeft: 0,
    chalkCooldownReps: 0,
    overdriveCharge: 0,
    overdriveTimer: 0,
    overdriveMax: 8 + armory.upgrades.reactorCore * 2,
    safetyPinsLeft: armory.upgrades.safetyPins,
    upgrades: armory.upgrades,
    gameMode: 'ladder' as GameMode,
    blitzActive: false,
    blitzTimeLeft: 30,
    blitzTonnage: 0,
    blitzReps: 0,
    blitzPoints: 0,
    hudClockAccum: 0,
    armoryOpen: false,
  })

  useEffect(() => {
    const eng = engineRef.current
    eng.difficulty = pressDifficulty
    eng.bestPrLbs = savedStats.bestPrLbs
    eng.bestBlitzLbs = armory.bestBlitzLbs
    eng.upgrades = armory.upgrades
    eng.overdriveMax = 8 + armory.upgrades.reactorCore * 2
    eng.gameMode = gameMode
    eng.armoryOpen = isArmoryOpen
    liveRef.current.overdriveMax = eng.overdriveMax
    liveRef.current.weightLbs = getWeightForLevel(eng.level)
  }, [pressDifficulty, savedStats.bestPrLbs, armory.bestBlitzLbs, armory.upgrades, gameMode, isArmoryOpen])

  const popupIdRef = useRef(1)
  const spawnPopup = useCallback((text: string, color: string, subtext?: string) => {
    const id = popupIdRef.current++
    setPopups((prev) => [...prev.slice(-2), { id, text, subtext, color }])
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id))
    }, 950)
  }, [])

  const persistStats = useCallback((updater: (prev: SavedMiniGameStats) => SavedMiniGameStats) => {
    setSavedStats((prev) => {
      const next = updater(prev)
      saveMiniGameStats(next)
      return next
    })
  }, [])

  const toggleEnabled = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(ENABLED_STORAGE_KEY, String(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }, [])

  const completeLift = useCallback(
    (kind: 'perfect' | 'clean' | 'clutch') => {
      const eng = engineRef.current
      const live = liveRef.current
      const currentWeight = getWeightForLevel(eng.level)
      const cfg = getZoneConfig(
        eng.level,
        eng.zoneCenter,
        eng.difficulty,
        eng.chalkRepsLeft > 0,
        eng.upgrades.liquidChalk,
        eng.overdriveTimer > 0
      )
      const isPerfect = kind === 'perfect'
      const nextStreak = eng.streak + 1
      const nextLevel = Math.min(18, eng.level + 1)

      // Consume chalk charge or recharge cooldown
      if (eng.chalkRepsLeft > 0) {
        eng.chalkRepsLeft -= 1
        setChalkRepsLeft(eng.chalkRepsLeft)
        live.chalkRepsLeft = eng.chalkRepsLeft
      } else if (eng.chalkCooldownReps > 0) {
        eng.chalkCooldownReps -= 1
        setChalkCooldownReps(eng.chalkCooldownReps)
      }

      // Charge Reactor Overdrive meter if not currently active
      if (eng.overdriveTimer <= 0) {
        const chargeScale = 1 + eng.upgrades.reactorCore * 0.2
        const gain = (isPerfect ? 36 : kind === 'clutch' ? 28 : 22) * chargeScale
        eng.overdriveCharge = Math.min(100, eng.overdriveCharge + gain)
        setOverdriveCharge(Math.round(eng.overdriveCharge))
      }

      // Award Iron Points!
      const basePts =
        Math.round((12 + eng.level * 4 + nextStreak * 2) * (isPerfect ? 1.8 : kind === 'clutch' ? 1.45 : 1.0))
      const ptsEarned = Math.max(8, Math.round(basePts * cfg.pointsMult))

      setArmory((prev) => ({
        ...prev,
        points: prev.points + ptsEarned,
        totalReps: prev.totalReps + 1,
      }))

      // Blitz Mode tracking
      if (eng.gameMode === 'blitz' && eng.blitzActive) {
        eng.blitzTonnage += currentWeight
        eng.blitzReps += 1
        eng.blitzPoints += ptsEarned
        if (isPerfect) {
          eng.blitzTimeLeft = Math.min(35, eng.blitzTimeLeft + 2.0)
          setBlitzTimeLeft(Number(eng.blitzTimeLeft.toFixed(1)))
        }
        setBlitzTonnage(eng.blitzTonnage)
      }

      eng.streak = nextStreak
      eng.pendingNextLevel = nextLevel
      eng.phase = 'HIT'
      eng.animTime = kind === 'clutch' ? 0.16 : 0
      live.phase = 'HIT'
      live.streak = nextStreak
      live.lastHitPerfect = isPerfect

      setStreak(nextStreak)
      setAnimPhase('HIT')
      setIsLockedVisual(true)

      const isNewPr = currentWeight > eng.bestPrLbs
      persistStats((prev) => ({
        bestPrLbs: Math.max(prev.bestPrLbs, currentWeight),
        bestStreak: Math.max(prev.bestStreak, nextStreak),
      }))

      if (isNewPr) {
        live.fxQueue.push({ type: 'pr' })
        barbellAudio.playPerfectLockout(nextStreak, true)
        spawnPopup(
          `NEW PR! ${currentWeight} LBS 🏆`,
          '#fde047',
          `+${ptsEarned} PTS • ${kind === 'clutch' ? 'CLUTCH GRIND!' : isPerfect ? 'PERFECT!' : 'LOCKED OUT!'}`
        )
        setStatusHint(`NEW PR! Crushed ${currentWeight} lbs (+${ptsEarned} PTS)!`)
      } else if (kind === 'clutch') {
        live.fxQueue.push({ type: 'perfect' })
        barbellAudio.playPerfectLockout(nextStreak, false)
        spawnPopup('CLUTCH SAVE! 🔥', '#fbbf24', `${currentWeight} lbs • +${ptsEarned} PTS`)
        setStatusHint(`Clutch grind save at ${currentWeight} lbs!`)
      } else if (isPerfect) {
        live.fxQueue.push({ type: 'perfect' })
        barbellAudio.playPerfectLockout(nextStreak, false)
        const timeNote = eng.gameMode === 'blitz' && eng.blitzActive ? ' • +2.0s' : ''
        spawnPopup('PERFECT LOCKOUT! ⚡', '#fbbf24', `+${ptsEarned} PTS • ${nextStreak}×${timeNote}`)
        setStatusHint(`PERFECT! Explosive ${currentWeight} lbs lockout!`)
      } else {
        live.fxQueue.push({ type: 'clean' })
        barbellAudio.playCleanLockout(nextStreak)
        spawnPopup('CLEAN REP! 💪', '#2dd4bf', `${currentWeight} lbs • +${ptsEarned} PTS`)
        setStatusHint(`Clean rep at ${currentWeight} lbs — loading ${getWeightForLevel(nextLevel)} lbs!`)
      }
    },
    [persistStats, spawnPopup]
  )

  const failLift = useCallback(
    (reason: string) => {
      const eng = engineRef.current
      const live = liveRef.current
      const currentWeight = getWeightForLevel(eng.level)

      // Check Reactor Safety Pins Auto-Catch Upgrade (PR Ladder mode)
      if (eng.gameMode === 'ladder' && eng.safetyPinsLeft > 0) {
        eng.safetyPinsLeft -= 1
        setSafetyPinsLeft(eng.safetyPinsLeft)
        live.safetyPinsLeft = eng.safetyPinsLeft
        eng.phase = 'SAVED'
        eng.animTime = 0
        live.phase = 'SAVED'
        live.fxQueue.push({ type: 'saved' })
        setAnimPhase('SAVED')
        setIsLockedVisual(false)
        spawnPopup('SAFETY PINS CATCH! 🛡️', '#38bdf8', `Streak & ${currentWeight} lbs preserved!`)
        setStatusHint(`Safety pins caught ${currentWeight} lbs! ${eng.safetyPinsLeft} pin${eng.safetyPinsLeft === 1 ? '' : 's'} left.`)
        barbellAudio.playSpotterSave()
        return
      }

      eng.streak = 0
      eng.phase = 'MISS'
      eng.animTime = 0
      live.phase = 'MISS'
      live.streak = 0
      live.lastHitPerfect = false
      live.fxQueue.push({ type: 'miss' })

      if (eng.gameMode === 'blitz' && eng.blitzActive) {
        eng.blitzTimeLeft = Math.max(0.1, eng.blitzTimeLeft - 2.0)
        setBlitzTimeLeft(Number(eng.blitzTimeLeft.toFixed(1)))
      }

      setStreak(0)
      setAnimPhase('MISS')
      setIsLockedVisual(false)
      spawnPopup(
        'BAR DROPPED!',
        '#fb7185',
        eng.gameMode === 'blitz' ? `${reason} • -2.0s` : `${reason} ${currentWeight} lbs`
      )
      setStatusHint(
        eng.gameMode === 'blitz'
          ? `${reason} ${currentWeight} lbs (-2.0s)! Keep moving!`
          : `${reason} ${currentWeight} lbs — resetting to 135 lbs!`
      )
      barbellAudio.playMissDrop(currentWeight)
    },
    [spawnPopup]
  )

  const adjustLevel = useCallback((delta: number) => {
    barbellAudio.init()
    const eng = engineRef.current
    if (eng.phase !== 'READY' || (eng.gameMode === 'blitz' && eng.blitzActive)) return
    const next = Math.max(0, Math.min(15, eng.level + delta))
    if (next === eng.level) return
    eng.level = next
    eng.zoneCenter = pickNextCenter(next)
    const nextW = getWeightForLevel(next)
    liveRef.current.weightLbs = nextW
    liveRef.current.fxQueue.push({ type: 'plate' })
    setLevel(next)
    setZoneCenter(eng.zoneCenter)
    setStatusHint(`Loaded ${nextW} lbs — dial in the green/gold sweet spot!`)
    barbellAudio.playPlateLoad(nextW >= 315)
  }, [])

  const triggerChalk = useCallback(() => {
    barbellAudio.init()
    const eng = engineRef.current
    if (eng.chalkRepsLeft > 0 || eng.chalkCooldownReps > 0) return
    const reps = 2 + eng.upgrades.liquidChalk
    eng.chalkRepsLeft = reps
    eng.chalkCooldownReps = 2
    liveRef.current.chalkRepsLeft = reps
    liveRef.current.fxQueue.push({ type: 'chalk' })
    setChalkRepsLeft(reps)
    setChalkCooldownReps(2)
    barbellAudio.playChalkClap()
    spawnPopup('CHALKED UP! ☁️', '#f8fafc', `Wider sweet spot for ${reps} reps`)
    setStatusHint(`Chalk active! Sweet spot widened for your next ${reps} reps!`)
  }, [spawnPopup])

  const triggerOverdrive = useCallback(() => {
    barbellAudio.init()
    const eng = engineRef.current
    if (eng.overdriveCharge < 100 || eng.overdriveTimer > 0) return
    const dur = 8 + eng.upgrades.reactorCore * 2
    eng.overdriveCharge = 0
    eng.overdriveTimer = dur
    eng.overdriveMax = dur
    liveRef.current.overdriveTimer = dur
    liveRef.current.overdriveMax = dur
    liveRef.current.fxQueue.push({ type: 'overdrive' })
    setOverdriveCharge(0)
    setOverdriveSecLeft(dur)
    barbellAudio.playOverdriveIgnite()
    spawnPopup('REACTOR OVERDRIVE! 🔥', '#34d399', `${dur}s Focus Slow-Mo • 2× PTS`)
    setStatusHint(`OVERDRIVE ACTIVE (${dur}s): Bullet-time gauge + 2× Iron Points!`)
  }, [spawnPopup])

  const startBlitzRun = useCallback(() => {
    barbellAudio.init()
    const eng = engineRef.current
    eng.gameMode = 'blitz'
    eng.blitzActive = true
    eng.blitzTimeLeft = 30
    eng.blitzTonnage = 0
    eng.blitzReps = 0
    eng.blitzPoints = 0
    eng.level = 0
    eng.streak = 0
    eng.zoneCenter = 0.5
    eng.phase = 'READY'
    eng.animTime = 0
    liveRef.current.phase = 'READY'
    liveRef.current.liftHeight = 0
    liveRef.current.weightLbs = getWeightForLevel(0)
    liveRef.current.streak = 0
    liveRef.current.fxQueue.push({ type: 'overdrive' })

    setGameMode('blitz')
    setBlitzActive(true)
    setBlitzSummary(null)
    setBlitzTimeLeft(30)
    setBlitzTonnage(0)
    setLevel(0)
    setStreak(0)
    setZoneCenter(0.5)
    setAnimPhase('READY')
    setIsLockedVisual(false)
    setStatusHint('30s BLITZ LIVE! Hit Perfect for +2s bonus time!')
    barbellAudio.playOverdriveIgnite()
  }, [])

  const switchMode = useCallback((nextMode: GameMode) => {
    barbellAudio.init()
    const eng = engineRef.current
    eng.gameMode = nextMode
    eng.blitzActive = false
    eng.phase = 'READY'
    eng.animTime = 0
    eng.level = 0
    eng.streak = 0
    eng.zoneCenter = 0.5
    eng.safetyPinsLeft = eng.upgrades.safetyPins
    liveRef.current.phase = 'READY'
    liveRef.current.liftHeight = 0
    liveRef.current.weightLbs = getWeightForLevel(0)
    liveRef.current.streak = 0
    liveRef.current.safetyPinsLeft = eng.safetyPinsLeft

    setGameMode(nextMode)
    setBlitzActive(false)
    setBlitzSummary(null)
    setBlitzTimeLeft(30)
    setBlitzTonnage(0)
    setLevel(0)
    setStreak(0)
    setZoneCenter(0.5)
    setAnimPhase('READY')
    setIsLockedVisual(false)
    setSafetyPinsLeft(eng.safetyPinsLeft)
    setStatusHint(
      nextMode === 'blitz'
        ? '30s Blitz Mode — tap START BLITZ to rack up max tonnage!'
        : 'PR Ladder — press in the green/gold zone, amber triggers a grind!'
    )
  }, [])

  // =========================================================================
  // 60FPS Simulation & Compositor-Accelerated Gauge Loop (zero React churn!)
  // =========================================================================
  useEffect(() => {
    if (!enabled) return
    let rafId = 0
    let lastTime = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now
      const eng = engineRef.current
      const live = liveRef.current

      if (eng.armoryOpen) {
        rafId = window.requestAnimationFrame(tick)
        return
      }

      // Overdrive countdown
      if (eng.overdriveTimer > 0) {
        eng.overdriveTimer = Math.max(0, eng.overdriveTimer - dt)
        live.overdriveTimer = eng.overdriveTimer
      }

      // 30s Blitz Countdown
      if (eng.gameMode === 'blitz' && eng.blitzActive) {
        eng.blitzTimeLeft = Math.max(0, eng.blitzTimeLeft - dt)
        if (eng.blitzTimeLeft <= 0) {
          eng.blitzActive = false
          eng.phase = 'READY'
          live.phase = 'READY'
          live.liftHeight = 0
          const isNewBlitzPr = eng.blitzTonnage > eng.bestBlitzLbs
          if (isNewBlitzPr) {
            setArmory((prev) => ({ ...prev, bestBlitzLbs: Math.max(prev.bestBlitzLbs, eng.blitzTonnage) }))
          }
          setBlitzActive(false)
          setBlitzTimeLeft(0)
          setAnimPhase('READY')
          setBlitzSummary({
            tonnageLbs: eng.blitzTonnage,
            reps: eng.blitzReps,
            pointsEarned: eng.blitzPoints,
            isNewRecord: isNewBlitzPr && eng.blitzTonnage > 0,
          })
          barbellAudio.playPerfectLockout(5, isNewBlitzPr)
        }
      }

      // Periodic 10Hz HUD timer sync (for Blitz & Overdrive timers only)
      eng.hudClockAccum += dt
      if (eng.hudClockAccum >= 0.1) {
        eng.hudClockAccum = 0
        if (eng.overdriveTimer > 0) {
          setOverdriveSecLeft(Math.ceil(eng.overdriveTimer))
        } else {
          setOverdriveSecLeft((prev) => (prev !== 0 ? 0 : prev))
        }
        if (eng.gameMode === 'blitz' && eng.blitzActive) {
          setBlitzTimeLeft(Number(eng.blitzTimeLeft.toFixed(1)))
        }
      }

      const cfg = getZoneConfig(
        eng.level,
        eng.zoneCenter,
        eng.difficulty,
        eng.chalkRepsLeft > 0,
        eng.upgrades.liquidChalk,
        eng.overdriveTimer > 0
      )

      if (eng.phase === 'READY') {
        // Variable cadence modulation on Hard / Elite makes high weights genuinely exhilarating!
        const speedMod = 1 + cfg.tempoSurge * Math.sin(eng.needlePhase * 1.85)
        eng.needlePhase += dt * cfg.speed * speedMod
        eng.needlePos = (Math.sin(eng.needlePhase) + 1) * 0.5
        live.needlePos = eng.needlePos
        live.liftHeight = 0

        if (needleCarrierRef.current) {
          needleCarrierRef.current.style.transform = `translate3d(${(eng.needlePos * 100).toFixed(3)}%, 0, 0)`
          const zName =
            eng.needlePos >= cfg.perfectStart && eng.needlePos <= cfg.perfectEnd
              ? 'perfect'
              : eng.needlePos >= cfg.goodStart && eng.needlePos <= cfg.goodEnd
                ? 'good'
                : eng.needlePos >= cfg.grindStart && eng.needlePos <= cfg.grindEnd
                  ? 'grind'
                  : 'miss'
          if (needleCarrierRef.current.dataset.zone !== zName) {
            needleCarrierRef.current.dataset.zone = zName
          }
        }
      } else if (eng.phase === 'GRIND') {
        const gravity = Math.min(0.68, (0.31 + eng.level * 0.024) * cfg.gravityMult)
        eng.grindHeight = Math.max(0, eng.grindHeight - gravity * dt)
        live.liftHeight = eng.grindHeight
        live.grindShake = 1.0

        if (grindFillRef.current) {
          grindFillRef.current.style.transform = `scaleX(${eng.grindHeight.toFixed(4)})`
        }
        if (grindLabelRef.current) {
          grindLabelRef.current.textContent = `🔥 TAP FAST! ${Math.round(eng.grindHeight * 100)}%`
        }

        if (eng.grindHeight <= 0.03) {
          failLift('Dropped')
        }
      } else if (eng.phase === 'HIT') {
        eng.animTime += dt
        if (eng.animTime < 0.22) {
          const t = eng.animTime / 0.22
          live.liftHeight = 1 - Math.pow(1 - t, 3)
        } else if (eng.animTime < 0.58) {
          live.liftHeight = 1
        } else if (eng.animTime < 0.74) {
          const t = (eng.animTime - 0.58) / 0.16
          live.liftHeight = 1 - t
        } else {
          const nextLvl = eng.pendingNextLevel
          const nextCenter = pickNextCenter(nextLvl)
          eng.level = nextLvl
          eng.zoneCenter = nextCenter
          eng.phase = 'READY'
          eng.animTime = 0
          live.phase = 'READY'
          live.liftHeight = 0
          live.weightLbs = getWeightForLevel(nextLvl)
          setLevel(nextLvl)
          setZoneCenter(nextCenter)
          setAnimPhase('READY')
          setIsLockedVisual(false)
          setStatusHint(`Next up: ${getWeightForLevel(nextLvl)} lbs — lock in the sweet spot!`)
        }
      } else if (eng.phase === 'SAVED') {
        eng.animTime += dt
        if (eng.animTime < 0.16) {
          live.liftHeight = (eng.animTime / 0.16) * 0.22
        } else if (eng.animTime < 0.36) {
          live.liftHeight = 0.22 * (1 - (eng.animTime - 0.16) / 0.2)
        } else if (eng.animTime < 0.54) {
          live.liftHeight = 0
        } else {
          eng.phase = 'READY'
          eng.animTime = 0
          live.phase = 'READY'
          live.liftHeight = 0
          setAnimPhase('READY')
          setStatusHint(`Saved! Re-attempting ${getWeightForLevel(eng.level)} lbs!`)
        }
      } else if (eng.phase === 'MISS') {
        eng.animTime += dt
        if (eng.animTime < 0.13) {
          live.liftHeight = (eng.animTime / 0.13) * 0.26
        } else if (eng.animTime < 0.32) {
          const t = (eng.animTime - 0.13) / 0.19
          live.liftHeight = 0.26 * (1 - t * t)
        } else if (eng.animTime < 0.56) {
          live.liftHeight = 0
        } else {
          const nextLvl = eng.gameMode === 'blitz' ? Math.max(0, eng.level - 1) : 0
          eng.level = nextLvl
          eng.zoneCenter = nextLvl === 0 ? 0.5 : pickNextCenter(nextLvl)
          eng.phase = 'READY'
          eng.animTime = 0
          if (eng.gameMode === 'ladder') {
            eng.safetyPinsLeft = eng.upgrades.safetyPins
            setSafetyPinsLeft(eng.safetyPinsLeft)
            live.safetyPinsLeft = eng.safetyPinsLeft
          }
          live.phase = 'READY'
          live.liftHeight = 0
          live.weightLbs = getWeightForLevel(nextLvl)
          setLevel(nextLvl)
          setZoneCenter(eng.zoneCenter)
          setAnimPhase('READY')
          setStatusHint(`Loaded ${getWeightForLevel(nextLvl)} lbs. Time the green/gold zone!`)
        }
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [enabled, failLift])

  const handlePress = useCallback(() => {
    if (!enabled || isArmoryOpen) return
    barbellAudio.init()
    const eng = engineRef.current
    const live = liveRef.current

    if (eng.gameMode === 'blitz' && !eng.blitzActive) {
      startBlitzRun()
      return
    }

    // Active GRIND battle: rapid taps push past sticking point!
    if (eng.phase === 'GRIND') {
      const cfg = getZoneConfig(
        eng.level,
        eng.zoneCenter,
        eng.difficulty,
        eng.chalkRepsLeft > 0,
        eng.upgrades.liquidChalk,
        eng.overdriveTimer > 0
      )
      const torqueBonus = 1 + eng.upgrades.knurlTorque * 0.14
      const tapPower = Math.max(0.11, (0.205 - eng.level * 0.0055) * cfg.tapMult * torqueBonus)
      eng.grindHeight = Math.min(1, eng.grindHeight + tapPower)
      live.liftHeight = eng.grindHeight
      live.fxQueue.push({ type: 'grind-tap' })
      barbellAudio.playGrindTap(eng.grindHeight)

      if (eng.grindHeight >= 0.96) {
        completeLift('clutch')
      }
      return
    }

    if (eng.phase !== 'READY') return

    const cfg = getZoneConfig(
      eng.level,
      eng.zoneCenter,
      eng.difficulty,
      eng.chalkRepsLeft > 0,
      eng.upgrades.liquidChalk,
      eng.overdriveTimer > 0
    )
    const pos = eng.needlePos

    const isPerfect = pos >= cfg.perfectStart && pos <= cfg.perfectEnd
    const isGood = pos >= cfg.goodStart && pos <= cfg.goodEnd
    const isGrind = pos >= cfg.grindStart && pos <= cfg.grindEnd

    if (isPerfect) {
      completeLift('perfect')
    } else if (isGood) {
      completeLift('clean')
    } else if (isGrind) {
      eng.phase = 'GRIND'
      eng.grindHeight = 0.45
      live.phase = 'GRIND'
      live.liftHeight = 0.45
      live.fxQueue.push({ type: 'grind-tap' })
      setAnimPhase('GRIND')
      spawnPopup('STICKING POINT!', '#f59e0b', 'TAP FAST TO GRIND OUT!')
      setStatusHint('GRIND IT OUT! Mash PRESS or Space rapidly!')
      barbellAudio.playGrindTap(0.45)
    } else {
      failLift('Stalled at')
    }
  }, [completeLift, enabled, failLift, isArmoryOpen, spawnPopup, startBlitzRun])

  // Zero-latency touch/mouse press with click deduplication (preserves keyboard Enter/Space clicks)
  const handleFastPointerPress = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement)?.closest('button')) return
      if (e.button !== 0 && e.pointerType === 'mouse') return
      lastPointerPressRef.current = performance.now()
      handlePress()
    },
    [handlePress]
  )

  const handleActionPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      e.preventDefault()
      lastPointerPressRef.current = performance.now()
      handlePress()
    },
    [handlePress]
  )

  const handleActionClick = useCallback(() => {
    if (performance.now() - lastPointerPressRef.current < 320) return
    handlePress()
  }, [handlePress])

  // =========================================================================
  // Immersive Fullscreen Mode (Native Fullscreen API + CSS dvh fallback)
  // =========================================================================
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
    const el = cardRef.current as (HTMLDivElement & {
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
      const activeNative = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
      if (activeNative) {
        isNativeFsRef.current = true
        setIsFullscreen(true)
      } else if (isNativeFsRef.current) {
        isNativeFsRef.current = false
        setIsFullscreen(false)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isArmoryOpen) {
          setIsArmoryOpen(false)
        } else if (isFullscreen) {
          exitFullscreen()
        }
      } else if (isFullscreen && !isArmoryOpen) {
        if (e.code === 'Space' && !e.repeat) {
          e.preventDefault()
          handlePress()
        } else if (e.code === 'KeyC' && !e.repeat) {
          triggerChalk()
        } else if (e.code === 'KeyE' && !e.repeat) {
          triggerOverdrive()
        } else if (e.code === 'ArrowUp' && !e.repeat) {
          e.preventDefault()
          adjustLevel(1)
        } else if (e.code === 'ArrowDown' && !e.repeat) {
          e.preventDefault()
          adjustLevel(-1)
        }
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
  }, [adjustLevel, exitFullscreen, handlePress, isArmoryOpen, isFullscreen, triggerChalk, triggerOverdrive])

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

  // Armory handlers
  const handleBuyOrEquipSkin = useCallback((id: BarbellSkinId) => {
    barbellAudio.init()
    const def = BARBELL_SKINS.find((s) => s.id === id)
    if (!def) return
    setArmory((prev) => {
      if (prev.unlockedSkins.includes(id)) {
        barbellAudio.playPlateLoad(false)
        return { ...prev, equippedSkin: id }
      }
      if (prev.points < def.cost) return prev
      barbellAudio.playPurchase()
      return {
        ...prev,
        points: prev.points - def.cost,
        unlockedSkins: [...prev.unlockedSkins, id],
        equippedSkin: id,
      }
    })
  }, [])

  const handleBuyUpgrade = useCallback((id: ReactorUpgradeId) => {
    barbellAudio.init()
    const def = REACTOR_UPGRADES.find((u) => u.id === id)
    if (!def) return
    setArmory((prev) => {
      const lv = prev.upgrades[id]
      if (lv >= def.maxLevel) return prev
      const cost = def.costs[lv]
      if (prev.points < cost) return prev
      barbellAudio.playPurchase()
      const nextLv = lv + 1
      if (id === 'safetyPins') {
        engineRef.current.safetyPinsLeft = nextLv
        liveRef.current.safetyPinsLeft = nextLv
        setSafetyPinsLeft(nextLv)
      }
      return {
        ...prev,
        points: prev.points - cost,
        upgrades: { ...prev.upgrades, [id]: nextLv },
      }
    })
  }, [])

  if (!enabled) {
    return (
      <div className="miniGameShell miniGameShell--disabled" data-theme={theme}>
        <div className="miniGameDisabledCard">
          <div className="miniGameDisabledBadge">
            <span className="miniGameDot miniGameDot--paused" aria-hidden="true" />
            3D LIFT MINI-GAME • STANDBY
          </div>
          <div className="miniGameDisabledTitle">Barbell Reactor Mini-Game Paused</div>
          <p className="miniGameDisabledText">
            Enable the 3D Olympic lifting challenge to flex calibrated steel, grind out heavy sticking points, unlock barbell finishes, and climb the PR ladder.
          </p>
          {savedStats.bestPrLbs > 0 || armory.points > 0 ? (
            <div className="miniGameSavedStats">
              <span>Best PR: {savedStats.bestPrLbs} lbs</span>
              <span>•</span>
              <span>Streak: {savedStats.bestStreak}×</span>
              <span>•</span>
              <span>{armory.points.toLocaleString()} PTS</span>
            </div>
          ) : null}
          <button
            type="button"
            className="button primary miniGameToggleBtn"
            onClick={toggleEnabled}
          >
            Enable Mini-Game
          </button>
        </div>
      </div>
    )
  }

  const fallbackArena = (
    <div className="brFallbackArena" aria-hidden="true">
      <div className="brFallbackBar" />
      <span className="brFallbackCaption">
        {currentStyle.fullName.toUpperCase()} • {weightLbs} LBS
      </span>
    </div>
  )

  const chalkReady = chalkRepsLeft === 0 && chalkCooldownReps === 0
  const overdriveReady = overdriveCharge >= 100 && !overdriveActive

  return (
    <div className="brShell" data-theme={theme}>
      <div
        ref={cardRef}
        className={`brCard${isFullscreen ? ' is-fullscreen' : ''}${
          overdriveActive
            ? ' is-overdrive'
            : isGrinding
              ? ' is-grinding'
              : isOnFire
                ? ' is-fire'
                : isMissed
                  ? ' is-miss'
                  : ''
        }`}
        onKeyDown={(e) => {
          if (isArmoryOpen || isFullscreen) return
          if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') {
            e.preventDefault()
            adjustLevel(1)
          } else if (e.key === 'ArrowDown' || e.key === '-') {
            e.preventDefault()
            adjustLevel(-1)
          } else if (e.key === 'c' || e.key === 'C') {
            triggerChalk()
          } else if (e.key === 'e' || e.key === 'E') {
            triggerOverdrive()
          }
        }}
      >
        {/* Top Bar */}
        <div className="brHeader">
          <div className="brTitleGroup">
            <span className="brEyebrow">
              <span className="miniGameDot" aria-hidden="true" />
              BARBELL REACTOR • 3D LAB
            </span>
            <span className="brTitle">Iron Press Mini-Game</span>
          </div>

          <div className="brHeaderActions">
            <button
              type="button"
              className={`brPtsBtn${canAffordArmory ? ' has-upgrade' : ''}`}
              onClick={() => {
                barbellAudio.init()
                setIsArmoryOpen((o) => !o)
              }}
              title="Open Barbell Reactor Armory (Skins & Upgrades)"
            >
              <span aria-hidden="true">⚙️</span>
              <span>{armory.points.toLocaleString()} PTS</span>
              {canAffordArmory && <span className="brBadgeDot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={`brIconBtn${soundEnabled ? ' is-active' : ''}`}
              onClick={() => {
                barbellAudio.init()
                setSoundEnabled((s) => !s)
              }}
              aria-label={soundEnabled ? 'Mute mini-game sound effects' : 'Enable mini-game sound effects'}
              title={soundEnabled ? 'SFX On' : 'SFX Muted'}
            >
              <span aria-hidden="true">{soundEnabled ? '🔊' : '🔇'}</span>
            </button>
            {!isFullscreen && (
              <button
                type="button"
                className="brDisableBtn"
                onClick={toggleEnabled}
                title="Disable Barbell Reactor mini-game"
              >
                Disable Mini-Game
              </button>
            )}
          </div>
        </div>

        {/* Lift Style, Game Mode & 4-Tier Difficulty Controls */}
        <div className="brControlsStrip">
          <div className="brControlRow">
            <div className="brSegmented" role="tablist" aria-label="Select lift style">
              {LIFT_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={liftStyle === s.id}
                  className={`brSegBtn${liftStyle === s.id ? ' is-active' : ''}`}
                  onClick={() => {
                    barbellAudio.init()
                    setLiftStyle(s.id)
                    barbellAudio.playPlateLoad(false)
                    setStatusHint(`Staged ${s.fullName} — lock in the green/gold zone!`)
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`brModeToggleBtn${gameMode === 'blitz' ? ' is-active' : ''}`}
              onClick={() => switchMode(gameMode === 'ladder' ? 'blitz' : 'ladder')}
              title="Toggle between PR Ladder and 30s Tonnage Blitz"
            >
              {gameMode === 'blitz' ? '⏱ 30s BLITZ' : '🏆 LADDER'}
            </button>
          </div>

          <div className="brSegmented" role="radiogroup" aria-label="Select mini-game difficulty">
            {PRESS_DIFFICULTIES.map((d) => (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={pressDifficulty === d.id}
                className={`brSegBtn brDiffBtn${pressDifficulty === d.id ? ' is-active' : ''}`}
                style={{ '--diff-color': d.color } as React.CSSProperties}
                onClick={() => {
                  setPressDifficulty(d.id)
                  try {
                    window.localStorage.setItem(DIFF_STORAGE_KEY, d.id)
                  } catch {
                    // Ignore storage errors
                  }
                  setStatusHint(`${d.label} (${d.badge}): ${d.tagline}`)
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3D Interactive Arena + Docked Precision Gauge */}
        <div
          className={`brStageFrame${isLockedVisual ? ' is-lockout' : ''}${
            overdriveActive ? ' is-overdrive' : ''
          }${isGrinding ? ' is-grinding' : ''}${isMissed ? ' is-miss' : ''}`}
        >
          <div
            className="brViewport"
            role="button"
            tabIndex={0}
            aria-label={`${currentStyle.shortVerb} ${weightLbs} pound barbell (${currentStyle.fullName}). Tap or press Space in the green or gold zone.`}
            onPointerDown={handleFastPointerPress}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault()
                handlePress()
              }
            }}
          >
            {webglReady ? (
              <SceneErrorBoundary fallback={fallbackArena}>
                <BarbellCanvas
                  liveRef={liveRef}
                  liftStyle={liftStyle}
                  weightLbs={weightLbs}
                  skinId={armory.equippedSkin}
                  isFullscreen={isFullscreen}
                  reducedMotion={reducedMotion}
                />
              </SceneErrorBoundary>
            ) : (
              fallbackArena
            )}

            {/* Top-Left Frosted Glass Load & Spotter Pins HUD */}
            <div className="brHudTopLeft">
              <div className="brLoadLabelRow">
                <span>{currentStyle.label} LOAD</span>
                {armory.upgrades.safetyPins > 0 && gameMode === 'ladder' && (
                  <span className="brPinPips" title={`Safety Pins: ${safetyPinsLeft} catches left`}>
                    {'🛡️'.repeat(Math.max(0, safetyPinsLeft))}
                    {safetyPinsLeft === 0 ? '—' : ''}
                  </span>
                )}
              </div>
              <div className="brWeightRow">
                <button
                  type="button"
                  className="brStepBtn"
                  onClick={(e) => {
                    e.stopPropagation()
                    adjustLevel(-1)
                  }}
                  disabled={level === 0 || animPhase !== 'READY' || (gameMode === 'blitz' && blitzActive)}
                  aria-label="Decrease barbell weight"
                  title="Unload plates (−)"
                >
                  −
                </button>
                <span className="brWeightValue">
                  {weightLbs}
                  <small>lb</small>
                </span>
                <button
                  type="button"
                  className="brStepBtn"
                  onClick={(e) => {
                    e.stopPropagation()
                    adjustLevel(1)
                  }}
                  disabled={level >= 15 || animPhase !== 'READY' || (gameMode === 'blitz' && blitzActive)}
                  aria-label="Increase barbell weight"
                  title="Load plates (+)"
                >
                  +
                </button>
              </div>
            </div>

            {/* Top-Right Telemetry Pills (Streak/Best PR OR Blitz Timer/Tonnage) */}
            <div className="brHudTopRight">
              {gameMode === 'blitz' ? (
                <>
                  <div className={`brStatPill${blitzTimeLeft <= 7 && blitzActive ? ' is-urgent' : ''}`}>
                    <span className="brStatLabel">Time</span>
                    <span className="brStatValue">{blitzTimeLeft.toFixed(1)}s</span>
                  </div>
                  <div className="brStatPill">
                    <span className="brStatLabel">Tonnage</span>
                    <span className="brStatValue">
                      {blitzTonnage.toLocaleString()}
                      <small>lb</small>
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className={`brStatPill${isOnFire ? ' is-hot' : ''}`}>
                    <span className="brStatLabel">Streak</span>
                    <span className="brStatValue">
                      {streak}×{isOnFire ? '🔥' : ''}
                    </span>
                  </div>
                  <div className="brStatPill">
                    <span className="brStatLabel">Best PR</span>
                    <span className="brStatValue">
                      {savedStats.bestPrLbs}
                      <small>lb</small>
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Active Status Badges Bottom-Left */}
            <div className="brCanvasBadges" aria-hidden="true">
              <span className="brCanvasTag" style={{ borderColor: currentDiff.color }}>
                {currentDiff.label.toUpperCase()} · {currentDiff.badge}
              </span>
              {chalkActive && <span className="brCanvasTag is-chalk">☁️ CHALK ×{chalkRepsLeft}</span>}
              {overdriveActive && (
                <span className="brCanvasTag is-overdrive">🔥 OVERDRIVE {overdriveSecLeft}s</span>
              )}
            </div>

            {/* Fullscreen Expand / Exit FAB */}
            <button
              type="button"
              className={`brFullscreenFab${isFullscreen ? ' is-active' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                toggleFullscreen()
              }}
              aria-label={isFullscreen ? 'Exit fullscreen mode' : 'Enter fullscreen mode'}
              title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Expand 3D arena fullscreen'}
            >
              <span aria-hidden="true">{isFullscreen ? '✕' : '⛶'}</span>
              <span>{isFullscreen ? 'EXIT' : 'FULL'}</span>
            </button>

            {/* Floating Feedback Popups */}
            <div className="brPopupLayer" aria-hidden="true">
              {popups.map((p) => (
                <div
                  key={p.id}
                  className="brPopupPill"
                  style={{ '--popup-color': p.color } as React.CSSProperties}
                >
                  <strong>{p.text}</strong>
                  {p.subtext ? <span>{p.subtext}</span> : null}
                </div>
              ))}
            </div>

            {/* 30s Blitz Summary Overlay */}
            {gameMode === 'blitz' && blitzSummary && (
              <div
                className="brOverlayFrost"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="brOverlayTitle">
                  {blitzSummary.isNewRecord ? '🏆 NEW BLITZ RECORD!' : '⏱ BLITZ COMPLETE!'}
                </div>
                <div className="brBlitzStatsGrid">
                  <div className="brBlitzStatBox">
                    <span>Tonnage</span>
                    <strong>{blitzSummary.tonnageLbs.toLocaleString()} lb</strong>
                  </div>
                  <div className="brBlitzStatBox">
                    <span>Reps</span>
                    <strong>{blitzSummary.reps}</strong>
                  </div>
                  <div className="brBlitzStatBox">
                    <span>Earned</span>
                    <strong style={{ color: '#34d399' }}>+{blitzSummary.pointsEarned} PTS</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="brPressBtn"
                  style={{ maxWidth: 220, flex: '0 0 auto' }}
                  onClick={startBlitzRun}
                >
                  ⚡ RUN BLITZ AGAIN
                </button>
              </div>
            )}
          </div>

          {/* Flush Precision Timing / Grind Gauge */}
          <div className="brGaugeDock" aria-hidden="true">
            {isGrinding ? (
              <div className="brTimingTrack brTimingTrack--grind">
                <div
                  ref={grindFillRef}
                  className="brGrindFill"
                  style={{ transform: 'scaleX(0.45)' }}
                />
                <span ref={grindLabelRef} className="brGrindText">
                  🔥 TAP FAST! 45%
                </span>
              </div>
            ) : (
              <div
                className={`brTimingTrack${chalkActive ? ' is-chalk' : ''}${
                  overdriveActive ? ' is-overdrive' : ''
                }`}
              >
                <div
                  className="brZoneGrind"
                  style={{
                    left: `${zone.grindStart * 100}%`,
                    width: `${(zone.grindEnd - zone.grindStart) * 100}%`,
                  }}
                />
                <div
                  className="brZoneGood"
                  style={{
                    left: `${zone.goodStart * 100}%`,
                    width: `${(zone.goodEnd - zone.goodStart) * 100}%`,
                  }}
                />
                <div
                  className="brZonePerfect"
                  style={{
                    left: `${zone.perfectStart * 100}%`,
                    width: `${(zone.perfectEnd - zone.perfectStart) * 100}%`,
                  }}
                />
                <div
                  ref={needleCarrierRef}
                  className="brNeedleCarrier"
                  data-zone="good"
                  style={{ transform: 'translate3d(50%, 0, 0)' }}
                >
                  <div className="brNeedleBar" />
                </div>
              </div>
            )}
            <div className="brGaugeFooter">
              <span
                className={`brStatusHint${isLockedVisual ? ' is-lockout' : ''}${
                  isGrinding ? ' is-grind' : ''
                }${isMissed ? ' is-miss' : ''}${isSaved ? ' is-saved' : ''}`}
              >
                {statusHint}
              </span>
            </div>
          </div>
        </div>

        {/* Tactical Ability Row (Chalk Up + Reactor Overdrive) */}
        <div className="brBuffRow">
          <button
            type="button"
            className={`brBuffBtn${
              chalkActive ? ' is-chalk-active' : chalkReady ? ' is-chalk-ready' : ''
            }`}
            onClick={triggerChalk}
            disabled={!chalkReady}
            title="Dust hands with magnesium chalk to widen the green & gold sweet spot (Key: C)"
          >
            <span>☁️ Chalk Up</span>
            <small>
              {chalkActive
                ? `${chalkRepsLeft} left`
                : chalkReady
                  ? 'READY [C]'
                  : `${chalkCooldownReps} rep${chalkCooldownReps > 1 ? 's' : ''}`}
            </small>
          </button>

          <button
            type="button"
            className={`brBuffBtn${
              overdriveActive ? ' is-od-active' : overdriveReady ? ' is-od-ready' : ''
            }`}
            onClick={triggerOverdrive}
            disabled={!overdriveReady}
            title="Ignite Reactor Overdrive for slow-mo precision & 2× Iron Points (Key: E)"
          >
            <span>🔥 Overdrive</span>
            <small>
              {overdriveActive
                ? `${overdriveSecLeft}s LIVE`
                : overdriveReady
                  ? 'IGNITE [E]'
                  : `${overdriveCharge}%`}
            </small>
            <div
              className="brBuffProgress"
              style={{
                width: `${
                  overdriveActive
                    ? Math.round((overdriveSecLeft / Math.max(1, overdriveMaxSec)) * 100)
                    : overdriveCharge
                }%`,
              }}
            />
          </button>
        </div>

        {/* Flush Arcade Primary Action Dock */}
        <div className="brActionRow">
          <button
            type="button"
            className={`brPressBtn${overdriveActive || isOnFire ? ' is-overdrive' : ''}${
              isGrinding ? ' is-grinding' : ''
            }`}
            onPointerDown={handleActionPointerDown}
            onClick={handleActionClick}
          >
            {gameMode === 'blitz' && !blitzActive
              ? '⏱ START 30s BLITZ'
              : isGrinding
                ? '🔥 GRIND! TAP FAST!'
                : `▲ ${currentStyle.shortVerb} ${weightLbs} LBS`}
          </button>

          {onOpenBeatGame && !isFullscreen ? (
            <button
              type="button"
              className="brBeatBtn"
              onClick={onOpenBeatGame}
              title="Launch Beat Rep Agents rhythm mini-game"
            >
              🎵 Beat Game
            </button>
          ) : null}
        </div>

        {/* Barbell Armory Drawer (3D PBR Finishes + Permanent Upgrades) */}
        {isArmoryOpen && (
          <div
            className="brArmoryBackdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Barbell Reactor Armory"
          >
            <div className="brArmoryHeader">
              <span className="brArmoryTitle">⚙️ REACTOR ARMORY · {armory.points.toLocaleString()} PTS</span>
              <button
                type="button"
                className="brIconBtn"
                onClick={() => setIsArmoryOpen(false)}
                aria-label="Close Armory"
              >
                ✕
              </button>
            </div>

            <div className="brArmoryTabs">
              <button
                type="button"
                className={`brSegBtn${armoryTab === 'skins' ? ' is-active' : ''}`}
                onClick={() => setArmoryTab('skins')}
              >
                ✨ 3D Barbell Finishes
              </button>
              <button
                type="button"
                className={`brSegBtn${armoryTab === 'upgrades' ? ' is-active' : ''}`}
                onClick={() => setArmoryTab('upgrades')}
              >
                ⚡ Upgrades
              </button>
            </div>

            <div className="brArmoryList">
              {armoryTab === 'skins'
                ? BARBELL_SKINS.map((s) => {
                    const owned = armory.unlockedSkins.includes(s.id)
                    const equipped = armory.equippedSkin === s.id
                    const canBuy = !owned && armory.points >= s.cost
                    return (
                      <div key={s.id} className={`brArmoryItem${equipped ? ' is-equipped' : ''}`}>
                        <span
                          className="brSkinSwatch"
                          style={{ background: s.previewGradient }}
                          aria-hidden="true"
                        />
                        <div className="brArmoryInfo">
                          <div className="brArmoryItemName">
                            {s.icon} {s.name}
                          </div>
                          <div className="brArmoryItemDesc">
                            {equipped
                              ? 'Equipped on 3D barbell'
                              : owned
                                ? 'Unlocked — tap to equip'
                                : `Unlock for ${s.cost.toLocaleString()} PTS`}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`brArmoryActionBtn${canBuy ? ' is-buyable' : ''}`}
                          disabled={equipped || (!owned && !canBuy)}
                          onClick={() => handleBuyOrEquipSkin(s.id)}
                        >
                          {equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `${s.cost} PTS`}
                        </button>
                      </div>
                    )
                  })
                : REACTOR_UPGRADES.map((u) => {
                    const lv = armory.upgrades[u.id]
                    const maxed = lv >= u.maxLevel
                    const cost = maxed ? 0 : u.costs[lv]
                    const canBuy = !maxed && armory.points >= cost
                    return (
                      <div key={u.id} className="brArmoryItem">
                        <div className="brArmoryInfo">
                          <div className="brArmoryItemName">
                            {u.icon} {u.name} · Lv {lv}/{u.maxLevel}
                          </div>
                          <div className="brArmoryItemDesc">
                            {u.effectLabel(lv)} — {u.shortDesc}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`brArmoryActionBtn${canBuy ? ' is-buyable' : ''}`}
                          disabled={maxed || !canBuy}
                          onClick={() => handleBuyUpgrade(u.id)}
                        >
                          {maxed ? 'MAXED' : `${cost} PTS`}
                        </button>
                      </div>
                    )
                  })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
