import { PanelLeft, PanelRight, Search, Settings } from 'lucide-react'
import { useStore } from '../state/store.ts'
import { engine } from './engineRef.ts'
import { IconButton, PHONE, useMedia } from './parts.tsx'

export function Logo() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="14" cy="14" r="10.5" /><path d="M14 1.5v25" stroke="var(--color-sodium)" /><path d="M3.8 11.2c6 2.6 14.400 2.600 20.400 0" opacity=".7" /><circle cx="14" cy="13.100" r="2.100" fill="var(--color-sodium)" stroke="none" />
    </svg>
  )
}

export function TopBar() {
  const { leftOpen, rightOpen, selected, set } = useStore()
  const phone = useMedia(PHONE)
  return (
    <header className="topbar">
      <IconButton icon={PanelLeft} label={leftOpen ? 'Hide objects' : 'Show objects'} active={leftOpen} onClick={() => set({ leftOpen: !leftOpen, ...(phone && { rightOpen: false }) })} />
      <button type="button" className="brand" onClick={() => engine()?.overview()} title="Whole Solar System (Home)"><Logo /><span>Meridian</span></button>
      <div className="flex-1" />
      <button type="button" className="search-button" onClick={() => set({ dialog: 'search' })}><Search size={16} strokeWidth={1.7} aria-hidden /><span>Search</span><kbd>/</kbd></button>
      <IconButton icon={Settings} label="Settings" onClick={() => set({ dialog: 'settings' })} />
      {selected && <IconButton icon={PanelRight} label={rightOpen ? 'Hide details' : 'Show details'} active={rightOpen} onClick={() => set({ rightOpen: !rightOpen, ...(phone && { leftOpen: false }) })} />}
    </header>
  )
}
