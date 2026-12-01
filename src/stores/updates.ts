import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { native } from '../platform/bridge'
import { initialUpdateState, updatesDriver } from '../platform/updates'

const FOREGROUND_SYNC_COOLDOWN_MS = 1500

export const useUpdates = defineStore('updates', () => {
  const state = ref(initialUpdateState()),
    checking = ref(false),
    startupChecked = ref(false),
    error = ref('')
  const hasUpdate = computed(() => !!state.value.release)
  let initialized = false,
    polling = false,
    pollTimer: ReturnType<typeof setInterval> | undefined,
    visibilityBound = false,
    lastForegroundSyncAt = 0

  function stopPolling() {
    if (pollTimer !== undefined) {
      clearInterval(pollTimer)
      pollTimer = undefined
    }
  }

  function syncPolling() {
    if (!initialized || !native || state.value.phase !== 'downloading') {
      stopPolling()
      return
    }
    if (pollTimer === undefined && typeof window !== 'undefined') {
      pollTimer = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return
        if (!checking.value) void refresh().catch(() => {})
      }, 1200)
    }
  }

  function onVisibilityChange() {
    if (typeof document !== 'undefined' && !document.hidden) {
      void syncForeground()
    }
  }

  watch(() => state.value.phase, syncPolling, { immediate: true })

  async function refresh() {
    if (polling) return
    polling = true
    try {
      state.value = await updatesDriver.status()
    } finally {
      polling = false
    }
  }
  async function check(force = false) {
    if (checking.value || !native) return
    checking.value = true
    error.value = ''
    try {
      state.value = await updatesDriver.check(force)
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
      await refresh().catch(() => {})
    } finally {
      checking.value = false
    }
  }
  async function syncForeground() {
    if (!native || !initialized) return
    const now = Date.now()
    if (now - lastForegroundSyncAt < FOREGROUND_SYNC_COOLDOWN_MS) return
    lastForegroundSyncAt = now
    await refresh().catch(() => {})
    await check()
  }
  async function init() {
    if (initialized || !native) return
    initialized = true
    lastForegroundSyncAt = Date.now()
    if (typeof document !== 'undefined' && !visibilityBound) {
      document.addEventListener('visibilitychange', onVisibilityChange)
      visibilityBound = true
    }
    try {
      await refresh().catch(() => {})
      await check()
    } finally {
      startupChecked.value = true
      syncPolling()
    }
  }
  function dispose() {
    initialized = false
    stopPolling()
    if (visibilityBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      visibilityBound = false
    }
  }
  return { state, checking, startupChecked, hasUpdate, error, init, refresh, check, syncForeground, dispose }
})
