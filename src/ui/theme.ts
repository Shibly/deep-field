import { type Theme, useStore } from '../state/store.ts'

const light = matchMedia('(prefers-color-scheme: light)')
export const isLight = (theme: Theme) => theme === 'light' || (theme === 'auto' && light.matches)

/** Colours the interface. The scene stays dark in both themes, since space is. */
function apply() {
  const on = isLight(useStore.getState().theme), root = document.documentElement
  root.dataset.theme = on ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#eef2f5' : '#000000')
}

/** Call once the saved preferences are in and before the first drawing, so the wrong theme never shows. */
export function startTheme() {
  apply()
  useStore.subscribe((s, p) => { if (s.theme !== p.theme) apply() })
  light.addEventListener('change', apply)
}
