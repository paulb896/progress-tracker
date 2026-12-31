import React, { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import {
  ARENA_CONSTANTS,
  computeServeAimAngle,
  createInitialBreakoutState,
  stepBreakoutPhysics,
  type BreakoutEvent,
  type BreakoutState,
} from './breakoutEngine'
import {
  BREAKOUT_POWERUPS,
  type BreakoutRunLoadout,
  type SportThemeDef,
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
  feverCharge: number
  feverTimer: number
  fireballTimer: number
  wideTimer: number
  catchTimer: number
  laserTimer: number
  shieldActive: boolean
  smashReady: boolean
  dashReady: boolean
  hasStuckBall: boolean
  bonusRingActive: boolean
  damageFlash: boolean
}

export interface BreakoutRunSummary {
  finalScore: number
  stageReached: number
  bricksBroken: number
  maxCombo: number
  powerupsCaught: number
  powerSmashes: number
  bullseyesHit: number
}

export interface BreakoutControlsRef {
  pointerX: number | null
  moveDir: number
  smashQueued: boolean
  feverQueued: boolean
  dashQueued: boolean
}

export interface BreakoutSceneProps {
  isPlaying: boolean
  isPaused: boolean
  isGameOver: boolean
  runId: number
  startStage: number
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
const MAX_SHARDS = 140
const MAX_SHOCKWAVES = 6
const MAX_AIM_DOTS = 11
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
    bg.addColorStop(0.0, '#0a1632')
    bg.addColorStop(0.24, '#163060')
    bg.addColorStop(0.46, '#38bdf8')
    bg.addColorStop(0.5, '#ffffff')
    bg.addColorStop(0.55, '#94a3b8')
    bg.addColorStop(0.75, '#1e293b')
    bg.addColorStop(1.0, '#060c1a')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 512, 256)

    // 4 Blazing Overhead Stadium Floodlight Banks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)'
    ctx.fillRect(36, 18, 92, 28)
    ctx.fillRect(160, 14, 92, 26)
    ctx.fillRect(284, 14, 92, 26)
    ctx.fillRect(398, 18, 86, 28)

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

/** Procedural Photorealistic Playing Surfaces, Balls, Sky Dome Glow, Floodlight Beam & Ground Shadow */
function useSportsTextures(sport: SportThemeDef) {
  const bundle = useMemo(() => {
    const sportId = sport.id

    // 1. Arena Playing Surface (512×768)
    const fCanvas = document.createElement('canvas')
    fCanvas.width = 512
    fCanvas.height = 768
    const ctx = fCanvas.getContext('2d')!

    if (sportId === 'soccer') {
      const stripes = 12
      const sh = 768 / stripes
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#16803f' : '#116934'
        ctx.fillRect(0, i * sh, 512, sh)
      }
      for (let i = 0; i < 3600; i++) {
        const gx = (i * 97) % 512
        const gy = (i * 193 + Math.floor(i / 8) * 13) % 768
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.055)'
        ctx.fillRect(gx, gy, 2, 3)
      }
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)'
      ctx.lineWidth = 5
      ctx.strokeRect(22, 22, 468, 724)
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
    } else if (sportId === 'basketball') {
      const cols = 16
      const pw = 512 / cols
      const tones = ['#cb8e4e', '#bb7d40', '#d59959', '#b17338', '#c58749', '#d19352']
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
      const vGrad = ctx.createRadialGradient(256, 384, 40, 256, 384, 420)
      vGrad.addColorStop(0, 'rgba(255, 237, 213, 0.2)')
      vGrad.addColorStop(1, 'rgba(15, 23, 42, 0.24)')
      ctx.fillStyle = vGrad
      ctx.fillRect(0, 0, 512, 768)

      ctx.fillStyle = 'rgba(194, 65, 12, 0.74)'
      ctx.fillRect(172, 24, 168, 185)
      ctx.fillRect(172, 559, 168, 185)

      ctx.fillStyle = 'rgba(30, 58, 138, 0.68)'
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
    } else if (sportId === 'tennis') {
      ctx.fillStyle = '#065f46'
      ctx.fillRect(0, 0, 512, 768)
      ctx.fillStyle = '#1d4ed8'
      ctx.fillRect(46, 48, 420, 672)

      for (let i = 0; i < 3200; i++) {
        const gx = (i * 83) % 512
        const gy = (i * 157 + Math.floor(i / 6) * 17) % 768
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)'
        ctx.fillRect(gx, gy, 2, 2)
      }

      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 5
      ctx.strokeRect(46, 48, 420, 672)
      ctx.beginPath()
      ctx.moveTo(96, 48)
      ctx.lineTo(96, 720)
      ctx.moveTo(416, 48)
      ctx.lineTo(416, 720)
      ctx.moveTo(96, 204)
      ctx.lineTo(416, 204)
      ctx.moveTo(96, 564)
      ctx.lineTo(416, 564)
      ctx.moveTo(256, 204)
      ctx.lineTo(256, 564)
      ctx.stroke()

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
      const iGrad = ctx.createLinearGradient(0, 0, 512, 768)
      iGrad.addColorStop(0, '#d2eaf9')
      iGrad.addColorStop(0.5, '#e8f5ff')
      iGrad.addColorStop(1, '#c6e2f5')
      ctx.fillStyle = iGrad
      ctx.fillRect(0, 0, 512, 768)

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
      ctx.lineWidth = 1.2
      for (let i = 0; i < 65; i++) {
        const cx = (i * 79) % 512
        const cy = (i * 131) % 768
        ctx.beginPath()
        ctx.arc(cx, cy, 24 + (i % 38), (i % 6) * 0.5, (i % 6) * 0.5 + 1.1)
        ctx.stroke()
      }

      ctx.fillStyle = 'rgba(220, 38, 38, 0.72)'
      ctx.fillRect(0, 380, 512, 10)
      ctx.fillRect(0, 58, 512, 5)
      ctx.fillRect(0, 705, 512, 5)

      ctx.fillStyle = 'rgba(37, 99, 235, 0.75)'
      ctx.fillRect(0, 242, 512, 10)
      ctx.fillRect(0, 516, 512, 10)

      ctx.strokeStyle = 'rgba(37, 99, 235, 0.78)'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(256, 385, 64, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(37, 99, 235, 0.85)'
      ctx.beginPath()
      ctx.arc(256, 385, 9, 0, Math.PI * 2)
      ctx.fill()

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

      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)'
      ctx.beginPath()
      ctx.arc(256, 705, 42, Math.PI, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    const floorTex = new THREE.CanvasTexture(fCanvas)
    floorTex.colorSpace = THREE.SRGBColorSpace
    floorTex.anisotropy = 8

    // 2. Realistic 3D Sports Ball / Puck Texture
    const bCanvas = document.createElement('canvas')
    bCanvas.width = 512
    bCanvas.height = 256
    const bCtx = bCanvas.getContext('2d')!

    if (sportId === 'soccer') {
      bCtx.fillStyle = '#f8fafc'
      bCtx.fillRect(0, 0, 512, 256)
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
      bCtx.strokeStyle = 'rgba(16, 185, 129, 0.7)'
      bCtx.lineWidth = 3
      bCtx.strokeRect(0, 126, 512, 4)
    } else if (sportId === 'basketball') {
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
      bCtx.beginPath()
      bCtx.moveTo(0, 128)
      bCtx.lineTo(512, 128)
      bCtx.moveTo(128, 0)
      bCtx.lineTo(128, 256)
      bCtx.moveTo(384, 0)
      bCtx.lineTo(384, 256)
      bCtx.stroke()
      bCtx.lineWidth = 7
      bCtx.beginPath()
      bCtx.arc(256, 128, 92, -0.7, 0.7)
      bCtx.stroke()
      bCtx.beginPath()
      bCtx.arc(256, 128, 92, Math.PI - 0.7, Math.PI + 0.7)
      bCtx.stroke()
    } else if (sportId === 'tennis') {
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

    // 3. Perimeter Digital LED Ad Banner
    const adCanvas = document.createElement('canvas')
    adCanvas.width = 512
    adCanvas.height = 64
    const aCtx = adCanvas.getContext('2d')!
    aCtx.fillStyle = '#070c1b'
    aCtx.fillRect(0, 0, 512, 64)
    aCtx.fillStyle = sport.primaryColor
    aCtx.fillRect(0, 0, 512, 7)
    aCtx.fillRect(0, 57, 512, 7)
    aCtx.fillStyle = '#f8fafc'
    aCtx.font = '900 24px "Share Tech Mono", monospace'
    aCtx.textBaseline = 'middle'
    aCtx.fillText(`${sport.venueName}  •  PRO BREAKOUT  •`, 14, 34)
    const adTex = new THREE.CanvasTexture(adCanvas)
    adTex.wrapS = THREE.RepeatWrapping
    adTex.repeat.set(3, 1)
    adTex.colorSpace = THREE.SRGBColorSpace

    // 4. Beveled Glossy Stadium Brick Texture
    const brCanvas = document.createElement('canvas')
    brCanvas.width = 128
    brCanvas.height = 64
    const brCtx = brCanvas.getContext('2d')!
    brCtx.fillStyle = '#ffffff'
    brCtx.fillRect(0, 0, 128, 64)
    const brGrad = brCtx.createLinearGradient(0, 0, 0, 64)
    brGrad.addColorStop(0, 'rgba(255,255,255,0.48)')
    brGrad.addColorStop(0.5, 'rgba(255,255,255,0.0)')
    brGrad.addColorStop(1, 'rgba(0,0,0,0.28)')
    brCtx.fillStyle = brGrad
    brCtx.fillRect(0, 0, 128, 64)
    brCtx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
    brCtx.lineWidth = 6
    brCtx.strokeRect(3, 3, 122, 58)
    brCtx.strokeStyle = 'rgba(255, 255, 255, 0.5)'
    brCtx.lineWidth = 2
    brCtx.strokeRect(9, 9, 110, 46)
    const brickTex = new THREE.CanvasTexture(brCanvas)
    brickTex.colorSpace = THREE.SRGBColorSpace

    // 5. Vibrant Night-Stadium Sky & Floodlight Halo Backdrop Texture (seamless zenith blend!)
    const skyCanvas = document.createElement('canvas')
    skyCanvas.width = 512
    skyCanvas.height = 512
    const skCtx = skyCanvas.getContext('2d')!
    const skGrad = skCtx.createLinearGradient(0, 0, 0, 512)
    skGrad.addColorStop(0.0, sport.skyTopColor)
    skGrad.addColorStop(0.45, sport.skyTopColor)
    skGrad.addColorStop(0.68, sport.skyHorizonColor)
    skGrad.addColorStop(0.84, sport.skyTopColor)
    skGrad.addColorStop(1.0, '#071022')
    skCtx.fillStyle = skGrad
    skCtx.fillRect(0, 0, 512, 512)

    // Radiant stadium floodlight night glow halos rising behind the Jumbotron!
    const halo1 = skCtx.createRadialGradient(256, 352, 16, 256, 352, 235)
    halo1.addColorStop(0.0, 'rgba(224, 242, 254, 0.42)')
    halo1.addColorStop(0.35, 'rgba(56, 189, 248, 0.22)')
    halo1.addColorStop(0.75, 'rgba(15, 23, 42, 0.0)')
    halo1.addColorStop(1.0, 'rgba(0, 0, 0, 0)')
    skCtx.fillStyle = halo1
    skCtx.fillRect(0, 0, 512, 512)

    // Left & Right Floodlight Sky Beams sweeping upward into the night sky
    ;[108, 404].forEach((bx) => {
      const bGrad = skCtx.createRadialGradient(bx, 340, 10, bx, 340, 155)
      bGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.45)')
      bGrad.addColorStop(0.4, 'rgba(186, 230, 253, 0.16)')
      bGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)')
      skCtx.fillStyle = bGrad
      skCtx.fillRect(0, 0, 512, 512)
    })

    // Subtle Diagonal Stadium Searchlight Shafts in the Upper Night Sky
    skCtx.save()
    const drawSkyBeam = (x0: number, x1: number, w0: number, w1: number) => {
      const g = skCtx.createLinearGradient(x0, 380, x1, 140)
      g.addColorStop(0, 'rgba(224, 242, 254, 0.16)')
      g.addColorStop(0.55, 'rgba(125, 211, 252, 0.06)')
      g.addColorStop(1, 'rgba(125, 211, 252, 0.0)')
      skCtx.fillStyle = g
      skCtx.beginPath()
      skCtx.moveTo(x0 - w0, 390)
      skCtx.lineTo(x0 + w0, 390)
      skCtx.lineTo(x1 + w1, 130)
      skCtx.lineTo(x1 - w1, 130)
      skCtx.closePath()
      skCtx.fill()
    }
    drawSkyBeam(118, 224, 18, 64)
    drawSkyBeam(394, 288, 18, 64)
    skCtx.restore()

    // Subtle Crisp Night Stars across the Upper Stadium Sky
    for (let i = 0; i < 95; i++) {
      const sx = (i * 89 + 17) % 512
      const sy = 110 + ((i * 53 + 19) % 210)
      skCtx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.68)' : 'rgba(186,230,253,0.42)'
      skCtx.fillRect(sx, sy, 2, 2)
    }

    const skyTex = new THREE.CanvasTexture(skyCanvas)
    skyTex.colorSpace = THREE.SRGBColorSpace

    // 6. Volumetric Floodlight Cone Fade Texture
    const beamCanvas = document.createElement('canvas')
    beamCanvas.width = 64
    beamCanvas.height = 128
    const bmCtx = beamCanvas.getContext('2d')!
    const bmGrad = bmCtx.createLinearGradient(0, 0, 0, 128)
    bmGrad.addColorStop(0.0, 'rgba(224, 242, 254, 0.52)')
    bmGrad.addColorStop(0.38, 'rgba(186, 230, 253, 0.16)')
    bmGrad.addColorStop(1.0, 'rgba(186, 230, 253, 0.0)')
    bmCtx.fillStyle = bmGrad
    bmCtx.fillRect(0, 0, 64, 128)
    const beamTex = new THREE.CanvasTexture(beamCanvas)

    // 7. Grounded Contact Shadow Disc Texture (for balls, paddle, powerups)
    const shCanvas = document.createElement('canvas')
    shCanvas.width = 128
    shCanvas.height = 128
    const shCtx = shCanvas.getContext('2d')!
    const shGrad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60)
    shGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.62)')
    shGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)')
    shGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)')
    shCtx.fillStyle = shGrad
    shCtx.fillRect(0, 0, 128, 128)
    const shadowTex = new THREE.CanvasTexture(shCanvas)

    return { floorTex, ballTex, adTex, brickTex, skyTex, beamTex, shadowTex }
  }, [sport])

  useEffect(() => {
    return () => {
      bundle.floorTex.dispose()
      bundle.ballTex.dispose()
      bundle.adTex.dispose()
      bundle.brickTex.dispose()
      bundle.skyTex.dispose()
      bundle.beamTex.dispose()
      bundle.shadowTex.dispose()
    }
  }, [bundle])

  return bundle
}

/** Live Dynamic 3D Stadium Jumbotron Scoreboard CanvasTexture */
function useJumbotronTexture() {
  const bundle = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 176
    const ctx = canvas.getContext('2d')!
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    return { canvas, ctx, tex }
  }, [])

  useEffect(() => {
    return () => {
      bundle.tex.dispose()
    }
  }, [bundle])

  return bundle
}

function drawJumbotron(
  ctx: CanvasRenderingContext2D,
  tex: THREE.CanvasTexture,
  sport: SportThemeDef,
  score: number,
  stage: number,
  combo: number,
  feverPct: number,
  feverActive: boolean,
  bannerText: string | null
) {
  // Deep high-contrast LED panel background
  const bg = ctx.createLinearGradient(0, 0, 512, 176)
  bg.addColorStop(0, feverActive ? '#451a03' : '#081329')
  bg.addColorStop(0.5, feverActive ? '#78350f' : '#0f2247')
  bg.addColorStop(1, feverActive ? '#451a03' : '#081329')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 176)

  // Subtle LED pixel scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.03)'
  for (let y = 0; y < 176; y += 4) ctx.fillRect(0, y, 512, 1)

  // Glowing perimeter frame
  const accent = feverActive ? '#fbbf24' : sport.primaryColor
  ctx.strokeStyle = accent
  ctx.lineWidth = 6
  ctx.strokeRect(4, 4, 504, 168)

  // Top Header Bar
  ctx.fillStyle = 'rgba(2, 6, 20, 0.72)'
  ctx.fillRect(8, 8, 496, 36)
  ctx.fillStyle = feverActive ? '#fde047' : sport.secondaryColor
  ctx.font = '900 18px "Share Tech Mono", monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${sport.venueName}  •  STAGE ${stage}`, 22, 27)

  ctx.textAlign = 'right'
  ctx.fillStyle = combo >= 4 || feverActive ? '#fde047' : '#bae6fd'
  ctx.fillText(feverActive ? '🔥 FEVER 2×' : combo >= 2 ? `STREAK ×${combo}` : 'LIVE BROADCAST', 490, 27)

  if (bannerText) {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fde047'
    ctx.font = '900 34px "Share Tech Mono", monospace'
    ctx.fillText(bannerText.slice(0, 24), 256, 98)
  } else {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#94a3b8'
    ctx.font = '700 13px "Share Tech Mono", monospace'
    ctx.fillText('CHAMPIONSHIP SCORE', 256, 66)

    ctx.fillStyle = '#ffffff'
    ctx.font = '900 50px "Share Tech Mono", monospace'
    ctx.fillText(score.toLocaleString(), 256, 108)
  }

  // Bottom Stadium Fever Meter Bar on Jumbotron
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
  ctx.fillRect(28, 144, 456, 14)
  const fillW = Math.round(456 * (Math.max(0, Math.min(100, feverPct)) / 100))
  const barGrad = ctx.createLinearGradient(28, 0, 484, 0)
  barGrad.addColorStop(0, sport.primaryColor)
  barGrad.addColorStop(0.55, '#38bdf8')
  barGrad.addColorStop(1, '#fbbf24')
  ctx.fillStyle = barGrad
  ctx.fillRect(28, 144, fillW, 14)
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(28, 144, 456, 14)

  tex.needsUpdate = true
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
    feverCharge: Math.round(s.feverCharge),
    feverTimer: s.feverTimer,
    fireballTimer: s.fireballTimer,
    wideTimer: s.wideTimer,
    catchTimer: s.catchTimer,
    laserTimer: s.laserTimer,
    shieldActive: s.shieldActive,
    smashReady: s.smashCooldown <= 0,
    dashReady: s.dashCooldown <= 0,
    hasStuckBall: s.balls.some((b) => b.stuckToPaddle),
    bonusRingActive: s.bonusRing.active,
    damageFlash: s.damageFlashTimer > 0.15,
  }
}

export const BreakoutScene: React.FC<BreakoutSceneProps> = ({
  isPlaying,
  isPaused,
  isGameOver,
  runId,
  startStage,
  loadout,
  controlsRef,
  reducedMotion,
  onHudUpdate,
  onFeedback,
  onGameOver,
}) => {
  const envTexture = useStadiumEnvironment()
  const textures = useSportsTextures(loadout.sport)
  const jumbotron = useJumbotronTexture()
  const { camera, size } = useThree()

  const loadoutRef = useRef(loadout)
  useEffect(() => {
    loadoutRef.current = loadout
    physicsRef.current.loadout = loadout
    lastJumboKeyRef.current = ''
  }, [loadout])

  const physicsRef = useRef<BreakoutState>(createInitialBreakoutState(loadout, startStage))
  const accumRef = useRef(0)
  const hudTimerRef = useRef(0)
  const elapsedRef = useRef(0)
  const shakeRef = useRef(0)
  const eventsScratchRef = useRef<BreakoutEvent[]>([])
  const jumboBannerRef = useRef<{ text: string; ttl: number }>({ text: '', ttl: 0 })
  const lastJumboKeyRef = useRef('')

  // Scene refs
  const bricksMeshRef = useRef<THREE.InstancedMesh>(null)
  const bumpersMeshRef = useRef<THREE.InstancedMesh>(null)
  const shardsMeshRef = useRef<THREE.InstancedMesh>(null)
  const lasersMeshRef = useRef<THREE.InstancedMesh>(null)
  const aimDotsRef = useRef<THREE.InstancedMesh>(null)
  const crowdFlashesRef = useRef<THREE.Points>(null)
  const crowdFlashMatRef = useRef<THREE.PointsMaterial>(null)
  const ribbonTierMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])

  const paddleGroupRef = useRef<THREE.Group>(null)
  const paddleBodyRef = useRef<THREE.Group>(null)
  const paddleShadowRef = useRef<THREE.Mesh>(null)
  const paddleAccentMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const laserPodLRef = useRef<THREE.Mesh>(null)
  const laserPodRRef = useRef<THREE.Mesh>(null)
  const shieldMeshRef = useRef<THREE.Mesh>(null)
  const shieldMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const bonusRingGroupRef = useRef<THREE.Group>(null)
  const bonusRingInnerRef = useRef<THREE.Mesh>(null)
  const followLightRef = useRef<THREE.PointLight>(null)

  const ballGroupRefs = useRef<(THREE.Group | null)[]>([])
  const ballShadowRefs = useRef<(THREE.Mesh | null)[]>([])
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

  // Precomputed stadium crowd camera-flash & spectator light points
  const { crowdLightsGeom, cameraFlashesGeom } = useMemo(() => {
    const count = 240
    const geom = new THREE.BufferGeometry()
    const pos = new Float32Array(count * 3)
    const cols = new Float32Array(count * 3)
    const c = new THREE.Color()
    const palette = ['#fef08a', '#38bdf8', '#f8fafc', '#fb923c', '#34d399', '#e879f9']
    for (let i = 0; i < count; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453
      const s2 = Math.sin(i * 78.233 + 3.1) * 43758.5453
      const r1 = s1 - Math.floor(s1)
      const r2 = s2 - Math.floor(s2)
      const side = i % 4
      if (side === 0 || side === 1) {
        // Dense upper grandstand bowl behind back wall!
        pos[i * 3 + 0] = (r1 - 0.5) * 19.0
        pos[i * 3 + 1] = 1.2 + r2 * 3.6
        pos[i * 3 + 2] = -9.6 - r2 * 3.4
      } else if (side === 2) {
        pos[i * 3 + 0] = -7.8 - r2 * 2.4
        pos[i * 3 + 1] = 1.2 + r2 * 3.2
        pos[i * 3 + 2] = -8.5 + r1 * 16.0
      } else {
        pos[i * 3 + 0] = 7.8 + r2 * 2.4
        pos[i * 3 + 1] = 1.2 + r2 * 3.2
        pos[i * 3 + 2] = -8.5 + r1 * 16.0
      }
      c.set(palette[i % palette.length])
      cols[i * 3 + 0] = c.r
      cols[i * 3 + 1] = c.g
      cols[i * 3 + 2] = c.b
    }
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geom.setAttribute('color', new THREE.BufferAttribute(cols, 3))

    // Bright white stadium camera flashes in the grandstand
    const fCount = 48
    const fGeom = new THREE.BufferGeometry()
    const fPos = new Float32Array(fCount * 3)
    for (let i = 0; i < fCount; i++) {
      const s1 = Math.sin(i * 45.164 + 1.2) * 43758.5453
      const s2 = Math.sin(i * 93.711 + 2.5) * 43758.5453
      const r1 = s1 - Math.floor(s1)
      const r2 = s2 - Math.floor(s2)
      fPos[i * 3 + 0] = (r1 - 0.5) * 18.0
      fPos[i * 3 + 1] = 1.3 + r2 * 3.2
      fPos[i * 3 + 2] = -9.5 - r2 * 3.0
    }
    fGeom.setAttribute('position', new THREE.BufferAttribute(fPos, 3))

    return { crowdLightsGeom: geom, cameraFlashesGeom: fGeom }
  }, [])
  useEffect(() => {
    return () => {
      crowdLightsGeom.dispose()
      cameraFlashesGeom.dispose()
    }
  }, [crowdLightsGeom, cameraFlashesGeom])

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

  // Reset run cleanly when runId or preview startStage changes
  useEffect(() => {
    const fresh = createInitialBreakoutState(loadoutRef.current, startStage)
    physicsRef.current = fresh
    accumRef.current = 0
    hudTimerRef.current = 0
    shakeRef.current = 0
    jumboBannerRef.current = { text: '', ttl: 0 }
    lastJumboKeyRef.current = ''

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
    if (aimDotsRef.current) {
      for (let i = 0; i < MAX_AIM_DOTS; i++) aimDotsRef.current.setMatrixAt(i, zeroMat)
      aimDotsRef.current.instanceMatrix.needsUpdate = true
    }

    onHudUpdate(buildHud(fresh))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, startStage])

  // Pointer interaction on court floor plane
  const handleCourtPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isPlaying || isPaused || isGameOver) return
    controlsRef.current.pointerX = e.point.x
  }

  const handleCourtPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!isPlaying || isPaused || isGameOver) return
    controlsRef.current.pointerX = e.point.x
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

    if (!reducedMotion) {
      textures.adTex.offset.x = (t * 0.08) % 1
    }

    if (jumboBannerRef.current.ttl > 0) {
      jumboBannerRef.current.ttl = Math.max(0, jumboBannerRef.current.ttl - dt)
      if (jumboBannerRef.current.ttl === 0) jumboBannerRef.current.text = ''
    }

    // Step 120Hz physics
    if (isPlaying && !isPaused && !isGameOver) {
      accumRef.current += dt
      const events = eventsScratchRef.current
      events.length = 0

      let steps = 0
      while (accumRef.current >= ARENA_CONSTANTS.FIXED_DT && steps < 6) {
        const smash = controlsRef.current.smashQueued
        const fever = controlsRef.current.feverQueued
        const dash = controlsRef.current.dashQueued
        controlsRef.current.smashQueued = false
        controlsRef.current.feverQueued = false
        controlsRef.current.dashQueued = false

        stepBreakoutPhysics(
          pState,
          {
            targetPaddleX: controlsRef.current.pointerX,
            moveDir: controlsRef.current.moveDir,
            smashQueued: smash,
            feverQueued: fever,
            dashQueued: dash,
          },
          ARENA_CONSTANTS.FIXED_DT,
          events
        )
        accumRef.current -= ARENA_CONSTANTS.FIXED_DT
        steps++
      }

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
            jumboBannerRef.current = { text: 'POWER SMASH!', ttl: 1.3 }
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'dash-slide':
            stadiumAudio.playDashSlide()
            spawnShards(ev.x, ev.z, '#22d3ee', 10, 0.8)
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
            if (ev.text && ev.color) {
              jumboBannerRef.current = { text: ev.text.replace(/[^\w\s!+×-]/g, '').trim(), ttl: 1.2 }
              onFeedback(ev.text, ev.color)
            }
            break
          case 'explosion':
            stadiumAudio.playExplosion()
            spawnShards(ev.x, ev.z, '#f97316', 28, 1.6)
            spawnShards(ev.x, ev.z, '#fde047', 16, 1.3)
            spawnShockwave(ev.x, ev.z, '#f97316', 4.2)
            shakeRef.current = Math.max(shakeRef.current, 0.36)
            jumboBannerRef.current = { text: 'PYRO BLAST!', ttl: 1.35 }
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'bullseye':
            stadiumAudio.playBullseye()
            spawnShards(ev.x, ev.z, '#fde047', 26, 1.4)
            spawnShards(ev.x, ev.z, '#22d3ee', 16, 1.2)
            spawnShockwave(ev.x, ev.z, '#fde047', 3.4)
            shakeRef.current = Math.max(shakeRef.current, 0.24)
            jumboBannerRef.current = { text: 'BULLSEYE +400!', ttl: 1.5 }
            if (ev.text && ev.color) onFeedback(ev.text, ev.color)
            break
          case 'fever-ignite':
            stadiumAudio.playFeverIgnite()
            spawnShards(ev.x, ev.z, '#fbbf24', 32, 1.5)
            spawnShockwave(ev.x, ev.z, '#fbbf24', 4.2)
            shakeRef.current = Math.max(shakeRef.current, 0.3)
            jumboBannerRef.current = { text: 'STADIUM FEVER 2X!', ttl: 2.0 }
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
            spawnShards(0, -3.2, '#fbbf24', 36, 1.55)
            spawnShockwave(0, -3.2, '#34d399', 5.0)
            shakeRef.current = Math.max(shakeRef.current, 0.28)
            jumboBannerRef.current = { text: `STAGE ${pState.stage} LIVE!`, ttl: 1.9 }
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
              bullseyesHit: pState.bullseyesHit,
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
    // Redraw Live 3D Jumbotron Only When Display Content Changes!
    // =========================================================================
    const feverPct =
      pState.feverTimer > 0 ? Math.round((pState.feverTimer / 8.5) * 100) : Math.round(pState.feverCharge)
    const jumboKey = `${sport.id}|${Math.floor(pState.score)}|${pState.stage}|${pState.combo}|${Math.round(feverPct / 4)}|${pState.feverTimer > 0 ? 1 : 0}|${jumboBannerRef.current.text}`
    if (jumboKey !== lastJumboKeyRef.current) {
      lastJumboKeyRef.current = jumboKey
      drawJumbotron(
        jumbotron.ctx,
        jumbotron.tex,
        sport,
        Math.floor(pState.score),
        pState.stage,
        pState.combo,
        feverPct,
        pState.feverTimer > 0,
        jumboBannerRef.current.text || null
      )
    }

    // Pulse Grandstand Ribbon LEDs & Camera Flashes during Fever / Big Plays!
    const isFever = pState.feverTimer > 0
    for (const mat of ribbonTierMatRefs.current) {
      if (!mat) continue
      mat.color.set(isFever ? (Math.sin(t * 10) > 0 ? '#fbbf24' : '#34d399') : sport.primaryColor)
    }
    if (crowdFlashMatRef.current && crowdFlashesRef.current) {
      const flashActive = pState.crowdFlashTimer > 0 || isFever
      crowdFlashesRef.current.visible = flashActive && !reducedMotion
      if (flashActive) {
        crowdFlashMatRef.current.opacity = 0.45 + 0.55 * Math.abs(Math.sin(t * 24))
      }
    }

    // =========================================================================
    // Adaptive Broadcast Stadium Camera (Full Jumbotron + Full Paddle Framing!)
    // =========================================================================
    const aspect = size.width / Math.max(1, size.height)
    const isPortrait = aspect < 0.92
    const portraitDist = isPortrait ? THREE.MathUtils.clamp(1.06 / Math.max(0.5, aspect), 1.0, 1.54) : 1.0
    const followX = isPlaying ? pState.paddleX * 0.14 : reducedMotion ? 0 : Math.sin(t * 0.35) * 0.65
    const targetCamX = followX
    const targetCamY = (isPortrait ? 13.8 : 15.5) * portraitDist
    const targetCamZ = (isPortrait ? 12.2 : 13.0) * portraitDist
    const lookZ = isPortrait ? -1.45 : -1.08

    shakeRef.current *= Math.exp(-12 * dt)
    const sh = reducedMotion ? 0 : shakeRef.current
    const sx = sh > 0.005 ? (Math.random() - 0.5) * sh : 0
    const sy = sh > 0.005 ? (Math.random() - 0.5) * sh : 0

    camera.position.x = damp(camera.position.x, targetCamX, 6, dt) + sx
    camera.position.y = damp(camera.position.y, targetCamY, 6, dt) + sy
    camera.position.z = damp(camera.position.z, targetCamZ, 6, dt)
    camera.lookAt(followX * 0.32, isPortrait ? 0.55 : 0.38, lookZ)

    // =========================================================================
    // Update Instanced 3D Bricks & Moving Goalie Bumpers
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
          scratchColor.set(br.hp === 1 ? '#fef08a' : br.hp === 2 ? '#f59e0b' : '#fbbf24')
        } else if (br.kind === 'explosive') {
          scratchColor.set(Math.sin(t * 8 + br.id) > 0 ? '#f97316' : '#ef4444')
        } else if (br.kind === 'armor') {
          scratchColor.set(br.hp < br.maxHp ? '#fb923c' : '#94a3b8')
        } else {
          scratchColor.set(sport.brickColors[br.colorIdx % 4])
        }
        bricksMeshRef.current.setColorAt(i, scratchColor)
      }
      for (; i < MAX_BRICKS; i++) bricksMeshRef.current.setMatrixAt(i, zeroMat)
      bricksMeshRef.current.instanceMatrix.needsUpdate = true
      if (bricksMeshRef.current.instanceColor) bricksMeshRef.current.instanceColor.needsUpdate = true
    }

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
      for (; bi < MAX_BUMPERS; bi++) bumpersMeshRef.current.setMatrixAt(bi, zeroMat)
      bumpersMeshRef.current.instanceMatrix.needsUpdate = true
      if (bumpersMeshRef.current.instanceColor) bumpersMeshRef.current.instanceColor.needsUpdate = true
    }

    // =========================================================================
    // Update Striker Paddle + Shadow + Aim Laser Sight + Bonus Ring
    // =========================================================================
    const curPaddleZ = ARENA_CONSTANTS.PADDLE_Z + pState.paddleLungeZ
    if (paddleGroupRef.current && paddleBodyRef.current) {
      paddleGroupRef.current.position.set(pState.paddleX, 0.26, curPaddleZ)
      paddleGroupRef.current.rotation.z = THREE.MathUtils.clamp(-pState.paddleVelX * 0.014, -0.14, 0.14)
      paddleBodyRef.current.scale.set(pState.paddleHalfW, 1, 1)
    }
    if (paddleShadowRef.current) {
      paddleShadowRef.current.position.set(pState.paddleX, 0.015, curPaddleZ + 0.06)
      paddleShadowRef.current.scale.set(pState.paddleHalfW * 2.4, 1.1, 1)
    }
    if (paddleAccentMatRef.current) {
      const accentHex =
        isFever || pState.smashActiveTimer > 0
          ? '#fbbf24'
          : pState.dashFlashTimer > 0
            ? '#22d3ee'
            : pState.catchTimer > 0
              ? '#c084fc'
              : pState.laserTimer > 0
                ? '#fb7185'
                : pState.wideTimer > 0
                  ? '#34d399'
                  : sport.accentColor
      paddleAccentMatRef.current.color.set(accentHex)
      paddleAccentMatRef.current.emissive.set(accentHex)
      paddleAccentMatRef.current.emissiveIntensity = pState.paddleHitFlash > 0.1 || isFever ? 2.4 : 1.2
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
      if (pState.shieldActive) shieldMatRef.current.opacity = 0.55 + Math.sin(t * 7) * 0.18
    }

    // Live 3D Dotted Holographic Aim Trajectory when a ball is waiting on the paddle!
    if (aimDotsRef.current) {
      const stuckBall = isPlaying ? pState.balls.find((b) => b.stuckToPaddle) : null
      if (stuckBall) {
        const ang = computeServeAimAngle(pState, stuckBall)
        let vx = Math.cos(ang)
        const vz = Math.sin(ang)
        let rx = stuckBall.x
        let rz = stuckBall.z
        const stepDist = 0.72
        const wallLim = ARENA_CONSTANTS.HALF_W - ARENA_CONSTANTS.BALL_RADIUS
        for (let k = 0; k < MAX_AIM_DOTS; k++) {
          rx += vx * stepDist
          rz += vz * stepDist
          if (rx < -wallLim) {
            rx = -wallLim + (-wallLim - rx)
            vx = Math.abs(vx)
          } else if (rx > wallLim) {
            rx = wallLim - (rx - wallLim)
            vx = -Math.abs(vx)
          }
          const pulse = 1 - k * 0.055
          dummy.position.set(rx, 0.28, rz)
          dummy.rotation.set(0, t * 2, 0)
          dummy.scale.setScalar(0.1 * pulse)
          dummy.updateMatrix()
          aimDotsRef.current.setMatrixAt(k, dummy.matrix)
        }
      } else {
        for (let k = 0; k < MAX_AIM_DOTS; k++) aimDotsRef.current.setMatrixAt(k, zeroMat)
      }
      aimDotsRef.current.instanceMatrix.needsUpdate = true
    }

    // Moving Golden Championship Bonus Ring!
    if (bonusRingGroupRef.current && bonusRingInnerRef.current) {
      const ring = pState.bonusRing
      bonusRingGroupRef.current.visible = ring.active
      if (ring.active) {
        bonusRingGroupRef.current.position.set(ring.x, 0.45 + Math.sin(t * 4.5) * 0.1, ring.z)
        bonusRingGroupRef.current.rotation.y = t * 2.2
        bonusRingInnerRef.current.rotation.z = -t * 3.4
      }
    }

    // =========================================================================
    // Update 3D Spinning Sports Balls, Ground Shadows & Luminous Trails
    // =========================================================================
    const isBlaze = pState.fireballTimer > 0 || isFever
    for (let i = 0; i < MAX_BALLS; i++) {
      const group = ballGroupRefs.current[i]
      const shadow = ballShadowRefs.current[i]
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

        if (shadow) {
          shadow.visible = true
          shadow.position.set(b.x, 0.016, b.z + 0.08)
        }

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
      } else {
        if (group) group.visible = false
        if (shadow) shadow.visible = false
        const posArr = (tGeom.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
        posArr.fill(0)
        tGeom.getAttribute('position').needsUpdate = true
      }
    }

    if (followLightRef.current && pState.balls[0]) {
      const lead = pState.balls[0]
      followLightRef.current.position.set(lead.x, 2.4, lead.z)
      followLightRef.current.color.set(
        isBlaze ? '#f97316' : lead.powerShotTimer > 0 ? '#fbbf24' : sport.accentColor
      )
      followLightRef.current.intensity = isBlaze ? 3.2 : 2.0
    }

    // Powerups, Lasers, Shards & Shockwaves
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
      {/* Vibrant Sport-Calibrated Night Stadium Sky Tone (no dull murky void!) */}
      <color attach="background" args={[sport.skyTopColor]} />
      <fog attach="fog" args={[sport.skyTopColor, 26, 56]} />
      {envTexture && <primitive object={envTexture} attach="environment" />}

      {/* Night Stadium Overhead Floodlights */}
      <ambientLight intensity={0.55} color="#dbeafe" />
      <directionalLight position={[8, 18, 10]} intensity={1.95} color="#ffffff" />
      <directionalLight position={[-9, 14, -8]} intensity={1.05} color="#bae6fd" />
      <directionalLight position={[0, 11, -14]} intensity={0.85} color={sport.primaryColor} />
      <pointLight ref={followLightRef} position={[0, 2.4, 4]} intensity={2.0} distance={15} color={sport.accentColor} />

      {/* ================================================================= */}
      {/* LUMINOUS NIGHT-STADIUM SKY DOME & TIERED GRANDSTANDS + JUMBOTRON   */}
      {/* (Completely transforms the top of desktop & fullscreen views!)     */}
      {/* ================================================================= */}
      <mesh position={[0, 10.0, -15.5]}>
        <planeGeometry args={[84, 34]} />
        <meshBasicMaterial map={textures.skyTex} fog={false} toneMapped={false} />
      </mesh>

      {/* Tiered Illuminated Championship Grandstand Bowl Behind Back Wall */}
      <group position={[0, 0, -9.8]}>
        {[0, 1, 2].map((tier) => (
          <group key={tier} position={[0, 0.95 + tier * 1.12, -tier * 1.18]}>
            {/* Stepped Stadium Bowl Seating Deck */}
            <mesh>
              <boxGeometry args={[30.0 + tier * 2.8, 0.85, 1.15]} />
              <meshStandardMaterial color="#0d1b36" metalness={0.48} roughness={0.55} />
            </mesh>
            {/* Glowing LED Ribbon Fascia along Tier Front Lip */}
            <mesh position={[0, 0.36, 0.59]}>
              <boxGeometry args={[29.8 + tier * 2.7, 0.11, 0.04]} />
              <meshBasicMaterial
                ref={(el) => {
                  ribbonTierMatRefs.current[tier] = el
                }}
                color={sport.primaryColor}
              />
            </mesh>
          </group>
        ))}

        {/* GIANT LIVE 3D CHAMPIONSHIP JUMBOTRON SCOREBOARD! */}
        <group position={[0, 2.95, -0.35]} rotation={[0.16, 0, 0]}>
          {/* Support Chrome Trusses */}
          <mesh position={[-3.3, -1.7, -0.25]}>
            <cylinderGeometry args={[0.12, 0.15, 3.4, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.94} roughness={0.16} envMapIntensity={1.5} />
          </mesh>
          <mesh position={[3.3, -1.7, -0.25]}>
            <cylinderGeometry args={[0.12, 0.15, 3.4, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.94} roughness={0.16} envMapIntensity={1.5} />
          </mesh>
          {/* Brushed Titanium Housing */}
          <mesh>
            <boxGeometry args={[8.5, 3.05, 0.42]} />
            <meshStandardMaterial color="#0f172a" metalness={0.84} roughness={0.22} envMapIntensity={1.4} />
          </mesh>
          {/* Top & Bottom Chrome Trim Rails */}
          <mesh position={[0, 1.56, 0.06]}>
            <boxGeometry args={[8.66, 0.11, 0.5]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.1} envMapIntensity={1.6} />
          </mesh>
          <mesh position={[0, -1.56, 0.06]}>
            <boxGeometry args={[8.66, 0.11, 0.5]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.1} envMapIntensity={1.6} />
          </mesh>
          {/* Live LED Jumbotron Display Screen */}
          <mesh position={[0, 0, 0.225]}>
            <planeGeometry args={[8.1, 2.75]} />
            <meshBasicMaterial map={jumbotron.tex} toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Stadium Crowd Lights & Reactive Camera-Flash Bursts */}
      <points geometry={crowdLightsGeom} frustumCulled={false}>
        <pointsMaterial vertexColors size={0.2} sizeAttenuation transparent opacity={0.72} depthWrite={false} />
      </points>
      <points ref={crowdFlashesRef} geometry={cameraFlashesGeom} visible={false} frustumCulled={false}>
        <pointsMaterial
          ref={crowdFlashMatRef}
          color="#ffffff"
          size={0.44}
          sizeAttenuation
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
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
          envMapIntensity={sport.id === 'hockey' ? 1.45 : sport.id === 'basketball' ? 1.2 : 0.75}
        />
      </mesh>

      {/* Outer Stadium Concourse Surround (meets sky wall cleanly at z=-15.5 — zero seam!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, -0.5]}>
        <planeGeometry args={[68, 30.0]} />
        <meshStandardMaterial color="#071226" roughness={0.86} metalness={0.12} envMapIntensity={0.38} />
      </mesh>

      {/* ================================================================= */}
      {/* PERIMETER LED AD BOARDS + 4 FLOODLIGHT TOWERS WITH LIGHT CONES     */}
      {/* ================================================================= */}
      <group>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * (ARENA_CONSTANTS.HALF_W + 0.24), 0.42, 0]}>
            <mesh>
              <boxGeometry args={[0.42, 0.84, 17.8]} />
              <meshStandardMaterial color="#0f172a" metalness={0.78} roughness={0.28} />
            </mesh>
            <mesh position={[-side * 0.215, 0.02, 0]} rotation={[0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
              <planeGeometry args={[17.2, 0.56]} />
              <meshStandardMaterial
                map={textures.adTex}
                emissive="#ffffff"
                emissiveMap={textures.adTex}
                emissiveIntensity={0.82}
              />
            </mesh>
            <mesh position={[0, 0.45, 0]}>
              <boxGeometry args={[0.46, 0.08, 17.9]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.14} envMapIntensity={1.5} />
            </mesh>
            <mesh position={[-side * 0.22, 0.36, 0]}>
              <boxGeometry args={[0.03, 0.04, 17.6]} />
              <meshBasicMaterial color={sport.wallTrimColor} />
            </mesh>
          </group>
        ))}

        {/* Back Wall & Scoreboard Fascia */}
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
              emissiveIntensity={0.9}
            />
          </mesh>
          <mesh position={[0, 0.54, 0]}>
            <boxGeometry args={[ARENA_CONSTANTS.HALF_W * 2 + 0.94, 0.09, 0.54]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.12} envMapIntensity={1.55} />
          </mesh>
        </group>

        {/* 4 Championship Floodlight Towers + Soft Volumetric Light Cones! */}
        {[
          [-ARENA_CONSTANTS.HALF_W - 0.65, ARENA_CONSTANTS.TOP_Z - 0.45, -0.45, 0.26],
          [ARENA_CONSTANTS.HALF_W + 0.65, ARENA_CONSTANTS.TOP_Z - 0.45, 0.45, 0.26],
          [-ARENA_CONSTANTS.HALF_W - 0.8, -0.4, -0.5, 0.0],
          [ARENA_CONSTANTS.HALF_W + 0.8, -0.4, 0.5, 0.0],
        ].map(([tx, tz, rotZ, rotX], idx) => (
          <group key={idx} position={[tx, 0, tz]}>
            <mesh position={[0, 2.35, 0]}>
              <cylinderGeometry args={[0.1, 0.16, 4.7, 14]} />
              <meshStandardMaterial color="#334155" metalness={0.86} roughness={0.24} />
            </mesh>
            <mesh position={[tx < 0 ? 0.24 : -0.24, 4.5, tz < -4 ? 0.22 : 0]}>
              <boxGeometry args={[0.72, 0.26, 0.24]} />
              <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={2.2} />
            </mesh>
            {/* Volumetric Stadium Spotlight Cone */}
            <mesh
              position={[tx < 0 ? 1.85 : -1.85, 2.4, tz < -4 ? 1.25 : 0]}
              rotation={[rotX, 0, rotZ]}
            >
              <coneGeometry args={[2.2, 5.4, 18, 1, true]} />
              <meshBasicMaterial
                map={textures.beamTex}
                color="#e0f2fe"
                transparent
                opacity={0.26}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}

        {/* Holographic Goal-Line Shield Net */}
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
      {/* INSTANCED 3D BEVELED BRICKS, GOALIE BUMPERS & LIVE AIM SIGHT       */}
      {/* ================================================================= */}
      <instancedMesh ref={bricksMeshRef} args={[undefined, undefined, MAX_BRICKS]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          map={textures.brickTex}
          metalness={0.44}
          roughness={0.22}
          envMapIntensity={1.4}
        />
      </instancedMesh>

      <instancedMesh ref={bumpersMeshRef} args={[undefined, undefined, MAX_BUMPERS]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#f8fafc"
          emissive={sport.accentColor}
          emissiveIntensity={0.34}
          metalness={0.72}
          roughness={0.18}
          envMapIntensity={1.6}
        />
      </instancedMesh>

      {/* Live Dotted 3D Holographic Aim Sight for Serve & Mag-Grip Catch */}
      <instancedMesh ref={aimDotsRef} args={[undefined, undefined, MAX_AIM_DOTS]} frustumCulled={false}>
        <sphereGeometry args={[1, 12, 12]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.85} depthWrite={false} />
      </instancedMesh>

      {/* Moving 3D Golden Championship Bonus Ring Target! */}
      <group ref={bonusRingGroupRef} visible={false}>
        <mesh>
          <torusGeometry args={[0.78, 0.085, 14, 36]} />
          <meshStandardMaterial
            color="#fde047"
            emissive="#f59e0b"
            emissiveIntensity={1.35}
            metalness={0.95}
            roughness={0.12}
            envMapIntensity={1.6}
          />
        </mesh>
        <mesh ref={bonusRingInnerRef}>
          <torusGeometry args={[0.56, 0.032, 10, 28]} />
          <meshBasicMaterial color="#22d3ee" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.43, 0]}>
          <planeGeometry args={[1.6, 1.6]} />
          <meshBasicMaterial map={textures.shadowTex} transparent opacity={0.55} depthWrite={false} />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* 3D SPORT-THEMED STRIKER PADDLE + GROUNDED FLOOR SHADOW             */}
      {/* ================================================================= */}
      <mesh ref={paddleShadowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, ARENA_CONSTANTS.PADDLE_Z + 0.06]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={textures.shadowTex} transparent opacity={0.72} depthWrite={false} />
      </mesh>

      <group ref={paddleGroupRef} position={[0, 0.26, ARENA_CONSTANTS.PADDLE_Z]}>
        <group ref={paddleBodyRef}>
          {sport.id === 'basketball' ? (
            <>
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
            <mesh>
              <boxGeometry args={[2.0, 0.38, 0.56]} />
              <meshStandardMaterial color="#111827" metalness={0.84} roughness={0.2} envMapIntensity={1.5} />
            </mesh>
          )}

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
      {/* 3D SPINNING SPORTS BALLS + GROUNDED SHADOWS + RIBBON TRAILS        */}
      {/* ================================================================= */}
      {Array.from({ length: MAX_BALLS }).map((_, idx) => (
        <React.Fragment key={`ball-slot-${idx}`}>
          <mesh
            ref={(el) => {
              ballShadowRefs.current[idx] = el
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <planeGeometry args={[0.92, 0.92]} />
            <meshBasicMaterial map={textures.shadowTex} transparent opacity={0.68} depthWrite={false} />
          </mesh>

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
      {/* FALLING 3D POWERUPS, LASERS, SHARDS & SHOCKWAVE RINGS              */}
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
