<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import type { Card, CardPillar, DistilledCardDraft, SkillId, ThinkingEffort } from '../core'
import { useDrill, type ToolboxTab } from '../composables/useCardDrill'
import { modelPresets, pillarLabels, providerLabels, skillIds, thinkingLevels } from '../composables/uiLabels'
import Icon, { type IconName } from './Icon.vue'

const d = useDrill()
const tabs: { id: ToolboxTab; icon: IconName; label: string }[] = [
  { id: 'project', icon: 'rocket', label: '新建项目卡组' },
  { id: 'editor', icon: 'sparkles', label: '新建/编辑卡片' },
  { id: 'mianjing', icon: 'inbox', label: '面经一键转卡' },
  { id: 'xiaolin', icon: 'book-open', label: '小林 CS-Base 蒸馏' },
  { id: 'settings', icon: 'brain', label: 'Skills & CLI 设置' }
]
const notes = ref(''), chapter = ref(''), chapterText = ref(''), busy = ref(false), error = ref('')
const drafts = ref<{ draft: DistilledCardDraft; match?: Card | null; selected: boolean }[]>([])
const form = ref({ title: '', pillar: 'bagu' as CardPillar, category: '', chain: '', freq: 1, tags: '', rubric: '', answer: '', difficulty: '' as '' | 'Easy' | 'Medium' | 'Hard', lcSlug: '' })
const projectForm = ref({ name: '', subtitle: '', resumeText: '', chain: '架构与取舍', title: '', rubric: '', answer: '' })
const generatedProjectCards = ref<{ draft: DistilledCardDraft; selected: boolean }[]>([])
const skill = ref<SkillId>('interviewer-bagu'), skillText = ref('')
const tokenDraft = ref('')

const existingCategories = computed(() => [...new Set(d.cards.filter(c => c.pillar === form.value.pillar).map(c => c.category))])
const providerPresets = computed(() => modelPresets[d.store.settings.cliProvider])
const isPresetModel = computed(() => providerPresets.value.some(p => p.id === (d.store.settings.cliModel ?? '')))
const selectedModelPreset = computed({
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

watch(() => [d.modal, d.editing], () => {
  error.value = ''; drafts.value = []; generatedProjectCards.value = []
  const c = d.editing
  if (d.modal === 'editor') {
    const defaultPillar = c?.pillar ?? (d.pillar || 'bagu')
    const defaultCat = c?.category ?? (d.pillar === defaultPillar ? d.category : '')
    form.value = { title: c?.title ?? '', pillar: defaultPillar, category: defaultCat, chain: c?.chain ?? '', freq: c?.freq ?? 1, tags: c?.tags.join(', ') ?? '', rubric: c?.rubric.join('\n') ?? '', answer: c?.answer ?? '', difficulty: c?.difficulty ?? '', lcSlug: c?.lcSlug ?? '' }
  }
  if (d.modal === 'project') {
    projectForm.value = { name: '', subtitle: '', resumeText: '', chain: '架构与取舍', title: '', rubric: '', answer: '' }
  }
  if (d.modal === 'settings') {
    tokenDraft.value = d.remoteToken
  }
}, { immediate: true })
watch(() => [skill.value, d.snapshot?.skills], () => skillText.value = d.snapshot?.skills[skill.value] ?? '', { immediate: true })
async function task(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await fn() } catch (e) { error.value = String(e) } finally { busy.value = false }
}
function preview(items: DistilledCardDraft[]) { drafts.value = items.map(draft => ({ draft, match: d.matchDraft(draft), selected: true })) }
async function distill(kind: 'mianjing' | 'xiaolin') {
  await task(async () => { const input = kind === 'mianjing' ? notes.value : chapterText.value; if (!input.trim()) throw Error('请先粘贴面经或选择章节内容'); preview(await d.distill(input, kind, chapter.value || undefined)) })
}
function manual() {
  const lines = notes.value.split(/\n+/).map(l => l.trim().replace(/^[-*\d.、)\s]+/, '')).filter(Boolean)
  if (!lines.length) { error.value = '请先输入题干，每行一道题'; return }
  preview(lines.map(title => ({ title, pillar: 'bagu', category: '面经整理', tags: [], rubric: [], answer: '' })))
  error.value = '离线草稿：请补充每张新卡的得分点及答案，再保存。'
}
function updatePoints(item: { draft: DistilledCardDraft }, event: Event) { item.draft.rubric = (event.target as HTMLTextAreaElement).value.split('\n').map(p => p.trim()).filter(Boolean) }
async function apply() {
  await task(async () => {
    const selected = drafts.value.filter(x => x.selected)
    if (!selected.length) throw Error('请至少选择一项')
    if (selected.some(x => !x.match && (!x.draft.title.trim() || !x.draft.rubric.length || !x.draft.answer.trim()))) throw Error('请补全新卡题干、得分点和答案')
    await d.applyDrafts(selected); drafts.value = []; d.modal = null
  })
}
async function chooseXiaolin() { await task(async () => { const path = await d.bridge.pickXiaolinDirectory(); if (path) { d.store.settings.xiaolinDir = path; await d.persist(); await d.refresh() } }) }
async function cloneXiaolin() { await task(async () => { const r = await d.bridge.syncXiaolinRepo(d.store.settings.xiaolinDir); if (!r.ok) throw Error(r.message); if (r.path) d.store.settings.xiaolinDir = r.path; await d.persist(); await d.refresh(); d.notify(r.message) }) }
async function readChapter() { await task(async () => { if (chapter.value) chapterText.value = await d.bridge.readXiaolinFile(chapter.value) }) }
async function saveCard() {
  await task(async () => {
    const f = form.value, rubric = f.rubric.split('\n').map(x => x.trim()).filter(Boolean)
    if (!f.title.trim() || !f.category.trim() || !rubric.length || !f.answer.trim()) throw Error('题干、分类、得分点和答案不能为空')
    await d.saveDraft({ title: f.title.trim(), pillar: f.pillar, category: f.category.trim(), chain: f.chain.trim() || undefined, freq: Math.max(1, Math.round(f.freq) || 1), tags: f.tags.split(/[,，]/).map(t => t.trim()).filter(Boolean), rubric, answer: f.answer, difficulty: f.pillar === 'leetcode' ? f.difficulty || undefined : undefined, lcSlug: f.pillar === 'leetcode' ? f.lcSlug.trim() || undefined : undefined }, d.editing ?? undefined)
    d.notify('卡片已保存'); d.modal = null
  })
}
async function generateFromResume() {
  await task(async () => {
    const pf = projectForm.value
    if (!pf.name.trim() || !pf.resumeText.trim()) throw Error('请先填写项目名称并粘贴简历项目描述')
    const cards = await d.generateProjectCardsFromResume(pf.name, pf.subtitle, pf.resumeText)
    generatedProjectCards.value = cards.map(draft => ({ draft, selected: true }))
  })
}
async function applyGeneratedProject() {
  await task(async () => {
    const chosen = generatedProjectCards.value.filter(x => x.selected).map(x => x.draft)
    if (!chosen.length) throw Error('请至少保留 1 张项目深挖卡片')
    await d.createProjectDeckWithCards(projectForm.value.name, projectForm.value.subtitle, chosen)
    generatedProjectCards.value = []
    d.modal = null
  })
}
async function saveProject() {
  await task(async () => {
    const pf = projectForm.value
    const rubric = pf.rubric.split('\n').map(x => x.trim()).filter(Boolean)
    if (!pf.name.trim() || !pf.title.trim() || !rubric.length || !pf.answer.trim()) throw Error('项目名、首张深挖题干、得分点和答案不能为空')
    await d.createProjectDeck({ name: pf.name, subtitle: pf.subtitle, chain: pf.chain, title: pf.title, rubric, answer: pf.answer })
    d.modal = null
  })
}
async function pickDeck() { await task(async () => { const path = await d.bridge.pickDeckDirectory(); if (path) { const next = await d.bridge.loadProgress(); next.settings.deckDir = path; Object.assign(d.store, next); await d.refresh(); d.startRound(); d.notify('已切换题库') } }) }
async function saveSkill() { await task(async () => { await d.bridge.saveSkill(skill.value, skillText.value); await d.refresh(); d.notify('Skill 已保存') }) }
async function importFile(event: Event) { const file = (event.target as HTMLInputElement).files?.[0]; if (file && window.confirm('恢复备份将覆盖当前复习进度与设置，确定继续？')) await task(() => d.restore(file)) }
function key(e: KeyboardEvent) { if (e.key === 'Escape' && !busy.value) d.modal = null }
onMounted(() => window.addEventListener('keydown', key)); onUnmounted(() => window.removeEventListener('keydown', key))
</script>

<template>
  <Teleport to="body">
    <div v-if="d.modal" class="modal-backdrop" @click.self="!busy && (d.modal = null)">
      <section class="toolbox-modal" :data-theme="d.store.settings.theme" :style="{ fontSize: d.store.settings.fontScale + '%' }" role="dialog" aria-modal="true" aria-label="CLI / 导入 / 设置">
        <div class="modal-header">
          <div><span class="eyebrow">本地工作流</span><h2>题库工具箱</h2></div>
          <button class="close-button" :disabled="busy" aria-label="关闭" @click="d.modal = null"><Icon name="x" :size="18" /></button>
        </div>
        <div class="modal-tabs">
          <button v-for="t in tabs" :key="t.id" :class="{ selected: d.modal === t.id }" :disabled="busy" @click="d.openToolbox(t.id)">
            <Icon :name="t.icon" :size="14" /> {{ t.label }}
          </button>
        </div>
        <div class="modal-body scroll-area">
          <template v-if="d.modal === 'project'">
            <h3>新建独立简历项目卡组</h3>
            <p class="muted">每个项目拥有独立的 Markdown 文件、统计计数与复习队列，与其他项目及八股/算法完全隔离。</p>
            <div class="form-grid">
              <label>项目名称<input v-model="projectForm.name" data-testid="project-name-input" placeholder="例如 OrderWeave / 秒杀交易引擎" /></label>
              <label>一句话简介<input v-model="projectForm.subtitle" data-testid="project-subtitle-input" placeholder="例如 分布式订单与库存一致性实践" /></label>
            </div>

            <!-- 方式一：贴一段简历描述，AI 一键吐出 5~8 张带追问链的项目深挖卡 -->
            <div class="resume-gen-box">
              <label class="field-label">方式 A · 粘贴简历项目描述，AI 一键生成 5–8 张深挖追问链卡组
                <textarea v-model="projectForm.resumeText" data-testid="project-resume-input" rows="4" placeholder="直接复制简历里这个项目的 3–6 行描述（技术栈、负责模块、压测指标、踩过的坑）…" />
              </label>
              <button class="primary" :disabled="busy" data-testid="generate-project-btn" @click="generateFromResume">
                <Icon name="sparkles" :size="14" /> AI 一键生成项目深挖卡组
              </button>
              <div v-if="generatedProjectCards.length" class="draft-list">
                <h3>已生成 {{ generatedProjectCards.filter(x => x.selected).length }} 张项目深挖卡（可勾选微调）</h3>
                <article v-for="(item, idx) in generatedProjectCards" :key="idx" class="panel form-panel">
                  <label class="check-label"><input type="checkbox" v-model="item.selected" /><strong>{{ item.draft.title }}</strong><span v-if="item.draft.chain" class="pill">{{ item.draft.chain }}</span></label>
                  <label class="field-label">原子得分点<textarea :value="item.draft.rubric.join('\n')" rows="3" @change="updatePoints(item, $event)" /></label>
                </article>
                <button class="primary" data-testid="apply-generated-project-btn" :disabled="busy" @click="applyGeneratedProject">
                  <Icon name="rocket" :size="14" /> 确认创建独立项目并进入刷卡
                </button>
              </div>
            </div>

            <!-- 方式二：离线手动创建首张深挖卡 -->
            <h3>方式 B · 离线手动录入首张深挖卡</h3>
            <label class="field-label">首条追问链<input v-model="projectForm.chain" placeholder="例如 架构与取舍 / 高并发保障" /></label>
            <label class="field-label">首张深挖题干<input v-model="projectForm.title" data-testid="project-title-input" placeholder="例如 这个项目的核心架构演进与技术选型取舍是什么？" /></label>
            <label class="field-label">原子得分点（每行一条）<textarea v-model="projectForm.rubric" data-testid="project-rubric-input" rows="3" placeholder="背景与核心瓶颈&#10;关键架构选型及对比备选方案&#10;量化压测或线上指标结果" /></label>
            <label class="field-label">完整答案（Markdown）<textarea v-model="projectForm.answer" data-testid="project-answer-input" rows="3" placeholder="按 STAR / 方案权衡 / 量化收益写出清晰结构…" /></label>
            <button class="primary" data-testid="create-project-submit" :disabled="busy" @click="saveProject"><Icon name="rocket" :size="14" /> 创建项目并进入刷卡</button>
          </template>
          <template v-else-if="d.modal === 'mianjing'">
            <h3>从面经沉淀高频题</h3>
            <p class="muted">粘贴面试复盘，自动查找相似卡片。确认后命中题频次 +1，新题写入 Markdown。</p>
            <textarea v-model="notes" rows="8" placeholder="粘贴面经，或手动输入题干（一行一题）…" />
            <div class="inline-actions">
              <button class="primary" :disabled="busy" @click="distill('mianjing')"><Icon name="sparkles" :size="14" /> CLI 蒸馏预览</button>
              <button :disabled="busy" @click="manual">离线手动整理</button>
            </div>
          </template>
          <template v-else-if="d.modal === 'xiaolin'">
            <h3>小林 CS-Base 章节蒸馏</h3>
            <p class="muted">{{ d.store.settings.xiaolinDir || '尚未关联章节目录' }} · 也可以直接粘贴 Markdown。</p>
            <div class="inline-actions">
              <button :disabled="busy" @click="chooseXiaolin">选择本地目录</button>
              <button :disabled="busy" @click="cloneXiaolin">克隆 CS-Base</button>
            </div>
            <label class="field-label">选择章节<select v-model="chapter" @change="readChapter"><option value="">手动粘贴章节</option><option v-for="c in d.snapshot?.xiaolinChapters" :key="c" :value="c">{{ c }}</option></select></label>
            <textarea v-model="chapterText" rows="8" placeholder="粘贴当前章节 Markdown 内容…" />
            <button class="primary" :disabled="busy" @click="distill('xiaolin')"><Icon name="sparkles" :size="14" /> 章节蒸馏预览</button>
          </template>
          <template v-if="d.modal === 'mianjing' || d.modal === 'xiaolin'">
            <div v-if="drafts.length" class="draft-list">
              <h3>确认转卡结果 · {{ drafts.filter(i => i.selected).length }} 项待保存</h3>
              <article v-for="(item, i) in drafts" :key="i" class="panel form-panel">
                <label class="check-label"><input type="checkbox" v-model="item.selected" /><strong>{{ item.draft.title }}</strong></label>
                <p v-if="item.match" class="text-mastered">相似题：{{ item.match.title }} · freq {{ item.match.freq }} → {{ item.match.freq + 1 }}</p>
                <template v-else>
                  <div class="form-grid">
                    <label>板块<select v-model="item.draft.pillar"><option v-for="(l, id) in pillarLabels" :key="id" :value="id">{{ l }}</option></select></label>
                    <label>分类/项目<input v-model="item.draft.category" /></label>
                  </div>
                  <label class="field-label">题干<input v-model="item.draft.title" /></label>
                  <label class="field-label">得分点<textarea :value="item.draft.rubric.join('\n')" @change="updatePoints(item, $event)" rows="3" /></label>
                  <label class="field-label">完整答案<textarea v-model="item.draft.answer" rows="3" /></label>
                </template>
              </article>
              <button class="primary" :disabled="busy" @click="apply">确认写入题库</button>
            </div>
          </template>
          <template v-else-if="d.modal === 'editor'">
            <h3>{{ d.editing ? '编辑卡片 ' + d.editing.id : '新建 Markdown 卡片' }}</h3>
            <label class="field-label">题干 <input v-model="form.title" placeholder="请输入问题" /></label>
            <div class="form-grid">
              <label>板块<select v-model="form.pillar" :disabled="!!d.editing"><option v-for="(l, id) in pillarLabels" :key="id" :value="id">{{ l }}</option></select></label>
              <label>{{ form.pillar === 'project' ? '所属项目' : form.pillar === 'leetcode' ? '算法题型' : '八股章节' }}
                <input v-model="form.category" :disabled="!!d.editing" list="card-category-suggestions" :placeholder="form.pillar === 'project' ? '例如 CutSieve' : '例如 1.2 MySQL'" />
                <datalist id="card-category-suggestions"><option v-for="cat in existingCategories" :key="cat" :value="cat" /></datalist>
              </label>
              <label>追问链<input v-model="form.chain" /></label>
              <label>频次<input type="number" min="1" v-model.number="form.freq" /></label>
            </div>
            <div v-if="form.pillar === 'leetcode'" class="form-grid">
              <label>难度<select v-model="form.difficulty"><option value="">无</option><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
              <label>力扣 slug<input v-model="form.lcSlug" /></label>
            </div>
            <label class="field-label">标签（逗号分隔）<input v-model="form.tags" /></label>
            <label class="field-label">原子得分点（每行一条）<textarea v-model="form.rubric" rows="5" /></label>
            <label class="field-label">完整答案（Markdown）<textarea v-model="form.answer" rows="6" /></label>
            <button class="primary" :disabled="busy" @click="saveCard">保存卡片</button>
          </template>
          <template v-else-if="d.modal === 'settings'">
            <h3>本地 CLI 考官</h3>
            <div class="cli-settings">
              <label v-for="provider in ['agy', 'codex', 'gemini'] as const" :key="provider" class="check-label">
                <input type="radio" :value="provider" v-model="d.store.settings.cliProvider" @change="d.setCliModel(''); d.persist(); d.pingResult = null" />
                {{ providerLabels[provider] }}
                <span :class="['pill', d.availability[provider] ? 'text-mastered' : 'muted']">{{ d.availability[provider] ? '✓ 已安装' : '未检测到' }}</span>
              </label>
              <button @click="task(async () => { d.availability = await d.bridge.checkCliStatus() })">重新检测</button>
              <button class="primary" :disabled="d.pingBusy" data-testid="ping-cli-btn" @click="d.testCliConnection()">
                <Icon name="activity" :size="14" /> {{ d.pingBusy ? '测试中…' : '测试连接 (Ping)' }}
              </button>
            </div>
            <div class="model-picker-grid">
              <label class="field-label">
                <span>模型选择（<code>{{ d.store.settings.cliProvider === 'agy' ? '--model' : '-m' }}</code>，预设或自定义）</span>
                <select v-model="selectedModelPreset" data-testid="cli-model-select">
                  <option v-for="m in providerPresets" :key="m.id" :value="m.id">{{ m.label }}</option>
                  <option value="__custom__">自定义模型 ID…</option>
                </select>
              </label>
              <label class="field-label">
                <span>自定义模型名称（留空则走 CLI 默认）</span>
                <input
                  :value="d.store.settings.cliModel ?? ''"
                  data-testid="cli-model-input"
                  :placeholder="d.store.settings.cliProvider === 'agy' ? '例如 Gemini 4 Hydrogen / Gemini 4 Neon / Claude Sonnet 5.5' : '例如 gpt-5.4 / gemini-2.5-pro'"
                  @change="d.setCliModel(($event.target as HTMLInputElement).value)"
                />
              </label>
              <label class="field-label">
                <span>思考难度（<code>--effort</code> / Reasoning Effort）</span>
                <select v-model="selectedThinking" data-testid="cli-thinking-select">
                  <option v-for="t in thinkingLevels" :key="t.id" :value="t.id">{{ t.label }}</option>
                </select>
              </label>
            </div>
            <p v-if="d.pingResult" :class="d.pingResult.ok ? 'notice' : 'error-message'" data-testid="ping-cli-result">{{ d.pingResult.message }}</p>
            <p class="notice">推荐首选 <strong>Antigravity CLI (<code>agy</code>)</strong>：原生支持 <code>Gemini 4 Hydrogen / Neon / Carbon</code>、<code>Orchestrator</code>、<code>Claude 5.5</code> 与 <code>--effort</code> 思考强度，且支持手机/桌面直接语音口述判分。Windows 一键安装：PowerShell 运行 <code>irm https://antigravity.google/cli/install.ps1 | iex</code> 后执行一次 <code>agy</code> 登录。</p>
            <h3>题库与备份</h3>
            <p class="muted">{{ d.snapshot?.deckDirLabel }} · {{ d.availability.mode }}</p>
            <div class="inline-actions">
              <button :disabled="!d.bridge.isDesktop || busy" @click="pickDeck">选择本地题库目录</button>
              <button @click="d.backup">导出 JSON 备份</button>
              <label class="file-button">导入 JSON 备份 <input type="file" accept=".json,application/json" @change="importFile" /></label>
            </div>
            <h3><Icon name="smartphone" :size="15" /> 电脑 ↔ 手机 App 联动</h3>
            <div v-if="d.isRemote" class="mobile-sync-box">
              <div class="inline-actions">
                <span :class="['pill', d.remoteOnline ? 'text-mastered' : 'text-fuzzy']">
                  {{ d.remoteOnline ? '✓ 已连接电脑端实时同步' : '离线缓存模式（重连后自动合并进度）' }}
                </span>
                <button class="primary" :disabled="d.syncing" @click="d.syncNow(false)">
                  <Icon name="refresh" :size="13" /> {{ d.syncing ? '同步中…' : '立即双向同步' }}
                </button>
              </div>
              <div class="inline-actions" style="width:100%;">
                <input v-model="tokenDraft" placeholder="输入电脑端 6 位配对码" style="flex:1; min-width:140px;" />
                <button @click="d.updateRemoteToken(tokenDraft)">更新配对码</button>
              </div>
            </div>
            <p v-else class="notice">双击电脑桌面的 <strong>「启动 CardDrill 手机联动」</strong> 快捷方式，手机扫码即可下载 APK 或浏览器直连，与本机共享同一份题库/进度并远程调用本机 Antigravity (agy) / Codex CLI。</p>
            <h3>面试官 & 教练 Skills 编辑器</h3>
            <select v-model="skill"><option v-for="s in skillIds" :key="s" :value="s">{{ s }}.md</option></select>
            <textarea v-model="skillText" rows="13" class="code-editor" />
            <button class="primary" :disabled="busy" @click="saveSkill">保存 Skill</button>
          </template>
          <p v-if="busy" class="notice" role="status">正在处理，请稍候…</p>
          <p v-if="error" role="alert" class="error-message">{{ error }}</p>
        </div>
      </section>
    </div>
  </Teleport>
</template>
