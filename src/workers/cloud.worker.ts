import { elementsToPosition } from '../ephemeris/kepler.ts'
import { jdTt } from '../ephemeris/time.ts'
import { AU } from '../ephemeris/vec.ts'

/** Six numbers per object: e, q, i, node, peri, tp. */
let elements = new Float64Array(0)

self.onmessage = (e: MessageEvent<{ elements?: Float64Array<ArrayBuffer>; ms?: number; buffer?: Float32Array<ArrayBuffer> }>) => {
  if (e.data.elements) { elements = e.data.elements; return }
  const { ms, buffer } = e.data
  if (ms === undefined || !buffer) return
  const jd = jdTt(ms)
  for (let j = 0, n = elements.length / 6; j < n; j++) {
    const k = j * 6
    const p = elementsToPosition({ e: elements[k], q: elements[k + 1], i: elements[k + 2], node: elements[k + 3], peri: elements[k + 4], tp: elements[k + 5] }, jd)
    buffer[j * 3] = p[0] / AU; buffer[j * 3 + 1] = p[1] / AU; buffer[j * 3 + 2] = p[2] / AU
  }
  self.postMessage({ buffer, ms }, { transfer: [buffer.buffer] })
}
