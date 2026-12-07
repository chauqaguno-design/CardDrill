import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

type DevProvider = 'agy' | 'gemini' | 'codex'

function findAgyFallback(): string | null {
  const candidates = process.platform === 'win32'
    ? [
        process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe') : '',
        join(homedir(), '.local', 'bin', 'agy.exe'),
      ]
    : [join(homedir(), '.local', 'bin', 'agy')]
  return candidates.find(p => p && existsSync(p)) ?? null
}

function resolveCliLaunch(provider: DevProvider, args: string[]): { command: string; args: string[]; shell: boolean } {
  const isWin = process.platform === 'win32'
  if (isWin) {
    try {
      const lines = execFileSync('where.exe', [provider], { encoding: 'utf8', windowsHide: true })
        .split(/\r?\n/).map(s => s.trim()).filter(Boolean)
      for (const found of lines) {
        if (found.toLowerCase().endsWith('.exe')) return { command: found, args, shell: false }
        if (provider === 'agy') continue
        const dir = dirname(found)
        const candidates = provider === 'gemini'
          ? ['node_modules/@google/gemini-cli/bundle/gemini.js', 'node_modules/@google/gemini-cli/dist/index.js']
          : ['node_modules/@openai/codex/bin/codex.js']
        for (const rel of candidates) {
          const js = join(dir, rel)
          if (existsSync(js)) return { command: process.execPath, args: [js, ...args], shell: false }
        }
      }
    } catch {
      // fall through
    }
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

function extractAgyStreamResult(stdout: string): { ok: true; raw: string } | { ok: false; error: string } {
  let lastResult: Record<string, unknown> | null = null
  for (const line of stdout.split(/\r?\n/)) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    try {
      const obj = JSON.parse(t) as Record<string, unknown>
      if (obj.event === 'result' || obj.result) lastResult = obj
    } catch { /* ignore non-JSON log lines */ }
  }
  if (lastResult) {
    const inner = (lastResult.result && typeof lastResult.result === 'object' ? lastResult.result : lastResult) as Record<string, unknown>
    if (typeof inner.status === 'string' && inner.status.toUpperCase() !== 'SUCCESS') {
      return { ok: false, error: String(inner.error || inner.message || 'Antigravity CLI 执行失败') }
    }
    if (typeof inner.response === 'string' && inner.response.trim()) {
      return { ok: true, raw: inner.response.trim() }
    }
  }
  return { ok: true, raw: stdout.trim() }
}

function devCliBridgePlugin(): Plugin {
  return {
    name: 'carddrill-dev-cli-bridge',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_cli/status', (_req, res) => {
        const probe = (cmd: string) =>
          new Promise<boolean>((resolve) => {
            if (cmd === 'agy' && findAgyFallback()) { resolve(true); return }
            const child = spawn(process.platform === 'win32' ? 'where' : 'which', [cmd], {
              stdio: 'ignore',
              windowsHide: true,
            })
            child.on('exit', (code) => resolve(code === 0))
            child.on('error', () => resolve(false))
          })
        Promise.all([probe('agy'), probe('gemini'), probe('codex')]).then(([agy, gemini, codex]) => {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ agy, gemini, codex, mode: 'web-dev' }))
        })
      })

      server.middlewares.use('/__dev_cli/run', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end('Method Not Allowed')
          return
        }
        let body = ''
        req.on('data', (chunk) => {
          body += chunk
        })
        req.on('end', () => {
          let payload: { provider?: DevProvider; prompt?: string; timeoutMs?: number; audioBase64?: string; model?: string; thinking?: string } = {}
          try {
            payload = JSON.parse(body || '{}')
          } catch {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }))
            return
          }
          const provider: DevProvider = payload.provider === 'codex' ? 'codex' : payload.provider === 'gemini' ? 'gemini' : 'agy'
          const prompt = String(payload.prompt || '')
          const timeoutMs = Math.min(Math.max(Number(payload.timeoutMs) || 60000, 5000), 120000)
          if (!prompt.trim()) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: 'Prompt is empty' }))
            return
          }
          if (payload.audioBase64 && provider !== 'agy' && provider !== 'gemini') {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: '当前仅 Antigravity (agy) 与 Gemini CLI 支持直传语音录音，请切换引擎或改用文本作答' }))
            return
          }

          const tmpDir = join(tmpdir(), `carddrill-cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
          mkdirSync(tmpDir, { recursive: true })
          const outFile = join(tmpDir, 'out.txt')
          const hasAudio = Boolean(payload.audioBase64)
          if (hasAudio && payload.audioBase64) {
            const buf = Buffer.from(payload.audioBase64, 'base64')
            if (buf.length > 15 * 1024 * 1024) {
              rmSync(tmpDir, { recursive: true, force: true })
              res.statusCode = 413
              res.end(JSON.stringify({ ok: false, error: '录音文件超过 15 MB 上限，请缩短口述时长' }))
              return
            }
            writeFileSync(join(tmpDir, 'answer.wav'), buf)
          }
          const model = typeof payload.model === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/ ()-]{0,79}$/.test(payload.model.trim()) ? payload.model.trim() : ''
          const thinking = typeof payload.thinking === 'string' && ['off', 'low', 'medium', 'high', 'xhigh', 'max'].includes(payload.thinking) ? payload.thinking : ''
          const env: NodeJS.ProcessEnv = { ...process.env }
          if (provider === 'gemini' && thinking) {
            const budgetMap: Record<string, number> = { off: 0, low: 2048, medium: 8192, high: 16384, xhigh: 24576, max: 32768 }
            const levelMap: Record<string, string> = { off: 'LOW', low: 'LOW', medium: 'MEDIUM', high: 'HIGH', xhigh: 'XHIGH', max: 'XHIGH' }
            const cfg25 = { generateContentConfig: { thinkingConfig: { includeThoughts: thinking !== 'off', thinkingBudget: budgetMap[thinking] } } }
            const cfgModern = { generateContentConfig: { thinkingConfig: { includeThoughts: true, thinkingLevel: levelMap[thinking] } } }
            const customOverrides = model
              ? [{ match: { model }, modelConfig: /^gemini-2(\.|-|$)/.test(model) ? cfg25 : cfgModern }]
              : [
                  { match: { model: 'chat-base-3' }, modelConfig: cfgModern },
                  { match: { model: 'chat-base-2.5' }, modelConfig: cfg25 },
                ]
            const settingsFile = join(tmpDir, 'gemini-thinking-settings.json')
            writeFileSync(settingsFile, JSON.stringify({ modelConfigs: { customOverrides } }))
            env.GEMINI_CLI_SYSTEM_SETTINGS_PATH = settingsFile
          }
          const geminiInline = hasAudio
            ? 'Listen to @answer.wav as the candidate spoken answer and follow the JSON instructions on stdin only.'
            : 'Read the task from standard input and return the requested JSON only.'
          const codexEffort = thinking ? (thinking === 'off' ? 'low' : thinking === 'max' ? 'xhigh' : thinking) : ''
          const agyEffort = thinking && !/^orchestrator/i.test(model) ? (thinking === 'off' ? 'low' : thinking) : ''
          const rawArgs =
            provider === 'agy'
              ? ['--input-format', 'stream-json', '--output-format', 'stream-json', ...(model ? ['--model', model] : []), ...(agyEffort ? ['--effort', agyEffort] : [])]
              : provider === 'gemini'
                ? ['--skip-trust', ...(model ? ['-m', model] : []), '-p', geminiInline, '--output-format', 'json']
                : ['exec', ...(model ? ['-m', model] : []), ...(codexEffort ? ['-c', `model_reasoning_effort="${codexEffort}"`] : []), '--sandbox', 'read-only', '--skip-git-repo-check', '-o', outFile, '-']
          const launch = resolveCliLaunch(provider, rawArgs)

          const child = spawn(launch.command, launch.args, {
            cwd: tmpDir,
            env,
            windowsHide: true,
            shell: launch.shell,
          })

          let stdout = ''
          let stderr = ''
          let settled = false

          const finish = (statusCode: number, data: Record<string, unknown>) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            try {
              rmSync(tmpDir, { recursive: true, force: true })
            } catch {
              // ignore cleanup errors
            }
            res.statusCode = statusCode
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(data))
          }

          const timer = setTimeout(() => {
            try {
              child.kill()
            } catch {
              // ignore
            }
            finish(504, { ok: false, error: `${provider} CLI timed out after ${timeoutMs}ms` })
          }, timeoutMs)

          child.stdout?.on('data', (d) => {
            stdout += d.toString('utf8')
          })
          child.stderr?.on('data', (d) => {
            stderr += d.toString('utf8')
          })
          child.on('error', (err) => {
            finish(500, { ok: false, error: `Failed to launch ${provider} CLI: ${err.message}` })
          })
          child.on('close', (code) => {
            const raw =
              provider === 'codex' && existsSync(outFile)
                ? readFileSync(outFile, 'utf8')
                : stdout
            if (code !== 0) {
              finish(500, { ok: false, error: stderr.trim() || raw.trim() || `${provider} exited with code ${code}` })
              return
            }
            if (provider === 'agy') {
              const extracted = extractAgyStreamResult(raw)
              if (!extracted.ok) {
                finish(500, { ok: false, error: extracted.error })
                return
              }
              finish(200, { ok: true, provider, raw: extracted.raw, stderr: stderr.trim() })
              return
            }
            finish(200, { ok: true, provider, raw: raw.trim(), stderr: stderr.trim() })
          })

          if (provider === 'agy') {
            const agyPrompt = hasAudio
              ? `请先使用 read_file 读取当前工作目录的音频文件 answer.wav 作为候选人口述作答，再严格按以下 JSON 指令输出（仅输出 JSON，不要修改文件）：\n\n${prompt}`
              : prompt
            child.stdin?.write(JSON.stringify({ event: 'user', message: { content: agyPrompt } }) + '\n', 'utf8')
          } else {
            child.stdin?.write(prompt, 'utf8')
          }
          child.stdin?.end()
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), devCliBridgePlugin()],
  clearScreen: false,
  server: {
    port: 5176,
    strictPort: true,
  },
})
