import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { CORE_BODIES } from '../data/bodies.ts'
import images from '../data/generated/images.json'
import { TOURS } from '../data/tours.ts'
import { usePick, useStore } from '../state/store.ts'
import { drawGlobe, globeMap, ringMap } from './globe.ts'
import { engine } from './engineRef.ts'
import { CloseButton, IconButton } from './parts.tsx'
import { endTour, goToStop, startTour, tourById, visitStop } from './tour.ts'

const SIZE = 52

/** A small portrait of a world, or a round cut from a photograph. */
function Face({ of }: { of: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const photo = of.startsWith('photo:') ? (images as Record<string, { id: string }[]>)[of.slice(6)]?.[0] : undefined
  useEffect(() => {
    const b = CORE_BODIES.find((x) => x.id === of), el = ref.current
    if (!b || !el) return
    let live = true
    void Promise.all([globeMap(b), b.look.ring && b.id === 'saturn' ? ringMap() : null]).then(([map, ring]) => {
      if (!live) return
      const k = Math.min(devicePixelRatio || 1, 2)
      el.width = el.height = SIZE * k
      drawGlobe(el.getContext('2d')!, b, map, ring, (SIZE * k) / 2, (SIZE * k) / 2, SIZE * k * (ring ? 0.21 : 0.42), ring ? 0.35 : 0.2)
    })
    return () => { live = false }
  }, [of])
  return photo ? <img src={`${import.meta.env.BASE_URL}images/${photo.id}.webp`} alt="" width={SIZE} height={SIZE} loading="lazy" /> : <canvas ref={ref} style={{ width: SIZE, height: SIZE }} aria-hidden />
}

export function ToursPanel() {
  return (
    <ul className="tours scroll">
      {TOURS.map((t) => <li key={t.id}><button type="button" onClick={() => startTour(t.id)}><Face of={t.face} /><span>{t.name}</span></button></li>)}
    </ul>
  )
}

/** Time to look around and read, in milliseconds. */
const dwell = (text: string) => 5000 + text.length * 62

/** Caption and controls of the tour under way. */
export function TourCard() {
  const { tour } = usePick('tour')
  const id = tour?.id, step = tour?.step ?? 0, playing = tour?.playing ?? false
  const [arrived, setArrived] = useState<string | null>(null)
  const [done, setDone] = useState(0)
  const key = `${id}/${step}`, there = arrived === key
  const t = id ? tourById(id) : undefined
  useEffect(() => {
    if (!id) return
    let live = true
    setDone(0)
    // Another click may have taken the camera elsewhere. The caption still counts down from then.
    void visitStop(id, step).then(() => { if (live) setArrived(`${id}/${step}`) })
    return () => { live = false }
  }, [id, step])
  const stop = t?.stops[step], last = !!t && step === t.stops.length - 1
  useEffect(() => {
    if (!there || !playing || !stop || document.hidden) return
    const total = dwell(stop.text)
    const timer = setInterval(() => setDone((d) => Math.min(1, d + 200 / total)), 200)
    return () => clearInterval(timer)
  }, [there, playing, stop])
  useEffect(() => { if (done >= 1 && there && playing) { if (last) useStore.setState({ tour: { id: id!, step, playing: false } }); else goToStop(step + 1) } }, [done])
  useEffect(() => {
    if (!id) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useStore.getState().dialog && !e.defaultPrevented) endTour() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [id])
  // Names in the scene stay clear of the caption.
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = card.current, overlay = engine()?.overlay
    if (!el || !overlay) return
    const fit = () => { const r = el.getBoundingClientRect(); overlay.reserved = { x: r.x, y: r.y, w: r.width, h: r.height } }
    const watch = new ResizeObserver(fit)
    watch.observe(el); addEventListener('resize', fit)
    return () => { watch.disconnect(); removeEventListener('resize', fit); overlay.reserved = null }
  }, [id])
  if (!t || !stop) return null
  const set = (p: boolean) => useStore.setState({ tour: { id: t.id, step, playing: p } })
  return (
    <section ref={card} className="tour" aria-label={`Tour: ${t.name}`}>
      <ol className="tour-steps">
        {t.stops.map((s, i) => <li key={s.title}><button type="button" aria-label={`${i + 1}. ${s.title}`} title={s.title} aria-current={i === step ? 'step' : undefined} onClick={() => goToStop(i)}><i style={{ scale: `${i < step ? 1 : i === step ? done : 0} 1` }} /></button></li>)}
      </ol>
      <div aria-live="polite"><h2>{stop.title}</h2><p>{stop.text}</p></div>
      <footer>
        <IconButton icon={ChevronLeft} label="Previous stop" disabled={step === 0} onClick={() => goToStop(step - 1)} />
        <IconButton icon={playing ? Pause : Play} label={playing ? 'Pause the tour' : last && done >= 1 ? 'Play the last stop again' : 'Continue the tour'} onClick={() => { if (!playing && done >= 1) setDone(0); set(!playing) }} />
        <IconButton icon={ChevronRight} label="Next stop" disabled={last} onClick={() => goToStop(step + 1)} />
        {last && <button type="button" className="button primary" onClick={endTour}>Finish</button>}
        <CloseButton label="Leave the tour" onClick={endTour} />
      </footer>
    </section>
  )
}
