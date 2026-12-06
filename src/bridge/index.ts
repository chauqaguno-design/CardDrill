import type { AppSettings, CliAvailability, CliProvider, DeckSnapshot, MarkdownFileEntry, PlatformBridge, ProgressStore, SkillId, ThinkingEffort } from '../core/types'
const PROGRESS = 'carddrill_progress_v1', FILES = 'carddrill_custom_files_v1', SKILLS = 'carddrill_custom_skills_v1'
const bundled = import.meta.glob('../../deck/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string,string>
const skillIds: SkillId[] = ['interviewer-bagu','interviewer-algo','interviewer-project','distill-xiaolin','diagnose-forgetting','plan-daily','tutor-bagu','qa-assistant']
const now = () => new Date().toISOString()
export function createDefaultProgressStore(): ProgressStore {
  return { version:1, updatedAt:now(), cards:{}, settings:{ theme:'auto',fontScale:100,roundSize:10,cliProvider:'gemini' }, dailyActivity:{} }
}
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
function write(key: string, value: unknown) { localStorage.setItem(key,JSON.stringify(value)) }
function normalizeProgress(value: unknown): ProgressStore {
  if (!value || typeof value !== 'object') throw new Error('无效进度备份')
  const p = value as ProgressStore
  if (p.version !== 1 || !p.cards || typeof p.cards !== 'object' || Array.isArray(p.cards) || !p.dailyActivity || typeof p.dailyActivity !== 'object' || Array.isArray(p.dailyActivity)) throw new Error('不支持的进度格式')
  for (const c of Object.values(p.cards)) {
    if (!c || !['unseen','wrong','fuzzy','mastered'].includes(c.status) || !Array.isArray(c.rubricMissCounts) || !Array.isArray(c.history) || !Number.isFinite(c.stability) || !Number.isFinite(c.difficulty)) throw new Error('不支持的卡片进度格式')
  }
  if (Object.values(p.dailyActivity).some(n=>!Number.isFinite(n)||n<0)) throw new Error('无效每日活动记录')
  return { ...createDefaultProgressStore(), ...p, settings:{...createDefaultProgressStore().settings,...p.settings} }
}
function safePath(path: string) {
  const p = path.replace(/\\/g,'/')
  if (!p || p.startsWith('/') || /[:\u0000-\u001f]/.test(p) || p.split('/').some(s=>s==='..'||s==='.'||s==='') || !p.toLowerCase().endsWith('.md')) throw new Error('无效 Markdown 路径')
  return p
}
function safeUrl(url: string) { const u = new URL(url); if (u.protocol !== 'https:') throw new Error('仅允许 HTTPS 链接'); return u.href }
export function exportBackupJson(deck: DeckSnapshot, progress: ProgressStore): string {
  return JSON.stringify({ version:1, exportedAt:now(), progress, customFiles:[...deck.files,...Object.entries(deck.skills).map(([id,content])=>({relativePath:'skills/'+id+'.md',content}))] },null,2)
}
export function importBackupJson(raw: string): { progress?: ProgressStore; customFiles?: MarkdownFileEntry[] } {
  const value = JSON.parse(raw)
  if (!value || typeof value !== 'object') throw new Error('无效备份')
  const result: {progress?:ProgressStore;customFiles?:MarkdownFileEntry[]} = {}
  if (value.progress) result.progress = normalizeProgress(value.progress)
  else if (value.version === 1 && value.cards) result.progress = normalizeProgress(value)
  const files = value.customFiles ?? value.files
  if (files !== undefined) {
    if (!Array.isArray(files)) throw new Error('无效题库备份')
    result.customFiles = files.map((f: MarkdownFileEntry) => {
      if (typeof f?.relativePath !== 'string' || typeof f?.content !== 'string') throw new Error('无效 Markdown 文件')
      const relativePath=safePath(f.relativePath)
      if(!relativePath.startsWith('cards/') && !skillIds.some(id=>relativePath==='skills/'+id+'.md')) throw new Error('备份包含非题库文件')
      return { relativePath, content:f.content }
    })
  }
  if (!result.progress && !result.customFiles) throw new Error('未找到可导入数据')
  return result
}
export class WebBridge implements PlatformBridge {
  readonly isDesktop = false
  async loadDeck(): Promise<DeckSnapshot> {
    const files = new Map<string,string>()
    const skills = Object.fromEntries(skillIds.map(id=>[id,''])) as Record<SkillId,string>
    for (const [path,content] of Object.entries(bundled)) {
      const relative = path.replace('../../deck/','')
      if (relative.startsWith('cards/')) files.set(relative,content)
      const id = relative.match(/^skills\/(.+)\.md$/)?.[1] as SkillId
      if (skillIds.includes(id)) skills[id]=content
    }
    const custom = read<Record<string,string>>(FILES,{})
    for (const [path,content] of Object.entries(custom)) if (typeof content === 'string') files.set(path,content)
    Object.assign(skills,read(SKILLS,{}))
    return { syncedAt:now(),deckDirLabel:'内置题库（浏览器）',files:[...files].sort(([a],[b])=>a.localeCompare(b,'zh-CN',{numeric:true})).map(([relativePath,content])=>({relativePath,content})),skills,xiaolinChapters:[] }
  }
  async loadProgress() { try { return normalizeProgress(read(PROGRESS,createDefaultProgressStore())) } catch { return createDefaultProgressStore() } }
  async saveProgress(store: ProgressStore) { write(PROGRESS,store) }
  async pickDeckDirectory() { return null }
  async pickXiaolinDirectory() { return null }
  async syncXiaolinRepo() { return {ok:false,message:'仅桌面端支持同步 CS-Base 本地仓库'} }
  async readXiaolinFile(_relativePath: string): Promise<string> { throw new Error('仅桌面端支持读取本地章节') }
  async saveMarkdownFile(relativePath: string, content: string) {
    const path = safePath(relativePath)
    const skill = path.match(/^skills\/(.+)\.md$/)?.[1] as SkillId
    if (skillIds.includes(skill)) return this.saveSkill(skill,content)
    const files = read<Record<string,string>>(FILES,{})
    files[path] = content; write(FILES,files)
  }
  async saveSkill(id: SkillId, content: string) { if (!skillIds.includes(id)) throw new Error('未知 Skill'); const skills = read<Partial<Record<SkillId,string>>>(SKILLS,{}); skills[id]=content;write(SKILLS,skills) }
  async checkCliStatus(): Promise<CliAvailability> {
    if(import.meta.env.DEV) try { const res = await fetch('/__dev_cli/status'); if(res.ok) {const x=await res.json();if(typeof x.gemini==='boolean'&&typeof x.codex==='boolean')return {...x,mode:'web-dev'} } } catch {}
    return {gemini:false,codex:false,mode:'web-static'}
  }
  async runCliPrompt(provider: CliProvider,prompt: string,timeoutMs=30000,options?:{audioBase64?:string;model?:string;thinking?:ThinkingEffort}) {
    if(!import.meta.env.DEV) return {ok:false,raw:'',error:'静态网页无法调用本地 CLI'}
    try {
      const res = await fetch('/__dev_cli/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider,prompt,timeoutMs,audioBase64:options?.audioBase64,model:options?.model,thinking:options?.thinking}),signal:AbortSignal.timeout(timeoutMs+5000)})
      const result=await res.json();return {ok:res.ok && result.ok===true,raw:typeof result.raw==='string'?result.raw:'',error:result.error}
    } catch (e) { return {ok:false,raw:'',error:String(e)} }
  }
  async openExternalUrl(url: string) { window.open(safeUrl(url),'_blank','noopener,noreferrer') }
}
async function invoke<T>(command: string,args?:Record<string,unknown>): Promise<T> { return (await import('@tauri-apps/api/core')).invoke<T>(command,args) }
export class TauriBridge implements PlatformBridge {
  readonly isDesktop = true
  loadDeck() { return invoke<DeckSnapshot>('scan_deck') }
  async loadProgress() { const p=await invoke<ProgressStore|null>('load_progress');return p ? normalizeProgress(p) : createDefaultProgressStore() }
  saveProgress(store: ProgressStore) { return invoke<void>('save_progress',{store}) }
  pickDeckDirectory() { return invoke<string|null>('pick_deck_dir') }
  pickXiaolinDirectory() { return invoke<string|null>('pick_xiaolin_dir') }
  syncXiaolinRepo(targetDir?: string) { return invoke<{ok:boolean;path?:string;message:string}>('sync_xiaolin_repo',{targetDir}) }
  readXiaolinFile(relativePath: string) { return invoke<string>('read_xiaolin_file',{relativePath:safePath(relativePath)}) }
  saveMarkdownFile(relativePath: string,content:string) { return invoke<void>('save_markdown_file',{relativePath:safePath(relativePath),content}) }
  saveSkill(skillId:SkillId,content:string) { return invoke<void>('save_skill',{skillId,content}) }
  checkCliStatus() { return invoke<CliAvailability>('check_cli_status') }
  runCliPrompt(provider:CliProvider,prompt:string,timeoutMs=30000,options?:{audioBase64?:string;model?:string;thinking?:ThinkingEffort}) { return invoke<{ok:boolean;raw:string;error?:string}>('run_cli_prompt',{provider,prompt,timeoutMs,audioBase64:options?.audioBase64 ?? null,model:options?.model ?? null,thinking:options?.thinking ?? null}) }
  openExternalUrl(url:string) { return invoke<void>('open_external_url',{url:safeUrl(url)}) }
}
export function getPlatformBridge(): PlatformBridge {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? new TauriBridge() : new WebBridge()
}
