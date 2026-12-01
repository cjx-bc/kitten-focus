import { createSSRApp, h, reactive } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import { recordTouchesRange, statistics, yearlyHeatmap } from '../src/domain/statistics'
import type { FocusRecord } from '../src/domain/model'

const mockStore = vi.hoisted(() => ({
  app: null as any,
}))

vi.mock('../src/stores/app', () => ({ useApp: () => mockStore.app }))

import StatisticsView from '../src/views/StatisticsView.vue'

function makeRecord(overrides: Partial<FocusRecord> & { startIso: string; endIso: string }): FocusRecord {
  const { startIso, endIso, ...rest } = overrides
  const startedAt = Date.parse(startIso)
  const endedAt = Date.parse(endIso)
  return {
    id: `rec-${startedAt}`,
    itemId: 'i1',
    themeId: 't1',
    title: '高数刷题',
    themeName: '数学',
    color: '#ef4e36',
    mode: 'countdown',
    targetMs: 25 * 60_000,
    startedAt,
    endedAt,
    timeZone: 'UTC',
    durationMs: endedAt - startedAt,
    pausedMs: 0,
    segments: [{ start: startedAt, end: endedAt }],
    status: 'completed',
    ...rest,
  }
}

describe('statistics v2 (earlyCount, count aggregation, midnight consistency, yearlyHeatmap)', () => {
  it('counts earlyCount, dailyCounts, hourCounts, and category counts consistently with midnight timezone splits', () => {
    const completedDay1 = makeRecord({
      id: 'c1',
      startIso: '2026-11-14T23:50:00+08:00',
      endIso: '2026-11-15T00:20:00+08:00',
      timeZone: 'Asia/Shanghai',
      itemId: 'i1',
      themeId: 't1',
      title: '跨零点高数',
      themeName: '数学',
      status: 'completed',
    })
    const earlyDay1 = makeRecord({
      id: 'e1',
      startIso: '2026-11-14T09:00:00+08:00',
      endIso: '2026-11-14T09:10:00+08:00',
      timeZone: 'Asia/Shanghai',
      itemId: 'i2',
      themeId: 't2',
      title: '背单词',
      themeName: '英语',
      color: '#698caa',
      status: 'early',
    })
    const interruptedDay2 = makeRecord({
      id: 'int2',
      startIso: '2026-11-15T14:00:00+08:00',
      endIso: '2026-11-15T14:05:00+08:00',
      timeZone: 'Asia/Shanghai',
      itemId: null,
      themeId: null,
      title: '自由专注',
      themeName: '自由专注',
      color: '#222222',
      status: 'interrupted',
    })

    const records = [completedDay1, earlyDay1, interruptedDay2]

    // Day 1: 2 started sessions (1 completed spanning midnight -> 10m on Day1, 1 early -> 10m on Day1)
    const day1 = statistics(records, '2026-11-14', '2026-11-14', 'theme')
    expect(day1.totalMs).toBe(20 * 60_000)
    expect(day1.count).toBe(2)
    expect(day1.earlyCount).toBe(1)
    expect(day1.dailyCounts).toEqual([['2026-11-14', 2]])
    expect(day1.hourCounts[9]).toBe(1)
    expect(day1.hourCounts[23]).toBe(1)
    expect(day1.hourCounts[0]).toBe(0)
    expect(day1.categories).toEqual([
      { id: 't1', name: '数学', color: '#ef4e36', ms: 10 * 60_000, count: 1 },
      { id: 't2', name: '英语', color: '#698caa', ms: 10 * 60_000, count: 1 },
    ])

    // Day 2: 20m spillover from completedDay1 (count 0 for t1!) + 5m interruptedDay2 (count 1 for free)
    const day2 = statistics(records, '2026-11-15', '2026-11-15', 'theme')
    expect(day2.totalMs).toBe(25 * 60_000)
    expect(day2.count).toBe(1)
    expect(day2.earlyCount).toBe(0)
    expect(day2.dailyCounts).toEqual([['2026-11-15', 1]])
    expect(day2.hourCounts[14]).toBe(1)
    expect(day2.categories).toEqual([
      { id: 't1', name: '数学', color: '#ef4e36', ms: 20 * 60_000, count: 0 },
      { id: 'free', name: '自由专注', color: '#222222', ms: 5 * 60_000, count: 1 },
    ])

    // Item grouping across full 2-day window
    const twoDaysByItem = statistics(records, '2026-11-14', '2026-11-15', 'item')
    expect(twoDaysByItem.count).toBe(3)
    expect(twoDaysByItem.earlyCount).toBe(1)
    expect(twoDaysByItem.dailyCounts).toEqual([
      ['2026-11-14', 2],
      ['2026-11-15', 1],
    ])
    expect(twoDaysByItem.categories).toEqual([
      { id: 'i1', name: '跨零点高数', color: '#ef4e36', ms: 30 * 60_000, count: 1 },
      { id: 'i2', name: '背单词', color: '#698caa', ms: 10 * 60_000, count: 1 },
      { id: 'free', name: '自由专注', color: '#222222', ms: 5 * 60_000, count: 1 },
    ])
  })

  it('builds a 365-day yearlyHeatmap ending on anchorDate with intensity levels 0..4', () => {
    const rLow = makeRecord({
      id: 'y-low',
      startIso: '2026-11-25T10:00:00Z',
      endIso: '2026-11-25T10:15:00Z', // 15m
    })
    const rMid = makeRecord({
      id: 'y-mid',
      startIso: '2026-11-26T10:00:00Z',
      endIso: '2026-11-26T10:50:00Z', // 50m
    })
    const rPeak1 = makeRecord({
      id: 'y-peak-1',
      startIso: '2026-11-27T09:00:00Z',
      endIso: '2026-11-27T10:00:00Z', // 60m
    })
    const rPeak2 = makeRecord({
      id: 'y-peak-2',
      startIso: '2026-11-27T15:00:00Z',
      endIso: '2026-11-27T16:00:00Z', // +60m = 120m total, count 2
    })
    const rTooOld = makeRecord({
      id: 'y-old',
      startIso: '2025-11-27T10:00:00Z',
      endIso: '2025-11-27T11:00:00Z', // 366 days before 2026-11-27 -> excluded
    })

    const map = yearlyHeatmap([rLow, rMid, rPeak1, rPeak2, rTooOld], '2026-11-27')
    expect(map.from).toBe('2025-11-28')
    expect(map.to).toBe('2026-11-27')
    expect(map.days).toHaveLength(365)
    expect(map.days[0]?.date).toBe('2025-11-28')
    expect(map.days[364]?.date).toBe('2026-11-27')
    expect(map.maxMs).toBe(120 * 60_000)
    expect(map.maxCount).toBe(2)

    const emptyDay = map.days.find((d) => d.date === '2026-11-24')
    const lowDay = map.days.find((d) => d.date === '2026-11-25')
    const midDay = map.days.find((d) => d.date === '2026-11-26')
    const peakDay = map.days.find((d) => d.date === '2026-11-27')

    expect(emptyDay).toEqual({ date: '2026-11-24', ms: 0, count: 0, level: 0 })
    expect(lowDay).toEqual({ date: '2026-11-25', ms: 15 * 60_000, count: 1, level: 1 })
    expect(midDay).toEqual({ date: '2026-11-26', ms: 50 * 60_000, count: 1, level: 2 })
    expect(peakDay).toEqual({ date: '2026-11-27', ms: 120 * 60_000, count: 2, level: 4 })

    // Count metric mode scales intensity by session count
    const countMap = yearlyHeatmap([rLow, rMid, rPeak1, rPeak2], '2026-11-27', 'count')
    expect(countMap.days.find((d) => d.date === '2026-11-25')?.level).toBe(2) // 1 / 2 = 0.5 -> level 2
    expect(countMap.days.find((d) => d.date === '2026-11-27')?.level).toBe(4) // 2 / 2 = 1.0 -> level 4
  })

  it('handles empty records cleanly in yearlyHeatmap', () => {
    const map = yearlyHeatmap([], '2026-11-27')
    expect(map.days).toHaveLength(365)
    expect(map.maxMs).toBe(0)
    expect(map.maxCount).toBe(0)
    expect(map.days.every((d) => d.ms === 0 && d.count === 0 && d.level === 0)).toBe(true)
  })

  it('includes Jan 1 on leap-year Dec 31 yearlyHeatmap and excludes manual records from counts', () => {
    const jan1 = makeRecord({
      id: 'leap-jan1',
      startIso: '2024-01-01T09:00:00+08:00',
      endIso: '2024-01-01T09:30:00+08:00',
      timeZone: 'Asia/Shanghai',
    })
    const manualOnly = makeRecord({
      id: 'manual-feb2',
      startIso: '2024-02-02T10:00:00+08:00',
      endIso: '2024-02-02T11:00:00+08:00',
      timeZone: 'Asia/Shanghai',
      source: 'manual',
    })

    const leapDur = yearlyHeatmap([jan1, manualOnly], '2024-12-31', 'duration')
    expect(leapDur.from).toBe('2024-01-01')
    expect(leapDur.to).toBe('2024-12-31')
    expect(leapDur.days).toHaveLength(366)
    expect(leapDur.days[0]).toMatchObject({ date: '2024-01-01', ms: 30 * 60_000, count: 1 })
    expect(leapDur.days.find((d) => d.date === '2024-02-02')).toMatchObject({ ms: 60 * 60_000, count: 0 })

    const leapCount = yearlyHeatmap([jan1, manualOnly], '2024-12-31', 'count')
    expect(leapCount.days.find((d) => d.date === '2024-02-02')?.level).toBe(0)

    const stat = statistics([jan1, manualOnly], '2024-01-01', '2024-12-31')
    expect(stat.totalMs).toBe(90 * 60_000)
    expect(stat.count).toBe(1)
    expect(stat.averageMs).toBe(30 * 60_000)
    expect(stat.categories[0]).toMatchObject({ ms: 90 * 60_000, count: 1 })
  })
})

describe('StatisticsView Warm Ink charts, header mean label, and heatmap palette', () => {
  async function mountStatsSSR(records: FocusRecord[], configure?: (state: any) => void) {
    mockStore.app = reactive({
      data: {
        records,
      },
      deleteRecord: vi.fn(async () => {}),
      notify: vi.fn(),
    })
    let setupState: any
    const app = createSSRApp({
      render: () => h(StatisticsView),
    })
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === StatisticsView) {
          setupState = internal.setupState
          configure?.(setupState)
        }
      },
    })
    const html = await renderToString(app)
    return { html, state: setupState }
  }

  it('constrains distribution donut and legend dots to the Warm Ink palette with #FFFFFF ring borders', async () => {
    const themeSpecs = [
      { id: 't1', name: '数学', color: '#ef4e36', mins: 60 },
      { id: 't2', name: '英语', color: '#3b82f6', mins: 50 },
      { id: 't3', name: '物理', color: '#10b981', mins: 40 },
      { id: 't4', name: '化学', color: '#f59e0b', mins: 30 },
      { id: 't5', name: '历史', color: '#8b5cf6', mins: 20 },
      { id: 't6', name: '地理', color: '#ec4899', mins: 10 },
    ]
    const records = themeSpecs.map((spec, idx) => {
      const startIso = `2026-11-28T0${idx + 1}:00:00Z`
      const endIso = new Date(Date.parse(startIso) + spec.mins * 60_000).toISOString()
      return makeRecord({
        id: `donut-${idx}`,
        themeId: spec.id,
        themeName: spec.name,
        title: `${spec.name}练习`,
        color: spec.color,
        startIso,
        endIso,
      })
    })

    const { html, state } = await mountStatsSSR(records, (s) => {
      s.period = 'day'
      s.anchor = '2026-11-28'
    })

    const pieSeries = state.pieOption.series[0]
    expect(pieSeries.itemStyle.borderColor).toBe('#FFFFFF')
    expect(pieSeries.data.map((d: any) => d.itemStyle.color)).toEqual([
      '#1E1D1B',
      '#5E5A53',
      '#9B958B',
      '#CFC9BE',
      '#E84D38',
      '#1E1D1B',
    ])

    // Legend dots in HTML must use the same constrained Warm Ink colors, never raw theme hexes
    expect(html).not.toContain('#3b82f6')
    expect(html).not.toContain('#10b981')
    expect(html).not.toContain('#f59e0b')
    expect(html).toContain('background:#1E1D1B')
    expect(html).toContain('background:#5E5A53')
    expect(html).toContain('background:#9B958B')
    expect(html).toContain('background:#CFC9BE')
    expect(html).toContain('background:#E84D38')
  })

  it('hides markLine plot label to avoid animal-head overlap and renders Warm Ink trend & hour options', async () => {
    const records = [
      makeRecord({
        id: 'h-low',
        startIso: '2026-11-28T08:00:00Z',
        endIso: '2026-11-28T08:10:00Z', // 10m < mean (36.7m)
      }),
      makeRecord({
        id: 'h-mid',
        startIso: '2026-11-28T10:00:00Z',
        endIso: '2026-11-28T10:40:00Z', // 40m >= mean
      }),
      makeRecord({
        id: 'h-peak',
        startIso: '2026-11-28T14:00:00Z',
        endIso: '2026-11-28T15:00:00Z', // 60m == peak
      }),
    ]

    const { html, state } = await mountStatsSSR(records, (s) => {
      s.period = 'day'
      s.anchor = '2026-11-28'
    })

    const trendBar = state.trendOption.series[0]
    expect(trendBar.markLine.label.show).toBe(false)
    expect(trendBar.markLine.lineStyle.color).toBe('rgba(30, 29, 27, 0.25)')
    expect(trendBar.data[8].itemStyle.color).toBe('#D6D1C7')
    expect(trendBar.data[10].itemStyle.color).toBe('#1E1D1B')
    expect(trendBar.data[14].itemStyle.color).toBe('#1E1D1B')

    expect(state.trendOption.xAxis.axisLine.lineStyle.color).toBe('rgba(30, 29, 27, 0.1)')
    expect(state.trendOption.xAxis.axisLabel.color).toBe('#6E6A63')
    expect(state.trendOption.yAxis.splitLine.lineStyle.color).toBe('rgba(30, 29, 27, 0.1)')
    expect(state.trendOption.yAxis.axisLabel.color).toBe('#6E6A63')

    // Animal heads custom series uses Warm Ink colors
    const customSeries = state.trendOption.series[1]
    const qualifiedHead = customSeries.renderItem(
      { dataIndex: 10 },
      { value: () => 40, coord: () => [100, 50], size: () => [20, 0] },
    )
    const qualifiedFills = qualifiedHead.children.map((c: any) => c.style.fill)
    expect(qualifiedFills).toContain('#1E1D1B')
    expect(qualifiedFills).toContain('#E84D38')
    expect(qualifiedFills).toContain('#FFFFFF')
    expect(qualifiedFills).not.toContain('#222222')
    expect(qualifiedFills).not.toContain('#EF4E36')

    const restingHead = customSeries.renderItem(
      { dataIndex: 8 },
      { value: () => 10, coord: () => [80, 120], size: () => [20, 0] },
    )
    expect(restingHead.children[0].style.fill).toBe('#D6D1C7')
    expect(restingHead.children[1].style.stroke).toBe('#6E6A63')

    // Header renders non-overlapping mean label and trend-summary retains 非零均值
    expect(html).toContain('trend-mean-label')
    expect(html).toContain('非零均值')

    // Hour bar chart Warm Ink colors
    const hourBar = state.hourOption.series[0]
    expect(hourBar.data[8].itemStyle.color).toBe('#D6D1C7')
    expect(hourBar.data[10].itemStyle.color).toBe('#1E1D1B')
    expect(hourBar.data[14].itemStyle.color).toBe('#E84D38')
    expect(state.hourOption.xAxis.axisLine.lineStyle.color).toBe('rgba(30, 29, 27, 0.1)')
    expect(state.hourOption.xAxis.axisLabel.color).toBe('#6E6A63')
  })

  it('uses Warm Ink 5-level palette and selection strokes in 365-day heatmap', async () => {
    const records = [
      makeRecord({
        id: 'hm-1',
        startIso: '2026-11-28T09:00:00Z',
        endIso: '2026-11-28T10:00:00Z',
      }),
    ]
    const { html, state } = await mountStatsSSR(records, (s) => {
      s.period = 'year'
      s.anchor = '2026-11-28'
    })

    for (const hex of ['#EAE5DC', '#D7CFC4', '#DF9385', '#E84D38', '#1E1D1B']) {
      expect(html).toContain(hex)
    }

    const fills: string[] = []
    const strokes: string[] = []
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(() => fills.push(mockCtx.fillStyle)),
      stroke: vi.fn(() => strokes.push(mockCtx.strokeStyle)),
    }
    state.heatmapCanvas = {
      clientWidth: 320,
      clientHeight: 108,
      width: 0,
      height: 0,
      getContext: () => mockCtx,
    }
    state.drawHeatmap()

    expect(fills).toContain('#EAE5DC')
    expect(strokes).toContain('#1E1D1B')
    expect(strokes).not.toContain('#222222')
  })

  it('filters records in StatisticsView using lightweight range overlap matching statistics() semantics', async () => {
    const midnightSpan = makeRecord({
      id: 'span',
      startIso: '2026-11-14T23:50:00+08:00',
      endIso: '2026-11-15T00:20:00+08:00',
      timeZone: 'Asia/Shanghai',
    })
    const exactMidnightEnd = makeRecord({
      id: 'exact-end',
      startIso: '2026-11-14T22:00:00+08:00',
      endIso: '2026-11-15T00:00:00+08:00',
      timeZone: 'Asia/Shanghai',
    })
    const manualSpillover = makeRecord({
      id: 'manual-span',
      startIso: '2026-11-14T23:52:00+08:00',
      endIso: '2026-11-15T00:10:00+08:00',
      timeZone: 'Asia/Shanghai',
      source: 'manual',
    })
    const zeroSegmentManual = makeRecord({
      id: 'manual-empty',
      startIso: '2026-11-15T09:00:00+08:00',
      endIso: '2026-11-15T09:00:00+08:00',
      timeZone: 'Asia/Shanghai',
      durationMs: 0,
      segments: [],
      source: 'manual',
    })
    const zeroSegmentTimer = makeRecord({
      id: 'timer-empty',
      startIso: '2026-11-15T10:00:00+08:00',
      endIso: '2026-11-15T10:00:00+08:00',
      timeZone: 'Asia/Shanghai',
      durationMs: 0,
      segments: [],
    })

    const allRecords = [midnightSpan, exactMidnightEnd, manualSpillover, zeroSegmentManual, zeroSegmentTimer]
    for (const rec of allRecords) {
      const s = statistics([rec], '2026-11-15', '2026-11-15')
      expect(recordTouchesRange(rec, '2026-11-15', '2026-11-15')).toBe(s.totalMs > 0 || s.count > 0)
    }

    const { state } = await mountStatsSSR(allRecords, (s) => {
      s.period = 'day'
      s.anchor = '2026-11-15'
    })
    expect(state.records.map((r: FocusRecord) => r.id)).toEqual(['timer-empty', 'manual-span', 'span'])
  })
})
