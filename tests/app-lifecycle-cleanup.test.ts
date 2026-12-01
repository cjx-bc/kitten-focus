import { createRenderer, h, reactive, ssrContextKey } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { emptyData } from '../src/domain/model'

const mocks = vi.hoisted(() => ({
  appStateListeners: [] as Array<(s: { isActive: boolean }) => void>,
  appStateRemove: vi.fn(async () => {}),
  backButtonRemove: vi.fn(async () => {}),
  overlayStop: vi.fn(),
  updatesStatus: vi.fn(),
  updatesCheck: vi.fn(),
  appInit: vi.fn(async () => {}),
  appTick: vi.fn(async () => {}),
  appDispose: vi.fn(),
  routerReplace: vi.fn(async () => {}),
  routerIsReady: vi.fn(async () => {}),
  docListeners: new Map<string, Set<() => void>>(),
  winListeners: new Map<string, Set<() => void>>(),
}))

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async (event: string, cb: (s: { isActive: boolean }) => void) => {
      if (event === 'appStateChange') {
        mocks.appStateListeners.push(cb)
        return { remove: mocks.appStateRemove }
      }
      return { remove: mocks.backButtonRemove }
    }),
    minimizeApp: vi.fn(async () => {}),
  },
}))

vi.mock('vue-router', () => ({
  useRoute: () => reactive({ path: '/focus' }),
  useRouter: () => ({
    replace: mocks.routerReplace,
    push: vi.fn(async () => {}),
    isReady: mocks.routerIsReady,
  }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  RouterView: { template: '<div />' },
}))

vi.mock('../src/platform/bridge', () => ({
  native: true,
  consumeFocusReturn: vi.fn(async () => false),
  consumeLockReturn: vi.fn(async () => false),
  consumeRecoveryReturn: vi.fn(async () => false),
  resolveMainEntry: vi.fn(async (p: string) => p),
  onNativeOverlayEvent: vi.fn(async () => mocks.overlayStop),
  syncFocusOverlayState: vi.fn(async () => {}),
}))

vi.mock('../src/platform/splash', () => ({
  notifyNativeSplashReady: vi.fn(),
}))

vi.mock('../src/platform/wakeLock', () => ({
  createWebWakeLockController: () => ({
    sync: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  }),
}))

vi.mock('../src/platform/updates', () => ({
  initialUpdateState: () => ({
    currentVersion: '0.3.2',
    currentCode: 20,
    release: null,
    downloadRelease: null,
    checkedAt: 0,
    checkError: '',
    phase: 'idle',
    received: 0,
    total: 0,
    message: '',
    metered: false,
    canInstall: false,
  }),
  updatesDriver: {
    status: (...args: unknown[]) => mocks.updatesStatus(...args),
    check: (...args: unknown[]) => mocks.updatesCheck(...args),
  },
}))

vi.mock('../src/stores/app', () => ({
  useApp: () =>
    reactive({
      data: emptyData(),
      focus: { session: null, elapsedMs: 0 },
      rest: { session: null, remainingMs: 0 },
      lock: { session: null, remainingMs: 0, records: [] },
      ready: true,
      error: '',
      toast: '',
      lastResult: undefined,
      strictConfirmation: null,
      sheetCloseSignal: 0,
      init: mocks.appInit,
      tick: mocks.appTick,
      dispose: mocks.appDispose,
      notify: vi.fn(),
      dismissResult: vi.fn(),
      confirmStrictStart: vi.fn(),
      requestCloseSheets: vi.fn(),
      syncStoredWhiteNoise: vi.fn(async () => {}),
      pauseWhiteNoiseForNoisy: vi.fn(),
      clearWhiteNoiseNoisyPause: vi.fn(),
    }),
}))

function mountApp(AppComponent: any) {
  const noop = () => {}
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
  const app = createApp({ render: () => h(AppComponent) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.component('RouterLink', { props: ['to'], template: '<a />' })
  app.component('RouterView', { template: '<div />' })
  app.mount({ type: 'root', children: [] })
  return () => app.unmount()
}

describe('App.vue foreground update dedup and listener/timer cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    setActivePinia(createPinia())
    mocks.appStateListeners.length = 0
    mocks.docListeners.clear()
    mocks.winListeners.clear()
    const baseUpdate = {
      currentVersion: '0.3.2',
      currentCode: 20,
      release: null,
      downloadRelease: null,
      checkedAt: 100,
      checkError: '',
      phase: 'idle',
      received: 0,
      total: 0,
      message: '',
      metered: false,
      canInstall: false,
    }
    mocks.updatesStatus.mockResolvedValue(baseUpdate)
    mocks.updatesCheck.mockResolvedValue(baseUpdate)
    vi.stubGlobal('window', {
      addEventListener: vi.fn((type: string, cb: () => void) => {
        const set = mocks.winListeners.get(type) ?? new Set()
        set.add(cb)
        mocks.winListeners.set(type, set)
      }),
      removeEventListener: vi.fn((type: string, cb: () => void) => {
        mocks.winListeners.get(type)?.delete(cb)
      }),
      dispatchEvent: vi.fn(),
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval,
    })
    vi.stubGlobal('document', {
      hidden: false,
      addEventListener: vi.fn((type: string, cb: () => void) => {
        const set = mocks.docListeners.get(type) ?? new Set()
        set.add(cb)
        mocks.docListeners.set(type, set)
      }),
      removeEventListener: vi.fn((type: string, cb: () => void) => {
        mocks.docListeners.get(type)?.delete(cb)
      }),
      querySelectorAll: () => [],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('deduplicates appStateChange and visibilitychange foreground checks and cleans up listeners on unmount', async () => {
    const { default: App } = await import('../src/App.vue')
    const unmount = mountApp(App)

    await vi.waitFor(() => expect(mocks.appStateListeners.length).toBe(1))
    await vi.waitFor(() => expect(mocks.updatesCheck).toHaveBeenCalledTimes(1))

    // Advance past startup cooldown, then simulate both appStateChange and visibilitychange on foreground return
    await vi.advanceTimersByTimeAsync(3000)
    mocks.updatesStatus.mockClear()
    mocks.updatesCheck.mockClear()

    mocks.appStateListeners[0]!({ isActive: true })
    await vi.advanceTimersByTimeAsync(10)
    for (const cb of mocks.docListeners.get('visibilitychange') ?? []) cb()
    await vi.advanceTimersByTimeAsync(10)

    expect(mocks.updatesStatus).toHaveBeenCalledTimes(1)
    expect(mocks.updatesCheck).toHaveBeenCalledTimes(1)

    unmount()
    expect(mocks.overlayStop).toHaveBeenCalledTimes(1)
    expect(mocks.appStateRemove).toHaveBeenCalledTimes(1)
    expect(mocks.backButtonRemove).toHaveBeenCalledTimes(1)
    expect(mocks.appDispose).toHaveBeenCalledTimes(1)
    expect(mocks.docListeners.get('visibilitychange')?.size ?? 0).toBe(0)
  })
})
