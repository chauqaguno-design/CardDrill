<script setup lang="ts">
import { computed, reactive } from 'vue'
import { useDrill, type View } from '../composables/useCardDrill'
import { type CardPillar, type MasteryStatus } from '../core'
import { pillarLabels, statusLabels } from '../composables/uiLabels'
import Icon, { type IconName } from './Icon.vue'

const d = useDrill()
const nav: { id: View; icon: IconName; name: string }[] = [
  { id: 'all', icon: 'layers', name: '全部题目' },
  { id: 'queue', icon: 'clock', name: '复习队列' },
  { id: 'review', icon: 'cards', name: '卡片复习' },
  { id: 'wrong', icon: 'alert', name: '错题本' },
  { id: 'cram', icon: 'zap', name: '考前30分急救' },
  { id: 'mock', icon: 'mic', name: '模拟面试' },
  { id: 'stats', icon: 'chart', name: '统计与诊断' }
]
const filters: MasteryStatus[] = ['wrong', 'fuzzy', 'mastered', 'unseen']
const expanded = reactive({ bagu: true, leetcode: true, project: true })
const pillarIcons: Record<CardPillar, IconName> = { bagu: 'book', leetcode: 'code', project: 'rocket' }

const tree = computed(() => (Object.keys(pillarLabels) as CardPillar[]).map(p => ({
  id: p,
  groups: [...new Set(d.cards.filter(c => c.pillar === p).map(c => c.category))].map(name => {
    const cards = d.cards.filter(c => c.pillar === p && c.category === name)
    return { name, cards, chains: [...new Set(cards.map(c => c.chain).filter((c): c is string => !!c))] }
  })
})))
</script>

<template>
  <aside class="sidebar pane">
    <div class="sidebar-scroll scroll-area">
      <div class="section-label">工作台</div>
      <nav class="nav-list">
        <button v-for="n in nav" :key="n.id" :data-view="n.id" :class="['nav-item', { active: d.view === n.id }]" @click="d.selectView(n.id)">
          <span class="nav-icon"><Icon :name="n.icon" :size="15" /></span>
          {{ n.name }}
          <span v-if="n.id === 'queue' || n.id === 'wrong'" class="count-badge">{{ n.id === 'queue' ? d.counts.due : d.counts.wrongBook }}</span>
        </button>
      </nav>

      <div class="section-label separated">
        掌握状态
        <button class="text-button" @click="d.clearFilters">清除</button>
      </div>
      <button v-for="f in filters" :key="f" :class="['filter-item', { active: d.mastery === f }]" @click="d.mastery = d.mastery === f ? '' : f; d.setFilter()">
        <i :class="['mastery-dot', f]" />
        {{ statusLabels[f] }}
        <span class="muted count-badge">{{ d.counts[f] }}</span>
      </button>
      <label class="check-label freq-filter">
        <input v-model="d.highFreqOnly" type="checkbox" @change="d.setFilter()" />
        只看高频（≥2次）
      </label>

      <div class="section-label separated">题库目录</div>
      <div v-for="p in tree" :key="p.id" class="tree-root">
        <div class="tree-heading">
          <button class="tree-chevron" :aria-expanded="expanded[p.id]" @click="expanded[p.id] = !expanded[p.id]">
            <Icon :name="expanded[p.id] ? 'chevron-down' : 'chevron-right'" :size="13" />
          </button>
          <button :class="{ active: d.pillar === p.id && !d.category }" @click="d.selectGroup(p.id)">
            <span :class="'pillar-icon-' + p.id"><Icon :name="pillarIcons[p.id]" :size="14" /></span>
            {{ pillarLabels[p.id] }}
          </button>
          <span class="muted">{{ p.groups.reduce((sum, g) => sum + g.cards.length, 0) }}</span>
        </div>
        <div v-if="expanded[p.id]" class="tree-children">
          <div v-for="g in p.groups" :key="g.name">
            <button :class="['category-item', { active: d.pillar === p.id && d.category === g.name && !d.chain }]" @click="d.selectGroup(p.id, g.name)">
              <span class="category-label">
                {{ g.name }}
                <small v-if="g.cards[0]?.categorySubtitle">{{ g.cards[0].categorySubtitle }}</small>
                <small v-if="p.id === 'leetcode'" class="difficulty-summary">
                  <span v-if="g.cards.some(c => c.isTemplate)" class="tiny-pill">模板</span>
                  {{ g.cards.filter(c => c.difficulty === 'Easy').length }}易 /
                  {{ g.cards.filter(c => c.difficulty === 'Medium').length }}中 /
                  {{ g.cards.filter(c => c.difficulty === 'Hard').length }}难
                </small>
              </span>
              <span class="muted">{{ g.cards.length }}</span>
            </button>
            <button v-for="ch in g.chains" :key="ch" :class="['chain-item', { active: d.chain === ch && d.category === g.name }]" @click="d.selectGroup(p.id, g.name, ch)">
              ↳ 链: {{ ch }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="sidebar-actions">
      <button @click="d.openToolbox('mianjing')"><Icon name="inbox" :size="14" /> 面经转卡</button>
      <button @click="d.openToolbox('xiaolin')"><Icon name="book-open" :size="14" /> 小林蒸馏</button>
    </div>
  </aside>
</template>
