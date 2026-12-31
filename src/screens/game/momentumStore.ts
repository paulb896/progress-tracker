export type DifficultyId = 'cruise' | 'turbo' | 'apex' | 'hypernova'

export interface DifficultyConfig {
  id: DifficultyId
  label: string
  badge: string
  tagline: string
  color: string
  startTime: number
  timeDrainRate: number // Clock speed multiplier
  terrainAmp: number // Hill steepness multiplier
  speedScale: number // Base & max speed multiplier
  gravityScale: number // Snappier gravity on harder tiers
  perfectAlignMin: number // Landing tangent alignment threshold
  uphillSpeedKeep: number // Speed fraction kept on bad uphill thud
  uphillTimePenalty: number // Seconds lost on hard uphill thud
  cleanLandingTimeBonus: number // Free seconds on non-perfect landing (0 on Hard/Insane!)
  perfectTimeBonus: number // Seconds gained on downhill Perfect Pump
  minLoopEntrySpeed: number // Speed needed to enter 360° loop (0 = auto-assist)
  barriersPerChunk: number // Crimson Laser Rail Barriers per chunk
  minesPerChunk: number // Mid-air Plasma Mines per chunk
  movingMines: boolean // Oscillating vertical mines on Hypernova
  skyRailHazards: boolean // Barriers on Sky-Rails on Hypernova
  hazardTimePenalty: number // Seconds lost on hazard hit
  hazardSpeedKeep: number // Speed fraction kept after hazard hit
  maxShields: number // 0 = unlimited (time-only); >0 = Hull Shield lives (Hypernova = 3)
  scoreMultiplier: number
  pointsMultiplier: number
}

export const DIFFICULTY_CATALOG: DifficultyConfig[] = [
  {
    id: 'cruise',
    label: 'Cruise',
    badge: 'EASY · 1.0×',
    tagline: 'No hazards · Forgiving landings & auto-loops',
    color: '#34d399',
    startTime: 40,
    timeDrainRate: 1.0,
    terrainAmp: 1.0,
    speedScale: 1.0,
    gravityScale: 1.0,
    perfectAlignMin: 0.7,
    uphillSpeedKeep: 0.84,
    uphillTimePenalty: 0,
    cleanLandingTimeBonus: 1,
    perfectTimeBonus: 3,
    minLoopEntrySpeed: 0,
    barriersPerChunk: 0,
    minesPerChunk: 0,
    movingMines: false,
    skyRailHazards: false,
    hazardTimePenalty: 0,
    hazardSpeedKeep: 1.0,
    maxShields: 0,
    scoreMultiplier: 1.0,
    pointsMultiplier: 1.0,
  },
  {
    id: 'turbo',
    label: 'Turbo',
    badge: 'NORMAL · 1.5×',
    tagline: 'Laser barriers · Steeper hills & real uphill drag',
    color: '#38bdf8',
    startTime: 32,
    timeDrainRate: 1.16,
    terrainAmp: 1.16,
    speedScale: 1.12,
    gravityScale: 1.08,
    perfectAlignMin: 0.77,
    uphillSpeedKeep: 0.68,
    uphillTimePenalty: 1.0,
    cleanLandingTimeBonus: 0,
    perfectTimeBonus: 2,
    minLoopEntrySpeed: 14.0,
    barriersPerChunk: 1,
    minesPerChunk: 1,
    movingMines: false,
    skyRailHazards: false,
    hazardTimePenalty: 3.0,
    hazardSpeedKeep: 0.58,
    maxShields: 0,
    scoreMultiplier: 1.5,
    pointsMultiplier: 1.5,
  },
  {
    id: 'apex',
    label: 'Apex',
    badge: 'HARD · 2.2×',
    tagline: 'Speed-gated loops · Barriers & Plasma Mines · Tight clock',
    color: '#fb923c',
    startTime: 26,
    timeDrainRate: 1.35,
    terrainAmp: 1.32,
    speedScale: 1.22,
    gravityScale: 1.18,
    perfectAlignMin: 0.83,
    uphillSpeedKeep: 0.56,
    uphillTimePenalty: 2.0,
    cleanLandingTimeBonus: 0,
    perfectTimeBonus: 2,
    minLoopEntrySpeed: 18.0,
    barriersPerChunk: 2,
    minesPerChunk: 2,
    movingMines: false,
    skyRailHazards: false,
    hazardTimePenalty: 4.5,
    hazardSpeedKeep: 0.48,
    maxShields: 0,
    scoreMultiplier: 2.2,
    pointsMultiplier: 2.2,
  },
  {
    id: 'hypernova',
    label: 'Hypernova',
    badge: 'INSANE · 3.2×',
    tagline: '3 Hull Shields · Moving mines · Extreme velocity & drops',
    color: '#fb7185',
    startTime: 22,
    timeDrainRate: 1.52,
    terrainAmp: 1.44,
    speedScale: 1.32,
    gravityScale: 1.26,
    perfectAlignMin: 0.87,
    uphillSpeedKeep: 0.48,
    uphillTimePenalty: 2.5,
    cleanLandingTimeBonus: 0,
    perfectTimeBonus: 1.5,
    minLoopEntrySpeed: 21.5,
    barriersPerChunk: 2,
    minesPerChunk: 3,
    movingMines: true,
    skyRailHazards: true,
    hazardTimePenalty: 5.0,
    hazardSpeedKeep: 0.42,
    maxShields: 3,
    scoreMultiplier: 3.2,
    pointsMultiplier: 3.2,
  },
]

export function getDifficultyConfig(id: DifficultyId): DifficultyConfig {
  return DIFFICULTY_CATALOG.find((d) => d.id === id) ?? DIFFICULTY_CATALOG[1]
}

export type UpgradeId =
  | 'airThrusters'
  | 'dashCapacitor'
  | 'chronoCore'
  | 'elasticCore'
  | 'fluxMagnet'
  | 'kineticReactor'
  | 'chronoBattery'

export type BoosterId = 'headstartDash' | 'doublePoints' | 'powerupSurge'

export type SkinId = 'chrome' | 'solarGold' | 'plasmaObsidian' | 'emeraldReactor' | 'prismaticNova'

export type PowerupKind =
  | 'doubleJump'
  | 'dash'
  | 'freeze'
  | 'doubleBounce'
  | 'magnet'
  | 'overdrive'

export interface UpgradeDefinition {
  id: UpgradeId
  name: string
  icon: string
  color: string
  maxLevel: number
  costs: number[]
  shortDesc: string
  levelEffect: (level: number) => string
}

export interface BoosterDefinition {
  id: BoosterId
  name: string
  icon: string
  color: string
  cost: number
  description: string
}

export interface SkinDefinition {
  id: SkinId
  name: string
  icon: string
  cost: number
  sphereColor: string
  metalness: number
  roughness: number
  ringPrimary: string
  ringSecondary: string
  trailColor: string
  prismatic?: boolean
  previewGradient: string
}

export interface PowerupMeta {
  kind: PowerupKind
  name: string
  shortLabel: string
  icon: string
  color: string
  description: string
}

export const POWERUP_META: Record<PowerupKind, PowerupMeta> = {
  doubleJump: {
    kind: 'doubleJump',
    name: 'Air Jump',
    shortLabel: 'AIR JUMP',
    icon: '🪽',
    color: '#22d3ee',
    description: 'Adds mid-air jump charges (W / ↑ / Hop).',
  },
  dash: {
    kind: 'dash',
    name: 'Hyper Dash',
    shortLabel: 'DASH',
    icon: '🚀',
    color: '#fb923c',
    description: 'Blasts forward at ultra-speed with zero drop (Shift / E / →).',
  },
  freeze: {
    kind: 'freeze',
    name: 'Chrono Freeze',
    shortLabel: 'FREEZE',
    icon: '❄️',
    color: '#67e8f9',
    description: 'Freezes countdown timer & grants crisp low-G air glide.',
  },
  doubleBounce: {
    kind: 'doubleBounce',
    name: 'Double Bounce',
    shortLabel: 'BOUNCE',
    icon: '🔮',
    color: '#f472b6',
    description: 'Super-bounces off hills for huge height, speed & combo!',
  },
  magnet: {
    kind: 'magnet',
    name: 'Flux Magnet',
    shortLabel: 'MAGNET',
    icon: '🧲',
    color: '#a855f7',
    description: 'Pulls nearby Orbs, Powerups, and widens Portal capture.',
  },
  overdrive: {
    kind: 'overdrive',
    name: 'Overdrive',
    shortLabel: 'OVERDRIVE',
    icon: '🔥',
    color: '#34d399',
    description: 'Raises max speed, 2× score gain, and protects combo.',
  },
}

export const UPGRADE_CATALOG: UpgradeDefinition[] = [
  {
    id: 'airThrusters',
    name: 'Air Thrusters',
    icon: '🪽',
    color: '#22d3ee',
    maxLevel: 4,
    costs: [200, 450, 850, 1400],
    shortDesc: 'Passive mid-air jumps every launch + stronger thruster lift',
    levelEffect: (lv) =>
      lv === 0
        ? 'Pickup only (+2 charges)'
        : `${lv} passive air jump${lv > 1 ? 's' : ''} + ${lv * 8}% thrust`,
  },
  {
    id: 'dashCapacitor',
    name: 'Dash Capacitor',
    icon: '🚀',
    color: '#fb923c',
    maxLevel: 4,
    costs: [250, 520, 950, 1550],
    shortDesc: 'Start with Dash charges & auto-recharge on checkpoints',
    levelEffect: (lv) =>
      lv === 0
        ? 'Pickup only'
        : `Start +${lv} dash · +${(lv * 0.08).toFixed(2)}s surge`,
  },
  {
    id: 'chronoCore',
    name: 'Chrono Core',
    icon: '❄️',
    color: '#67e8f9',
    maxLevel: 4,
    costs: [220, 480, 900, 1500],
    shortDesc: 'Longer Chrono Freeze duration + frozen score bonus',
    levelEffect: (lv) => `${6 + lv * 1.5}s freeze · +${lv * 25}% frozen score`,
  },
  {
    id: 'elasticCore',
    name: 'Elastic Core',
    icon: '🔮',
    color: '#f472b6',
    maxLevel: 4,
    costs: [220, 500, 920, 1500],
    shortDesc: 'Extra Double Bounce charges & stronger elastic launch',
    levelEffect: (lv) => `${2 + lv} bounce charges · +${lv * 10}% height`,
  },
  {
    id: 'fluxMagnet',
    name: 'Flux Magnet',
    icon: '🧲',
    color: '#a855f7',
    maxLevel: 4,
    costs: [180, 420, 800, 1300],
    shortDesc: 'Passive orb pull radius + longer Magnet powerup',
    levelEffect: (lv) =>
      lv === 0
        ? 'No passive pull · 10s pickup'
        : `${(2.8 + lv * 1.35).toFixed(1)}m passive pull · ${10 + lv * 2}s`,
  },
  {
    id: 'kineticReactor',
    name: 'Kinetic Reactor',
    icon: '⚡',
    color: '#34d399',
    maxLevel: 4,
    costs: [300, 650, 1150, 1850],
    shortDesc: 'Higher top speed cap & stronger downhill pump drive',
    levelEffect: (lv) =>
      lv === 0
        ? 'Base top speed (126 km/h)'
        : `+${Math.round(lv * 1.6 * 4.2)} km/h cap · +${lv * 12}% pump`,
  },
  {
    id: 'chronoBattery',
    name: 'Chrono Battery',
    icon: '⏱️',
    color: '#fbbf24',
    maxLevel: 4,
    costs: [240, 540, 980, 1600],
    shortDesc: 'Adds permanent extra seconds to your starting timer',
    levelEffect: (lv) => `${45 + lv * 5}s start time`,
  },
]

export const BOOSTER_CATALOG: BoosterDefinition[] = [
  {
    id: 'headstartDash',
    name: 'Headstart Dash',
    icon: '🚀',
    color: '#fb923c',
    cost: 150,
    description: 'Launch next run at blazing speed with +2 extra Dash charges.',
  },
  {
    id: 'powerupSurge',
    name: 'Powerup Surge',
    icon: '✨',
    color: '#f472b6',
    cost: 200,
    description: 'Start with Magnet + Double Bounce active and extra powerups on track.',
  },
  {
    id: 'doublePoints',
    name: '2× Points Chip',
    icon: '💎',
    color: '#34d399',
    cost: 250,
    description: 'Doubles all Store Points earned at the end of your next run.',
  },
]

export const SKIN_CATALOG: SkinDefinition[] = [
  {
    id: 'chrome',
    name: 'Liquid Chrome',
    icon: '⚪',
    cost: 0,
    sphereColor: '#f1f5f9',
    metalness: 1.0,
    roughness: 0.05,
    ringPrimary: '#22d3ee',
    ringSecondary: '#e0f2fe',
    trailColor: '#22d3ee',
    previewGradient: 'linear-gradient(135deg, #f8fafc 0%, #94a3b8 50%, #22d3ee 100%)',
  },
  {
    id: 'solarGold',
    name: 'Solar Gold',
    icon: '🟡',
    cost: 550,
    sphereColor: '#fcd34d',
    metalness: 1.0,
    roughness: 0.07,
    ringPrimary: '#fb923c',
    ringSecondary: '#fef08a',
    trailColor: '#f59e0b',
    previewGradient: 'linear-gradient(135deg, #fef08a 0%, #f59e0b 55%, #ea580c 100%)',
  },
  {
    id: 'plasmaObsidian',
    name: 'Plasma Obsidian',
    icon: '🟣',
    cost: 900,
    sphereColor: '#475569',
    metalness: 0.96,
    roughness: 0.08,
    ringPrimary: '#e879f9',
    ringSecondary: '#a855f7',
    trailColor: '#d946ef',
    previewGradient: 'linear-gradient(135deg, #1e293b 0%, #6d28d9 55%, #f0abfc 100%)',
  },
  {
    id: 'emeraldReactor',
    name: 'Emerald Reactor',
    icon: '🟢',
    cost: 1250,
    sphereColor: '#6ee7b7',
    metalness: 0.98,
    roughness: 0.06,
    ringPrimary: '#34d399',
    ringSecondary: '#a7f3d0',
    trailColor: '#10b981',
    previewGradient: 'linear-gradient(135deg, #d1fae5 0%, #10b981 55%, #065f46 100%)',
  },
  {
    id: 'prismaticNova',
    name: 'Prismatic Nova',
    icon: '🌈',
    cost: 1900,
    sphereColor: '#f8fafc',
    metalness: 1.0,
    roughness: 0.03,
    ringPrimary: '#38bdf8',
    ringSecondary: '#f472b6',
    trailColor: '#38bdf8',
    prismatic: true,
    previewGradient: 'linear-gradient(135deg, #22d3ee 0%, #a855f7 38%, #f472b6 70%, #fbbf24 100%)',
  },
]

export interface MomentumStoreState {
  points: number
  totalPointsEarned: number
  selectedDifficulty: DifficultyId
  highScoresByDifficulty: Record<DifficultyId, number>
  upgrades: Record<UpgradeId, number>
  boosters: Record<BoosterId, number>
  armedBoosters: Record<BoosterId, boolean>
  unlockedSkins: SkinId[]
  equippedSkin: SkinId
}

export interface RunLoadout {
  difficulty: DifficultyConfig
  upgrades: Record<UpgradeId, number>
  activeBoosters: Record<BoosterId, boolean>
  skin: SkinDefinition
}

const STORE_STORAGE_KEY = 'gym_press_momentum_store_v1'

export function createDefaultStoreState(): MomentumStoreState {
  return {
    points: 300,
    totalPointsEarned: 300,
    selectedDifficulty: 'turbo',
    highScoresByDifficulty: {
      cruise: 0,
      turbo: 0,
      apex: 0,
      hypernova: 0,
    },
    upgrades: {
      airThrusters: 0,
      dashCapacitor: 0,
      chronoCore: 0,
      elasticCore: 0,
      fluxMagnet: 0,
      kineticReactor: 0,
      chronoBattery: 0,
    },
    boosters: {
      headstartDash: 0,
      doublePoints: 0,
      powerupSurge: 0,
    },
    armedBoosters: {
      headstartDash: false,
      doublePoints: false,
      powerupSurge: false,
    },
    unlockedSkins: ['chrome'],
    equippedSkin: 'chrome',
  }
}

export function loadMomentumStore(): MomentumStoreState {
  const def = createDefaultStoreState()
  try {
    const raw = localStorage.getItem(STORE_STORAGE_KEY)
    if (!raw) return def
    const parsed = JSON.parse(raw) as Partial<MomentumStoreState>
    const upgrades = { ...def.upgrades }
    if (parsed.upgrades) {
      for (const u of UPGRADE_CATALOG) {
        const v = Number(parsed.upgrades[u.id])
        if (Number.isFinite(v)) {
          upgrades[u.id] = Math.max(0, Math.min(u.maxLevel, Math.floor(v)))
        }
      }
    }
    const boosters = { ...def.boosters }
    const armedBoosters = { ...def.armedBoosters }
    if (parsed.boosters) {
      for (const b of BOOSTER_CATALOG) {
        const count = Number(parsed.boosters[b.id])
        if (Number.isFinite(count) && count > 0) {
          boosters[b.id] = Math.floor(count)
        }
      }
    }
    if (parsed.armedBoosters) {
      for (const b of BOOSTER_CATALOG) {
        armedBoosters[b.id] = Boolean(parsed.armedBoosters[b.id]) && boosters[b.id] > 0
      }
    }
    const validSkinIds = new Set(SKIN_CATALOG.map((s) => s.id))
    const unlockedSet = new Set<SkinId>(['chrome'])
    if (Array.isArray(parsed.unlockedSkins)) {
      for (const s of parsed.unlockedSkins) {
        if (validSkinIds.has(s)) unlockedSet.add(s)
      }
    }
    const equippedSkin =
      parsed.equippedSkin && unlockedSet.has(parsed.equippedSkin) ? parsed.equippedSkin : 'chrome'

    const validDiffs = new Set(DIFFICULTY_CATALOG.map((d) => d.id))
    const selectedDifficulty: DifficultyId =
      parsed.selectedDifficulty && validDiffs.has(parsed.selectedDifficulty)
        ? parsed.selectedDifficulty
        : def.selectedDifficulty

    const highScoresByDifficulty = { ...def.highScoresByDifficulty }
    if (parsed.highScoresByDifficulty) {
      for (const d of DIFFICULTY_CATALOG) {
        const hs = Number(parsed.highScoresByDifficulty[d.id])
        if (Number.isFinite(hs) && hs > 0) {
          highScoresByDifficulty[d.id] = Math.floor(hs)
        }
      }
    }

    return {
      points: Number.isFinite(Number(parsed.points)) ? Math.max(0, Math.floor(Number(parsed.points))) : 0,
      totalPointsEarned: Number.isFinite(Number(parsed.totalPointsEarned))
        ? Math.max(0, Math.floor(Number(parsed.totalPointsEarned)))
        : 0,
      selectedDifficulty,
      highScoresByDifficulty,
      upgrades,
      boosters,
      armedBoosters,
      unlockedSkins: Array.from(unlockedSet),
      equippedSkin,
    }
  } catch {
    return def
  }
}

export function saveMomentumStore(store: MomentumStoreState): void {
  try {
    localStorage.setItem(STORE_STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Ignore storage quota errors
  }
}

export function getSkinById(id: SkinId): SkinDefinition {
  return SKIN_CATALOG.find((s) => s.id === id) ?? SKIN_CATALOG[0]
}

export function buildRunLoadout(store: MomentumStoreState): RunLoadout {
  return {
    difficulty: getDifficultyConfig(store.selectedDifficulty),
    upgrades: { ...store.upgrades },
    activeBoosters: {
      headstartDash: store.armedBoosters.headstartDash && store.boosters.headstartDash > 0,
      doublePoints: store.armedBoosters.doublePoints && store.boosters.doublePoints > 0,
      powerupSurge: store.armedBoosters.powerupSurge && store.boosters.powerupSurge > 0,
    },
    skin: getSkinById(store.equippedSkin),
  }
}

export function calculateRunPointsReward(
  finalScore: number,
  orbsCollected: number,
  powerupsCollected: number,
  doublePointsActive: boolean,
  difficultyPointsMult = 1.0
): number {
  const base = Math.max(15, Math.floor(finalScore / 5)) + orbsCollected * 12 + powerupsCollected * 25
  const scaled = Math.round(base * difficultyPointsMult)
  return doublePointsActive ? scaled * 2 : scaled
}
