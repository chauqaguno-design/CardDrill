import type { CliAvailability, CliProvider, DeckSnapshot, MarkdownFileEntry, PlatformBridge, ProgressStore, SkillId, ThinkingEffort } from '../core/types'
import { mergeProgressStores } from '../core/progressMerge'
const PROGRESS = 'carddrill_progress_v1', FILES = 'carddrill_custom_files_v1', SKILLS = 'carddrill_custom_skills_v1'
const REMOTE_TOKEN_KEY = 'carddrill_remote_token_v1', REMOTE_URL_KEY = 'carddrill_remote_url_v1', REMOTE_DECK_CACHE = 'carddrill_remote_deck_cache_v1', DEVICE_PREFS_KEY = 'carddrill_device_prefs_v1'
const bundled = import.meta.glob('../../deck/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string,string>
const skillIds: SkillId[] = ['interviewer-bagu','interviewer-algo','interviewer-project','distill-xiaolin','diagnose-forgetting','plan-daily','tutor-bagu','qa-assistant']
const now = () => new Date().toISOString()
export function createDefaultProgressStore(): ProgressStore {
  return { version:1, updatedAt:now(), cards:{}, settings:{ theme:'auto',fontScale:100,roundSize:10,cliProvider:'agy' }, dailyActivity:{} }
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
  const mergedSettings = { ...createDefaultProgressStore().settings, ...p.settings }
  // Seamlessly migrate legacy gemini CLI configs to Antigravity CLI (agy)
  if ((mergedSettings.cliProvider as string) !== 'agy' && (mergedSettings.cliProvider as string) !== 'codex') {
    mergedSettings.cliProvider = 'agy'
    if (mergedSettings.cliModel?.startsWith('gemini-')) mergedSettings.cliModel = undefined
  }
  if ((mergedSettings.cliThinking as string) === 'off') mergedSettings.cliThinking = 'low'
  return { ...createDefaultProgressStore(), ...p, settings: mergedSettings }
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
    if(import.meta.env.DEV) try { const res = await fetch('/__dev_cli/status'); if(res.ok) {const x=await res.json();if(typeof x.agy==='boolean'||typeof x.codex==='boolean')return {agy:Boolean(x.agy),codex:Boolean(x.codex),mode:'web-dev'} } } catch {}
    return {agy:false,codex:false,mode:'web-static'}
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

function captureUrlToken(): string {
  if (typeof window === 'undefined') return ''
  try {
    const u = new URL(window.location.href)
    const t = u.searchParams.get('token')?.trim() ?? ''
    if (/^\d{6}$/.test(t)) {
      localStorage.setItem(REMOTE_TOKEN_KEY, t)
      u.searchParams.delete('token')
      window.history.replaceState({}, '', u.pathname + u.search + u.hash)
      return t
    }
    return localStorage.getItem(REMOTE_TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return Boolean(cap?.isNativePlatform?.())
}

export function normalizeRemoteBaseUrl(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `http://${s}`
    const u = new URL(withProto)
    if (!u.port && !/^https:/i.test(withProto)) u.port = '5177'
    return u.origin
  } catch {
    return ''
  }
}

export function parsePairingInput(raw: string): { baseUrl?: string; token?: string } {
  const s = raw.trim()
  if (!s) return {}
  if (/^\d{6}$/.test(s)) return { token: s }
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `http://${s}`
    const u = new URL(withProto)
    if (!u.port && !/^https:/i.test(withProto)) u.port = '5177'
    const token = u.searchParams.get('token')?.trim()
    return { baseUrl: u.origin, ...(token && /^\d{6}$/.test(token) ? { token } : {}) }
  } catch {
    return {}
  }
}

export function setRemoteBaseUrl(url: string) {
  const clean = normalizeRemoteBaseUrl(url)
  if (clean) localStorage.setItem(REMOTE_URL_KEY, clean)
  else localStorage.removeItem(REMOTE_URL_KEY)
}

export function getRemoteBaseUrl(): string {
  try { return localStorage.getItem(REMOTE_URL_KEY) ?? '' } catch { return '' }
}

export function setRemotePairingToken(token: string) {
  const clean = token.trim()
  if (clean) localStorage.setItem(REMOTE_TOKEN_KEY, clean)
  else localStorage.removeItem(REMOTE_TOKEN_KEY)
}

export function getRemotePairingToken(): string {
  try { return localStorage.getItem(REMOTE_TOKEN_KEY) ?? '' } catch { return '' }
}

/**
 * Mobile / LAN Companion Bridge (supports BOTH standalone Android Capacitor APK and LAN browser PWA).
 * Works 100% offline with bundled 228 cards when PC is unreachable; auto-merges progress on reconnect.
 */
export class RemoteBridge implements PlatformBridge {
  readonly isDesktop = false
  readonly isRemote = true
  online = false
  private fallback = new WebBridge()

  private apiUrl(endpoint: string): string {
    const base = getRemoteBaseUrl()
    if (base) return `${base}${endpoint}`
    if (isNativeCapacitor()) return '' // offline standalone mode until user pairs a PC IP
    return endpoint
  }

  private headers(): Record<string, string> {
    const t = getRemotePairingToken()
    return {
      'Content-Type': 'application/json',
      ...(t ? { 'X-CardDrill-Token': t } : {})
    }
  }

  private readDevicePrefs(): Partial<ProgressStore['settings']> {
    return read<Partial<ProgressStore['settings']>>(DEVICE_PREFS_KEY, {})
  }

  private saveDevicePrefs(settings: ProgressStore['settings']) {
    write(DEVICE_PREFS_KEY, { theme: settings.theme, fontScale: settings.fontScale })
  }

  async loadDeck(): Promise<DeckSnapshot> {
    const url = this.apiUrl('/api/deck')
    if (url) {
      try {
        const res = await fetch(url, { headers: this.headers(), signal: AbortSignal.timeout(6000) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const deck = await res.json() as DeckSnapshot
        this.online = true
        write(REMOTE_DECK_CACHE, deck)
        return deck
      } catch {
        this.online = false
      }
    } else {
      this.online = false
    }
    const cached = read<DeckSnapshot | null>(REMOTE_DECK_CACHE, null)
    if (cached?.files?.length) return { ...cached, deckDirLabel: '离线本地题库（连上电脑自动同步）' }
    const bundledDeck = await this.fallback.loadDeck()
    return { ...bundledDeck, deckDirLabel: isNativeCapacitor() ? '本机内置题库（可随时连电脑同步）' : bundledDeck.deckDirLabel }
  }

  async loadProgress(): Promise<ProgressStore> {
    const localCached = await this.fallback.loadProgress()
    const devicePrefs = this.readDevicePrefs()
    const url = this.apiUrl('/api/progress')
    if (url) {
      try {
        const res = await fetch(url, { headers: this.headers(), signal: AbortSignal.timeout(6000) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json() as { progress: ProgressStore | null }
        this.online = true
        const remote = data.progress ? normalizeProgress(data.progress) : createDefaultProgressStore()
        const hasLocalActivity = Object.keys(localCached.cards).length > 0 || (localCached.qaBank?.length ?? 0) > 0
        const merged = hasLocalActivity ? mergeProgressStores(remote, localCached) : remote
        const withDevicePrefs: ProgressStore = {
          ...merged,
          settings: { ...merged.settings, ...devicePrefs }
        }
        write(PROGRESS, withDevicePrefs)
        if (hasLocalActivity && merged.updatedAt > remote.updatedAt) {
          void fetch(url, { method: 'PUT', headers: this.headers(), body: JSON.stringify(merged) }).catch(() => {})
        }
        return withDevicePrefs
      } catch {
        this.online = false
      }
    } else {
      this.online = false
    }
    return { ...localCached, settings: { ...localCached.settings, ...devicePrefs } }
  }

  async saveProgress(store: ProgressStore): Promise<void> {
    this.saveDevicePrefs(store.settings)
    write(PROGRESS, store)
    const url = this.apiUrl('/api/progress')
    if (!url) { this.online = false; return }
    try {
      const res = await fetch(url, {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify(store),
        signal: AbortSignal.timeout(6000)
      })
      this.online = res.ok
    } catch {
      this.online = false
    }
  }

  async pickDeckDirectory() { return null }
  async pickXiaolinDirectory() { return null }
  async syncXiaolinRepo() { return { ok: false, message: '请在电脑端 CardDrill 中同步小林 CS-Base 仓库' } }
  async readXiaolinFile(_relativePath: string): Promise<string> { throw new Error('请在电脑端读取本地章节') }

  async saveMarkdownFile(relativePath: string, content: string): Promise<void> {
    const path = safePath(relativePath)
    await this.fallback.saveMarkdownFile(path, content)
    const url = this.apiUrl('/api/markdown')
    if (!url) return
    const res = await fetch(url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ relativePath: path, content })
    })
    if (!res.ok) throw new Error('未能写入电脑端题库，请确认电脑联动服务正在运行')
    this.online = true
  }

  async saveSkill(skillId: SkillId, content: string): Promise<void> {
    if (!skillIds.includes(skillId)) throw new Error('未知 Skill')
    await this.fallback.saveSkill(skillId, content)
    const url = this.apiUrl('/api/skill')
    if (!url) return
    const res = await fetch(url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ skillId, content })
    })
    if (!res.ok) throw new Error('未能保存 Skill 到电脑端')
    this.online = true
  }

  async checkCliStatus(): Promise<CliAvailability> {
    const url = this.apiUrl('/api/info')
    if (!url) {
      this.online = false
      return { agy: false, codex: false, mode: 'lan-bridge' }
    }
    try {
      const res = await fetch(url, { headers: this.headers(), signal: AbortSignal.timeout(4500) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      this.online = true
      return { agy: Boolean(data.agy), codex: Boolean(data.codex), mode: 'lan-bridge' }
    } catch {
      this.online = false
      return { agy: false, codex: false, mode: 'lan-bridge' }
    }
  }

  async runCliPrompt(
    provider: CliProvider,
    prompt: string,
    timeoutMs = 45000,
    options?: { audioBase64?: string; model?: string; thinking?: ThinkingEffort }
  ) {
    const url = this.apiUrl('/api/cli/run')
    if (!url) {
      return { ok: false, raw: '', error: '当前处于纯离线模式：点击顶部「连电脑」填入电脑 IP 与配对码，即可使用电脑本机的 Antigravity (agy) / Codex CLI。' }
    }
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          provider,
          prompt,
          timeoutMs,
          audioBase64: options?.audioBase64,
          model: options?.model,
          thinking: options?.thinking
        }),
        signal: AbortSignal.timeout(timeoutMs + 8000)
      })
      const result = await res.json()
      this.online = res.status !== 401
      return { ok: res.ok && result.ok === true, raw: typeof result.raw === 'string' ? result.raw : '', error: result.error }
    } catch {
      this.online = false
      return { ok: false, raw: '', error: '未能连接电脑端联动服务：请先双击电脑桌面的「启动 CardDrill 手机联动」并确认在同一 Wi-Fi / 热点下。' }
    }
  }

  async openExternalUrl(url: string) { window.open(safeUrl(url), '_blank', 'noopener,noreferrer') }
}

export function getPlatformBridge(): PlatformBridge {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) return new TauriBridge()
  const token = captureUrlToken()
  if (typeof window !== 'undefined' && (isNativeCapacitor() || token || getRemoteBaseUrl() || window.location.port === '5177')) {
    return new RemoteBridge()
  }
  return new WebBridge()
}
