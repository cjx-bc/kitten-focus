<script setup lang="ts">
import { onBeforeUnmount, onMounted, computed, watch, ref, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { App as CapacitorApp } from '@capacitor/app'
import { consumeFocusReturn, consumeLockReturn, consumeRecoveryReturn, resolveMainEntry, native, onNativeOverlayEvent, syncFocusOverlayState } from './platform/bridge'
import { notifyNativeSplashReady } from './platform/splash'
import { createWebWakeLockController } from './platform/wakeLock'
import { resolveRestDurationMs } from './domain/rest'
import { useApp } from './stores/app'
import focusNavIcon from './assets/ink/icons/nav/focus.webp'
import calendarNavIcon from './assets/ink/icons/nav/calendar.webp'
import catNavIcon from './assets/ink/icons/nav/cat.webp'
import statisticsNavIcon from './assets/ink/icons/nav/statistics.webp'
import settingsPawNavIcon from './assets/ink/icons/nav/settings-paw.webp'
import Sheet from './components/Sheet.vue'
import RecoverySheet from './components/RecoverySheet.vue'
import UpdateSettings from './components/UpdateSettings.vue'
import { waitForDialogClose } from './components/sheetClose'
import { createTabSwipe } from './navigation/tabSwipe'
import { isStudyFocusSafePath, isStudySessionLocked } from './navigation/mainEntry'
import { shouldAutoPromptUpdate, readDismissedUpdateCode, saveDismissedUpdateCode } from './domain/updatePrompt'
import { useUpdates } from './stores/updates'
const app = useApp(),
  recoveryOpen = ref(false),
  updatePromptOpen = ref(false),
  promptedReleaseCode = ref<number | null>(null),
  dismissedReleaseCode = ref<number | null>(readDismissedUpdateCode()),
  updatePromptBusy = ref(false),
  toastEl = ref<HTMLElement | null>(null),
  updates = useUpdates(),
  route = useRoute(),
  router = useRouter(),
  full = computed(
    () =>
      ['/rest', '/lock', '/permissions', '/help', '/emergency', '/recovery', '/tasks'].includes(route.path) ||
      (route.path === '/focus' && Boolean(app.focus.session || app.lastResult)),
  )
watch(
  [
    () => app.ready,
    () => route.path,
    () => app.focus.session?.id,
    () => app.focus.session?.protection?.study,
    () => app.lock.session?.id,
  ],
  () => {
    if (native && app.ready) void syncFocusOverlayState(route.path)
  },
)
function showToastPopover() {
  const el = toastEl.value
  if (!el || !app.toast) return
  try {
    if (el.matches?.(':popover-open')) el.hidePopover?.()
  } catch {}
  try {
    el.showPopover?.()
  } catch {}
}
watch([toastEl, () => app.toast], showToastPopover, { flush: 'post' })
watch(() => app.lock.session?.id, async id => {
  if (!id) return
  const destination = await resolveMainEntry(route.path)
  if (destination !== route.path) await router.replace(destination)
})
const wakeLock = createWebWakeLockController()
watch(
  [
    () => app.ready,
    () => app.data.preferences.keepScreenOn,
    () => app.focus.session?.state,
    () => app.rest.session?.state,
  ],
  ([isReady, keepScreenOn, focusState, restState]) => {
    if (native) return
    const shouldKeepAwake =
      Boolean(isReady) &&
      keepScreenOn !== false &&
      (focusState === 'running' || restState === 'running')
    void wakeLock.sync(shouldKeepAwake)
  },
  { immediate: true },
)
let autoRestTimer: ReturnType<typeof setTimeout> | undefined
function clearAutoRestTimer() {
  if (autoRestTimer !== undefined) {
    clearTimeout(autoRestTimer)
    autoRestTimer = undefined
  }
}
watch([() => app.ready, () => app.rest.session?.record.id, () => route.path], ([ready, id, path]) => {
  if (!ready || !id) {
    clearAutoRestTimer()
    return
  }
  if (path === '/rest') {
    clearAutoRestTimer()
    return
  }
  const restSession = app.rest.session
  const restTotalMs =
    restSession?.durationMs && restSession.durationMs > 0
      ? restSession.durationMs
      : resolveRestDurationMs(app.data.preferences.restMinutes)
  const elapsedRestMs = restTotalMs - app.rest.remainingMs
  const isFreshHarvestOnFocus =
    path === '/focus' &&
    restSession?.state === 'running' &&
    app.lastResult?.id === id &&
    app.lastResult?.status === 'completed' &&
    elapsedRestMs >= 0 &&
    elapsedRestMs < 2500
  if (isFreshHarvestOnFocus) {
    if (autoRestTimer === undefined) {
      app.notify('本次专注正常结束，即将开始休息')
      autoRestTimer = setTimeout(() => {
        autoRestTimer = undefined
        if (app.rest.session?.state === 'running' && route.path !== '/rest') {
          void router.replace('/rest')
        }
      }, 1500)
    }
    return
  }
  clearAutoRestTimer()
  void router.replace('/rest')
})
watch(
  [() => app.ready, () => app.focus.session?.id, () => isStudySessionLocked(app.focus.session), () => route.path],
  async ([ready, id, locked, path]) => {
    if (ready && id && locked && !isStudyFocusSafePath(path)) {
      await router.replace('/focus')
    }
  },
  { immediate: true },
)
const tabs = [
  { path: '/focus', label: '专注', icon: focusNavIcon },
  { path: '/calendar', label: '时间轴', icon: calendarNavIcon },
  { path: '/cat', label: '农场', icon: catNavIcon },
  { path: '/statistics', label: '统计', icon: statisticsNavIcon },
  { path: '/settings', label: '我的', icon: settingsPawNavIcon },
]
const swipe = createTabSwipe({
  paths: tabs.map((tab) => tab.path),
  currentPath: () => route.path,
  isBlocked: () => !app.ready || full.value || isStudySessionLocked(app.focus.session),
  navigate: (path) => void router.replace(path),
})
function maybeOpenUpdatePrompt() {
  const releaseCode = updates.state?.release?.versionCode ?? null
  if (
    shouldAutoPromptUpdate({
      native,
      ready: app.ready,
      releaseCode,
      promptedCode: promptedReleaseCode.value,
      dismissedCode: dismissedReleaseCode.value,
      hasActiveSession: Boolean(app.focus.session || app.rest.session || app.lock.session),
      isFullscreenRoute: full.value,
      hasOpenDialog:
        typeof document !== 'undefined' && document.querySelectorAll('dialog[open]').length > 0,
      recoveryOpen: recoveryOpen.value,
      strictConfirmationOpen: Boolean(app.strictConfirmation),
    })
  ) {
    promptedReleaseCode.value = releaseCode
    updatePromptOpen.value = true
  }
}
function dismissUpdatePrompt(persistForVersion: boolean) {
  updatePromptOpen.value = false
  const releaseCode = updates.state?.release?.versionCode ?? null
  if (persistForVersion && releaseCode !== null && releaseCode > 0) {
    dismissedReleaseCode.value = releaseCode
    saveDismissedUpdateCode(releaseCode)
  }
}
watch(
  [() => updates.startupChecked, () => updates.state?.release?.versionCode, () => app.ready, full],
  ([checked]) => {
    if (checked) maybeOpenUpdatePrompt()
  },
  { flush: 'post' },
)
watch(
  [() => Boolean(app.focus.session || app.rest.session || app.lock.session), full],
  ([active, isFull]) => {
    if (active || isFull) updatePromptOpen.value = false
  },
)
watch(
  () => app.sheetCloseSignal,
  () => {
    updatePromptOpen.value = false
  },
)
let recoveryPreemptPromise: Promise<void> | null = null
async function openRecoveryPreempting() {
  if (recoveryOpen.value) return
  if (recoveryPreemptPromise) return recoveryPreemptPromise
  recoveryPreemptPromise = (async () => {
    updatePromptOpen.value = false
    if (app.strictConfirmation) app.confirmStrictStart(false)
    app.requestCloseSheets()
    await waitForDialogClose(220)
    recoveryOpen.value = true
  })().finally(() => {
    recoveryPreemptPromise = null
  })
  return recoveryPreemptPromise
}
const onOpenRecovery = () => {
  void openRecoveryPreempting()
}
const onRecoveryReturnRequest = async () => {
  if (await consumeRecoveryReturn()) await openRecoveryPreempting()
}
const onFocusReturnRequest = async () => {
  await consumeFocusReturn()
  void router.replace(app.lock.session ? '/lock' : '/focus')
}
const onLockReturnRequest = async () => {
  await consumeLockReturn()
  void router.replace('/lock')
}
function scheduleSplashReady() {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(() => notifyNativeSplashReady()))
  } else {
    notifyNativeSplashReady()
  }
}
const onCloseSheets = () => {
  updatePromptOpen.value = false
}
let unmounted = false
let stopOverlayEvents: (() => void) | undefined
let appStateHandle: { remove: () => Promise<void> } | undefined
let backButtonHandle: { remove: () => Promise<void> } | undefined
onMounted(async () => {
  window.addEventListener('open-recovery', onOpenRecovery)
  window.addEventListener('recovery-return-request', onRecoveryReturnRequest)
  window.addEventListener('focus-return-request', onFocusReturnRequest)
  window.addEventListener('lock-return-request', onLockReturnRequest)
  window.addEventListener('ux-close-sheets', onCloseSheets)
  try {
    await app.init()
    if (unmounted) return
    if (await consumeFocusReturn()) {
      if (app.lock.session) await router.replace('/lock')
      else if (app.focus.session) await router.replace('/focus')
    }
    if (unmounted) return
    if (await consumeLockReturn()) await router.replace('/lock')
    if (unmounted) return
    if (await consumeRecoveryReturn()) await openRecoveryPreempting()
    if (unmounted) return
    void updates.init()
    if (native) {
      void syncFocusOverlayState(route.path)
      const stopOverlay = await onNativeOverlayEvent({
        onNavigate: (path) => {
          void router.push(path)
        },
        onSessionChanged: () => {
          void app.tick()
          void app.syncStoredWhiteNoise()
        },
        onWhiteNoisePaused: () => {
          app.pauseWhiteNoiseForNoisy()
          app.notify('音频输出已断开，白噪音已暂停')
        },
        onWhiteNoiseResumed: () => {
          app.clearWhiteNoiseNoisyPause()
        },
      })
      if (unmounted) {
        stopOverlay()
        return
      }
      stopOverlayEvents = stopOverlay
      const nextAppStateHandle = await CapacitorApp.addListener('appStateChange', (state) => {
        if (state.isActive) {
          void syncFocusOverlayState(route.path)
          void app.tick()
          void updates.syncForeground()
        }
      })
      if (unmounted) {
        void nextAppStateHandle.remove().catch(() => {})
        return
      }
      appStateHandle = nextAppStateHandle
      const nextBackButtonHandle = await CapacitorApp.addListener('backButton', () => {
        const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
        if (dialogs.length)
          dialogs[dialogs.length - 1]!.dispatchEvent(
            new Event('cancel'),
          )
        else if (route.path === '/rest') document.dispatchEvent(new Event('rest-exit-request'))
        else if (isStudySessionLocked(app.focus.session)) {
          if (route.path === '/focus') app.notify('学霸模式进行中，结束后可返回')
          else void router.replace('/focus')
        } else if (route.path === '/focus') {
          if (app.focus.session) {
            app.notify('专注进行中，请在页面内暂停、取消或结束')
          } else if (app.lastResult) {
            const ev = new CustomEvent('focus-result-back', { cancelable: true })
            window.dispatchEvent(ev)
            if (!ev.defaultPrevented) app.dismissResult()
          } else {
            void CapacitorApp.minimizeApp()
          }
        } else {
          void router.replace('/focus')
        }
      })
      if (unmounted) {
        void nextBackButtonHandle.remove().catch(() => {})
        return
      }
      backButtonHandle = nextBackButtonHandle
    }
  } finally {
    await router.isReady().catch(() => {})
    await nextTick()
    scheduleSplashReady()
  }
})
onBeforeUnmount(() => {
  unmounted = true
  clearAutoRestTimer()
  void wakeLock.dispose()
  stopOverlayEvents?.()
  stopOverlayEvents = undefined
  void appStateHandle?.remove().catch(() => {})
  appStateHandle = undefined
  void backButtonHandle?.remove().catch(() => {})
  backButtonHandle = undefined
  updates.dispose?.()
  app.dispose?.()
  window.removeEventListener('open-recovery', onOpenRecovery)
  window.removeEventListener('recovery-return-request', onRecoveryReturnRequest)
  window.removeEventListener('focus-return-request', onFocusReturnRequest)
  window.removeEventListener('lock-return-request', onLockReturnRequest)
  window.removeEventListener('ux-close-sheets', onCloseSheets)
})
</script>
<template>
  <div class="app-shell" :class="{ fullscreen: full }">
    <div v-if="!app.ready && !app.error" class="boot" :class="{ 'boot-native': native }">
      <template v-if="!native">
        <span class="wordmark">小猫专注</span>
        <p>专注此刻，陪小猫一起长大</p>
      </template>
    </div>
    <template v-else
      ><div v-if="app.error" role="alert" class="error-banner">
        {{ app.error }}<button v-if="app.ready" @click="app.error = ''">关闭</button>
      </div>
      <main
        @touchstart.passive="swipe.start"
        @touchmove="swipe.move"
        @touchend="swipe.end"
        @touchcancel="swipe.reset"
      >
        <RouterView />
      </main>
      <nav v-if="!full" class="tabbar" aria-label="主导航">
        <RouterLink
          v-for="tab in tabs"
          :key="tab.path"
          :to="tab.path"
          :aria-label="tab.path === '/settings' && updates.hasUpdate ? '我的，有新版本' : tab.label"
          :aria-current="route.path === tab.path ? 'page' : undefined"
          ><img
            class="tab-icon"
            :src="tab.icon"
            alt=""
            aria-hidden="true"
            width="24"
            height="24"
            draggable="false"
          /><span
            v-if="tab.path === '/settings' && updates.hasUpdate"
            class="nav-update-dot"
            aria-hidden="true"
        /></RouterLink></nav></template
    ><Sheet
      :open="!!app.strictConfirmation"
      title="开始严格倒计时"
      @close="app.confirmStrictStart(false)"
    >
      <div class="stack">
        <p>已开启严格倒计时：开始后不能暂停、取消或提前结束，是否开始？</p>
        <div class="form-footer">
          <button type="button" class="secondary" @click="app.confirmStrictStart(false)">取消</button>
          <button type="button" class="primary" @click="app.confirmStrictStart(true)">确认开始</button>
        </div>
      </div>
    </Sheet><Sheet
      :open="updatePromptOpen"
      :title="updates.state?.phase === 'ready' ? '更新已就绪' : '发现新版本'"
      :close-disabled="updatePromptBusy"
      @close="dismissUpdatePrompt(updates.state?.phase !== 'downloading')"
    >
      <UpdateSettings
        view="about"
        compact
        @busy-change="updatePromptBusy = $event"
        @dismiss="dismissUpdatePrompt(true)"
        @hide="dismissUpdatePrompt(false)"
      />
    </Sheet><RecoverySheet :open="recoveryOpen" @close="recoveryOpen = false" /><Transition name="toast"
      ><div v-if="app.toast" ref="toastEl" popover="manual" class="toast" role="status">{{ app.toast }}</div></Transition
    >
  </div>
</template>
<style scoped>
.toast[popover] {
  inset: auto auto calc(var(--nav-height) + env(safe-area-inset-bottom) + 20px) 50%;
  margin: 0;
  border: 0;
  padding: 12px 20px;
  width: max-content;
  max-width: min(85%, 430px);
  overflow: visible;
  color: var(--surface-card);
  background: rgba(30, 29, 27, 0.94);
}
.toast[popover]::backdrop {
  display: none;
}
</style>
