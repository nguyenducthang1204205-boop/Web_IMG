import type { Edit } from './engine/edit'
export interface Draft { name: string; blob: Blob; edit: Edit; images: [string, Blob][]; at: number }

function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('lua', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('draft')
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
  })
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  try { return await new Promise<T>((ok, no) => { const r = f(d.transaction('draft', mode).objectStore('draft')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) }
  finally { d.close() }
}
export const saveDraft = (d: Draft) => run('readwrite', s => s.put(d, 'last'))
export const loadDraft = () => run<Draft | undefined>('readonly', s => s.get('last'))
export const clearDraft = () => run('readwrite', s => s.delete('last'))
