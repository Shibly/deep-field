import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { type Catalogue, loadCatalogue } from '../data/catalogue.ts'
import { type Photo, loadPhotos, photos } from '../data/photos.ts'
import { type SkyData, loadWholeSky, onSkyData, skyData } from '../data/skydata.ts'
import { type Entry, buildIndex } from '../data/search.ts'

export function useCatalogue(): Catalogue | null {
  const [c, set] = useState<Catalogue | null>(null)
  useEffect(() => { let live = true; void loadCatalogue().then((x) => { if (live) set(x) }); return () => { live = false } }, [])
  return c
}

/** The star catalogue, and all of it once the fainter objects have arrived. */
export function useSky(): SkyData | null {
  useEffect(() => { void loadWholeSky().catch(() => undefined) }, [])
  return useSyncExternalStore(onSkyData, skyData)
}

/** Photographs of deep-sky objects by catalogue code, once their list has arrived. */
export function usePhotos(): Record<string, Photo> | null {
  const [p, set] = useState(photos)
  useEffect(() => { let live = true; void loadPhotos().then((x) => { if (live) set(x) }); return () => { live = false } }, [])
  return p
}

let cached: { c: Catalogue | null; s: SkyData | null; index: Entry[] } | null = null
export function useIndex(): Entry[] {
  const c = useCatalogue()
  const s = useSky()
  return useMemo(() => { if (!cached || cached.c !== c || cached.s !== s) cached = { c, s, index: buildIndex(c, s) }; return cached.index }, [c, s])
}
