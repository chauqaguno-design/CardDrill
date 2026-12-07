import type { CardProgress, DailyPlan, ProgressStore, QaBankEntry } from './types'

function newerCard(a: CardProgress, b: CardProgress): CardProgress {
  const ta = a.lastReviewedAt ?? ''
  const tb = b.lastReviewedAt ?? ''
  const bWins = tb !== ta ? tb > ta : b.history.length >= a.history.length
  const winner = bWins ? b : a
  const other = bWins ? a : b
  return {
    ...winner,
    starred: winner.starred ?? other.starred,
    note: winner.note !== undefined ? winner.note : other.note
  }
}

function mergeDailyPlan(a?: DailyPlan, b?: DailyPlan): DailyPlan | undefined {
  if (!a) return b
  if (!b) return a
  if (b.date !== a.date) return b.date > a.date ? b : a
  return (b.updatedAt ?? '') >= (a.updatedAt ?? '') ? b : a
}

function mergeQaBank(a?: QaBankEntry[], b?: QaBankEntry[]): QaBankEntry[] | undefined {
  if (!a?.length && !b?.length) return undefined
  const byId = new Map<string, QaBankEntry>()
  for (const item of [...(a ?? []), ...(b ?? [])]) {
    if (!item?.id) continue
    const prev = byId.get(item.id)
    if (!prev) {
      byId.set(item.id, item)
    } else {
      byId.set(item.id, {
        ...prev,
        ...item,
        convertedCardId: item.convertedCardId || prev.convertedCardId
      })
    }
  }
  return [...byId.values()].sort((x, y) => (y.askedAt ?? '').localeCompare(x.askedAt ?? ''))
}

/**
 * Conflict-safe two-way merge between PC and Mobile ProgressStores.
 * Preserves newer per-card reviews, max daily counts, union of Q&A bank, and latest daily plan.
 */
export function mergeProgressStores(base: ProgressStore, incoming: ProgressStore): ProgressStore {
  const cards: Record<string, CardProgress> = { ...base.cards }
  for (const [id, inc] of Object.entries(incoming.cards ?? {})) {
    const prev = cards[id]
    cards[id] = prev ? newerCard(prev, inc) : inc
  }

  const dailyActivity: Record<string, number> = { ...base.dailyActivity }
  for (const [day, count] of Object.entries(incoming.dailyActivity ?? {})) {
    if (Number.isFinite(count) && count >= 0) {
      dailyActivity[day] = Math.max(dailyActivity[day] ?? 0, count)
    }
  }

  const qaBank = mergeQaBank(base.qaBank, incoming.qaBank)
  const dailyPlan = mergeDailyPlan(base.dailyPlan, incoming.dailyPlan)
  const incomingNewer = (incoming.updatedAt ?? '') >= (base.updatedAt ?? '')

  return {
    version: 1,
    updatedAt: incomingNewer ? (incoming.updatedAt || new Date().toISOString()) : base.updatedAt,
    cards,
    settings: incomingNewer
      ? { ...base.settings, ...incoming.settings }
      : { ...incoming.settings, ...base.settings },
    dailyActivity,
    ...(dailyPlan ? { dailyPlan } : {}),
    ...(qaBank ? { qaBank } : {})
  }
}
