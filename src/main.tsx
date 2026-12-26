import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from './state/store.ts'
import { App } from './ui/App.tsx'
import './ui/styles.css'

await useStore.persist.rehydrate()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
