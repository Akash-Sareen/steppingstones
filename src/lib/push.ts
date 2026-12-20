import { VAPID_PUBLIC_KEY } from '../config'
import type { Api } from './api'

export type Platform = 'ios' | 'android' | 'other'

export function platform(): Platform {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'other'
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

export function iosVersion(): number | null {
  const m = navigator.userAgent.match(/OS (\d+)[_.](\d+)/)
  return m ? +m[1] + +m[2] / 100 : null
}

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Why push cannot work right now, if it cannot. */
export function pushBlocker(): null | 'install' | 'ios-old' | 'unsupported' | 'denied' | 'no-key' {
  if (!VAPID_PUBLIC_KEY) return 'no-key'
  if (platform() === 'ios') {
    const v = iosVersion()
    if (v !== null && v < 16.04) return 'ios-old'
    if (!isStandalone()) return 'install'
  }
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return null
}

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

/** Must be called from a tap. Returns what happened. */
export async function enablePush(api: Api): Promise<'ok' | 'denied' | 'blocked'> {
  const blocked = pushBlocker()
  if (blocked && blocked !== 'denied') return 'blocked'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'denied'
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }))
  const j = sub.toJSON()
  await api.savePush({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' }, navigator.userAgent)
  return 'ok'
}

export async function disablePush(api: Api): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await api.removePush(sub.endpoint)
  await sub.unsubscribe()
}

/** Keep the server's copy of this device current if the browser rotated its subscription. */
export async function syncPush(api: Api): Promise<void> {
  try {
    if (pushBlocker() || Notification.permission !== 'granted') return
    const sub = await currentSubscription()
    if (!sub) return
    const j = sub.toJSON()
    await api.savePush({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' }, navigator.userAgent)
  } catch { /* try again next time the app opens */ }
}

/** The install prompt Chrome on Android offers. */
let deferred: (Event & { prompt: () => Promise<void> }) | null = null
const listeners = new Set<() => void>()
export function watchInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as Event & { prompt: () => Promise<void> }
    listeners.forEach((l) => l())
  })
}
export const canPromptInstall = () => deferred !== null
export async function promptInstall() { const d = deferred; deferred = null; await d?.prompt(); listeners.forEach((l) => l()) }
export function onInstallChange(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb) } }
