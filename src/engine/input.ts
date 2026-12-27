import { useStore } from '../state/store.ts'
import type { Engine } from './engine.ts'

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'])

/** Mouse, touch and keyboard for the scene. One finger turns, two fingers pinch and pan. */
export class Input {
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private readonly keys = new Set<string>()
  private readonly stop = new AbortController()
  private moved = 0
  private button = 0
  private lastTap: { t: number; x: number; y: number; id: string | null } = { t: 0, x: 0, y: 0, id: null }
  private spin = { x: 0, y: 0 }
  private readonly engine: Engine
  private readonly el: HTMLElement

  constructor(engine: Engine, el: HTMLElement) {
    this.engine = engine
    this.el = el
    el.tabIndex = 0
    el.setAttribute('role', 'application')
    el.setAttribute('aria-label', 'Three-dimensional view. Drag to turn, scroll to zoom, arrow keys to turn, plus and minus to zoom.')
    const on = { signal: this.stop.signal }
    el.addEventListener('pointerdown', (e) => this.down(e), on)
    el.addEventListener('pointermove', (e) => this.move(e), on)
    el.addEventListener('pointerup', (e) => this.up(e), on)
    el.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId) }, on)
    el.addEventListener('pointerleave', () => { engine.hovered = null; el.style.cursor = '' }, on)
    el.addEventListener('contextmenu', (e) => e.preventDefault(), on)
    el.addEventListener('wheel', (e) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : 1
      engine.zoom(Math.max(-0.6, Math.min(0.6, -e.deltaY * unit * (e.ctrlKey ? 0.012 : 0.0022))))
    }, { ...on, passive: false })
    // The first tap can open a panel right under the pointer. The second still belongs to the scene, not to what slid in.
    window.addEventListener('click', (e) => {
      const { t, id } = this.lastTap
      if (!e.detail || !id || el.contains(e.target as Node) || performance.now() - t > 340) return
      const p = this.at(e)
      if (Math.hypot(p.x - this.lastTap.x, p.y - this.lastTap.y) > 24) return
      e.preventDefault(); e.stopPropagation()
      this.lastTap.t = 0
      engine.goTo(id)
    }, { ...on, capture: true })
    window.addEventListener('keydown', (e) => this.keyDown(e), on)
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code) }, on)
    window.addEventListener('blur', () => this.keys.clear(), on)
  }

  private at(e: MouseEvent) { const r = this.el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }

  private down(e: PointerEvent) {
    this.el.setPointerCapture(e.pointerId)
    this.el.focus({ preventScroll: true })
    if (this.pointers.size === 0) { this.moved = 0; this.button = e.button }
    this.pointers.set(e.pointerId, this.at(e))
    this.spin = { x: 0, y: 0 }
  }

  private move(e: PointerEvent) {
    const p = this.at(e)
    const old = this.pointers.get(e.pointerId)
    if (!old) {
      if (e.pointerType === 'mouse') {
        const id = this.engine.pick(p.x, p.y)
        this.engine.hovered = id
        this.el.style.cursor = id ? 'pointer' : ''
      }
      return
    }
    const dx = p.x - old.x, dy = p.y - old.y
    this.moved += Math.abs(dx) + Math.abs(dy)
    const h = this.engine.height
    if (this.pointers.size === 1) {
      if (this.button === 2 || this.button === 1 || e.shiftKey) this.engine.pan((dx * 2) / h, (-dy * 2) / h)
      else {
        this.engine.turn(dx, dy)
        this.spin = { x: dx, y: dy }
      }
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.entries()].map(([id, q]) => (id === e.pointerId ? { old: q, now: p } : { old: q, now: q }))
      const before = Math.hypot(a.old.x - b.old.x, a.old.y - b.old.y), after = Math.hypot(a.now.x - b.now.x, a.now.y - b.now.y)
      if (before > 0 && after > 0) this.engine.zoom(Math.log(after / before) * 1.4)
      this.engine.pan(dx / h, -dy / h)
    }
    this.pointers.set(e.pointerId, p)
  }

  private up(e: PointerEvent) {
    const p = this.at(e)
    const single = this.pointers.size === 1
    this.pointers.delete(e.pointerId)
    if (!single || this.moved > (e.pointerType === 'touch' ? 12 : 5) || this.button !== 0) return
    const id = this.engine.pick(p.x, p.y, e.pointerType === 'touch')
    const now = performance.now()
    const twice = now - this.lastTap.t < 340 && Math.hypot(p.x - this.lastTap.x, p.y - this.lastTap.y) < 24
    // The first tap may open a panel and shift the picture, so the second one means the same target.
    const first = this.lastTap.id
    this.lastTap = { t: twice ? 0 : now, ...p, id }
    if (twice) { const go = first ?? id; if (go) this.engine.goTo(go) } else this.engine.select(id)
  }

  private keyDown(e: KeyboardEvent) {
    const from = e.target as HTMLElement | null
    if (e.metaKey || e.ctrlKey || e.altKey || from?.closest('input, textarea, select, [role="slider"], dialog, [role="dialog"], [contenteditable]')) return
    const { engine } = this
    const s = useStore.getState()
    this.keys.add(e.code)
    const onButton = from?.closest('button, a, [role="tab"]')
    if (e.code === 'Space' && !onButton) { e.preventDefault(); useStore.setState({ playing: !s.playing }) }
    else if (e.key === 'Home' || e.key === '0') engine.overview()
    else if (e.key === '/' ) { e.preventDefault(); useStore.setState({ dialog: 'search' }) }
    else if (e.key === 'f' && !e.repeat && s.mode === 'solar') engine.setFlying(!s.flying)
    else if (e.key === 'h' && !e.repeat) useStore.setState({ immersive: !s.immersive })
    else if (e.key === 'Escape') {
      if (s.tour) return
      else if (s.immersive) useStore.setState({ immersive: false })
      else if (s.flying) engine.setFlying(false)
      else engine.select(null)
    } else if (e.key === 'Enter' && !onButton && s.selected) engine.goTo(s.selected)
    if (e.code.startsWith('Arrow') && !onButton) e.preventDefault()
  }

  update(dt: number) {
    const k = this.keys, rig = this.engine.rig
    const axis = (plus: string, minus: string) => (k.has(plus) ? 1 : 0) - (k.has(minus) ? 1 : 0)
    const onScene = document.activeElement === this.el || document.activeElement === document.body
    if (onScene) {
      const turn = 1.1 * dt
      const x = axis('ArrowRight', 'ArrowLeft'), y = axis('ArrowUp', 'ArrowDown')
      if (x || y) this.engine.steer(x * turn, y * turn)
      const zoom = (k.has('Equal') || k.has('NumpadAdd') ? 1 : 0) - (k.has('Minus') || k.has('NumpadSubtract') ? 1 : 0)
      if (zoom) this.engine.zoom(zoom * dt * 1.6)
    }
    if (rig.mode === 'fly') {
      const moving = [...MOVE_KEYS].some((c) => k.has(c))
      const boost = k.has('ShiftLeft') || k.has('ShiftRight') ? 5 : 1
      rig.thrust(moving ? [axis('KeyD', 'KeyA'), axis('KeyE', 'KeyQ'), axis('KeyW', 'KeyS')] : [0, 0, 0], boost, this.engine.nearestSurface(), dt)
    }
    // A flick keeps turning for a moment.
    if (this.pointers.size === 0 && (Math.abs(this.spin.x) > 0.03 || Math.abs(this.spin.y) > 0.03) && !rig.reducedMotion) {
      this.engine.turn(this.spin.x * dt * 40, this.spin.y * dt * 40)
      const f = Math.exp(-6 * dt)
      this.spin.x *= f; this.spin.y *= f
    }
  }

  dispose() { this.stop.abort() }
}
