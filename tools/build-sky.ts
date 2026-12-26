/**
 * Builds the Milky Way backdrop and Saturn's ring strip, which need their own handling.
 *
 * Sources:
 *   milkyway_2020_4k.exr   NASA SVS "Deep Star Maps 2020", https://svs.gsfc.nasa.gov/4851
 *   8k_saturn_ring_alpha.png   Solar System Scope, https://www.solarsystemscope.com/textures/
 *
 * Usage: node tools/build-sky.ts <milkyway_2020_4k.exr> <8k_saturn_ring_alpha.png> [output folder]
 * Needs ffmpeg and cwebp on the PATH.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [EXR, RING, OUT = fileURLToPath(new URL('../public/textures', import.meta.url))] = process.argv.slice(2)
const TMP = mkdtempSync(join(tmpdir(), 'sky-'))
function run(cmd: string, args: string[], input?: Buffer): Buffer {
  const r = spawnSync(cmd, args, { input, maxBuffer: 2 ** 30 })
  if (r.status !== 0) throw new Error(`${cmd} failed\n${r.stderr?.toString().slice(-800)}`)
  return r.stdout
}

// The map holds linear light over a huge range. The brightest 0.3 percent is rolled off gently.
const w = 4096, h = 2048, n = w * h
const raw = run('ffmpeg', ['-v', 'error', '-i', EXR, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'])
const f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
const sample: number[] = []
for (let i = 0; i < n; i += 97) sample.push(f[i])
sample.sort((a, b) => a - b)
const gain = 0.8 / sample[Math.floor(0.997 * sample.length)]
const out = Buffer.alloc(n * 3)
for (let i = 0; i < n; i++) [f[i + 2 * n], f[i], f[i + n]].forEach((v, c) => {
  let x = Math.max(0, v * gain)
  x /= 1 + x * 0.25
  x = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
  // Half a step of noise hides banding in the dark parts.
  out[i * 3 + c] = Math.min(255, x * 255 + Math.random() - 0.5)
})
run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', `${TMP}/sky.png`], out)
for (const s of [2048, 4096]) {
  mkdirSync(`${OUT}/${s / 1024}k`, { recursive: true })
  run('cwebp', ['-quiet', '-q', '84', '-m', '6', '-sharp_yuv', '-resize', String(s), String(s / 2), `${TMP}/sky.png`, '-o', `${OUT}/${s / 1024}k/milky-way.webp`])
}
run('ffmpeg', ['-v', 'error', '-y', '-i', RING, '-vf', 'crop=8192:1:0:250,scale=4096:4:flags=area', `${TMP}/ring.png`])
run('cwebp', ['-quiet', '-lossless', '-exact', `${TMP}/ring.png`, '-o', `${OUT}/saturn-ring.webp`])
rmSync(TMP, { recursive: true })
