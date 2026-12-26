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
    const s = await page.evaluate(() => { const e = window.meridian as any; return { used: e.textures.bytes, budget: e.textures.budget, max: Math.max(...[...e.textures.cache.values()].map((x: any) => x.size)), limit: e.tier.maxTexture, active: (window as any).meridianStore.getState().activeQuality } })
    expect(s.active).toBe(tier)
    expect(s.max).toBeLessThanOrEqual(Math.max(s.limit, 4096))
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
