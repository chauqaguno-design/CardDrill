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
