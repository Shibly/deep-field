/** One Horizons state vector: TDB Julian date, km, km/s, J2000 ecliptic. */
export type State = [jd: number, x: number, y: number, z: number, vx: number, vy: number, vz: number]
