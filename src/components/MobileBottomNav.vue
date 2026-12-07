<script setup lang="ts">
import { computed } from 'vue'
import { useDrill, type View } from '../composables/useCardDrill'
import { themes } from '../composables/uiLabels'
import Icon, { type IconName } from './Icon.vue'

const d = useDrill()
const inReview = computed(() => ['review', 'queue', 'wrong'].includes(d.view))

const moreViews: { id: View; icon: IconName; label: string; badge?: () => number }[] = [
  { id: 'all', icon: 'layers', label: '全部题目' },
  { id: 'wrong', icon: 'alert', label: '错题本', badge: () => d.counts.wrongBook },
  { id: 'cram', icon: 'zap', label: '考前30分急救' },
  { id: 'mock', icon: 'mic', label: '模拟面试' },
  { id: 'stats', icon: 'chart', label: '统计与诊断' }
]
</script>

<template>
  <!-- Mobile Bottom Sheet for "更多" -->
  <Teleport to="body">
    <div v-if="d.mobileMoreOpen" class="mobile-sheet-backdrop" @click.self="d.mobileMoreOpen = false">
      <section class="mobile-sheet" :data-theme="d.store.settings.theme" role="dialog" aria-modal="true" aria-label="更多功能">
        <div class="mobile-sheet-head">
          <strong>更多工作台与外观</strong>
          <button class="close-button" aria-label="关闭" @click="d.mobileMoreOpen = false"><Icon name="x" :size="18" /></button>
        </div>

        <div class="mobile-more-grid">
          <button
            v-for="item in moreViews"
            :key="item.id"
            :class="['mobile-more-tile', { active: d.view === item.id }]"
            @click="d.selectView(item.id)"
          >
            <Icon :name="item.icon" :size="18" />
            <span>{{ item.label }}</span>
            <small v-if="item.badge && item.badge() > 0" class="pill hot">{{ item.badge() }}</small>
          </button>
          <button class="mobile-more-tile" @click="d.closeMobileOverlays(); d.openToolbox('settings')">
            <Icon name="sliders" :size="18" />
            <span>模型与设置</span>
          </button>
          <button v-if="d.isRemote" class="mobile-more-tile" @click="d.closeMobileOverlays(); d.mobileConnectOpen = true">
            <Icon name="wifi" :size="18" />
            <span>{{ d.remoteOnline ? '电脑已连接' : '连接电脑同步' }}</span>
          </button>
        </div>

        <div class="mobile-sheet-section">
          <span class="small-label">护眼主题</span>
          <div class="theme-group mobile-theme-row">
            <button
              v-for="t in themes"
              :key="t.id"
              :class="{ selected: d.store.settings.theme === t.id }"
              @click="d.setTheme(t.id)"
            >{{ t.name }}</button>
          </div>
        </div>

        <div class="mobile-sheet-section mobile-zoom-row">
          <span class="small-label">字号缩放</span>
          <div class="zoom-group">
            <button @click="d.zoom(-5)">A−</button>
            <button @click="d.zoom(100 - d.store.settings.fontScale)">{{ d.store.settings.fontScale }}%</button>
            <button @click="d.zoom(5)">A+</button>
          </div>
        </div>
      </section>
    </div>
  </Teleport>

  <!-- Mobile Fixed Bottom Navigation Bar (only visible <= 900px) -->
  <nav class="mobile-bottom-nav" aria-label="手机底部导航" data-testid="mobile-bottom-nav">
    <button :class="['mb-tab', { active: d.view === 'plan' }]" @click="d.selectView('plan')">
      <Icon name="calendar" :size="19" />
      <span>今日计划</span>
    </button>
    <button :class="['mb-tab', { active: inReview }]" @click="d.selectView('review')">
      <Icon name="cards" :size="19" />
      <span>背卡片</span>
    </button>
    <button :class="['mb-tab', { active: d.qaOpen }]" @click="d.openQaDrawer()">
      <Icon name="message" :size="19" />
      <span>问八股</span>
    </button>
    <button :class="['mb-tab', { active: d.view === 'qa' }]" @click="d.selectView('qa')">
      <Icon name="book-open" :size="19" />
      <span>问题库</span>
      <i v-if="d.qaBank.length" class="mb-badge">{{ d.qaBank.length }}</i>
    </button>
    <button :class="['mb-tab', { active: d.mobileMoreOpen }]" @click="d.mobileMoreOpen = !d.mobileMoreOpen">
      <Icon name="more" :size="19" />
      <span>更多</span>
    </button>
  </nav>
</template>
