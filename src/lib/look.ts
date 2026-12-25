// How a day's stone looks. Picked at random, but seeded by the day, so a stone never changes once it is there.
import { diffDays } from './dates'

export const STONE_COLORS = [
  '#5b82ab', // blue
  '#c75a41', // terracotta
  '#d8a240', // ochre
  '#80599a', // purple
  '#6f9150', // moss green
  '#c9638a', // rose
  '#e2d3b8', // cream
  '#4a5578', // slate
] as const

export type Pattern = 'speckle' | 'vein' | 'bands' | 'spots' | 'marble'
export const PATTERNS: Pattern[] = ['speckle', 'vein', 'bands', 'spots', 'marble']

export const dayNumber = (date: string) => diffDays(date, '2020-01-01')

const rnd = (s: number) => { const x = Math.sin(s * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

function shuffled(n: number, block: number, salt: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd(block * 31 + i * 7 + salt) * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Like dealing from a shuffled deck: everything turns up before anything repeats, and never twice in a row. */
function deal(n: number, id: number, salt: number): number {
  const block = Math.floor(id / n)
  const now = shuffled(n, block, salt)
  if (now[0] === shuffled(n, block - 1, salt)[n - 1]) [now[0], now[1]] = [now[1], now[0]]
  return now[id - block * n]
}

export function lookOf(id: number): { color: string; pattern: Pattern } {
  return { color: STONE_COLORS[deal(STONE_COLORS.length, id, 0.3)], pattern: PATTERNS[deal(PATTERNS.length, id, 5.9)] }
}
