import type { Card } from './types'
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
export function searchCards(cards: Card[], query: string): Card[] {
  const terms = query.trim().split(/\s+/).map(normalized).filter(Boolean)
  return cards.filter(c => {
    const haystack = normalized([c.id,c.title,c.category,c.section,c.chain,c.sourceRef,...c.tags,...c.rubric,c.answer].join(' '))
    return terms.every(t => haystack.includes(t))
  })
}
function similarity(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  if (a.includes(b) || b.includes(a)) return Math.min(a.length,b.length) / Math.max(a.length,b.length) * 0.3 + 0.7
  const grams = (s: string) => Array.from({length: s.length - 1},(_,i) => s.slice(i,i+2))
  const aa = grams(a), bb = grams(b)
  let overlap = 0
  for (const g of aa) { const i = bb.indexOf(g); if (i >= 0) { overlap++; bb.splice(i,1) } }
  return 2 * overlap / Math.max(1,a.length+b.length-2)
}
export function findSimilarCard(cards: Card[], candidateTitle: string): { card: Card; similarity: number } | null {
  const title = normalized(candidateTitle)
  let best: { card: Card; similarity: number } | null = null
  for (const card of cards) {
    const value = similarity(normalized(card.title), title)
    if (value >= 0.65 && (!best || value > best.similarity)) best = { card, similarity: value }
  }
  return best
}

const CJK_STOP = new Set(['什么', '为什', '什么', '怎么', '如何', '区别', '哪些', '一下', '请问', '可以', '这个', '那个', '为什么', '有没有', '是不是'])

function extractQueryTokens(question: string): string[] {
  const lower = question.normalize('NFKC').toLowerCase()
  const tokens = new Set<string>()
  for (const m of lower.matchAll(/[a-z0-9][a-z0-9_+#.-]{1,}/g)) {
    tokens.add(m[0].replace(/\.+$/, ''))
  }
  for (const seg of lower.matchAll(/[\u4e00-\u9fa5]{2,}/g)) {
    const s = seg[0]
    if (s.length <= 4 && !CJK_STOP.has(s)) tokens.add(s)
    for (let i = 0; i < s.length - 1; i++) {
      const bi = s.slice(i, i + 2)
      if (!CJK_STOP.has(bi)) tokens.add(bi)
    }
  }
  return [...tokens]
}

/** Zero-dependency local RAG retriever over bundled & custom cards (<5ms across 228 cards). */
export function retrieveRelevantCards(
  cards: Card[],
  question: string,
  opts?: { activeCardId?: string; limit?: number }
): Array<{ card: Card; score: number }> {
  const tokens = extractQueryTokens(question)
  const limit = opts?.limit ?? 4
  if (!tokens.length) {
    const active = opts?.activeCardId ? cards.find(c => c.id === opts.activeCardId) : undefined
    return active ? [{ card: active, score: 1 }] : []
  }

  const scored: Array<{ card: Card; score: number }> = []
  for (const card of cards) {
    const titleText = card.title.toLowerCase()
    const metaText = [card.id, card.category, card.chain ?? '', ...card.tags].join(' ').toLowerCase()
    const rubricText = card.rubric.join(' ').toLowerCase()
    const answerText = card.answer.toLowerCase()

    let score = 0
    for (const t of tokens) {
      const isAscii = /^[a-z0-9]/.test(t)
      const boost = isAscii ? 1.4 : 1
      if (titleText.includes(t)) score += 5 * boost
      if (metaText.includes(t)) score += 3.5 * boost
      if (rubricText.includes(t)) score += 2.2 * boost
      if (answerText.includes(t)) score += 1 * boost
    }
    if (opts?.activeCardId && card.id === opts.activeCardId) score += 6
    if (score > 0) scored.push({ card, score })
  }

  return scored.sort((a, b) => b.score - a.score || b.card.freq - a.card.freq).slice(0, limit)
}
