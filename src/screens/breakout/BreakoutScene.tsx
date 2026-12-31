import React, { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import {
  ARENA_CONSTANTS,
  createInitialBreakoutState,
  stepBreakoutPhysics,
  type BreakoutEvent,
  type BreakoutState,
} from './breakoutEngine'
import {
  BREAKOUT_POWERUPS,
  type BreakoutRunLoadout,
  type SportThemeId,
} from './breakoutStore'
import { stadiumAudio } from './breakoutAudio'

export interface BreakoutHudSnapshot {
  score: number
  stage: number
  stageName: string
  combo: number
  lives: number
  maxLives: number
  bricksRemaining: number
  activeBalls: number
  fireballTimer: number
  wideTimer: number
  catchTimer: number
  laserTimer: number
  shieldActive: boolean
  smashReady: boolean
  hasStuckBall: boolean
  damageFlash: boolean
}

export interface BreakoutRunSummary {
  finalScore: number
  stageReached: number
  bricksBroken: number
  maxCombo: number
  powerupsCaught: number
  powerSmashes: number
}

export interface BreakoutControlsRef {
  pointerX: number | null // direct world X from pointer/slider
  moveDir: number // -1, 0, +1 keyboard
  smashQueued: boolean
}

export interface BreakoutSceneProps {
  isPlaying: boolean
  isPaused: boolean
  isGameOver: boolean
  runId: number
  loadout: BreakoutRunLoadout
  controlsRef: React.MutableRefObject<BreakoutControlsRef>
  reducedMotion: boolean
  onHudUpdate: (hud: BreakoutHudSnapshot) => void
  onFeedback: (text: string, color: string) => void
  onGameOver: (summary: BreakoutRunSummary) => void
}

const MAX_BRICKS = 64
const MAX_BUMPERS = 4
const MAX_BALLS = 6
const MAX_POWERUPS = 6
const MAX_LASERS = 16
const MAX_SHARDS = 128
const MAX_SHOCKWAVES = 6
const TRAIL_LEN = 16

const damp = (cur: number, target: number, lambda: number, dt: number) =>
  THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-lambda * dt))

/** PMREM Championship Night Stadium Floodlight Reflection Environment */
function useStadiumEnvironment(): THREE.Texture | null {
  const gl = useThree((s) => s.gl)

  const envTarget = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    const bg = ctx.createLinearGradient(0, 0, 0, 256)
    bg.addColorStop(0.0, '#040814')
    bg.addColorStop(0.24, '#0f1e3d')
    bg.addColorStop(0.46, '#38bdf8')
    bg.addColorStop(0.5, '#ffffff')
    bg.addColorStop(0.55, '#94a3b8')
    bg.addColorStop(0.75, '#1e293b')
    bg.addColorStop(1.0, '#050811')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 512, 256)

    // 4 Blazing Overhead Stadium Floodlight Banks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)'
    ctx.fillRect(36, 18, 92, 28)
    ctx.fillRect(160, 14, 92, 26)
    ctx.fillRect(284, 14, 92, 26)
    ctx.fillRect(398, 18, 86, 28)

    // Warm/cool stadium bowl rim lights
    ctx.fillStyle = 'rgba(251, 191, 36, 0.72)'
    ctx.fillRect(48, 72, 160, 14)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.78)'
    ctx.fillRect(290, 72, 170, 14)

    const tex = new THREE.CanvasTexture(canvas)
    tex.mapping = THREE.EquirectangularReflectionMapping
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true

    const pmrem = new THREE.PMREMGenerator(gl)
    pmrem.compileEquirectangularShader()
    const target = pmrem.fromEquirectangular(tex)
    pmrem.dispose()
    tex.dispose()
    return target
  }, [gl])

  useEffect(() => {
    return () => {
      envTarget?.dispose()
    }
  }, [envTarget])

  return envTarget?.texture ?? null
}

/** Procedural Photorealistic Playing Surfaces for all 4 Sports + LED Perimeter Board + Brick Gloss */
function useSportsTextures(sport: SportThemeId) {
  const bundle = useMemo(() => {
    // 1. Arena Playing Surface (512×768)
    const fCanvas = document.createElement('canvas')
    fCanvas.width = 512
    fCanvas.height = 768
    const ctx = fCanvas.getContext('2d')!

    if (sport === 'soccer') {
      // Mowed Championship Stadium Turf Stripes
      const stripes = 12
      const sh = 768 / stripes
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#157a3c' : '#116632'
        ctx.fillRect(0, i * sh, 512, sh)
      }
      // Micro turf grain
      for (let i = 0; i < 3600; i++) {
        const gx = (i * 97) % 512
        const gy = (i * 193 + Math.floor(i / 8) * 13) % 768
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)'
        ctx.fillRect(gx, gy, 2, 3)
      }
      // Crisp Chalk Pitch Markings
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)'
      ctx.lineWidth = 5
      ctx.strokeRect(22, 22, 468, 724)
      // Halfway line & center circle
      ctx.beginPath()
      ctx.moveTo(22, 392)
      ctx.lineTo(490, 392)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(256, 392, 72, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#f8fafc'
      ctx.beginPath()
      ctx.arc(256, 392, 6, 0, Math.PI * 2)
      ctx.fill()
      // Top & Bottom Penalty Boxes + D-arcs
      ctx.strokeRect(112, 22, 288, 124)
      ctx.strokeRect(178, 22, 156, 48)
      ctx.beginPath()
      ctx.arc(256, 124, 58, 0.14 * Math.PI, 0.86 * Math.PI)
      ctx.stroke()

      ctx.strokeRect(112, 622, 288, 124)
      ctx.strokeRect(178, 698, 156, 48)
      ctx.beginPath()
      ctx.arc(256, 644, 58, 1.14 * Math.PI, 1.86 * Math.PI)
      ctx.stroke()
    } else if (sport === 'basketball') {
      // Varnished Pro Maple Hardwood Planks
      const cols = 16
      const pw = 512 / cols
      const tones = ['#c88b4b', '#b87a3d', '#d39757', '#ae7035', '#c38446', '#ce904f']
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 12; r++) {
          const offset = (c % 2) * 32
          const y = r * 68 - offset
          ctx.fillStyle = tones[(c * 3 + r * 5) % tones.length]
          ctx.fillRect(c * pw, y, pw, 68)
          ctx.strokeStyle = 'rgba(66, 32, 6, 0.22)'
          ctx.lineWidth = 1
          ctx.strokeRect(c * pw, y, pw, 68)
        }
      }
      // Subtle warm center arena varnish glow
      const vGrad = ctx.createRadialGradient(256, 384, 40, 256, 384, 420)
      vGrad.addColorStop(0, 'rgba(255, 237, 213, 0.18)')
      vGrad.addColorStop(1, 'rgba(15, 23, 42, 0.28)')
      ctx.fillStyle = vGrad
      ctx.fillRect(0, 0, 512, 768)

      // Painted Pro Keys & Court Lines
      ctx.fillStyle = 'rgba(194, 65, 12, 0.72)'
      ctx.fillRect(172, 24, 168, 185)
      ctx.fillRect(172, 559, 168, 185)

      // Center Court Logo
      ctx.fillStyle = 'rgba(30, 58, 138, 0.65)'
      ctx.beginPath()
      ctx.arc(256, 384, 68, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = '#fef3c7'
      ctx.lineWidth = 5
      ctx.strokeRect(20, 24, 472, 720)
      ctx.beginPath()
      ctx.moveTo(20, 384)
      ctx.lineTo(492, 384)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(256, 384, 68, 0, Math.PI * 2)
      ctx.stroke()

      // Top & Bottom 3-point arcs + Free-throw circles
      ctx.strokeRect(172, 24, 168, 185)
      ctx.beginPath()
      ctx.arc(256, 209, 58, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(256, 70, 205, 0.08 * Math.PI, 0.92 * Math.PI)
      ctx.stroke()

      ctx.strokeRect(172, 559, 168, 185)
      ctx.beginPath()
      ctx.arc(256, 559, 58, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(256, 698, 205, 1.08 * Math.PI, 1.92 * Math.PI)
      ctx.stroke()
    } else if (sport === 'tennis') {
      // Championship US Open Emerald Outer Apron + Royal Blue Cushioned Hard Court
      ctx.fillStyle = '#065f46'
      ctx.fillRect(0, 0, 512, 768)
      ctx.fillStyle = '#1d4ed8'
      ctx.fillRect(46, 48, 420, 672)

      // Subtle gritty acrylic surface micro-noise
      for (let i = 0; i < 3200; i++) {
        const gx = (i * 83) % 512
        const gy = (i * 157 + Math.floor(i / 6) * 17) % 768
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)'
        ctx.fillRect(gx, gy, 2, 2)
      }

      // Crisp White Grand Slam Lines
      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 5
      ctx.strokeRect(46, 48, 420, 672)
      // Singles sidelines
      ctx.beginPath()
      ctx.moveTo(96, 48)
      ctx.lineTo(96, 720)
      ctx.moveTo(416, 48)
      ctx.lineTo(416, 720)
      // Service lines
      ctx.moveTo(96, 204)
      ctx.lineTo(416, 204)
      ctx.moveTo(96, 564)
      ctx.lineTo(416, 564)
      // Center service line
      ctx.moveTo(256, 204)
      ctx.lineTo(256, 564)
      ctx.stroke()

      // Center Net Shadow & Tape Line
      ctx.fillStyle = 'rgba(2, 6, 23, 0.25)'
      ctx.fillRect(36, 380, 440, 12)
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)'
      ctx.setLineDash([8, 6])
      ctx.beginPath()
      ctx.moveTo(36, 384)
      ctx.lineTo(476, 384)
      ctx.stroke()
      ctx.setLineDash([])
    } else {
      // Pro Ice Hockey Rink (Glossy Resurfaced Ice + Painted Zone Markings Underneath)
      const iGrad = ctx.createLinearGradient(0, 0, 512, 768)
      iGrad.addColorStop(0, '#cfe8f7')
      iGrad.addColorStop(0.5, '#e2f1fc')
      iGrad.addColorStop(1, '#c3dff2')
      ctx.fillStyle = iGrad
      ctx.fillRect(0, 0, 512, 768)

      // Faint realistic skate blade carve arcs
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
      ctx.lineWidth = 1.2
      for (let i = 0; i < 65; i++) {
        const cx = (i * 79) % 512
        const cy = (i * 131) % 768
        ctx.beginPath()
        ctx.arc(cx, cy, 24 + (i % 38), (i % 6) * 0.5, (i % 6) * 0.5 + 1.1)
        ctx.stroke()
      }

      // Red Center Line & Goal Lines
      ctx.fillStyle = 'rgba(220, 38, 38, 0.72)'
      ctx.fillRect(0, 380, 512, 10)
      ctx.fillRect(0, 58, 512, 5)
      ctx.fillRect(0, 705, 512, 5)

      // Blue Zone Lines
      ctx.fillStyle = 'rgba(37, 99, 235, 0.75)'
      ctx.fillRect(0, 242, 512, 10)
      ctx.fillRect(0, 516, 512, 10)

      // Center Faceoff Circle
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.78)'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(256, 385, 64, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(37, 99, 235, 0.85)'
      ctx.beginPath()
      ctx.arc(256, 385, 9, 0, Math.PI * 2)
      ctx.fill()

      // 4 Zone Faceoff Circles (Red)
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.65)'
      ctx.lineWidth = 4
      const dots = [
        [124, 146],
        [388, 146],
        [124, 620],
        [388, 620],
      ]
      for (const [dx, dy] of dots) {
        ctx.beginPath()
        ctx.arc(dx, dy, 46, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(220, 38, 38, 0.85)'
        ctx.beginPath()
        ctx.arc(dx, dy, 7, 0, Math.PI * 2)
        ctx.fill()
      }

      // Blue Goal Creases
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)'
      ctx.beginPath()
      ctx.arc(256, 705, 42, Math.PI, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    const floorTex = new THREE.CanvasTexture(fCanvas)
    floorTex.colorSpace = THREE.SRGBColorSpace
    floorTex.anisotropy = 8

    // 2. Realistic 3D Sports Ball / Puck Texture (512×256 equirectangular)
    const bCanvas = document.createElement('canvas')
    bCanvas.width = 512
    bCanvas.height = 256
    const bCtx = bCanvas.getContext('2d')!

    if (sport === 'soccer') {
      // Iconic Stitched Match Soccer Ball (White hexagons + Black pentagons + seam shade)
      bCtx.fillStyle = '#f8fafc'
      bCtx.fillRect(0, 0, 512, 256)
      // Subtle hex grid seams
      bCtx.strokeStyle = 'rgba(15, 23, 42, 0.35)'
      bCtx.lineWidth = 2.5
      const drawPoly = (cx: number, cy: number, rad: number, sides: number, fill?: string) => {
        bCtx.beginPath()
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2 - Math.PI / 2
          const px = cx + Math.cos(a) * rad
          const py = cy + Math.sin(a) * rad
          if (k === 0) bCtx.moveTo(px, py)
          else bCtx.lineTo(px, py)
        }
        bCtx.closePath()
        if (fill) {
          bCtx.fillStyle = fill
          bCtx.fill()
        }
        bCtx.stroke()
      }
      // Classic staggered black pentagons
      const pentas = [
        [64, 68],
        [192, 68],
        [320, 68],
        [448, 68],
        [0, 128],
        [128, 128],
        [256, 128],
        [384, 128],
        [512, 128],
        [64, 188],
        [192, 188],
        [320, 188],
        [448, 188],
      ]
      for (const [px, py] of pentas) {
        drawPoly(px, py, 34, 6)
        drawPoly(px, py, 20, 5, '#0f172a')
      }
      // Accent pro match stripes
      bCtx.strokeStyle = 'rgba(16, 185, 129, 0.7)'
      bCtx.lineWidth = 3
      bCtx.strokeRect(0, 126, 512, 4)
    } else if (sport === 'basketball') {
      // Pebbled Leather Basketball + Deep Black Channel Seams
      bCtx.fillStyle = '#ea580c'
      bCtx.fillRect(0, 0, 512, 256)
      for (let i = 0; i < 4200; i++) {
        const px = (i * 67) % 512
        const py = (i * 113 + Math.floor(i / 6) * 11) % 256
        bCtx.fillStyle = i % 2 === 0 ? 'rgba(255, 180, 100, 0.16)' : 'rgba(67, 20, 7, 0.24)'
        bCtx.fillRect(px, py, 2, 2)
      }
      bCtx.strokeStyle = '#18181b'
      bCtx.lineWidth = 8
      // Equatorial & meridian seams
      bCtx.beginPath()
      bCtx.moveTo(0, 128)
      bCtx.lineTo(512, 128)
      bCtx.moveTo(128, 0)
      bCtx.lineTo(128, 256)
      bCtx.moveTo(384, 0)
      bCtx.lineTo(384, 256)
      bCtx.stroke()
      // Curved side ribs
      bCtx.lineWidth = 7
      bCtx.beginPath()
      bCtx.arc(256, 128, 92, -0.7, 0.7)
      bCtx.stroke()
      bCtx.beginPath()
      bCtx.arc(256, 128, 92, Math.PI - 0.7, Math.PI + 0.7)
      bCtx.stroke()
    } else if (sport === 'tennis') {
      // Optic Yellow Fuzzy Felt Tennis Ball + Curved White Rubber Seam
      bCtx.fillStyle = '#bef264'
      bCtx.fillRect(0, 0, 512, 256)
      for (let i = 0; i < 4000; i++) {
        const px = (i * 53) % 512
        const py = (i * 97 + Math.floor(i / 5) * 9) % 256
        bCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(77, 124, 15, 0.18)'
        bCtx.fillRect(px, py, 2, 2)
      }
      bCtx.strokeStyle = '#ffffff'
      bCtx.lineWidth = 10
      bCtx.beginPath()
      for (let x = 0; x <= 512; x += 4) {
        const y = 128 + Math.sin((x / 512) * Math.PI * 4) * 52
        if (x === 0) bCtx.moveTo(x, y)
        else bCtx.lineTo(x, y)
      }
      bCtx.stroke()
    } else {
      // Pro Vulcanized Hockey Puck Top Face Emblem
      bCanvas.width = 256
      bCanvas.height = 256
      bCtx.fillStyle = '#111318'
      bCtx.fillRect(0, 0, 256, 256)
      bCtx.strokeStyle = '#38bdf8'
      bCtx.lineWidth = 8
      bCtx.beginPath()
      bCtx.arc(128, 128, 98, 0, Math.PI * 2)
      bCtx.stroke()
      bCtx.strokeStyle = '#e11d48'
      bCtx.lineWidth = 4
      bCtx.beginPath()
      bCtx.arc(128, 128, 78, 0, Math.PI * 2)
      bCtx.stroke()
      bCtx.fillStyle = '#e2e8f0'
      bCtx.font = '900 28px "Share Tech Mono", monospace'
      bCtx.textAlign = 'center'
      bCtx.textBaseline = 'middle'
      bCtx.fillText('PRO', 128, 114)
      bCtx.font = '800 18px "Share Tech Mono", monospace'
      bCtx.fillStyle = '#38bdf8'
      bCtx.fillText('OFFICIAL', 128, 146)
    }

    const ballTex = new THREE.CanvasTexture(bCanvas)
    ballTex.colorSpace = THREE.SRGBColorSpace
    ballTex.anisotropy = 8

    // 3. Perimeter Stadium Digital LED Banner Texture
    const adCanvas = document.createElement('canvas')
    adCanvas.width = 512
    adCanvas.height = 64
    const aCtx = adCanvas.getContext('2d')!
    aCtx.fillStyle = '#070b16'
    aCtx.fillRect(0, 0, 512, 64)
    const accent =
      sport === 'soccer'
        ? '#10b981'
        : sport === 'basketball'
          ? '#f97316'
          : sport === 'tennis'
            ? '#a3e635'
            : '#38bdf8'
    aCtx.fillStyle = accent
    aCtx.fillRect(0, 0, 512, 6)
    aCtx.fillRect(0, 58, 512, 6)
    aCtx.fillStyle = '#f8fafc'
    aCtx.font = '900 24px "Share Tech Mono", monospace'
    aCtx.textBaseline = 'middle'
    aCtx.fillText('REACTOR PRO  •  CHAMPIONSHIP ARENA  •', 14, 34)
    const adTex = new THREE.CanvasTexture(adCanvas)
    adTex.wrapS = THREE.RepeatWrapping
    adTex.repeat.set(3, 1)
    adTex.colorSpace = THREE.SRGBColorSpace

    // 4. Beveled Stadium Brick Top Texture (gives crisp 3D glossy tile sheen + subtle panel lines)
    const brCanvas = document.createElement('canvas')
    brCanvas.width = 128
    brCanvas.height = 64
    const brCtx = brCanvas.getContext('2d')!
    brCtx.fillStyle = '#ffffff'
    brCtx.fillRect(0, 0, 128, 64)
    const brGrad = brCtx.createLinearGradient(0, 0, 0, 64)
    brGrad.addColorStop(0, 'rgba(255,255,255,0.45)')
    brGrad.addColorStop(0.5, 'rgba(255,255,255,0.0)')
    brGrad.addColorStop(1, 'rgba(0,0,0,0.28)')
    brCtx.fillStyle = brGrad
    brCtx.fillRect(0, 0, 128, 64)
    brCtx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
    brCtx.lineWidth = 6
    brCtx.strokeRect(3, 3, 122, 58)
    brCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
    brCtx.lineWidth = 2
    brCtx.strokeRect(9, 9, 110, 46)
    const brickTex = new THREE.CanvasTexture(brCanvas)
    brickTex.colorSpace = THREE.SRGBColorSpace

    return { floorTex, ballTex, adTex, brickTex }
  }, [sport])

  useEffect(() => {
    return () => {
      bundle.floorTex.dispose()
      bundle.ballTex.dispose()
      bundle.adTex.dispose()
      bundle.brickTex.dispose()
    }
  }, [bundle])

  return bundle
}

function createTrailGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry()
  const positions = new Float32Array(TRAIL_LEN * 2 * 3)
  const colors = new Float32Array(TRAIL_LEN * 2 * 3)
  const indices = new Uint16Array((TRAIL_LEN - 1) * 6)
  let ptr = 0
  for (let i = 0; i < TRAIL_LEN - 1; i++) {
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
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50)
  return geom
}

interface ShardParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  life: number
  maxLife: number
  size: number
  color: THREE.Color
}

interface Shockwave {
  active: boolean
  x: number
  z: number
  age: number
  duration: number
  maxScale: number
  color: THREE.Color
}

function buildHud(s: BreakoutState): BreakoutHudSnapshot {
  return {
    score: Math.floor(s.score),
    stage: s.stage,
    stageName: s.stageName,
    combo: s.combo,
    lives: s.lives,
    maxLives: s.maxLives,
    bricksRemaining: s.bricksRemaining,
    activeBalls: s.balls.length,
    fireballTimer: s.fireballTimer,
    wideTimer: s.wideTimer,
    catchTimer: s.catchTimer,
    laserTimer: s.laserTimer,
    shieldActive: s.shieldActive,
    smashReady: s.smashCooldown <= 0,
    hasStuckBall: s.balls.some((b) => b.stuckToPaddle),
    damageFlash: s.damageFlashTimer > 0.15,
  }
}

export const BreakoutScene: React.FC<BreakoutSceneProps> = ({
  isPlaying,
  isPaused,
  isGameOver,
  runId,
  loadout,
  controlsRef,
  reducedMotion,
  onHudUpdate,
  onFeedback,
  onGameOver,
}) => {
  const envTexture = useStadiumEnvironment()
  const textures = useSportsTextures(loadout.sport.id)
  const { camera, size } = useThree()

  const loadoutRef = useRef(loadout)
  useEffect(() => {
    loadoutRef.current = loadout
    physicsRef.current.loadout = loadout
  }, [loadout])

  const physicsRef = useRef<BreakoutState>(createInitialBreakoutState(loadout, 1))
  const accumRef = useRef(0)
  const hudTimerRef = useRef(0)
  const elapsedRef = useRef(0)
  const shakeRef = useRef(0)
  const eventsScratchRef = useRef<BreakoutEvent[]>([])

  // Scene refs
  const bricksMeshRef = useRef<THREE.InstancedMesh>(null)
  const bumpersMeshRef = useRef<THREE.InstancedMesh>(null)
  const shardsMeshRef = useRef<THREE.InstancedMesh>(null)
  const lasersMeshRef = useRef<THREE.InstancedMesh>(null)

  const paddleGroupRef = useRef<THREE.Group>(null)
  const paddleBodyRef = useRef<THREE.Group>(null)
  const paddleAccentMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const laserPodLRef = useRef<THREE.Mesh>(null)
  const laserPodRRef = useRef<THREE.Mesh>(null)
  const shieldMeshRef = useRef<THREE.Mesh>(null)
  const shieldMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const followLightRef = useRef<THREE.PointLight>(null)

  const ballGroupRefs = useRef<(THREE.Group | null)[]>([])
  const ballMeshRefs = useRef<(THREE.Mesh | null)[]>([])
  const ballMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const ballGlowRefs = useRef<(THREE.Mesh | null)[]>([])
  const ballGlowMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])

  const powerupGroupRefs = useRef<(THREE.Group | null)[]>([])
  const powerupCoreMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const powerupRingMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])

  const shockwaveMeshRefs = useRef<(THREE.Mesh | null)[]>([])
  const shockwaveMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])

  const trailGeoms = useMemo(() => Array.from({ length: MAX_BALLS }, () => createTrailGeometry()), [])
  useEffect(() => {
    return () => {
      trailGeoms.forEach((g) => g.dispose())
    }
  }, [trailGeoms])

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const zeroMat = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), [])
  const scratchColor = useMemo(() => new THREE.Color(), [])
  const rollAxis = useMemo(() => new THREE.Vector3(), [])
  const rollQuat = useMemo(() => new THREE.Quaternion(), [])

  // Precomputed stadium crowd light points (deterministic pure render)
  const crowdLightsGeom = useMemo(() => {
    const count = 180
    const geom = new THREE.BufferGeometry()
    const pos = new Float32Array(count * 3)
    const cols = new Float32Array(count * 3)
    const c = new THREE.Color()
    const palette = ['#fef08a', '#38bdf8', '#f8fafc', '#fb923c', '#34d399']
    for (let i = 0; i < count; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453
      const s2 = Math.sin(i * 78.233 + 3.1) * 43758.5453
      const r1 = s1 - Math.floor(s1)
      const r2 = s2 - Math.floor(s2)
      const side = i % 3
      if (side === 0) {
        pos[i * 3 + 0] = (r1 - 0.5) * 18.5
        pos[i * 3 + 1] = 1.4 + r2 * 3.8
        pos[i * 3 + 2] = -9.6 - r2 * 2.8
      } else if (side === 1) {
        pos[i * 3 + 0] = -7.6 - r2 * 2.4
        pos[i * 3 + 1] = 1.2 + r2 * 3.4
        pos[i * 3 + 2] = -8.5 + r1 * 16.5
      } else {
        pos[i * 3 + 0] = 7.6 + r2 * 2.4
        pos[i * 3 + 1] = 1.2 + r2 * 3.4
        pos[i * 3 + 2] = -8.5 + r1 * 16.5
      }
      c.set(palette[i % palette.length])
      cols[i * 3 + 0] = c.r
      cols[i * 3 + 1] = c.g
      cols[i * 3 + 2] = c.b
    }
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geom.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    return geom
  }, [])
  useEffect(() => {
    return () => {
      crowdLightsGeom.dispose()
    }
  }, [crowdLightsGeom])

  const shardsPoolRef = useRef<ShardParticle[]>(
    Array.from({ length: MAX_SHARDS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      life: 0,
      maxLife: 0.5,
      size: 0.14,
      color: new THREE.Color('#38bdf8'),
    }))
  )

  const shockwavesRef = useRef<Shockwave[]>(
    Array.from({ length: MAX_SHOCKWAVES }, () => ({
      active: false,
      x: 0,
      z: 0,
      age: 0,
      duration: 0.4,
      maxScale: 2.6,
      color: new THREE.Color('#fbbf24'),
    }))
  )

  const spawnShards = (x: number, z: number, colorHex: string, count: number, speed = 1.0) => {
    const pool = shardsPoolRef.current
    let spawned = 0
    for (let i = 0; i < pool.length && spawned < count; i++) {
      const p = pool[i]
      if (!p.active) {
        p.active = true
        p.x = x + (Math.random() - 0.5) * 0.55
        p.y = 0.32 + Math.random() * 0.25
        p.z = z + (Math.random() - 0.5) * 0.32
        const ang = Math.random() * Math.PI * 2
        const spd = (1.8 + Math.random() * 4.8) * speed
        p.vx = Math.cos(ang) * spd
        p.vy = (2.8 + Math.random() * 4.2) * speed
        p.vz = Math.sin(ang) * spd
        p.rx = Math.random() * 6
        p.ry = Math.random() * 6
        p.maxLife = 0.38 + Math.random() * 0.42
        p.life = p.maxLife
        p.size = 0.08 + Math.random() * 0.13
        p.color.set(colorHex)
        spawned++
      }
    }
  }

  const spawnShockwave = (x: number, z: number, colorHex: string, maxScale = 2.6) => {
    const pool = shockwavesRef.current
    let slot = pool.find((s) => !s.active)
    if (!slot) {
      slot = pool.reduce((old, curr) => (curr.age > old.age ? curr : old), pool[0])
    }
    slot.active = true
    slot.x = x
    slot.z = z
    slot.age = 0
    slot.duration = 0.38
    slot.maxScale = maxScale
    slot.color.set(colorHex)
  }

  // Reset run cleanly when runId changes
  useEffect(() => {
    const fresh = createInitialBreakoutState(loadoutRef.current, 1)
    physicsRef.current = fresh
    accumRef.current = 0
    hudTimerRef.current = 0
    shakeRef.current = 0

    for (const p of shardsPoolRef.current) p.active = false
    for (const sw of shockwavesRef.current) sw.active = false

    const initColor = new THREE.Color('#38bdf8')
    if (shardsMeshRef.current) {
      for (let i = 0; i < MAX_SHARDS; i++) {
        shardsMeshRef.current.setMatrixAt(i, zeroMat)
        shardsMeshRef.current.setColorAt(i, initColor)
      }
      shardsMeshRef.current.instanceMatrix.needsUpdate = true
      if (shardsMeshRef.current.instanceColor) shardsMeshRef.current.instanceColor.needsUpdate = true
    }
    if (lasersMeshRef.current) {
      for (let i = 0; i < MAX_LASERS; i++) lasersMeshRef.current.setMatrixAt(i, zeroMat)
      lasersMeshRef.current.instanceMatrix.needsUpdate = true
    }
    if (bumpersMeshRef.current) {
      for (let i = 0; i < MAX_BUMPERS; i++) bumpersMeshRef.current.setMatrixAt(i, zeroMat)
      bumpersMeshRef.current.instanceMatrix.needsUpdate = true
    }

    onHudUpdate(buildHud(fresh))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId])

  // Pointer interaction on invisible court plane (exact 3D perspective paddle aiming!)
  const handleCourtPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isPlaying || isPaused || isGameOver) return
    controlsRef.current.pointerX = e.point.x
  }

  const handleCourtPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!isPlaying || isPaused || isGameOver) return
    controlsRef.current.pointerX = e.point.x
    // Tapping the court when a ball is stuck serves it cleanly!
    if (physicsRef.current.balls.some((b) => b.stuckToPaddle)) {
      controlsRef.current.smashQueued = true
    }
  }

  useFrame((_rootState, rawDelta) => {
    const dt = Math.min(rawDelta, ARENA_CONSTANTS.MAX_FRAME_DT)
    elapsedRef.current += dt
    const t = elapsedRef.current
    const pState = physicsRef.current
    const sport = pState.loadout.sport
    const finish = pState.loadout.ballFinish

    // Gently scroll stadium perimeter LED ad boards!
    if (!reducedMotion) {
      textures.adTex.offset.x = (t * 0.08) % 1
    }

    // Step 120Hz sub-stepped Breakout physics
    if (isPlaying && !isPaused && !isGameOver) {
      accumRef.current += dt
      const events = eventsScratchRef.current
      events.length = 0

      let steps = 0
      while (accumRef.current >= ARENA_CONSTANTS.FIXED_DT && steps < 6) {
        const smash = controlsRef.current.smashQueued
        controlsRef.current.smashQueued = false

        stepBreakoutPhysics(
          pState,
          {
            targetPaddleX: controlsRef.current.pointerX,
            moveDir: controlsRef.current.moveDir,
            smashQueued: smash,
          },
          ARENA_CONSTANTS.FIXED_DT,
          events
        )
        accumRef.current -= ARENA_CONSTANTS.FIXED_DT
        steps++
      }

      // Process audio, sparks, shockwaves & HUD feedback events
      for (let i = 0; i < events.length; i++) {
        const ev = events[i]
        switch (ev.type) {
          case 'paddle-hit':
            stadiumAudio.playPaddleHit(sport.id, false)
            spawnShards(ev.x, ev.z, ev.color ?? sport.accentColor, 6, 0.7)
            break
          case 'power-smash':
            stadiumAudio.playPaddleHit(sport.id, true)
            spawnShards(ev.x, ev.z, '#fbbf24', 18, 1.35)
            spawnShockwave(ev.x, ev.z, '#fbbf24', 2.8)
            shakeRef.current = Math.max(shakeRef.current, 0.22)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'wall-bounce':
            stadiumAudio.playWallBounce()
            spawnShards(ev.x, ev.z, sport.wallTrimColor, 4, 0.5)
            break
          case 'brick-hit':
            stadiumAudio.playArmorClang()
            spawnShards(ev.x, ev.z, '#e2e8f0', 8, 0.85)
            shakeRef.current = Math.max(shakeRef.current, 0.08)
            break
          case 'brick-break':
            stadiumAudio.playBrickBreak(ev.combo ?? 1, Boolean(ev.isGold))
            spawnShards(ev.x, ev.z, ev.color ?? '#38bdf8', ev.isGold ? 20 : 12, ev.isGold ? 1.25 : 1.0)
            if (ev.isGold) spawnShockwave(ev.x, ev.z, '#fbbf24', 2.2)
            shakeRef.current = Math.max(shakeRef.current, ev.isGold ? 0.16 : 0.07)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'explosion':
            stadiumAudio.playExplosion()
            spawnShards(ev.x, ev.z, '#f97316', 28, 1.6)
            spawnShards(ev.x, ev.z, '#fde047', 16, 1.3)
            spawnShockwave(ev.x, ev.z, '#f97316', 4.2)
            shakeRef.current = Math.max(shakeRef.current, 0.36)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'bumper-clang':
            stadiumAudio.playArmorClang()
            spawnShards(ev.x, ev.z, '#f8fafc', 10, 0.9)
            break
          case 'powerup-catch':
            stadiumAudio.playPowerup()
            spawnShards(ev.x, ev.z, ev.color ?? '#38bdf8', 16, 1.1)
            spawnShockwave(ev.x, ev.z, ev.color ?? '#38bdf8', 2.4)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'laser-fire':
            stadiumAudio.playLaser()
            break
          case 'shield-save':
            stadiumAudio.playPowerup()
            spawnShards(ev.x, ev.z, '#fbbf24', 18, 1.1)
            spawnShockwave(ev.x, ev.z, '#fbbf24', 3.0)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'life-lost':
            stadiumAudio.playLifeLost()
            spawnShockwave(ev.x, ev.z, '#fb7185', 3.2)
            shakeRef.current = Math.max(shakeRef.current, 0.3)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'stage-clear':
            stadiumAudio.playStageClear()
            spawnShards(0, -3.2, '#fbbf24', 34, 1.55)
            spawnShockwave(0, -3.2, '#34d399', 5.0)
            shakeRef.current = Math.max(shakeRef.current, 0.28)
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'game-over':
            stadiumAudio.playLifeLost()
            onHudUpdate(buildHud(pState))
            onGameOver({
              finalScore: Math.floor(pState.score),
              stageReached: pState.stage,
              bricksBroken: pState.bricksBroken,
              maxCombo: pState.maxCombo,
              powerupsCaught: pState.powerupsCaught,
              powerSmashes: pState.powerSmashes,
            })
            return
        }
      }

      hudTimerRef.current += dt
      if (hudTimerRef.current >= 0.065) {
        hudTimerRef.current = 0
        onHudUpdate(buildHud(pState))
      }
    }

    // =========================================================================
    // Adaptive Broadcast Stadium Camera (automatically fits desktop & portrait!)
    // =========================================================================
    const aspect = size.width / Math.max(1, size.height)
    const portraitDist = aspect < 0.95 ? THREE.MathUtils.clamp(1.14 / Math.max(0.5, aspect), 1.0, 1.65) : 1.0
    const followX = isPlaying ? pState.paddleX * 0.14 : reducedMotion ? 0 : Math.sin(t * 0.35) * 0.7
    const targetCamX = followX
    const targetCamY = 14.4 * portraitDist
    const targetCamZ = 11.4 * portraitDist

    shakeRef.current *= Math.exp(-12 * dt)
    const sh = reducedMotion ? 0 : shakeRef.current
    const sx = sh > 0.005 ? (Math.random() - 0.5) * sh : 0
    const sy = sh > 0.005 ? (Math.random() - 0.5) * sh : 0

    camera.position.x = damp(camera.position.x, targetCamX, 6, dt) + sx
    camera.position.y = damp(camera.position.y, targetCamY, 6, dt) + sy
    camera.position.z = damp(camera.position.z, targetCamZ, 6, dt)
    camera.lookAt(followX * 0.35, 0, -0.25)

    // =========================================================================
    // Update Instanced 3D Bricks (with hit punch, pyro pulse & damage shading!)
    // =========================================================================
    if (bricksMeshRef.current) {
      let i = 0
      for (; i < pState.bricks.length && i < MAX_BRICKS; i++) {
        const br = pState.bricks[i]
        if (!br.alive) {
          bricksMeshRef.current.setMatrixAt(i, zeroMat)
          continue
        }
        const punchY = br.hitFlash * 0.16
        const scalePulse = br.kind === 'explosive' ? 1 + Math.sin(t * 6.5 + br.id) * 0.035 : 1
        dummy.position.set(br.x, 0.23 + punchY, br.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(ARENA_CONSTANTS.BRICK_W * scalePulse, 0.44, ARENA_CONSTANTS.BRICK_D * scalePulse)
        dummy.updateMatrix()
        bricksMeshRef.current.setMatrixAt(i, dummy.matrix)

        if (br.hitFlash > 0.35) {
          scratchColor.set('#ffffff')
        } else if (br.kind === 'bumper') {
          scratchColor.set('#e2e8f0')
        } else if (br.kind === 'gold') {
          scratchColor.set(br.hp === 1 ? '#fde047' : br.hp === 2 ? '#f59e0b' : '#fbbf24')
        } else if (br.kind === 'explosive') {
          scratchColor.set(Math.sin(t * 8 + br.id) > 0 ? '#f97316' : '#ef4444')
        } else if (br.kind === 'armor') {
          // Cracked/dented armored bricks darken with a warm battle-scar tint after first hit
          scratchColor.set(br.hp < br.maxHp ? '#fb923c' : '#94a3b8')
        } else {
          scratchColor.set(sport.brickColors[br.colorIdx % 4])
        }
        bricksMeshRef.current.setColorAt(i, scratchColor)
      }
      for (; i < MAX_BRICKS; i++) {
        bricksMeshRef.current.setMatrixAt(i, zeroMat)
      }
      bricksMeshRef.current.instanceMatrix.needsUpdate = true
      if (bricksMeshRef.current.instanceColor) bricksMeshRef.current.instanceColor.needsUpdate = true
    }

    // Moving Stadium Goalie Bumpers
    if (bumpersMeshRef.current) {
      let bi = 0
      for (; bi < pState.bumpers.length && bi < MAX_BUMPERS; bi++) {
        const bm = pState.bumpers[bi]
        dummy.position.set(bm.x, 0.28, bm.z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(bm.halfW * 2, 0.42, bm.halfD * 2)
        dummy.updateMatrix()
        bumpersMeshRef.current.setMatrixAt(bi, dummy.matrix)
        scratchColor.set(bm.hitFlash > 0.2 ? '#ffffff' : '#e2e8f0')
        bumpersMeshRef.current.setColorAt(bi, scratchColor)
      }
      for (; bi < MAX_BUMPERS; bi++) {
        bumpersMeshRef.current.setMatrixAt(bi, zeroMat)
      }
      bumpersMeshRef.current.instanceMatrix.needsUpdate = true
      if (bumpersMeshRef.current.instanceColor) bumpersMeshRef.current.instanceColor.needsUpdate = true
    }

    // =========================================================================
    // Update 3D Sports Striker Paddle, Laser Pods & Holographic Goal Shield
    // =========================================================================
    const curPaddleZ = ARENA_CONSTANTS.PADDLE_Z + pState.paddleLungeZ
    if (paddleGroupRef.current && paddleBodyRef.current) {
      paddleGroupRef.current.position.set(pState.paddleX, 0.26, curPaddleZ)
      paddleGroupRef.current.rotation.z = THREE.MathUtils.clamp(-pState.paddleVelX * 0.014, -0.14, 0.14)
      paddleBodyRef.current.scale.set(pState.paddleHalfW, 1, 1)
    }
    if (paddleAccentMatRef.current) {
      const accentHex =
        pState.smashActiveTimer > 0
          ? '#fbbf24'
          : pState.catchTimer > 0
            ? '#c084fc'
            : pState.laserTimer > 0
              ? '#fb7185'
              : pState.wideTimer > 0
                ? '#34d399'
                : sport.accentColor
      paddleAccentMatRef.current.color.set(accentHex)
      paddleAccentMatRef.current.emissive.set(accentHex)
      paddleAccentMatRef.current.emissiveIntensity = pState.paddleHitFlash > 0.1 ? 2.4 : 1.15
    }
    if (laserPodLRef.current && laserPodRRef.current) {
      const showLasers = pState.laserTimer > 0
      laserPodLRef.current.visible = showLasers
      laserPodRRef.current.visible = showLasers
      laserPodLRef.current.position.set(-(pState.paddleHalfW - 0.14), 0.14, -0.22)
      laserPodRRef.current.position.set(pState.paddleHalfW - 0.14, 0.14, -0.22)
    }
    if (shieldMeshRef.current && shieldMatRef.current) {
      shieldMeshRef.current.visible = pState.shieldActive
      if (pState.shieldActive) {
        shieldMatRef.current.opacity = 0.52 + Math.sin(t * 7) * 0.16
      }
    }

    // =========================================================================
    // Update 3D Spinning Sports Balls / Pucks & Luminous Motion Trails
    // =========================================================================
    const isBlaze = pState.fireballTimer > 0
    for (let i = 0; i < MAX_BALLS; i++) {
      const group = ballGroupRefs.current[i]
      const mesh = ballMeshRefs.current[i]
      const mat = ballMatRefs.current[i]
      const glow = ballGlowRefs.current[i]
      const glowMat = ballGlowMatRefs.current[i]
      const b = pState.balls[i]
      const tGeom = trailGeoms[i]

      if (group && mesh && mat && b) {
        group.visible = true
        const yPos = sport.id === 'hockey' ? 0.11 : ARENA_CONSTANTS.BALL_RADIUS
        group.position.set(b.x, yPos, b.z)

        // Authentic 3D Rolling Physics!
        if (!b.stuckToPaddle) {
          if (sport.id === 'hockey') {
            mesh.rotation.y += (b.spin * 6 + 5) * dt
          } else {
            const spd = Math.hypot(b.vx, b.vz)
            if (spd > 0.05) {
              rollAxis.set(b.vz / spd, 0, -b.vx / spd).normalize()
              rollQuat.setFromAxisAngle(rollAxis, (spd * dt) / ARENA_CONSTANTS.BALL_RADIUS)
              mesh.quaternion.premultiply(rollQuat)
            }
          }
        } else {
          mesh.rotation.y += dt * 1.4
        }

        const isPower = b.powerShotTimer > 0
        if (isBlaze) {
          mat.color.set('#fb923c')
          mat.emissive.set('#ea580c')
          mat.emissiveIntensity = 1.6
          mat.metalness = 0.45
          mat.roughness = 0.2
        } else if (isPower) {
          mat.color.set('#fef08a')
          mat.emissive.set('#f59e0b')
          mat.emissiveIntensity = 1.15
          mat.metalness = 0.78
          mat.roughness = 0.14
        } else if (finish.prismatic) {
          scratchColor.setHSL((t * 0.35 + i * 0.2) % 1, 0.9, 0.66)
          mat.color.copy(scratchColor)
          mat.emissive.copy(scratchColor)
          mat.emissiveIntensity = 0.35
          mat.metalness = finish.metalness
          mat.roughness = finish.roughness
        } else {
          mat.color.set(finish.tintColor ?? '#ffffff')
          mat.emissive.set(finish.emissive)
          mat.emissiveIntensity = finish.emissiveIntensity
          mat.metalness = finish.metalness
          mat.roughness = finish.roughness
        }

        if (glow && glowMat) {
          glow.visible = isBlaze || isPower
          if (glow.visible) {
            glowMat.color.set(isBlaze ? '#f97316' : '#fbbf24')
            glow.scale.setScalar(1 + Math.sin(t * 14) * 0.12)
          }
        }

        // Update Ribbon Motion Trail on XZ Plane
        const posArr = (tGeom.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
        const colArr = (tGeom.getAttribute('color') as THREE.BufferAttribute).array as Float32Array
        const trailHex = isBlaze ? '#f97316' : isPower ? '#fbbf24' : sport.trailColor
        scratchColor.set(trailHex)
        const baseW = isBlaze ? 0.36 : isPower ? 0.3 : 0.22

        for (let k = 0; k < TRAIL_LEN; k++) {
          const frac = 1 - k / (TRAIL_LEN - 1)
          const pt = b.trail[k]
          const next = b.trail[Math.min(TRAIL_LEN - 1, k + 1)]
          let dx = pt.x - next.x
          let dz = pt.z - next.z
          const seg = Math.hypot(dx, dz)
          if (seg < 1e-4) {
            dx = 0
            dz = -1
          } else {
            dx /= seg
            dz /= seg
          }
          const perpX = -dz
          const perpZ = dx
          const hw = baseW * frac * frac
          const base = k * 6
          posArr[base + 0] = pt.x + perpX * hw
          posArr[base + 1] = yPos * 0.72
          posArr[base + 2] = pt.z + perpZ * hw
          posArr[base + 3] = pt.x - perpX * hw
          posArr[base + 4] = yPos * 0.72
          posArr[base + 5] = pt.z - perpZ * hw

          const fade = frac * frac * (isBlaze || isPower ? 0.95 : 0.65)
          colArr[base + 0] = scratchColor.r * fade
          colArr[base + 1] = scratchColor.g * fade
          colArr[base + 2] = scratchColor.b * fade
          colArr[base + 3] = scratchColor.r * fade
          colArr[base + 4] = scratchColor.g * fade
          colArr[base + 5] = scratchColor.b * fade
        }
        tGeom.getAttribute('position').needsUpdate = true
        tGeom.getAttribute('color').needsUpdate = true
      } else if (group) {
        group.visible = false
        const posArr = (tGeom.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
        posArr.fill(0)
        tGeom.getAttribute('position').needsUpdate = true
      }
    }

    // Dynamic stadium follow point light tracking lead ball
    if (followLightRef.current && pState.balls[0]) {
      const lead = pState.balls[0]
      followLightRef.current.position.set(lead.x, 2.2, lead.z)
      followLightRef.current.color.set(
        isBlaze ? '#f97316' : lead.powerShotTimer > 0 ? '#fbbf24' : sport.accentColor
      )
      followLightRef.current.intensity = isBlaze ? 3.2 : 1.85
    }

    // Update Falling 3D Powerup Capsules
    for (let i = 0; i < MAX_POWERUPS; i++) {
      const grp = powerupGroupRefs.current[i]
      const cMat = powerupCoreMatRefs.current[i]
      const rMat = powerupRingMatRefs.current[i]
      const pu = pState.powerups[i]
      if (grp && cMat && rMat && pu && pu.active) {
        const meta = BREAKOUT_POWERUPS[pu.kind]
        grp.visible = true
        grp.position.set(pu.x, 0.36 + Math.sin(t * 5 + pu.id) * 0.08, pu.z)
        grp.rotation.y = pu.rot
        cMat.color.set(meta.color)
        cMat.emissive.set(meta.color)
        rMat.color.set(meta.color)
      } else if (grp) {
        grp.visible = false
      }
    }

    // Update Twin Stadium Laser Bolts
    if (lasersMeshRef.current) {
      let li = 0
      for (; li < pState.lasers.length && li < MAX_LASERS; li++) {
        const bolt = pState.lasers[li]
        if (!bolt.active) {
          lasersMeshRef.current.setMatrixAt(li, zeroMat)
          continue
        }
        dummy.position.set(bolt.x, 0.32, bolt.z)
        dummy.rotation.set(Math.PI / 2, 0, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        lasersMeshRef.current.setMatrixAt(li, dummy.matrix)
      }
      for (; li < MAX_LASERS; li++) lasersMeshRef.current.setMatrixAt(li, zeroMat)
      lasersMeshRef.current.instanceMatrix.needsUpdate = true
    }

    // Update Physical Bouncing Brick Shards & Embers
    if (shardsMeshRef.current) {
      const pool = shardsPoolRef.current
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i]
        if (p.active) {
          p.life -= dt
          if (p.life <= 0) {
            p.active = false
            shardsMeshRef.current.setMatrixAt(i, zeroMat)
          } else {
            p.vy -= 14.5 * dt
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.z += p.vz * dt
            if (p.y < 0.08) {
              p.y = 0.08
              p.vy = Math.abs(p.vy) * 0.45
              p.vx *= 0.78
              p.vz *= 0.78
            }
            const sc = p.size * (p.life / p.maxLife)
            dummy.position.set(p.x, p.y, p.z)
            dummy.rotation.set(p.rx + p.life * 10, p.ry + p.life * 8, 0)
            dummy.scale.set(sc * 1.4, sc * 0.8, sc)
            dummy.updateMatrix()
            shardsMeshRef.current.setMatrixAt(i, dummy.matrix)
            shardsMeshRef.current.setColorAt(i, p.color)
          }
        } else {
          shardsMeshRef.current.setMatrixAt(i, zeroMat)
        }
      }
      shardsMeshRef.current.instanceMatrix.needsUpdate = true
      if (shardsMeshRef.current.instanceColor) shardsMeshRef.current.instanceColor.needsUpdate = true
    }

    // Update Shockwave Rings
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
          const prog = sw.age / sw.duration
          const ease = 1 - (1 - prog) * (1 - prog)
          mesh.visible = true
          mesh.position.set(sw.x, 0.14, sw.z)
          mesh.scale.setScalar(0.35 + ease * sw.maxScale)
          mat.color.copy(sw.color)
          mat.opacity = (1 - prog) * 0.85
        }
      } else {
        mesh.visible = false
      }
    }
  })

  const sport = loadout.sport
  const floorRoughness =
    sport.id === 'hockey' ? 0.16 : sport.id === 'basketball' ? 0.25 : sport.id === 'tennis' ? 0.72 : 0.84
  const floorMetalness = sport.id === 'hockey' ? 0.18 : sport.id === 'basketball' ? 0.08 : 0.04

  return (
    <>
      <color attach="background" args={['#040712']} />
      <fog attach="fog" args={['#040712', 20, 44]} />
      {envTexture && <primitive object={envTexture} attach="environment" />}

      {/* Night Stadium Overhead Floodlights */}
      <ambientLight intensity={0.48} color="#cbd5e1" />
      <directionalLight position={[8, 18, 10]} intensity={1.85} color="#f8fafc" />
      <directionalLight position={[-9, 14, -8]} intensity={0.95} color="#bae6fd" />
      <directionalLight position={[0, 10, -14]} intensity={0.65} color={sport.primaryColor} />
      <pointLight ref={followLightRef} position={[0, 2.2, 4]} intensity={1.9} distance={14} color={sport.accentColor} />

      {/* Distant Night Stadium Crowd Lights */}
      <points geometry={crowdLightsGeom} frustumCulled={false}>
        <pointsMaterial vertexColors size={0.18} sizeAttenuation transparent opacity={0.65} depthWrite={false} />
      </points>

      {/* ================================================================= */}
      {/* PHOTOREALISTIC SPORTS ARENA FLOOR & INVISIBLE RAYCAST PLANE        */}
      {/* ================================================================= */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        onPointerMove={handleCourtPointerMove}
        onPointerDown={handleCourtPointerDown}
      >
        <planeGeometry args={[ARENA_CONSTANTS.HALF_W * 2, 17.5]} />
        <meshStandardMaterial
          map={textures.floorTex}
          roughness={floorRoughness}
          metalness={floorMetalness}
          envMapIntensity={sport.id === 'hockey' ? 1.4 : sport.id === 'basketball' ? 1.15 : 0.7}
        />
      </mesh>

      {/* Outer Dark Stadium Apron Surround */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
        <planeGeometry args={[36, 36]} />
        <meshStandardMaterial color="#050814" roughness={0.78} metalness={0.22} />
      </mesh>

      {/* ================================================================= */}
      {/* CHAMPIONSHIP PERIMETER LED AD BOARDS & 4 FLOODLIGHT TOWERS         */}
      {/* ================================================================= */}
      <group>
        {/* Left & Right Perimeter LED Boards */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * (ARENA_CONSTANTS.HALF_W + 0.24), 0.42, 0]}>
            <mesh>
              <boxGeometry args={[0.42, 0.84, 17.8]} />
              <meshStandardMaterial color="#0f172a" metalness={0.78} roughness={0.28} />
            </mesh>
            {/* Inner Facing LED Banner */}
            <mesh position={[-side * 0.215, 0.02, 0]} rotation={[0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
              <planeGeometry args={[17.2, 0.56]} />
              <meshStandardMaterial
                map={textures.adTex}
                emissive="#ffffff"
                emissiveMap={textures.adTex}
                emissiveIntensity={0.75}
              />
            </mesh>
            {/* Brushed Steel Top Handrail */}
            <mesh position={[0, 0.45, 0]}>
              <boxGeometry args={[0.46, 0.08, 17.9]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.14} envMapIntensity={1.5} />
            </mesh>
            {/* Neon Side Glow Strip */}
            <mesh position={[-side * 0.22, 0.36, 0]}>
              <boxGeometry args={[0.03, 0.04, 17.6]} />
              <meshBasicMaterial color={sport.wallTrimColor} />
            </mesh>
          </group>
        ))}

        {/* Back Stadium Wall & Scoreboard Fascia */}
        <group position={[0, 0.5, ARENA_CONSTANTS.TOP_Z - 0.26]}>
          <mesh>
            <boxGeometry args={[ARENA_CONSTANTS.HALF_W * 2 + 0.9, 1.0, 0.48]} />
            <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.02, 0.245]}>
            <planeGeometry args={[ARENA_CONSTANTS.HALF_W * 2, 0.62]} />
            <meshStandardMaterial
              map={textures.adTex}
              emissive="#ffffff"
              emissiveMap={textures.adTex}
              emissiveIntensity={0.85}
            />
          </mesh>
          <mesh position={[0, 0.54, 0]}>
            <boxGeometry args={[ARENA_CONSTANTS.HALF_W * 2 + 0.94, 0.09, 0.54]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.12} envMapIntensity={1.55} />
          </mesh>
        </group>

        {/* 4 Stadium Floodlight Towers framing back & midfield perimeter */}
        {[
          [-ARENA_CONSTANTS.HALF_W - 0.55, ARENA_CONSTANTS.TOP_Z - 0.45],
          [ARENA_CONSTANTS.HALF_W + 0.55, ARENA_CONSTANTS.TOP_Z - 0.45],
          [-ARENA_CONSTANTS.HALF_W - 0.72, -0.4],
          [ARENA_CONSTANTS.HALF_W + 0.72, -0.4],
        ].map(([tx, tz], idx) => (
          <group key={idx} position={[tx, 0, tz]}>
            <mesh position={[0, 2.2, 0]}>
              <cylinderGeometry args={[0.1, 0.15, 4.4, 14]} />
              <meshStandardMaterial color="#334155" metalness={0.86} roughness={0.24} />
            </mesh>
            {/* Glowing LED Floodlight Bank angled toward center pitch */}
            <mesh position={[tx < 0 ? 0.24 : -0.24, 4.2, tz < -4 ? 0.22 : 0]}>
              <boxGeometry args={[0.64, 0.24, 0.22]} />
              <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={2.0} />
            </mesh>
          </group>
        ))}

        {/* Holographic Goal-Line Shield Net (visible when Shield powerup armed!) */}
        <mesh ref={shieldMeshRef} position={[0, 0.16, ARENA_CONSTANTS.SHIELD_Z]} visible={false}>
          <boxGeometry args={[ARENA_CONSTANTS.HALF_W * 2 - 0.1, 0.14, 0.12]} />
          <meshBasicMaterial
            ref={shieldMatRef}
            color="#fbbf24"
            transparent
            opacity={0.65}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* INSTANCED 3D BEVELED SPORTS BRICKS & MOVING GOALIE BUMPERS         */}
      {/* ================================================================= */}
      <instancedMesh ref={bricksMeshRef} args={[undefined, undefined, MAX_BRICKS]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          map={textures.brickTex}
          metalness={0.42}
          roughness={0.24}
          envMapIntensity={1.35}
        />
      </instancedMesh>

      <instancedMesh ref={bumpersMeshRef} args={[undefined, undefined, MAX_BUMPERS]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#f8fafc"
          metalness={0.98}
          roughness={0.08}
          envMapIntensity={1.65}
        />
      </instancedMesh>

      {/* ================================================================= */}
      {/* 3D SPORT-THEMED STRIKER PADDLE (scales cleanly with Wide Guard)    */}
      {/* ================================================================= */}
      <group ref={paddleGroupRef} position={[0, 0.26, ARENA_CONSTANTS.PADDLE_Z]}>
        <group ref={paddleBodyRef}>
          {/* Main Striker Body (unit half-width = 1, total width = 2 scaled by paddleHalfW) */}
          {sport.id === 'basketball' ? (
            <>
              {/* Pro Glass Backboard Striker */}
              <mesh>
                <boxGeometry args={[2.0, 0.42, 0.56]} />
                <meshStandardMaterial
                  color="#e0f2fe"
                  metalness={0.35}
                  roughness={0.12}
                  transparent
                  opacity={0.78}
                  envMapIntensity={1.6}
                />
              </mesh>
              <mesh position={[0, 0.02, -0.29]}>
                <boxGeometry args={[0.72, 0.24, 0.04]} />
                <meshBasicMaterial color="#f97316" />
              </mesh>
            </>
          ) : sport.id === 'hockey' ? (
            <>
              {/* Composite Hockey Blade Wrapped in Crisp White Athletic Tape */}
              <mesh>
                <boxGeometry args={[2.0, 0.36, 0.52]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.68} metalness={0.12} />
              </mesh>
              <mesh position={[0, 0.19, 0]}>
                <boxGeometry args={[2.02, 0.04, 0.12]} />
                <meshBasicMaterial color="#e11d48" />
              </mesh>
            </>
          ) : sport.id === 'tennis' ? (
            <>
              {/* Carbon-Graphite Pro Racket Frame with Stringbed */}
              <mesh>
                <boxGeometry args={[2.0, 0.36, 0.56]} />
                <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.25} />
              </mesh>
              <mesh position={[0, 0.19, 0]}>
                <boxGeometry args={[1.64, 0.02, 0.38]} />
                <meshStandardMaterial color="#bef264" roughness={0.5} metalness={0.2} />
              </mesh>
            </>
          ) : (
            <>
              {/* Championship Soccer Carbon & Chrome Keeper Shield */}
              <mesh>
                <boxGeometry args={[2.0, 0.38, 0.56]} />
                <meshStandardMaterial color="#111827" metalness={0.84} roughness={0.2} envMapIntensity={1.5} />
              </mesh>
            </>
          )}

          {/* Chrome End Caps & Glowing Front Striker Edge */}
          <mesh position={[-1.0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.24, 0.24, 0.12, 16]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.98} roughness={0.08} envMapIntensity={1.6} />
          </mesh>
          <mesh position={[1.0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.24, 0.24, 0.12, 16]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.98} roughness={0.08} envMapIntensity={1.6} />
          </mesh>
          <mesh position={[0, 0.06, -0.295]}>
            <boxGeometry args={[1.86, 0.11, 0.05]} />
            <meshStandardMaterial
              ref={paddleAccentMatRef}
              color={sport.accentColor}
              emissive={sport.accentColor}
              emissiveIntensity={1.2}
            />
          </mesh>
        </group>

        {/* Twin Stadium Laser Cannons (visible when Laser powerup active!) */}
        <mesh ref={laserPodLRef} visible={false} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.075, 0.1, 0.44, 12]} />
          <meshStandardMaterial color="#fb7185" emissive="#e11d48" emissiveIntensity={1.4} metalness={0.7} roughness={0.2} />
        </mesh>
        <mesh ref={laserPodRRef} visible={false} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.075, 0.1, 0.44, 12]} />
          <meshStandardMaterial color="#fb7185" emissive="#e11d48" emissiveIntensity={1.4} metalness={0.7} roughness={0.2} />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* 3D SPINNING SPORTS BALLS / PUCKS & RIBBON TRAILS                   */}
      {/* ================================================================= */}
      {Array.from({ length: MAX_BALLS }).map((_, idx) => (
        <React.Fragment key={`ball-slot-${idx}`}>
          <group
            ref={(el) => {
              ballGroupRefs.current[idx] = el
            }}
            visible={false}
          >
            <mesh
              key={`ball-geo-${sport.id}`}
              ref={(el) => {
                ballMeshRefs.current[idx] = el
              }}
            >
              {sport.id === 'hockey' ? (
                <cylinderGeometry args={[0.37, 0.37, 0.18, 28]} />
              ) : (
                <sphereGeometry args={[ARENA_CONSTANTS.BALL_RADIUS, 32, 32]} />
              )}
              <meshStandardMaterial
                ref={(el) => {
                  ballMatRefs.current[idx] = el
                }}
                map={textures.ballTex}
                bumpMap={textures.ballTex}
                bumpScale={sport.id === 'basketball' ? 0.014 : 0.006}
                color={loadout.ballFinish.tintColor ?? '#ffffff'}
                metalness={loadout.ballFinish.metalness}
                roughness={loadout.ballFinish.roughness}
                envMapIntensity={1.45}
              />
            </mesh>
            {/* Blaze / Power Smash Corona Halo */}
            <mesh
              ref={(el) => {
                ballGlowRefs.current[idx] = el
              }}
              visible={false}
            >
              <sphereGeometry args={[ARENA_CONSTANTS.BALL_RADIUS * 1.42, 18, 18]} />
              <meshBasicMaterial
                ref={(el) => {
                  ballGlowMatRefs.current[idx] = el
                }}
                color="#f97316"
                transparent
                opacity={0.34}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>

          {/* Additive Ribbon Trail */}
          <mesh geometry={trailGeoms[idx]} frustumCulled={false}>
            <meshBasicMaterial
              vertexColors
              transparent
              opacity={0.8}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </React.Fragment>
      ))}

      {/* ================================================================= */}
      {/* FALLING 3D POWERUP CAPSULES, LASERS, SHARDS & SHOCKWAVES           */}
      {/* ================================================================= */}
      {Array.from({ length: MAX_POWERUPS }).map((_, idx) => (
        <group
          key={`pu-slot-${idx}`}
          ref={(el) => {
            powerupGroupRefs.current[idx] = el
          }}
          visible={false}
        >
          <mesh>
            <octahedronGeometry args={[0.34, 0]} />
            <meshStandardMaterial
              ref={(el) => {
                powerupCoreMatRefs.current[idx] = el
              }}
              color="#38bdf8"
              emissive="#38bdf8"
              emissiveIntensity={1.35}
              metalness={0.55}
              roughness={0.18}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.52, 0.045, 8, 28]} />
            <meshBasicMaterial
              ref={(el) => {
                powerupRingMatRefs.current[idx] = el
              }}
              color="#38bdf8"
            />
          </mesh>
        </group>
      ))}

      <instancedMesh ref={lasersMeshRef} args={[undefined, undefined, MAX_LASERS]} frustumCulled={false}>
        <cylinderGeometry args={[0.06, 0.06, 0.72, 8]} />
        <meshBasicMaterial color="#fb7185" toneMapped={false} />
      </instancedMesh>

      <instancedMesh ref={shardsMeshRef} args={[undefined, undefined, MAX_SHARDS]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {Array.from({ length: MAX_SHOCKWAVES }).map((_, idx) => (
        <mesh
          key={`brk-sw-${idx}`}
          ref={(el) => {
            shockwaveMeshRefs.current[idx] = el
          }}
          rotation={[Math.PI / 2, 0, 0]}
          visible={false}
          frustumCulled={false}
        >
          <torusGeometry args={[0.55, 0.048, 10, 36]} />
          <meshBasicMaterial
            ref={(el) => {
              shockwaveMatRefs.current[idx] = el
            }}
            color="#fbbf24"
            transparent
            opacity={0.82}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  )
}
