import { AstroTime, MakeTime } from 'astronomy-engine'
import { J2000 } from './vec.ts'

export const MS_PER_DAY = 86_400_000
const UNIX_EPOCH_JD = 2440587.5

/** Simulation time is UTC milliseconds since 1970, proleptic Gregorian, as a double. */
export type SimMs = number

const yearMs = (year: number) => { const d = new Date(0); d.setUTCFullYear(year, 0, 1); return d.getTime() }

/** The clock stops here. Beyond it the planetary series lose meaning. */
export const CLOCK_MIN: SimMs = yearMs(-2999)
export const CLOCK_MAX: SimMs = yearMs(5000)
/** Range over which planet positions are tested against JPL Horizons (see tests/unit/planets.test.ts). */
export const PLANETS_TESTED: [SimMs, SimMs] = [yearMs(-999), yearMs(3000)]
/** Range over which the fitted moon orbits are tested against JPL Horizons. */
export const MOONS_TESTED: [SimMs, SimMs] = [yearMs(1950), yearMs(2050)]

export const jdUt = (ms: SimMs) => ms / MS_PER_DAY + UNIX_EPOCH_JD
export const msFromJdUt = (jd: number): SimMs => (jd - UNIX_EPOCH_JD) * MS_PER_DAY

export const astroTime = (ms: SimMs): AstroTime => MakeTime(jdUt(ms) - J2000)

/** Terrestrial time, which stays within 2 ms of the TDB scale ephemerides use. */
export const jdTt = (ms: SimMs) => astroTime(ms).tt + J2000

export const clampTime = (ms: SimMs) => Math.min(CLOCK_MAX, Math.max(CLOCK_MIN, ms))

/** Milliseconds since 1970 for a calendar date; `year` is astronomical (0 = 1 BC). */
export function msFromCalendar(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): SimMs {
  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day)
  d.setUTCHours(hour, minute, second, 0)
  return d.getTime()
}
