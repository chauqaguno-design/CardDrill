import { describe,it,expect,beforeEach } from 'vitest'
import { searchCards,retrieveRelevantCards,findSimilarCard,computeDeckStats,applyReviewOutcome,parseJudgeResponse,parseDistillResponse,parseDiagnoseResponse,renderSafeMarkdown,buildJudgePrompt,buildProjectFromResumePrompt,buildTutorPrompt,parseTutorResponse,buildQaPrompt,parseQaResponse,encodeMonoWav,uint8ToBase64,formatCliError } from '../../src/core'
import type { Card } from '../../src/core'
import { WebBridge,createDefaultProgressStore,exportBackupJson,importBackupJson } from '../../src/bridge'
const c:Card={id:'java-19',title:'ConcurrentHashMap 如何实现并发安全？',pillar:'bagu',section:'八股',category:'Java',chain:'ConcurrentHashMap',freq:3,tags:['CAS'],rubric:['空桶 CAS','锁桶头'],answer:'volatile 可见性',sourcePath:'cards/java.md',orderInFile:0}
const lc:Card={...c,id:'LC-146',title:'LRU 缓存',pillar:'leetcode',difficulty:'Medium',lcSlug:'lru-cache',rubric:['哈希表','双向链表']}
describe('Search, statistics and CLI protocol',()=>{
  it('matches mixed English/CJK and dedups similar questions',()=>{
    expect(searchCards([c,lc],'concurrenthashmap 并发')).toEqual([c])
    expect(searchCards([c,lc],'volatile')).toEqual([c,lc])
    expect(findSimilarCard([c,lc],'ConcurrentHashMap 如何实现并发安全')).toMatchObject({card:c,similarity:1})
    expect(findSimilarCard([c,lc],'LRU 缓存机制')?.card).toBe(lc)
    expect(findSimilarCard([c,lc],'背包问题')).toBeNull()
  })
  it('counts mastered states, high-frequency, forgotten points, heatmaps and stuck tags',()=>{
    const t='2026-12-06', p=applyReviewOutcome(lc,undefined,['missed','hit'],t,{stuckTags:['边界错','无思路'],lcAc:'failed'})
    const stats=computeDeckStats([c,lc],{[lc.id]:p},{[t]:12,'2026-12-05':4},t)
    expect(stats).toMatchObject({total:2,unseen:1,wrong:1,wrongBookCount:1,highFreqCount:2,dueCount:1})
    expect(stats.byPillar.leetcode.wrong).toBe(1)
    expect(stats.topForgottenPoints[0]).toMatchObject({cardId:lc.id,point:'哈希表',missCount:1})
    expect(stats.leetcodeStuckMatrix.find(r=>r.tag==='边界错')).toMatchObject({count:1,Medium:1})
    expect(stats.heatmap).toHaveLength(84)
    expect(stats.heatmap.at(-1)).toEqual({date:t,count:12,level:4})
    expect(stats.heatmap.at(-2)?.level).toBe(2)
  })
  const judge={rubric_results:[{index:1,status:'missed',reason:'缺少机制'},{index:0,status:'hit',reason:'准确 {CAS}'}],feedback:'反馈',follow_up:{question:'size?',suggested_points:['分片计数']},lc_diagnosis:{time_complexity:'O(n)',stuck_tags:['边界错']}}
  it('extracts strict JSON from noise, fenced JSON and Gemini envelope',()=>{
    const raw='log [INFO]\n'+JSON.stringify({response:'```json\n'+JSON.stringify(judge)+'\n```'})+'\nfinished'
    const result=parseJudgeResponse(raw,2)
    expect(result.rubricResults.map(i=>i.status)).toEqual(['hit','missed'])
    expect(result.followUp?.suggestedPoints).toEqual(['分片计数'])
    expect(result.lcDiagnosis?.stuckTags).toEqual(['边界错'])
    expect(buildJudgePrompt('考官',c,'我的回答')).toContain('rubric_results')
    expect(()=>parseJudgeResponse(JSON.stringify(judge),3)).toThrow()
    expect(()=>parseJudgeResponse(JSON.stringify({...judge,rubric_results:[judge.rubric_results[0],judge.rubric_results[0]]}),2)).toThrow()
  })
  it('validates distill and diagnosis output',()=>{
    const draft={title:'新题',pillar:'bagu',category:'Java',rubric:['原子点'],answer:'答案',tags:[],matched_existing_card_id:c.id}
    expect(parseDistillResponse('noise\n'+JSON.stringify({cards:[draft]}))[0]).toMatchObject({matchedExistingCardId:c.id,title:'新题'})
    expect(()=>parseDistillResponse(JSON.stringify({cards:[{...draft,rubric:[]}]}))).toThrow()
    expect(parseDiagnoseResponse(JSON.stringify({summary:'总结',weak_areas:[{area:'Java',reason:'漏答',action:'复习'}],priority_card_ids:[c.id],today_plan:'练习'}))).toMatchObject({priorityCardIds:[c.id],todayPlan:'练习'})
  })
  it('renders safe headings, code, bold, lists, quotes and HTTPS links',()=>{
    const html=renderSafeMarkdown('## 标题\n### 小标题\n**重点** `x<y`\n- item\n1. first\n> quote\n```js\n<script>alert(1)</script>\n```\n<img src=x onerror=alert(1)>\n[安全](https://example.com) [不安全](javascript:alert(1))')
    expect(html).toContain('<h2>标题</h2>')
    expect(html).toContain('<strong>重点</strong>')
    expect(html).toContain('<code>x&lt;y</code>')
    expect(html).toContain('<ul>')
    expect(html).toContain('<ol>')
    expect(html).toContain('<blockquote>quote</blockquote>')
    expect(html).toContain('href="https://example.com"')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('href="javascript:')
    const rich = renderSafeMarkdown('| 维度 | 结论 |\n| :--- | ---: |\n| **并发** | `O(1)` <script> |\n\n> 💡 面试追问点：如何保证 `$O(\\log N)$`？')
    expect(rich).toContain('<table class="md-table">')
    expect(rich).toContain('<strong>并发</strong>')
    expect(rich).toContain('<code>O(1)</code>')
    expect(rich).toContain('<blockquote class="callout tip">')
    expect(rich).not.toContain('<script>')
  })
  it('encodes 16kHz mono WAV for Gemini CLI voice judge, parses transcript, and formats auth errors',()=>{
    const samples=new Float32Array(4800) // 0.1s at 48kHz -> 1600 samples at 16kHz
    for(let i=0;i<samples.length;i++) samples[i]=Math.sin(i/10)*0.5
    const wav=encodeMonoWav(samples,48000,16000)
    expect(String.fromCharCode(...wav.slice(0,4))).toBe('RIFF')
    expect(String.fromCharCode(...wav.slice(8,12))).toBe('WAVE')
    expect(wav.length).toBe(44 + 1600*2)
    expect(uint8ToBase64(wav).startsWith('UklGR')).toBe(true)

    const voicePrompt=buildJudgePrompt('考官',c,'（见语音）',{audioAttached:true})
    expect(voicePrompt).toContain('@answer.wav')
    const parsed=parseJudgeResponse(JSON.stringify({
      transcript:'空桶用 CAS，冲突时锁桶头节点',
      delivery_feedback:'整体清晰，提到扩容时稍有停顿',
      rubric_results:[{index:0,status:'hit',reason:'准确'},{index:1,status:'hit',reason:'准确'}],
      feedback:'回答不错'
    }),2)
    expect(parsed.transcript).toContain('CAS')
    expect(parsed.deliveryFeedback).toContain('停顿')
    expect(formatCliError('Please set an Auth method (code: 41)','gemini')).toContain('Google 账号登录')
    expect(formatCliError('未找到可执行','agy')).toContain('antigravity.google/cli/install.ps1')
    const agyStreamRaw = JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: JSON.stringify({ rubric_results: [{ index: 0, status: 'hit', reason: '准确' }, { index: 1, status: 'hit', reason: '准确' }], feedback: 'agy 判分通过' }) } })
    expect(parseJudgeResponse(agyStreamRaw, 2).feedback).toBe('agy 判分通过')
    expect(buildProjectFromResumePrompt('项目考官','OrderWeave','订单系统','负责高并发秒杀')).toContain('OrderWeave')
  })
  it('retrieves relevant local cards for RAG Q&A and validates tutor / Q&A JSON contracts',()=>{
    const mvcc:Card={...c,id:'mysql-05',title:'MySQL MVCC 与 ReadView 如何解决幻读？',category:'1.2 MySQL',chain:'MVCC',tags:['InnoDB','MVCC'],rubric:['ReadView 四个字段','undo log 版本链','间隙锁防止当前读幻读'],answer:'快照读用 MVCC，当前读靠临键锁。'}
    const hits=retrieveRelevantCards([c,lc,mvcc],'MVCC 和间隙锁怎么解决幻读的？',{limit:2})
    expect(hits[0].card.id).toBe('mysql-05')
    expect(hits[0].score).toBeGreaterThan(10)

    const tutorPrompt=buildTutorPrompt('费曼教练',mvcc,[])
    expect(tutorPrompt).toContain('core_steps')
    const lesson=parseTutorResponse(JSON.stringify({
      analogy:'把每行数据想象成带时间戳的记账本',
      core_steps:['快照读看 ReadView','当前读加 Next-Key Lock'],
      pitfalls:['误以为 MVCC 能完全消灭当前读幻读'],
      mnemonic:'快照读靠版本链，当前读靠临键锁',
      check_question:'RR 级别下 SELECT FOR UPDATE 会走快照读吗？',
      check_answer:'不会，走当前读并加临键锁。'
    }))
    expect(lesson.coreSteps).toHaveLength(2)
    expect(lesson.mnemonic).toContain('临键锁')

    const qaPrompt=buildQaPrompt('八股助教','MVCC 能防幻读吗？',[{id:mvcc.id,category:mvcc.category,title:mvcc.title,rubric:mvcc.rubric,answer:mvcc.answer}])
    expect(qaPrompt).toContain('retrievedCards')
    const qa=parseQaResponse(JSON.stringify({
      answer_markdown:'**结论**：快照读下基本避免，当前读需配合临键锁。',
      cited_card_ids:['mysql-05','hallucinated-999'],
      suggested_flashcard:{title:'RR 隔离级别下如何彻底解决幻读？',category:'1.2 MySQL',rubric:['快照读 MVCC','当前读临键锁'],answer:'分快照读与当前读讨论。'}
    }),new Set(['mysql-05']))
    expect(qa.citedCardIds).toEqual(['mysql-05'])
    expect(qa.suggestedFlashcard?.title).toContain('幻读')
  })
})
describe('Browser persistence / backup',()=>{
  beforeEach(()=>localStorage.clear())
  it('overlays files and skills, restores progress and exports full backup',async()=>{
    const bridge=new WebBridge(), original=await bridge.loadDeck()
    const path=original.files[0].relativePath
    await bridge.saveMarkdownFile(path,'edited')
    await bridge.saveSkill('interviewer-bagu','edited skill')
    const store=createDefaultProgressStore();store.dailyActivity['2026-12-06']=3
    await bridge.saveProgress(store)
    expect(await bridge.loadProgress()).toEqual(store)
    const deck=await bridge.loadDeck()
    expect(deck.files.find(f=>f.relativePath===path)?.content).toBe('edited')
    expect(deck.skills['interviewer-bagu']).toBe('edited skill')
    const backup=importBackupJson(exportBackupJson(deck,store))
    expect(backup.progress).toEqual(store)
    expect(backup.customFiles).toContainEqual({relativePath:'skills/interviewer-bagu.md',content:'edited skill'})
    expect(()=>importBackupJson('{"customFiles":[{"relativePath":"../escape.md","content":"x"}]}')).toThrow()
  })
})
