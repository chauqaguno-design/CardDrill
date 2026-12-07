<script setup lang="ts">
import { useDrill } from '../composables/useCardDrill'
import { themes } from '../composables/uiLabels'
import Icon from './Icon.vue'
const d = useDrill()
async function refresh() {
  await d.syncNow(false)
}
</script>

<template>
  <header class="topbar">
    <div class="top-main">
      <button class="icon-button mobile-only-btn" data-testid="mobile-menu-btn" aria-label="打开章节目录" @click="d.mobileNavOpen = !d.mobileNavOpen; d.mobileQueueOpen = false">
        <Icon name="menu" :size="16" />
      </button>
      <div class="brand">
        <span class="brand-mark"><Icon name="brand" :size="16" /></span>
        <span class="brand-text">CardDrill <span class="brand-cn">· 简卡</span></span>
      </div>
      <button class="mobile-scope-btn" @click="d.mobileNavOpen = true; d.mobileQueueOpen = false">
        <span>{{ d.scopeLabel }}</span>
        <Icon name="chevron-down" :size="12" />
      </button>
      <button
        v-if="d.isRemote"
        :class="['remote-pill', d.remoteOnline ? 'is-online' : 'is-offline']"
        data-testid="remote-sync-pill"
        :title="d.remoteOnline ? '已连接电脑实时同步（点击管理连接）' : '点击连接电脑同步与 AI CLI'"
        @click="d.mobileConnectOpen = true"
      >
        <Icon name="wifi" :size="12" />
        <span>{{ d.syncing ? '同步中' : (d.remoteOnline ? '已连电脑' : '连电脑') }}</span>
      </button>
      <button
        v-if="['review', 'queue', 'wrong'].includes(d.view) && d.roundCards.length"
        class="mobile-queue-chip"
        data-testid="mobile-queue-btn"
        @click="d.mobileQueueOpen = !d.mobileQueueOpen; d.mobileNavOpen = false"
      >
        {{ Math.min(d.currentIndex + 1, d.roundCards.length) }}/{{ d.roundCards.length }}
      </button>
      <div class="top-counts" data-testid="scoped-counts">
        <span :class="['scope-chip', d.pillar ? 'pillar-' + d.pillar : '']" :title="'当前统计范围：' + d.scopeLabel">
          {{ d.scopeLabel }} <b>{{ d.counts.total }}</b>
        </span>
        <span class="stat-chip is-wrong"><i class="mastery-dot wrong" />答错 <b>{{ d.counts.wrong }}</b></span>
        <span class="stat-chip is-fuzzy"><i class="mastery-dot fuzzy" />瑕疵 <b>{{ d.counts.fuzzy }}</b></span>
        <span class="stat-chip is-mastered"><i class="mastery-dot mastered" />答对 <b>{{ d.counts.mastered }}</b></span>
        <span class="stat-chip"><i class="mastery-dot unseen" />未做 <b>{{ d.counts.unseen }}</b></span>
      </div>
      <label class="search-box">
        <Icon name="search" :size="14" />
        <input id="global-search" v-model="d.query" placeholder="搜索当前分区题目、关键词…" aria-label="全局搜索" />
        <kbd>/</kbd>
      </label>
      <button class="icon-button qa-top-btn" data-testid="open-qa-drawer" title="打开 AI 问答抽屉 (Ctrl+K)" @click="d.openQaDrawer()">
        <Icon name="message" :size="14" /><span>问八股</span><kbd>Ctrl+K</kbd>
      </button>
      <button class="icon-button" @click="refresh" title="刷新题库">
        <Icon name="refresh" :size="14" /><span>刷新题库</span>
      </button>
      <button class="settings-btn" @click="d.openToolbox('settings')">
        <i :class="['cli-dot', { online: d.availability.agy || d.availability.gemini || d.availability.codex }]" />
        <Icon name="sliders" :size="14" />
        CLI / 导入 / 设置
      </button>
    </div>
    <div class="top-sub">
      <div class="pillar-strip" aria-label="分板块独立题量">
        <button :class="['pillar-pill', 'pillar-bagu', { selected: d.pillar === 'bagu' }]" data-quick-pillar="bagu" @click="d.selectGroup('bagu')">
          <Icon name="book" :size="12" /> 八股 <b>{{ d.pillarTotals.bagu }}</b>
        </button>
        <button :class="['pillar-pill', 'pillar-leetcode', { selected: d.pillar === 'leetcode' }]" data-quick-pillar="leetcode" @click="d.selectGroup('leetcode')">
          <Icon name="code" :size="12" /> LeetCode <b>{{ d.pillarTotals.leetcode }}</b>
        </button>
        <button :class="['pillar-pill', 'pillar-project', { selected: d.pillar === 'project' }]" data-quick-pillar="project" @click="d.selectGroup('project')">
          <Icon name="rocket" :size="12" /> 项目 <b>{{ d.pillarTotals.project }}</b>
        </button>
      </div>
      <span class="sync-label">
        <span class="sync-check"><Icon name="check" :size="13" /></span>
        {{ d.snapshot ? '已同步 ' + new Date(d.snapshot.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '正在同步…' }}
        <span class="divider-dot">·</span>
        {{ d.snapshot?.deckDirLabel || '本地题库' }}
      </span>
      <div class="theme-group" aria-label="主题">
        <button v-for="t in themes" :key="t.id" :data-theme-choice="t.id" :class="{ selected: d.store.settings.theme === t.id }" :aria-pressed="d.store.settings.theme === t.id" @click="d.setTheme(t.id)">{{ t.name }}</button>
      </div>
      <div class="zoom-group">
        <button @click="d.zoom(-5)" aria-label="A-">A−</button>
        <button @click="d.zoom(100 - d.store.settings.fontScale)" title="恢复字号">{{ d.store.settings.fontScale }}%</button>
        <button @click="d.zoom(5)" aria-label="A+">A+</button>
      </div>
    </div>
  </header>
</template>
