import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FocusRecord } from '../src/domain/model'
import { projectPetDomain } from '../src/domain/pet'

function makeFocusRecord(overrides: Partial<FocusRecord> & { id: string }): FocusRecord {
  const startedAt = overrides.startedAt ?? Date.parse('2026-11-23T09:00:00+08:00')
  const durationMs = overrides.durationMs ?? 25 * 60_000
  const endedAt = overrides.endedAt ?? startedAt + durationMs
  return {
    itemId: null,
    themeId: null,
    title: '高数刷题',
    themeName: '高数',
    color: '#ef4e36',
    mode: 'countdown',
    targetMs: durationMs,
    startedAt,
    endedAt,
    timeZone: 'Asia/Shanghai',
    durationMs,
    pausedMs: 0,
    segments: [{ start: startedAt, end: endedAt }],
    status: 'completed',
    ...overrides,
  }
}

describe('exportPngFile', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('triggers a Blob image/png download link on web', async () => {
    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => false },
      registerPlugin: vi.fn(() => ({})),
    }))

    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:farm-png-1')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    const click = vi.fn()
    const anchor = { href: '', download: '', click }
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => {
        if (tag === 'a') return anchor
        throw new Error(`Unexpected tag ${tag}`)
      }),
    })

    const { exportPngFile } = await import('../src/platform/exportPng')
    // 1x1 transparent PNG base64
    const dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
    await exportPngFile(dataUrl, '一周农场-2026-11-23.png')

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blobArg = (createObjectURL.mock.calls[0] as unknown[] | undefined)?.[0] as Blob
    expect(blobArg).toBeInstanceOf(Blob)
    expect(blobArg.type).toBe('image/png')
    expect(anchor.href).toBe('blob:farm-png-1')
    expect(anchor.download).toBe('一周农场-2026-11-23.png')
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('invokes CatFocus.exportBase64File with raw base64 and image/png on native Android', async () => {
    const exportBase64File = vi.fn(async () => {})
    const registerPlugin = vi.fn(() => ({ exportBase64File }))
    vi.doMock('@capacitor/core', () => ({
      Capacitor: { isNativePlatform: () => true },
      registerPlugin,
    }))

    const { exportPngFile } = await import('../src/platform/exportPng')
    const rawBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
    await exportPngFile(`data:image/png;base64,${rawBase64}`, '一周农场-2026-11-23.png')

    expect(registerPlugin).toHaveBeenCalledWith('CatFocus')
    expect(exportBase64File).toHaveBeenCalledTimes(1)
    expect(exportBase64File).toHaveBeenCalledWith({
      base64: rawBase64,
      name: '一周农场-2026-11-23.png',
      mimeType: 'image/png',
    })
  })
})

describe('layoutFarmHillside', () => {
  it('deterministically scatters up to 36 instances within 8..92% x and 38..82% y with depth scale, zIndex, flipX, and repulsion', async () => {
    const { layoutFarmHillside } = await import('../src/domain/farmLayout')
    expect(layoutFarmHillside([])).toEqual([])

    const mon = Date.parse('2026-11-23T08:00:00+08:00')
    const sample = Array.from({ length: 40 }, (_, i) => ({
      id: `rec-${Math.floor(i / 4)}#${i % 4}`,
      recordId: `rec-${Math.floor(i / 4)}`,
      animalId: (i % 2 === 0 ? 'black-cat' : 'yellow-chick') as 'black-cat' | 'yellow-chick',
      skinId: i % 2 === 0 ? 'cow' : 'chestnut',
      title: `任务-${i}`,
      startedAt: mon + i * 60_000,
      durationMs: 25 * 60_000,
      indexInRecord: i % 4,
    }))

    const first = layoutFarmHillside(sample)
    const second = layoutFarmHillside(sample)

    expect(first).toHaveLength(36)
    expect(first).toEqual(second)
    expect(first.map((p) => p.instance.id)).toEqual(sample.slice(0, 36).map((s) => s.id))

    const flips = new Set<boolean>()
    for (const p of first) {
      expect(p.xPercent).toBeGreaterThanOrEqual(8)
      expect(p.xPercent).toBeLessThanOrEqual(92)
      expect(p.yPercent).toBeGreaterThanOrEqual(38)
      expect(p.yPercent).toBeLessThanOrEqual(82)

      const expectedScale = 0.78 + ((p.yPercent - 38) / (82 - 38)) * (1.15 - 0.78)
      expect(p.scale).toBeGreaterThanOrEqual(0.78)
      expect(p.scale).toBeLessThanOrEqual(1.15)
      expect(Math.abs(p.scale - expectedScale)).toBeLessThan(0.002)

      expect(p.breatheDurationSec).toBeGreaterThanOrEqual(3)
      expect(p.breatheDurationSec).toBeLessThanOrEqual(4.5)
      expect(p.breatheDelaySec).toBeLessThanOrEqual(0)
      expect(p.breatheDelaySec).toBeGreaterThanOrEqual(-p.breatheDurationSec)
      flips.add(p.flipX)
    }

    // Both left and right facing directions appear across 36 varied IDs
    expect(flips.size).toBe(2)

    // zIndex strictly respects yPercent ordering (farther animals behind nearer animals)
    for (let i = 0; i < first.length; i++) {
      for (let j = 0; j < first.length; j++) {
        if (first[i]!.yPercent < first[j]!.yPercent) {
          expect(first[i]!.zIndex).toBeLessThan(first[j]!.zIndex)
        }
      }
    }

    // Repulsion maintains reasonable separation even across 36 animals
    let minPairDist = Infinity
    for (let i = 0; i < first.length; i++) {
      for (let j = i + 1; j < first.length; j++) {
        const dx = first[i]!.xPercent - first[j]!.xPercent
        const dy = (first[i]!.yPercent - first[j]!.yPercent) * (4 / 3)
        minPairDist = Math.min(minPairDist, Math.hypot(dx, dy))
      }
    }
    expect(minPairDist).toBeGreaterThan(6)
  })
})

describe('weekFarmSlice and renderWeeklyFarmCard', () => {
  it('excludes manual backfill and early/interrupted records while capping instances at 36', () => {
    const mon = Date.parse('2026-11-23T08:00:00+08:00')
    const records: FocusRecord[] = []
    // 10 sessions * 100m (4 litter each => 40 raised, 1000m total)
    for (let i = 0; i < 10; i++) {
      records.push(
        makeFocusRecord({
          id: `valid-${i}`,
          startedAt: mon + i * 7_200_000,
          durationMs: 100 * 60_000,
          animalId: i % 2 === 0 ? 'black-cat' : 'yellow-chick',
          skinId: i % 2 === 0 ? 'cow' : 'chestnut',
        }),
      )
    }
    // Manual backfill, early finish, interrupted, and <5m must all be excluded from farm
    records.push(makeFocusRecord({ id: 'manual-1', startedAt: mon + 1000, durationMs: 180 * 60_000, source: 'manual' }))
    records.push(makeFocusRecord({ id: 'early-1', startedAt: mon + 2000, durationMs: 40 * 60_000, status: 'early' }))
    records.push(makeFocusRecord({ id: 'interrupted-1', startedAt: mon + 3000, durationMs: 40 * 60_000, status: 'interrupted' }))
    records.push(makeFocusRecord({ id: 'short-3m', startedAt: mon + 4000, durationMs: 3 * 60_000, status: 'completed' }))

    const proj = projectPetDomain({ records, timeZone: 'Asia/Shanghai', now: mon })
    const slice = proj.weekFarmSlice('2026-11-23')
    expect(slice.weekTotalCount).toBe(40)
    expect(slice.totalDurationMs).toBe(1000 * 60_000)
    expect(slice.instances).toHaveLength(36)
    expect(slice.instances.some((inst) => inst.recordId === 'manual-1' || inst.recordId === 'early-1')).toBe(false)
  })

  it('synthesizes an async Warm Ink weekly check-in PNG in no-image fallback mode and when Image never loads', async () => {
    const { formatWeekRangeLabel, renderWeeklyFarmCard } = await import('../src/domain/farmCard')
    expect(formatWeekRangeLabel('2026-11-23', '2026-11-29')).toBe('11 月 23 日–29 日')
    expect(formatWeekRangeLabel('2026-11-30', '2026-12-06')).toBe('11 月 30 日–12 月 6 日')

    const drawnTexts: string[] = []
    const filledColors: string[] = []
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      clip: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(() => filledColors.push(String(ctx.fillStyle).toUpperCase())),
      stroke: vi.fn(),
      fillRect: vi.fn((_x: number, _y: number, _w: number, _h: number) =>
        filledColors.push(String(ctx.fillStyle).toUpperCase()),
      ),
      fillText: vi.fn((text: string) => drawnTexts.push(String(text))),
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    }
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
      toDataURL: vi.fn(() => 'data:image/png;base64,QUJD'),
    } as unknown as HTMLCanvasElement

    const dataUrl = await renderWeeklyFarmCard(fakeCanvas, {
      weekStartDate: '2026-11-23',
      weekEndDate: '2026-11-29',
      weekTotalCount: 40,
      totalDurationMs: 125 * 60_000,
      instances: [
        {
          id: 'r1#0',
          recordId: 'r1',
          animalId: 'black-cat',
          skinId: 'cow',
          title: '高数刷题',
          startedAt: Date.parse('2026-11-23T09:00:00+08:00'),
          durationMs: 25 * 60_000,
          indexInRecord: 0,
        },
        {
          id: 'r2#0',
          recordId: 'r2',
          animalId: 'yellow-chick',
          skinId: 'chestnut',
          title: '背单词',
          startedAt: Date.parse('2026-11-24T09:00:00+08:00'),
          durationMs: 100 * 60_000,
          indexInRecord: 0,
        },
      ],
    })

    expect(dataUrl).toBe('data:image/png;base64,QUJD')
    expect(fakeCanvas.width).toBe(1080)
    expect(fakeCanvas.height).toBe(1350)
    expect(filledColors).toContain('#FAF8F4')
    expect(filledColors).toContain('#FFFFFF')
    expect(drawnTexts.some((t) => t.includes('11 月 23 日–29 日'))).toBe(true)
    expect(drawnTexts.some((t) => t.includes('40'))).toBe(true)
    expect(drawnTexts.some((t) => t.includes('2小时5分'))).toBe(true)
    expect(ctx.ellipse.mock.calls.length + ctx.arc.mock.calls.length).toBeGreaterThan(0)

    // Also verify jsdom/headless safety when Image exists + drawImage exists, but onload never fires
    class HangingImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      complete = false
      naturalWidth = 0
      src = ''
    }
    vi.stubGlobal('Image', HangingImage)
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 jsdom/25.0' })
    const drawImage = vi.fn()
    const ctxWithDraw = { ...ctx, drawImage }
    const canvasWithDraw = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctxWithDraw),
      toDataURL: vi.fn(() => 'data:image/png;base64,HANG'),
    } as unknown as HTMLCanvasElement

    drawnTexts.length = 0
    const hangUrl = await renderWeeklyFarmCard(canvasWithDraw, {
      weekStartDate: '2026-12-28',
      weekEndDate: '2027-01-03',
      weekTotalCount: 1,
      totalDurationMs: 25 * 60_000,
      instances: [],
    })
    expect(hangUrl).toBe('data:image/png;base64,HANG')
    expect(drawImage).not.toHaveBeenCalled()
    expect(drawnTexts).toContain('2026 年 12 月 28 日–2027 年 1 月 3 日')
    expect(drawnTexts.some((t) => t.includes('2026 年 · 2026 年'))).toBe(false)
    vi.unstubAllGlobals()
  })

  it('composites farm-hill-bg.webp and resolved animal WebP stickers at layoutFarmHillside coordinates when images load', async () => {
    const { renderWeeklyFarmCard } = await import('../src/domain/farmCard')
    const { layoutFarmHillside } = await import('../src/domain/farmLayout')
    const { resolvePetArt } = await import('../src/domain/petArt')

    const loadedSrcs: string[] = []
    class MockLoadedImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      complete = false
      naturalWidth = 384
      private _src = ''
      get src() {
        return this._src
      }
      set src(val: string) {
        this._src = val
        loadedSrcs.push(val)
        this.complete = true
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', MockLoadedImage)

    const drawImageCalls: Array<{ src: string; args: number[] }> = []
    const scaleCalls: Array<[number, number]> = []
    const translateCalls: Array<[number, number]> = []
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn((x: number, y: number) => translateCalls.push([x, y])),
      scale: vi.fn((sx: number, sy: number) => scaleCalls.push([sx, sy])),
      clip: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn((img: { src: string }, ...args: number[]) => {
        drawImageCalls.push({ src: img.src, args })
      }),
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    }
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
      toDataURL: vi.fn(() => 'data:image/png;base64,WEBPOK'),
    } as unknown as HTMLCanvasElement

    const instances = [
      {
        id: 'mock-cat#0',
        recordId: 'mock-cat',
        animalId: 'black-cat' as const,
        skinId: 'cow',
        title: '高数',
        startedAt: Date.parse('2026-11-23T09:00:00+08:00'),
        durationMs: 25 * 60_000,
        indexInRecord: 0,
      },
      {
        id: 'mock-goose#0',
        recordId: 'mock-goose',
        animalId: 'white-goose' as const,
        skinId: 'default',
        title: '英语',
        startedAt: Date.parse('2026-11-24T09:00:00+08:00'),
        durationMs: 25 * 60_000,
        indexInRecord: 0,
      },
    ]

    const dataUrl = await renderWeeklyFarmCard(fakeCanvas, {
      weekStartDate: '2026-11-23',
      weekEndDate: '2026-11-29',
      weekTotalCount: 2,
      totalDurationMs: 50 * 60_000,
      instances,
    })

    expect(dataUrl).toBe('data:image/png;base64,WEBPOK')
    expect(loadedSrcs.some((s) => s.includes('farm-hill-bg.webp'))).toBe(true)
    expect(loadedSrcs).toContain(resolvePetArt('black-cat', 3, 'cow').src)
    expect(loadedSrcs).toContain(resolvePetArt('white-goose', 3, 'default').src)

    // 1 background + 2 pet images
    expect(drawImageCalls).toHaveLength(3)
    expect(drawImageCalls[0]!.src).toContain('farm-hill-bg.webp')
    const meadowW = drawImageCalls[0]!.args[2]!
    const meadowH = drawImageCalls[0]!.args[3]!
    expect(Math.abs(meadowW / meadowH - 3 / 4)).toBeLessThan(0.01)

    const placements = [...layoutFarmHillside(instances)].sort((a, b) => a.zIndex - b.zIndex)
    expect(drawImageCalls[1]!.src).toBe(
      resolvePetArt(placements[0]!.instance.animalId, 3, placements[0]!.instance.skinId).src,
    )
    expect(drawImageCalls[2]!.src).toBe(
      resolvePetArt(placements[1]!.instance.animalId, 3, placements[1]!.instance.skinId).src,
    )

    // Verify scale & flipX transforms match layoutFarmHillside
    placements.forEach((p, idx) => {
      const expectedSx = p.flipX ? -p.scale : p.scale
      expect(scaleCalls[idx]![0]).toBeCloseTo(expectedSx, 3)
      expect(scaleCalls[idx]![1]).toBeCloseTo(p.scale, 3)
      expect(translateCalls[idx]![0]).toBeCloseTo(drawImageCalls[0]!.args[0]! + (p.xPercent / 100) * meadowW, 1)
      expect(translateCalls[idx]![1]).toBeCloseTo(drawImageCalls[0]!.args[1]! + (p.yPercent / 100) * meadowH, 1)
    })

    vi.unstubAllGlobals()
  })
})

describe('CatView Weekly Farm UI', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders empty state with empty-notebook.webp on a week with no raised animals and navigates to /focus', async () => {
    const { createSSRApp, h, reactive } = await import('vue')
    const { renderToString } = await import('@vue/server-renderer')
    const { emptyData } = await import('../src/domain/model')
    const { weekStart, dateKey } = await import('../src/domain/dates')

    const router = { push: vi.fn(), replace: vi.fn() }
    const emptyPet = { version: 1 as const, selectedAnimalId: 'black-cat' as const, selectedSkins: {}, lastSelectedItemId: null, retroCutoffAt: null }
    const appStore = reactive({
      data: {
        ...emptyData(),
        pet: emptyPet,
      },
      petProjection: projectPetDomain({ records: [], pet: emptyPet }),
      notify: vi.fn(),
    })

    vi.doMock('../src/stores/app', () => ({ useApp: () => appStore }))
    vi.doMock('vue-router', () => ({ useRouter: () => router }))

    const { default: CatView } = await import('../src/views/CatView.vue')
    const html = await renderToString(createSSRApp({ render: () => h(CatView) }))
    expect(html).toContain('一周农场')
    expect(html).toContain('本周还没有养大的小动物')
    expect(html).toContain('去专注')
    expect(html).toContain('cottage-count')
    expect(html).toContain('farm-empty-art')
    expect(html).toMatch(/empty-notebook\.webp|data:image\/webp/)
    expect(html).not.toContain('小猫还未入驻')
    expect(html).not.toContain('farm-grid')
    expect(weekStart(dateKey())).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('renders 3:4 hillside stage without .farm-grid, positions <= 36 animals deterministically, respects animation off, and exports async PNG', async () => {
    const { createSSRApp, h, reactive } = await import('vue')
    const { renderToString } = await import('@vue/server-renderer')
    const { emptyData } = await import('../src/domain/model')
    const { addDays, dateKey, weekStart } = await import('../src/domain/dates')

    const thisWeekStart = weekStart(dateKey())
    const prevWeekStart = addDays(thisWeekStart, -7)
    const thisWeekMonMs = Date.parse(`${thisWeekStart}T09:00:00`)
    const prevWeekMonMs = Date.parse(`${prevWeekStart}T10:00:00`)

    // 10 sessions of 100m => 40 animals raised in current week (capped at 36 rendered, cottage shows 40)
    const records: FocusRecord[] = Array.from({ length: 10 }, (_, i) =>
      makeFocusRecord({
        id: `cw-${i}`,
        title: `本周高数-${i}`,
        startedAt: thisWeekMonMs + i * 3_600_000,
        durationMs: 100 * 60_000,
        animalId: i % 2 === 0 ? 'black-cat' : 'yellow-chick',
        skinId: i % 2 === 0 ? 'cow' : 'chestnut',
        note: `复盘-${i}`,
      }),
    )
    // Previous week record
    records.push(
      makeFocusRecord({
        id: 'pw-1',
        title: '上周英语阅读',
        startedAt: prevWeekMonMs,
        durationMs: 25 * 60_000,
        animalId: 'white-goose',
        skinId: 'default',
        note: '词汇量提升',
      }),
    )

    const pet = { version: 1 as const, selectedAnimalId: 'black-cat' as const, selectedSkins: {}, lastSelectedItemId: null, retroCutoffAt: null }
    const appStore = reactive({
      data: {
        ...emptyData(),
        records,
        pet,
      },
      petProjection: projectPetDomain({ records, pet }),
      notify: vi.fn(),
    })

    vi.doMock('../src/stores/app', () => ({ useApp: () => appStore }))
    vi.doMock('vue-router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

    const { default: CatView } = await import('../src/views/CatView.vue')
    let setupState: any
    const app = createSSRApp({ render: () => h(CatView) })
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === CatView) setupState = internal.setupState
      },
    })
    const html = await renderToString(app)

    expect(html).toContain('>40<')
    expect(html).toContain('farm-meadow')
    expect(html).toContain('farm-hill-bg')
    expect(html).toMatch(/farm-hill-bg\.webp|data:image\/webp/)
    expect(html).not.toContain('farm-grid')

    const animalButtonMatches = html.match(/class="[^"]*farm-animal-btn[^"]*"/g) ?? []
    expect(animalButtonMatches.length).toBe(36)
    expect(html).toMatch(/class="[^"]*\b(?:strolling\s+farm-pet-wrap|farm-pet-wrap\s+strolling)\b[^"]*"/)
    expect(html).toContain('farm-pet-pose')

    // Step to previous week and tap the white-goose instance
    setupState.stepWeek(-1)
    expect(setupState.weekSlice.weekTotalCount).toBe(1)
    expect(setupState.weekSlice.instances[0]?.animalId).toBe('white-goose')
    setupState.tapAnimal(setupState.weekSlice.instances[0])
    expect(setupState.selectedRecord?.title).toBe('上周英语阅读')
    expect(setupState.selectedRecord?.note).toBe('词汇量提升')

    // Reduced motion preference disables strolling animation class
    appStore.data.preferences.animation = 'off'
    const reducedHtml = await renderToString(createSSRApp({ render: () => h(CatView) }))
    expect(reducedHtml).toContain('reduced-motion')
    expect(reducedHtml).not.toMatch(/class="[^"]*\bstrolling\b[^"]*"/)

    // Async openExportPreview resolves previewDataUrl cleanly
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      clip: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    }
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () => mockCtx,
            toDataURL: () => 'data:image/png;base64,CATVIEWPREVIEW',
          }
        }
        throw new Error(`Unexpected tag ${tag}`)
      }),
    })
    await setupState.openExportPreview()
    expect(setupState.previewDataUrl).toBe('data:image/png;base64,CATVIEWPREVIEW')
    expect(setupState.sheetView).toBe('export')
    vi.unstubAllGlobals()
  })
})
