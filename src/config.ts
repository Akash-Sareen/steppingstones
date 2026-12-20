export const APP_NAME = 'SteppingStones'
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? ''
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? ''
export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? ''
/** With no Supabase settings the app runs on sample data kept in this phone's storage. */
export const DEMO = !SUPABASE_URL || !SUPABASE_KEY
