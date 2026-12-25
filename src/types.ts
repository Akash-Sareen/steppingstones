export type ExerciseId = 'walk' | 'pushups' | 'plank' | 'squats'
export const EXERCISE_IDS: ExerciseId[] = ['walk', 'pushups', 'plank', 'squats']

export interface ExerciseInfo {
  id: ExerciseId
  name: string
  unit: string
  points: number
  per_units: number
  max_per_day: number
}

export interface SetRow {
  id: string
  exercise: ExerciseId
  value: number
  local_date: string
  set_no: number
  logged_at: string
  pending?: boolean
}

export type DayStatus = 'logged' | 'gem' | 'missed'
export interface DayResult {
  date: string
  status: DayStatus
  gem_kind?: 'pause' | 'auto' | null
  streak_after: number
  points: number
  top: ExerciseId | null
}

export type Tone = 'friendly' | 'cheeky' | 'coach'
export type MessageType = 'workout' | 'risk' | 'gem' | 'nudge' | 'weekly'

export interface Profile {
  user_id: string
  display_name: string
  avatar_url: string | null
  timezone: string
  pending_tz: string | null
  share_totals: boolean
  auto_protect: boolean
  joined_on: string
}

export interface Prefs {
  tone: Tone
  quiet_start: string
  quiet_end: string
  types_on: MessageType[]
}

export type WalkUnitId = 'km' | 'mi' | 'steps'
export type WeightUnitId = 'kg' | 'lb' | 'st'
export type HeightUnitId = 'cm' | 'ft'
export type Sex = 'female' | 'male'
export type Activity = 'sitting' | 'feet' | 'hard'

/** Units, height and calorie settings. Private: friends never receive any of it. */
export interface BodySettings {
  walk_unit: WalkUnitId
  weight_unit: WeightUnitId
  height_unit: HeightUnitId
  height_cm: number | null
  steps_per_km: number | null
  calories_on: boolean
  birth_year: number | null
  sex: Sex | null
  activity: Activity
}
export interface Weight { date: string; kg: number }
export interface Body { settings: BodySettings; weights: Weight[] }

export interface Status {
  profile: Profile | null
  server_time: string
  today: string
  yesterday_open: boolean
  streak: {
    current: number
    longest: number
    logged_today: boolean
    paused_today: boolean
    at_risk: boolean
    yesterday_rescue: boolean
  }
  gems: { balance: number; cap: number }
  sets: SetRow[]
  days: DayResult[]
  pauses: string[]
  exercises: ExerciseInfo[]
  schedule: { weekday: number; time: string }[]
  prefs: Prefs
  push_devices: number
  friend_count: number
}

export interface PersonDay {
  date: string
  points: number
  top: ExerciseId | null
  totals: Partial<Record<ExerciseId, number>> | null
}

export interface Person {
  user_id: string
  display_name: string
  avatar_url: string | null
  me: boolean
  streak: number
  points: number
  active_days: number
  days: PersonDay[]
  logged_today: boolean
  nudged_today: boolean
  shares_totals: boolean
}

export interface Board {
  week_start: string
  final: boolean
  people: Person[]
}

export interface Progress {
  weeks: { week_start: string; totals: Partial<Record<ExerciseId, number>> }[]
  bests: Partial<Record<ExerciseId, number>>
  longest_streak: number
  logged_days: number
}

export interface SessionInfo {
  userId: string
  email: string | null
  name: string | null
  avatar: string | null
}

export interface PushSub {
  endpoint: string
  p256dh: string
  auth: string
}
