import { type SimMs, CLOCK_MAX, CLOCK_MIN, clampTime } from '../ephemeris/time.ts'

/** Simulated milliseconds per real millisecond at each named rate. */
export const RATES = [
  { label: 'Real time', rate: 1 },
  { label: '1 minute per second', rate: 60 },
  { label: '10 minutes per second', rate: 600 },
  { label: '1 hour per second', rate: 3600 },
  { label: '6 hours per second', rate: 21_600 },
  { label: '1 day per second', rate: 86_400 },
  { label: '1 week per second', rate: 604_800 },
  { label: '1 month per second', rate: 2_629_746 },
  { label: '1 year per second', rate: 31_556_952 },
  { label: '10 years per second', rate: 315_569_520 },
] as const

/**
 * Simulation time as one double, advanced by measured wall time. Positions are functions of `ms`
 * alone, so frame rate never changes where anything is.
 */
export class Clock {
  ms: SimMs
  rate = 1
  playing = true
  private target: { from: SimMs; to: SimMs; t: number; seconds: number } | null = null

  constructor(ms: SimMs) { this.ms = clampTime(ms) }

  /** `dt` in real seconds. A tab that slept is not allowed to leap ahead. */
  tick(dt: number) {
    if (this.target) {
      const j = this.target
      j.t = Math.min(1, j.t + dt / j.seconds)
      const s = j.t * j.t * (3 - 2 * j.t)
      this.ms = j.from + (j.to - j.from) * s
      if (j.t === 1) { this.ms = j.to; this.target = null }
      return
    }
    if (!this.playing) return
    this.ms = clampTime(this.ms + Math.min(dt, 0.25) * 1000 * this.rate)
    if (this.ms === CLOCK_MIN || this.ms === CLOCK_MAX) this.playing = false
  }

  set(ms: SimMs) { this.target = null; this.ms = clampTime(ms) }

  /** Runs the sky to a date over a moment instead of cutting to it. */
  glide(ms: SimMs, seconds = 1.2) { this.target = { from: this.ms, to: clampTime(ms), t: 0, seconds } }

  get gliding() { return this.target !== null }
  /** Simulated milliseconds covered per real second right now. */
  get speed() { return this.playing && !this.target ? this.rate * 1000 : 0 }
}
