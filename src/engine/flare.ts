/** Ghosts along the line from the Sun through the middle of the picture: position, size and colour of each. */
const GHOSTS: [number, number, string, number][] = [
  [0.42, 0.035, '156,199,218', 0.1], [0.7, 0.014, '240,190,120', 0.16], [1.28, 0.06, '150,180,235', 0.055], [1.52, 0.022, '240,200,150', 0.12], [1.95, 0.11, '170,205,220', 0.045],
]

/** Subtle lens reflections. They vanish when the Sun sits in the middle, as they do in a real lens. */
export function drawFlare(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, strength: number) {
  const dx = w / 2 - x, dy = h / 2 - y
  const k = strength * Math.min(1, Math.hypot(dx, dy) / (h * 0.3))
  if (k < 0.02) return
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (const [t, size, rgb, a] of GHOSTS) {
    const cx = x + dx * t, cy = y + dy * t, r = size * h
    const f = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    f.addColorStop(0, `rgba(${rgb},${a * k * 0.55})`); f.addColorStop(0.82, `rgba(${rgb},${a * k})`); f.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = f
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill()
  }
  g.restore()
}
