/**
 * Builds the Milky Way backdrop, the galaxy seen from outside, and Saturn's ring strip.
 *
 * Sources:
 *   milkyway_2020_16k.exr   NASA SVS "Deep Star Maps 2020", https://svs.gsfc.nasa.gov/4851
 *   gaia-face-on.jpg        "The best Milky Way map, by Gaia", ESA/Gaia/DPAC, Stefan Payne-Wardenaar, CC BY-SA 3.0 IGO
 *                           https://www.esa.int/ESA_Multimedia/Images/2025/01/The_best_Milky_Way_map_by_Gaia
 *   8k_saturn_ring_alpha.png   Solar System Scope, https://www.solarsystemscope.com/textures/
 *
 *   milkyway_2020_32k_gal.exr  the same map at 32,768 pixels in galactic coordinates, for the sharp band of tiles
 *
 * Usage: node tools/build-sky.ts <sky|galaxy|ring> <source>
 *        node tools/build-sky.ts tiles <source> [part] [parts]     parts may run side by side
 * Needs ffmpeg and cwebp on the PATH. The tiles also need avifenc.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, openSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'

const [job, SRC, PART] = process.argv.slice(2)
const OUT = fileURLToPath(new URL('../public/textures', import.meta.url))
const TMP = mkdtempSync(join(tmpdir(), 'sky-'))
function run(cmd: string, args: string[], input?: Buffer): Buffer {
  const r = spawnSync(cmd, args, { input, maxBuffer: 2 ** 31 - 1 })
  if (r.status !== 0) throw new Error(`${cmd} failed\n${r.stderr?.toString().slice(-800)} ${r.error ?? ''}`)
  return r.stdout
}

if (job === 'sky') {
  // Linear light over a huge range. It is squeezed as x / (1 + 0.6 x), which src/engine/sky.ts undoes, so the bright
  // clouds toward the galactic centre keep their detail and can shine past white on an HDR display.
  const w = 8192, h = 4096, n = w * h
  const raw = run('ffmpeg', ['-v', 'error', '-i', SRC, '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'])
  const f = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  const sample: number[] = []
  for (let i = 0; i < n; i += 397) sample.push(f[i])
  sample.sort((a, b) => a - b)
  const gain = 0.8 / sample[Math.floor(0.997 * sample.length)]
  console.log('GAIN', gain)
  const out = Buffer.alloc(n * 3)
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    let x = Math.max(0, f[i + n * [2, 0, 1][c]] * gain)
    x = (x * 1.6) / (1 + x * 0.6) / 1.6
    x = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
    // Half a step of noise hides banding in the dark parts.
    out[i * 3 + c] = Math.min(255, Math.max(0, x * 255 + Math.random() - 0.5))
  }
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', `${TMP}/sky.png`], out)
  for (const s of [2048, 4096]) {
    mkdirSync(`${OUT}/${s / 1024}k`, { recursive: true })
    run('cwebp', ['-quiet', '-q', '84', '-m', '6', '-sharp_yuv', '-resize', String(s), String(s / 2), `${TMP}/sky.png`, '-o', `${OUT}/${s / 1024}k/milky-way.webp`])
  }
} else if (job === 'tiles') {
  // Reads the map sixteen lines at a time (OpenEXR, ZIP blocks of half floats), so it never has to fit in memory.
  const [part, parts] = [Number(PART ?? 0), Number(process.argv[5] ?? 1)]
  const W = 32768, H = 16384, T = 1024, ROWS = 4 * T, fd = openSync(SRC, 'r')
  const at = (p: number, n: number) => { const b = Buffer.alloc(n); readSync(fd, b, 0, n, p); return b }
  const head = at(0, 400), first = head.indexOf('screenWindowWidth') + 33, table = at(first, (H / 16) * 8)
  if (head.readUInt32LE(0) !== 0x01312f76 || head.indexOf('screenWindowWidth') < 0) throw new Error('expected a scanline OpenEXR file')
  const half = Float32Array.from({ length: 65536 }, (_, i) => { const s = i >> 15 ? -1 : 1, e = (i >> 10) & 31, m = i & 1023; return e === 0 ? s * m * 2 ** -24 : e === 31 ? 0 : s * (1 + m / 1024) * 2 ** (e - 15) })
  const block = (b: number) => {
    const p = Number(table.readBigUInt64LE(b * 8)), d = inflateSync(at(p + 8, at(p, 8).readInt32LE(4)))
    for (let i = 1; i < d.length; i++) d[i] = (d[i] + d[i - 1] - 128) & 255
    return d
  }
  // The value `sky` works out for the whole sky, so tiles and backdrop match.
  const GAIN = Number(process.env.GAIN ?? 0)
  if (!GAIN) throw new Error('set GAIN to the number that the sky job prints')
  const write = (level: number, col: number, row: number, px: Float32Array) => {
    const out = Buffer.alloc(px.length)
    for (let i = 0; i < px.length; i++) { let x = Math.max(0, px[i] * GAIN); x = x / (1 + x * 0.6); x = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; out[i] = Math.min(255, x * 255 + Math.random()) }
    const name = `${level}-${row}-${col}`
    writeFileSync(`${TMP}/${name}.ppm`, Buffer.concat([Buffer.from(`P6 ${T} ${T} 255\n`), out]))
    run('ffmpeg', ['-v', 'error', '-y', '-i', `${TMP}/${name}.ppm`, `${TMP}/${name}.png`])
    run('avifenc', ['-q', '47', '-s', '5', '-j', '1', '-y', '420', '--cicp', '1/13/1', `${TMP}/${name}.png`, `${OUT}/band/${name}.avif`])
    rmSync(`${TMP}/${name}.ppm`); rmSync(`${TMP}/${name}.png`)
  }
  mkdirSync(`${OUT}/band`, { recursive: true })
  // Each part takes a run of columns, two tiles wide at the sharp level and one at the soft level.
  for (let big = part; big < 16; big += parts) {
    const soft = [new Float32Array(T * T * 3), new Float32Array(T * T * 3)]
    for (let row = 0; row < 4; row++) {
      const px = new Float32Array(2 * T * T * 3), top = (H - ROWS) / 2 + row * T
      for (let b = 0; b < T / 16; b++) {
        const d = block((top >> 4) + b), h = d.length >> 1
        for (let l = 0; l < 16; l++) for (let c = 0; c < 3; c++) for (let x = 0; x < 2 * T; x++) { const k = (l * 3 + c) * W + big * 2 * T + x; px[((b * 16 + l) * 2 * T + x) * 3 + 2 - c] = half[d[k] | (d[k + h] << 8)] }
      }
      for (const side of [0, 1]) {
        const tile = new Float32Array(T * T * 3)
        for (let y = 0; y < T; y++) tile.set(px.subarray((y * 2 * T + side * T) * 3, (y * 2 * T + side * T + T) * 3), y * T * 3)
        write(1, big * 2 + side, row, tile)
      }
      const s = soft[row >> 1], y0 = (row & 1) * (T / 2)
      for (let y = 0; y < T; y++) for (let x = 0; x < 2 * T; x++) for (let c = 0; c < 3; c++) s[((y0 + (y >> 1)) * T + (x >> 1)) * 3 + c] += px[(y * 2 * T + x) * 3 + c] / 4
    }
    soft.forEach((s, row) => write(0, big, row, s))
  }
} else if (job === 'galaxy') {
  // The dwarf galaxy above the disc is not at that height in space, and corners would show as a square, so both fade out.
  const S = 4096, px = run('ffmpeg', ['-v', 'error', '-i', SRC, '-vf', `scale=${S}:${S}:flags=lanczos`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  const ease = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, k = (1 - ease(0.4, 0.497, Math.hypot(u - 0.5, v - 0.5))) * ease(0.03, 0.06, Math.hypot(u - 0.433, v - 0.057)), o = (y * S + x) * 3
    if (k < 1) for (let c = 0; c < 3; c++) px[o + c] = px[o + c] * k + (k > 0 ? Math.random() * 0.9 : 0)
  }
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${S}x${S}`, '-i', '-', `${TMP}/g.png`], px)
  for (const s of [2048, 4096]) run('cwebp', ['-quiet', '-q', '82', '-m', '6', '-sharp_yuv', '-resize', String(s), String(s), `${TMP}/g.png`, '-o', `${OUT}/${s / 1024}k/galaxy.webp`])
} else if (job === 'ring') {
  run('ffmpeg', ['-v', 'error', '-y', '-i', SRC, '-vf', 'crop=8192:1:0:250,scale=4096:4:flags=area', `${TMP}/ring.png`])
  run('cwebp', ['-quiet', '-lossless', '-exact', `${TMP}/ring.png`, '-o', `${OUT}/saturn-ring.webp`])
} else throw new Error('sky, tiles, galaxy or ring?')
rmSync(TMP, { recursive: true })
