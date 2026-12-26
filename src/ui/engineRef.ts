import type { Engine } from '../engine/engine.ts'
import { useStore } from '../state/store.ts'

/** The one live engine. The interface calls it for actions and reads the store for state. */
let current: Engine | null = null
export const engine = () => current
export const setEngine = (e: Engine | null) => {
  current = e
  // Handles for the browser tests and the console.
  Object.assign(window, { meridian: e, meridianStore: useStore })
}
