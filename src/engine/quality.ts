import type { Quality } from '../state/store.ts'

export interface Tier { pixelRatio: number; airSteps: number; volumeSteps: number; sphereDetail: number; maxTexture: number; bloom: boolean; bloomScale: number; faintStars: boolean; samples: number; orbitStride: number; textureMemory: number; /** Levels of sharp Milky Way tiles to use. */ skyTiles: number }

export const TIERS: Record<Quality, Tier> = {
  low: { pixelRatio: 1, airSteps: 6, volumeSteps: 12, sphereDetail: 1, maxTexture: 2048, bloom: false, bloomScale: 0.35, faintStars: false, samples: 0, orbitStride: 3, textureMemory: 256e6, skyTiles: 0 },
  medium: { pixelRatio: 1.25, airSteps: 8, volumeSteps: 16, sphereDetail: 2, maxTexture: 4096, bloom: true, bloomScale: 0.35, faintStars: false, samples: 4, orbitStride: 2, textureMemory: 384e6, skyTiles: 1 },
  high: { pixelRatio: 1.75, airSteps: 12, volumeSteps: 24, sphereDetail: 3, maxTexture: 8192, bloom: true, bloomScale: 0.5, faintStars: true, samples: 4, orbitStride: 1, textureMemory: 640e6, skyTiles: 2 },
  ultra: { pixelRatio: 2.5, airSteps: 20, volumeSteps: 40, sphereDetail: 3, maxTexture: 8192, bloom: true, bloomScale: 0.5, faintStars: true, samples: 4, orbitStride: 1, textureMemory: 1000e6, skyTiles: 2 },
}

/** A first guess from what the browser reveals. The frame timer corrects it within seconds. */
export function guessTier(webgpu: boolean): Quality {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  const cores = navigator.hardwareConcurrency ?? 4
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch) return cores >= 6 && webgpu ? 'medium' : 'low'
  if (memory <= 4 || cores <= 4) return 'medium'
  return 'high'
}

/** Trades resolution for frame rate. Only resolution changes on the fly, so nothing pops. */
export class FrameGovernor {
  scale = 1
  private sum = 0
  private count = 0
  private calm = 0
  /** Smoothed frame time in milliseconds. */
  average = 16.7

  /** Returns true when the resolution should change. */
  sample(ms: number): boolean {
    // Uploads and shader builds stall single frames; they say nothing about steady speed.
    if (ms > 70) return false
    this.average += (ms - this.average) * 0.05
    this.sum += ms
    if (++this.count < 45) return false
    const mean = this.sum / this.count
    this.sum = 0; this.count = 0
    if (mean > 19.5 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * Math.max(0.75, 17 / mean)); this.calm = 0; return true }
    // Climb back slowly, and only after a long quiet spell, so it never oscillates.
    if (mean < 17.5 && this.scale < 1 && ++this.calm > 12) { this.scale = Math.min(1, this.scale * 1.12); this.calm = 0; return true }
    return false
  }
}
