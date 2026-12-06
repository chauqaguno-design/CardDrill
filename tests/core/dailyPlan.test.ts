import { describe, expect, it } from 'vitest'
import {
  applyReviewOutcome, buildDailyPlan, buildDailyPlanPrompt, computeAdaptiveQuotas,
  DEFAULT_DAILY_QUOTAS, getLearningStage, parseDailyPlanResponse, resolveKnowledgeLinks,
  topoSortCards, validateKnowledgeGraph, type Card, type CardProgress
} from '../../src/core'

const make = (id: string, overrides: Partial<Card> = {}): Card => ({
  id, title: '题目 ' + id, pillar: 'bagu', section: '1.八股基础', category: '1.1 Java基础与并发',
  chain: '基础', freq: 5, tags: [], rubric: ['a', 'b', 'c'], answer: '答案',
  sourcePath: 'cards/1.八股基础/1.1.md', orderInFile: 0, ...overrides
})

describe('Daily plan & knowledge graph engine', () => {
  it('classifies cards into learn, review, and consolidate stages', () => {
    const c = make('b1')
    expect(getLearningStage(undefined)).toBe('learn')
    const wrong = applyReviewOutcome(c, undefined, ['missed', 'missed', 'missed'], '2026-12-01')
    expect(getLearningStage(wrong)).toBe('review')
    const earlyMastered = applyReviewOutcome(c, undefined, ['hit', 'hit', 'hit'], '2026-12-01')
    expect(getLearningStage(earlyMastered)).toBe('review')
    expect(getLearningStage({ ...earlyMastered, stability: 10 })).toBe('consolidate')
  })

  it('orders new learning cards topologically so prerequisites appear before dependents', () => {
    const advanced = make('adv', { orderInFile: 0, prereqs: ['base'] })
    const base = make('base', { orderInFile: 1 })
    const sorted = topoSortCards([advanced, base], {})
    expect(sorted.map(c => c.id)).toEqual(['base', 'adv'])
  })

  it('adapts daily quotas automatically under heavy mistake load and builds multi-stage blocks', () => {
    const today = '2026-12-07'
    const bagu = Array.from({ length: 12 }, (_, i) => make(`b-${i}`, {
      category: i < 6 ? '1.2 MySQL' : '1.3 Redis',
      sourcePath: i < 6 ? 'cards/1.八股基础/1.2.md' : 'cards/1.八股基础/1.3.md',
      orderInFile: i
    }))
    const lc = [make('LC-1', { pillar: 'leetcode', category: '哈希', difficulty: 'Easy', lcSlug: 'two-sum' })]
    const proj = [make('CS-01', { pillar: 'project', category: 'CutSieve' })]
    const all = [...bagu, ...lc, ...proj]

    const map: Record<string, CardProgress> = {}
    // 6 recent wrong answers -> high weak rate should reduce baguLearn
    for (let i = 0; i < 6; i++) {
      map[`b-${i}`] = applyReviewOutcome(bagu[i], undefined, ['missed', 'missed', 'missed'], '2026-12-05')
    }
    // 1 long-stability due mastered card -> consolidate block
    map['b-6'] = {
      ...applyReviewOutcome(bagu[6], undefined, ['hit', 'hit', 'hit'], '2026-11-20'),
      stability: 12, dueAt: '2026-12-06'
    }

    const adapted = computeAdaptiveQuotas(DEFAULT_DAILY_QUOTAS, all, map, today)
    expect(adapted.quotas.baguLearn).toBeLessThan(DEFAULT_DAILY_QUOTAS.baguLearn)
    expect(adapted.quotas.baguReviewCap).toBeGreaterThan(DEFAULT_DAILY_QUOTAS.baguReviewCap)

    const plan = buildDailyPlan(all, map, today, DEFAULT_DAILY_QUOTAS)
    expect(plan.blocks.map(b => b.id)).toEqual(['bagu-review', 'bagu-consolidate', 'bagu-learn', 'leetcode-daily', 'project-daily'])
    expect(plan.blocks.find(b => b.id === 'bagu-consolidate')?.cardIds).toEqual(['b-6'])
    expect(plan.blocks.find(b => b.id === 'bagu-learn')?.cardIds).toHaveLength(adapted.quotas.baguLearn)
  })

  it('resolves bidirectional cross-domain links, dependents, and catches invalid graph cycles', () => {
    const os = make('os-17', { category: '1.6 操作系统', title: '零拷贝' })
    const mq = make('mq-06', { category: '1.7 Spring与消息队列', title: 'Kafka 高吞吐', prereqs: ['os-17'], related: [{ id: 'os-17', reason: '底层依赖 sendfile' }] })
    const redis = make('rd-12', { category: '1.3 Redis', title: 'Redis 单线程', related: [{ id: 'mq-06', reason: '对比高吞吐 I/O 架构' }] })

    const mqLinks = resolveKnowledgeLinks(mq, [os, mq, redis], {})
    expect(mqLinks.prereqs[0]).toMatchObject({ card: os, unmet: true })
    expect(mqLinks.related.find(r => r.card.id === 'rd-12')).toMatchObject({ crossDomain: true, reason: '对比高吞吐 I/O 架构' })

    const osLinks = resolveKnowledgeLinks(os, [os, mq, redis], {})
    expect(osLinks.dependents.map(d => d.card.id)).toEqual(['mq-06'])

    const cyclic = validateKnowledgeGraph([
      make('x', { prereqs: ['y'] }),
      make('y', { prereqs: ['x'] })
    ])
    expect(cyclic.cycleIds.sort()).toEqual(['x', 'y'])
  })

  it('parses and clamps Gemini plan-daily JSON output safely', () => {
    const prompt = buildDailyPlanPrompt('教练 skill', { today: '2026-12-07' })
    expect(prompt).toContain('adjusted_quotas')
    const parsed = parseDailyPlanResponse(JSON.stringify({
      response: JSON.stringify({
        summary: '先清错题再学新章',
        rationale: '近 7 天错误率偏高，减少新学聚焦 MySQL',
        focus_category: '1.2 MySQL',
        adjusted_quotas: { baguLearn: 4, baguReviewCap: 16, leetcode: 2, project: 1 },
        priority_card_ids: ['后端-MySQL-01']
      })
    }))
    expect(parsed).toMatchObject({
      focusCategory: '1.2 MySQL',
      adjustedQuotas: { baguLearn: 4, baguReviewCap: 16, leetcode: 2, project: 1 },
      priorityCardIds: ['后端-MySQL-01']
    })
  })
})
