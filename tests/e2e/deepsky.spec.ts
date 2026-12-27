import type { Page } from '@playwright/test'
import { brightness, expect, open, test } from './helpers.ts'

const set = (page: Page, s: Record<string, unknown>) => page.evaluate((x) => { const st = (window as any).meridianStore; st.setState({ ...x, ...(x.settings ? { settings: { ...st.getState().settings, ...x.settings } } : {}) }) }, s as any)
const mode = (page: Page) => page.evaluate(() => { const s = (window as any).meridianStore.getState(); return s.travelling ? 'travelling' : s.mode })
/** Which photographs are drawn sharply in a view, with their size in pixels. */
const sharp = (page: Page, view: 'planetarium' | 'deep') => page.evaluate((v) => Object.fromEntries((window.meridian as any)[v].photos.slots.filter((s: any) => s.code && s.mesh.visible).map((s: any) => [s.code, s.size])) as Record<string, number>, view)
const search = async (page: Page, q: string) => { await page.keyboard.press('/'); await page.getByRole('combobox', { name: 'Search everything' }).fill(q); await page.keyboard.press('Enter') }
const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'View' }).getByRole('button', { name }).click()

test('a nebula in the sky is its photograph', async ({ page }, info) => {
  await open(page, info)
  await view(page, 'Planetarium')
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('sky')
  await set(page, { leftOpen: false, playing: false, settings: { ground: false, daylight: false, bloom: false } })
  await page.evaluate(() => window.meridian.planetarium!.look('dso:NGC 1976', false, 0, 0.5))
  await expect.poll(async () => (await sharp(page, 'planetarium'))['NGC 1976'] ?? 0, { timeout: 20_000 }).toBeGreaterThanOrEqual(2048)
  await page.waitForTimeout(900)
  expect(await brightness(page, 720, 450, 40)).toBeGreaterThan(60)
  await set(page, { settings: { deepSky: false } })
  await page.waitForTimeout(700)
  expect(await brightness(page, 720, 450, 40)).toBeLessThan(40)
})

test('its photograph opens large, with credit, and closes with the keyboard', async ({ page }, info) => {
  await open(page, info)
  await search(page, 'whirlpool')
  const panel = page.locator('.panel-right')
  await expect(panel.locator('h2')).toHaveText('Whirlpool Galaxy')
  await expect(panel.locator('.credit').first().getByRole('link')).toHaveAttribute('href', /^https:\/\//)
  const small = panel.locator('.portrait')
  await expect.poll(() => small.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(300)
  await small.focus()
  await page.keyboard.press('Enter')
  const big = page.getByRole('dialog')
  await expect(big.getByRole('img')).toBeVisible()
  await expect.poll(() => big.getByRole('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(1000)
  const box = (await big.boundingBox())!
  expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1440 && box.y + box.height <= 900).toBe(true)
  await page.keyboard.press('Escape')
  await expect(big).toHaveCount(0)
  await expect(small).toBeFocused()
})

test('a galaxy can be visited, and the web of galaxies seen from far away', async ({ page }, info) => {
  await open(page, info)
  await view(page, 'Deep Space')
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('deep')
  await search(page, 'whirlpool')
  await page.locator('.panel-right').getByRole('button', { name: 'Fly there' }).click()
  await expect.poll(async () => (await sharp(page, 'deep'))['NGC 5194'] ?? 0, { timeout: 25_000 }).toBeGreaterThanOrEqual(512)
  await set(page, { leftOpen: false, rightOpen: false, settings: { deepSkyNames: false, rings3d: false, starNames: false } })
  await page.waitForTimeout(3000)
  expect(await brightness(page, 720, 450, 60)).toBeGreaterThan(40)
  await set(page, { settings: { photos: false } })
  await expect.poll(async () => Object.keys(await sharp(page, 'deep')).length).toBe(0)
  await page.evaluate(() => { (window.meridian as any).deep.goal.zoomed = Math.log(2e8) })
  await page.waitForTimeout(4000)
  const sum = async () => (await Promise.all([[300, 300], [1000, 300], [300, 650], [1000, 650]].map(([x, y]) => brightness(page, x, y, 90)))).reduce((a, b) => a + b, 0)
  const full = await sum()
  await set(page, { settings: { galaxies: false } })
  await page.waitForTimeout(400)
  expect(full).toBeGreaterThan(1.3 * (await sum()))
})

test('the lists of nebulae and galaxies fit a phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, info)
  await page.getByRole('button', { name: 'Solar System', exact: true }).click()
  await page.locator('.menu').getByRole('button', { name: 'Deep Space' }).click()
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('deep')
  await set(page, { selected: 'dso:NGC 5194', rightOpen: true })
  await expect(page.locator('.portrait img')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.locator('.portrait').click()
  const box = (await page.getByRole('dialog').boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
})

/** Nebulae and galaxies on screen at a size that can be made out, in CSS pixels. */
const visible = (page: Page, view: 'planetarium' | 'deep') => page.evaluate((v) => {
  const e = window.meridian as any, c = e[v].showcase
  const at = (d: any) => (v === 'deep' ? (d.distPc ? e.toView(e.deep.rel(e.deep.position(d.id))) : null) : e.toView(d.dir))
  return c.shown().map((d: any) => ({ id: d.id as string, r: c.least(d.code) as number, p: at(d) })).filter((x: any) => x.p && x.p.x > 0 && x.p.x < innerWidth && x.p.y > 0 && x.p.y < innerHeight) as { id: string; r: number; p: { x: number; y: number } }[]
}, view)

test('nebulae and galaxies can be seen as soon as each view opens', async ({ page }, info) => {
  await open(page, info)
  await expect.poll(async () => (await visible(page, 'planetarium').catch(() => [])).filter((x) => x.r > 10).length, { timeout: 25_000 }).toBeGreaterThan(3)
  await view(page, 'Planetarium')
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('sky')
  await expect.poll(async () => (await visible(page, 'planetarium')).filter((x) => x.r > 14).length, { timeout: 15_000 }).toBeGreaterThan(8)
  await view(page, 'Deep Space')
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('deep')
  await expect.poll(() => page.evaluate(() => (window.meridian as any).deep.fromSun), { timeout: 12_000 }).toBeGreaterThan(5000)
  const list = page.getByRole('navigation', { name: 'Destinations' })
  await expect(list.getByRole('button', { name: /^Andromeda Galaxy/ }).first()).toBeVisible()
})

test('a galaxy behind the planets can be clicked', async ({ page }, info) => {
  await open(page, info)
  await set(page, { leftOpen: false, playing: false })
  await expect.poll(async () => (await visible(page, 'planetarium').catch(() => [])).length, { timeout: 25_000 }).toBeGreaterThan(3)
  await page.waitForTimeout(1500)
  const near = (await visible(page, 'planetarium')).filter((x) => x.p.y > 80 && x.p.y < 700 && x.p.x > 60 && x.p.x < 1300)
  const free = await page.evaluate((xs) => xs.find((x) => (window.meridian as any).pick(x.p.x, x.p.y) === x.id), near)
  expect(free).toBeTruthy()
  await page.mouse.click(free!.p.x, free!.p.y)
  await expect(page.locator('.panel-right h2')).toBeVisible()
  expect(await page.evaluate(() => (window as any).meridianStore.getState().selected)).toBe(free!.id)
})

test('faint objects of the full catalogue can be found and visited', async ({ page }, info) => {
  await open(page, info)
  await page.waitForFunction(() => (window.meridian as any).planetarium?.data.deep.length > 12_000, null, { timeout: 25_000 })
  await search(page, 'NGC 7752')
  await expect(page.locator('.panel-right h2')).toHaveText('NGC 7752')
  await page.locator('.panel-right').getByRole('button', { name: 'Fly there' }).click()
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('deep')
})

test('the Milky Way sharpens where the view closes in', async ({ page }, info) => {
  await open(page, info)
  await view(page, 'Planetarium')
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('sky')
  if (!(await page.evaluate(() => (window.meridian as any).tier.skyTiles))) return
  await set(page, { settings: { ground: false } })
  await page.evaluate(() => window.meridian.planetarium!.look('dso:NGC 6523', false, 0, 20))
  await expect.poll(() => page.evaluate(() => (window.meridian as any).sky.tiles.group.children.filter((m: any) => m.visible).length), { timeout: 20_000 }).toBeGreaterThan(2)
})

test('a still picture rests, and wakes at a touch', async ({ page }, info) => {
  await open(page, info)
  await page.evaluate(() => window.meridian.goTo('jupiter', 0))
  await set(page, { settings: { solarActivity: false } })
  await page.waitForFunction(() => (window.meridian as any).planetarium, null, { timeout: 25_000 })
  await page.waitForTimeout(7000)
  const drawn = () => page.evaluate(async () => { const e = window.meridian as any, seen = new Set<number>(), end = performance.now() + 1500; while (performance.now() < end) { seen.add(e.drawnAt); await new Promise((r) => requestAnimationFrame(r)) } return seen.size })
  const resting = await drawn()
  expect(resting).toBeLessThan(24)
  await page.mouse.move(700, 400)
  await page.mouse.move(720, 410)
  expect(await drawn()).toBeGreaterThan(resting * 1.5)
})

test('Deep Space rests too when it is opened straight from the planets', async ({ page }, info) => {
  await open(page, info)
  await view(page, 'Deep Space')
  await expect.poll(() => mode(page), { timeout: 15_000 }).toBe('deep')
  const drawn = () => page.evaluate(async () => { const e = window.meridian as any, seen = new Set<number>(), end = performance.now() + 1500; while (performance.now() < end) { seen.add(e.drawnAt); await new Promise((r) => requestAnimationFrame(r)) } return seen.size })
  await expect.poll(drawn, { timeout: 25_000 }).toBeLessThan(24)
})
