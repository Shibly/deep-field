/**
 * Builds the shipped texture set from downloaded source maps.
 *
 * Every output is a simple cylindrical (equirectangular) map with longitude 180 W at the left edge,
 * 0 in the middle and north up. Areas no spacecraft imaged are filled with the mean mapped tone and
 * their share of the globe is written to src/data/generated/textures.json, so the app can say so.
 *
 * The Milky Way and Saturn's rings are made by tools/build-sky.ts.
 *
 * Usage: node tools/build-textures.ts <raw dir> <ktx binary> <ktx lib dir> [job ...]
 * Needs ffmpeg and cwebp on the PATH.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [RAW, KTX, KTXLIB, ...only] = process.argv.slice(2)
const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url))
const OUT = root('public/textures')
const TMP = `${RAW}/tmp`
mkdirSync(TMP, { recursive: true })
mkdirSync(root('tools/cache/textures'), { recursive: true })

interface Job {
  src: string
  /** Longitude at the centre of the source image. */
  center?: 0 | 180
  /** Pixels at or below this level count as never imaged. */
  gap?: number
  tint?: [number, number, number]
  saturation?: number
  big?: boolean
  max?: number
  kind?: 'color' | 'mask' | 'dem' | 'normal'
  /** For elevation: raw sample format, size, metres per unit and mean radius in metres. */
  dem?: { raw?: ['gray16le' | 'gray16be', number, number]; metres: number; radius: number }
}

const mono = (src: string, center: 0 | 180, tint: Job['tint'], more: Partial<Job> = {}): Job => ({ src, center, tint, gap: 1, ...more })
const JOBS: Record<string, Job> = {
  sun: { src: 'sss/8k_sun.jpg' },
  mercury: { src: 'sss/8k_mercury.jpg', big: true },
  venus: { src: 'sss/4k_venus_atmosphere.jpg' },
  'venus-surface': { src: 'sss/8k_venus_surface.jpg' },
  earth: { src: 'sss/8k_earth_daymap.jpg', big: true },
  'earth-night': { src: 'sss/8k_earth_nightmap.jpg' },
  'earth-clouds': { src: 'sss/8k_earth_clouds.jpg', kind: 'mask', big: true },
  'earth-ocean': { src: 'sss/8k_earth_specular_map.tif', kind: 'mask', max: 4096 },
  'earth-normal': { src: 'sss/8k_earth_normal_map.tif', kind: 'normal' },
  moon: { src: 'sss/8k_moon.jpg', big: true },
  mars: { src: 'sss/8k_mars.jpg', big: true },
  jupiter: { src: 'sss/8k_jupiter.jpg' },
  saturn: { src: 'sss/8k_saturn.jpg' },
  uranus: { src: 'sss/2k_uranus.jpg', max: 2048 },
  neptune: { src: 'sss/2k_neptune.jpg', max: 2048 },
  io: { src: 'usgs/Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif', gap: 1 },
  europa: mono('usgs/Europa_Voyager_GalileoSSI_global_mosaic_500m.tif', 180, [1, 0.93, 0.81]),
  ganymede: { src: 'usgs/Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif', center: 180, gap: 1 },
  callisto: mono('usgs/Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif', 180, [0.86, 0.78, 0.69]),
  titan: mono('usgs/Titan_ISS_P19658_Mosaic_Global_4km.tif', 180, [1, 0.78, 0.45], { max: 4096 }),
  enceladus: mono('usgs/Enceladus_Cassini_mosaic_global_110m.tif', 0, [0.97, 0.99, 1]),
  tethys: mono('usgs/Tethys_Cassini_mosaic_global_293m.tif', 0, [1, 0.98, 0.95]),
  dione: mono('usgs/Dione_Cassini_Voyager_mosaic_global_154m.tif', 0, [1, 0.98, 0.95]),
  rhea: mono('usgs/Rhea_Cassini_Voyager_mosaic_global_417m.tif', 0, [1, 0.97, 0.93]),
  iapetus: mono('usgs/Iapetus_Cassini_Voyager_mosaic_global_783m.tif', 0, [1, 0.93, 0.84]),
  mimas: mono('nasa3d/Saturn_-_Mimas.jpg', 0, [1, 0.99, 0.97], { max: 2048 }),
  miranda: mono('nasa3d/Uranus_-_Miranda.jpg', 0, [0.98, 0.98, 1], { max: 2048, gap: 12 }),
  ariel: mono('nasa3d/Uranus_-_Ariel.jpg', 0, [1, 0.97, 0.94], { max: 2048, gap: 12 }),
  umbriel: mono('nasa3d/Uranus_-_Umbriel.jpg', 0, [0.8, 0.79, 0.78], { max: 2048, gap: 12 }),
  titania: mono('nasa3d/Uranus_-_Titania.jpg', 0, [1, 0.95, 0.91], { max: 2048, gap: 12 }),
  oberon: mono('nasa3d/Uranus_-_Oberon.jpg', 0, [0.95, 0.88, 0.84], { max: 2048, gap: 12 }),
  // The mosaic is violet, green and ultraviolet mapped to colour; mostly desaturated to approach what an eye would see.
  triton: { src: 'usgs/Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif', gap: 2, saturation: 0.15, tint: [1, 0.93, 0.88] },
  pluto: mono('usgs/Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 180, [1, 0.88, 0.74]),
  charon: mono('usgs/Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 0, [0.93, 0.9, 0.87]),
  phobos: mono('usgs/Phobos_Viking_Mosaic_40ppd_DLRcontrol.tif', 0, [0.62, 0.56, 0.51]),
  deimos: mono('nasa3d/Mars_-_Deimos.jpg', 0, [0.72, 0.65, 0.58], { max: 2048 }),
  vesta: mono('usgs/Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif', 0, [1, 0.96, 0.9]),
  'moon-normal': { src: 'dem/moon.img', center: 180, kind: 'dem', dem: { raw: ['gray16le', 5760, 2880], metres: 0.5, radius: 1737400 } },
  'mars-normal': { src: 'dem/mars.img', center: 180, kind: 'dem', dem: { raw: ['gray16be', 5760, 2880], metres: 1, radius: 3396000 } },
  'mercury-normal': { src: 'usgs/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif', center: 180, kind: 'dem', dem: { metres: 1, radius: 2439400 } },
  'ceres-normal': { src: 'usgs/Ceres_Dawn_FC_HAMO_DTM_DLR_Global_60ppd_Oct2016.tif', center: 180, kind: 'dem', dem: { metres: 1, radius: 470000 } },
}

function run(cmd: string, args: string[], input?: Buffer): Buffer {
  const r = spawnSync(cmd, args, { input, maxBuffer: 2 ** 31, env: { ...process.env, DYLD_LIBRARY_PATH: KTXLIB } })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr?.toString().slice(-800)}`)
  return r.stdout
}

/** Decodes to raw pixels, rolled so longitude 0 is in the middle. */
function decode(job: Job, w: number, h: number, fmt: string): Buffer {
  const roll = job.center === 180 ? ',split[a][b];[a]crop=iw/2:ih:0:0[l];[b]crop=iw/2:ih:iw/2:0[r];[r][l]hstack' : ''
  const usgs = job.src.startsWith('usgs/') ? readTiff(`${RAW}/${job.src}`, w) : undefined
  const input = usgs ? ['-f', 'rawvideo', '-pix_fmt', usgs.spp === 1 ? 'gray' : 'rgb24', '-s', `${usgs.w}x${usgs.h}`, '-i', '-'] : ['-i', `${RAW}/${job.src}`]
  return run('ffmpeg', ['-v', 'error', ...input, '-frames:v', '1',
    '-vf', `scale=${w}:${h}:flags=${usgs && usgs.w < w ? 'lanczos' : 'area'}+accurate_rnd+full_chroma_int${roll}`, '-f', 'rawvideo', '-pix_fmt', fmt, '-'],
    usgs && Buffer.from(usgs.data.buffer))
}

function encode(px: Buffer, w: number, h: number, name: string, sizes: number[], quality: number) {
  const png = `${TMP}/${name}.png`
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', png], px)
  for (const s of sizes) {
    mkdirSync(`${OUT}/${s / 1024}k`, { recursive: true })
    run('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-sharp_yuv', ...(s === w ? [] : ['-resize', String(s), String(s / 2)]), png, '-o', `${OUT}/${s / 1024}k/${name}.webp`])
  }
  return png
}

function buildColor(name: string, job: Job) {
  const w = job.big ? 8192 : Math.min(4096, job.max ?? 4096)
  const h = w / 2
  const px = decode(job, w, h, 'rgb24')
  const rowWeight = Array.from({ length: h }, (_, y) => Math.cos(((y + 0.5) / h - 0.5) * Math.PI))
  let unmapped = 0
  if (job.gap !== undefined) {
    const hole = new Uint8Array(w * h)
    const sum = [0, 0, 0]
    let area = 0, total = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3
      total += rowWeight[y]
      if (Math.max(px[i], px[i + 1], px[i + 2]) <= job.gap) { hole[y * w + x] = 1; unmapped += rowWeight[y] }
      else { for (let c = 0; c < 3; c++) sum[c] += px[i + c] * rowWeight[y]; area += rowWeight[y] }
    }
    unmapped /= total
    const mean = sum.map((s) => s / area)
    // Soften the edge of the imaged area so it reads as missing data, not as a cliff.
    const R = Math.round(w / 256)
    const dist = new Float32Array(w * h).fill(R)
    for (let i = 0; i < w * h; i++) if (hole[i]) dist[i] = 0
    for (const [from, to, step, dx, dy] of [[0, w * h, 1, -1, -w], [w * h - 1, -1, -1, 1, w]]) {
      for (let i = from; i !== to; i += step) {
        const a = dist[i + dx], b = dist[i + dy]
        if (a !== undefined && a + 1 < dist[i]) dist[i] = a + 1
        if (b !== undefined && b + 1 < dist[i]) dist[i] = b + 1
      }
    }
    // Isolated dark pixels are shadows, not gaps, so small shares are left alone.
    if (unmapped > 0.0008) for (let i = 0; i < w * h; i++) {
      const k = dist[i] / R
      if (k < 1) for (let c = 0; c < 3; c++) px[i * 3 + c] = mean[c] + (px[i * 3 + c] - mean[c]) * k
    }
    else unmapped = 0
  }
  if (job.saturation !== undefined) for (let i = 0; i < px.length; i += 3) {
    const g = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
    for (let c = 0; c < 3; c++) px[i + c] = g + (px[i + c] - g) * job.saturation
  }
  if (job.tint) for (let i = 0; i < px.length; i += 3) for (let c = 0; c < 3; c++) px[i + c] = Math.min(255, px[i + c] * job.tint[c])

  const sizes = [512, 2048, 4096].filter((s) => s <= w)
  const png = encode(px, w, h, name, sizes, job.kind === 'mask' ? 78 : name === 'earth' ? 86 : 82)
  if (job.big) {
    mkdirSync(`${OUT}/8k`, { recursive: true })
    run(KTX, ['create', '--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--generate-mipmap', '--encode', 'basis-lz', '--clevel', '1', '--qlevel', '225', '--threads', '4', png, `${OUT}/8k/${name}.ktx2`])
  }
  rmSync(png)
  return { sizes: [...sizes, ...(job.big ? [8192] : [])], unmapped: Number(unmapped.toFixed(3)), mono: job.tint ? true : undefined }
}

function buildNormal(name: string, job: Job) {
  const w = 4096, h = 2048
  const out = Buffer.alloc(w * h * 3)
  const { raw, metres, radius } = job.dem!
  // Box-average at source resolution first: heights are signed, which ffmpeg cannot scale.
  let src: Int16Array, sw: number, sh: number
  if (raw) {
    const b = readFileSync(`${RAW}/${job.src}`)
    ;[sw, sh] = [raw[1], raw[2]]
    if (raw[0] === 'gray16be') b.swap16()
    src = new Int16Array(b.buffer, b.byteOffset, sw * sh)
  } else {
    const t = readTiff(`${RAW}/${job.src}`, w)
    ;[src, sw, sh] = [t.data as Int16Array, t.w, t.h]
  }
  const shift = job.center === 180 ? 0.5 : 0
  const H = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (((x + 0.5) / w + shift) % 1) * sw - 0.5
    const v = Math.min(sh - 1, Math.max(0, ((y + 0.5) / h) * sh - 0.5))
    const x0 = Math.floor(u), y0 = Math.floor(v)
    const fx = u - x0, fy = v - y0
    const at = (X: number, Y: number) => { const z = src[Math.min(sh - 1, Y) * sw + ((X + sw) % sw)]; return z === -32768 ? 0 : z }
    H[y * w + x] = ((at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy) * metres
  }
  // Heights are relative to a sphere, so remove each latitude's mean to take out the body's flattening.
  for (let y = 0; y < h; y++) {
    let m = 0
    for (let x = 0; x < w; x++) m += H[y * w + x] / w
    for (let x = 0; x < w; x++) H[y * w + x] -= m
  }
  for (let y = 0; y < h; y++) {
    const dx = (2 * 2 * Math.PI * radius * Math.max(0.05, Math.cos(((y + 0.5) / h - 0.5) * Math.PI))) / w
    const dy = (2 * Math.PI * radius) / h
    for (let x = 0; x < w; x++) {
      const gx = (H[y * w + ((x + 1) % w)] - H[y * w + ((x - 1 + w) % w)]) / dx
      const gy = (H[Math.max(0, y - 1) * w + x] - H[Math.min(h - 1, y + 1) * w + x]) / dy
      // Slopes are stored times 4 so gentle terrain survives 8-bit encoding; the shader divides.
      const n = [-gx * 4, -gy * 4, 1]
      const l = Math.hypot(...n)
      for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = Math.round((n[c] / l * 0.5 + 0.5) * 255)
    }
  }
  rmSync(encode(out, w, h, name, [512, 2048, 4096], 88))
  return { sizes: [512, 2048, 4096] }
}

/**
 * Minimal reader for uncompressed GeoTIFFs, strips or tiles, box-averaged down by a whole factor.
 * ffmpeg cannot open the larger USGS files, and it has no signed 16-bit format for elevation.
 */
function readTiff(path: string, target: number) {
  const b = readFileSync(path)
  const le = b.toString('latin1', 0, 2) === 'II'
  const u16 = (o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o))
  const u32 = (o: number) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o))
  const ifd = u32(4)
  const tag = new Map<number, { type: number; count: number; at: number }>()
  for (let i = 0; i < u16(ifd); i++) {
    const e = ifd + 2 + i * 12
    const type = u16(e + 2), count = u32(e + 4)
    const size = ({ 1: 1, 3: 2, 4: 4 } as Record<number, number>)[type] ?? 8
    tag.set(u16(e), { type, count, at: size * count > 4 ? u32(e + 8) : e + 8 })
  }
  const val = (t: number, i = 0) => { const e = tag.get(t)!; return e.type === 3 ? u16(e.at + 2 * i) : u32(e.at + 4 * i) }
  if (tag.has(259) && val(259) !== 1) throw new Error(`${path}: expected uncompressed data`)
  const W = val(256), H = val(257), spp = tag.has(277) ? val(277) : 1, bytes = val(258) / 8
  const planar = tag.has(284) && val(284) === 2
  const tiled = tag.has(322)
  const bw = tiled ? val(322) : W, bh = tiled ? val(323) : tag.has(278) ? Math.min(H, val(278)) : H
  const across = Math.ceil(W / bw), down = Math.ceil(H / bh)
  const offsets = Array.from({ length: tag.get(tiled ? 324 : 273)!.count }, (_, i) => val(tiled ? 324 : 273, i))
  const k = Math.max(1, Math.floor(W / target))
  const w = Math.floor(W / k), h = Math.floor(H / k)
  const data = bytes === 2 ? new Int16Array(w * h * spp) : new Uint8Array(w * h * spp)
  const stride = planar ? bytes : bytes * spp
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < spp; c++) {
    let sum = 0, n = 0
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const X = x * k + i, Y = y * k + j
      const block = Math.floor(Y / bh) * across + Math.floor(X / bw) + (planar ? c * across * down : 0)
      const o = offsets[block] + ((Y % bh) * bw + (X % bw)) * stride + (planar ? 0 : c * bytes)
      const z = bytes === 1 ? b[o] : le ? b.readInt16LE(o) : b.readInt16BE(o)
      if (z !== -32768) { sum += z; n++ }
    }
    data[(y * w + x) * spp + c] = n ? sum / n : -32768
  }
  return { data, w, h, spp }
}

for (const name of only.length ? only : Object.keys(JOBS)) {
  const job = JOBS[name]
  if (!existsSync(`${RAW}/${job.src}`)) { console.log('missing source', name); process.exitCode = 1; continue }
  const t = Date.now()
  let info: unknown
  if (job.kind === 'dem') info = buildNormal(name, job)
  else if (job.kind === 'normal') {
    const px = decode(job, 4096, 2048, 'rgb24')
    rmSync(encode(px, 4096, 2048, name, [512, 2048, 4096], 88))
    info = { sizes: [512, 2048, 4096] }
  } else info = buildColor(name, job)
  writeFileSync(root(`tools/cache/textures/${name}.json`), JSON.stringify(info))
  console.log(name, JSON.stringify(info), `${((Date.now() - t) / 1000).toFixed(1)} s`)
}
