import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu'
import { type Vec3, add, cross, dot, len, norm, scale, sub, wrapPi } from '../ephemeris/vec.ts'
import { toThree } from './frame.ts'
import type { BodyState, World } from './world.ts'

export type CameraMode = 'orbit' | 'fly'

/** Everything needed to return to a view later. Distances are in radii of the target. */
export interface ViewPose {
  target: string
  yaw: number
  pitch: number
  /** Distance from the target's centre in drawn radii. */
  distance: number
  fov: number
  /** Turn with the body, so a place on its surface stays in view. Yaw and pitch are then longitude and latitude. */
  locked?: boolean
}

const LIMIT_PITCH = 1.55
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10)
const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt)
const m = new Matrix4()
const X = new Vector3(), Y = new Vector3(), Z = new Vector3()

/** Unit vector for a heading in the ecliptic frame. */
export const heading = (yaw: number, pitch: number): Vec3 => [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)]

/** Camera rotation that looks along `dir` with `up` upward, both in the ecliptic frame. */
export function lookQuaternion(dir: Vec3, up: Vec3, out = new Quaternion()): Quaternion {
  const back = norm(scale(dir, -1))
  let right = cross(up, back)
  if (len(right) < 1e-6) right = cross([1, 0, 0], back)
  right = norm(right)
  toThree(right, X); toThree(cross(back, right), Y); toThree(back, Z)
  return out.setFromRotationMatrix(m.makeBasis(X, Y, Z))
}

/**
 * Positions the viewer in double precision. Orbit mode is stored relative to a body, so following a
 * moving planet or moon needs no extra work and the view can never be left behind.
 */
export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 1e-6, 1e6)
  mode: CameraMode = 'orbit'
  target: string
  /** Camera position in drawn heliocentric scene units. */
  position: Vec3 = [0, 0, 10]
  /** Ecliptic pole, or the target's own pole when the view is locked to it. */
  up: Vec3 = [0, 0, 1]

  /** True while the view turns with the target. */
  locked = false

  private yaw = 0.6
  private pitch = 0.35
  /** Natural log of the gap to the surface, in radii of the target. */
  private gap = Math.log(4)
  private goal = { yaw: 0.6, pitch: 0.35, gap: Math.log(4), fov: 45 }
  /** Screen shift of the target as a fraction of the distance. */
  private pan: [number, number] = [0, 0]
  private panGoal: [number, number] = [0, 0]
  private flight: { t: number; seconds: number; fromRel: Vec3; fromQ: Quaternion; fromFov: number } | null = null
  private flyVelocity: Vec3 = [0, 0, 0]
  private flyOffset: Vec3 = [0, 0, 0]
  /** Shift of the picture centre in pixels, so side panels do not cover the subject. */
  inset = { x: 0, y: 0 }
  private insetNow = { x: 0, y: 0 }
  /** Widest distance allowed from the Sun, scene units. */
  maxDistance = 60_000
  reducedMotion = false

  constructor(target: string) { this.target = target }

  get flying() { return this.flight !== null }
  get distanceInRadii() { return 1 + Math.exp(this.gap) }

  private targetPoint(s: BodyState): Vec3 { return s.drawn }

  private offset(s: BodyState, yaw: number, pitch: number, gap: number): Vec3 {
    let h = heading(yaw, pitch)
    if (this.locked) { const o = s.orientation; h = add(add(scale(o.x, h[0]), scale(o.y, h[1])), scale(o.z, h[2])); this.up = o.z }
    return scale(h, s.radius * (1 + Math.exp(gap)))
  }

  pose(): ViewPose { return { target: this.target, yaw: this.goal.yaw, pitch: this.goal.pitch, distance: 1 + Math.exp(this.goal.gap), fov: this.goal.fov, locked: this.locked } }

  /** Moves to a body. Missing values keep a flattering default for that body. */
  flyTo(world: World, pose: Partial<ViewPose> & { target: string; up?: Vec3 }, seconds = 2.6) {
    const next = world.get(pose.target)
    const fromRel = sub(this.position, next.drawn)
    this.mode = 'orbit'
    this.target = pose.target
    if (!pose.locked) this.up = pose.up ?? [0, 0, 1]
    this.locked = pose.locked ?? false
    this.pan = [0, 0]; this.panGoal = [0, 0]
    const yaw = pose.yaw ?? this.goal.yaw
    this.goal = { yaw, pitch: Math.max(-LIMIT_PITCH, Math.min(LIMIT_PITCH, pose.pitch ?? 0.22)), gap: Math.log(Math.max(0.002, (pose.distance ?? 4.2) - 1)), fov: pose.fov ?? 45 }
    this.yaw = this.goal.yaw; this.pitch = this.goal.pitch; this.gap = this.goal.gap
    if (seconds <= 0 || this.reducedMotion) { this.flight = null; this.camera.fov = this.goal.fov; return }
    this.flight = { t: 0, seconds, fromRel, fromQ: this.camera.quaternion.clone(), fromFov: this.camera.fov }
  }

  rotate(dx: number, dy: number) {
    if (this.mode === 'fly') { this.goal.yaw += dx; this.goal.pitch = Math.max(-LIMIT_PITCH, Math.min(LIMIT_PITCH, this.goal.pitch - dy)); return }
    // Close to the ground a drag should move the surface with the finger, not spin the planet.
    const k = Math.min(1, Math.exp(this.gap) * 0.9 + 0.004)
    this.goal.yaw -= dx * k
    this.goal.pitch = Math.max(-LIMIT_PITCH, Math.min(LIMIT_PITCH, this.goal.pitch + dy * k))
    this.cut()
  }

  panBy(dx: number, dy: number) {
    if (this.mode === 'fly') return
    this.panGoal = [Math.max(-1.6, Math.min(1.6, this.panGoal[0] + dx)), Math.max(-1.6, Math.min(1.6, this.panGoal[1] + dy))]
    this.cut()
  }

  /** Positive moves in. Works on the gap to the surface, so approach slows naturally. */
  zoom(amount: number, world: World) {
    if (this.mode === 'fly') { this.goal.fov = Math.max(6, Math.min(80, this.goal.fov * Math.exp(-amount * 0.4))); return }
    const s = world.get(this.target)
    const max = Math.log(this.maxDistance / s.radius)
    this.goal.gap = Math.max(Math.log(0.004), Math.min(max, this.goal.gap - amount))
    this.cut()
  }


  /** A hand on the controls ends the flight early instead of fighting it. */
  private cut() { if (this.flight && this.flight.t > 0.55) this.flight = null }

  enterFly(world: World) {
    if (this.mode === 'fly') return
    const s = world.get(this.target)
    this.flight = null
    if (this.locked) { this.locked = false; this.up = [0, 0, 1] }
    this.flyOffset = sub(this.position, s.drawn)
    const dir = norm(scale(this.flyOffset, -1))
    this.goal.yaw = Math.atan2(dir[1], dir[0]); this.goal.pitch = Math.asin(Math.max(-1, Math.min(1, dir[2])))
    this.yaw = this.goal.yaw; this.pitch = this.goal.pitch
    this.flyVelocity = [0, 0, 0]
    this.mode = 'fly'
  }

  /** Free flight as numbers, with the offset in scene units, which holds because a saved view brings its scale back too. */
  flightState() { return { target: this.target, offset: this.flyOffset, yaw: this.goal.yaw, pitch: this.goal.pitch, fov: this.goal.fov } }
  restoreFlight(world: World, f: { target: string; offset: Vec3; yaw: number; pitch: number; fov: number }) {
    this.flyTo(world, { target: f.target, fov: f.fov }, 0)
    this.position = add(world.get(f.target).drawn, f.offset)
    this.enterFly(world)
    this.goal.yaw = this.yaw = f.yaw; this.goal.pitch = this.pitch = f.pitch
  }

  /** Back to orbiting whatever is nearest in proportion to its size, so no one is stranded. */
  leaveFly(world: World) {
    if (this.mode !== 'fly') return
    this.mode = 'orbit'
    const s = world.get(this.target)
    const rel = sub(this.position, s.drawn)
    const d = Math.max(len(rel) / s.radius, 1.05)
    this.flyTo(world, { target: this.target, yaw: Math.atan2(rel[1], rel[0]), pitch: Math.asin(rel[2] / len(rel)), distance: d, fov: 45 }, 0.9)
  }

  /** `push` is right, up, forward in -1..1. Speed grows with the distance to the nearest surface. */
  thrust(push: [number, number, number], boost: number, nearest: number, dt: number) {
    const f = heading(this.yaw, this.pitch), r = norm(cross(f, [0, 0, 1])), u = cross(r, f)
    const speed = Math.max(nearest, 1e-7) * 0.9 * boost
    const want = add(add(scale(r, push[0] * speed), scale(u, push[1] * speed)), scale(f, push[2] * speed))
    const k = 1 - Math.exp(-5 * dt)
    this.flyVelocity = add(this.flyVelocity, scale(sub(want, this.flyVelocity), k))
  }

  /** Keeps the framing steady while the scale mode morphs. `factor` is the change in apparent extent. */
  rescale(factor: number, radiusFactor: number) {
    const k = Math.log(factor / radiusFactor)
    this.gap += k; this.goal.gap += k
    if (this.mode === 'fly') this.flyOffset = scale(this.flyOffset, factor)
  }

  update(world: World, dt: number, width: number, height: number) {
    const s = world.get(this.target)
    const rate = this.reducedMotion ? 60 : 9
    this.yaw = this.goal.yaw + wrapPi(this.yaw - this.goal.yaw) * Math.exp(-rate * dt)
    this.pitch = damp(this.pitch, this.goal.pitch, rate, dt)
    this.gap = damp(this.gap, this.goal.gap, rate, dt)
    this.pan = [damp(this.pan[0], this.panGoal[0], rate, dt), damp(this.pan[1], this.panGoal[1], rate, dt)]
    const cam = this.camera

    if (this.mode === 'fly') {
      this.flyOffset = add(this.flyOffset, scale(this.flyVelocity, dt))
      const d = len(this.flyOffset), floor = s.radius * 1.004
      if (d < floor) this.flyOffset = scale(this.flyOffset, floor / Math.max(d, 1e-12))
      this.position = add(s.drawn, this.flyOffset)
      const far = len(this.position)
      if (far > this.maxDistance) { this.position = scale(this.position, this.maxDistance / far); this.flyOffset = sub(this.position, s.drawn) }
      lookQuaternion(heading(this.yaw, this.pitch), [0, 0, 1], cam.quaternion)
      cam.fov = damp(cam.fov, this.goal.fov, rate, dt)
    } else {
      const rel = this.offset(s, this.yaw, this.pitch, this.gap)
      const dir = scale(rel, -1)
      if (this.flight) {
        const f = this.flight
        f.t = Math.min(1, f.t + dt / f.seconds)
        const k = smooth(f.t)
        const d0 = Math.max(len(f.fromRel), s.radius * 1.01), d1 = len(rel)
        // Travel along a curve of constant relative closing speed, sweeping between the two bearings.
        const d = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * k)
        const a = norm(f.fromRel), b = norm(rel)
        const angle = Math.acos(Math.max(-1, Math.min(1, dot(a, b))))
        const w = smooth(Math.min(1, f.t * 1.25))
        const bearing = angle < 1e-4 ? b : angle > 3.12
          ? norm(add(scale(a, 1 - w), add(scale(b, w), scale(this.up, Math.sin(Math.PI * w) * 0.6))))
          : norm(add(scale(a, Math.sin((1 - w) * angle) / Math.sin(angle)), scale(b, Math.sin(w * angle) / Math.sin(angle))))
        const at = scale(bearing, d)
        this.position = add(this.targetPoint(s), at)
        const look = lookQuaternion(scale(at, -1), this.up)
        cam.quaternion.copy(f.fromQ).slerp(look, smooth(Math.min(1, f.t * 1.9)))
        cam.fov = f.fromFov + (this.goal.fov - f.fromFov) * k
        if (f.t >= 1) this.flight = null
      } else {
        this.position = add(this.targetPoint(s), rel)
        lookQuaternion(dir, this.up, cam.quaternion)
        cam.fov = damp(cam.fov, this.goal.fov, rate, dt)
      }
    }

    this.frame(dt, width, height)
  }

  /** Aspect ratio and picture centre, shared by every mode. */
  frame(dt: number, width: number, height: number) {
    const cam = this.camera
    // Panning and panel insets shift the image plane, which keeps the target's perspective undistorted.
    const k = 1 - Math.exp(-7 * dt)
    this.insetNow.x += (this.inset.x - this.insetNow.x) * k
    this.insetNow.y += (this.inset.y - this.insetNow.y) * k
    const px = this.mode === 'fly' ? 0 : this.pan[0] * height * 0.5, py = this.mode === 'fly' ? 0 : this.pan[1] * height * 0.5
    cam.aspect = width / height
    cam.setViewOffset(width, height, this.insetNow.x - px, this.insetNow.y + py, width, height)
  }

  /** Near plane follows the closest surface; the far plane always holds the whole system. */
  setDepthRange(nearest: number, logDepthOnly: boolean) {
    this.camera.near = Math.max(logDepthOnly ? 1e-6 : 1e-9, Math.min(0.2, nearest * 0.2))
    this.camera.far = 400_000
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }
}
