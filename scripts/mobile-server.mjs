/**
 * CardDrill (简卡) Mobile Companion & LAN Sync Server.
 *
 * - Shares the EXACT same deck & progress.json as the installed CardDrill desktop app
 *   (%APPDATA%\com.carddrill.app\deck or custom workspace.json deck).
 * - Serves the installable Mobile PWA (dist/) + local QR pairing console (/connect.html).
 * - Proxies local gemini / codex CLI (including voice WAV, -m model, thinkingLevel/Budget)
 *   so phones can use full AI Judge, AI Feynman Tutor, and Local-RAG Q&A.
 */
import http from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const BUNDLED_DECK = path.join(REPO_ROOT, 'deck')
const SKILL_IDS = [
  'interviewer-bagu',
  'interviewer-algo',
  'interviewer-project',
  'distill-xiaolin',
  'diagnose-forgetting',
  'plan-daily',
  'tutor-bagu',
  'qa-assistant',
]

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

export function resolveDesktopDeckDir() {
  if (process.env.CARDDRILL_DECK_DIR && fs.existsSync(process.env.CARDDRILL_DECK_DIR)) {
    return path.resolve(process.env.CARDDRILL_DECK_DIR)
  }
  const appData = process.env.APPDATA
    || (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.local', 'share'))
  const tauriData = path.join(appData, 'com.carddrill.app')
  const workspaceFile = path.join(tauriData, 'workspace.json')
  if (fs.existsSync(workspaceFile)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(workspaceFile, 'utf8'))
      if (cfg?.deck && fs.existsSync(cfg.deck)) return path.resolve(cfg.deck)
    } catch { /* fallback */ }
  }
  const defaultDeck = path.join(tauriData, 'deck')
  if (fs.existsSync(path.join(defaultDeck, 'cards'))) return defaultDeck
  return BUNDLED_DECK
}

function findDesktopExe() {
  if (process.platform !== 'win32') return null
  const candidates = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'CardDrill', 'carddrill.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'CardDrill', 'carddrill.exe'),
  ].filter(Boolean)
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

function ensureDeckSkills(deckDir) {
  const srcSkills = path.join(BUNDLED_DECK, 'skills')
  const dstSkills = path.join(deckDir, 'skills')
  if (!fs.existsSync(srcSkills)) return
  fs.mkdirSync(dstSkills, { recursive: true })
  for (const id of SKILL_IDS) {
    const src = path.join(srcSkills, `${id}.md`)
    const dst = path.join(dstSkills, `${id}.md`)
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst)
    }
  }
}

function atomicWrite(targetPath, data) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  const tmp = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`
  try {
    fs.writeFileSync(tmp, data)
    fs.renameSync(tmp, targetPath)
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }) } catch {}
    throw err
  }
}

function getOrCreateToken(deckDir) {
  const tokenFile = path.join(deckDir, '.carddrill', 'mobile-token.txt')
  if (fs.existsSync(tokenFile)) {
    const t = fs.readFileSync(tokenFile, 'utf8').trim()
    if (/^\d{6}$/.test(t)) return t
  }
  const token = String(crypto.randomInt(100000, 1000000))
  atomicWrite(tokenFile, token)
  return token
}

function rotateToken(deckDir) {
  const tokenFile = path.join(deckDir, '.carddrill', 'mobile-token.txt')
  const token = String(crypto.randomInt(100000, 1000000))
  atomicWrite(tokenFile, token)
  return token
}

export function listLanAddresses() {
  const ifaces = os.networkInterfaces()
  const virtualRe = /vEthernet|WSL|Hyper-V|VMware|VirtualBox|Loopback|FlClash|Clash|Mihomo|Meta|utun|tun|tap|Docker|br-|Bluetooth/i
  const physicalRe = /WLAN|Wi-Fi|WiFi|Ethernet|以太网|无线|en0|wlan0/i
  const items = []
  for (const [name, list] of Object.entries(ifaces)) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (info.address.startsWith('169.254.')) continue
      let score = 50
      if (virtualRe.test(name)) score -= 45
      if (info.address.startsWith('198.18.')) score -= 60 // Clash fake-ip / TUN
      if (physicalRe.test(name)) score += 40
      if (info.address.startsWith('192.168.')) score += 15
      else if (info.address.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(info.address)) score += 10
      items.push({ iface: name, ip: info.address, score })
    }
  }
  items.sort((a, b) => b.score - a.score)
  return items.map((item, idx) => ({ ...item, primary: idx === 0 }))
}

function walkMarkdown(root, prefix = '') {
  if (!fs.existsSync(root)) return []
  const out = []
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name)
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...walkMarkdown(full, rel))
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) out.push({ rel, full })
  }
  out.sort((a, b) => a.rel.localeCompare(b.rel, 'zh-CN', { numeric: true }))
  return out
}

function safeDeckMarkdownPath(deckDir, relPath) {
  const clean = String(relPath || '').replace(/\\/g, '/')
  if (!clean || clean.startsWith('/') || /[:\u0000-\u001f]/.test(clean) || clean.split('/').some((s) => s === '..' || s === '.' || !s) || !clean.toLowerCase().endsWith('.md')) {
    throw new Error('无效 Markdown 相对路径')
  }
  if (!clean.startsWith('cards/') && !SKILL_IDS.some((id) => clean === `skills/${id}.md`)) {
    throw new Error('仅允许修改 cards/ 或 skills/ 目录下的 Markdown')
  }
  const abs = path.resolve(deckDir, clean)
  const root = path.resolve(deckDir)
  if (!abs.startsWith(root + path.sep)) throw new Error('路径超出题库目录')
  return abs
}

export function mergeProgress(base, incoming) {
  if (!base || base.version !== 1) return incoming
  if (!incoming || incoming.version !== 1) return base
  const cards = { ...(base.cards || {}) }
  for (const [id, inc] of Object.entries(incoming.cards || {})) {
    const prev = cards[id]
    if (!prev) { cards[id] = inc; continue }
    const ta = prev.lastReviewedAt || ''
    const tb = inc.lastReviewedAt || ''
    const incWins = tb !== ta ? tb > ta : (inc.history?.length || 0) >= (prev.history?.length || 0)
    const winner = incWins ? inc : prev
    const other = incWins ? prev : inc
    cards[id] = {
      ...winner,
      starred: winner.starred ?? other.starred,
      note: winner.note !== undefined ? winner.note : other.note,
    }
  }
  const dailyActivity = { ...(base.dailyActivity || {}) }
  for (const [day, count] of Object.entries(incoming.dailyActivity || {})) {
    if (Number.isFinite(count) && count >= 0) {
      dailyActivity[day] = Math.max(dailyActivity[day] ?? 0, count)
    }
  }
  const qaMap = new Map()
  for (const item of [...(base.qaBank || []), ...(incoming.qaBank || [])]) {
    if (!item?.id) continue
    const prev = qaMap.get(item.id)
    qaMap.set(item.id, prev ? { ...prev, ...item, convertedCardId: item.convertedCardId || prev.convertedCardId } : item)
  }
  const qaBank = qaMap.size ? [...qaMap.values()].sort((a, b) => (b.askedAt || '').localeCompare(a.askedAt || '')) : undefined
  const planA = base.dailyPlan
  const planB = incoming.dailyPlan
  const dailyPlan = !planA ? planB : !planB ? planA
    : planB.date !== planA.date ? (planB.date > planA.date ? planB : planA)
    : ((planB.updatedAt || '') >= (planA.updatedAt || '') ? planB : planA)
  const incNewer = (incoming.updatedAt || '') >= (base.updatedAt || '')
  return {
    version: 1,
    updatedAt: incNewer ? (incoming.updatedAt || new Date().toISOString()) : base.updatedAt,
    cards,
    settings: incNewer ? { ...base.settings, ...incoming.settings } : { ...incoming.settings, ...base.settings },
    dailyActivity,
    ...(dailyPlan ? { dailyPlan } : {}),
    ...(qaBank ? { qaBank } : {}),
  }
}

function resolveAgyModelAndEffort(model, thinking) {
  const eff = thinking === 'off' ? 'low' : thinking
  if (!model) {
    return eff ? { effort: eff === 'max' ? 'xhigh' : eff } : {}
  }
  const lower = model.trim().toLowerCase()
  const families = {
    'gemini 4 hydrogen': { base: 'gemini-4-hydrogen', hasXhigh: true },
    'gemini-4-hydrogen': { base: 'gemini-4-hydrogen', hasXhigh: true },
    'gemini 4 neon': { base: 'gemini-4-neon', hasXhigh: true },
    'gemini-4-neon': { base: 'gemini-4-neon', hasXhigh: true },
    'gemini 4 carbon': { base: 'gemini-4-carbon', hasXhigh: false },
    'gemini-4-carbon': { base: 'gemini-4-carbon', hasXhigh: false },
    'claude sonnet 5.5': { base: 'claude-sonnet-5-5', hasXhigh: false },
    'claude-sonnet-5-5': { base: 'claude-sonnet-5-5', hasXhigh: false },
    'claude opus 5.5': { base: 'claude-opus-5-5', hasXhigh: false },
    'claude-opus-5-5': { base: 'claude-opus-5-5', hasXhigh: false },
  }
  const fam = families[lower]
  if (fam) {
    const raw = eff || 'medium'
    const suffix = (raw === 'xhigh' || raw === 'max') ? (fam.hasXhigh ? 'xhigh' : 'high') : (['low', 'medium', 'high'].includes(raw) ? raw : 'medium')
    return { model: `${fam.base}-${suffix}` }
  }
  const aliases = {
    'orchestrator (neon)': 'gemini-pro-orchestrator-neon',
    'orchestrator (carbon)': 'gemini-pro-orchestrator',
    'orchestrator (argon)': 'gemini-pro-orchestrator-argon',
  }
  return { model: aliases[lower] ?? model.trim() }
}

function findAgyFallback() {
  const candidates = process.platform === 'win32'
    ? [
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe') : '',
        path.join(os.homedir(), '.local', 'bin', 'agy.exe'),
      ]
    : [path.join(os.homedir(), '.local', 'bin', 'agy')]
  return candidates.find((p) => p && fs.existsSync(p)) ?? null
}

function resolveCliLaunch(provider, args) {
  if (process.platform === 'win32') {
    try {
      const lines = execFileSync('where.exe', [provider], { encoding: 'utf8', windowsHide: true })
        .split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
      for (const found of lines) {
        if (found.toLowerCase().endsWith('.exe')) return { command: found, args, shell: false }
        if (provider === 'agy') continue
        const dir = path.dirname(found)
        const candidates = ['node_modules/@openai/codex/bin/codex.js']
        for (const rel of candidates) {
          const js = path.join(dir, rel)
          if (fs.existsSync(js)) return { command: process.execPath, args: [js, ...args], shell: false }
        }
      }
    } catch { /* fall through */ }
    if (provider === 'agy') {
      const fb = findAgyFallback()
      if (fb) return { command: fb, args, shell: false }
    }
    return { command: `${provider}.cmd`, args, shell: true }
  }
  if (provider === 'agy') {
    const fb = findAgyFallback()
    if (fb) return { command: fb, args, shell: false }
  }
  return { command: provider, args, shell: false }
}

function probeCli(cmd) {
  return new Promise((resolve) => {
    if (cmd === 'agy' && findAgyFallback()) return resolve(true)
    const child = spawn(process.platform === 'win32' ? 'where' : 'which', [cmd], {
      stdio: 'ignore',
      windowsHide: true,
    })
    child.on('exit', (code) => resolve(code === 0))
    child.on('error', () => resolve(false))
  })
}

function extractAgyStreamResult(stdout) {
  let lastResult = null
  for (const line of stdout.split(/\r?\n/)) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    try {
      const obj = JSON.parse(t)
      if (obj.event === 'result' || obj.result) lastResult = obj
    } catch { /* ignore */ }
  }
  if (lastResult) {
    const inner = lastResult.result && typeof lastResult.result === 'object' ? lastResult.result : lastResult
    if (typeof inner.status === 'string' && inner.status.toUpperCase() !== 'SUCCESS') {
      return { ok: false, error: String(inner.error || inner.message || 'Antigravity CLI 执行失败') }
    }
    if (typeof inner.response === 'string' && inner.response.trim()) {
      return { ok: true, raw: inner.response.trim() }
    }
  }
  return { ok: true, raw: stdout.trim() }
}

function runLocalCli({ provider, prompt, timeoutMs, audioBase64, model, thinking }) {
  return new Promise((resolve) => {
    const cleanProvider = provider === 'codex' ? 'codex' : 'agy'
    const cleanPrompt = String(prompt || '')
    const ms = Math.min(Math.max(Number(timeoutMs) || 60000, 5000), 120000)
    if (!cleanPrompt.trim()) return resolve({ status: 400, body: { ok: false, error: 'Prompt is empty' } })
    if (audioBase64 && cleanProvider !== 'agy') {
      return resolve({ status: 400, body: { ok: false, error: '当前仅 Antigravity (agy) 支持直传语音录音，请切换为 agy 或改用文本作答' } })
    }

    const tmpDir = path.join(os.tmpdir(), `carddrill-lan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
    fs.mkdirSync(tmpDir, { recursive: true })
    const outFile = path.join(tmpDir, 'out.txt')
    const hasAudio = Boolean(audioBase64)
    if (hasAudio) {
      const buf = Buffer.from(audioBase64, 'base64')
      if (buf.length > 15 * 1024 * 1024) {
        fs.rmSync(tmpDir, { recursive: true, force: true })
        return resolve({ status: 413, body: { ok: false, error: '录音文件超过 15 MB 上限，请缩短口述时长' } })
      }
      fs.writeFileSync(path.join(tmpDir, 'answer.wav'), buf)
    }

    const cleanModel = typeof model === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/ ()-]{0,79}$/.test(model.trim()) ? model.trim() : ''
    const cleanThinking = typeof thinking === 'string' && ['off', 'low', 'medium', 'high', 'xhigh', 'max'].includes(thinking) ? thinking : ''
    const env = { ...process.env }

    const codexEffort = cleanThinking ? (cleanThinking === 'off' ? 'low' : cleanThinking === 'max' ? 'xhigh' : cleanThinking) : ''
    const agyResolved = resolveAgyModelAndEffort(cleanModel, cleanThinking)
    const rawArgs = cleanProvider === 'agy'
      ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands', ...(agyResolved.model ? ['--model', agyResolved.model] : []), ...(agyResolved.effort ? ['--effort', agyResolved.effort] : [])]
      : ['exec', ...(cleanModel ? ['-m', cleanModel] : []), ...(codexEffort ? ['-c', `model_reasoning_effort="${codexEffort}"`] : []), '--sandbox', 'read-only', '--skip-git-repo-check', '-o', outFile, '-']

    const launch = resolveCliLaunch(cleanProvider, rawArgs)
    const child = spawn(launch.command, launch.args, { cwd: tmpDir, env, windowsHide: true, shell: launch.shell })

    let stdout = ''
    let stderr = ''
    let settled = false
    const done = (status, body) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch {}
      resolve({ status, body })
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch {}
      done(504, { ok: false, error: `${cleanProvider} CLI timed out after ${ms}ms` })
    }, ms)

    child.stdout?.on('data', (d) => { stdout += d.toString('utf8') })
    child.stderr?.on('data', (d) => { stderr += d.toString('utf8') })
    child.on('error', (err) => done(500, { ok: false, error: `Failed to launch ${cleanProvider} CLI: ${err.message}` }))
    child.on('close', (code) => {
      const raw = cleanProvider === 'codex' && fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : stdout
      if (code !== 0) return done(500, { ok: false, error: stderr.trim() || raw.trim() || `${cleanProvider} exited with code ${code}` })
      if (cleanProvider === 'agy') {
        const extracted = extractAgyStreamResult(raw)
        if (!extracted.ok) return done(500, { ok: false, error: extracted.error })
        return done(200, { ok: true, provider: cleanProvider, raw: extracted.raw })
      }
      done(200, { ok: true, provider: cleanProvider, raw: raw.trim() })
    })
    if (cleanProvider === 'agy') {
      const agyPrompt = hasAudio
        ? `请先使用 view_file 工具听取当前工作目录的音频文件 answer.wav 作为候选人口述作答，不要修改任何文件或执行终端命令，再严格按以下 JSON 指令输出结果：\n\n${cleanPrompt}`
        : cleanPrompt
      child.stdin?.write(JSON.stringify({ event: 'user', message: { content: agyPrompt } }) + '\n', 'utf8')
    } else {
      child.stdin?.write(cleanPrompt, 'utf8')
    }
    child.stdin?.end()
  })
}

function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) { reject(new Error('请求体过大')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) }
      catch { reject(new Error('Invalid JSON body')) }
    })
    req.on('error', reject)
  })
}

function isLoopback(addr = '') {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
}

/** True ONLY for direct local browser access on this PC (never via Cloudflare/reverse proxy tunnels). */
function isDirectLocalhost(req) {
  if (!isLoopback(req.socket.remoteAddress)) return false
  if (req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']) return false
  const host = String(req.headers.host || '').toLowerCase()
  return host.startsWith('127.0.0.1') || host.startsWith('localhost') || host.startsWith('[::1]')
}

function findCloudflared() {
  const candidates = process.platform === 'win32'
    ? [
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'cloudflared', 'cloudflared.exe') : '',
        path.join(os.homedir(), '.local', 'bin', 'cloudflared.exe'),
      ]
    : [path.join(os.homedir(), '.local', 'bin', 'cloudflared'), '/usr/local/bin/cloudflared', '/opt/homebrew/bin/cloudflared']
  const found = candidates.find((p) => p && fs.existsSync(p))
  if (found) return found
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', ['cloudflared'], { encoding: 'utf8', windowsHide: true })
      .split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    if (out[0]) return out[0]
  } catch { /* not installed */ }
  return null
}

function shortDeviceName(ua = '') {
  if (/iPhone/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/Android/i.test(ua)) return 'Android 手机'
  if (/Windows/i.test(ua)) return 'Windows 浏览器'
  if (/Macintosh/i.test(ua)) return 'Mac 浏览器'
  return '移动设备'
}

function findBuiltApk() {
  const candidates = [
    path.join(os.homedir(), 'Downloads', 'CardDrill.apk'),
    path.join(REPO_ROOT, 'public', 'CardDrill.apk'),
    path.join(REPO_ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
    path.join(REPO_ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  ]
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

function sendJson(res, status, obj) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(obj))
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CardDrill-Token')
}

export async function startMobileServer(opts = {}) {
  const port = Number(opts.port ?? process.env.CARDDRILL_PORT ?? 5177)
  const host = opts.host ?? '0.0.0.0'
  const deckDir = path.resolve(opts.deckDir ?? resolveDesktopDeckDir())
  const distDir = path.resolve(opts.distDir ?? DIST_DIR)
  ensureDeckSkills(deckDir)
  let token = getOrCreateToken(deckDir)
  const clients = new Map() // ip -> { ip, device, lastSeen }
  const desktopExe = findDesktopExe()
  const authFailures = new Map() // ip -> { count, resetAt }

  let tunnelProc = null
  const tunnelState = {
    available: Boolean(findCloudflared()),
    active: false,
    starting: false,
    url: '',
    pairUrl: '',
    qrSvg: '',
    error: '',
  }

  const stopTunnel = () => {
    if (tunnelProc) {
      try { tunnelProc.kill() } catch {}
      tunnelProc = null
    }
    tunnelState.active = false
    tunnelState.starting = false
    tunnelState.url = ''
    tunnelState.pairUrl = ''
    tunnelState.qrSvg = ''
  }

  const startTunnel = async () => {
    const bin = findCloudflared()
    tunnelState.available = Boolean(bin)
    if (!bin) {
      tunnelState.error = '本机未找到 cloudflared，请先安装 cloudflared.exe'
      return { ok: false, error: tunnelState.error }
    }
    if (tunnelState.active && tunnelState.url) return { ok: true, url: tunnelState.url }
    if (tunnelState.starting) return { ok: true, starting: true }
    stopTunnel()
    tunnelState.starting = true
    tunnelState.error = ''
    return new Promise((resolve) => {
      const targetPort = server.address()?.port || port
      const child = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${targetPort}`, '--no-autoupdate', '--protocol', 'http2'], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      tunnelProc = child
      let resolved = false
      const settle = (res) => { if (!resolved) { resolved = true; clearTimeout(tm); resolve(res) } }
      const tm = setTimeout(() => {
        if (!tunnelState.url) {
          tunnelState.starting = false
          tunnelState.error = '远程穿透启动超时，请检查本机外网连接后重试'
          stopTunnel()
          settle({ ok: false, error: tunnelState.error })
        }
      }, 22000)
      const onChunk = async (buf) => {
        const txt = buf.toString('utf8')
        const m = txt.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
        if (m && !tunnelState.url) {
          tunnelState.url = m[0]
          tunnelState.pairUrl = `${m[0]}/?token=${token}`
          tunnelState.qrSvg = await QRCode.toString(tunnelState.pairUrl, { type: 'svg', margin: 2, width: 220, color: { dark: '#0f172a', light: '#ffffff' } })
          tunnelState.active = true
          tunnelState.starting = false
          tunnelState.error = ''
          settle({ ok: true, url: tunnelState.url, pairUrl: tunnelState.pairUrl })
        }
      }
      child.stdout?.on('data', onChunk)
      child.stderr?.on('data', onChunk)
      child.on('error', (err) => {
        tunnelState.error = `启动穿透失败：${err.message}`
        stopTunnel()
        settle({ ok: false, error: tunnelState.error })
      })
      child.on('exit', () => {
        if (tunnelProc === child) {
          tunnelProc = null
          tunnelState.active = false
          tunnelState.starting = false
          if (!resolved) {
            tunnelState.error = '远程穿透进程意外退出，请重试'
            settle({ ok: false, error: tunnelState.error })
          }
        }
      })
    })
  }

  const refreshTunnelPairUrl = async () => {
    if (!tunnelState.url) return
    tunnelState.pairUrl = `${tunnelState.url}/?token=${token}`
    tunnelState.qrSvg = await QRCode.toString(tunnelState.pairUrl, { type: 'svg', margin: 2, width: 220, color: { dark: '#0f172a', light: '#ffffff' } })
  }

  const clientIp = (req) => {
    const cf = String(req.headers['cf-connecting-ip'] || '').trim()
    if (cf) return cf
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    if (xff) return xff
    return (req.socket.remoteAddress || '').replace(/^::ffff:/, '')
  }

  const recordClient = (req) => {
    if (isDirectLocalhost(req)) return
    const ip = clientIp(req)
    if (!ip || ip === '127.0.0.1' || ip === '::1') return
    const viaTunnel = Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray'])
    const label = shortDeviceName(req.headers['user-agent']) + (viaTunnel ? ' · 远程穿透' : '')
    clients.set(ip, { ip, device: label, lastSeen: new Date().toISOString() })
  }

  const checkToken = (req, url) => {
    if (isDirectLocalhost(req)) return true
    const ip = clientIp(req)
    const nowMs = Date.now()
    const fail = authFailures.get(ip)
    if (fail && fail.resetAt > nowMs && fail.count >= 15) return false
    const provided = String(req.headers['x-carddrill-token'] || url.searchParams.get('token') || '').trim()
    if (provided === token) {
      authFailures.delete(ip)
      return true
    }
    const next = (!fail || fail.resetAt <= nowMs) ? { count: 1, resetAt: nowMs + 60_000 } : { count: fail.count + 1, resetAt: fail.resetAt }
    authFailures.set(ip, next)
    return false
  }

  const server = http.createServer(async (req, res) => {
    setCors(res)
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const pathname = url.pathname

    try {
      // 0. Direct Android APK download over LAN (zero USB / zero WeChat rename!)
      if (pathname === '/download/CardDrill.apk' && req.method === 'GET') {
        const apk = findBuiltApk()
        if (!apk) return sendJson(res, 404, { ok: false, error: '本机暂未找到 CardDrill.apk，请先从 GitHub Releases 下载放到 Downloads 目录' })
        const stat = fs.statSync(apk)
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/vnd.android.package-archive')
        res.setHeader('Content-Disposition', 'attachment; filename="CardDrill.apk"')
        res.setHeader('Content-Length', String(stat.size))
        fs.createReadStream(apk).pipe(res)
        return
      }

      // 1. Public health check
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, app: 'CardDrill', version: '0.7.0', port })
      }

      // 2. Local-only QR pairing console endpoints (strictly blocked over remote tunnel!)
      if (pathname === '/connect.html' && !isDirectLocalhost(req)) {
        res.statusCode = 403
        res.end('Forbidden: Console is localhost-only')
        return
      }

      if (pathname === '/api/local-info' && req.method === 'GET') {
        if (!isDirectLocalhost(req)) return sendJson(res, 403, { ok: false, error: 'Localhost only' })
        const [agy, codex] = await Promise.all([probeCli('agy'), probeCli('codex')])
        const addrs = listLanAddresses()
        const apkPath = findBuiltApk()
        tunnelState.available = Boolean(findCloudflared())
        const urls = await Promise.all(addrs.map(async (a) => {
          const pairUrl = `http://${a.ip}:${port}/?token=${token}`
          const apkUrl = `http://${a.ip}:${port}/download/CardDrill.apk`
          const qrSvg = await QRCode.toString(pairUrl, { type: 'svg', margin: 2, width: 240, color: { dark: '#0f172a', light: '#ffffff' } })
          const apkQrSvg = apkPath ? await QRCode.toString(apkUrl, { type: 'svg', margin: 2, width: 160, color: { dark: '#0f172a', light: '#ffffff' } }) : ''
          return { ...a, url: pairUrl, apkUrl, qrSvg, apkQrSvg }
        }))
        const activeClients = [...clients.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
        return sendJson(res, 200, {
          ok: true,
          token,
          port,
          deckDir,
          desktopExe,
          hasApk: Boolean(apkPath),
          cli: { agy, codex },
          tunnel: { ...tunnelState },
          urls,
          localUrl: `http://127.0.0.1:${port}/`,
          clients: activeClients,
        })
      }

      if (pathname === '/api/local-tunnel-start' && req.method === 'POST') {
        if (!isDirectLocalhost(req)) return sendJson(res, 403, { ok: false, error: 'Localhost only' })
        const r = await startTunnel()
        return sendJson(res, r.ok ? 200 : 500, { ...r, tunnel: { ...tunnelState } })
      }

      if (pathname === '/api/local-tunnel-stop' && req.method === 'POST') {
        if (!isDirectLocalhost(req)) return sendJson(res, 403, { ok: false, error: 'Localhost only' })
        stopTunnel()
        return sendJson(res, 200, { ok: true, tunnel: { ...tunnelState } })
      }

      if (pathname === '/api/local-reset-token' && req.method === 'POST') {
        if (!isDirectLocalhost(req)) return sendJson(res, 403, { ok: false, error: 'Localhost only' })
        token = rotateToken(deckDir)
        clients.clear()
        await refreshTunnelPairUrl()
        return sendJson(res, 200, { ok: true, token })
      }

      if (pathname === '/api/local-launch-desktop' && req.method === 'POST') {
        if (!isDirectLocalhost(req)) return sendJson(res, 403, { ok: false, error: 'Localhost only' })
        if (!desktopExe) return sendJson(res, 404, { ok: false, error: '未检测到已安装的 CardDrill 桌面端' })
        const child = spawn(desktopExe, [], { detached: true, stdio: 'ignore', windowsHide: false })
        child.unref()
        return sendJson(res, 200, { ok: true })
      }

      // 3. Authenticated Companion API (/api/*)
      if (pathname.startsWith('/api/')) {
        if (!checkToken(req, url)) {
          return sendJson(res, 401, { ok: false, error: '配对码无效或已过期，请用手机重新扫描电脑上的二维码' })
        }
        recordClient(req)

        if (pathname === '/api/info' && req.method === 'GET') {
          const [agy, codex] = await Promise.all([probeCli('agy'), probeCli('codex')])
          return sendJson(res, 200, {
            ok: true,
            mode: 'lan-bridge',
            deckDirLabel: `电脑实时同步 · ${path.basename(deckDir)}`,
            agy,
            codex,
            serverTime: new Date().toISOString(),
          })
        }

        if (pathname === '/api/deck' && req.method === 'GET') {
          ensureDeckSkills(deckDir)
          const cardsRoot = path.join(deckDir, 'cards')
          const files = walkMarkdown(cardsRoot).map(({ rel, full }) => ({
            relativePath: `cards/${rel}`,
            content: fs.readFileSync(full, 'utf8'),
          }))
          const skills = {}
          for (const id of SKILL_IDS) {
            const p = path.join(deckDir, 'skills', `${id}.md`)
            skills[id] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''
          }
          return sendJson(res, 200, {
            syncedAt: new Date().toISOString(),
            deckDirLabel: `电脑实时同步 (${os.hostname()})`,
            files,
            skills,
            xiaolinChapters: [],
          })
        }

        if (pathname === '/api/progress' && req.method === 'GET') {
          const pFile = path.join(deckDir, '.carddrill', 'progress.json')
          if (!fs.existsSync(pFile)) return sendJson(res, 200, { progress: null })
          const progress = JSON.parse(fs.readFileSync(pFile, 'utf8'))
          return sendJson(res, 200, { progress })
        }

        if (pathname === '/api/progress' && req.method === 'PUT') {
          const incoming = await readJsonBody(req)
          if (!incoming || incoming.version !== 1 || !incoming.cards) {
            return sendJson(res, 400, { ok: false, error: '无效进度格式' })
          }
          const pFile = path.join(deckDir, '.carddrill', 'progress.json')
          const existing = fs.existsSync(pFile) ? JSON.parse(fs.readFileSync(pFile, 'utf8')) : null
          const merged = existing ? mergeProgress(existing, incoming) : incoming
          atomicWrite(pFile, JSON.stringify(merged, null, 2))
          return sendJson(res, 200, { ok: true, progress: merged })
        }

        if (pathname === '/api/markdown' && req.method === 'POST') {
          const { relativePath, content } = await readJsonBody(req)
          if (typeof content !== 'string') return sendJson(res, 400, { ok: false, error: '内容不能为空' })
          const abs = safeDeckMarkdownPath(deckDir, relativePath)
          atomicWrite(abs, content)
          return sendJson(res, 200, { ok: true })
        }

        if (pathname === '/api/skill' && req.method === 'POST') {
          const { skillId, content } = await readJsonBody(req)
          if (!SKILL_IDS.includes(skillId) || typeof content !== 'string') {
            return sendJson(res, 400, { ok: false, error: '未知 Skill' })
          }
          const abs = safeDeckMarkdownPath(deckDir, `skills/${skillId}.md`)
          atomicWrite(abs, content)
          return sendJson(res, 200, { ok: true })
        }

        if (pathname === '/api/cli/run' && req.method === 'POST') {
          const payload = await readJsonBody(req, 24 * 1024 * 1024)
          const result = await runLocalCli(payload)
          return sendJson(res, result.status, result.body)
        }

        return sendJson(res, 404, { ok: false, error: 'Not Found' })
      }

      // 4. Static PWA & Connect Console serving
      let relFile = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
      if (relFile.includes('..')) { res.statusCode = 403; res.end('Forbidden'); return }
      let filePath = path.join(distDir, relFile)
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        // Fallback connect.html to public/ during dev if dist wasn't rebuilt yet
        const pubFallback = path.join(REPO_ROOT, 'public', relFile)
        if (fs.existsSync(pubFallback) && fs.statSync(pubFallback).isFile()) {
          filePath = pubFallback
        } else {
          filePath = path.join(distDir, 'index.html')
        }
      }
      if (!fs.existsSync(filePath)) {
        res.statusCode = 503
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end('前端尚未构建，请先运行 npm run build')
        return
      }
      const ext = path.extname(filePath).toLowerCase()
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
      if (ext === '.html' || relFile === 'sw.js') {
        res.setHeader('Cache-Control', 'no-cache')
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600')
      }
      if (relFile === 'index.html') recordClient(req)
      fs.createReadStream(filePath).pipe(res)
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  const actualPort = server.address().port
  const cleanup = () => stopTunnel()
  process.once('exit', cleanup)
  return { server, port: actualPort, token, deckDir, startTunnel, stopTunnel, close: () => { stopTunnel(); return new Promise((r) => server.close(() => r())) } }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  const { port, token, deckDir } = await startMobileServer()
  const addrs = listLanAddresses()
  const primary = addrs[0]
  console.log('\n======================================================')
  console.log('  CardDrill · 简卡 手机联动服务已启动')
  console.log('======================================================')
  console.log(`  共享题库目录 : ${deckDir}`)
  console.log(`  手机配对码   : ${token}`)
  console.log(`  电脑扫码面板 : http://127.0.0.1:${port}/connect.html`)
  if (primary) {
    console.log(`  手机直连地址 : http://${primary.ip}:${port}/?token=${token}  (${primary.iface})`)
  }
  console.log('  提示：关闭此窗口即停止手机联动服务。')
  console.log('======================================================\n')
}
