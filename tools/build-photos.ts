/**
 * Turns observatory photographs into light that can be added to the sky at the exact place it came from.
 *
 * Objects listed in tools/photo-picks.json use a photograph by ESO, ESA/Hubble or NOIRLab (CC BY 4.0), whose
 * published coordinates give its place, scale and tilt. The remaining galaxies and globular clusters use a cutout
 * of the Sloan Digital Sky Survey (CC BY), or of the DESI Legacy Imaging Surveys (CC BY 4.0) where Sloan did not
 * look. Objects none of them shows keep the drawn glow, and plain open clusters are drawn from the star catalogue.
 *
 * Each picture loses its sky background and fades out toward its edge, so nothing marks where it ends.
 *
 * Usage, in this order. Every step can be repeated and carries on where it stopped:
 *   node tools/build-photos.ts fetch                 downloads into tools/cache/photos
 *   node tools/build-photos.ts make [part] [parts]   writes public/photos; parts may run side by side
 *   node tools/build-photos.ts join                  writes the atlas, the thumbnails and public/data/photos.json
 * Needs ffmpeg and cwebp on the PATH.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const D = Math.PI / 180
const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url))
const CACHE = root('tools/cache/photos/'), OUT = root('public/photos/')
mkdirSync(CACHE, { recursive: true }); mkdirSync(OUT, { recursive: true })

type V2 = [number, number]
interface Pick { code: string; id: string; title: string; credit: string; page: string; large: string; bytes: number; px: V2; wcs: { ref: V2; pixel: V2; size: V2; scale: V2; rotation: number }; hero?: boolean; crop?: number }
interface Item { code: string; type: string; ra: number; dec: number; major: number; minor: number; pa: number; hubble: string; named: boolean; pick?: Pick }
/** What the app reads. `u` and `v` run from the centre to the right and top edges, in degrees east and north. */
export interface Photo { at: V2; u: V2; v: V2; sizes: number[]; aspect: number; title: string; credit: string; page: string; survey?: Survey; inside?: string; cell: number; mean: [number, number, number] }

type Survey = 'sdss' | 'legacy'
const slug = (code: string) => code.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const picks = new Map((JSON.parse(readFileSync(root('tools/photo-picks.json'), 'utf8')) as Pick[]).map((p) => [p.code, p]))
type Row = (string | number | null)[]
const read = (file: string) => JSON.parse(readFileSync(root(`public/data/${file}.json`), 'utf8')).rows as Row[]
const SURVEYED = /^(G|GPair|GTrpl|GGroup|GCl)$/
/** The atlas has 1,024 places. Those the well-known objects leave free go to the brightest of the others. */
const EXTRA = 496
const rows = [...read('dso'), ...read('dso-more').filter((r) => SURVEYED.test(r[2] as string) && (r[6] as number) >= 1.2).sort((a, b) => ((a[5] as number) ?? 99) - ((b[5] as number) ?? 99)).slice(0, EXTRA)]
const items: Item[] = rows.filter((r) => picks.has(r[0] as string) || SURVEYED.test(r[2] as string)).map((r) => ({
  code: r[0] as string, type: r[2] as string, ra: r[3] as number, dec: r[4] as number, major: (r[6] as number) || 3, minor: ((r[7] ?? r[6]) as number) || 3, pa: (r[8] as number) || 0, hubble: String(r[11] ?? ''), named: !!(r[1] || r[10]), pick: picks.get(r[0] as string),
}))
for (const code of picks.keys()) if (!items.some((i) => i.code === code)) throw new Error(`no catalogue entry for ${code}`)

/** Pictures of several objects at once, or of one larger than its catalogue size, which keep their whole frame. */
const SCENES = new Set(['NGC 5194', 'NGC 4676', 'NGC 4038', 'NGC 4435', 'NGC 3166', 'NGC 4649', 'NGC 4194', 'IC 2431 NED02', 'HCG079', 'HCG092', 'NGC 6960', 'NGC 1275', 'NGC 1532', 'NGC 2442', 'NGC 3034', 'ESO056-115', 'NGC 292', 'NGC 6822', 'IC 1613'])
/** Survey pictures with a piece missing, found by eye. A plain drawn glow looks better. */
const SPOILT = new Set(['NGC 221', 'NGC 953', 'NGC 3358', 'NGC 5011', 'NGC 5061', 'NGC 5408', 'NGC 6118', 'NGC 6548', 'NGC 6584', 'NGC 6814', 'NGC 6907'])
const isGalaxy = (i: Item) => /^G(Pair|Trpl|Group)?$/.test(i.type) && !SCENES.has(i.code)
const surveyWidth = (i: Item) => Math.min(6, Math.max(0.09, (i.major / 60) * (isGalaxy(i) ? 1.6 : 1.5)))

const cutout = (i: Item, from: Survey) => `${CACHE}${from}-${slug(i.code)}.jpg`
const surveyOf = (i: Item): Survey | undefined => (['sdss', 'legacy'] as const).find((s) => existsSync(cutout(i, s)) && statSync(cutout(i, s)).size > 9000)
const raw = (i: Item, large = false) => (i.pick ? `${CACHE}${i.pick.id}${large ? '-large' : ''}.jpg` : cutout(i, surveyOf(i) ?? 'sdss'))
/** The 4000 pixel edition, except where a tight crop needs the original and it is not too heavy. */
function wantsLarge(i: Item) {
  const p = i.pick!, across = Math.abs(p.wcs.scale[0]) * p.wcs.size[0]
  const part = isGalaxy(i) || p.crop ? Math.min(1, ((i.major / 60) * (p.crop ?? 1.5)) / across) : 1
  return Math.max(...p.px) > 4400 && 4000 * part < (p.hero ? 3000 : 1500) && p.bytes < (p.hero ? 240e6 : 130e6)
}
const middle = (p: Pick) => p.large.replace('/large/', '/publicationjpg/')

async function save(url: string, path: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(400_000) })
  if (!r.ok || !/image/.test(r.headers.get('content-type') ?? '')) throw new Error(`${r.status} ${url}`)
  const b = Buffer.from(await r.arrayBuffer())
  writeFileSync(`${path}.part`, b); renameSync(`${path}.part`, path)
}
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** Marks places a survey did not cover, so they are not asked for twice. */
const missed = (i: Item, from: Survey) => `${cutout(i, from)}.none`
async function fetchAll(seconds: number) {
  const end = Date.now() + seconds * 1000
  let done = 0, failed = 0
  const work = async <T>(list: T[], hands: number, job: (x: T) => Promise<void>, rest = 0) => {
    await Promise.all(Array.from({ length: hands }, async () => {
      while (list.length && Date.now() < end) { const x = list.shift()!; try { await job(x); done++ } catch (e) { failed++; console.log('failed', String(e).slice(0, 160)) } await pause(rest) }
    }))
    return list.length
  }
  const photos = items.filter((i) => i.pick && !existsSync(raw(i, wantsLarge(i))))
  const sloan = items.filter((i) => !i.pick && !surveyOf(i) && !existsSync(missed(i, 'sdss')))
  console.log('to download:', photos.length, 'photographs,', sloan.length, 'cutouts')
  const left = await Promise.all([
    work(photos, 6, async (i) => {
      const p = i.pick!, large = wantsLarge(i), first = large || Math.max(...p.px) <= 4400 ? p.large : middle(p)
      await save(first, raw(i, large)).catch((e) => { if (first === p.large) throw e; return save(p.large, raw(i, large)) })
    }),
    work(sloan, 6, async (i) => {
      const w = surveyWidth(i), n = i.major > 9 || i.named ? 1200 : 640
      await save(`https://skyserver.sdss.org/dr18/SkyServerWS/ImgCutout/getjpeg?ra=${i.ra}&dec=${i.dec}&scale=${(w * 3600) / n}&width=${n}&height=${n}`, cutout(i, 'sdss'))
        .catch((e) => { if (!/^Error: 40/.test(String(e))) throw e; writeFileSync(missed(i, 'sdss'), '') })
    }),
  ])
  // The Legacy Surveys viewer asks for patience, so it gets one request at a time.
  const south = items.filter((i) => !i.pick && !surveyOf(i) && existsSync(missed(i, 'sdss')) && !existsSync(missed(i, 'legacy')))
  left.push(await work(south, 1, async (i) => {
    const w = surveyWidth(i), n = i.major > 9 || i.named ? 1000 : 600
    await save(`https://www.legacysurvey.org/viewer/cutout.jpg?ra=${i.ra}&dec=${i.dec}&layer=ls-dr10&pixscale=${(w * 3600) / n}&size=${n}`, cutout(i, 'legacy'))
    if (!surveyOf(i)) writeFileSync(missed(i, 'legacy'), '')
  }, 1200))
  console.log({ done, failed, left: left.reduce((a, b) => a + b, 0) })
}

function run(cmd: string, args: string[], input?: Buffer): Buffer {
  const r = spawnSync(cmd, args, { input, maxBuffer: 2 ** 30 })
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr?.toString().slice(-500)}`)
  return r.stdout
}
const sizeOf = (f: string) => run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number) as V2
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4))
const encode = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)

/** Offset of a sky position from a tangent point, degrees east and north on the plane of the picture. */
function plane(ra: number, dec: number, at: V2): V2 {
  const a = (ra - at[0]) * D, d = dec * D, d0 = at[1] * D
  const c = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(a)
  return [(Math.cos(d) * Math.sin(a)) / c / D, (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(a)) / c / D]
}
function sky(x: number, y: number, at: V2): V2 {
  const X = x * D, Y = y * D, r = Math.hypot(X, Y), d0 = at[1] * D
  if (r === 0) return at
  const c = Math.atan(r)
  return [(at[0] + Math.atan2(X * Math.sin(c), r * Math.cos(d0) * Math.cos(c) - Y * Math.sin(d0) * Math.sin(c)) / D + 360) % 360, Math.asin(Math.cos(c) * Math.sin(d0) + (Y * Math.sin(c) * Math.cos(d0)) / r) / D]
}

/** Where the picture lies: tangent point, its pixel, and degrees on the sky per pixel to the right and up. */
interface Frame { ref: V2; pixel: V2; right: V2; up: V2; w: number; h: number }
function frameOf(i: Item, w: number, h: number): Frame {
  if (!i.pick) { const s = surveyWidth(i) / w; return { ref: [i.ra, i.dec], pixel: [w / 2, h / 2], right: [-s, 0], up: [0, s], w, h } }
  const { ref, pixel, size, rotation } = i.pick.wcs, k = w / size[0], t = rotation * D
  // Seven Hubble pictures are published with east on the wrong side. Survey images show they are not mirrored.
  const [sx, sy] = i.pick.wcs.scale, scale: V2 = sx * sy > 0 ? [-sx, sy] : [sx, sy]
  return { ref, pixel: [pixel[0] * k, pixel[1] * k], right: [(scale[0] * Math.cos(t)) / k, (scale[0] * Math.sin(t)) / k], up: [(-scale[1] * Math.sin(t)) / k, (scale[1] * Math.cos(t)) / k], w, h }
}
const pixelOf = (f: Frame, p: V2): V2 => { const det = f.right[0] * f.up[1] - f.up[0] * f.right[1]; return [f.pixel[0] + (f.up[1] * p[0] - f.up[0] * p[1]) / det, f.pixel[1] + (-f.right[1] * p[0] + f.right[0] * p[1]) / det] }

function make(i: Item) {
  const name = slug(i.code), meta = `${CACHE}${name}.json`
  if (existsSync(meta) && (i.pick || (surveyOf(i) && !SPOILT.has(i.code))) && process.env.AGAIN !== 'all' && !(process.env.AGAIN === 'survey' && !i.pick)) return
  if (!i.pick && (SPOILT.has(i.code) || !surveyOf(i))) {
    if (existsSync(meta)) rmSync(meta)
    // A tiny file is an empty field, so the other survey gets its turn.
    if (existsSync(cutout(i, 'sdss')) && !surveyOf(i)) { rmSync(cutout(i, 'sdss')); writeFileSync(missed(i, 'sdss'), '') }
    console.log(SPOILT.has(i.code) ? 'left out' : 'not downloaded', i.code); return
  }
  const large = !!i.pick && existsSync(raw(i, true))
  let src = raw(i, large)
  if (!existsSync(src)) { console.log('not downloaded', i.code); return }
  // ffmpeg turns down pictures past 268 megapixels, so the largest one is first made smaller with macOS's own tool.
  if (i.pick && large && i.pick.px[0] * i.pick.px[1] > 2 ** 28) {
    const less = `${CACHE}${i.pick.id}-less.jpg`
    if (!existsSync(less)) run('sips', ['-Z', '15000', '-s', 'formatOptions', '92', src, '--out', less])
    src = less
  }
  const [w, h] = sizeOf(src), f = frameOf(i, w, h), survey = i.pick ? undefined : surveyOf(i)
  const [ox, oy] = pixelOf(f, plane(i.ra, i.dec, f.ref))
  const deg = Math.hypot(...f.right)
  let x0 = 0, y0 = 0, x1 = w, y1 = h
  // Pictures much wider than their object are cut down to it.
  const galaxy = isGalaxy(i), early = /^(E|S0|cD)/.test(i.hubble)
  const reach = galaxy ? (i.major / 120) * (early ? 1.75 : 1.4) : (i.major / 120) * 2.4
  if (galaxy || i.pick?.crop || (i.type === 'PN' && w * deg > reach * 4)) {
    const n = (i.pick?.crop ? (i.major / 120) * i.pick.crop : Math.max(reach, i.type === 'PN' ? 0.012 : 0)) / deg
    x0 = Math.max(0, Math.floor(ox - n)); x1 = Math.min(w, Math.ceil(ox + n)); y0 = Math.max(0, Math.floor(oy - n)); y1 = Math.min(h, Math.ceil(oy + n))
  }
  const cw = x1 - x0, ch = y1 - y0
  if (cw < 40 || ch < 40) throw new Error(`${i.code} lies outside ${src}`)
  const top = i.pick?.hero ? 4096 : i.pick ? 2048 : 1200
  const S = Math.min(top, Math.max(cw, ch)), k = S / Math.max(cw, ch)
  const W = Math.max(2, Math.round((cw * k) / 2) * 2), H = Math.max(2, Math.round((ch * k) / 2) * 2)
  // Image rows run down from the top; sky frames count up from the bottom.
  const px = run('ffmpeg', ['-v', 'error', '-i', src, '-frames:v', '1', '-vf', `crop=${cw}:${ch}:${x0}:${h - y1},scale=${W}:${H}:flags=lanczos`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  if (px.length !== W * H * 3) throw new Error(`${i.code}: read ${px.length} bytes for ${W}x${H}`)

  const mask = new Float32Array(W * H), edge: number[][] = [[], [], []]
  const pa = i.pa * D, A = (i.major / 120) * (early ? 1.7 : 1.34), B = Math.max((i.minor / 120) * (early ? 1.7 : 1.5), A * 0.3)
  // Hubble sees only the crowded middle of most globular clusters, so the light falls away as the cluster itself does.
  const globular = i.type === 'GCl', R = Math.min(cw, ch) * deg * 0.5, ball = Math.min(R, (i.major / 120) * 1.1)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = Math.abs((2 * (x + 0.5)) / W - 1), ny = Math.abs((2 * (y + 0.5)) / H - 1)
    let m = 1 - smooth(0.66, 1, (nx ** 3.2 + ny ** 3.2) ** (1 / 3.2))
    const dx = x0 + (x + 0.5) / k - ox, dy = y1 - (y + 0.5) / k - oy
    const e = dx * f.right[0] + dy * f.up[0], n = dx * f.right[1] + dy * f.up[1]
    if (galaxy) { const a = e * Math.sin(pa) + n * Math.cos(pa), b = e * Math.cos(pa) - n * Math.sin(pa); m *= 1 - smooth(0.62, 1, Math.hypot(a / A, b / B)) }
    if (globular) m *= (1 - smooth(0.25, 1, Math.hypot(e, n) / ball)) ** 1.3
    mask[y * W + x] = m
    if (nx > 0.9 || ny > 0.9) { if ((x * 7 + y * 13) % 11 === 0) { const o = (y * W + x) * 3; edge[0].push(px[o]); edge[1].push(px[o + 1]); edge[2].push(px[o + 2]) } }
  }
  // Sky level: the rim for objects that stand alone, the darkest part for nebulae that fill the frame.
  const alone = galaxy || globular || i.type === 'PN' || i.type === 'OCl'
  const level = edge.map((c, j) => {
    c.sort((a, b) => a - b)
    if (alone) return LINEAR[c[Math.floor(c.length * 0.5)]]
    const all: number[] = []
    for (let o = j; o < px.length; o += 3 * 37) all.push(px[o])
    all.sort((a, b) => a - b)
    return LINEAR[all[Math.floor(all.length * 0.04)]] * 0.92
  }).map((x) => Math.min(x, 0.16))
  const out = Buffer.alloc(px.length)
  for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) {
    const o = p * 3 + c, v = (Math.max(0, LINEAR[px[o]] - level[c]) / (1 - level[c])) * mask[p]
    // Half a step of noise hides banding in the dark parts.
    out[o] = v <= 0 ? 0 : Math.min(255, Math.max(0, encode(v) * 255 + Math.random() - 0.5))
  }
  // Sloan's colours run strong for galaxies next to the observatories' pictures, so they are brought partway to grey.
  if (survey === 'sdss') for (let o = 0; o < out.length; o += 3) {
    const grey = out[o] * 0.3 + out[o + 1] * 0.59 + out[o + 2] * 0.11
    for (let c = 0; c < 3; c++) out[o + c] = grey + (out[o + c] - grey) * 0.55
  }
  if (survey) {
    const drop = (why: string) => { writeFileSync(missed(i, survey), ''); rmSync(cutout(i, survey)); if (existsSync(meta)) rmSync(meta); throw new Error(`${i.code}: the ${survey} picture ${why}`) }
    // Tone of the light, brightest parts first, of the whole and of each tile of it. Tiles without any light at all were never photographed.
    const G = 12, tones = Array.from({ length: G * G + 1 }, () => [0, 0, 0, 0]), black = new Int32Array(G * G), size = new Int32Array(G * G)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x
      if (mask[p] < 0.5) continue
      const o = p * 3, n = Math.floor((y / H) * G) * G + Math.floor((x / W) * G), l = out[o] + out[o + 1] + out[o + 2], w = l ** 2
      size[n]++; if (px[o] + px[o + 1] + px[o + 2] < 3) black[n]++
      for (const t of [tones[n], tones[G * G]]) { for (let c = 0; c < 3; c++) t[c] += out[o + c] * w; t[3] += l }
    }
    const full = (W * H) / (G * G), whole = tones[G * G]
    if (whole[3] === 0) drop('is empty')
    if (tones.slice(0, -1).filter((_, n) => size[n] > full * 0.6 && black[n] > size[n] * 0.5).length > (galaxy ? 0 : 3)) drop('is cut off')
    // No galaxy is green, violet or deep blue. Where the survey lacks a colour, what there is becomes plain starlight.
    const odd = ([r, g, b]: number[], slack: number) => g > (1.03 + slack) * Math.max(r, b) || g < (0.88 - slack) * ((r + b) / 2) || r < (0.74 - slack) * b || b < (0.3 - slack) * r
    const strange = tones.slice(0, -1).reduce((a, x) => a + (x[3] > (whole[3] / (G * G)) * 0.5 && odd(x, 0.13) ? x[3] : 0), 0) / whole[3]
    if (odd(whole, 0) || strange > 0.06) for (let o = 0; o < out.length; o += 3) {
      const v = Math.max(out[o], out[o + 1], out[o + 2])
      out[o] = v; out[o + 1] = v * 0.93; out[o + 2] = v * 0.84
    }
  }
  const png = `${CACHE}${name}.png`
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-compression_level', '1', png], out)
  const sizes = [512, 2048, 4096].filter((s) => s < S * 0.8)
  if (S > 640) sizes.push(S > 2048 ? 4096 : S > 1200 ? 2048 : 1024); else if (!sizes.length) sizes.push(512)
  const unique = [...new Set(sizes)]
  for (const s of unique) {
    const fit = Math.min(1, s / Math.max(W, H))
    run('cwebp', ['-quiet', '-q', s >= 4096 ? '74' : s >= 2048 ? '78' : '80', '-m', '5', '-sharp_yuv', ...(fit < 1 ? ['-resize', String(Math.round(W * fit)), String(Math.round(H * fit))] : []), png, '-o', `${OUT}${name}-${s}.webp`])
  }
  run('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', 'scale=128:128:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', `${CACHE}${name}.cell`])
  const c: V2 = [(x0 + x1) / 2 - f.pixel[0], (y0 + y1) / 2 - f.pixel[1]]
  const mid: V2 = [c[0] * f.right[0] + c[1] * f.up[0], c[0] * f.right[1] + c[1] * f.up[1]], at = sky(mid[0], mid[1], f.ref)
  // North turns a little between the tangent point and the middle of a cropped picture.
  const q = plane(...sky(mid[0], mid[1] + 0.001, f.ref), at), turn = Math.atan2(q[0], q[1])
  const spin = ([e, n]: V2, s: number): V2 => [(e * Math.cos(turn) + n * Math.sin(turn)) * s, (-e * Math.sin(turn) + n * Math.cos(turn)) * s]
  const r6 = (v: V2): V2 => [Number(v[0].toFixed(6)), Number(v[1].toFixed(6))]
  const photo: Omit<Photo, 'cell' | 'inside' | 'mean'> = { at: r6(at), u: r6(spin(f.right, cw / 2)), v: r6(spin(f.up, ch / 2)), sizes: unique, aspect: Number((W / H).toFixed(4)), title: i.pick?.title ?? '', credit: i.pick?.credit ?? (survey === 'sdss' ? 'Sloan Digital Sky Survey' : 'Legacy Surveys / D. Lang (Perimeter Institute)'), page: i.pick?.page ?? (survey === 'sdss' ? 'https://www.sdss.org/' : 'https://www.legacysurvey.org/'), ...(survey && { survey }) }
  writeFileSync(meta, JSON.stringify(photo))
  run('rm', [png])
}

function join() {
  const list = items.filter((i) => existsSync(`${CACHE}${slug(i.code)}.json`)).sort((a, b) => a.code.localeCompare(b.code))
  const N = 32, C = 128
  if (list.length > N * N) throw new Error('the atlas is full')
  const atlas = Buffer.alloc((N * C) ** 2 * 3), out: Record<string, Photo> = {}
  list.forEach((i, n) => {
    const cell = readFileSync(`${CACHE}${slug(i.code)}.cell`), x = (n % N) * C, y = Math.floor(n / N) * C
    for (let r = 1; r < C - 1; r++) cell.copy(atlas, ((y + r) * N * C + x + 1) * 3, (r * C + 1) * 3, (r * C + C - 1) * 3)
    const mean = [0, 1, 2].map((c) => { let t = 0; for (let o = c; o < cell.length; o += 3) t += LINEAR[cell[o]]; return Number((t / (C * C)).toFixed(4)) }) as [number, number, number]
    out[i.code] = { ...(JSON.parse(readFileSync(`${CACHE}${slug(i.code)}.json`, 'utf8')) as Photo), cell: n, mean }
  })
  // Objects that another picture already shows would shine twice.
  for (const i of list) for (const o of list) {
    if (i === o || !o.pick || (isGalaxy(o) && (i.pick || !isGalaxy(i))) || out[i.code].inside || out[o.code].inside) continue
    const p = out[o.code], a = p.at, wide = Math.hypot(...p.u), high = Math.hypot(...p.v)
    if (Math.abs(i.dec - a[1]) > 12 || i.major / 60 > 1.7 * Math.max(wide, high)) continue
    if (i.pick && i.major >= o.major) continue
    const d = plane(i.ra, i.dec, a), det = p.u[0] * p.v[1] - p.v[0] * p.u[1]
    if (Math.max(Math.abs((p.v[1] * d[0] - p.v[0] * d[1]) / det), Math.abs((-p.u[1] * d[0] + p.u[0] * d[1]) / det)) < 0.8 && Math.cos((i.ra - a[0]) * D) > 0) out[i.code].inside = o.code
  }
  const whole = `${CACHE}atlas.png`
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${N * C}x${N * C}`, '-i', '-', whole], atlas)
  run('cwebp', ['-quiet', '-q', '84', '-m', '6', '-sharp_yuv', whole, '-o', `${OUT}atlas.webp`])
  // Lists show the brighter middle of each cell, so the thumbnails are lifted a little.
  run('ffmpeg', ['-v', 'error', '-y', '-i', whole, '-vf', 'eq=gamma=1.25:saturation=1.1,scale=2048:2048:flags=area', `${CACHE}thumbs.png`])
  run('cwebp', ['-quiet', '-q', '76', '-m', '6', `${CACHE}thumbs.png`, '-o', `${OUT}thumbs.webp`])
  writeFileSync(root('public/data/photos.json'), JSON.stringify(out))
  const used = new Set(['atlas.webp', 'thumbs.webp', ...Object.entries(out).flatMap(([c, p]) => p.sizes.map((x) => `${slug(c)}-${x}.webp`))])
  for (const f of readdirSync(OUT)) if (!used.has(f)) rmSync(OUT + f)
  const all = Object.entries(out).flatMap(([c, p]) => p.sizes.map((s) => statSync(`${OUT}${slug(c)}-${s}.webp`).size))
  console.log(list.length, 'objects,', list.filter((i) => i.pick).length, 'observatory photographs,', Object.values(out).filter((p) => p.inside).length, 'inside another;', (all.reduce((a, b) => a + b, 0) / 1e6).toFixed(1), 'MB, atlas', (statSync(`${OUT}atlas.webp`).size / 1e6).toFixed(1), 'MB')
}

const [step, a, b] = process.argv.slice(2)
if (step === 'fetch') await fetchAll(Number(a ?? 3600))
else if (step === 'make') items.filter((_, n) => n % Number(b ?? 1) === Number(a ?? 0)).forEach((i) => { try { make(i) } catch (e) { console.log(i.code, String(e).slice(-300)) } })
else if (step === 'join') join()
else console.log(items.length, 'objects:', items.filter((i) => i.pick).length, 'photographs,', items.filter((i) => !i.pick).length, 'to look up in surveys,', items.filter((i) => i.pick && wantsLarge(i)).length, 'originals')
