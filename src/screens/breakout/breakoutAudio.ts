import type { SportThemeId } from './breakoutStore'

class StadiumAudioEngine {
  private ctx: AudioContext | null = null
  private noiseBuffer: AudioBuffer | null = null
  private muted = false

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      return
    }
    if (typeof window === 'undefined') return
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return
    try {
      this.ctx = new AudioContextClass()
      this.ensureNoiseBuffer()
    } catch {
      // Ignore autoplay/context init restrictions
    }
  }

  private ensureNoiseBuffer() {
    if (!this.ctx || this.noiseBuffer) return
    const len = Math.floor(this.ctx.sampleRate * 0.45)
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1
    }
    this.noiseBuffer = buf
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  isMuted(): boolean {
    return this.muted
  }

  private ready(): AudioContext | null {
    if (this.muted) return null
    if (!this.ctx) this.init()
    if (!this.ctx) return null
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    return this.ctx
  }

  /** Authentic sport-specific striker paddle impact */
  playPaddleHit(sport: SportThemeId, isPowerSmash = false) {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    if (sport === 'tennis') {
      // Crisp strung-racket pop
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(isPowerSmash ? 520 : 390, now)
      osc.frequency.exponentialRampToValueAtTime(165, now + 0.085)
    } else if (sport === 'hockey') {
      // Crisp composite stick slap shot
      osc.type = 'sawtooth'
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(isPowerSmash ? 1400 : 980, now)
      osc.frequency.setValueAtTime(isPowerSmash ? 240 : 185, now)
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.09)
      gain.gain.setValueAtTime(isPowerSmash ? 0.12 : 0.075, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
      osc.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.11)
      if (isPowerSmash) this.playSmashLayer(ctx, now)
      return
    } else if (sport === 'basketball') {
      // Hollow rubberized basketball bounce thump
      osc.type = 'sine'
      osc.frequency.setValueAtTime(isPowerSmash ? 225 : 180, now)
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.11)
    } else {
      // Deep stitched soccer match ball kick thump
      osc.type = 'sine'
      osc.frequency.setValueAtTime(isPowerSmash ? 195 : 148, now)
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.11)
    }

    gain.gain.setValueAtTime(isPowerSmash ? 0.13 : 0.085, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.13)

    if (isPowerSmash) {
      this.playSmashLayer(ctx, now)
    }
  }

  private playSmashLayer(ctx: AudioContext, now: number) {
    const chord = [440, 659.25, 880]
    chord.forEach((f, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f, now + idx * 0.015)
      o.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.18 + idx * 0.015)
      g.gain.setValueAtTime(0.045, now + idx * 0.015)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2 + idx * 0.015)
      o.connect(g)
      g.connect(ctx.destination)
      o.start(now + idx * 0.015)
      o.stop(now + 0.22 + idx * 0.015)
    })
  }

  playWallBounce() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(210, now)
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.055)
    gain.gain.setValueAtTime(0.04, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.065)
  }

  playBrickBreak(combo: number, isGold = false) {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5]
    const freq = pentatonic[Math.min(pentatonic.length - 1, Math.max(0, combo - 1))]

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = isGold ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(freq, now)
    osc.frequency.exponentialRampToValueAtTime(freq * (isGold ? 1.35 : 1.12), now + 0.12)
    gain.gain.setValueAtTime(0.055, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.15)

    if (isGold) {
      const hi = ctx.createOscillator()
      const hg = ctx.createGain()
      hi.type = 'sine'
      hi.frequency.setValueAtTime(freq * 1.5, now + 0.03)
      hg.gain.setValueAtTime(0.04, now + 0.03)
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      hi.connect(hg)
      hg.connect(ctx.destination)
      hi.start(now + 0.03)
      hi.stop(now + 0.24)
    }
  }

  playArmorClang() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [720, 1490]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.setValueAtTime(f, now)
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.09)
      gain.gain.setValueAtTime(0.025 / (idx + 1), now)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.1)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.11)
    })
  }

  playExplosion() {
    const ctx = this.ready()
    if (!ctx) return
    this.ensureNoiseBuffer()
    const now = ctx.currentTime

    const sub = ctx.createOscillator()
    const sg = ctx.createGain()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(115, now)
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.28)
    sg.gain.setValueAtTime(0.13, now)
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
    sub.connect(sg)
    sg.connect(ctx.destination)
    sub.start(now)
    sub.stop(now + 0.32)

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuffer
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(980, now)
      lp.frequency.exponentialRampToValueAtTime(180, now + 0.26)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.09, now)
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
      src.connect(lp)
      lp.connect(ng)
      ng.connect(ctx.destination)
      src.start(now)
      src.stop(now + 0.3)
    }
  }

  playPowerup() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const notes = [440, 554.37, 659.25, 880]
    notes.forEach((f, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f, now + idx * 0.032)
      g.gain.setValueAtTime(0.045, now + idx * 0.032)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.19 + idx * 0.032)
      o.connect(g)
      g.connect(ctx.destination)
      o.start(now + idx * 0.032)
      o.stop(now + 0.21 + idx * 0.032)
    })
  }

  playLaser() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(1280, now)
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.07)
    gain.gain.setValueAtTime(0.028, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.085)
  }

  playStageClear() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const fanfare = [392.0, 523.25, 659.25, 783.99, 1046.5]
    fanfare.forEach((f, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      const t0 = now + idx * 0.055
      o.frequency.setValueAtTime(f, t0)
      g.gain.setValueAtTime(0.055, t0)
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34)
      o.connect(g)
      g.connect(ctx.destination)
      o.start(t0)
      o.stop(t0 + 0.36)
    })
  }

  playLifeLost() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(220, now)
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.32)
    gain.gain.setValueAtTime(0.085, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.36)
  }

  /** Bullseye Bonus Ring chime + crowd roar */
  playBullseye() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const notes = [587.33, 739.99, 880.0, 1174.66]
    notes.forEach((f, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      const t0 = now + idx * 0.03
      o.frequency.setValueAtTime(f, t0)
      o.frequency.exponentialRampToValueAtTime(f * 1.12, t0 + 0.24)
      g.gain.setValueAtTime(0.055, t0)
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26)
      o.connect(g)
      g.connect(ctx.destination)
      o.start(t0)
      o.stop(t0 + 0.28)
    })
    this.playCrowdSwell(ctx, now, 0.35)
  }

  /** Stadium Fever Overdrive ignition horn + crowd eruption */
  playFeverIgnite() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    // Twin stadium brass horn fifth
    ;[220, 329.63, 440].forEach((f) => {
      const o = ctx.createOscillator()
      const flt = ctx.createBiquadFilter()
      const g = ctx.createGain()
      o.type = 'sawtooth'
      flt.type = 'lowpass'
      flt.frequency.setValueAtTime(480, now)
      flt.frequency.exponentialRampToValueAtTime(2200, now + 0.28)
      o.frequency.setValueAtTime(f * 0.92, now)
      o.frequency.exponentialRampToValueAtTime(f, now + 0.14)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.042, now + 0.03)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
      o.connect(flt)
      flt.connect(g)
      g.connect(ctx.destination)
      o.start(now)
      o.stop(now + 0.48)
    })
    this.playCrowdSwell(ctx, now, 0.42)
  }

  /** Quick-Dash lateral striker slide whoosh */
  playDashSlide() {
    const ctx = this.ready()
    if (!ctx) return
    this.ensureNoiseBuffer()
    if (!this.noiseBuffer) return
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(650, now)
    bp.frequency.exponentialRampToValueAtTime(1950, now + 0.11)
    bp.Q.setValueAtTime(1.6, now)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.075, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
    src.connect(bp)
    bp.connect(g)
    g.connect(ctx.destination)
    src.start(now)
    src.stop(now + 0.13)
  }

  private playCrowdSwell(ctx: AudioContext, now: number, dur = 0.38) {
    this.ensureNoiseBuffer()
    if (!this.noiseBuffer) return
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(920, now)
    bp.frequency.exponentialRampToValueAtTime(1450, now + dur * 0.6)
    bp.Q.setValueAtTime(0.85, now)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.065, now + 0.08)
    g.gain.exponentialRampToValueAtTime(0.001, now + dur)
    src.connect(bp)
    bp.connect(g)
    g.connect(ctx.destination)
    src.start(now)
    src.stop(now + dur + 0.02)
  }

  playPurchase() {
    const ctx = this.ready()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [523.25, 659.25, 783.99, 1046.5]
    freqs.forEach((f, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, now + idx * 0.04)
      g.gain.setValueAtTime(0.045, now + idx * 0.04)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + idx * 0.04)
      o.connect(g)
      g.connect(ctx.destination)
      o.start(now + idx * 0.04)
      o.stop(now + 0.24 + idx * 0.04)
    })
  }
}

export const stadiumAudio = new StadiumAudioEngine()
