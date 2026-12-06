<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { renderSafeInline } from '../core'
import { useDrill } from '../composables/useCardDrill'
import { pillarLabels } from '../composables/uiLabels'
import Icon from './Icon.vue'

const d = useDrill()
const selected = ref(0)
function navigate(delta: number) {
  selected.value = Math.min(d.cramCards.length - 1, Math.max(0, selected.value + delta))
  document.getElementById('cram-' + selected.value)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}
function key(e: KeyboardEvent) {
  if (d.modal || (e.target as HTMLElement)?.matches?.('input,textarea,select')) return
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); navigate(e.key === 'ArrowUp' ? -1 : 1) }
}
function recentMiss(card: typeof d.cards[number], i: number) {
  return d.progressFor(card).history.some(h => Date.now() - Date.parse(h.at) <= 7 * 86400000 && h.marks[i] === 'missed')
}
onMounted(() => window.addEventListener('keydown', key))
onUnmounted(() => window.removeEventListener('keydown', key))
</script>

<template>
  <section class="wide-view cram-view">
    <div class="view-heading">
      <div>
        <span class="eyebrow">快速热脑 · 不写入进度</span>
        <h1><Icon name="zap" :size="22" /> 考前 30 分钟急救</h1>
        <p>项目追问与近期易忘点速览 · {{ d.cramCards.length }} 题</p>
      </div>
      <div class="inline-actions">
        <button @click="navigate(-1)">↑ 上一题</button>
        <button @click="navigate(1)">↓ 下一题</button>
        <b>{{ d.cramCards.length ? selected + 1 : 0 }} / {{ d.cramCards.length }}</b>
      </div>
    </div>

    <div class="notice">优先扫红色近期漏点和琥珀色反复易忘点。此模式不会修改复习记录。</div>

    <article v-for="(card, i) in d.cramCards" :id="'cram-' + i" :key="card.id" :class="['panel', 'cram-card', { active: selected === i }]" @click="selected = i">
      <div class="tag-row">
        <span :class="['pill', 'pillar-' + card.pillar]">{{ pillarLabels[card.pillar] }}</span>
        <span class="pill chapter-pill">{{ card.category }}</span>
        <span v-if="d.store.cards[card.id]?.starred" class="pill hot">★ 重点收藏</span>
        <span class="muted">{{ card.id }}</span>
      </div>
      <h2>{{ i + 1 }}. {{ card.title }}</h2>
      <p v-if="d.store.cards[card.id]?.note" class="cram-note"><b>我的口诀：</b>{{ d.store.cards[card.id]?.note }}</p>
      <ol>
        <li v-for="(p, j) in card.rubric" :key="j" :class="{ 'text-wrong': recentMiss(card, j), 'text-fuzzy': !recentMiss(card, j) && (d.progressFor(card).rubricMissCounts[j] ?? 0) >= 2 }">
          <span v-html="renderSafeInline(p)" />
          <span v-if="(d.progressFor(card).rubricMissCounts[j] ?? 0) >= 2" class="pill hot">易忘 ×{{ d.progressFor(card).rubricMissCounts[j] }}</span>
        </li>
      </ol>
    </article>

    <div v-if="!d.cramCards.length" class="empty-state">
      <h2>暂无高危卡片</h2>
      <p>完成正常复习后，近期漏点会出现在此处。</p>
    </div>
  </section>
</template>
