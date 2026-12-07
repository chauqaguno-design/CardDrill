<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { renderSafeMarkdown, type Card, type ThinkingEffort } from '../core'
import { useDrill } from '../composables/useCardDrill'
import { modelPresets, providerLabels, thinkingLevels } from '../composables/uiLabels'
import Icon from './Icon.vue'

const d = useDrill()

const presets = computed(() => modelPresets[d.store.settings.cliProvider])
const isPresetModel = computed(() => presets.value.some(p => p.id === (d.store.settings.cliModel ?? '')))
const selectedPreset = computed({
  get: () => isPresetModel.value ? (d.store.settings.cliModel ?? '') : '__custom__',
  set: (v: string) => {
    if (v === '__custom__') return
    d.setCliModel(v)
  }
})
const selectedThinking = computed<ThinkingEffort>({
  get: () => d.store.settings.cliThinking ?? 'auto',
  set: (v: ThinkingEffort) => d.setCliThinking(v)
})

const activeEntry = computed(() => d.qaActiveEntry ?? d.qaBank[0] ?? null)
const answerHtml = computed(() => renderSafeMarkdown(activeEntry.value?.answerMarkdown ?? ''))

function resolveCard(id: string): Card | undefined {
  return d.cards.find(c => c.id === id)
}

function jumpFromQa(card: Card) {
  d.closeQaDrawer()
  d.jumpToCard(card)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && d.qaOpen && !d.qaBusy) {
    d.closeQaDrawer()
  }
}

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div v-if="d.qaOpen" class="qa-drawer-backdrop" @click.self="!d.qaBusy && d.closeQaDrawer()">
      <aside
        class="qa-drawer"
        :data-theme="d.store.settings.theme"
        :style="{ fontSize: d.store.settings.fontScale + '%' }"
        role="dialog"
        aria-modal="true"
        aria-label="AI 问答助教"
        data-testid="qa-drawer"
      >
        <header class="qa-drawer-head">
          <div>
            <span class="eyebrow">本地八股 RAG · 自动沉淀问题库</span>
            <h2><Icon name="message" :size="16" /> 问八股 · AI 问答助教</h2>
          </div>
          <div class="inline-actions">
            <button class="subtle-button" data-testid="open-qa-bank-from-drawer" @click="d.closeQaDrawer(); d.selectView('qa')">
              问题库 ({{ d.qaBank.length }})
            </button>
            <button class="close-button" :disabled="d.qaBusy" aria-label="关闭问答抽屉" @click="d.closeQaDrawer()">
              <Icon name="x" :size="17" />
            </button>
          </div>
        </header>

        <!-- 模型与思考难度快速切换条 -->
        <div class="qa-model-strip">
          <label class="qa-mini-field">
            <span><Icon name="cpu" :size="13" /> {{ providerLabels[d.store.settings.cliProvider] }} 模型</span>
            <select v-model="selectedPreset" data-testid="qa-model-select" :disabled="d.qaBusy">
              <option v-for="m in presets" :key="m.id" :value="m.id">{{ m.label }}</option>
              <option v-if="!isPresetModel" value="__custom__">自定义: {{ d.store.settings.cliModel }}</option>
            </select>
          </label>
          <label class="qa-mini-field qa-thinking-field">
            <span>思考难度</span>
            <select v-model="selectedThinking" data-testid="qa-thinking-select" :disabled="d.qaBusy">
              <option v-for="t in thinkingLevels" :key="t.id" :value="t.id">{{ t.short }}</option>
            </select>
          </label>
        </div>

        <div class="qa-drawer-body scroll-area">
          <!-- 提问区 -->
          <div class="qa-ask-box">
            <textarea
              v-model="d.qaQuestion"
              data-testid="qa-question-input"
              rows="3"
              placeholder="输入任意八股、源码或系统设计疑问，例如：MVCC 和间隙锁怎么一起解决幻读的？为什么 ConcurrentHashMap 不用 ReentrantLock 了？"
              @keydown.ctrl.enter.prevent="d.askQaQuestion()"
              @keydown.meta.enter.prevent="d.askQaQuestion()"
            />
            <div class="qa-ask-bar">
              <label v-if="d.currentCard" class="check-label">
                <input v-model="d.qaUseActiveCard" type="checkbox" />
                <span>结合当前题：{{ d.currentCard.title.slice(0, 18) }}{{ d.currentCard.title.length > 18 ? '…' : '' }}</span>
              </label>
              <span v-else class="muted">将自动检索全部 {{ d.cards.length }} 张本地卡片</span>
              <button
                class="primary"
                data-testid="qa-submit-btn"
                :disabled="d.qaBusy || !d.qaQuestion.trim()"
                @click="d.askQaQuestion()"
              >
                <Icon name="send" :size="13" />
                {{ d.qaBusy ? '检索并解答中…' : '提问并入库 (Ctrl+Enter)' }}
              </button>
            </div>
          </div>

          <!-- 实时本地八股 RAG 检索预览（零延迟离线可用） -->
          <div v-if="d.qaRetrievedPreview.length" class="qa-rag-preview" data-testid="qa-rag-preview">
            <div class="qa-rag-label">
              <Icon name="search" :size="13" />
              <span>已实时命中本地相关八股（将作为 AI 参考上下文，点击可直接跳转）：</span>
            </div>
            <div class="cited-chips">
              <button
                v-for="item in d.qaRetrievedPreview"
                :key="item.card.id"
                class="link-chip"
                :data-rag-card="item.card.id"
                @click="jumpFromQa(item.card)"
              >
                <span class="chip-cat">{{ item.card.category }}</span>
                <span class="chip-title">{{ item.card.title }}</span>
              </button>
            </div>
          </div>

          <p v-if="d.qaError" role="alert" class="error-message">{{ d.qaError }}</p>

          <!-- 最新解答展示 -->
          <article v-if="activeEntry" class="panel qa-answer-panel" data-testid="qa-answer-panel">
            <div class="qa-answer-head">
              <div>
                <h3 class="qa-q-title">{{ activeEntry.question }}</h3>
                <div class="tag-row">
                  <span v-if="activeEntry.category" class="pill">{{ activeEntry.category }}</span>
                  <span v-if="activeEntry.modelUsed" class="pill mono">{{ activeEntry.modelUsed }}</span>
                  <span class="muted">{{ new Date(activeEntry.askedAt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) }}</span>
                </div>
              </div>
              <button
                :class="activeEntry.convertedCardId ? 'subtle-button' : 'primary'"
                data-testid="qa-convert-card-btn"
                @click="d.convertQaToFlashcard(activeEntry)"
              >
                <Icon :name="activeEntry.convertedCardId ? 'cards' : 'plus'" :size="13" />
                {{ activeEntry.convertedCardId ? '已转卡 · 去复习' : '转为复习闪卡' }}
              </button>
            </div>

            <div class="markdown qa-markdown" v-html="answerHtml" />

            <div v-if="activeEntry.citedCardIds.length" class="qa-cited-section">
              <span class="qa-rag-label"><Icon name="link" :size="13" /> 本次解答引用的本地八股卡片：</span>
              <div class="cited-chips">
                <template v-for="cid in activeEntry.citedCardIds" :key="cid">
                  <button
                    v-if="resolveCard(cid)"
                    class="link-chip"
                    :data-cited-card="cid"
                    @click="jumpFromQa(resolveCard(cid)!)"
                  >
                    <span class="chip-cat">{{ resolveCard(cid)!.category }}</span>
                    <span class="chip-title">{{ resolveCard(cid)!.title }}</span>
                  </button>
                </template>
              </div>
            </div>
          </article>

          <div v-else class="qa-empty-hint">
            <Icon name="lightbulb" :size="20" />
            <p>遇到似懂非懂的概念、跨章节对比或面试追问，随时按 <kbd>Ctrl+K</kbd> 打开问答抽屉。</p>
            <p class="muted">系统会先在本地 {{ d.cards.length }} 张卡片中毫秒级检索相关八股，再交给 {{ providerLabels[d.store.settings.cliProvider] }} 结合原文解答，并自动记录到「问题库」，支持一键转为复习闪卡。</p>
          </div>
        </div>
      </aside>
    </div>
  </Teleport>
</template>
