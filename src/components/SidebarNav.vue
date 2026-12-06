<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useDrill, type View } from '../composables/useCardDrill'
import { type CardPillar, type MasteryStatus } from '../core'
import { statusLabels } from '../composables/uiLabels'
import Icon, { type IconName } from './Icon.vue'

const d = useDrill()
const nav: { id: View; icon: IconName; name: string }[] = [
  { id: 'plan', icon: 'calendar', name: '今日计划' },
  { id: 'qa', icon: 'message', name: '问题库' },
  { id: 'all', icon: 'layers', name: '全部题目' },
  { id: 'queue', icon: 'clock', name: '复习队列' },
  { id: 'review', icon: 'cards', name: '卡片复习' },
  { id: 'wrong', icon: 'alert', name: '错题本' },
  { id: 'cram', icon: 'zap', name: '考前30分急救' },
  { id: 'mock', icon: 'mic', name: '模拟面试' },
  { id: 'stats', icon: 'chart', name: '统计与诊断' }
]
const filters: MasteryStatus[] = ['wrong', 'fuzzy', 'mastered', 'unseen']
const sectionOpen = reactive({ project: true, leetcode: false, bagu: true })
const openGroups = reactive<Record<string, boolean>>({})

function groupsFor(p: CardPillar) {
  const list = d.cards.filter(c => c.pillar === p)
  return [...new Set(list.map(c => c.category))].map(name => {
    const cards = list.filter(c => c.category === name)
    return {
      name,
      subtitle: cards[0]?.categorySubtitle,
      cards,
      chains: [...new Set(cards.map(c => c.chain).filter((c): c is string => !!c))]
    }
  })
}

const projectGroups = computed(() => groupsFor('project'))
const leetcodeGroups = computed(() => groupsFor('leetcode'))
const baguGroups = computed(() => groupsFor('bagu'))

watch(() => [d.pillar, d.category], ([p, cat]) => {
  if (p === 'leetcode') sectionOpen.leetcode = true
  if (p === 'project') sectionOpen.project = true
  if (p === 'bagu') sectionOpen.bagu = true
  if (p && cat) openGroups[`${p}:${cat}`] = true
}, { immediate: true })

function toggleGroup(p: CardPillar, name: string) {
  const key = `${p}:${name}`
  openGroups[key] = !openGroups[key]
}
</script>

<template>
  <aside class="sidebar pane">
    <div class="sidebar-scroll scroll-area">
      <div class="section-label">工作台</div>
      <nav class="nav-list">
        <button v-for="n in nav" :key="n.id" :data-view="n.id" :class="['nav-item', { active: d.view === n.id }]" @click="d.selectView(n.id)">
          <span class="nav-icon"><Icon :name="n.icon" :size="15" /></span>
          {{ n.name }}
          <span v-if="n.id === 'plan'" :class="['count-badge', { 'is-done': d.dailyPlanSummary.allDone }]">{{ d.dailyPlanSummary.done }}/{{ d.dailyPlanSummary.total }}</span>
          <span v-else-if="n.id === 'qa'" class="count-badge">{{ d.qaBank.length }}</span>
          <span v-else-if="n.id === 'queue' || n.id === 'wrong'" class="count-badge">{{ n.id === 'queue' ? d.counts.due : d.counts.wrongBook }}</span>
        </button>
      </nav>

      <!-- 1. 项目深挖（多项目独立隔离） -->
      <div class="section-label separated section-action-row">
        <button class="section-title-btn" :class="{ active: d.pillar === 'project' && !d.category }" data-pillar-section="project" @click="sectionOpen.project = true; d.selectGroup('project')">
          <span class="pillar-icon-project"><Icon name="rocket" :size="13" /></span>
          项目深挖
          <span class="muted">{{ d.pillarTotals.project }}</span>
        </button>
        <button class="text-button mini-add-btn" data-testid="new-project-btn" title="新建独立项目卡组" @click="d.openToolbox('project')">
          <Icon name="plus" :size="12" /> 新建项目
        </button>
      </div>
      <div v-if="sectionOpen.project" class="pillar-group-list">
        <div v-for="g in projectGroups" :key="g.name" class="group-block">
          <div class="group-row">
            <button v-if="g.chains.length" class="tree-chevron" :aria-expanded="!!openGroups['project:' + g.name]" @click="toggleGroup('project', g.name)">
              <Icon :name="openGroups['project:' + g.name] ? 'chevron-down' : 'chevron-right'" :size="12" />
            </button>
            <button :data-project-item="g.name" :class="['category-item', 'project-item', { active: d.pillar === 'project' && d.category === g.name && !d.chain }]" @click="d.selectGroup('project', g.name)">
              <span class="category-label">
                <b>{{ g.name }}</b>
                <small v-if="g.subtitle">{{ g.subtitle }}</small>
              </span>
              <span class="count-badge">{{ g.cards.length }}</span>
            </button>
          </div>
          <div v-if="openGroups['project:' + g.name] && g.chains.length" class="chain-list">
            <button v-for="ch in g.chains" :key="ch" :class="['chain-item', { active: d.pillar === 'project' && d.category === g.name && d.chain === ch }]" @click="d.selectGroup('project', g.name, ch)">
              ↳ 链: {{ ch }}
            </button>
          </div>
        </div>
      </div>

      <!-- 2. 算法 LeetCode（独立大分区） -->
      <div class="section-label separated section-action-row">
        <button class="section-title-btn" :class="{ active: d.pillar === 'leetcode' && !d.category }" data-pillar-section="leetcode" @click="sectionOpen.leetcode = true; d.selectGroup('leetcode')">
          <span class="pillar-icon-leetcode"><Icon name="code" :size="13" /></span>
          算法 LeetCode
          <span class="muted">{{ d.pillarTotals.leetcode }}</span>
        </button>
        <button class="tree-chevron" :aria-expanded="sectionOpen.leetcode" title="展开或折叠算法题型" @click="sectionOpen.leetcode = !sectionOpen.leetcode">
          <Icon :name="sectionOpen.leetcode ? 'chevron-down' : 'chevron-right'" :size="13" />
        </button>
      </div>
      <div v-if="sectionOpen.leetcode" class="pillar-group-list">
        <div v-for="g in leetcodeGroups" :key="g.name" class="group-block">
          <button :data-leetcode-group="g.name" :class="['category-item', { active: d.pillar === 'leetcode' && d.category === g.name && !d.chain }]" @click="d.selectGroup('leetcode', g.name)">
            <span class="category-label">
              {{ g.name }}
              <small class="difficulty-summary">
                <span v-if="g.cards.some(c => c.isTemplate)" class="tiny-pill">模板</span>
                {{ g.cards.filter(c => c.difficulty === 'Easy').length }}易 /
                {{ g.cards.filter(c => c.difficulty === 'Medium').length }}中 /
                {{ g.cards.filter(c => c.difficulty === 'Hard').length }}难
              </small>
            </span>
            <span class="muted">{{ g.cards.length }}</span>
          </button>
        </div>
      </div>

      <!-- 3. 八股基础（选章节直接开背） -->
      <div class="section-label separated section-action-row">
        <button class="section-title-btn" :class="{ active: d.pillar === 'bagu' && !d.category }" data-pillar-section="bagu" @click="sectionOpen.bagu = true; d.selectGroup('bagu')">
          <span class="pillar-icon-bagu"><Icon name="book" :size="13" /></span>
          八股基础
          <span class="muted">{{ d.pillarTotals.bagu }}</span>
        </button>
        <button class="tree-chevron" :aria-expanded="sectionOpen.bagu" title="展开或折叠八股章节" @click="sectionOpen.bagu = !sectionOpen.bagu">
          <Icon :name="sectionOpen.bagu ? 'chevron-down' : 'chevron-right'" :size="13" />
        </button>
      </div>
      <div v-if="sectionOpen.bagu" class="pillar-group-list">
        <div v-for="g in baguGroups" :key="g.name" class="group-block">
          <div class="group-row">
            <button v-if="g.chains.length" class="tree-chevron" :aria-expanded="!!openGroups['bagu:' + g.name]" @click="toggleGroup('bagu', g.name)">
              <Icon :name="openGroups['bagu:' + g.name] ? 'chevron-down' : 'chevron-right'" :size="12" />
            </button>
            <button :data-bagu-chapter="g.name" :class="['category-item', { active: d.pillar === 'bagu' && d.category === g.name && !d.chain }]" @click="d.selectGroup('bagu', g.name)">
              <span class="category-label">{{ g.name }}</span>
              <span class="muted">{{ g.cards.length }}</span>
            </button>
          </div>
          <div v-if="openGroups['bagu:' + g.name] && g.chains.length" class="chain-list">
            <button v-for="ch in g.chains" :key="ch" :class="['chain-item', { active: d.pillar === 'bagu' && d.category === g.name && d.chain === ch }]" @click="d.selectGroup('bagu', g.name, ch)">
              ↳ 链: {{ ch }}
            </button>
          </div>
        </div>
      </div>

      <!-- 4. 当前分区掌握状态筛选 -->
      <div class="section-label separated">
        掌握状态
        <button class="text-button" @click="d.clearFilters(false)">清除</button>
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
      <label class="check-label freq-filter">
        <input v-model="d.starredOnly" type="checkbox" @change="d.setFilter()" />
        只看星标重点 ({{ d.counts.starred }})
      </label>
    </div>

    <div class="sidebar-actions">
      <button @click="d.openToolbox('mianjing')"><Icon name="inbox" :size="14" /> 面经转卡</button>
      <button @click="d.openToolbox('xiaolin')"><Icon name="book-open" :size="14" /> 小林蒸馏</button>
    </div>
  </aside>
</template>
