import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from './state/store.ts'
import { App } from './ui/App.tsx'
import { startTheme } from './ui/theme.ts'
import './ui/styles.css'

await useStore.persist.rehydrate()
startTheme()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
