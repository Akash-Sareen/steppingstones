// Sets logged with no signal wait here, in the phone's IndexedDB, until the app is next open online.
// Each set already has its own ID, so sending one twice saves it once.
import type { NewSet } from './api'

const DB = 'steppingstones'
const STORE = 'queue'
let memory: NewSet[] = [] // used if IndexedDB is blocked (some private modes)

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('no indexedDB'))
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) => new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
      tx.oncomplete = () => db.close()
    }),
  )
}

export async function queued(): Promise<NewSet[]> {
  try { return (await run('readonly', (s) => s.getAll())) as NewSet[] } catch { return [...memory] }
}
export async function enqueue(s: NewSet): Promise<void> {
  try { await run('readwrite', (st) => st.put(s)) } catch { memory = [...memory.filter((x) => x.id !== s.id), s] }
}
export async function dequeue(id: string): Promise<void> {
  try { await run('readwrite', (st) => st.delete(id)) } catch { memory = memory.filter((x) => x.id !== id) }
}
export async function requeue(s: NewSet): Promise<void> { await enqueue(s) }

/** True for "no connection" style failures, which are worth retrying later. */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const m = String((e as Error)?.message ?? e)
  return /failed to fetch|network|load failed|fetch|timeout|offline/i.test(m)
}
