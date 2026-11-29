import { createSSRApp, h, reactive } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultProtection, emptyData } from '../src/domain/model'

const mocks = vi.hoisted(() => ({
  app: null as any,
  router: { push: vi.fn(), replace: vi.fn() },
  protection: vi.fn(),
}))

vi.mock('../src/stores/app', () => ({ useApp: () => mocks.app }))
vi.mock('vue-router', () => ({ useRouter: () => mocks.router }))
vi.mock('../src/platform/bridge', () => ({
  native: false,
  protectionDriver: { status: mocks.protection, apps: vi.fn(async () => []) },
}))

import FocusView from '../src/views/FocusView.vue'

async function mountFocusSSR(prepare?: (state: any) => void) {
  let setupState: any
  const vnode = h(FocusView)
  const app = createSSRApp({ render: () => vnode })
  if (prepare) {
    app.mixin({
      created() {
        const internal = (this as any).$
        if (internal?.type === FocusView) {
          setupState = internal.setupState
          prepare(setupState)
        }
      },
    })
  }
  const html = await renderToString(app)
  return { state: setupState ?? (vnode.component as any).setupState, html }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.protection.mockResolvedValue({ supported: false, authorized: false, connected: false, active: false, state: 'unsupported', reason: '', effectiveWhitelist: [] })
  mocks.app = reactive({
    data: {
      ...emptyData(),
      pet: { version: 1, selectedAnimalId: 'black-cat', selectedSkins: {}, lastSelectedItemId: null, retroCutoffAt: null },
      preferences: { defaultMinutes: 25, sound: true, vibration: true, activeSemesterId: null, protection: defaultProtection() },
    },
    themes: [{ id: 't1', name: '高数', color: '#ef4e36', order: 0, collapsed: false }],
    items: [{ id: 'i1', themeId: 't1', title: '极限刷题', note: '', mode: 'countdown', minutes: 45, order: 0 }],
    focus: { session: null, elapsedMs: 0 },
    rest: { session: null, remainingMs: 0 },
    lock: { session: null, remainingMs: 0, records: [] },
    petProjection: {
      affection: 15,
      peakAffection: 15,
      currentStreakDays: 1,
      maxConsecutiveDays: 1,
      totalRaised: 3,
      raisedByAnimal: { 'black-cat': 3 },
      dailyGainToday: 5,
      dailyGains: {},
      recordEffects: new Map([
        ['r-done', { recordId: 'r-done', animalId: 'black-cat', skinId: 'default', affectionDelta: 5, litter: 1, validForPet: true, retroactive: false, dayKey: '2026-11-27' }],
      ]),
      unlockedAnimals: ['black-cat', 'yellow-chick'],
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
    selectAnimal: vi.fn(async () => {}),
    startRest: vi.fn(async () => {}),
    mutate: vi.fn(async (fn: any) => fn(mocks.app.data)),
  })
})

describe('FocusView standby, 3-stage growth, 10s cancel, and settlement', () => {
  it('renders standby D1 layout with task pill, circular study shield & white-noise buttons, 176px pet, sliding ruler, and single start CTA', async () => {
    const { state, html } = await mountFocusSSR()
    expect(html).toContain('自由专注')
    expect(html).toContain('学霸模式 · 关')
    expect(html).toContain('小黑猫 · 换伙伴')
    expect(html).toContain('25:00')
    expect(html).toContain('开始专注')

    // D1 top-right circular buttons
    expect(html).toMatch(/class="[^"]*study-capsule[^"]*icon-button[^"]*"|class="[^"]*icon-button[^"]*study-capsule[^"]*"/)
    expect(html).toContain('icons/feature/study-shield.webp')
    expect(html).toContain('aria-label="学霸模式 · 关，学霸模式未开启，点击开启或配置"')
    expect(html).toContain('data-tone="off"')
    expect(html).not.toContain('header-tool-dot')
    expect(html).toMatch(/class="[^"]*white-noise-trigger[^"]*icon-button[^"]*"|class="[^"]*icon-button[^"]*white-noise-trigger[^"]*"/)

    // Enlarged standby pet (176px) and decorative sliding ruler
    expect(html).toContain('width="176"')
    expect(html).toContain('height="176"')
    expect(html).toMatch(/class="clock-ruler"[^>]*aria-hidden="true"/)
    expect(html).toContain('clock-ruler-indicator')

    // Enabled study mode -> active dot & enabled aria-label; active white noise -> active class
    mocks.app.data.preferences.protection = {
      ...defaultProtection(),
      study: true,
      modules: {
        initialized: true,
        master: true,
        apps: { enabled: true, customized: false, items: { restrict: true, temporaryAccess: true } },
        strict: { enabled: false, customized: false, items: { noPauseEnd: false, navigation: false, antiClose: false, hideRecents: false, hideLauncher: false, wallpaper: false } },
        quiet: { enabled: false, customized: false, items: { sound: false, intercept: false, whitelistPass: true } },
      },
    }
    mocks.app.data.preferences.whiteNoise = 'rain'
    const enabledView = await mountFocusSSR()
    expect(enabledView.html).toContain('data-tone="enabled"')
    expect(enabledView.html).toContain('aria-label="学霸模式 · 开，学霸模式已开启，点击配置或关闭"')
    expect(enabledView.html).toContain('header-tool-dot')
    expect(enabledView.html).toMatch(/class="[^"]*\bactive\b[^"]*\bwhite-noise-trigger\b[^"]*"|class="[^"]*\bwhite-noise-trigger\b[^"]*\bactive\b[^"]*"/)

    // Warning study tone -> warning aria-label + vermilion status dot, no forbidden telemetry words
    const warningView = await mountFocusSSR((s) => {
      s.protectionState = {
        supported: true,
        authorized: false,
        connected: false,
        active: false,
        state: 'authorization',
        reason: '',
        effectiveWhitelist: [],
        usageStatsGranted: false,
        overlayGranted: false,
      }
    })
    expect(warningView.html).toContain('data-tone="warning"')
    expect(warningView.html).toContain('aria-label="学霸模式 · 待授权，学霸模式待授权，点击处理权限"')
    expect(warningView.html).toContain('header-tool-dot')
    expect(warningView.html).not.toMatch(/状态异常|检查中|已失效|待连接|待生效|已撤销/)

    // Ruler responds to duration & warning study tone sets warning aria-label + dot
    const initialRuler = state.rulerShiftPx
    state.stepDuration(-5)
    expect(state.standbyMode).toBe('stopwatch')
    expect(state.rulerShiftPx).not.toBe(initialRuler)
    state.stepDuration(1)
    expect(state.standbyMode).toBe('countdown')
    expect(state.standbyMinutes).toBe(5)
    state.stepDuration(40)
    expect(state.standbyMinutes).toBe(180)
    expect(state.rulerShiftPx).not.toBe(initialRuler)
  })

  it('shows 3 growth stages and switches from 取消 (<10s) to 左滑放弃 (>=10s)', async () => {
    mocks.app.focus.session = {
      id: 'f1', itemId: null, themeId: null, title: '自由专注', themeName: '自由专注', color: '#222222',
      mode: 'countdown', targetMs: 100_000, startedAt: 0, timeZone: 'UTC', state: 'running',
      elapsedMs: 5_000, pausedMs: 0, anchorMono: 0, anchorEpoch: 0, bootId: 0, segments: [],
    }
    mocks.app.focus.elapsedMs = 5_000
    const stage1 = await mountFocusSSR()
    expect(stage1.html).toContain('小黑猫（阶段1）')
    expect(stage1.html).toMatch(/cancel-control[^>]*>\s*取消\s*</)
    expect(stage1.html).not.toContain('左滑放弃')

    mocks.app.focus.elapsedMs = 40_000
    const stage2 = await mountFocusSSR()
    expect(stage2.html).toContain('小黑猫（阶段2）')
    expect(stage2.html).toContain('左滑放弃')
    expect(stage2.html).not.toMatch(/cancel-control[^>]*>\s*取消\s*</)

    mocks.app.focus.elapsedMs = 80_000
    const stage3 = await mountFocusSSR()
    expect(stage3.html).toContain('小黑猫（阶段3）')

    // Stopwatch under 10s must NOT enter the 10s cancel regret window
    mocks.app.focus.session = {
      ...mocks.app.focus.session,
      id: 'f-sw',
      mode: 'stopwatch',
    }
    mocks.app.focus.elapsedMs = 4_000
    const sw = await mountFocusSSR()
    expect(sw.html).toContain('end-control')
    expect(sw.html).not.toMatch(/cancel-control[^>]*>\s*取消\s*</)
  })

  it('renders completed win/affection-heart settlement and early fail-melt dashed card with chips + note input', async () => {
    mocks.app.lastResult = {
      id: 'r-done', itemId: null, themeId: null, title: '自由专注', themeName: '自由专注', color: '#222222',
      mode: 'countdown', targetMs: 1_500_000, startedAt: 0, endedAt: 1_500_000, timeZone: 'UTC',
      durationMs: 1_500_000, pausedMs: 0, segments: [], status: 'completed', animalId: 'black-cat', skinId: 'default',
    }
    const done = await mountFocusSSR()
    expect(done.html).toContain('本次专注正常结束')
    expect(done.html).toContain('data-stage="win"')
    expect(done.html).toContain('data-art-variant="win"')
    expect(done.html).toContain('pets/black-cat/state-win.webp')
    expect(done.html).toContain('icons/feature/affection-heart.webp')
    expect(done.html).toContain('好感 +5 · 农场 +1 只')
    expect(done.html).toContain('aria-label="复盘小结"')
    expect(done.html).toContain('休息 5 分钟')

    // Non-black-cat completion uses stage="3"
    mocks.app.lastResult = {
      ...mocks.app.lastResult,
      id: 'r-chick',
      animalId: 'yellow-chick',
    }
    const chickDone = await mountFocusSSR()
    expect(chickDone.html).toContain('data-stage="3"')
    expect(chickDone.html).toContain('pets/yellow-chick/stage-3.webp')

    mocks.app.lastResult = {
      ...mocks.app.lastResult,
      id: 'r-early',
      animalId: 'black-cat',
      status: 'early',
      failReason: 'left_app',
    }
    const early = await mountFocusSSR()
    expect(early.html).toMatch(/class="[^"]*early-fail-card[^"]*"[^>]*data-ux-card/)
    expect(early.html).toContain('states/fail-melt.webp')
    expect(early.html).toContain('完蛋！你的小黑猫挂了')
    expect(early.html).toContain('离开专注太久，没能救回来')
    expect(early.html).toContain('好感 -5')
    expect(early.html).toContain('回消息')
    expect(early.html).toContain('刷视频')
    expect(early.html).toContain('临时有事')
    expect(early.html).toContain('走神了')
    expect(early.html).toContain('返回首页')
    expect(early.html).toContain('重新开始')

    mocks.app.lastResult = {
      ...mocks.app.lastResult,
      id: 'r-balloon-early',
      animalId: 'balloon-dog',
      status: 'early',
    }
    const dogEarly = await mountFocusSSR()
    expect(dogEarly.html).toMatch(/class="[^"]*early-fail-card[^"]*"[^>]*data-ux-card/)
    expect(dogEarly.html).toContain('pets/common/ghost-fail.webp')
    expect(dogEarly.html).toContain('data-animal-id="balloon-dog"')
    expect(dogEarly.html).toContain('data-art-variant="failed"')
    expect(dogEarly.html).toContain('完蛋！你的气球小狗漏气挂了')

    mocks.app.lastResult = undefined
    mocks.app.data.pet.selectedAnimalId = 'random'
    const randomStandby = await mountFocusSSR()
    expect(randomStandby.html).toContain('随机出场 · 换伙伴')
  })

  it('renders Warm Ink white-noise icons with decorative alt/aria-hidden while preserving exact track labels', async () => {
    const { html } = await mountFocusSSR((s) => {
      s.focusSheet = 'whiteNoise'
    })

    const expectedIcons: Array<{ label: string; asset: string }> = [
      { label: '雨声', asset: 'icons/white-noise/rain.webp' },
      { label: '鸟鸣', asset: 'icons/white-noise/bird.webp' },
      { label: '溪流', asset: 'icons/white-noise/stream.webp' },
      { label: '篝火', asset: 'icons/white-noise/fire.webp' },
      { label: '海浪', asset: 'icons/white-noise/wave.webp' },
    ]

    const buttons = [...html.matchAll(/<button[^>]*class="[^"]*white-noise-chip[^"]*"[^>]*>[\s\S]*?<\/button>/g)].map(
      (m) => m[0],
    )
    expect(buttons).toHaveLength(6)

    const offBtn = buttons[0]!
    expect(offBtn).toContain('lucide-volume-x')
    expect(offBtn).toContain('aria-hidden="true"')
    expect(offBtn.replace(/<[^>]+>/g, '').trim()).toBe('关闭')

    for (const [idx, item] of expectedIcons.entries()) {
      const btn = buttons[idx + 1]!
      expect(btn).toContain(item.asset)
      expect(btn).toMatch(/<img[^>]*alt=""[^>]*aria-hidden="true"|<img[^>]*aria-hidden="true"[^>]*alt=""/)
      expect(btn.replace(/<[^>]+>/g, '').trim()).toBe(item.label)
    }
  })

  it('switches running black-cat to state-strict supervisor art under studyLocked or strict countdown while preserving data-animal-id', async () => {
    mocks.app.focus.session = {
      id: 'f-study',
      itemId: null,
      themeId: null,
      title: '自由专注',
      themeName: '自由专注',
      color: '#222222',
      mode: 'countdown',
      targetMs: 1_500_000,
      startedAt: 0,
      timeZone: 'UTC',
      state: 'running',
      elapsedMs: 5_000,
      pausedMs: 0,
      anchorMono: 0,
      anchorEpoch: 0,
      bootId: 0,
      segments: [],
      animalId: 'black-cat',
      skinId: 'default',
      protection: { study: true, source: 'global', whitelist: [] },
    }
    mocks.app.focus.elapsedMs = 5_000

    const studyView = await mountFocusSSR()
    expect(studyView.html).toContain('pets/black-cat/state-strict.webp')
    expect(studyView.html).toContain('data-art-variant="strict"')
    expect(studyView.html).toContain('data-animal-id="black-cat"')

    mocks.app.focus.session = {
      ...mocks.app.focus.session,
      id: 'f-strict',
      strictMode: true,
      protection: { study: false, source: 'global', whitelist: [] },
    }
    const strictView = await mountFocusSSR()
    expect(strictView.html).toContain('pets/black-cat/state-strict.webp')
    expect(strictView.html).toContain('data-art-variant="strict"')
    expect(strictView.html).toContain('data-animal-id="black-cat"')

    mocks.app.focus.session = {
      ...mocks.app.focus.session,
      id: 'f-dog',
      animalId: 'balloon-dog',
      strictMode: false,
      protection: { study: true, source: 'global', whitelist: [] },
    }
    const dogView = await mountFocusSSR()
    expect(dogView.html).toContain('data-animal-id="balloon-dog"')
    expect(dogView.html).not.toContain('state-strict.webp')
  })
})
