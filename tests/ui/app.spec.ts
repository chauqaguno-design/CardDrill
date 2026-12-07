import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App.vue'
import { getPlatformBridge } from '../../src/bridge'

let wrapper: VueWrapper
async function mountApp() {
  wrapper=mount(App,{attachTo:document.body})
  await flushPromises();await nextTick()
  return wrapper
}
async function key(key:string,options:KeyboardEventInit={}) {
  window.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,...options}))
  await nextTick();await flushPromises()
}
beforeEach(()=>{
  localStorage.clear()
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:false})))
})
afterEach(()=>{wrapper?.unmount();vi.unstubAllGlobals();localStorage.clear()})
describe('CardDrill 工作台',()=>{
  it('renders the bundled three-pillar deck and project tree',async()=>{
    const w=await mountApp()
    expect(w.text()).toContain('CardDrill')
    for(const text of ['八股基础','算法 LeetCode','项目深挖','CutSieve'])expect(w.text()).toContain(text)
    expect(w.findAll('.queue-card').length).toBeGreaterThan(0)
    await w.get('[data-view="all"]').trigger('click')
    expect(w.findAll('.data-table tbody tr').length).toBeGreaterThan(10)
    expect(w.text()).toContain('练习此题')
  })
  it('hides rubric until revealed, then marks checklist points, previews and saves progress',async()=>{
    const w=await mountApp()
    const checklist=()=>w.findAll('[data-rubric-index]')
    expect(checklist()).toHaveLength(0)
    expect(w.find('[data-testid="rubric-hidden"]').exists()).toBe(true)
    await key('1',{code:'Digit1'})
    await key('a')
    expect(checklist()).toHaveLength(0)
    await w.get('[data-testid="reveal-rubric"]').trigger('click')
    const count=checklist().length
    expect(count).toBeGreaterThanOrEqual(2)
    const firstCardId=w.get('.queue-card.active .queue-meta > span:first-child').text()
    await checklist()[0].trigger('click')
    expect(checklist()[0].classes()).toContain('hit')
    expect(w.get('[data-testid="review-preview"]').text()).toContain('得分 1/'+count)
    await key('1',{code:'Digit1'})
    expect(checklist()[0].classes()).toContain('missed')
    await key('@',{code:'Digit2',shiftKey:true})
    expect(checklist()[1].classes()).toContain('fuzzy')
    expect(w.get('[data-testid="review-preview"]').text()).toContain('0.5/'+count)
    await key('a')
    expect(checklist().every(r=>r.classes().includes('hit'))).toBe(true)
    expect(w.get('[data-testid="review-preview"]').text()).toContain('答对')
    await key('Enter')
    expect(checklist()).toHaveLength(0)
    const store=await getPlatformBridge().loadProgress()
    expect(store.cards[firstCardId]?.status).toBe('mastered')
    expect(store.cards[firstCardId]?.history).toHaveLength(1)
    expect(Object.values(store.dailyActivity).reduce((a,b)=>a+b,0)).toBe(1)
    expect(w.get('.queue-progress').text()).toContain('已完成 1')
  })
  it('switches cram, mock and stats without recording a cram review',async()=>{
    const w=await mountApp()
    await w.get('[data-view="cram"]').trigger('click')
    expect(w.text()).toContain('考前 30 分钟急救')
    expect(w.findAll('.cram-card').length).toBeGreaterThan(0)
    await key('ArrowDown')
    expect(Object.keys((await getPlatformBridge().loadProgress()).cards)).toHaveLength(0)
    await w.get('[data-view="mock"]').trigger('click')
    expect(w.text()).toContain('开始模拟面试')
    await w.get('[data-view="stats"]').trigger('click')
    expect(w.text()).toContain('最近 12 周学习活动')
    expect(w.findAll('.heatmap > div')).toHaveLength(84)
    expect(w.text()).toContain('生成今日遗忘清零处方')
  })
  it('switches eye-care themes and clamps font scale',async()=>{
    const w=await mountApp()
    for(const theme of ['dark','warm','reader']){
      await w.get('[data-theme-choice="'+theme+'"]').trigger('click')
      expect(w.get('#card-drill').attributes('data-theme')).toBe(theme)
    }
    await w.get('[aria-label="A+"]').trigger('click')
    expect(w.get('.zoom-group').text()).toContain('105%')
    await w.get('[aria-label="A-"]').trigger('click')
    expect(w.get('.zoom-group').text()).toContain('100%')
    for(let i=0;i<9;i++)await w.get('[aria-label="A+"]').trigger('click')
    expect(w.get('.zoom-group').text()).toContain('130%')
    await flushPromises()
    expect((await getPlatformBridge().loadProgress()).settings.theme).toBe('reader')
  })
  it('keeps mock review isolated until missed points are intentionally queued',async()=>{
    const w=await mountApp()
    await w.get('[data-view="mock"]').trigger('click')
    await w.findAll('.preset-grid button').find(b=>b.text()==='综合 30 分钟')!.trigger('click')
    await w.findAll('button').find(b=>b.text()==='开始模拟面试')!.trigger('click')
    expect(w.findAll('[data-rubric-index]')).toHaveLength(0)
    await w.get('[data-testid="reveal-rubric"]').trigger('click')
    await w.get('[data-testid="submit-review"]').trigger('click')
    await w.findAll('button').find(b=>b.text()==='结束面试')!.trigger('click')
    expect(w.text()).toContain('模拟面试评分卡')
    expect(Object.keys((await getPlatformBridge().loadProgress()).cards)).toHaveLength(0)
    await w.findAll('button').find(b=>b.text()==='将本场漏点写入遗忘队列')!.trigger('click')
    await flushPromises()
    const p=await getPlatformBridge().loadProgress()
    expect(Object.values(p.cards)).toHaveLength(1)
    expect(Object.values(p.cards)[0].history[0].mode).toBe('mock_interview')
    expect(Object.values(p.cards)[0].rubricMissCounts.every(n=>n===1)).toBe(true)
  })
  it('fills rubric from CLI results and appends the follow-up to its Markdown chain',async()=>{
    let count=4
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>({ok:true,json:async()=>url.includes('/status')
      ? {agy:true,gemini:true,codex:false,mode:'web-dev'}
      : {ok:true,raw:JSON.stringify({rubric_results:Array.from({length:count},(_,index)=>({index,status:index===0?'fuzzy':'hit',reason:'判分依据'})),feedback:'检查关键点',follow_up:{question:'测试追问：进一步解释关键机制？',suggested_points:['解释原因','说明边界']}})}})))
    const w=await mountApp()
    expect(w.findAll('[data-rubric-index]')).toHaveLength(0)
    await w.findAll('.segmented button')[1].trigger('click')
    expect(w.findAll('[data-rubric-index]')).toHaveLength(0)
    await w.get('.answer-input textarea').setValue('我的独立解释')
    await w.findAll('.answer-input button').find(b=>b.text().includes('CLI 判分'))!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-rubric-index]').length).toBeGreaterThanOrEqual(2)
    expect(w.findAll('[data-rubric-index]')[0].classes()).toContain('fuzzy')
    expect(w.text()).toContain('判分依据')
    expect(w.text()).toContain('测试追问')
    await w.get('.follow-up button').trigger('click')
    await flushPromises()
    expect((await getPlatformBridge().loadDeck()).files.some(f=>f.content.includes('测试追问：进一步解释关键机制？'))).toBe(true)
    expect(w.find('.follow-up').exists()).toBe(false)
  })
  it('isolates bagu chapters, LeetCode and projects into separate study queues and scoped counts',async()=>{
    const w=await mountApp()
    // Default boots strictly into 八股基础 (240), never mixing LeetCode or CutSieve
    expect(w.get('[data-testid="scoped-counts"]').text()).toContain('八股基础 240')
    expect(w.findAll('.queue-card .queue-meta > span:first-child').every(s=>s.text().startsWith('后端-'))).toBe(true)

    // Clicking a single bagu chapter directly starts reciting that chapter in order
    await w.get('[data-bagu-chapter="1.2 MySQL"]').trigger('click')
    await nextTick()
    expect(w.get('[data-testid="scoped-counts"]').text()).toContain('1.2 MySQL 34')
    const mysqlIds=w.findAll('.queue-card .queue-meta > span:first-child').map(s=>s.text())
    expect(mysqlIds).toHaveLength(34)
    expect(mysqlIds.every(id=>id.startsWith('后端-MySQL-'))).toBe(true)

    // Clicking 算法 LeetCode isolates stats and queue to LeetCode only
    await w.get('[data-pillar-section="leetcode"]').trigger('click')
    await nextTick()
    expect(w.get('[data-testid="scoped-counts"]').text()).toContain('算法 LeetCode 40')
    expect(w.findAll('.queue-card .queue-meta > span:first-child').every(s=>s.text().startsWith('LC-') || s.text().startsWith('TPL-'))).toBe(true)

    // Clicking CutSieve project isolates stats and queue strictly to CutSieve
    await w.get('[data-project-item="CutSieve"]').trigger('click')
    await nextTick()
    expect(w.get('[data-testid="scoped-counts"]').text()).toContain('项目 · CutSieve 8')
    expect(w.findAll('.queue-card .queue-meta > span:first-child').every(s=>s.text().startsWith('CS-'))).toBe(true)
  })
  it('creates an independent second project deck isolated from CutSieve',async()=>{
    const w=await mountApp()
    await w.get('[data-testid="new-project-btn"]').trigger('click')
    await nextTick()
    const body=document.body
    const setInput=(selector:string,value:string)=>{
      const el=body.querySelector(selector) as HTMLInputElement|HTMLTextAreaElement
      el.value=value
      el.dispatchEvent(new Event('input',{bubbles:true}))
    }
    setInput('[data-testid="project-name-input"]','OrderWeave')
    setInput('[data-testid="project-subtitle-input"]','分布式订单与库存一致性实践')
    setInput('[data-testid="project-title-input"]','OrderWeave 如何保证高并发扣库存不超卖？')
    setInput('[data-testid="project-rubric-input"]','Redis Lua 原子预扣库存\nMQ 异步削峰落库\n数据库条件更新防负数兜底')
    setInput('[data-testid="project-answer-input"]','分层削峰 + Lua 原子预扣 + MySQL `count > 0` 兜底。')
    ;(body.querySelector('[data-testid="create-project-submit"]') as HTMLButtonElement).click()
    await flushPromises();await nextTick()
    expect(w.find('[data-project-item="CutSieve"]').exists()).toBe(true)
    expect(w.find('[data-project-item="OrderWeave"]').exists()).toBe(true)
    expect(w.get('[data-testid="scoped-counts"]').text()).toContain('项目 · OrderWeave 1')
    expect(w.findAll('.queue-card')).toHaveLength(1)
    expect(w.text()).toContain('OrderWeave 如何保证高并发扣库存不超卖？')
  })
  it('opens Daily Plan with explicit chapter badges and adapts plan via CLI skill',async()=>{
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>({ok:true,json:async()=>url.includes('/status')
      ? {agy:true,gemini:true,codex:false,mode:'web-dev'}
      : {ok:true,raw:JSON.stringify({summary:'聚焦 MySQL 先清复习',rationale:'优先吃透 InnoDB 与 MVCC',focus_category:'1.2 MySQL',adjusted_quotas:{baguLearn:4,baguReviewCap:14,leetcode:2,project:1},priority_card_ids:['后端-MySQL-01']})}})))
    const w=await mountApp()
    await w.get('[data-view="plan"]').trigger('click')
    await nextTick()
    expect(w.text()).toContain('今日学习计划')
    expect(w.find('[data-plan-block="bagu-learn"]').exists()).toBe(true)
    expect(w.find('[data-plan-block="leetcode-daily"]').exists()).toBe(true)
    expect(w.find('.plan-card-row .chapter-pill').exists()).toBe(true)
    await w.get('[data-testid="ai-adapt-plan"]').trigger('click')
    await flushPromises();await nextTick()
    expect(w.text()).toContain('聚焦 MySQL 先清复习')
    expect(w.text()).toContain('优先吃透 InnoDB 与 MVCC')
    await w.get('[data-testid="start-next-plan-block"]').trigger('click')
    await nextTick()
    expect(w.findAll('.queue-card').length).toBeGreaterThan(0)
  })
  it('shows unmet prereq nudge, cross-domain knowledge links, and returns via jump stack',async()=>{
    const w=await mountApp()
    await w.get('[data-bagu-chapter="1.7 Spring与消息队列"]').trigger('click')
    await nextTick()
    const kafkaBtn=w.findAll('.queue-card').find(b=>b.text().includes('Kafka 为什么吞吐高'))!
    await kafkaBtn.trigger('click')
    await nextTick()
    expect(w.find('[data-testid="prereq-nudge"]').exists()).toBe(true)
    expect(w.find('[data-testid="knowledge-links"]').text()).toContain('1.6 操作系统')
    await w.get('[data-prereq-jump="后端-OS-16"]').trigger('click')
    await nextTick()
    expect(w.get('.question-title').text()).toContain('Page Cache')
    expect(w.get('[data-testid="jump-return-bar"]').text()).toContain('Kafka 为什么吞吐高')
    await w.get('[data-testid="jump-return-btn"]').trigger('click')
    await nextTick()
    expect(w.get('.question-title').text()).toContain('Kafka 为什么吞吐高')
  })
  it('supports Ctrl+Z undo after submit, starring with personal mnemonic note in cram, and CLI Ping diagnosis',async()=>{
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>({ok:url.includes('/status'),json:async()=>url.includes('/status')
      ? {agy:true,gemini:true,codex:false,mode:'web-dev'}
      : {ok:false,error:'Please set an Auth method (code: 41)'}})))
    const w=await mountApp()
    expect(w.find('[data-testid="onboarding-bar"]').exists()).toBe(true)
    const firstTitle=w.get('.question-title').text()
    const firstId=w.get('.queue-card.active .queue-meta > span:first-child').text()

    // Star card + add personal mnemonic note
    await w.get('[data-testid="star-card-btn"]').trigger('click')
    await w.get('[data-testid="toggle-note-btn"]').trigger('click')
    await w.get('[data-testid="personal-note-input"]').setValue('口诀：先算hash找桶，再equals比对')
    await w.get('[data-testid="personal-note-input"]').trigger('blur')
    await flushPromises()

    // Submit then undo via toast button
    await w.get('[data-testid="reveal-rubric"]').trigger('click')
    await w.get('[data-testid="submit-review"]').trigger('click')
    await flushPromises();await nextTick()
    expect(w.get('.queue-progress').text()).toContain('已完成 1')
    expect(w.find('[data-testid="undo-submit-btn"]').exists()).toBe(true)
    await w.get('[data-testid="undo-submit-btn"]').trigger('click')
    await flushPromises();await nextTick()
    expect(w.get('.question-title').text()).toBe(firstTitle)
    expect(w.get('.queue-progress').text()).toContain('已完成 0')
    expect((await getPlatformBridge().loadProgress()).cards[firstId]?.history ?? []).toHaveLength(0)

    // Starred card & mnemonic note show up in Cram Mode
    await w.get('[data-view="cram"]').trigger('click')
    await nextTick()
    expect(w.text()).toContain('★ 重点收藏')
    expect(w.text()).toContain('口诀：先算hash找桶，再equals比对')

    // CLI Ping surfaces friendly auth instructions
    await w.get('.settings-btn').trigger('click')
    await nextTick()
    ;(document.body.querySelector('[data-testid="ping-cli-btn"]') as HTMLButtonElement).click()
    await flushPromises();await nextTick()
    expect(document.body.querySelector('[data-testid="ping-cli-result"]')?.textContent).toContain('登录')
  })
  it('runs AI Feynman Teaching Stage without polluting FSRS stats and saves mnemonic to personal note',async()=>{
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>({ok:true,json:async()=>url.includes('/status')
      ? {agy:true,gemini:true,codex:false,mode:'web-dev'}
      : {ok:true,raw:JSON.stringify({
          analogy:'把对象头想象成每个包裹上的快递面单',
          core_steps:['步骤1：先看哈希桶定位','步骤2：冲突时退化链表或红黑树'],
          pitfalls:['忘记 2 的幂次扩容位运算条件'],
          mnemonic:'数组加链表，长八转红黑，扩容翻一倍',
          check_question:'为什么树化还要要求数组长度 >= 64？',
          check_answer:'数组太短时优先扩容比直接树化更划算。'
        })}})))
    const w=await mountApp()
    const firstId=w.get('.queue-card.active .queue-meta > span:first-child').text()
    await w.get('[data-testid="start-tutor-btn"]').trigger('click')
    await flushPromises();await nextTick()
    expect(w.get('[data-testid="tutor-panel"]').text()).toContain('快递面单')
    expect(w.get('[data-testid="tutor-panel"]').text()).toContain('数组加链表，长八转红黑，扩容翻一倍')
    await w.get('[data-testid="apply-mnemonic-btn"]').trigger('click')
    await flushPromises();await nextTick()
    const progress=await getPlatformBridge().loadProgress()
    expect(progress.cards[firstId]?.note).toBe('数组加链表，长八转红黑，扩容翻一倍')
    expect(progress.cards[firstId]?.history ?? []).toHaveLength(0)
    await w.get('[data-testid="finish-tutor-btn"]').trigger('click')
    await nextTick()
    expect(w.find('[data-testid="tutor-panel"]').exists()).toBe(false)
  })
  it('supports Local-RAG Q&A Drawer, archives to Question Bank, converts Q&A to flashcard, and forwards model + thinking level',async()=>{
    const runBodies: Record<string,unknown>[] = []
    vi.stubGlobal('fetch',vi.fn(async (url:string, init?: RequestInit)=>{
      if (url.includes('/status')) return {ok:true,json:async()=>({agy:true,gemini:true,codex:false,mode:'web-dev'})}
      const parsed=JSON.parse(String(init?.body ?? '{}'))
      runBodies.push(parsed)
      if (String(parsed.prompt).includes('{"ok":true}')) {
        return {ok:true,json:async()=>({ok:true,raw:'{"ok":true}'})}
      }
      return {ok:true,json:async()=>({ok:true,raw:JSON.stringify({
        answer_markdown:'**核心结论**：快照读走 MVCC ReadView，当前读靠 Next-Key Lock 防止幻读。',
        cited_card_ids:['后端-MySQL-05'],
        suggested_flashcard:{
          title:'问答沉淀：MVCC 与间隙锁如何协作防止幻读？',
          category:'1.2 MySQL',
          chain:'事务与MVCC',
          rubric:['快照读依赖 ReadView + undo log 版本链','当前读依赖 Next-Key Lock 锁住间隙','幻读在 RR 下分两种读讨论'],
          answer:'快照读靠 MVCC，当前读靠临键锁。'
        }
      })})}
    }))
    const w=await mountApp()

    // 1. Configure model (Gemini 4 Neon) & thinking effort (high) in Settings and verify Ping forwards both
    await w.get('.settings-btn').trigger('click')
    await nextTick()
    const modelInput=document.body.querySelector('[data-testid="cli-model-input"]') as HTMLInputElement
    modelInput.value='Gemini 4 Neon'
    modelInput.dispatchEvent(new Event('change',{bubbles:true}))
    const thinkSelect=document.body.querySelector('[data-testid="cli-thinking-select"]') as HTMLSelectElement
    thinkSelect.value='high'
    thinkSelect.dispatchEvent(new Event('change',{bubbles:true}))
    await flushPromises();await nextTick()
    ;(document.body.querySelector('[data-testid="ping-cli-btn"]') as HTMLButtonElement).click()
    await flushPromises();await nextTick()
    expect(runBodies[0]).toMatchObject({provider:'agy',model:'Gemini 4 Neon',thinking:'high'})
    expect(document.body.querySelector('[data-testid="ping-cli-result"]')?.textContent).toContain('Gemini 4 Neon')
    ;(document.body.querySelector('.toolbox-modal .close-button') as HTMLButtonElement).click()
    await nextTick()

    // 2. Open Q&A drawer, see live local-RAG preview chips, ask question, verify archived & converted
    await w.get('[data-testid="open-qa-drawer"]').trigger('click')
    await nextTick()
    const qInput=document.body.querySelector('[data-testid="qa-question-input"]') as HTMLTextAreaElement
    qInput.value='MySQL MVCC 和间隙锁是怎么协作解决幻读的？'
    qInput.dispatchEvent(new Event('input',{bubbles:true}))
    await nextTick()
    expect(document.body.querySelector('[data-testid="qa-rag-preview"]')?.textContent).toContain('MySQL')
    ;(document.body.querySelector('[data-testid="qa-submit-btn"]') as HTMLButtonElement).click()
    await flushPromises();await nextTick()
    expect(document.body.querySelector('[data-testid="qa-answer-panel"]')?.textContent).toContain('Next-Key Lock')
    expect(runBodies.at(-1)).toMatchObject({provider:'agy',model:'Gemini 4 Neon',thinking:'high'})

    // 3. Convert Q&A to real flashcard & check Question Bank view
    ;(document.body.querySelector('[data-testid="qa-convert-card-btn"]') as HTMLButtonElement).click()
    await flushPromises();await nextTick()
    expect((await getPlatformBridge().loadDeck()).files.some(f=>f.content.includes('问答沉淀：MVCC 与间隙锁如何协作防止幻读？'))).toBe(true)
    ;(document.body.querySelector('[data-testid="open-qa-bank-from-drawer"]') as HTMLButtonElement).click()
    await nextTick()
    expect(w.get('[data-testid="qa-bank-view"]').text()).toContain('MySQL MVCC 和间隙锁是怎么协作解决幻读的？')
    expect(w.get('[data-testid="qa-bank-view"]').text()).toContain('已转卡 · 去复习')
  })
})
