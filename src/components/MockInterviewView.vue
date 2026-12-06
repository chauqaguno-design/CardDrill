<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { renderSafeInline } from '../core'
import { useDrill } from '../composables/useCardDrill'
import { formatTime, pillarLabels } from '../composables/uiLabels'
import ReviewStage from './ReviewStage.vue'
import Icon from './Icon.vue'

const d = useDrill(), preset = ref('mixed'), now = ref(Date.now())
const custom = ref({ baguCount: 2, projectCount: 1, leetcodeCount: 1 })
let timer: ReturnType<typeof setInterval>
const elapsed = computed(() => Math.max(0, Math.floor((now.value - d.mockStartedAt) / 1000)))
const scores = computed(() => d.mockResults)
const overall = computed(() => scores.value.length ? Math.round(scores.value.reduce((a, b) => a + b.score.weightedRatio, 0) / scores.value.length * 100) : 0)
const breakdown = computed(() => Object.entries(pillarLabels).map(([id, label]) => {
  const subset = scores.value.filter(r => r.card.pillar === id)
  return { label, count: subset.length, score: subset.length ? Math.round(subset.reduce((a, b) => a + b.score.weightedRatio, 0) / subset.length * 100) : 0 }
}))
onMounted(() => timer = setInterval(() => now.value = Date.now(), 1000))
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="mock-view">
    <template v-if="d.mockActive">
      <div class="mock-session">
        <strong><Icon name="mic" :size="15" /> 模拟面试进行中</strong>
        <span class="muted">已用时 {{ formatTime(elapsed) }} / 30:00</span>
        <button @click="d.finishMock">结束面试</button>
      </div>
      <ReviewStage />
    </template>

    <section v-else class="wide-view">
      <div class="view-heading">
        <div>
          <span class="eyebrow">结构化模拟 · 真实自测</span>
          <h1><Icon name="mic" :size="22" /> 模拟面试</h1>
          <p>用独立作答训练表达与深挖能力</p>
        </div>
      </div>

      <article v-if="!d.mockFinished" class="panel form-panel">
        <h2>选择面试方案</h2>
        <p class="muted">综合 30 分钟：2 八股 + 1 项目 + 1 算法。每题可手动勾选，也可使用 CLI 判分。</p>
        <div class="preset-grid">
          <button v-for="p in [{ id: 'mixed', label: '综合 30 分钟' }, { id: 'bagu', label: '专项八股' }, { id: 'project', label: '项目深挖' }, { id: 'leetcode', label: '算法思路' }, { id: 'custom', label: '自定义' }]" :key="p.id" :class="{ selected: preset === p.id }" @click="preset = p.id">{{ p.label }}</button>
        </div>
        <div v-if="preset === 'custom'" class="form-grid">
          <label>八股题数<input type="number" min="0" max="30" v-model.number="custom.baguCount" /></label>
          <label>项目题数<input type="number" min="0" max="30" v-model.number="custom.projectCount" /></label>
          <label>算法题数<input type="number" min="0" max="30" v-model.number="custom.leetcodeCount" /></label>
        </div>
        <button class="primary" @click="d.startMock(preset, preset === 'custom' ? custom : undefined)">开始模拟面试</button>
      </article>

      <template v-else>
        <article class="panel form-panel">
          <span class="eyebrow">本场评分卡</span>
          <h2>模拟面试评分卡</h2>
          <div class="mock-score">{{ overall }}<small> / 100</small></div>
          <p>已回答 {{ scores.length }} 题 · {{ d.mockResults.reduce((n, r) => n + r.marks.filter(m => m !== 'hit').length, 0) }} 个遗漏或模糊点</p>
          <div v-for="b in breakdown" :key="b.label" class="breakdown-row">
            <span>{{ b.label }}</span>
            <div class="progress-track"><div :style="{ width: b.score + '%' }" /></div>
            <b>{{ b.count ? b.score + '%' : '未考察' }}</b>
          </div>
          <div class="inline-actions">
            <button class="primary" :disabled="d.mockSaved" @click="d.saveMock">{{ d.mockSaved ? '已写入遗忘队列' : '将本场漏点写入遗忘队列' }}</button>
            <button @click="d.mockFinished = false">再来一场</button>
          </div>
        </article>
        <article v-for="r in scores" :key="r.card.id" class="panel form-panel">
          <h3>{{ r.card.title }} · {{ Math.round(r.score.weightedRatio * 100) }}%</h3>
          <ul>
            <li v-for="(p, i) in r.card.rubric" :key="i" :class="'text-' + (r.marks[i] === 'hit' ? 'mastered' : r.marks[i] === 'fuzzy' ? 'fuzzy' : 'wrong')">
              {{ r.marks[i] === 'hit' ? '✓' : '✗' }} <span v-html="renderSafeInline(p)" />
            </li>
          </ul>
        </article>
      </template>
    </section>
  </div>
</template>
