<script setup lang="ts">
import { useDrill } from '../composables/useCardDrill'
import { themes } from '../composables/uiLabels'
const d = useDrill()
async function refresh() {
  try { await d.refresh(); d.notify('题库已刷新') } catch (e) { d.notify(String(e)) }
}
</script>

<template>
  <header class="topbar">
    <div class="top-main">
      <div class="brand"><span class="brand-mark">▤</span> CardDrill <span class="brand-cn">· 简卡</span></div>
      <div class="top-counts"><span>总题 <b>{{ d.cards.length }}</b></span><span class="text-wrong">✗ 答错 <b>{{ d.counts.wrong }}</b></span><span class="text-fuzzy">● 瑕疵 <b>{{ d.counts.fuzzy }}</b></span><span class="text-mastered">✓ 答对 <b>{{ d.counts.mastered }}</b></span><span class="muted">○ 未做 <b>{{ d.counts.unseen }}</b></span></div>
      <label class="search-box"><span>⌕</span><input id="global-search" v-model="d.query" placeholder="搜索题目、关键词…" aria-label="全局搜索"><kbd>/</kbd></label>
      <button class="icon-button" @click="refresh" title="刷新题库">↻ <span>刷新题库</span></button>
      <button class="settings-btn" @click="d.openToolbox('settings')"><i :class="['cli-dot', { online: d.availability.gemini || d.availability.codex }]"/> CLI / 导入 / 设置</button>
    </div>
    <div class="top-sub">
      <span class="sync-label"><span class="sync-check">✓</span> {{ d.snapshot ? '已同步 ' + new Date(d.snapshot.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '正在同步…' }} <span class="divider-dot">·</span> {{ d.snapshot?.deckDirLabel || '本地题库' }}</span>
      <div class="theme-group" aria-label="主题"><button v-for="t in themes" :key="t.id" :data-theme-choice="t.id" :class="{ selected: d.store.settings.theme === t.id }" :aria-pressed="d.store.settings.theme === t.id" @click="d.setTheme(t.id)">{{ t.name }}</button></div>
      <div class="zoom-group"><button @click="d.zoom(-5)" aria-label="A-">A−</button><button @click="d.zoom(100-d.store.settings.fontScale)" title="恢复字号">{{ d.store.settings.fontScale }}%</button><button @click="d.zoom(5)" aria-label="A+">A+</button></div>
    </div>
  </header>
</template>
