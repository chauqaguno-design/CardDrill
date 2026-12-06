<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { renderSafeInline, renderSafeMarkdown } from '../core'
import { useDrill } from '../composables/useCardDrill'
import { formatTime, pillarLabels, stageLabels, statusLabels, stuckTags } from '../composables/uiLabels'
import Icon from './Icon.vue'

const d = useDrill()
const card = computed(() => d.currentCard)
const links = computed(() => d.currentLinks)
const unmetPrereqs = computed(() => links.value.prereqs.filter(p => p.unmet))
const hasLinks = computed(() => links.value.prereqs.length > 0 || links.value.related.length > 0 || links.value.dependents.length > 0)
const rawScore = computed(() => d.marks.reduce((sum, m) => sum + (m === 'hit' ? 1 : m === 'fuzzy' ? 0.5 : 0), 0))
const target = ref(20)
const remaining = ref(1200)
const running = ref(false)
let ticker: ReturnType<typeof setInterval>
const answerHtml = computed(() => renderSafeMarkdown(card.value?.answer ?? ''))
function resetTimer(minutes = target.value) { running.value = false; target.value = minutes; remaining.value = minutes * 60; d.lcMinutes = undefined }
function toggleTimer() { running.value = !running.value; if (running.value && d.lcMinutes === undefined) d.lcMinutes = 0 }
watch(() => card.value?.id, () => resetTimer(card.value?.difficulty === 'Easy' ? 15 : card.value?.difficulty === 'Hard' ? 30 : 20), { immediate: true })

function handleKey(e: KeyboardEvent) {
  if (d.modal || !card.value || !['review', 'queue', 'wrong', 'mock'].includes(d.view)) return
  const el = e.target as HTMLElement | null
  if (el?.matches?.('input,textarea,select,[contenteditable="true"]')) {
    if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); void d.runJudge() }
    return
  }
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
  const key = e.key.toLowerCase()
  const digit = /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(-1)) : /^[1-9]$/.test(key) ? Number(key) : e.shiftKey ? '!@#$%^&*('.indexOf(key) + 1 : 0
  if (digit >= 1 && digit <= 9) { if (d.showRubric) d.toggleMark(digit - 1, e.shiftKey ? 'fuzzy' : 'hit'); e.preventDefault() }
  else if (key === 'a') { if (d.showRubric) d.allHit(); e.preventDefault() }
  else if (key === 'g') { void d.runJudge(); e.preventDefault() }
  else if (key === ' ') { if (!d.showRubric) d.showRubric = true; else d.showAnswer = !d.showAnswer; e.preventDefault() }
  else if (key === 'enter') { if (d.showRubric) void d.submit(); else d.showRubric = true; e.preventDefault() }
  else if (key === 'arrowup') { d.goTo(d.currentIndex - 1); e.preventDefault() }
}
onMounted(() => {
  window.addEventListener('keydown', handleKey)
  ticker = setInterval(() => {
    if (!running.value) return
    remaining.value--
    d.lcMinutes = (target.value * 60 - remaining.value) / 60
  }, 1000)
})
onUnmounted(() => { window.removeEventListener('keydown', handleKey); clearInterval(ticker) })
function toggleTag(tag: typeof stuckTags[number]) { d.lcTags = d.lcTags.includes(tag) ? d.lcTags.filter(t => t !== tag) : [...d.lcTags, tag] }
</script>

<template>
  <section class="review-stage">
    <div v-if="card" class="review-inner">
      <!-- 返回原题栈（从前置/跨领域联动跳过来时显示） -->
      <div v-if="d.jumpStack.length" class="jump-return-bar" data-testid="jump-return-bar">
        <button class="subtle-button" data-testid="jump-return-btn" @click="d.returnFromJump()">
          <Icon name="arrow-left" :size="14" /> 返回原题：{{ d.jumpStack.at(-1)?.title }}
        </button>
        <span v-if="d.jumpStack.length > 1" class="pill">跳转深度 {{ d.jumpStack.length }}</span>
      </div>

      <div class="stage-top">
        <span class="small-label">{{ d.activePlanBlockId ? '今日计划任务' : '本轮复习' }}</span>
        <div class="progress-track"><div :style="{ width: (d.completedInRound.length / Math.max(1, d.roundCards.length) * 100) + '%' }" /></div>
        <b>{{ d.currentIndex + 1 }} / {{ d.roundCards.length }}</b>
        <button class="subtle-button" @click="d.view === 'mock' ? d.finishMock() : d.startRound(d.roundPreset)">结束/重置</button>
      </div>

      <div class="breadcrumb">
        <span :class="['pill', 'pillar-' + card.pillar]">{{ pillarLabels[card.pillar] }}</span>
        <span class="crumb-sep">›</span>
        <button class="crumb-chapter-btn" @click="d.selectGroup(card.pillar, card.category)">{{ card.category }}</button>
        <template v-if="card.chain"><span class="crumb-sep">›</span> <span class="crumb-chain">{{ card.chain }}</span></template>
      </div>

      <h1 class="question-title">{{ card.title }}</h1>

      <div class="tag-row">
        <span class="pill mono">{{ card.id }}</span>
        <span :class="['pill', 'stage-' + d.stageFor(card)]">{{ stageLabels[d.stageFor(card)] }}阶段</span>
        <span :class="['pill', 'text-' + d.progressFor(card).status]">
          <i :class="['mastery-dot', d.progressFor(card).status]" />
          {{ statusLabels[d.progressFor(card).status] }}
        </span>
        <span v-if="card.freq >= 2" class="pill hot">高频 ×{{ card.freq }}</span>
        <span v-if="card.sourceRef" class="pill source-tag">来源 {{ card.sourceRef }}</span>
        <span v-if="card.difficulty" :class="['pill', card.difficulty.toLowerCase()]">{{ card.difficulty }}</span>
        <button v-if="card.lcSlug" class="text-button" @click="d.bridge.openExternalUrl('https://leetcode.cn/problems/' + card.lcSlug + '/')">
          打开力扣原题 <Icon name="external" :size="13" />
        </button>
      </div>

      <!-- 温和的前置先修提示（不拦截，一键跳去先学并支持一键返回） -->
      <div v-if="unmetPrereqs.length" class="prereq-nudge" data-testid="prereq-nudge">
        <span class="prereq-nudge-label"><Icon name="compass" :size="14" /> 建议先修前置：</span>
        <button v-for="p in unmetPrereqs" :key="p.card.id" class="prereq-chip" :data-prereq-jump="p.card.id" @click="d.jumpToCard(p.card)">
          <span class="chip-cat">{{ p.card.category }}</span>
          {{ p.card.title }} →
        </button>
      </div>

      <div v-if="card.pillar === 'leetcode'" class="timer-strip">
        <Icon name="timer" :size="15" />
        <span class="muted">白板计时</span>
        <b :class="{ 'text-wrong': remaining < 0 }">{{ remaining < 0 ? '+' : '' }}{{ formatTime(Math.abs(remaining)) }}</b>
        <button v-for="m in [15, 20, 30]" :key="m" :class="{ active: target === m }" @click="resetTimer(m)">{{ m }}m</button>
        <button @click="toggleTimer">{{ running ? '暂停' : '开始' }}</button>
        <button @click="resetTimer()">重置</button>
      </div>

      <div class="mode-row">
        <div class="segmented">
          <button :class="{ selected: !d.aiMode }" @click="d.aiMode = false">
            <Icon name="keyboard" :size="14" /> 极速勾选
          </button>
          <button :class="{ selected: d.aiMode }" @click="d.aiMode = true">
            <Icon name="bot" :size="14" /> 作答让 {{ d.store.settings.cliProvider === 'gemini' ? 'Gemini' : 'Codex' }} 判分
          </button>
        </div>
        <small class="muted">Windows 可按 Win+H 语音听写</small>
      </div>

      <div v-if="d.aiMode" class="answer-input panel">
        <label class="field-label">我的作答<textarea v-model="d.answer" rows="4" placeholder="先尝试独立回答，再交给 AI 考官…" /></label>
        <label v-if="card.pillar === 'leetcode'" class="field-label">白板代码<textarea v-model="d.code" class="code-editor" rows="6" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="// 在此独立编写代码" /></label>
        <div class="inline-actions">
          <button class="primary" :disabled="d.judging" @click="d.runJudge">
            <Icon name="sparkles" :size="14" />
            {{ d.judging ? '考官判分中…' : 'CLI 判分 (G)' }}
          </button>
          <small class="muted">Ctrl + Enter</small>
        </div>
        <p v-if="d.judgeError" role="alert" class="error-message">{{ d.judgeError }}</p>
        <p v-if="d.judge" class="feedback">{{ d.judge.feedback }}</p>
      </div>

      <div v-if="card.pillar === 'leetcode'" class="leetcode-meta">
        <div class="tag-row">
          <span class="muted">独立度</span>
          <button v-for="item in [{ id: 'independent', label: '独立 AC' }, { id: 'with_hint', label: '看提示 AC' }, { id: 'failed', label: '未做出' }] as const" :key="item.id" :class="['pill-button', { selected: d.lcAc === item.id }]" @click="d.lcAc = item.id">{{ item.label }}</button>
        </div>
        <div class="tag-row">
          <span class="muted">卡壳标签</span>
          <button v-for="tag in stuckTags" :key="tag" :class="['pill-button', { selected: d.lcTags.includes(tag) }]" @click="toggleTag(tag)">{{ tag }}</button>
        </div>
      </div>

      <article class="panel rubric-panel">
        <div class="panel-heading">
          <strong>原子得分点</strong>
          <span class="muted">{{ d.showRubric ? `${card.rubric.length} 个得分点 · 勾选你实际答出的内容` : `已隐藏 · ${card.rubric.length} 个得分点（作答完成后显示）` }}</span>
        </div>
        <template v-if="d.showRubric">
          <div v-for="(point, i) in card.rubric" :key="i" :class="['rubric-row', d.marks[i]]">
            <button :class="['rubric-check', d.marks[i]]" :data-rubric-index="i" :aria-pressed="d.marks[i] === 'hit'" @click="d.toggleMark(i)">
              <span class="rubric-num">{{ i + 1 }}</span>
              <span class="checkbox-visual">
                <Icon v-if="d.marks[i] === 'hit'" name="check" :size="12" />
                <template v-else-if="d.marks[i] === 'fuzzy'">~</template>
              </span>
              <span class="rubric-content">
                <span v-html="renderSafeInline(point)" />
                <span v-if="(d.progressFor(card).rubricMissCounts[i] ?? 0) >= 2" class="pill hot">易忘 ×{{ d.progressFor(card).rubricMissCounts[i] }}</span>
                <small v-if="d.judge?.rubricResults.find(r => r.index === i)" class="reason">{{ d.judge?.rubricResults.find(r => r.index === i)?.reason }}</small>
              </span>
            </button>
            <button :class="['fuzzy-btn', { selected: d.marks[i] === 'fuzzy' }]" @click="d.toggleMark(i, 'fuzzy')">模糊</button>
          </div>
          <div class="review-footer">
            <div class="preview" data-testid="review-preview">
              <strong>得分 {{ rawScore }}/{{ card.rubric.length }}</strong>
              <span>状态 {{ statusLabels[d.progressFor(card).status] }} → <b :class="'text-' + d.preview?.statusAfter">{{ d.preview ? statusLabels[d.preview.statusAfter] : '—' }}</b></span>
              <small v-if="d.preview?.nextDueAt">下次 {{ d.preview.nextDueAt.slice(5) }}（{{ d.preview.nextIntervalDays }} 天后）</small>
            </div>
            <div class="inline-actions">
              <button @click="d.skip">跳过</button>
              <button @click="d.allHit">全中</button>
              <button class="primary" data-testid="submit-review" @click="d.submit">提交，下一题 <kbd>Enter</kbd></button>
            </div>
          </div>
        </template>
        <div v-else class="rubric-hidden" data-testid="rubric-hidden">
          <p class="muted">{{ d.aiMode ? '请先在上方独立作答，点击「CLI 判分」后自动展开得分点；或答完后手动展开核对。' : '请先独立回忆或口述回答，答完后再展开核对得分点，避免提前剧透。' }}</p>
          <div class="inline-actions">
            <button @click="d.skip">跳过</button>
            <button :class="{ primary: !d.aiMode }" data-testid="reveal-rubric" @click="d.showRubric = true">{{ d.aiMode ? '我已答完，展开得分点' : '我已答完，显示得分点' }} <kbd>Space</kbd></button>
          </div>
        </div>
      </article>

      <div class="shortcut-bar">
        <template v-if="!d.showRubric"><kbd>Space</kbd> / <kbd>Enter</kbd> 显示得分点 <kbd>G</kbd> AI 判分 <kbd>↑</kbd> 上一题</template>
        <template v-else><kbd>1–9</kbd> 勾选 <kbd>Shift+数字</kbd> 模糊 <kbd>A</kbd> 全中 <kbd>Space</kbd> 答案 <kbd>G</kbd> AI 判分 <kbd>Enter</kbd> 提交 <kbd>↑</kbd> 上一题</template>
      </div>

      <article v-if="d.judge?.followUp" class="panel follow-up">
        <div class="panel-heading">
          <strong><Icon name="lightbulb" :size="15" /> 深挖追问</strong>
          <button class="primary" @click="d.addFollowUp"><Icon name="plus" :size="14" /> 一键加入当前追问链</button>
        </div>
        <p>{{ d.judge.followUp.question }}</p>
        <div v-if="d.view === 'mock'" class="form-panel">
          <label class="field-label">独立回答追问（不计入原题评分）<textarea v-model="d.followUpAnswer" rows="3" placeholder="补充你的追问回答…" /></label>
          <details><summary>查看追问参考得分点</summary><ul><li v-for="p in d.judge.followUp.suggestedPoints" :key="p">{{ p }}</li></ul></details>
        </div>
        <ul v-else><li v-for="p in d.judge.followUp.suggestedPoints" :key="p">{{ p }}</li></ul>
      </article>

      <article class="panel full-answer">
        <button class="answer-toggle" :aria-expanded="d.showAnswer" @click="d.showAnswer = !d.showAnswer">
          <Icon :name="d.showAnswer ? 'chevron-down' : 'chevron-right'" :size="15" />
          完整答案
          <kbd v-if="d.showRubric">Space</kbd>
        </button>
        <div v-if="d.showAnswer" class="markdown" v-html="answerHtml" />
      </article>

      <!-- 知识脉络：前置先修 + 跨领域/同域串联跳转 + 后续进阶 -->
      <article v-if="hasLinks" class="panel knowledge-links" data-testid="knowledge-links">
        <div class="panel-heading">
          <strong><Icon name="link" :size="15" /> 知识脉络 · 串联跳转</strong>
          <span class="muted">点击任意关联题可直达学习，顶部可一键返回本题</span>
        </div>
        <div class="links-body">
          <div v-if="links.prereqs.length" class="link-group">
            <span class="link-group-label">前置先修</span>
            <div class="link-chips">
              <button v-for="p in links.prereqs" :key="p.card.id" class="link-chip" :data-link-jump="p.card.id" @click="d.jumpToCard(p.card)">
                <i :class="['mastery-dot', p.status]" />
                <span class="chip-cat">{{ p.card.category }}</span>
                <span class="chip-title">{{ p.card.title }}</span>
              </button>
            </div>
          </div>

          <div v-if="links.related.length" class="link-group">
            <span class="link-group-label">延伸联动</span>
            <div class="link-chips">
              <button v-for="r in links.related" :key="r.card.id" :class="['link-chip', { 'is-cross': r.crossDomain }]" :data-link-jump="r.card.id" @click="d.jumpToCard(r.card)">
                <i :class="['mastery-dot', r.status]" />
                <span v-if="r.crossDomain" class="cross-badge">跨领域</span>
                <span class="chip-cat">{{ r.card.category }}</span>
                <span class="chip-title">{{ r.card.title }}</span>
                <small v-if="r.reason" class="chip-reason">· {{ r.reason }}</small>
              </button>
            </div>
          </div>

          <div v-if="links.dependents.length" class="link-group">
            <span class="link-group-label">后续进阶</span>
            <div class="link-chips">
              <button v-for="dep in links.dependents.slice(0, 6)" :key="dep.card.id" class="link-chip" :data-link-jump="dep.card.id" @click="d.jumpToCard(dep.card)">
                <i :class="['mastery-dot', dep.status]" />
                <span class="chip-cat">{{ dep.card.category }}</span>
                <span class="chip-title">{{ dep.card.title }}</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>

    <!-- 队列结束后的自然闭环：支持返回原题栈 或 自动衔接今日计划下一任务块 -->
    <div v-else class="empty-state" data-testid="round-complete">
      <span class="empty-icon"><Icon name="check" :size="24" /></span>
      <h2>{{ d.jumpStack.length ? '关联题已完成' : d.roundCards.length ? '本轮练习结束' : '暂无复习题目' }}</h2>
      <p>本轮已完成 {{ d.completedInRound.length }} / {{ d.roundCards.length }} 题 · 今日计划总进度 {{ d.dailyPlanSummary.done }} / {{ d.dailyPlanSummary.total }} 题</p>

      <div class="inline-actions">
        <button v-if="d.jumpStack.length" class="primary" @click="d.returnFromJump()">
          <Icon name="arrow-left" :size="14" /> 返回原题：{{ d.jumpStack.at(-1)?.title }}
        </button>
        <button v-else-if="d.dailyPlanSummary.nextBlock" class="primary" data-testid="continue-daily-plan" @click="d.startPlanBlock()">
          <Icon name="play" :size="14" /> 继续今日计划：{{ d.dailyPlanSummary.nextBlock.title.split('·')[0].trim() }}（{{ d.dailyPlanSummary.nextBlock.total - d.dailyPlanSummary.nextBlock.done }} 题）
        </button>
        <button v-else class="primary" @click="d.selectView('plan')">
          <Icon name="calendar" :size="14" /> 今日计划已清零 · 查看复盘
        </button>
        <button @click="d.selectView('plan')"><Icon name="calendar" :size="14" /> 打开今日计划</button>
        <button @click="d.startRound('due_and_wrong')">再刷一轮</button>
      </div>
    </div>
  </section>
</template>
