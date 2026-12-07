// Directory bookmarks and recently visited directories for the file manager.
// Entries are scoped per connection (username + host) and persisted in localStorage.

export interface DirectoryBookmark {
  name: string
  path: string
}

export interface DirectoryStore {
  bookmarks: DirectoryBookmark[]
  recent: string[]
}

const STORAGE_KEY = 'chaterm.files.directoryBookmarks'
export const MAX_RECENT_DIRECTORIES = 10

// Session ids look like `user@host:type:base64Name:session`. Bookmarks follow the account on a
// host rather than a single session; bastion assets share one host, so keep the asset segment too.
export const getBookmarkScope = (uuid: string): string => {
  const parts = String(uuid || '').split(':')
  if (parts[1] === 'local-team') return parts.slice(0, 3).join(':')
  return parts[0]
}

export const normalizeDirectoryPath = (path: string): string => {
  const normalized = String(path || '')
    .replace(/\/{2,}/g, '/')
    .replace(/(.)\/+$/, '$1')
  return normalized || '/'
}

export const defaultBookmarkName = (path: string): string => {
  const normalized = normalizeDirectoryPath(path)
  return normalized.slice(normalized.lastIndexOf('/') + 1) || normalized
}

const readAll = (): Record<string, DirectoryStore> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export const loadDirectoryStore = (scope: string): DirectoryStore => {
  const entry = readAll()[scope]
  return {
    bookmarks: Array.isArray(entry?.bookmarks) ? entry.bookmarks : [],
    recent: Array.isArray(entry?.recent) ? entry.recent : []
  }
}

export const saveDirectoryStore = (scope: string, store: DirectoryStore): void => {
  const all = readAll()
  all[scope] = store
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
}

export const addBookmark = (store: DirectoryStore, path: string): DirectoryStore => {
  const normalized = normalizeDirectoryPath(path)
  if (store.bookmarks.some((b) => b.path === normalized)) return store
  return { ...store, bookmarks: [...store.bookmarks, { name: defaultBookmarkName(normalized), path: normalized }] }
}

export const removeBookmark = (store: DirectoryStore, path: string): DirectoryStore => {
  return { ...store, bookmarks: store.bookmarks.filter((b) => b.path !== path) }
}

export const renameBookmark = (store: DirectoryStore, path: string, name: string): DirectoryStore => {
  const trimmed = name.trim()
  if (!trimmed) return store
  return { ...store, bookmarks: store.bookmarks.map((b) => (b.path === path ? { ...b, name: trimmed } : b)) }
}

export const pushRecentDirectory = (store: DirectoryStore, path: string): DirectoryStore => {
  const normalized = normalizeDirectoryPath(path)
  if (store.recent[0] === normalized) return store
  return { ...store, recent: [normalized, ...store.recent.filter((p) => p !== normalized)].slice(0, MAX_RECENT_DIRECTORIES) }
}
