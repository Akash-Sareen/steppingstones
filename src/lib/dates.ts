// All dates are plain 'YYYY-MM-DD' strings in the user's own time zone.

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London'
  } catch {
    return 'Europe/London'
  }
}

export function localDate(at: number | Date, tz: string): string {
  const d = typeof at === 'number' ? new Date(at) : at
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return p // en-CA gives YYYY-MM-DD
}

export function localParts(at: number | Date, tz: string) {
  const d = typeof at === 'number' ? new Date(at) : at
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(d)) if (p.type !== 'literal') o[p.type] = +p.value
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second }
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

export function diffDays(a: string, b: string): number {
  const f = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
  return Math.round((f(a) - f(b)) / 86400000)
}

/** ISO weekday: 1 = Monday ... 7 = Sunday */
export function isoWeekday(date: string): number {
  const d = new Date(date + 'T00:00:00Z').getUTCDay()
  return d === 0 ? 7 : d
}

export function mondayOf(date: string): string {
  return addDays(date, 1 - isoWeekday(date))
}

/** The moment local wall clock reads `date` `hh:mm` in `tz`, as epoch ms. */
export function zonedTimeToUtc(date: string, hh: number, mm: number, tz: string): number {
  const [y, m, d] = date.split('-').map(Number)
  let guess = Date.UTC(y, m - 1, d, hh, mm)
  for (let i = 0; i < 3; i++) {
    const p = localParts(guess, tz)
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi)
    const want = Date.UTC(y, m - 1, d, hh, mm)
    guess += want - shown
  }
  return guess
}

/** A day can be logged until noon the next day. */
export function dayCutoff(date: string, tz: string): number {
  return zonedTimeToUtc(addDays(date, 1), 12, 0, tz)
}

export function formatDay(date: string, opts: Intl.DateTimeFormatOptions): string {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts })
}
