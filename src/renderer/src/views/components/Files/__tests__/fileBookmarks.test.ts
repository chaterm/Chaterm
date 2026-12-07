// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  MAX_RECENT_DIRECTORIES,
  addBookmark,
  defaultBookmarkName,
  getBookmarkScope,
  loadDirectoryStore,
  normalizeDirectoryPath,
  pushRecentDirectory,
  removeBookmark,
  renameBookmark,
  saveDirectoryStore
} from '../fileBookmarks'

const STORAGE_KEY = 'chaterm.files.directoryBookmarks'
const empty = () => ({ bookmarks: [], recent: [] })

describe('fileBookmarks', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('scopes bookmarks by username and host, keeping the asset for bastion sessions', () => {
    expect(getBookmarkScope('alice@10.0.0.8:local:aG9zdA==:files-left')).toBe('alice@10.0.0.8')
    expect(getBookmarkScope('alice@10.0.0.8:local:aG9zdA==:other-session')).toBe('alice@10.0.0.8')
    expect(getBookmarkScope('alice@10.0.0.9:local-team:aG9zdA==:s1')).toBe('alice@10.0.0.9:local-team:aG9zdA==')
    expect(getBookmarkScope('')).toBe('')
  })

  it('normalizes paths and derives default names', () => {
    expect(normalizeDirectoryPath('/data//runs/')).toBe('/data/runs')
    expect(normalizeDirectoryPath('/')).toBe('/')
    expect(normalizeDirectoryPath('')).toBe('/')
    expect(defaultBookmarkName('/data/runs/')).toBe('runs')
    expect(defaultBookmarkName('/')).toBe('/')
  })

  it('adds, renames and removes bookmarks without duplicates', () => {
    let store = addBookmark(empty(), '/data/runs/')
    expect(store.bookmarks).toEqual([{ name: 'runs', path: '/data/runs' }])
    expect(addBookmark(store, '/data/runs')).toBe(store)

    store = renameBookmark(store, '/data/runs', '  Experiments ')
    expect(store.bookmarks[0].name).toBe('Experiments')
    expect(renameBookmark(store, '/data/runs', '   ')).toBe(store)

    store = addBookmark(store, '/scratch')
    store = renameBookmark(store, '/scratch', 'tmp')
    expect(store.bookmarks.map((b) => b.name)).toEqual(['Experiments', 'tmp'])

    expect(removeBookmark(store, '/data/runs').bookmarks).toEqual([{ name: 'tmp', path: '/scratch' }])
  })

  it('keeps recent directories unique, newest first and capped', () => {
    let store = pushRecentDirectory(empty(), '/a')
    expect(pushRecentDirectory(store, '/a/')).toBe(store)

    store = pushRecentDirectory(store, '/b')
    store = pushRecentDirectory(store, '/a')
    expect(store.recent).toEqual(['/a', '/b'])

    for (let i = 0; i < MAX_RECENT_DIRECTORIES + 5; i++) store = pushRecentDirectory(store, `/dir${i}`)
    expect(store.recent).toHaveLength(MAX_RECENT_DIRECTORIES)
    expect(store.recent[0]).toBe(`/dir${MAX_RECENT_DIRECTORIES + 4}`)
  })

  it('persists each scope separately', () => {
    saveDirectoryStore('alice@h1', { bookmarks: [{ name: 'runs', path: '/data/runs' }], recent: ['/data/runs'] })
    saveDirectoryStore('bob@h1', { bookmarks: [], recent: ['/home/bob'] })

    expect(loadDirectoryStore('alice@h1')).toEqual({ bookmarks: [{ name: 'runs', path: '/data/runs' }], recent: ['/data/runs'] })
    expect(loadDirectoryStore('bob@h1').recent).toEqual(['/home/bob'])
    expect(loadDirectoryStore('carol@h1')).toEqual(empty())
  })

  it('falls back to an empty store when storage is corrupted', () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    expect(loadDirectoryStore('alice@h1')).toEqual(empty())

    localStorage.setItem(STORAGE_KEY, 'null')
    expect(loadDirectoryStore('alice@h1')).toEqual(empty())

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'alice@h1': { bookmarks: 'x', recent: 1 } }))
    expect(loadDirectoryStore('alice@h1')).toEqual(empty())
  })
})
