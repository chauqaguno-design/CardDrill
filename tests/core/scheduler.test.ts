import { describe, it, expect } from 'vitest'
import { applyReviewOutcome,buildCramCards,buildMockInterviewRound,buildReviewRound,computeRetention,computeUrgency,computeWeightedScore,createInitialProgress,previewReviewOutcome } from '../../src/core'
import type { Card, CardPillar, CardProgress, RubricMark } from '../../src/core'
const make=(id='a',pillar:CardPillar='bagu',freq=2,orderInFile=0):Card=>({id,title:id,pillar,section:pillar,category:'test',chain:'chain',freq,tags:[],rubric:['a','b','c','d'],answer:'answer',sourcePath:'cards/test.md',orderInFile,difficulty:pillar==='leetcode'?'Medium':undefined})
const all:RubricMark[]=['hit','hit','hit','hit']
const bad:RubricMark[]=['missed','missed','missed','missed']
const t='2026-12-06'
describe('Rubric-weighted FSRS-Lite',()=>{
  it('initial values and 1.5x forgotten-point weighting',()=>{
    expect(createInitialProgress(make())).toMatchObject({status:'unseen',stability:0,difficulty:5,rubricMissCounts:[0,0,0,0]})
    expect(createInitialProgress(make('b','leetcode')).difficulty).toBe(5.5)
    const s=computeWeightedScore(['hit','missed'],[0,2])
    expect(s).toEqual({rawScore:1,maxScore:2,weightedRatio:0.4})
    expect(computeWeightedScore(['hit','fuzzy'],[0,0]).weightedRatio).toBe(0.75)
  })
  it('algorithm AC and timeout modifiers are multiplicative',()=>{
    expect(computeWeightedScore(all,[],{pillar:'leetcode',difficulty:'Medium',lcAc:'with_hint',lcMinutes:40}).weightedRatio).toBeCloseTo(0.8*0.85)
    expect(computeWeightedScore(all,[],{pillar:'leetcode',lcAc:'failed'}).weightedRatio).toBe(0.45)
    expect(computeWeightedScore(all,[],{pillar:'leetcode',difficulty:'Easy',lcMinutes:15}).weightedRatio).toBe(1)
    expect(computeWeightedScore(all,[],{pillar:'project',lcAc:'failed',lcMinutes:90}).weightedRatio).toBe(1)
  })
  it('preview and apply agree; hit/fuzzy/wrong update stability/difficulty',()=>{
    const c=make(), preview=previewReviewOutcome(c,undefined,all,t)
    const hit=applyReviewOutcome(c,undefined,all,t)
    expect(hit).toMatchObject({status:'mastered',stability:2,difficulty:4.65,dueAt:'2026-12-08',streak:1})
    expect(preview.nextDueAt).toBe(hit.dueAt)
    expect(computeRetention(hit,'2026-12-08')).toBeCloseTo(0.9)
    const fuzzy=applyReviewOutcome(c,hit,['hit','hit','hit','missed'],'2026-12-08')
    expect(fuzzy).toMatchObject({status:'fuzzy',stability:1.5,streak:0,rubricMissCounts:[0,0,0,1]})
    expect(fuzzy.difficulty).toBeCloseTo(4.95)
    const wrong=applyReviewOutcome(c,fuzzy,bad,'2026-12-10')
    expect(wrong).toMatchObject({status:'wrong',stability:1,lapses:1,inWrongBook:true,intervalDays:1,rubricMissCounts:[1,1,1,2]})
    expect(wrong.difficulty).toBeCloseTo(5.85)
    expect(fuzzy.rubricMissCounts).toEqual([0,0,0,1])
  })
  it('auto-clears wrong book only after two mastered reviews and decays counts',()=>{
    const c=make(), wrong=applyReviewOutcome(c,undefined,bad,t)
    const one=applyReviewOutcome(c,wrong,all,'2026-12-07')
    expect(one.inWrongBook).toBe(true);expect(one.rubricMissCounts).toEqual([0,0,0,0])
    const two=applyReviewOutcome(c,one,all,'2026-12-10')
    expect(two.inWrongBook).toBe(false);expect(two.streak).toBe(2);expect(two.lapses).toBe(1)
  })
  it('caps stability at 90/30 and records LC metadata',()=>{
    for(const [pillar,cap] of [['bagu',90],['leetcode',30]] as const){
      const c=make('x',pillar)
      const prev={...createInitialProgress(c),stability:cap,status:'mastered' as const,lastReviewedAt:'2026-01-01'}
      const p=applyReviewOutcome(c,prev,all,t,{lcAc:'independent',lcMinutes:15,stuckTags:['边界错'],lastCode:'code'})
      expect(p.stability).toBe(cap)
      if(pillar==='leetcode')expect(p.lcMeta).toEqual({lastAc:'independent',lastMinutes:15,stuckTags:['边界错'],lastCode:'code'})
    }
  })
  it('ranks overdue high-miss cards, balances and supports specialty presets',()=>{
    const cards=[...Array.from({length:8},(_,i)=>make('b'+i,'bagu',i+1,i)),...Array.from({length:5},(_,i)=>make('l'+i,'leetcode',i+1,i)),...Array.from({length:4},(_,i)=>make('p'+i,'project',i+1,i))]
    const map:Record<string,CardProgress>={b0:applyReviewOutcome(cards[0],undefined,bad,'2026-12-01'),b1:applyReviewOutcome(cards[1],undefined,all,t)}
    map.b0.rubricMissCounts=[3,0,0,0]
    expect(computeUrgency(cards[0],map.b0,t)).toBeGreaterThan(computeUrgency(cards[1],map.b1,t))
    const round=buildReviewRound(cards,map,'balanced',{todayIso:t})
    expect(round.filter(c=>c.pillar==='bagu')).toHaveLength(5)
    expect(round.filter(c=>c.pillar==='leetcode')).toHaveLength(3)
    expect(round.filter(c=>c.pillar==='project')).toHaveLength(2)
    expect(buildReviewRound(cards,map,'wrong_book',{todayIso:t}).map(c=>c.id)).toEqual(['b0'])
    expect(buildReviewRound(cards,map,'forgetting_clear',{todayIso:t}).map(c=>c.id)).toEqual(['b0'])
    expect(buildReviewRound(cards,map,'chain',{chain:'chain',pillar:'bagu',size:3}).map(c=>c.id)).toEqual(['b0','b1','b2'])
    expect(buildCramCards(cards,map,t).map(c=>c.id)).toContain('b0')
    expect(buildCramCards(cards,map,t).filter(c=>c.pillar==='project')).toHaveLength(4)
    expect(buildMockInterviewRound(cards,map,{todayIso:t}).map(c=>c.pillar)).toEqual(['bagu','bagu','project','leetcode'])
  })
})
