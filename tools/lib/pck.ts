/** Reads NAIF text kernels (KPL/PCK): only assignments inside \begindata blocks count. */
export function parseKernel(text: string): Map<string, number[]> {
  const out = new Map<string, number[]>()
  for (const block of text.split('\\begindata').slice(1)) {
    const data = block.split('\\begintext')[0]
    for (const m of data.matchAll(/([A-Z0-9_]+)\s*(\+?=)\s*(\([^)]*\)|[^\s(]+)/g)) {
      const values = m[3].replace(/[()']/g, ' ').replace(/(\d)D([+-]?\d)/gi, '$1E$2').trim().split(/[\s,]+/).map(Number)
      if (values.some(Number.isNaN)) continue
      out.set(m[1], m[2] === '+=' ? [...(out.get(m[1]) ?? []), ...values] : values)
    }
  }
  return out
}
