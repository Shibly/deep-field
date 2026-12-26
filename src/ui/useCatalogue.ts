import { useEffect, useMemo, useState } from 'react'
import { type Catalogue, loadCatalogue } from '../data/catalogue.ts'
import { type SkyData, loadSkyData, skyData } from '../data/skydata.ts'
import { type Entry, buildIndex } from '../data/search.ts'

export function useCatalogue(): Catalogue | null {
  const [c, set] = useState<Catalogue | null>(null)
  useEffect(() => { let live = true; void loadCatalogue().then((x) => { if (live) set(x) }); return () => { live = false } }, [])
  return c
}

export function useSky(): SkyData | null {
  const [s, set] = useState(skyData)
  useEffect(() => { let live = true; void loadSkyData().then((x) => { if (live) set(x) }, () => undefined); return () => { live = false } }, [])
  return s
}

let cached: { c: Catalogue | null; s: SkyData | null; index: Entry[] } | null = null
export function useIndex(): Entry[] {
  const c = useCatalogue()
  const s = useSky()
  return useMemo(() => { if (!cached || cached.c !== c || cached.s !== s) cached = { c, s, index: buildIndex(c, s) }; return cached.index }, [c, s])
}
