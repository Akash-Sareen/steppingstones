import { EX } from '../lib/exercises'
import type { ExerciseId } from '../types'

export const D: Record<ExerciseId | 'gem', string> = {
  walk: 'M3 13C3 5 12 2 22 3s17 5 15 12-12 6-19 6S3 20 3 13Z',
  pushups: 'M5 8C7 3 14 2 21 2s13 2 14 8-2 11-13 11S3 16 5 8Z',
  plank: 'M1 11c1-4 4-4 10-4h20c6 0 8 1 8 5s-2 5-8 5H9c-6 0-9-1-8-6Z',
  squats: 'M7 5c2-4 8-3 14-3s12 0 13 6 1 13-7 13H14C6 21 5 11 7 5Z',
  gem: 'M12 3h16l8 8-11 10H15L4 11Z',
}

/** Each exercise has its own shape, so colour is never the only signal. */
export function StoneIcon({ kind, color, className = 'st', width, height }: { kind: ExerciseId | 'gem' | 'miss'; color?: string; className?: string; width?: number; height?: number }) {
  if (kind === 'miss') {
    return (
      <svg className={className} viewBox="0 0 40 23" aria-hidden="true" width={width} height={height}>
        <path d="M13 5 27 18M27 5 13 18" stroke="var(--soft)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg className={className} viewBox="0 0 40 23" aria-hidden="true" width={width} height={height}>
      <path d={D[kind]} fill={kind === 'gem' ? 'var(--gem)' : color ?? EX[kind].color} />
      {kind === 'gem' && <path d="M4 11h32M12 3l3 8 5 10 5-10 3-8" fill="none" stroke="var(--panel)" strokeWidth="1.4" />}
    </svg>
  )
}

export function Avatar({ name, url, big }: { name: string; url?: string | null; big?: boolean }) {
  const cls = 'avatar' + (big ? ' big' : '')
  if (url) return <img className={cls} src={url} alt="" referrerPolicy="no-referrer" />
  return <span className={cls} aria-hidden="true">{name.trim().slice(0, 1).toUpperCase() || '?'}</span>
}
