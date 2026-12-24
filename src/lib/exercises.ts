import type { ExerciseId, ExerciseInfo } from '../types'

export interface ExerciseUi {
  id: ExerciseId
  name: string
  color: string
  /** what the log sheet shows and edits in */
  unitLabel: string
  def: number
  inc: number
  chips: number[]
  /** shape of the 3D stone */
  rx: number; rz: number; p: number
}

export const EX: Record<ExerciseId, ExerciseUi> = {
  walk: { id: 'walk', name: 'Walking', color: '#5b82ab', unitLabel: 'km', def: 2, inc: 0.1, chips: [0.5, 1, 2], rx: 0.86, rz: 0.66, p: 2.5 },
  pushups: { id: 'pushups', name: 'Push-ups', color: '#c75a41', unitLabel: 'reps', def: 10, inc: 1, chips: [1, 5, 10], rx: 0.8, rz: 0.7, p: 3.4 },
  plank: { id: 'plank', name: 'Plank', color: '#d8a240', unitLabel: 'seconds', def: 60, inc: 5, chips: [15, 30, 60], rx: 1.12, rz: 0.7, p: 6 },
  squats: { id: 'squats', name: 'Squats', color: '#80599a', unitLabel: 'reps', def: 15, inc: 1, chips: [1, 5, 10], rx: 0.74, rz: 0.72, p: 4.6 },
}
export const GREY = '#8d8496'

export function mmss(sec: number): string {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60)
  return sec < 60 ? `${s} sec` : s ? `${m} min ${s} sec` : `${m} min`
}

export function amount(id: ExerciseId, v: number): string {
  if (id === 'plank') return mmss(v)
  if (id === 'walk') return `${+v.toFixed(1)} km`
  return `${Math.round(v)} reps`
}

export function shortAmount(id: ExerciseId, v: number): string {
  if (id === 'plank') return v % 60 ? `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}` : `${v / 60}m`
  if (id === 'walk') return `${+v.toFixed(1)}km`
  return String(Math.round(v))
}

export const exerciseInfo = (list: ExerciseInfo[], id: ExerciseId) => list.find((e) => e.id === id)

/** A day's total on the Today list. Rep counts need no unit next to the exercise name. */
export function total(id: ExerciseId, v: number): string {
  return id === 'pushups' || id === 'squats' ? String(Math.round(v)) : amount(id, v)
}

/** The quick-add button, short enough for a small pill. */
export function plusLabel(id: ExerciseId, v: number): string {
  if (id !== 'plank') return '+' + total(id, v)
  const s = Math.round(v)
  return s < 60 ? `+${s} sec` : s % 60 ? `+${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `+${s / 60} min`
}
