import { createRenderer, createSSRApp, h, nextTick, reactive, ref, ssrContextKey } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultProtection, emptyData } from '../src/domain/model'
import * as calendarDomain from '../src/domain/calendar'

const mocks = vi.hoisted(() => ({
  app: null as any,
  router: { push: vi.fn(), replace: vi.fn() },
  registeredModules: [] as unknown[][],
  chartSetOption: vi.fn(),
  chartResize: vi.fn(),
  chartDispose: vi.fn(),
}))

vi.mock('../src/stores/app', () => ({ useApp: () => mocks.app }))
vi.mock('vue-router', () => ({ useRouter: () => mocks.router }))
vi.mock('echarts/core', () => ({
  init: vi.fn(() => ({
    setOption: mocks.chartSetOption,
    resize: mocks.chartResize,
    dispose: mocks.chartDispose,
  })),
  use: (mods: unknown[]) => {
    mocks.registeredModules.push(mods)
  },
}))
vi.mock('echarts/charts', () => ({
  BarChart: 'BarChart',
  PieChart: 'PieChart',
  LineChart: 'LineChart',
  CustomChart: 'CustomChart',
}))
vi.mock('echarts/components', () => ({
  GridComponent: 'GridComponent',
  TooltipComponent: 'TooltipComponent',
  LegendComponent: 'LegendComponent',
  MarkLineComponent: 'MarkLineComponent',
}))
vi.mock('echarts/renderers', () => ({
  CanvasRenderer: 'CanvasRenderer',
}))

import CalendarView from '../src/views/CalendarView.vue'
import Chart from '../src/components/Chart.vue'

describe('CalendarView pre-indexed lookups and Chart.vue trimmings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.app = reactive({
      data: {
        ...emptyData(),
        themes: [{ id: 't1', name: '数学', color: '#ef4e36', order: 0, collapsed: false }],
        items: [{ id: 'i1', themeId: 't1', title: '高数刷题', note: '', mode: 'countdown', minutes: 25, order: 0 }],
        events: [
          {
            id: 'e-multiday',
            title: '跨天训练营',
            start: '2026-11-23T18:00',
            end: '2026-11-25T10:00',
            allDay: false,
            note: '',
            repeat: 'none',
            weekdays: [],
            until: '',
            itemId: 'i1',
            reminderMinutes: null,
          },
        ],
        preferences: {
          defaultMinutes: 25,
          sound: true,
          vibration: true,
          activeSemesterId: null,
          protection: defaultProtection(),
        },
      },
      themes: [{ id: 't1', name: '数学', color: '#ef4e36', order: 0, collapsed: false }],
      items: [{ id: 'i1', themeId: 't1', title: '高数刷题', note: '', mode: 'countdown', minutes: 25, order: 0 }],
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
    })
  })

  it('computes week-strip presence dots for single-day and multi-day events and renders theme names via map', async () => {
    const occSpy = vi.spyOn(calendarDomain, 'occurrences')

    const vnode = h(CalendarView)
    const app = createSSRApp({ render: () => vnode })
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === CalendarView) {
          internal.setupState.tab = 'schedule'
          internal.setupState.day = '2026-11-23'
        }
      },
    })
    const html = await renderToString(app)

    // 2026-11-23..25 have the multi-day event -> exactly 3 present dots
    expect(html.match(/class="present"/g)).toHaveLength(3)
    // Should NOT call occurrences 7 extra times inside the week-strip v-for (only dayItems + weekOccurrences)
    expect(occSpy.mock.calls.length).toBeLessThanOrEqual(3)

    // Manual/Event select dropdown renders theme · title cleanly
    const vnodeManual = h(CalendarView)
    const appManual = createSSRApp({ render: () => vnodeManual })
    appManual.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === CalendarView) {
          internal.setupState.sheet = 'manual'
        }
      },
    })
    const manualHtml = await renderToString(appManual)
    expect(manualHtml).toContain('数学 · 高数刷题')
    occSpy.mockRestore()
  })

  it('registers only needed ECharts modules and updates chart on option replacement without deep watch', async () => {
    const prevResize = globalThis.ResizeObserver
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    const noop = () => {}
    const { createApp } = createRenderer<any, any>({
      patchProp: noop,
      insert: noop,
      remove: noop,
      createElement: (type) => ({ type, clientWidth: 300, clientHeight: 200, children: [] }),
      createText: (text) => ({ text }),
      createComment: (text) => ({ text }),
      setText: noop,
      setElementText: noop,
      parentNode: () => null,
      nextSibling: () => null,
    })

    const option = ref<Record<string, unknown>>({ series: [{ type: 'bar', data: [1] }] })
    const app = createApp({
      render: () => h(Chart, { option: option.value, label: '测试图' }),
    })
    app.provide(ssrContextKey, { modules: new Set() })
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === Chart) {
          internal.setupState.element = { clientWidth: 300, clientHeight: 200 }
        }
      },
    })
    app.mount({ type: 'root', children: [] })

    expect(mocks.registeredModules).toHaveLength(1)
    const registered = mocks.registeredModules[0]!
    expect(registered).not.toContain('LineChart')
    expect(registered).not.toContain('LegendComponent')
    expect(registered).toContain('BarChart')
    expect(registered).toContain('PieChart')
    expect(registered).toContain('CustomChart')

    expect(mocks.chartSetOption).toHaveBeenCalledTimes(1)
    // In-place nested mutation does not re-trigger setOption when shallow watch is used
    ;(option.value.series as Array<{ data: number[] }>)[0]!.data.push(2)
    await nextTick()
    expect(mocks.chartSetOption).toHaveBeenCalledTimes(1)

    // Replacing option object updates chart
    option.value = { series: [{ type: 'bar', data: [1, 2] }] }
    await nextTick()
    expect(mocks.chartSetOption).toHaveBeenCalledTimes(2)

    app.unmount()
    expect(mocks.chartDispose).toHaveBeenCalledTimes(1)
    vi.stubGlobal('ResizeObserver', prevResize)
  })
})
