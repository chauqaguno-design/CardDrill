<script setup lang="ts">
import { onMounted, onUnmounted, provide, computed } from 'vue'
import { cardDrillKey, useCardDrill } from './composables/useCardDrill'
import { isNativeCapacitor } from './bridge'
import TopBar from './components/TopBar.vue'
import SidebarNav from './components/SidebarNav.vue'
import CardQueue from './components/CardQueue.vue'
import ReviewStage from './components/ReviewStage.vue'
import DailyPlanView from './components/DailyPlanView.vue'
import QaBankView from './components/QaBankView.vue'
import QaDrawer from './components/QaDrawer.vue'
import AllCardsView from './components/AllCardsView.vue'
import CramModeView from './components/CramModeView.vue'
import MockInterviewView from './components/MockInterviewView.vue'
import StatsView from './components/StatsView.vue'
import ToolboxModal from './components/ToolboxModal.vue'
import MobileBottomNav from './components/MobileBottomNav.vue'
import MobileConnectSheet from './components/MobileConnectSheet.vue'
import Icon from './components/Icon.vue'

const d = useCardDrill()
provide(cardDrillKey, d)
const reviewing = computed(() => ['review', 'queue', 'wrong'].includes(d.view))
function key(e: KeyboardEvent) {
  const inInput = Boolean((e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable="true"]'))
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k' && !d.modal) {
    e.preventDefault()
    if (d.qaOpen) d.closeQaDrawer()
    else d.openQaDrawer()
    return
  }
  if (e.key === '/' && !d.modal && !d.qaOpen && !inInput) {
    e.preventDefault()
    document.getElementById('global-search')?.focus()
    return
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !d.modal && !d.qaOpen && !inInput && d.lastUndo) {
    e.preventDefault()
    d.undoLastSubmit()
  }
}
function onVisible() {
  if (document.visibilityState === 'visible' && (d.isRemote || d.bridge.isDesktop) && !d.judging && !d.qaBusy && !d.tutorLoading) {
    void d.syncNow(true)
  }
}
let removeBackListener: (() => void) | null = null
let baseViewportHeight = 0
let kbBlurTimer: ReturnType<typeof setTimeout> | undefined

function isEditableEl(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false
  return el.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"]),textarea,select,[contenteditable="true"]')
}
function syncKeyboardClass(forceInputFocused?: boolean) {
  if (typeof window === 'undefined' || window.innerWidth > 900) {
    document.body.classList.remove('keyboard-open')
    return
  }
  const vv = window.visualViewport
  const shrunk = vv ? (baseViewportHeight - vv.height > 120) : false
  const focused = forceInputFocused ?? isEditableEl(document.activeElement)
  document.body.classList.toggle('keyboard-open', focused || shrunk)
}
function onFocusIn(e: FocusEvent) {
  if (kbBlurTimer) { clearTimeout(kbBlurTimer); kbBlurTimer = undefined }
  if (!isEditableEl(e.target)) return
  syncKeyboardClass(true)
  if (window.innerWidth <= 900) {
    const target = e.target
    setTimeout(() => {
      try { target.scrollIntoView({ block: 'center', behavior: 'smooth' }) } catch {}
    }, 180)
  }
}
function onFocusOut() {
  if (kbBlurTimer) clearTimeout(kbBlurTimer)
  kbBlurTimer = setTimeout(() => syncKeyboardClass(false), 120)
}
function onViewportResize() {
  if (window.innerWidth > 900) {
    document.body.classList.remove('keyboard-open')
    return
  }
  const h = window.visualViewport?.height ?? window.innerHeight
  if (h > baseViewportHeight) baseViewportHeight = h
  syncKeyboardClass()
}

onMounted(() => {
  void d.boot()
  baseViewportHeight = window.visualViewport?.height ?? window.innerHeight
  window.addEventListener('keydown', key)
  document.addEventListener('visibilitychange', onVisible)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
  window.visualViewport?.addEventListener('resize', onViewportResize)
  if (isNativeCapacitor()) {
    void import('@capacitor/app').then(({ App: CapApp }) => {
      void CapApp.addListener('backButton', ({ canGoBack }) => {
        if (d.qaOpen) { d.closeQaDrawer(); return }
        if (d.modal) { d.modal = null; return }
        if (d.mobileConnectOpen || d.mobileMoreOpen || d.mobileNavOpen || d.mobileQueueOpen) { d.closeMobileOverlays(); return }
        if (d.jumpStack.length) { d.returnFromJump(); return }
        if (d.view !== 'review') { d.selectView('review'); return }
        if (!canGoBack) void CapApp.minimizeApp()
      }).then(handle => { removeBackListener = () => { void handle.remove() } })
    }).catch(() => {})
  }
})
onUnmounted(() => {
  window.removeEventListener('keydown', key)
  document.removeEventListener('visibilitychange', onVisible)
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('focusout', onFocusOut)
  window.visualViewport?.removeEventListener('resize', onViewportResize)
  if (kbBlurTimer) clearTimeout(kbBlurTimer)
  document.body.classList.remove('keyboard-open')
  removeBackListener?.()
})
</script>

<template>
  <div id="card-drill" class="app-shell" :data-theme="d.store.settings.theme" :style="{ '--font-scale': String(d.store.settings.fontScale / 100) }">
    <TopBar />
    <div :class="['workspace', { 'mobile-nav-open': d.mobileNavOpen, 'mobile-queue-open': d.mobileQueueOpen }]">
      <div v-if="d.mobileNavOpen || d.mobileQueueOpen" class="mobile-drawer-backdrop" @click="d.closeMobileOverlays()" />
      <SidebarNav />
      <template v-if="d.loading">
        <main class="main-pane"><div class="empty-state"><span class="empty-icon"><Icon name="clock" :size="24" /></span><h2>正在读取本地题库…</h2></div></main>
      </template>
      <template v-else>
        <CardQueue v-if="reviewing" />
        <main :class="['main-pane', 'pane', { 'review-main': reviewing }]">
          <ReviewStage v-if="reviewing" />
          <DailyPlanView v-else-if="d.view === 'plan'" />
          <QaBankView v-else-if="d.view === 'qa'" />
          <AllCardsView v-else-if="d.view === 'all'" />
          <CramModeView v-else-if="d.view === 'cram'" />
          <MockInterviewView v-else-if="d.view === 'mock'" />
          <StatsView v-else-if="d.view === 'stats'" />
        </main>
      </template>
    </div>
    <ToolboxModal />
    <QaDrawer />
    <MobileBottomNav />
    <MobileConnectSheet />
    <div v-if="d.toast" class="toast" role="status">
      <span>{{ d.toast }}</span>
      <button v-if="d.toastCanUndo && d.lastUndo" class="toast-undo-btn" data-testid="undo-submit-btn" @click="d.undoLastSubmit()">
        <Icon name="undo" :size="13" /> 撤销 (Ctrl+Z)
      </button>
    </div>
  </div>
</template>
