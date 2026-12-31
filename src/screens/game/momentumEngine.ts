import {
  POWERUP_META,
  type DifficultyConfig,
  type PowerupKind,
  type RunLoadout,
  createDefaultStoreState,
  buildRunLoadout,
} from './momentumStore'

export const SPHERE_RADIUS = 0.72
export const SPHERE_CONTACT_OFFSET = SPHERE_RADIUS + 0.02

export const LOOP_CONSTANTS = {
  FIRST_X: 135.0,
  INTERVAL: 220.0,
  RADIUS: 6.2,
  BASE_Y: -1.2,
  LEAD_HALF: 14.0,
  FLAT_HALF: 18.0,
  HELIX_HALF_Z: 0.88,
  MIN_LOOP_SPEED: 20.5,
} as const

export const PHYSICS_CONSTANTS = {
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
  GRAVITY: 15.5,
  FREEZE_GRAVITY_MULT: 0.78,
  DIVE_GRAVITY: 38.0,
  PUMP_DOWNHILL_ACCEL: 24.0,
  PUMP_UPHILL_DRAG: 5.5,
  CRUISE_MIN_SPEED: 7.5,
  START_SPEED: 10.5,
  MAX_SPEED: 30.0,
  AIR_DRAG: 0.0022,
  GROUND_DRAG: 0.0018,
  CREST_LAUNCH_BONUS: 2.3,
  HOP_IMPULSE: 8.8,
  AIR_JUMP_IMPULSE: 10.0,
  HOP_COOLDOWN: 0.22,
  HOP_DIVE_GRACE: 0.16,
  COYOTE_TIME: 0.12,
  DASH_DURATION: 0.42,
  DASH_ADD_SPEED: 9.5,
  BOOST_PAD_MIN_SPEED: 22.0,
  BOOST_PAD_ADD_SPEED: 6.0,
  INITIAL_TIME: 45,
  MAX_TIME: 99,
  CHECKPOINT_INTERVAL: 200,
} as const

export interface TerrainFrame {
  x: number
  y: number
  slope: number
  curvature: number
  tx: number
  ty: number
  nx: number
  ny: number
}

export interface LoopFeature {
  id: number
  centerX: number
  baseY: number
  radius: number
  leadHalf: number
  helixHalfZ: number
}

export interface SkyRailFeature {
  id: number
  startX: number
  endX: number
  baseY: number
  waveAmp: number
  waveFreq: number
  rampLift: number
}

export interface BoostPad {
  id: number
  x: number
  halfLength: number
}

export interface PortalHoop {
  id: number
  x: number
  y: number
  radius: number
  isSkyBonus?: boolean
}

export interface PowerupPod {
  id: number
  kind: PowerupKind
  x: number
  y: number
}

export interface MomentumOrb {
  id: number
  x: number
  y: number
  z?: number
}

export interface HazardObstacle {
  id: number
  kind: 'barrier' | 'mine'
  x: number
  baseY: number
  height: number // Barrier height (1.6m) or Mine radius (0.64m)
  moveAmp: number
  moveSpeed: number
  phase: number
  onSkyRail?: boolean
}

export interface ChunkFeatures {
  chunkIndex: number
  boostPad: BoostPad | null
  hoops: PortalHoop[]
  skyRail: SkyRailFeature | null
  powerups: PowerupPod[]
  orbs: MomentumOrb[]
  hazards: HazardObstacle[]
}

export interface ActiveLoopState {
  loopId: number
  centerX: number
  baseY: number
  radius: number
  helixHalfZ: number
  theta: number
  entrySpeed: number
}

export type GameEventType =
  | 'perfect-landing'
  | 'clean-landing'
  | 'rough-landing'
  | 'boost-pad'
  | 'portal-hoop'
  | 'checkpoint'
  | 'jump'
  | 'double-jump'
  | 'dash'
  | 'double-bounce'
  | 'powerup-pickup'
  | 'orb-pickup'
  | 'crest-launch'
  | 'loop-enter'
  | 'loop-clear'
  | 'loop-fail'
  | 'sky-rail-land'
  | 'sky-rail-launch'
  | 'hazard-hit'
  | 'hazard-smash'

export interface GameEvent {
  type: GameEventType
  x: number
  y: number
  z?: number
  text?: string
  color?: string
  intensity: number
  powerupKind?: PowerupKind
  chain?: number
}

export interface MomentumState {
  cx: number
  cy: number
  cz: number
  vx: number
  vy: number
  speed: number
  contactX: number
  grounded: boolean
  activeLoop: ActiveLoopState | null
  activeSkyRail: SkyRailFeature | null
  pitchAngle: number
  rollAngle: number
  angularVelocity: number
  bounceSquash: number
  airTime: number
  peakAirHeight: number
  coyoteTimer: number
  hopCooldown: number
  hopGraceTimer: number
  wasPumping: boolean
  airJumpUsedChain: number
  // Powerups & combat/hazard states
  airJumpCharges: number
  dashCharges: number
  dashTimer: number
  freezeTimer: number
  bounceCharges: number
  bounceChain: number
  magnetTimer: number
  overdriveTimer: number
  invulnTimer: number
  shields: number
  maxShields: number
  wrecked: boolean
  elapsedTime: number
  // Scoring & stats
  score: number
  distance: number
  combo: number
  timeLeft: number
  maxSpeedReached: number
  lastCheckpoint: number
  orbsCollected: number
  orbStreak: number
  orbStreakTimer: number
  powerupsCollected: number
  loopsCleared: number
  hazardsSmashed: number
  // Tracking sets
  hitBoostIds: Set<number>
  hitHoopIds: Set<number>
  hitPowerupIds: Set<number>
  hitOrbIds: Set<number>
  hitHazardIds: Set<number>
  clearedLoopIds: Set<number>
  visitedSkyRailIds: Set<number>
  pulledOrbPositions: Map<number, { x: number; y: number }>
  pulledPowerupPositions: Map<number, { x: number; y: number }>
  loadout: RunLoadout
}

export interface MomentumInput {
  pump: boolean
  hopPressed: boolean
  dashPressed: boolean
}

const BLEND_START = 2.0
const BLEND_END = 16.0
const CHUNK_SIZE = 110.0

const POWERUP_ROTATION: PowerupKind[] = [
  'doubleJump',
  'dash',
  'doubleBounce',
  'freeze',
  'magnet',
  'overdrive',
]

const DEFAULT_LOADOUT: RunLoadout = buildRunLoadout(createDefaultStoreState())

// Active difficulty terrain amplitude & chunk cache key
let activeTerrainAmp = DEFAULT_LOADOUT.difficulty.terrainAmp
let activeDiffCacheKey = `${DEFAULT_LOADOUT.difficulty.id}:normal`
const chunkCache = new Map<string, ChunkFeatures>()

export function setActiveTerrainDifficulty(difficulty: DifficultyConfig, powerupSurge = false): void {
  const nextKey = `${difficulty.id}:${powerupSurge ? 'surge' : 'normal'}`
  if (activeTerrainAmp !== difficulty.terrainAmp || activeDiffCacheKey !== nextKey) {
    activeTerrainAmp = difficulty.terrainAmp
    activeDiffCacheKey = nextKey
    chunkCache.clear()
  }
}

export function getHazardCurrentY(hazard: HazardObstacle, elapsedTime: number): number {
  if (hazard.moveAmp <= 0) return hazard.baseY
  return hazard.baseY + Math.sin(elapsedTime * hazard.moveSpeed + hazard.phase) * hazard.moveAmp
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)

export const quinticSmoothstep = (t: number): number => {
  const c = clamp01(t)
  return c * c * c * (c * (c * 6 - 15) + 10)
}

export function getNearestLoop(x: number): LoopFeature | null {
  const idx = Math.round((x - LOOP_CONSTANTS.FIRST_X) / LOOP_CONSTANTS.INTERVAL)
  if (idx < 0) return null
  const centerX = LOOP_CONSTANTS.FIRST_X + idx * LOOP_CONSTANTS.INTERVAL
  return {
    id: idx,
    centerX,
    baseY: LOOP_CONSTANTS.BASE_Y,
    radius: LOOP_CONSTANTS.RADIUS,
    leadHalf: LOOP_CONSTANTS.LEAD_HALF,
    helixHalfZ: LOOP_CONSTANTS.HELIX_HALF_Z,
  }
}

export function getVisibleLoops(minX: number, maxX: number): LoopFeature[] {
  const loops: LoopFeature[] = []
  const startIdx = Math.max(
    0,
    Math.floor((minX - LOOP_CONSTANTS.LEAD_HALF - LOOP_CONSTANTS.FIRST_X) / LOOP_CONSTANTS.INTERVAL)
  )
  const endIdx = Math.floor(
    (maxX + LOOP_CONSTANTS.LEAD_HALF - LOOP_CONSTANTS.FIRST_X) / LOOP_CONSTANTS.INTERVAL
  )
  for (let idx = startIdx; idx <= endIdx; idx++) {
    if (idx < 0) continue
    const centerX = LOOP_CONSTANTS.FIRST_X + idx * LOOP_CONSTANTS.INTERVAL
    if (centerX + LOOP_CONSTANTS.LEAD_HALF >= minX && centerX - LOOP_CONSTANTS.LEAD_HALF <= maxX) {
      loops.push({
        id: idx,
        centerX,
        baseY: LOOP_CONSTANTS.BASE_Y,
        radius: LOOP_CONSTANTS.RADIUS,
        leadHalf: LOOP_CONSTANTS.LEAD_HALF,
        helixHalfZ: LOOP_CONSTANTS.HELIX_HALF_Z,
      })
    }
  }
  return loops
}

export function isInsideLoopSpan(x: number): boolean {
  const loop = getNearestLoop(x)
  if (!loop) return false
  return Math.abs(x - loop.centerX) < loop.leadHalf
}

export function getLoopLeadZ(x: number, loop: LoopFeature, side: 'entry' | 'exit'): number {
  if (side === 'entry') {
    const t = clamp01((x - (loop.centerX - loop.leadHalf)) / loop.leadHalf)
    return quinticSmoothstep(t) * loop.helixHalfZ
  }
  const t = clamp01((x - loop.centerX) / loop.leadHalf)
  return -(1 - quinticSmoothstep(t)) * loop.helixHalfZ
}

/**
 * C2-continuous procedural terrain height function scaled by active difficulty amplitude.
 */
export function getTerrainHeight(x: number): number {
  if (x <= BLEND_START) return 0

  const u = x - 4.0
  const ampMod = (1.0 + 0.16 * Math.sin(u * 0.0085)) * activeTerrainAmp
  const rawWave =
    (-2.85 * Math.sin(u * 0.095) +
      1.25 * Math.cos(u * 0.047) -
      0.55 * Math.sin(u * 0.155) -
      1.25) *
    ampMod

  let y =
    x >= BLEND_END
      ? rawWave
      : rawWave * quinticSmoothstep((x - BLEND_START) / (BLEND_END - BLEND_START))

  const nearest = getNearestLoop(x)
  if (nearest) {
    const dist = Math.abs(x - nearest.centerX)
    if (dist < LOOP_CONSTANTS.FLAT_HALF) {
      const innerFlat = 5.5
      if (dist <= innerFlat) {
        y = nearest.baseY
      } else {
        const blend = quinticSmoothstep(
          (dist - innerFlat) / (LOOP_CONSTANTS.FLAT_HALF - innerFlat)
        )
        y = nearest.baseY + (y - nearest.baseY) * blend
      }
    }
  }

  return y
}

export function getTerrainSlope(x: number): number {
  const eps = 0.015
  return (getTerrainHeight(x + eps) - getTerrainHeight(x - eps)) / (2 * eps)
}

export function getTerrainFrame(x: number): TerrainFrame {
  const eps = 0.02
  const y0 = getTerrainHeight(x)
  const yMinus = getTerrainHeight(x - eps)
  const yPlus = getTerrainHeight(x + eps)

  const slope = (yPlus - yMinus) / (2 * eps)
  const d2 = (yPlus - 2 * y0 + yMinus) / (eps * eps)

  const invLen = 1 / Math.hypot(1, slope)
  const tx = invLen
  const ty = slope * invLen
  const nx = -ty
  const ny = tx
  const curvature = d2 * invLen * invLen * invLen

  return { x, y: y0, slope, curvature, tx, ty, nx, ny }
}

export function getSkyRailHeight(rail: SkyRailFeature, x: number): number {
  const local = x - rail.startX
  const wave = Math.sin(local * rail.waveFreq) * rail.waveAmp
  const rampStart = rail.endX - 11.0
  const rampT = x > rampStart ? quinticSmoothstep((x - rampStart) / 11.0) : 0
  return rail.baseY + wave + rampT * rail.rampLift
}

export function getSkyRailFrame(rail: SkyRailFeature, x: number): TerrainFrame {
  const eps = 0.02
  const y0 = getSkyRailHeight(rail, x)
  const yMinus = getSkyRailHeight(rail, x - eps)
  const yPlus = getSkyRailHeight(rail, x + eps)

  const slope = (yPlus - yMinus) / (2 * eps)
  const d2 = (yPlus - 2 * y0 + yMinus) / (eps * eps)

  const invLen = 1 / Math.hypot(1, slope)
  const tx = invLen
  const ty = slope * invLen
  const nx = -ty
  const ny = tx
  const curvature = d2 * invLen * invLen * invLen

  return { x, y: y0, slope, curvature, tx, ty, nx, ny }
}

export function findClosestCurveFrame(
  cx: number,
  cy: number,
  heightFn: (x: number) => number,
  frameFn: (x: number) => TerrainFrame,
  minX?: number,
  maxX?: number
): TerrainFrame {
  let x = cx
  if (minX !== undefined) x = Math.max(minX, x)
  if (maxX !== undefined) x = Math.min(maxX, x)

  for (let i = 0; i < 3; i++) {
    const eps = 0.02
    const y0 = heightFn(x)
    const yMinus = heightFn(x - eps)
    const yPlus = heightFn(x + eps)
    const dy = (yPlus - yMinus) / (2 * eps)
    const d2y = (yPlus - 2 * y0 + yMinus) / (eps * eps)

    const f = x - cx + (y0 - cy) * dy
    const df = 1 + dy * dy + (y0 - cy) * d2y
    if (Math.abs(df) < 1e-4) break

    const step = f / df
    x -= Math.max(-2.0, Math.min(2.0, step))
    if (minX !== undefined) x = Math.max(minX, x)
    if (maxX !== undefined) x = Math.min(maxX, x)
    if (Math.abs(step) < 1e-5) break
  }
  return frameFn(x)
}

export function findClosestTerrainFrame(cx: number, cy: number): TerrainFrame {
  return findClosestCurveFrame(cx, cy, getTerrainHeight, getTerrainFrame)
}

/**
 * Deterministically generates chunk features including difficulty-scaled Crimson Laser Barriers
 * and floating/oscillating Plasma Mines.
 */
export function getChunkFeatures(
  chunkIndex: number,
  difficulty: DifficultyConfig = DEFAULT_LOADOUT.difficulty,
  powerupSurge = false
): ChunkFeatures {
  if (chunkIndex < 0) {
    return { chunkIndex, boostPad: null, hoops: [], skyRail: null, powerups: [], orbs: [], hazards: [] }
  }

  setActiveTerrainDifficulty(difficulty, powerupSurge)
  const key = `${activeDiffCacheKey}:${chunkIndex}`
  const cached = chunkCache.get(key)
  if (cached) return cached

  const startX = chunkIndex === 0 ? 48 : chunkIndex * CHUNK_SIZE + 10
  const endX = (chunkIndex + 1) * CHUNK_SIZE - 10
  const midX = (startX + endX) * 0.5

  const chunkLoops = getVisibleLoops(startX - 18, endX + 18)
  const overlapsLoop = (x: number, margin: number): boolean =>
    chunkLoops.some((lp) => Math.abs(x - lp.centerX) < lp.leadHalf + margin)

  // 1. Elevated Alternate Path (Sky-Rail)
  let skyRail: SkyRailFeature | null = null
  const candidateStart = chunkIndex === 0 ? 58 : startX + 14
  const candidateEnd = candidateStart + 48
  const skyClearOfLoop = !chunkLoops.some(
    (lp) => lp.centerX + lp.leadHalf + 8 > candidateStart && lp.centerX - lp.leadHalf - 8 < candidateEnd
  )

  if (skyClearOfLoop) {
    let maxGroundUnder = -Infinity
    for (let sx = candidateStart; sx <= candidateEnd; sx += 2.0) {
      maxGroundUnder = Math.max(maxGroundUnder, getTerrainHeight(sx))
    }
    skyRail = {
      id: chunkIndex,
      startX: candidateStart,
      endX: candidateEnd,
      baseY: Math.max(5.2, maxGroundUnder + 3.5),
      waveAmp: 0.72,
      waveFreq: 0.11,
      rampLift: 2.4,
    }
  }

  // 2. Boost Pad
  let bestPadX: number | null = null
  let bestPadScore = -Infinity

  for (let x = startX; x <= midX + 12; x += 1.5) {
    if (overlapsLoop(x, 6)) continue
    const frame = getTerrainFrame(x)
    const downhillBonus = frame.slope < -0.05 ? -frame.slope * 3.0 : -Math.abs(frame.slope)
    const curvaturePenalty = Math.abs(frame.curvature) * 14.0
    const score = downhillBonus - curvaturePenalty
    if (score > bestPadScore) {
      bestPadScore = score
      bestPadX = x
    }
  }

  const boostPad: BoostPad | null =
    bestPadX !== null
      ? {
          id: chunkIndex,
          x: bestPadX,
          halfLength: 3.6,
        }
      : null

  // 3. Portal Hoops
  const hoops: PortalHoop[] = []

  if (skyRail) {
    const exitY = getSkyRailHeight(skyRail, skyRail.endX)
    const skyHoopX = skyRail.endX + 7.5
    hoops.push({
      id: chunkIndex * 2 + 1,
      x: skyHoopX,
      y: Math.max(exitY + 1.8, getTerrainHeight(skyHoopX) + 4.5),
      radius: 1.55,
      isSkyBonus: true,
    })
  }

  let bestCrestX: number | null = null
  let bestCrestStrength = -Infinity
  for (let x = midX - 8; x <= endX - 10; x += 1.0) {
    if (overlapsLoop(x, 8)) continue
    const s1 = getTerrainSlope(x)
    const s2 = getTerrainSlope(x + 1.0)
    if (s1 >= 0 && s2 < 0) {
      const t = s1 / (s1 - s2 + 1e-6)
      const crestX = x + t
      const frame = getTerrainFrame(crestX)
      const strength = -frame.curvature
      if (strength > bestCrestStrength) {
        bestCrestStrength = strength
        bestCrestX = crestX
      }
    }
  }

  if (bestCrestX !== null) {
    const crestY = getTerrainHeight(bestCrestX)
    const hoopX = bestCrestX + 6.5
    const groundBelow = getTerrainHeight(hoopX)
    const hoopY = Math.max(crestY + 2.35, groundBelow + 3.35)
    const tooCloseToSkyHoop = hoops.some((h) => Math.hypot(h.x - hoopX, h.y - hoopY) < 6.0)
    if (!tooCloseToSkyHoop) {
      hoops.push({
        id: chunkIndex * 2,
        x: hoopX,
        y: hoopY,
        radius: 1.45,
      })
    }
  }

  // 4. Powerup Pods
  const powerups: PowerupPod[] = []
  let primaryX = chunkIndex === 0 ? 32 : startX + 20
  if (overlapsLoop(primaryX, 4)) primaryX = startX + 6
  const primaryKind = POWERUP_ROTATION[chunkIndex % POWERUP_ROTATION.length]
  powerups.push({
    id: chunkIndex * 3,
    kind: primaryKind,
    x: primaryX,
    y: getTerrainHeight(primaryX) + 1.55,
  })

  if (skyRail) {
    const skyPodX = (skyRail.startX + skyRail.endX) * 0.52
    const skyPodKind = POWERUP_ROTATION[(chunkIndex + 2) % POWERUP_ROTATION.length]
    powerups.push({
      id: chunkIndex * 3 + 1,
      kind: skyPodKind,
      x: skyPodX,
      y: getSkyRailHeight(skyRail, skyPodX) + 1.5,
    })
  } else if (powerupSurge || chunkIndex === 0) {
    let secX = chunkIndex === 0 ? 84 : midX + 24
    if (overlapsLoop(secX, 4)) secX = endX - 6
    const secKind = POWERUP_ROTATION[(chunkIndex + 1) % POWERUP_ROTATION.length]
    powerups.push({
      id: chunkIndex * 3 + 1,
      kind: secKind,
      x: secX,
      y: getTerrainHeight(secX) + 1.6,
    })
  }

  if (powerupSurge) {
    let surgeX = endX - 16
    if (overlapsLoop(surgeX, 4)) surgeX = startX + 12
    const surgeKind = POWERUP_ROTATION[(chunkIndex + 4) % POWERUP_ROTATION.length]
    powerups.push({
      id: chunkIndex * 3 + 2,
      kind: surgeKind,
      x: surgeX,
      y: getTerrainHeight(surgeX) + 1.6,
    })
  }

  // 5. Floating Energy Orbs
  const orbs: MomentumOrb[] = []
  let orbSeq = 0

  const orbAnchorX = chunkIndex === 0 ? 18 : startX + 6
  for (let i = 0; i < 5; i++) {
    const ox = orbAnchorX + i * 3.1
    if (overlapsLoop(ox, 2)) continue
    const arcLift = Math.sin((i / 4) * Math.PI) * 1.05
    orbs.push({
      id: chunkIndex * 24 + orbSeq++,
      x: ox,
      y: getTerrainHeight(ox) + 1.15 + arcLift,
    })
  }

  if (skyRail) {
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7
      const ox = skyRail.startX + 3 + t * (skyRail.endX - skyRail.startX - 6)
      orbs.push({
        id: chunkIndex * 24 + orbSeq++,
        x: ox,
        y: getSkyRailHeight(skyRail, ox) + 1.15,
      })
    }
  }

  for (const lp of chunkLoops) {
    if (lp.centerX >= chunkIndex * CHUNK_SIZE && lp.centerX < (chunkIndex + 1) * CHUNK_SIZE) {
      const orbR = lp.radius - SPHERE_CONTACT_OFFSET
      for (let i = 0; i < 8; i++) {
        const progress = (i + 0.5) / 8
        const theta = -Math.PI / 2 + progress * Math.PI * 2
        const ox = lp.centerX + Math.cos(theta) * orbR
        const oy = lp.baseY + lp.radius + Math.sin(theta) * orbR
        const oz = lp.helixHalfZ * (1 - 2 * quinticSmoothstep(progress))
        orbs.push({
          id: chunkIndex * 24 + orbSeq++,
          x: ox,
          y: oy,
          z: oz,
        })
      }
    }
  }

  // 6. Difficulty-Scaled Hazards (Crimson Laser Rail Barriers + Floating Plasma Mines)
  const hazards: HazardObstacle[] = []
  let hazSeq = 0

  const isHazardSafeX = (hx: number): boolean => {
    if (hx < 48) return false
    if (overlapsLoop(hx, 10)) return false
    if (boostPad && Math.abs(hx - boostPad.x) < boostPad.halfLength + 6) return false
    if (powerups.some((p) => Math.abs(hx - p.x) < 6.5)) return false
    return true
  }

  // Ground Laser Rail Barriers
  const barrierSlots = [startX + 26, endX - 24]
  for (let i = 0; i < difficulty.barriersPerChunk && i < barrierSlots.length; i++) {
    let bx = barrierSlots[i]
    if (!isHazardSafeX(bx)) bx += 11
    if (isHazardSafeX(bx)) {
      hazards.push({
        id: chunkIndex * 10 + hazSeq++,
        kind: 'barrier',
        x: bx,
        baseY: getTerrainHeight(bx),
        height: 1.55,
        moveAmp: 0,
        moveSpeed: 0,
        phase: 0,
      })
    }
  }

  // Mid-Air Plasma Mines (hovering in flight paths; oscillating on Hypernova!)
  const mineSlots = [startX + 42, midX + 14, endX - 10]
  for (let i = 0; i < difficulty.minesPerChunk && i < mineSlots.length; i++) {
    let mx = mineSlots[i]
    if (mx < 52) mx = 56
    if (overlapsLoop(mx, 6)) continue
    // Keep clear of hoops so mines don't sit directly inside a portal hoop
    if (hoops.some((h) => Math.abs(mx - h.x) < 5.0)) continue
    const groundY = getTerrainHeight(mx)
    const lift = 2.65 + ((chunkIndex + i) % 3) * 0.85
    hazards.push({
      id: chunkIndex * 10 + hazSeq++,
      kind: 'mine',
      x: mx,
      baseY: groundY + lift,
      height: 0.62,
      moveAmp: difficulty.movingMines ? 1.15 : 0,
      moveSpeed: 2.6 + (i % 2) * 0.7,
      phase: chunkIndex * 1.7 + i * 2.1,
    })
  }

  // Hypernova Sky-Rail Laser Barrier (keeps even the upper expressway tense!)
  if (difficulty.skyRailHazards && skyRail) {
    const sx = skyRail.startX + (skyRail.endX - skyRail.startX) * 0.72
    hazards.push({
      id: chunkIndex * 10 + hazSeq++,
      kind: 'barrier',
      x: sx,
      baseY: getSkyRailHeight(skyRail, sx),
      height: 1.45,
      moveAmp: 0,
      moveSpeed: 0,
      phase: 0,
      onSkyRail: true,
    })
  }

  const result: ChunkFeatures = { chunkIndex, boostPad, hoops, skyRail, powerups, orbs, hazards }
  chunkCache.set(key, result)
  return result
}

export function getVisibleFeatures(
  minX: number,
  maxX: number,
  difficulty: DifficultyConfig = DEFAULT_LOADOUT.difficulty,
  powerupSurge = false
): {
  boostPads: BoostPad[]
  hoops: PortalHoop[]
  skyRails: SkyRailFeature[]
  loops: LoopFeature[]
  powerups: PowerupPod[]
  orbs: MomentumOrb[]
  hazards: HazardObstacle[]
  checkpoints: number[]
} {
  const startChunk = Math.max(0, Math.floor(minX / CHUNK_SIZE) - 1)
  const endChunk = Math.max(0, Math.floor(maxX / CHUNK_SIZE) + 1)

  const boostPads: BoostPad[] = []
  const hoops: PortalHoop[] = []
  const skyRails: SkyRailFeature[] = []
  const powerups: PowerupPod[] = []
  const orbs: MomentumOrb[] = []
  const hazards: HazardObstacle[] = []

  for (let c = startChunk; c <= endChunk; c++) {
    const f = getChunkFeatures(c, difficulty, powerupSurge)
    if (
      f.boostPad &&
      f.boostPad.x + f.boostPad.halfLength >= minX &&
      f.boostPad.x - f.boostPad.halfLength <= maxX
    ) {
      boostPads.push(f.boostPad)
    }
    for (const h of f.hoops) {
      if (h.x + 3 >= minX && h.x - 3 <= maxX) hoops.push(h)
    }
    if (f.skyRail && f.skyRail.endX >= minX - 4 && f.skyRail.startX <= maxX + 4) {
      skyRails.push(f.skyRail)
    }
    for (const p of f.powerups) {
      if (p.x >= minX - 2 && p.x <= maxX + 2) powerups.push(p)
    }
    for (const o of f.orbs) {
      if (o.x >= minX - 4 && o.x <= maxX + 4) orbs.push(o)
    }
    for (const haz of f.hazards) {
      if (haz.x >= minX - 3 && haz.x <= maxX + 3) hazards.push(haz)
    }
  }

  const loops = getVisibleLoops(minX, maxX)

  const checkpoints: number[] = []
  const interval = PHYSICS_CONSTANTS.CHECKPOINT_INTERVAL
  const firstCp = Math.max(interval, Math.ceil(minX / interval) * interval)
  for (let cp = firstCp; cp <= maxX; cp += interval) {
    checkpoints.push(cp)
  }

  return { boostPads, hoops, skyRails, loops, powerups, orbs, hazards, checkpoints }
}

export function createInitialMomentumState(loadout: RunLoadout = DEFAULT_LOADOUT): MomentumState {
  setActiveTerrainDifficulty(loadout.difficulty, loadout.activeBoosters.powerupSurge)
  const startX = 0
  const frame = getTerrainFrame(startX)
  const diff = loadout.difficulty
  const upg = loadout.upgrades
  const boosters = loadout.activeBoosters

  const baseStart = PHYSICS_CONSTANTS.START_SPEED * diff.speedScale
  const startSpeed = boosters.headstartDash ? baseStart + 10.5 : baseStart
  const startTime = Math.min(PHYSICS_CONSTANTS.MAX_TIME, diff.startTime + upg.chronoBattery * 5)

  return {
    cx: frame.x + frame.nx * SPHERE_CONTACT_OFFSET,
    cy: frame.y + frame.ny * SPHERE_CONTACT_OFFSET,
    cz: 0,
    vx: startSpeed * frame.tx,
    vy: startSpeed * frame.ty,
    speed: startSpeed,
    contactX: startX,
    grounded: true,
    activeLoop: null,
    activeSkyRail: null,
    pitchAngle: Math.atan2(frame.ty, frame.tx),
    rollAngle: 0,
    angularVelocity: -startSpeed / SPHERE_RADIUS,
    bounceSquash: 0,
    airTime: 0,
    peakAirHeight: 0,
    coyoteTimer: 0,
    hopCooldown: 0,
    hopGraceTimer: 0,
    wasPumping: false,
    airJumpUsedChain: 0,
    airJumpCharges: Math.max(1, upg.airThrusters),
    dashCharges: Math.min(5, Math.max(1, upg.dashCapacitor) + (boosters.headstartDash ? 2 : 0)),
    dashTimer: boosters.headstartDash ? 0.55 : 0,
    freezeTimer: 0,
    bounceCharges: boosters.powerupSurge ? 3 + upg.elasticCore : 0,
    bounceChain: 0,
    magnetTimer: boosters.powerupSurge ? 12 + upg.fluxMagnet * 2 : 0,
    overdriveTimer: 0,
    invulnTimer: 0,
    shields: diff.maxShields,
    maxShields: diff.maxShields,
    wrecked: false,
    elapsedTime: 0,
    score: 0,
    distance: 0,
    combo: 1,
    timeLeft: startTime,
    maxSpeedReached: startSpeed,
    lastCheckpoint: 0,
    orbsCollected: 0,
    orbStreak: 0,
    orbStreakTimer: 0,
    powerupsCollected: 0,
    loopsCleared: 0,
    hazardsSmashed: 0,
    hitBoostIds: new Set<number>(),
    hitHoopIds: new Set<number>(),
    hitPowerupIds: new Set<number>(),
    hitOrbIds: new Set<number>(),
    hitHazardIds: new Set<number>(),
    clearedLoopIds: new Set<number>(),
    visitedSkyRailIds: new Set<number>(),
    pulledOrbPositions: new Map<number, { x: number; y: number }>(),
    pulledPowerupPositions: new Map<number, { x: number; y: number }>(),
    loadout,
  }
}

function getScoreMultiplier(state: MomentumState): number {
  let mult = state.loadout.difficulty.scoreMultiplier
  if (state.overdriveTimer > 0) mult *= 2.0
  if (state.freezeTimer > 0) mult *= 1.25 + state.loadout.upgrades.chronoCore * 0.25
  if (state.combo >= 5) mult *= 1.25
  return mult
}

export function stepMomentumPhysics(
  state: MomentumState,
  input: MomentumInput,
  dt: number,
  eventsOut: GameEvent[]
): void {
  const C = PHYSICS_CONSTANTS
  const diff = state.loadout.difficulty
  const upg = state.loadout.upgrades
  const powerupSurge = state.loadout.activeBoosters.powerupSurge
  setActiveTerrainDifficulty(diff, powerupSurge)

  state.elapsedTime += dt

  const gravityBase = C.GRAVITY * diff.gravityScale
  const diveGravity = C.DIVE_GRAVITY * diff.gravityScale
  const effectiveMaxSpeed =
    (C.MAX_SPEED + upg.kineticReactor * 1.6) * diff.speedScale + (state.overdriveTimer > 0 ? 5.5 : 0)
  const effectivePumpAccel =
    C.PUMP_DOWNHILL_ACCEL *
    diff.speedScale *
    (1 + upg.kineticReactor * 0.12) *
    (state.overdriveTimer > 0 ? 1.35 : 1.0)

  // Tick timers
  if (state.hopCooldown > 0) state.hopCooldown = Math.max(0, state.hopCooldown - dt)
  if (state.hopGraceTimer > 0) state.hopGraceTimer = Math.max(0, state.hopGraceTimer - dt)
  if (state.dashTimer > 0) state.dashTimer = Math.max(0, state.dashTimer - dt)
  if (state.freezeTimer > 0) state.freezeTimer = Math.max(0, state.freezeTimer - dt)
  if (state.magnetTimer > 0) state.magnetTimer = Math.max(0, state.magnetTimer - dt)
  if (state.overdriveTimer > 0) state.overdriveTimer = Math.max(0, state.overdriveTimer - dt)
  if (state.invulnTimer > 0) state.invulnTimer = Math.max(0, state.invulnTimer - dt)
  if (state.bounceSquash > 0) state.bounceSquash = Math.max(0, state.bounceSquash - dt * 5.2)
  if (state.orbStreakTimer > 0) {
    state.orbStreakTimer = Math.max(0, state.orbStreakTimer - dt)
    if (state.orbStreakTimer === 0) state.orbStreak = 0
  }

  // Trigger Hyper Dash
  if (input.dashPressed && state.dashCharges > 0 && state.dashTimer <= 0) {
    state.dashCharges -= 1
    state.dashTimer = C.DASH_DURATION + upg.dashCapacitor * 0.08
    const dashCap = effectiveMaxSpeed + 8.5
    const dashSpeed = Math.min(dashCap, Math.max(state.speed + C.DASH_ADD_SPEED, effectiveMaxSpeed + 5.5))
    state.speed = dashSpeed
    if (!state.activeLoop) {
      if (state.grounded) {
        const f = state.activeSkyRail
          ? getSkyRailFrame(state.activeSkyRail, state.contactX)
          : getTerrainFrame(state.contactX)
        state.vx = dashSpeed * f.tx
        state.vy = dashSpeed * f.ty
      } else {
        state.vx = dashSpeed
        state.vy = Math.max(state.vy * 0.35, 0.8)
      }
    }
    const pts = Math.round(120 * state.combo * getScoreMultiplier(state))
    state.score += pts
    eventsOut.push({
      type: 'dash',
      x: state.cx,
      y: state.cy,
      z: state.cz,
      text: `HYPER DASH! 🚀 +${pts}`,
      color: '#fb923c',
      intensity: 0.95,
    })
  }

  const prevX = state.cx
  const prevY = state.cy
  const isDashing = state.dashTimer > 0

  // MODE 1: INSIDE 360° VERTICAL LOOP
  if (state.activeLoop) {
    const lp = state.activeLoop
    const targetMinLoopSpd = Math.max(LOOP_CONSTANTS.MIN_LOOP_SPEED * diff.speedScale, lp.entrySpeed)
    const pumpBonus = input.pump ? 14.0 * dt : 0
    const dashBonus = isDashing ? 22.0 * dt : 0
    state.speed = Math.min(effectiveMaxSpeed + 6.0, Math.max(targetMinLoopSpd, state.speed + pumpBonus + dashBonus))

    const dTheta = (state.speed / lp.radius) * dt
    lp.theta += dTheta
    state.angularVelocity = -state.speed / SPHERE_RADIUS
    state.rollAngle += state.angularVelocity * dt

    const progress = clamp01((lp.theta + Math.PI / 2) / (Math.PI * 2))
    const endTheta = Math.PI * 1.5

    if (lp.theta >= endTheta) {
      const overshootArc = (lp.theta - endTheta) * lp.radius
      const exitX = lp.centerX + overshootArc
      const exitFrame = getTerrainFrame(exitX)
      const fullLoopDef: LoopFeature = {
        id: lp.loopId,
        centerX: lp.centerX,
        baseY: lp.baseY,
        radius: lp.radius,
        leadHalf: LOOP_CONSTANTS.LEAD_HALF,
        helixHalfZ: lp.helixHalfZ,
      }

      state.clearedLoopIds.add(lp.loopId)
      state.loopsCleared += 1
      state.activeLoop = null
      state.grounded = true
      state.contactX = exitX
      state.speed = Math.min(effectiveMaxSpeed + 3.0, Math.max(state.speed + 3.2, 23.0 * diff.speedScale))
      state.cx = exitFrame.x + exitFrame.nx * SPHERE_CONTACT_OFFSET
      state.cy = exitFrame.y + exitFrame.ny * SPHERE_CONTACT_OFFSET
      state.cz = getLoopLeadZ(exitX, fullLoopDef, 'exit')
      state.vx = state.speed * exitFrame.tx
      state.vy = state.speed * exitFrame.ty
      state.pitchAngle = Math.atan2(exitFrame.ty, exitFrame.tx)
      state.combo = Math.min(10, state.combo + 1)

      const timeAdd = diff.id === 'cruise' ? 3 : 2
      const pts = Math.round(600 * state.combo * getScoreMultiplier(state))
      state.score += pts
      state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeAdd)

      eventsOut.push({
        type: 'loop-clear',
        x: state.cx,
        y: state.cy,
        z: state.cz,
        text: `360° LOOP CLEAR! 🔄 ×${state.combo} +${pts} (+${timeAdd}s)`,
        color: '#22d3ee',
        intensity: 1.0,
      })
    } else {
      const cosT = Math.cos(lp.theta)
      const sinT = Math.sin(lp.theta)
      const railX = lp.centerX + cosT * lp.radius
      const railY = lp.baseY + lp.radius + sinT * lp.radius
      const nx = -cosT
      const ny = -sinT
      const tx = -sinT
      const ty = cosT

      state.cx = railX + nx * SPHERE_CONTACT_OFFSET
      state.cy = railY + ny * SPHERE_CONTACT_OFFSET
      state.cz = lp.helixHalfZ * (1 - 2 * quinticSmoothstep(progress))
      state.vx = state.speed * tx
      state.vy = state.speed * ty
      state.pitchAngle = Math.atan2(ty, tx)
      state.score += state.speed * dt * 1.6 * getScoreMultiplier(state)
    }
  } else if (state.grounded) {
    // MODE 2: GROUNDED ON MAIN TRACK OR SKY-RAIL
    state.coyoteTimer = C.COYOTE_TIME
    state.airJumpUsedChain = 0
    if (state.airJumpCharges < upg.airThrusters) {
      state.airJumpCharges = upg.airThrusters
    }

    const skyRail = state.activeSkyRail
    const frame = skyRail ? getSkyRailFrame(skyRail, state.contactX) : getTerrainFrame(state.contactX)

    if (isDashing) {
      const dashTarget = effectiveMaxSpeed + 5.0
      state.speed = Math.max(state.speed, dashTarget)
    } else {
      const effectiveGravity = input.pump ? diveGravity * 0.72 : gravityBase
      let accel = -effectiveGravity * frame.ty

      if (input.pump) {
        if (frame.ty < -0.03) {
          accel += effectivePumpAccel * (-frame.ty + 0.22)
        } else if (frame.ty > 0.05) {
          // Stronger uphill brake when pumping uphill on harder difficulties
          accel -= C.PUMP_UPHILL_DRAG * diff.gravityScale * frame.ty
        }
      }

      if (skyRail) {
        accel += 4.2 * diff.speedScale
      }

      accel -= state.speed * state.speed * (skyRail ? C.GROUND_DRAG * 0.5 : C.GROUND_DRAG)
      const minCruise = (skyRail ? C.CRUISE_MIN_SPEED + 4.5 : C.CRUISE_MIN_SPEED) * diff.speedScale
      if (state.speed < minCruise) {
        accel += (minCruise - state.speed) * 4.0
      }

      state.speed = Math.min(effectiveMaxSpeed + (skyRail ? 2.0 : 0), Math.max(4.5, state.speed + accel * dt))
    }

    const ds = state.speed * dt
    const prevContactX = state.contactX
    state.contactX += ds * frame.tx

    if (skyRail && state.contactX >= skyRail.endX) {
      const endFrame = getSkyRailFrame(skyRail, skyRail.endX)
      state.activeSkyRail = null
      state.grounded = false
      state.airTime = 0
      state.peakAirHeight = 0
      state.cx = endFrame.x + endFrame.nx * SPHERE_CONTACT_OFFSET
      state.cy = endFrame.y + endFrame.ny * SPHERE_CONTACT_OFFSET
      state.cz = 0
      const launchSpeed = Math.min(effectiveMaxSpeed + 3.0, Math.max(state.speed + 3.2, 20.0 * diff.speedScale))
      state.speed = launchSpeed
      state.vx = launchSpeed * endFrame.tx
      state.vy = Math.max(launchSpeed * endFrame.ty + 3.0, 7.5 * Math.sqrt(diff.gravityScale))
      state.pitchAngle = Math.atan2(state.vy, state.vx)
      eventsOut.push({
        type: 'sky-rail-launch',
        x: state.cx,
        y: state.cy,
        text: 'SKY LAUNCH! 🌠',
        color: '#f472b6',
        intensity: 0.85,
      })
    } else if (!skyRail) {
      const nearestLoop = getNearestLoop(state.contactX)
      if (
        nearestLoop &&
        !state.clearedLoopIds.has(nearestLoop.id) &&
        prevContactX < nearestLoop.centerX &&
        state.contactX >= nearestLoop.centerX
      ) {
        const meetsLoopSpeed =
          diff.minLoopEntrySpeed <= 0 ||
          state.speed >= diff.minLoopEntrySpeed ||
          isDashing ||
          state.overdriveTimer > 0

        if (meetsLoopSpeed) {
          const overshoot = state.contactX - nearestLoop.centerX
          const initTheta = -Math.PI / 2 + overshoot / nearestLoop.radius
          const enterSpeed = Math.max(state.speed + 2.5, LOOP_CONSTANTS.MIN_LOOP_SPEED * diff.speedScale)
          state.speed = enterSpeed
          state.activeLoop = {
            loopId: nearestLoop.id,
            centerX: nearestLoop.centerX,
            baseY: nearestLoop.baseY,
            radius: nearestLoop.radius,
            helixHalfZ: nearestLoop.helixHalfZ,
            theta: initTheta,
            entrySpeed: enterSpeed,
          }
          eventsOut.push({
            type: 'loop-enter',
            x: nearestLoop.centerX,
            y: nearestLoop.baseY + SPHERE_CONTACT_OFFSET,
            z: nearestLoop.helixHalfZ,
            text: 'LOOP ENGAGED! 🔄',
            color: '#22d3ee',
            intensity: 0.75,
          })
        } else {
          // Too slow for the loop on Turbo/Apex/Hypernova -> bypass with warning!
          state.clearedLoopIds.add(nearestLoop.id)
          state.speed = Math.max(6.5, state.speed * 0.84)
          state.combo = 1
          const nextFrame = getTerrainFrame(state.contactX)
          state.cx = nextFrame.x + nextFrame.nx * SPHERE_CONTACT_OFFSET
          state.cy = nextFrame.y + nextFrame.ny * SPHERE_CONTACT_OFFSET
          state.cz = getLoopLeadZ(state.contactX, nearestLoop, 'exit')
          state.vx = state.speed * nextFrame.tx
          state.vy = state.speed * nextFrame.ty
          eventsOut.push({
            type: 'loop-fail',
            x: nearestLoop.centerX,
            y: nearestLoop.baseY + 1.0,
            text: `TOO SLOW! NEED ${Math.round(diff.minLoopEntrySpeed * 4.2)} km/h`,
            color: '#f59e0b',
            intensity: 0.55,
          })
        }
      } else {
        const nextFrame = getTerrainFrame(state.contactX)
        state.cx = nextFrame.x + nextFrame.nx * SPHERE_CONTACT_OFFSET
        state.cy = nextFrame.y + nextFrame.ny * SPHERE_CONTACT_OFFSET

        if (nearestLoop && Math.abs(state.contactX - nearestLoop.centerX) <= nearestLoop.leadHalf) {
          const cleared = state.clearedLoopIds.has(nearestLoop.id)
          if (!cleared && state.contactX <= nearestLoop.centerX) {
            state.cz = getLoopLeadZ(state.contactX, nearestLoop, 'entry')
          } else if (cleared && state.contactX >= nearestLoop.centerX) {
            state.cz = getLoopLeadZ(state.contactX, nearestLoop, 'exit')
          } else {
            state.cz += (0 - state.cz) * Math.min(1, 14 * dt)
          }
        } else {
          state.cz += (0 - state.cz) * Math.min(1, 14 * dt)
        }

        state.vx = state.speed * nextFrame.tx
        state.vy = state.speed * nextFrame.ty
        state.pitchAngle = Math.atan2(nextFrame.ty, nextFrame.tx)
        state.angularVelocity = -state.speed / SPHERE_RADIUS
        state.rollAngle += state.angularVelocity * dt

        if (input.hopPressed && state.hopCooldown <= 0) {
          const hopScale = Math.sqrt(diff.gravityScale)
          state.grounded = false
          state.airTime = 0
          state.peakAirHeight = 0
          state.hopCooldown = C.HOP_COOLDOWN
          state.hopGraceTimer = C.HOP_DIVE_GRACE
          state.vx += nextFrame.nx * C.HOP_IMPULSE * 0.25
          state.vy = Math.max(state.vy, 0) + C.HOP_IMPULSE * hopScale
          state.cx += nextFrame.nx * 0.04
          state.cy += nextFrame.ny * 0.04
          eventsOut.push({
            type: 'jump',
            x: state.cx,
            y: state.cy,
            z: state.cz,
            intensity: 0.7,
          })
        } else if (!isDashing) {
          const normalHoldG = input.pump ? diveGravity * 1.15 : gravityBase
          const requiredNormalForce =
            normalHoldG * nextFrame.ny + state.speed * state.speed * nextFrame.curvature

          if (!input.pump && nextFrame.curvature < -0.012 && requiredNormalForce < 1.2 && state.speed > 11.0) {
            state.grounded = false
            state.airTime = 0
            state.peakAirHeight = 0
            const crestPop = Math.min(C.CREST_LAUNCH_BONUS, (state.speed - 10.5) * 0.16) * Math.sqrt(diff.gravityScale)
            state.vy += crestPop
            state.cx += nextFrame.nx * 0.03
            state.cy += nextFrame.ny * 0.03
            eventsOut.push({
              type: 'crest-launch',
              x: state.cx,
              y: state.cy,
              z: state.cz,
              intensity: Math.min(1, state.speed / 22),
            })
          }
        }
      }
    } else {
      const nextFrame = getSkyRailFrame(skyRail, state.contactX)
      state.cx = nextFrame.x + nextFrame.nx * SPHERE_CONTACT_OFFSET
      state.cy = nextFrame.y + nextFrame.ny * SPHERE_CONTACT_OFFSET
      state.cz += (0 - state.cz) * Math.min(1, 14 * dt)
      state.vx = state.speed * nextFrame.tx
      state.vy = state.speed * nextFrame.ty
      state.pitchAngle = Math.atan2(nextFrame.ty, nextFrame.tx)
      state.angularVelocity = -state.speed / SPHERE_RADIUS
      state.rollAngle += state.angularVelocity * dt

      if (input.hopPressed && state.hopCooldown <= 0) {
        state.activeSkyRail = null
        state.grounded = false
        state.airTime = 0
        state.peakAirHeight = 0
        state.hopCooldown = C.HOP_COOLDOWN
        state.hopGraceTimer = C.HOP_DIVE_GRACE
        state.vy = Math.max(state.vy, 0) + C.HOP_IMPULSE * Math.sqrt(diff.gravityScale)
        state.cy += 0.05
        eventsOut.push({
          type: 'jump',
          x: state.cx,
          y: state.cy,
          intensity: 0.7,
        })
      }
    }
  } else {
    // MODE 3: MID-AIR FLIGHT
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt)
    state.airTime += dt
    state.cz += (0 - state.cz) * Math.min(1, 8 * dt)
    const hopScale = Math.sqrt(diff.gravityScale)

    if (input.hopPressed && state.hopCooldown <= 0) {
      if (state.coyoteTimer > 0) {
        state.coyoteTimer = 0
        state.hopCooldown = C.HOP_COOLDOWN
        state.hopGraceTimer = C.HOP_DIVE_GRACE
        state.vy = Math.max(state.vy, 1.5) + C.HOP_IMPULSE * 0.85 * hopScale
        eventsOut.push({
          type: 'jump',
          x: state.cx,
          y: state.cy,
          intensity: 0.7,
        })
      } else if (state.airJumpCharges > 0) {
        state.airJumpCharges -= 1
        state.airJumpUsedChain += 1
        state.hopCooldown = C.HOP_COOLDOWN
        state.hopGraceTimer = C.HOP_DIVE_GRACE
        const thrustMult = (1 + upg.airThrusters * 0.08) * hopScale
        state.vy = Math.max(state.vy * 0.25, 0) + C.AIR_JUMP_IMPULSE * thrustMult
        state.vx = Math.min(effectiveMaxSpeed + 2.0, state.vx + 1.8)
        state.speed = Math.hypot(state.vx, state.vy)
        const label =
          state.airJumpUsedChain >= 2 ? `AIR JUMP ×${state.airJumpUsedChain}! 🪽` : 'DOUBLE JUMP! 🪽'
        eventsOut.push({
          type: 'double-jump',
          x: state.cx,
          y: state.cy,
          text: label,
          color: '#22d3ee',
          intensity: 0.8,
          chain: state.airJumpUsedChain,
        })
      }
    }

    if (isDashing) {
      state.vx = Math.max(state.vx, effectiveMaxSpeed + 5.0)
      state.vy *= Math.max(0, 1 - 6.0 * dt)
    } else {
      const canDive = input.pump && state.hopGraceTimer <= 0
      const baseAirG = state.freezeTimer > 0 ? gravityBase * C.FREEZE_GRAVITY_MULT : gravityBase
      const gravity = canDive ? diveGravity : baseAirG

      state.vy -= gravity * dt
      const vMag = Math.hypot(state.vx, state.vy)
      if (vMag > 0.1) {
        const dragFactor = Math.max(0, 1 - vMag * C.AIR_DRAG * dt)
        state.vx *= dragFactor
        state.vy *= dragFactor
      }
      if (canDive && state.vy < -2.0) {
        state.vx = Math.min(effectiveMaxSpeed, state.vx + 2.4 * dt)
      }
    }

    state.cx += state.vx * dt
    state.cy += state.vy * dt
    state.rollAngle += state.angularVelocity * dt

    const targetPitch = Math.atan2(state.vy, Math.max(4.0, state.vx))
    state.pitchAngle += (targetPitch - state.pitchAngle) * Math.min(1, 10 * dt)

    // 1. Sky-Rail one-way landing check
    let landedOnSkyRail = false
    const chunkIdx = Math.max(0, Math.floor(state.cx / CHUNK_SIZE))
    for (let c = Math.max(0, chunkIdx - 1); c <= chunkIdx + 1; c++) {
      const rail = getChunkFeatures(c, diff, powerupSurge).skyRail
      if (!rail) continue
      if (state.cx >= rail.startX - 0.3 && state.cx <= rail.endX + 0.2) {
        const prevRailY = getSkyRailHeight(rail, Math.max(rail.startX, Math.min(rail.endX, prevX)))
        const closestSky = findClosestCurveFrame(
          state.cx,
          state.cy,
          (x) => getSkyRailHeight(rail, x),
          (x) => getSkyRailFrame(rail, x),
          rail.startX,
          rail.endX
        )
        const normalDist = (state.cx - closestSky.x) * closestSky.nx + (state.cy - closestSky.y) * closestSky.ny
        const clearance = normalDist - SPHERE_CONTACT_OFFSET
        const normalVel = state.vx * closestSky.nx + state.vy * closestSky.ny
        const wasAboveRail = prevY - prevRailY >= SPHERE_CONTACT_OFFSET - 0.55

        if (wasAboveRail && clearance <= 0 && normalVel <= 0.6) {
          landedOnSkyRail = true
          state.grounded = true
          state.activeSkyRail = rail
          state.bounceChain = 0
          state.contactX = closestSky.x
          state.cx = closestSky.x + closestSky.nx * SPHERE_CONTACT_OFFSET
          state.cy = closestSky.y + closestSky.ny * SPHERE_CONTACT_OFFSET
          state.cz = 0
          state.pitchAngle = Math.atan2(closestSky.ty, closestSky.tx)

          const tangentSpd = state.vx * closestSky.tx + state.vy * closestSky.ty
          state.speed = Math.min(effectiveMaxSpeed + 2.0, Math.max(tangentSpd + 2.2, 16.5 * diff.speedScale))
          state.vx = state.speed * closestSky.tx
          state.vy = state.speed * closestSky.ty
          state.angularVelocity = -state.speed / SPHERE_RADIUS
          state.airTime = 0
          state.peakAirHeight = 0

          if (!state.visitedSkyRailIds.has(rail.id)) {
            state.visitedSkyRailIds.add(rail.id)
            state.combo = Math.min(10, state.combo + 1)
            const timeAdd = diff.id === 'cruise' ? 2 : 1
            const pts = Math.round(250 * state.combo * getScoreMultiplier(state))
            state.score += pts
            state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeAdd)
            eventsOut.push({
              type: 'sky-rail-land',
              x: state.cx,
              y: state.cy,
              text: `SKY EXPRESS! ✨ +${pts} (+${timeAdd}s)`,
              color: '#f472b6',
              intensity: 0.8,
            })
          } else {
            eventsOut.push({
              type: 'clean-landing',
              x: state.cx,
              y: state.cy,
              intensity: 0.35,
            })
          }
          break
        }
      }
    }

    // 2. Main ground collision
    if (!landedOnSkyRail) {
      const closest = findClosestTerrainFrame(state.cx, state.cy)
      const normalDist = (state.cx - closest.x) * closest.nx + (state.cy - closest.y) * closest.ny
      const clearance = normalDist - SPHERE_CONTACT_OFFSET
      if (clearance > state.peakAirHeight) {
        state.peakAirHeight = clearance
      }

      const normalVel = state.vx * closest.nx + state.vy * closest.ny
      if (clearance <= 0 && normalVel <= 0.5) {
        state.contactX = closest.x
        state.cx = closest.x + closest.nx * SPHERE_CONTACT_OFFSET
        state.cy = closest.y + closest.ny * SPHERE_CONTACT_OFFSET
        state.pitchAngle = Math.atan2(closest.ty, closest.tx)

        const tangentSpeed = state.vx * closest.tx + state.vy * closest.ty
        const incomingSpeed = Math.hypot(state.vx, state.vy)
        const alignment = incomingSpeed > 0.1 ? Math.max(0, tangentSpeed / incomingSpeed) : 1
        const significantAir = state.airTime > 0.2 && state.peakAirHeight > 0.4
        const bigAir = state.airTime >= 1.15 && state.peakAirHeight >= 4.8

        if (significantAir && state.bounceCharges > 0 && state.bounceChain < 2 && !isDashing) {
          state.bounceCharges -= 1
          state.bounceChain += 1
          state.grounded = false
          state.airTime = 0
          state.peakAirHeight = 0
          state.hopGraceTimer = 0.18
          state.bounceSquash = 1.0

          if (state.airJumpCharges < upg.airThrusters) {
            state.airJumpCharges = upg.airThrusters
          }

          const elasticMult = (1 + upg.elasticCore * 0.1) * hopScale
          const isSecond = state.bounceChain >= 2
          const reboundUp =
            Math.max(isSecond ? 12.6 : 10.2, Math.abs(normalVel) * (isSecond ? 0.85 : 0.72)) * elasticMult
          const forwardBoost = Math.min(
            effectiveMaxSpeed + 2.5,
            Math.max(tangentSpeed, state.speed) + (isSecond ? 4.4 : 2.8)
          )

          state.vx = forwardBoost * closest.tx + closest.nx * reboundUp * 0.25
          state.vy = Math.max(0, forwardBoost * closest.ty * 0.2) + reboundUp
          state.speed = Math.hypot(state.vx, state.vy)
          state.cx += closest.nx * 0.05
          state.cy += closest.ny * 0.05
          state.combo = Math.min(10, state.combo + 1)

          const timeBonus = isSecond ? 1.5 : 0.75
          state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeBonus)
          const pts = Math.round((isSecond ? 300 : 160) * state.combo * getScoreMultiplier(state))
          state.score += pts

          eventsOut.push({
            type: 'double-bounce',
            x: closest.x,
            y: closest.y,
            text: isSecond
              ? `DOUBLE BOUNCE! 🔮 ×${state.combo} +${pts}`
              : `SUPER BOUNCE! 🔮 +${pts}`,
            color: '#f472b6',
            intensity: isSecond ? 1.0 : 0.8,
            chain: state.bounceChain,
          })
        } else {
          state.grounded = true
          state.activeSkyRail = null
          state.bounceChain = 0

          if (significantAir) {
            const isDownhill = closest.slope < -0.07
            const isSmooth = alignment >= diff.perfectAlignMin

            if (isDownhill && (input.pump || isSmooth)) {
              const energyTransfer = Math.min(incomingSpeed * 1.12, tangentSpeed + Math.abs(normalVel) * 0.55)
              const boostMult = input.pump ? 1.14 : 1.06
              state.speed = Math.min(effectiveMaxSpeed, Math.max(energyTransfer * boostMult, state.speed * 1.05))
              state.combo = Math.min(10, state.combo + 1)

              const timeBonus = (input.pump ? diff.perfectTimeBonus : diff.perfectTimeBonus * 0.65) + (bigAir ? 1 : 0)
              state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeBonus)
              const pts = Math.round(
                ((input.pump ? 140 : 95) + (bigAir ? 180 : 0)) *
                  state.combo *
                  (state.speed / 12) *
                  getScoreMultiplier(state)
              )
              state.score += pts

              const tStr = timeBonus >= 1 ? ` (+${timeBonus.toFixed(timeBonus % 1 ? 1 : 0)}s)` : ''
              eventsOut.push({
                type: 'perfect-landing',
                x: closest.x,
                y: closest.y,
                text: bigAir
                  ? `BIG AIR PUMP! 🦅 ×${state.combo} +${pts}${tStr}`
                  : input.pump
                    ? `PERFECT PUMP! ×${state.combo} +${pts}${tStr}`
                    : `SMOOTH FLOW! ×${state.combo} +${pts}${tStr}`,
                color: '#34d399',
                intensity: Math.min(1.0, 0.55 + state.combo * 0.06),
              })
            } else if (closest.slope <= 0.1 && alignment > 0.78) {
              state.speed = Math.min(effectiveMaxSpeed, Math.max(C.CRUISE_MIN_SPEED, tangentSpeed * 1.0))
              const timeBonus = diff.cleanLandingTimeBonus + (bigAir ? 1 : 0)
              if (timeBonus > 0) {
                state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeBonus)
              }
              const pts = Math.round(
                (45 + (bigAir ? 160 : 0)) * (state.speed / 10) * getScoreMultiplier(state)
              )
              state.score += pts

              eventsOut.push({
                type: 'clean-landing',
                x: closest.x,
                y: closest.y,
                text: bigAir
                  ? `BIG AIR LANDING! 🦅 +${pts}${timeBonus > 0 ? ` (+${timeBonus}s)` : ''}`
                  : `CLEAN LANDING +${pts}${timeBonus > 0 ? ` (+${timeBonus}s)` : ''}`,
                color: '#38bdf8',
                intensity: bigAir ? 0.6 : 0.35,
              })
            } else {
              // Sloppy uphill thud — real penalty on Turbo/Apex/Hypernova!
              state.speed = Math.max(C.CRUISE_MIN_SPEED * 0.8, tangentSpeed * diff.uphillSpeedKeep)
              if (state.overdriveTimer <= 0) {
                state.combo = 1
                if (diff.uphillTimePenalty > 0) {
                  state.timeLeft = Math.max(0, state.timeLeft - diff.uphillTimePenalty)
                }
              }
              const penText =
                state.overdriveTimer > 0
                  ? 'OVERDRIVE SHIELD!'
                  : diff.uphillTimePenalty > 0
                    ? `UPHILL CRASH! -${diff.uphillTimePenalty}s`
                    : 'UPHILL THUD'
              eventsOut.push({
                type: 'rough-landing',
                x: closest.x,
                y: closest.y,
                text: penText,
                color: state.overdriveTimer > 0 ? '#34d399' : '#fb7185',
                intensity: 0.6,
              })
            }
          } else {
            state.speed = Math.min(
              effectiveMaxSpeed + (isDashing ? 5.0 : 0),
              Math.max(C.CRUISE_MIN_SPEED, tangentSpeed)
            )
          }

          state.vx = state.speed * closest.tx
          state.vy = state.speed * closest.ty
          state.angularVelocity = -state.speed / SPHERE_RADIUS
          state.airTime = 0
          state.peakAirHeight = 0
        }
      }
    }
  }

  state.wasPumping = input.pump
  const currentSpeed = Math.hypot(state.vx, state.vy)
  if (currentSpeed > state.maxSpeedReached) {
    state.maxSpeedReached = currentSpeed
  }

  const dx = Math.max(0, state.cx - prevX)
  state.distance = Math.max(state.distance, state.cx)
  state.score += dx * (0.6 + state.combo * 0.15) * getScoreMultiplier(state)

  const magnetRadius =
    state.magnetTimer > 0
      ? 10.5
      : upg.fluxMagnet > 0
        ? 2.8 + upg.fluxMagnet * 1.35
        : 0

  // Feature & Hazard Collisions
  const currentChunk = Math.max(0, Math.floor(state.cx / CHUNK_SIZE))
  for (let c = Math.max(0, currentChunk - 1); c <= currentChunk + 1; c++) {
    const features = getChunkFeatures(c, diff, powerupSurge)

    // Boost Pads
    if (!state.activeLoop && !state.activeSkyRail && features.boostPad && !state.hitBoostIds.has(features.boostPad.id)) {
      const pad = features.boostPad
      if (Math.abs(state.cx - pad.x) <= pad.halfLength) {
        const groundY = getTerrainHeight(state.cx)
        if (state.grounded || state.cy - groundY <= SPHERE_CONTACT_OFFSET + 0.75) {
          state.hitBoostIds.add(pad.id)
          const boosted = Math.min(
            effectiveMaxSpeed + 2.0,
            Math.max(state.speed + C.BOOST_PAD_ADD_SPEED, C.BOOST_PAD_MIN_SPEED * diff.speedScale)
          )
          state.speed = boosted
          if (state.grounded) {
            const f = getTerrainFrame(state.contactX)
            state.vx = boosted * f.tx
            state.vy = boosted * f.ty
          } else {
            state.vx = Math.max(state.vx + C.BOOST_PAD_ADD_SPEED * 0.8, C.BOOST_PAD_MIN_SPEED * 0.9)
          }
          const timeAdd = diff.id === 'cruise' ? 2 : 1
          state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeAdd)
          const pts = Math.round(180 * state.combo * getScoreMultiplier(state))
          state.score += pts
          eventsOut.push({
            type: 'boost-pad',
            x: pad.x,
            y: getTerrainHeight(pad.x),
            text: `BOOST PAD! ⚡ +${pts} (+${timeAdd}s)`,
            color: '#10b981',
            intensity: 0.85,
          })
        }
      }
    }

    // Hazards (Crimson Laser Rail Barriers & Floating/Moving Plasma Mines!)
    if (!state.activeLoop) {
      for (const haz of features.hazards) {
        if (state.hitHazardIds.has(haz.id)) continue
        let hit = false
        const hy = getHazardCurrentY(haz, state.elapsedTime)

        if (haz.kind === 'barrier') {
          // Vertical laser gate spanning [hy, hy + haz.height] with narrow x-width
          const dxH = Math.abs(state.cx - haz.x)
          if (dxH <= SPHERE_RADIUS + 0.24) {
            const sphereBottom = state.cy - SPHERE_RADIUS
            const sphereTop = state.cy + SPHERE_RADIUS
            if (sphereBottom <= hy + haz.height && sphereTop >= hy + 0.05) {
              hit = true
            }
          }
        } else {
          // Circular Plasma Mine
          const dist = Math.hypot(state.cx - haz.x, state.cy - hy)
          if (dist <= SPHERE_RADIUS + haz.height) {
            hit = true
          }
        }

        if (hit) {
          state.hitHazardIds.add(haz.id)
          if (isDashing || state.overdriveTimer > 0) {
            // SMASH RIGHT THROUGH HAZARDS WITH DASH OR OVERDRIVE!
            state.hazardsSmashed += 1
            const pts = Math.round(340 * state.combo * getScoreMultiplier(state))
            state.score += pts
            state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + 1)
            eventsOut.push({
              type: 'hazard-smash',
              x: haz.x,
              y: haz.kind === 'barrier' ? hy + 0.8 : hy,
              text: `HAZARD SMASH! 💥 +${pts} (+1s)`,
              color: '#fb923c',
              intensity: 0.95,
            })
          } else if (state.invulnTimer <= 0) {
            state.invulnTimer = 1.25
            state.combo = 1
            state.speed = Math.max(5.5, state.speed * diff.hazardSpeedKeep)
            state.vx *= diff.hazardSpeedKeep
            state.timeLeft = Math.max(0, state.timeLeft - diff.hazardTimePenalty)

            let hitText =
              haz.kind === 'barrier'
                ? `LASER HIT! -${diff.hazardTimePenalty}s`
                : `MINE HIT! -${diff.hazardTimePenalty}s`

            if (state.maxShields > 0) {
              state.shields = Math.max(0, state.shields - 1)
              hitText =
                state.shields <= 0
                  ? '💥 HULL BREACHED!'
                  : `🛡️ SHIELD HIT! (${state.shields}/${state.maxShields})`
              if (state.shields <= 0) {
                state.wrecked = true
              }
            }

            eventsOut.push({
              type: 'hazard-hit',
              x: haz.x,
              y: haz.kind === 'barrier' ? hy + 0.8 : hy,
              text: hitText,
              color: '#fb7185',
              intensity: 1.0,
            })
          }
        }
      }
    }

    // Gravity Portal Hoops
    for (const hoop of features.hoops) {
      if (state.hitHoopIds.has(hoop.id)) continue
      const segDx = state.cx - prevX
      const segDy = state.cy - prevY
      const segLenSq = segDx * segDx + segDy * segDy
      let t = 0
      if (segLenSq > 1e-8) {
        t = clamp01(((hoop.x - prevX) * segDx + (hoop.y - prevY) * segDy) / segLenSq)
      }
      const nearX = prevX + segDx * t
      const nearY = prevY + segDy * t
      const dist = Math.hypot(nearX - hoop.x, nearY - hoop.y)
      const captureBonus = state.magnetTimer > 0 ? 0.85 : 0

      if (dist <= hoop.radius + SPHERE_RADIUS * 0.55 + captureBonus) {
        state.hitHoopIds.add(hoop.id)
        state.combo = Math.min(10, state.combo + 1)
        const basePts = hoop.isSkyBonus ? 650 : 450
        const pts = Math.round(basePts * state.combo * getScoreMultiplier(state))
        state.score += pts
        const timeAdd = hoop.isSkyBonus ? (diff.id === 'cruise' ? 5 : 3) : diff.id === 'cruise' ? 4 : 2.5
        state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeAdd)
        state.vx = Math.min(effectiveMaxSpeed + 2.5, Math.max(state.vx + 4.5, 19.5 * diff.speedScale))
        state.vy = Math.max(state.vy, 2.2)
        state.speed = Math.hypot(state.vx, state.vy)
        eventsOut.push({
          type: 'portal-hoop',
          x: hoop.x,
          y: hoop.y,
          text: hoop.isSkyBonus
            ? `SKY PORTAL! 🌌 +${pts} (+${timeAdd}s)`
            : `PORTAL SURGE! 🌀 +${pts} (+${timeAdd}s)`,
          color: hoop.isSkyBonus ? '#f472b6' : '#c084fc',
          intensity: 1.0,
        })
      }
    }

    // Powerup Pods
    for (const pod of features.powerups) {
      if (state.hitPowerupIds.has(pod.id)) continue
      const pulled = state.pulledPowerupPositions.get(pod.id)
      let px = pulled ? pulled.x : pod.x
      let py = pulled ? pulled.y : pod.y

      const distToSphere = Math.hypot(state.cx - px, state.cy - py)
      if (magnetRadius > 0 && distToSphere < magnetRadius) {
        const pullSpeed = Math.max(24, state.speed * 1.45)
        const inv = 1 / Math.max(0.001, distToSphere)
        px += (state.cx - px) * inv * pullSpeed * dt
        py += (state.cy - py) * inv * pullSpeed * dt
        state.pulledPowerupPositions.set(pod.id, { x: px, y: py })
      }

      if (Math.hypot(state.cx - px, state.cy - py) <= SPHERE_RADIUS + 0.95) {
        state.hitPowerupIds.add(pod.id)
        state.pulledPowerupPositions.delete(pod.id)
        state.powerupsCollected += 1
        const meta = POWERUP_META[pod.kind]
        const pickupPts = Math.round(150 * getScoreMultiplier(state))
        state.score += pickupPts

        let banner = `${meta.icon} ${meta.shortLabel}!`
        switch (pod.kind) {
          case 'doubleJump': {
            const add = 2 + Math.floor(upg.airThrusters / 2)
            state.airJumpCharges = Math.min(6, state.airJumpCharges + add)
            banner = `🪽 +${add} AIR JUMPS!`
            break
          }
          case 'dash': {
            state.dashCharges = Math.min(5, state.dashCharges + 2)
            banner = `🚀 +2 HYPER DASH!`
            break
          }
          case 'freeze': {
            const dur = 6.0 + upg.chronoCore * 1.5
            state.freezeTimer = Math.max(state.freezeTimer, dur)
            banner = `❄️ TIME FROZEN (${dur.toFixed(1)}s)!`
            break
          }
          case 'doubleBounce': {
            const add = 2 + upg.elasticCore
            state.bounceCharges = Math.min(8, state.bounceCharges + add)
            banner = `🔮 DOUBLE BOUNCE ×${add}!`
            break
          }
          case 'magnet': {
            const dur = 10.0 + upg.fluxMagnet * 2.0
            state.magnetTimer = Math.max(state.magnetTimer, dur)
            banner = `🧲 FLUX MAGNET (${Math.round(dur)}s)!`
            break
          }
          case 'overdrive': {
            const dur = 8.5 + upg.kineticReactor * 1.2
            state.overdriveTimer = Math.max(state.overdriveTimer, dur)
            banner = `🔥 OVERDRIVE 2× SCORE!`
            break
          }
        }

        eventsOut.push({
          type: 'powerup-pickup',
          x: px,
          y: py,
          text: banner,
          color: meta.color,
          intensity: 0.85,
          powerupKind: pod.kind,
        })
      }
    }

    // Energy Orbs
    for (const orb of features.orbs) {
      if (state.hitOrbIds.has(orb.id)) continue
      const pulled = state.pulledOrbPositions.get(orb.id)
      let ox = pulled ? pulled.x : orb.x
      let oy = pulled ? pulled.y : orb.y

      const distToSphere = Math.hypot(state.cx - ox, state.cy - oy)
      if (magnetRadius > 0 && distToSphere < magnetRadius) {
        const pullSpeed = Math.max(26, state.speed * 1.65)
        const inv = 1 / Math.max(0.001, distToSphere)
        ox += (state.cx - ox) * inv * pullSpeed * dt
        oy += (state.cy - oy) * inv * pullSpeed * dt
        state.pulledOrbPositions.set(orb.id, { x: ox, y: oy })
      }

      if (Math.hypot(state.cx - ox, state.cy - oy) <= SPHERE_RADIUS + 0.85) {
        state.hitOrbIds.add(orb.id)
        state.pulledOrbPositions.delete(orb.id)
        state.orbsCollected += 1
        state.orbStreak += 1
        state.orbStreakTimer = 1.6
        const pts = Math.round(35 * getScoreMultiplier(state))
        state.score += pts
        eventsOut.push({
          type: 'orb-pickup',
          x: ox,
          y: oy,
          z: orb.z ?? 0,
          intensity: 0.25,
          chain: state.orbStreak,
        })
      }
    }
  }

  // 200m Checkpoint Milestones
  const nextCheckpoint = state.lastCheckpoint + C.CHECKPOINT_INTERVAL
  if (state.cx >= nextCheckpoint) {
    state.lastCheckpoint = nextCheckpoint
    const pts = Math.round(250 * state.combo * getScoreMultiplier(state))
    state.score += pts
    const cpTime = diff.id === 'cruise' ? 3 : 2
    state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + cpTime)
    let cpText = `CHECKPOINT ${nextCheckpoint}m! +${pts} (+${cpTime}s)`
    if (upg.dashCapacitor > 0 && state.dashCharges < 5) {
      state.dashCharges = Math.min(5, state.dashCharges + 1)
      cpText = `CHECKPOINT ${nextCheckpoint}m! +${cpTime}s · +1 DASH`
    }
    eventsOut.push({
      type: 'checkpoint',
      x: nextCheckpoint,
      y: getTerrainHeight(nextCheckpoint) + 1.8,
      text: cpText,
      color: '#fbbf24',
      intensity: 0.75,
    })
  }
}
