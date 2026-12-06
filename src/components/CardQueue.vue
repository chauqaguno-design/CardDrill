<script setup lang="ts">
import { useDrill } from '../composables/useCardDrill'
import { presetLabels, statusLabels } from '../composables/uiLabels'
import type { RoundPreset } from '../core'
import Icon from './Icon.vue'

const d = useDrill()
const presets: RoundPreset[] = ['balanced', 'due_and_wrong', 'forgetting_clear', 'wrong_book', 'bagu_only', 'leetcode_only', 'project_only', 'chain', 'custom']
</script>

<template>
  <aside class="queue pane">
    <div class="queue-header">
      <div class="pane-heading">
        本轮题单
        <span class="count-badge">{{ d.roundCards.length }}</span>
      </div>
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
          <div class="queue-meta">
            <span>{{ card.id }}</span>
            <span v-if="card.freq >= 2" class="pill hot">高频</span>
            <span v-if="card.difficulty" :class="['pill', card.difficulty.toLowerCase()]">{{ card.difficulty }}</span>
            <span>{{ card.rubric.length }} 点</span>
            <span v-if="d.completedInRound.includes(card.id)" class="text-mastered"><Icon name="check" :size="12" /></span>
          </div>
        </div>
      </button>
      <p v-if="!d.roundCards.length" class="empty-inline">没有符合条件的题目</p>
    </div>
  </aside>
</template>
