import type { Page } from '@playwright/test'
import { brightness, expect, open, spot, stored, test } from './helpers.ts'

const store = (page: Page, patch: object) => page.evaluate((p) => (window as any).meridianStore.setState(p), patch)

test('data and preferences are kept for the next visit', async ({ page }, info) => {
  await open(page, info)
  await page.waitForFunction(() => (window as any).meridianStore.getState().catalogueReady)
  await page.getByRole('tab', { name: 'Events' }).click()
  await expect(page.locator('.event-list button').first()).toBeVisible({ timeout: 15_000 })
  await store(page, { leftWidth: 301 })
  await expect.poll(async () => ((await stored(page)) as { leftWidth: number }).leftWidth).toBe(301)
  const asked: string[] = []
  page.on('request', (r) => { if (r.url().includes('/data/')) asked.push(r.url()) })
  await page.reload()
  await page.waitForFunction(() => window.meridian?.sky && (window as any).meridianStore.getState().catalogueReady, null, { timeout: 30_000 })
  expect(asked).toEqual([])
  expect(await page.evaluate(() => (window as any).meridianStore.getState().leftWidth)).toBe(301)
  expect(await page.evaluate(() => (window.meridian as any).sky.stars.length)).toBeGreaterThan(8000)
})

for (const tier of ['low', 'medium', 'high', 'ultra'] as const) {
  test(`${tier} quality draws the scene within its memory limit`, async ({ page }, info) => {
    await open(page, info)
    await store(page, { quality: tier })
    await page.evaluate(() => window.meridian.goTo('jupiter', 0))
    const at = await spot(page, 'jupiter')
    await expect.poll(() => brightness(page, at.x, at.y), { timeout: 15_000 }).toBeGreaterThan(60)
    // The sky changes to its new size in the background.
    await expect.poll(() => page.evaluate(() => { const e = window.meridian as any; return Math.max(...[...e.textures.cache.values()].map((x: any) => x.size)) - e.tier.maxTexture }), { timeout: 15_000 }).toBeLessThanOrEqual(0)
    const s = await page.evaluate(() => { const e = window.meridian as any; return { used: e.textures.bytes, budget: e.textures.budget, max: Math.max(...[...e.textures.cache.values()].map((x: any) => x.size)), limit: e.tier.maxTexture, active: (window as any).meridianStore.getState().activeQuality } })
    expect(s.active).toBe(tier)
    expect(s.max).toBeLessThanOrEqual(s.limit)
    expect(s.used).toBeLessThan(s.budget)
  })
}

test('maps of worlds left behind are let go, and come back', async ({ page }, info) => {
  test.setTimeout(60_000)
  await open(page, info)
  await page.evaluate(() => window.meridian.goTo('mars', 0))
  await spot(page, 'mars')
  await expect.poll(() => page.evaluate(() => [...(window.meridian as any).textures.cache.keys()].includes('2048/mars')), { timeout: 20_000 }).toBe(true)
  await page.evaluate(() => window.meridian.goTo('neptune', 0))
  await spot(page, 'neptune')
  const kept = await page.evaluate(() => { const x = (window.meridian as any).textures; x.budget = 0; x.sweep(performance.now() + 1, 500); return [...x.cache.keys()] as string[] })
  expect(kept.filter((k) => k.endsWith('/mars'))).toEqual(['512/mars'])
  expect(kept.some((k) => k.endsWith('/neptune'))).toBe(true)
  await page.evaluate(() => { (window.meridian as any).textures.budget = 640e6; window.meridian.goTo('mars', 0) })
  const at = await spot(page, 'mars')
  await expect.poll(() => brightness(page, at.x - 20, at.y), { timeout: 15_000 }).toBeGreaterThan(30)
})

test('a phone keeps every top button in reach once something is selected', async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, info)
  await page.evaluate(() => window.meridian.goTo('saturn', 0))
  await store(page, { rightOpen: true, selected: 'saturn' })
  for (const name of ['Explore', 'Search', 'Settings', 'Hide details']) {
    const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!
    expect(box.x + box.width, name).toBeLessThanOrEqual(360)
    expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44)
  }
  await page.getByRole('button', { name: 'Hide details' }).click()
  await page.getByRole('button', { name: 'Show details' }).click()
  await expect(page.getByRole('heading', { name: 'Saturn', exact: true })).toBeVisible()
})

test('lists switch with the arrow keys', async ({ page }, info) => {
  await open(page, info)
  await page.getByRole('tab', { name: 'Objects' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Events' })).toBeFocused()
  await expect(page.getByRole('tab', { name: 'Events' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('tab', { name: 'Tours' })).toBeFocused()
})

test('sources are credited in the app, and links open elsewhere', async ({ page }, info) => {
  await open(page, info)
  await page.getByRole('button', { name: 'Explore' }).click()
  await page.getByRole('button', { name: 'Sources and accuracy' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sources and accuracy' })
  for (const name of ['Solar System Scope', 'HYG Database', 'OpenNGC']) await expect(dialog.getByRole('link', { name })).toHaveAttribute('target', '_blank')
  await expect(dialog.getByRole('row', { name: /^Pluto/ })).toContainText('36')
  expect((await dialog.boundingBox())!.width).toBeLessThan(700)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('names and orbits of small bodies can be shown before any is visited', async ({ page }, info) => {
  await open(page, info)
  const known = () => page.evaluate(() => { const w = window.meridian!.world.states; return ['halley', 'vesta', 'voyager-1'].map((id) => w.has(id)) })
  const flip = (name: 'smallOrbits' | 'smallNames', on: boolean) => page.evaluate(([n, v]) => (window as any).meridianStore.getState().setSetting(n, v), [name, on] as const)
  expect(await known()).toEqual([false, false, false])
  await flip('smallOrbits', true)
  expect(await known()).toEqual([true, true, false])
  await flip('smallNames', true)
  expect(await known()).toEqual([true, true, true])
  await flip('smallNames', false)
  await flip('smallOrbits', false)
  expect(await known()).toEqual([false, false, false])
})
