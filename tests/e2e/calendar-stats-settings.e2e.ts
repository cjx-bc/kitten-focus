import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import path from 'node:path'
import { startStaticServer, type StaticServer } from './helpers/staticServer'
import { CdpPage, type CatFocusStubOptions } from './helpers/cdpBrowser'
import {
  auditBrandSpec,
  auditInputSchemeA,
  auditModals,
  auditReducedMotion,
  auditScreenBudget,
} from './helpers/uxAudit'

describe('Calendar, Statistics, Cat Placeholder & Settings/Backup (UF1, UF6, UF7, UF8)', () => {
  let server: StaticServer
  let page: CdpPage | undefined

  async function openPage(catFocusStub?: boolean | CatFocusStubOptions): Promise<CdpPage> {
    await page?.close()
    page = await CdpPage.launch({ width: 390, height: 844, catFocusStub })
    await page.goto(`${server.url}/#/focus`, true)
    page.clearErrors()
    return page
  }

  async function openCalendarOverflowMenu(p: CdpPage): Promise<void> {
    await p.evaluate(() => {
      const btns = [...document.querySelectorAll('.page-header button')]
      const menuBtn = btns.find((b) => {
        const aria = (b.getAttribute('aria-label') ?? '').trim()
        const text = (b.textContent ?? '').trim()
        return (
          aria.includes('视图与设置') ||
          aria.includes('更多') ||
          aria.includes('菜单') ||
          text === '•••' ||
          text === '⋯' ||
          text === '...'
        )
      }) as HTMLElement | undefined
      if (!menuBtn) throw new Error('Calendar overflow menu button not found')
      menuBtn.click()
    })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1, { label: 'calendar menu sheet' })
  }

  async function toggleMonthGrid(p: CdpPage): Promise<void> {
    const hasInlineToggle = await p.evaluate(() => !!document.querySelector('.calendar-month button[aria-expanded]'))
    if (hasInlineToggle) {
      await p.clickByRoleOrText({ selector: '.calendar-month button[aria-expanded]' })
      return
    }
    await openCalendarOverflowMenu(p)
    await p.evaluate(() => {
      const dlg = document.querySelector('dialog[open]')
      const btn = [...(dlg?.querySelectorAll('button') ?? [])].find((b) =>
        (b.textContent ?? '').includes('月历'),
      ) as HTMLElement | undefined
      if (!btn) throw new Error('Month toggle option not found in calendar menu')
      btn.click()
    })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)
  }

  async function switchToTimetable(p: CdpPage): Promise<void> {
    const hasInlineTabs = await p.evaluate(() => !!document.querySelector('.calendar-tabs button'))
    if (hasInlineTabs) {
      await p.clickByRoleOrText({ text: '课表', selector: '.calendar-tabs button' })
      return
    }
    await openCalendarOverflowMenu(p)
    await p.evaluate(() => {
      const dlg = document.querySelector('dialog[open]')
      const btn = [...(dlg?.querySelectorAll('button') ?? [])].find((b) =>
        (b.textContent ?? '').includes('课表'),
      ) as HTMLElement | undefined
      if (!btn) throw new Error('Timetable option not found in calendar menu')
      btn.click()
    })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)
  }

  async function openBackupSheetIfPresent(p: CdpPage): Promise<boolean> {
    const hasBackupRow = await p.evaluate(() => (document.body.innerText ?? '').includes('本地备份与恢复'))
    if (!hasBackupRow) return false
    await p.clickByRoleOrText({ text: '本地备份与恢复' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1, { label: 'backup sheet open' })
    return true
  }

  beforeAll(async () => {
    server = await startStaticServer({ rootDir: path.resolve(process.cwd(), 'dist') })
  })

  afterAll(async () => {
    await page?.close()
    page = undefined
    await server?.close()
  })

  beforeEach(async () => {
    await page?.close()
    page = undefined
  })

  it('supports Calendar week strip, 42-day month grid, overlap conflict without nested modals, plan vs actual, and linked task focus (UF6)', async () => {
    const p = await openPage({
      supported: true,
      authorized: true,
      connected: true,
      initialData: {
        schemaVersion: 1,
        themes: [{ id: 't1', name: '高数', color: '#ef4e36', order: 0, collapsed: false }],
        items: [{ id: 'i1', themeId: 't1', title: '极限刷题', note: '', mode: 'countdown', minutes: 25, order: 0 }],
        records: [],
        deletedRecordIds: [],
        events: [],
        eventExceptions: [],
        semesters: [],
        courses: [],
        courseExceptions: [],
        preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: null },
      },
    })

    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '时间轴' })
    await p.waitFor(() => window.location.hash.includes('/calendar'))
    await p.clickByRoleOrText({ text: '日程', selector: '.calendar-tabs button' })
    await p.waitFor(() => !!document.querySelector('.mini-switch'))

    // Expand month grid -> verify 42 day cells
    await toggleMonthGrid(p)
    const dayCellCount = await p.evaluate(() => document.querySelectorAll('.month-grid button').length)
    expect(dayCellCount).toBe(42)

    // Add first event linked to subtask 极限刷题
    await p.clickByRoleOrText({ text: '添加日程' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    await p.fillByLabel('日程名称', '高数自习', { withinOpenDialog: true })
    await p.fillByLabel('关联待办', '极限刷题', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存日程', withinOpenDialog: true })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)
    expect(await p.evaluate(() => document.body.innerText)).toContain('高数自习')

    // Add overlapping event -> MUST NOT produce nested <dialog open>
    await p.clickByRoleOrText({ text: '添加日程' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    await p.fillByLabel('日程名称', '英语听力', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存日程', withinOpenDialog: true })

    // Wait briefly for conflict confirmation or inline conflict prompt
    await new Promise((r) => setTimeout(r, 150))
    const modalCheck = await auditModals(p)
    expect(modalCheck.violations).toEqual([])

    const hasConfirm = await p.evaluate(() => (document.body.innerText ?? '').includes('仍然保存'))
    if (hasConfirm) {
      await p.clickByRoleOrText({ text: '仍然保存' })
      await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)
    }
    expect(await p.evaluate(() => document.body.innerText)).toContain('英语听力')

    // Switch Plan / Actual (before any focus record)
    await p.clickByRoleOrText({ text: '实际', selector: '.mini-switch button' })
    expect(await p.evaluate(() => document.body.innerText)).toContain('今天还没有专注记录')
    await p.clickByRoleOrText({ text: '计划', selector: '.mini-switch button' })

    // Open linked event detail -> click 开始关联待办的专注 -> cleanly closes sheet and enters /focus!
    await p.clickByRoleOrText({ text: '高数自习', selector: '.timeline-card' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    expect(await p.evaluate(() => document.querySelector('dialog[open]')?.textContent ?? '')).toContain('开始关联待办的专注')
    await p.clickByRoleOrText({ text: '开始关联待办的专注', withinOpenDialog: true })
    await p.waitFor(() => window.location.hash.includes('/focus'), { label: 'linked task focus started' })
    expect((await auditModals(p)).violations).toEqual([])
    expect(await p.evaluate(() => document.querySelectorAll('dialog[open]').length)).toBe(0)
    expect(await p.evaluate(() => document.body.innerText)).toContain('极限刷题')

    // End focus early -> verify 极限刷题 appears in Calendar 实际 timeline
    await p.evaluate(() => {
      ;(window as unknown as { __catFocusStub: { advanceFocusMs: (ms: number) => void } }).__catFocusStub.advanceFocusMs(12000)
    })
    await p.waitFor(() => (document.body.innerText ?? '').includes('左滑放弃'))
    await p.clickByRoleOrText({ name: '放弃专注' })
    await p.clickByRoleOrText({ text: '结束专注', withinOpenDialog: true })
    await p.waitFor(() => /挂了|提前结束/.test(document.body.innerText ?? ''))
    await p.clickByRoleOrText({ text: '返回首页' })
    await p.waitFor(() => window.location.hash.includes('/focus'))
    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '时间轴' })
    await p.waitFor(() => window.location.hash.includes('/calendar'))
    await p.clickByRoleOrText({ text: '日程', selector: '.calendar-tabs button' })
    await p.waitFor(() => !!document.querySelector('.mini-switch'))
    await p.clickByRoleOrText({ text: '实际', selector: '.mini-switch button' })
    expect(await p.evaluate(() => document.body.innerText)).toContain('极限刷题')

    p.assertNoErrors('Calendar schedule, conflict & linked task focus')
  })

  it('defaults to Timeline with animal/ghost cards, inline note editing, anti-cheat manual backfill, lossless view switching, and 4-color weekly PNG export (CF-08)', async () => {
    const now = new Date()
    const pad2 = (n: number) => String(n).padStart(2, '0')
    const todayDate = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'

    // Place seeded records safely in the past relative to current time, or use yesterday if early morning
    const useToday = now.getHours() >= 4
    const targetDay = useToday
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const targetDateStr = `${targetDay.getFullYear()}-${pad2(targetDay.getMonth() + 1)}-${pad2(targetDay.getDate())}`

    const rec1Start = new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), 0, 5, 0).getTime()
    const rec1Seg1End = rec1Start + 30 * 60_000 // 00:05-00:35 (30m focus in hour 0)
    const rec1Seg2Start = rec1Seg1End + 70 * 60_000 // 00:35-01:45 (25m pause in hour 0, 45m pause in hour 1)
    const rec1End = rec1Seg2Start + 10 * 60_000 // 01:45-01:55 (10m focus in hour 1 -> pause dominates hour 1)
    const rec2Start = new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), 2, 0, 0).getTime()
    const rec2End = rec2Start + 12 * 60_000 // 02:00-02:12 (12m early in hour 2)

    const p = await openPage({
      supported: true,
      authorized: true,
      connected: true,
      initialData: {
        schemaVersion: 1,
        themes: [{ id: 't1', name: '高数', color: '#ef4e36', order: 0, collapsed: false }],
        items: [{ id: 'i1', themeId: 't1', title: '极限刷题', note: '', mode: 'countdown', minutes: 25, order: 0 }],
        records: [
          {
            id: 'r-ok',
            itemId: 'i1',
            themeId: 't1',
            title: '极限刷题',
            themeName: '高数',
            color: '#ef4e36',
            mode: 'countdown',
            targetMs: 25 * 60_000,
            startedAt: rec1Start,
            endedAt: rec1End,
            timeZone: tz,
            durationMs: 40 * 60_000,
            pausedMs: 70 * 60_000,
            segments: [
              { start: rec1Start, end: rec1Seg1End },
              { start: rec1Seg2Start, end: rec1End },
            ],
            status: 'completed',
            animalId: 'yellow-chick',
            skinId: 'chestnut',
            source: 'timer',
            note: '原复盘小结',
          },
          {
            id: 'r-early',
            itemId: 'i1',
            themeId: 't1',
            title: '极限刷题',
            themeName: '高数',
            color: '#ef4e36',
            mode: 'countdown',
            targetMs: 25 * 60_000,
            startedAt: rec2Start,
            endedAt: rec2End,
            timeZone: tz,
            durationMs: 12 * 60_000,
            pausedMs: 0,
            segments: [{ start: rec2Start, end: rec2End }],
            status: 'early',
            animalId: 'black-cat',
            skinId: 'default',
            source: 'timer',
            failReason: 'manual_giveup',
          },
        ],
        deletedRecordIds: [],
        events: [],
        eventExceptions: [],
        semesters: [],
        courses: [],
        courseExceptions: [],
        preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: null },
      },
    })

    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '时间轴' })
    await p.waitFor(() => window.location.hash.includes('/calendar'))

    // Default tab is 时间轴
    const activeTabText = await p.evaluate(
      () => document.querySelector('.calendar-tabs button.active')?.textContent?.trim() ?? '',
    )
    expect(activeTabText).toBe('时间轴')

    const selectTargetDay = async () => {
      if (targetDateStr !== todayDate) {
        if (targetDay.getDay() === 0) {
          await p.clickByRoleOrText({ name: '上一周' })
        }
        await p.clickByRoleOrText({ text: String(targetDay.getDate()), exact: true, selector: '.week-strip button strong' })
      }
    }
    await selectTargetDay()

    // Verify Warm Ink paper backdrop, white focus card, soft vermilion dashed early card, and ghost-fail <img>
    const cardsCheck = await p.evaluate(() => {
      const pageEl = document.querySelector('.calendar-page') as HTMLElement | null
      const focusCard = document.querySelector('[data-record-id="r-ok"] .timeline-focus-card') as HTMLElement | null
      const okPet = document.querySelector('[data-record-id="r-ok"] [data-animal-id]')
      const earlyCard = document.querySelector('[data-record-id="r-early"] .timeline-early-card') as HTMLElement | null
      const ghost = document.querySelector('[data-record-id="r-early"] [data-ghost-icon="true"]') as HTMLImageElement | null
      if (!pageEl || !focusCard || !okPet || !earlyCard || !ghost) return null
      const cs = getComputedStyle(earlyCard)
      return {
        pageBg: getComputedStyle(pageEl).backgroundColor,
        focusBg: getComputedStyle(focusCard).backgroundColor,
        animalId: okPet.getAttribute('data-animal-id'),
        skinId: okPet.getAttribute('data-skin-id'),
        ghostTag: ghost.tagName,
        ghostLoaded: ghost.complete && ghost.naturalWidth > 0,
        earlyBg: cs.backgroundColor,
        borderTop: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
        borderLeft: `${cs.borderLeftWidth} ${cs.borderLeftStyle} ${cs.borderLeftColor}`,
        borderRight: `${cs.borderRightWidth} ${cs.borderRightStyle} ${cs.borderRightColor}`,
        borderBottom: `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`,
      }
    })
    expect(cardsCheck).toEqual({
      pageBg: 'rgb(243, 239, 232)',
      focusBg: 'rgb(255, 255, 255)',
      animalId: 'yellow-chick',
      skinId: 'chestnut',
      ghostTag: 'IMG',
      ghostLoaded: true,
      earlyBg: 'rgba(232, 77, 56, 0.07)',
      borderTop: '1px dashed rgba(232, 77, 56, 0.35)',
      borderLeft: '1px dashed rgba(232, 77, 56, 0.35)',
      borderRight: '1px dashed rgba(232, 77, 56, 0.35)',
      borderBottom: '1px dashed rgba(232, 77, 56, 0.35)',
    })

    // Edit 复盘小结 inline and verify persistence across reload
    await p.clickByRoleOrText({ selector: '[data-record-id="r-ok"] .timeline-edit-btn' })
    await p.waitFor(() => !!document.querySelector('[data-record-id="r-ok"] .timeline-note-editor input'))
    await p.fillByLabel('复盘小结', '完成高数第三章复盘')
    await p.clickByRoleOrText({ text: '保存', selector: '[data-record-id="r-ok"] .timeline-note-editor button' })
    await p.waitFor(() => !document.querySelector('[data-record-id="r-ok"] .timeline-note-editor'))
    expect(await p.evaluate(() => document.body.innerText)).toContain('完成高数第三章复盘')

    await p.reload(true)
    await selectTargetDay()
    expect(await p.evaluate(() => document.body.innerText)).toContain('完成高数第三章复盘')

    // Lossless switch: 时间轴 -> 日程 -> 课表 -> 时间轴 (empty states render loaded empty-notebook art)
    await p.clickByRoleOrText({ text: '日程', selector: '.calendar-tabs button' })
    expect(await p.evaluate(() => document.body.innerText)).toContain('今天，留一点时间给自己')
    expect(
      await p.evaluate(() => {
        const img = document.querySelector('.calendar-empty img.empty-notebook-art') as HTMLImageElement | null
        return Boolean(img && img.complete && img.naturalWidth > 0)
      }),
    ).toBe(true)
    await p.clickByRoleOrText({ text: '课表', selector: '.calendar-tabs button' })
    expect(await p.evaluate(() => document.body.innerText)).toContain('开始一个新的学期')
    expect(
      await p.evaluate(() => {
        const img = document.querySelector('.calendar-empty img.empty-notebook-art') as HTMLImageElement | null
        return Boolean(img && img.complete && img.naturalWidth > 0)
      }),
    ).toBe(true)
    await p.clickByRoleOrText({ text: '时间轴', selector: '.calendar-tabs button' })
    expect(await p.evaluate(() => document.body.innerText)).toContain('完成高数第三章复盘')

    // Manual backfill: reject inverted times & future date, then save valid backfill (30m)
    await p.clickByRoleOrText({ name: '手动补录' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    expect((await auditModals(p)).violations).toEqual([])
    expect((await auditInputSchemeA(p)).violations).toEqual([])

    await p.fillByLabel('补录日期', targetDateStr, { withinOpenDialog: true })
    await p.fillByLabel('开始时间', '02:50', { withinOpenDialog: true })
    await p.fillByLabel('结束时间', '02:30', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存补录', withinOpenDialog: true })
    await p.waitFor(() => (document.querySelector('dialog[open]')?.textContent ?? '').includes('结束时间必须晚于开始时间'))

    await p.fillByLabel('补录日期', '2099-01-01', { withinOpenDialog: true })
    await p.fillByLabel('开始时间', '09:00', { withinOpenDialog: true })
    await p.fillByLabel('结束时间', '09:30', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存补录', withinOpenDialog: true })
    await p.waitFor(() => (document.querySelector('dialog[open]')?.textContent ?? '').includes('不能晚于当前时刻'))

    await p.fillByLabel('补录日期', targetDateStr, { withinOpenDialog: true })
    await p.fillByLabel('开始时间', '03:00', { withinOpenDialog: true })
    await p.fillByLabel('结束时间', '03:30', { withinOpenDialog: true })
    await p.fillByLabel('复盘小结', '图书馆忘开计时补录', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存补录', withinOpenDialog: true })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)

    const timelineAfterManual = await p.evaluate(() => document.body.innerText ?? '')
    expect(timelineAfterManual).toContain('手动补录')
    expect(timelineAfterManual).toContain('图书馆忘开计时补录')
    const manualCardCheck = await p.evaluate(() => {
      const card = document.querySelector('[data-record-kind="manual"] .timeline-manual-card') as HTMLElement | null
      const pencil = document.querySelector('[data-record-kind="manual"] img.manual-pencil-img') as HTMLImageElement | null
      if (!card || !pencil) return null
      return {
        bg: getComputedStyle(card).backgroundColor,
        pencilLoaded: pencil.complete && pencil.naturalWidth > 0,
      }
    })
    expect(manualCardCheck).toEqual({
      bg: 'rgb(255, 255, 255)',
      pencilLoaded: true,
    })

    // Weekly 4-color distribution preview & PNG export
    await p.clickByRoleOrText({ text: '一周分布图' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    expect((await auditModals(p)).violations).toEqual([])
    expect((await auditScreenBudget(p)).violations).toEqual([])
    expect((await auditBrandSpec(p, { checkPageMargins: false })).violations).toEqual([])

    const gridStates = await p.evaluate(() => {
      const cells = [...document.querySelectorAll('.weekly-grid-cell')]
      return {
        total: cells.length,
        hasFocus: cells.some((c) => c.getAttribute('data-state') === 'focus'),
        hasPause: cells.some((c) => c.getAttribute('data-state') === 'pause'),
        hasEarly: cells.some((c) => c.getAttribute('data-state') === 'early'),
        hasManual: cells.some((c) => c.getAttribute('data-state') === 'manual'),
      }
    })
    expect(gridStates).toEqual({
      total: 168,
      hasFocus: true,
      hasPause: true,
      hasEarly: true,
      hasManual: true,
    })

    await p.clickByRoleOrText({ text: '保存 PNG', withinOpenDialog: true })
    await p.waitFor(
      () => {
        const stub = window as unknown as {
          __catFocusStub: { getState: () => { lastExportedBase64?: { base64: string; name: string; mimeType: string } } }
        }
        return !!stub.__catFocusStub.getState().lastExportedBase64
      },
      { label: 'weekly grid PNG exported via SAF stub' },
    )
    const exportedGrid = await p.evaluate(() => {
      const stub = window as unknown as {
        __catFocusStub: { getState: () => { lastExportedBase64?: { base64: string; name: string; mimeType: string } } }
      }
      return stub.__catFocusStub.getState().lastExportedBase64 ?? null
    })
    expect(exportedGrid).not.toBeNull()
    expect(exportedGrid!.mimeType).toBe('image/png')
    expect(exportedGrid!.name).toMatch(/^xiaomao-week-\d{4}-\d{2}-\d{2}\.png$/)
    expect(exportedGrid!.base64.length).toBeGreaterThan(100)
    await p.pressKey('Escape')
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)

    // Statistics counts manual duration: 40m + 12m + 30m = 82m (1小时22分)
    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '统计' })
    await p.waitFor(() => window.location.hash.includes('/statistics'))
    await p.clickByRoleOrText({ text: '周', exact: true, selector: '.period-tabs button' })
    expect(await p.evaluate(() => document.body.innerText)).toContain('1小时22分')

    // Zero-affection isolation: 40m timer = 8 affection minus 5 early = 3 affection; peakAffection stays 8 (yellow-chick locked at 15)
    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '专注' })
    await p.waitFor(() => window.location.hash.includes('/focus'))
    await p.clickByRoleOrText({ text: '换伙伴' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    const petPickerText = await p.evaluate(() => document.querySelector('dialog[open]')?.textContent ?? '')
    expect(petPickerText).toContain('好感需达到 15')
    await p.pressKey('Escape')

    p.assertNoErrors('CF-08 Timeline, manual backfill, lossless switch & weekly PNG')
  })

  it('supports Calendar Timetable semester creation, Monday validation, course creation, and single-week adjustment (UF6)', async () => {
    const p = await openPage()
    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '时间轴' })
    await p.waitFor(() => window.location.hash.includes('/calendar'))
    await p.clickByRoleOrText({ text: '日程', selector: '.calendar-tabs button' })
    await p.waitFor(() => !!document.querySelector('.mini-switch'))
    await switchToTimetable(p)

    // Open semester setup
    await p.clickByRoleOrText({ text: '设置学期' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)

    // Reject non-Monday start date (2026-11-22 is Sunday)
    await p.fillByLabel('第一教学周的周一', '2026-11-22', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存并设为当前学期', withinOpenDialog: true })
    await p.waitFor(() => (document.querySelector('dialog[open]')?.textContent ?? '').includes('周一'), {
      label: 'Monday validation error',
    })

    // Valid Monday start date (2026-11-16 is Monday)
    await p.fillByLabel('第一教学周的周一', '2026-11-16', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存并设为当前学期', withinOpenDialog: true })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)

    // Add a course
    await p.clickByRoleOrText({ text: '添加课程' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    await p.fillByLabel('课程名称', '线性代数', { withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存课程', withinOpenDialog: true })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)
    expect(await p.evaluate(() => document.body.innerText)).toContain('线性代数')

    // Open course detail -> 仅本次调课
    await p.clickByRoleOrText({ text: '线性代数', selector: '.course-block' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    await p.clickByRoleOrText({ text: '仅本次调课', withinOpenDialog: true })
    expect((await auditModals(p)).violations).toEqual([])
    await p.pressKey('Escape')

    p.assertNoErrors('Calendar timetable & courses')
  })

  it('verifies Statistics 5 periods, midnight split, < 1 min (15s) record, — empty average, and record detail delete without nested modals (UF7)', async () => {
    const now = new Date()
    const day1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 50, 0, 0)
    const day2End = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 20, 0, 0)
    const day1ShortStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 10, 0, 0, 0)
    const day1ShortEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 10, 0, 15, 0)

    // Seed a midnight-spanning complete record (23:50 Day1 -> 00:20 Day2) and a short 15s record on Day1
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'

    const p = await openPage({
      supported: true,
      authorized: true,
      connected: true,
      initialData: {
        schemaVersion: 1,
        themes: [{ id: 't1', name: '数学', color: '#ef4e36', order: 0, collapsed: false }],
        items: [
          { id: 'i1', themeId: 't1', title: '跨零点刷题', note: '', mode: 'countdown', minutes: 30, order: 0 },
          { id: 'i2', themeId: 't1', title: '短时测试', note: '', mode: 'stopwatch', minutes: 25, order: 1 },
        ],
        records: [
          {
            id: 'r-midnight',
            itemId: 'i1',
            themeId: 't1',
            title: '跨零点刷题',
            themeName: '数学',
            color: '#ef4e36',
            mode: 'countdown',
            targetMs: 30 * 60000,
            startedAt: day1.getTime(),
            endedAt: day2End.getTime(),
            timeZone: tz,
            durationMs: 30 * 60000,
            pausedMs: 0,
            segments: [{ start: day1.getTime(), end: day2End.getTime() }],
            status: 'completed',
          },
          {
            id: 'r-short-15s',
            itemId: 'i2',
            themeId: 't1',
            title: '短时测试',
            themeName: '数学',
            color: '#ef4e36',
            mode: 'stopwatch',
            targetMs: 25 * 60000,
            startedAt: day1ShortStart.getTime(),
            endedAt: day1ShortEnd.getTime(),
            timeZone: tz,
            durationMs: 15000,
            pausedMs: 0,
            segments: [{ start: day1ShortStart.getTime(), end: day1ShortEnd.getTime() }],
            status: 'completed',
          },
        ],
        deletedRecordIds: [],
        events: [],
        eventExceptions: [],
        semesters: [],
        courses: [],
        courseExceptions: [],
        preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: null },
      },
    })
    await p.navigateHash('#/statistics')
    await p.waitFor(() => window.location.hash.includes('/statistics'))

    // Today (Day 2): 20分钟 from midnight split, 0 次 started today, and average === '—'
    const day2Text = await p.evaluate(() => document.body.innerText)
    expect(day2Text).toContain('20分钟')
    expect(day2Text).toContain('—')

    // Switch to Day 1 -> 10分钟, and record list includes < 1 min (15秒) record!
    await p.clickByRoleOrText({ name: '上一个统计周期' })
    const day1Text = await p.evaluate(() => document.body.innerText)
    expect(day1Text).toContain('10分钟')

    // Inspect < 1 min 15秒 record inside records sheet
    await p.clickByRoleOrText({ name: '查看专注记录' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    const listText = await p.evaluate(() => document.querySelector('dialog[open]')?.textContent ?? '')
    expect(listText).toContain('短时测试')
    expect(listText).toContain('15秒')
    await p.clickByRoleOrText({ text: '短时测试', withinOpenDialog: true })
    await p.waitFor(() => (document.querySelector('dialog[open]')?.textContent ?? '').includes('15秒'))
    expect((await auditModals(p)).violations).toEqual([])
    await p.pressKey('Escape')
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)

    // Switch all 5 periods: 日 / 周 / 月 / 年 / 累计
    for (const periodLabel of ['周', '月', '年', '累计', '日']) {
      await p.clickByRoleOrText({ text: periodLabel, exact: true, selector: '.period-tabs button' })
    }
    await p.clickByRoleOrText({ text: '累计', exact: true, selector: '.period-tabs button' })
    const navDisabledInAll = await p.evaluate(() => ({
      prev: (document.querySelector('[aria-label="上一个统计周期"]') as HTMLButtonElement | null)?.disabled,
      next: (document.querySelector('[aria-label="下一个统计周期"]') as HTMLButtonElement | null)?.disabled,
    }))
    expect(navDisabledInAll.prev).toBe(true)
    expect(navDisabledInAll.next).toBe(true)

    // Distribution toggle: 主题 / 待办
    await p.clickByRoleOrText({ text: '待办', exact: true, selector: '.stats-page button' })

    // Open records -> select record -> delete record -> MUST NOT produce nested <dialog open>
    await p.clickByRoleOrText({ name: '查看专注记录' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    await p.clickByRoleOrText({ text: '跨零点刷题', withinOpenDialog: true })
    await p.waitFor(() => (document.querySelector('dialog[open]')?.textContent ?? '').includes('删除记录'))
    await p.clickByRoleOrText({ text: '删除记录', withinOpenDialog: true })
    await new Promise((r) => setTimeout(r, 120))
    expect((await auditModals(p)).violations).toEqual([])

    const confirmBtnExists = await p.evaluate(() => (document.body.innerText ?? '').includes('确认'))
    if (confirmBtnExists) {
      await p.clickByRoleOrText({ text: '确认' })
    }
    await p.waitFor(() => !(document.body.innerText ?? '').includes('30 分钟') || document.querySelectorAll('dialog[open]').length === 0)

    p.assertNoErrors('Statistics periods, midnight split, 15s record & record delete')
  })

  it('verifies Statistics v2 earlyCount, duration/count toggle, mean-line trend chart, and 365 single-canvas heatmap scrub & keyboard inspection (CF-09)', async () => {
    const now = new Date()
    const todayStart1 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0)
    const todayEnd1 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 25, 0, 0)
    const todayStart2 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 0, 0, 0)
    const todayEnd2 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 15, 0, 0)
    const yesterdayEarlyStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 15, 0, 0, 0)
    const yesterdayEarlyEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 15, 10, 0, 0)
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'

    const pad2 = (n: number) => String(n).padStart(2, '0')
    const toDateKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    const todayKey = toDateKey(todayStart1)
    const yesterdayKey = toDateKey(yesterdayEarlyStart)

    const p = await openPage({
      supported: true,
      authorized: true,
      connected: true,
      initialData: {
        schemaVersion: 1,
        themes: [
          { id: 't1', name: '数学', color: '#ef4e36', order: 0, collapsed: false },
          { id: 't2', name: '英语', color: '#698caa', order: 1, collapsed: false },
        ],
        items: [
          { id: 'i1', themeId: 't1', title: '高数刷题', note: '', mode: 'countdown', minutes: 25, order: 0 },
          { id: 'i2', themeId: 't2', title: '背单词', note: '', mode: 'countdown', minutes: 25, order: 1 },
        ],
        records: [
          {
            id: 'r-today-1',
            itemId: 'i1',
            themeId: 't1',
            title: '高数刷题',
            themeName: '数学',
            color: '#ef4e36',
            mode: 'countdown',
            targetMs: 25 * 60000,
            startedAt: todayStart1.getTime(),
            endedAt: todayEnd1.getTime(),
            timeZone: tz,
            durationMs: 25 * 60000,
            pausedMs: 0,
            segments: [{ start: todayStart1.getTime(), end: todayEnd1.getTime() }],
            status: 'completed',
          },
          {
            id: 'r-today-2',
            itemId: 'i2',
            themeId: 't2',
            title: '背单词',
            themeName: '英语',
            color: '#698caa',
            mode: 'countdown',
            targetMs: 25 * 60000,
            startedAt: todayStart2.getTime(),
            endedAt: todayEnd2.getTime(),
            timeZone: tz,
            durationMs: 15 * 60000,
            pausedMs: 0,
            segments: [{ start: todayStart2.getTime(), end: todayEnd2.getTime() }],
            status: 'early',
          },
          {
            id: 'r-yest-early',
            itemId: 'i2',
            themeId: 't2',
            title: '背单词',
            themeName: '英语',
            color: '#698caa',
            mode: 'countdown',
            targetMs: 25 * 60000,
            startedAt: yesterdayEarlyStart.getTime(),
            endedAt: yesterdayEarlyEnd.getTime(),
            timeZone: tz,
            durationMs: 10 * 60000,
            pausedMs: 0,
            segments: [{ start: yesterdayEarlyStart.getTime(), end: yesterdayEarlyEnd.getTime() }],
            status: 'early',
          },
        ],
        deletedRecordIds: [],
        events: [],
        eventExceptions: [],
        semesters: [],
        courses: [],
        courseExceptions: [],
        preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: null },
      },
    })

    await p.navigateHash('#/statistics')
    await p.waitFor(() => window.location.hash.includes('/statistics'))

    // Overview includes 提前结束次数 (1 today) & non-zero mean summary; header mean label sits cleanly outside plot canvas
    const dayOverviewText = await p.evaluate(() => document.body.innerText)
    expect(dayOverviewText).toContain('提前结束次数')
    expect(dayOverviewText).toContain('40分钟')
    expect(dayOverviewText).toContain('非零均值 20分钟')

    const statsWarmInkCheck = await p.evaluate(() => {
      const pageEl = document.querySelector('.stats-page') as HTMLElement | null
      const overview = document.querySelector('.stats-overview') as HTMLElement | null
      const card = document.querySelector('.stats-card') as HTMLElement | null
      const meanLabel = document.querySelector('.trend-mean-label') as HTMLElement | null
      const trendCanvas = document.querySelector('.stats-card canvas') as HTMLCanvasElement | null
      const legendDots = [...document.querySelectorAll('.legend-row i')].map((i) => getComputedStyle(i).backgroundColor)
      if (!pageEl || !overview || !card || !meanLabel || !trendCanvas) return null
      const meanRect = meanLabel.getBoundingClientRect()
      const canvasRect = trendCanvas.getBoundingClientRect()
      return {
        pageBg: getComputedStyle(pageEl).backgroundColor,
        overviewBg: getComputedStyle(overview).backgroundColor,
        cardBg: getComputedStyle(card).backgroundColor,
        meanText: (meanLabel.textContent ?? '').trim(),
        meanAboveCanvas: meanRect.bottom <= canvasRect.top + 1,
        legendDots,
      }
    })
    expect(statsWarmInkCheck).toEqual({
      pageBg: 'rgb(243, 239, 232)',
      overviewBg: 'rgb(255, 255, 255)',
      cardBg: 'rgb(255, 255, 255)',
      meanText: '均值 20分钟',
      meanAboveCanvas: true,
      legendDots: ['rgb(30, 29, 27)', 'rgb(94, 90, 83)'],
    })

    // Toggle 按时长 <-> 按次数: trend and distribution switch cleanly
    await p.clickByRoleOrText({ text: '按次数', exact: true, selector: '.metric-tabs button' })
    await p.waitFor(() => (document.body.innerText ?? '').includes('专注次数趋势'))
    const countModeText = await p.evaluate(() => document.body.innerText)
    expect(countModeText).toContain('次数分布')
    expect(countModeText).toContain('1 次')
    expect(countModeText).toContain('50.0%')
    expect(countModeText).toContain('非零均值 1 次')

    await p.clickByRoleOrText({ text: '按时长', exact: true, selector: '.metric-tabs button' })
    await p.waitFor(() => (document.body.innerText ?? '').includes('专注时长趋势'))

    // Switch to 年视图 -> verify single-canvas 365-day heatmap (no hundreds of button cells, >= 48px tall)
    await p.clickByRoleOrText({ text: '年', exact: true, selector: '.period-tabs button' })
    await p.waitFor(() => !!document.querySelector('.heatmap-canvas'))

    const heatmapMeta = await p.evaluate(() => {
      const canvas = document.querySelector('.heatmap-canvas') as HTMLCanvasElement | null
      const stage = document.querySelector('.heatmap-stage')
      const readout = document.querySelector('.heatmap-footer')
      const scaleColors = [...document.querySelectorAll('.heatmap-scale i')].map((i) => getComputedStyle(i).backgroundColor)
      if (!canvas || !stage || !readout) return null
      const r = canvas.getBoundingClientRect()
      return {
        width: r.width,
        height: r.height,
        buttonCountInsideStage: stage.querySelectorAll('button').length,
        date: readout.getAttribute('data-heatmap-date'),
        count: readout.getAttribute('data-heatmap-count'),
        ms: readout.getAttribute('data-heatmap-ms'),
        scaleColors,
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      }
    })
    expect(heatmapMeta).not.toBeNull()
    expect(heatmapMeta!.height).toBeGreaterThanOrEqual(48)
    expect(heatmapMeta!.width).toBeGreaterThanOrEqual(200)
    expect(heatmapMeta!.buttonCountInsideStage).toBe(0)
    expect(heatmapMeta!.date).toBe(todayKey)
    expect(heatmapMeta!.count).toBe('2')
    expect(heatmapMeta!.ms).toBe(String(40 * 60000))
    expect(heatmapMeta!.scaleColors).toEqual([
      'rgb(234, 229, 220)',
      'rgb(215, 207, 196)',
      'rgb(223, 147, 133)',
      'rgb(232, 77, 56)',
      'rgb(30, 29, 27)',
    ])

    // Keyboard ArrowLeft steps to yesterday
    await p.evaluate(() => {
      const canvas = document.querySelector('.heatmap-canvas') as HTMLCanvasElement
      canvas.focus()
    })
    await p.pressKey('ArrowLeft')
    await p.waitFor(
      (targetKey: unknown) =>
        document.querySelector('.heatmap-footer')?.getAttribute('data-heatmap-date') === String(targetKey),
      { args: [yesterdayKey], label: 'heatmap keyboard ArrowLeft to yesterday' },
    )
    const afterArrowLeft = await p.evaluate(() => ({
      date: document.querySelector('.heatmap-footer')?.getAttribute('data-heatmap-date'),
      count: document.querySelector('.heatmap-footer')?.getAttribute('data-heatmap-count'),
      ms: document.querySelector('.heatmap-footer')?.getAttribute('data-heatmap-ms'),
    }))
    expect(afterArrowLeft).toEqual({
      date: yesterdayKey,
      count: '1',
      ms: String(10 * 60000),
    })

    // Pointer drag scrub across the canvas selects an earlier date and updates readout
    const box = await p.evaluate(() => {
      const canvas = document.querySelector('.heatmap-canvas') as HTMLCanvasElement
      canvas.scrollIntoView({ block: 'center' })
      const r = canvas.getBoundingClientRect()
      return { left: r.left, top: r.top, width: r.width, height: r.height }
    })
    const startX = Math.round(box.left + box.width * 0.85)
    const midY = Math.round(box.top + box.height * 0.5)
    const endX = Math.round(box.left + box.width * 0.25)
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: midY })
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: startX, y: midY, button: 'left', clickCount: 1 })
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: endX, y: midY, button: 'left' })
    await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: endX, y: midY, button: 'left', clickCount: 1 })
    await new Promise((r) => setTimeout(r, 120))

    const afterScrubDate = await p.evaluate(() =>
      document.querySelector('.heatmap-footer')?.getAttribute('data-heatmap-date'),
    )
    expect(afterScrubDate).toBeTruthy()
    expect(afterScrubDate! < yesterdayKey).toBe(true)

    p.assertNoErrors('Statistics v2 CF-09')
  })

  it('supports Weekly Farm natural week stepper, >36 cap with exact cottage badge, animal tap record details, reduced motion, and SAF PNG export (CF-07)', async () => {
    const pad2 = (n: number) => String(n).padStart(2, '0')
    const toDateKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    const now = new Date()
    const dayOfWeek = now.getDay() || 7
    const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (dayOfWeek - 1), 9, 0, 0, 0)
    const prevMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7, 10, 0, 0, 0)
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'

    // 10 * 100m valid timer records in current week => 40 raised animals (4 each)
    const records: Array<Record<string, unknown>> = Array.from({ length: 10 }, (_, i) => {
      const start = thisMon.getTime() + i * 2 * 3_600_000
      const dur = 100 * 60_000
      return {
        id: `farm-cw-${i}`,
        itemId: null,
        themeId: 't1',
        title: `高数冲刺-${i}`,
        themeName: '高数',
        color: '#ef4e36',
        mode: 'countdown',
        targetMs: dur,
        startedAt: start,
        endedAt: start + dur,
        timeZone: tz,
        durationMs: dur,
        pausedMs: 0,
        segments: [{ start, end: start + dur }],
        status: 'completed',
        animalId: i % 2 === 0 ? 'black-cat' : 'yellow-chick',
        skinId: i % 2 === 0 ? 'cow' : 'chestnut',
        source: 'timer',
        note: `本周复盘-${i}`,
      }
    })
    // Manual backfill & early finish in current week must be excluded from farm count
    records.push({
      id: 'farm-manual',
      itemId: null,
      themeId: 't1',
      title: '补录阅读',
      themeName: '高数',
      color: '#ef4e36',
      mode: 'countdown',
      targetMs: 100 * 60_000,
      startedAt: thisMon.getTime() + 1000,
      endedAt: thisMon.getTime() + 100 * 60_000,
      timeZone: tz,
      durationMs: 100 * 60_000,
      pausedMs: 0,
      segments: [{ start: thisMon.getTime() + 1000, end: thisMon.getTime() + 100 * 60_000 }],
      status: 'completed',
      source: 'manual',
    })
    records.push({
      id: 'farm-early',
      itemId: null,
      themeId: 't1',
      title: '放弃测试',
      themeName: '高数',
      color: '#ef4e36',
      mode: 'countdown',
      targetMs: 50 * 60_000,
      startedAt: thisMon.getTime() + 2000,
      endedAt: thisMon.getTime() + 30 * 60_000,
      timeZone: tz,
      durationMs: 30 * 60_000,
      pausedMs: 0,
      segments: [{ start: thisMon.getTime() + 2000, end: thisMon.getTime() + 30 * 60_000 }],
      status: 'early',
      source: 'timer',
    })
    // Previous week valid record (1 white-goose)
    records.push({
      id: 'farm-pw-1',
      itemId: null,
      themeId: 't1',
      title: '上周文学阅读',
      themeName: '语文',
      color: '#7b9a80',
      mode: 'countdown',
      targetMs: 25 * 60_000,
      startedAt: prevMon.getTime(),
      endedAt: prevMon.getTime() + 25 * 60_000,
      timeZone: tz,
      durationMs: 25 * 60_000,
      pausedMs: 0,
      segments: [{ start: prevMon.getTime(), end: prevMon.getTime() + 25 * 60_000 }],
      status: 'completed',
      animalId: 'white-goose',
      skinId: 'default',
      source: 'timer',
      note: '读完两章',
    })

    const p = await openPage({
      supported: true,
      authorized: true,
      connected: true,
      initialData: {
        schemaVersion: 1,
        themes: [{ id: 't1', name: '高数', color: '#ef4e36', order: 0, collapsed: false }],
        items: [],
        records,
        deletedRecordIds: [],
        events: [],
        eventExceptions: [],
        semesters: [],
        courses: [],
        courseExceptions: [],
        preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: null },
      },
    })

    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '农场' })
    await p.waitFor(() => window.location.hash.includes('/cat'))
    await p.waitFor(() => document.querySelectorAll('.farm-animal-btn').length === 36, {
      label: '36 sampled animals rendered on meadow',
    })

    // Exact cottage count === 40 while rendered meadow animals <= 36
    const farmState = await p.evaluate(() => ({
      cottage: (document.querySelector('.cottage-count')?.textContent ?? '').trim(),
      animalCount: document.querySelectorAll('.farm-animal-btn').length,
      bodyText: document.body.innerText,
    }))
    expect(farmState.cottage).toBe('40')
    expect(farmState.animalCount).toBe(36)
    expect(farmState.bodyText).toContain('一周农场')
    expect(farmState.bodyText).toContain('本周共养大 40 只')

    // Tap first animal -> bounce + bottom source record detail
    await p.evaluate(() => {
      ;(document.querySelector('.farm-animal-btn') as HTMLElement | null)?.click()
    })
    await p.waitFor(() => !!document.querySelector('.farm-record-bar'), {
      label: 'source record detail bar visible',
    })
    const barText = await p.evaluate(() => document.querySelector('.farm-record-bar')?.textContent ?? '')
    expect(barText).toContain('高数冲刺-0')
    expect(barText).toContain('1小时40分')
    expect(barText).toContain('本周复盘-0')

    // UX budget with animal selected (<= 4 decisions, 0 primary CTAs)
    expect((await auditScreenBudget(p)).violations).toEqual([])

    // Open record detail sheet -> single dialog, close cleanly
    await p.clickByRoleOrText({ text: '查看记录', selector: '.farm-record-action' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    expect((await auditModals(p)).violations).toEqual([])
    expect(await p.evaluate(() => document.querySelector('dialog[open]')?.textContent ?? '')).toContain('正常结束')
    await p.pressKey('Escape')
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)

    // Step to previous natural week -> cottage shows 1, white-goose rendered, tap shows 上周文学阅读
    await p.clickByRoleOrText({ name: '上一周' })
    await p.waitFor(() => (document.querySelector('.cottage-count')?.textContent ?? '').trim() === '1', {
      label: 'previous week cottage count 1',
    })
    expect(await p.evaluate(() => document.querySelectorAll('.farm-animal-btn').length)).toBe(1)
    expect(await p.evaluate(() => document.body.innerText)).toContain('回到本周')
    expect((await auditScreenBudget(p)).violations).toEqual([])

    await p.evaluate(() => {
      ;(document.querySelector('.farm-animal-btn') as HTMLElement | null)?.click()
    })
    await p.waitFor(() => (document.querySelector('.farm-record-bar')?.textContent ?? '').includes('上周文学阅读'))
    const prevBarText = await p.evaluate(() => document.querySelector('.farm-record-bar')?.textContent ?? '')
    expect(prevBarText).toContain('25分钟')
    expect(prevBarText).toContain('读完两章')

    // Return to current week -> open overflow menu -> preview & export PNG via SAF
    await p.clickByRoleOrText({ text: '回到本周' })
    await p.waitFor(() => (document.querySelector('.cottage-count')?.textContent ?? '').trim() === '40')

    await p.clickByRoleOrText({ name: '农场操作' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    expect((await auditModals(p)).violations).toEqual([])
    expect((await auditScreenBudget(p)).violations).toEqual([])

    await p.clickByRoleOrText({ text: '导出预览', withinOpenDialog: true })
    await p.waitFor(() => !!document.querySelector('dialog[open] img.farm-export-preview'), {
      label: 'farm check-in PNG preview image',
    })
    const previewSrc = await p.evaluate(
      () => (document.querySelector('dialog[open] img.farm-export-preview') as HTMLImageElement | null)?.src ?? '',
    )
    expect(previewSrc.startsWith('data:image/png;base64,')).toBe(true)

    await p.clickByRoleOrText({ text: '保存本周农场打卡图', withinOpenDialog: true })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0, {
      label: 'export sheet closed after save',
    })
    const exported = await p.evaluate(() => {
      const stub = window as unknown as {
        __catFocusStub: { getState: () => { lastExportedBase64?: { base64: string; name: string; mimeType: string } } }
      }
      return stub.__catFocusStub.getState().lastExportedBase64 ?? null
    })
    expect(exported).not.toBeNull()
    expect(exported!.mimeType).toBe('image/png')
    expect(exported!.name).toBe(`小猫专注-一周农场-${toDateKey(thisMon)}.png`)
    expect(exported!.base64.length).toBeGreaterThan(100)

    // Reduced motion disables stroll animation
    await p.setReducedMotion(true)
    const reducedAudit = await auditReducedMotion(p)
    expect(reducedAudit.violations).toEqual([])
    const strollAnim = await p.evaluate(() => {
      const el = document.querySelector('.farm-pet-wrap.strolling')
      return el ? getComputedStyle(el).animationDuration : '0s'
    })
    expect(strollAnim).toBe('0s')
    await p.setReducedMotion(false)

    // Step to empty next week -> empty state + 去专注 CTA
    await p.clickByRoleOrText({ name: '下一周' })
    await p.waitFor(() => (document.body.innerText ?? '').includes('本周还没有养大的小动物'))
    expect((await auditScreenBudget(p)).violations).toEqual([])
    await p.clickByRoleOrText({ text: '去专注' })
    await p.waitFor(() => window.location.hash.includes('/focus'))

    p.assertNoErrors('Weekly Farm CF-07')
  })

  it('persists Settings defaults, rejects corrupt backup JSON, and blocks backup restore during active focus (UF8)', async () => {
    const p = await openPage()
    await p.clickByRoleOrText({ selector: 'nav.tabbar a', name: '我的' })
    await p.waitFor(() => window.location.hash.includes('/settings'))

    // Change default minutes to 45 and reload
    await p.clickByRoleOrText({ text: '默认专注时长' })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 1)
    await p.clickByRoleOrText({ text: '45 分钟', withinOpenDialog: true })
    await p.clickByRoleOrText({ text: '保存设置', withinOpenDialog: true })
    await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)

    // Verify 轻看护 switch defaults to true, shows 1-line exemption help, and persists toggle
    const leaveSwitchBefore = await p.evaluate(() => {
      const text = document.body.innerText ?? ''
      const row = [...document.querySelectorAll('.settings-row.switch')].find((el) =>
        (el.textContent ?? '').includes('轻看护'),
      )
      const input = row?.querySelector('input[type="checkbox"]') as HTMLInputElement | null
      return { hasTitle: text.includes('轻看护'), hasHelp: text.includes('熄屏锁屏与通话不受影响'), checked: input?.checked ?? false }
    })
    expect(leaveSwitchBefore).toEqual({ hasTitle: true, hasHelp: true, checked: true })

    await p.evaluate(() => {
      const row = [...document.querySelectorAll('.settings-row.switch')].find((el) =>
        (el.textContent ?? '').includes('轻看护'),
      )
      const input = row?.querySelector('input[type="checkbox"]') as HTMLInputElement | null
      input?.click()
    })

    await p.reload(true)
    expect(await p.evaluate(() => document.body.innerText)).toContain('45 分钟')
    const leaveCheckedAfterReload = await p.evaluate(() => {
      const row = [...document.querySelectorAll('.settings-row.switch')].find((el) =>
        (el.textContent ?? '').includes('轻看护'),
      )
      return (row?.querySelector('input[type="checkbox"]') as HTMLInputElement | null)?.checked
    })
    expect(leaveCheckedAfterReload).toBe(false)

    // Reject corrupt JSON backup without opening restore confirmation or overwriting
    const openedBackupSheet = await openBackupSheetIfPresent(p)
    await p.setFileInput('input[type="file"]', 'corrupt-backup.json', '{ invalid json !!!')
    await new Promise((r) => setTimeout(r, 150))
    expect(await p.evaluate(() => document.body.innerText)).not.toContain('确认恢复此备份')
    if (openedBackupSheet) {
      await p.pressKey('Escape')
      await p.waitFor(() => document.querySelectorAll('dialog[open]').length === 0)
    } else {
      expect(await p.evaluate(() => document.querySelectorAll('dialog[open]').length)).toBe(0)
    }
    expect(await p.evaluate(() => document.body.innerText)).toContain('45 分钟')

    // Start active focus -> return to settings -> attempt 从备份恢复 -> blocked!
    await p.navigateHash('#/tasks')
    await p.clickByRoleOrText({ text: '开始 45 分钟专注' })
    await p.waitFor(() => window.location.hash.includes('/focus'))
    await p.clickByRoleOrText({ name: '返回待办，保持计时' })
    await p.waitFor(() => window.location.hash.includes('/tasks'))

    await p.navigateHash('#/settings')
    await openBackupSheetIfPresent(p)
    await p.clickByRoleOrText({ text: '从备份恢复' })
    await p.waitFor(() => (document.body.innerText ?? '').includes('请先结束当前专注或锁机，再恢复备份'), {
      label: 'active-session backup block',
    })

    p.assertNoErrors('Settings & backup guards')
  })
})
