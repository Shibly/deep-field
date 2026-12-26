import { type Page, type TestInfo, expect, test as base } from '@playwright/test'
import type { Engine } from '../../src/engine/engine.ts'

declare global { interface Window { meridian: Engine } }

/** Every test fails on any console error, warning or uncaught exception. */
export const test = base.extend<{ problems: string[] }>({
  problems: [async ({ page }, use) => {
    const problems: string[] = []
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    await use(problems)
    expect(problems).toEqual([])
  }, { auto: true }],
})
export { expect }

export async function open(page: Page, info: TestInfo, extra = '') {
  const q = (info.project.metadata as { query: string }).query
  await page.goto('/' + (q ? q + (extra ? '&' + extra : '') : extra ? '?' + extra : ''))
  await page.waitForFunction(() => window.meridian?.sky != null, null, { timeout: 30_000 })
  // The loading screen covers the scene, and takes its clicks, until the first maps are in.
  await expect(page.locator('.loading')).toHaveCSS('opacity', '0', { timeout: 20_000 })
}

/** Everything the page has saved for the next visit. */
export const stored = (page: Page) => page.evaluate(() => new Promise<unknown>((done, fail) => {
  const open = indexedDB.open('meridian')
  open.onerror = () => fail(open.error)
  open.onsuccess = () => {
    const get = open.result.transaction('preferences').objectStore('preferences').get('meridian')
    get.onsuccess = () => { open.result.close(); done(get.result?.state) }
    get.onerror = () => fail(get.error)
  }
}))

/** Where a body is drawn on the page. */
export async function spot(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = () => page.evaluate((i) => { const p = (window.meridian as any).screen.get(i); return p && { x: p.x as number, y: p.y as number } }, id)
  // Still for three looks in a row, so a flight about to start is not taken for one that ended.
  let last = await at(), still = 0
  await expect.poll(async () => { const now = await at(), moved = !last || !now ? 99 : Math.hypot(now.x - last.x, now.y - last.y); last = now; still = moved < 0.5 ? still + 1 : 0; return still }, { timeout: 15_000, intervals: [250] }).toBeGreaterThan(2)
  return last!
}

/** Mean brightness, 0 to 255, of a square around a point of the page. */
export async function brightness(page: Page, x: number, y: number, half = 6): Promise<number> {
  const png = await page.screenshot({ clip: { x: x - half, y: y - half, width: half * 2, height: half * 2 } })
  return page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d')!
    g.drawImage(bmp, 0, 0)
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data
    let s = 0
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3
    return s / (d.length / 4)
  }, png.toString('base64'))
}
