<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { canDirectMicRecord, decodeAudioFileToWav, renderSafeInline, renderSafeMarkdown, startMicWavRecording, type VoiceRecorderSession } from '../core'
import { useDrill } from '../composables/useCardDrill'
import { formatTime, pillarLabels, providerLabels, stageLabels, statusLabels, stuckTags } from '../composables/uiLabels'
import Icon from './Icon.vue'

const d = useDrill()
const card = computed(() => d.currentCard)
const links = computed(() => d.currentLinks)
const unmetPrereqs = computed(() => links.value.prereqs.filter(p => p.unmet))
const hasLinks = computed(() => links.value.prereqs.length > 0 || links.value.related.length > 0 || links.value.dependents.length > 0)
const rawScore = computed(() => d.marks.reduce((sum, m) => sum + (m === 'hit' ? 1 : m === 'fuzzy' ? 0.5 : 0), 0))
const isStarred = computed(() => card.value ? Boolean(d.store.cards[card.value.id]?.starred) : false)
const noteDraft = ref('')
const noteOpen = ref(false)
const linksOpenMobile = ref(false)
const totalLinkCount = computed(() => links.value.prereqs.length + links.value.related.length + Math.min(6, links.value.dependents.length))

// Voice recording state (16kHz mono .wav directly accepted by gemini CLI)
const recording = ref(false)
const recordSec = ref(0)
const audioLevel = ref(0)
const recordError = ref('')
const supportsDirectMic = computed(() => canDirectMicRecord())
const decodingAudio = ref(false)
let micSession: VoiceRecorderSession | null = null
let recTicker: ReturnType<typeof setInterval> | undefined

const target = ref(20)
const remaining = ref(1200)
const running = ref(false)
let ticker: ReturnType<typeof setInterval>
const answerHtml = computed(() => renderSafeMarkdown(card.value?.answer ?? ''))
function resetTimer(minutes = target.value) { running.value = false; target.value = minutes; remaining.value = minutes * 60; d.lcMinutes = undefined }
function toggleTimer() { running.value = !running.value; if (running.value && d.lcMinutes === undefined) d.lcMinutes = 0 }

function cancelRecording() {
  if (recTicker) { clearInterval(recTicker); recTicker = undefined }
  micSession?.cancel(); micSession = null
  recording.value = false; recordSec.value = 0; audioLevel.value = 0
}

async function startVoiceNow() {
  recordError.value = ''
  if (recording.value) return
  if (!supportsDirectMic.value) {
    d.aiMode = true
    return
  }
  try {
    d.aiMode = true
    d.clearRecordedAudio()
    micSession = await startMicWavRecording(lvl => { audioLevel.value = lvl })
    recording.value = true
    recordSec.value = 0
    recTicker = setInterval(() => {
      recordSec.value++
      if (recordSec.value >= 180) void stopVoice(true) // auto-stop & auto-send at 3 min
    }, 1000)
  } catch (e) {
    recordError.value = String(e)
    cancelRecording()
  }
}

async function stopVoice(autoSend = true) {
  if (!recording.value || !micSession) return
  if (recTicker) { clearInterval(recTicker); recTicker = undefined }
  recording.value = false
  try {
    const wav = await micSession.stop()
    micSession = null
    audioLevel.value = 0
    d.setRecordedAudio(wav)
    if (autoSend) {
      d.aiMode = true
      await d.runJudge()
    }
  } catch (e) {
    micSession = null
    recordError.value = String(e)
  }
}

async function toggleRecording() {
  if (recording.value) await stopVoice(true)
  else await startVoiceNow()
}

// Smooth mobile horizontal swipe navigation (left = next card, right = prev card)
let touchStartX = 0
let touchStartY = 0
let touchBlocked = false
function onTouchStart(e: TouchEvent) {
  if (e.touches.length !== 1) return
  const target = e.target as HTMLElement | null
  touchBlocked = Boolean(target?.closest('input,textarea,select,pre,.md-table-wrap,audio'))
  touchStartX = e.touches[0].clientX
  touchStartY = e.touches[0].clientY
}
function onTouchEnd(e: TouchEvent) {
  if (touchBlocked || e.changedTouches.length !== 1 || recording.value) return
  const dx = e.changedTouches[0].clientX - touchStartX
  const dy = e.changedTouches[0].clientY - touchStartY
  if (Math.abs(dx) > 76 && Math.abs(dx) > Math.abs(dy) * 1.9) {
    if (dx < 0) d.skip()
    else if (d.currentIndex > 0) d.goTo(d.currentIndex - 1)
  }
}

async function onAudioFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  recordError.value = ''
  decodingAudio.value = true
  try {
    const wav = await decodeAudioFileToWav(file)
    d.setRecordedAudio(wav)
  } catch (e) {
    recordError.value = String(e)
  } finally {
    decodingAudio.value = false
  }
}

function saveNote() {
  if (!card.value) return
  d.setCardNote(card.value, noteDraft.value)
}

function applyMnemonic() {
  d.applyTutorMnemonic()
  if (card.value) {
    noteDraft.value = d.store.cards[card.value.id]?.note ?? noteDraft.value
    noteOpen.value = true
  }
}

watch(() => card.value?.id, () => {
  cancelRecording()
  recordError.value = ''
  resetTimer(card.value?.difficulty === 'Easy' ? 15 : card.value?.difficulty === 'Hard' ? 30 : 20)
  const existingNote = card.value ? (d.store.cards[card.value.id]?.note ?? '') : ''
  noteDraft.value = existingNote
  noteOpen.value = Boolean(existingNote)
  linksOpenMobile.value = false
}, { immediate: true })

function handleKey(e: KeyboardEvent) {
  if (d.modal || d.qaOpen || !card.value || !['review', 'queue', 'wrong', 'mock'].includes(d.view)) return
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
onUnmounted(() => { window.removeEventListener('keydown', handleKey); clearInterval(ticker); cancelRecording() })
function toggleTag(tag: typeof stuckTags[number]) { d.lcTags = d.lcTags.includes(tag) ? d.lcTags.filter(t => t !== tag) : [...d.lcTags, tag] }
</script>

<template>
  <section class="review-stage">
    <div v-if="card" :class="['review-inner', { 'is-revealed': d.showRubric }]" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
      <!-- 移动端顶部 3px 极简进度细条 -->
      <div class="mobile-thin-progress" aria-hidden="true">
        <div :style="{ width: (Math.max(1, d.currentIndex + 1) / Math.max(1, d.roundCards.length) * 100) + '%' }" />
      </div>
      <!-- 首次使用轻引导横幅（首题完成后或点「知道了」自动永久收起） -->
      <div v-if="d.showOnboarding" class="onboarding-bar" data-testid="onboarding-bar">
        <span class="onboarding-text">
          <b>新手 3 步上手：</b>① 先独立口述回忆 → ② 按 <kbd>Space</kbd> 核对得分点（或切到 AI 录音判分）→ ③ 按 <kbd>Enter</kbd> 提交（手滑可 <kbd>Ctrl+Z</kbd> 撤销）
        </span>
        <div class="inline-actions">
          <button class="subtle-button" @click="d.selectView('plan')">查看今日计划</button>
          <button class="subtle-button" data-testid="dismiss-onboarding" @click="d.dismissOnboarding()">知道了</button>
        </div>
      </div>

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

      <!-- 移动端极简卡片顶栏（仅 <= 900px 展示，告别 8 个胶囊堆叠） -->
      <div class="mobile-card-meta">
        <button class="mobile-card-cat" @click="d.selectGroup(card.pillar, card.category)">
          <span>{{ card.category }}</span>
          <template v-if="card.chain"><span class="crumb-sep">·</span><span>{{ card.chain }}</span></template>
        </button>
        <div class="mobile-card-icons">
          <span v-if="card.freq >= 2" class="pill hot">高频</span>
          <button :class="['mobile-icon-chip', { selected: isStarred }]" :aria-label="isStarred ? '取消收藏' : '收藏重点'" @click="d.toggleStar(card)">
            <Icon name="star" :size="16" />
          </button>
          <button :class="['mobile-icon-chip', { selected: noteOpen || Boolean(noteDraft) }]" aria-label="我的口诀" @click="noteOpen = !noteOpen">
            <Icon name="note" :size="16" />
          </button>
        </div>
      </div>

      <div class="breadcrumb">
        <span :class="['pill', 'pillar-' + card.pillar]">{{ pillarLabels[card.pillar] }}</span>
        <span class="crumb-sep">›</span>
        <button class="crumb-chapter-btn" @click="d.selectGroup(card.pillar, card.category)">{{ card.category }}</button>
        <template v-if="card.chain"><span class="crumb-sep">›</span> <span class="crumb-chain">{{ card.chain }}</span></template>
      </div>

      <div class="question-hero">
        <h1 class="question-title">{{ card.title }}</h1>
      </div>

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
        <button :class="['pill-button', 'star-btn', { selected: isStarred }]" data-testid="star-card-btn" :aria-pressed="isStarred" @click="d.toggleStar(card)">
          <Icon name="star" :size="13" /> {{ isStarred ? '已收藏重点' : '收藏重点' }}
        </button>
        <button :class="['pill-button', { selected: noteOpen || Boolean(noteDraft) }]" data-testid="toggle-note-btn" @click="noteOpen = !noteOpen">
          <Icon name="note" :size="13" /> {{ noteDraft ? '我的口诀' : '记口诀' }}
        </button>
        <button v-if="card.lcSlug" class="text-button" @click="d.bridge.openExternalUrl('https://leetcode.cn/problems/' + card.lcSlug + '/')">
          打开力扣原题 <Icon name="external" :size="13" />
        </button>
      </div>

      <!-- 个人记忆口诀 / 随手笔记（失焦自动保存，考前急救自动高亮） -->
      <div v-if="noteOpen" class="personal-note-box" data-testid="personal-note-box">
        <label class="note-label">
          <Icon name="note" :size="14" /> 我的记忆口诀 / 面试随记（自动保存，考前 30 分钟急救会优先高亮）
        </label>
        <textarea
          v-model="noteDraft"
          data-testid="personal-note-input"
          rows="2"
          placeholder="写一句自己的大白话口诀或某公司真题变形…"
          @blur="saveNote"
        />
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
            <Icon name="bot" :size="14" /> 作答让 {{ providerLabels[d.store.settings.cliProvider] }} 判分
          </button>
        </div>
        <button
          :class="['tutor-trigger-btn', { selected: d.tutorOpen }]"
          :disabled="d.tutorLoading"
          data-testid="start-tutor-btn"
          @click="d.tutorOpen && d.tutorLesson ? d.closeTutor() : d.runTutor()"
        >
          <Icon name="graduation" :size="14" />
          {{ d.tutorLoading ? 'AI 精讲生成中…' : (d.tutorOpen ? '收起精讲' : '不懂这题 · AI 精讲') }}
        </button>
        <button class="subtle-button" data-testid="ask-card-qa-btn" @click="d.openQaDrawer('关于「' + card.title + '」：')">
          <Icon name="message" :size="13" /> 追问 AI
        </button>
      </div>

      <!-- 特殊教学阶段：AI 费曼精讲（不计入错题与遗忘统计） -->
      <article v-if="d.tutorOpen" class="panel tutor-panel" data-testid="tutor-panel">
        <div class="panel-heading tutor-head">
          <div class="inline-actions">
            <strong><Icon name="graduation" :size="15" /> 特殊教学阶段 · AI 费曼精讲</strong>
            <span class="pill stage-learn">纯学习 · 不计入错题/遗忘统计</span>
          </div>
          <div class="inline-actions">
            <button class="subtle-button" :disabled="d.tutorLoading" @click="d.runTutor()">重新精讲</button>
            <button class="subtle-button" @click="d.closeTutor()">收起</button>
          </div>
        </div>
        <div v-if="d.tutorLoading" class="tutor-body">
          <p class="notice" role="status">正在调用 {{ providerLabels[d.store.settings.cliProvider] }}{{ d.store.settings.cliModel ? ' (' + d.store.settings.cliModel + ')' : '' }} 结合本题八股与前置知识生成通俗精讲…</p>
        </div>
        <div v-else-if="d.tutorError" class="tutor-body">
          <p role="alert" class="error-message">{{ d.tutorError }}</p>
          <button class="subtle-button" @click="d.openToolbox('settings')">前往检查 CLI / 模型设置</button>
        </div>
        <div v-else-if="d.tutorLesson" class="tutor-body">
          <div class="tutor-block tutor-analogy">
            <span class="tutor-kicker">① 生活类比 · 10 秒建立直觉</span>
            <p>{{ d.tutorLesson.analogy }}</p>
          </div>

          <div class="tutor-block">
            <span class="tutor-kicker">② 核心因果链</span>
            <ol class="tutor-steps">
              <li v-for="(step, idx) in d.tutorLesson.coreSteps" :key="idx" v-html="renderSafeInline(step)" />
            </ol>
          </div>

          <div v-if="d.tutorLesson.pitfalls.length" class="tutor-block tutor-pitfalls">
            <span class="tutor-kicker">③ 高频混淆与面试坑点</span>
            <ul>
              <li v-for="(pit, idx) in d.tutorLesson.pitfalls" :key="idx" v-html="renderSafeInline(pit)" />
            </ul>
          </div>

          <div class="tutor-mnemonic-bar">
            <div>
              <span class="tutor-kicker">④ 一句话记忆口诀</span>
              <p class="mnemonic-quote">{{ d.tutorLesson.mnemonic }}</p>
            </div>
            <button class="subtle-button" data-testid="apply-mnemonic-btn" @click="applyMnemonic">
              <Icon name="note" :size="13" /> 一键存入我的口诀
            </button>
          </div>

          <div class="tutor-check-box">
            <span class="tutor-kicker">⑤ 理解检验小问</span>
            <p><b>{{ d.tutorLesson.checkQuestion }}</b></p>
            <button class="text-button" @click="d.tutorCheckOpen = !d.tutorCheckOpen">
              {{ d.tutorCheckOpen ? '隐藏参考回答' : '核对参考回答 →' }}
            </button>
            <p v-if="d.tutorCheckOpen" class="tutor-check-ans">{{ d.tutorLesson.checkAnswer }}</p>
          </div>

          <div class="tutor-footer">
            <span class="muted">听懂后立即闭眼复述一遍，趁热进入自测，不留错误记录。</span>
            <button class="primary" data-testid="finish-tutor-btn" @click="d.closeTutor()">
              <Icon name="check" :size="14" /> 我听懂了，开始自测
            </button>
          </div>
        </div>
      </article>

      <div v-if="d.aiMode" class="answer-input panel">
        <!-- 🎙 App 内直接录音：停止后自动封装 16kHz WAV 并直接发送给 Gemini CLI 判分 -->
        <div class="voice-bar" data-testid="voice-bar">
          <template v-if="supportsDirectMic">
            <template v-if="recording">
              <button class="voice-rec-btn recording" data-testid="voice-stop-send-btn" @click="stopVoice(true)">
                <Icon name="send" :size="14" /> 停止并自动发送判分 ({{ formatTime(recordSec) }})
              </button>
              <button class="subtle-button" data-testid="voice-stop-only-btn" @click="stopVoice(false)">先回听</button>
              <button class="text-button" @click="cancelRecording">取消</button>
            </template>
            <button v-else class="voice-rec-btn primary-soft-btn" :disabled="d.judging" data-testid="voice-record-btn" @click="startVoiceNow">
              <Icon name="mic" :size="14" />
              {{ d.recordedAudio ? '重新口述录音' : '一键语音口述（停即自动发送判分）' }}
            </button>
          </template>
          <label v-else class="file-button voice-rec-btn" data-testid="voice-capture-btn">
            <Icon name="mic" :size="14" />
            {{ decodingAudio ? '音频转码中…' : (d.recordedAudio ? '重新录音' : '录音转 WAV 发给 AI') }}
            <input type="file" accept="audio/*" capture :disabled="d.judging || decodingAudio" @change="onAudioFileSelected" />
          </label>
          <div v-if="recording" class="voice-meter" aria-label="音量波形">
            <span class="rec-dot" />
            <div class="meter-track"><div class="meter-fill" :style="{ width: Math.max(8, audioLevel) + '%' }" /></div>
            <small class="muted">App 内直录 16kHz WAV…</small>
          </div>
          <div v-else-if="d.recordedAudio" class="voice-ready">
            <span class="pill stage-consolidate">已录 {{ d.recordedAudio.durationSec }}s · {{ d.recordedAudio.sizeKb }} KB WAV</span>
            <audio class="voice-audio" controls :src="d.recordedAudio.blobUrl" />
            <button class="text-button" @click="d.clearRecordedAudio()">清除录音</button>
          </div>
          <small v-else class="muted">{{ supportsDirectMic ? 'App 内直接录音生成 WAV 并自动发送给 Antigravity (agy) 判分，自动回填逐字稿' : '提示：安装安卓 CardDrill.apk 即可在 App 内一键直接录音并自动发送' }}</small>
        </div>
        <p v-if="recordError" role="alert" class="error-message">{{ recordError }}</p>

        <label class="field-label">我的作答（可打字 / Win+H / 录音判分后自动回填逐字稿）<textarea v-model="d.answer" rows="4" placeholder="先尝试独立口述或打字回答，再交给 AI 考官…" /></label>
        <label v-if="card.pillar === 'leetcode'" class="field-label">白板代码<textarea v-model="d.code" class="code-editor" rows="6" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" placeholder="// 在此独立编写代码" /></label>
        <div class="inline-actions">
          <button class="primary" :disabled="d.judging || recording" @click="d.runJudge">
            <Icon name="sparkles" :size="14" />
            {{ d.judging ? '考官判分中…' : (d.recordedAudio ? '发送语音 CLI 判分 (G)' : 'CLI 判分 (G)') }}
          </button>
          <small class="muted">Ctrl + Enter</small>
        </div>
        <p v-if="d.judgeError" role="alert" class="error-message">{{ d.judgeError }}</p>
        <p v-if="d.judge" class="feedback">{{ d.judge.feedback }}</p>
        <p v-if="d.judge?.deliveryFeedback" class="notice"><b>口述表达点评：</b>{{ d.judge.deliveryFeedback }}</p>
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
          <p class="muted">{{ d.aiMode ? '请先在上方独立口述/打字作答，点击「CLI 判分」后自动展开得分点；或答完后手动展开核对。' : '先自己独立回忆 30 秒，或点下方「口述」语音作答，答完再展开核对得分点。' }}</p>
          <button v-if="!d.aiMode" class="text-button mobile-type-ai-link" @click="d.aiMode = true">
            改用打字让 AI 考官判分 →
          </button>
          <div class="inline-actions">
            <button @click="d.skip">跳过</button>
            <button v-if="!d.tutorOpen" :disabled="d.tutorLoading" @click="d.runTutor()">
              <Icon name="graduation" :size="14" /> 不懂这题 · AI 精讲
            </button>
            <button :class="{ primary: !d.aiMode }" data-testid="reveal-rubric" @click="d.showRubric = true">{{ d.aiMode ? '我已答完，展开得分点' : '我已答完，显示得分点' }} <kbd>Space</kbd></button>
          </div>
        </div>
      </article>

      <div class="shortcut-bar">
        <template v-if="!d.showRubric"><kbd>Space</kbd> / <kbd>Enter</kbd> 显示得分点 <kbd>G</kbd> AI 判分 <kbd>↑</kbd> 上一题 <kbd>Ctrl+Z</kbd> 撤销提交</template>
        <template v-else><kbd>1–9</kbd> 勾选 <kbd>Shift+数字</kbd> 模糊 <kbd>A</kbd> 全中 <kbd>Space</kbd> 答案 <kbd>G</kbd> AI 判分 <kbd>Enter</kbd> 提交 <kbd>Ctrl+Z</kbd> 撤销</template>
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

      <article class="panel full-answer mobile-after-reveal">
        <button class="answer-toggle" :aria-expanded="d.showAnswer" @click="d.showAnswer = !d.showAnswer">
          <Icon :name="d.showAnswer ? 'chevron-down' : 'chevron-right'" :size="15" />
          完整答案
          <kbd v-if="d.showRubric">Space</kbd>
        </button>
        <div v-if="d.showAnswer" class="markdown" v-html="answerHtml" />
      </article>

      <!-- 知识脉络：前置先修 + 跨领域/同域串联跳转 + 后续进阶（移动端默认折叠为一行） -->
      <article v-if="hasLinks" :class="['panel', 'knowledge-links', 'mobile-after-reveal', { 'mobile-links-open': linksOpenMobile }]" data-testid="knowledge-links">
        <button class="panel-heading links-accordion-head" :aria-expanded="linksOpenMobile" @click="linksOpenMobile = !linksOpenMobile">
          <strong><Icon name="link" :size="15" /> 知识脉络 · 串联跳转</strong>
          <span class="muted desktop-only-hint">点击任意关联题可直达学习，顶部可一键返回本题</span>
          <span class="mobile-links-summary">{{ totalLinkCount }} 条关联 <Icon :name="linksOpenMobile ? 'chevron-down' : 'chevron-right'" :size="14" /></span>
        </button>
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
      <!-- 移动端拇指区吸底操作栏（仅 <= 900px 展示，零重复操作，单手闭环刷卡） -->
      <div class="mobile-review-dock" data-testid="mobile-review-dock">
        <template v-if="recording">
          <div class="dock-rec-info">
            <span class="rec-dot" />
            <b>{{ formatTime(recordSec) }}</b>
            <div class="meter-track"><div class="meter-fill" :style="{ width: Math.max(10, audioLevel) + '%' }" /></div>
          </div>
          <button class="dock-btn-ghost" @click="cancelRecording">取消</button>
          <button class="voice-rec-btn recording dock-btn-main" @click="stopVoice(true)">
            <Icon name="send" :size="15" /> 停止并发送判分
          </button>
        </template>
        <template v-else-if="!d.showRubric">
          <button class="dock-btn-ghost" :disabled="d.tutorLoading" @click="d.runTutor()">
            <Icon name="graduation" :size="15" /> 精讲
          </button>
          <button class="dock-btn-ghost" :disabled="d.judging" @click="startVoiceNow">
            <Icon name="mic" :size="15" /> 口述
          </button>
          <button class="primary dock-btn-main" @click="d.showRubric = true">
            我已答完 · 核对得分点
          </button>
        </template>
        <template v-else>
          <div class="dock-score-mini">
            <b>{{ rawScore }}/{{ card.rubric.length }}</b>
            <small :class="'text-' + d.preview?.statusAfter">{{ d.preview ? statusLabels[d.preview.statusAfter] : '' }}</small>
          </div>
          <button class="dock-btn-ghost" @click="d.allHit">全中</button>
          <button class="primary dock-btn-main" @click="d.submit">
            提交 · 下一题
          </button>
        </template>
      </div>
    </div>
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
