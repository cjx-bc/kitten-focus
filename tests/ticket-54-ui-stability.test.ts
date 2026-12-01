import { createRenderer, defineComponent, h, nextTick, reactive, ref, ssrContextKey } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPeriods, defaultProtection, emptyData } from '../src/domain/model'

const mocks = vi.hoisted(() => ({
  app: null as any,
  router: { push: vi.fn(async () => {}), replace: vi.fn(async () => {}) },
  route: null as any,
  protection: vi.fn(),
  dnd: vi.fn(),
  notification: vi.fn(),
  recent: vi.fn(),
  launcher: vi.fn(),
  wallpaper: vi.fn(),
  permissionStatus: vi.fn(),
  exportFile: vi.fn(async () => {}),
  importNativeFile: vi.fn(async () => ({ text: '' })),
  updates: {
    state: { currentVersion: '0.3.2', phase: 'idle', release: null, received: 0, total: 0 },
    checking: false,
    hasUpdate: false,
  },
  waitCloseResolvers: [] as (() => void)[],
  deferWaitClose: false,
}))

vi.mock('/icons/github-mark.png', () => ({ default: '/icons/github-mark.png' }))
vi.mock('../src/stores/app', () => ({ useApp: () => mocks.app }))
vi.mock('../src/stores/updates', () => ({ useUpdates: () => mocks.updates }))
vi.mock('vue-router', () => ({
  useRouter: () => mocks.router,
  useRoute: () => mocks.route,
  onBeforeRouteLeave: () => {},
  RouterLink: defineComponent({
    props: { to: String },
    setup: (p, ctx) => () => h('a', { href: p.to }, ctx.slots.default?.()),
  }),
}))
vi.mock('../src/platform/bridge', () => ({
  native: false,
  exportFile: mocks.exportFile,
  importNativeFile: mocks.importNativeFile,
  permissionStatus: mocks.permissionStatus,
  requestNotifications: vi.fn(async () => ({ notifications: false })),
  openAlarmSettings: vi.fn(async () => {}),
  openBatteryOptimizationSettings: vi.fn(async () => {}),
  keepAliveDriver: {
    guide: vi.fn(async () => ({
      brand: 'generic',
      brandLabel: '标准 Android',
      foregroundServiceActive: false,
      batteryOptimizationIgnored: false,
      hasAutoStartSurface: false,
      autoStartHint: '',
      recentLockHint: '',
      hideRecentsConflict: false,
    })),
    openSettings: vi.fn(async () => true),
  },
  deviceAdminDriver: {
    status: vi.fn(async () => ({ supported: true, active: false, preferenceEnabled: false, state: 'off', reason: '' })),
    requestActivation: vi.fn(async () => true),
    deactivate: vi.fn(async () => ({ supported: true, active: false, preferenceEnabled: false, state: 'off', reason: '' })),
  },
  protectionDriver: {
    status: mocks.protection,
    openSettings: vi.fn(async () => {}),
    recentTasks: mocks.recent,
    launcher: mocks.launcher,
    wallpaper: mocks.wallpaper,
    prepareWallpaper: vi.fn(async () => ({})),
    importWallpaperOriginal: vi.fn(async () => ({})),
    apps: vi.fn(async () => []),
  },
}))
vi.mock('../src/platform/dnd', () => ({
  dndDriver: { read: mocks.dnd, openSettings: vi.fn(), restore: vi.fn() },
}))
vi.mock('../src/platform/notifications', () => ({
  notificationDriver: { read: mocks.notification, openSettings: vi.fn(), rebind: vi.fn() },
}))
vi.mock('../src/components/sheetClose', async () => {
  const actual = await vi.importActual<typeof import('../src/components/sheetClose')>('../src/components/sheetClose')
  return {
    waitForDialogClose: vi.fn(async (timeoutMs?: number) => {
      if (mocks.deferWaitClose) {
        await new Promise<void>((resolve) => {
          mocks.waitCloseResolvers.push(resolve)
        })
        return
      }
      return actual.waitForDialogClose(timeoutMs)
    }),
  }
})

import FocusView from '../src/views/FocusView.vue'
import TasksView from '../src/views/TasksView.vue'
import SettingsView from '../src/views/SettingsView.vue'
import LockView from '../src/views/LockView.vue'
import StatisticsView from '../src/views/StatisticsView.vue'
import Sheet from '../src/components/Sheet.vue'
import ProtectionHelpView from '../src/views/ProtectionHelpView.vue'
import StudyModeSheet from '../src/components/StudyModeSheet.vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function mountLive(component: any, props: Record<string, unknown> = {}) {
  const noop = () => {}
  const prevDoc = globalThis.document
  const prevWin = globalThis.window
  const openDialogs: any[] = []
  const fakeClassList = { add: noop, remove: noop }
  Object.defineProperty(globalThis, 'document', {
    value: {
      hidden: false,
      activeElement: null,
      body: {},
      documentElement: { classList: fakeClassList },
      addEventListener: noop,
      removeEventListener: noop,
      querySelectorAll: (selector: string) => (selector === 'dialog[open]' ? openDialogs : []),
      querySelector: (selector: string) => (selector === 'dialog[open]' ? openDialogs[0] ?? null : null),
      getElementById: () => null,
    },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'window', {
    value: {
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: noop,
    },
    configurable: true,
  })
  const { createApp } = createRenderer<any, any>({
    patchProp: noop,
    insert: noop,
    remove: noop,
    createElement: (type) => ({ type, children: [] }),
    createText: (text) => ({ text }),
    createComment: (text) => ({ text }),
    setText: noop,
    setElementText: noop,
    parentNode: () => null,
    nextSibling: () => null,
  })
  const root = { type: 'root', children: [] }
  let setupState: any
  const app = createApp({ render: () => h(component, props) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.component(
    'RouterLink',
    defineComponent({
      props: { to: String },
      setup: (p, ctx) => () => h('a', { href: p.to }, ctx.slots.default?.()),
    }),
  )
  app.mixin({
    created() {
      const internal = (this as any).$
      if (internal?.type === component) setupState = internal.setupState
    },
  })
  app.mount(root)
  return {
    state: setupState,
    openDialogs,
    unmount: () => {
      app.unmount()
      Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true })
      Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true })
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.deferWaitClose = false
  mocks.waitCloseResolvers = []
  mocks.route = reactive({ path: '/focus', hash: '' })
  const cap = { supported: true, authorized: true, connected: true, active: false, state: 'off', reason: '', identity: {} }
  mocks.protection.mockResolvedValue({ ...cap, effectiveWhitelist: [], navigation: cap, antiClose: cap })
  mocks.dnd.mockResolvedValue({ supported: true, permissionGranted: true, requested: false, phase: 'off' })
  mocks.notification.mockResolvedValue({ supported: true, authorized: true, connected: true, requested: false, phase: 'off' })
  mocks.recent.mockResolvedValue({ supported: true, recoveryAvailable: true, phase: 'off' })
  mocks.launcher.mockResolvedValue({ supported: true, recoveryAvailable: true, phase: 'off' })
  mocks.wallpaper.mockResolvedValue({ supported: true, prepared: true, phase: 'baseline_ready', current: {} })
  mocks.permissionStatus.mockResolvedValue({
    notifications: true,
    exactAlarms: true,
    batteryOptimizationIgnored: false,
    foregroundServiceActive: false,
  })
  mocks.app = reactive({
    data: {
      ...emptyData(),
      themes: [{ id: 't1', name: '数学', color: '#ef4e36', order: 0, collapsed: false }],
      items: [{ id: 'i1', themeId: 't1', title: '刷题', note: '', mode: 'countdown', minutes: 25, order: 0 }],
      semesters: [{ id: 's1', name: '2026秋', startDate: '2026-09-07', weeks: 20, periods: defaultPeriods() }],
      lockConfigurations: [{ id: 'l1', name: '锁机', minutes: 25, strict: false, whitelist: { source: 'global' } }],
      preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: 's1', protection: defaultProtection() },
    },
    themes: [{ id: 't1', name: '数学', color: '#ef4e36', order: 0, collapsed: false }],
    items: [{ id: 'i1', themeId: 't1', title: '刷题', note: '', mode: 'countdown', minutes: 25, order: 0 }],
    focus: { session: null, elapsedMs: 0 },
    rest: { session: null, remainingMs: 0 },
    lock: { session: null, remainingMs: 0, records: [] },
    petProjection: {
      affection: 0,
      peakAffection: 0,
      currentStreakDays: 0,
      maxConsecutiveDays: 0,
      totalRaised: 0,
      raisedByAnimal: { 'black-cat': 0 },
      dailyGainToday: 0,
      dailyGains: {},
      recordEffects: new Map(),
      unlockedAnimals: ['black-cat'],
      unlockedSkins: { 'black-cat': ['default'] },
      weekFarmSlice: () => ({ weekStartDate: '2026-11-23', weekEndDate: '2026-11-29', weekTotalCount: 0, totalDurationMs: 0, instances: [] }),
      weeklyFourColorMatrix: () => [],
    },
    lastResult: undefined,
    notify: vi.fn(),
    start: vi.fn(async () => {}),
    action: vi.fn(async () => {}),
    dismissResult: vi.fn(),
    updateRecordNote: vi.fn(async () => {}),
    selectStandbyItem: vi.fn(async () => {}),
    startRest: vi.fn(async () => {}),
    exitRest: vi.fn(async () => {}),
    startLock: vi.fn(async () => {}),
    finishLock: vi.fn(async () => {}),
    deleteRecord: vi.fn(async () => {}),
    mutate: vi.fn(async (fn: any) => fn(mocks.app.data)),
    clearUnreadyProtections: vi.fn(async () => {}),
    clearStrictAcknowledged: vi.fn(),
    saveTheme: vi.fn(async () => {}),
    saveItem: vi.fn(async () => {}),
    saveItemWithNewTheme: vi.fn(async () => {}),
    removeItem: vi.fn(async () => {}),
    removeTheme: vi.fn(async () => {}),
    move: vi.fn(async () => {}),
    toggleThemeCollapsed: vi.fn(async () => {}),
  })
})

afterEach(() => {
  mocks.deferWaitClose = false
  while (mocks.waitCloseResolvers.length) mocks.waitCloseResolvers.shift()?.()
})

function releaseWaitClose() {
  mocks.deferWaitClose = false
  while (mocks.waitCloseResolvers.length) mocks.waitCloseResolvers.shift()?.()
}

describe('Ticket #54: sibling sheet switching lock & single-layer dialog safety', () => {
  it('FocusView blocks concurrent sibling sheet switches during waitForDialogClose', async () => {
    const { state, unmount } = mountLive(FocusView)
    try {
      state.studyOpen = true
      mocks.deferWaitClose = true
      const pending = state.openFocusSheet('tasks')

      // Concurrent click while previous dialog close animation is still awaiting
      const second = state.openPetPicker()
      releaseWaitClose()
      await Promise.all([pending, second])

      const openCount =
        (state.focusSheet !== null ? 1 : 0) + (state.petOpen ? 1 : 0) + (state.studyOpen ? 1 : 0)
      expect(openCount).toBeLessThanOrEqual(1)
      expect(state.focusSheet).toBe('tasks')
      expect(state.petOpen).toBe(false)
    } finally {
      unmount()
    }
  })

  it('SettingsView blocks concurrent openSheet/openStudy switches during waitForDialogClose', async () => {
    const { state, unmount } = mountLive(SettingsView)
    try {
      state.studyOpen = true
      mocks.deferWaitClose = true
      const first = state.openSheet('backup')

      const second = state.openStudy('home')
      releaseWaitClose()
      await Promise.all([first, second])

      const openCount = (state.sheet !== null ? 1 : 0) + (state.studyOpen ? 1 : 0)
      expect(openCount).toBeLessThanOrEqual(1)
      expect(state.sheet).toBe('backup')
      expect(state.studyOpen).toBe(false)
    } finally {
      unmount()
    }
  })

  it('TasksView closes sibling sheet and waits before opening StudyModeSheet or Sheet', async () => {
    const { state, unmount } = mountLive(TasksView)
    try {
      state.studyOpen = true
      mocks.deferWaitClose = true
      const p1 = state.openTheme()
      // While waiting for studyOpen to finish closing, sheet must NOT be opened yet
      expect(state.studyOpen).toBe(false)
      expect(state.sheet).toBeNull()

      const p2 = state.openStudyConfig('home')
      releaseWaitClose()
      await Promise.all([p1, p2])

      const openCount = (state.sheet !== null ? 1 : 0) + (state.studyOpen ? 1 : 0)
      expect(openCount).toBeLessThanOrEqual(1)
      expect(state.sheet).toBe('theme')
      expect(state.studyOpen).toBe(false)
    } finally {
      unmount()
    }
  })

  it('Sheet.vue never opens a leaving or already-open dialog during rapid toggle', async () => {
    const prevDoc = globalThis.document
    const prevWin = globalThis.window
    const prevHtmlEl = globalThis.HTMLElement
    const prevDialogEl = globalThis.HTMLDialogElement
    class FakeElement {}
    class FakeDialogElement extends FakeElement {}
    Object.defineProperty(globalThis, 'HTMLElement', { value: FakeElement, configurable: true })
    Object.defineProperty(globalThis, 'HTMLDialogElement', { value: FakeDialogElement, configurable: true })
    const openDialogs: any[] = []
    const attrs = new Map<string, string>()
    const showModalSpy = vi.fn(function (this: any) {
      if (this.open) throw new Error('InvalidStateError: already open')
      this.open = true
      if (!openDialogs.some((d) => d.id === this.id)) openDialogs.push(this)
    })
    const closeSpy = vi.fn(function (this: any) {
      this.open = false
      const idx = openDialogs.findIndex((d) => d.id === this.id)
      if (idx >= 0) openDialogs.splice(idx, 1)
    })
    const makeFakeDialog = () =>
      Object.assign(new FakeDialogElement(), {
        id: 'dlg-1',
        type: 'dialog',
        open: false,
        showModal: showModalSpy,
        close: closeSpy,
        focus: vi.fn(),
        contains: () => false,
        querySelector: () => null,
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        removeAttribute: (k: string) => attrs.delete(k),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })
    const fakeEl: any = makeFakeDialog()
    const noop = () => {}
    Object.defineProperty(globalThis, 'document', {
      value: {
        activeElement: null,
        body: {},
        documentElement: { classList: { add: noop, remove: noop } },
        querySelectorAll: (sel: string) =>
          sel === 'dialog[open]'
            ? openDialogs
            : sel === 'dialog[open][data-sheet-leaving="true"]'
              ? openDialogs.filter(() => attrs.get('data-sheet-leaving') === 'true')
              : [],
        querySelector: () => openDialogs[0] ?? null,
      },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'window', {
      value: { addEventListener: noop, removeEventListener: noop },
      configurable: true,
    })
    const { createApp } = createRenderer<any, any>({
      patchProp: noop,
      insert: noop,
      remove: noop,
      createElement: (t) => ({ type: t, children: [] }),
      createText: (text) => ({ text }),
      createComment: (text) => ({ text }),
      setText: noop,
      setElementText: noop,
      parentNode: () => null,
      nextSibling: () => null,
    })
    const open = ref(true)
    let sheetState: any
    const app = createApp({ render: () => h(Sheet, { title: 'Test', open: open.value }) })
    app.provide(ssrContextKey, { modules: new Set() })
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === Sheet) sheetState = internal.setupState
      },
    })
    app.mount({ type: 'root', children: [] })
    sheetState.dialog = fakeEl
    await nextTick()
    expect(showModalSpy).toHaveBeenCalledTimes(1)
    expect(openDialogs.length).toBe(1)

    // Simulate rapid reopen on an already-open dialog (leave cancelled before @after-leave)
    open.value = false
    await nextTick()
    sheetState.dialog = undefined
    await nextTick()
    open.value = true
    await nextTick()
    sheetState.dialog = fakeEl
    await nextTick()
    expect(showModalSpy).toHaveBeenCalledTimes(1)
    expect(openDialogs.length).toBeLessThanOrEqual(1)

    sheetState.releaseDialog(fakeEl)
    expect(openDialogs.length).toBe(0)
    app.unmount()
    Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true })
    Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true })
    Object.defineProperty(globalThis, 'HTMLElement', { value: prevHtmlEl, configurable: true })
    Object.defineProperty(globalThis, 'HTMLDialogElement', { value: prevDialogEl, configurable: true })
  })
})

describe('Ticket #54: double-click busy guards & error handling', () => {
  it('TasksView.startFree guards with busy before await waitForDialogClose', async () => {
    const { state, unmount } = mountLive(TasksView)
    try {
      state.openFree()
      mocks.deferWaitClose = true
      const p1 = state.startFree()
      expect(state.busy).toBe(true)
      const p2 = state.startFree()
      releaseWaitClose()
      await Promise.all([p1, p2])
      expect(mocks.app.start).toHaveBeenCalledTimes(1)
    } finally {
      unmount()
    }
  })

  it('FocusView.quickStartItem, backHome, and rest guard with busy before first await', async () => {
    const { state, unmount } = mountLive(FocusView)
    try {
      mocks.deferWaitClose = true
      const q1 = state.quickStartItem(mocks.app.items[0])
      const q2 = state.quickStartItem(mocks.app.items[0])
      releaseWaitClose()
      await Promise.all([q1, q2])
      expect(mocks.app.selectStandbyItem).toHaveBeenCalledTimes(1)
      expect(mocks.app.start).toHaveBeenCalledTimes(1)

      mocks.app.lastResult = {
        id: 'rec-1',
        itemId: null,
        themeId: null,
        title: '自由专注',
        themeName: '自由专注',
        color: '#222',
        mode: 'countdown',
        targetMs: 1500000,
        startedAt: 1,
        endedAt: 1500001,
        durationMs: 1500000,
        pausedMs: 0,
        status: 'completed',
        note: '',
        timeZone: 'UTC',
      }
      state.noteDraft = 'updated note'
      let resolveSave!: () => void
      mocks.app.updateRecordNote = vi.fn(() => new Promise<void>((r) => { resolveSave = r }))
      const b1 = state.backHome()
      const b2 = state.backHome()
      resolveSave()
      await Promise.all([b1, b2])
      expect(mocks.app.updateRecordNote).toHaveBeenCalledTimes(1)
      expect(mocks.app.dismissResult).toHaveBeenCalledTimes(1)

      let resolveRestNote!: () => void
      state.noteDraft = 'rest note'
      mocks.app.updateRecordNote = vi.fn(() => new Promise<void>((r) => { resolveRestNote = r }))
      const r1 = state.rest()
      const r2 = state.rest()
      resolveRestNote()
      await Promise.all([r1, r2])
      expect(mocks.app.updateRecordNote).toHaveBeenCalledTimes(1)
      expect(mocks.app.startRest).toHaveBeenCalledTimes(1)
    } finally {
      unmount()
    }
  })

  it('LockView.prepare and save guard against double-clicks before first await', async () => {
    const { state, unmount } = mountLive(LockView)
    try {
      await state.refresh()
      let resolveStatus!: (v: any) => void
      mocks.protection.mockImplementationOnce(
        () => new Promise((r) => { resolveStatus = r }),
      )
      const config = mocks.app.data.lockConfigurations[0]
      const p1 = state.prepare(config)
      const p2 = state.prepare(config)
      resolveStatus({ supported: true, authorized: true, connected: true, active: false, state: 'ready', reason: '', effectiveWhitelist: [] })
      await Promise.all([p1, p2])
      expect(mocks.app.startLock).toHaveBeenCalledTimes(1)

      state.edit(config)
      let resolveMutate!: () => void
      mocks.app.mutate.mockImplementationOnce(() => new Promise<void>((r) => { resolveMutate = r }))
      const s1 = state.save()
      const s2 = state.save()
      resolveMutate()
      await Promise.all([s1, s2])
      expect(mocks.app.mutate).toHaveBeenCalledTimes(1)
    } finally {
      unmount()
    }
  })

  it('SettingsView guards exportBackup and resets input.value on oversized or unreadable fileChanged', async () => {
    const { state, unmount } = mountLive(SettingsView)
    try {
      let resolveExport!: () => void
      mocks.exportFile.mockImplementationOnce(() => new Promise<void>((r) => { resolveExport = r }))
      const e1 = state.exportBackup()
      const e2 = state.exportBackup()
      resolveExport()
      await Promise.all([e1, e2])
      expect(mocks.exportFile).toHaveBeenCalledTimes(1)

      // Oversized file resets input.value
      const bigTarget = { files: [{ size: 21 * 1024 * 1024, text: vi.fn() }], value: 'C:\\fakepath\\big.json' }
      await state.fileChanged({ target: bigTarget } as any)
      expect(mocks.app.notify).toHaveBeenCalledWith('备份文件过大，请检查文件')
      expect(bigTarget.value).toBe('')

      // file.text() error is caught, notified, and input.value is reset
      const badTarget = {
        files: [{ size: 100, text: vi.fn(async () => { throw new Error('读取文件失败') }) }],
        value: 'C:\\fakepath\\bad.json',
      }
      await state.fileChanged({ target: badTarget } as any)
      expect(mocks.app.notify).toHaveBeenCalledWith('读取文件失败')
      expect(badTarget.value).toBe('')
    } finally {
      unmount()
    }
  })

  it('StatisticsView.confirmRemove guards concurrent calls and notifies on error', async () => {
    const { state, unmount } = mountLive(StatisticsView)
    try {
      const rec = {
        id: 'r1', itemId: 'i1', themeId: 't1', title: '刷题', themeName: '数学', color: '#ef4e36',
        mode: 'countdown', targetMs: 1500000, startedAt: 1, endedAt: 1500001, durationMs: 1500000,
        pausedMs: 0, status: 'completed', timeZone: 'UTC',
      }
      state.selected = rec
      let rejectDelete!: (err: Error) => void
      mocks.app.deleteRecord.mockImplementationOnce(
        () => new Promise<void>((_res, rej) => { rejectDelete = rej }),
      )
      const d1 = state.confirmRemove(rec)
      const d2 = state.confirmRemove(rec)
      rejectDelete(new Error('删除失败'))
      await Promise.all([d1, d2])
      expect(mocks.app.deleteRecord).toHaveBeenCalledTimes(1)
      expect(mocks.app.notify).toHaveBeenCalledWith('删除失败')
      expect(state.busy).toBe(false)
    } finally {
      unmount()
    }
  })
})

describe('Ticket #54: route hash scroll, toast safe-area CSS, and polling convergence', () => {
  it('ProtectionHelpView scrolls to hash target when reusing the component from /permissions or /recovery to /help#help-keepalive', async () => {
    mocks.route.path = '/permissions'
    mocks.route.hash = ''
    const prevDoc = globalThis.document
    const prevWin = globalThis.window
    const focusSpy = vi.fn()
    const scrollSpy = vi.fn()
    const noop = () => {}
    Object.defineProperty(globalThis, 'document', {
      value: {
        hidden: false,
        activeElement: null,
        body: {},
        documentElement: { classList: { add: noop, remove: noop } },
        addEventListener: noop,
        removeEventListener: noop,
        querySelectorAll: () => [],
        querySelector: () => null,
        getElementById: (id: string) =>
          id === 'help-keepalive' ? { focus: focusSpy, scrollIntoView: scrollSpy } : null,
      },
      configurable: true,
    })
    Object.defineProperty(globalThis, 'window', {
      value: { addEventListener: noop, removeEventListener: noop },
      configurable: true,
    })
    const { createApp } = createRenderer<any, any>({
      patchProp: noop,
      insert: noop,
      remove: noop,
      createElement: (t) => ({ type: t, children: [] }),
      createText: (t) => ({ text: t }),
      createComment: (t) => ({ text: t }),
      setText: noop,
      setElementText: noop,
      parentNode: () => null,
      nextSibling: () => null,
    })
    const app = createApp({ render: () => h(ProtectionHelpView) })
    app.provide(ssrContextKey, { modules: new Set() })
    app.component('RouterLink', defineComponent({ props: { to: String }, setup: (p, ctx) => () => h('a', { href: p.to }, ctx.slots.default?.()) }))
    app.mount({ type: 'root', children: [] })
    await nextTick()
    expect(scrollSpy).not.toHaveBeenCalled()

    // Navigate within reused ProtectionHelpView component to /help#help-keepalive
    mocks.route.path = '/help'
    mocks.route.hash = '#help-keepalive'
    await nextTick()
    await nextTick()
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'start' })

    app.unmount()
    Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true })
    Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true })
  })

  it('App.vue preserves env(safe-area-inset-bottom) in .toast[popover]', () => {
    const appVue = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
    const popoverRule = appVue.match(/\.toast\[popover\]\s*\{[\s\S]*?\}/)?.[0] ?? ''
    expect(popoverRule).toContain('env(safe-area-inset-bottom)')
    expect(popoverRule).not.toContain('110px')
  })

  it('StudyModeSheet only runs 2s polling on live-status views and skips non-applicable checks', async () => {
    vi.useFakeTimers()
    try {
      const open = ref(true)
      const initialView = ref<'home' | 'permissions'>('home')
      const noop = () => {}
      const prevDoc = globalThis.document
      const prevWin = globalThis.window
      Object.defineProperty(globalThis, 'document', {
        value: {
          hidden: false,
          activeElement: null,
          body: {},
          documentElement: { classList: { add: noop, remove: noop } },
          addEventListener: noop,
          removeEventListener: noop,
          querySelectorAll: () => [],
          querySelector: () => null,
        },
        configurable: true,
      })
      Object.defineProperty(globalThis, 'window', {
        value: { addEventListener: noop, removeEventListener: noop },
        configurable: true,
      })
      const { createApp } = createRenderer<any, any>({
        patchProp: noop,
        insert: noop,
        remove: noop,
        createElement: (t) => ({ type: t, children: [] }),
        createText: (t) => ({ text: t }),
        createComment: (t) => ({ text: t }),
        setText: noop,
        setElementText: noop,
        parentNode: () => null,
        nextSibling: () => null,
      })
      let sheetState: any
      const app = createApp({
        render: () => h(StudyModeSheet, { open: open.value, initialView: initialView.value }),
      })
      app.provide(ssrContextKey, { modules: new Set() })
      app.mixin({
        created() {
          const internal = (this as any).$
          if (internal?.type === StudyModeSheet) sheetState = internal.setupState
        },
      })
      app.mount({ type: 'root', children: [] })
      await nextTick()
      const initialCalls = mocks.protection.mock.calls.length
      expect(initialCalls).toBe(1)

      // Sitting on 'home' must NOT poll every 2s
      await vi.advanceTimersByTimeAsync(6500)
      expect(mocks.protection.mock.calls.length).toBe(1)

      // Switching to 'permissions' refreshes once and starts live polling
      sheetState.view = 'permissions'
      await nextTick()
      const afterSwitch = mocks.protection.mock.calls.length
      expect(afterSwitch).toBeGreaterThan(1)
      await vi.advanceTimersByTimeAsync(2200)
      expect(mocks.protection.mock.calls.length).toBeGreaterThan(afterSwitch)

      app.unmount()
      Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true })
      Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true })
    } finally {
      vi.useRealTimers()
    }
  })

  it('LockView stops 2s polling when idle or during active lock session', async () => {
    vi.useFakeTimers()
    try {
      const { state, unmount } = mountLive(LockView)
      try {
        await nextTick()
        const initialCalls = mocks.protection.mock.calls.length
        await vi.advanceTimersByTimeAsync(6500)
        expect(mocks.protection.mock.calls.length).toBe(initialCalls)

        // When starting sheet is open for pending authorization, live polling runs
        state.starting = mocks.app.data.lockConfigurations[0]
        await nextTick()
        await vi.advanceTimersByTimeAsync(2200)
        expect(mocks.protection.mock.calls.length).toBeGreaterThan(initialCalls)
      } finally {
        unmount()
      }
    } finally {
      vi.useRealTimers()
    }
  })
})
