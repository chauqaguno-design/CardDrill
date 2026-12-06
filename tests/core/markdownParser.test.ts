import { describe, expect, it } from 'vitest'
import { appendCardToMarkdown, bumpCardFreqInMarkdown, parseDeckFiles, serializeCardToMarkdown, validateKnowledgeGraph } from '../../src/core'
import type { DistilledCardDraft } from '../../src/core'

const raw = '# Java\n\n## 后端-Java-19 ConcurrentHashMap 如何工作？\n- chain: ConcurrentHashMap\n- freq: 3\n- tags: CAS, 并发\n\n### 得分点\n- 空桶 CAS\n- 桶头锁\n\n### 完整答案\n**CAS** 与锁。\n'
const path = 'cards/1.八股基础/Java.md'
const draft: DistilledCardDraft = { id:'follow-01', title:'size() 精确吗？',pillar:'bagu',category:'Java',chain:'ConcurrentHashMap',tags:['并发'],rubric:['分片计数'],answer:'不是一致快照。' }
describe('Markdown card parsing',()=>{
  it('parses heading ID, tags, chain, rubric and answer',()=>{
    const [c]=parseDeckFiles([{relativePath:path,content:raw}])
    expect(c).toMatchObject({id:'后端-Java-19',title:'ConcurrentHashMap 如何工作？',pillar:'bagu',category:'Java',chain:'ConcurrentHashMap',freq:3,tags:['CAS','并发'],rubric:['空桶 CAS','桶头锁'],sourcePath:path,orderInFile:0})
    expect(c.answer).toContain('**CAS**')
  })
  it('parses LeetCode metadata and project frontmatter',()=>{
    const lc = '## LC-146 LRU 缓存\n- type: leetcode\n- difficulty: Medium\n- lc_slug: lru-cache\n- is_template: true\n- chain: 链表\n### 得分点\n1. 哈希表\n2. 双向链表\n### 完整答案\nO(1)'
    const pr = '---\nproject: CutSieve\nsubtitle: 本地长视频\n---\n## CS-01 架构\n### 得分点\n- 边界\n### 完整答案\n约束。'
    const [a,b]=parseDeckFiles([{relativePath:'cards/2.算法-LeetCode/链表.md',content:lc},{relativePath:'cards/3.项目深挖/CutSieve.md',content:pr}])
    expect(a).toMatchObject({id:'LC-146',pillar:'leetcode',difficulty:'Medium',lcSlug:'lru-cache',isTemplate:true})
    expect(b).toMatchObject({id:'CS-01',pillar:'project',category:'CutSieve',categorySubtitle:'本地长视频'})
  })
  it('fallback IDs are stable and can be bumped',()=>{
    const input='## 无编号\n### 得分点\n- 一个点\n### 完整答案\n解释'
    const parse=(content:string)=>parseDeckFiles([{relativePath:path,content}])[0]
    const a=parse(input), b=parse(input+'\n')
    expect(a.id).toBe(b.id)
    expect(parseDeckFiles([{relativePath:'cards/1.八股基础/Other.md',content:input}])[0].id).not.toBe(a.id)
    const result=bumpCardFreqInMarkdown(input,a.id)
    expect(result.bumped).toBe(true)
    expect(parse(result.content).freq).toBe(2)
  })
  it('preserves fenced headings and nested answer headings instead of making phantom cards',()=>{
    const content=raw+'\n### 补充\n```md\n## 假标题\n### 得分点\n- not a card\n```\n'
    const cards=parseDeckFiles([{relativePath:path,content}])
    expect(cards).toHaveLength(1)
    expect(cards[0].answer).toContain('### 补充')
    expect(cards[0].answer).toContain('## 假标题')
  })
  it('appends round-trippable follow-up and increments only target freq',()=>{
    const appended=appendCardToMarkdown(raw,draft)
    expect(appended).toContain(serializeCardToMarkdown(draft))
    const bumped=bumpCardFreqInMarkdown(appended,'后端-Java-19')
    expect(bumped.bumped).toBe(true)
    const cards=parseDeckFiles([{relativePath:path,content:bumped.content}])
    expect(cards.map(c=>c.freq)).toEqual([4,1])
    expect(cards[1]).toMatchObject(draft)
    expect(cards[1].orderInFile).toBe(1)
    expect(bumpCardFreqInMarkdown(raw,'unknown')).toEqual({content:raw,bumped:false})
  })
  it('ships all 228 study cards, eight nonempty skills, and an acyclic 180-card knowledge graph',async()=>{
    const { WebBridge }=await import('../../src/bridge')
    const snapshot=await new WebBridge().loadDeck()
    const cards=parseDeckFiles(snapshot.files)
    expect(cards).toHaveLength(228)
    expect(new Set(cards.map(c=>c.id)).size).toBe(228)
    expect(cards.filter(c=>c.pillar==='bagu')).toHaveLength(180)
    expect(cards.filter(c=>c.pillar==='leetcode')).toHaveLength(40)
    expect(cards.filter(c=>c.pillar==='project')).toHaveLength(8)
    expect(cards.filter(c=>c.isTemplate)).toHaveLength(4)
    expect(cards.every(c=>c.rubric.length>=3&&c.answer.trim().length>0)).toBe(true)
    expect(cards.filter(c=>c.pillar==='leetcode').every(c=>c.difficulty&&c.lcSlug&&c.rubric.length>=3&&c.answer.includes('O('))).toBe(true)
    expect(Object.keys(snapshot.skills)).toHaveLength(8)
    expect(Object.values(snapshot.skills).every(s=>s.length>100)).toBe(true)
    const graph=validateKnowledgeGraph(cards)
    expect(graph).toEqual({brokenIds:[],selfLoops:[],cycleIds:[]})
    expect(cards.filter(c=>c.pillar==='bagu').every(c=>(c.prereqs?.length??0)>0||(c.related?.length??0)>0)).toBe(true)
  })
})
