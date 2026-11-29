import React, { useCallback, useEffect, useRef, useState } from 'react'
import './BeatGameView.css'

type DifficultyId = 'warmup' | 'power' | 'overdrive'
type ScreenState = 'menu' | 'playing' | 'results'
type Judgement = '300' | '100' | '50' | 'MISS'
type Grade = 'S' | 'A' | 'B' | 'C' | 'D'

type DifficultyConfig = {
  id: DifficultyId
  levelLabel: 'Easy' | 'Medium' | 'Hard'
  name: string
  tag: string
  detail: string
  bpm: number
  durationSec: number
  approachSec: number
  radiusDesktop: number
  radiusMobile: number
  perfectWin: number
  greatWin: number
  okWin: number
  drainPerSec: number
  color: string
  spinTargetRots: number
}

const DIFFICULTIES: DifficultyConfig[] = [
  {
    id: 'warmup',
    levelLabel: 'Easy',
    name: 'Warmup Flow',
    tag: 'EASY • 98 BPM',
    detail: 'Slow rings & wide timing',
    bpm: 98,
    durationSec: 42,
    approachSec: 1.28,
    radiusDesktop: 46,
    radiusMobile: 54,
    perfectWin: 0.13,
    greatWin: 0.23,
    okWin: 0.34,
    drainPerSec: 1.5,
    color: '#2dd4bf',
    spinTargetRots: 3.5,
  },
  {
    id: 'power',
    levelLabel: 'Medium',
    name: 'Power Set',
    tag: 'MEDIUM • 120 BPM',
    detail: 'Balanced tempo & curves',
    bpm: 120,
    durationSec: 48,
    approachSec: 1.0,
    radiusDesktop: 40,
    radiusMobile: 48,
    perfectWin: 0.1,
    greatWin: 0.185,
    okWin: 0.275,
    drainPerSec: 2.4,
    color: '#38bdf8',
    spinTargetRots: 4.5,
  },
  {
    id: 'overdrive',
    levelLabel: 'Hard',
    name: 'Reactor Overdrive',
    tag: 'HARD • 142 BPM',
    detail: 'Fast rings & tight timing',
    bpm: 142,
    durationSec: 54,
    approachSec: 0.82,
    radiusDesktop: 36,
    radiusMobile: 44,
    perfectWin: 0.08,
    greatWin: 0.15,
    okWin: 0.225,
    drainPerSec: 3.2,
    color: '#f59e0b',
    spinTargetRots: 5.5,
  },
]

const PHRASE_COLORS = ['#2dd4bf', '#38bdf8', '#a855f7', '#f59e0b', '#fb7185']
const BEST_STORAGE_KEY = 'progress-tracker:beat-agents-best:v1'
const DIFF_STORAGE_KEY = 'progress-tracker:beat-agents-diff:v1'
const BASE_SHORT_SIDE = 540

type Point = { x: number; y: number }

type ActivePointer = {
  id: number
  x: number
  y: number
  isTouch: boolean
  lastSpinAngle: number | null
  trail: Array<{ x: number; y: number; age: number }>
}

type TapNote = {
  id: number
  kind: 'tap'
  x: number
  y: number
  hitTime: number
  spawnTime: number
  phraseIndex: number
  phraseColor: string
  resolved: boolean
  judgement?: Judgement
}

type SliderNote = {
  id: number
  kind: 'slider'
  start: Point
  control: Point
  end: Point
  hitTime: number
  endTime: number
  spawnTime: number
  repeats: number
  phraseIndex: number
  phraseColor: string
  started: boolean
  startHit: boolean
  resolved: boolean
  trackedTime: number
  activeTime: number
  lastTickStep: number
  isHoldingOnBall: boolean
  judgement?: Judgement
}

type SpinnerNote = {
  id: number
  kind: 'spinner'
  x: number
  y: number
  startTime: number
  endTime: number
  spawnTime: number
  targetRots: number
  totalRadians: number
  bonusSteps: number
  resolved: boolean
  cleared: boolean
}

type BeatNote = TapNote | SliderNote | SpinnerNote

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
}

type TouchRipple = {
  x: number
  y: number
  startR: number
  endR: number
  color: string
  life: number
  maxLife: number
}

type HitPopup = {
  x: number
  y: number
  text: string
  subtext?: string
  color: string
  life: number
  maxLife: number
}

type SavedBestMap = Partial<Record<DifficultyId, { score: number; grade: Grade; maxCombo: number }>>

type ResultsSummary = {
  cleared: boolean
  score: number
  maxCombo: number
  accuracy: number
  grade: Grade
  count300: number
  count100: number
  count50: number
  countMiss: number
  isNewBest: boolean
}

type HudSnapshot = {
  score: number
  combo: number
  accuracy: number
  gauge: number
  progress: number
}

const triggerHaptic = (ms: number | number[]) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms)
    }
  } catch {
    // Ignore on unsupported browsers (e.g. iOS Safari)
  }
}

const loadBestScores = (): SavedBestMap => {
  try {
    const raw = window.localStorage.getItem(BEST_STORAGE_KEY)
    if (raw) return JSON.parse(raw) as SavedBestMap
  } catch {
    // Ignore storage errors
  }
  return {}
}

const saveBestScores = (next: SavedBestMap) => {
  try {
    window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage errors
  }
}

const evalQuadratic = (p0: Point, p1: Point, p2: Point, t: number): Point => {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  }
}

const evalQuadraticTangent = (p0: Point, p1: Point, p2: Point, t: number): Point => ({
  x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
  y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
})

const getSliderProgress = (note: SliderNote, now: number): number => {
  const span = Math.max(0.01, note.endTime - note.hitTime)
  const raw = Math.max(0, Math.min(1, (now - note.hitTime) / span))
  const totalLeg = raw * note.repeats
  const legIdx = Math.floor(totalLeg)
  const frac = totalLeg - legIdx
  if (raw >= 1) return note.repeats % 2 === 1 ? 1 : 0
  return legIdx % 2 === 0 ? frac : 1 - frac
}

const computeLogicalSize = (clientW: number, clientH: number): { w: number; h: number; isPortrait: boolean } => {
  if (clientW <= 0 || clientH <= 0) {
    return { w: 900, h: 560, isPortrait: false }
  }
  const aspect = clientW / clientH
  if (aspect < 1) {
    // Portrait phone: fix width to BASE_SHORT_SIDE so touch circles stay big & circular
    return {
      w: BASE_SHORT_SIDE,
      h: Math.round(BASE_SHORT_SIDE / aspect),
      isPortrait: true,
    }
  }
  // Landscape / desktop: fix height to BASE_SHORT_SIDE
  return {
    w: Math.round(BASE_SHORT_SIDE * aspect),
    h: BASE_SHORT_SIDE,
    isPortrait: false,
  }
}

const computeGrade = (accuracy: number, misses: number, cleared: boolean): Grade => {
  if (!cleared) return 'D'
  if (accuracy >= 95 && misses === 0) return 'S'
  if (accuracy >= 90) return 'A'
  if (accuracy >= 78) return 'B'
  if (accuracy >= 65) return 'C'
  return 'D'
}

const GRADE_COLORS: Record<Grade, string> = {
  S: '#fbbf24',
  A: '#2dd4bf',
  B: '#38bdf8',
  C: '#a855f7',
  D: '#fb7185',
}

// Lightweight WebAudio rhythm & hit-sound synthesizer with iOS Safari unlock
class BeatAudioEngine {
  private ctx: AudioContext | null = null
  private noiseBuf: AudioBuffer | null = null
  private enabled = true

  setEnabled(val: boolean) {
    this.enabled = val
  }

  unlock() {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      this.ctx = new AudioCtx()
      const sampleRate = this.ctx.sampleRate
      const buf = this.ctx.createBuffer(1, Math.floor(sampleRate * 0.14), sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1
      }
      this.noiseBuf = buf
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      // Silent 1-sample playback ensures strict mobile iOS Safari audio unlock
      try {
        const silent = this.ctx.createBuffer(1, 1, 22050)
        const src = this.ctx.createBufferSource()
        src.buffer = silent
        src.connect(this.ctx.destination)
        src.start(0)
      } catch {
        // Ignore unlock quirk errors
      }
    }
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
      this.noiseBuf = null
    }
  }

  playBeatStep(stepIndex: number) {
    if (!this.enabled || !this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const stepInBar = stepIndex % 8

    if (stepInBar === 0 || stepInBar === 4) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(135, now)
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12)
      gain.gain.setValueAtTime(0.16, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.15)
    }

    if ((stepInBar === 2 || stepInBar === 6) && this.noiseBuf) {
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuf
      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.setValueAtTime(1100, now)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.065, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(now)
      src.stop(now + 0.11)
    }

    if (stepInBar % 2 === 1 && this.noiseBuf) {
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuf
      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.setValueAtTime(5500, now)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.025, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(now)
      src.stop(now + 0.045)
    }

    if (stepInBar % 2 === 0) {
      const barIdx = Math.floor(stepIndex / 8) % 4
      const bassRoots = [110, 130.81, 146.83, 98]
      const octaveBoost = stepInBar === 6 ? 1.5 : 1
      const freq = bassRoots[barIdx] * octaveBoost
      const osc = ctx.createOscillator()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now)
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(620, now)
      gain.gain.setValueAtTime(0.065, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      osc.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.23)
    }
  }

  playHit(kind: Judgement | 'tick' | 'spin', combo = 0) {
    if (!this.enabled || !this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    if (kind === '300') {
      const pitch = 523.25 * Math.pow(1.02, Math.min(12, combo))
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(pitch, now)
      osc.frequency.exponentialRampToValueAtTime(pitch * 1.25, now + 0.11)
      gain.gain.setValueAtTime(0.11, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13)
      osc.start(now)
      osc.stop(now + 0.14)
    } else if (kind === '100') {
      osc.type = 'sine'
      osc.frequency.setValueAtTime(440, now)
      osc.frequency.exponentialRampToValueAtTime(554.37, now + 0.09)
      gain.gain.setValueAtTime(0.085, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
      osc.start(now)
      osc.stop(now + 0.11)
    } else if (kind === '50') {
      osc.type = 'sine'
      osc.frequency.setValueAtTime(329.63, now)
      gain.gain.setValueAtTime(0.07, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
      osc.start(now)
      osc.stop(now + 0.09)
    } else if (kind === 'tick') {
      osc.type = 'sine'
      osc.frequency.setValueAtTime(720 + Math.min(280, combo * 16), now)
      gain.gain.setValueAtTime(0.055, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045)
      osc.start(now)
      osc.stop(now + 0.05)
    } else if (kind === 'spin') {
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(660, now)
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.12)
      gain.gain.setValueAtTime(0.09, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
      osc.start(now)
      osc.stop(now + 0.15)
    } else {
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(145, now)
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.18)
      gain.gain.setValueAtTime(0.08, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2)
      osc.start(now)
      osc.stop(now + 0.21)
    }
  }
}

// Generate an ergonomically flowing beatmap tailored to current portrait or landscape bounds
const generateBeatmap = (
  diff: DifficultyConfig,
  worldW: number,
  worldH: number,
  radius: number
): BeatNote[] => {
  const beatDur = 60 / diff.bpm
  const notes: BeatNote[] = []
  let nextId = 1
  let beatCursor = 3
  const totalBeats = Math.floor(diff.durationSec / beatDur)

  const padX = radius + 28
  const padTop = radius + 36
  const padBottom = radius + 48 // Extra bottom margin away from phone home bar
  const minDim = Math.min(worldW, worldH)

  const clampInBounds = (x: number, y: number): Point => ({
    x: Math.max(padX, Math.min(worldW - padX, x)),
    y: Math.max(padTop, Math.min(worldH - padBottom, y)),
  })

  let prevPos: Point = { x: worldW * 0.35, y: worldH * 0.45 }
  let colorIdx = 0
  let phraseStep = 1
  let phraseLength = 4
  let midSpinnerPlaced = false

  const pickNextPoint = (minFrac: number, maxFrac: number): Point => {
    const minDist = minDim * minFrac
    const maxDist = minDim * maxFrac
    for (let attempt = 0; attempt < 20; attempt++) {
      const angle = Math.random() * Math.PI * 2
      const dist = minDist + Math.random() * (maxDist - minDist)
      const cx = prevPos.x + Math.cos(angle) * dist
      const cy = prevPos.y + Math.sin(angle) * dist
      if (cx >= padX && cx <= worldW - padX && cy >= padTop && cy <= worldH - padBottom) {
        return { x: cx, y: cy }
      }
    }
    return clampInBounds(
      padX + Math.random() * Math.max(40, worldW - padX * 2),
      padTop + Math.random() * Math.max(40, worldH - padTop - padBottom)
    )
  }

  while (beatCursor < totalBeats - 6) {
    if (!midSpinnerPlaced && beatCursor >= Math.floor(totalBeats * 0.48)) {
      midSpinnerPlaced = true
      const startTime = (beatCursor + 1) * beatDur
      const spinBeats = diff.id === 'warmup' ? 5 : 6
      notes.push({
        id: nextId++,
        kind: 'spinner',
        x: worldW / 2,
        y: worldH / 2,
        startTime,
        endTime: startTime + spinBeats * beatDur,
        spawnTime: startTime - diff.approachSec,
        targetRots: diff.spinTargetRots,
        totalRadians: 0,
        bonusSteps: 0,
        resolved: false,
        cleared: false,
      })
      beatCursor += spinBeats + 2
      colorIdx = (colorIdx + 1) % PHRASE_COLORS.length
      phraseStep = 1
      phraseLength = 4
      prevPos = { x: worldW / 2, y: worldH / 2 }
      continue
    }

    const color = PHRASE_COLORS[colorIdx]
    const shouldMakeSlider =
      phraseStep === phraseLength || (phraseStep >= 2 && Math.random() < 0.34)

    if (shouldMakeSlider && beatCursor + 3 < totalBeats - 6) {
      const start = pickNextPoint(0.22, 0.42)
      prevPos = start
      const end = pickNextPoint(0.32, 0.56)
      const midX = (start.x + end.x) / 2
      const midY = (start.y + end.y) / 2
      const dx = end.x - start.x
      const dy = end.y - start.y
      const len = Math.max(1, Math.hypot(dx, dy))
      const curveSign = Math.random() < 0.5 ? 1 : -1
      const curveAmp = (minDim * 0.08 + Math.random() * minDim * 0.12) * curveSign
      const control = clampInBounds(midX + (-dy / len) * curveAmp, midY + (dx / len) * curveAmp)

      const repeats = diff.id !== 'warmup' && Math.random() < 0.3 ? 2 : 1
      const legBeats = diff.id === 'overdrive' ? 1.5 : 2
      const sliderBeats = legBeats * repeats
      const hitTime = beatCursor * beatDur
      const endTime = hitTime + sliderBeats * beatDur

      notes.push({
        id: nextId++,
        kind: 'slider',
        start,
        control,
        end,
        hitTime,
        endTime,
        spawnTime: hitTime - diff.approachSec,
        repeats,
        phraseIndex: phraseStep,
        phraseColor: color,
        started: false,
        startHit: false,
        resolved: false,
        trackedTime: 0,
        activeTime: 0,
        lastTickStep: 0,
        isHoldingOnBall: false,
      })

      prevPos = repeats % 2 === 1 ? end : start
      beatCursor += sliderBeats + (diff.id === 'overdrive' ? 1 : 1.5)
    } else {
      const pos = pickNextPoint(0.24, 0.45)
      const hitTime = beatCursor * beatDur
      notes.push({
        id: nextId++,
        kind: 'tap',
        x: pos.x,
        y: pos.y,
        hitTime,
        spawnTime: hitTime - diff.approachSec,
        phraseIndex: phraseStep,
        phraseColor: color,
        resolved: false,
      })
      prevPos = pos
      const quickStep =
        diff.id === 'overdrive' && phraseStep < phraseLength && Math.random() < 0.24
          ? 0.5
          : diff.id === 'power' && phraseStep < phraseLength && Math.random() < 0.12
            ? 0.5
            : 1
      beatCursor += quickStep
    }

    phraseStep += 1
    if (phraseStep > phraseLength) {
      phraseStep = 1
      phraseLength = 3 + Math.floor(Math.random() * 3)
      colorIdx = (colorIdx + 1) % PHRASE_COLORS.length
      beatCursor += diff.id === 'warmup' ? 1 : 0.5
    }
  }

  // Grand Finale Spinner
  const finaleStart = (totalBeats - 5) * beatDur
  notes.push({
    id: nextId++,
    kind: 'spinner',
    x: worldW / 2,
    y: worldH / 2,
    startTime: finaleStart,
    endTime: diff.durationSec - 0.5,
    spawnTime: finaleStart - diff.approachSec,
    targetRots: diff.spinTargetRots + 1,
    totalRadians: 0,
    bonusSteps: 0,
    resolved: false,
    cleared: false,
  })

  return notes
}

export function BeatGameView({ onBack }: { onBack: () => void }) {
  const [difficultyId, setDifficultyId] = useState<DifficultyId>(() => {
    try {
      const saved = window.localStorage.getItem(DIFF_STORAGE_KEY)
      if (saved === 'warmup' || saved === 'power' || saved === 'overdrive') return saved
    } catch {
      // Ignore storage errors
    }
    return 'warmup'
  })

  const selectDifficulty = useCallback((id: DifficultyId) => {
    setDifficultyId(id)
    try {
      window.localStorage.setItem(DIFF_STORAGE_KEY, id)
    } catch {
      // Ignore storage errors
    }
  }, [])
  const [screen, setScreen] = useState<ScreenState>('menu')
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [bestScores, setBestScores] = useState<SavedBestMap>(loadBestScores)
  const [results, setResults] = useState<ResultsSummary | null>(null)
  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    combo: 0,
    accuracy: 100,
    gauge: 70,
    progress: 0,
  })

  const difficulty = DIFFICULTIES.find((d) => d.id === difficultyId) ?? DIFFICULTIES[0]

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const audioRef = useRef<BeatAudioEngine | null>(null)

  const gameRef = useRef({
    running: false,
    diff: DIFFICULTIES[0] as DifficultyConfig,
    worldW: 900,
    worldH: 560,
    isPortrait: false,
    radius: 44,
    startPerf: 0,
    songTime: 0,
    lastBeatStep: -1,
    notes: [] as BeatNote[],
    particles: [] as Particle[],
    ripples: [] as TouchRipple[],
    popups: [] as HitPopup[],
    // Multi-touch active pointer map + hover position for desktop Z/X keys
    activePointers: new Map<number, ActivePointer>(),
    hoverPos: { x: 450, y: 280 },
    hoverTrail: [] as Array<{ x: number; y: number; age: number }>,
    score: 0,
    combo: 0,
    maxCombo: 0,
    count300: 0,
    count100: 0,
    count50: 0,
    countMiss: 0,
    gauge: 70,
    lastHudSync: 0,
  })

  useEffect(() => {
    const engine = new BeatAudioEngine()
    audioRef.current = engine
    return () => {
      engine.dispose()
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    audioRef.current?.setEnabled(soundEnabled)
  }, [soundEnabled])

  // Keep canvas logical size synced 1:1 with container aspect ratio (when not mid-song)
  const syncCanvasDimensions = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const g = gameRef.current
    if (!g.running) {
      const next = computeLogicalSize(rect.width, rect.height)
      g.worldW = next.w
      g.worldH = next.h
      g.isPortrait = next.isPortrait
      g.radius = next.isPortrait ? g.diff.radiusMobile : g.diff.radiusDesktop
    }
  }, [])

  useEffect(() => {
    syncCanvasDimensions()
    const canvas = canvasRef.current
    if (!canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      syncCanvasDimensions()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [syncCanvasDimensions])

  const spawnParticles = (x: number, y: number, color: string, count: number) => {
    const g = gameRef.current
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5
      const speed = 70 + Math.random() * 190
      g.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.24,
        size: 2.8 + Math.random() * 3.5,
        color,
      })
    }
  }

  const spawnRipple = (x: number, y: number, color: string, startR: number, endR: number) => {
    gameRef.current.ripples.push({
      x,
      y,
      startR,
      endR,
      color,
      life: 0,
      maxLife: 0.32,
    })
  }

  const spawnPopup = (x: number, y: number, text: string, color: string, subtext?: string) => {
    const g = gameRef.current
    // Offset slightly upward on touch/portrait so your thumb never obscures the judgement!
    const offsetY = g.isPortrait ? Math.max(44, y - g.radius * 0.95) : y
    g.popups.push({
      x,
      y: offsetY,
      text,
      subtext,
      color,
      life: 0,
      maxLife: 0.65,
    })
  }

  const computeAccuracy = (c300: number, c100: number, c50: number, cMiss: number): number => {
    const total = c300 + c100 + c50 + cMiss
    if (total === 0) return 100
    const weighted = c300 * 300 + c100 * 100 + c50 * 50
    return Math.round((weighted / (total * 300)) * 1000) / 10
  }

  const finishGame = useCallback((cleared: boolean) => {
    const g = gameRef.current
    if (!g.running) return
    g.running = false
    g.activePointers.clear()

    const accuracy = computeAccuracy(g.count300, g.count100, g.count50, g.countMiss)
    const grade = computeGrade(accuracy, g.countMiss, cleared)
    const finalScore = Math.round(g.score)

    let isNewBest = false
    setBestScores((prev) => {
      const existing = prev[g.diff.id]
      if (!existing || finalScore > existing.score) {
        isNewBest = true
        const updated: SavedBestMap = {
          ...prev,
          [g.diff.id]: { score: finalScore, grade, maxCombo: g.maxCombo },
        }
        saveBestScores(updated)
        return updated
      }
      return prev
    })

    setHud({
      score: finalScore,
      combo: g.combo,
      accuracy,
      gauge: Math.round(g.gauge),
      progress: cleared ? 100 : Math.min(100, Math.round((g.songTime / g.diff.durationSec) * 100)),
    })

    setResults({
      cleared,
      score: finalScore,
      maxCombo: g.maxCombo,
      accuracy,
      grade,
      count300: g.count300,
      count100: g.count100,
      count50: g.count50,
      countMiss: g.countMiss,
      isNewBest,
    })
    setScreen('results')
  }, [])

  const registerJudgement = useCallback(
    (judgement: Judgement, x: number, y: number, customSub?: string) => {
      const g = gameRef.current
      if (judgement === 'MISS') {
        g.countMiss += 1
        g.combo = 0
        g.gauge = Math.max(0, g.gauge - 12)
        spawnPopup(x, y, '✕ MISS', '#fb7185', customSub)
        spawnParticles(x, y, '#fb7185', 8)
        spawnRipple(x, y, '#fb7185', g.radius * 0.9, g.radius * 1.9)
        audioRef.current?.playHit('MISS', 0)
        triggerHaptic(26)
        if (g.gauge <= 0) {
          finishGame(false)
        }
        return
      }

      g.combo += 1
      g.maxCombo = Math.max(g.maxCombo, g.combo)
      const mult = 1 + Math.min(2.5, g.combo * 0.05)

      if (judgement === '300') {
        g.count300 += 1
        g.score += Math.round(300 * mult)
        g.gauge = Math.min(100, g.gauge + 6.5)
        spawnPopup(x, y, '300!', '#fbbf24', customSub ?? (g.combo >= 5 ? `${g.combo}× COMBO` : 'PERFECT'))
        spawnParticles(x, y, '#fbbf24', 14)
        spawnRipple(x, y, '#fbbf24', g.radius, g.radius * 2.2)
        triggerHaptic(10)
      } else if (judgement === '100') {
        g.count100 += 1
        g.score += Math.round(100 * mult)
        g.gauge = Math.min(100, g.gauge + 3.5)
        spawnPopup(x, y, '100', '#2dd4bf', customSub ?? 'GREAT')
        spawnParticles(x, y, '#2dd4bf', 10)
        spawnRipple(x, y, '#2dd4bf', g.radius, g.radius * 2.0)
        triggerHaptic(8)
      } else {
        g.count50 += 1
        g.score += Math.round(50 * mult)
        g.gauge = Math.min(100, g.gauge + 1.2)
        spawnPopup(x, y, '50', '#38bdf8', customSub ?? 'OK')
        spawnParticles(x, y, '#38bdf8', 7)
        spawnRipple(x, y, '#38bdf8', g.radius, g.radius * 1.8)
        triggerHaptic(6)
      }

      audioRef.current?.playHit(judgement, g.combo)
    },
    [finishGame]
  )

  const startGame = useCallback(
    (targetDiff?: DifficultyConfig) => {
      const chosen = targetDiff ?? difficulty
      audioRef.current?.unlock()

      const g = gameRef.current
      const canvas = canvasRef.current
      if (canvas) {
        const rect = canvas.getBoundingClientRect()
        const dims = computeLogicalSize(rect.width, rect.height)
        g.worldW = dims.w
        g.worldH = dims.h
        g.isPortrait = dims.isPortrait
      }

      const activeRadius = g.isPortrait ? chosen.radiusMobile : chosen.radiusDesktop
      g.running = true
      g.diff = chosen
      g.radius = activeRadius
      g.startPerf = performance.now()
      g.songTime = 0
      g.lastBeatStep = -1
      g.notes = generateBeatmap(chosen, g.worldW, g.worldH, activeRadius)
      g.particles = []
      g.ripples = []
      g.popups = []
      g.activePointers.clear()
      g.hoverTrail = []
      g.score = 0
      g.combo = 0
      g.maxCombo = 0
      g.count300 = 0
      g.count100 = 0
      g.count50 = 0
      g.countMiss = 0
      g.gauge = 74
      g.lastHudSync = 0

      setResults(null)
      setHud({ score: 0, combo: 0, accuracy: 100, gauge: 74, progress: 0 })
      setScreen('playing')
    },
    [difficulty]
  )

  const handleActionPress = useCallback(
    (px: number, py: number, pointerId: number, isTouch: boolean) => {
      const g = gameRef.current
      if (!g.running) return

      const now = g.songTime
      // Extra generous hitbox on touchscreens so thumbs feel accurate and fair
      const hitRadius = g.radius * (isTouch ? 1.55 : 1.34)

      // Show a crisp outer tap ripple immediately so touch feedback is always visible around the thumb
      spawnRipple(px, py, 'rgba(248, 250, 252, 0.55)', g.radius * 0.45, g.radius * 1.45)

      // 1. Check active spinner first
      const activeSpinner = g.notes.find(
        (n): n is SpinnerNote =>
          n.kind === 'spinner' && !n.resolved && now >= n.startTime && now <= n.endTime
      )
      if (activeSpinner) {
        const ptr = g.activePointers.get(pointerId)
        if (ptr) {
          ptr.lastSpinAngle = Math.atan2(py - activeSpinner.y, px - activeSpinner.x)
        }
        activeSpinner.totalRadians += 0.38
        return
      }

      // 2. Find earliest unhit Tap or unstarted Slider inside hitbox
      const candidates = g.notes
        .filter((n): n is TapNote | SliderNote => {
          if (n.kind === 'spinner' || n.resolved) return false
          if (n.kind === 'slider' && n.started) return false
          if (now < n.spawnTime) return false
          const nx = n.kind === 'tap' ? n.x : n.start.x
          const ny = n.kind === 'tap' ? n.y : n.start.y
          return Math.hypot(px - nx, py - ny) <= hitRadius
        })
        .sort((a, b) => a.hitTime - b.hitTime)

      const target = candidates[0]
      if (!target) return

      const delta = Math.abs(now - target.hitTime)
      if (delta > g.diff.okWin + 0.16) {
        return
      }

      const judge: Judgement =
        delta <= g.diff.perfectWin
          ? '300'
          : delta <= g.diff.greatWin
            ? '100'
            : delta <= g.diff.okWin
              ? '50'
              : 'MISS'

      if (target.kind === 'tap') {
        target.resolved = true
        target.judgement = judge
        registerJudgement(judge, target.x, target.y)
      } else {
        target.started = true
        target.startHit = judge !== 'MISS'
        if (judge === 'MISS') {
          spawnPopup(target.start.x, target.start.y, 'EARLY!', '#fb7185')
        } else {
          g.combo += 1
          g.maxCombo = Math.max(g.maxCombo, g.combo)
          g.score += judge === '300' ? 150 : 75
          g.gauge = Math.min(100, g.gauge + 3)
          spawnPopup(target.start.x, target.start.y, 'SLIDE!', target.phraseColor)
          spawnParticles(target.start.x, target.start.y, target.phraseColor, 8)
          spawnRipple(target.start.x, target.start.y, target.phraseColor, g.radius, g.radius * 1.9)
          audioRef.current?.playHit(judge, g.combo)
          triggerHaptic(8)
        }
      }
    },
    [registerJudgement]
  )

  const toLogicalPoint = (clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const g = gameRef.current
    return {
      x: ((clientX - rect.left) / rect.width) * g.worldW,
      y: ((clientY - rect.top) / rect.height) * g.worldH,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const pt = toLogicalPoint(e.clientX, e.clientY)
    if (!pt) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic pointer capture issues
    }
    const isTouch = e.pointerType === 'touch'
    const g = gameRef.current
    g.hoverPos = { x: pt.x, y: pt.y }
    g.activePointers.set(e.pointerId, {
      id: e.pointerId,
      x: pt.x,
      y: pt.y,
      isTouch,
      lastSpinAngle: null,
      trail: [{ x: pt.x, y: pt.y, age: 0 }],
    })
    handleActionPress(pt.x, pt.y, e.pointerId, isTouch)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toLogicalPoint(e.clientX, e.clientY)
    if (!pt) return
    const g = gameRef.current
    g.hoverPos = { x: pt.x, y: pt.y }
    const active = g.activePointers.get(e.pointerId)
    if (active) {
      active.x = pt.x
      active.y = pt.y
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    gameRef.current.activePointers.delete(e.pointerId)
  }

  // Optional desktop Z / X keyboard controls at current cursor position
  useEffect(() => {
    if (screen !== 'playing') return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      const key = e.key.toLowerCase()
      if (key === 'z' || key === 'x') {
        e.preventDefault()
        const keyPointerId = key === 'z' ? -1 : -2
        const g = gameRef.current
        const { x, y } = g.hoverPos
        g.activePointers.set(keyPointerId, {
          id: keyPointerId,
          x,
          y,
          isTouch: false,
          lastSpinAngle: null,
          trail: [{ x, y, age: 0 }],
        })
        handleActionPress(x, y, keyPointerId, false)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if (key === 'z' || key === 'x') {
        const keyPointerId = key === 'z' ? -1 : -2
        gameRef.current.activePointers.delete(keyPointerId)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [handleActionPress, screen])

  // Main 60fps Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let lastFrame = performance.now()

    const drawFrame = (perfNow: number) => {
      const dt = Math.min(0.05, (perfNow - lastFrame) / 1000)
      lastFrame = perfNow
      const g = gameRef.current

      // Keep crisp 1:1 HiDPI canvas buffer matching actual CSS pixel size
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const rect = canvas.getBoundingClientRect()
      const targetW = Math.max(1, Math.round(rect.width * dpr))
      const targetH = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }

      const scaleX = targetW / g.worldW
      const scaleY = targetH / g.worldH

      ctx.save()
      ctx.scale(scaleX, scaleY)

      // Update game simulation if playing
      if (g.running) {
        g.songTime = (perfNow - g.startPerf) / 1000
        const now = g.songTime
        const beatDur = 60 / g.diff.bpm

        // Keep keyboard virtual pointers synced to mouse hover position
        for (const ptr of g.activePointers.values()) {
          if (ptr.id < 0) {
            ptr.x = g.hoverPos.x
            ptr.y = g.hoverPos.y
          }
          ptr.trail.push({ x: ptr.x, y: ptr.y, age: 0 })
          for (const tp of ptr.trail) tp.age += dt
          ptr.trail = ptr.trail.filter((tp) => tp.age < 0.24)
        }

        // Desktop hover trail when no pointers held
        if (!g.isPortrait) {
          g.hoverTrail.push({ x: g.hoverPos.x, y: g.hoverPos.y, age: 0 })
          for (const tp of g.hoverTrail) tp.age += dt
          g.hoverTrail = g.hoverTrail.filter((tp) => tp.age < 0.18)
        }

        const eighthStep = Math.floor(now / (beatDur / 2))
        if (eighthStep > g.lastBeatStep && now < g.diff.durationSec) {
          g.lastBeatStep = eighthStep
          audioRef.current?.playBeatStep(eighthStep)
        }

        if (now > beatDur * 2.5) {
          g.gauge = Math.max(0, g.gauge - g.diff.drainPerSec * dt)
          if (g.gauge <= 0) {
            finishGame(false)
          }
        }

        for (const note of g.notes) {
          if (note.resolved) continue

          if (note.kind === 'tap') {
            if (now > note.hitTime + g.diff.okWin) {
              note.resolved = true
              note.judgement = 'MISS'
              registerJudgement('MISS', note.x, note.y)
            }
          } else if (note.kind === 'slider') {
            if (now >= note.hitTime && now <= note.endTime) {
              const t = getSliderProgress(note, now)
              const ball = evalQuadratic(note.start, note.control, note.end, t)

              // Multi-touch friendly: check if ANY active finger/pointer is tracking the slider ball!
              let holdingBall = false
              for (const ptr of g.activePointers.values()) {
                const followRadius = g.radius * (ptr.isTouch ? 2.3 : 2.0)
                if (Math.hypot(ptr.x - ball.x, ptr.y - ball.y) <= followRadius) {
                  holdingBall = true
                  break
                }
              }

              note.activeTime += dt
              note.isHoldingOnBall = holdingBall

              if (holdingBall) {
                note.started = true
                note.trackedTime += dt
                g.gauge = Math.min(100, g.gauge + 4.8 * dt)

                if (Math.random() < 0.48) {
                  g.particles.push({
                    x: ball.x + (Math.random() - 0.5) * 16,
                    y: ball.y + (Math.random() - 0.5) * 16,
                    vx: (Math.random() - 0.5) * 60,
                    vy: (Math.random() - 0.5) * 60,
                    life: 0,
                    maxLife: 0.28,
                    size: 2.8,
                    color: note.phraseColor,
                  })
                }

                const tickStep = Math.floor(((now - note.hitTime) / (note.endTime - note.hitTime)) * 4)
                if (tickStep > note.lastTickStep) {
                  note.lastTickStep = tickStep
                  g.combo += 1
                  g.maxCombo = Math.max(g.maxCombo, g.combo)
                  g.score += 100
                  audioRef.current?.playHit('tick', g.combo)
                  triggerHaptic(5)
                }
              }
            } else if (now > note.endTime) {
              note.resolved = true
              const ratio = note.activeTime > 0 ? note.trackedTime / note.activeTime : 0
              const endPos = note.repeats % 2 === 1 ? note.end : note.start
              const finalJudge: Judgement =
                ratio >= 0.68 ? '300' : ratio >= 0.38 ? '100' : ratio >= 0.16 ? '50' : 'MISS'
              note.judgement = finalJudge
              registerJudgement(finalJudge, endPos.x, endPos.y)
            }
          } else if (note.kind === 'spinner') {
            if (now >= note.startTime && now <= note.endTime) {
              for (const ptr of g.activePointers.values()) {
                const angle = Math.atan2(ptr.y - note.y, ptr.x - note.x)
                if (ptr.lastSpinAngle !== null) {
                  let diffAng = angle - ptr.lastSpinAngle
                  if (diffAng > Math.PI) diffAng -= Math.PI * 2
                  if (diffAng < -Math.PI) diffAng += Math.PI * 2
                  const spinStep = Math.min(0.7, Math.abs(diffAng))
                  note.totalRadians += spinStep
                  g.score += spinStep * 28
                  g.gauge = Math.min(100, g.gauge + spinStep * 2.4)

                  if (spinStep > 0.08 && Math.random() < 0.5) {
                    const sparkR = 54 + Math.random() * 24
                    g.particles.push({
                      x: note.x + Math.cos(angle) * sparkR,
                      y: note.y + Math.sin(angle) * sparkR,
                      vx: Math.cos(angle + 1.2) * 120,
                      vy: Math.sin(angle + 1.2) * 120,
                      life: 0,
                      maxLife: 0.3,
                      size: 3.2,
                      color: '#fbbf24',
                    })
                  }
                }
                ptr.lastSpinAngle = angle
              }

              const targetRads = note.targetRots * Math.PI * 2
              if (note.totalRadians >= targetRads) {
                if (!note.cleared) {
                  note.cleared = true
                  spawnPopup(note.x, note.y - 64, 'SPIN CLEAR!', '#2dd4bf', 'KEEP SPINNING!')
                  audioRef.current?.playHit('spin', g.combo)
                  triggerHaptic([12, 30, 14])
                }
                const extraSteps = Math.floor((note.totalRadians - targetRads) / Math.PI)
                if (extraSteps > note.bonusSteps) {
                  note.bonusSteps = extraSteps
                  g.score += 500
                  g.gauge = Math.min(100, g.gauge + 5)
                  spawnPopup(note.x, note.y - 54, '+500 BONUS!', '#fbbf24')
                  audioRef.current?.playHit('spin', g.combo)
                  triggerHaptic(10)
                }
              }
            } else if (now > note.endTime) {
              note.resolved = true
              const pct = note.totalRadians / (note.targetRots * Math.PI * 2)
              if (pct >= 1) {
                registerJudgement('300', note.x, note.y, 'REACTOR MAX!')
              } else if (pct >= 0.6) {
                registerJudgement('100', note.x, note.y, 'GOOD SPIN')
              } else if (pct >= 0.25) {
                registerJudgement('50', note.x, note.y, 'PARTIAL SPIN')
              } else {
                registerJudgement('MISS', note.x, note.y, 'SPIN MISSED')
              }
            }
          }
        }

        if (g.running && now >= g.diff.durationSec) {
          finishGame(true)
        }

        if (perfNow - g.lastHudSync > 65) {
          g.lastHudSync = perfNow
          setHud({
            score: Math.round(g.score),
            combo: g.combo,
            accuracy: computeAccuracy(g.count300, g.count100, g.count50, g.countMiss),
            gauge: Math.round(g.gauge),
            progress: Math.min(100, Math.round((now / g.diff.durationSec) * 100)),
          })
        }
      }

      // Update particles, touch ripples, and popups
      for (const p of g.particles) {
        p.life += dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vx *= 0.94
        p.vy *= 0.94
      }
      g.particles = g.particles.filter((p) => p.life < p.maxLife)

      for (const rip of g.ripples) {
        rip.life += dt
      }
      g.ripples = g.ripples.filter((rip) => rip.life < rip.maxLife)

      for (const pop of g.popups) {
        pop.life += dt
        pop.y -= 28 * dt
      }
      g.popups = g.popups.filter((pop) => pop.life < pop.maxLife)

      // ================= RENDER PLAYFIELD =================
      const w = g.worldW
      const h = g.worldH
      ctx.clearRect(0, 0, w, h)

      const now = g.running ? g.songTime : perfNow / 1000
      const beatDur = 60 / g.diff.bpm
      const beatFrac = (now % beatDur) / beatDur
      const beatPulse = Math.pow(1 - beatFrac, 3)

      // Subtle grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)'
      ctx.lineWidth = 1
      for (let gx = 60; gx < w; gx += 60) {
        ctx.beginPath()
        ctx.moveTo(gx, 0)
        ctx.lineTo(gx, h)
        ctx.stroke()
      }
      for (let gy = 60; gy < h; gy += 60) {
        ctx.beginPath()
        ctx.moveTo(0, gy)
        ctx.lineTo(w, gy)
        ctx.stroke()
      }

      // Pulsing beat halo
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.22 + beatPulse * 42, 0, Math.PI * 2)
      ctx.strokeStyle =
        g.combo >= 15
          ? `rgba(251, 191, 36, ${0.07 + beatPulse * 0.14})`
          : `rgba(45, 212, 191, ${0.05 + beatPulse * 0.1})`
      ctx.lineWidth = 2.5
      ctx.stroke()

      // Watermark combo counter behind notes
      if (g.running && g.combo >= 3) {
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `900 ${Math.round(70 + beatPulse * 12)}px system-ui, -apple-system, sans-serif`
        ctx.fillStyle =
          g.combo >= 15 ? 'rgba(251, 191, 36, 0.14)' : 'rgba(56, 189, 248, 0.10)'
        ctx.fillText(`${g.combo}×`, w / 2, h / 2)
        ctx.restore()
      }

      // Count-in banner
      if (g.running && now < beatDur * 2.8) {
        const count = Math.ceil(3 - now / beatDur)
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = '900 42px system-ui, -apple-system, sans-serif'
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)'
        ctx.fillText(count > 0 ? `READY... ${count}` : 'GO!', w / 2, 76)
        ctx.restore()
      }

      const visibleNotes = g.running
        ? g.notes.filter((n) => {
            if (n.resolved) return false
            if (n.kind === 'spinner') return now >= n.spawnTime && now <= n.endTime
            if (n.kind === 'slider') return now >= n.spawnTime && now <= n.endTime
            return now >= n.spawnTime && now <= n.hitTime + g.diff.okWin
          })
        : []

      // Follow lines between consecutive notes in the same phrase
      for (let i = 0; i < visibleNotes.length - 1; i++) {
        const a = visibleNotes[i]
        const b = visibleNotes[i + 1]
        if (a.kind === 'spinner' || b.kind === 'spinner') continue
        if (a.phraseColor !== b.phraseColor || b.phraseIndex !== a.phraseIndex + 1) continue
        const ax = a.kind === 'tap' ? a.x : a.repeats % 2 === 1 ? a.end.x : a.start.x
        const ay = a.kind === 'tap' ? a.y : a.repeats % 2 === 1 ? a.end.y : a.start.y
        const bx = b.kind === 'tap' ? b.x : b.start.x
        const by = b.kind === 'tap' ? b.y : b.start.y

        ctx.save()
        ctx.setLineDash([7, 10])
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        ctx.stroke()
        ctx.restore()
      }

      // Render visible notes back-to-front
      const r = g.radius
      for (let i = visibleNotes.length - 1; i >= 0; i--) {
        const note = visibleNotes[i]

        if (note.kind === 'spinner') {
          const alpha = Math.min(1, (now - note.spawnTime) / 0.3)
          const timeLeftRatio = Math.max(
            0,
            Math.min(1, (note.endTime - now) / Math.max(0.1, note.endTime - note.startTime))
          )
          const chargePct = Math.min(1, note.totalRadians / (note.targetRots * Math.PI * 2))

          ctx.save()
          ctx.globalAlpha = alpha

          const outerR = 66 + timeLeftRatio * Math.min(w, h) * 0.24
          ctx.beginPath()
          ctx.arc(note.x, note.y, outerR, 0, Math.PI * 2)
          ctx.strokeStyle = note.cleared ? '#fbbf24' : '#38bdf8'
          ctx.lineWidth = 5
          ctx.stroke()

          ctx.beginPath()
          ctx.arc(note.x, note.y, 76, -Math.PI / 2, -Math.PI / 2 + chargePct * Math.PI * 2)
          ctx.strokeStyle = note.cleared ? '#fbbf24' : '#2dd4bf'
          ctx.lineWidth = 11
          ctx.lineCap = 'round'
          ctx.stroke()

          ctx.translate(note.x, note.y)
          ctx.rotate(note.totalRadians * 0.7 + now * 0.8)
          for (let s = 0; s < 6; s++) {
            const ang = (Math.PI * 2 * s) / 6
            ctx.beginPath()
            ctx.moveTo(Math.cos(ang) * 18, Math.sin(ang) * 18)
            ctx.lineTo(Math.cos(ang) * 62, Math.sin(ang) * 62)
            ctx.strokeStyle = note.cleared ? 'rgba(251, 191, 36, 0.8)' : 'rgba(56, 189, 248, 0.65)'
            ctx.lineWidth = 5
            ctx.lineCap = 'round'
            ctx.stroke()
          }
          ctx.beginPath()
          ctx.arc(0, 0, 28, 0, Math.PI * 2)
          ctx.fillStyle = '#0f172a'
          ctx.fill()
          ctx.strokeStyle = '#f8fafc'
          ctx.lineWidth = 3
          ctx.stroke()
          ctx.restore()

          ctx.save()
          ctx.globalAlpha = alpha
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.font = '900 19px system-ui, -apple-system, sans-serif'
          ctx.fillStyle = note.cleared ? '#fbbf24' : '#f8fafc'
          ctx.fillText(note.cleared ? 'SPIN BONUS!' : 'HOLD & SPIN!', note.x, note.y + 110)
          ctx.font = '800 14px system-ui, -apple-system, sans-serif'
          ctx.fillStyle = '#94a3b8'
          ctx.fillText(`${Math.round(chargePct * 100)}%`, note.x, note.y)
          ctx.restore()
          continue
        }

        if (note.kind === 'slider') {
          const alpha = Math.min(1, Math.max(0.15, (now - note.spawnTime) / 0.25))
          ctx.save()
          ctx.globalAlpha = alpha
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'

          ctx.beginPath()
          ctx.moveTo(note.start.x, note.start.y)
          ctx.quadraticCurveTo(note.control.x, note.control.y, note.end.x, note.end.y)
          ctx.strokeStyle = note.phraseColor
          ctx.lineWidth = r * 1.62
          ctx.globalAlpha = alpha * 0.35
          ctx.stroke()

          ctx.globalAlpha = alpha * 0.92
          ctx.strokeStyle = '#0f172a'
          ctx.lineWidth = r * 1.38
          ctx.stroke()

          ctx.strokeStyle = note.phraseColor
          ctx.lineWidth = 3.8
          ctx.stroke()

          for (const tStep of [0.28, 0.52, 0.76]) {
            const p = evalQuadratic(note.start, note.control, note.end, tStep)
            const tan = evalQuadraticTangent(note.start, note.control, note.end, tStep)
            const ang = Math.atan2(tan.y, tan.x)
            ctx.save()
            ctx.translate(p.x, p.y)
            ctx.rotate(ang)
            ctx.beginPath()
            ctx.moveTo(-6, -8)
            ctx.lineTo(6, 0)
            ctx.lineTo(-6, 8)
            ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)'
            ctx.lineWidth = 2.8
            ctx.stroke()
            ctx.restore()
          }

          ctx.beginPath()
          ctx.arc(note.end.x, note.end.y, r * 0.72, 0, Math.PI * 2)
          ctx.fillStyle = '#1e293b'
          ctx.fill()
          ctx.strokeStyle = note.phraseColor
          ctx.lineWidth = 3
          ctx.stroke()

          if (note.repeats > 1) {
            ctx.fillStyle = '#fbbf24'
            ctx.font = '900 20px system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText('↩', note.end.x, note.end.y + 1)
          }

          if (now < note.hitTime) {
            const approachProgress = Math.max(0, (note.hitTime - now) / g.diff.approachSec)
            const approachR = r + approachProgress * r * 1.65

            ctx.beginPath()
            ctx.arc(note.start.x, note.start.y, approachR, 0, Math.PI * 2)
            ctx.strokeStyle = note.phraseColor
            ctx.lineWidth = 4.5
            ctx.stroke()
          }

          if (now <= note.hitTime + 0.12) {
            ctx.beginPath()
            ctx.arc(note.start.x, note.start.y, r, 0, Math.PI * 2)
            ctx.fillStyle = '#0f172a'
            ctx.fill()
            ctx.strokeStyle = '#f8fafc'
            ctx.lineWidth = 4
            ctx.stroke()

            ctx.beginPath()
            ctx.arc(note.start.x, note.start.y, r - 6, 0, Math.PI * 2)
            ctx.fillStyle = note.phraseColor
            ctx.globalAlpha = alpha * 0.9
            ctx.fill()

            ctx.globalAlpha = alpha
            ctx.fillStyle = '#070b14'
            ctx.font = `900 ${Math.round(r * 0.56)}px system-ui, -apple-system, sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(String(note.phraseIndex), note.start.x, note.start.y + 1)
          }

          if (now >= note.hitTime && now <= note.endTime) {
            const t = getSliderProgress(note, now)
            const ball = evalQuadratic(note.start, note.control, note.end, t)

            // Generous visible halo extends OUTSIDE a thumb so you can see lock status clearly!
            ctx.beginPath()
            ctx.arc(ball.x, ball.y, note.isHoldingOnBall ? r * 1.95 : r * 1.5, 0, Math.PI * 2)
            ctx.strokeStyle = note.isHoldingOnBall ? '#fbbf24' : 'rgba(248, 250, 252, 0.5)'
            ctx.lineWidth = note.isHoldingOnBall ? 4.5 : 2.5
            ctx.stroke()

            if (note.isHoldingOnBall) {
              ctx.fillStyle = 'rgba(251, 191, 36, 0.16)'
              ctx.fill()
            }

            ctx.beginPath()
            ctx.arc(ball.x, ball.y, r * 0.78, 0, Math.PI * 2)
            ctx.fillStyle = note.isHoldingOnBall ? '#fbbf24' : '#f8fafc'
            ctx.fill()
            ctx.strokeStyle = note.phraseColor
            ctx.lineWidth = 4
            ctx.stroke()
          }

          ctx.restore()
          continue
        }

        // Standard Shrinking Tap Circle
        const alpha = Math.min(1, Math.max(0.15, (now - note.spawnTime) / 0.22))
        const approachProgress = Math.max(0, (note.hitTime - now) / g.diff.approachSec)
        const approachR = r + approachProgress * r * 1.65
        const isInPerfectZone = Math.abs(now - note.hitTime) <= g.diff.perfectWin

        ctx.save()
        ctx.globalAlpha = alpha

        // Shrinking Approach Ring
        ctx.beginPath()
        ctx.arc(note.x, note.y, approachR, 0, Math.PI * 2)
        ctx.strokeStyle = isInPerfectZone ? '#fbbf24' : note.phraseColor
        ctx.lineWidth = isInPerfectZone ? 6 : 4.5
        ctx.stroke()

        // Outer white ring
        ctx.beginPath()
        ctx.arc(note.x, note.y, r, 0, Math.PI * 2)
        ctx.fillStyle = '#0f172a'
        ctx.fill()
        ctx.strokeStyle = isInPerfectZone ? '#fef08a' : '#f8fafc'
        ctx.lineWidth = 4
        ctx.stroke()

        // Colored core disk
        ctx.beginPath()
        ctx.arc(note.x, note.y, r - 6, 0, Math.PI * 2)
        ctx.fillStyle = note.phraseColor
        ctx.globalAlpha = alpha * 0.9
        ctx.fill()

        // Glossy inner highlight
        ctx.beginPath()
        ctx.arc(note.x - r * 0.22, note.y - r * 0.24, r * 0.26, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)'
        ctx.fill()

        // Bold phrase number
        ctx.globalAlpha = alpha
        ctx.fillStyle = '#070b14'
        ctx.font = `900 ${Math.round(r * 0.58)}px system-ui, -apple-system, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(note.phraseIndex), note.x, note.y + 1)

        ctx.restore()
      }

      // Render expanding touch ripples (stays visible outside thumb footprint!)
      for (const rip of g.ripples) {
        const t = rip.life / rip.maxLife
        const curR = rip.startR + (rip.endR - rip.startR) * (1 - Math.pow(1 - t, 2))
        ctx.save()
        ctx.globalAlpha = Math.max(0, (1 - t) * 0.8)
        ctx.beginPath()
        ctx.arc(rip.x, rip.y, curR, 0, Math.PI * 2)
        ctx.strokeStyle = rip.color
        ctx.lineWidth = 3.5 * (1 - t * 0.5)
        ctx.stroke()
        ctx.restore()
      }

      // Render multi-touch pointer trails
      if (g.running) {
        for (const ptr of g.activePointers.values()) {
          if (ptr.trail.length > 1) {
            for (let i = 1; i < ptr.trail.length; i++) {
              const p0 = ptr.trail[i - 1]
              const p1 = ptr.trail[i]
              const fade = Math.max(0, 1 - p1.age / 0.24)
              ctx.beginPath()
              ctx.moveTo(p0.x, p0.y)
              ctx.lineTo(p1.x, p1.y)
              ctx.strokeStyle = `rgba(251, 191, 36, ${fade * 0.8})`
              ctx.lineWidth = 11 * fade
              ctx.lineCap = 'round'
              ctx.stroke()
            }
          }
        }
        if (!g.isPortrait && g.hoverTrail.length > 1) {
          for (let i = 1; i < g.hoverTrail.length; i++) {
            const p0 = g.hoverTrail[i - 1]
            const p1 = g.hoverTrail[i]
            const fade = Math.max(0, 1 - p1.age / 0.18)
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.strokeStyle = `rgba(56, 189, 248, ${fade * 0.42})`
            ctx.lineWidth = 6 * fade
            ctx.lineCap = 'round'
            ctx.stroke()
          }
        }
      }

      // Render particles
      for (const p of g.particles) {
        const fade = Math.max(0, 1 - p.life / p.maxLife)
        ctx.save()
        ctx.globalAlpha = fade
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * fade, 0, Math.PI * 2)
        ctx.fillStyle = p.color
        ctx.fill()
        ctx.restore()
      }

      // Render floating hit judgements
      for (const pop of g.popups) {
        const t = pop.life / pop.maxLife
        const fade = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3)
        const scale = t < 0.16 ? 0.8 + (t / 0.16) * 0.35 : 1.0
        ctx.save()
        ctx.globalAlpha = fade
        ctx.translate(pop.x, pop.y)
        ctx.scale(scale, scale)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = '900 24px system-ui, -apple-system, sans-serif'
        ctx.strokeStyle = 'rgba(7, 11, 20, 0.92)'
        ctx.lineWidth = 4.5
        ctx.strokeText(pop.text, 0, 0)
        ctx.fillStyle = pop.color
        ctx.fillText(pop.text, 0, 0)
        if (pop.subtext) {
          ctx.font = '800 12px system-ui, -apple-system, sans-serif'
          ctx.fillStyle = '#f8fafc'
          ctx.fillText(pop.subtext, 0, 20)
        }
        ctx.restore()
      }

      ctx.restore()
      rafId = window.requestAnimationFrame(drawFrame)
    }

    rafId = window.requestAnimationFrame(drawFrame)
    return () => window.cancelAnimationFrame(rafId)
  }, [finishGame, registerJudgement])

  const isFever = hud.combo >= 15

  return (
    <div className="beatGamePage">
      {/* Top Bar */}
      <header className="beatGameHeader">
        <div className="beatGameHeaderLeft">
          <button type="button" className="iconButton" onClick={onBack} aria-label="Go back">
            ←
          </button>
          <div className="runHeaderContent">
            <div className="heroBadge">Element #101 Bt • Rhythm Lab</div>
            <h1 className="runPageTitle textGradient">Beat Rep Agents</h1>
          </div>
        </div>

        <div className="beatGameHeaderControls">
          <button
            type="button"
            className="button secondary"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Mute beat game audio' : 'Unmute beat game audio'}
          >
            {soundEnabled ? '🔊 Sound' : '🔇 Muted'}
          </button>
          {screen === 'playing' && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                gameRef.current.running = false
                gameRef.current.activePointers.clear()
                setScreen('menu')
              }}
            >
              Stop
            </button>
          )}
        </div>
      </header>

      {/* Live HUD Strip */}
      <div className="beatGameHudBar" aria-label="Beat game telemetry">
        <div className="beatGameGaugeBlock">
          <div className="beatGameGaugeHeader">
            <span>{isFever ? '🔥 FEVER' : 'HYPE'}</span>
            <span>{hud.gauge}%</span>
          </div>
          <div className="beatGameGaugeTrack">
            <div
              className={`beatGameGaugeFill ${isFever ? 'is-fever' : hud.gauge < 28 ? 'is-danger' : ''}`}
              style={{ width: `${hud.gauge}%` }}
            />
          </div>
        </div>

        <div className="beatGameProgressBlock">
          <div className="beatGameGaugeHeader">
            <span>
              {difficulty.levelLabel} • {difficulty.name}
            </span>
            <span>{hud.progress}%</span>
          </div>
          <div className="beatGameProgressTrack">
            <div className="beatGameProgressFill" style={{ width: `${hud.progress}%` }} />
          </div>
        </div>

        <div className="beatGameScoreGroup">
          <div className="beatGameStatPill">
            <span>Score</span>
            <strong>{hud.score.toLocaleString()}</strong>
          </div>
          <div className={`beatGameStatPill is-combo ${isFever ? 'is-fever' : ''}`}>
            <span>Combo</span>
            <strong>{hud.combo}×</strong>
          </div>
          <div className="beatGameStatPill beatGameStatPill--acc">
            <span>Accuracy</span>
            <strong>{hud.accuracy.toFixed(1)}%</strong>
          </div>
        </div>
      </div>

      {/* Main Playfield Arena */}
      <div className={`beatGameArena ${isFever ? 'is-fever' : ''}`}>
        <canvas
          ref={canvasRef}
          className="beatGameCanvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label="Beat Rep Agents interactive rhythm playfield"
        />

        {/* Menu Overlay */}
        {screen === 'menu' && (
          <div className="beatGameOverlay">
            <div className="beatGameCard">
              <div>
                <h2 className="beatGameCardTitle">Ready, Agent? Hit the Beat!</h2>
                <p className="beatGameCardSubtitle">
                  Tap shrinking rings right on the beat, drag along curved sliders, and spin the reactor wheel to keep your Hype Gauge alive.
                </p>
              </div>

              <div className="beatGameLegend">
                <div className="beatGameLegendItem">
                  <span className="beatGameLegendIcon">🎯</span>
                  <strong>Tap Rings</strong>
                  <span>Tap right as the shrinking outer ring touches the circle.</span>
                </div>
                <div className="beatGameLegendItem">
                  <span className="beatGameLegendIcon">〰️</span>
                  <strong>Drag Sliders</strong>
                  <span>Hold and drag smoothly along the glowing path with the ball.</span>
                </div>
                <div className="beatGameLegendItem">
                  <span className="beatGameLegendIcon">🌀</span>
                  <strong>Spin Wheel</strong>
                  <span>Hold &amp; circle around the reactor wheel for bonus points!</span>
                </div>
              </div>

              <div className="beatGameDiffSection">
                <div className="beatGameDiffHeading">Difficulty</div>
                <div className="beatGameDiffGrid" role="radiogroup" aria-label="Select difficulty">
                  {DIFFICULTIES.map((d) => {
                    const best = bestScores[d.id]
                    return (
                      <button
                        key={d.id}
                        type="button"
                        role="radio"
                        aria-checked={difficultyId === d.id}
                        className={`beatGameDiffBtn ${difficultyId === d.id ? 'is-active' : ''}`}
                        style={{ '--diff-color': d.color } as React.CSSProperties}
                        onClick={() => selectDifficulty(d.id)}
                      >
                        <div className="beatGameDiffTop">
                          <span className="beatGameDiffTag">{d.tag}</span>
                          {best ? <span className="beatGameDiffRank">{best.grade}</span> : null}
                        </div>
                        <span className="beatGameDiffName">
                          {d.levelLabel} · {d.name}
                        </span>
                        <span className="beatGameDiffMeta">
                          {best ? `Best: ${best.score.toLocaleString()}` : d.detail}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="beatGameStartRow">
                <span className="beatGameKeyHint beatGameKeyHint--desktop">
                  Mouse, touch, or hover + <kbd>Z</kbd>/<kbd>X</kbd>
                </span>
                <span className="beatGameKeyHint beatGameKeyHint--touch">
                  Supports multi-touch — use one or both thumbs!
                </span>
                <button
                  type="button"
                  className="button primary bigButton beatGameStartBtn"
                  onClick={() => startGame(difficulty)}
                >
                  ▶ Start Beat Set
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Results Overlay */}
        {screen === 'results' && results && (
          <div className="beatGameOverlay">
            <div className="beatGameCard">
              <div className="beatGameResultHeader">
                <div>
                  {results.isNewBest && (
                    <div className="beatGameNewRecord" style={{ marginBottom: 8 }}>
                      🏆 NEW PERSONAL BEST!
                    </div>
                  )}
                  <h2 className="beatGameCardTitle">
                    {results.cleared ? 'Set Cleared!' : 'Hype Depleted!'}
                  </h2>
                  <p className="beatGameCardSubtitle">
                    {difficulty.name} • Score <strong>{results.score.toLocaleString()}</strong> • Max Combo{' '}
                    <strong>{results.maxCombo}×</strong> ({results.accuracy.toFixed(1)}%)
                  </p>
                </div>
                <div
                  className="beatGameGradeBadge"
                  style={{ '--grade-color': GRADE_COLORS[results.grade] } as React.CSSProperties}
                  aria-label={`Rank ${results.grade}`}
                >
                  {results.grade}
                </div>
              </div>

              <div className="beatGameResultGrid">
                <div className="beatGameResultCell">
                  <span>300 Perfect</span>
                  <strong style={{ color: '#fbbf24' }}>{results.count300}</strong>
                </div>
                <div className="beatGameResultCell">
                  <span>100 Great</span>
                  <strong style={{ color: '#2dd4bf' }}>{results.count100}</strong>
                </div>
                <div className="beatGameResultCell">
                  <span>50 OK</span>
                  <strong style={{ color: '#38bdf8' }}>{results.count50}</strong>
                </div>
                <div className="beatGameResultCell">
                  <span>Miss</span>
                  <strong style={{ color: '#fb7185' }}>{results.countMiss}</strong>
                </div>
              </div>

              <div className="beatGameActionRow">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => startGame(difficulty)}
                >
                  ↻ Play Again
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setScreen('menu')}
                >
                  Change Track
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="beatGameBottomTip">
        <span>Tip: Follow the numbered sequence (1 → 2 → 3 → 4) and drag smoothly along curved sliders.</span>
        <span>Works with mouse, multi-touch thumbs, or hovering with Z / X keys.</span>
      </div>
    </div>
  )
}
