import type { Motion } from '../ephemeris/system.ts'

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'asteroid' | 'comet' | 'probe'

export type Rgb = [number, number, number]

export interface AtmosphereLook {
  /** Top of the drawn atmosphere, as a fraction of the body's radius. */
  height: number
  /** Vertical optical depth of molecular scattering for red, green and blue light. */
  rayleigh: Rgb
  /** Vertical optical depth of haze and dust, and its forward-scattering asymmetry. */
  mie: Rgb
  g: number
  /** Colour the haze keeps when it scatters; the rest is absorbed. */
  tint?: Rgb
  /** Stands in for light scattered more than once, which thick hazes depend on. */
  boost?: number
  /** Scale heights, as fractions of the radius. */
  hr: number
  hm: number
}

export interface RingBand { inner: number; outer: number; opacity: number; color: Rgb }

export interface Look {
  color: string
  /** Ground colour of a body without a map, where `color` only marks its class. */
  tint?: string
  /** Measured reddening of a body without a map: how much its reflectance climbs per 100 nm, as a fraction of its value at 550 nm. */
  redness?: number
  texture?: string
  /** Ground map shown when the atmosphere is taken away. */
  surface?: string
  /** Global dust storms can be raised here. */
  dusty?: boolean
  normal?: string
  normalStrength?: number
  style: 'sun' | 'rock' | 'gas'
  /** Multiplies the map so bodies of very different reflectivity all expose well. */
  gain?: number
  clouds?: string
  night?: string
  ocean?: string
  atmosphere?: AtmosphereLook
  /** Radii in km. `texture` maps inner to outer; otherwise bands are drawn. */
  ring?: { inner: number; outer: number; texture?: string; bands?: RingBand[]; boost?: number }
}

export type Spin =
  | { kind: 'iau' }
  | { kind: 'earth' }
  | { kind: 'locked' }
  | { kind: 'period'; hours: number; pole?: [raDeg: number, decDeg: number] }

export interface Body {
  id: string
  name: string
  kind: BodyKind
  parent?: string
  motion: Motion
  /** Semi-axes in km: toward longitude 0, toward 90 E, toward the pole. */
  /** Two touching ellipsoids, for bodies known to be a pair: centre and half-widths in km along the body's axes. */
  lobes?: { at: [number, number, number]; radii: [number, number, number] }[]
  radii: [number, number, number]
  /** True when the radius is inferred from brightness instead of measured. */
  radiusEstimated?: boolean
  /** No size is known at all; the drawn one is a stand-in. */
  sizeUnknown?: boolean
  /** Gravitational parameter, km^3/s^2. */
  gm?: number
  spin: Spin
  look: Look
  /** Order of discovery and name details shown in the panel. */
  designation?: string
  discovered?: { year: number | string; by?: string }
  /** Largest direction error against JPL Horizons over the tested range, degrees. */
  errorDeg?: number
  /** One of the hundreds of little-known moons loaded only while their planet is in view. */
  minor?: boolean
  /** Catalogue fields for small bodies. */
  small?: SmallBodyFacts
}

export interface SmallBodyFacts {
  class: string
  H?: number
  albedo?: number
  rotHours?: number
  firstObs?: string
  neo: boolean
  pha: boolean
  density?: number
  spec?: string
  epoch: number
}
