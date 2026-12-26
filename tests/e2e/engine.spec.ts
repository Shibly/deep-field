import horizons from '../fixtures/horizons.json' with { type: 'json' }
import { PLANET_ERROR_ARCMIN } from '../../src/data/accuracy.ts'
import { brightness, expect, open, test } from './helpers.ts'

const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']

test('runs on the requested renderer with the right positions', async ({ page }, info) => {
  await open(page, info)
  const backend = await page.evaluate(() => (window.meridian.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true)
  expect(backend).toBe(info.project.name === 'webgpu')

  const fixtures = horizons as unknown as Record<string, number[][]>
  for (const id of [...PLANETS, 'pluto']) {
    const rows = fixtures[`planet-${id}`].filter((r) => r[0] > 2433283 && r[0] < 2469808)
    expect(rows.length).toBeGreaterThan(0)
    const got = await page.evaluate(({ id, days }) => days.map((jd) => {
      const m = window.meridian
      // Fixtures use dynamical time, 69 seconds ahead of the clock, which matters less than the tolerance.
      m.clock.playing = false
      m.clock.set((jd - 2440587.5) * 86_400_000)
      m.world.update(m.clock.ms, m.scaleParams)
      return m.world.get(id).pos
    }), { id, days: rows.map((r) => r[0]) })
    rows.forEach((r, i) => {
      const [a, b] = [got[i], r.slice(1, 4)]
      const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
      const cross = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
      const arcmin = (Math.atan2(cross, dot) * 180 * 60) / Math.PI
      expect(arcmin, id).toBeLessThan(PLANET_ERROR_ARCMIN[id][0] + 0.12)
    })
  }
})

test('draws the Sun and all eight planets, lit by the Sun', async ({ page }, info) => {
  await open(page, info)
  await page.evaluate(() => { window.meridian.rig.reducedMotion = true })
  for (const id of ['sun', ...PLANETS]) {
    await page.evaluate((id) => window.meridian.focus(id), id)
    await page.waitForTimeout(700)
    const at = await page.evaluate((id) => {
      const m = window.meridian, p = m.screen.get(id)!
      // Which way the Sun lies on screen, so both faces can be sampled.
      const s = m.screen.get('sun')!
      return { ...p, sunX: s.x, id }
    }, id)
    expect(at.r, `${id} fills the view`).toBeGreaterThan(80)
    const lit = await brightness(page, at.x - at.r * 0.35, at.y)
    expect(lit, `${id} lit side`).toBeGreaterThan(25)
    if (id === 'sun') continue
    // The far limb lies past the terminator from this approach angle.
    const dark = await brightness(page, at.x + at.r * 0.9, at.y, 3)
    expect(dark, `${id} night side`).toBeLessThan(lit * 0.6)
  }
})

test('selects with a click, travels with a double click and returns to the overview', async ({ page }, info) => {
  await open(page, info)
  await page.waitForTimeout(500)
  const p = await page.evaluate(() => ({ ...window.meridian.screen.get('jupiter')! }))
  const hit = await page.evaluate(({ x, y }) => window.meridian.pick(x, y), p)
  expect(hit).toBe('jupiter')
  await page.mouse.dblclick(p.x, p.y)
  await expect.poll(() => page.evaluate(() => window.meridian.rig.target)).toBe('jupiter')
  await expect.poll(() => page.evaluate(() => window.meridian.screen.get('jupiter')!.r), { timeout: 8000 }).toBeGreaterThan(100)
  await page.keyboard.press('Home')
  await expect.poll(() => page.evaluate(() => window.meridian.rig.target)).toBe('sun')
})

test('drag turns, wheel zooms, and time obeys the clock', async ({ page }, info) => {
  await open(page, info)
  await page.waitForTimeout(400)
  const before = await page.evaluate(() => window.meridian.rig.pose())
  await page.mouse.move(700, 200); await page.mouse.down(); await page.mouse.move(850, 240, { steps: 6 }); await page.mouse.up()
  await page.mouse.wheel(0, -300)
  const after = await page.evaluate(() => window.meridian.rig.pose())
  expect(Math.abs(after.yaw - before.yaw)).toBeGreaterThan(0.1)
  expect(after.distance).toBeLessThan(before.distance)
  const ran = await page.evaluate(async () => {
    const m = window.meridian
    m.clock.rate = 86_400; m.clock.playing = true
    const a = m.clock.ms, t = performance.now()
    await new Promise((r) => setTimeout(r, 1000))
    return (m.clock.ms - a) / (performance.now() - t) / 86_400
  })
  expect(ran).toBeGreaterThan(0.85); expect(ran).toBeLessThan(1.15)
})
