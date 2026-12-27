import type { Engine } from '../engine/engine.ts'
import type { SkyEvent } from '../ephemeris/events.ts'
import { clampTime } from '../ephemeris/time.ts'
import { useStore } from '../state/store.ts'
import { MONTHS, dateParts, yearLabel } from './format.ts'

const H = 3_600_000, D = 24 * H, Y = 365.2425 * D
interface Step { ms: number; minor: number; kind: 'time' | 'day' | 'month' | 'year'; n: number }
/** Major graduation, how many parts it splits into, and how it is written. */
const STEPS: Step[] = [
  { ms: 5 * 60_000, minor: 5, kind: 'time', n: 1 }, { ms: 15 * 60_000, minor: 3, kind: 'time', n: 1 }, { ms: H, minor: 4, kind: 'time', n: 1 }, { ms: 3 * H, minor: 3, kind: 'time', n: 1 }, { ms: 6 * H, minor: 6, kind: 'time', n: 1 },
  { ms: D, minor: 4, kind: 'day', n: 1 }, { ms: 5 * D, minor: 5, kind: 'day', n: 5 },
  { ms: Y / 12, minor: 4, kind: 'month', n: 1 }, { ms: Y / 4, minor: 3, kind: 'month', n: 3 },
  ...[1, 2, 5, 10, 25, 50, 100, 250, 500, 1000].map((n): Step => ({ ms: n * Y, minor: n === 1 ? 4 : n === 2 ? 2 : 5, kind: 'year', n })),
]
const startOf = (year: number, month = 0) => { const d = new Date(0); d.setUTCFullYear(year, month, 1); return d.getTime() }

/** Draws and drives the ruler. The scale follows the speed of time, so it always slides at a readable pace. */
export class Ruler {
  /** Marks for known events, filled in by the event finder. */
  static events: SkyEvent[] = []
  private readonly g: CanvasRenderingContext2D
  private readonly stop = new AbortController()
  private raf = 0
  private drawn = ''
  private msPerPx = 6 * H / 90
  private manual: number | null = null
  private lastRate = 0
  private drag: { x: number; ms: number; id: number; moved: boolean } | null = null
  private readonly el: HTMLCanvasElement
  private readonly engine: () => Engine | null

  constructor(el: HTMLCanvasElement, engine: () => Engine | null) {
    this.el = el
    this.engine = engine
    this.g = el.getContext('2d')!
    const on = { signal: this.stop.signal }
    el.addEventListener('pointerdown', (e) => {
      const c = this.engine()?.clock
      if (!c) return
      el.setPointerCapture(e.pointerId)
      this.drag = { x: e.clientX, ms: c.ms, id: e.pointerId, moved: false }
    }, on)
    el.addEventListener('pointermove', (e) => {
      const d = this.drag, c = this.engine()?.clock
      if (!d || !c) return
      if (Math.abs(e.clientX - d.x) > 2) d.moved = true
      if (d.moved) c.set(d.ms - (e.clientX - d.x) * this.msPerPx)
    }, on)
    const end = (e: PointerEvent) => {
      const d = this.drag, c = this.engine()?.clock
      this.drag = null
      if (!d || d.moved || !c || e.type !== 'pointerup') return
      const hit = this.eventAt(e)
      if (hit) { this.engine()?.showEvent(hit); return }
      const r = el.getBoundingClientRect()
      c.glide(clampTime(c.ms + (e.clientX - r.left - r.width / 2) * this.msPerPx), 0.6)
    }
    el.addEventListener('pointerup', end, on); el.addEventListener('pointercancel', end, on)
    el.addEventListener('pointermove', (e) => { if (!this.drag) { const hit = this.eventAt(e); el.title = hit?.title ?? ''; el.style.cursor = hit ? 'pointer' : '' } }, on)
    el.addEventListener('wheel', (e) => {
      e.preventDefault()
      this.manual = Math.min(400 * Y / 90, Math.max(20_000, (this.manual ?? this.msPerPx) * Math.exp(e.deltaY * 0.003)))
    }, { ...on, passive: false })
    const loop = () => { this.raf = requestAnimationFrame(loop); this.draw() }
    loop()
  }

  /** The event mark under the pointer, if one is close enough. */
  private eventAt(e: PointerEvent): SkyEvent | null {
    const c = this.engine()?.clock, r = this.el.getBoundingClientRect()
    if (!c || e.clientY - r.top > 16) return null
    const ms = c.ms + (e.clientX - r.left - r.width / 2) * this.msPerPx
    let best: SkyEvent | null = null
    for (const v of Ruler.events) if (Math.abs(v.ms - ms) < 7 * this.msPerPx && (!best || Math.abs(v.ms - ms) < Math.abs(best.ms - ms))) best = v
    return best
  }

  private draw() {
    const { el, g } = this
    const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2.5)
    const e = this.engine()
    if (!w || !e) return
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr) }
    const rate = Math.abs(useStore.getState().rate)
    if (rate !== this.lastRate) { this.lastRate = rate; this.manual = null }
    const want = this.manual ?? Math.max((6 * H) / 90, (rate * 1000) / 55)
    if (!this.drag) this.msPerPx = Math.exp(Math.log(this.msPerPx) + (Math.log(want) - Math.log(this.msPerPx)) * 0.12)
    // A ruler that has not moved a tenth of a pixel is not drawn again.
    const theme = document.documentElement.dataset.theme!, sign = `${w} ${h} ${dpr} ${theme} ${Math.round(e.clock.ms / this.msPerPx * 8)} ${this.msPerPx.toPrecision(5)} ${Ruler.events.length} ${Ruler.events[0]?.ms} ${document.fonts.status}`
    if (sign === this.drawn) return
    this.drawn = sign
    const css = getComputedStyle(el), ink = css.getPropertyValue('--color-chalk'), mark = css.getPropertyValue('--color-sodium'), eventInk = css.getPropertyValue('--color-ice')
    const k = this.msPerPx, mid = w / 2, now = e.clock.ms
    const x = (ms: number) => mid + (ms - now) / k
    const from = now - mid * k, to = now + mid * k

    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    g.font = '430 11.5px "Archivo Variable", system-ui, sans-serif'
    g.fontStretch = 'semi-condensed'
    g.textAlign = 'center'; g.textBaseline = 'top'
    const s = STEPS.find((q) => q.ms / k >= 84) ?? STEPS[STEPS.length - 1]
    const edge = (at: number) => Math.min(1, Math.max(0, (Math.min(at, w - at) - 8) / (w * 0.16)))
    const tick = (at: number, len: number, a: number) => { g.globalAlpha = a * edge(at); g.fillStyle = ink; g.fillRect(Math.round(at) - 0.5, 0, 1, len) }
    const label = (at: number, text: string, strong: boolean) => { g.globalAlpha = (strong ? 0.95 : 0.66) * edge(at); g.fillStyle = ink; g.fillText(text, at, 14) }
    const sub = (a: number, b: number) => { for (let i = 1; i < s.minor; i++) tick(x(a + ((b - a) * i) / s.minor), 4, 0.42) }

    if (s.kind === 'time' || (s.kind === 'day' && s.n === 1)) {
      for (let t = Math.floor(from / s.ms) * s.ms; t <= to; t += s.ms) {
        const p = dateParts(t), midnight = p.hour === 0 && p.minute === 0
        tick(x(t), 9, 0.8); sub(t, t + s.ms)
        label(x(t), midnight || s.kind === 'day' ? `${p.day} ${MONTHS[p.month].slice(0, 3)}` : `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`, midnight && s.kind === 'time')
      }
    } else if (s.kind === 'day') {
      const p = dateParts(from)
      for (let y = p.year, m = p.month; startOf(y, m) <= to; m++) {
        for (const d of [1, 6, 11, 16, 21, 26]) { const t = startOf(y, m) + (d - 1) * D; tick(x(t), 9, 0.8); label(x(t), d === 1 ? `${MONTHS[((m % 12) + 12) % 12].slice(0, 3)}` : String(d), d === 1); for (let i = 1; i < 5; i++) tick(x(t + i * D), 4, 0.42) }
      }
    } else if (s.kind === 'month') {
      const p = dateParts(from)
      for (let m = Math.floor(p.month / s.n) * s.n; startOf(p.year, m) <= to; m += s.n) {
        const t = startOf(p.year, m), q = dateParts(t)
        tick(x(t), 9, 0.8); sub(t, startOf(p.year, m + s.n))
        label(x(t), q.month === 0 ? yearLabel(q.year) : MONTHS[q.month].slice(0, 3), q.month === 0)
      }
    } else {
      for (let y = Math.floor(dateParts(from).year / s.n) * s.n; startOf(y) <= to; y += s.n) { tick(x(startOf(y)), 9, 0.8); sub(startOf(y), startOf(y + s.n)); label(x(startOf(y)), y === 0 ? '1 BC' : yearLabel(y), y % (s.n * 5) === 0) }
    }
    for (const v of Ruler.events) {
      if (v.ms < from || v.ms > to) continue
      const at = x(v.ms)
      g.globalAlpha = edge(at); g.fillStyle = eventInk
      g.beginPath(); g.moveTo(at - 3.5, 0); g.lineTo(at + 3.5, 0); g.lineTo(at, 6); g.fill()
    }
    g.globalAlpha = 1
    g.fillStyle = mark
    g.fillRect(mid - 0.75, 0, 1.5, h)
  }

  dispose() { cancelAnimationFrame(this.raf); this.stop.abort() }
}
