// The five looks. Page colours live in styles.css (:root[data-theme]); this holds the 3D lighting and the saved choice.
import { useSyncExternalStore } from 'react'

export type ThemeId = 'dusk' | 'mist' | 'moss' | 'night' | 'ink'

export interface SceneLight {
  sun: number; sunI: number
  sky: number; ground: number; hemiI: number
  rim: number; rimI: number
  shadow: number; shadowO: number
  exposure: number
  dark: boolean
}

export const THEMES: Record<ThemeId, { name: string; bg: string; scene: SceneLight }> = {
  dusk: { name: 'Dusk', bg: '#f6c2a3', scene: { sun: 0xffe6c8, sunI: 4, sky: 0xffe0d0, ground: 0x9a5a60, hemiI: 2, rim: 0xffb090, rimI: 1.6, shadow: 0x5a1f2c, shadowO: 0.34, exposure: 0.98, dark: false } },
  mist: { name: 'Mist', bg: '#dce5eb', scene: { sun: 0xfff6ea, sunI: 3.7, sky: 0xe6f0fa, ground: 0x76879a, hemiI: 2.2, rim: 0xcfe2ff, rimI: 1.6, shadow: 0x1b3040, shadowO: 0.28, exposure: 1, dark: false } },
  moss: { name: 'Moss', bg: '#c2d2b2', scene: { sun: 0xfff2cf, sunI: 3.9, sky: 0xe6f2dc, ground: 0x5e7a58, hemiI: 2, rim: 0xe0ffc8, rimI: 1.2, shadow: 0x17301c, shadowO: 0.32, exposure: 0.98, dark: false } },
  night: { name: 'Night', bg: '#17112b', scene: { sun: 0xdcd8ff, sunI: 3, sky: 0xa79cc9, ground: 0x2a1d50, hemiI: 1.8, rim: 0x8f7bff, rimI: 3.4, shadow: 0x000000, shadowO: 0.5, exposure: 1, dark: true } },
  ink: { name: 'Ink', bg: '#000000', scene: { sun: 0xffffff, sunI: 3.1, sky: 0xbfc4cc, ground: 0x2a2a2e, hemiI: 1.5, rim: 0xffffff, rimI: 3, shadow: 0x000000, shadowO: 0, exposure: 1, dark: true } },
}
export const THEME_IDS = Object.keys(THEMES) as ThemeId[]

export interface ThemeChoice { id: ThemeId; autoNight: boolean }
const KEY = 'ss-theme'

function read(): ThemeChoice {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (c && c.id in THEMES) return { id: c.id, autoNight: !!c.autoNight }
  } catch { /* storage blocked or old value */ }
  return { id: 'dusk', autoNight: false }
}

const darkQuery = () => matchMedia('(prefers-color-scheme: dark)')
let choice: ThemeChoice = { id: 'dusk', autoNight: false }
const listeners = new Set<() => void>()

const effective = (): ThemeId => (choice.autoNight && darkQuery().matches ? 'night' : choice.id)

function paint() {
  const id = effective()
  document.documentElement.dataset.theme = id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[id].bg)
  listeners.forEach((l) => l())
}

/** Call once before the first render. The choice is kept on this phone only. */
export function initTheme() {
  choice = read()
  darkQuery().addEventListener('change', paint)
  paint()
}

export function setTheme(patch: Partial<ThemeChoice>) {
  choice = { ...choice, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(choice)) } catch { /* storage full or blocked */ }
  paint()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** `shown` is what is on screen, which differs from the picked one when Night takes over. */
export function useTheme() {
  const shown = useSyncExternalStore(subscribe, effective)
  const picked = useSyncExternalStore(subscribe, () => choice.id)
  const autoNight = useSyncExternalStore(subscribe, () => choice.autoNight)
  return { shown, picked, autoNight }
}
