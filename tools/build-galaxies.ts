/**
 * Packs the galaxies of the 2MASS Redshift Survey: every bright galaxy over nine tenths of the sky, with a measured redshift.
 *
 * Source: Huchra et al. 2012, VizieR J/ApJS/199/26/table3, columns ID RAJ2000 DEJ2000 Ktmag Jtmag b/a cz CAT, as TSV
 * Usage: node tools/build-galaxies.ts <2mrs.tsv>
 *
 * Twelve bytes each: u24 right ascension, u24 declination, f32 distance in megaparsecs, u8 light, u8 long-to-short axis.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const D = Math.PI / 180, H0 = 70
const out = (f: string) => fileURLToPath(new URL(`../public/data/${f}`, import.meta.url))
/** Galaxies the catalogue already places, by whole degree of declination. */
const listed = Array.from({ length: 182 }, () => [] as [number, number][])
for (const file of ['dso.json', 'dso-more.json']) for (const r of JSON.parse(readFileSync(out(file), 'utf8')).rows as (string | number | null)[][]) if (/^G/.test(r[2] as string) && r[13]) listed[Math.floor(r[4] as number) + 91].push([r[3] as number, r[4] as number])
const isListed = (ra: number, dec: number) => [0, 1, 2].some((k) => listed[Math.floor(dec) + 90 + k]?.some((r) => Math.abs(r[1] - dec) < 0.03 && Math.abs(r[0] - ra) * Math.cos(dec * D) < 0.03))
const lines = readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l && !l.startsWith('#'))
const head = lines[0].split('\t'), col = (n: string) => head.indexOf(n)
const at = { ra: col('RAJ2000'), dec: col('DEJ2000'), k: col('Ktmag'), ba: col('b/a'), cz: col('cz') }
if (Object.values(at).some((i) => i < 0)) throw new Error(`columns: ${head}`)

const rows: { ra: number; dec: number; mpc: number; M: number; ba: number }[] = []
let near = 0, known = 0
for (const l of lines.slice(3)) {
  const c = l.split('\t'), ra = Number(c[at.ra]), dec = Number(c[at.dec]), cz = Number(c[at.cz]), k = Number(c[at.k])
  if (!c[at.cz].trim() || !Number.isFinite(ra + dec + cz + k)) continue
  // The Sun's motion within the Local Group (Karachentsev & Makarov 1996): 316 km/s toward l 93, b -4.
  const a = ra * D, d = dec * D, gl = 192.8595 * D, gd = 27.1283 * D
  const sb = Math.sin(d) * Math.sin(gd) + Math.cos(d) * Math.cos(gd) * Math.cos(a - gl), b = Math.asin(sb)
  const L = 122.932 * D - Math.atan2(Math.cos(d) * Math.sin(a - gl), Math.sin(d) * Math.cos(gd) - Math.cos(d) * Math.sin(gd) * Math.cos(a - gl))
  const v = cz + 316 * (Math.cos(b) * Math.cos(-4 * D) * Math.cos(L - 93 * D) + sb * Math.sin(-4 * D))
  // Nearer than this, motions of single galaxies outweigh the expansion of space. The catalogue has those with real distances.
  if (v < 450) { near++; continue }
  if (isListed(ra, dec)) { known++; continue }
  const z = v / 299_792.458, mpc = (v / H0) * (1 - 0.225 * z)
  rows.push({ ra, dec, mpc, M: k - 5 * Math.log10(mpc * 1e5), ba: Math.max(0.1, Number(c[at.ba]) || 0.6) })
}
rows.sort((a, b) => a.M - b.M)
const v = new DataView(new ArrayBuffer(rows.length * 12))
rows.forEach((g, i) => {
  const o = i * 12, u24 = (p: number, x: number) => { v.setUint16(p, x & 0xffff, true); v.setUint8(p + 2, x >> 16) }
  u24(o, Math.round((g.ra / 360) * 0xffffff)); u24(o + 3, Math.round(((g.dec + 90) / 180) * 0xffffff)); v.setFloat32(o + 6, g.mpc, true)
  // K magnitudes run from about -27 for giants to -14 for dwarfs.
  v.setUint8(o + 10, Math.max(0, Math.min(255, Math.round((-g.M - 14) * 18)))); v.setUint8(o + 11, Math.round(g.ba * 255))
})
writeFileSync(out('galaxies.bin'), Buffer.from(v.buffer))
const far = rows.map((r) => r.mpc).sort((a, b) => a - b)
console.log(rows.length, 'galaxies', (v.byteLength / 1e6).toFixed(2), 'MB; too near', near, 'already listed', known, '; median', far[far.length >> 1].toFixed(0), 'Mpc, 99%', far[Math.floor(far.length * 0.99)].toFixed(0), 'M range', rows[0].M.toFixed(1), rows.at(-1)!.M.toFixed(1))
