import { dataFile } from './vault.ts'

/** A photograph and its place on the sky, written by tools/build-photos.ts. */
export interface Photo {
  /** Right ascension and declination of its middle, degrees. */
  at: [number, number]
  /** From the middle to the right and top edges, degrees east and north. */
  u: [number, number]
  v: [number, number]
  /** Widths or heights on file, whichever is longer, pixels. */
  sizes: number[]
  aspect: number
  title: string; credit: string; page: string
  survey?: 'sdss' | 'legacy'
  /** Another object whose photograph already shows this one. */
  inside?: string
  /** Its square in the atlas, and the average light of that square. */
  cell: number
  mean: [number, number, number]
}
export const CELLS = 32

let book: Record<string, Photo> | null = null
let loading: Promise<Record<string, Photo>> | null = null
export const photoOf = (code: string): Photo | undefined => book?.[code]
export const photos = () => book
/** Resolves to an empty book when it cannot be read, so the sky still works without pictures. */
export const loadPhotos = () => (loading ??= dataFile<Record<string, Photo>>('photos.json').then((b) => (book = b), () => { loading = null; return {} }))

export const photoSlug = (code: string) => code.toLowerCase().replace(/[^a-z0-9]+/g, '-')
export const photoUrl = (code: string, size: number) => `${import.meta.env.BASE_URL}photos/${photoSlug(code)}-${size}.webp`
/** The smallest edition at least this large, or the largest there is. */
export const photoSize = (p: Photo, wanted: number, limit = Infinity) => { const s = p.sizes.filter((x) => x <= limit); return s.find((x) => x >= wanted) ?? s.at(-1) ?? p.sizes[0] }
