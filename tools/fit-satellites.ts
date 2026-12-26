/**
 * Fits the SatelliteOrbit model to JPL Horizons vectors for 1950 to 2050 and measures it against
 * hold-out samples the fit never sees.
 *
 * Usage: node tools/fit-satellites.ts [moon ...]   (writes tools/cache/fits/<moon>.json)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type SatelliteOrbit, type Term, poleBasis, satellitePosition } from '../src/ephemeris/satellite.ts'
import { DAY, DEG, J2000, TAU, type Vec3, cross, dot, eqToEcl, fromRaDec, len, scale, wrapPi } from '../src/ephemeris/vec.ts'
import { parseKernel } from './lib/pck.ts'
import type { State } from './fetch-horizons-types.ts'

const cache = (p: string) => fileURLToPath(new URL(`./cache/${p}`, import.meta.url))
const gm = parseKernel(readFileSync(cache('gm_de440.tpc'), 'utf8'))
const jpl = JSON.parse(readFileSync(cache('satellites-mean.json'), 'utf8')) as Record<string, { poleRa?: number; poleDec?: number }>

interface Sample { t: number; r: Vec3; lambda: number; a: number; k: number; h: number; q: number; p: number }

function osculating(s: State, pole: Vec3, mu: number): Sample {
  const [x, y, z] = poleBasis(pole)
  const w = ([X, Y, Z]: number[]): Vec3 => [dot([X, Y, Z], x), dot([X, Y, Z], y), dot([X, Y, Z], z)]
  const r = w(s.slice(1, 4))
  const v = w(s.slice(4, 7))
  const R = len(r)
  const H = cross(r, v)
  const n = scale(H, 1 / len(H))
  const c2 = Math.sqrt((1 + n[2]) / 2)
  const q = -n[1] / (2 * c2)
  const p = n[0] / (2 * c2)
  const f: Vec3 = [1 - 2 * p * p, 2 * p * q, -2 * p * c2]
  const g: Vec3 = [2 * p * q, 1 - 2 * q * q, 2 * q * c2]
  const ev = cross(v, H).map((c, i) => c / mu - r[i] / R) as Vec3
  const [k, h] = [dot(ev, f), dot(ev, g)]
  const e = Math.hypot(k, h)
  const a = 1 / (2 / R - dot(v, v) / mu)
  const varpi = Math.atan2(h, k)
  const E = Math.atan2(dot(r, v) / Math.sqrt(mu * a), 1 - R / a)
  return { t: s[0] - J2000, r: s.slice(1, 4) as Vec3, lambda: varpi + E - e * Math.sin(E), a, k, h, q, p }
}

/** Solves A x = b for a small symmetric positive system. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let i = 0; i < n; i++) {
    let piv = i
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[piv][i])) piv = j
    ;[M[i], M[piv]] = [M[piv], M[i]]
    if (Math.abs(M[i][i]) < 1e-300) return new Array(n).fill(0)
    for (let j = i + 1; j < n; j++) {
      const f = M[j][i] / M[i][i]
      if (f) for (let c = i; c <= n; c++) M[j][c] -= f * M[i][c]
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n]
    for (let j = i + 1; j < n; j++) sum -= M[i][j] * x[j]
    x[i] = sum / M[i][i]
  }
  return x
}

function polyfit(t: number[], y: number[], degree: number): number[] {
  const A = Array.from({ length: degree + 1 }, () => new Array<number>(degree + 1).fill(0))
  const b = new Array<number>(degree + 1).fill(0)
  const S = Math.max(...t.map(Math.abs))
  t.forEach((ti, m) => {
    for (let i = 0; i <= degree; i++) {
      b[i] += y[m] * (ti / S) ** i
      for (let j = 0; j <= degree; j++) A[i][j] += (ti / S) ** (i + j)
    }
  })
  return solve(A, b).map((c, i) => c / S ** i)
}

/** Follows the mean longitude outward from J2000 so no revolution is miscounted. */
function unwrap(samples: Sample[], n0: number): number[] {
  const order = samples.map((_, i) => i).sort((a, b) => Math.abs(samples[a].t) - Math.abs(samples[b].t))
  const out = new Array<number>(samples.length)
  let l0 = samples[order[0]].lambda
  let n = n0
  const ts: number[] = []
  const ys: number[] = []
  for (const i of order) {
    const { t, lambda } = samples[i]
    const guess = l0 + n * t
    out[i] = guess + wrapPi(lambda - guess)
    ts.push(t); ys.push(out[i])
    if (ts.length >= 4) [l0, n] = polyfit(ts, ys, 1)
  }
  return out
}

/** Strongest rotating term in a complex series. `real` restricts it to a cosine in x. */
function strongest(t: number[], x: number[], y: number[], maxRate: number, real: boolean): Term {
  const span = Math.max(...t) - Math.min(...t)
  const power = (w: number): [number, number, number] => {
    let re = 0, im = 0
    for (let i = 0; i < t.length; i++) {
      const c = Math.cos(w * t[i]), s = Math.sin(w * t[i])
      re += x[i] * c + y[i] * s
      im += y[i] * c - x[i] * s
    }
    return [re / t.length, im / t.length, re * re + im * im]
  }
  const step = TAU / span / 5
  let best = 0, bestP = -1
  for (let w = real ? step * 2 : -maxRate; w <= maxRate; w += step) {
    const P = power(w)[2]
    if (P > bestP) { bestP = P; best = w }
  }
  for (let d = step / 2; d > step / 500; d /= 2) {
    for (const w of [best - d, best + d]) { const P = power(w)[2]; if (P > bestP) { bestP = P; best = w } }
  }
  const [re, im] = power(best)
  return [Math.hypot(re, im) * (real ? 2 : 1), Math.atan2(im, re), best]
}

function peel(t: number[], x: number[], y: number[], count: number, maxRate: number, real = false): { c: [number, number]; terms: Term[] } {
  const mean = (v: number[]) => v.reduce((s, q) => s + q, 0) / v.length
  const c: [number, number] = real ? [0, 0] : [mean(x), mean(y)]
  let rx = x.map((v) => v - c[0]), ry = y.map((v) => v - c[1])
  const terms: Term[] = []
  for (let i = 0; i < count; i++) {
    const [amp, ph, w] = strongest(t, rx, ry, maxRate, real)
    terms.push([amp, ph, w])
    rx = rx.map((v, j) => v - amp * Math.cos(ph + w * t[j]))
    if (!real) ry = ry.map((v, j) => v - amp * Math.sin(ph + w * t[j]))
  }
  return { c, terms }
}

const RATE = 1e-4 // puts rates and amplitudes on a similar numerical scale
const pack = (o: SatelliteOrbit): number[] => [
  o.a, o.l[0], o.l[1] / RATE, o.l[2] / RATE ** 2, ...o.ecc0, ...o.inc0,
  ...[...o.lon, ...o.ecc, ...o.inc].flatMap(([A, p, w]) => [A * Math.cos(p), A * Math.sin(p), w / RATE]),
]
function unpack(v: number[], shape: SatelliteOrbit): SatelliteOrbit {
  let i = 8
  const terms = (n: number) => Array.from({ length: n }, (): Term => {
    const [c, s, w] = [v[i], v[i + 1], v[i + 2]]
    i += 3
    return [Math.hypot(c, s), Math.atan2(s, c), w * RATE]
  })
  return {
    pole: shape.pole, a: v[0], l: [v[1], v[2] * RATE, v[3] * RATE ** 2], ecc0: [v[4], v[5]], inc0: [v[6], v[7]],
    lon: terms(shape.lon.length), ecc: terms(shape.ecc.length), inc: terms(shape.inc.length),
  }
}

function refine(start: SatelliteOrbit, samples: Sample[], iterations: number): SatelliteOrbit {
  const residuals = (v: number[]) => {
    const o = unpack(v, start)
    const out = new Float64Array(samples.length * 3)
    samples.forEach((s, j) => {
      const p = satellitePosition(o, s.t + J2000)
      for (let c = 0; c < 3; c++) out[j * 3 + c] = (p[c] - s.r[c]) / start.a
    })
    return out
  }
  const cost = (r: Float64Array) => r.reduce((s, x) => s + x * x, 0)
  let v = pack(start)
  let r = residuals(v)
  let F = cost(r)
  let mu = 1e-3
  for (let it = 0; it < iterations; it++) {
    const J = v.map((x, i) => {
      const d = i === 0 ? start.a * 1e-7 : 1e-7
      const w = [...v]; w[i] = x + d
      const q = residuals(w)
      return q.map((qi, k) => (qi - r[k]) / d)
    })
    const n = v.length
    const A = Array.from({ length: n }, () => new Array<number>(n).fill(0))
    const b = new Array<number>(n).fill(0)
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) {
        let s = 0
        for (let k = 0; k < r.length; k++) s += J[i][k] * J[j][k]
        A[i][j] = A[j][i] = s
      }
      let s = 0
      for (let k = 0; k < r.length; k++) s -= J[i][k] * r[k]
      b[i] = s
    }
    let improved = false
    for (let tries = 0; tries < 8; tries++) {
      const damped = A.map((row, i) => row.map((a, j) => (i === j ? a * (1 + mu) + 1e-18 : a)))
      const step = solve(damped, b)
      const w = v.map((x, i) => x + step[i])
      const q = residuals(w)
      const G = cost(q)
      if (G < F) {
        improved = F - G > 1e-5 * F
        v = w; r = q; F = G; mu = Math.max(mu / 5, 1e-12)
        break
      }
      mu *= 6
    }
    if (!improved) break
  }
  return unpack(v, start)
}

function errors(o: SatelliteOrbit, samples: { t: number; r: Vec3 }[]) {
  const d = samples.map((s) => len(satellitePosition(o, s.t + J2000).map((c, i) => c - s.r[i]) as Vec3))
  return { rmsKm: Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length), maxKm: Math.max(...d) }
}

function fit(name: string) {
  const raw = JSON.parse(readFileSync(cache(`horizons/moon-${name}.json`), 'utf8')) as { id: string; center: string; period: number; fit: State[]; test: State[] }
  const planet = raw.id[0]
  const mu = raw.center === '9' ? gm.get('BODY9_GM')![0] : gm.get(`BODY${planet}99_GM`)![0] + (gm.get(`BODY${raw.id}_GM`)?.[0] ?? 0)
  const mean = jpl[raw.id]
  let pole: Vec3 = mean?.poleRa !== undefined ? eqToEcl(fromRaDec(mean.poleRa * DEG, mean.poleDec! * DEG)) : [0, 0, 1]
  const s0 = raw.fit[0]
  const normal = cross(s0.slice(1, 4) as Vec3, s0.slice(4, 7) as Vec3)
  // Retrograde moons get a flipped reference pole, so every fit is a low-inclination prograde one.
  if (dot(normal, pole) < 0) pole = scale(pole, -1)

  const all = raw.fit.map((s) => osculating(s, pole, mu))
  const n0 = Math.sqrt(mu / all.reduce((s, x) => s + x.a, 0) ** 3 * all.length ** 3) * DAY
  const lam = unwrap(all, n0)
  const t = all.map((s) => s.t)
  const poly = polyfit(t, lam, 2)
  const rest = lam.map((l, i) => l - poly[0] - poly[1] * t[i] - poly[2] * t[i] ** 2)
  const slow = Math.min(0.03 * n0, TAU / 60)
  const zero = t.map(() => 0)

  // Choose how many perturbation terms to keep on a validation slice, never on the hold-out set.
  const train = all.filter((_, i) => i % 5 !== 2)
  const valid = all.filter((_, i) => i % 5 === 2)
  let best: { o: SatelliteOrbit; rms: number } | undefined
  for (const [nl, ne, ni] of [[0, 1, 1], [1, 1, 1], [2, 2, 1], [3, 3, 2], [5, 4, 3]]) {
    const ecc = peel(t, all.map((s) => s.k), all.map((s) => s.h), ne, slow)
    const inc = peel(t, all.map((s) => s.q), all.map((s) => s.p), ni, slow)
    const lon = peel(t, rest, zero, nl, slow, true)
    const start: SatelliteOrbit = {
      pole, a: Math.cbrt(mu / (poly[1] / DAY) ** 2), l: [poly[0], poly[1], poly[2]],
      lon: lon.terms, ecc0: ecc.c, ecc: ecc.terms, inc0: inc.c, inc: inc.terms,
    }
    const o = refine(start, train, 25)
    const { rmsKm } = errors(o, valid)
    if (!best || rmsKm < best.rms * 0.93) best = { o, rms: rmsKm }
  }
  const o = refine(best!.o, all, 12)
  o.l[0] = wrapPi(o.l[0])
  const test = errors(o, raw.test.map((s) => ({ t: s[0] - J2000, r: s.slice(1, 4) as Vec3 })))
  return { id: name, naif: raw.id, orbit: o, ...test, maxDeg: (test.maxKm / o.a) / DEG }
}

mkdirSync(cache('fits'), { recursive: true })
const names = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync(cache('horizons')).filter((f) => f.startsWith('moon-')).map((f) => f.slice(5, -5))
for (const name of names) {
  if (!existsSync(cache(`horizons/moon-${name}.json`))) continue
  const f = fit(name)
  writeFileSync(cache(`fits/${name}.json`), JSON.stringify(f))
  console.log(`${name.padEnd(11)} a=${f.orbit.a.toFixed(0).padStart(9)} km  rms=${f.rmsKm.toFixed(0).padStart(7)}  max=${f.maxKm.toFixed(0).padStart(7)} km  ${f.maxDeg.toFixed(2)} deg  terms ${f.orbit.lon.length}/${f.orbit.ecc.length}/${f.orbit.inc.length}`)
}
