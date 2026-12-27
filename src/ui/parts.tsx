import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import { ChevronRight, type LucideIcon, X } from 'lucide-react'

export function IconButton({ icon: Icon, label, onClick, active, className = '', size = 18, disabled }: { icon: LucideIcon; label: string; onClick: () => void; active?: boolean; className?: string; size?: number; disabled?: boolean }) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} aria-pressed={active} disabled={disabled} onClick={onClick}>
      <Icon size={size} strokeWidth={1.6} aria-hidden />
    </button>
  )
}

export function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="switch">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** A disclosure whose body is only mounted while open, so closed parts cost nothing. */
export function Section({ title, children, open = false, aside }: { title: string; children: ReactNode; open?: boolean; aside?: ReactNode }) {
  const [shown, setShown] = useState(open)
  const id = useId()
  return (
    <section className="section">
      <h3>
        <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => setShown(!shown)}>
          <ChevronRight size={15} strokeWidth={1.8} aria-hidden className={shown ? 'rotate-90' : ''} />
          {title}
          {aside && <span className="aside">{aside}</span>}
        </button>
      </h3>
      <div id={id} hidden={!shown}>{shown && children}</div>
    </section>
  )
}

/** Floats next to its button and closes on Escape, on a press outside, or when focus leaves. */
export function Popover({ button, children, label, className = '', align = 'center', drop = 'up' }: { button: (p: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'dialog' }) => ReactNode; children: (close: () => void) => ReactNode; label: string; className?: string; align?: 'start' | 'center' | 'end'; drop?: 'up' | 'down' }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); root.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key, true) }
  }, [open])
  return (
    <div className="popover-root" ref={root}>
      {button({ onClick: () => setOpen(!open), 'aria-expanded': open, 'aria-haspopup': 'dialog' })}
      {open && <div className={`popover popover-${align} popover-${drop} ${className}`} role="dialog" aria-label={label}>{children(() => setOpen(false))}</div>}
    </div>
  )
}

/** Native modal: the browser traps focus, closes on Escape and returns focus afterwards. */
export function Modal({ label, onClose, children, className = '', focus }: { label: string; onClose: () => void; children: ReactNode; className?: string; focus?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Closed while still on the page, or the browser would not hand focus back.
  useLayoutEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    ;(focus?.current ?? d).focus()
    return () => d.close()
  }, [focus])
  return (
    <dialog ref={ref} aria-label={label} tabIndex={-1} className={`modal ${className}`} onCancel={(e) => { e.preventDefault(); onClose() }} onPointerDown={(e) => { if (e.target === ref.current) onClose() }}>
      {children}
    </dialog>
  )
}

export function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return <IconButton icon={X} label={label} onClick={onClick} />
}

/** Drag handle on the inner edge of a side panel. */
export function Resizer({ width, min, max, side, onChange }: { width: number; min: number; max: number; side: 'left' | 'right'; onChange: (w: number) => void }) {
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)))
  return (
    <div
      role="separator" aria-orientation="vertical" aria-label="Resize panel" aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
      className={`resizer resizer-${side}`}
      onPointerDown={(e) => {
        e.preventDefault()
        const x0 = e.clientX, el = e.currentTarget
        el.setPointerCapture(e.pointerId)
        const move = (m: PointerEvent) => onChange(clamp(width + (side === 'left' ? m.clientX - x0 : x0 - m.clientX)))
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
      }}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0
        if (d) { e.preventDefault(); onChange(clamp(width + (side === 'left' ? d : -d))) }
      }}
    />
  )
}

export function useMedia(query: string): boolean {
  const [yes, setYes] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query), on = () => setYes(m.matches)
    m.addEventListener('change', on); on()
    return () => m.removeEventListener('change', on)
  }, [query])
  return yes
}
export const PHONE = '(max-width: 767px)'
