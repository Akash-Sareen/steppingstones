import type { Board, Body, BodySettings, ExerciseId, Person, Prefs, Profile, Progress, PushSub, SessionInfo, SetRow, Status } from '../types'

export interface NewSet {
  id: string
  exercise: ExerciseId
  value: number
  local_date: string
}

export interface ProfilePatch {
  name?: string
  avatar?: string
  tz?: string
  shareTotals?: boolean
  autoProtect?: boolean
}

export interface Api {
  mode: 'demo' | 'supabase'
  getSession(): Promise<SessionInfo | null>
  onAuthChange(cb: (s: SessionInfo | null) => void): () => void
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>

  getStatus(): Promise<Status>
  completeSignup(name: string, avatar: string | null, tz: string): Promise<Status>
  saveProfile(p: ProfilePatch): Promise<Status>

  logSet(s: NewSet): Promise<void>
  updateSet(id: string, value: number): Promise<void>
  deleteSet(id: string): Promise<void>
  planPause(date: string): Promise<Status>
  cancelPause(date: string): Promise<Status>

  saveSchedule(times: Record<string, string>): Promise<Status>
  savePrefs(p: Partial<Prefs>): Promise<Status>
  savePush(sub: PushSub, ua: string): Promise<void>
  removePush(endpoint: string): Promise<void>

  getSets(from: string, to: string): Promise<SetRow[]>
  getProgress(weeks: number): Promise<Progress>
  friends(weekStart?: string): Promise<Board>
  createInvite(): Promise<{ code: string; expires_at: string }>
  redeemInvite(code: string): Promise<{ ok: boolean; friend?: string; error?: string }>
  removeFriend(id: string): Promise<void>
  blockFriend(id: string): Promise<void>
  nudge(id: string): Promise<{ ok: boolean; error?: string }>

  getBody(): Promise<Body>
  saveBody(p: Partial<BodySettings>): Promise<Body>
  saveWeight(date: string, kg: number): Promise<Body>
  deleteWeight(date: string): Promise<Body>

  exportData(): Promise<unknown>
  deleteAccount(): Promise<void>

  /** Only the demo has these. */
  demo?: { nextDay(): Promise<void>; reset(): Promise<void> }
}

export type { Person, Profile, SetRow }
