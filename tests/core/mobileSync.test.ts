import { describe, expect, it } from 'vitest'
import { mergeProgressStores } from '../../src/core'
import { createDefaultProgressStore, normalizeRemoteBaseUrl, parsePairingInput } from '../../src/bridge'

describe('PC ↔ Mobile progress merge & pairing parser', () => {
  it('normalizes bare LAN IP and extracts baseUrl + 6-digit token from full pairing URL', () => {
    expect(normalizeRemoteBaseUrl('192.168.192.69')).toBe('http://192.168.192.69:5177')
    expect(normalizeRemoteBaseUrl('http://192.168.192.69:5177/')).toBe('http://192.168.192.69:5177')
    expect(parsePairingInput('http://192.168.192.69:5177/?token=984571')).toEqual({
      baseUrl: 'http://192.168.192.69:5177',
      token: '984571'
    })
    expect(parsePairingInput('984571')).toEqual({ token: '984571' })
  })
  it('merges PC and mobile card reviews, notes, daily activity, and Q&A bank without losing either side', () => {
    const pc = createDefaultProgressStore()
    pc.updatedAt = '2026-12-07T02:00:00.000Z'
    pc.dailyActivity['2026-12-07'] = 4
    pc.cards['card-a'] = {
      status: 'mastered', stability: 4, difficulty: 4, streak: 2, lapses: 0, inWrongBook: false,
      intervalDays: 4, lastReviewedAt: '2026-12-07T02:00:00.000Z', dueAt: '2026-12-11',
      lastScore: 3, maxScore: 3, rubricMissCounts: [0, 0, 0], history: [], starred: true, note: 'PC口诀'
    }
    pc.qaBank = [{ id: 'qa-1', askedAt: '2026-12-07T01:00:00Z', question: '什么是MVCC？', answerMarkdown: '多版本并发控制', citedCardIds: [] }]

    const phone = createDefaultProgressStore()
    phone.updatedAt = '2026-12-07T03:00:00.000Z'
    phone.dailyActivity['2026-12-07'] = 6
    phone.cards['card-b'] = {
      status: 'fuzzy', stability: 1.5, difficulty: 5, streak: 1, lapses: 0, inWrongBook: false,
      intervalDays: 1, lastReviewedAt: '2026-12-07T03:00:00.000Z', dueAt: '2026-12-08',
      lastScore: 2, maxScore: 3, rubricMissCounts: [0, 1, 0], history: []
    }
    phone.qaBank = [
      { id: 'qa-1', askedAt: '2026-12-07T01:00:00Z', question: '什么是MVCC？', answerMarkdown: '多版本并发控制', citedCardIds: [], convertedCardId: 'CD-new' },
      { id: 'qa-2', askedAt: '2026-12-07T03:00:00Z', question: '为什么用B+树？', answerMarkdown: '矮胖高扇出', citedCardIds: [] }
    ]

    const merged = mergeProgressStores(pc, phone)
    expect(Object.keys(merged.cards).sort()).toEqual(['card-a', 'card-b'])
    expect(merged.cards['card-a'].note).toBe('PC口诀')
    expect(merged.cards['card-a'].starred).toBe(true)
    expect(merged.dailyActivity['2026-12-07']).toBe(6)
    expect(merged.qaBank).toHaveLength(2)
    expect(merged.qaBank?.find(q => q.id === 'qa-1')?.convertedCardId).toBe('CD-new')
  })
})
