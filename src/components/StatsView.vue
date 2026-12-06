<script setup lang="ts">
import { computed } from 'vue'
import { useDrill } from '../composables/useCardDrill'
import { pillarLabels, statusLabels, stuckTags } from '../composables/uiLabels'
import { renderSafeInline, type CardPillar, type MasteryStatus } from '../core'
import Icon from './Icon.vue'

const d = useDrill()
const statuses: MasteryStatus[] = ['mastered', 'fuzzy', 'wrong', 'unseen']
const metrics = computed(() => [
  { label: '题库总量', value: d.stats.total, sub: '全部板块' },
  { label: '已掌握', value: d.stats.mastered, sub: (d.stats.total ? Math.round(d.stats.mastered / d.stats.total * 100) : 0) + '% 掌握率' },
  { label: '待复习', value: d.stats.dueCount, sub: '今日到期与未练习' },
  { label: '错题本', value: d.stats.wrongBookCount, sub: '需要持续巩固' }
])
const lcCategories = computed(() => [...new Set(d.cards.filter(c => c.pillar === 'leetcode').map(c => c.category))].map(category => ({
  category,
  counts: stuckTags.map(tag => d.cards.filter(c => c.pillar === 'leetcode' && c.category === category).reduce((n, c) => n + d.progressFor(c).history.filter(h => h.stuckTags?.includes(tag)).length, 0))
})))
</script>

<template>
  <section class="wide-view stats-view">
    <div class="view-heading">
      <div>
        <span class="eyebrow">进度与复盘</span>
        <h1><Icon name="chart" :size="22" /> 统计与诊断</h1>
        <p>把薄弱点还原到每一道题、每一个得分点。</p>
      </div>
      <button @click="d.openToolbox('settings')"><Icon name="download" :size="14" /> 备份数据</button>
    </div>

    <div class="kpi-grid">
      <article v-for="m in metrics" :key="m.label" class="panel kpi">
        <span>{{ m.label }}</span>
        <strong>{{ m.value }}</strong>
        <small class="muted">{{ m.sub }}</small>
      </article>
    </div>

    <div class="stats-grid">
      <article class="panel form-panel">
        <h2>最近 12 周学习活动</h2>
        <div class="heatmap">
          <div v-for="day in d.stats.heatmap" :key="day.date" :class="'heat-' + day.level" :title="day.date + ' · ' + day.count + ' 题'" />
        </div>
        <div class="heat-legend">
          <span>少</span><i v-for="i in [0, 1, 2, 3, 4]" :key="i" :class="'heat-' + i" /><span>多</span>
        </div>
      </article>

      <article class="panel form-panel">
        <h2>三板块掌握度</h2>
        <div v-for="(label, id) in pillarLabels" :key="id" class="mastery-bar">
          <div><span>{{ label }}</span><small>{{ d.stats.byPillar[id as CardPillar].total }} 题</small></div>
          <div class="stacked-bar">
            <span v-for="s in statuses" :key="s" :class="s" :title="statusLabels[s]" :style="{ width: (d.stats.byPillar[id as CardPillar].total ? d.stats.byPillar[id as CardPillar][s] / d.stats.byPillar[id as CardPillar].total * 100 : 0) + '%' }" />
          </div>
        </div>
        <div class="tag-row">
          <span v-for="s in statuses" :key="s" class="status-text" :class="'text-' + s"><i :class="['mastery-dot', s]" />{{ statusLabels[s] }}</span>
        </div>
      </article>
    </div>

    <article class="panel">
      <div class="panel-heading">
        <strong>Top 15 易忘得分点</strong>
        <button @click="d.priorityRound([...new Set(d.stats.topForgottenPoints.slice(0, 15).map(p => p.cardId))])">一键特训</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>题目</th><th>原子得分点</th><th>易忘次数</th><th></th></tr></thead>
          <tbody>
            <tr v-for="(p, i) in d.stats.topForgottenPoints.slice(0, 15)" :key="i">
              <td>{{ p.cardTitle }}</td>
              <td v-html="renderSafeInline(p.point)" />
              <td class="text-fuzzy">×{{ p.missCount }}</td>
              <td><button @click="d.priorityRound([p.cardId])">特训</button></td>
            </tr>
          </tbody>
        </table>
        <p v-if="!d.stats.topForgottenPoints.length" class="empty-inline">暂无漏点记录，开始复习后将自动统计。</p>
      </div>
    </article>

    <article class="panel">
      <div class="panel-heading"><strong>LeetCode 题型 × 卡壳类型</strong></div>
      <div class="table-wrap">
        <table class="data-table matrix">
          <thead><tr><th>题型</th><th v-for="tag in stuckTags" :key="tag">{{ tag }}</th></tr></thead>
          <tbody>
            <tr v-for="row in lcCategories" :key="row.category">
              <td>{{ row.category }}</td>
              <td v-for="(n, i) in row.counts" :key="i" :class="{ 'matrix-hot': n > 0 }">{{ n || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>

    <article class="panel form-panel">
      <h2>今日遗忘清零处方</h2>
      <p class="muted">由本地 CLI 考官结合统计与漏点生成针对性训练方案。</p>
      <button class="primary" :disabled="d.diagnosing" @click="d.runDiagnosis">
        <Icon name="sparkles" :size="14" />
        {{ d.diagnosing ? '正在诊断…' : '生成今日遗忘清零处方' }}
      </button>
      <p v-if="d.diagnosisError" class="error-message">{{ d.diagnosisError }}</p>
      <div v-if="d.diagnosis" class="diagnosis-result">
        <h3>{{ d.diagnosis.summary }}</h3>
        <div v-for="w in d.diagnosis.weakAreas" :key="w.area"><b>{{ w.area }}</b><p>{{ w.reason }} · {{ w.action }}</p></div>
        <p>{{ d.diagnosis.todayPlan }}</p>
        <button class="primary" @click="d.priorityRound(d.diagnosis.priorityCardIds)">开启处方特训</button>
      </div>
    </article>
  </section>
</template>
