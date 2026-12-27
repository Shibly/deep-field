import { useState } from 'react'
import { BookOpen, CalendarDays, ChevronDown, Compass, Moon, Orbit, PanelLeft, PanelRight, Route, Ruler, Scale, Search, Settings, Sun } from 'lucide-react'
import { type LeftTab, type Mode, usePick, useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { IconButton, PHONE, Popover, useMedia } from './parts.tsx'
import { isLight } from './theme.ts'

export function Logo() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="14" cy="14" r="10.5" /><path d="M14 1.5v25" stroke="var(--color-sodium)" /><path d="M3.8 11.2c6 2.6 14.400 2.600 20.400 0" opacity=".7" /><circle cx="14" cy="13.100" r="2.100" fill="var(--color-sodium)" stroke="none" />
    </svg>
  )
}

/** Things to do, as opposed to things to look at. */
function Explore({ phone }: { phone: boolean }) {
  const { selected, set } = usePick('selected', 'set')
  const open = (leftTab: LeftTab) => set({ leftTab, leftOpen: true, ...(phone && { rightOpen: false }) })
  const measure = () => set({ measure: { a: selected && !/[:/]/.test(selected) ? selected : 'earth', b: null }, event: null, ...(phone && { leftOpen: false, rightOpen: false }) })
  const items = [
    { icon: Route, name: 'Guided tours', run: () => open('tours') },
    { icon: CalendarDays, name: 'Eclipses and other events', run: () => open('events') },
    { icon: Scale, name: 'Compare worlds', run: () => set({ dialog: 'compare' }) },
    { icon: Orbit, name: 'Build a scale model', run: () => set({ dialog: 'model' }) },
    { icon: Ruler, name: 'Measure a distance', run: () => { if (useStore.getState().mode !== 'solar') void engine()?.travel('solar').then(() => measure()); else measure() } },
    { icon: BookOpen, name: 'Sources and accuracy', run: () => set({ dialog: 'sources' }) },
  ]
  return (
    <Popover label="Explore" align="start" drop="down" className="w-72" button={(p) => <button type="button" className="nav-button" {...p} aria-label="Explore">{phone ? <Compass size={19} strokeWidth={1.6} aria-hidden /> : <>Explore<ChevronDown size={15} strokeWidth={1.8} aria-hidden /></>}</button>}>
      {(close) => <ul className="menu">{items.map((i) => <li key={i.name}><button type="button" onClick={() => { close(); i.run() }}><i.icon size={17} strokeWidth={1.6} aria-hidden />{i.name}</button></li>)}</ul>}
    </Popover>
  )
}

const MODES: [Mode, string][] = [['solar', 'Solar System'], ['sky', 'Planetarium'], ['deep', 'Deep Space']]
function Modes({ phone }: { phone: boolean }) {
  const { mode, travelling } = usePick('mode', 'travelling')
  const [wanted, setWanted] = useState<Mode | null>(null)
  const now = travelling && wanted ? wanted : mode
  const go = (m: Mode) => { setWanted(m); void engine()?.travel(m) }
  if (phone) return (
    <Popover label="View" align="start" drop="down" button={(p) => <button type="button" className="nav-button" {...p}>{MODES.find((m) => m[0] === now)![1]}<ChevronDown size={15} strokeWidth={1.8} aria-hidden /></button>}>
      {(close) => <ul className="menu">{MODES.map(([m, name]) => <li key={m}><button type="button" aria-current={now === m} onClick={() => { close(); go(m) }}>{name}</button></li>)}</ul>}
    </Popover>
  )
  return <nav className="modes" aria-label="View">{MODES.map(([m, name]) => <button key={m} type="button" aria-current={now === m ? 'page' : undefined} onClick={() => go(m)}>{name}</button>)}</nav>
}

export function TopBar() {
  const { leftOpen, rightOpen, selected, theme, set } = usePick('leftOpen', 'rightOpen', 'selected', 'theme', 'set')
  const phone = useMedia(PHONE)
  useMedia('(prefers-color-scheme: light)')
  const light = isLight(theme)
  return (
    <header className="topbar">
      <IconButton icon={PanelLeft} label={leftOpen ? 'Hide objects' : 'Show objects'} active={leftOpen} onClick={() => set({ leftOpen: !leftOpen, ...(phone && { rightOpen: false }) })} />
      {!(phone && selected) && <button type="button" className="brand" onClick={() => engine()?.overview()} title="Whole Solar System (Home)"><Logo /><span>Deep Field</span></button>}
      <Modes phone={phone} />
      <Explore phone={phone} />
      <div className="flex-1" />
      <button type="button" className="search-button" aria-label="Search" aria-keyshortcuts="/" onClick={() => set({ dialog: 'search' })}><Search size={16} strokeWidth={1.7} aria-hidden /><span>Search</span><kbd>/</kbd></button>
      {/* On a phone the bar is full, and Settings has the same choice. */}
      {!phone && <IconButton icon={light ? Moon : Sun} label={light ? 'Dark theme' : 'Light theme'} onClick={() => set({ theme: light ? 'dark' : 'light' })} />}
      <IconButton icon={Settings} label="Settings" onClick={() => set({ dialog: 'settings' })} />
      {selected && <IconButton icon={PanelRight} label={rightOpen ? 'Hide details' : 'Show details'} active={rightOpen} onClick={() => set({ rightOpen: !rightOpen, ...(phone && { leftOpen: false }) })} />}
    </header>
  )
}
