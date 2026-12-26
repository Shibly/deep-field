import { useEffect, useMemo, useState } from 'react'
import { type Catalogue, loadCatalogue } from '../data/catalogue.ts'
import { type Entry, buildIndex } from '../data/search.ts'

export function useCatalogue(): Catalogue | null {
  const [c, set] = useState<Catalogue | null>(null)
  useEffect(() => { let live = true; void loadCatalogue().then((x) => { if (live) set(x) }); return () => { live = false } }, [])
  return c
}

let cached: { c: Catalogue | null; index: Entry[] } | null = null
export function useIndex(): Entry[] {
  const c = useCatalogue()
  return useMemo(() => { if (!cached || cached.c !== c) cached = { c, index: buildIndex(c) }; return cached.index }, [c])
}
