class BarbellAudioEngine {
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
      this.createNoiseBuffer()
    } catch {
      // Ignore audio init restrictions
    }
  }

  private createNoiseBuffer() {
    if (!this.ctx || this.noiseBuffer) return
    const length = Math.floor(this.ctx.sampleRate * 0.4)
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    this.noiseBuffer = buffer
  }

  setMuted(muted: boolean) {
    this.muted = muted
  }

  isMuted(): boolean {
    return this.muted
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted) return null
    if (!this.ctx) this.init()
    if (!this.ctx) return null
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  /** Cast-iron / calibrated plate sliding onto a chrome sleeve */
  playPlateLoad(heavy = false) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime

    // Metallic ring
    const freqs = heavy ? [460, 910, 1480] : [560, 1140, 1780]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = idx === 0 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(f, now)
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.14)

      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.032 / (idx + 1), now + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.15 - idx * 0.025)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.16)
    })

    // Solid iron seating thud
    const sub = ctx.createOscillator()
    const subGain = ctx.createGain()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(heavy ? 115 : 145, now)
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.075)
    subGain.gain.setValueAtTime(0.06, now)
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    sub.connect(subGain)
    subGain.connect(ctx.destination)
    sub.start(now)
    sub.stop(now + 0.09)
  }

  /** Magnesium chalk clap puff */
  playChalkClap() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    this.createNoiseBuffer()
    if (!this.noiseBuffer) return
    const now = ctx.currentTime

    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1650, now)
    filter.frequency.exponentialRampToValueAtTime(720, now + 0.14)
    filter.Q.setValueAtTime(1.1, now)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)

    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start(now)
    src.stop(now + 0.18)
  }

  /** Crisp clean rep lockout chime + collar ring */
  playCleanLockout(streak = 1) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const semitones = Math.min(10, Math.max(0, streak - 1))
    const pitch = Math.pow(2, semitones / 12)

    const notes = [329.63 * pitch, 493.88 * pitch, 659.25 * pitch]
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = idx === 2 ? 'sine' : 'triangle'
      const t0 = now + idx * 0.028
      osc.frequency.setValueAtTime(f, t0)
      osc.frequency.exponentialRampToValueAtTime(f * 1.04, t0 + 0.18)

      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(0.045, t0 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.22)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.24)
    })

    // Subtle bar whip thump
    const thump = ctx.createOscillator()
    const tGain = ctx.createGain()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(125, now)
    thump.frequency.exponentialRampToValueAtTime(46, now + 0.1)
    tGain.gain.setValueAtTime(0.065, now)
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
    thump.connect(tGain)
    tGain.connect(ctx.destination)
    thump.start(now)
    thump.stop(now + 0.12)
  }

  /** Explosive perfect lockout or new PR triumphant fanfare */
  playPerfectLockout(streak = 1, isNewPr = false) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const semitones = Math.min(10, Math.max(0, streak - 1))
    const pitch = isNewPr ? 1.0 : Math.pow(2, semitones / 12)

    const freqs = isNewPr
      ? [392.0, 523.25, 659.25, 783.99, 1046.5]
      : [440.0 * pitch, 554.37 * pitch, 659.25 * pitch, 880.0 * pitch]

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine'
      const t0 = now + idx * 0.032
      osc.frequency.setValueAtTime(f, t0)
      osc.frequency.exponentialRampToValueAtTime(f * 1.08, t0 + 0.28)

      gain.gain.setValueAtTime(0.001, t0)
      gain.gain.linearRampToValueAtTime(isNewPr ? 0.052 : 0.044, t0 + 0.014)
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + (isNewPr ? 0.38 : 0.28))

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + (isNewPr ? 0.4 : 0.3))
    })

    // Kinetic bass impact
    const sub = ctx.createOscillator()
    const sGain = ctx.createGain()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(150, now)
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.16)
    sGain.gain.setValueAtTime(0.095, now)
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
    sub.connect(sGain)
    sGain.connect(ctx.destination)
    sub.start(now)
    sub.stop(now + 0.19)
  }

  /** High-tension ratchet pulse during Sticking-Point Grind taps */
  playGrindTap(height01: number) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const clamped = Math.max(0, Math.min(1, height01))
    const baseFreq = 135 + clamped * 290

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(650 + clamped * 1100, now)

    osc.frequency.setValueAtTime(baseFreq, now)
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.065)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.06, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.085)
  }

  /** Safety pins metallic clang catching a heavy miss */
  playSpotterSave() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime

    const clangFreqs = [340, 690, 1290]
    clangFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.setValueAtTime(f, now)
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.18)

      gain.gain.setValueAtTime(0.032 / (idx + 1), now)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.2)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.22)
    })

    // Shield recovery tone
    const shield = ctx.createOscillator()
    const sGain = ctx.createGain()
    shield.type = 'sine'
    shield.frequency.setValueAtTime(440, now + 0.08)
    shield.frequency.exponentialRampToValueAtTime(660, now + 0.24)
    sGain.gain.setValueAtTime(0.001, now + 0.08)
    sGain.gain.linearRampToValueAtTime(0.05, now + 0.1)
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)
    shield.connect(sGain)
    sGain.connect(ctx.destination)
    shield.start(now + 0.08)
    shield.stop(now + 0.28)
  }

  /** Heavy multi-bounce barbell slam on rubber platform */
  playMissDrop(weightLbs = 225) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    this.createNoiseBuffer()
    const now = ctx.currentTime
    const heaviness = Math.min(1.5, Math.max(0.75, weightLbs / 275))

    const impacts = [0, 0.13, 0.23]
    impacts.forEach((delay, i) => {
      const t = now + delay
      const amp = (i === 0 ? 0.11 : i === 1 ? 0.06 : 0.028) * heaviness

      const sub = ctx.createOscillator()
      const sGain = ctx.createGain()
      sub.type = 'sine'
      sub.frequency.setValueAtTime(92 / heaviness, t)
      sub.frequency.exponentialRampToValueAtTime(28, t + 0.14)
      sGain.gain.setValueAtTime(amp, t)
      sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
      sub.connect(sGain)
      sGain.connect(ctx.destination)
      sub.start(t)
      sub.stop(t + 0.18)

      // Plate rattle burst
      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource()
        noise.buffer = this.noiseBuffer
        const bp = ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.setValueAtTime(950 + i * 260, t)
        bp.Q.setValueAtTime(2.6, t)
        const nGain = ctx.createGain()
        nGain.gain.setValueAtTime(amp * 0.55, t)
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11)
        noise.connect(bp)
        bp.connect(nGain)
        nGain.connect(ctx.destination)
        noise.start(t)
        noise.stop(t + 0.12)
      }
    })
  }

  /** Reactor Overdrive activation surge */
  playOverdriveIgnite() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(320, now)
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.32)
    filter.Q.setValueAtTime(2.0, now)

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(110, now)
    osc.frequency.exponentialRampToValueAtTime(523.25, now + 0.32)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.09, now + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.4)
  }

  playPurchase() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [523.25, 659.25, 783.99, 1046.5]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.04)
      gain.gain.setValueAtTime(0.001, now + idx * 0.04)
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.04 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + idx * 0.04)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.04)
      osc.stop(now + 0.24 + idx * 0.04)
    })
  }
}

export const barbellAudio = new BarbellAudioEngine()
