import React, { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  PHYSICS_CONSTANTS,
  SPHERE_RADIUS,
  createInitialMomentumState,
  getHazardCurrentY,
  getLoopLeadZ,
  getSkyRailFrame,
  getTerrainFrame,
  getTerrainHeight,
  getVisibleFeatures,
  isInsideLoopSpan,
  quinticSmoothstep,
  setActiveTerrainDifficulty,
  stepMomentumPhysics,
  type GameEvent,
  type LoopFeature,
  type MomentumState,
  type SkyRailFeature,
} from './momentumEngine'
import { POWERUP_META, type RunLoadout } from './momentumStore'
import { gameAudio } from './gameAudio'

export interface HudSnapshot {
  score: number
  distance: number
  combo: number
  speed: number
  maxSpeedCap: number
  timeLeft: number
  grounded: boolean
  isPumping: boolean
  inLoop: boolean
  onSkyRail: boolean
  loopsCleared: number
  shields: number
  maxShields: number
  damageFlash: boolean
  orbsCollected: number
  powerupsCollected: number
  airJumpCharges: number
  dashCharges: number
  bounceCharges: number
  dashTimer: number
  freezeTimer: number
  freezeMax: number
  magnetTimer: number
  magnetMax: number
  overdriveTimer: number
  overdriveMax: number
}

export interface RunSummary {
  finalScore: number
  finalDistance: number
  maxSpeed: number
  orbsCollected: number
  powerupsCollected: number
  loopsCleared: number
  hazardsSmashed: number
  wrecked: boolean
}

export interface InputControlsRef {
  pump: boolean
  hopQueued: boolean
  dashQueued: boolean
}

export interface MomentumSceneProps {
  isPlaying: boolean
  isGameOver: boolean
  runId: number
  loadout: RunLoadout
  inputRef: React.MutableRefObject<InputControlsRef>
  onHudUpdate: (snapshot: HudSnapshot) => void
  onFeedback: (text: string, color: string) => void
  onGameOver: (summary: RunSummary) => void
}

const TRACK_SAMPLES = 260
const TRACK_STEP = 0.5
const RAIL_Z = 0.34
const RAIL_HALF_W = 0.044
const RAIL_H = 0.11

const LOOP_LEAD_SAMPLES = 24
const LOOP_CIRCLE_SAMPLES = 72
const LOOP_TOTAL_SAMPLES = LOOP_LEAD_SAMPLES + LOOP_CIRCLE_SAMPLES + LOOP_LEAD_SAMPLES
const MAX_LOOPS = 2

const SKY_SAMPLES = 64
const MAX_SKY_RAILS = 2

const TIE_STEP = 1.5
const MAX_TIES = 96
const PYLON_STEP = 14.0
const MAX_PYLONS = 14

const PAD_SEGMENTS = 18
const MAX_BOOST_PADS = 3
const MAX_HOOPS = 4
const MAX_CHECKPOINTS = 2
const MAX_POWERUP_PODS = 5
const MAX_ORBS = 48
const MAX_BARRIERS = 5
const MAX_MINES = 6

const TRAIL_POINTS = 40
const MAX_SPARKS = 72
const MAX_SHOCKWAVES = 4
const STAR_COUNT = 220

const damp = (current: number, target: number, lambda: number, dt: number): number =>
  THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt))

function useChromeEnvironment(): THREE.Texture | null {
  const gl = useThree((s) => s.gl)

  const envBundle = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    const bg = ctx.createLinearGradient(0, 0, 0, 128)
    bg.addColorStop(0.0, '#070b1e')
    bg.addColorStop(0.28, '#13244a')
    bg.addColorStop(0.46, '#22d3ee')
    bg.addColorStop(0.51, '#f8fafc')
    bg.addColorStop(0.56, '#38bdf8')
    bg.addColorStop(0.72, '#4c1d95')
    bg.addColorStop(0.88, '#0f293a')
    bg.addColorStop(1.0, '#04060f')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 256, 128)

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
    ctx.fillRect(28, 18, 84, 14)
    ctx.fillStyle = 'rgba(103, 232, 249, 0.85)'
    ctx.fillRect(148, 24, 72, 11)
    ctx.fillStyle = 'rgba(52, 211, 153, 0.72)'
    ctx.fillRect(42, 82, 92, 10)
    ctx.fillStyle = 'rgba(192, 132, 252, 0.78)'
    ctx.fillRect(160, 74, 70, 12)

    const texture = new THREE.CanvasTexture(canvas)
    texture.mapping = THREE.EquirectangularReflectionMapping
    texture.colorSpace = THREE.SRGBColorSpace
    texture.needsUpdate = true

    const pmrem = new THREE.PMREMGenerator(gl)
    pmrem.compileEquirectangularShader()
    const envTarget = pmrem.fromEquirectangular(texture)
    pmrem.dispose()
    texture.dispose()

    return envTarget
  }, [gl])

  useEffect(() => {
    return () => {
      envBundle?.dispose()
    }
  }, [envBundle])

  return envBundle?.texture ?? null
}

function createRailGeometry(numSamples: number): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry()
  const vertsPerSlice = 8
  const positions = new Float32Array(numSamples * vertsPerSlice * 3)
  const normals = new Float32Array(numSamples * vertsPerSlice * 3)
  const indices = new Uint32Array((numSamples - 1) * 4 * 6)

  let ptr = 0
  for (let i = 0; i < numSamples - 1; i++) {
    const a = i * vertsPerSlice
    const b = (i + 1) * vertsPerSlice
    for (let f = 0; f < 4; f++) {
      const i0 = a + f * 2
      const i1 = a + f * 2 + 1
      const j0 = b + f * 2
      const j1 = b + f * 2 + 1
      indices[ptr++] = i0
      indices[ptr++] = j0
      indices[ptr++] = i1
      indices[ptr++] = i1
      indices[ptr++] = j0
      indices[ptr++] = j1
    }
  }

  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
  return geom
}

function updateRailGeometry3D(
  geom: THREE.BufferGeometry,
  count: number,
  samplesX: Float32Array,
  samplesY: Float32Array,
  samplesZ: Float32Array | null,
  samplesNx: Float32Array,
  samplesNy: Float32Array,
  railOffsetZ: number,
  skipMask?: Uint8Array
) {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute
  const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute
  const pos = posAttr.array as Float32Array
  const norm = normAttr.array as Float32Array

  for (let i = 0; i < count; i++) {
    const x = samplesX[i]
    const y = samplesY[i]
    const cz = samplesZ ? samplesZ[i] : 0
    const nx = samplesNx[i]
    const ny = samplesNy[i]

    const zFront = cz + railOffsetZ + RAIL_HALF_W
    const zBack = cz + railOffsetZ - RAIL_HALF_W

    const bx = x - nx * RAIL_H
    const by = y - ny * RAIL_H
    const base = i * 24

    // Top (+N)
    pos[base + 0] = x
    pos[base + 1] = y
    pos[base + 2] = zFront
    norm[base + 0] = nx
    norm[base + 1] = ny
    norm[base + 2] = 0

    pos[base + 3] = x
    pos[base + 4] = y
    pos[base + 5] = zBack
    norm[base + 3] = nx
    norm[base + 4] = ny
    norm[base + 5] = 0

    // Front (+Z)
    pos[base + 6] = bx
    pos[base + 7] = by
    pos[base + 8] = zFront
    norm[base + 6] = 0
    norm[base + 7] = 0
    norm[base + 8] = 1

    pos[base + 9] = x
    pos[base + 10] = y
    pos[base + 11] = zFront
    norm[base + 9] = 0
    norm[base + 10] = 0
    norm[base + 11] = 1

    // Back (-Z)
    pos[base + 12] = x
    pos[base + 13] = y
    pos[base + 14] = zBack
    norm[base + 12] = 0
    norm[base + 13] = 0
    norm[base + 14] = -1

    pos[base + 15] = bx
    pos[base + 16] = by
    pos[base + 17] = zBack
    norm[base + 15] = 0
    norm[base + 16] = 0
    norm[base + 17] = -1

    // Bottom (-N)
    pos[base + 18] = bx
    pos[base + 19] = by
    pos[base + 20] = zBack
    norm[base + 18] = -nx
    norm[base + 19] = -ny
    norm[base + 20] = 0

    pos[base + 21] = bx
    pos[base + 22] = by
    pos[base + 23] = zFront
    norm[base + 21] = -nx
    norm[base + 22] = -ny
    norm[base + 23] = 0
  }

  if (skipMask && geom.index) {
    const idxArr = geom.index.array as Uint32Array
    const vertsPerSlice = 8
    let ptr = 0
    for (let i = 0; i < count - 1; i++) {
      if (skipMask[i]) {
        for (let k = 0; k < 24; k++) idxArr[ptr++] = 0
      } else {
        const a = i * vertsPerSlice
        const b = (i + 1) * vertsPerSlice
        for (let f = 0; f < 4; f++) {
          const i0 = a + f * 2
          const i1 = a + f * 2 + 1
          const j0 = b + f * 2
          const j1 = b + f * 2 + 1
          idxArr[ptr++] = i0
          idxArr[ptr++] = j0
          idxArr[ptr++] = i1
          idxArr[ptr++] = i1
          idxArr[ptr++] = j0
          idxArr[ptr++] = j1
        }
      }
    }
    geom.index.needsUpdate = true
  }

  posAttr.needsUpdate = true
  normAttr.needsUpdate = true
}

function createRibbonGeometry(numSamples: number, withColors = false): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry()
  const positions = new Float32Array(numSamples * 2 * 3)
  const normals = new Float32Array(numSamples * 2 * 3)
  const indices = new Uint32Array((numSamples - 1) * 6)

  let ptr = 0
  for (let i = 0; i < numSamples - 1; i++) {
    const a = i * 2
    const b = (i + 1) * 2
    indices[ptr++] = a
    indices[ptr++] = b
    indices[ptr++] = a + 1
    indices[ptr++] = a + 1
    indices[ptr++] = b
    indices[ptr++] = b + 1
  }

  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  if (withColors) {
    const colors = new Float32Array(numSamples * 2 * 3)
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
  return geom
}

function updateHorizontalRibbon3D(
  geom: THREE.BufferGeometry,
  count: number,
  samplesX: Float32Array,
  samplesY: Float32Array,
  samplesZ: Float32Array | null,
  samplesNx: Float32Array,
  samplesNy: Float32Array,
  normalOffset: number,
  halfWidthZ: number,
  skipMask?: Uint8Array
) {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute
  const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute
  const pos = posAttr.array as Float32Array
  const norm = normAttr.array as Float32Array

  for (let i = 0; i < count; i++) {
    const x = samplesX[i] + samplesNx[i] * normalOffset
    const y = samplesY[i] + samplesNy[i] * normalOffset
    const cz = samplesZ ? samplesZ[i] : 0
    const nx = samplesNx[i]
    const ny = samplesNy[i]
    const base = i * 6

    pos[base + 0] = x
    pos[base + 1] = y
    pos[base + 2] = cz + halfWidthZ
    norm[base + 0] = nx
    norm[base + 1] = ny
    norm[base + 2] = 0

    pos[base + 3] = x
    pos[base + 4] = y
    pos[base + 5] = cz - halfWidthZ
    norm[base + 3] = nx
    norm[base + 4] = ny
    norm[base + 5] = 0
  }

  if (skipMask && geom.index) {
    const idxArr = geom.index.array as Uint32Array
    let ptr = 0
    for (let i = 0; i < count - 1; i++) {
      if (skipMask[i]) {
        for (let k = 0; k < 6; k++) idxArr[ptr++] = 0
      } else {
        const a = i * 2
        const b = (i + 1) * 2
        idxArr[ptr++] = a
        idxArr[ptr++] = b
        idxArr[ptr++] = a + 1
        idxArr[ptr++] = a + 1
        idxArr[ptr++] = b
        idxArr[ptr++] = b + 1
      }
    }
    geom.index.needsUpdate = true
  }

  posAttr.needsUpdate = true
  normAttr.needsUpdate = true
}

function updateTerrainCurtain(
  geom: THREE.BufferGeometry,
  samplesX: Float32Array,
  samplesY: Float32Array,
  samplesNx: Float32Array,
  samplesNy: Float32Array
) {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute
  const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute
  const colAttr = geom.getAttribute('color') as THREE.BufferAttribute
  const pos = posAttr.array as Float32Array
  const norm = normAttr.array as Float32Array
  const col = colAttr.array as Float32Array

  for (let i = 0; i < TRACK_SAMPLES; i++) {
    const topX = samplesX[i] - samplesNx[i] * 0.14
    const topY = samplesY[i] - samplesNy[i] * 0.14
    const base = i * 6

    pos[base + 0] = topX
    pos[base + 1] = topY
    pos[base + 2] = 0
    norm[base + 0] = 0
    norm[base + 1] = 0
    norm[base + 2] = 1
    col[base + 0] = 0.007
    col[base + 1] = 0.042
    col[base + 2] = 0.082

    pos[base + 3] = topX
    pos[base + 4] = topY - 18.0
    pos[base + 5] = 0
    norm[base + 3] = 0
    norm[base + 4] = 0
    norm[base + 5] = 1
    col[base + 3] = 0.001
    col[base + 4] = 0.0025
    col[base + 5] = 0.009
  }

  posAttr.needsUpdate = true
  normAttr.needsUpdate = true
  colAttr.needsUpdate = true
}

function updateBoostPadRibbon(geom: THREE.BufferGeometry, padX: number, halfLength: number) {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute
  const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute
  const pos = posAttr.array as Float32Array
  const norm = normAttr.array as Float32Array
  const startX = padX - halfLength
  const step = (halfLength * 2) / (PAD_SEGMENTS - 1)

  for (let i = 0; i < PAD_SEGMENTS; i++) {
    const x = startX + i * step
    const f = getTerrainFrame(x)
    const px = f.x - f.nx * 0.025
    const py = f.y - f.ny * 0.025
    const base = i * 6

    pos[base + 0] = px
    pos[base + 1] = py
    pos[base + 2] = 0.25
    norm[base + 0] = f.nx
    norm[base + 1] = f.ny
    norm[base + 2] = 0

    pos[base + 3] = px
    pos[base + 4] = py
    pos[base + 5] = -0.25
    norm[base + 3] = f.nx
    norm[base + 4] = f.ny
    norm[base + 5] = 0
  }

  posAttr.needsUpdate = true
  normAttr.needsUpdate = true
}

interface LoopMeshBundle {
  leftRail: THREE.BufferGeometry
  rightRail: THREE.BufferGeometry
  deck: THREE.BufferGeometry
  strip: THREE.BufferGeometry
  builtLoopId: number
}

interface SkyRailMeshBundle {
  leftRail: THREE.BufferGeometry
  rightRail: THREE.BufferGeometry
  deck: THREE.BufferGeometry
  strip: THREE.BufferGeometry
  builtRailId: number
}

function buildLoopGeometries(
  bundle: LoopMeshBundle,
  loop: LoopFeature,
  sx: Float32Array,
  sy: Float32Array,
  sz: Float32Array,
  snx: Float32Array,
  sny: Float32Array
) {
  let idx = 0

  // 1. Entry Lead-in (centerX - leadHalf -> centerX)
  for (let i = 0; i < LOOP_LEAD_SAMPLES; i++) {
    const t = i / (LOOP_LEAD_SAMPLES - 1)
    const x = loop.centerX - loop.leadHalf + t * loop.leadHalf
    const f = getTerrainFrame(x)
    sx[idx] = f.x
    sy[idx] = f.y
    sz[idx] = getLoopLeadZ(x, loop, 'entry')
    snx[idx] = f.nx
    sny[idx] = f.ny
    idx++
  }

  // 2. Full 360° Helical Vertical Circle (-PI/2 -> +3PI/2)
  for (let i = 0; i < LOOP_CIRCLE_SAMPLES; i++) {
    const p = i / (LOOP_CIRCLE_SAMPLES - 1)
    const theta = -Math.PI / 2 + p * Math.PI * 2
    const cosT = Math.cos(theta)
    const sinT = Math.sin(theta)
    sx[idx] = loop.centerX + cosT * loop.radius
    sy[idx] = loop.baseY + loop.radius + sinT * loop.radius
    sz[idx] = loop.helixHalfZ * (1 - 2 * quinticSmoothstep(p))
    snx[idx] = -cosT
    sny[idx] = -sinT
    idx++
  }

  // 3. Exit Lead-out (centerX -> centerX + leadHalf)
  for (let i = 0; i < LOOP_LEAD_SAMPLES; i++) {
    const t = i / (LOOP_LEAD_SAMPLES - 1)
    const x = loop.centerX + t * loop.leadHalf
    const f = getTerrainFrame(x)
    sx[idx] = f.x
    sy[idx] = f.y
    sz[idx] = getLoopLeadZ(x, loop, 'exit')
    snx[idx] = f.nx
    sny[idx] = f.ny
    idx++
  }

  updateRailGeometry3D(bundle.leftRail, LOOP_TOTAL_SAMPLES, sx, sy, sz, snx, sny, RAIL_Z)
  updateRailGeometry3D(bundle.rightRail, LOOP_TOTAL_SAMPLES, sx, sy, sz, snx, sny, -RAIL_Z)
  updateHorizontalRibbon3D(bundle.deck, LOOP_TOTAL_SAMPLES, sx, sy, sz, snx, sny, -0.115, 0.32)
  updateHorizontalRibbon3D(bundle.strip, LOOP_TOTAL_SAMPLES, sx, sy, sz, snx, sny, -0.102, 0.058)
  bundle.builtLoopId = loop.id
}

function buildSkyRailGeometries(
  bundle: SkyRailMeshBundle,
  rail: SkyRailFeature,
  sx: Float32Array,
  sy: Float32Array,
  snx: Float32Array,
  sny: Float32Array
) {
  const span = rail.endX - rail.startX
  for (let i = 0; i < SKY_SAMPLES; i++) {
    const t = i / (SKY_SAMPLES - 1)
    const x = rail.startX + t * span
    const f = getSkyRailFrame(rail, x)
    sx[i] = f.x
    sy[i] = f.y
    snx[i] = f.nx
    sny[i] = f.ny
  }

  updateRailGeometry3D(bundle.leftRail, SKY_SAMPLES, sx, sy, null, snx, sny, RAIL_Z)
  updateRailGeometry3D(bundle.rightRail, SKY_SAMPLES, sx, sy, null, snx, sny, -RAIL_Z)
  updateHorizontalRibbon3D(bundle.deck, SKY_SAMPLES, sx, sy, null, snx, sny, -0.115, 0.32)
  updateHorizontalRibbon3D(bundle.strip, SKY_SAMPLES, sx, sy, null, snx, sny, -0.102, 0.075)
  bundle.builtRailId = rail.id
}

interface SparkParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  size: number
  color: THREE.Color
}

interface Shockwave {
  active: boolean
  x: number
  y: number
  z: number
  rotX: number
  rotY: number
  age: number
  duration: number
  maxScale: number
  color: THREE.Color
}

function buildHudSnapshot(state: MomentumState, isPumping: boolean): HudSnapshot {
  const upg = state.loadout.upgrades
  return {
    score: Math.floor(state.score),
    distance: Math.floor(state.distance),
    combo: state.combo,
    speed: state.speed,
    maxSpeedCap: PHYSICS_CONSTANTS.MAX_SPEED + upg.kineticReactor * 1.6 + (state.overdriveTimer > 0 ? 5.5 : 0),
    timeLeft: Math.ceil(state.timeLeft),
    grounded: state.grounded,
    isPumping,
    inLoop: state.activeLoop !== null,
    onSkyRail: state.activeSkyRail !== null,
    loopsCleared: state.loopsCleared,
    shields: state.shields,
    maxShields: state.maxShields,
    damageFlash: state.invulnTimer > 0.85,
    orbsCollected: state.orbsCollected,
    powerupsCollected: state.powerupsCollected,
    airJumpCharges: state.airJumpCharges,
    dashCharges: state.dashCharges,
    bounceCharges: state.bounceCharges,
    dashTimer: state.dashTimer,
    freezeTimer: state.freezeTimer,
    freezeMax: 6.0 + upg.chronoCore * 1.5,
    magnetTimer: state.magnetTimer,
    magnetMax: 10.0 + upg.fluxMagnet * 2.0,
    overdriveTimer: state.overdriveTimer,
    overdriveMax: 8.5 + upg.kineticReactor * 1.2,
  }
}

export const MomentumScene: React.FC<MomentumSceneProps> = ({
  isPlaying,
  isGameOver,
  runId,
  loadout,
  inputRef,
  onHudUpdate,
  onFeedback,
  onGameOver,
}) => {
  const envTexture = useChromeEnvironment()
  const { camera } = useThree()

  const loadoutRef = useRef(loadout)
  useEffect(() => {
    const prevDiffId = loadoutRef.current.difficulty.id
    loadoutRef.current = loadout
    physicsRef.current.loadout = loadout
    if (prevDiffId !== loadout.difficulty.id) {
      setActiveTerrainDifficulty(loadout.difficulty, loadout.activeBoosters.powerupSurge)
      lastWindowStartRef.current = Number.NaN
      geometries.loops.forEach((lp) => {
        lp.builtLoopId = -1
      })
      geometries.skyRails.forEach((sr) => {
        sr.builtRailId = -1
      })
      refreshTrackMeshes(camBaseRef.current.x)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadout])

  const physicsRef = useRef<MomentumState>(createInitialMomentumState(loadout))
  const accumulatorRef = useRef(0)
  const hudTimerRef = useRef(0)
  const elapsedRef = useRef(0)
  const lastWindowStartRef = useRef<number>(Number.NaN)
  const eventsScratchRef = useRef<GameEvent[]>([])

  const camBaseRef = useRef({ x: 4.5, y: 2.6, z: 16.5, lookX: 4.2, lookY: 0.5 })
  const shakeRef = useRef(0)
  const trailColorRef = useRef(new THREE.Color(loadout.skin.trailColor))
  const trailFlashTimerRef = useRef(0)
  const trailFlashColorRef = useRef(new THREE.Color('#c084fc'))

  // Scene refs
  const sphereGroupRef = useRef<THREE.Group>(null)
  const sphereRollRef = useRef<THREE.Group>(null)
  const sphereCoreMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const sphereHaloMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const sphereRing2MatRef = useRef<THREE.MeshBasicMaterial>(null)
  const auraRingRef = useRef<THREE.Mesh>(null)
  const auraRingMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const followLightRef = useRef<THREE.PointLight>(null)

  const tiesRef = useRef<THREE.InstancedMesh>(null)
  const pylonsRef = useRef<THREE.InstancedMesh>(null)
  const sparksRef = useRef<THREE.InstancedMesh>(null)
  const orbsRef = useRef<THREE.InstancedMesh>(null)
  const starsRef = useRef<THREE.Points>(null)
  const bgRidgeRef = useRef<THREE.Mesh>(null)

  const loopGroupRefs = useRef<(THREE.Group | null)[]>([])
  const loopGateRefs = useRef<(THREE.Mesh | null)[]>([])
  const skyGroupRefs = useRef<(THREE.Group | null)[]>([])
  const skyBeaconRefs = useRef<(THREE.Group | null)[]>([])

  const boostPadMeshRefs = useRef<(THREE.Mesh | null)[]>([])
  const boostPadMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const hoopGroupRefs = useRef<(THREE.Group | null)[]>([])
  const hoopRingRefs = useRef<(THREE.Mesh | null)[]>([])
  const hoopRingMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const hoopOuterRefs = useRef<(THREE.Mesh | null)[]>([])
  const hoopCoreMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])
  const checkpointGroupRefs = useRef<(THREE.Group | null)[]>([])

  const podGroupRefs = useRef<(THREE.Group | null)[]>([])
  const podCoreRefs = useRef<(THREE.Mesh | null)[]>([])
  const podCoreMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const podRingRefs = useRef<(THREE.Mesh | null)[]>([])
  const podRingMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])
  const podHaloMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])

  const shockwaveMeshRefs = useRef<(THREE.Mesh | null)[]>([])
  const shockwaveMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])
  const barrierGroupRefs = useRef<(THREE.Group | null)[]>([])
  const mineGroupRefs = useRef<(THREE.Group | null)[]>([])
  const mineCoreRefs = useRef<(THREE.Mesh | null)[]>([])
  const mineRingRefs = useRef<(THREE.Mesh | null)[]>([])

  const samplesRef = useRef({
    x: new Float32Array(TRACK_SAMPLES),
    y: new Float32Array(TRACK_SAMPLES),
    nx: new Float32Array(TRACK_SAMPLES),
    ny: new Float32Array(TRACK_SAMPLES),
    tx: new Float32Array(TRACK_SAMPLES),
    ty: new Float32Array(TRACK_SAMPLES),
    skipMask: new Uint8Array(TRACK_SAMPLES - 1),
    loopX: new Float32Array(LOOP_TOTAL_SAMPLES),
    loopY: new Float32Array(LOOP_TOTAL_SAMPLES),
    loopZ: new Float32Array(LOOP_TOTAL_SAMPLES),
    loopNx: new Float32Array(LOOP_TOTAL_SAMPLES),
    loopNy: new Float32Array(LOOP_TOTAL_SAMPLES),
    skyX: new Float32Array(SKY_SAMPLES),
    skyY: new Float32Array(SKY_SAMPLES),
    skyNx: new Float32Array(SKY_SAMPLES),
    skyNy: new Float32Array(SKY_SAMPLES),
  })

  const dummyObj = useMemo(() => new THREE.Object3D(), [])
  const zeroMatrix = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), [])
  const scratchColor = useMemo(() => new THREE.Color(), [])

  const geometries = useMemo(() => {
    const leftRail = createRailGeometry(TRACK_SAMPLES)
    const rightRail = createRailGeometry(TRACK_SAMPLES)
    const deck = createRibbonGeometry(TRACK_SAMPLES)
    const centerStrip = createRibbonGeometry(TRACK_SAMPLES)
    const curtain = createRibbonGeometry(TRACK_SAMPLES, true)
    const boostPads = Array.from({ length: MAX_BOOST_PADS }, () => createRibbonGeometry(PAD_SEGMENTS))
    const trail = createRibbonGeometry(TRAIL_POINTS, true)

    const loops: LoopMeshBundle[] = Array.from({ length: MAX_LOOPS }, () => ({
      leftRail: createRailGeometry(LOOP_TOTAL_SAMPLES),
      rightRail: createRailGeometry(LOOP_TOTAL_SAMPLES),
      deck: createRibbonGeometry(LOOP_TOTAL_SAMPLES),
      strip: createRibbonGeometry(LOOP_TOTAL_SAMPLES),
      builtLoopId: -1,
    }))

    const skyRails: SkyRailMeshBundle[] = Array.from({ length: MAX_SKY_RAILS }, () => ({
      leftRail: createRailGeometry(SKY_SAMPLES),
      rightRail: createRailGeometry(SKY_SAMPLES),
      deck: createRibbonGeometry(SKY_SAMPLES),
      strip: createRibbonGeometry(SKY_SAMPLES),
      builtRailId: -1,
    }))

    const ridgeSamples = 90
    const ridge = createRibbonGeometry(ridgeSamples, true)
    const rPos = (ridge.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
    const rCol = (ridge.getAttribute('color') as THREE.BufferAttribute).array as Float32Array
    const rNorm = (ridge.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array
    for (let i = 0; i < ridgeSamples; i++) {
      const t = i / (ridgeSamples - 1)
      const rx = (t - 0.5) * 260
      const peak =
        Math.abs(Math.sin(i * 0.42)) * 7.5 +
        Math.abs(Math.cos(i * 0.19)) * 5.2 +
        Math.sin(i * 0.85) * 1.4 -
        7.5
      const b = i * 6
      rPos[b + 0] = rx
      rPos[b + 1] = peak
      rPos[b + 2] = 0
      rNorm[b + 0] = 0
      rNorm[b + 1] = 0
      rNorm[b + 2] = 1
      rCol[b + 0] = 0.014
      rCol[b + 1] = 0.022
      rCol[b + 2] = 0.068

      rPos[b + 3] = rx
      rPos[b + 4] = -26
      rPos[b + 5] = 0
      rNorm[b + 3] = 0
      rNorm[b + 4] = 0
      rNorm[b + 5] = 1
      rCol[b + 3] = 0.0015
      rCol[b + 4] = 0.0025
      rCol[b + 5] = 0.012
    }
    ridge.getAttribute('position').needsUpdate = true
    ridge.getAttribute('normal').needsUpdate = true
    ridge.getAttribute('color').needsUpdate = true

    const starGeom = new THREE.BufferGeometry()
    const starPositions = new Float32Array(STAR_COUNT * 3)
    const starBase = new Float32Array(STAR_COUNT * 4)
    for (let i = 0; i < STAR_COUNT; i++) {
      const bx = (Math.random() - 0.5) * 180
      const by = (Math.random() - 0.15) * 38
      const bz = -14 - Math.random() * 28
      const parallax = 0.12 + ((-bz - 14) / 28) * 0.22
      starBase[i * 4 + 0] = bx
      starBase[i * 4 + 1] = by
      starBase[i * 4 + 2] = bz
      starBase[i * 4 + 3] = parallax

      starPositions[i * 3 + 0] = bx
      starPositions[i * 3 + 1] = by
      starPositions[i * 3 + 2] = bz
    }
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    starGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)

    return {
      leftRail,
      rightRail,
      deck,
      centerStrip,
      curtain,
      boostPads,
      loops,
      skyRails,
      trail,
      ridge,
      starGeom,
      starBase,
    }
  }, [])

  useEffect(() => {
    return () => {
      geometries.leftRail.dispose()
      geometries.rightRail.dispose()
      geometries.deck.dispose()
      geometries.centerStrip.dispose()
      geometries.curtain.dispose()
      geometries.boostPads.forEach((g) => g.dispose())
      geometries.loops.forEach((lp) => {
        lp.leftRail.dispose()
        lp.rightRail.dispose()
        lp.deck.dispose()
        lp.strip.dispose()
      })
      geometries.skyRails.forEach((sr) => {
        sr.leftRail.dispose()
        sr.rightRail.dispose()
        sr.deck.dispose()
        sr.strip.dispose()
      })
      geometries.trail.dispose()
      geometries.ridge.dispose()
      geometries.starGeom.dispose()
    }
  }, [geometries])

  const trailHistoryRef = useRef<{ x: number; y: number; z: number }[]>(
    Array.from({ length: TRAIL_POINTS }, () => ({ x: 0, y: SPHERE_RADIUS, z: 0 }))
  )

  const sparksPoolRef = useRef<SparkParticle[]>(
    Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      size: 0.1,
      color: new THREE.Color('#34d399'),
    }))
  )

  const shockwavesRef = useRef<Shockwave[]>(
    Array.from({ length: MAX_SHOCKWAVES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      rotX: 0,
      rotY: 0,
      age: 0,
      duration: 0.35,
      maxScale: 2.4,
      color: new THREE.Color('#22d3ee'),
    }))
  )

  const spawnBurst = (x: number, y: number, colorHex: string, count: number, speedScale: number, z = 0) => {
    const pool = sparksPoolRef.current
    let spawned = 0
    for (let i = 0; i < pool.length && spawned < count; i++) {
      const p = pool[i]
      if (!p.active) {
        p.active = true
        p.x = x + (Math.random() - 0.5) * 0.4
        p.y = y + (Math.random() - 0.5) * 0.4
        p.z = z + (Math.random() - 0.5) * 0.5
        const angle = Math.random() * Math.PI * 2
        const spd = (2.6 + Math.random() * 6.5) * speedScale
        p.vx = Math.cos(angle) * spd
        p.vy = Math.sin(angle) * spd + 1.4
        p.vz = (Math.random() - 0.5) * 4.0
        p.maxLife = 0.32 + Math.random() * 0.38
        p.life = p.maxLife
        p.size = 0.08 + Math.random() * 0.11
        p.color.set(colorHex)
        spawned++
      }
    }
  }

  const spawnShockwave = (
    x: number,
    y: number,
    colorHex: string,
    orientation: 'horizontal' | 'vertical',
    maxScale = 2.6,
    z = 0
  ) => {
    const pool = shockwavesRef.current
    let target = pool.find((s) => !s.active)
    if (!target) {
      target = pool.reduce((oldest, curr) => (curr.age > oldest.age ? curr : oldest), pool[0])
    }
    target.active = true
    target.x = x
    target.y = y
    target.z = z
    target.rotX = orientation === 'horizontal' ? Math.PI / 2 : 0
    target.rotY = orientation === 'vertical' ? Math.PI / 2 : 0
    target.age = 0
    target.duration = 0.36
    target.maxScale = maxScale
    target.color.set(colorHex)
  }

  const refreshTrackMeshes = (centerX: number) => {
    const windowStart = Math.floor((centerX - 36) / TRACK_STEP) * TRACK_STEP
    if (windowStart === lastWindowStartRef.current) return
    lastWindowStartRef.current = windowStart

    const s = samplesRef.current
    for (let i = 0; i < TRACK_SAMPLES; i++) {
      const x = windowStart + i * TRACK_STEP
      const f = getTerrainFrame(x)
      s.x[i] = f.x
      s.y[i] = f.y
      s.nx[i] = f.nx
      s.ny[i] = f.ny
      s.tx[i] = f.tx
      s.ty[i] = f.ty
    }

    // Mask out main z=0 rails strictly inside loop lead-in/lead-out spans so the helical loop mesh connects seamlessly
    for (let i = 0; i < TRACK_SAMPLES - 1; i++) {
      const midX = (s.x[i] + s.x[i + 1]) * 0.5
      s.skipMask[i] = isInsideLoopSpan(midX) ? 1 : 0
    }

    updateRailGeometry3D(geometries.leftRail, TRACK_SAMPLES, s.x, s.y, null, s.nx, s.ny, RAIL_Z, s.skipMask)
    updateRailGeometry3D(geometries.rightRail, TRACK_SAMPLES, s.x, s.y, null, s.nx, s.ny, -RAIL_Z, s.skipMask)
    updateHorizontalRibbon3D(geometries.deck, TRACK_SAMPLES, s.x, s.y, null, s.nx, s.ny, -0.115, 0.32, s.skipMask)
    updateHorizontalRibbon3D(geometries.centerStrip, TRACK_SAMPLES, s.x, s.y, null, s.nx, s.ny, -0.105, 0.042, s.skipMask)
    updateTerrainCurtain(geometries.curtain, s.x, s.y, s.nx, s.ny)

    if (tiesRef.current) {
      const firstTie = Math.floor(windowStart / TIE_STEP) * TIE_STEP
      const maxX = windowStart + (TRACK_SAMPLES - 1) * TRACK_STEP
      let idx = 0
      for (let tx = firstTie; tx <= maxX && idx < MAX_TIES; tx += TIE_STEP) {
        if (isInsideLoopSpan(tx)) continue
        const f = getTerrainFrame(tx)
        dummyObj.position.set(f.x - f.nx * 0.145, f.y - f.ny * 0.145, 0)
        dummyObj.rotation.set(0, 0, Math.atan2(f.ty, f.tx))
        dummyObj.scale.set(1, 1, 1)
        dummyObj.updateMatrix()
        tiesRef.current.setMatrixAt(idx, dummyObj.matrix)
        idx++
      }
      for (; idx < MAX_TIES; idx++) {
        tiesRef.current.setMatrixAt(idx, zeroMatrix)
      }
      tiesRef.current.instanceMatrix.needsUpdate = true
    }

    if (pylonsRef.current) {
      const firstPylon = Math.floor(windowStart / PYLON_STEP) * PYLON_STEP
      const maxX = windowStart + (TRACK_SAMPLES - 1) * TRACK_STEP
      let idx = 0
      for (let px = firstPylon; px <= maxX && idx < MAX_PYLONS; px += PYLON_STEP) {
        const y = getTerrainHeight(px)
        dummyObj.position.set(px, y - 12.18, 0)
        dummyObj.rotation.set(0, 0, 0)
        dummyObj.scale.set(1, 1, 1)
        dummyObj.updateMatrix()
        pylonsRef.current.setMatrixAt(idx, dummyObj.matrix)
        idx++
      }
      for (; idx < MAX_PYLONS; idx++) {
        pylonsRef.current.setMatrixAt(idx, zeroMatrix)
      }
      pylonsRef.current.instanceMatrix.needsUpdate = true
    }
  }

  // In-place reset on runId change
  useEffect(() => {
    const fresh = createInitialMomentumState(loadoutRef.current)
    physicsRef.current = fresh
    accumulatorRef.current = 0
    hudTimerRef.current = 0
    shakeRef.current = 0
    trailFlashTimerRef.current = 0
    trailColorRef.current.set(loadoutRef.current.skin.trailColor)
    lastWindowStartRef.current = Number.NaN

    for (let i = 0; i < TRAIL_POINTS; i++) {
      trailHistoryRef.current[i].x = fresh.cx - i * 0.08
      trailHistoryRef.current[i].y = fresh.cy
      trailHistoryRef.current[i].z = 0
    }

    for (let i = 0; i < sparksPoolRef.current.length; i++) {
      sparksPoolRef.current[i].active = false
    }
    if (sparksRef.current) {
      const initColor = new THREE.Color('#22d3ee')
      for (let i = 0; i < MAX_SPARKS; i++) {
        sparksRef.current.setMatrixAt(i, zeroMatrix)
        sparksRef.current.setColorAt(i, initColor)
      }
      sparksRef.current.instanceMatrix.needsUpdate = true
      if (sparksRef.current.instanceColor) sparksRef.current.instanceColor.needsUpdate = true
    }

    for (let i = 0; i < shockwavesRef.current.length; i++) {
      shockwavesRef.current[i].active = false
    }

    camBaseRef.current = {
      x: fresh.cx + 4.5,
      y: fresh.cy + 1.9,
      z: 16.5,
      lookX: fresh.cx + 4.0,
      lookY: fresh.cy + 0.2,
    }
    camera.position.set(camBaseRef.current.x, camBaseRef.current.y, camBaseRef.current.z)
    camera.lookAt(camBaseRef.current.lookX, camBaseRef.current.lookY, 0)

    if (sphereGroupRef.current) {
      sphereGroupRef.current.position.set(fresh.cx, fresh.cy, 0)
      sphereGroupRef.current.rotation.set(0, 0, fresh.pitchAngle)
      sphereGroupRef.current.scale.set(1, 1, 1)
    }

    refreshTrackMeshes(fresh.cx)
    onHudUpdate(buildHudSnapshot(fresh, false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, camera])

  useEffect(() => {
    if (!isPlaying || isGameOver) {
      gameAudio.stopPump()
    }
  }, [isPlaying, isGameOver])

  useFrame((_rootState, rawDelta) => {
    const dt = Math.min(rawDelta, PHYSICS_CONSTANTS.MAX_FRAME_DT)
    elapsedRef.current += dt
    const pState = physicsRef.current
    const activeSkin = pState.loadout.skin

    if (isPlaying && !isGameOver) {
      if (pState.freezeTimer <= 0) {
        pState.timeLeft = Math.max(0, pState.timeLeft - dt * pState.loadout.difficulty.timeDrainRate)
      }
      if (pState.timeLeft <= 0 || pState.wrecked) {
        gameAudio.stopPump()
        onHudUpdate(buildHudSnapshot(pState, false))
        onGameOver({
          finalScore: Math.floor(pState.score),
          finalDistance: Math.floor(pState.distance),
          maxSpeed: pState.maxSpeedReached,
          orbsCollected: pState.orbsCollected,
          powerupsCollected: pState.powerupsCollected,
          loopsCleared: pState.loopsCleared,
          hazardsSmashed: pState.hazardsSmashed,
          wrecked: pState.wrecked,
        })
        return
      }

      accumulatorRef.current += dt
      const events = eventsScratchRef.current
      events.length = 0

      let substeps = 0
      const maxSubsteps = 6
      while (accumulatorRef.current >= PHYSICS_CONSTANTS.FIXED_DT && substeps < maxSubsteps) {
        const hopPressed = inputRef.current.hopQueued
        const dashPressed = inputRef.current.dashQueued
        inputRef.current.hopQueued = false
        inputRef.current.dashQueued = false

        stepMomentumPhysics(
          pState,
          { pump: inputRef.current.pump, hopPressed, dashPressed },
          PHYSICS_CONSTANTS.FIXED_DT,
          events
        )
        accumulatorRef.current -= PHYSICS_CONSTANTS.FIXED_DT
        substeps++
      }

      // Event FX & Audio
      for (let i = 0; i < events.length; i++) {
        const ev = events[i]
        const ez = ev.z ?? 0
        switch (ev.type) {
          case 'loop-enter':
            gameAudio.playDash()
            spawnBurst(ev.x, ev.y, '#22d3ee', 16, 1.15, ez)
            spawnShockwave(ev.x, ev.y, '#22d3ee', 'vertical', 2.6, ez)
            trailFlashTimerRef.current = 0.7
            trailFlashColorRef.current.set('#22d3ee')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'loop-clear':
            gameAudio.playLoopClear()
            spawnBurst(ev.x, ev.y + 0.3, '#22d3ee', 26, 1.5, ez)
            spawnBurst(ev.x, ev.y + 0.3, '#f472b6', 14, 1.3, ez)
            spawnShockwave(ev.x, ev.y, '#22d3ee', 'vertical', 3.4, ez)
            shakeRef.current = Math.max(shakeRef.current, 0.3)
            trailFlashTimerRef.current = 1.2
            trailFlashColorRef.current.set('#22d3ee')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'loop-fail':
            gameAudio.playLanded(true)
            spawnBurst(ev.x, ev.y, '#f59e0b', 14, 0.9, ez)
            shakeRef.current = Math.max(shakeRef.current, 0.2)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'hazard-hit':
            gameAudio.playHazardHit()
            spawnBurst(ev.x, ev.y, '#fb7185', 26, 1.45, ez)
            spawnShockwave(ev.x, ev.y, '#fb7185', 'vertical', 3.1, ez)
            shakeRef.current = Math.max(shakeRef.current, 0.44)
            trailFlashTimerRef.current = 0.75
            trailFlashColorRef.current.set('#fb7185')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'hazard-smash':
            gameAudio.playHazardSmash()
            spawnBurst(ev.x, ev.y, '#fb923c', 26, 1.6, ez)
            spawnBurst(ev.x, ev.y, '#fde047', 12, 1.3, ez)
            spawnShockwave(ev.x, ev.y, '#fb923c', 'vertical', 3.2, ez)
            shakeRef.current = Math.max(shakeRef.current, 0.26)
            trailFlashTimerRef.current = 0.85
            trailFlashColorRef.current.set('#fb923c')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'sky-rail-land':
            gameAudio.playSkyRail()
            spawnBurst(ev.x, ev.y, '#f472b6', 18, 1.1)
            spawnShockwave(ev.x, ev.y, '#f472b6', 'horizontal', 2.4)
            trailFlashTimerRef.current = 0.85
            trailFlashColorRef.current.set('#f472b6')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'sky-rail-launch':
            gameAudio.playCrestLaunch()
            spawnBurst(ev.x, ev.y, '#f472b6', 16, 1.2)
            spawnShockwave(ev.x, ev.y, '#fde047', 'vertical', 2.6)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'perfect-landing':
            gameAudio.playPerfectLanding(pState.combo)
            spawnBurst(ev.x, ev.y + 0.3, '#34d399', 16, 1.1)
            shakeRef.current = Math.max(shakeRef.current, 0.22 * ev.intensity)
            trailFlashTimerRef.current = 0.75
            trailFlashColorRef.current.set('#34d399')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'clean-landing':
            gameAudio.playLanded(false)
            spawnBurst(ev.x, ev.y + 0.2, '#38bdf8', 8, 0.7)
            shakeRef.current = Math.max(shakeRef.current, 0.08)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'rough-landing':
            gameAudio.playLanded(true)
            spawnBurst(ev.x, ev.y + 0.2, ev.color ?? '#f59e0b', 10, 0.8)
            shakeRef.current = Math.max(shakeRef.current, 0.14)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'boost-pad':
            gameAudio.playBoostPad()
            spawnBurst(ev.x, ev.y + 0.4, '#10b981', 18, 1.25)
            shakeRef.current = Math.max(shakeRef.current, 0.24)
            trailFlashTimerRef.current = 0.9
            trailFlashColorRef.current.set('#10b981')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'portal-hoop':
            gameAudio.playPortalHoop()
            spawnBurst(ev.x, ev.y, ev.color ?? '#c084fc', 24, 1.45)
            spawnShockwave(ev.x, ev.y, ev.color ?? '#c084fc', 'vertical', 3.4)
            shakeRef.current = Math.max(shakeRef.current, 0.3)
            trailFlashTimerRef.current = 1.1
            trailFlashColorRef.current.set(ev.color ?? '#c084fc')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'checkpoint':
            gameAudio.playCheckpoint()
            spawnBurst(ev.x, ev.y, '#fbbf24', 18, 1.1)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'jump':
            gameAudio.playJump()
            spawnBurst(ev.x, ev.y - SPHERE_RADIUS * 0.5, '#22d3ee', 8, 0.7, ez)
            break
          case 'double-jump':
            gameAudio.playDoubleJump(ev.chain ?? 1)
            spawnBurst(ev.x, ev.y - SPHERE_RADIUS * 0.6, '#22d3ee', 16, 1.05)
            spawnShockwave(ev.x, ev.y - SPHERE_RADIUS * 0.5, '#22d3ee', 'horizontal', 2.6)
            trailFlashTimerRef.current = 0.65
            trailFlashColorRef.current.set('#22d3ee')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'dash':
            gameAudio.playDash()
            spawnBurst(ev.x - 0.5, ev.y, '#fb923c', 22, 1.5, ez)
            spawnShockwave(ev.x, ev.y, '#fb923c', 'vertical', 3.0, ez)
            shakeRef.current = Math.max(shakeRef.current, 0.28)
            trailFlashTimerRef.current = 1.0
            trailFlashColorRef.current.set('#fb923c')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'double-bounce':
            gameAudio.playDoubleBounce(ev.chain ?? 1)
            spawnBurst(ev.x, ev.y + 0.25, '#f472b6', 20, 1.3)
            spawnShockwave(ev.x, ev.y + 0.1, '#f472b6', 'horizontal', 3.0)
            shakeRef.current = Math.max(shakeRef.current, 0.26)
            trailFlashTimerRef.current = 0.9
            trailFlashColorRef.current.set('#f472b6')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'powerup-pickup':
            if (ev.powerupKind === 'freeze') {
              gameAudio.playFreeze()
            } else {
              gameAudio.playPowerupPickup()
            }
            spawnBurst(ev.x, ev.y, ev.color ?? '#22d3ee', 20, 1.2)
            spawnShockwave(ev.x, ev.y, ev.color ?? '#22d3ee', 'vertical', 2.5)
            trailFlashTimerRef.current = 0.8
            trailFlashColorRef.current.set(ev.color ?? '#22d3ee')
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'orb-pickup':
            gameAudio.playOrbPickup(ev.chain ?? 0)
            spawnBurst(ev.x, ev.y, '#fbbf24', 5, 0.55, ez)
            break
          case 'crest-launch':
            gameAudio.playCrestLaunch()
            spawnBurst(ev.x, ev.y - SPHERE_RADIUS * 0.5, '#38bdf8', 7, 0.65, ez)
            break
        }
      }

      // Ambient trail sparks during Loop, Dash, Freeze, Overdrive, or Sky-Rail
      if (pState.activeLoop && Math.random() < 0.55) {
        spawnBurst(pState.cx, pState.cy, '#22d3ee', 1, 0.5, pState.cz)
      } else if (pState.dashTimer > 0 && Math.random() < 0.65) {
        spawnBurst(pState.cx - 0.6, pState.cy, '#fb923c', 2, 0.6, pState.cz)
      } else if (pState.activeSkyRail && Math.random() < 0.35) {
        spawnBurst(pState.cx, pState.cy - 0.4, '#f472b6', 1, 0.4)
      } else if (pState.freezeTimer > 0 && Math.random() < 0.3) {
        spawnBurst(pState.cx, pState.cy + 0.2, '#67e8f9', 1, 0.35, pState.cz)
      } else if (pState.overdriveTimer > 0 && Math.random() < 0.35) {
        spawnBurst(pState.cx - 0.4, pState.cy, '#34d399', 1, 0.45, pState.cz)
      }

      if (inputRef.current.pump) {
        gameAudio.startPump()
        gameAudio.updatePumpPitch(pState.speed)
      } else {
        gameAudio.stopPump()
      }

      const history = trailHistoryRef.current
      for (let i = history.length - 1; i > 0; i--) {
        history[i].x = history[i - 1].x
        history[i].y = history[i - 1].y
        history[i].z = history[i - 1].z
      }
      history[0].x = pState.cx
      history[0].y = pState.cy
      history[0].z = pState.cz

      hudTimerRef.current += dt
      if (hudTimerRef.current >= 0.065) {
        hudTimerRef.current = 0
        onHudUpdate(buildHudSnapshot(pState, inputRef.current.pump))
      }
    } else if (!isPlaying && !isGameOver) {
      pState.rollAngle -= dt * 1.1
    }

    // Update chrome sphere transforms, squash & skin
    if (sphereGroupRef.current) {
      sphereGroupRef.current.position.set(pState.cx, pState.cy, pState.cz)
      sphereGroupRef.current.rotation.z = pState.pitchAngle
      const sq = pState.bounceSquash
      const dashStretch = pState.dashTimer > 0 ? 0.14 : 0
      sphereGroupRef.current.scale.set(
        1 + sq * 0.24 + dashStretch,
        1 - sq * 0.2 - dashStretch * 0.6,
        1 + sq * 0.12 - dashStretch * 0.4
      )
    }
    if (sphereRollRef.current) {
      sphereRollRef.current.rotation.z = pState.rollAngle
    }
    if (sphereCoreMatRef.current) {
      const invulnFlash = pState.invulnTimer > 0 && Math.floor(elapsedRef.current * 18) % 2 === 0
      sphereCoreMatRef.current.color.set(invulnFlash ? '#fb7185' : activeSkin.sphereColor)
      sphereCoreMatRef.current.metalness = activeSkin.metalness
      sphereCoreMatRef.current.roughness = activeSkin.roughness
    }

    if (sphereHaloMatRef.current) {
      if (activeSkin.prismatic && pState.dashTimer <= 0 && !inputRef.current.pump) {
        scratchColor.setHSL((elapsedRef.current * 0.35) % 1, 0.92, 0.62)
      } else {
        const ringHex =
          pState.dashTimer > 0
            ? '#fb923c'
            : pState.activeSkyRail
              ? '#f472b6'
              : pState.overdriveTimer > 0
                ? '#34d399'
                : pState.freezeTimer > 0
                  ? '#67e8f9'
                  : inputRef.current.pump
                    ? '#34d399'
                    : activeSkin.ringPrimary
        scratchColor.set(ringHex)
      }
      sphereHaloMatRef.current.color.lerp(scratchColor, Math.min(1, dt * 10))
    }

    if (sphereRing2MatRef.current) {
      if (activeSkin.prismatic) {
        scratchColor.setHSL((elapsedRef.current * 0.35 + 0.5) % 1, 0.9, 0.7)
        sphereRing2MatRef.current.color.copy(scratchColor)
      } else {
        sphereRing2MatRef.current.color.set(activeSkin.ringSecondary)
      }
    }

    if (auraRingRef.current && auraRingMatRef.current) {
      const auraColor =
        pState.dashTimer > 0
          ? '#fb923c'
          : pState.overdriveTimer > 0
            ? '#34d399'
            : pState.freezeTimer > 0
              ? '#67e8f9'
              : pState.magnetTimer > 0
                ? '#a855f7'
                : pState.bounceCharges > 0 || pState.activeSkyRail
                  ? '#f472b6'
                  : null

      if (auraColor) {
        auraRingRef.current.visible = true
        const pulse = 1.0 + 0.1 * Math.sin(elapsedRef.current * 9.0)
        auraRingRef.current.scale.setScalar(pulse)
        auraRingRef.current.rotation.z = elapsedRef.current * 2.8
        auraRingMatRef.current.color.set(auraColor)
        auraRingMatRef.current.opacity = 0.52
      } else {
        auraRingRef.current.visible = false
      }
    }

    if (followLightRef.current) {
      followLightRef.current.position.set(pState.cx - 1.4, pState.cy + 2.8, pState.cz + 3.2)
      const lightColor =
        pState.dashTimer > 0
          ? '#fb923c'
          : pState.activeSkyRail
            ? '#f472b6'
            : pState.freezeTimer > 0
              ? '#67e8f9'
              : pState.overdriveTimer > 0 || inputRef.current.pump
                ? '#34d399'
                : activeSkin.ringPrimary
      followLightRef.current.color.set(lightColor)
    }

    // Cinematic Frame-Rate-Independent Camera (Special framing for 360° Loops & Elevated Sky-Rails!)
    const cb = camBaseRef.current
    if (pState.activeLoop) {
      const lp = pState.activeLoop
      const targetX = lp.centerX + 1.8
      const targetY = lp.baseY + lp.radius + 0.4
      const targetZ = 22.8
      cb.x = damp(cb.x, targetX, 5.2, dt)
      cb.y = damp(cb.y, targetY, 5.2, dt)
      cb.z = damp(cb.z, targetZ, 4.5, dt)
      cb.lookX = damp(cb.lookX, lp.centerX + 1.2, 6.0, dt)
      cb.lookY = damp(cb.lookY, lp.baseY + lp.radius, 6.0, dt)
    } else {
      const speedExcess = Math.max(0, pState.speed - 9.0)
      const lookAheadX = 4.5 + speedExcess * 0.25 + (pState.dashTimer > 0 ? 1.8 : 0)
      const upcomingGroundY = getTerrainHeight(pState.cx + 7.5)
      const groundBelowY = getTerrainHeight(pState.cx)
      const altitude = Math.max(0, pState.cy - groundBelowY - SPHERE_RADIUS)

      const targetCamX = pState.cx + lookAheadX
      const skyBias = pState.activeSkyRail ? 0.12 : altitude > 1.2 ? 0.3 : 0.15
      const targetCamY = THREE.MathUtils.lerp(pState.cy, upcomingGroundY + 1.5, skyBias) + 1.9
      const targetCamZ =
        16.8 +
        speedExcess * 0.32 +
        Math.min(5.2, altitude * 0.62) +
        (pState.dashTimer > 0 ? 1.4 : 0) +
        (pState.activeSkyRail ? 1.6 : 0)
      const targetLookX = pState.cx + lookAheadX * 0.92
      const targetLookY = THREE.MathUtils.lerp(pState.cy, upcomingGroundY + 0.5, skyBias) + 0.1

      cb.x = damp(cb.x, targetCamX, 9.0, dt)
      cb.y = damp(cb.y, targetCamY, 5.5, dt)
      cb.z = damp(cb.z, targetCamZ, 3.8, dt)
      cb.lookX = damp(cb.lookX, targetLookX, 10.0, dt)
      cb.lookY = damp(cb.lookY, targetLookY, 6.0, dt)
    }

    shakeRef.current *= Math.exp(-12.0 * dt)
    const shakeX = shakeRef.current > 0.004 ? (Math.random() - 0.5) * shakeRef.current : 0
    const shakeY = shakeRef.current > 0.004 ? (Math.random() - 0.5) * shakeRef.current : 0

    camera.position.set(cb.x + shakeX, cb.y + shakeY, cb.z)
    camera.lookAt(cb.lookX, cb.lookY, 0)

    refreshTrackMeshes(cb.x)

    // Update all visible procedural features (Loops, Sky-Rails, Pads, Hoops, Powerups, Orbs, Hazards, Checkpoints)
    const visible = getVisibleFeatures(
      cb.x - 44,
      cb.x + 92,
      pState.loadout.difficulty,
      pState.loadout.activeBoosters.powerupSurge
    )
    const s = samplesRef.current

    // 1. Pooled 360° Helical Loops
    for (let i = 0; i < MAX_LOOPS; i++) {
      const group = loopGroupRefs.current[i]
      const gate = loopGateRefs.current[i]
      const bundle = geometries.loops[i]
      if (!group) continue
      const loop = visible.loops[i]
      if (loop) {
        group.visible = true
        if (bundle.builtLoopId !== loop.id) {
          buildLoopGeometries(bundle, loop, s.loopX, s.loopY, s.loopZ, s.loopNx, s.loopNy)
        }
        if (gate) {
          gate.position.set(loop.centerX - loop.leadHalf * 0.45, loop.baseY + 1.5, loop.helixHalfZ * 0.55)
          gate.rotation.x = elapsedRef.current * 1.4
        }
      } else {
        group.visible = false
      }
    }

    // 2. Pooled Elevated Sky-Rails (Alternate High-Altitude Paths!)
    for (let i = 0; i < MAX_SKY_RAILS; i++) {
      const group = skyGroupRefs.current[i]
      const beacon = skyBeaconRefs.current[i]
      const bundle = geometries.skyRails[i]
      if (!group) continue
      const rail = visible.skyRails[i]
      if (rail) {
        group.visible = true
        if (bundle.builtRailId !== rail.id) {
          buildSkyRailGeometries(bundle, rail, s.skyX, s.skyY, s.skyNx, s.skyNy)
        }
        if (beacon) {
          const entryY = getSkyRailFrame(rail, rail.startX).y
          const pulseY = Math.sin(elapsedRef.current * 5.0 + rail.id) * 0.25
          beacon.position.set(rail.startX - 1.2, entryY + 1.15 + pulseY, 0)
        }
      } else {
        group.visible = false
      }
    }

    // 3. Boost Pads
    for (let i = 0; i < MAX_BOOST_PADS; i++) {
      const mesh = boostPadMeshRefs.current[i]
      const mat = boostPadMatRefs.current[i]
      if (!mesh || !mat) continue
      const pad = visible.boostPads[i]
      if (pad) {
        mesh.visible = true
        updateBoostPadRibbon(geometries.boostPads[i], pad.x, pad.halfLength)
        const hit = pState.hitBoostIds.has(pad.id)
        const pulse = 0.85 + 0.35 * Math.sin(elapsedRef.current * 7.5 + pad.id)
        mat.color.set(hit ? '#0f766e' : '#34d399')
        mat.emissive.set(hit ? '#14b8a6' : '#10b981')
        mat.emissiveIntensity = hit ? 0.5 : 1.5 * pulse
      } else {
        mesh.visible = false
      }
    }

    // 4. Gravity Portal Hoops (Standard violet + Sky-Rail bonus pink-gold!)
    for (let i = 0; i < MAX_HOOPS; i++) {
      const group = hoopGroupRefs.current[i]
      const ring = hoopRingRefs.current[i]
      const ringMat = hoopRingMatRefs.current[i]
      const outer = hoopOuterRefs.current[i]
      const coreMat = hoopCoreMatRefs.current[i]
      if (!group) continue
      const hoop = visible.hoops[i]
      if (hoop) {
        group.visible = true
        const hit = pState.hitHoopIds.has(hoop.id)
        const bob = Math.sin(elapsedRef.current * 2.4 + hoop.id) * 0.14
        group.position.set(hoop.x, hoop.y + bob, 0)
        const nextScale = damp(group.scale.x, hit ? 1.38 : hoop.isSkyBonus ? 1.12 : 1.0, 8, dt)
        group.scale.setScalar(nextScale)
        if (ring) ring.rotation.x = elapsedRef.current * (hit ? 4.5 : 1.2)
        if (outer) outer.rotation.x = -elapsedRef.current * 0.9
        if (ringMat) {
          ringMat.color.set(hoop.isSkyBonus ? '#f9a8d4' : '#d8b4fe')
          ringMat.emissive.set(hoop.isSkyBonus ? '#ec4899' : '#a855f7')
        }
        if (coreMat) {
          coreMat.opacity = hit ? 0.04 : 0.16 + 0.06 * Math.sin(elapsedRef.current * 4.5 + hoop.id)
          coreMat.color.set(hit ? '#34d399' : hoop.isSkyBonus ? '#fbcfe8' : '#d8b4fe')
        }
      } else {
        group.visible = false
        group.scale.setScalar(1)
      }
    }

    // 5. Powerup Pods
    let podSlot = 0
    for (let i = 0; i < visible.powerups.length && podSlot < MAX_POWERUP_PODS; i++) {
      const pod = visible.powerups[i]
      if (pState.hitPowerupIds.has(pod.id)) continue
      const group = podGroupRefs.current[podSlot]
      const core = podCoreRefs.current[podSlot]
      const coreMat = podCoreMatRefs.current[podSlot]
      const ring = podRingRefs.current[podSlot]
      const ringMat = podRingMatRefs.current[podSlot]
      const haloMat = podHaloMatRefs.current[podSlot]
      if (group && core && coreMat && ring && ringMat && haloMat) {
        const meta = POWERUP_META[pod.kind]
        const pulled = pState.pulledPowerupPositions.get(pod.id)
        const bob = Math.sin(elapsedRef.current * 3.8 + pod.id) * 0.2
        group.visible = true
        group.position.set(pulled ? pulled.x : pod.x, (pulled ? pulled.y : pod.y) + bob, 0)
        core.rotation.y = elapsedRef.current * 2.4 + pod.id
        core.rotation.x = elapsedRef.current * 1.5
        ring.rotation.z = -elapsedRef.current * 2.2
        ring.rotation.y = elapsedRef.current * 1.1
        coreMat.color.set(meta.color)
        coreMat.emissive.set(meta.color)
        ringMat.color.set(meta.color)
        haloMat.color.set(meta.color)
      }
      podSlot++
    }
    for (; podSlot < MAX_POWERUP_PODS; podSlot++) {
      const g = podGroupRefs.current[podSlot]
      if (g) g.visible = false
    }

    // 6. Energy Orbs (Main Track + Sky-Rails + 360° Loop Rings!)
    if (orbsRef.current) {
      let orbIdx = 0
      for (let i = 0; i < visible.orbs.length && orbIdx < MAX_ORBS; i++) {
        const orb = visible.orbs[i]
        if (pState.hitOrbIds.has(orb.id)) continue
        const pulled = pState.pulledOrbPositions.get(orb.id)
        const ox = pulled ? pulled.x : orb.x
        const oy = (pulled ? pulled.y : orb.y) + Math.sin(elapsedRef.current * 4.2 + orb.id * 0.6) * 0.12
        const oz = pulled ? 0 : orb.z ?? 0
        dummyObj.position.set(ox, oy, oz)
        dummyObj.rotation.set(elapsedRef.current * 1.6, elapsedRef.current * 2.8 + orb.id, 0)
        const sc = 0.28 + 0.04 * Math.sin(elapsedRef.current * 6 + orb.id)
        dummyObj.scale.setScalar(sc)
        dummyObj.updateMatrix()
        orbsRef.current.setMatrixAt(orbIdx, dummyObj.matrix)
        orbIdx++
      }
      for (; orbIdx < MAX_ORBS; orbIdx++) {
        orbsRef.current.setMatrixAt(orbIdx, zeroMatrix)
      }
      orbsRef.current.instanceMatrix.needsUpdate = true
    }

    // 7. Difficulty Hazards (Crimson Laser Rail Barriers & Floating/Moving Plasma Mines)
    let barrierSlot = 0
    let mineSlot = 0
    for (let i = 0; i < visible.hazards.length; i++) {
      const haz = visible.hazards[i]
      if (pState.hitHazardIds.has(haz.id)) continue
      const hy = getHazardCurrentY(haz, pState.elapsedTime)
      if (haz.kind === 'barrier' && barrierSlot < MAX_BARRIERS) {
        const g = barrierGroupRefs.current[barrierSlot]
        if (g) {
          g.visible = true
          g.position.set(haz.x, hy, 0)
        }
        barrierSlot++
      } else if (haz.kind === 'mine' && mineSlot < MAX_MINES) {
        const g = mineGroupRefs.current[mineSlot]
        const core = mineCoreRefs.current[mineSlot]
        const ring = mineRingRefs.current[mineSlot]
        if (g) {
          g.visible = true
          g.position.set(haz.x, hy, 0)
        }
        if (core) {
          core.rotation.x = elapsedRef.current * 2.8 + haz.id
          core.rotation.y = elapsedRef.current * 3.4
        }
        if (ring) {
          ring.rotation.z = -elapsedRef.current * 3.2
          ring.rotation.x = Math.sin(elapsedRef.current * 2.0 + haz.id) * 0.5
        }
        mineSlot++
      }
    }
    for (; barrierSlot < MAX_BARRIERS; barrierSlot++) {
      const g = barrierGroupRefs.current[barrierSlot]
      if (g) g.visible = false
    }
    for (; mineSlot < MAX_MINES; mineSlot++) {
      const g = mineGroupRefs.current[mineSlot]
      if (g) g.visible = false
    }

    // 8. Checkpoint Arches
    for (let i = 0; i < MAX_CHECKPOINTS; i++) {
      const group = checkpointGroupRefs.current[i]
      if (!group) continue
      const cpX = visible.checkpoints[i]
      if (cpX !== undefined && !isInsideLoopSpan(cpX)) {
        group.visible = true
        group.position.set(cpX, getTerrainHeight(cpX), 0)
      } else {
        group.visible = false
      }
    }

    // 3D Energy Ribbon Trail (draws a full glowing loop halo when whipping around a 360° loop!)
    trailFlashTimerRef.current = Math.max(0, trailFlashTimerRef.current - dt)
    if (trailFlashTimerRef.current > 0) {
      scratchColor.copy(trailFlashColorRef.current)
    } else if (pState.dashTimer > 0) {
      scratchColor.set('#fb923c')
    } else if (pState.activeSkyRail) {
      scratchColor.set('#f472b6')
    } else if (pState.overdriveTimer > 0) {
      scratchColor.set('#34d399')
    } else if (pState.freezeTimer > 0) {
      scratchColor.set('#67e8f9')
    } else if (activeSkin.prismatic) {
      scratchColor.setHSL((elapsedRef.current * 0.35) % 1, 0.9, 0.6)
    } else if (inputRef.current.pump) {
      scratchColor.set('#34d399')
    } else {
      scratchColor.set(activeSkin.trailColor)
    }
    trailColorRef.current.lerp(scratchColor, Math.min(1, dt * 8))

    const trailPos = (geometries.trail.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
    const trailCol = (geometries.trail.getAttribute('color') as THREE.BufferAttribute).array as Float32Array
    const history = trailHistoryRef.current
    const speedFactor = THREE.MathUtils.clamp((pState.speed - 6) / 18, 0.25, 1.15)
    const widthMult = pState.dashTimer > 0 ? 1.55 : pState.activeLoop ? 1.35 : pState.overdriveTimer > 0 ? 1.25 : 1.0

    for (let i = 0; i < TRAIL_POINTS; i++) {
      const t = 1 - i / (TRAIL_POINTS - 1)
      const pt = history[i]
      const nextPt = history[Math.min(TRAIL_POINTS - 1, i + 1)]
      // Perpendicular Ribbon Normal in XY plane so vertical loops draw a crisp thick ribbon even going straight up/down!
      let dxT = pt.x - nextPt.x
      let dyT = pt.y - nextPt.y
      const segL = Math.hypot(dxT, dyT)
      if (segL < 1e-4) {
        dxT = 1
        dyT = 0
      } else {
        dxT /= segL
        dyT /= segL
      }
      const perpX = -dyT
      const perpY = dxT
      const halfW = 0.26 * widthMult * t * t * speedFactor
      const b = i * 6

      trailPos[b + 0] = pt.x + perpX * halfW
      trailPos[b + 1] = pt.y + perpY * halfW
      trailPos[b + 2] = pt.z - 0.05
      trailPos[b + 3] = pt.x - perpX * halfW
      trailPos[b + 4] = pt.y - perpY * halfW
      trailPos[b + 5] = pt.z - 0.05

      const fade = t * t * 0.88 * speedFactor
      trailCol[b + 0] = trailColorRef.current.r * fade
      trailCol[b + 1] = trailColorRef.current.g * fade
      trailCol[b + 2] = trailColorRef.current.b * fade
      trailCol[b + 3] = trailColorRef.current.r * fade
      trailCol[b + 4] = trailColorRef.current.g * fade
      trailCol[b + 5] = trailColorRef.current.b * fade
    }
    geometries.trail.getAttribute('position').needsUpdate = true
    geometries.trail.getAttribute('color').needsUpdate = true

    // Shockwaves
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = shockwavesRef.current[i]
      const mesh = shockwaveMeshRefs.current[i]
      const mat = shockwaveMatRefs.current[i]
      if (!mesh || !mat) continue
      if (sw.active) {
        sw.age += dt
        if (sw.age >= sw.duration) {
          sw.active = false
          mesh.visible = false
        } else {
          const p = sw.age / sw.duration
          const ease = 1 - (1 - p) * (1 - p)
          mesh.visible = true
          mesh.position.set(sw.x, sw.y, sw.z + 0.05)
          mesh.rotation.set(sw.rotX, sw.rotY, 0)
          mesh.scale.setScalar(0.4 + ease * sw.maxScale)
          mat.color.copy(sw.color)
          mat.opacity = (1 - p) * 0.85
        }
      } else {
        mesh.visible = false
      }
    }

    // Sparks
    if (sparksRef.current) {
      const pool = sparksPoolRef.current
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i]
        if (p.active) {
          p.life -= dt
          if (p.life <= 0) {
            p.active = false
            sparksRef.current.setMatrixAt(i, zeroMatrix)
          } else {
            p.vy -= 14.0 * dt
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.z += p.vz * dt
            const scale = p.size * (p.life / p.maxLife)
            dummyObj.position.set(p.x, p.y, p.z)
            dummyObj.rotation.set(p.life * 8, p.life * 6, 0)
            dummyObj.scale.setScalar(scale)
            dummyObj.updateMatrix()
            sparksRef.current.setMatrixAt(i, dummyObj.matrix)
            sparksRef.current.setColorAt(i, p.color)
          }
        } else {
          sparksRef.current.setMatrixAt(i, zeroMatrix)
        }
      }
      sparksRef.current.instanceMatrix.needsUpdate = true
      if (sparksRef.current.instanceColor) sparksRef.current.instanceColor.needsUpdate = true
    }

    // Infinite wrapping starfield
    if (starsRef.current) {
      const posAttr = geometries.starGeom.getAttribute('position') as THREE.BufferAttribute
      const arr = posAttr.array as Float32Array
      const base = geometries.starBase
      const span = 180
      for (let i = 0; i < STAR_COUNT; i++) {
        const bx = base[i * 4 + 0]
        const by = base[i * 4 + 1]
        const bz = base[i * 4 + 2]
        const parallax = base[i * 4 + 3]
        const shifted = bx - cb.x * parallax
        const wrapped = ((((shifted % span) + span) % span) - span * 0.5) + cb.x
        arr[i * 3 + 0] = wrapped
        arr[i * 3 + 1] = by + cb.y * 0.55
        arr[i * 3 + 2] = bz
      }
      posAttr.needsUpdate = true
    }

    if (bgRidgeRef.current) {
      const wrapSpan = 260 / 3
      const offset = (((cb.x * 0.14) % wrapSpan) + wrapSpan) % wrapSpan
      bgRidgeRef.current.position.set(cb.x - offset, cb.y * 0.35 - 1.5, -24)
    }
  })

  return (
    <>
      <color attach="background" args={['#030510']} />
      <fog attach="fog" args={['#030510', 42, 118]} />
      {envTexture && <primitive object={envTexture} attach="environment" />}

      <ambientLight intensity={0.45} color="#a5b4fc" />
      <directionalLight position={[14, 24, 14]} intensity={1.55} color="#e0f2fe" />
      <directionalLight position={[-12, -8, 10]} intensity={0.55} color="#818cf8" />
      <pointLight ref={followLightRef} intensity={2.2} distance={16} color="#38bdf8" />

      <points ref={starsRef} geometry={geometries.starGeom} frustumCulled={false}>
        <pointsMaterial color="#e2e8f0" size={0.22} sizeAttenuation transparent opacity={0.78} depthWrite={false} />
      </points>

      <mesh ref={bgRidgeRef} geometry={geometries.ridge} frustumCulled={false}>
        <meshBasicMaterial vertexColors transparent opacity={0.88} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {/* Main Continuous Smooth Monorail Track */}
      <mesh geometry={geometries.leftRail} frustumCulled={false}>
        <meshStandardMaterial
          color="#22d3ee"
          emissive="#06b6d4"
          emissiveIntensity={0.85}
          metalness={0.65}
          roughness={0.22}
        />
      </mesh>
      <mesh geometry={geometries.rightRail} frustumCulled={false}>
        <meshStandardMaterial
          color="#22d3ee"
          emissive="#06b6d4"
          emissiveIntensity={0.85}
          metalness={0.65}
          roughness={0.22}
        />
      </mesh>
      <mesh geometry={geometries.deck} frustumCulled={false}>
        <meshStandardMaterial color="#0b1224" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh geometry={geometries.centerStrip} frustumCulled={false}>
        <meshBasicMaterial color="#0ea5e9" transparent opacity={0.45} />
      </mesh>
      <mesh geometry={geometries.curtain} frustumCulled={false}>
        <meshBasicMaterial vertexColors transparent opacity={0.92} side={THREE.DoubleSide} />
      </mesh>

      {/* Pooled 360° Helical Vertical Loops (Seamless S-curve Entry -> 360° Circle -> Exit) */}
      {geometries.loops.map((bundle, idx) => (
        <group
          key={`loop-pool-${idx}`}
          ref={(el) => {
            loopGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh geometry={bundle.leftRail} frustumCulled={false}>
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#06b6d4"
              emissiveIntensity={1.25}
              metalness={0.6}
              roughness={0.2}
            />
          </mesh>
          <mesh geometry={bundle.rightRail} frustumCulled={false}>
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#06b6d4"
              emissiveIntensity={1.25}
              metalness={0.6}
              roughness={0.2}
            />
          </mesh>
          <mesh geometry={bundle.deck} frustumCulled={false}>
            <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.3} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={bundle.strip} frustumCulled={false}>
            <meshBasicMaterial color="#f472b6" transparent opacity={0.78} side={THREE.DoubleSide} />
          </mesh>
          {/* Glowing Loop Entry Ring */}
          <mesh
            ref={(el) => {
              loopGateRefs.current[idx] = el
            }}
            rotation={[0, Math.PI / 2, 0]}
          >
            <torusGeometry args={[1.55, 0.055, 10, 32]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.72} />
          </mesh>
        </group>
      ))}

      {/* Pooled Elevated Sky-Rail Alternate Paths (Neon Magenta-Gold High Expressways!) */}
      {geometries.skyRails.map((bundle, idx) => (
        <group
          key={`skyrail-pool-${idx}`}
          ref={(el) => {
            skyGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh geometry={bundle.leftRail} frustumCulled={false}>
            <meshStandardMaterial
              color="#f472b6"
              emissive="#ec4899"
              emissiveIntensity={1.25}
              metalness={0.55}
              roughness={0.2}
            />
          </mesh>
          <mesh geometry={bundle.rightRail} frustumCulled={false}>
            <meshStandardMaterial
              color="#f472b6"
              emissive="#ec4899"
              emissiveIntensity={1.25}
              metalness={0.55}
              roughness={0.2}
            />
          </mesh>
          <mesh geometry={bundle.deck} frustumCulled={false}>
            <meshStandardMaterial color="#2e1065" metalness={0.65} roughness={0.3} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={bundle.strip} frustumCulled={false}>
            <meshBasicMaterial color="#fde047" transparent opacity={0.75} side={THREE.DoubleSide} />
          </mesh>
          {/* Glowing Entry Beacon guiding players up to the Sky-Rail */}
          <group
            ref={(el) => {
              skyBeaconRefs.current[idx] = el
            }}
          >
            <mesh rotation={[0, 0, Math.PI / 4]}>
              <octahedronGeometry args={[0.38, 0]} />
              <meshBasicMaterial color="#f472b6" />
            </mesh>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.72, 0.04, 8, 28]} />
              <meshBasicMaterial color="#fde047" transparent opacity={0.78} />
            </mesh>
          </group>
        </group>
      ))}

      <instancedMesh ref={tiesRef} args={[undefined, undefined, MAX_TIES]} frustumCulled={false}>
        <boxGeometry args={[0.14, 0.055, 0.84]} />
        <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
      </instancedMesh>

      <instancedMesh ref={pylonsRef} args={[undefined, undefined, MAX_PYLONS]} frustumCulled={false}>
        <boxGeometry args={[0.18, 24, 0.18]} />
        <meshStandardMaterial color="#0f172a" emissive="#0e7490" emissiveIntensity={0.28} metalness={0.6} roughness={0.4} />
      </instancedMesh>

      {/* Pooled Boost Pads */}
      {geometries.boostPads.map((geom, idx) => (
        <mesh
          key={`pad-pool-${idx}`}
          ref={(el) => {
            boostPadMeshRefs.current[idx] = el
          }}
          geometry={geom}
          visible={false}
          frustumCulled={false}
        >
          <meshStandardMaterial
            ref={(el) => {
              boostPadMatRefs.current[idx] = el
            }}
            color="#34d399"
            emissive="#10b981"
            emissiveIntensity={1.5}
            roughness={0.2}
            metalness={0.3}
          />
        </mesh>
      ))}

      {/* Pooled Gravity Portal Hoops */}
      {Array.from({ length: MAX_HOOPS }).map((_, idx) => (
        <group
          key={`hoop-pool-${idx}`}
          ref={(el) => {
            hoopGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              hoopRingRefs.current[idx] = el
            }}
            rotation={[0, Math.PI / 2, 0]}
          >
            <torusGeometry args={[1.45, 0.085, 16, 48]} />
            <meshStandardMaterial
              ref={(el) => {
                hoopRingMatRefs.current[idx] = el
              }}
              color="#d8b4fe"
              emissive="#a855f7"
              emissiveIntensity={1.45}
              metalness={0.5}
              roughness={0.2}
            />
          </mesh>
          <mesh
            ref={(el) => {
              hoopOuterRefs.current[idx] = el
            }}
            rotation={[0, Math.PI / 2, 0]}
          >
            <torusGeometry args={[1.72, 0.024, 8, 36]} />
            <meshBasicMaterial color="#e9d5ff" transparent opacity={0.55} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <circleGeometry args={[1.36, 32]} />
            <meshBasicMaterial
              ref={(el) => {
                hoopCoreMatRefs.current[idx] = el
              }}
              color="#d8b4fe"
              transparent
              opacity={0.16}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Pooled Powerup Pods */}
      {Array.from({ length: MAX_POWERUP_PODS }).map((_, idx) => (
        <group
          key={`powerup-pod-${idx}`}
          ref={(el) => {
            podGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              podCoreRefs.current[idx] = el
            }}
          >
            <icosahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial
              ref={(el) => {
                podCoreMatRefs.current[idx] = el
              }}
              color="#22d3ee"
              emissive="#22d3ee"
              emissiveIntensity={1.25}
              metalness={0.45}
              roughness={0.15}
            />
          </mesh>
          <mesh
            ref={(el) => {
              podRingRefs.current[idx] = el
            }}
          >
            <torusGeometry args={[0.64, 0.045, 10, 32]} />
            <meshBasicMaterial
              ref={(el) => {
                podRingMatRefs.current[idx] = el
              }}
              color="#22d3ee"
            />
          </mesh>
          <mesh>
            <circleGeometry args={[0.58, 24]} />
            <meshBasicMaterial
              ref={(el) => {
                podHaloMatRefs.current[idx] = el
              }}
              color="#22d3ee"
              transparent
              opacity={0.18}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}

      {/* Instanced Floating Golden Energy Orbs */}
      <instancedMesh ref={orbsRef} args={[undefined, undefined, MAX_ORBS]} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color="#fde047"
          emissive="#f59e0b"
          emissiveIntensity={1.1}
          metalness={0.8}
          roughness={0.18}
        />
      </instancedMesh>

      {/* Pooled Crimson Laser Rail Barriers (Jump over, ride Sky-Rail, or Smash with Dash/Overdrive!) */}
      {Array.from({ length: MAX_BARRIERS }).map((_, idx) => (
        <group
          key={`barrier-pool-${idx}`}
          ref={(el) => {
            barrierGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          {/* Left & Right Emitter Posts */}
          <mesh position={[0, 0.78, 0.46]}>
            <boxGeometry args={[0.14, 1.56, 0.14]} />
            <meshStandardMaterial color="#1e1b2e" emissive="#e11d48" emissiveIntensity={0.6} metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.78, -0.46]}>
            <boxGeometry args={[0.14, 1.56, 0.14]} />
            <meshStandardMaterial color="#1e1b2e" emissive="#e11d48" emissiveIntensity={0.6} metalness={0.7} roughness={0.3} />
          </mesh>
          {/* 3 Blazing Crimson Laser Beams */}
          {[0.45, 0.92, 1.38].map((ly) => (
            <mesh key={ly} position={[0, ly, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.048, 0.048, 0.92, 10]} />
              <meshBasicMaterial color="#fb7185" />
            </mesh>
          ))}
          {/* Translucent Warning Energy Field */}
          <mesh position={[0, 0.85, 0]}>
            <boxGeometry args={[0.06, 1.35, 0.84]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.32} />
          </mesh>
        </group>
      ))}

      {/* Pooled Mid-Air Floating / Oscillating Plasma Mines */}
      {Array.from({ length: MAX_MINES }).map((_, idx) => (
        <group
          key={`mine-pool-${idx}`}
          ref={(el) => {
            mineGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              mineCoreRefs.current[idx] = el
            }}
          >
            <octahedronGeometry args={[0.48, 0]} />
            <meshStandardMaterial
              color="#fb7185"
              emissive="#e11d48"
              emissiveIntensity={1.65}
              metalness={0.4}
              roughness={0.2}
            />
          </mesh>
          <mesh
            ref={(el) => {
              mineRingRefs.current[idx] = el
            }}
          >
            <torusGeometry args={[0.72, 0.048, 8, 28]} />
            <meshBasicMaterial color="#f97316" />
          </mesh>
        </group>
      ))}

      {/* Pooled Checkpoint Milestone Arches */}
      {Array.from({ length: MAX_CHECKPOINTS }).map((_, idx) => (
        <group
          key={`cp-pool-${idx}`}
          ref={(el) => {
            checkpointGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh position={[0, 1.4, -1.45]}>
            <cylinderGeometry args={[0.075, 0.095, 5.8, 12]} />
            <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={0.65} metalness={0.7} roughness={0.25} />
          </mesh>
          <mesh position={[0, 1.4, 1.45]}>
            <cylinderGeometry args={[0.075, 0.095, 5.8, 12]} />
            <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={0.65} metalness={0.7} roughness={0.25} />
          </mesh>
          <mesh position={[0, 4.3, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.075, 0.075, 2.9, 12]} />
            <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.85} metalness={0.7} roughness={0.2} />
          </mesh>
          <mesh position={[0, 4.55, -0.75]}>
            <sphereGeometry args={[0.14, 16, 16]} />
            <meshBasicMaterial color="#fde68a" />
          </mesh>
          <mesh position={[0, 4.55, 0.75]}>
            <sphereGeometry args={[0.14, 16, 16]} />
            <meshBasicMaterial color="#fde68a" />
          </mesh>
        </group>
      ))}

      {/* Expanding Shockwave Rings */}
      {Array.from({ length: MAX_SHOCKWAVES }).map((_, idx) => (
        <mesh
          key={`shockwave-${idx}`}
          ref={(el) => {
            shockwaveMeshRefs.current[idx] = el
          }}
          visible={false}
          frustumCulled={false}
        >
          <torusGeometry args={[0.6, 0.05, 10, 36]} />
          <meshBasicMaterial
            ref={(el) => {
              shockwaveMatRefs.current[idx] = el
            }}
            color="#22d3ee"
            transparent
            opacity={0.8}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* 3D Speed Energy Trail Ribbon */}
      <mesh geometry={geometries.trail} frustumCulled={false}>
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.82}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Pooled Impact & Boost Sparks */}
      <instancedMesh ref={sparksRef} args={[undefined, undefined, MAX_SPARKS]} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Gleaming Liquid-Chrome Sphere */}
      <group ref={sphereGroupRef}>
        <group ref={sphereRollRef}>
          <mesh>
            <sphereGeometry args={[SPHERE_RADIUS, 40, 40]} />
            <meshStandardMaterial
              ref={sphereCoreMatRef}
              color={loadout.skin.sphereColor}
              metalness={loadout.skin.metalness}
              roughness={loadout.skin.roughness}
              envMapIntensity={1.45}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[SPHERE_RADIUS + 0.004, 0.016, 12, 48]} />
            <meshBasicMaterial ref={sphereHaloMatRef} color={loadout.skin.ringPrimary} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[SPHERE_RADIUS + 0.004, 0.015, 12, 48]} />
            <meshBasicMaterial ref={sphereRing2MatRef} color={loadout.skin.ringSecondary} transparent opacity={0.85} />
          </mesh>
        </group>

        <mesh ref={auraRingRef} visible={false}>
          <torusGeometry args={[SPHERE_RADIUS + 0.24, 0.025, 10, 40]} />
          <meshBasicMaterial
            ref={auraRingMatRef}
            color="#34d399"
            transparent
            opacity={0.5}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
    </>
  )
}
