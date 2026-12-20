import { DEMO } from '../config'
import type { Api } from './api'
import { createDemoApi } from './demoApi'
import { createSupabaseApi } from './supabaseApi'

export const api: Api = DEMO ? createDemoApi() : createSupabaseApi()
export type { Api } from './api'
