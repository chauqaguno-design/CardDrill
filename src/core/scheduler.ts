import type { Card, CardPillar, CardProgress, LeetCodeAcMode, LeetCodeDifficulty, MasteryStatus, ReviewHistoryEntry, RoundPreset, RubricMark, StuckTag } from './types'

const DAY = 86400000
const day = (iso: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const d = new Date(iso)
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
}
const today = () => day(new Date().toISOString())
const elapsed = (a: string, b: string) => Math.max(0, (Date.parse(day(a)) - Date.parse(day(b))) / DAY)
const addDays = (iso: string, days: number) => new Date(Date.parse(day(iso)) + days * DAY).toISOString().slice(0, 10)
const score = (mark: RubricMark) => mark === 'hit' ? 1 : mark === 'fuzzy' ? 0.5 : 0
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function createInitialProgress(card: Card): CardProgress {
  return { status: 'unseen', stability: 0, difficulty: card.pillar === 'leetcode' ? ({ Easy: 3.5, Medium: 5.5, Hard: 7.5 }[card.difficulty ?? 'Medium']) : 5, streak: 0, lapses: 0, inWrongBook: false, intervalDays: 0, lastScore: 0, maxScore: card.rubric.length, rubricMissCounts: card.rubric.map(() => 0), history: [] }
}
export function computeRetention(progress: CardProgress | undefined, todayIso: string): number {
  if (!progress?.lastReviewedAt || progress.status === 'unseen') return 0
  return Math.pow(0.9, elapsed(todayIso, progress.lastReviewedAt) / Math.max(progress.stability, 1))
}
export function computeWeightedScore(marks: RubricMark[], missCounts: number[], opts?: { pillar: CardPillar; difficulty?: LeetCodeDifficulty; lcAc?: LeetCodeAcMode; lcMinutes?: number }) {
  let rawScore = 0, weighted = 0, weight = 0
  marks.forEach((mark, i) => { const w = (missCounts[i] ?? 0) >= 2 ? 1.5 : 1; rawScore += score(mark); weighted += w * score(mark); weight += w })
  let weightedRatio = weight ? weighted / weight : 0
  if (opts?.pillar === 'leetcode') {
    weightedRatio *= opts.lcAc === 'with_hint' ? 0.8 : opts.lcAc === 'failed' ? 0.45 : 1
    const target = { Easy: 15, Medium: 20, Hard: 30 }[opts.difficulty ?? 'Medium']
    if (opts.lcMinutes !== undefined && opts.lcMinutes > target) weightedRatio *= Math.max(0.85, 1 - 0.15 * (opts.lcMinutes - target) / target)
  }
  return { rawScore, maxScore: marks.length, weightedRatio }
}
type ReviewOpts = { lcAc?: LeetCodeAcMode; lcMinutes?: number; stuckTags?: StuckTag[] }
function calculate(card: Card, prev: CardProgress | undefined, marks: RubricMark[], todayIso: string, opts?: ReviewOpts) {
  const p = prev ?? createInitialProgress(card)
  const normalized = card.rubric.map((_, i) => marks[i] ?? 'missed')
  const result = computeWeightedScore(normalized, p.rubricMissCounts, { pillar: card.pillar, difficulty: card.difficulty, ...opts })
  const r = result.weightedRatio
  const statusAfter: MasteryStatus = r >= 0.95 && !normalized.includes('missed') ? 'mastered' : r >= 0.6 ? 'fuzzy' : 'wrong'
  const difficulty = clamp(p.difficulty + (statusAfter === 'mastered' ? -0.35 : statusAfter === 'fuzzy' ? 0.3 : 0.9), 1, 10)
  const cap = card.pillar === 'leetcode' ? 30 : 90
  const stability = statusAfter === 'wrong' ? 1 : statusAfter === 'fuzzy' ? Math.max(1.5, 0.65 * p.stability) : p.stability === 0 ? 2 : clamp(p.stability * (1.8 + 0.6 * (1 - computeRetention(p, todayIso))) * (1.15 - 0.04 * difficulty), Math.max(2, p.stability + 1), cap)
  const nextIntervalDays = Math.max(1, Math.round(stability))
  return { ...result, statusAfter, difficulty, stability, nextIntervalDays, nextDueAt: addDays(todayIso, nextIntervalDays), normalized, p }
}
export function previewReviewOutcome(card: Card, prev: CardProgress | undefined, marks: RubricMark[], todayIso: string, opts?: ReviewOpts) {
  const { statusAfter, nextIntervalDays, nextDueAt, rawScore, maxScore, weightedRatio } = calculate(card, prev, marks, todayIso, opts)
  return { statusAfter, nextIntervalDays, nextDueAt, rawScore, maxScore, weightedRatio }
}
export function applyReviewOutcome(card: Card, prev: CardProgress | undefined, marks: RubricMark[], nowIso: string, opts?: ReviewOpts & { mode?: ReviewHistoryEntry['mode']; lastCode?: string }): CardProgress {
  const { p, normalized, statusAfter, difficulty, stability, nextIntervalDays, nextDueAt, rawScore, maxScore, weightedRatio } = calculate(card, prev, marks, nowIso, opts)
  const streak = statusAfter === 'mastered' ? p.streak + 1 : 0
  return {
    ...p, status: statusAfter, difficulty, stability, streak, lapses: p.lapses + Number(statusAfter === 'wrong'),
    inWrongBook: statusAfter === 'wrong' || (p.inWrongBook && streak < 2), intervalDays: nextIntervalDays,
    lastReviewedAt: nowIso, dueAt: nextDueAt, lastScore: rawScore, maxScore,
    rubricMissCounts: normalized.map((mark, i) => Math.max(0, (p.rubricMissCounts[i] ?? 0) + (mark === 'missed' ? 1 : statusAfter === 'mastered' && mark === 'hit' ? -1 : 0))),
    history: [...p.history, { at: nowIso, score: rawScore, maxScore, weightedRatio, statusAfter, mode: opts?.mode ?? 'manual', marks: normalized, lcAc: opts?.lcAc, lcMinutes: opts?.lcMinutes, stuckTags: opts?.stuckTags }],
    ...(card.pillar === 'leetcode' ? { lcMeta: { lastAc: opts?.lcAc ?? p.lcMeta?.lastAc ?? 'independent', lastMinutes: opts?.lcMinutes, stuckTags: opts?.stuckTags ?? [], lastCode: opts?.lastCode ?? p.lcMeta?.lastCode } } : {}),
  }
}
const due = (p: CardProgress | undefined, t: string) => !p || p.status === 'unseen' || !!p.dueAt && p.dueAt <= day(t)
const maxMiss = (p?: CardProgress) => Math.max(0, ...(p?.rubricMissCounts ?? []))
export function computeUrgency(card: Card, progress: CardProgress | undefined, todayIso: string): number {
  return 40 * (1 - computeRetention(progress, todayIso)) + 25 * Number(due(progress, todayIso)) + 15 * Math.min(maxMiss(progress), 3) + 10 * Math.log1p(card.freq) + 10 * Number((progress?.lapses ?? 0) > 0)
}
const ranked = (cards: Card[], map: Record<string, CardProgress>, t: string) => [...cards].sort((a, b) => computeUrgency(b, map[b.id], t) - computeUrgency(a, map[a.id], t))
type RoundOptions = { size?: number; todayIso?: string; chain?: string; category?: string; pillar?: CardPillar; cardIds?: string[] }
export function buildReviewRound(cards: Card[], progressMap: Record<string, CardProgress>, preset: RoundPreset, options: RoundOptions = {}): Card[] {
  const t = options.todayIso ?? today(), size = Math.max(0, Math.floor(options.size ?? 10))
  const filtered = cards.filter(c => (!options.pillar || c.pillar === options.pillar) && (!options.category || c.category === options.category) && (!options.chain || c.chain === options.chain) && (!options.cardIds || options.cardIds.includes(c.id)))
  const sorted = ranked(filtered, progressMap, t)
  if (preset === 'chapter_order') return [...filtered].sort((a,b) => a.sourcePath.localeCompare(b.sourcePath) || a.orderInFile - b.orderInFile)
  if (preset === 'chain') return filtered.filter(c => !!c.chain).sort((a,b) => a.sourcePath.localeCompare(b.sourcePath) || a.orderInFile - b.orderInFile).slice(0, size)
  if (preset === 'balanced') {
    const quotas = ([['bagu',0.5],['leetcode',0.3],['project',0.2]] as const).map(([pillar,ratio]) => ({pillar,n:Math.floor(size*ratio),remainder:size*ratio-Math.floor(size*ratio)}))
    const remaining = size - quotas.reduce((sum,q)=>sum+q.n,0)
    for (const q of [...quotas].sort((a,b)=>b.remainder-a.remainder).slice(0,remaining)) q.n++
    const picks = quotas.flatMap(q=>sorted.filter(c=>c.pillar===q.pillar).slice(0,q.n))
    return [...picks, ...sorted.filter(c => !picks.includes(c))].slice(0, size)
  }
  return sorted.filter(c => {
    const p = progressMap[c.id]
    switch (preset) {
      case 'due_and_wrong': return due(p,t) || p?.inWrongBook
      case 'forgetting_clear': return !!p && p.status !== 'unseen' && (due(p,t) || p.inWrongBook || maxMiss(p) >= 2)
      case 'wrong_book': return p?.inWrongBook
      case 'bagu_only': return c.pillar === 'bagu'
      case 'leetcode_only': return c.pillar === 'leetcode'
      case 'project_only': return c.pillar === 'project'
      default: return true
    }
  }).slice(0,size)
}
export function buildCramCards(cards: Card[], progressMap: Record<string, CardProgress>, todayIso = today()): Card[] {
  return ranked(cards.filter(c => {
    const p = progressMap[c.id]
    return c.pillar === 'project' || !!p?.history.some(h => elapsed(todayIso,h.at) <= 7 && h.marks.includes('missed'))
  }), progressMap, todayIso)
}
export function buildMockInterviewRound(cards: Card[], progressMap: Record<string, CardProgress>, options: { baguCount?: number; projectCount?: number; leetcodeCount?: number; todayIso?: string } = {}): Card[] {
  const sorted = ranked(cards, progressMap, options.todayIso ?? today())
  return [...sorted.filter(c => c.pillar === 'bagu').slice(0,options.baguCount ?? 2), ...sorted.filter(c => c.pillar === 'project').slice(0,options.projectCount ?? 1), ...sorted.filter(c => c.pillar === 'leetcode' && !c.isTemplate).slice(0,options.leetcodeCount ?? 1)]
}
