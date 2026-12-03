import type { Match, Preset } from './matches.ts'

export type Workspace = { manual: Match[]; synced: Match[]; presets: Preset[]; demo: boolean; syncedAt?: string; autoSync?: boolean }
export const emptyWorkspace: Workspace = { manual: [], synced: [], presets: [], demo: true }

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('calcio-filtri', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('workspace')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Chiudi le altre schede di Calcio Filtri e ricarica.'))
  })
}

export async function readWorkspace(): Promise<Workspace> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction('workspace').objectStore('workspace').get('current')
      request.onsuccess = () => resolve(request.result ?? emptyWorkspace)
      request.onerror = () => reject(request.error)
    })
  } finally { database.close() }
}

export async function storeWorkspace(workspace: Workspace) {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('workspace', 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
      transaction.objectStore('workspace').put(workspace, 'current')
    })
  } finally { database.close() }
}
