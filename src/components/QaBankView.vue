<script setup lang="ts">
import { computed, ref } from 'vue'
import { renderSafeMarkdown, type Card } from '../core'
import { useDrill } from '../composables/useCardDrill'
import Icon from './Icon.vue'

const d = useDrill()
const search = ref('')
const expanded = ref<Record<string, boolean>>({})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return d.qaBank
  return d.qaBank.filter(entry =>
    entry.question.toLowerCase().includes(q) ||
    entry.answerMarkdown.toLowerCase().includes(q) ||
    (entry.category ?? '').toLowerCase().includes(q) ||
    entry.citedCardIds.some(id => id.toLowerCase().includes(q))
  )
})

function resolveCard(id: string): Card | undefined {
  return d.cards.find(c => c.id === id)
}

function isExpanded(id: string, idx: number) {
  return expanded.value[id] ?? idx < 2
}

function toggleExpand(id: string, idx: number) {
  expanded.value[id] = !isExpanded(id, idx)
}
</script>

<template>
  <section class="wide-view scroll-area" data-testid="qa-bank-view">
    <div class="wide-inner">
      <div class="view-head">
        <div>
          <span class="eyebrow">问题沉淀 · 可一键转为复习闪卡</span>
          <h1>AI 问题库</h1>
          <p class="muted">你在刷题或问答抽屉里向 AI 提过的所有疑问都会自动归档在此，并保留关联的本地八股引用。</p>
        </div>
        <div class="inline-actions">
          <span class="pill">共 {{ d.qaBank.length }} 条记录</span>
          <button class="primary" data-testid="qa-bank-ask-btn" @click="d.openQaDrawer()">
            <Icon name="message" :size="14" /> 提一个新问题 <kbd>Ctrl+K</kbd>
          </button>
        </div>
      </div>

      <div v-if="d.qaBank.length" class="qa-bank-toolbar">
        <label class="search-box qa-bank-search">
          <Icon name="search" :size="14" />
          <input v-model="search" placeholder="搜索历史提问、解答关键词或章节…" />
        </label>
        <span class="muted">显示 {{ filtered.length }} / {{ d.qaBank.length }} 条</span>
      </div>

      <div v-if="!d.qaBank.length" class="empty-state">
        <span class="empty-icon"><Icon name="message" :size="24" /></span>
        <h2>问题库还没有记录</h2>
        <p>在任意页面按 <kbd>Ctrl+K</kbd> 或点击顶部「问八股」，AI 会先检索本地八股原文再解答，并自动沉淀到这里。</p>
        <button class="primary" @click="d.openQaDrawer()">
          <Icon name="message" :size="14" /> 立即向 AI 问一个八股问题
        </button>
      </div>

      <div v-else-if="!filtered.length" class="empty-state">
        <h2>没有匹配的提问记录</h2>
        <p>尝试换一个关键词，或者点击「提一个新问题」直接向 AI 追问。</p>
      </div>

      <div v-else class="qa-bank-list">
        <article v-for="(entry, idx) in filtered" :key="entry.id" class="panel qa-bank-card" :data-qa-id="entry.id">
          <div class="qa-bank-card-head">
            <button class="qa-bank-title-btn" @click="toggleExpand(entry.id, idx)">
              <Icon :name="isExpanded(entry.id, idx) ? 'chevron-down' : 'chevron-right'" :size="15" />
              <span>{{ entry.question }}</span>
            </button>
            <div class="inline-actions">
              <button
                :class="entry.convertedCardId ? 'subtle-button' : 'primary'"
                :data-qa-convert="entry.id"
                @click="d.convertQaToFlashcard(entry)"
              >
                <Icon :name="entry.convertedCardId ? 'cards' : 'plus'" :size="13" />
                {{ entry.convertedCardId ? '已转卡 · 去复习' : '转为复习闪卡' }}
              </button>
              <button class="subtle-button danger-ghost" title="删除记录" @click="d.deleteQaEntry(entry.id)">
                <Icon name="trash" :size="13" />
              </button>
            </div>
          </div>

          <div class="tag-row">
            <span v-if="entry.category" class="pill">{{ entry.category }}</span>
            <span v-if="entry.modelUsed" class="pill mono">{{ entry.modelUsed }}</span>
            <span class="muted">{{ new Date(entry.askedAt).toLocaleString() }}</span>
          </div>

          <div v-if="isExpanded(entry.id, idx)" class="qa-bank-body">
            <div class="markdown qa-markdown" v-html="renderSafeMarkdown(entry.answerMarkdown)" />
            <div v-if="entry.citedCardIds.length" class="qa-cited-section">
              <span class="qa-rag-label"><Icon name="link" :size="13" /> 引用本地八股：</span>
              <div class="cited-chips">
                <template v-for="cid in entry.citedCardIds" :key="cid">
                  <button v-if="resolveCard(cid)" class="link-chip" @click="d.jumpToCard(resolveCard(cid)!)">
                    <span class="chip-cat">{{ resolveCard(cid)!.category }}</span>
                    <span class="chip-title">{{ resolveCard(cid)!.title }}</span>
                  </button>
                </template>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>
