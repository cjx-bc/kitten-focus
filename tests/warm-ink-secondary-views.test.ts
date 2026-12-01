import { createSSRApp, defineComponent, h, reactive, type Component } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPeriods, defaultProtection } from '../src/domain/model'

const mocks = vi.hoisted(() => ({
  app: null as any,
  router: { push: vi.fn(), replace: vi.fn() },
  route: { path: '/tasks', hash: '' },
  protection: vi.fn(),
  updates: {
    state: { currentVersion: '0.3.3', phase: 'idle', received: 0, total: 0, canInstall: false },
    checking: false,
    hasUpdate: false,
    error: '',
    refresh: vi.fn(),
    check: vi.fn(),
  },
}))

vi.mock('/icons/github-mark.png', () => ({ default: '/icons/github-mark.png' }))
vi.mock('../src/stores/app', () => ({ useApp: () => mocks.app }))
vi.mock('../src/stores/updates', () => ({ useUpdates: () => mocks.updates }))
vi.mock('vue-router', () => ({
  useRouter: () => mocks.router,
  useRoute: () => mocks.route,
}))
vi.mock('../src/platform/bridge', () => ({
  native: false,
  permissionStatus: vi.fn(async () => ({
    notifications: false,
    exactAlarms: false,
    batteryOptimizationIgnored: false,
    foregroundServiceActive: false,
  })),
  requestNotifications: vi.fn(),
  openAlarmSettings: vi.fn(),
  openBatteryOptimizationSettings: vi.fn(),
  exportFile: vi.fn(),
  importNativeFile: vi.fn(),
  keepAliveDriver: { guide: vi.fn(async () => null), openSettings: vi.fn() },
  deviceAdminDriver: { status: vi.fn(async () => null), requestActivation: vi.fn(), deactivate: vi.fn() },
  protectionDriver: {
    status: mocks.protection,
    openSettings: vi.fn(),
    recentTasks: vi.fn(async () => ({ supported: false })),
    launcher: vi.fn(async () => ({ supported: false })),
    wallpaper: vi.fn(async () => ({ supported: false })),
    prepareWallpaper: vi.fn(),
    importWallpaperOriginal: vi.fn(),
    apps: vi.fn(async () => []),
  },
}))
vi.mock('../src/platform/dnd', () => ({ dndDriver: { read: vi.fn(async () => ({ supported: false })), openSettings: vi.fn(), restore: vi.fn() } }))
vi.mock('../src/platform/notifications', () => ({ notificationDriver: { read: vi.fn(async () => ({ supported: false })), openSettings: vi.fn(), rebind: vi.fn() } }))
vi.mock('../src/platform/protectionDiagnostics', () => ({
  readProtectionDiagnostics: vi.fn(async () => ({ state: 'off', capabilities: [], identity: '' })),
  protectionStateLabels: { off: '未开启', ready: '已就绪', protecting: '保护中', authorization: '待授权', failed: '保护失效' },
}))

import TasksView from '../src/views/TasksView.vue'
import SettingsView from '../src/views/SettingsView.vue'
import LockView from '../src/views/LockView.vue'
import ProtectionHelpView from '../src/views/ProtectionHelpView.vue'
import StudyModeSheet from '../src/components/StudyModeSheet.vue'
import CalendarView from '../src/views/CalendarView.vue'

async function mountSSR(component: Component, props = {}, onCreated?: (state: any) => void) {
  let setupState: any
  const vnode = h(component, props)
  const app = createSSRApp({ render: () => vnode })
  app.component(
    'RouterLink',
    defineComponent({
      props: { to: String },
      setup: (p, ctx) => () => h('a', { href: p.to }, ctx.slots.default?.()),
    }),
  )
  if (onCreated) {
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === component) {
          setupState = internal.setupState
          onCreated(setupState)
        }
      },
    })
  }
  return { html: await renderToString(app), state: setupState ?? (vnode.component as any)?.setupState }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.protection.mockResolvedValue({
    supported: true,
    authorized: true,
    connected: true,
    active: false,
    state: 'off',
    reason: '',
    effectiveWhitelist: [],
  })
  mocks.app = reactive({
    data: {
      themes: [{ id: 't1', name: '英语', color: '#ef4e36', order: 0, collapsed: false }],
      items: [{ id: 'i1', themeId: 't1', title: '背单词', note: '', mode: 'countdown', minutes: 25, order: 0 }],
      records: [],
      events: [],
      eventExceptions: [],
      semesters: [{ id: 's1', name: '2026秋', startDate: '2026-09-07', weeks: 20, periods: defaultPeriods() }],
      courses: [],
      courseExceptions: [],
      lockConfigurations: [{ id: 'l1', name: '晚自习锁机', minutes: 45, strict: false, whitelist: { source: 'global' } }],
      preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: 's1', protection: defaultProtection() },
    },
    themes: [{ id: 't1', name: '英语', color: '#ef4e36', order: 0, collapsed: false }],
    items: [{ id: 'i1', themeId: 't1', title: '背单词', note: '', mode: 'countdown', minutes: 25, order: 0 }],
    focus: { session: null, elapsedMs: 0 },
    rest: { session: null, remainingMs: 0 },
    lock: { session: null, remainingMs: 0, records: [] },
    petProjection: {
      weeklyFourColorMatrix: () => [],
    },
    start: vi.fn(async () => {}),
    notify: vi.fn(),
    mutate: vi.fn(async () => {}),
  })
})

describe('Warm Ink secondary card views & feature accents', () => {
  it('TasksView renders hand-drawn study-shield.webp in study-capsule and empty-notebook.webp in empty state', async () => {
    const { html: htmlWithTasks } = await mountSSR(TasksView)
    expect(htmlWithTasks).toMatch(/<img(?=[^>]*class="[^"]*study-shield[^"]*")(?=[^>]*aria-hidden="true")[^>]*>/)
    expect(htmlWithTasks).toMatch(/study-shield\.webp|data:image\/webp/)

    mocks.app.themes = []
    mocks.app.items = []
    const { html: htmlEmpty } = await mountSSR(TasksView)
    expect(htmlEmpty).toMatch(/<img(?=[^>]*class="[^"]*empty-notebook-art[^"]*")(?=[^>]*aria-hidden="true")[^>]*>/)
    expect(htmlEmpty).toMatch(/empty-notebook\.webp|data:image\/webp/)
  })

  it('SettingsView renders hand-drawn study-shield.webp and lock-padlock.webp feature accents', async () => {
    mocks.route.path = '/settings'
    const { html } = await mountSSR(SettingsView)
    expect(html).toContain('学霸模式')
    expect(html).toContain('独立锁机')
    expect(html).toMatch(/<img(?=[^>]*class="[^"]*feature-icon[^"]*")(?=[^>]*aria-hidden="true")[^>]*study-shield\.webp/)
    expect(html).toMatch(/<img(?=[^>]*class="[^"]*feature-icon[^"]*")(?=[^>]*aria-hidden="true")[^>]*lock-padlock\.webp/)
  })

  it('LockView renders hand-drawn lock-padlock.webp accent without duplicate header CTA', async () => {
    mocks.route.path = '/lock'
    const { html } = await mountSSR(LockView)
    expect(html).toContain('独立锁机')
    expect(html).not.toContain('aria-label="新建锁机配置"')
    expect(html).toMatch(/<img(?=[^>]*class="[^"]*lock-feature-icon[^"]*")(?=[^>]*aria-hidden="true")[^>]*lock-padlock\.webp/)
  })

  it('ProtectionHelpView renders study-shield.webp accent on /permissions and preserves 4-tab help navigation', async () => {
    mocks.route.path = '/permissions'
    const { html } = await mountSSR(ProtectionHelpView)
    expect(html).toContain('权限与保护状态')
    expect(html).toContain('权限状态')
    expect(html).toContain('离线帮助')
    expect(html).toContain('故障恢复')
    expect(html).toContain('紧急交互')
    expect(html).toMatch(/<img(?=[^>]*class="[^"]*help-feature-icon[^"]*")(?=[^>]*aria-hidden="true")[^>]*study-shield\.webp/)
  })

  it('StudyModeSheet renders hand-drawn study-shield.webp accent in home view without nested dialogs', async () => {
    const { html } = await mountSSR(StudyModeSheet, { open: true, initialView: 'home' })
    expect(html).toContain('应用限制')
    expect(html).toMatch(/<img(?=[^>]*class="[^"]*module-feature-icon[^"]*")(?=[^>]*aria-hidden="true")[^>]*study-shield\.webp/)
  })

  it('CalendarView uses ghost-fail.webp, manual-pencil.webp, and empty-notebook.webp across timeline, schedule, and timetable', async () => {
    mocks.route.path = '/calendar'
    const t0 = Date.parse('2026-11-28T09:00:00Z')
    mocks.app.data.records = [
      {
        id: 'rec-ok',
        itemId: 'i1',
        themeId: 't1',
        title: '背单词',
        themeName: '英语',
        color: '#ef4e36',
        mode: 'countdown',
        targetMs: 25 * 60_000,
        startedAt: t0,
        endedAt: t0 + 25 * 60_000,
        timeZone: 'UTC',
        durationMs: 25 * 60_000,
        pausedMs: 0,
        segments: [{ start: t0, end: t0 + 25 * 60_000 }],
        status: 'completed',
        animalId: 'black-cat',
        skinId: 'default',
        source: 'timer',
      },
      {
        id: 'rec-early',
        itemId: 'i1',
        themeId: 't1',
        title: '阅读理解',
        themeName: '英语',
        color: '#ef4e36',
        mode: 'countdown',
        targetMs: 25 * 60_000,
        startedAt: t0 + 3600_000,
        endedAt: t0 + 3600_000 + 10 * 60_000,
        timeZone: 'UTC',
        durationMs: 10 * 60_000,
        pausedMs: 0,
        segments: [{ start: t0 + 3600_000, end: t0 + 3600_000 + 10 * 60_000 }],
        status: 'early',
        animalId: 'black-cat',
        skinId: 'default',
        source: 'timer',
        failReason: 'manual_giveup',
      },
      {
        id: 'rec-manual',
        itemId: null,
        themeId: null,
        title: '自由专注',
        themeName: '自由专注',
        color: '#222222',
        mode: 'countdown',
        targetMs: 30 * 60_000,
        startedAt: t0 + 7200_000,
        endedAt: t0 + 7200_000 + 30 * 60_000,
        timeZone: 'UTC',
        durationMs: 30 * 60_000,
        pausedMs: 0,
        segments: [{ start: t0 + 7200_000, end: t0 + 7200_000 + 30 * 60_000 }],
        status: 'completed',
        source: 'manual',
      },
    ]

    const { html: timelineHtml } = await mountSSR(CalendarView, {}, (s) => {
      s.day = '2026-11-28'
    })
    expect(timelineHtml).not.toContain('ghost-svg')
    expect(timelineHtml).toMatch(/<img(?=[^>]*data-ghost-icon="true")(?=[^>]*ghost-fail\.webp)[^>]*>/)
    expect(timelineHtml).toMatch(/<img(?=[^>]*class="[^"]*manual-pencil-img[^"]*")(?=[^>]*aria-hidden="true")(?=[^>]*manual-pencil\.webp)[^>]*>/)
    expect(timelineHtml).toContain('手动补录')

    // Empty states across Timeline, Schedule (plan & actual), and Timetable
    mocks.app.data.records = []
    mocks.app.data.preferences.activeSemesterId = null

    const emptyTimeline = (await mountSSR(CalendarView, {}, (s) => {
      s.day = '2026-11-28'
      s.tab = 'timeline'
    })).html
    const emptyPlan = (await mountSSR(CalendarView, {}, (s) => {
      s.day = '2026-11-28'
      s.tab = 'schedule'
      s.view = 'plan'
    })).html
    const emptyActual = (await mountSSR(CalendarView, {}, (s) => {
      s.day = '2026-11-28'
      s.tab = 'schedule'
      s.view = 'actual'
    })).html
    const emptyTimetable = (await mountSSR(CalendarView, {}, (s) => {
      s.day = '2026-11-28'
      s.tab = 'timetable'
    })).html

    for (const html of [emptyTimeline, emptyPlan, emptyActual, emptyTimetable]) {
      expect(html).not.toContain('class="empty-mark"')
      expect(html).toMatch(/<img(?=[^>]*class="[^"]*empty-notebook-art[^"]*")(?=[^>]*aria-hidden="true")(?=[^>]*empty-notebook\.webp)[^>]*>/)
    }
  })
})
