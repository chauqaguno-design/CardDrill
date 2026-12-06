<script setup lang="ts">
import { useDrill } from '../composables/useCardDrill'
import { pillarLabels, statusLabels } from '../composables/uiLabels'
import Icon from './Icon.vue'

const d = useDrill()
</script>

<template>
  <section class="wide-view">
    <div class="view-heading">
      <div>
        <span class="eyebrow">题库管理</span>
        <h1><Icon name="layers" :size="22" /> 全部题目</h1>
        <p>{{ d.filteredCards.length }} / {{ d.cards.length }} 道卡片<span v-if="d.category"> · {{ d.category }}</span><span v-if="d.chain"> · 链: {{ d.chain }}</span></p>
      </div>
      <div class="inline-actions">
        <button v-if="d.chain" @click="d.startRound('chain'); d.view = 'review'">专项练习</button>
        <button class="primary" @click="d.openToolbox('editor')"><Icon name="plus" :size="14" /> 新建卡片</button>
      </div>
    </div>

    <div class="table-tools">
      <label>搜索 <input v-model="d.query" placeholder="题目、关键词、ID" /></label>
      <label>状态 <select v-model="d.mastery"><option value="">全部</option><option v-for="(label, status) in statusLabels" :key="status" :value="status">{{ label }}</option></select></label>
      <label class="check-label"><input type="checkbox" v-model="d.highFreqOnly" /> 仅高频</label>
      <button @click="d.clearFilters">重置筛选</button>
    </div>

    <div class="panel table-wrap">
      <table class="data-table">
        <thead><tr><th>题目 / ID</th><th>板块 · 追问链</th><th>频次</th><th>状态</th><th>下次复习</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="card in d.filteredCards" :key="card.id">
            <td class="title-cell"><b>{{ card.title }}</b><small>{{ card.id }} · {{ card.rubric.length }} 个得分点</small></td>
            <td><span :class="['pill', 'pillar-' + card.pillar]">{{ pillarLabels[card.pillar] }}</span><small>{{ card.category }}<template v-if="card.chain"> · {{ card.chain }}</template></small></td>
            <td><span :class="['pill', { hot: card.freq >= 2 }]">×{{ card.freq }}</span></td>
            <td><span :class="['status-text', 'text-' + d.progressFor(card).status]"><i :class="['mastery-dot', d.progressFor(card).status]" />{{ statusLabels[d.progressFor(card).status] }}</span></td>
            <td>{{ d.progressFor(card).dueAt || '待复习' }}</td>
            <td><div class="inline-actions"><button @click="d.practice(card)">练习此题</button><button @click="d.openToolbox('editor', card)">编辑</button></div></td>
          </tr>
        </tbody>
      </table>
      <div v-if="!d.filteredCards.length" class="empty-inline">未找到匹配的题目</div>
    </div>
  </section>
</template>
