import React, { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  getBarbellSkin,
  getCalibratedPlates,
  LIFT_STYLES,
  type BarbellSkinDef,
  type BarbellSkinId,
  type LiftStyle,
  type PlateSpec,
} from './barbellStore'

export type AnimPhase = 'READY' | 'GRIND' | 'HIT' | 'MISS' | 'SAVED'

export interface BarbellFxEvent {
  type: 'clean' | 'perfect' | 'pr' | 'grind-tap' | 'chalk' | 'miss' | 'saved' | 'overdrive' | 'plate'
  intensity?: number
}

export interface BarbellLiveState {
  phase: AnimPhase
  liftHeight: number // 0..1
  needlePos: number // 0..1
  weightLbs: number
  streak: number
  grindShake: number // 0..1
  overdriveTimer: number
  overdriveMax: number
  chalkRepsLeft: number
  safetyPinsLeft: number
  lastHitPerfect: boolean
  whipPos: number
  whipVel: number
  plateRattle: number
  fxQueue: BarbellFxEvent[]
}

export interface BarbellReactorSceneProps {
  liveRef: React.MutableRefObject<BarbellLiveState>
  liftStyle: LiftStyle
  weightLbs: number
  skinId: BarbellSkinId
  isFullscreen: boolean
  reducedMotion: boolean
}

const PLATFORM_TOP = 0.08
const SHAFT_HALF_LEN = 0.655
const SHAFT_RADIUS = 0.0155
const SHAFT_SEGMENTS_X = 28
const SHAFT_SEGMENTS_RAD = 14
const SLEEVE_LEN = 0.415
const SLEEVE_RADIUS = 0.0255

const MAX_SPARKS = 84
const MAX_CHALK = 56
const MAX_SHOCKWAVES = 4

const UP_AXIS = new THREE.Vector3(0, 1, 0)

const damp = (current: number, target: number, lambda: number, dt: number): number =>
  THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt))

/** Procedural Studio & Reactor Chrome Environment (same PMREM approach as MomentumScene) */
function useReactorEnvironment(): THREE.Texture | null {
  const gl = useThree((s) => s.gl)

  const envBundle = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    // Deep studio gym dome gradient
    const bg = ctx.createLinearGradient(0, 0, 0, 256)
    bg.addColorStop(0.0, '#091024')
    bg.addColorStop(0.24, '#182848')
    bg.addColorStop(0.45, '#38bdf8')
    bg.addColorStop(0.5, '#f8fafc')
    bg.addColorStop(0.55, '#64748b')
    bg.addColorStop(0.7, '#1e293b')
    bg.addColorStop(0.88, '#0f172a')
    bg.addColorStop(1.0, '#03050c')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 512, 256)

    // Crisp overhead gym softbox studio panels (gives ultra-realistic chrome sleeve specular bands!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
    ctx.fillRect(48, 22, 165, 26)
    ctx.fillRect(290, 22, 165, 26)

    // Cool cyan industrial LED bay strips
    ctx.fillStyle = 'rgba(56, 189, 248, 0.88)'
    ctx.fillRect(24, 78, 120, 14)
    ctx.fillRect(360, 74, 124, 14)

    // Warm rim spotlight accent
    ctx.fillStyle = 'rgba(251, 191, 36, 0.65)'
    ctx.fillRect(195, 62, 110, 16)

    // Floor bounce sheen
    ctx.fillStyle = 'rgba(34, 211, 238, 0.35)'
    ctx.fillRect(80, 185, 352, 16)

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

/** Procedural PBR textures: Diamond Knurling, Olympic Oak Platform, Speckled Rubber, Power Rack Holes */
function useArenaTextures() {
  const bundle = useMemo(() => {
    // 1. Diamond Knurling Bump + Color Map (mapped along shaft length U)
    const kCanvas = document.createElement('canvas')
    kCanvas.width = 512
    kCanvas.height = 128
    const kCtx = kCanvas.getContext('2d')!
    // Smooth polished steel base
    kCtx.fillStyle = '#9ca3af'
    kCtx.fillRect(0, 0, 512, 128)

    const drawKnurlBand = (xStart: number, xEnd: number) => {
      kCtx.save()
      kCtx.beginPath()
      kCtx.rect(xStart, 0, xEnd - xStart, 128)
      kCtx.clip()
      kCtx.fillStyle = '#475569'
      kCtx.fillRect(xStart, 0, xEnd - xStart, 128)
      kCtx.strokeStyle = '#e2e8f0'
      kCtx.lineWidth = 1.4
      for (let x = xStart - 128; x < xEnd + 128; x += 6) {
        kCtx.beginPath()
        kCtx.moveTo(x, 0)
        kCtx.lineTo(x + 128, 128)
        kCtx.stroke()
        kCtx.beginPath()
        kCtx.moveTo(x + 128, 0)
        kCtx.lineTo(x, 128)
        kCtx.stroke()
      }
      kCtx.restore()
    }

    // Center knurl + Left/Right grip knurling with machined IPF power rings
    drawKnurlBand(232, 280)
    drawKnurlBand(26, 200)
    drawKnurlBand(312, 486)

    // Smooth shiny machined powerlifting ring marks
    kCtx.fillStyle = '#f8fafc'
    kCtx.fillRect(96, 0, 4, 128)
    kCtx.fillRect(412, 0, 4, 128)
    kCtx.fillRect(142, 0, 3, 128)
    kCtx.fillRect(367, 0, 3, 128)

    const knurlTex = new THREE.CanvasTexture(kCanvas)
    knurlTex.wrapS = THREE.ClampToEdgeWrapping
    knurlTex.wrapT = THREE.RepeatWrapping
    knurlTex.repeat.set(1, 2)
    knurlTex.anisotropy = 8

    // 2. Olympic Oak Hardwood Platform Texture
    const oCanvas = document.createElement('canvas')
    oCanvas.width = 512
    oCanvas.height = 512
    const oCtx = oCanvas.getContext('2d')!
    const plankCount = 8
    const plankW = 512 / plankCount
    const woodTones = ['#9a6b3f', '#8d5f36', '#a47548', '#835731', '#97693d', '#a07246', '#895c34', '#95673b']
    for (let i = 0; i < plankCount; i++) {
      const px = i * plankW
      oCtx.fillStyle = woodTones[i % woodTones.length]
      oCtx.fillRect(px, 0, plankW, 512)

      // Subtle wood grain fibers
      for (let g = 0; g < 22; g++) {
        const gx = px + ((g * 19 + i * 7) % plankW)
        oCtx.fillStyle = g % 2 === 0 ? 'rgba(42, 24, 10, 0.14)' : 'rgba(255, 224, 178, 0.08)'
        oCtx.fillRect(gx, 0, 1.5 + (g % 2), 512)
      }
      // Plank seam
      oCtx.fillStyle = 'rgba(20, 12, 6, 0.42)'
      oCtx.fillRect(px, 0, 2, 512)
    }

    // Subtle inlaid center reactor emblem on hardwood deck
    oCtx.save()
    oCtx.translate(256, 256)
    oCtx.strokeStyle = 'rgba(15, 23, 42, 0.34)'
    oCtx.lineWidth = 6
    oCtx.beginPath()
    oCtx.arc(0, 0, 88, 0, Math.PI * 2)
    oCtx.stroke()
    oCtx.strokeStyle = 'rgba(34, 211, 238, 0.32)'
    oCtx.lineWidth = 2.5
    oCtx.beginPath()
    oCtx.arc(0, 0, 74, 0, Math.PI * 2)
    oCtx.stroke()
    oCtx.fillStyle = 'rgba(15, 23, 42, 0.28)'
    oCtx.font = 'bold 28px monospace'
    oCtx.textAlign = 'center'
    oCtx.textBaseline = 'middle'
    oCtx.fillText('REACTOR', 0, -10)
    oCtx.font = 'bold 16px monospace'
    oCtx.fillText('OLYMPIC', 0, 18)
    oCtx.restore()

    const oakTex = new THREE.CanvasTexture(oCanvas)
    oakTex.colorSpace = THREE.SRGBColorSpace
    oakTex.anisotropy = 8

    // 3. Vulcanized Speckled Rubber Drop Mat Texture
    const rCanvas = document.createElement('canvas')
    rCanvas.width = 256
    rCanvas.height = 256
    const rCtx = rCanvas.getContext('2d')!
    rCtx.fillStyle = '#12161f'
    rCtx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 1600; i++) {
      const rx = (i * 73) % 256
      const ry = (i * 137 + Math.floor(i / 4) * 19) % 256
      const r = 1 + (i % 2)
      rCtx.fillStyle =
        i % 19 === 0
          ? 'rgba(56, 189, 248, 0.26)'
          : i % 5 === 0
            ? 'rgba(148, 163, 184, 0.16)'
            : 'rgba(30, 41, 59, 0.5)'
      rCtx.fillRect(rx, ry, r, r)
    }
    const rubberTex = new THREE.CanvasTexture(rCanvas)
    rubberTex.wrapS = rubberTex.wrapT = THREE.RepeatWrapping
    rubberTex.repeat.set(2, 4)
    rubberTex.colorSpace = THREE.SRGBColorSpace

    // 4. Power Rack Upright Westside Laser-Cut Holes Texture
    const uCanvas = document.createElement('canvas')
    uCanvas.width = 64
    uCanvas.height = 512
    const uCtx = uCanvas.getContext('2d')!
    uCtx.fillStyle = '#111622'
    uCtx.fillRect(0, 0, 64, 512)
    // Edge highlight
    uCtx.fillStyle = 'rgba(148, 163, 184, 0.14)'
    uCtx.fillRect(0, 0, 4, 512)
    uCtx.fillRect(60, 0, 4, 512)
    for (let y = 20; y < 496; y += 18) {
      uCtx.fillStyle = '#03060c'
      uCtx.beginPath()
      uCtx.arc(32, y, 4.2, 0, Math.PI * 2)
      uCtx.fill()
      uCtx.strokeStyle = 'rgba(148, 163, 184, 0.28)'
      uCtx.lineWidth = 1
      uCtx.stroke()
    }
    const uprightTex = new THREE.CanvasTexture(uCanvas)
    uprightTex.colorSpace = THREE.SRGBColorSpace

    // 5. Soft Ground Contact Shadow Texture (grounds platform, rack & deadlift plates realistically)
    const sCanvas = document.createElement('canvas')
    sCanvas.width = 256
    sCanvas.height = 256
    const sCtx = sCanvas.getContext('2d')!
    const sGrad = sCtx.createRadialGradient(128, 128, 18, 128, 128, 124)
    sGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)')
    sGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.35)')
    sGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)')
    sCtx.fillStyle = sGrad
    sCtx.fillRect(0, 0, 256, 256)
    const shadowTex = new THREE.CanvasTexture(sCanvas)

    // 6. Dark Architectural Gym Floor Grid Texture
    const fCanvas = document.createElement('canvas')
    fCanvas.width = 256
    fCanvas.height = 256
    const fCtx = fCanvas.getContext('2d')!
    fCtx.fillStyle = '#070b15'
    fCtx.fillRect(0, 0, 256, 256)
    fCtx.strokeStyle = 'rgba(56, 189, 248, 0.08)'
    fCtx.lineWidth = 2
    fCtx.strokeRect(2, 2, 252, 252)
    fCtx.strokeStyle = 'rgba(148, 163, 184, 0.04)'
    fCtx.lineWidth = 1
    fCtx.beginPath()
    fCtx.moveTo(128, 0)
    fCtx.lineTo(128, 256)
    fCtx.moveTo(0, 128)
    fCtx.lineTo(256, 128)
    fCtx.stroke()
    const floorTex = new THREE.CanvasTexture(fCanvas)
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping
    floorTex.repeat.set(14, 14)
    floorTex.colorSpace = THREE.SRGBColorSpace

    return { knurlTex, oakTex, rubberTex, uprightTex, shadowTex, floorTex }
  }, [])

  useEffect(() => {
    return () => {
      bundle.knurlTex.dispose()
      bundle.oakTex.dispose()
      bundle.rubberTex.dispose()
      bundle.uprightTex.dispose()
      bundle.shadowTex.dispose()
      bundle.floorTex.dispose()
    }
  }, [bundle])

  return bundle
}

/** Crisp calibrated IPF bumper plate face textures per weight & skin */
function usePlateFaceTextures(skin: BarbellSkinDef) {
  const textures = useMemo(() => {
    const makePlateTex = (weightLabel: string, baseColor: string, rimColor: string, textColor: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 256
      const ctx = canvas.getContext('2d')!

      // Base calibrated color
      ctx.fillStyle = baseColor
      ctx.fillRect(0, 0, 256, 256)

      // Subtle concentric radial mold shading for 3D depth
      const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 128)
      grad.addColorStop(0.0, 'rgba(0,0,0,0.28)')
      grad.addColorStop(0.24, 'rgba(255,255,255,0.08)')
      grad.addColorStop(0.76, 'rgba(0,0,0,0.14)')
      grad.addColorStop(0.86, 'rgba(255,255,255,0.16)')
      grad.addColorStop(0.96, 'rgba(0,0,0,0.34)')
      grad.addColorStop(1.0, 'rgba(0,0,0,0.45)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 256, 256)

      // Outer beveled accent stripe
      ctx.strokeStyle = rimColor
      ctx.lineWidth = 10
      ctx.beginPath()
      ctx.arc(128, 128, 118, 0, Math.PI * 2)
      ctx.stroke()

      // Inner recessed rib ring
      ctx.strokeStyle = 'rgba(255,255,255,0.24)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(128, 128, 94, 0, Math.PI * 2)
      ctx.stroke()

      // Center steel hub surround with 4 stainless bolts
      ctx.fillStyle = '#94a3b8'
      ctx.beginPath()
      ctx.arc(128, 128, 34, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#e2e8f0'
      ctx.lineWidth = 2
      ctx.stroke()

      for (let b = 0; b < 4; b++) {
        const ang = (b * Math.PI) / 2 + Math.PI / 4
        ctx.fillStyle = '#334155'
        ctx.beginPath()
        ctx.arc(128 + Math.cos(ang) * 25, 128 + Math.sin(ang) * 25, 3.2, 0, Math.PI * 2)
        ctx.fill()
      }

      // Bold competition weight markings (12 o'clock & 6 o'clock, both readable!)
      ctx.fillStyle = textColor
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '900 36px "Share Tech Mono", monospace'
      ctx.fillText(weightLabel, 128, 60)

      ctx.save()
      ctx.translate(128, 198)
      ctx.rotate(Math.PI)
      ctx.font = '900 30px "Share Tech Mono", monospace'
      ctx.fillText(weightLabel, 0, 0)
      ctx.restore()

      // Side brand stamps
      ctx.save()
      ctx.translate(58, 128)
      ctx.rotate(-Math.PI / 2)
      ctx.font = '800 13px "Share Tech Mono", monospace'
      ctx.fillText('REACTOR', 0, 0)
      ctx.restore()

      ctx.save()
      ctx.translate(198, 128)
      ctx.rotate(Math.PI / 2)
      ctx.font = '800 13px "Share Tech Mono", monospace'
      ctx.fillText('LBS PRO', 0, 0)
      ctx.restore()

      const tex = new THREE.CanvasTexture(canvas)
      tex.center.set(0.5, 0.5)
      tex.rotation = -Math.PI / 2
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      return tex
    }

    const p = skin.platePalette
    return {
      45: makePlateTex('45', p.p45, p.rim, p.text),
      25: makePlateTex('25', p.p25, p.rim, p.text),
      10: makePlateTex('10', p.p10, p.rim, p.text),
      5: makePlateTex('5', p.p5, p.rim, p.p5 === '#e2e8f0' ? '#0f172a' : p.text),
    } as Record<45 | 25 | 10 | 5, THREE.CanvasTexture>
  }, [skin])

  useEffect(() => {
    return () => {
      textures[45].dispose()
      textures[25].dispose()
      textures[10].dispose()
      textures[5].dispose()
    }
  }, [textures])

  return textures
}

/** Dynamic flexing Olympic shaft geometry (updated along a parabolic beam bend in useFrame!) */
function createFlexingShaftGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry()
  const rings = SHAFT_SEGMENTS_X + 1
  const rads = SHAFT_SEGMENTS_RAD + 1
  const vertCount = rings * rads
  const positions = new Float32Array(vertCount * 3)
  const normals = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const indices: number[] = []

  for (let i = 0; i < rings; i++) {
    const t = i / SHAFT_SEGMENTS_X
    const x = -SHAFT_HALF_LEN + t * (SHAFT_HALF_LEN * 2)
    for (let j = 0; j < rads; j++) {
      const v = j / SHAFT_SEGMENTS_RAD
      const theta = v * Math.PI * 2
      const idx = i * rads + j
      const ny = Math.cos(theta)
      const nz = Math.sin(theta)
      positions[idx * 3 + 0] = x
      positions[idx * 3 + 1] = ny * SHAFT_RADIUS
      positions[idx * 3 + 2] = nz * SHAFT_RADIUS
      normals[idx * 3 + 0] = 0
      normals[idx * 3 + 1] = ny
      normals[idx * 3 + 2] = nz
      uvs[idx * 2 + 0] = t
      uvs[idx * 2 + 1] = v
    }
  }

  for (let i = 0; i < SHAFT_SEGMENTS_X; i++) {
    for (let j = 0; j < SHAFT_SEGMENTS_RAD; j++) {
      const a = i * rads + j
      const b = (i + 1) * rads + j
      const c = (i + 1) * rads + (j + 1)
      const d = i * rads + (j + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4)
  return geom
}

function updateFlexingShaftGeometry(geom: THREE.BufferGeometry, whipMeters: number) {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute
  const normAttr = geom.getAttribute('normal') as THREE.BufferAttribute
  const pos = posAttr.array as Float32Array
  const norm = normAttr.array as Float32Array
  const rings = SHAFT_SEGMENTS_X + 1
  const rads = SHAFT_SEGMENTS_RAD + 1

  for (let i = 0; i < rings; i++) {
    const t = i / SHAFT_SEGMENTS_X
    const u = t * 2 - 1 // -1..+1
    const x = u * SHAFT_HALF_LEN
    const cy = -whipMeters * u * u
    // Tangent dy/dx = -2 * whip * u / SHAFT_HALF_LEN
    const slope = (-2 * whipMeters * u) / SHAFT_HALF_LEN
    const invLen = 1 / Math.hypot(1, slope)
    const nxUp = -slope * invLen
    const nyUp = invLen

    for (let j = 0; j < rads; j++) {
      const theta = (j / SHAFT_SEGMENTS_RAD) * Math.PI * 2
      const cosT = Math.cos(theta)
      const sinT = Math.sin(theta)
      const idx = (i * rads + j) * 3

      pos[idx + 0] = x + nxUp * cosT * SHAFT_RADIUS
      pos[idx + 1] = cy + nyUp * cosT * SHAFT_RADIUS
      pos[idx + 2] = sinT * SHAFT_RADIUS

      norm[idx + 0] = nxUp * cosT
      norm[idx + 1] = nyUp * cosT
      norm[idx + 2] = sinT
    }
  }
  posAttr.needsUpdate = true
  normAttr.needsUpdate = true
}

/** Analytical 2-Bone IK solver for realistic articulated chrome-carbon limbs */
function solveTwoBoneIK(
  root: THREE.Vector3,
  target: THREE.Vector3,
  len1: number,
  len2: number,
  poleDir: THREE.Vector3,
  outJoint: THREE.Vector3,
  scratchA: THREE.Vector3,
  scratchB: THREE.Vector3
) {
  scratchA.subVectors(target, root)
  const rawDist = scratchA.length()
  const maxReach = len1 + len2 - 0.008
  const minReach = Math.abs(len1 - len2) + 0.02
  const dist = THREE.MathUtils.clamp(rawDist, minReach, maxReach)

  if (rawDist > 1e-4) {
    scratchA.divideScalar(rawDist)
  } else {
    scratchA.set(0, -1, 0)
  }

  const along = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist)
  const heightSq = Math.max(0, len1 * len1 - along * along)
  const height = Math.sqrt(heightSq)

  // Project pole direction perpendicular to root->target axis
  const dot = poleDir.dot(scratchA)
  scratchB.copy(poleDir).addScaledVector(scratchA, -dot)
  if (scratchB.lengthSq() < 1e-6) {
    scratchB.set(0, 0, 1)
  } else {
    scratchB.normalize()
  }

  outJoint.copy(root).addScaledVector(scratchA, along).addScaledVector(scratchB, height)
}

/** Place a cylinder limb segment cleanly between point A and point B */
function placeLimbSegment(
  mesh: THREE.Mesh | null,
  a: THREE.Vector3,
  b: THREE.Vector3,
  scratchDir: THREE.Vector3
) {
  if (!mesh) return
  scratchDir.subVectors(b, a)
  const len = scratchDir.length()
  if (len < 1e-4) return
  mesh.position.addVectors(a, b).multiplyScalar(0.5)
  scratchDir.divideScalar(len)
  mesh.quaternion.setFromUnitVectors(UP_AXIS, scratchDir)
  mesh.scale.set(1, len, 1)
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

interface ChalkPuff {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  maxAge: number
  baseSize: number
}

interface ShockwaveRing {
  active: boolean
  x: number
  y: number
  z: number
  age: number
  duration: number
  maxScale: number
  color: THREE.Color
}

/** Single Calibrated Competition Bumper Plate mesh with raised beveled rim + steel center hub */
const BumperPlateMesh = React.memo(
  ({
    plate,
    xOffset,
    faceTex,
    baseColor,
    rimColor,
  }: {
    plate: PlateSpec
    xOffset: number
    faceTex: THREE.CanvasTexture
    baseColor: string
    rimColor: string
  }) => {
    const faceMatProps = useMemo(
      () => ({
        map: faceTex,
        roughness: 0.42,
        metalness: 0.16,
        envMapIntensity: 1.05,
      }),
      [faceTex]
    )

    return (
      <group position={[xOffset, 0, 0]}>
        {/* Main Calibrated Disc (rotated so flat faces point along ±X) */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[plate.radius, plate.radius, plate.thickness, 36]} />
          <meshStandardMaterial attach="material-0" color={baseColor} roughness={0.62} metalness={0.14} />
          <meshStandardMaterial attach="material-1" {...faceMatProps} />
          <meshStandardMaterial attach="material-2" {...faceMatProps} />
        </mesh>

        {/* Raised Outer Bevel Lip Torus (left & right faces catch realistic specular rim light!) */}
        <mesh position={[-plate.thickness * 0.44, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[plate.radius - 0.012, 0.0085, 10, 36]} />
          <meshStandardMaterial color={rimColor} roughness={0.34} metalness={0.42} />
        </mesh>
        <mesh position={[plate.thickness * 0.44, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[plate.radius - 0.012, 0.0085, 10, 36]} />
          <meshStandardMaterial color={rimColor} roughness={0.34} metalness={0.42} />
        </mesh>

        {/* Stainless Center Bushing Collar */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.044, 0.044, plate.thickness + 0.003, 24]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.14} envMapIntensity={1.5} />
        </mesh>
      </group>
    )
  }
)

export const BarbellReactorScene: React.FC<BarbellReactorSceneProps> = ({
  liveRef,
  liftStyle,
  weightLbs,
  skinId,
  isFullscreen,
  reducedMotion,
}) => {
  const envTexture = useReactorEnvironment()
  const arenaTextures = useArenaTextures()
  const skin = useMemo(() => getBarbellSkin(skinId), [skinId])
  const plateFaceTextures = usePlateFaceTextures(skin)
  const plates = useMemo(() => getCalibratedPlates(weightLbs), [weightLbs])
  const { camera, size } = useThree()

  const shaftGeom = useMemo(() => createFlexingShaftGeometry(), [])
  const motesGeom = useMemo(() => {
    const count = 90
    const geom = new THREE.BufferGeometry()
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random spread for pure render
      const s1 = Math.sin(i * 12.9898) * 43758.5453
      const s2 = Math.sin(i * 78.233 + 1.7) * 43758.5453
      const s3 = Math.sin(i * 39.425 + 4.2) * 43758.5453
      const r1 = s1 - Math.floor(s1)
      const r2 = s2 - Math.floor(s2)
      const r3 = s3 - Math.floor(s3)
      positions[i * 3 + 0] = (r1 - 0.5) * 6.8
      positions[i * 3 + 1] = 0.25 + r2 * 3.1
      positions[i * 3 + 2] = -2.2 + r3 * 3.6
    }
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geom
  }, [])
  useEffect(() => {
    return () => {
      shaftGeom.dispose()
      motesGeom.dispose()
    }
  }, [shaftGeom, motesGeom])

  // Compute plate sleeve offsets (symmetric on left & right chrome sleeves)
  const plateLayout = useMemo(() => {
    const items: Array<{ plate: PlateSpec; centerOffset: number; idx: number }> = []
    let cursor = 0.022 // starts just outside the machined bronze/chrome inner flange
    for (let idx = 0; idx < plates.length; idx++) {
      const plate = plates[idx]
      items.push({ plate, centerOffset: cursor + plate.thickness * 0.5, idx })
      cursor += plate.thickness + 0.0025
    }
    const collarOffset = cursor + 0.024
    return { items, collarOffset }
  }, [plates])

  // Scene refs for zero-React-overhead 60fps animation
  const barbellRootRef = useRef<THREE.Group>(null)
  const leftSleeveRef = useRef<THREE.Group>(null)
  const rightSleeveRef = useRef<THREE.Group>(null)
  const leftPlatesRef = useRef<THREE.Group>(null)
  const rightPlatesRef = useRef<THREE.Group>(null)
  const shaftMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const sleeveMatLeftRef = useRef<THREE.MeshStandardMaterial>(null)
  const sleeveMatRightRef = useRef<THREE.MeshStandardMaterial>(null)
  const collarRingLeftMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const collarRingRightMatRef = useRef<THREE.MeshBasicMaterial>(null)

  const benchGroupRef = useRef<THREE.Group>(null)
  const jCupsGroupRef = useRef<THREE.Group>(null)
  const safetyPinsGroupRef = useRef<THREE.Group>(null)
  const safetyPinGlowMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const platformLedMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const rackTopLedMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const barLightRef = useRef<THREE.PointLight>(null)

  // Articulated Chrome-Carbon Kinetic Athlete Rig refs
  const torsoGroupRef = useRef<THREE.Group>(null)
  const coreRingMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const visorMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const shoulderLRef = useRef<THREE.Mesh>(null)
  const shoulderRRef = useRef<THREE.Mesh>(null)
  const hipLRef = useRef<THREE.Mesh>(null)
  const hipRRef = useRef<THREE.Mesh>(null)
  const upperArmLRef = useRef<THREE.Mesh>(null)
  const forearmLRef = useRef<THREE.Mesh>(null)
  const elbowLRef = useRef<THREE.Mesh>(null)
  const handLRef = useRef<THREE.Group>(null)
  const upperArmRRef = useRef<THREE.Mesh>(null)
  const forearmRRef = useRef<THREE.Mesh>(null)
  const elbowRRef = useRef<THREE.Mesh>(null)
  const handRRef = useRef<THREE.Group>(null)
  const thighLRef = useRef<THREE.Mesh>(null)
  const shinLRef = useRef<THREE.Mesh>(null)
  const kneeLRef = useRef<THREE.Mesh>(null)
  const footLRef = useRef<THREE.Mesh>(null)
  const thighRRef = useRef<THREE.Mesh>(null)
  const shinRRef = useRef<THREE.Mesh>(null)
  const kneeRRef = useRef<THREE.Mesh>(null)
  const footRRef = useRef<THREE.Mesh>(null)
  const wristWrapLMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const wristWrapRMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const auraHaloRef = useRef<THREE.Mesh>(null)
  const auraHaloMatRef = useRef<THREE.MeshBasicMaterial>(null)
  const motesRef = useRef<THREE.Points>(null)

  // VFX refs
  const sparksRef = useRef<THREE.InstancedMesh>(null)
  const chalkRef = useRef<THREE.InstancedMesh>(null)
  const shockwaveMeshRefs = useRef<(THREE.Mesh | null)[]>([])
  const shockwaveMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([])

  // Particle pools & animation memory
  const elapsedRef = useRef(0)
  const shakeRef = useRef(0)
  const smoothHeightRef = useRef(0)
  const prevWhipRef = useRef(-999)
  const camRef = useRef({ x: 0.62, y: 1.52, z: 3.35, lookX: 0, lookY: 1.32, lookZ: 0.25 })
  const ledColorRef = useRef(new THREE.Color('#22d3ee'))
  const targetColorRef = useRef(new THREE.Color('#22d3ee'))

  const dummyObj = useMemo(() => new THREE.Object3D(), [])
  const zeroMatrix = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), [])

  // Reusable scratch vectors (zero per-frame GC!)
  const vecs = useMemo(
    () => ({
      sL: new THREE.Vector3(),
      sR: new THREE.Vector3(),
      hL: new THREE.Vector3(),
      hR: new THREE.Vector3(),
      eL: new THREE.Vector3(),
      eR: new THREE.Vector3(),
      hipL: new THREE.Vector3(),
      hipR: new THREE.Vector3(),
      kL: new THREE.Vector3(),
      kR: new THREE.Vector3(),
      fL: new THREE.Vector3(),
      fR: new THREE.Vector3(),
      poleL: new THREE.Vector3(),
      poleR: new THREE.Vector3(),
      legPole: new THREE.Vector3(0, 0.1, 1),
      dir: new THREE.Vector3(),
      tmpA: new THREE.Vector3(),
      tmpB: new THREE.Vector3(),
    }),
    []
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
      size: 0.03,
      color: new THREE.Color('#38bdf8'),
    }))
  )

  const chalkPoolRef = useRef<ChalkPuff[]>(
    Array.from({ length: MAX_CHALK }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.7,
      baseSize: 0.06,
    }))
  )

  const shockwavesRef = useRef<ShockwaveRing[]>(
    Array.from({ length: MAX_SHOCKWAVES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      duration: 0.45,
      maxScale: 2.2,
      color: new THREE.Color('#22d3ee'),
    }))
  )

  const spawnSparks = (x: number, y: number, z: number, colorHex: string, count: number, spread = 1.0) => {
    const pool = sparksPoolRef.current
    let spawned = 0
    for (let i = 0; i < pool.length && spawned < count; i++) {
      const p = pool[i]
      if (!p.active) {
        p.active = true
        p.x = x + (Math.random() - 0.5) * 0.28
        p.y = y + (Math.random() - 0.5) * 0.14
        p.z = z + (Math.random() - 0.5) * 0.18
        const angle = Math.random() * Math.PI * 2
        const spd = (1.1 + Math.random() * 2.8) * spread
        p.vx = Math.cos(angle) * spd
        p.vy = Math.sin(angle) * spd * 0.75 + 0.9
        p.vz = (Math.random() - 0.5) * 2.2 * spread
        p.maxLife = 0.34 + Math.random() * 0.38
        p.life = p.maxLife
        p.size = 0.022 + Math.random() * 0.032
        p.color.set(colorHex)
        spawned++
      }
    }
  }

  const spawnChalk = (x: number, y: number, z: number, count: number, speed = 0.65) => {
    const pool = chalkPoolRef.current
    let spawned = 0
    for (let i = 0; i < pool.length && spawned < count; i++) {
      const c = pool[i]
      if (!c.active) {
        c.active = true
        c.x = x + (Math.random() - 0.5) * 0.22
        c.y = y + (Math.random() - 0.5) * 0.12
        c.z = z + (Math.random() - 0.5) * 0.16
        const ang = Math.random() * Math.PI * 2
        c.vx = Math.cos(ang) * (0.2 + Math.random() * speed)
        c.vy = 0.25 + Math.random() * speed * 0.9
        c.vz = Math.sin(ang) * (0.2 + Math.random() * speed)
        c.age = 0
        c.maxAge = 0.55 + Math.random() * 0.55
        c.baseSize = 0.038 + Math.random() * 0.048
        spawned++
      }
    }
  }

  const spawnShockwave = (x: number, y: number, z: number, colorHex: string, maxScale = 2.0) => {
    const pool = shockwavesRef.current
    let slot = pool.find((s) => !s.active)
    if (!slot) {
      slot = pool.reduce((oldest, curr) => (curr.age > oldest.age ? curr : oldest), pool[0])
    }
    slot.active = true
    slot.x = x
    slot.y = y
    slot.z = z
    slot.age = 0
    slot.duration = 0.42
    slot.maxScale = maxScale
    slot.color.set(colorHex)
  }

  // Initialize instanced buffers cleanly
  useEffect(() => {
    if (sparksRef.current) {
      const initColor = new THREE.Color('#22d3ee')
      for (let i = 0; i < MAX_SPARKS; i++) {
        sparksRef.current.setMatrixAt(i, zeroMatrix)
        sparksRef.current.setColorAt(i, initColor)
      }
      sparksRef.current.instanceMatrix.needsUpdate = true
      if (sparksRef.current.instanceColor) sparksRef.current.instanceColor.needsUpdate = true
    }
    if (chalkRef.current) {
      for (let i = 0; i < MAX_CHALK; i++) {
        chalkRef.current.setMatrixAt(i, zeroMatrix)
      }
      chalkRef.current.instanceMatrix.needsUpdate = true
    }
  }, [zeroMatrix])

  useFrame((_state, rawDelta) => {
    const dt = Math.min(0.05, rawDelta)
    elapsedRef.current += dt
    const t = elapsedRef.current
    const live = liveRef.current

    const styleCfg = LIFT_STYLES.find((s) => s.id === liftStyle) ?? LIFT_STYLES[0]
    const gripX = styleCfg.gripHalfWidth

    // Smooth bar height for organic metallic weight inertia
    const followSpeed = live.phase === 'GRIND' ? 22 : live.phase === 'MISS' ? 18 : 16
    smoothHeightRef.current = damp(smoothHeightRef.current, live.liftHeight, followSpeed, dt)
    const h = smoothHeightRef.current

    // Physical bar start/end coordinates by lift style
    const barZ = liftStyle === 'deadlift' ? 0.46 : liftStyle === 'bench' ? 0.36 : 0.36
    const startY = liftStyle === 'deadlift' ? PLATFORM_TOP + 0.225 : liftStyle === 'bench' ? 0.78 : 1.4
    const endY = liftStyle === 'deadlift' ? 0.88 : liftStyle === 'bench' ? 1.3 : 2.1
    const barY = startY + h * (endY - startY)

    // Elastic steel bar whip harmonic spring (heavier loads = more authentic Olympic bar flex!)
    const loadFactor = Math.max(0.15, (live.weightLbs - 45) / 450)
    const restWhip = 0.004 + loadFactor * 0.022
    const isDeadliftSlack = liftStyle === 'deadlift' && h > 0.01 && h < 0.18
    const targetWhip =
      liftStyle === 'deadlift' && h <= 0.01
        ? 0.001
        : isDeadliftSlack
          ? restWhip * 2.1
          : restWhip * (1 + (live.phase === 'GRIND' ? 0.65 : 0))

    const springK = 195
    const damping = 9.5
    const accel = (targetWhip - live.whipPos) * springK - live.whipVel * damping
    live.whipVel += accel * dt
    live.whipPos = THREE.MathUtils.clamp(live.whipPos + live.whipVel * dt, -0.02, 0.088)
    live.plateRattle = Math.max(0, live.plateRattle - dt * 2.4)

    // Consume FX events queued by game engine
    if (live.fxQueue.length > 0) {
      for (let i = 0; i < live.fxQueue.length; i++) {
        const ev = live.fxQueue[i]
        switch (ev.type) {
          case 'clean':
            spawnSparks(-0.82, barY, barZ, '#2dd4bf', 14, 1.0)
            spawnSparks(0.82, barY, barZ, '#2dd4bf', 14, 1.0)
            spawnShockwave(0, barY, barZ, '#2dd4bf', 1.8)
            live.whipVel += 0.32 * loadFactor
            live.plateRattle = 0.65
            shakeRef.current = Math.max(shakeRef.current, 0.04)
            break
          case 'perfect':
            spawnSparks(-0.82, barY, barZ, '#fbbf24', 22, 1.35)
            spawnSparks(0.82, barY, barZ, '#fbbf24', 22, 1.35)
            spawnSparks(0, barY, barZ, '#38bdf8', 12, 1.1)
            spawnShockwave(0, barY, barZ, '#fbbf24', 2.45)
            live.whipVel += 0.52 * loadFactor
            live.plateRattle = 0.9
            shakeRef.current = Math.max(shakeRef.current, 0.075)
            break
          case 'pr':
            spawnSparks(-0.84, barY, barZ, '#fde047', 26, 1.55)
            spawnSparks(0.84, barY, barZ, '#f59e0b', 26, 1.55)
            spawnSparks(0, barY + 0.1, barZ, '#22d3ee', 18, 1.4)
            spawnShockwave(0, barY, barZ, '#fde047', 3.0)
            spawnShockwave(0, PLATFORM_TOP + 0.02, barZ, '#22d3ee', 2.5)
            live.whipVel += 0.65 * loadFactor
            live.plateRattle = 1.0
            shakeRef.current = Math.max(shakeRef.current, 0.11)
            break
          case 'grind-tap':
            spawnChalk(-gripX, barY, barZ, 3, 0.45)
            spawnChalk(gripX, barY, barZ, 3, 0.45)
            spawnSparks(0, barY, barZ, '#f59e0b', 5, 0.7)
            live.whipVel += 0.18 * loadFactor
            live.plateRattle = Math.max(live.plateRattle, 0.55)
            shakeRef.current = Math.max(shakeRef.current, 0.032)
            break
          case 'chalk':
            spawnChalk(-gripX, barY, barZ, 18, 0.85)
            spawnChalk(gripX, barY, barZ, 18, 0.85)
            spawnShockwave(0, barY, barZ, '#e2e8f0', 1.4)
            break
          case 'overdrive':
            spawnSparks(0, barY, barZ, '#34d399', 26, 1.45)
            spawnSparks(0, barY, barZ, '#22d3ee', 20, 1.25)
            spawnShockwave(0, barY, barZ, '#34d399', 2.8)
            shakeRef.current = Math.max(shakeRef.current, 0.085)
            break
          case 'saved':
            spawnSparks(-0.58, startY, barZ, '#38bdf8', 20, 1.15)
            spawnSparks(0.58, startY, barZ, '#38bdf8', 20, 1.15)
            spawnShockwave(0, startY, barZ, '#38bdf8', 2.1)
            live.whipVel -= 0.45
            live.plateRattle = 0.85
            shakeRef.current = Math.max(shakeRef.current, 0.065)
            break
          case 'miss':
            spawnChalk(-0.82, PLATFORM_TOP + 0.08, barZ, 14, 1.1)
            spawnChalk(0.82, PLATFORM_TOP + 0.08, barZ, 14, 1.1)
            spawnSparks(-0.82, PLATFORM_TOP + 0.1, barZ, '#fb7185', 14, 0.95)
            spawnSparks(0.82, PLATFORM_TOP + 0.1, barZ, '#fb7185', 14, 0.95)
            spawnShockwave(0, PLATFORM_TOP + 0.02, barZ, '#fb7185', 2.3)
            live.whipVel -= 0.55 * loadFactor
            live.plateRattle = 1.0
            shakeRef.current = Math.max(shakeRef.current, 0.12)
            break
          case 'plate':
            live.plateRattle = 0.55
            live.whipVel += 0.14
            spawnSparks(-0.84, barY, barZ, skin.accentColor, 6, 0.65)
            spawnSparks(0.84, barY, barZ, skin.accentColor, 6, 0.65)
            break
        }
      }
      live.fxQueue.length = 0
    }

    // Subtle grind tremor on barbell
    const isGrinding = live.phase === 'GRIND'
    const tremorX = isGrinding && !reducedMotion ? Math.sin(t * 58) * 0.011 : 0
    const tremorY = isGrinding && !reducedMotion ? Math.cos(t * 71) * 0.006 : 0
    const tremorRoll = isGrinding && !reducedMotion ? Math.sin(t * 36) * 0.018 : 0

    // Update flexing bar geometry if whip changed meaningfully
    if (Math.abs(live.whipPos - prevWhipRef.current) > 0.00015) {
      updateFlexingShaftGeometry(shaftGeom, live.whipPos)
      prevWhipRef.current = live.whipPos
    }

    // Position barbell root + bent chrome sleeves + plate micro-rattle
    if (barbellRootRef.current) {
      barbellRootRef.current.position.set(tremorX, barY + tremorY, barZ)
      barbellRootRef.current.rotation.z = tremorRoll
    }

    const tipSlopeAngle = Math.atan((-2 * live.whipPos) / SHAFT_HALF_LEN)
    const rattleX = live.plateRattle > 0.02 ? Math.sin(t * 68) * 0.006 * live.plateRattle : 0
    const rattleRoll = live.plateRattle > 0.02 ? Math.cos(t * 52) * 0.018 * live.plateRattle : 0

    if (leftSleeveRef.current) {
      leftSleeveRef.current.position.set(-SHAFT_HALF_LEN, -live.whipPos, 0)
      leftSleeveRef.current.rotation.z = -tipSlopeAngle
    }
    if (rightSleeveRef.current) {
      rightSleeveRef.current.position.set(SHAFT_HALF_LEN, -live.whipPos, 0)
      rightSleeveRef.current.rotation.z = tipSlopeAngle
    }
    if (leftPlatesRef.current) {
      leftPlatesRef.current.position.x = -rattleX
      leftPlatesRef.current.rotation.z = rattleRoll
    }
    if (rightPlatesRef.current) {
      rightPlatesRef.current.position.x = rattleX
      rightPlatesRef.current.rotation.z = -rattleRoll
    }

    // Prismatic / Overdrive dynamic barbell metallic accents
    const isOverdrive = live.overdriveTimer > 0
    const isFire = live.streak >= 3
    if (skin.prismatic && !isOverdrive) {
      targetColorRef.current.setHSL((t * 0.28) % 1, 0.9, 0.62)
    } else if (live.phase === 'MISS') {
      targetColorRef.current.set('#fb7185')
    } else if (live.phase === 'SAVED') {
      targetColorRef.current.set('#38bdf8')
    } else if (isGrinding) {
      targetColorRef.current.set('#f59e0b')
    } else if (isOverdrive) {
      targetColorRef.current.set('#34d399')
    } else if (live.phase === 'HIT' && live.lastHitPerfect) {
      targetColorRef.current.set('#fbbf24')
    } else if (isFire) {
      targetColorRef.current.set('#f59e0b')
    } else {
      targetColorRef.current.set(skin.accentColor)
    }
    ledColorRef.current.lerp(targetColorRef.current, Math.min(1, dt * 9))

    if (collarRingLeftMatRef.current) collarRingLeftMatRef.current.color.copy(ledColorRef.current)
    if (collarRingRightMatRef.current) collarRingRightMatRef.current.color.copy(ledColorRef.current)
    if (coreRingMatRef.current) coreRingMatRef.current.color.copy(ledColorRef.current)
    if (visorMatRef.current) visorMatRef.current.color.copy(ledColorRef.current)
    if (wristWrapLMatRef.current) {
      wristWrapLMatRef.current.color.set(live.chalkRepsLeft > 0 ? '#f8fafc' : ledColorRef.current.getStyle())
    }
    if (wristWrapRMatRef.current) {
      wristWrapRMatRef.current.color.set(live.chalkRepsLeft > 0 ? '#f8fafc' : ledColorRef.current.getStyle())
    }
    if (platformLedMatRef.current) {
      platformLedMatRef.current.color.copy(ledColorRef.current)
      platformLedMatRef.current.emissive.copy(ledColorRef.current)
      platformLedMatRef.current.emissiveIntensity = isOverdrive || isGrinding ? 2.1 : 1.25
    }
    if (rackTopLedMatRef.current) {
      rackTopLedMatRef.current.color.copy(ledColorRef.current)
      rackTopLedMatRef.current.emissive.copy(ledColorRef.current)
    }
    if (barLightRef.current) {
      barLightRef.current.position.set(0, barY + 0.55, barZ + 0.85)
      barLightRef.current.color.copy(ledColorRef.current)
      barLightRef.current.intensity = isOverdrive ? 3.2 : isGrinding ? 2.6 : 1.85
    }

    if (shaftMatRef.current && sleeveMatLeftRef.current && sleeveMatRightRef.current) {
      shaftMatRef.current.color.set(skin.shaftColor)
      shaftMatRef.current.metalness = skin.shaftMetalness
      shaftMatRef.current.roughness = skin.shaftRoughness
      sleeveMatLeftRef.current.color.set(skin.sleeveColor)
      sleeveMatLeftRef.current.metalness = skin.sleeveMetalness
      sleeveMatLeftRef.current.roughness = skin.sleeveRoughness
      sleeveMatRightRef.current.color.set(skin.sleeveColor)
      sleeveMatRightRef.current.metalness = skin.sleeveMetalness
      sleeveMatRightRef.current.roughness = skin.sleeveRoughness
    }

    // Smoothly stage Competition Bench, J-Cups & Safety Spotter Pins per lift style
    if (benchGroupRef.current) {
      const targetBenchZ = liftStyle === 'bench' ? 0.68 : -1.55
      const targetBenchScale = liftStyle === 'bench' ? 1 : 0.001
      benchGroupRef.current.position.z = damp(benchGroupRef.current.position.z, targetBenchZ, 9, dt)
      const sc = damp(benchGroupRef.current.scale.x, targetBenchScale, 10, dt)
      benchGroupRef.current.scale.setScalar(sc)
      benchGroupRef.current.visible = sc > 0.02
    }

    if (jCupsGroupRef.current) {
      const targetJcupY = liftStyle === 'ohp' ? 1.41 : liftStyle === 'bench' ? 0.84 : 0.42
      jCupsGroupRef.current.position.y = damp(jCupsGroupRef.current.position.y, targetJcupY, 10, dt)
      jCupsGroupRef.current.visible = liftStyle !== 'deadlift'
    }

    if (safetyPinsGroupRef.current) {
      const pinTargetY = liftStyle === 'bench' ? 0.68 : 1.12
      safetyPinsGroupRef.current.position.y = damp(safetyPinsGroupRef.current.position.y, pinTargetY, 10, dt)
      safetyPinsGroupRef.current.visible = liftStyle !== 'deadlift'
      const pinsArmed = live.safetyPinsLeft > 0
      for (const mat of safetyPinGlowMatRefs.current) {
        if (!mat) continue
        mat.emissive.set(pinsArmed ? '#38bdf8' : '#1e293b')
        mat.emissiveIntensity = pinsArmed ? 1.35 : 0.15
      }
    }

    // =========================================================================
    // Articulated Chrome-Carbon Kinetic Athlete Rig (Exact Analytical 2-Bone IK)
    // =========================================================================
    const gripRatio = gripX / SHAFT_HALF_LEN
    const gripFlexDy = -live.whipPos * gripRatio * gripRatio
    const handY = barY + tremorY + gripFlexDy
    vecs.hL.set(-gripX + tremorX, handY, barZ)
    vecs.hR.set(gripX + tremorX, handY, barZ)

    const upperArmLen = 0.34
    const forearmLen = 0.34
    const thighLen = 0.45
    const shinLen = 0.45

    if (liftStyle === 'ohp') {
      // Standing braced inside rack; natural vertical forearms directly under wrists!
      const torsoLean = THREE.MathUtils.lerp(-0.07, 0.05, h)
      const hipY = 0.96
      const hipZ = 0.22 - (1 - h) * 0.02
      if (torsoGroupRef.current) {
        torsoGroupRef.current.position.set(tremorX * 0.35, hipY + 0.27, hipZ)
        torsoGroupRef.current.rotation.set(torsoLean, 0, 0)
      }
      vecs.sL.set(-0.24 + tremorX * 0.4, 1.48, hipZ + 0.02 + Math.sin(torsoLean) * 0.42)
      vecs.sR.set(0.24 + tremorX * 0.4, 1.48, hipZ + 0.02 + Math.sin(torsoLean) * 0.42)
      // Elbows sit naturally shoulder-width down & slightly forward beneath the bar (never pinched inward!)
      vecs.poleL.set(-0.62, -0.76, 0.52)
      vecs.poleR.set(0.62, -0.76, 0.52)

      vecs.hipL.set(-0.145, hipY, hipZ)
      vecs.hipR.set(0.145, hipY, hipZ)
      vecs.fL.set(-0.18, PLATFORM_TOP + 0.04, 0.26)
      vecs.fR.set(0.18, PLATFORM_TOP + 0.04, 0.26)
    } else if (liftStyle === 'bench') {
      // Reclined on Competition Bench pad (pad top = 0.50m)
      if (torsoGroupRef.current) {
        torsoGroupRef.current.position.set(tremorX * 0.25, 0.61, 0.56)
        torsoGroupRef.current.rotation.set(-Math.PI / 2 + 0.06, 0, 0)
      }
      vecs.sL.set(-0.23 + tremorX * 0.3, 0.63, 0.36)
      vecs.sR.set(0.23 + tremorX * 0.3, 0.63, 0.36)
      vecs.poleL.set(-0.74, -0.58, 0.34)
      vecs.poleR.set(0.74, -0.58, 0.34)

      vecs.hipL.set(-0.145, 0.59, 0.84)
      vecs.hipR.set(0.145, 0.59, 0.84)
      vecs.fL.set(-0.24, PLATFORM_TOP + 0.04, 1.24)
      vecs.fR.set(0.24, PLATFORM_TOP + 0.04, 1.24)
    } else {
      // Deadlift: authentic hip hinge -> upright lockout!
      const hingePitch = THREE.MathUtils.lerp(0.84, 0.05, h)
      const hipY = THREE.MathUtils.lerp(0.76, 0.96, h)
      const hipZ = THREE.MathUtils.lerp(0.06, 0.33, h)
      const torsoHalf = 0.27
      const torsoCenterY = hipY + Math.cos(hingePitch) * torsoHalf
      const torsoCenterZ = hipZ + Math.sin(hingePitch) * torsoHalf

      if (torsoGroupRef.current) {
        torsoGroupRef.current.position.set(tremorX * 0.35, torsoCenterY, torsoCenterZ)
        torsoGroupRef.current.rotation.set(hingePitch, 0, 0)
      }

      const shoulderY = hipY + Math.cos(hingePitch) * 0.51
      const shoulderZ = hipZ + Math.sin(hingePitch) * 0.51
      vecs.sL.set(-0.23 + tremorX * 0.4, shoulderY, shoulderZ)
      vecs.sR.set(0.23 + tremorX * 0.4, shoulderY, shoulderZ)
      vecs.poleL.set(-0.25, 0.0, -0.95)
      vecs.poleR.set(0.25, 0.0, -0.95)

      vecs.hipL.set(-0.145, hipY, hipZ)
      vecs.hipR.set(0.145, hipY, hipZ)
      vecs.fL.set(-0.19, PLATFORM_TOP + 0.04, 0.38)
      vecs.fR.set(0.19, PLATFORM_TOP + 0.04, 0.38)
    }

    if (shoulderLRef.current) shoulderLRef.current.position.copy(vecs.sL)
    if (shoulderRRef.current) shoulderRRef.current.position.copy(vecs.sR)
    if (hipLRef.current) hipLRef.current.position.copy(vecs.hipL)
    if (hipRRef.current) hipRRef.current.position.copy(vecs.hipR)

    // Solve Left & Right Arm IK
    solveTwoBoneIK(vecs.sL, vecs.hL, upperArmLen, forearmLen, vecs.poleL, vecs.eL, vecs.tmpA, vecs.tmpB)
    solveTwoBoneIK(vecs.sR, vecs.hR, upperArmLen, forearmLen, vecs.poleR, vecs.eR, vecs.tmpA, vecs.tmpB)

    placeLimbSegment(upperArmLRef.current, vecs.sL, vecs.eL, vecs.dir)
    placeLimbSegment(forearmLRef.current, vecs.eL, vecs.hL, vecs.dir)
    placeLimbSegment(upperArmRRef.current, vecs.sR, vecs.eR, vecs.dir)
    placeLimbSegment(forearmRRef.current, vecs.eR, vecs.hR, vecs.dir)

    if (elbowLRef.current) elbowLRef.current.position.copy(vecs.eL)
    if (elbowRRef.current) elbowRRef.current.position.copy(vecs.eR)
    if (handLRef.current) handLRef.current.position.copy(vecs.hL)
    if (handRRef.current) handRRef.current.position.copy(vecs.hR)

    // Solve Left & Right Leg IK
    solveTwoBoneIK(vecs.hipL, vecs.fL, thighLen, shinLen, vecs.legPole, vecs.kL, vecs.tmpA, vecs.tmpB)
    solveTwoBoneIK(vecs.hipR, vecs.fR, thighLen, shinLen, vecs.legPole, vecs.kR, vecs.tmpA, vecs.tmpB)

    placeLimbSegment(thighLRef.current, vecs.hipL, vecs.kL, vecs.dir)
    placeLimbSegment(shinLRef.current, vecs.kL, vecs.fL, vecs.dir)
    placeLimbSegment(thighRRef.current, vecs.hipR, vecs.kR, vecs.dir)
    placeLimbSegment(shinRRef.current, vecs.kR, vecs.fR, vecs.dir)

    if (kneeLRef.current) kneeLRef.current.position.copy(vecs.kL)
    if (kneeRRef.current) kneeRRef.current.position.copy(vecs.kR)
    if (footLRef.current) footLRef.current.position.set(vecs.fL.x, PLATFORM_TOP + 0.032, vecs.fL.z + 0.05)
    if (footRRef.current) footRRef.current.position.set(vecs.fR.x, PLATFORM_TOP + 0.032, vecs.fR.z + 0.05)

    // =========================================================================
    // Dynamic Cinematic Camera (smoothly frames each lift + grind close-up!)
    // =========================================================================
    const idleDriftX = reducedMotion ? 0 : Math.sin(t * 0.42) * 0.14
    const idleDriftY = reducedMotion ? 0 : Math.cos(t * 0.31) * 0.05
    const fsZoom = isFullscreen ? 0.92 : 1.0
    const grindZoom = isGrinding ? 0.84 : 1.0

    let targetCamX = 0.62
    let targetCamY = 1.56
    let targetCamZ = 3.25
    let targetLookY = 1.46
    let targetLookZ = 0.28

    if (auraHaloRef.current && auraHaloMatRef.current) {
      const showHalo = isOverdrive || isFire || isGrinding || live.phase === 'HIT'
      auraHaloRef.current.visible = showHalo
      if (showHalo) {
        auraHaloRef.current.position.set(0, barY, barZ - 0.14)
        auraHaloRef.current.rotation.z = t * (isOverdrive ? 1.8 : 0.9)
        const pulse = 1 + (reducedMotion ? 0 : Math.sin(t * 7.5) * 0.06)
        auraHaloRef.current.scale.setScalar(pulse)
        auraHaloMatRef.current.color.copy(ledColorRef.current)
        auraHaloMatRef.current.opacity = isOverdrive ? 0.58 : isGrinding ? 0.52 : 0.38
      }
    }

    if (motesRef.current && !reducedMotion) {
      motesRef.current.rotation.y = Math.sin(t * 0.08) * 0.06
      motesRef.current.position.y = Math.sin(t * 0.25) * 0.08
    }

    if (liftStyle === 'bench') {
      targetCamX = 1.56
      targetCamY = 1.52
      targetCamZ = 2.86
      targetLookY = 0.88 + h * 0.18
      targetLookZ = 0.52
    } else if (liftStyle === 'deadlift') {
      targetCamX = 0.86
      targetCamY = 0.98 + h * 0.24
      targetCamZ = 3.04
      targetLookY = 0.72 + h * 0.28
      targetLookZ = 0.38
    } else {
      targetCamX = 0.64
      targetCamY = 1.48 + h * 0.24
      targetCamZ = 3.36
      targetLookY = 1.38 + h * 0.34
      targetLookZ = 0.28
    }

    // Adapt camera distance smoothly for narrow portrait mobile screens so full 2.2m barbell & plates stay framed!
    const aspect = size.width / Math.max(1, size.height)
    const portraitZoom = aspect < 1.0 ? THREE.MathUtils.clamp(1.08 / Math.max(0.58, aspect), 1.0, 1.52) : 1.0

    const cb = camRef.current
    cb.x = damp(cb.x, (targetCamX + idleDriftX) * grindZoom, 4.5, dt)
    cb.y = damp(cb.y, targetCamY + idleDriftY, 4.5, dt)
    cb.z = damp(cb.z, targetCamZ * fsZoom * grindZoom * portraitZoom, 4.5, dt)
    cb.lookX = damp(cb.lookX, 0, 6.0, dt)
    cb.lookY = damp(cb.lookY, targetLookY, 5.5, dt)
    cb.lookZ = damp(cb.lookZ, targetLookZ, 5.5, dt)

    shakeRef.current *= Math.exp(-11.5 * dt)
    const shakeMag = reducedMotion ? 0 : shakeRef.current + (isGrinding ? 0.014 : 0)
    const shX = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0
    const shY = shakeMag > 0.002 ? (Math.random() - 0.5) * shakeMag : 0

    camera.position.set(cb.x + shX, cb.y + shY, cb.z)
    camera.lookAt(cb.lookX, cb.lookY, cb.lookZ)

    // =========================================================================
    // Update Sparks, Magnesium Chalk Dust, and Expanding Shockwave Rings
    // =========================================================================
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
            p.vy -= 5.8 * dt
            p.x += p.vx * dt
            p.y = Math.max(PLATFORM_TOP + 0.01, p.y + p.vy * dt)
            p.z += p.vz * dt
            const sc = p.size * (p.life / p.maxLife)
            dummyObj.position.set(p.x, p.y, p.z)
            dummyObj.rotation.set(p.life * 9, p.life * 7, 0)
            dummyObj.scale.setScalar(sc)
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

    if (chalkRef.current) {
      const pool = chalkPoolRef.current
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i]
        if (c.active) {
          c.age += dt
          if (c.age >= c.maxAge) {
            c.active = false
            chalkRef.current.setMatrixAt(i, zeroMatrix)
          } else {
            const p = c.age / c.maxAge
            c.vx *= 1 - dt * 2.2
            c.vy += 0.12 * dt
            c.vz *= 1 - dt * 2.2
            c.x += c.vx * dt
            c.y += c.vy * dt
            c.z += c.vz * dt
            const sc = c.baseSize * (0.65 + p * 1.65) * (1 - p)
            dummyObj.position.set(c.x, c.y, c.z)
            dummyObj.rotation.set(p * 2, p * 3, 0)
            dummyObj.scale.setScalar(Math.max(0.001, sc))
            dummyObj.updateMatrix()
            chalkRef.current.setMatrixAt(i, dummyObj.matrix)
          }
        } else {
          chalkRef.current.setMatrixAt(i, zeroMatrix)
        }
      }
      chalkRef.current.instanceMatrix.needsUpdate = true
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
          const p = sw.age / sw.duration
          const ease = 1 - (1 - p) * (1 - p)
          mesh.visible = true
          mesh.position.set(sw.x, sw.y, sw.z)
          mesh.scale.setScalar(0.32 + ease * sw.maxScale)
          mat.color.copy(sw.color)
          mat.opacity = (1 - p) * 0.78
        }
      } else {
        mesh.visible = false
      }
    }
  })

  const plateColorForWeight = (w: 45 | 25 | 10 | 5): string => {
    if (w === 45) return skin.platePalette.p45
    if (w === 25) return skin.platePalette.p25
    if (w === 10) return skin.platePalette.p10
    return skin.platePalette.p5
  }

  return (
    <>
      <color attach="background" args={['#040712']} />
      <fog attach="fog" args={['#040712', 6.5, 16.5]} />
      {envTexture && <primitive object={envTexture} attach="environment" />}

      {/* Studio Overhead Gym Rig Lighting */}
      <ambientLight intensity={0.48} color="#cbd5e1" />
      <directionalLight position={[2.6, 5.2, 3.8]} intensity={2.1} color="#f8fafc" />
      <directionalLight position={[-2.2, 3.0, 4.0]} intensity={0.95} color="#bae6fd" />
      <directionalLight position={[-3.4, 3.2, -1.8]} intensity={0.85} color="#38bdf8" />
      <directionalLight position={[0, 2.0, -3.5]} intensity={0.65} color="#f59e0b" />
      <pointLight ref={barLightRef} position={[0, 2.0, 1.2]} intensity={2.0} distance={7.5} color="#22d3ee" />

      {/* Atmospheric Floating Studio Light Motes (Chrome Sphere Momentum depth DNA!) */}
      <points ref={motesRef} geometry={motesGeom} frustumCulled={false}>
        <pointsMaterial color="#bae6fd" size={0.032} sizeAttenuation transparent opacity={0.42} depthWrite={false} />
      </points>

      {/* ================================================================= */}
      {/* ARCHITECTURAL REACTOR GYM CHAMBER BACKDROP                         */}
      {/* ================================================================= */}
      <group position={[0, 0, -2.15]}>
        {/* Dark Ribbed Acoustic Wall */}
        <mesh position={[0, 2.2, 0]}>
          <planeGeometry args={[14, 6.2]} />
          <meshStandardMaterial color="#050814" roughness={0.82} metalness={0.32} />
        </mesh>
        {/* Subtle Horizontal Reactor Wall Accent Strips */}
        <mesh position={[0, 0.08, 0.03]}>
          <boxGeometry args={[12, 0.025, 0.02]} />
          <meshBasicMaterial color="#0ea5e9" transparent opacity={0.32} />
        </mesh>
        <mesh position={[0, 2.52, 0.03]}>
          <boxGeometry args={[10, 0.018, 0.02]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.22} />
        </mesh>
        {/* Vertical Backlit Architectural Steel Pillars */}
        {[-3.0, -1.55, 1.55, 3.0].map((px, i) => (
          <group key={px} position={[px, 2.0, 0.06]}>
            <mesh>
              <boxGeometry args={[0.16, 4.8, 0.14]} />
              <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.32} />
            </mesh>
            <mesh position={[0, 0, 0.075]}>
              <boxGeometry args={[0.024, 4.1, 0.015]} />
              <meshBasicMaterial color={i === 1 || i === 2 ? '#22d3ee' : '#334155'} transparent opacity={0.52} />
            </mesh>
          </group>
        ))}
        {/* Overhead Gym Rig Studio Light Bar */}
        <mesh position={[0, 3.25, 1.85]}>
          <boxGeometry args={[3.4, 0.06, 0.22]} />
          <meshStandardMaterial color="#e0f2fe" emissive="#e0f2fe" emissiveIntensity={1.6} />
        </mesh>
      </group>

      {/* Surrounding Dark Architectural Gym Floor with Subtle Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial map={arenaTextures.floorTex} color="#1e293b" roughness={0.58} metalness={0.28} />
      </mesh>

      {/* Grounding Contact Shadow Plane directly on Platform */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, PLATFORM_TOP + 0.002, 0.36]}>
        <planeGeometry args={[2.7, 1.75]} />
        <meshBasicMaterial map={arenaTextures.shadowTex} transparent opacity={0.68} depthWrite={false} />
      </mesh>

      {/* ================================================================= */}
      {/* OLYMPIC OAK & VULCANIZED RUBBER LIFTING PLATFORM                   */}
      {/* ================================================================= */}
      <group>
        {/* Center Hardwood Oak Deck */}
        <mesh position={[0, PLATFORM_TOP * 0.5, 0.25]}>
          <boxGeometry args={[1.24, PLATFORM_TOP, 2.1]} />
          <meshStandardMaterial map={arenaTextures.oakTex} roughness={0.38} metalness={0.05} envMapIntensity={0.8} />
        </mesh>

        {/* Left & Right Vulcanized Speckled Rubber Drop Mats */}
        <mesh position={[-1.06, PLATFORM_TOP * 0.5, 0.25]}>
          <boxGeometry args={[0.88, PLATFORM_TOP, 2.1]} />
          <meshStandardMaterial map={arenaTextures.rubberTex} roughness={0.88} metalness={0.06} />
        </mesh>
        <mesh position={[1.06, PLATFORM_TOP * 0.5, 0.25]}>
          <boxGeometry args={[0.88, PLATFORM_TOP, 2.1]} />
          <meshStandardMaterial map={arenaTextures.rubberTex} roughness={0.88} metalness={0.06} />
        </mesh>

        {/* Brushed Steel Outer Trim Rails */}
        <mesh position={[0, PLATFORM_TOP * 0.45, 1.31]}>
          <boxGeometry args={[3.04, PLATFORM_TOP * 0.9, 0.035]} />
          <meshStandardMaterial color="#64748b" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[-1.51, PLATFORM_TOP * 0.45, 0.25]}>
          <boxGeometry args={[0.035, PLATFORM_TOP * 0.9, 2.14]} />
          <meshStandardMaterial color="#64748b" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[1.51, PLATFORM_TOP * 0.45, 0.25]}>
          <boxGeometry args={[0.035, PLATFORM_TOP * 0.9, 2.14]} />
          <meshStandardMaterial color="#64748b" metalness={0.88} roughness={0.22} />
        </mesh>

        {/* Dynamic Reactor LED Channel along Front Edge */}
        <mesh position={[0, PLATFORM_TOP * 0.55, 1.33]}>
          <boxGeometry args={[2.92, 0.018, 0.012]} />
          <meshStandardMaterial
            ref={platformLedMatRef}
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={1.3}
          />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* HEAVY-DUTY 3×3" COMPETITION POWER RACK                             */}
      {/* ================================================================= */}
      <group>
        {/* 4 Powder-Coated Uprights with Laser-Cut Numbering Holes */}
        {[
          [-0.58, 0.16],
          [0.58, 0.16],
          [-0.58, -0.72],
          [0.58, -0.72],
        ].map(([ux, uz], i) => (
          <group key={i} position={[ux, PLATFORM_TOP, uz]}>
            <mesh position={[0, 1.2, 0]}>
              <boxGeometry args={[0.075, 2.4, 0.075]} />
              <meshStandardMaterial
                map={arenaTextures.uprightTex}
                color="#cbd5e1"
                metalness={0.62}
                roughness={0.42}
              />
            </mesh>
            {/* Bolted Steel Base Flange */}
            <mesh position={[0, 0.012, 0]}>
              <boxGeometry args={[0.14, 0.024, 0.16]} />
              <meshStandardMaterial color="#1e293b" metalness={0.78} roughness={0.32} />
            </mesh>
          </group>
        ))}

        {/* Top Side Rails & Rear Crossbeam */}
        <mesh position={[-0.58, PLATFORM_TOP + 2.36, -0.28]}>
          <boxGeometry args={[0.07, 0.07, 0.96]} />
          <meshStandardMaterial color="#111827" metalness={0.7} roughness={0.38} />
        </mesh>
        <mesh position={[0.58, PLATFORM_TOP + 2.36, -0.28]}>
          <boxGeometry args={[0.07, 0.07, 0.96]} />
          <meshStandardMaterial color="#111827" metalness={0.7} roughness={0.38} />
        </mesh>
        <mesh position={[0, PLATFORM_TOP + 2.36, -0.72]}>
          <boxGeometry args={[1.24, 0.08, 0.07]} />
          <meshStandardMaterial color="#111827" metalness={0.7} roughness={0.38} />
        </mesh>
        {/* Bottom Side Stabilizer Beams */}
        <mesh position={[-0.58, PLATFORM_TOP + 0.04, -0.28]}>
          <boxGeometry args={[0.065, 0.065, 0.92]} />
          <meshStandardMaterial color="#111827" metalness={0.75} roughness={0.35} />
        </mesh>
        <mesh position={[0.58, PLATFORM_TOP + 0.04, -0.28]}>
          <boxGeometry args={[0.065, 0.065, 0.92]} />
          <meshStandardMaterial color="#111827" metalness={0.75} roughness={0.35} />
        </mesh>

        {/* Knurled Pull-up Bar & Top Reactor Accent Strip */}
        <mesh position={[0, PLATFORM_TOP + 2.34, 0.16]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.018, 0.018, 1.18, 16]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.22} />
        </mesh>
        <mesh position={[0, PLATFORM_TOP + 2.41, 0.16]}>
          <boxGeometry args={[0.92, 0.018, 0.018]} />
          <meshStandardMaterial
            ref={rackTopLedMatRef}
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={1.2}
          />
        </mesh>

        {/* Rear Power Rack Chrome Plate Storage Pegs with Spare Competition Plates! */}
        {[-0.58, 0.58].map((rx) => {
          const sign = rx < 0 ? -1 : 1
          return (
            <group key={`rack-storage-${rx}`} position={[rx, PLATFORM_TOP, -0.72]}>
              {/* Lower Storage Peg + Spare 25lb Plate */}
              <mesh position={[sign * 0.14, 0.52, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.022, 0.022, 0.26, 16]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.1} envMapIntensity={1.5} />
              </mesh>
              <mesh position={[sign * 0.09, 0.52, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.17, 0.17, 0.036, 28]} />
                <meshStandardMaterial color="#2563eb" roughness={0.5} metalness={0.18} />
              </mesh>
              {/* Upper Storage Peg + Spare 10lb Plate */}
              <mesh position={[sign * 0.12, 1.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.022, 0.022, 0.22, 16]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.96} roughness={0.1} envMapIntensity={1.5} />
              </mesh>
              <mesh position={[sign * 0.085, 1.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.13, 0.13, 0.026, 24]} />
                <meshStandardMaterial color="#16a34a" roughness={0.5} metalness={0.18} />
              </mesh>
            </group>
          )
        })}

        {/* Animated J-Cups on Front Uprights */}
        <group ref={jCupsGroupRef} position={[0, 1.41, 0.16]}>
          {[-0.58, 0.58].map((jx) => (
            <group key={jx} position={[jx, 0, 0]}>
              {/* Bracket Wrap */}
              <mesh position={[0, 0, 0.04]}>
                <boxGeometry args={[0.09, 0.14, 0.1]} />
                <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.3} />
              </mesh>
              {/* Cradle Seat */}
              <mesh position={[0, -0.04, 0.14]}>
                <boxGeometry args={[0.065, 0.028, 0.18]} />
                <meshStandardMaterial color="#0f172a" metalness={0.4} roughness={0.65} />
              </mesh>
              {/* Front Catch Lip */}
              <mesh position={[0, -0.005, 0.22]}>
                <boxGeometry args={[0.065, 0.075, 0.024]} />
                <meshStandardMaterial color="#38bdf8" metalness={0.65} roughness={0.25} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Reactor Safety Spotter Arms */}
        <group ref={safetyPinsGroupRef} position={[0, 1.12, 0.16]}>
          {[-0.58, 0.58].map((sx, idx) => (
            <group key={sx} position={[sx, 0, 0.24]}>
              <mesh>
                <boxGeometry args={[0.056, 0.048, 0.46]} />
                <meshStandardMaterial color="#1e293b" metalness={0.78} roughness={0.34} />
              </mesh>
              <mesh position={[0, 0.028, 0]}>
                <boxGeometry args={[0.04, 0.01, 0.44]} />
                <meshStandardMaterial
                  ref={(el) => {
                    safetyPinGlowMatRefs.current[idx] = el
                  }}
                  color="#38bdf8"
                  emissive="#1e293b"
                  emissiveIntensity={0.2}
                />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* ================================================================= */}
      {/* COMPETITION FLAT BENCH (Slides in cleanly for Bench Press!)        */}
      {/* ================================================================= */}
      <group ref={benchGroupRef} position={[0, PLATFORM_TOP, -1.55]} visible={false}>
        {/* Contoured Textured Black Vinyl Competition Pad */}
        <mesh position={[0, 0.39, 0]}>
          <boxGeometry args={[0.31, 0.065, 1.18]} />
          <meshStandardMaterial color="#141821" roughness={0.44} metalness={0.12} />
        </mesh>
        {/* Pad Accent Stitching Strip */}
        <mesh position={[0, 0.356, 0]}>
          <boxGeometry args={[0.318, 0.012, 1.185]} />
          <meshStandardMaterial color="#38bdf8" metalness={0.5} roughness={0.3} />
        </mesh>
        {/* Heavy Spine & Steel Pedestal Legs */}
        <mesh position={[0, 0.32, 0]}>
          <boxGeometry args={[0.08, 0.06, 0.96]} />
          <meshStandardMaterial color="#1e293b" metalness={0.82} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.16, -0.44]}>
          <boxGeometry args={[0.075, 0.32, 0.075]} />
          <meshStandardMaterial color="#1e293b" metalness={0.82} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.02, -0.44]}>
          <boxGeometry args={[0.42, 0.04, 0.1]} />
          <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.16, 0.44]}>
          <boxGeometry args={[0.075, 0.32, 0.075]} />
          <meshStandardMaterial color="#1e293b" metalness={0.82} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.02, 0.44]}>
          <boxGeometry args={[0.46, 0.04, 0.1]} />
          <meshStandardMaterial color="#0f172a" metalness={0.7} roughness={0.4} />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* SLEEK ARTICULATED CHROME-CARBON KINETIC ATHLETE RIG (2-BONE IK)    */}
      {/* ================================================================= */}
      <group>
        {/* Sculpted Torso + Chrome Shoulder Pauldrons + Visor Helmet */}
        <group ref={torsoGroupRef} position={[0, 1.24, 0.24]}>
          {/* Athletic Tapered Chest */}
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[0.19, 0.135, 0.46, 20]} />
            <meshStandardMaterial color="#111827" metalness={0.68} roughness={0.34} />
          </mesh>
          {/* Chrome Clavicle Yoke */}
          <mesh position={[0, 0.22, 0.02]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.062, 0.34, 8, 16]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.94} roughness={0.14} envMapIntensity={1.45} />
          </mesh>
          {/* Reactor Core Chest Ring (ties directly to Chrome Sphere Momentum's visual DNA!) */}
          <mesh position={[0, 0.11, 0.165]}>
            <torusGeometry args={[0.055, 0.011, 10, 28]} />
            <meshBasicMaterial ref={coreRingMatRef} color="#22d3ee" />
          </mesh>
          {/* Pelvis / Lifting Belt */}
          <mesh position={[0, -0.21, 0]}>
            <cylinderGeometry args={[0.148, 0.15, 0.11, 20]} />
            <meshStandardMaterial color="#0f172a" metalness={0.45} roughness={0.55} />
          </mesh>
          {/* Chrome Belt Lever Buckle */}
          <mesh position={[0, -0.21, 0.15]}>
            <boxGeometry args={[0.08, 0.062, 0.022]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.98} roughness={0.08} envMapIntensity={1.5} />
          </mesh>
          {/* Neck */}
          <mesh position={[0, 0.31, 0]}>
            <cylinderGeometry args={[0.048, 0.056, 0.08, 14]} />
            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
          </mesh>
          {/* Liquid-Chrome / Obsidian Aerodynamic Pilot Helmet (Zero Cartoon Faces!) */}
          <group position={[0, 0.44, 0.01]}>
            <mesh>
              <sphereGeometry args={[0.112, 28, 28]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.98} roughness={0.07} envMapIntensity={1.55} />
            </mesh>
            {/* Glowing Kinetic Visor Slit */}
            <mesh position={[0, 0.006, 0.062]} rotation={[0, 0, 0]}>
              <boxGeometry args={[0.14, 0.024, 0.085]} />
              <meshBasicMaterial ref={visorMatRef} color="#22d3ee" />
            </mesh>
          </group>
        </group>

        {/* Chrome Deltoid Shoulder Pauldrons & Hip Ball-Joints (Eliminates all limb seams!) */}
        <mesh ref={shoulderLRef}>
          <sphereGeometry args={[0.066, 20, 20]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.14} envMapIntensity={1.5} />
        </mesh>
        <mesh ref={shoulderRRef}>
          <sphereGeometry args={[0.066, 20, 20]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.14} envMapIntensity={1.5} />
        </mesh>
        <mesh ref={hipLRef}>
          <sphereGeometry args={[0.066, 18, 18]} />
          <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.28} />
        </mesh>
        <mesh ref={hipRRef}>
          <sphereGeometry args={[0.066, 18, 18]} />
          <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.28} />
        </mesh>

        {/* Articulated Left & Right Arms (unit-height cylinders scaled by 2-bone IK) */}
        <mesh ref={upperArmLRef}>
          <cylinderGeometry args={[0.044, 0.052, 1, 14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.68} roughness={0.34} />
        </mesh>
        <mesh ref={forearmLRef}>
          <cylinderGeometry args={[0.034, 0.042, 1, 14]} />
          <meshStandardMaterial color="#334155" metalness={0.76} roughness={0.28} />
        </mesh>
        <mesh ref={elbowLRef}>
          <sphereGeometry args={[0.048, 16, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.14} envMapIntensity={1.4} />
        </mesh>

        <mesh ref={upperArmRRef}>
          <cylinderGeometry args={[0.044, 0.052, 1, 14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.68} roughness={0.34} />
        </mesh>
        <mesh ref={forearmRRef}>
          <cylinderGeometry args={[0.034, 0.042, 1, 14]} />
          <meshStandardMaterial color="#334155" metalness={0.76} roughness={0.28} />
        </mesh>
        <mesh ref={elbowRRef}>
          <sphereGeometry args={[0.048, 16, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.14} envMapIntensity={1.4} />
        </mesh>

        {/* Powerlifting Gloves & Glowing Wrist Wraps Gripping the Knurling */}
        <group ref={handLRef}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.034, 0.034, 0.088, 16]} />
            <meshStandardMaterial color="#0f172a" roughness={0.65} metalness={0.25} />
          </mesh>
          <mesh position={[0.036, -0.01, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.035, 0.008, 8, 20]} />
            <meshBasicMaterial ref={wristWrapLMatRef} color="#22d3ee" />
          </mesh>
        </group>
        <group ref={handRRef}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.034, 0.034, 0.088, 16]} />
            <meshStandardMaterial color="#0f172a" roughness={0.65} metalness={0.25} />
          </mesh>
          <mesh position={[-0.036, -0.01, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.035, 0.008, 8, 20]} />
            <meshBasicMaterial ref={wristWrapRMatRef} color="#22d3ee" />
          </mesh>
        </group>

        {/* Articulated Left & Right Legs (2-bone IK) */}
        <mesh ref={thighLRef}>
          <cylinderGeometry args={[0.056, 0.072, 1, 14]} />
          <meshStandardMaterial color="#111827" metalness={0.65} roughness={0.38} />
        </mesh>
        <mesh ref={shinLRef}>
          <cylinderGeometry args={[0.042, 0.054, 1, 14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.32} />
        </mesh>
        <mesh ref={kneeLRef}>
          <sphereGeometry args={[0.055, 16, 16]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.18} />
        </mesh>
        <mesh ref={footLRef}>
          <boxGeometry args={[0.1, 0.064, 0.23]} />
          <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.4} />
        </mesh>

        <mesh ref={thighRRef}>
          <cylinderGeometry args={[0.056, 0.072, 1, 14]} />
          <meshStandardMaterial color="#111827" metalness={0.65} roughness={0.38} />
        </mesh>
        <mesh ref={shinRRef}>
          <cylinderGeometry args={[0.042, 0.054, 1, 14]} />
          <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.32} />
        </mesh>
        <mesh ref={kneeRRef}>
          <sphereGeometry args={[0.055, 16, 16]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.18} />
        </mesh>
        <mesh ref={footRRef}>
          <boxGeometry args={[0.1, 0.064, 0.23]} />
          <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.4} />
        </mesh>
      </group>

      {/* ================================================================= */}
      {/* HERO CENTERPIECE: FLEXING OLYMPIC BARBELL + CALIBRATED PLATES      */}
      {/* ================================================================= */}
      <group ref={barbellRootRef} position={[0, 1.44, 0.34]}>
        {/* Real-time Parabolic Flexing Knurled Olympic Steel Shaft */}
        <mesh geometry={shaftGeom}>
          <meshStandardMaterial
            ref={shaftMatRef}
            color={skin.shaftColor}
            metalness={skin.shaftMetalness}
            roughness={skin.shaftRoughness}
            map={arenaTextures.knurlTex}
            bumpMap={arenaTextures.knurlTex}
            bumpScale={0.004}
            envMapIntensity={1.45}
          />
        </mesh>

        {/* LEFT CHROME SLEEVE + CALIBRATED PLATES + LOCK-JAW COLLAR */}
        <group ref={leftSleeveRef} position={[-SHAFT_HALF_LEN, 0, 0]}>
          {/* Machined Inner Shoulder Flange */}
          <mesh position={[-0.012, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.039, 0.039, 0.028, 24]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.95} roughness={0.16} envMapIntensity={1.5} />
          </mesh>
          {/* Mirror-Chrome Rotating Sleeve */}
          <mesh position={[-SLEEVE_LEN * 0.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[SLEEVE_RADIUS, SLEEVE_RADIUS, SLEEVE_LEN, 28]} />
            <meshStandardMaterial
              ref={sleeveMatLeftRef}
              color={skin.sleeveColor}
              metalness={skin.sleeveMetalness}
              roughness={skin.sleeveRoughness}
              envMapIntensity={1.65}
            />
          </mesh>
          {/* Glowing Sleeve Energy Accent Ring */}
          <mesh position={[-0.002, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.041, 0.005, 10, 28]} />
            <meshBasicMaterial ref={collarRingLeftMatRef} color={skin.accentColor} />
          </mesh>

          {/* Stacked Calibrated Competition Bumper Plates */}
          <group ref={leftPlatesRef}>
            {plateLayout.items.map(({ plate, centerOffset, idx }) => (
              <BumperPlateMesh
                key={`L-${idx}-${plate.weight}`}
                plate={plate}
                xOffset={-centerOffset}
                faceTex={plateFaceTextures[plate.weight]}
                baseColor={plateColorForWeight(plate.weight)}
                rimColor={skin.platePalette.rim}
              />
            ))}
            {/* Machined Lock-Jaw Competition Collar */}
            <group position={[-plateLayout.collarOffset, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.043, 0.043, 0.042, 24]} />
                <meshStandardMaterial color={skin.collarColor} metalness={0.82} roughness={0.22} envMapIntensity={1.4} />
              </mesh>
              <mesh position={[0, 0.045, 0]}>
                <boxGeometry args={[0.022, 0.035, 0.018]} />
                <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.4} />
              </mesh>
            </group>
          </group>
        </group>

        {/* RIGHT CHROME SLEEVE + CALIBRATED PLATES + LOCK-JAW COLLAR */}
        <group ref={rightSleeveRef} position={[SHAFT_HALF_LEN, 0, 0]}>
          <mesh position={[0.012, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.039, 0.039, 0.028, 24]} />
            <meshStandardMaterial color="#fbbf24" metalness={0.95} roughness={0.16} envMapIntensity={1.5} />
          </mesh>
          <mesh position={[SLEEVE_LEN * 0.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[SLEEVE_RADIUS, SLEEVE_RADIUS, SLEEVE_LEN, 28]} />
            <meshStandardMaterial
              ref={sleeveMatRightRef}
              color={skin.sleeveColor}
              metalness={skin.sleeveMetalness}
              roughness={skin.sleeveRoughness}
              envMapIntensity={1.65}
            />
          </mesh>
          <mesh position={[0.002, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.041, 0.005, 10, 28]} />
            <meshBasicMaterial ref={collarRingRightMatRef} color={skin.accentColor} />
          </mesh>

          <group ref={rightPlatesRef}>
            {plateLayout.items.map(({ plate, centerOffset, idx }) => (
              <BumperPlateMesh
                key={`R-${idx}-${plate.weight}`}
                plate={plate}
                xOffset={centerOffset}
                faceTex={plateFaceTextures[plate.weight]}
                baseColor={plateColorForWeight(plate.weight)}
                rimColor={skin.platePalette.rim}
              />
            ))}
            <group position={[plateLayout.collarOffset, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.043, 0.043, 0.042, 24]} />
                <meshStandardMaterial color={skin.collarColor} metalness={0.82} roughness={0.22} envMapIntensity={1.4} />
              </mesh>
              <mesh position={[0, 0.045, 0]}>
                <boxGeometry args={[0.022, 0.035, 0.018]} />
                <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.4} />
              </mesh>
            </group>
          </group>
        </group>
      </group>

      {/* Kinetic Overdrive / Streak Aura Halo behind Barbell */}
      <mesh ref={auraHaloRef} visible={false}>
        <torusGeometry args={[0.92, 0.016, 10, 48]} />
        <meshBasicMaterial
          ref={auraHaloMatRef}
          color="#22d3ee"
          transparent
          opacity={0.45}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* ================================================================= */}
      {/* 3D VFX: KINETIC SPARKS, MAGNESIUM CHALK CLOUDS & SHOCKWAVE RINGS   */}
      {/* ================================================================= */}
      <instancedMesh ref={sparksRef} args={[undefined, undefined, MAX_SPARKS]} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      <instancedMesh ref={chalkRef} args={[undefined, undefined, MAX_CHALK]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#f1f5f9" transparent opacity={0.38} depthWrite={false} />
      </instancedMesh>

      {Array.from({ length: MAX_SHOCKWAVES }).map((_, idx) => (
        <mesh
          key={`reactor-sw-${idx}`}
          ref={(el) => {
            shockwaveMeshRefs.current[idx] = el
          }}
          rotation={[Math.PI / 2, 0, 0]}
          visible={false}
          frustumCulled={false}
        >
          <torusGeometry args={[0.45, 0.028, 10, 40]} />
          <meshBasicMaterial
            ref={(el) => {
              shockwaveMatRefs.current[idx] = el
            }}
            color="#22d3ee"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  )
}
