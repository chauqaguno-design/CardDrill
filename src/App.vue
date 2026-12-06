<script setup lang="ts">
import { onMounted, onUnmounted, provide, computed } from 'vue'
import { cardDrillKey, useCardDrill } from './composables/useCardDrill'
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
onMounted(() => { void d.boot(); window.addEventListener('keydown', key) })
onUnmounted(() => window.removeEventListener('keydown', key))
</script>

<template>
  <div id="card-drill" class="app-shell" :data-theme="d.store.settings.theme" :style="{ fontSize: (14 * d.store.settings.fontScale / 100) + 'px' }">
    <TopBar />
    <div class="workspace">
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
    <div v-if="d.toast" class="toast" role="status">
      <span>{{ d.toast }}</span>
      <button v-if="d.toastCanUndo && d.lastUndo" class="toast-undo-btn" data-testid="undo-submit-btn" @click="d.undoLastSubmit()">
        <Icon name="undo" :size="13" /> 撤销 (Ctrl+Z)
      </button>
    </div>
  </div>
</template>
