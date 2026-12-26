/** Double-precision vector helpers. World frame: J2000 ecliptic, right-handed, metres unless stated. */
export type Vec3 = [number, number, number]

export const DEG = Math.PI / 180
export const TAU = Math.PI * 2
export const AU = 149_597_870_700 // m, IAU 2012 exact
export const C = 299_792_458 // m/s, exact
export const DAY = 86_400 // s
export const J2000 = 2451545.0
/** Obliquity of the J2000 ecliptic, IAU 1976: the value JPL Horizons uses for its ecliptic frame. */
export const OBLIQUITY = (84381.448 / 3600) * DEG

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
]
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: Vec3): Vec3 => scale(a, 1 / len(a))
export const angleBetween = (a: Vec3, b: Vec3) => Math.atan2(len(cross(a, b)), dot(a, b))
export const wrapTau = (x: number) => ((x % TAU) + TAU) % TAU
export const wrapPi = (x: number) => wrapTau(x + Math.PI) - Math.PI

const CE = Math.cos(OBLIQUITY)
const SE = Math.sin(OBLIQUITY)
/** ICRF/J2000 equatorial to J2000 ecliptic. */
export const eqToEcl = (v: Vec3): Vec3 => [v[0], CE * v[1] + SE * v[2], -SE * v[1] + CE * v[2]]
export const eclToEq = (v: Vec3): Vec3 => [v[0], CE * v[1] - SE * v[2], SE * v[1] + CE * v[2]]

/** Unit vector for right ascension and declination in radians, in the equatorial frame. */
export const fromRaDec = (ra: number, dec: number): Vec3 => [
  Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec),
]
export const toRaDec = (v: Vec3): [number, number] => [wrapTau(Math.atan2(v[1], v[0])), Math.asin(v[2] / len(v))]
