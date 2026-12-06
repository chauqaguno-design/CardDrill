<script setup lang="ts">
import { computed } from 'vue'
import { useDrill } from '../composables/useCardDrill'
import { pillarLabels, presetLabels, stageLabels, statusLabels } from '../composables/uiLabels'
import type { RoundPreset } from '../core'
import Icon from './Icon.vue'

const d = useDrill()
const presets: RoundPreset[] = ['due_and_wrong', 'chapter_order', 'forgetting_clear', 'wrong_book', 'chain', 'balanced', 'custom']

const categorySelectLabel = computed(() =>
  d.pillar === 'bagu' ? '选择八股章节' : d.pillar === 'leetcode' ? '选择算法题型' : d.pillar === 'project' ? '选择项目' : '选择分类'
)
const allInPillarLabel = computed(() =>
  d.pillar === 'bagu' ? `全部八股 (${d.pillarTotals.bagu})` : d.pillar === 'leetcode' ? `全部 LeetCode (${d.pillarTotals.leetcode})` : d.pillar === 'project' ? `全部项目 (${d.pillarTotals.project})` : `全部题库 (${d.cards.length})`
)

function onCategoryChange(event: Event) {
  const val = (event.target as HTMLSelectElement).value
  d.selectGroup(d.pillar || 'bagu', val)
}
</script>

<template>
  <aside class="queue pane">
    <div class="queue-header">
      <div class="pane-heading">
        本轮题单
        <span class="count-badge">{{ d.roundCards.length }}</span>
        <button class="text-button queue-list-btn" title="在表格中查看当前范围全部题目" @click="d.selectGroup(d.pillar, d.category, d.chain, 'all')">列表</button>
      </div>

      <div v-if="d.pillar" class="queue-scope-row">
        <span :class="['pill', 'pillar-' + d.pillar]">{{ pillarLabels[d.pillar] }}</span>
        <span v-if="d.activePlanBlockId" class="pill stage-learn">今日计划</span>
        <span v-if="d.chain" class="pill">链: {{ d.chain }}</span>
        <button v-if="d.chain" class="text-button mini-clear" @click="d.selectGroup(d.pillar, d.category)">× 全章</button>
      </div>

      <select v-if="d.pillar && d.categoriesInPillar.length" :value="d.category" :aria-label="categorySelectLabel" data-testid="chapter-select" @change="onCategoryChange">
        <option value="">{{ allInPillarLabel }}</option>
        <option v-for="cat in d.categoriesInPillar" :key="cat.name" :value="cat.name">{{ cat.name }} ({{ cat.count }})</option>
      </select>

      <select :value="d.roundPreset" aria-label="组卷预设" @change="d.startRound(($event.target as HTMLSelectElement).value as RoundPreset)">
        <option v-for="p in presets" :key="p" :value="p" :disabled="p === 'custom'">{{ presetLabels[p] }}</option>
      </select>

      <div class="queue-progress">
        <span>已完成 <b>{{ d.completedInRound.length }}</b> / {{ d.roundCards.length }}</span>
        <span>{{ d.roundCards.length ? Math.round(d.completedInRound.length / d.roundCards.length * 100) : 0 }}%</span>
      </div>
      <div class="progress-track">
        <div :style="{ width: (d.roundCards.length ? d.completedInRound.length / d.roundCards.length * 100 : 0) + '%' }" />
      </div>
    </div>

    <div class="queue-list scroll-area">
      <button v-for="(card, i) in d.roundCards" :key="card.id" :class="['queue-card', { active: i === d.currentIndex }]" @click="d.goTo(i)" :aria-current="i === d.currentIndex">
        <span :class="['mastery-dot', d.progressFor(card).status]" :title="statusLabels[d.progressFor(card).status]" />
        <div class="queue-card-body">
          <div class="queue-title">{{ card.title }}</div>
          <div class="queue-chapter-line">
            <span class="chapter-tag">{{ card.category }}</span>
            <span v-if="card.chain" class="chapter-sub">· {{ card.chain }}</span>
          </div>
          <div class="queue-meta">
            <span>{{ card.id }}</span>
            <span :class="['pill', 'stage-' + d.stageFor(card)]">{{ stageLabels[d.stageFor(card)] }}</span>
            <span v-if="card.freq >= 2" class="pill hot">高频</span>
            <span v-if="card.difficulty" :class="['pill', card.difficulty.toLowerCase()]">{{ card.difficulty }}</span>
            <span>{{ card.rubric.length }} 点</span>
            <span v-if="d.completedInRound.includes(card.id)" class="text-mastered"><Icon name="check" :size="12" /></span>
          </div>
        </div>
      </button>
      <p v-if="!d.roundCards.length" class="empty-inline">当前范围内暂无符合条件的题目</p>
    </div>
  </aside>
</template>
