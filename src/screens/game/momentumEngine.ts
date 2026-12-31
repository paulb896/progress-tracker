import {
  POWERUP_META,
  type PowerupKind,
  type RunLoadout,
  createDefaultStoreState,
  buildRunLoadout,
} from './momentumStore'

export const SPHERE_RADIUS = 0.72
export const SPHERE_CONTACT_OFFSET = SPHERE_RADIUS + 0.02 // Keeps chrome sphere & orbital rings crisp on top of rails with zero clipping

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
  HOP_IMPULSE: 8.6,
  AIR_JUMP_IMPULSE: 9.8,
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
}

export interface ChunkFeatures {
  chunkIndex: number
  boostPad: BoostPad | null
  hoop: PortalHoop | null
  powerups: PowerupPod[]
  orbs: MomentumOrb[]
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

export interface GameEvent {
  type: GameEventType
  x: number
  y: number
  text?: string
  color?: string
  intensity: number
  powerupKind?: PowerupKind
  chain?: number
}

export interface MomentumState {
  // Sphere center position in world space
  cx: number
  cy: number
  // World velocity
  vx: number
  vy: number
  // Tangential speed when grounded
  speed: number
  // Surface parameter x when grounded
  contactX: number
  grounded: boolean
  // Visual pitch / roll angles & elastic bounce squash
  pitchAngle: number
  rollAngle: number
  angularVelocity: number
  bounceSquash: number
  // Air & jump bookkeeping
  airTime: number
  peakAirHeight: number
  coyoteTimer: number
  hopCooldown: number
  hopGraceTimer: number
  wasPumping: boolean
  airJumpUsedChain: number
  // Powerup states & charges
  airJumpCharges: number
  dashCharges: number
  dashTimer: number
  freezeTimer: number
  bounceCharges: number
  bounceChain: number
  magnetTimer: number
  overdriveTimer: number
  // Scoring & session stats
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
  // Collected feature IDs & live magnetized orb positions
  hitBoostIds: Set<number>
  hitHoopIds: Set<number>
  hitPowerupIds: Set<number>
  hitOrbIds: Set<number>
  pulledOrbPositions: Map<number, { x: number; y: number }>
  pulledPowerupPositions: Map<number, { x: number; y: number }>
  // Active run loadout (upgrades & boosters)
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

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)

const quinticSmoothstep = (t: number): number => {
  const c = clamp01(t)
  return c * c * c * (c * (c * 6 - 15) + 10)
}

/**
 * C2-continuous procedural terrain height function.
 * Starts completely flat on the launch pad (x <= 2), then blends smoothly
 * with a quintic Hermite curve into sweeping multi-harmonic synthwave hills.
 */
export function getTerrainHeight(x: number): number {
  if (x <= BLEND_START) return 0

  const u = x - 4.0
  const ampMod = 1.0 + 0.16 * Math.sin(u * 0.0085)
  const wave =
    (-2.85 * Math.sin(u * 0.095) +
      1.25 * Math.cos(u * 0.047) -
      0.55 * Math.sin(u * 0.155) -
      1.25) *
    ampMod

  if (x >= BLEND_END) return wave

  const blend = quinticSmoothstep((x - BLEND_START) / (BLEND_END - BLEND_START))
  return wave * blend
}

/**
 * Accurate central-difference terrain slope dy/dx.
 */
export function getTerrainSlope(x: number): number {
  const eps = 0.015
  return (getTerrainHeight(x + eps) - getTerrainHeight(x - eps)) / (2 * eps)
}

/**
 * Signed curvature kappa = y'' / (1 + y'^2)^(3/2).
 * Negative at crests (convex upward), positive in valleys (concave upward).
 */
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

/**
 * Newton-method closest point on curve (x, getTerrainHeight(x)) to world point (cx, cy).
 * Converges to sub-millimeter precision in 3 iterations for smooth terrain.
 */
export function findClosestTerrainFrame(cx: number, cy: number): TerrainFrame {
  let x = cx
  for (let i = 0; i < 3; i++) {
    const eps = 0.02
    const y0 = getTerrainHeight(x)
    const yMinus = getTerrainHeight(x - eps)
    const yPlus = getTerrainHeight(x + eps)
    const dy = (yPlus - yMinus) / (2 * eps)
    const d2y = (yPlus - 2 * y0 + yMinus) / (eps * eps)

    const f = x - cx + (y0 - cy) * dy
    const df = 1 + dy * dy + (y0 - cy) * d2y
    if (Math.abs(df) < 1e-4) break

    const step = f / df
    x -= Math.max(-2.0, Math.min(2.0, step))
    if (Math.abs(step) < 1e-5) break
  }
  return getTerrainFrame(x)
}

const chunkCacheNormal = new Map<number, ChunkFeatures>()
const chunkCacheSurge = new Map<number, ChunkFeatures>()

/**
 * Deterministically computes endless boost pads, crest-aligned hoops,
 * powerup pods, and floating energy orb arcs for a chunk.
 */
export function getChunkFeatures(chunkIndex: number, powerupSurge = false): ChunkFeatures {
  if (chunkIndex < 0) {
    return { chunkIndex, boostPad: null, hoop: null, powerups: [], orbs: [] }
  }

  const cache = powerupSurge ? chunkCacheSurge : chunkCacheNormal
  const cached = cache.get(chunkIndex)
  if (cached) return cached

  const startX = chunkIndex === 0 ? 48 : chunkIndex * CHUNK_SIZE + 12
  const endX = (chunkIndex + 1) * CHUNK_SIZE - 12
  const midX = (startX + endX) * 0.5

  // 1. Boost Pad on best downhill/valley stretch in first half
  let bestPadX: number | null = null
  let bestPadScore = -Infinity

  for (let x = startX; x <= midX; x += 1.5) {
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

  // 2. Gravity Portal Hoop just beyond the strongest hill crest in second half
  let bestCrestX: number | null = null
  let bestCrestStrength = -Infinity

  for (let x = midX; x <= endX - 10; x += 1.0) {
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

  let hoop: PortalHoop | null = null
  if (bestCrestX !== null) {
    const crestY = getTerrainHeight(bestCrestX)
    const hoopX = bestCrestX + 6.5
    const groundBelow = getTerrainHeight(hoopX)
    const hoopY = Math.max(crestY + 2.35, groundBelow + 3.35)
    hoop = {
      id: chunkIndex,
      x: hoopX,
      y: hoopY,
      radius: 1.45,
    }
  }

  // 3. Powerup Pods — 1 guaranteed early & every chunk (2 per chunk with Powerup Surge!)
  const powerups: PowerupPod[] = []
  const primaryX = chunkIndex === 0 ? 34 : startX + 24
  const primaryKind = POWERUP_ROTATION[chunkIndex % POWERUP_ROTATION.length]
  const primaryGround = getTerrainHeight(primaryX)
  powerups.push({
    id: chunkIndex * 2,
    kind: primaryKind,
    x: primaryX,
    y: primaryGround + 1.55,
  })

  if (powerupSurge || chunkIndex === 0) {
    // Also give a second fun pickup in chunk 0 (Dash right after the first crest!) or every chunk during Surge
    const secondaryX = chunkIndex === 0 ? 84 : midX + 26
    const secondaryKind = POWERUP_ROTATION[(chunkIndex + 1) % POWERUP_ROTATION.length]
    const secondaryGround = getTerrainHeight(secondaryX)
    powerups.push({
      id: chunkIndex * 2 + 1,
      kind: secondaryKind,
      x: secondaryX,
      y: secondaryGround + 1.65,
    })
  }

  // 4. Floating Energy Orbs arranged in smooth arcs (6 orbs per chunk)
  const orbs: MomentumOrb[] = []
  const orbAnchorX = chunkIndex === 0 ? 18 : startX + 8
  for (let i = 0; i < 6; i++) {
    const ox = orbAnchorX + i * 3.1
    const arcLift = Math.sin((i / 5) * Math.PI) * 1.15
    orbs.push({
      id: chunkIndex * 10 + i,
      x: ox,
      y: getTerrainHeight(ox) + 1.15 + arcLift,
    })
  }
  // Second mini-string of 4 orbs along the upper hill/air lane
  const highAnchorX = midX + 8
  for (let i = 0; i < 4; i++) {
    const ox = highAnchorX + i * 3.3
    const arcLift = Math.sin((i / 3) * Math.PI) * 1.8
    orbs.push({
      id: chunkIndex * 10 + 6 + i,
      x: ox,
      y: getTerrainHeight(ox) + 1.55 + arcLift,
    })
  }

  const result: ChunkFeatures = { chunkIndex, boostPad, hoop, powerups, orbs }
  cache.set(chunkIndex, result)
  return result
}

export function getVisibleFeatures(
  minX: number,
  maxX: number,
  powerupSurge = false
): {
  boostPads: BoostPad[]
  hoops: PortalHoop[]
  powerups: PowerupPod[]
  orbs: MomentumOrb[]
  checkpoints: number[]
} {
  const startChunk = Math.max(0, Math.floor(minX / CHUNK_SIZE) - 1)
  const endChunk = Math.max(0, Math.floor(maxX / CHUNK_SIZE) + 1)

  const boostPads: BoostPad[] = []
  const hoops: PortalHoop[] = []
  const powerups: PowerupPod[] = []
  const orbs: MomentumOrb[] = []

  for (let c = startChunk; c <= endChunk; c++) {
    const f = getChunkFeatures(c, powerupSurge)
    if (
      f.boostPad &&
      f.boostPad.x + f.boostPad.halfLength >= minX &&
      f.boostPad.x - f.boostPad.halfLength <= maxX
    ) {
      boostPads.push(f.boostPad)
    }
    if (f.hoop && f.hoop.x + 3 >= minX && f.hoop.x - 3 <= maxX) {
      hoops.push(f.hoop)
    }
    for (const p of f.powerups) {
      if (p.x >= minX - 2 && p.x <= maxX + 2) powerups.push(p)
    }
    for (const o of f.orbs) {
      if (o.x >= minX - 2 && o.x <= maxX + 2) orbs.push(o)
    }
  }

  const checkpoints: number[] = []
  const interval = PHYSICS_CONSTANTS.CHECKPOINT_INTERVAL
  const firstCp = Math.max(interval, Math.ceil(minX / interval) * interval)
  for (let cp = firstCp; cp <= maxX; cp += interval) {
    checkpoints.push(cp)
  }

  return { boostPads, hoops, powerups, orbs, checkpoints }
}

export function createInitialMomentumState(loadout: RunLoadout = DEFAULT_LOADOUT): MomentumState {
  const startX = 0
  const frame = getTerrainFrame(startX)
  const upg = loadout.upgrades
  const boosters = loadout.activeBoosters

  const startSpeed = boosters.headstartDash ? PHYSICS_CONSTANTS.START_SPEED + 10.5 : PHYSICS_CONSTANTS.START_SPEED
  const startTime = Math.min(
    PHYSICS_CONSTANTS.MAX_TIME,
    PHYSICS_CONSTANTS.INITIAL_TIME + upg.chronoBattery * 5
  )

  return {
    cx: frame.x + frame.nx * SPHERE_CONTACT_OFFSET,
    cy: frame.y + frame.ny * SPHERE_CONTACT_OFFSET,
    vx: startSpeed * frame.tx,
    vy: startSpeed * frame.ty,
    speed: startSpeed,
    contactX: startX,
    grounded: true,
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
    // Start with 1 courtesy air jump + 1 courtesy dash even at Lv 0 so new players can try them right away!
    airJumpCharges: Math.max(1, upg.airThrusters),
    dashCharges: Math.min(5, Math.max(1, upg.dashCapacitor) + (boosters.headstartDash ? 2 : 0)),
    dashTimer: boosters.headstartDash ? 0.55 : 0,
    freezeTimer: 0,
    bounceCharges: boosters.powerupSurge ? 3 + upg.elasticCore : 0,
    bounceChain: 0,
    magnetTimer: boosters.powerupSurge ? 12 + upg.fluxMagnet * 2 : 0,
    overdriveTimer: 0,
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
    hitBoostIds: new Set<number>(),
    hitHoopIds: new Set<number>(),
    hitPowerupIds: new Set<number>(),
    hitOrbIds: new Set<number>(),
    pulledOrbPositions: new Map<number, { x: number; y: number }>(),
    pulledPowerupPositions: new Map<number, { x: number; y: number }>(),
    loadout,
  }
}

function getScoreMultiplier(state: MomentumState): number {
  let mult = 1.0
  if (state.overdriveTimer > 0) mult *= 2.0
  if (state.freezeTimer > 0) mult *= 1.25 + state.loadout.upgrades.chronoCore * 0.25
  return mult
}

/**
 * Advances the momentum physics by a single fixed timestep dt.
 * Populates eventsOut with any discrete gameplay events triggered during this substep.
 */
export function stepMomentumPhysics(
  state: MomentumState,
  input: MomentumInput,
  dt: number,
  eventsOut: GameEvent[]
): void {
  const C = PHYSICS_CONSTANTS
  const upg = state.loadout.upgrades
  const powerupSurge = state.loadout.activeBoosters.powerupSurge

  // Effective upgraded speed & pump scaling
  const effectiveMaxSpeed =
    C.MAX_SPEED + upg.kineticReactor * 1.6 + (state.overdriveTimer > 0 ? 5.5 : 0)
  const effectivePumpAccel =
    C.PUMP_DOWNHILL_ACCEL * (1 + upg.kineticReactor * 0.12) * (state.overdriveTimer > 0 ? 1.35 : 1.0)

  // Tick cooldowns and active powerup durations
  if (state.hopCooldown > 0) state.hopCooldown = Math.max(0, state.hopCooldown - dt)
  if (state.hopGraceTimer > 0) state.hopGraceTimer = Math.max(0, state.hopGraceTimer - dt)
  if (state.dashTimer > 0) state.dashTimer = Math.max(0, state.dashTimer - dt)
  if (state.freezeTimer > 0) state.freezeTimer = Math.max(0, state.freezeTimer - dt)
  if (state.magnetTimer > 0) state.magnetTimer = Math.max(0, state.magnetTimer - dt)
  if (state.overdriveTimer > 0) state.overdriveTimer = Math.max(0, state.overdriveTimer - dt)
  if (state.bounceSquash > 0) state.bounceSquash = Math.max(0, state.bounceSquash - dt * 5.2)
  if (state.orbStreakTimer > 0) {
    state.orbStreakTimer = Math.max(0, state.orbStreakTimer - dt)
    if (state.orbStreakTimer === 0) state.orbStreak = 0
  }

  // Trigger Hyper Dash (works grounded OR mid-air!)
  if (input.dashPressed && state.dashCharges > 0 && state.dashTimer <= 0) {
    state.dashCharges -= 1
    state.dashTimer = C.DASH_DURATION + upg.dashCapacitor * 0.08
    const dashCap = effectiveMaxSpeed + 8.5
    const dashSpeed = Math.min(dashCap, Math.max(state.speed + C.DASH_ADD_SPEED, effectiveMaxSpeed + 5.5))
    state.speed = dashSpeed
    if (state.grounded) {
      const f = getTerrainFrame(state.contactX)
      state.vx = dashSpeed * f.tx
      state.vy = dashSpeed * f.ty
    } else {
      state.vx = dashSpeed
      state.vy = Math.max(state.vy * 0.35, 0.8)
    }
    const pts = Math.round(120 * state.combo * getScoreMultiplier(state))
    state.score += pts
    eventsOut.push({
      type: 'dash',
      x: state.cx,
      y: state.cy,
      text: `HYPER DASH! 🚀 +${pts}`,
      color: '#fb923c',
      intensity: 0.95,
    })
  }

  const prevX = state.cx
  const prevY = state.cy
  const isDashing = state.dashTimer > 0

  if (state.grounded) {
    state.coyoteTimer = C.COYOTE_TIME
    state.airJumpUsedChain = 0
    // Replenish passive air jumps upon landing
    if (state.airJumpCharges < upg.airThrusters) {
      state.airJumpCharges = upg.airThrusters
    }

    const frame = getTerrainFrame(state.contactX)

    if (isDashing) {
      // Sustained ultra-speed surge along rails with zero uphill stall
      const dashTarget = effectiveMaxSpeed + 5.0
      state.speed = Math.max(state.speed, dashTarget)
    } else {
      const effectiveGravity = input.pump ? C.DIVE_GRAVITY * 0.72 : C.GRAVITY
      let accel = -effectiveGravity * frame.ty

      if (input.pump) {
        if (frame.ty < -0.03) {
          accel += effectivePumpAccel * (-frame.ty + 0.22)
        } else if (frame.ty > 0.05) {
          accel -= C.PUMP_UPHILL_DRAG * frame.ty
        }
      }

      accel -= state.speed * state.speed * C.GROUND_DRAG
      if (state.speed < C.CRUISE_MIN_SPEED) {
        accel += (C.CRUISE_MIN_SPEED - state.speed) * 4.5
      }

      state.speed = Math.min(effectiveMaxSpeed, Math.max(4.5, state.speed + accel * dt))
    }

    const ds = state.speed * dt
    state.contactX += ds * frame.tx

    const nextFrame = getTerrainFrame(state.contactX)
    state.cx = nextFrame.x + nextFrame.nx * SPHERE_CONTACT_OFFSET
    state.cy = nextFrame.y + nextFrame.ny * SPHERE_CONTACT_OFFSET
    state.vx = state.speed * nextFrame.tx
    state.vy = state.speed * nextFrame.ty
    state.pitchAngle = Math.atan2(nextFrame.ty, nextFrame.tx)
    state.angularVelocity = -state.speed / SPHERE_RADIUS
    state.rollAngle += state.angularVelocity * dt

    if (input.hopPressed && state.hopCooldown <= 0) {
      state.grounded = false
      state.airTime = 0
      state.peakAirHeight = 0
      state.hopCooldown = C.HOP_COOLDOWN
      state.hopGraceTimer = C.HOP_DIVE_GRACE
      state.vx += nextFrame.nx * C.HOP_IMPULSE * 0.25
      state.vy = Math.max(state.vy, 0) + C.HOP_IMPULSE
      state.cx += nextFrame.nx * 0.04
      state.cy += nextFrame.ny * 0.04
      eventsOut.push({
        type: 'jump',
        x: state.cx,
        y: state.cy,
        intensity: 0.7,
      })
    } else if (!isDashing) {
      const normalHoldG = input.pump ? C.DIVE_GRAVITY * 1.15 : C.GRAVITY
      const requiredNormalForce =
        normalHoldG * nextFrame.ny + state.speed * state.speed * nextFrame.curvature

      if (!input.pump && nextFrame.curvature < -0.012 && requiredNormalForce < 1.2 && state.speed > 11.0) {
        state.grounded = false
        state.airTime = 0
        state.peakAirHeight = 0
        const crestPop = Math.min(C.CREST_LAUNCH_BONUS, (state.speed - 10.5) * 0.16)
        state.vy += crestPop
        state.cx += nextFrame.nx * 0.03
        state.cy += nextFrame.ny * 0.03
        eventsOut.push({
          type: 'crest-launch',
          x: state.cx,
          y: state.cy,
          intensity: Math.min(1, state.speed / 22),
        })
      }
    }
  } else {
    // Mid-air ballistic physics
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt)
    state.airTime += dt

    if (input.hopPressed && state.hopCooldown <= 0) {
      if (state.coyoteTimer > 0) {
        // Coyote-time normal hop right after leaving a crest
        state.coyoteTimer = 0
        state.hopCooldown = C.HOP_COOLDOWN
        state.hopGraceTimer = C.HOP_DIVE_GRACE
        state.vy = Math.max(state.vy, 1.5) + C.HOP_IMPULSE * 0.85
        eventsOut.push({
          type: 'jump',
          x: state.cx,
          y: state.cy,
          intensity: 0.7,
        })
      } else if (state.airJumpCharges > 0) {
        // DOUBLE / AIR JUMP THRUSTER!
        state.airJumpCharges -= 1
        state.airJumpUsedChain += 1
        state.hopCooldown = C.HOP_COOLDOWN
        state.hopGraceTimer = C.HOP_DIVE_GRACE
        const thrustMult = 1 + upg.airThrusters * 0.08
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
      // Zero-gravity blazing horizontal rocket glide during Hyper Dash
      state.vx = Math.max(state.vx, effectiveMaxSpeed + 5.0)
      state.vy *= Math.max(0, 1 - 6.0 * dt)
    } else {
      const canDive = input.pump && state.hopGraceTimer <= 0
      const baseAirG = state.freezeTimer > 0 ? C.GRAVITY * C.FREEZE_GRAVITY_MULT : C.GRAVITY
      const gravity = canDive ? C.DIVE_GRAVITY : baseAirG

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

    // Exact curve distance check for zero-clipping contact
    const closest = findClosestTerrainFrame(state.cx, state.cy)
    const normalDist = (state.cx - closest.x) * closest.nx + (state.cy - closest.y) * closest.ny
    const clearance = normalDist - SPHERE_CONTACT_OFFSET
    if (clearance > state.peakAirHeight) {
      state.peakAirHeight = clearance
    }

    const normalVel = state.vx * closest.nx + state.vy * closest.ny
    if (clearance <= 0 && normalVel <= 0.5) {
      // Snap cleanly onto offset surface (zero rail clipping!)
      state.contactX = closest.x
      state.cx = closest.x + closest.nx * SPHERE_CONTACT_OFFSET
      state.cy = closest.y + closest.ny * SPHERE_CONTACT_OFFSET
      state.pitchAngle = Math.atan2(closest.ty, closest.tx)

      const tangentSpeed = state.vx * closest.tx + state.vy * closest.ty
      const incomingSpeed = Math.hypot(state.vx, state.vy)
      const alignment = incomingSpeed > 0.1 ? Math.max(0, tangentSpeed / incomingSpeed) : 1
      const significantAir = state.airTime > 0.2 && state.peakAirHeight > 0.4

      // DOUBLE BOUNCE POWERUP CHECK!
      if (significantAir && state.bounceCharges > 0 && state.bounceChain < 2 && !isDashing) {
        state.bounceCharges -= 1
        state.bounceChain += 1
        state.grounded = false
        state.airTime = 0
        state.peakAirHeight = 0
        state.hopGraceTimer = 0.18
        state.bounceSquash = 1.0

        // Refresh passive air jumps on elastic bounce too!
        if (state.airJumpCharges < upg.airThrusters) {
          state.airJumpCharges = upg.airThrusters
        }

        const elasticMult = 1 + upg.elasticCore * 0.1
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

        const timeBonus = isSecond ? 2 : 1
        state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeBonus)
        const pts = Math.round((isSecond ? 300 : 160) * state.combo * getScoreMultiplier(state))
        state.score += pts

        eventsOut.push({
          type: 'double-bounce',
          x: closest.x,
          y: closest.y,
          text: isSecond
            ? `DOUBLE BOUNCE! 🔮 ×${state.combo} +${pts} (+${timeBonus}s)`
            : `SUPER BOUNCE! 🔮 +${pts} (+${timeBonus}s)`,
          color: '#f472b6',
          intensity: isSecond ? 1.0 : 0.8,
          chain: state.bounceChain,
        })
      } else {
        // Normal grounded landing
        state.grounded = true
        state.bounceChain = 0

        if (significantAir) {
          const isDownhill = closest.slope < -0.06
          const isSmooth = alignment > 0.72

          if (isDownhill && (input.pump || isSmooth)) {
            const energyTransfer = Math.min(incomingSpeed * 1.12, tangentSpeed + Math.abs(normalVel) * 0.55)
            const boostMult = input.pump ? 1.14 : 1.06
            state.speed = Math.min(effectiveMaxSpeed, Math.max(energyTransfer * boostMult, state.speed * 1.05))
            state.combo = Math.min(10, state.combo + 1)

            const timeBonus = input.pump ? 3 : 2
            state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + timeBonus)
            const pts = Math.round(
              (input.pump ? 140 : 95) * state.combo * (state.speed / 12) * getScoreMultiplier(state)
            )
            state.score += pts

            eventsOut.push({
              type: 'perfect-landing',
              x: closest.x,
              y: closest.y,
              text: input.pump
                ? `PERFECT PUMP! ×${state.combo} +${pts} (+${timeBonus}s)`
                : `SMOOTH FLOW! ×${state.combo} +${pts} (+${timeBonus}s)`,
              color: '#34d399',
              intensity: Math.min(1.0, 0.55 + state.combo * 0.06),
            })
          } else if (closest.slope <= 0.12 || alignment > 0.8) {
            state.speed = Math.min(effectiveMaxSpeed, Math.max(C.CRUISE_MIN_SPEED, tangentSpeed * 1.02))
            state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + 1)
            const pts = Math.round(45 * (state.speed / 10) * getScoreMultiplier(state))
            state.score += pts

            eventsOut.push({
              type: 'clean-landing',
              x: closest.x,
              y: closest.y,
              text: `CLEAN LANDING +${pts} (+1s)`,
              color: '#38bdf8',
              intensity: 0.35,
            })
          } else {
            state.speed = Math.max(C.CRUISE_MIN_SPEED, tangentSpeed * 0.84)
            // Overdrive protects combo on uphill thuds!
            if (state.overdriveTimer <= 0) {
              state.combo = 1
            }
            eventsOut.push({
              type: 'rough-landing',
              x: closest.x,
              y: closest.y,
              text: state.overdriveTimer > 0 ? 'OVERDRIVE SHIELD!' : 'UPHILL THUD',
              color: state.overdriveTimer > 0 ? '#34d399' : '#f59e0b',
              intensity: 0.45,
            })
          }
        } else {
          state.speed = Math.min(effectiveMaxSpeed + (isDashing ? 5.0 : 0), Math.max(C.CRUISE_MIN_SPEED, tangentSpeed))
        }

        state.vx = state.speed * closest.tx
        state.vy = state.speed * closest.ty
        state.angularVelocity = -state.speed / SPHERE_RADIUS
        state.airTime = 0
        state.peakAirHeight = 0
      }
    }
  }

  state.wasPumping = input.pump
  const currentSpeed = Math.hypot(state.vx, state.vy)
  if (currentSpeed > state.maxSpeedReached) {
    state.maxSpeedReached = currentSpeed
  }

  // Distance & passive flow points
  const dx = Math.max(0, state.cx - prevX)
  state.distance = Math.max(state.distance, state.cx)
  state.score += dx * (0.6 + state.combo * 0.15) * getScoreMultiplier(state)

  // Effective Magnet pull radius
  const magnetRadius =
    state.magnetTimer > 0
      ? 10.5
      : upg.fluxMagnet > 0
        ? 2.8 + upg.fluxMagnet * 1.35
        : 0

  // Check Boost Pads, Portal Hoops, Powerup Pods, and Energy Orbs in neighboring chunks
  const currentChunk = Math.max(0, Math.floor(state.cx / CHUNK_SIZE))
  for (let c = Math.max(0, currentChunk - 1); c <= currentChunk + 1; c++) {
    const features = getChunkFeatures(c, powerupSurge)

    // Boost Pads
    if (features.boostPad && !state.hitBoostIds.has(features.boostPad.id)) {
      const pad = features.boostPad
      if (Math.abs(state.cx - pad.x) <= pad.halfLength) {
        const groundY = getTerrainHeight(state.cx)
        if (state.grounded || state.cy - groundY <= SPHERE_CONTACT_OFFSET + 0.75) {
          state.hitBoostIds.add(pad.id)
          const boosted = Math.min(
            effectiveMaxSpeed + 2.0,
            Math.max(state.speed + C.BOOST_PAD_ADD_SPEED, C.BOOST_PAD_MIN_SPEED)
          )
          state.speed = boosted
          if (state.grounded) {
            const f = getTerrainFrame(state.contactX)
            state.vx = boosted * f.tx
            state.vy = boosted * f.ty
          } else {
            state.vx = Math.max(state.vx + C.BOOST_PAD_ADD_SPEED * 0.8, C.BOOST_PAD_MIN_SPEED * 0.9)
          }
          state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + 2)
          const pts = Math.round(180 * state.combo * getScoreMultiplier(state))
          state.score += pts
          eventsOut.push({
            type: 'boost-pad',
            x: pad.x,
            y: getTerrainHeight(pad.x),
            text: `BOOST PAD! ⚡ +${pts} (+2s)`,
            color: '#10b981',
            intensity: 0.85,
          })
        }
      }
    }

    // Gravity Portal Hoops (widened capture when Magnet is active!)
    if (features.hoop && !state.hitHoopIds.has(features.hoop.id)) {
      const hoop = features.hoop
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
        const pts = Math.round(450 * state.combo * getScoreMultiplier(state))
        state.score += pts
        state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + 4)
        state.vx = Math.min(effectiveMaxSpeed + 2.0, Math.max(state.vx + 4.5, 19.0))
        state.vy = Math.max(state.vy, 2.2)
        state.speed = Math.hypot(state.vx, state.vy)
        eventsOut.push({
          type: 'portal-hoop',
          x: hoop.x,
          y: hoop.y,
          text: `PORTAL SURGE! 🌀 +${pts} (+4s)`,
          color: '#c084fc',
          intensity: 1.0,
        })
      }
    }

    // Powerup Pods (with optional Magnet pull!)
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

    // Energy Orbs (with Magnet attraction!)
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

      if (Math.hypot(state.cx - ox, state.cy - oy) <= SPHERE_RADIUS + 0.72) {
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
          intensity: 0.25,
          chain: state.orbStreak,
        })
      }
    }
  }

  // 200m Checkpoint Milestones (also recharge Dash if Dash Capacitor upgraded!)
  const nextCheckpoint = state.lastCheckpoint + C.CHECKPOINT_INTERVAL
  if (state.cx >= nextCheckpoint) {
    state.lastCheckpoint = nextCheckpoint
    const pts = Math.round(250 * state.combo * getScoreMultiplier(state))
    state.score += pts
    state.timeLeft = Math.min(C.MAX_TIME, state.timeLeft + 3)
    let cpText = `CHECKPOINT ${nextCheckpoint}m! +${pts} (+3s)`
    if (upg.dashCapacitor > 0 && state.dashCharges < 5) {
      state.dashCharges = Math.min(5, state.dashCharges + 1)
      cpText = `CHECKPOINT ${nextCheckpoint}m! +3s · +1 DASH`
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
