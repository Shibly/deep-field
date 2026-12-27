import type { Page } from '@playwright/test'
import { brightness, expect, open, test } from './helpers.ts'

const look = (page: Page) => page.evaluate(() => {
  const rgb = (c: string) => { const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) }
  const light = (c: string) => { const [r, g, b] = rgb(c).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const root = getComputedStyle(document.documentElement), v = (n: string) => light(root.getPropertyValue(n).trim())
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  const contrast = Object.fromEntries(['--color-glass', '--sheet', '--float'].flatMap((back) => ['--color-chalk', '--color-dust', '--color-sodium', '--color-ice', '--color-alarm'].map((ink) => [`${ink} on ${back}`, ratio(v(ink), v(back))])))
  return { theme: document.documentElement.dataset.theme, panel: light(getComputedStyle(document.querySelector('.panel-left')!).backgroundColor), contrast }
})

test('the interface turns light and stays so, while space stays dark', async ({ page }, info) => {
  await open(page, info)
  const dark = await look(page), scene = await brightness(page, 1100, 120, 30)
  expect(dark.theme).toBe('dark')
  expect(dark.panel).toBeLessThan(0.05)
  await page.getByRole('button', { name: 'Light theme' }).click()
  const light = await look(page)
  expect(light.theme).toBe('light')
  expect(light.panel).toBeGreaterThan(0.7)
  for (const [pair, r] of [...Object.entries(dark.contrast), ...Object.entries(light.contrast)]) expect(r, pair).toBeGreaterThanOrEqual(4.5)
  expect(Math.abs((await brightness(page, 1100, 120, 30)) - scene)).toBeLessThan(25)
  await page.waitForTimeout(800)
  await page.reload()
  await page.waitForSelector('.panel-left')
  expect((await look(page)).theme).toBe('light')
  await page.getByRole('button', { name: 'Dark theme' }).click()
  expect((await look(page)).theme).toBe('dark')
})

test('the theme can follow the device', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, info)
  expect((await look(page)).theme).toBe('dark')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('dialog').getByText('Same as device').click()
  expect((await look(page)).theme).toBe('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(async () => (await look(page)).theme).toBe('dark')
})
