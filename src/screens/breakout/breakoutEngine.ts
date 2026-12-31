import {
  BREAKOUT_POWERUPS,
  type BreakoutPowerupKind,
  type BreakoutRunLoadout,
} from './breakoutStore'

export const ARENA_CONSTANTS = {
  HALF_W: 6.2,
  TOP_Z: -8.4,
  PADDLE_Z: 6.65,
  SHIELD_Z: 7.55,
  MISS_Z: 8.65,
  BALL_RADIUS: 0.34,
  PADDLE_HALF_D: 0.32,
  BRICK_W: 1.18,
  BRICK_D: 0.56,
  BRICK_GAP_X: 0.14,
  BRICK_GAP_Z: 0.16,
  FIXED_DT: 1 / 120,
  MAX_FRAME_DT: 0.05,
} as const

export type BrickKind = 'standard' | 'armor' | 'gold' | 'explosive' | 'bumper'

export interface BreakoutBrick {
  id: number
  col: number
  row: number
  x: number
  z: number
  halfW: number
  halfD: number
  kind: BrickKind
  hp: number
  maxHp: number
  colorIdx: number
  alive: boolean
  hitFlash: number // 0..1 visual flash when struck
}

export interface MovingBumper {
  id: number
  x: number
  z: number
  halfW: number
  halfD: number
  minX: number
  maxX: number
  vx: number
  hitFlash: number
}

export interface BreakoutBall {
  id: number
  x: number
  z: number
  vx: number
  vz: number
  spin: number // lateral Magnus curl
  stuckToPaddle: boolean
  stuckOffsetX: number
  powerShotTimer: number // blazing power smash state
  trail: Array<{ x: number; z: number }>
}

export interface FallingPowerup {
  id: number
  kind: BreakoutPowerupKind
  x: number
  z: number
  vz: number
  rot: number
  active: boolean
}

export interface LaserBolt {
  id: number
  x: number
  z: number
  vz: number
  active: boolean
}

export interface BonusRing {
  active: boolean
  x: number
  z: number
  vx: number
  radius: number
  ttl: number
  cooldown: number
}

export type BreakoutEventType =
  | 'paddle-hit'
  | 'power-smash'
  | 'wall-bounce'
  | 'brick-hit'
  | 'brick-break'
  | 'explosion'
  | 'bumper-clang'
  | 'powerup-catch'
  | 'laser-fire'
  | 'shield-save'
  | 'bullseye'
  | 'fever-ignite'
  | 'dash-slide'
  | 'life-lost'
  | 'stage-clear'
  | 'game-over'

export interface BreakoutEvent {
  type: BreakoutEventType
  x: number
  z: number
  color?: string
  text?: string
  combo?: number
  isGold?: boolean
}

export interface BreakoutInput {
  targetPaddleX: number | null // normalized/world X from pointer or slider
  moveDir: number // -1, 0, +1 keyboard
  smashQueued: boolean
  feverQueued: boolean
  dashQueued: boolean
}

export interface BreakoutState {
  loadout: BreakoutRunLoadout
  stage: number
  stageName: string
  score: number
  combo: number
  maxCombo: number
  lives: number
  maxLives: number
  bricksBroken: number
  bricksRemaining: number
  powerupsCaught: number
  powerSmashes: number
  bullseyesHit: number
  elapsedTime: number
  stageBannerTimer: number
  slowMoTimer: number
  pendingStageAdvance: boolean
  gameOver: boolean

  paddleX: number
  paddleVelX: number
  paddleHalfW: number
  paddleLungeZ: number // negative when lunging forward
  smashActiveTimer: number
  smashCooldown: number
  dashCooldown: number
  dashFlashTimer: number
  paddleHitFlash: number

  // Stadium Fever Overdrive + Active timed powerups
  feverCharge: number // 0..100
  feverTimer: number
  fireballTimer: number
  wideTimer: number
  catchTimer: number
  laserTimer: number
  laserFireCooldown: number
  shieldActive: boolean
  damageFlashTimer: number
  crowdFlashTimer: number

  bonusRing: BonusRing
  bricks: BreakoutBrick[]
  bumpers: MovingBumper[]
  balls: BreakoutBall[]
  powerups: FallingPowerup[]
  lasers: LaserBolt[]
  nextEntityId: number
}

interface StageTemplate {
  name: string
  rows: string[]
  movingBumpers?: Array<{ z: number; speed: number; halfW: number }>
}

// Legend: '.' empty, '1'-'4' jersey colors, 'A' armored steel (2HP), 'G' 24K Gold Trophy (3HP), 'E' Explosive Pyro, 'B' Indestructible Bumper
const STAGE_TEMPLATES: StageTemplate[] = [
  {
    name: 'Kickoff Banner',
    rows: [
      '1111G1111',
      '222AE A222'.replace(' ', ''),
      '333333333',
      '4444E4444',
      '.1122211.',
    ],
  },
  {
    name: 'Diamond Pitch',
    rows: [
      '...AGA...',
      '..22E22..',
      '.11A3A11.',
      '44E3G3E44',
      '.11A3A11.',
      '..22222..',
    ],
  },
  {
    name: 'Championship Cup',
    rows: [
      'GGGGGGGGG',
      '.AA1E1AA.',
      '..22322..',
      '..B4G4B..',
      '...333...',
      '..11E11..',
    ],
  },
  {
    name: 'Full-Court Press',
    rows: [
      '1A22G22A1',
      '11A3E3A11',
      '222A4A222',
      '.3E3A3E3.',
      '..44G44..',
      '...111...',
    ],
  },
  {
    name: 'Grand Slam Fortress',
    rows: [
      '.GGGGGGG.',
      '.1E222E1.',
      '.333G333.',
      '.AAA.AAA.',
      '.224E422.',
      'B.11111.B',
    ],
  },
  {
    name: 'Overtime Finals',
    rows: [
      'G.AAGAG.G',
      '11E4G4E11',
      '2A23332A2',
      '33E2G2E33',
      'AA11111AA',
    ],
    movingBumpers: [
      { z: 0.9, speed: 3.4, halfW: 0.9 },
      { z: -0.35, speed: -2.9, halfW: 0.78 },
    ],
  },
  {
    name: 'Penalty Shootout',
    rows: [
      '.BBBBBBB.',
      '.BGGGGGB.',
      '.BG2E2GB.',
      '.B1AAA1B.',
      '33.4E4.33',
    ],
    movingBumpers: [{ z: 0.65, speed: 4.1, halfW: 1.05 }],
  },
  {
    name: 'Championship Ring',
    rows: [
      '..AGAGA..',
      '.E12G21E.',
      'A23...32A',
      'G3..E..3G',
      'A23...32A',
      '.E12221E.',
    ],
    movingBumpers: [
      { z: 1.15, speed: 3.6, halfW: 0.85 },
      { z: -0.25, speed: -3.2, halfW: 0.85 },
    ],
  },
]

export const STAGE_NAMES = STAGE_TEMPLATES.map((t) => t.name)

const POWERUP_POOL: BreakoutPowerupKind[] = [
  'multiball',
  'fireball',
  'wide',
  'catch',
  'laser',
  'shield',
]

function makeTrail(x: number, z: number): Array<{ x: number; z: number }> {
  return Array.from({ length: 16 }, () => ({ x, z }))
}

function buildStageBricks(stageNum: number, startId: number): {
  stageName: string
  bricks: BreakoutBrick[]
  bumpers: MovingBumper[]
  nextId: number
  breakableCount: number
} {
  const idx = (stageNum - 1) % STAGE_TEMPLATES.length
  const loopTier = Math.floor((stageNum - 1) / STAGE_TEMPLATES.length)
  const tpl = STAGE_TEMPLATES[idx]

  const bricks: BreakoutBrick[] = []
  let id = startId
  let breakableCount = 0

  const cols = 9
  const pitchX = ARENA_CONSTANTS.BRICK_W + ARENA_CONSTANTS.BRICK_GAP_X
  const pitchZ = ARENA_CONSTANTS.BRICK_D + ARENA_CONSTANTS.BRICK_GAP_Z
  const originX = -((cols - 1) * pitchX) * 0.5
  const originZ = -6.75

  for (let r = 0; r < tpl.rows.length; r++) {
    const rowStr = tpl.rows[r]
    for (let c = 0; c < Math.min(cols, rowStr.length); c++) {
      const ch = rowStr[c]
      if (ch === '.' || ch === ' ') continue
      const x = originX + c * pitchX
      const z = originZ + r * pitchZ

      let kind: BrickKind = 'standard'
      let hp = 1
      let colorIdx = r % 4

      if (ch === '1' || ch === '2' || ch === '3' || ch === '4') {
        kind = 'standard'
        hp = 1 + (loopTier >= 2 && r === 0 ? 1 : 0)
        colorIdx = Number(ch) - 1
      } else if (ch === 'A') {
        kind = 'armor'
        hp = 2 + Math.min(1, loopTier)
        colorIdx = 1
      } else if (ch === 'G') {
        kind = 'gold'
        hp = 3
        colorIdx = 2
      } else if (ch === 'E') {
        kind = 'explosive'
        hp = 1
        colorIdx = 0
      } else if (ch === 'B') {
        kind = 'bumper'
        hp = 999
        colorIdx = 3
      }

      if (kind !== 'bumper') breakableCount++

      bricks.push({
        id: id++,
        col: c,
        row: r,
        x,
        z,
        halfW: ARENA_CONSTANTS.BRICK_W * 0.5,
        halfD: ARENA_CONSTANTS.BRICK_D * 0.5,
        kind,
        hp,
        maxHp: hp,
        colorIdx,
        alive: true,
        hitFlash: 0,
      })
    }
  }

  const bumpers: MovingBumper[] = (tpl.movingBumpers ?? []).map((b) => ({
    id: id++,
    x: b.speed > 0 ? -2.2 : 2.2,
    z: b.z,
    halfW: b.halfW,
    halfD: 0.24,
    minX: -ARENA_CONSTANTS.HALF_W + b.halfW + 0.55,
    maxX: ARENA_CONSTANTS.HALF_W - b.halfW - 0.55,
    vx: b.speed * (1 + loopTier * 0.15),
    hitFlash: 0,
  }))

  const stageName = loopTier > 0 ? `${tpl.name} II` : tpl.name
  return { stageName, bricks, bumpers, nextId: id, breakableCount }
}

function getBasePaddleHalfWidth(loadout: BreakoutRunLoadout, wideActive: boolean): number {
  const base = loadout.difficulty.paddleHalfWidth * (1 + loadout.upgrades.paddleWidth * 0.09)
  return Math.min(2.65, base * (wideActive ? 1.42 : 1.0))
}

function createServeBall(id: number, paddleX: number): BreakoutBall {
  const z = ARENA_CONSTANTS.PADDLE_Z - ARENA_CONSTANTS.PADDLE_HALF_D - ARENA_CONSTANTS.BALL_RADIUS - 0.04
  return {
    id,
    x: paddleX,
    z,
    vx: 0,
    vz: 0,
    spin: 0,
    stuckToPaddle: true,
    stuckOffsetX: 0,
    powerShotTimer: 0,
    trail: makeTrail(paddleX, z),
  }
}

export function createInitialBreakoutState(loadout: BreakoutRunLoadout, stageNum = 1): BreakoutState {
  const built = buildStageBricks(stageNum, 10)
  const startLives = loadout.difficulty.startLives + loadout.upgrades.rosterLives
  const paddleHalfW = getBasePaddleHalfWidth(loadout, false)

  return {
    loadout,
    stage: stageNum,
    stageName: built.stageName,
    score: 0,
    combo: 0,
    maxCombo: 0,
    lives: startLives,
    maxLives: startLives,
    bricksBroken: 0,
    bricksRemaining: built.breakableCount,
    powerupsCaught: 0,
    powerSmashes: 0,
    bullseyesHit: 0,
    elapsedTime: 0,
    stageBannerTimer: 1.6,
    slowMoTimer: 0,
    pendingStageAdvance: false,
    gameOver: false,

    paddleX: 0,
    paddleVelX: 0,
    paddleHalfW,
    paddleLungeZ: 0,
    smashActiveTimer: 0,
    smashCooldown: 0,
    dashCooldown: 0,
    dashFlashTimer: 0,
    paddleHitFlash: 0,

    feverCharge: 0,
    feverTimer: 0,
    fireballTimer: 0,
    wideTimer: 0,
    catchTimer: 0,
    laserTimer: 0,
    laserFireCooldown: 0,
    shieldActive: false,
    damageFlashTimer: 0,
    crowdFlashTimer: 0,

    bonusRing: {
      active: false,
      x: -4.2,
      z: 1.7,
      vx: 2.6,
      radius: 0.78,
      ttl: 0,
      cooldown: 7.5,
    },
    bricks: built.bricks,
    bumpers: built.bumpers,
    balls: [createServeBall(1, 0)],
    powerups: [],
    lasers: [],
    nextEntityId: built.nextId + 10,
  }
}

function advanceToNextStage(state: BreakoutState, events: BreakoutEvent[]) {
  state.stage += 1
  const built = buildStageBricks(state.stage, state.nextEntityId)
  state.nextEntityId = built.nextId + 10
  state.stageName = built.stageName
  state.bricks = built.bricks
  state.bumpers = built.bumpers
  state.bricksRemaining = built.breakableCount
  state.powerups = []
  state.lasers = []
  state.combo = 0
  state.stageBannerTimer = 1.9
  state.balls = [createServeBall(state.nextEntityId++, state.paddleX)]
  const bonus = Math.round(500 * state.stage * state.loadout.difficulty.scoreMult)
  state.score += bonus
  events.push({
    type: 'stage-clear',
    x: 0,
    z: -2.0,
    color: '#fbbf24',
    text: `STAGE ${state.stage}: ${state.stageName.toUpperCase()}! +${bonus}`,
  })
}

function maybeSpawnPowerup(state: BreakoutState, brick: BreakoutBrick) {
  const chance =
    brick.kind === 'gold'
      ? 0.92
      : brick.kind === 'explosive'
        ? 0.55
        : state.loadout.difficulty.powerupDropChance
  if (Math.random() > chance) return
  if (state.powerups.filter((p) => p.active).length >= 5) return

  // Smart weighted selection so multiball / fireball / wide appear often and feel awesome
  const kind = POWERUP_POOL[Math.floor(Math.random() * POWERUP_POOL.length)]
  state.powerups.push({
    id: state.nextEntityId++,
    kind,
    x: brick.x,
    z: brick.z,
    vz: 4.35,
    rot: 0,
    active: true,
  })
}

function damageBrick(
  state: BreakoutState,
  brick: BreakoutBrick,
  dmg: number,
  events: BreakoutEvent[],
  allowExplosionChain = true
) {
  if (!brick.alive) return
  if (brick.kind === 'bumper') {
    brick.hitFlash = 1
    state.score += Math.round(25 * state.loadout.difficulty.scoreMult)
    events.push({ type: 'bumper-clang', x: brick.x, z: brick.z, color: '#e2e8f0' })
    return
  }

  brick.hp -= dmg
  brick.hitFlash = 1

  if (brick.hp > 0) {
    state.score += Math.round(35 * state.loadout.difficulty.scoreMult)
    events.push({ type: 'brick-hit', x: brick.x, z: brick.z, color: '#94a3b8' })
    return
  }

  brick.alive = false
  state.bricksBroken += 1
  state.bricksRemaining = Math.max(0, state.bricksRemaining - 1)
  state.combo += 1
  state.maxCombo = Math.max(state.maxCombo, state.combo)

  const basePts = brick.kind === 'gold' ? 220 : brick.kind === 'armor' ? 130 : brick.kind === 'explosive' ? 160 : 80
  const comboBoost = 1 + Math.min(2.5, (state.combo - 1) * 0.14)
  const feverMult = state.feverTimer > 0 ? 2.0 : 1.0
  state.score += Math.round(basePts * comboBoost * feverMult * state.loadout.difficulty.scoreMult)

  if (state.feverTimer <= 0) {
    const fGain = brick.kind === 'gold' ? 11 : brick.kind === 'explosive' ? 9 : 5.5
    state.feverCharge = Math.min(100, state.feverCharge + fGain)
  }
  if (brick.kind === 'gold' || brick.kind === 'explosive' || state.combo >= 6) {
    state.crowdFlashTimer = Math.max(state.crowdFlashTimer, 0.75)
  }

  const isGold = brick.kind === 'gold'
  const breakColor =
    brick.kind === 'gold'
      ? '#fbbf24'
      : brick.kind === 'explosive'
        ? '#f97316'
        : brick.kind === 'armor'
          ? '#cbd5e1'
          : state.loadout.sport.brickColors[brick.colorIdx % 4]

  events.push({
    type: 'brick-break',
    x: brick.x,
    z: brick.z,
    color: breakColor,
    combo: state.combo,
    isGold,
    text:
      state.combo > 0 && state.combo % 8 === 0
        ? `🔥 ${state.combo}× STADIUM STREAK!`
        : isGold
          ? '🏆 TROPHY VAULT +220!'
          : undefined,
  })

  maybeSpawnPowerup(state, brick)

  // Explosive stadium pyro core shatters all neighboring bricks in a 3×3 blast radius!
  if (brick.kind === 'explosive' && allowExplosionChain) {
    events.push({
      type: 'explosion',
      x: brick.x,
      z: brick.z,
      color: '#fb923c',
      text: '💥 PYRO BLAST!',
    })
    for (let i = 0; i < state.bricks.length; i++) {
      const other = state.bricks[i]
      if (!other.alive || other.id === brick.id || other.kind === 'bumper') continue
      const dx = Math.abs(other.x - brick.x)
      const dz = Math.abs(other.z - brick.z)
      if (dx <= 1.65 && dz <= 0.95) {
        damageBrick(state, other, 2, events, false)
      }
    }
  }
}

function applyPowerup(state: BreakoutState, kind: BreakoutPowerupKind, x: number, z: number, events: BreakoutEvent[]) {
  const meta = BREAKOUT_POWERUPS[kind]
  const durBonus = state.loadout.upgrades.magnetReach * 1.5
  state.powerupsCaught += 1
  state.score += Math.round(150 * state.loadout.difficulty.scoreMult)

  switch (kind) {
    case 'multiball': {
      const existing = state.balls.slice()
      const maxBalls = 6
      for (const b of existing) {
        if (state.balls.length >= maxBalls) break
        const speed = Math.max(state.loadout.difficulty.baseBallSpeed, Math.hypot(b.vx, b.vz))
        const baseAng = b.stuckToPaddle ? -Math.PI / 2 : Math.atan2(b.vz, b.vx)
        const offsets = [-0.34, 0.34]
        for (const off of offsets) {
          if (state.balls.length >= maxBalls) break
          const ang = baseAng + off
          let vz = Math.sin(ang) * speed
          let vx = Math.cos(ang) * speed
          if (Math.abs(vz) < speed * 0.3) {
            vz = (vz <= 0 ? -1 : 1) * speed * 0.45
            vx = Math.sign(vx || 1) * Math.sqrt(Math.max(1, speed * speed - vz * vz))
          }
          state.balls.push({
            id: state.nextEntityId++,
            x: b.x,
            z: b.z,
            vx,
            vz,
            spin: off * 1.5,
            stuckToPaddle: false,
            stuckOffsetX: 0,
            powerShotTimer: b.powerShotTimer,
            trail: makeTrail(b.x, b.z),
          })
        }
      }
      break
    }
    case 'fireball':
      state.fireballTimer = Math.max(state.fireballTimer, 8.0 + durBonus)
      break
    case 'wide':
      state.wideTimer = Math.max(state.wideTimer, 12.0 + durBonus)
      break
    case 'catch':
      state.catchTimer = Math.max(state.catchTimer, 12.0 + durBonus)
      break
    case 'laser':
      state.laserTimer = Math.max(state.laserTimer, 8.5 + durBonus)
      break
    case 'shield':
      state.shieldActive = true
      break
  }

  events.push({
    type: 'powerup-catch',
    x,
    z,
    color: meta.color,
    text: `${meta.icon} ${meta.label.toUpperCase()}!`,
  })
}

function getTargetBallSpeed(state: BreakoutState): number {
  const d = state.loadout.difficulty
  const stageRamp = (state.stage - 1) * 0.85
  const timeRamp = Math.min(2.6, state.elapsedTime * 0.025)
  return Math.min(d.maxBallSpeed, d.baseBallSpeed + stageRamp + timeRamp)
}

export function computeServeAimAngle(state: BreakoutState, ball: BreakoutBall): number {
  const normOff = Math.max(-0.85, Math.min(0.85, ball.stuckOffsetX / Math.max(0.6, state.paddleHalfW)))
  const baseTilt = state.paddleX * -0.055
  return -Math.PI / 2 + normOff * 0.66 + baseTilt
}

function launchStuckBalls(state: BreakoutState, powerSmash: boolean, events: BreakoutEvent[]) {
  const baseSpd = getTargetBallSpeed(state) * (powerSmash ? 1.18 : 1.0)
  let launchedAny = false
  for (const b of state.balls) {
    if (!b.stuckToPaddle) continue
    launchedAny = true
    b.stuckToPaddle = false
    const angle = computeServeAimAngle(state, b)
    b.vx = Math.cos(angle) * baseSpd + state.paddleVelX * 0.14
    b.vz = Math.sin(angle) * baseSpd
    // Normalize cleanly
    const cur = Math.hypot(b.vx, b.vz) || 1
    b.vx = (b.vx / cur) * baseSpd
    b.vz = Math.min(-baseSpd * 0.45, (b.vz / cur) * baseSpd)
    b.spin = state.paddleVelX * 0.12
    if (powerSmash) {
      b.powerShotTimer = 1.6 + state.loadout.upgrades.smashCore * 0.35
    }
    events.push({
      type: powerSmash ? 'power-smash' : 'paddle-hit',
      x: b.x,
      z: b.z,
      color: powerSmash ? '#fbbf24' : state.loadout.sport.accentColor,
      text: powerSmash ? '⚡ POWER SERVE!' : undefined,
    })
  }
  return launchedAny
}

export function stepBreakoutPhysics(
  state: BreakoutState,
  input: BreakoutInput,
  rawDt: number,
  events: BreakoutEvent[]
) {
  if (state.gameOver) return

  // Clutch Last-Brick Slow-Mo countdown before advancing stage!
  if (state.pendingStageAdvance) {
    state.slowMoTimer = Math.max(0, state.slowMoTimer - rawDt)
    if (state.slowMoTimer <= 0) {
      state.pendingStageAdvance = false
      advanceToNextStage(state, events)
      return
    }
  }
  const dt = state.slowMoTimer > 0 ? rawDt * 0.34 : rawDt

  state.elapsedTime += dt
  state.stageBannerTimer = Math.max(0, state.stageBannerTimer - rawDt)
  state.damageFlashTimer = Math.max(0, state.damageFlashTimer - rawDt)
  state.crowdFlashTimer = Math.max(0, state.crowdFlashTimer - rawDt)
  state.dashCooldown = Math.max(0, state.dashCooldown - rawDt)
  state.dashFlashTimer = Math.max(0, state.dashFlashTimer - rawDt)
  state.paddleHitFlash = Math.max(0, state.paddleHitFlash - rawDt * 4.5)

  // Decay brick & bumper hit flashes
  for (let i = 0; i < state.bricks.length; i++) {
    if (state.bricks[i].hitFlash > 0) {
      state.bricks[i].hitFlash = Math.max(0, state.bricks[i].hitFlash - dt * 5.0)
    }
  }
  for (let i = 0; i < state.bumpers.length; i++) {
    const bm = state.bumpers[i]
    if (bm.hitFlash > 0) bm.hitFlash = Math.max(0, bm.hitFlash - dt * 4.5)
    bm.x += bm.vx * dt
    if (bm.x <= bm.minX) {
      bm.x = bm.minX
      bm.vx = Math.abs(bm.vx)
    } else if (bm.x >= bm.maxX) {
      bm.x = bm.maxX
      bm.vx = -Math.abs(bm.vx)
    }
  }

  // Timed powerups & Stadium Fever countdown
  state.feverTimer = Math.max(0, state.feverTimer - dt)
  state.fireballTimer = Math.max(0, state.fireballTimer - dt)
  state.wideTimer = Math.max(0, state.wideTimer - dt)
  state.catchTimer = Math.max(0, state.catchTimer - dt)
  state.laserTimer = Math.max(0, state.laserTimer - dt)

  // Ignite STADIUM FEVER when full & triggered!
  if (input.feverQueued && state.feverCharge >= 100 && state.feverTimer <= 0) {
    state.feverCharge = 0
    state.feverTimer = 8.5
    state.fireballTimer = Math.max(state.fireballTimer, 5.5)
    state.wideTimer = Math.max(state.wideTimer, 8.5)
    state.shieldActive = true
    state.crowdFlashTimer = 2.4
    for (const b of state.balls) {
      b.powerShotTimer = Math.max(b.powerShotTimer, 6.0)
    }
    events.push({
      type: 'fever-ignite',
      x: state.paddleX,
      z: ARENA_CONSTANTS.PADDLE_Z,
      color: '#fbbf24',
      text: '🔥 STADIUM FEVER! 2× SCORE + BLAZE!',
    })
  }

  // Smooth paddle half-width transition when Wide Guard or Fever activates/expires
  const targetHalfW = getBasePaddleHalfWidth(state.loadout, state.wideTimer > 0 || state.feverTimer > 0)
  state.paddleHalfW += (targetHalfW - state.paddleHalfW) * Math.min(1, dt * 10)

  // Move striker paddle (instant crisp pointer tracking + smooth keyboard drive + Quick-Dash!)
  const prevPaddleX = state.paddleX
  const maxPaddleX = ARENA_CONSTANTS.HALF_W - state.paddleHalfW - 0.14
  if (input.dashQueued && state.dashCooldown <= 0) {
    // Dash in keyboard direction, or auto-dive toward lowest incoming ball!
    let dashDir = input.moveDir
    if (dashDir === 0) {
      let dangerBall: BreakoutBall | null = null
      for (const b of state.balls) {
        if (!b.stuckToPaddle && (!dangerBall || b.z > dangerBall.z)) dangerBall = b
      }
      if (dangerBall && Math.abs(dangerBall.x - state.paddleX) > 0.35) {
        dashDir = Math.sign(dangerBall.x - state.paddleX)
      }
    }
    if (dashDir !== 0) {
      state.paddleX = Math.max(-maxPaddleX, Math.min(maxPaddleX, state.paddleX + dashDir * 2.85))
      state.dashCooldown = 0.85
      state.dashFlashTimer = 0.25
      events.push({ type: 'dash-slide', x: state.paddleX, z: ARENA_CONSTANTS.PADDLE_Z, color: '#22d3ee' })
    }
  } else if (input.targetPaddleX !== null) {
    const clamped = Math.max(-maxPaddleX, Math.min(maxPaddleX, input.targetPaddleX))
    state.paddleX += (clamped - state.paddleX) * Math.min(1, dt * 32)
  } else if (input.moveDir !== 0) {
    const keySpeed = 14.8
    state.paddleX = Math.max(-maxPaddleX, Math.min(maxPaddleX, state.paddleX + input.moveDir * keySpeed * dt))
  } else {
    state.paddleX = Math.max(-maxPaddleX, Math.min(maxPaddleX, state.paddleX))
  }
  state.paddleVelX = (state.paddleX - prevPaddleX) / Math.max(0.001, dt)

  // Moving Golden Bonus Ring target lifecycle (periodic midfield skill shot!)
  const ring = state.bonusRing
  const anyBallMoving = state.balls.some((b) => !b.stuckToPaddle)
  if (ring.active) {
    ring.x += ring.vx * dt
    ring.ttl -= dt
    if (ring.x < -ARENA_CONSTANTS.HALF_W + 1.1) {
      ring.x = -ARENA_CONSTANTS.HALF_W + 1.1
      ring.vx = Math.abs(ring.vx)
    } else if (ring.x > ARENA_CONSTANTS.HALF_W - 1.1) {
      ring.x = ARENA_CONSTANTS.HALF_W - 1.1
      ring.vx = -Math.abs(ring.vx)
    }
    if (ring.ttl <= 0) {
      ring.active = false
      ring.cooldown = 11.5
    }
  } else if (anyBallMoving) {
    ring.cooldown -= dt
    if (ring.cooldown <= 0) {
      ring.active = true
      const fromLeft = Math.random() < 0.5
      ring.x = fromLeft ? -4.2 : 4.2
      ring.z = 1.45 + (Math.random() - 0.5) * 1.1
      ring.vx = (fromLeft ? 1 : -1) * (2.2 + Math.random() * 1.1)
      ring.ttl = 9.5
    }
  }

  // Power Smash lunge / Serve launch
  state.smashCooldown = Math.max(0, state.smashCooldown - dt)
  state.smashActiveTimer = Math.max(0, state.smashActiveTimer - dt)

  if (input.smashQueued) {
    const launched = launchStuckBalls(state, false, events)
    if (!launched && state.smashCooldown <= 0) {
      const smashCd = Math.max(0.32, 0.68 - state.loadout.upgrades.smashCore * 0.08)
      state.smashActiveTimer = 0.17 + state.loadout.upgrades.smashCore * 0.02
      state.smashCooldown = smashCd
      state.paddleHitFlash = 0.85
    }
  }
  const targetLunge = state.smashActiveTimer > 0 ? -0.44 : 0
  state.paddleLungeZ += (targetLunge - state.paddleLungeZ) * Math.min(1, dt * 26)
  const curPaddleZ = ARENA_CONSTANTS.PADDLE_Z + state.paddleLungeZ

  // Twin Stadium Lasers auto-fire when active
  if (state.laserTimer > 0) {
    state.laserFireCooldown -= dt
    if (state.laserFireCooldown <= 0) {
      state.laserFireCooldown = 0.34
      const off = state.paddleHalfW - 0.18
      state.lasers.push(
        { id: state.nextEntityId++, x: state.paddleX - off, z: curPaddleZ - 0.36, vz: -22, active: true },
        { id: state.nextEntityId++, x: state.paddleX + off, z: curPaddleZ - 0.36, vz: -22, active: true }
      )
      events.push({ type: 'laser-fire', x: state.paddleX, z: curPaddleZ - 0.35, color: '#fb7185' })
    }
  }

  // Update Lasers
  for (let i = state.lasers.length - 1; i >= 0; i--) {
    const bolt = state.lasers[i]
    if (!bolt.active) {
      state.lasers.splice(i, 1)
      continue
    }
    bolt.z += bolt.vz * dt
    if (bolt.z < ARENA_CONSTANTS.TOP_Z) {
      bolt.active = false
      continue
    }
    for (let j = 0; j < state.bricks.length; j++) {
      const br = state.bricks[j]
      if (!br.alive) continue
      if (Math.abs(bolt.x - br.x) <= br.halfW + 0.08 && Math.abs(bolt.z - br.z) <= br.halfD + 0.18) {
        bolt.active = false
        damageBrick(state, br, 1, events)
        break
      }
    }
  }

  // Update Falling Powerup Capsules
  const magnetPull = state.loadout.upgrades.magnetReach * 2.1
  for (let i = state.powerups.length - 1; i >= 0; i--) {
    const p = state.powerups[i]
    if (!p.active) {
      state.powerups.splice(i, 1)
      continue
    }
    p.z += p.vz * dt
    p.rot += dt * 3.4
    if (magnetPull > 0 && p.z > 1.2 && p.z < curPaddleZ + 0.4) {
      const dx = state.paddleX - p.x
      if (Math.abs(dx) < 3.6) {
        p.x += Math.sign(dx) * Math.min(Math.abs(dx), magnetPull * dt)
      }
    }

    // Paddle catch check
    if (
      Math.abs(p.x - state.paddleX) <= state.paddleHalfW + 0.42 &&
      Math.abs(p.z - curPaddleZ) <= ARENA_CONSTANTS.PADDLE_HALF_D + 0.42
    ) {
      p.active = false
      applyPowerup(state, p.kind, p.x, p.z, events)
      continue
    }
    if (p.z > ARENA_CONSTANTS.MISS_Z) {
      p.active = false
    }
  }

  // Update Balls
  const r = ARENA_CONSTANTS.BALL_RADIUS
  const targetSpd = getTargetBallSpeed(state)

  for (let bi = state.balls.length - 1; bi >= 0; bi--) {
    const b = state.balls[bi]
    b.powerShotTimer = Math.max(0, b.powerShotTimer - dt)

    if (b.stuckToPaddle) {
      b.x = Math.max(
        -ARENA_CONSTANTS.HALF_W + r + 0.1,
        Math.min(ARENA_CONSTANTS.HALF_W - r - 0.1, state.paddleX + b.stuckOffsetX)
      )
      b.z = curPaddleZ - ARENA_CONSTANTS.PADDLE_HALF_D - r - 0.04
      for (let ti = b.trail.length - 1; ti > 0; ti--) {
        b.trail[ti].x = b.trail[ti - 1].x
        b.trail[ti].z = b.trail[ti - 1].z
      }
      b.trail[0].x = b.x
      b.trail[0].z = b.z
      continue
    }

    // Subtle Magnus spin curve (authentic soccer/tennis/basketball curl!)
    if (Math.abs(b.spin) > 0.01) {
      b.vx += b.spin * 1.35 * dt
      b.spin *= Math.exp(-1.2 * dt)
    }

    // Gently regulate ball speed toward target (faster when Power Smash is active)
    const desiredSpd =
      targetSpd * (b.powerShotTimer > 0 ? 1.24 + state.loadout.upgrades.smashCore * 0.04 : 1.0)
    const curSpd = Math.hypot(b.vx, b.vz) || desiredSpd
    const blendedSpd = curSpd + (desiredSpd - curSpd) * Math.min(1, dt * 3.5)
    b.vx = (b.vx / curSpd) * blendedSpd
    b.vz = (b.vz / curSpd) * blendedSpd

    b.x += b.vx * dt
    b.z += b.vz * dt

    // Side & Top Arena Wall collisions
    const wallX = ARENA_CONSTANTS.HALF_W - r
    if (b.x < -wallX) {
      b.x = -wallX
      b.vx = Math.abs(b.vx)
      b.spin *= -0.5
      events.push({ type: 'wall-bounce', x: b.x, z: b.z })
    } else if (b.x > wallX) {
      b.x = wallX
      b.vx = -Math.abs(b.vx)
      b.spin *= -0.5
      events.push({ type: 'wall-bounce', x: b.x, z: b.z })
    }
    if (b.z < ARENA_CONSTANTS.TOP_Z + r) {
      b.z = ARENA_CONSTANTS.TOP_Z + r
      b.vz = Math.abs(b.vz)
      events.push({ type: 'wall-bounce', x: b.x, z: b.z })
    }

    // Goal-Line Shield save check
    if (state.shieldActive && b.vz > 0 && b.z + r >= ARENA_CONSTANTS.SHIELD_Z) {
      b.z = ARENA_CONSTANTS.SHIELD_Z - r
      b.vz = -Math.abs(b.vz)
      state.shieldActive = false
      events.push({
        type: 'shield-save',
        x: b.x,
        z: ARENA_CONSTANTS.SHIELD_Z,
        color: '#fbbf24',
        text: '🛡️ GOAL-LINE SAVE!',
      })
    }

    // Striker Paddle collision
    if (b.vz > 0) {
      const nearestX = Math.max(state.paddleX - state.paddleHalfW, Math.min(state.paddleX + state.paddleHalfW, b.x))
      const nearestZ = Math.max(
        curPaddleZ - ARENA_CONSTANTS.PADDLE_HALF_D,
        Math.min(curPaddleZ + ARENA_CONSTANTS.PADDLE_HALF_D, b.z)
      )
      const dx = b.x - nearestX
      const dz = b.z - nearestZ
      if (dx * dx + dz * dz <= r * r) {
        state.combo = 0
        state.paddleHitFlash = 1.0
        const rel = Math.max(-1, Math.min(1, (b.x - state.paddleX) / Math.max(0.4, state.paddleHalfW)))

        if (state.catchTimer > 0) {
          b.stuckToPaddle = true
          b.stuckOffsetX = rel * (state.paddleHalfW * 0.82)
          b.vx = 0
          b.vz = 0
          events.push({ type: 'paddle-hit', x: b.x, z: curPaddleZ, color: '#c084fc' })
        } else {
          const isSmash = state.smashActiveTimer > 0
          const maxBounceAngle = Math.PI * 0.37 // up to ~66 deg for sharp corner trick shots!
          const angle = -Math.PI / 2 + rel * maxBounceAngle
          const spd =
            targetSpd * (isSmash ? 1.28 + state.loadout.upgrades.smashCore * 0.05 : 1.02)
          b.vx = Math.cos(angle) * spd + state.paddleVelX * 0.14
          b.vz = Math.sin(angle) * spd
          // Clamp minimum vertical velocity so ball never stalls horizontally
          const mag = Math.hypot(b.vx, b.vz) || 1
          b.vx = (b.vx / mag) * spd
          b.vz = Math.min(-spd * 0.34, (b.vz / mag) * spd)
          b.z = curPaddleZ - ARENA_CONSTANTS.PADDLE_HALF_D - r - 0.02
          b.spin = Math.max(-3.5, Math.min(3.5, state.paddleVelX * 0.16 + rel * 0.6))

          if (isSmash) {
            b.powerShotTimer = 1.8 + state.loadout.upgrades.smashCore * 0.35
            state.powerSmashes += 1
            state.crowdFlashTimer = Math.max(state.crowdFlashTimer, 1.1)
            if (state.feverTimer <= 0) state.feverCharge = Math.min(100, state.feverCharge + 18)
            state.score += Math.round(120 * (state.feverTimer > 0 ? 2 : 1) * state.loadout.difficulty.scoreMult)
            events.push({
              type: 'power-smash',
              x: b.x,
              z: curPaddleZ,
              color: '#fbbf24',
              text: '⚡ POWER SMASH!',
            })
          } else {
            events.push({
              type: 'paddle-hit',
              x: b.x,
              z: curPaddleZ,
              color: state.loadout.sport.accentColor,
            })
          }
        }
      }
    }

    // Golden Bonus Ring Bullseye Skill Shot check!
    if (ring.active) {
      const distRing = Math.hypot(b.x - ring.x, b.z - ring.z)
      if (distRing <= ring.radius + r * 0.7) {
        ring.active = false
        ring.cooldown = 13.0
        state.bullseyesHit += 1
        state.crowdFlashTimer = Math.max(state.crowdFlashTimer, 1.6)
        if (state.feverTimer <= 0) state.feverCharge = Math.min(100, state.feverCharge + 35)
        const bonusPts = Math.round(400 * (state.feverTimer > 0 ? 2 : 1) * state.loadout.difficulty.scoreMult)
        state.score += bonusPts
        // Guaranteed powerup drop right out of the Bullseye Ring!
        const kind = POWERUP_POOL[Math.floor(Math.random() * POWERUP_POOL.length)]
        state.powerups.push({
          id: state.nextEntityId++,
          kind,
          x: ring.x,
          z: ring.z,
          vz: 4.1,
          rot: 0,
          active: true,
        })
        events.push({
          type: 'bullseye',
          x: ring.x,
          z: ring.z,
          color: '#fde047',
          text: `🎯 BULLSEYE! +${bonusPts}`,
        })
      }
    }

    // Moving Stadium Goalie Bumper collisions
    for (let mi = 0; mi < state.bumpers.length; mi++) {
      const bm = state.bumpers[mi]
      const nx = Math.max(bm.x - bm.halfW, Math.min(bm.x + bm.halfW, b.x))
      const nz = Math.max(bm.z - bm.halfD, Math.min(bm.z + bm.halfD, b.z))
      const dx = b.x - nx
      const dz = b.z - nz
      if (dx * dx + dz * dz <= r * r) {
        bm.hitFlash = 1
        const overlapX = bm.halfW + r - Math.abs(b.x - bm.x)
        const overlapZ = bm.halfD + r - Math.abs(b.z - bm.z)
        if (overlapX < overlapZ) {
          b.vx = (b.x < bm.x ? -1 : 1) * Math.abs(b.vx) + bm.vx * 0.25
          b.x += b.x < bm.x ? -overlapX : overlapX
        } else {
          b.vz = (b.z < bm.z ? -1 : 1) * Math.abs(b.vz)
          b.z += b.z < bm.z ? -overlapZ : overlapZ
        }
        events.push({ type: 'bumper-clang', x: b.x, z: b.z, color: '#e2e8f0' })
      }
    }

    // Brick collisions (Circle vs AABB)
    const isBlaze = state.fireballTimer > 0
    for (let j = 0; j < state.bricks.length; j++) {
      const br = state.bricks[j]
      if (!br.alive) continue
      const nx = Math.max(br.x - br.halfW, Math.min(br.x + br.halfW, b.x))
      const nz = Math.max(br.z - br.halfD, Math.min(br.z + br.halfD, b.z))
      const dx = b.x - nx
      const dz = b.z - nz
      if (dx * dx + dz * dz <= r * r) {
        const dmg = isBlaze ? 3 : b.powerShotTimer > 0 ? 2 : 1

        // Blaze meteor plows straight through non-bumper bricks without deflecting!
        if (!isBlaze || br.kind === 'bumper') {
          const overlapX = br.halfW + r - Math.abs(b.x - br.x)
          const overlapZ = br.halfD + r - Math.abs(b.z - br.z)
          if (overlapX < overlapZ) {
            b.vx = (b.x < br.x ? -1 : 1) * Math.abs(b.vx)
            b.x += b.x < br.x ? -overlapX - 0.005 : overlapX + 0.005
          } else {
            b.vz = (b.z < br.z ? -1 : 1) * Math.abs(b.vz)
            b.z += b.z < br.z ? -overlapZ - 0.005 : overlapZ + 0.005
          }
          // Prevent flat horizontal bounce trap
          const spdNow = Math.hypot(b.vx, b.vz) || targetSpd
          if (Math.abs(b.vz) < spdNow * 0.24) {
            b.vz = (b.vz >= 0 ? 1 : -1) * spdNow * 0.28
            b.vx = Math.sign(b.vx || 1) * Math.sqrt(Math.max(1, spdNow * spdNow - b.vz * b.vz))
          }
        }

        damageBrick(state, br, dmg, events)
        if (!isBlaze) break
      }
    }

    // Update ribbon trail history
    for (let ti = b.trail.length - 1; ti > 0; ti--) {
      b.trail[ti].x = b.trail[ti - 1].x
      b.trail[ti].z = b.trail[ti - 1].z
    }
    b.trail[0].x = b.x
    b.trail[0].z = b.z

    // Missed ball past goal line
    if (b.z > ARENA_CONSTANTS.MISS_Z) {
      state.balls.splice(bi, 1)
    }
  }

  // All balls dropped -> Lose a life or Game Over
  if (state.balls.length === 0) {
    state.lives -= 1
    state.combo = 0
    state.damageFlashTimer = 0.55
    state.fireballTimer = 0
    state.laserTimer = 0
    state.catchTimer = 0
    if (state.lives <= 0) {
      state.gameOver = true
      events.push({ type: 'game-over', x: state.paddleX, z: ARENA_CONSTANTS.PADDLE_Z })
      return
    }
    state.balls.push(createServeBall(state.nextEntityId++, state.paddleX))
    events.push({
      type: 'life-lost',
      x: state.paddleX,
      z: ARENA_CONSTANTS.PADDLE_Z,
      color: '#fb7185',
      text: `${state.lives} ${state.lives === 1 ? 'BALL' : 'BALLS'} LEFT!`,
    })
  }

  // Stage Clear check -> Clutch Slow-Mo finish before advancing!
  if (state.bricksRemaining <= 0 && !state.pendingStageAdvance) {
    state.pendingStageAdvance = true
    state.slowMoTimer = 0.42
    state.crowdFlashTimer = 2.0
  }
}
