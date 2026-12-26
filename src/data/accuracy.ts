/** Measured position errors against JPL Horizons, arcminutes: [1950 to 2050, 1000 BC to AD 3000]. Enforced by tests. */
export const PLANET_ERROR_ARCMIN: Record<string, [number, number]> = {
  mercury: [0.3, 2], venus: [0.2, 5], earth: [0.2, 2], mars: [0.2, 3], jupiter: [0.2, 7],
  saturn: [0.4, 14], uranus: [0.4, 6], neptune: [0.4, 6], pluto: [0.2, 36],
}
export const MOON_ERROR_ARCMIN: [number, number] = [0.1, 33]
