import { Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import type { Orientation } from '../ephemeris/rotation.ts'
import type { Vec3 } from '../ephemeris/vec.ts'

/** J2000 ecliptic (z up) to three.js axes (y up). Also maps body-fixed axes to sphere-geometry axes. */
export const toThree = (v: Vec3, out = new Vector3()) => out.set(v[0], v[2], -v[1])
export const fromThree = (v: { x: number; y: number; z: number }): Vec3 => [v.x, -v.z, v.y]

const m = new Matrix4()
const ex = new Vector3()
const ey = new Vector3()
const ez = new Vector3()

/** Quaternion that turns a sphere mesh so its map lines up with the body's real longitudes. */
export function orientationQuaternion(o: Orientation, out = new Quaternion()): Quaternion {
  toThree(o.x, ex)
  toThree(o.z, ey)
  toThree([-o.y[0], -o.y[1], -o.y[2]], ez)
  return out.setFromRotationMatrix(m.makeBasis(ex, ey, ez))
}
