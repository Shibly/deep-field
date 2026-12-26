import { expect, test } from '@playwright/test'

/** Failed requests are the point here, so these run without the rule that the console stays empty. */
test('a world whose map fails to load gets it on a later try', async ({ page }, info) => {
  let blocked = 0
  await page.route('**/textures/*/jupiter*', (r) => { if (blocked < 2) { blocked++; return r.abort() } return r.continue() })
  await page.goto('/' + (info.project.metadata as { query: string }).query)
  await page.waitForFunction(() => window.meridian?.sky != null)
  await page.evaluate(() => window.meridian.goTo('jupiter', 0))
  await expect.poll(() => page.evaluate(() => [...(window.meridian as any).textures.cache.keys()].some((k: string) => k.endsWith('/jupiter'))), { timeout: 25_000 }).toBe(true)
  expect(blocked).toBeGreaterThan(0)
})

test('without its catalogues the planets still work and the sky says what is missing', async ({ page }, info) => {
  await page.route('**/data/**', (r) => r.abort())
  const crashes: string[] = []
  page.on('pageerror', (e) => crashes.push(e.message))
  await page.goto('/' + (info.project.metadata as { query: string }).query)
  await expect(page.locator('.loading')).toHaveCSS('opacity', '0', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Jupiter', exact: false }).first().click()
  await expect(page.getByRole('heading', { name: 'Jupiter' })).toBeVisible()
  await page.getByRole('button', { name: 'Planetarium' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be loaded')
  expect(crashes).toEqual([])
})
