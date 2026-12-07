import { computed, inject, reactive, ref, watch, type InjectionKey } from 'vue'
import {
  type Card, type CardPillar, type CardProgress, type MasteryStatus, type RubricMark, type RoundPreset,
  type ProgressStore, type DeckSnapshot, type CliAvailability, type CliJudgeResult, type DistilledCardDraft,
  type ForgettingDiagnosis, type SkillId, type ThemeId, type LeetCodeAcMode, type StuckTag,
  type DailyPlan, type DailyPlanQuotas, type RecordedWav,
  type TutorLesson, type QaBankEntry, type ThinkingEffort,
  parseDeckFiles, createInitialProgress, previewReviewOutcome, applyReviewOutcome, buildReviewRound,
  searchCards, retrieveRelevantCards, buildJudgePrompt, parseJudgeResponse, buildDistillPrompt, buildMianjingPrompt,
  buildProjectFromResumePrompt, formatCliError, buildTutorPrompt, parseTutorResponse, buildQaPrompt, parseQaResponse,
  parseDistillResponse, buildDiagnosePrompt, parseDiagnoseResponse, buildDailyPlanPrompt, parseDailyPlanResponse,
  computeDeckStats, findSimilarCard, appendCardToMarkdown, bumpCardFreqInMarkdown, serializeCardToMarkdown,
  buildCramCards, buildMockInterviewRound, computeWeightedScore,
  DEFAULT_DAILY_QUOTAS, buildDailyPlan, getLearningStage, isCardReviewedToday, resolveKnowledgeLinks
} from '../core'
import { getPlatformBridge, createDefaultProgressStore, exportBackupJson, importBackupJson, RemoteBridge, getRemotePairingToken, setRemotePairingToken, getRemoteBaseUrl, setRemoteBaseUrl, parsePairingInput } from '../bridge'
import { localDay, pillarLabels, providerLabels } from './uiLabels'

export type View = 'plan' | 'qa' | 'review' | 'all' | 'queue' | 'wrong' | 'cram' | 'mock' | 'stats'
export type ToolboxTab = 'mianjing' | 'xiaolin' | 'editor' | 'project' | 'settings'

interface JumpFrame {
  cardId: string
  title: string
  roundCards: Card[]
  currentIndex: number
  completedInRound: string[]
  roundPreset: RoundPreset
  activePlanBlockId: string | null
  pillar: CardPillar | ''
  category: string
  chain: string
}

interface UndoSnapshot {
  cardId: string
  cardTitle: string
  prevProgress?: CardProgress
  day: string
  prevDayCount?: number
  prevIndex: number
  prevCompleted: string[]
  prevRoundCards: Card[]
  prevView: View
}

export function useCardDrill() {
  const bridge = getPlatformBridge()
  const snapshot = ref<DeckSnapshot | null>(null)
  const store = ref<ProgressStore>(createDefaultProgressStore())
  const availability = ref<CliAvailability>({ agy: false, gemini: false, codex: false, mode: 'web-dev' })
  const cards = ref<Card[]>([])
  const loading = ref(true)
  const view = ref<View>('review')
  const query = ref('')
  const mastery = ref<MasteryStatus | ''>('')
  const highFreqOnly = ref(false)
  const starredOnly = ref(false)
  // Default focus on 八股基础 so 八股 / LeetCode / 项目 never mix by accident
  const pillar = ref<CardPillar | ''>('bagu')
  const category = ref('')
  const chain = ref('')
  const roundPreset = ref<RoundPreset>('due_and_wrong')
  const roundCards = ref<Card[]>([])
  const currentIndex = ref(0)
  const completedInRound = ref<string[]>([])
  const activePlanBlockId = ref<string | null>(null)
  const jumpStack = ref<JumpFrame[]>([])
  const lastUndo = ref<UndoSnapshot | null>(null)
  const marks = ref<RubricMark[]>([])
  const answer = ref('')
  const code = ref('')
  const recordedAudio = ref<RecordedWav | null>(null)
  const aiMode = ref(false)
  const showRubric = ref(false)
  const showAnswer = ref(false)
  const lcAc = ref<LeetCodeAcMode>('independent')
  const lcMinutes = ref<number | undefined>()
  const lcTags = ref<StuckTag[]>([])
  const judge = ref<CliJudgeResult | null>(null)
  const judgedBy = ref<'agy' | 'gemini' | 'codex' | null>(null)
  const judging = ref(false)
  const judgeError = ref('')
  const modal = ref<ToolboxTab | null>(null)
  const editing = ref<Card | null>(null)
  const toast = ref('')
  const toastCanUndo = ref(false)
  let toastTimeout: ReturnType<typeof setTimeout>
  let saveTail = Promise.resolve()
  const diagnosis = ref<ForgettingDiagnosis | null>(null)
  const diagnosing = ref(false)
  const diagnosisError = ref('')
  const adaptingPlan = ref(false)
  const planError = ref('')
  const pingBusy = ref(false)
  const pingResult = ref<{ ok: boolean; message: string } | null>(null)
  const tutorOpen = ref(false)
  const tutorLoading = ref(false)
  const tutorLesson = ref<TutorLesson | null>(null)
  const tutorError = ref('')
  const tutorCheckOpen = ref(false)
  const qaOpen = ref(false)
  const qaQuestion = ref('')
  const qaUseActiveCard = ref(true)
  const qaBusy = ref(false)
  const qaError = ref('')
  const qaActiveEntry = ref<QaBankEntry | null>(null)
  const mobileNavOpen = ref(false)
  const mobileQueueOpen = ref(false)
  const mobileMoreOpen = ref(false)
  const mobileConnectOpen = ref(false)
  const isRemote = bridge instanceof RemoteBridge
  const remoteOnline = ref(false)
  const remoteBaseUrl = ref(getRemoteBaseUrl())
  const remoteToken = ref(getRemotePairingToken())
  const syncing = ref(false)
  const mockResults = ref<{ card: Card; marks: RubricMark[]; lcAc: LeetCodeAcMode; lcMinutes?: number; stuckTags: StuckTag[]; score: ReturnType<typeof computeWeightedScore>; followUpAnswer?: string }[]>([])
  const followUpAnswer = ref('')
  const mockActive = ref(false)
  const mockFinished = ref(false)
  const mockSaved = ref(false)
  const mockStartedAt = ref(0)

  function notify(message: string, opts?: { undoable?: boolean; durationMs?: number }) {
    toast.value = message
    toastCanUndo.value = Boolean(opts?.undoable)
    clearTimeout(toastTimeout)
    toastTimeout = setTimeout(() => { toast.value = ''; toastCanUndo.value = false }, opts?.durationMs ?? (opts?.undoable ? 8000 : 4000))
  }
  function closeMobileOverlays() {
    mobileNavOpen.value = false
    mobileQueueOpen.value = false
    mobileMoreOpen.value = false
    mobileConnectOpen.value = false
  }
  function persist() {
    store.value.updatedAt = new Date().toISOString()
    const data = JSON.parse(JSON.stringify(store.value)) as ProgressStore
    saveTail = saveTail.catch(() => {}).then(async () => {
      await bridge.saveProgress(data)
      if (bridge instanceof RemoteBridge) remoteOnline.value = bridge.online
    })
    return saveTail.catch(e => notify('保存失败：' + String(e)))
  }
  const progressFor = (card: Card) => store.value.cards[card.id] ?? createInitialProgress(card)
  const stageFor = (card: Card) => getLearningStage(store.value.cards[card.id])
  const stats = computed(() => computeDeckStats(cards.value, store.value.cards, store.value.dailyActivity, localDay()))

  const showOnboarding = computed(() =>
    !store.value.settings.onboardingDismissed &&
    Object.values(store.value.cards).every(c => !c.history.length)
  )
  function dismissOnboarding() {
    store.value.settings.onboardingDismissed = true
    void persist()
  }

  function countCards(list: Card[]) {
    const c = { total: list.length, wrong: 0, fuzzy: 0, mastered: 0, unseen: 0, due: 0, wrongBook: 0, starred: 0 }
    for (const card of list) {
      const p = progressFor(card)
      c[p.status]++
      if (!p.dueAt || p.dueAt <= localDay()) c.due++
      if (p.inWrongBook) c.wrongBook++
      if (p.starred) c.starred++
    }
    return c
  }

  const scopedCards = computed(() => cards.value.filter(card =>
    (!pillar.value || card.pillar === pillar.value) &&
    (!category.value || card.category === category.value) &&
    (!chain.value || card.chain === chain.value)
  ))

  const scopeLabel = computed(() => {
    if (!pillar.value) return '全部题库'
    const base = pillarLabels[pillar.value]
    if (chain.value && category.value) return `${category.value} · ${chain.value}`
    if (category.value) return pillar.value === 'project' ? `项目 · ${category.value}` : `${base} · ${category.value}`
    return base
  })

  const pillarTotals = computed(() => ({
    bagu: cards.value.filter(c => c.pillar === 'bagu').length,
    leetcode: cards.value.filter(c => c.pillar === 'leetcode').length,
    project: cards.value.filter(c => c.pillar === 'project').length
  }))

  const counts = computed(() => countCards(scopedCards.value))
  const allCounts = computed(() => countCards(cards.value))

  const categoriesInPillar = computed(() => {
    if (!pillar.value) return []
    const list = cards.value.filter(c => c.pillar === pillar.value)
    return [...new Set(list.map(c => c.category))].map(name => ({
      name,
      count: list.filter(c => c.category === name).length
    }))
  })

  const baguChapters = computed(() => [...new Set(cards.value.filter(c => c.pillar === 'bagu').map(c => c.category))])

  const filteredCards = computed(() => searchCards(scopedCards.value, query.value).filter(card =>
    (!mastery.value || progressFor(card).status === mastery.value) &&
    (!highFreqOnly.value || card.freq >= 2) &&
    (!starredOnly.value || Boolean(store.value.cards[card.id]?.starred))
  ))

  const currentCard = computed(() => roundCards.value[currentIndex.value])
  const currentLinks = computed(() => currentCard.value ? resolveKnowledgeLinks(currentCard.value, cards.value, store.value.cards) : { prereqs: [], dependents: [], related: [] })
  const qaBank = computed(() => store.value.qaBank ?? [])
  const qaRetrievedPreview = computed(() => {
    const q = qaQuestion.value.trim()
    const activeId = qaUseActiveCard.value ? currentCard.value?.id : undefined
    if (!q && !activeId) return []
    return retrieveRelevantCards(cards.value, q, { activeCardId: activeId, limit: 4 })
  })

  const dailyQuotas = computed<DailyPlanQuotas>(() => ({
    ...DEFAULT_DAILY_QUOTAS,
    ...(store.value.settings.dailyQuotas ?? {})
  }))

  const dailyPlan = computed<DailyPlan>(() => {
    const today = localDay()
    const cached = store.value.dailyPlan
    if (cached && cached.date === today && cached.blocks.length) return cached
    return buildDailyPlan(cards.value, store.value.cards, today, dailyQuotas.value)
  })

  const dailyPlanSummary = computed(() => {
    const today = localDay()
    const byId = new Map(cards.value.map(c => [c.id, c]))
    const blocks = dailyPlan.value.blocks.map(block => {
      const items = block.cardIds.map(id => byId.get(id)).filter((c): c is Card => !!c).map(card => ({
        card,
        done: isCardReviewedToday(store.value.cards[card.id], today),
        stage: getLearningStage(store.value.cards[card.id]),
        unmetPrereqs: (card.prereqs ?? []).filter(pid => {
          const st = store.value.cards[pid]?.status ?? 'unseen'
          return st === 'unseen' || st === 'wrong'
        }).length
      }))
      const done = items.filter(i => i.done).length
      return { ...block, items, done, total: items.length }
    }).filter(b => b.total > 0)
    const done = blocks.reduce((s, b) => s + b.done, 0)
    const total = blocks.reduce((s, b) => s + b.total, 0)
    const nextBlock = blocks.find(b => b.done < b.total) ?? null
    return { blocks, done, total, nextBlock, allDone: total > 0 && done >= total }
  })

  const outcomeInput = computed(() => ({
    marks: marks.value, mode: judgedBy.value === 'agy' ? 'agy_cli' as const : judgedBy.value === 'gemini' ? 'gemini_cli' as const : judgedBy.value === 'codex' ? 'codex_cli' as const : 'manual' as const,
    lcAc: lcAc.value, lcMinutes: lcMinutes.value, stuckTags: lcTags.value, lastCode: code.value
  }))
  const preview = computed(() => currentCard.value ? previewReviewOutcome(currentCard.value, progressFor(currentCard.value), marks.value, localDay(), outcomeInput.value) : null)
  const cramCards = computed(() => {
    const selected = buildCramCards(cards.value, store.value.cards, localDay())
    const extras = cards.value.filter(c => !selected.some(s => s.id === c.id) && (Boolean(store.value.cards[c.id]?.starred) || progressFor(c).rubricMissCounts.some(n => n >= 2)))
    return [...selected, ...extras]
  })

  function ensureTodayPlan(save = false) {
    const today = localDay()
    if (!cards.value.length) return
    if (store.value.dailyPlan?.date !== today) {
      store.value.dailyPlan = buildDailyPlan(cards.value, store.value.cards, today, dailyQuotas.value)
      if (save) void persist()
    }
  }

  function updateDailyQuotas(next: Partial<DailyPlanQuotas>, skipAutoAdapt = true) {
    const merged: DailyPlanQuotas = { ...dailyQuotas.value, ...next }
    store.value.settings.dailyQuotas = merged
    store.value.dailyPlan = buildDailyPlan(cards.value, store.value.cards, localDay(), merged, { skipAutoAdapt })
    void persist()
  }

  function refreshDailyPlan(autoAdapt = true) {
    store.value.dailyPlan = buildDailyPlan(cards.value, store.value.cards, localDay(), dailyQuotas.value, { skipAutoAdapt: !autoAdapt })
    void persist()
    notify('今日计划已按最新掌握进度重新编排')
  }

  function startPlanBlock(blockId?: string) {
    const target = blockId
      ? dailyPlanSummary.value.blocks.find(b => b.id === blockId)
      : dailyPlanSummary.value.nextBlock ?? dailyPlanSummary.value.blocks[0]
    if (!target) { notify('今日计划暂无可练习任务'); return }
    const remaining = target.items.filter(i => !i.done).map(i => i.card)
    const picked = remaining.length ? remaining : target.items.map(i => i.card)
    jumpStack.value = []
    activePlanBlockId.value = target.id
    pillar.value = target.pillar
    category.value = ''
    chain.value = ''
    view.value = 'review'
    startRound('custom', picked)
  }

  async function adaptDailyPlanWithAi() {
    if (adaptingPlan.value) return
    adaptingPlan.value = true
    planError.value = ''
    const today = localDay()
    try {
      const chapters = baguChapters.value.map(cat => {
        const list = cards.value.filter(c => c.pillar === 'bagu' && c.category === cat)
        const c = countCards(list)
        return { category: cat, total: c.total, mastered: c.mastered, wrong: c.wrong, fuzzy: c.fuzzy, unseen: c.unseen, due: c.due }
      })
      const context = {
        today,
        currentQuotas: dailyQuotas.value,
        currentFocusCategory: dailyQuotas.value.focusCategory || null,
        overallStats: {
          total: stats.value.total,
          mastered: stats.value.mastered,
          wrong: stats.value.wrong,
          fuzzy: stats.value.fuzzy,
          overdueBagu: countCards(cards.value.filter(c => c.pillar === 'bagu')).due - countCards(cards.value.filter(c => c.pillar === 'bagu')).unseen
        },
        chapters,
        topForgotten: stats.value.topForgottenPoints.slice(0, 10).map(p => ({ cardId: p.cardId, title: p.cardTitle, missCount: p.missCount }))
      }
      const provider = store.value.settings.cliProvider
      const raw = await runPrompt(buildDailyPlanPrompt(snapshot.value?.skills['plan-daily'] ?? '', context))
      const adapted = parseDailyPlanResponse(raw)
      const validFocus = adapted.focusCategory && baguChapters.value.includes(adapted.focusCategory) ? adapted.focusCategory : dailyQuotas.value.focusCategory
      const validIds = new Set(cards.value.map(c => c.id))
      adapted.focusCategory = validFocus
      adapted.priorityCardIds = adapted.priorityCardIds.filter(id => validIds.has(id))
      store.value.settings.dailyQuotas = { ...adapted.adjustedQuotas, focusCategory: validFocus }
      store.value.dailyPlan = buildDailyPlan(cards.value, store.value.cards, today, store.value.settings.dailyQuotas, { aiAdaptation: adapted, adaptedBy: provider })
      await persist()
      notify(`已由 ${providerLabels[provider]} 自适应更新今日计划`)
    } catch (e) {
      planError.value = String(e)
    } finally {
      adaptingPlan.value = false
    }
  }

  function clearRecordedAudio() {
    if (recordedAudio.value?.blobUrl) {
      try { URL.revokeObjectURL(recordedAudio.value.blobUrl) } catch {}
    }
    recordedAudio.value = null
  }
  function setRecordedAudio(wav: RecordedWav | null) {
    clearRecordedAudio()
    recordedAudio.value = wav
  }

  function toggleStar(card: Card) {
    const existing = store.value.cards[card.id] ?? createInitialProgress(card)
    const nextStar = !existing.starred
    store.value.cards[card.id] = { ...existing, starred: nextStar }
    void persist()
    notify(nextStar ? '已收藏到重点星标 ★' : '已取消星标')
  }

  function setCardNote(card: Card, text: string) {
    const existing = store.value.cards[card.id] ?? createInitialProgress(card)
    const cleaned = text.trim()
    store.value.cards[card.id] = { ...existing, note: cleaned || undefined }
    void persist()
  }

  function clearFilters(resetScope = false) {
    query.value = ''; mastery.value = ''; highFreqOnly.value = false; starredOnly.value = false
    if (resetScope) { pillar.value = ''; category.value = ''; chain.value = '' }
  }
  function resetDraft() {
    clearRecordedAudio()
    marks.value = currentCard.value?.rubric.map(() => 'missed') ?? []
    answer.value = ''; code.value = ''; followUpAnswer.value = ''; showRubric.value = false; showAnswer.value = false
    lcAc.value = 'independent'; lcMinutes.value = undefined; lcTags.value = []
    judge.value = null; judgedBy.value = null; judgeError.value = ''
    tutorOpen.value = false; tutorLesson.value = null; tutorError.value = ''; tutorCheckOpen.value = false
  }

  function startRound(preset: RoundPreset = 'due_and_wrong', custom?: Card[]) {
    const previousRound = roundCards.value
    roundPreset.value = preset
    if (preset !== 'custom') activePlanBlockId.value = null
    if (custom) {
      roundCards.value = custom
    } else if (preset === 'custom') {
      roundCards.value = previousRound
    } else {
      const crossPillar = preset === 'balanced' || preset === 'bagu_only' || preset === 'leetcode_only' || preset === 'project_only'
      const pool = crossPillar ? cards.value : filteredCards.value
      const built = buildReviewRound(pool, store.value.cards, preset, {
        size: store.value.settings.roundSize,
        todayIso: localDay()
      })
      roundCards.value = built.length || preset === 'wrong_book' || preset === 'forgetting_clear'
        ? built
        : buildReviewRound(pool, store.value.cards, 'chapter_order', { todayIso: localDay() }).slice(0, store.value.settings.roundSize)
    }
    currentIndex.value = 0
    completedInRound.value = []
    resetDraft()
  }

  function selectView(next: View) {
    closeMobileOverlays()
    if (next === view.value) {
      if (next === 'all') clearFilters(true)
      return
    }
    if (mockActive.value && next !== 'mock') finishMock()
    jumpStack.value = []
    view.value = next
    if (next === 'plan') {
      ensureTodayPlan(false)
      return
    }
    if (next === 'review' || next === 'queue' || next === 'wrong') {
      clearFilters(false)
      if (!pillar.value && next === 'review') pillar.value = 'bagu'
      startRound(next === 'wrong' ? 'wrong_book' : 'due_and_wrong')
    }
  }

  function selectGroup(p: CardPillar | '', c = '', ch = '', mode: 'review' | 'all' = 'review') {
    closeMobileOverlays()
    if (mockActive.value) finishMock()
    jumpStack.value = []
    activePlanBlockId.value = null
    query.value = ''; mastery.value = ''
    pillar.value = p; category.value = c; chain.value = ch
    if (mode === 'all') {
      view.value = 'all'
      return
    }
    view.value = 'review'
    const preset: RoundPreset = ch ? 'chain' : c ? 'chapter_order' : 'due_and_wrong'
    startRound(preset)
  }

  function practiceFiltered(order: 'chapter_order' | 'due_and_wrong' = 'chapter_order') {
    if (!filteredCards.value.length) { notify('当前筛选条件下没有题目'); return }
    jumpStack.value = []
    activePlanBlockId.value = null
    view.value = 'review'
    startRound(order)
  }

  function setFilter() { if (mockActive.value) finishMock(); view.value = 'all' }
  function practice(card: Card) {
    jumpStack.value = []
    activePlanBlockId.value = null
    pillar.value = card.pillar; category.value = card.category; chain.value = card.chain ?? ''
    view.value = 'review'; startRound('custom', [card])
  }

  function jumpToCard(target: Card) {
    if (currentCard.value && currentCard.value.id !== target.id) {
      jumpStack.value = [...jumpStack.value, {
        cardId: currentCard.value.id,
        title: currentCard.value.title,
        roundCards: [...roundCards.value],
        currentIndex: currentIndex.value,
        completedInRound: [...completedInRound.value],
        roundPreset: roundPreset.value,
        activePlanBlockId: activePlanBlockId.value,
        pillar: pillar.value,
        category: category.value,
        chain: chain.value
      }]
    }
    pillar.value = target.pillar
    category.value = target.category
    chain.value = target.chain ?? ''
    view.value = 'review'
    roundPreset.value = 'custom'
    roundCards.value = [target]
    currentIndex.value = 0
    completedInRound.value = []
    resetDraft()
  }

  function returnFromJump() {
    const prev = jumpStack.value.at(-1)
    if (!prev) return
    jumpStack.value = jumpStack.value.slice(0, -1)
    pillar.value = prev.pillar
    category.value = prev.category
    chain.value = prev.chain
    roundPreset.value = prev.roundPreset
    activePlanBlockId.value = prev.activePlanBlockId
    roundCards.value = prev.roundCards
    currentIndex.value = prev.currentIndex
    completedInRound.value = prev.completedInRound
    view.value = 'review'
    resetDraft()
  }

  function priorityRound(ids: string[]) {
    const chosen = ids.map(id => cards.value.find(c => c.id === id)).filter((c): c is Card => !!c)
    if (!chosen.length) { notify('暂无待特训题目'); return }
    jumpStack.value = []
    activePlanBlockId.value = null
    view.value = 'review'; startRound('custom', chosen)
  }
  function goTo(index: number) {
    if (index < 0 || index >= roundCards.value.length) return
    mobileQueueOpen.value = false
    currentIndex.value = index; resetDraft()
  }
  function toggleMark(index: number, mark: RubricMark = 'hit') {
    if (index < 0 || index >= marks.value.length) return
    marks.value[index] = marks.value[index] === mark ? 'missed' : mark
  }
  function allHit() { marks.value = marks.value.map(() => 'hit') }
  function skip() {
    if (currentIndex.value < roundCards.value.length - 1) goTo(currentIndex.value + 1)
    else { currentIndex.value = roundCards.value.length; resetDraft(); if (view.value === 'mock' && mockActive.value) finishMock() }
  }
  async function submit() {
    const card = currentCard.value
    if (!card) return
    if (view.value === 'mock' && mockActive.value) {
      const score = computeWeightedScore(marks.value, progressFor(card).rubricMissCounts, { pillar: card.pillar, difficulty: card.difficulty, lcAc: lcAc.value, lcMinutes: lcMinutes.value })
      mockResults.value = [...mockResults.value.filter(x => x.card.id !== card.id), { card, marks: [...marks.value], lcAc: lcAc.value, lcMinutes: lcMinutes.value, stuckTags: [...lcTags.value], score, followUpAnswer: followUpAnswer.value }]
    } else {
      const today = localDay()
      const existingRaw = store.value.cards[card.id]
      lastUndo.value = {
        cardId: card.id,
        cardTitle: card.title,
        prevProgress: existingRaw ? JSON.parse(JSON.stringify(existingRaw)) : undefined,
        day: today,
        prevDayCount: store.value.dailyActivity[today],
        prevIndex: currentIndex.value,
        prevCompleted: [...completedInRound.value],
        prevRoundCards: [...roundCards.value],
        prevView: view.value
      }
      store.value.cards[card.id] = applyReviewOutcome(card, progressFor(card), marks.value, new Date().toISOString(), outcomeInput.value)
      store.value.dailyActivity[today] = (store.value.dailyActivity[today] ?? 0) + 1
      void persist()
      notify(`已记录「${card.title.slice(0, 18)}${card.title.length > 18 ? '…' : ''}」`, { undoable: true })
    }
    if (!completedInRound.value.includes(card.id)) completedInRound.value.push(card.id)
    skip()
    if (view.value === 'mock' && currentIndex.value >= roundCards.value.length) finishMock()
  }

  function undoLastSubmit() {
    const snap = lastUndo.value
    if (!snap) return
    lastUndo.value = null
    if (snap.prevProgress) store.value.cards[snap.cardId] = snap.prevProgress
    else delete store.value.cards[snap.cardId]
    if (snap.prevDayCount === undefined) delete store.value.dailyActivity[snap.day]
    else store.value.dailyActivity[snap.day] = snap.prevDayCount
    roundCards.value = snap.prevRoundCards
    currentIndex.value = snap.prevIndex
    completedInRound.value = snap.prevCompleted
    view.value = snap.prevView
    resetDraft()
    void persist()
    notify(`已撤销「${snap.cardTitle.slice(0, 18)}」的提交记录`)
  }

  function startMock(p = 'mixed', custom?: { baguCount: number; projectCount: number; leetcodeCount: number }) {
    const options = custom ?? (p === 'mixed' ? { baguCount: 2, projectCount: 1, leetcodeCount: 1 } : { baguCount: p === 'bagu' ? 4 : 0, projectCount: p === 'project' ? 4 : 0, leetcodeCount: p === 'leetcode' ? 4 : 0 })
    const session = buildMockInterviewRound(cards.value, store.value.cards, { ...options, todayIso: localDay() })
    if (!session.length) { notify('本场没有可用题目'); return }
    jumpStack.value = []
    startRound('custom', session)
    mockResults.value = []; mockActive.value = true; mockFinished.value = false; mockSaved.value = false
    mockStartedAt.value = Date.now()
    view.value = 'mock'
  }
  function finishMock() { mockActive.value = false; mockFinished.value = true }
  async function saveMock() {
    if (mockSaved.value) return
    for (const result of mockResults.value.filter(x => x.marks.some(m => m !== 'hit'))) {
      const p = applyReviewOutcome(result.card, progressFor(result.card), result.marks, new Date().toISOString(), { mode: 'mock_interview', lcAc: result.lcAc, lcMinutes: result.lcMinutes, stuckTags: result.stuckTags })
      p.dueAt = localDay()
      store.value.cards[result.card.id] = p
      const day = localDay(); store.value.dailyActivity[day] = (store.value.dailyActivity[day] ?? 0) + 1
    }
    mockSaved.value = true; await persist(); notify('本场漏点已写入复习队列')
  }
  async function refresh() {
    const deck = await bridge.loadDeck()
    snapshot.value = deck
    cards.value = parseDeckFiles(deck.files)
    roundCards.value = roundCards.value.map(c => cards.value.find(n => n.id === c.id)).filter((c): c is Card => !!c)
  }
  async function syncNow(silent = false) {
    if (syncing.value || loading.value) return
    syncing.value = true
    try {
      const [p, a] = await Promise.all([bridge.loadProgress(), bridge.checkCliStatus()])
      store.value = p
      availability.value = a
      if (bridge instanceof RemoteBridge) remoteOnline.value = bridge.online
      await refresh()
      ensureTodayPlan(false)
      if (!silent) {
        notify(isRemote ? (remoteOnline.value ? '已与电脑端双向同步完成' : '当前离线，已保留本地进度') : '题库与进度已刷新')
      }
    } catch (e) {
      if (!silent) notify('同步失败：' + String(e))
    } finally {
      syncing.value = false
    }
  }
  async function updateRemoteToken(next: string) {
    setRemotePairingToken(next)
    remoteToken.value = getRemotePairingToken()
    await syncNow(false)
  }
  async function connectToPc(rawUrl: string, rawToken: string): Promise<{ ok: boolean; message: string }> {
    const parsed = parsePairingInput(rawUrl)
    const nextUrl = parsed.baseUrl ?? rawUrl.trim()
    const nextToken = (rawToken.trim() || parsed.token || '').trim()
    if (nextUrl) setRemoteBaseUrl(nextUrl)
    if (nextToken) setRemotePairingToken(nextToken)
    remoteBaseUrl.value = getRemoteBaseUrl()
    remoteToken.value = getRemotePairingToken()
    await syncNow(true)
    if (remoteOnline.value) {
      notify('已连接电脑并完成双向同步')
      return { ok: true, message: `已连接 ${remoteBaseUrl.value || '电脑端'} 并完成双向同步（共 ${cards.value.length} 题）` }
    }
    return { ok: false, message: '未连接到电脑服务：请确认电脑已启动「CardDrill 手机联动」、地址与 6 位配对码正确且处于同一 Wi-Fi / 热点。' }
  }
  function disconnectPc() {
    setRemoteBaseUrl('')
    remoteBaseUrl.value = ''
    remoteOnline.value = false
    notify('已切换为独立离线模式')
  }
  async function boot() {
    loading.value = true
    try {
      const [p, a] = await Promise.all([bridge.loadProgress(), bridge.checkCliStatus()])
      if (p.settings.cliProvider === 'gemini' && !a.gemini && a.agy) {
        p.settings.cliProvider = 'agy'
        if (p.settings.cliModel?.startsWith('gemini-')) p.settings.cliModel = undefined
      }
      store.value = p; availability.value = a
      if (bridge instanceof RemoteBridge) remoteOnline.value = bridge.online
      await refresh()
      ensureTodayPlan(false)
      pillar.value = 'bagu'; category.value = ''; chain.value = ''
      startRound('due_and_wrong')
    } catch (e) { notify('加载失败：' + String(e)) }
    finally { loading.value = false }
  }
  function setTheme(theme: ThemeId) { store.value.settings.theme = theme; void persist() }
  function zoom(step: number) { store.value.settings.fontScale = Math.max(85, Math.min(130, store.value.settings.fontScale + step)); void persist() }
  function setCliModel(model: string) {
    const clean = model.trim()
    store.value.settings.cliModel = clean || undefined
    pingResult.value = null
    void persist()
  }
  function setCliThinking(level: ThinkingEffort) {
    store.value.settings.cliThinking = level === 'auto' ? undefined : level
    pingResult.value = null
    void persist()
  }
  async function runPrompt(prompt: string, opts?: { timeoutMs?: number; audioBase64?: string; model?: string; thinking?: ThinkingEffort }) {
    const provider = store.value.settings.cliProvider
    if (!availability.value[provider]) throw new Error(formatCliError('未找到可执行', provider))
    const model = opts?.model ?? store.value.settings.cliModel
    const thinking = opts?.thinking ?? store.value.settings.cliThinking
    const r = await bridge.runCliPrompt(
      provider,
      prompt,
      opts?.timeoutMs ?? (opts?.audioBase64 ? 60000 : 35000),
      { audioBase64: opts?.audioBase64, model, thinking }
    )
    if (!r.ok) throw new Error(formatCliError(r.error || 'CLI 调用失败', provider))
    return r.raw
  }

  async function testCliConnection() {
    if (pingBusy.value) return
    pingBusy.value = true
    pingResult.value = null
    const provider = store.value.settings.cliProvider
    const model = store.value.settings.cliModel
    const thinking = store.value.settings.cliThinking
    const started = Date.now()
    try {
      availability.value = await bridge.checkCliStatus()
      if (!availability.value[provider]) {
        pingResult.value = { ok: false, message: formatCliError('未找到可执行', provider) }
        return
      }
      const res = await bridge.runCliPrompt(provider, 'Reply with strict JSON only: {"ok":true}', 25000, { model, thinking })
      if (!res.ok) {
        pingResult.value = { ok: false, message: formatCliError(res.error || '', provider) }
        return
      }
      const sec = ((Date.now() - started) / 1000).toFixed(1)
      const label = [provider, model || 'auto', thinking].filter(Boolean).join(' · ')
      pingResult.value = { ok: true, message: `${label} 连接与鉴权正常（响应耗时 ${sec}s）` }
    } catch (e) {
      pingResult.value = { ok: false, message: formatCliError(String(e), provider) }
    } finally {
      pingBusy.value = false
    }
  }

  async function runTutor() {
    const card = currentCard.value
    if (!card || tutorLoading.value) return
    tutorOpen.value = true
    tutorLoading.value = true
    tutorError.value = ''
    tutorCheckOpen.value = false
    try {
      const prereqSummaries = (card.prereqs ?? [])
        .map(id => cards.value.find(c => c.id === id))
        .filter((c): c is Card => !!c)
        .map(c => ({ id: c.id, category: c.category, title: c.title, rubric: c.rubric }))
      const promptText = buildTutorPrompt(snapshot.value?.skills['tutor-bagu'] ?? '', card, prereqSummaries)
      const raw = await runPrompt(promptText, { timeoutMs: 45000 })
      const lesson = parseTutorResponse(raw)
      if (currentCard.value?.id !== card.id) return
      tutorLesson.value = lesson
    } catch (e) {
      tutorError.value = String(e)
    } finally {
      tutorLoading.value = false
    }
  }

  function closeTutor() {
    tutorOpen.value = false
  }

  function applyTutorMnemonic() {
    const card = currentCard.value
    const mnemonic = tutorLesson.value?.mnemonic?.trim()
    if (!card || !mnemonic) return
    setCardNote(card, mnemonic)
    notify('已将 AI 口诀写入「我的口诀」（考前急救将高亮展示）')
  }

  function openQaDrawer(prefill?: string) {
    closeMobileOverlays()
    qaOpen.value = true
    qaError.value = ''
    if (typeof prefill === 'string' && prefill.trim()) qaQuestion.value = prefill.trim()
  }

  function closeQaDrawer() {
    qaOpen.value = false
  }

  async function askQaQuestion() {
    const q = qaQuestion.value.trim()
    if (!q || qaBusy.value) return
    qaBusy.value = true
    qaError.value = ''
    try {
      const active = qaUseActiveCard.value ? currentCard.value : undefined
      const retrieved = retrieveRelevantCards(cards.value, q, { activeCardId: active?.id, limit: 4 })
      const retrievedPayload = retrieved.map(({ card }) => ({
        id: card.id,
        category: card.category,
        chain: card.chain,
        title: card.title,
        rubric: card.rubric,
        answer: card.answer.slice(0, 1200)
      }))
      const promptText = buildQaPrompt(
        snapshot.value?.skills['qa-assistant'] ?? '',
        q,
        retrievedPayload,
        active ? { id: active.id, title: active.title, category: active.category } : undefined
      )
      const raw = await runPrompt(promptText, { timeoutMs: 45000 })
      const validIds = new Set(cards.value.map(c => c.id))
      const parsed = parseQaResponse(raw, validIds)
      const provider = store.value.settings.cliProvider
      const modelLabel = [
        store.value.settings.cliModel || `${provider}:auto`,
        store.value.settings.cliThinking
      ].filter(Boolean).join(' · ')
      const entry: QaBankEntry = {
        id: `QA-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        askedAt: new Date().toISOString(),
        question: q,
        answerMarkdown: parsed.answerMarkdown,
        citedCardIds: parsed.citedCardIds,
        contextCardId: active?.id,
        category: parsed.suggestedFlashcard?.category ?? retrieved[0]?.card.category ?? active?.category,
        modelUsed: modelLabel,
        suggestedFlashcard: parsed.suggestedFlashcard
      }
      store.value.qaBank = [entry, ...(store.value.qaBank ?? [])]
      qaActiveEntry.value = entry
      await persist()
      notify('已结合本地八股作答并存入「问题库」')
    } catch (e) {
      qaError.value = String(e)
    } finally {
      qaBusy.value = false
    }
  }

  async function convertQaToFlashcard(entry: QaBankEntry) {
    if (entry.convertedCardId) {
      const existing = cards.value.find(c => c.id === entry.convertedCardId)
      if (existing) {
        qaOpen.value = false
        jumpToCard(existing)
        return
      }
    }
    const sf = entry.suggestedFlashcard
    const targetCat = sf?.category?.trim() || entry.category || '1.1 Java基础与并发'
    const matchedCatCard = cards.value.find(c => c.category === targetCat)
    const fallbackRubric = entry.answerMarkdown
      .split(/\r?\n/)
      .map(l => l.replace(/^[\s>*-]*\d*\.?\s*/, '').trim())
      .filter(l => l.length >= 6 && !l.startsWith('#') && !l.startsWith('|'))
      .slice(0, 3)
    const draft: DistilledCardDraft = {
      title: sf?.title?.trim() || entry.question,
      pillar: matchedCatCard?.pillar ?? 'bagu',
      category: targetCat,
      chain: sf?.chain?.trim() || '问题库沉淀',
      freq: 2,
      tags: ['问题库沉淀'],
      rubric: sf?.rubric?.length ? sf.rubric : (fallbackRubric.length ? fallbackRubric : [entry.question]),
      answer: sf?.answer?.trim() || entry.answerMarkdown,
      prereqs: entry.citedCardIds.length ? entry.citedCardIds.slice(0, 2) : undefined
    }
    const created = await saveDraft(draft)
    store.value.qaBank = (store.value.qaBank ?? []).map(item =>
      item.id === entry.id ? { ...item, convertedCardId: created.id } : item
    )
    if (qaActiveEntry.value?.id === entry.id) {
      qaActiveEntry.value = { ...qaActiveEntry.value, convertedCardId: created.id }
    }
    await persist()
    notify(`已转为复习闪卡（${created.category} · ${created.id}）`)
  }

  function deleteQaEntry(id: string) {
    store.value.qaBank = (store.value.qaBank ?? []).filter(item => item.id !== id)
    if (qaActiveEntry.value?.id === id) qaActiveEntry.value = null
    void persist()
    notify('已从问题库删除该条记录')
  }

  async function runJudge() {
    const card = currentCard.value
    if (!card || judging.value) return
    aiMode.value = true; judgeError.value = ''
    const hasAudio = Boolean(recordedAudio.value?.base64)
    if (!answer.value.trim() && !code.value.trim() && !hasAudio) { judgeError.value = '请先输入作答、编写代码或录制语音口述。'; return }
    judging.value = true
    const provider = store.value.settings.cliProvider
    const skillId: SkillId = card.pillar === 'bagu' ? 'interviewer-bagu' : card.pillar === 'leetcode' ? 'interviewer-algo' : 'interviewer-project'
    try {
      const promptText = buildJudgePrompt(snapshot.value?.skills[skillId] ?? '', card, answer.value || (hasAudio ? '（见语音附件 @answer.wav）' : ''), {
        code: code.value, lcAc: lcAc.value, lcMinutes: lcMinutes.value, audioAttached: hasAudio
      })
      const raw = await runPrompt(promptText, { audioBase64: recordedAudio.value?.base64, timeoutMs: hasAudio ? 60000 : 35000 })
      const result = parseJudgeResponse(raw, card.rubric.length)
      if (currentCard.value?.id !== card.id) return
      judge.value = result; judgedBy.value = provider
      if (result.transcript && !answer.value.trim()) answer.value = result.transcript
      marks.value = card.rubric.map((_, i) => result.rubricResults.find(r => r.index === i)?.status ?? 'missed')
      showRubric.value = true
      if (result.lcDiagnosis?.stuckTags) lcTags.value = result.lcDiagnosis.stuckTags
    } catch (e) { judgeError.value = String(e) + ' 可继续手动勾选。'; showRubric.value = true }
    finally { judging.value = false }
  }
  function targetPath(draft: DistilledCardDraft) {
    return cards.value.find(c => c.pillar === draft.pillar && c.category === draft.category)?.sourcePath ??
      `cards/${{ bagu: '1.八股基础', leetcode: '2.算法-LeetCode', project: '3.项目深挖' }[draft.pillar]}/${draft.category.replace(/[\\/:*?"<>|]/g, '_') || '新分类'}.md`
  }
  function draftToCard(draft: DistilledCardDraft, path: string): Card {
    return { ...draft, id: draft.id || `CD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, section: path.split('/')[1] || '', sourcePath: path, orderInFile: 0, freq: draft.freq ?? 1 }
  }
  async function saveDraft(draft: DistilledCardDraft, existing?: Card, pathOverride?: string) {
    const path = existing?.sourcePath ?? pathOverride ?? targetPath(draft)
    const old = snapshot.value?.files.find(f => f.relativePath === path)?.content ?? ''
    const card = draftToCard({
      ...draft,
      id: existing?.id ?? draft.id,
      prereqs: draft.prereqs ?? existing?.prereqs,
      related: draft.related ?? existing?.related
    }, path)
    let content: string
    if (existing) {
      const headings = [...old.matchAll(/^##\s+.+$/gm)]
      const start = headings[existing.orderInFile]?.index
      if (start === undefined) throw new Error('无法定位原卡片；请刷新后重试。')
      const end = headings[existing.orderInFile + 1]?.index ?? old.length
      const preserved = [existing.sourceRef ? '- source_ref: ' + existing.sourceRef : '', existing.isTemplate ? '- is_template: true' : ''].filter(Boolean).join('\n')
      const serialized = serializeCardToMarkdown(card).replace('\n\n### 得分点', (preserved ? '\n' + preserved : '') + '\n\n### 得分点')
      content = old.slice(0, start) + serialized + '\n' + old.slice(end)
    } else content = appendCardToMarkdown(old, card)
    await bridge.saveMarkdownFile(path, content); await refresh()
    return card
  }

  async function createProjectDeckWithCards(name: string, subtitle: string, items: DistilledCardDraft[]) {
    const cleanName = name.trim()
    if (!cleanName) throw new Error('项目名称不能为空')
    if (!items.length) throw new Error('请至少提供 1 张项目深挖卡片')
    if (cards.value.some(c => c.pillar === 'project' && c.category.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error(`项目「${cleanName}」已存在，请直接在「新建卡片」中向该项目追加卡片`)
    }
    const safeFile = cleanName.replace(/[\\/:*?"<>|]/g, '_')
    const path = `cards/3.项目深挖/${safeFile}.md`
    const prefix = cleanName.replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, '').slice(0, 6) || 'PRJ'
    const header = [
      '---',
      `project: ${cleanName}`,
      ...(subtitle.trim() ? [`subtitle: ${subtitle.trim()}`] : []),
      '---',
      `# ${cleanName} 项目深挖`
    ].join('\n')
    const serialized = items.map((item, idx) => serializeCardToMarkdown({
      ...item,
      id: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
      pillar: 'project',
      category: cleanName,
      chain: item.chain?.trim() || '架构与取舍',
      freq: item.freq ?? 5,
      tags: item.tags?.length ? item.tags : [cleanName]
    })).join('\n\n')
    await bridge.saveMarkdownFile(path, `${header}\n\n${serialized}`)
    await refresh()
    selectGroup('project', cleanName)
    notify(`已创建独立项目「${cleanName}」（${items.length} 张深挖卡）`)
  }

  async function createProjectDeck(input: { name: string; subtitle: string; chain?: string; title: string; rubric: string[]; answer: string }) {
    await createProjectDeckWithCards(input.name, input.subtitle, [{
      title: input.title.trim(),
      pillar: 'project',
      category: input.name.trim(),
      chain: input.chain?.trim() || '架构与取舍',
      freq: 5,
      tags: [input.name.trim()],
      rubric: input.rubric,
      answer: input.answer.trim()
    }])
  }

  async function generateProjectCardsFromResume(name: string, subtitle: string, resumeText: string) {
    const skill = snapshot.value?.skills['interviewer-project'] ?? ''
    const raw = await runPrompt(buildProjectFromResumePrompt(skill, name.trim(), subtitle.trim(), resumeText.trim()), { timeoutMs: 60000 })
    return parseDistillResponse(raw).map(d => ({ ...d, pillar: 'project' as const, category: name.trim() }))
  }

  async function addFollowUp() {
    const card = currentCard.value, follow = judge.value?.followUp
    if (!card || !follow) return
    try {
      await saveDraft({ title: follow.question, pillar: card.pillar, category: card.category, chain: card.chain || card.title, prereqs: [card.id], rubric: follow.suggestedPoints, answer: follow.suggestedPoints.map(p => '- ' + p).join('\n'), tags: [], freq: 1 }, undefined, card.sourcePath)
      judge.value = judge.value ? { ...judge.value, followUp: undefined } : null
      notify('追问已加入题库并自动关联当前题')
    } catch (e) { notify(String(e)) }
  }
  async function distill(input: string, kind: 'mianjing' | 'xiaolin', chapterPath = '手动粘贴章节') {
    const skill = snapshot.value?.skills['distill-xiaolin'] ?? ''
    const prompt = kind === 'mianjing' ? buildMianjingPrompt(skill, input, cards.value.map(({ id, title, category }) => ({ id, title, category }))) : buildDistillPrompt(skill, chapterPath, input, cards.value.map(c => c.title))
    return parseDistillResponse(await runPrompt(prompt))
  }
  function matchDraft(draft: DistilledCardDraft) {
    return cards.value.find(c => c.id === draft.matchedExistingCardId) ?? findSimilarCard(cards.value, draft.title)?.card
  }
  async function applyDrafts(items: { draft: DistilledCardDraft; match?: Card | null; selected: boolean }[]) {
    for (const item of items.filter(x => x.selected)) {
      if (item.match) {
        const path = item.match.sourcePath
        const old = snapshot.value?.files.find(f => f.relativePath === path)?.content ?? ''
        const result = bumpCardFreqInMarkdown(old, item.match.id)
        if (!result.bumped) throw new Error('未能定位原卡片：' + item.match.id)
        await bridge.saveMarkdownFile(path, result.content); await refresh()
      } else await saveDraft(item.draft)
    }
    notify('已更新题库')
  }
  async function runDiagnosis() {
    diagnosing.value = true; diagnosisError.value = ''
    try { diagnosis.value = parseDiagnoseResponse(await runPrompt(buildDiagnosePrompt(snapshot.value?.skills['diagnose-forgetting'] ?? '', stats.value))) }
    catch (e) { diagnosisError.value = String(e) }
    finally { diagnosing.value = false }
  }
  function openToolbox(tab: ToolboxTab = 'settings', card?: Card) { editing.value = card ?? null; pingResult.value = null; modal.value = tab }
  function backup() {
    if (!snapshot.value) { notify('题库尚未加载'); return }
    const url = URL.createObjectURL(new Blob([exportBackupJson(snapshot.value, store.value)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = `carddrill-${localDay()}.json`; a.click(); URL.revokeObjectURL(url)
  }
  async function restore(file: File) {
    const backup = importBackupJson(await file.text())
    for (const entry of backup.customFiles ?? []) await bridge.saveMarkdownFile(entry.relativePath, entry.content)
    if (backup.progress) { store.value = backup.progress; await persist() }
    await refresh(); ensureTodayPlan(false); startRound(); notify('备份已恢复')
  }
  watch(query, () => { if (query.value) setFilter() })
  return reactive({
    bridge, snapshot, store, availability, cards, scopedCards, scopeLabel, pillarTotals, categoriesInPillar, baguChapters,
    loading, view, query, mastery, highFreqOnly, starredOnly, pillar, category, chain, roundPreset, roundCards, currentIndex, completedInRound,
    activePlanBlockId, jumpStack, lastUndo, marks, answer, code, recordedAudio, aiMode, showRubric, showAnswer, lcAc, lcMinutes, lcTags, judge, judging, judgeError,
    modal, editing, toast, toastCanUndo, stats, counts, allCounts, filteredCards, currentCard, currentLinks, dailyQuotas, dailyPlan, dailyPlanSummary,
    showOnboarding, preview, cramCards, diagnosis, diagnosing, diagnosisError, adaptingPlan, planError, pingBusy, pingResult,
    tutorOpen, tutorLoading, tutorLesson, tutorError, tutorCheckOpen,
    qaOpen, qaQuestion, qaUseActiveCard, qaBusy, qaError, qaActiveEntry, qaBank, qaRetrievedPreview,
    mobileNavOpen, mobileQueueOpen, mobileMoreOpen, mobileConnectOpen, isRemote, remoteOnline, remoteBaseUrl, remoteToken, syncing,
    mockResults, mockActive, mockFinished, mockSaved, mockStartedAt, followUpAnswer,
    notify, persist, progressFor, stageFor, dismissOnboarding, boot, refresh, syncNow, updateRemoteToken, connectToPc, disconnectPc, closeMobileOverlays, clearFilters, selectView, selectGroup, practiceFiltered, setFilter, startRound,
    practice, jumpToCard, returnFromJump, priorityRound, goTo, toggleMark, allHit, skip, submit, undoLastSubmit, setTheme, zoom, setCliModel, setCliThinking,
    setRecordedAudio, clearRecordedAudio, toggleStar, setCardNote, testCliConnection, runTutor, closeTutor, applyTutorMnemonic,
    openQaDrawer, closeQaDrawer, askQaQuestion, convertQaToFlashcard, deleteQaEntry, runJudge, addFollowUp, distill,
    matchDraft, applyDrafts, saveDraft, createProjectDeck, createProjectDeckWithCards, generateProjectCardsFromResume,
    runDiagnosis, openToolbox, backup, restore, startMock, finishMock, saveMock,
    updateDailyQuotas, refreshDailyPlan, startPlanBlock, adaptDailyPlanWithAi
  })
}

export type CardDrill = ReturnType<typeof useCardDrill>
export const cardDrillKey: InjectionKey<CardDrill> = Symbol('carddrill')
export function useDrill() {
  const context = inject(cardDrillKey)
  if (!context) throw new Error('CardDrill context unavailable')
  return context
}
