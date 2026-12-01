import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  defaultPeriods,
  defaultProtection,
  emptyData,
  type ActiveFocus,
  type FocusRecord,
  type FocusSnapshot,
} from '../src/domain/model'
import { toggleMasterStudy, toggleProtectionModule } from '../src/domain/protectionModules'

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  replace: vi.fn(),
  syncReminders: vi.fn(),
  focusStart: vi.fn(),
  focusAction: vi.fn(),
  restRead: vi.fn(),
  restStart: vi.fn(),
  restExit: vi.fn(),
  lockStart: vi.fn(),
  lockRead: vi.fn(),
  lockFinish: vi.fn(),
  protectionApps: vi.fn(),
  protectionStatus: vi.fn(),
  permissionStatus: vi.fn(),
}))

vi.mock('../src/platform/bridge', () => ({
  repository: {
    load: (...args: unknown[]) => mocks.load(...args),
    save: (...args: unknown[]) => mocks.save(...args),
    replace: (...args: unknown[]) => mocks.replace(...args),
  },
  syncReminders: (...args: unknown[]) => mocks.syncReminders(...args),
  focusDriver: {
    start: (...args: unknown[]) => mocks.focusStart(...args),
    action: (...args: unknown[]) => mocks.focusAction(...args),
  },
  restDriver: {
    read: (...args: unknown[]) => mocks.restRead(...args),
    start: (...args: unknown[]) => mocks.restStart(...args),
    exit: (...args: unknown[]) => mocks.restExit(...args),
  },
  lockDriver: {
    start: (...args: unknown[]) => mocks.lockStart(...args),
    read: (...args: unknown[]) => mocks.lockRead(...args),
    finish: (...args: unknown[]) => mocks.lockFinish(...args),
  },
  protectionDriver: {
    apps: (...args: unknown[]) => mocks.protectionApps(...args),
    status: (...args: unknown[]) => mocks.protectionStatus(...args),
  },
  permissionStatus: (...args: unknown[]) => mocks.permissionStatus(...args),
}))

function makeSession(id = 'f1'): ActiveFocus {
  return {
    id,
    itemId: null,
    themeId: null,
    title: '自由专注',
    themeName: '自由专注',
    color: '#222222',
    mode: 'countdown',
    targetMs: 25 * 60_000,
    startedAt: 1000,
    timeZone: 'UTC',
    state: 'running',
    elapsedMs: 0,
    pausedMs: 0,
    anchorMono: 1000,
    anchorEpoch: 1000,
    bootId: 0,
    segments: [],
  }
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

describe('app store concurrency, polling, error recovery, and midnight refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('localStorage', createMemoryStorage())
    setActivePinia(createPinia())
    vi.useFakeTimers()
    mocks.load.mockResolvedValue(emptyData())
    mocks.save.mockResolvedValue(undefined)
    mocks.replace.mockResolvedValue(undefined)
    mocks.syncReminders.mockResolvedValue(undefined)
    mocks.focusAction.mockResolvedValue({ session: null, elapsedMs: 0 } satisfies FocusSnapshot)
    mocks.focusStart.mockImplementation(async (session: ActiveFocus) => ({ session, elapsedMs: 0 }))
    mocks.restRead.mockResolvedValue({ session: null, remainingMs: 0 })
    mocks.lockRead.mockResolvedValue({ session: null, remainingMs: 0, records: [] })
    mocks.lockStart.mockResolvedValue({
      session: {
        id: 'lock1',
        configurationId: 'c1',
        name: '锁机',
        targetMs: 60000,
        startedAt: 1000,
        strictMode: false,
        protection: { study: false, source: 'global', whitelist: [] },
      },
      remainingMs: 60000,
      records: [],
    })
    mocks.protectionApps.mockResolvedValue([])
    mocks.protectionStatus.mockResolvedValue({ supported: false })
    mocks.permissionStatus.mockResolvedValue({ notifications: false, exactAlarms: false })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('does not block tick/session sync while strictConfirmation is open, and re-validates on confirm', async () => {
    const { useApp } = await import('../src/stores/app')
    const data = emptyData()
    data.preferences.protection = toggleMasterStudy(
      toggleProtectionModule(defaultProtection(), 'strict', true),
      true,
    )
    mocks.load.mockResolvedValueOnce(data)

    const app = useApp()
    await app.init()

    const pendingStart = app.start(null, 'countdown', 25)
    await vi.waitFor(() => expect(app.strictConfirmation).toEqual({ title: '自由专注', minutes: 25 }))

    // Background lock session appears while strictConfirmation dialog is waiting on user input
    const activeLock = {
      id: 'lock-bg',
      configurationId: 'c1',
      name: '锁机',
      targetMs: 60_000,
      startedAt: 2000,
      strictMode: false,
      protection: { study: false, source: 'global' as const, whitelist: [] },
    }
    mocks.lockRead.mockResolvedValueOnce({ session: activeLock, remainingMs: 50_000, records: [] })
    await app.tick()

    // tick() MUST NOT deadlock behind strictConfirmation!
    expect(app.lock.session?.id).toBe('lock-bg')

    // Confirming strict start re-validates inside sessionOperation and rejects cleanly
    app.confirmStrictStart(true)
    await expect(pendingStart).rejects.toThrow('已有锁机正在进行')
    expect(mocks.focusStart).not.toHaveBeenCalled()
    app.dispose()
  })

  it('validates addManualRecord, saveSemester, and saveCourse inside the serialized mutate queue', async () => {
    const { useApp } = await import('../src/stores/app')
    const initial = emptyData()
    initial.themes.push({ id: 't1', name: '数学', color: '#222222', order: 0, collapsed: false })
    initial.items.push({
      id: 'i1',
      themeId: 't1',
      title: '刷题',
      note: '',
      mode: 'countdown',
      minutes: 25,
      order: 0,
    })
    initial.semesters.push({
      id: 's1',
      name: '2026秋',
      startDate: '2026-11-02',
      weeks: 20,
      periods: defaultPeriods(),
    })
    mocks.load.mockResolvedValueOnce(initial)

    const app = useApp()
    await app.init()

    // 1. Concurrent removeItem + addManualRecord: manual backfill sees item removed in queue
    let releaseSave: (() => void) | undefined
    mocks.save.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseSave = resolve
        }),
    )
    const removing = app.removeItem('i1')
    const manual = app.addManualRecord({
      itemId: 'i1',
      date: '2026-11-10',
      startTime: '09:00',
      endTime: '09:30',
    })
    await vi.waitFor(() => expect(releaseSave).toBeTypeOf('function'))
    releaseSave!()
    await removing
    await expect(manual).rejects.toThrow('所选待办不存在或已删除')

    // 2. Concurrent saveCourse (valid 1..20) + saveSemester (shrink weeks to 10): saveSemester sees course in queue
    releaseSave = undefined
    mocks.save.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseSave = resolve
        }),
    )
    const addingCourse = app.saveCourse({
      id: 'c1',
      semesterId: 's1',
      title: '高数',
      weekday: 1,
      firstPeriod: 1,
      lastPeriod: 2,
      firstWeek: 1,
      lastWeek: 18,
      parity: 'all',
      room: '',
      teacher: '',
      color: '#222222',
      reminderMinutes: null,
    })
    const shrinkingSemester = app.saveSemester({
      id: 's1',
      name: '2026秋',
      startDate: '2026-11-02',
      weeks: 10,
      periods: defaultPeriods(),
    })
    await vi.waitFor(() => expect(releaseSave).toBeTypeOf('function'))
    releaseSave!()
    await addingCourse
    await expect(shrinkingSemester).rejects.toThrow('已有课程超出新的周数或节次')

    // 3. Concurrent saveSemester (new s2) + saveCourse (for s2): saveCourse sees s2 created ahead in queue
    releaseSave = undefined
    mocks.save.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseSave = resolve
        }),
    )
    const creatingSem = app.saveSemester({
      id: 's2',
      name: '2027春',
      startDate: '2027-03-01',
      weeks: 16,
      periods: defaultPeriods(),
    })
    const addingCourseS2 = app.saveCourse({
      id: 'c2',
      semesterId: 's2',
      title: '英语',
      weekday: 2,
      firstPeriod: 1,
      lastPeriod: 2,
      firstWeek: 1,
      lastWeek: 16,
      parity: 'all',
      room: '',
      teacher: '',
      color: '#222222',
      reminderMinutes: null,
    })
    await vi.waitFor(() => expect(releaseSave).toBeTypeOf('function'))
    releaseSave!()
    await expect(Promise.all([creatingSem, addingCourseS2])).resolves.toBeDefined()
    expect(app.data.courses.some((c) => c.id === 'c2')).toBe(true)

    // Single clone check: mutate() saves the same snapshot object assigned to app.data (no redundant JSON clone)
    await app.mutate((d) => {
      d.preferences.defaultMinutes = 40
    })
    expect(mocks.save.mock.lastCall?.[0]).toBe(app.data)

    app.dispose()
  })

  it('pauses 750ms polling when idle and resumes when a session becomes active', async () => {
    const { useApp } = await import('../src/stores/app')
    const app = useApp()
    await app.init()

    // Idle after init -> no periodic 750ms polling
    const idleCalls = mocks.focusAction.mock.calls.length
    await vi.advanceTimersByTimeAsync(3000)
    expect(mocks.focusAction.mock.calls.length).toBe(idleCalls)

    // Starting focus session wakes up 750ms polling
    await app.start(null, 'countdown', 25)
    mocks.focusAction.mockResolvedValue({ session: makeSession('f1'), elapsedMs: 1000 })
    const activeCalls = mocks.focusAction.mock.calls.length
    await vi.advanceTimersByTimeAsync(1600)
    expect(mocks.focusAction.mock.calls.length).toBeGreaterThanOrEqual(activeCalls + 2)

    // Finishing focus session stops 750ms polling again
    mocks.focusAction.mockResolvedValueOnce({ session: null, elapsedMs: 0 })
    await app.action('finish')
    const afterFinishCalls = mocks.focusAction.mock.calls.length
    await vi.advanceTimersByTimeAsync(2500)
    expect(mocks.focusAction.mock.calls.length).toBe(afterFinishCalls)

    // A single tick() discovering an active session resumes polling again
    mocks.focusAction.mockResolvedValue({ session: makeSession('native-f2'), elapsedMs: 500 })
    await app.tick()
    const resumedCalls = mocks.focusAction.mock.calls.length
    await vi.advanceTimersByTimeAsync(900)
    expect(mocks.focusAction.mock.calls.length).toBeGreaterThan(resumedCalls)

    app.dispose()
  })

  it('clears a transient tick() error on subsequent successful tick without clearing save errors', async () => {
    const { useApp } = await import('../src/stores/app')
    const app = useApp()
    await app.init()

    mocks.focusAction.mockRejectedValueOnce(new Error('原生桥临时超时'))
    await app.tick()
    expect(app.error).toContain('原生桥临时超时')

    mocks.focusAction.mockResolvedValueOnce({ session: null, elapsedMs: 0 })
    await app.tick()
    expect(app.error).toBe('')

    // Save error must NOT be wiped by a successful tick()
    mocks.save.mockRejectedValueOnce(new Error('磁盘已满'))
    await expect(app.mutate((d) => { d.preferences.defaultMinutes = 35 })).rejects.toThrow('磁盘已满')
    expect(app.error).toContain('保存失败，请重试：')
    await app.tick()
    expect(app.error).toContain('保存失败，请重试：')

    app.dispose()
  })

  it('refreshes petProjection dailyGainToday and currentStreakDays automatically across midnight', async () => {
    vi.setSystemTime(new Date(2026, 10, 23, 23, 59, 50, 0))
    const { useApp } = await import('../src/stores/app')
    const initial = emptyData()
    const startedAt = new Date(2026, 10, 23, 21, 0, 0, 0).getTime()
    const endedAt = startedAt + 25 * 60_000
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const record: FocusRecord = {
      id: 'r-midnight',
      itemId: null,
      themeId: null,
      title: '自由专注',
      themeName: '自由专注',
      color: '#222222',
      mode: 'countdown',
      targetMs: 25 * 60_000,
      startedAt,
      endedAt,
      timeZone,
      durationMs: 25 * 60_000,
      pausedMs: 0,
      segments: [{ start: startedAt, end: endedAt }],
      status: 'completed',
    }
    initial.records.push(record)
    mocks.load.mockResolvedValueOnce(initial)

    const app = useApp()
    await app.init()
    expect(app.petProjection.dailyGainToday).toBe(5)
    expect(app.petProjection.currentStreakDays).toBe(1)

    // Cross midnight -> 2026-11-24 00:00:05
    await vi.advanceTimersByTimeAsync(15_000)
    expect(app.petProjection.dailyGainToday).toBe(0)
    expect(app.petProjection.currentStreakDays).toBe(1)

    // Cross another midnight -> 2026-11-25 00:00:05 (streak breaks without today/yesterday activity)
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000)
    expect(app.petProjection.currentStreakDays).toBe(0)

    app.dispose()
  })
})
