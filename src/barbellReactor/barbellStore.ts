export type LiftStyle = 'ohp' | 'bench' | 'deadlift'
export type PressDifficulty = 'easy' | 'normal' | 'hard' | 'elite'
export type GameMode = 'ladder' | 'blitz'
export type BarbellSkinId = 'chrome' | 'obsidian' | 'solarGold' | 'emeraldReactor' | 'prismaticNova'
export type ReactorUpgradeId = 'liquidChalk' | 'knurlTorque' | 'safetyPins' | 'reactorCore'

export interface LiftStyleConfig {
  id: LiftStyle
  label: string
  fullName: string
  shortVerb: string
  gripHalfWidth: number // meters from center of bar
}

export const LIFT_STYLES: LiftStyleConfig[] = [
  { id: 'ohp', label: 'OHP', fullName: 'Overhead Press', shortVerb: 'PRESS', gripHalfWidth: 0.36 },
  { id: 'bench', label: 'Bench', fullName: 'Bench Press', shortVerb: 'PRESS', gripHalfWidth: 0.42 },
  { id: 'deadlift', label: 'Deadlift', fullName: 'Deadlift', shortVerb: 'PULL', gripHalfWidth: 0.31 },
]

export interface DifficultyConfig {
  id: PressDifficulty
  label: string
  badge: string
  color: string
  speedMult: number
  zoneMult: number
  gravityMult: number
  tapMult: number
  pointsMult: number
  tempoSurge: number // Non-linear needle velocity modulation on Hard/Elite
  tagline: string
}

export const PRESS_DIFFICULTIES: DifficultyConfig[] = [
  {
    id: 'easy',
    label: 'Easy',
    badge: '1.0×',
    color: '#34d399',
    speedMult: 0.78,
    zoneMult: 1.24,
    gravityMult: 0.76,
    tapMult: 1.2,
    pointsMult: 1.0,
    tempoSurge: 0,
    tagline: 'Wide sweet spot · Smooth bar tempo',
  },
  {
    id: 'normal',
    label: 'Normal',
    badge: '1.5×',
    color: '#38bdf8',
    speedMult: 1.0,
    zoneMult: 1.0,
    gravityMult: 1.0,
    tapMult: 1.0,
    pointsMult: 1.5,
    tempoSurge: 0.08,
    tagline: 'Competition pace · Shifting targets',
  },
  {
    id: 'hard',
    label: 'Hard',
    badge: '2.2×',
    color: '#fb923c',
    speedMult: 1.28,
    zoneMult: 0.78,
    gravityMult: 1.22,
    tapMult: 0.88,
    pointsMult: 2.2,
    tempoSurge: 0.22,
    tagline: 'Variable cadence · Heavy sticking points',
  },
  {
    id: 'elite',
    label: 'Elite',
    badge: '3.2×',
    color: '#fb7185',
    speedMult: 1.46,
    zoneMult: 0.66,
    gravityMult: 1.38,
    tapMult: 0.82,
    pointsMult: 3.2,
    tempoSurge: 0.34,
    tagline: 'World Finals tempo · Brutal grinds · 3.2× PTS',
  },
]

export function getDifficultyConfig(id: PressDifficulty): DifficultyConfig {
  return PRESS_DIFFICULTIES.find((d) => d.id === id) ?? PRESS_DIFFICULTIES[1]
}

export interface BarbellSkinDef {
  id: BarbellSkinId
  name: string
  icon: string
  cost: number
  shaftColor: string
  shaftMetalness: number
  shaftRoughness: number
  sleeveColor: string
  sleeveMetalness: number
  sleeveRoughness: number
  collarColor: string
  accentColor: string
  platePalette: {
    p45: string
    p25: string
    p10: string
    p5: string
    rim: string
    text: string
  }
  prismatic?: boolean
  previewGradient: string
}

export const BARBELL_SKINS: BarbellSkinDef[] = [
  {
    id: 'chrome',
    name: 'Olympic Chrome',
    icon: '⚪',
    cost: 0,
    shaftColor: '#cbd5e1',
    shaftMetalness: 0.92,
    shaftRoughness: 0.22,
    sleeveColor: '#f8fafc',
    sleeveMetalness: 1.0,
    sleeveRoughness: 0.06,
    collarColor: '#38bdf8',
    accentColor: '#22d3ee',
    platePalette: {
      p45: '#dc2626', // Competition Crimson Red
      p25: '#eab308', // Competition Yellow
      p10: '#16a34a', // Competition Green
      p5: '#e2e8f0',  // Ceramic White
      rim: '#1e293b',
      text: '#f8fafc',
    },
    previewGradient: 'linear-gradient(135deg, #f8fafc 0%, #64748b 48%, #dc2626 100%)',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Powerbar',
    icon: '⚫',
    cost: 300,
    shaftColor: '#1e293b',
    shaftMetalness: 0.85,
    shaftRoughness: 0.32,
    sleeveColor: '#475569',
    sleeveMetalness: 0.96,
    sleeveRoughness: 0.14,
    collarColor: '#f43f5e',
    accentColor: '#fb7185',
    platePalette: {
      p45: '#18181b',
      p25: '#27272a',
      p10: '#3f3f46',
      p5: '#52525b',
      rim: '#f43f5e',
      text: '#fda4af',
    },
    previewGradient: 'linear-gradient(135deg, #09090b 0%, #27272a 55%, #f43f5e 100%)',
  },
  {
    id: 'solarGold',
    name: '24K Trophy Gold',
    icon: '🟡',
    cost: 600,
    shaftColor: '#f59e0b',
    shaftMetalness: 0.98,
    shaftRoughness: 0.12,
    sleeveColor: '#fde047',
    sleeveMetalness: 1.0,
    sleeveRoughness: 0.06,
    collarColor: '#fbbf24',
    accentColor: '#fbbf24',
    platePalette: {
      p45: '#1c1917',
      p25: '#292524',
      p10: '#44403c',
      p5: '#78716c',
      rim: '#fbbf24',
      text: '#fde68a',
    },
    previewGradient: 'linear-gradient(135deg, #fef08a 0%, #f59e0b 55%, #78350f 100%)',
  },
  {
    id: 'emeraldReactor',
    name: 'Emerald Isotope',
    icon: '🟢',
    cost: 900,
    shaftColor: '#94a3b8',
    shaftMetalness: 0.94,
    shaftRoughness: 0.18,
    sleeveColor: '#6ee7b7',
    sleeveMetalness: 0.98,
    sleeveRoughness: 0.08,
    collarColor: '#10b981',
    accentColor: '#34d399',
    platePalette: {
      p45: '#065f46',
      p25: '#0f766e',
      p10: '#047857',
      p5: '#14b8a6',
      rim: '#34d399',
      text: '#d1fae5',
    },
    previewGradient: 'linear-gradient(135deg, #d1fae5 0%, #10b981 55%, #064e3b 100%)',
  },
  {
    id: 'prismaticNova',
    name: 'Prismatic Titanium',
    icon: '🌈',
    cost: 1400,
    shaftColor: '#e2e8f0',
    shaftMetalness: 1.0,
    shaftRoughness: 0.05,
    sleeveColor: '#f8fafc',
    sleeveMetalness: 1.0,
    sleeveRoughness: 0.03,
    collarColor: '#c084fc',
    accentColor: '#38bdf8',
    platePalette: {
      p45: '#312e81',
      p25: '#701a75',
      p10: '#155e75',
      p5: '#e0f2fe',
      rim: '#c084fc',
      text: '#f8fafc',
    },
    prismatic: true,
    previewGradient: 'linear-gradient(135deg, #22d3ee 0%, #a855f7 38%, #f472b6 70%, #fbbf24 100%)',
  },
]

export function getBarbellSkin(id: BarbellSkinId): BarbellSkinDef {
  return BARBELL_SKINS.find((s) => s.id === id) ?? BARBELL_SKINS[0]
}

export interface UpgradeDef {
  id: ReactorUpgradeId
  name: string
  icon: string
  color: string
  maxLevel: number
  costs: number[]
  shortDesc: string
  effectLabel: (level: number) => string
}

export const REACTOR_UPGRADES: UpgradeDef[] = [
  {
    id: 'liquidChalk',
    name: 'Liquid Chalk',
    icon: '☁️',
    color: '#e2e8f0',
    maxLevel: 3,
    costs: [140, 320, 620],
    shortDesc: 'Wider sweet-spot bonus & extra chalked reps per activation',
    effectLabel: (lv) =>
      lv === 0 ? '+22% zone · 2 reps' : `+${22 + lv * 9}% zone · ${2 + lv} reps`,
  },
  {
    id: 'knurlTorque',
    name: 'Knurl Torque',
    icon: '⚡',
    color: '#fbbf24',
    maxLevel: 3,
    costs: [160, 360, 680],
    shortDesc: 'Stronger bar drive per tap during sticking-point Grinds',
    effectLabel: (lv) => (lv === 0 ? 'Base grind tap power' : `+${lv * 14}% grind tap force`),
  },
  {
    id: 'safetyPins',
    name: 'Safety Pins',
    icon: '🛡️',
    color: '#38bdf8',
    maxLevel: 3,
    costs: [220, 480, 880],
    shortDesc: 'Rack pins catch a missed lift per run without losing streak',
    effectLabel: (lv) => (lv === 0 ? 'No auto-catch' : `${lv} safety catch${lv > 1 ? 'es' : ''} / run`),
  },
  {
    id: 'reactorCore',
    name: 'Reactor Core',
    icon: '🔥',
    color: '#34d399',
    maxLevel: 3,
    costs: [200, 440, 820],
    shortDesc: 'Charges Overdrive faster & extends bullet-time focus window',
    effectLabel: (lv) => `${8 + lv * 2}s Overdrive · +${lv * 20}% charge`,
  },
]

export interface PlateSpec {
  weight: 45 | 25 | 10 | 5
  radius: number // meters
  thickness: number // meters
  label: string
}

const WEIGHT_STEPS = [135, 185, 225, 275, 315, 365, 405, 455, 495, 545, 585, 635, 675, 725, 765, 815]

export function getWeightForLevel(level: number): number {
  if (level < 0) return WEIGHT_STEPS[0]
  if (level < WEIGHT_STEPS.length) return WEIGHT_STEPS[level]
  return WEIGHT_STEPS[WEIGHT_STEPS.length - 1] + (level - (WEIGHT_STEPS.length - 1)) * 50
}

export function getCalibratedPlates(weightLbs: number): PlateSpec[] {
  let perSide = Math.max(0, Math.round((weightLbs - 45) / 2))
  const plates: PlateSpec[] = []

  // Calibrated IPF-style competition thickness so up to 8×45lb fits cleanly on 41.5cm sleeve
  const num45 = Math.min(8, Math.floor(perSide / 45))
  const thin45 = num45 >= 5 ? 0.036 : 0.044
  for (let i = 0; i < num45; i++) {
    plates.push({ weight: 45, radius: 0.225, thickness: thin45, label: '45' })
  }
  perSide -= num45 * 45

  while (perSide >= 25 && plates.length < 9) {
    plates.push({ weight: 25, radius: 0.188, thickness: 0.032, label: '25' })
    perSide -= 25
  }
  while (perSide >= 10 && plates.length < 10) {
    plates.push({ weight: 10, radius: 0.145, thickness: 0.022, label: '10' })
    perSide -= 10
  }
  if (perSide >= 5 && plates.length < 10) {
    plates.push({ weight: 5, radius: 0.115, thickness: 0.017, label: '5' })
  }
  return plates
}

export interface ZoneConfig {
  center: number
  grindStart: number
  grindEnd: number
  goodStart: number
  goodEnd: number
  perfectStart: number
  perfectEnd: number
  speed: number
  gravityMult: number
  tapMult: number
  tempoSurge: number
  pointsMult: number
}

export function getZoneConfig(
  level: number,
  center: number,
  diffId: PressDifficulty,
  chalkActive: boolean,
  chalkLevel: number,
  overdriveActive: boolean
): ZoneConfig {
  const diff = getDifficultyConfig(diffId)
  const chalkZoneBoost = chalkActive ? 1.22 + chalkLevel * 0.09 : 1.0
  const overdriveSlow = overdriveActive ? 0.72 : 1.0

  const goodWidth = Math.min(0.48, Math.max(0.105, (0.34 - level * 0.018) * diff.zoneMult * chalkZoneBoost))
  const perfectWidth = Math.min(0.19, Math.max(0.044, (0.112 - level * 0.0045) * diff.zoneMult * chalkZoneBoost))
  const grindPad = Math.max(0.065, 0.092 * diff.zoneMult * (chalkActive ? 1.08 : 1.0))
  const speed = Math.min(4.6, (1.42 + level * 0.175) * diff.speedMult * overdriveSlow)

  const halfGood = goodWidth / 2
  const halfPerfect = perfectWidth / 2
  const halfGrind = halfGood + grindPad
  const clampedCenter = Math.max(halfGrind + 0.03, Math.min(1 - halfGrind - 0.03, center))

  return {
    center: clampedCenter,
    grindStart: clampedCenter - halfGrind,
    grindEnd: clampedCenter + halfGrind,
    goodStart: clampedCenter - halfGood,
    goodEnd: clampedCenter + halfGood,
    perfectStart: clampedCenter - halfPerfect,
    perfectEnd: clampedCenter + halfPerfect,
    speed,
    gravityMult: diff.gravityMult * (overdriveActive ? 0.78 : 1.0),
    tapMult: diff.tapMult * (overdriveActive ? 1.38 : 1.0) * (chalkActive ? 1.12 : 1.0),
    tempoSurge: overdriveActive ? 0 : diff.tempoSurge,
    pointsMult: diff.pointsMult * (overdriveActive ? 2.0 : 1.0),
  }
}

export function pickNextCenter(nextLevel: number): number {
  if (nextLevel < 2) return 0.5
  return 0.28 + Math.random() * 0.44
}

export interface SavedMiniGameStats {
  bestPrLbs: number
  bestStreak: number
}

export interface BarbellArmoryState {
  points: number
  totalReps: number
  bestBlitzLbs: number
  upgrades: Record<ReactorUpgradeId, number>
  unlockedSkins: BarbellSkinId[]
  equippedSkin: BarbellSkinId
}

export const ENABLED_STORAGE_KEY = 'progress-tracker:lift-minigame-enabled:v1'
export const STATS_STORAGE_KEY = 'progress-tracker:lift-minigame-stats:v2'
export const DIFF_STORAGE_KEY = 'progress-tracker:lift-minigame-diff:v1'
export const ARMORY_STORAGE_KEY = 'progress-tracker:barbell-reactor-armory:v1'

export function loadSavedStats(): SavedMiniGameStats {
  try {
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedMiniGameStats>
      return {
        bestPrLbs: typeof parsed.bestPrLbs === 'number' ? parsed.bestPrLbs : 0,
        bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      }
    }
    const legacy = window.localStorage.getItem('progress-tracker:lift-minigame-stats:v1')
    if (legacy) {
      const parsed = JSON.parse(legacy) as { bestWeightLbs?: number; bestStreak?: number }
      return {
        bestPrLbs: typeof parsed.bestWeightLbs === 'number' ? parsed.bestWeightLbs : 0,
        bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { bestPrLbs: 0, bestStreak: 0 }
}

export function saveMiniGameStats(stats: SavedMiniGameStats): void {
  try {
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats))
  } catch {
    // Ignore storage errors
  }
}

export function createDefaultArmoryState(): BarbellArmoryState {
  return {
    points: 150,
    totalReps: 0,
    bestBlitzLbs: 0,
    upgrades: {
      liquidChalk: 0,
      knurlTorque: 0,
      safetyPins: 0,
      reactorCore: 0,
    },
    unlockedSkins: ['chrome'],
    equippedSkin: 'chrome',
  }
}

export function loadArmoryState(): BarbellArmoryState {
  const def = createDefaultArmoryState()
  try {
    const raw = window.localStorage.getItem(ARMORY_STORAGE_KEY)
    if (!raw) return def
    const parsed = JSON.parse(raw) as Partial<BarbellArmoryState>

    const upgrades = { ...def.upgrades }
    if (parsed.upgrades) {
      for (const u of REACTOR_UPGRADES) {
        const v = Number(parsed.upgrades[u.id])
        if (Number.isFinite(v)) {
          upgrades[u.id] = Math.max(0, Math.min(u.maxLevel, Math.floor(v)))
        }
      }
    }

    const validSkinIds = new Set(BARBELL_SKINS.map((s) => s.id))
    const unlocked = new Set<BarbellSkinId>(['chrome'])
    if (Array.isArray(parsed.unlockedSkins)) {
      for (const s of parsed.unlockedSkins) {
        if (validSkinIds.has(s)) unlocked.add(s)
      }
    }

    const equippedSkin: BarbellSkinId =
      parsed.equippedSkin && unlocked.has(parsed.equippedSkin) ? parsed.equippedSkin : 'chrome'

    return {
      points: Number.isFinite(Number(parsed.points)) ? Math.max(0, Math.floor(Number(parsed.points))) : def.points,
      totalReps: Number.isFinite(Number(parsed.totalReps)) ? Math.max(0, Math.floor(Number(parsed.totalReps))) : 0,
      bestBlitzLbs: Number.isFinite(Number(parsed.bestBlitzLbs))
        ? Math.max(0, Math.floor(Number(parsed.bestBlitzLbs)))
        : 0,
      upgrades,
      unlockedSkins: Array.from(unlocked),
      equippedSkin,
    }
  } catch {
    return def
  }
}

export function saveArmoryState(state: BarbellArmoryState): void {
  try {
    window.localStorage.setItem(ARMORY_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage errors
  }
}
