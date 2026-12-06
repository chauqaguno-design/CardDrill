import type { Card, CardPillar, CardProgress, MasteryStatus, StuckTag } from './types'
export interface PillarStats { total: number; unseen: number; wrong: number; fuzzy: number; mastered: number; dueCount: number }
export interface ForgottenPoint { cardId: string; cardTitle: string; title: string; point: string; rubricIndex: number; missCount: number; pillar: CardPillar }
export interface StuckMatrixRow { tag: StuckTag; count: number; Easy: number; Medium: number; Hard: number; byCategory: Record<string, number> }
export interface HeatmapDay { date: string; count: number; level: 0 | 1 | 2 | 3 | 4 }
export interface DeckStats extends PillarStats {
  wrongBookCount: number
  highFreqCount: number
  byPillar: Record<CardPillar, PillarStats>
  topForgottenPoints: ForgottenPoint[]
  leetcodeStuckMatrix: StuckMatrixRow[]
  heatmap: HeatmapDay[]
}
const empty = (): PillarStats => ({ total:0, unseen:0, wrong:0, fuzzy:0, mastered:0, dueCount:0 })
const tags: StuckTag[] = ['无思路','转移方程','边界错','超时TLE','复杂度不优','数据结构选错']
export function computeDeckStats(cards: Card[], progressMap: Record<string, CardProgress>, dailyActivity: Record<string, number>, todayIso = new Date().toISOString().slice(0,10)): DeckStats {
  const stats: DeckStats = { ...empty(), wrongBookCount:0, highFreqCount:0, byPillar:{ bagu:empty(), leetcode:empty(), project:empty() }, topForgottenPoints:[], leetcodeStuckMatrix:tags.map(tag => ({tag,count:0,Easy:0,Medium:0,Hard:0,byCategory:Object.create(null) as Record<string,number>})), heatmap:[] }
  for (const c of cards) {
    const p = progressMap[c.id], status: MasteryStatus = p?.status ?? 'unseen'
    for (const group of [stats,stats.byPillar[c.pillar]]) {
      group.total++; group[status]++
      if (status === 'unseen' || !!p?.dueAt && p.dueAt <= todayIso.slice(0,10)) group.dueCount++
    }
    if (p?.inWrongBook) stats.wrongBookCount++
    if (c.freq >= 2) stats.highFreqCount++
    c.rubric.forEach((point, i) => {
      const missCount = p?.rubricMissCounts[i] ?? 0
      if (missCount > 0) stats.topForgottenPoints.push({ cardId:c.id,cardTitle:c.title,title:c.title,point,rubricIndex:i,missCount,pillar:c.pillar })
    })
    if (c.pillar === 'leetcode') {
      const historyTags = p?.history.flatMap(h => h.stuckTags ?? []) ?? []
      for (const tag of historyTags.length ? historyTags : p?.lcMeta?.stuckTags ?? []) {
        const row = stats.leetcodeStuckMatrix.find(r => r.tag === tag)
        if (row) { row.count++; row[c.difficulty ?? 'Medium']++; row.byCategory[c.category]=(row.byCategory[c.category]??0)+1 }
      }
    }
  }
  stats.topForgottenPoints.sort((a,b) => b.missCount - a.missCount)
  stats.topForgottenPoints = stats.topForgottenPoints.slice(0,20)
  for (let offset = 83; offset >= 0; offset--) {
    const date = new Date(Date.parse(todayIso.slice(0,10)) - offset*86400000).toISOString().slice(0,10)
    const count = Math.max(0,dailyActivity[date] ?? 0)
    stats.heatmap.push({ date,count,level: count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4 })
  }
  return stats
}
