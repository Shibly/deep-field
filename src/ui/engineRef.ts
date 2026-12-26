import type { Engine } from '../engine/engine.ts'

/** The one live engine. The interface calls it for actions and reads the store for state. */
let current: Engine | null = null
export const engine = () => current
export const setEngine = (e: Engine | null) => {
  current = e
  ;(window as unknown as { meridian: Engine | null }).meridian = e
}
