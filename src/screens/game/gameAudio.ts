class GameAudioEngine {
  private ctx: AudioContext | null = null
  private pumpOsc: OscillatorNode | null = null
  private pumpGain: GainNode | null = null
  private pumpFilter: BiquadFilterNode | null = null
  private muted = false

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      return
    }
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AudioContextClass) {
      this.ctx = new AudioContextClass()
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) {
      this.stopPump()
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted || !this.ctx) return null
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  playJump() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(160, now)
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.13)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.075, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)

    osc.start(now)
    osc.stop(now + 0.15)
  }

  playDoubleJump(chain = 1) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const pitch = Math.pow(1.15, Math.min(4, chain))
    const freqs = [260 * pitch, 520 * pitch]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = idx === 0 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.025)
      osc.frequency.exponentialRampToValueAtTime(f * 1.65, now + 0.16 + idx * 0.025)

      gain.gain.setValueAtTime(0.001, now + idx * 0.025)
      gain.gain.linearRampToValueAtTime(0.06, now + idx * 0.025 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + idx * 0.025)

      osc.start(now + idx * 0.025)
      osc.stop(now + 0.2 + idx * 0.025)
    })
  }

  playDash() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(420, now)
    filter.frequency.exponentialRampToValueAtTime(1850, now + 0.18)
    filter.Q.setValueAtTime(1.8, now)

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(140, now)
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.22)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.095, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.3)
  }

  playFreeze() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [1046.5, 1318.5, 1567.98, 2093.0]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.03)
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + 0.34 + idx * 0.03)

      gain.gain.setValueAtTime(0.001, now + idx * 0.03)
      gain.gain.linearRampToValueAtTime(0.032, now + idx * 0.03 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36 + idx * 0.03)

      osc.start(now + idx * 0.03)
      osc.stop(now + 0.38 + idx * 0.03)
    })
  }

  playDoubleBounce(chain = 1) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const base = chain >= 2 ? 240 : 175
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = 'sine'
    osc.frequency.setValueAtTime(base * 0.75, now)
    osc.frequency.exponentialRampToValueAtTime(base * 2.5, now + 0.19)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.095, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)

    osc.start(now)
    osc.stop(now + 0.23)
  }

  playPowerupPickup() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [440, 554.37, 659.25, 880]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.035)

      gain.gain.setValueAtTime(0.001, now + idx * 0.035)
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.035 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2 + idx * 0.035)

      osc.start(now + idx * 0.035)
      osc.stop(now + 0.22 + idx * 0.035)
    })
  }

  playOrbPickup(streak = 0) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66]
    const freq = scale[streak % scale.length]
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now)
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.09)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.035, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)

    osc.start(now)
    osc.stop(now + 0.12)
  }

  playPurchase() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [523.25, 659.25, 783.99, 1046.5]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.04)

      gain.gain.setValueAtTime(0.001, now + idx * 0.04)
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.04 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + idx * 0.04)

      osc.start(now + idx * 0.04)
      osc.stop(now + 0.24 + idx * 0.04)
    })
  }

  playCrestLaunch() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = 'sine'
    osc.frequency.setValueAtTime(220, now)
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.16)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.04, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)

    osc.start(now)
    osc.stop(now + 0.19)
  }

  playPerfectLanding(combo: number) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const semitoneOffset = Math.min(12, (combo - 1) * 2)
    const pitchMult = Math.pow(2, semitoneOffset / 12)
    const baseFreqs = [261.63, 329.63, 392.0, 523.25]

    baseFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      const freq = f * pitchMult
      osc.frequency.setValueAtTime(freq, now + idx * 0.024)
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.24 + idx * 0.024)

      gain.gain.setValueAtTime(0.001, now + idx * 0.024)
      gain.gain.linearRampToValueAtTime(0.036, now + idx * 0.024 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + idx * 0.024)

      osc.start(now + idx * 0.024)
      osc.stop(now + 0.3 + idx * 0.024)
    })
  }

  playBoostPad() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [329.63, 440.0, 659.25]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.02)
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + 0.26 + idx * 0.02)

      gain.gain.setValueAtTime(0.001, now + idx * 0.02)
      gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.02 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3 + idx * 0.02)

      osc.start(now + idx * 0.02)
      osc.stop(now + 0.32 + idx * 0.02)
    })
  }

  playPortalHoop() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [392.0, 493.88, 587.33, 783.99]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.028)
      osc.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.34 + idx * 0.028)

      gain.gain.setValueAtTime(0.001, now + idx * 0.028)
      gain.gain.linearRampToValueAtTime(0.042, now + idx * 0.028 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38 + idx * 0.028)

      osc.start(now + idx * 0.028)
      osc.stop(now + 0.4 + idx * 0.028)
    })
  }

  playCheckpoint() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [523.25, 659.25, 783.99]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.045)

      gain.gain.setValueAtTime(0.001, now + idx * 0.045)
      gain.gain.linearRampToValueAtTime(0.04, now + idx * 0.045 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.25)

      osc.start(now + idx * 0.045)
      osc.stop(now + idx * 0.045 + 0.27)
    })
  }

  playLoopClear() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [392.0, 523.25, 659.25, 783.99, 1046.5]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.032)
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, now + 0.28 + idx * 0.032)

      gain.gain.setValueAtTime(0.001, now + idx * 0.032)
      gain.gain.linearRampToValueAtTime(0.048, now + idx * 0.032 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34 + idx * 0.032)

      osc.start(now + idx * 0.032)
      osc.stop(now + 0.36 + idx * 0.032)
    })
  }

  playSkyRail() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [587.33, 880.0, 1174.66]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.028)

      gain.gain.setValueAtTime(0.001, now + idx * 0.028)
      gain.gain.linearRampToValueAtTime(0.04, now + idx * 0.028 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + idx * 0.028)

      osc.start(now + idx * 0.028)
      osc.stop(now + 0.24 + idx * 0.028)
    })
  }

  playHazardHit() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(145, now)
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.24)

    gain.gain.setValueAtTime(0.11, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)

    osc.start(now)
    osc.stop(now + 0.28)
  }

  playHazardSmash() {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const freqs = [220, 440, 880]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.type = 'square'
      osc.frequency.setValueAtTime(f, now + idx * 0.015)
      osc.frequency.exponentialRampToValueAtTime(f * 1.6, now + 0.16 + idx * 0.015)

      gain.gain.setValueAtTime(0.001, now + idx * 0.015)
      gain.gain.linearRampToValueAtTime(0.04, now + idx * 0.015 + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + idx * 0.015)

      osc.start(now + idx * 0.015)
      osc.stop(now + 0.2 + idx * 0.015)
    })
  }

  playLanded(rough = false) {
    const ctx = this.getReadyContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = rough ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(rough ? 110 : 125, now)
    osc.frequency.exponentialRampToValueAtTime(rough ? 42 : 52, now + 0.09)

    gain.gain.setValueAtTime(rough ? 0.09 : 0.065, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)

    osc.start(now)
    osc.stop(now + 0.11)
  }

  startPump() {
    const ctx = this.getReadyContext()
    if (!ctx || this.pumpOsc) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(175, now)
    filter.Q.setValueAtTime(1.5, now)

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(58, now)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.042, now + 0.05)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)

    this.pumpOsc = osc
    this.pumpFilter = filter
    this.pumpGain = gain
  }

  updatePumpPitch(speed: number) {
    if (!this.ctx || !this.pumpOsc || !this.pumpFilter) return
    const now = this.ctx.currentTime
    const targetFreq = 52 + Math.min(36, speed) * 2.8
    const targetCutoff = 140 + Math.min(36, speed) * 14
    this.pumpOsc.frequency.setTargetAtTime(targetFreq, now, 0.06)
    this.pumpFilter.frequency.setTargetAtTime(targetCutoff, now, 0.06)
  }

  stopPump() {
    if (!this.ctx || !this.pumpOsc || !this.pumpGain) return
    const now = this.ctx.currentTime
    const osc = this.pumpOsc
    const gain = this.pumpGain
    this.pumpOsc = null
    this.pumpGain = null
    this.pumpFilter = null

    try {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now)
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.06)
      osc.stop(now + 0.07)
    } catch {
      // Oscillator may already be stopped
    }
  }
}

export const gameAudio = new GameAudioEngine()
