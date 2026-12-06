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
  it('marks checklist points with clicks, shortcuts, preview and saves progress',async()=>{
    const w=await mountApp()
    const checklist=()=>w.findAll('[data-rubric-index]')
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
    let count=0
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>({ok:true,json:async()=>url.includes('/status')
      ? {gemini:true,codex:false,mode:'web-dev'}
      : {ok:true,raw:JSON.stringify({rubric_results:Array.from({length:count},(_,index)=>({index,status:index===0?'fuzzy':'hit',reason:'判分依据'})),feedback:'检查关键点',follow_up:{question:'测试追问：进一步解释关键机制？',suggested_points:['解释原因','说明边界']}})}})))
    const w=await mountApp()
    count=w.findAll('[data-rubric-index]').length
    await w.findAll('.segmented button')[1].trigger('click')
    await w.get('.answer-input textarea').setValue('我的独立解释')
    await w.findAll('.answer-input button').find(b=>b.text().includes('CLI 判分'))!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-rubric-index]')[0].classes()).toContain('fuzzy')
    expect(w.text()).toContain('判分依据')
    expect(w.text()).toContain('测试追问')
    await w.get('.follow-up button').trigger('click')
    await flushPromises()
    expect((await getPlatformBridge().loadDeck()).files.some(f=>f.content.includes('测试追问：进一步解释关键机制？'))).toBe(true)
    expect(w.find('.follow-up').exists()).toBe(false)
  })
})
