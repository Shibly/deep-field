/** Names and markers, drawn on a 2D canvas above the scene so text stays crisp at any zoom. */
export interface Mark {
  id: string
  text: string
  x: number
  y: number
  /** Radius of the drawn body in CSS pixels. */
  r: number
  color: string
  priority: number
  alpha: number
  selected: boolean
  /** Shows the dot when the body itself is too small to see. */
  dot: boolean
  sub?: string
  anchor?: 'below' | 'right' | 'center'
  size?: number
  tint?: 'ice'
  /** Text only: it cannot be clicked. */
  passive?: boolean
}

const CHALK = '236,234,228', ICE = '156,199,218', SODIUM = '240,179,91'
const FONT = '"Archivo Variable", system-ui, sans-serif'

export class Overlay {
  readonly canvas = document.createElement('canvas')
  private readonly g = this.canvas.getContext('2d')!
  private readonly widths = new Map<string, number>()
  /** Clickable label boxes from the last frame. */
  boxes: { id: string; x: number; y: number; w: number; h: number; passive?: boolean }[] = []
  private dpr = 1
  /** Screen area kept free of names, for captions. */
  reserved: { x: number; y: number; w: number; h: number } | null = null

  constructor() {
    this.canvas.className = 'overlay'
    this.canvas.setAttribute('aria-hidden', 'true')
    void document.fonts?.ready.then(() => this.widths.clear())
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(devicePixelRatio || 1, 2.5)
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr)
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`
  }

  private measure(text: string, size: number) {
    const key = `${size}|${text}`
    let w = this.widths.get(key)
    if (w === undefined) { w = this.g.measureText(text).width; this.widths.set(key, w) }
    return w
  }

  draw(marks: Mark[], w: number, h: number, hovered: string | null, extra?: (g: CanvasRenderingContext2D) => void) {
    const g = this.g
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    extra?.(g)
    this.boxes = this.reserved ? [{ id: '', ...this.reserved, passive: true }] : []
    marks.sort((a, b) => b.priority - a.priority)
    g.textBaseline = 'middle'
    for (const m of marks) {
      if (m.dot) {
        g.globalAlpha = m.alpha
        g.fillStyle = m.color
        g.beginPath(); g.arc(m.x, m.y, m.selected ? 2.6 : 1.9, 0, 7); g.fill()
      }
      if (m.selected) this.reticle(m)
      if (!m.text) continue
      const size = m.size ?? 13
      g.font = `${m.selected ? 560 : 450} ${size}px ${FONT}`
      g.fontStretch = 'semi-expanded'
      const tw = this.measure(m.text, m.selected ? size + 0.5 : size)
      const gap = Math.max(m.r, 3) + (m.selected ? 16 : 9)
      let x = m.x - tw / 2, y = m.y + gap + size / 2
      if (m.anchor === 'right') { x = m.x + gap; y = m.y }
      if (m.anchor === 'center') y = m.y
      if (m.r > h * 0.42) y = Math.min(y, h - 150)
      const bh = m.sub ? size * 2.3 : size * 1.25
      const box = { id: m.id, x: x - 5, y: y - size * 0.62, w: tw + 10, h: bh, passive: m.passive }
      if (box.x > w || box.x + box.w < 0 || box.y > h || box.y + bh < 0) continue
      if (!m.selected && this.boxes.some((b) => b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y)) continue
      this.boxes.push(box)
      const strength = m.alpha * (m.id === hovered || m.selected ? 1 : 0.8)
      // A dark edge, unseen against black, keeps names readable over the Milky Way and bright nebulae.
      g.globalAlpha = Math.min(1, strength * 1.5)
      g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 6
      g.strokeStyle = 'rgba(4,6,9,.8)'; g.lineWidth = 3; g.lineJoin = 'round'
      g.strokeText(m.text, x, y)
      g.shadowBlur = 0
      g.globalAlpha = strength
      g.fillStyle = `rgb(${m.selected ? SODIUM : m.tint ? ICE : CHALK})`
      g.fillText(m.text, x, y)
      if (m.sub) {
        g.shadowBlur = 5
        g.font = `400 ${size - 2}px ${FONT}`
        g.globalAlpha *= 0.7
        g.fillStyle = `rgb(${CHALK})`
        g.fillText(m.sub, x + tw / 2 - this.measure(m.sub, size - 2) / 2, y + size * 1.2)
      }
      g.shadowBlur = 0
    }
    g.globalAlpha = 1
  }

  /** Four short arcs, like the graticule of a transit telescope. */
  private reticle(m: Mark) {
    const g = this.g, r = Math.max(m.r + 7, 11)
    if (r > 900) return
    g.globalAlpha = Math.min(1, m.alpha) * Math.min(1, Math.max(0.25, 1.4 - r / 300))
    g.strokeStyle = `rgb(${SODIUM})`
    g.lineWidth = 1.25
    const arc = Math.min(0.32, 26 / r)
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; g.beginPath(); g.arc(m.x, m.y, r, a - arc, a + arc); g.stroke() }
  }

  hit(x: number, y: number): string | null {
    for (const b of this.boxes) if (!b.passive && x >= b.x && x <= b.x + b.w && y >= b.y - 4 && y <= b.y + b.h + 4) return b.id
    return null
  }
}
