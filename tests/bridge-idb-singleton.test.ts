import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyData } from '../src/domain/model'

type EventHandler = () => void

function createFakeIdb() {
  const kv = new Map<string, unknown>()
  const listeners = new Map<string, Set<EventHandler>>()
  const db = {
    closed: false,
    get: vi.fn(async (_store: string, key: string) => kv.get(key)),
    put: vi.fn(async (_store: string, value: unknown, key: string) => {
      kv.set(key, value)
    }),
    delete: vi.fn(async (_store: string, key: string) => {
      kv.delete(key)
    }),
    transaction: vi.fn(() => ({
      store: {
        put: vi.fn(async (value: unknown, key: string) => {
          kv.set(key, value)
        }),
        delete: vi.fn(async (key: string) => {
          kv.delete(key)
        }),
      },
      done: Promise.resolve(),
    })),
    addEventListener: vi.fn((type: string, cb: EventHandler) => {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(cb)
    }),
    close: vi.fn(() => {
      db.closed = true
    }),
    emit(type: string) {
      for (const cb of listeners.get(type) ?? []) cb()
    },
  }
  return { db, kv }
}

const mocks = vi.hoisted(() => ({
  openDB: vi.fn(),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: vi.fn(() => ({})),
}))

vi.mock('idb', () => ({
  openDB: (...args: unknown[]) => mocks.openDB(...args),
}))

describe('web IndexedDB singleton connection and save payload handling', () => {
  beforeEach(() => {
    vi.resetModules()
    mocks.openDB.mockReset()
  })

  it('reuses a single IndexedDB connection across repeated loads, saves, and driver reads', async () => {
    const first = createFakeIdb()
    mocks.openDB.mockResolvedValue(first.db)

    const { repository, restDriver, focusDriver } = await import('../src/platform/bridge')

    const d1 = emptyData()
    await repository.save(d1)
    await repository.load()
    await restDriver.read()
    await focusDriver.action('read')
    await repository.load()

    expect(mocks.openDB).toHaveBeenCalledTimes(1)
    // repository.save passes the caller-prepared payload directly without a redundant JSON clone
    expect(first.db.put).toHaveBeenCalledWith('kv', d1, 'data')
  })

  it('resets the cached connection promise on open error and on database close', async () => {
    const recovered = createFakeIdb()
    const replacement = createFakeIdb()
    mocks.openDB
      .mockRejectedValueOnce(new Error('IndexedDB blocked'))
      .mockResolvedValueOnce(recovered.db)
      .mockResolvedValueOnce(replacement.db)

    const { repository } = await import('../src/platform/bridge')

    await expect(repository.load()).rejects.toThrow('IndexedDB blocked')
    await repository.load()
    expect(mocks.openDB).toHaveBeenCalledTimes(2)

    // Subsequent read reuses the open connection
    await repository.load()
    expect(mocks.openDB).toHaveBeenCalledTimes(2)

    // Closing the database invalidates the singleton so next operation re-opens
    recovered.db.emit('close')
    await repository.load()
    expect(mocks.openDB).toHaveBeenCalledTimes(3)
  })
})
