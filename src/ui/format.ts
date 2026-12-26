import { AU, C } from '../ephemeris/vec.ts'

const n = (digits: number) => new Intl.NumberFormat('en', { maximumFractionDigits: digits })
/** Rounds to `sig` significant digits and groups thousands. */
export const num = (x: number, sig = 4) => {
  if (!Number.isFinite(x)) return '∞'
  if (x === 0) return '0'
  return n(Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(x))))).format(Number(x.toPrecision(sig)))
}
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'
export const sci = (x: number, sig = 4) => {
  const e = Math.floor(Math.log10(Math.abs(x)))
  const s = String(e).replace('-', '⁻').replace(/\d/g, (d) => SUP[+d])
  return `${(x / 10 ** e).toFixed(sig - 1)} × 10${s}`
}

export function distance(m: number): string {
  if (m >= 0.1 * AU) return `${num(m / AU, 5)} au`
  if (m >= 1e9) return `${num(m / 1e9, 4)} million km`
  if (m >= 1000) return `${num(m / 1000, 5)} km`
  return `${num(m, 3)} m`
}
export const km = (m: number) => (m >= 1e12 ? `${num(m / 1e12, 5)} billion km` : m >= 1e9 ? `${num(m / 1e9, 5)} million km` : `${num(m / 1000, 6)} km`)

export function duration(seconds: number, sig = 3): string {
  const s = Math.abs(seconds)
  if (s < 90) return `${num(s, sig)} seconds`
  if (s < 5400) return `${num(s / 60, sig)} minutes`
  if (s < 172_800) return `${num(s / 3600, sig)} hours`
  if (s < 730 * 86_400) return `${num(s / 86_400, sig + 1)} days`
  return `${num(s / 31_557_600, sig + 1)} years`
}
export function lightTime(m: number): string {
  const s = m / C
  if (s < 60) return `${num(s, 3)} s`
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
}
export const celsius = (k: number) => `${num(Math.round(k - 273.15), 4).replace('-', '−')} °C`
export const degrees = (d: number, digits = 1) => `${d.toFixed(digits).replace('-', '−')}°`

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const yearLabel = (y: number) => (y > 0 ? (y < 1000 ? `AD ${y}` : String(y)) : `${1 - y} BC`)
export function dateParts(ms: number) {
  const d = new Date(ms)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() }
}
export const dateText = (ms: number) => { const p = dateParts(ms); return `${p.day} ${MONTHS[p.month]} ${yearLabel(p.year)}` }
export const shortDate = (ms: number) => { const p = dateParts(ms); return `${p.day} ${MONTHS[p.month].slice(0, 3)} ${yearLabel(p.year)}` }
const two = (x: number) => String(x).padStart(2, '0')
export const timeText = (ms: number, seconds = false) => { const p = dateParts(ms); return `${two(p.hour)}:${two(p.minute)}${seconds ? `:${two(p.second)}` : ''}` }
/** "2015-07-14", "2031-07" or "2029" as written dates. */
export function isoText(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d ? `${d} ` : ''}${m ? `${MONTHS[m - 1]} ` : ''}${y}`
}
export const isoMs = (iso: string) => { const [y, m = 7, d = 1] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d, 12) }
