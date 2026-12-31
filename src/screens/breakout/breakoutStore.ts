export type SportThemeId = 'soccer' | 'basketball' | 'tennis' | 'hockey'
export type BreakoutDifficultyId = 'rookie' | 'varsity' | 'allstar' | 'mvp'
export type BreakoutUpgradeId = 'paddleWidth' | 'magnetReach' | 'smashCore' | 'rosterLives'
export type BallFinishId = 'authentic' | 'trophyGold' | 'liquidChrome' | 'magmaFlare' | 'prismaticPro'
export type BreakoutPowerupKind = 'multiball' | 'fireball' | 'wide' | 'catch' | 'laser' | 'shield'

export interface SportThemeDef {
  id: SportThemeId
  name: string
  shortLabel: string
  icon: string
  venueName: string
  tagline: string
  primaryColor: string
  secondaryColor: string
  accentColor: string
  trailColor: string
  wallTrimColor: string
  skyTopColor: string
  skyHorizonColor: string
  brickColors: [string, string, string, string]
  paddleName: string
  ballName: string
}

export const SPORT_THEMES: SportThemeDef[] = [
  {
    id: 'soccer',
    name: 'Championship Pitch',
    shortLabel: 'Soccer',
    icon: '⚽',
    venueName: 'REACTOR STADIUM',
    tagline: 'Mowed emerald turf · Stitched match ball · LED pitch boards',
    primaryColor: '#10b981',
    secondaryColor: '#34d399',
    accentColor: '#22d3ee',
    trailColor: '#34d399',
    wallTrimColor: '#10b981',
    skyTopColor: '#0b2545',
    skyHorizonColor: '#115e59',
    brickColors: ['#ef4444', '#3b82f6', '#f59e0b', '#10b981'],
    paddleName: 'Carbon Keeper Shield',
    ballName: 'Match Soccer Ball',
  },
  {
    id: 'basketball',
    name: 'Pro Hardwood Court',
    shortLabel: 'Basketball',
    icon: '🏀',
    venueName: 'APEX ARENA',
    tagline: 'Varnished maple planks · Pebbled leather ball · Glass backboard',
    primaryColor: '#f97316',
    secondaryColor: '#fbbf24',
    accentColor: '#fb923c',
    trailColor: '#f97316',
    wallTrimColor: '#f97316',
    skyTopColor: '#1e1b4b',
    skyHorizonColor: '#7c2d12',
    brickColors: ['#f97316', '#ef4444', '#eab308', '#6366f1'],
    paddleName: 'Pro Acrylic Backboard',
    ballName: 'Leather Basketball',
  },
  {
    id: 'tennis',
    name: 'Grand Slam Court',
    shortLabel: 'Tennis',
    icon: '🎾',
    venueName: 'GRAND SLAM CENTER',
    tagline: 'Championship blue hardcourt · Optic felt ball · Graphite frame',
    primaryColor: '#38bdf8',
    secondaryColor: '#a3e635',
    accentColor: '#bef264',
    trailColor: '#bef264',
    wallTrimColor: '#38bdf8',
    skyTopColor: '#0c234d',
    skyHorizonColor: '#0369a1',
    brickColors: ['#84cc16', '#0ea5e9', '#f59e0b', '#ec4899'],
    paddleName: 'Graphite Pro Racket',
    ballName: 'Optic Tennis Ball',
  },
  {
    id: 'hockey',
    name: 'Championship Ice Rink',
    shortLabel: 'Hockey',
    icon: '🏒',
    venueName: 'GLACIER DOME',
    tagline: 'Resurfaced stadium ice · Vulcanized puck · Taped carbon blade',
    primaryColor: '#06b6d4',
    secondaryColor: '#e0f2fe',
    accentColor: '#38bdf8',
    trailColor: '#38bdf8',
    wallTrimColor: '#e11d48',
    skyTopColor: '#0c1f3d',
    skyHorizonColor: '#155e75',
    brickColors: ['#0284c7', '#e11d48', '#8b5cf6', '#14b8a6'],
    paddleName: 'Composite Stick Blade',
    ballName: 'Pro Ice Puck',
  },
]

export function getSportTheme(id: SportThemeId): SportThemeDef {
  return SPORT_THEMES.find((s) => s.id === id) ?? SPORT_THEMES[0]
}

export interface BreakoutDifficultyDef {
  id: BreakoutDifficultyId
  label: string
  badge: string
  color: string
  tagline: string
  baseBallSpeed: number
  maxBallSpeed: number
  paddleHalfWidth: number
  startLives: number
  powerupDropChance: number
  scoreMult: number
  pointsMult: number
}

export const BREAKOUT_DIFFICULTIES: BreakoutDifficultyDef[] = [
  {
    id: 'rookie',
    label: 'Rookie',
    badge: 'EASY · 1.0×',
    color: '#34d399',
    tagline: '4 Lives · Wide striker · Generous powerups',
    baseBallSpeed: 10.6,
    maxBallSpeed: 16.5,
    paddleHalfWidth: 1.55,
    startLives: 4,
    powerupDropChance: 0.34,
    scoreMult: 1.0,
    pointsMult: 1.0,
  },
  {
    id: 'varsity',
    label: 'Varsity',
    badge: 'NORMAL · 1.5×',
    color: '#38bdf8',
    tagline: '3 Lives · Crisp stadium pace · Balanced drops',
    baseBallSpeed: 12.6,
    maxBallSpeed: 19.5,
    paddleHalfWidth: 1.32,
    startLives: 3,
    powerupDropChance: 0.27,
    scoreMult: 1.5,
    pointsMult: 1.5,
  },
  {
    id: 'allstar',
    label: 'All-Star',
    badge: 'HARD · 2.2×',
    color: '#fb923c',
    tagline: '3 Lives · Fast velocity · Precision angles',
    baseBallSpeed: 14.6,
    maxBallSpeed: 22.8,
    paddleHalfWidth: 1.14,
    startLives: 3,
    powerupDropChance: 0.22,
    scoreMult: 2.2,
    pointsMult: 2.2,
  },
  {
    id: 'mvp',
    label: 'MVP',
    badge: 'PRO · 3.2×',
    color: '#fb7185',
    tagline: '2 Lives · Championship velocity · 3.2× Pro PTS',
    baseBallSpeed: 16.4,
    maxBallSpeed: 25.5,
    paddleHalfWidth: 1.0,
    startLives: 2,
    powerupDropChance: 0.19,
    scoreMult: 3.2,
    pointsMult: 3.2,
  },
]

export function getBreakoutDifficulty(id: BreakoutDifficultyId): BreakoutDifficultyDef {
  return BREAKOUT_DIFFICULTIES.find((d) => d.id === id) ?? BREAKOUT_DIFFICULTIES[1]
}

export interface BreakoutPowerupMeta {
  kind: BreakoutPowerupKind
  label: string
  shortLabel: string
  icon: string
  color: string
  description: string
}

export const BREAKOUT_POWERUPS: Record<BreakoutPowerupKind, BreakoutPowerupMeta> = {
  multiball: {
    kind: 'multiball',
    label: 'Triple Ball',
    shortLabel: '×3 BALL',
    icon: '⚽',
    color: '#38bdf8',
    description: 'Splits every active ball into a chaotic multi-ball rally.',
  },
  fireball: {
    kind: 'fireball',
    label: 'Blaze Shot',
    shortLabel: 'BLAZE',
    icon: '🔥',
    color: '#f97316',
    description: 'Scorching meteor ball plows straight through bricks for 8s.',
  },
  wide: {
    kind: 'wide',
    label: 'Wide Guard',
    shortLabel: 'WIDE',
    icon: '↔️',
    color: '#34d399',
    description: 'Expands your striker paddle width by +45% for 12s.',
  },
  catch: {
    kind: 'catch',
    label: 'Mag Grip',
    shortLabel: 'CATCH',
    icon: '🧲',
    color: '#c084fc',
    description: 'Locks incoming balls to your striker for surgical re-aiming.',
  },
  laser: {
    kind: 'laser',
    label: 'Twin Lasers',
    shortLabel: 'LASER',
    icon: '⚡',
    color: '#fb7185',
    description: 'Mounts twin stadium cannons blasting bricks overhead for 8s.',
  },
  shield: {
    kind: 'shield',
    label: 'Goal Shield',
    shortLabel: 'SHIELD',
    icon: '🛡️',
    color: '#fbbf24',
    description: 'Deploys a holographic goal-line net saving your next missed ball.',
  },
}

export interface BreakoutUpgradeDef {
  id: BreakoutUpgradeId
  name: string
  icon: string
  color: string
  maxLevel: number
  costs: number[]
  shortDesc: string
  effectLabel: (lv: number) => string
}

export const BREAKOUT_UPGRADES: BreakoutUpgradeDef[] = [
  {
    id: 'paddleWidth',
    name: 'Pro Striker Frame',
    icon: '↔️',
    color: '#34d399',
    maxLevel: 4,
    costs: [180, 400, 750, 1250],
    shortDesc: 'Permanently expands base striker paddle width for better coverage',
    effectLabel: (lv) => (lv === 0 ? 'Standard width' : `+${lv * 9}% striker width`),
  },
  {
    id: 'magnetReach',
    name: 'Powerup Draft',
    icon: '🧲',
    color: '#c084fc',
    maxLevel: 4,
    costs: [160, 360, 680, 1150],
    shortDesc: 'Pulls falling powerup capsules toward your striker & extends timers',
    effectLabel: (lv) => (lv === 0 ? 'Standard pickup' : `+${lv * 1.5}s duration · pull assist`),
  },
  {
    id: 'smashCore',
    name: 'Power Smash Core',
    icon: '💥',
    color: '#f97316',
    maxLevel: 4,
    costs: [200, 450, 820, 1380],
    shortDesc: 'Faster Power Smash cooldown & stronger shockwave damage on timed hits',
    effectLabel: (lv) => (lv === 0 ? 'Base Power Smash' : `+${lv * 18}% smash speed & power`),
  },
  {
    id: 'rosterLives',
    name: 'Championship Bench',
    icon: '🏆',
    color: '#fbbf24',
    maxLevel: 3,
    costs: [280, 620, 1150],
    shortDesc: 'Adds extra starting lives for deeper championship runs',
    effectLabel: (lv) => (lv === 0 ? 'Base lives' : `+${lv} starting ${lv === 1 ? 'life' : 'lives'}`),
  },
]

export interface BallFinishDef {
  id: BallFinishId
  name: string
  icon: string
  cost: number
  description: string
  tintColor: string | null
  metalness: number
  roughness: number
  emissive: string
  emissiveIntensity: number
  prismatic?: boolean
  previewGradient: string
}

export const BALL_FINISHES: BallFinishDef[] = [
  {
    id: 'authentic',
    name: 'Authentic Match',
    icon: '🏟️',
    cost: 0,
    description: 'Realistic stitched leather, felt, or vulcanized match texture per sport',
    tintColor: null,
    metalness: 0.12,
    roughness: 0.45,
    emissive: '#000000',
    emissiveIntensity: 0,
    previewGradient: 'linear-gradient(135deg, #f8fafc 0%, #94a3b8 48%, #10b981 100%)',
  },
  {
    id: 'trophyGold',
    name: '24K Championship Gold',
    icon: '🏆',
    cost: 380,
    description: 'Mirror-polished 24K gold trophy finish over every sport ball',
    tintColor: '#fbbf24',
    metalness: 0.96,
    roughness: 0.1,
    emissive: '#d97706',
    emissiveIntensity: 0.18,
    previewGradient: 'linear-gradient(135deg, #fef08a 0%, #f59e0b 55%, #b45309 100%)',
  },
  {
    id: 'liquidChrome',
    name: 'Liquid Chrome Pro',
    icon: '⚪',
    cost: 560,
    description: 'Gleaming Chrome Sphere mirror titanium finish with cyan specular shine',
    tintColor: '#f1f5f9',
    metalness: 1.0,
    roughness: 0.05,
    emissive: '#0ea5e9',
    emissiveIntensity: 0.12,
    previewGradient: 'linear-gradient(135deg, #ffffff 0%, #94a3b8 52%, #22d3ee 100%)',
  },
  {
    id: 'magmaFlare',
    name: 'Solar Magma',
    icon: '🔥',
    cost: 820,
    description: 'Superheated molten obsidian & amber core that lights up the court',
    tintColor: '#fb923c',
    metalness: 0.65,
    roughness: 0.22,
    emissive: '#ea580c',
    emissiveIntensity: 0.72,
    previewGradient: 'linear-gradient(135deg, #fde047 0%, #f97316 55%, #991b1b 100%)',
  },
  {
    id: 'prismaticPro',
    name: 'Prismatic All-Star',
    icon: '🌈',
    cost: 1250,
    description: 'Iridescent shifting holographic spectrum finish for championship runs',
    tintColor: '#f8fafc',
    metalness: 0.98,
    roughness: 0.06,
    emissive: '#38bdf8',
    emissiveIntensity: 0.35,
    prismatic: true,
    previewGradient: 'linear-gradient(135deg, #22d3ee 0%, #a855f7 40%, #f472b6 72%, #fbbf24 100%)',
  },
]

export function getBallFinish(id: BallFinishId): BallFinishDef {
  return BALL_FINISHES.find((f) => f.id === id) ?? BALL_FINISHES[0]
}

export interface BreakoutStoreState {
  points: number
  totalPointsEarned: number
  selectedSport: SportThemeId
  selectedDifficulty: BreakoutDifficultyId
  selectedStartStage: number
  highScoresByDifficulty: Record<BreakoutDifficultyId, number>
  highestStageReached: number
  upgrades: Record<BreakoutUpgradeId, number>
  unlockedFinishes: BallFinishId[]
  equippedFinish: BallFinishId
}

export const TOTAL_HANDCRAFTED_STAGES = 8

const STORE_KEY = 'progress-tracker:stadium-breaker-store:v1'

export function createDefaultBreakoutStore(): BreakoutStoreState {
  return {
    points: 200,
    totalPointsEarned: 200,
    selectedSport: 'soccer',
    selectedDifficulty: 'varsity',
    selectedStartStage: 1,
    highScoresByDifficulty: {
      rookie: 0,
      varsity: 0,
      allstar: 0,
      mvp: 0,
    },
    highestStageReached: 1,
    upgrades: {
      paddleWidth: 0,
      magnetReach: 0,
      smashCore: 0,
      rosterLives: 0,
    },
    unlockedFinishes: ['authentic'],
    equippedFinish: 'authentic',
  }
}

export function loadBreakoutStore(): BreakoutStoreState {
  const def = createDefaultBreakoutStore()
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) return def
    const parsed = JSON.parse(raw) as Partial<BreakoutStoreState>

    const validSports = new Set(SPORT_THEMES.map((s) => s.id))
    const selectedSport: SportThemeId =
      parsed.selectedSport && validSports.has(parsed.selectedSport) ? parsed.selectedSport : def.selectedSport

    const validDiffs = new Set(BREAKOUT_DIFFICULTIES.map((d) => d.id))
    const selectedDifficulty: BreakoutDifficultyId =
      parsed.selectedDifficulty && validDiffs.has(parsed.selectedDifficulty)
        ? parsed.selectedDifficulty
        : def.selectedDifficulty

    const upgrades = { ...def.upgrades }
    if (parsed.upgrades) {
      for (const u of BREAKOUT_UPGRADES) {
        const v = Number(parsed.upgrades[u.id])
        if (Number.isFinite(v)) upgrades[u.id] = Math.max(0, Math.min(u.maxLevel, Math.floor(v)))
      }
    }

    const highScoresByDifficulty = { ...def.highScoresByDifficulty }
    if (parsed.highScoresByDifficulty) {
      for (const d of BREAKOUT_DIFFICULTIES) {
        const hs = Number(parsed.highScoresByDifficulty[d.id])
        if (Number.isFinite(hs) && hs > 0) highScoresByDifficulty[d.id] = Math.floor(hs)
      }
    }

    const validFinishes = new Set(BALL_FINISHES.map((f) => f.id))
    const unlocked = new Set<BallFinishId>(['authentic'])
    if (Array.isArray(parsed.unlockedFinishes)) {
      for (const f of parsed.unlockedFinishes) {
        if (validFinishes.has(f)) unlocked.add(f)
      }
    }
    const equippedFinish: BallFinishId =
      parsed.equippedFinish && unlocked.has(parsed.equippedFinish) ? parsed.equippedFinish : 'authentic'

    const highestStageReached = Number.isFinite(Number(parsed.highestStageReached))
      ? Math.max(1, Math.floor(Number(parsed.highestStageReached)))
      : 1
    const selectedStartStage = Number.isFinite(Number(parsed.selectedStartStage))
      ? Math.max(1, Math.min(TOTAL_HANDCRAFTED_STAGES, Math.floor(Number(parsed.selectedStartStage))))
      : 1

    return {
      points: Number.isFinite(Number(parsed.points)) ? Math.max(0, Math.floor(Number(parsed.points))) : def.points,
      totalPointsEarned: Number.isFinite(Number(parsed.totalPointsEarned))
        ? Math.max(0, Math.floor(Number(parsed.totalPointsEarned)))
        : def.totalPointsEarned,
      selectedSport,
      selectedDifficulty,
      selectedStartStage,
      highScoresByDifficulty,
      highestStageReached,
      upgrades,
      unlockedFinishes: Array.from(unlocked),
      equippedFinish,
    }
  } catch {
    return def
  }
}

export function saveBreakoutStore(store: BreakoutStoreState): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch {
    // Ignore storage quota errors
  }
}

export interface BreakoutRunLoadout {
  sport: SportThemeDef
  difficulty: BreakoutDifficultyDef
  upgrades: Record<BreakoutUpgradeId, number>
  ballFinish: BallFinishDef
}

export function buildBreakoutLoadout(store: BreakoutStoreState): BreakoutRunLoadout {
  return {
    sport: getSportTheme(store.selectedSport),
    difficulty: getBreakoutDifficulty(store.selectedDifficulty),
    upgrades: { ...store.upgrades },
    ballFinish: getBallFinish(store.equippedFinish),
  }
}
