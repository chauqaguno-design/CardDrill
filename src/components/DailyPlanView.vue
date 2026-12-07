<script setup lang="ts">
import { computed } from 'vue'
import { DAILY_QUOTA_PRESETS } from '../core'
import { useDrill } from '../composables/useCardDrill'
import { pillarLabels, providerLabels, stageLabels, statusLabels } from '../composables/uiLabels'
import Icon from './Icon.vue'

const d = useDrill()
const pct = computed(() => d.dailyPlanSummary.total ? Math.round(d.dailyPlanSummary.done / d.dailyPlanSummary.total * 100) : 0)

function setNum(field: 'baguLearn' | 'baguReviewCap' | 'leetcode' | 'project', event: Event) {
  const n = Math.max(0, Math.min(30, Number((event.target as HTMLInputElement).value) || 0))
  d.updateDailyQuotas({ [field]: n }, true)
}

function setFocus(event: Event) {
  const val = (event.target as HTMLSelectElement).value
  d.updateDailyQuotas({ focusCategory: val || undefined }, true)
}
</script>

<template>
  <section class="wide-view daily-plan-view">
    <div class="view-heading">
      <div>
        <span class="eyebrow">自适应每日节奏 · {{ d.dailyPlan.date }}</span>
        <h1><Icon name="calendar" :size="22" /> 今日学习计划</h1>
        <p>{{ d.dailyPlan.summary }}</p>
      </div>
      <div class="inline-actions">
        <button v-if="d.dailyPlanSummary.nextBlock" class="primary" data-testid="start-next-plan-block" @click="d.startPlanBlock()">
          <Icon name="play" :size="14" /> 开始下一组（{{ d.dailyPlanSummary.nextBlock.title.split('·')[0].trim() }}）
        </button>
        <button :disabled="d.adaptingPlan" data-testid="ai-adapt-plan" @click="d.adaptDailyPlanWithAi">
          <Icon name="sparkles" :size="14" />
          {{ d.adaptingPlan ? 'AI 编排中…' : `让 ${providerLabels[d.store.settings.cliProvider]} 自适应调整` }}
        </button>
        <button @click="d.refreshDailyPlan(true)" title="按最新遗忘率重新计算">
          <Icon name="refresh" :size="14" /> 重算
        </button>
      </div>
    </div>

    <p v-if="d.planError" role="alert" class="error-message">{{ d.planError }}</p>
    <div v-if="d.dailyPlan.aiRationale" class="notice">
      <b>{{ d.dailyPlan.adaptedBy === 'agy' || d.dailyPlan.adaptedBy === 'codex' ? providerLabels[d.dailyPlan.adaptedBy] : 'AI' }} 排班建议：</b>{{ d.dailyPlan.aiRationale }}
    </div>

    <!-- 今日总体进度 + 阶段图例 -->
    <article class="panel plan-overview">
      <div class="plan-progress-head">
        <div>
          <strong>今日总进度 {{ d.dailyPlanSummary.done }} / {{ d.dailyPlanSummary.total }} 题</strong>
          <small class="muted"> · {{ d.dailyPlanSummary.allDone ? '今日目标已全部清零 ✓' : `还差 ${d.dailyPlanSummary.total - d.dailyPlanSummary.done} 题达标` }}</small>
        </div>
        <b class="plan-pct">{{ pct }}%</b>
      </div>
      <div class="progress-track large-track"><div :style="{ width: pct + '%' }" /></div>

      <div class="plan-controls">
        <div class="preset-pills">
          <span class="muted">节奏档位</span>
          <button v-for="(preset, key) in DAILY_QUOTA_PRESETS" :key="key" class="pill-button" @click="d.updateDailyQuotas(preset.quotas, true)">
            {{ preset.label }}
          </button>
        </div>
        <div class="quota-inputs">
          <label>八股新学<input type="number" min="0" max="20" :value="d.dailyQuotas.baguLearn" @change="setNum('baguLearn', $event)" /></label>
          <label>八股复习上限<input type="number" min="2" max="30" :value="d.dailyQuotas.baguReviewCap" @change="setNum('baguReviewCap', $event)" /></label>
          <label>LeetCode<input type="number" min="0" max="8" :value="d.dailyQuotas.leetcode" @change="setNum('leetcode', $event)" /></label>
          <label>项目深挖<input type="number" min="0" max="6" :value="d.dailyQuotas.project" @change="setNum('project', $event)" /></label>
          <label class="focus-select">主攻章节
            <select :value="d.dailyQuotas.focusCategory || ''" @change="setFocus">
              <option value="">自动按顺序推进</option>
              <option v-for="ch in d.baguChapters" :key="ch" :value="ch">{{ ch }}</option>
            </select>
          </label>
        </div>
      </div>
    </article>

    <!-- 分阶段任务块 -->
    <div class="plan-blocks">
      <article v-for="block in d.dailyPlanSummary.blocks" :key="block.id" class="panel plan-block" :data-plan-block="block.id">
        <div class="panel-heading">
          <div class="plan-block-title">
            <span :class="['pill', 'stage-' + block.stage]">{{ stageLabels[block.stage] }}</span>
            <span :class="['pill', 'pillar-' + block.pillar]">{{ pillarLabels[block.pillar] }}</span>
            <strong>{{ block.title }}</strong>
            <span class="muted">{{ block.done }} / {{ block.total }}</span>
          </div>
          <button :class="{ primary: block.done < block.total }" @click="d.startPlanBlock(block.id)">
            <Icon :name="block.done < block.total ? 'play' : 'check'" :size="13" />
            {{ block.done < block.total ? (block.done > 0 ? '继续本组' : '开始本组') : '已清零 · 再刷一遍' }}
          </button>
        </div>
        <p v-if="block.rationale" class="plan-block-note">{{ block.rationale }}</p>

        <div class="plan-card-list">
          <button v-for="item in block.items" :key="item.card.id" :class="['plan-card-row', { done: item.done }]" @click="d.practice(item.card)">
            <span :class="['plan-check', { checked: item.done }]">
              <Icon v-if="item.done" name="check" :size="12" />
              <i v-else :class="['mastery-dot', d.progressFor(item.card).status]" />
            </span>
            <div class="plan-card-main">
              <div class="plan-card-title">{{ item.card.title }}</div>
              <div class="plan-card-meta">
                <span class="pill chapter-pill">{{ item.card.category }}</span>
                <span v-if="item.card.chain" class="pill chain-pill">{{ item.card.chain }}</span>
                <span :class="['pill', 'stage-' + item.stage]">{{ stageLabels[item.stage] }}</span>
                <span v-if="item.card.difficulty" :class="['pill', item.card.difficulty.toLowerCase()]">{{ item.card.difficulty }}</span>
                <span v-if="item.unmetPrereqs > 0" class="pill hot">含 {{ item.unmetPrereqs }} 条前置</span>
                <span class="muted">{{ item.card.id }} · {{ statusLabels[d.progressFor(item.card).status] }}</span>
              </div>
            </div>
          </button>
        </div>
      </article>
    </div>

    <div v-if="!d.dailyPlanSummary.blocks.length" class="empty-state">
      <span class="empty-icon"><Icon name="check" :size="24" /></span>
      <h2>今日暂无待办卡片</h2>
      <p>可以调高上方配额，或去左侧选择任意章节自由练习。</p>
    </div>
  </section>
</template>
