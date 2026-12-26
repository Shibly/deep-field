import { num } from '../ui/format.ts'
import { heliocentricPosition } from '../ephemeris/system.ts'
import { len } from '../ephemeris/vec.ts'
import { CORE_BODIES } from './bodies.ts'

const find = (id: string) => CORE_BODIES.find((b) => b.id === id)

/** Average distance from the Sun in km: halfway between the nearest and farthest points of one whole orbit. */
export function averageKm(id: string, years: number): number {
  let lo = Infinity, hi = 0
  for (let i = 0; i < 240; i++) { const r = len(heliocentricPosition(find(id)!, (i / 240 - 0.5) * years * 31_557_600_000 + 946_728_000_000, find)); lo = Math.min(lo, r); hi = Math.max(hi, r) }
  return (lo + hi) / 2000
}

/** Everyday things by width in millimetres. */
const THINGS: [number, string][] = [
  [0.07, 'a human hair'], [0.3, 'a grain of salt'], [1, 'a poppy seed'], [2.5, 'a sesame seed'], [5, 'a peppercorn'], [8, 'a pea'], [12, 'a blueberry'], [17, 'a marble'], [25, 'a cherry'], [43, 'a golf ball'], [67, 'a tennis ball'], [110, 'a grapefruit'],
  [220, 'a football'], [400, 'a beach ball'], [900, 'a hula hoop'], [1700, 'a person’s height'], [4500, 'a car’s length'], [10_000, 'a house'], [25_000, 'a swimming pool’s length'], [50_000, 'the Arc de Triomphe'], [110_000, 'a football pitch'],
]
export const likeness = (mm: number): string => (mm < 0.04 ? 'a speck too small to see' : THINGS.reduce((a, b) => (Math.abs(Math.log(b[0] / mm)) < Math.abs(Math.log(a[0] / mm)) ? b : a))[1])
export const length = (mm: number): string => (mm < 1 ? `${num(mm, 2)} mm` : mm < 100 ? `${num(mm, 2)} mm` : mm < 1000 ? `${num(mm / 10, 2)} cm` : mm < 1e6 ? `${num(mm / 1000, 3)} m` : `${num(mm / 1e6, 3)} km`)

const WALK_KMH = 5
/** Time to walk a distance in the model. */
export const walk = (mm: number) => { const min = (mm / 1e6 / WALK_KMH) * 60; return min < 1.5 ? `${Math.max(1, Math.round(min * 60))} seconds` : min < 90 ? `${Math.round(min)} minutes` : min < 48 * 60 ? `${num(min / 60, 2)} hours` : `${num(min / 1440, 2)} days` }
