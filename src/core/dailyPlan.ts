import type {
  Card, CardProgress, DailyPlan, DailyPlanAdaptation, DailyPlanBlock, DailyPlanQuotas,
  LearningStage, MasteryStatus
} from './types'
import { computeUrgency } from './scheduler'

export const DEFAULT_DAILY_QUOTAS: DailyPlanQuotas = {
  baguLearn: 6,
  baguReviewCap: 12,
  leetcode: 2,
  project: 1
}

export const DAILY_QUOTA_PRESETS: Record<'light' | 'standard' | 'sprint', { label: string; quotas: DailyPlanQuotas }> = {
  light: { label: '轻量保底', quotas: { baguLearn: 4, baguReviewCap: 8, leetcode: 1, project: 1 } },
  standard: { label: '标准节奏', quotas: { ...DEFAULT_DAILY_QUOTAS } },
  sprint: { label: '八股冲刺', quotas: { baguLearn: 10, baguReviewCap: 15, leetcode: 1, project: 0 } }
}

const DAY_MS = 86400000

const dayKey = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : iso.slice(0, 10))
const isDue = (p: CardProgress | undefined, todayIso: string) =>
  !p || p.status === 'unseen' || (!!p.dueAt && p.dueAt <= todayIso)

/** Derive explicit 3-stage learning status from existing FSRS-Lite progress. */
export function getLearningStage(progress: CardProgress | undefined): LearningStage {
  if (!progress || progress.status === 'unseen') return 'learn'
  if (progress.status === 'mastered' && progress.stability >= 7) return 'consolidate'
  return 'review'
}

export function isCardReviewedToday(progress: CardProgress | undefined, todayIso: string): boolean {
  if (!progress?.lastReviewedAt) return false
  return dayKey(progress.lastReviewedAt) === todayIso
}

/**
 * Topologically order new cards so prerequisites always appear before dependents,
 * while preserving natural chapter order and high-frequency tie-breaking.
 */
export function topoSortCards(pool: Card[], progressMap: Record<string, CardProgress>): Card[] {
  const byId = new Map(pool.map(c => [c.id, c]))
  const inDegree = new Map<string, number>()
  const dependents = new Map<string, string[]>()

  for (const card of pool) {
    inDegree.set(card.id, 0)
    dependents.set(card.id, [])
  }
  for (const card of pool) {
    for (const pre of card.prereqs ?? []) {
      if (!byId.has(pre) || pre === card.id) continue
      const preStatus = progressMap[pre]?.status ?? 'unseen'
      if (preStatus === 'mastered') continue
      inDegree.set(card.id, (inDegree.get(card.id) ?? 0) + 1)
      dependents.get(pre)!.push(card.id)
    }
  }

  const cmp = (a: Card, b: Card) =>
    a.sourcePath.localeCompare(b.sourcePath, 'zh-CN', { numeric: true }) ||
    a.orderInFile - b.orderInFile ||
    b.freq - a.freq

  const ready = pool.filter(c => (inDegree.get(c.id) ?? 0) === 0).sort(cmp)
  const ordered: Card[] = []
  const visited = new Set<string>()

  while (ready.length) {
    const cur = ready.shift()!
    if (visited.has(cur.id)) continue
    visited.add(cur.id)
    ordered.push(cur)
    for (const depId of dependents.get(cur.id) ?? []) {
      const next = (inDegree.get(depId) ?? 1) - 1
      inDegree.set(depId, next)
      if (next === 0) {
        ready.push(byId.get(depId)!)
        ready.sort(cmp)
      }
    }
  }

  // Fallback for any cyclic edge (defensive)
  if (ordered.length < pool.length) {
    ordered.push(...pool.filter(c => !visited.has(c.id)).sort(cmp))
  }
  return ordered
}

/** Offline deterministic adaptation based on recent 7-day mistake rate & overdue backlog. */
export function computeAdaptiveQuotas(
  base: DailyPlanQuotas,
  cards: Card[],
  progressMap: Record<string, CardProgress>,
  todayIso: string
): { quotas: DailyPlanQuotas; note: string } {
  const nowMs = Date.parse(todayIso)
  let recentTotal = 0
  let recentWeak = 0
  let overdueBagu = 0

  for (const card of cards) {
    const p = progressMap[card.id]
    if (!p) continue
    if (card.pillar === 'bagu' && p.status !== 'unseen' && (isDue(p, todayIso) || p.inWrongBook)) {
      overdueBagu++
    }
    for (const h of p.history) {
      const age = nowMs - Date.parse(dayKey(h.at))
      if (age >= 0 && age <= 7 * DAY_MS) {
        recentTotal++
        if (h.statusAfter !== 'mastered') recentWeak++
      }
    }
  }

  const weakRatio = recentTotal >= 5 ? recentWeak / recentTotal : 0
  const quotas: DailyPlanQuotas = { ...base }
  const reasons: string[] = []

  if (overdueBagu >= 14 || weakRatio >= 0.45) {
    quotas.baguLearn = Math.max(2, Math.floor(base.baguLearn * 0.5))
    quotas.baguReviewCap = Math.min(24, base.baguReviewCap + 4)
    if (overdueBagu >= 14) reasons.push(`待复习八股积压 ${overdueBagu} 题`)
    if (weakRatio >= 0.45) reasons.push(`近 7 天未掌握率 ${Math.round(weakRatio * 100)}%`)
    return {
      quotas,
      note: `自适应减负：${reasons.join('、')}，今日新学降为 ${quotas.baguLearn} 题、优先清零复习与巩固。`
    }
  }

  if (recentTotal >= 8 && weakRatio <= 0.15 && overdueBagu <= 4) {
    quotas.baguLearn = Math.min(14, base.baguLearn + 2)
    return {
      quotas,
      note: `状态极佳：近 7 天掌握率 ${Math.round((1 - weakRatio) * 100)}%，今日八股新学上调至 ${quotas.baguLearn} 题。`
    }
  }

  return {
    quotas,
    note: base.focusCategory
      ? `按标准节拍推进，今日重点主攻「${base.focusCategory}」并兼顾算法与项目。`
      : '按标准节拍推进：先清到期复习与巩固，再按知识前置顺序推进新学。'
  }
}

export function buildDailyPlan(
  cards: Card[],
  progressMap: Record<string, CardProgress>,
  todayIso: string,
  baseQuotas: DailyPlanQuotas = DEFAULT_DAILY_QUOTAS,
  options?: { aiAdaptation?: DailyPlanAdaptation; adaptedBy?: 'algorithm' | 'agy' | 'gemini' | 'codex'; skipAutoAdapt?: boolean }
): DailyPlan {
  const ai = options?.aiAdaptation
  const adapted = ai
    ? { quotas: { ...ai.adjustedQuotas, focusCategory: ai.focusCategory ?? ai.adjustedQuotas.focusCategory }, note: ai.summary }
    : options?.skipAutoAdapt
      ? { quotas: { ...baseQuotas }, note: baseQuotas.focusCategory ? `手动定制：今日主攻「${baseQuotas.focusCategory}」。` : '按你当前设定的配额编排今日任务。' }
      : computeAdaptiveQuotas(baseQuotas, cards, progressMap, todayIso)

  const q = adapted.quotas
  const rankByUrgency = (list: Card[]) => [...list].sort((a, b) => computeUrgency(b, progressMap[b.id], todayIso) - computeUrgency(a, progressMap[a.id], todayIso))

  const bagu = cards.filter(c => c.pillar === 'bagu')
  const lc = cards.filter(c => c.pillar === 'leetcode')
  const project = cards.filter(c => c.pillar === 'project')

  const blocks: DailyPlanBlock[] = []
  const prioritySet = new Set(ai?.priorityCardIds ?? [])

  // 1. Bagu Review (wrong / fuzzy / short-stability due)
  const baguReviewDue = rankByUrgency(bagu.filter(c => {
    const p = progressMap[c.id]
    if (!p || p.status === 'unseen') return false
    return getLearningStage(p) === 'review' && (isDue(p, todayIso) || p.inWrongBook || prioritySet.has(c.id))
  })).slice(0, q.baguReviewCap)

  if (baguReviewDue.length) {
    blocks.push({
      id: 'bagu-review',
      title: '八股复习 · 查漏清零',
      pillar: 'bagu',
      stage: 'review',
      cardIds: baguReviewDue.map(c => c.id),
      rationale: '近期错题、瑕疵题与短周期到期题，先清零防滚雪球'
    })
  }

  // 2. Bagu Consolidate (long-stability mastered due)
  const remainingReviewCap = Math.max(0, q.baguReviewCap - baguReviewDue.length)
  const baguConsolidateDue = rankByUrgency(bagu.filter(c => {
    const p = progressMap[c.id]
    return !!p && getLearningStage(p) === 'consolidate' && isDue(p, todayIso)
  })).slice(0, remainingReviewCap)

  if (baguConsolidateDue.length) {
    blocks.push({
      id: 'bagu-consolidate',
      title: '八股巩固 · 长周期防遗忘',
      pillar: 'bagu',
      stage: 'consolidate',
      cardIds: baguConsolidateDue.map(c => c.id),
      rationale: '已掌握超过 7 天的核心题到期回访，固化长期记忆'
    })
  }

  // 3. Bagu Learn (unseen, respecting focusCategory & prereq topological order!)
  const unseenBagu = bagu.filter(c => (progressMap[c.id]?.status ?? 'unseen') === 'unseen')
  const focusPool = q.focusCategory ? unseenBagu.filter(c => c.category === q.focusCategory) : []
  const restPool = q.focusCategory ? unseenBagu.filter(c => c.category !== q.focusCategory) : unseenBagu
  const orderedLearn = [
    ...topoSortCards(focusPool, progressMap),
    ...topoSortCards(restPool, progressMap)
  ]
  // Pull AI-prioritized unseen bagu cards forward if any, while keeping prereqs ahead
  const aiFront = orderedLearn.filter(c => prioritySet.has(c.id))
  const finalLearn = [...aiFront, ...orderedLearn.filter(c => !prioritySet.has(c.id))].slice(0, Math.max(0, q.baguLearn))

  if (finalLearn.length) {
    const chapters = [...new Set(finalLearn.map(c => c.category))].slice(0, 2).join('、')
    blocks.push({
      id: 'bagu-learn',
      title: '八股新学 · 按前置顺序推进',
      pillar: 'bagu',
      stage: 'learn',
      cardIds: finalLearn.map(c => c.id),
      rationale: `优先覆盖 ${chapters}，前置知识点已自动排在进阶题之前`
    })
  }

  // 4. LeetCode Daily (due/wrong first, then unseen templates/Hot100)
  if (q.leetcode > 0 && lc.length) {
    const lcDue = rankByUrgency(lc.filter(c => {
      const p = progressMap[c.id]
      return !!p && p.status !== 'unseen' && (isDue(p, todayIso) || p.inWrongBook)
    }))
    const lcNew = lc.filter(c => (progressMap[c.id]?.status ?? 'unseen') === 'unseen')
      .sort((a, b) => Number(!!b.isTemplate) - Number(!!a.isTemplate) || b.freq - a.freq || a.orderInFile - b.orderInFile)
    const pickedLc = [...lcDue, ...lcNew].slice(0, q.leetcode)
    if (pickedLc.length) {
      blocks.push({
        id: 'leetcode-daily',
        title: '算法 LeetCode · 保持手感',
        pillar: 'leetcode',
        stage: lcDue.length ? 'mixed' : 'learn',
        cardIds: pickedLc.map(c => c.id),
        rationale: '白板限时思路 + 边界与复杂度自查，避免手生'
      })
    }
  }

  // 5. Project Daily
  if (q.project > 0 && project.length) {
    const pickedProj = rankByUrgency(project).slice(0, q.project)
    if (pickedProj.length) {
      blocks.push({
        id: 'project-daily',
        title: '项目深挖 · 简历追问演练',
        pillar: 'project',
        stage: pickedProj.every(c => (progressMap[c.id]?.status ?? 'unseen') === 'unseen') ? 'learn' : 'review',
        cardIds: pickedProj.map(c => c.id),
        rationale: '打磨架构取舍与故障复盘口述流畅度'
      })
    }
  }

  return {
    date: todayIso,
    quotas: q,
    blocks,
    summary: adapted.note,
    aiRationale: ai?.rationale,
    adaptedBy: options?.adaptedBy ?? 'algorithm',
    updatedAt: new Date().toISOString()
  }
}

export interface ResolvedPrereq {
  card: Card
  status: MasteryStatus
  unmet: boolean
}

export interface ResolvedRelated {
  card: Card
  status: MasteryStatus
  reason?: string
  crossDomain: boolean
}

/** Resolve prerequisites, reverse dependents ("unlocks"), and bidirectional same/cross-domain links. */
export function resolveKnowledgeLinks(
  card: Card,
  allCards: Card[],
  progressMap: Record<string, CardProgress>
): { prereqs: ResolvedPrereq[]; dependents: ResolvedPrereq[]; related: ResolvedRelated[] } {
  const byId = new Map(allCards.map(c => [c.id, c]))
  const statusOf = (id: string): MasteryStatus => progressMap[id]?.status ?? 'unseen'

  const prereqs: ResolvedPrereq[] = []
  const seenPrereq = new Set<string>()
  for (const id of card.prereqs ?? []) {
    const target = byId.get(id)
    if (!target || id === card.id || seenPrereq.has(id)) continue
    seenPrereq.add(id)
    const status = statusOf(id)
    prereqs.push({ card: target, status, unmet: status === 'unseen' || status === 'wrong' })
  }

  const dependents: ResolvedPrereq[] = []
  for (const other of allCards) {
    if (other.id === card.id || !other.prereqs?.includes(card.id)) continue
    const status = statusOf(other.id)
    dependents.push({ card: other, status, unmet: status === 'unseen' || status === 'wrong' })
  }

  const relatedMap = new Map<string, ResolvedRelated>()
  const addRelated = (target: Card, reason?: string) => {
    if (target.id === card.id || seenPrereq.has(target.id)) return
    const existing = relatedMap.get(target.id)
    if (!existing || (!existing.reason && reason)) {
      relatedMap.set(target.id, {
        card: target,
        status: statusOf(target.id),
        reason,
        crossDomain: target.category !== card.category
      })
    }
  }

  for (const link of card.related ?? []) {
    const target = byId.get(link.id)
    if (target) addRelated(target, link.reason)
  }
  // Bidirectional incoming links so cross-domain connections work both ways
  for (const other of allCards) {
    if (other.id === card.id) continue
    const incoming = other.related?.find(r => r.id === card.id)
    if (incoming) addRelated(other, incoming.reason)
  }

  // Show cross-domain links prominently right alongside intra-domain links
  const related = [...relatedMap.values()].sort((a, b) => Number(b.crossDomain) - Number(a.crossDomain))
  return { prereqs, dependents, related }
}

/** Validate integrity of all prereq/related links: zero broken IDs, zero self-loops, strictly acyclic prereq DAG. */
export function validateKnowledgeGraph(cards: Card[]): { brokenIds: string[]; selfLoops: string[]; cycleIds: string[] } {
  const byId = new Map(cards.map(c => [c.id, c]))
  const brokenIds: string[] = []
  const selfLoops: string[] = []

  for (const c of cards) {
    for (const id of c.prereqs ?? []) {
      if (id === c.id) selfLoops.push(`${c.id}->${id}`)
      else if (!byId.has(id)) brokenIds.push(`${c.id} prereq ${id}`)
    }
    for (const r of c.related ?? []) {
      if (r.id === c.id) selfLoops.push(`${c.id}~${r.id}`)
      else if (!byId.has(r.id)) brokenIds.push(`${c.id} related ${r.id}`)
    }
  }

  // Kahn's algorithm on prereq edges to detect any cycle
  const inDeg = new Map<string, number>()
  const adj = new Map<string, string[]>()
  for (const c of cards) { inDeg.set(c.id, 0); adj.set(c.id, []) }
  for (const c of cards) {
    for (const pre of c.prereqs ?? []) {
      if (!byId.has(pre) || pre === c.id) continue
      inDeg.set(c.id, (inDeg.get(c.id) ?? 0) + 1)
      adj.get(pre)!.push(c.id)
    }
  }
  const q = cards.filter(c => (inDeg.get(c.id) ?? 0) === 0).map(c => c.id)
  let visited = 0
  while (q.length) {
    const u = q.shift()!
    visited++
    for (const v of adj.get(u) ?? []) {
      const next = (inDeg.get(v) ?? 1) - 1
      inDeg.set(v, next)
      if (next === 0) q.push(v)
    }
  }
  const cycleIds = visited < cards.length ? cards.filter(c => (inDeg.get(c.id) ?? 0) > 0).map(c => c.id) : []
  return { brokenIds, selfLoops, cycleIds }
}
