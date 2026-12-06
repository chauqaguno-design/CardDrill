import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function devCliBridgePlugin(): Plugin {
  return {
    name: 'carddrill-dev-cli-bridge',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_cli/status', (_req, res) => {
        const probe = (cmd: string) =>
          new Promise<boolean>((resolve) => {
            const child = spawn(process.platform === 'win32' ? 'where' : 'which', [cmd], {
              stdio: 'ignore',
              windowsHide: true,
            })
            child.on('exit', (code) => resolve(code === 0))
            child.on('error', () => resolve(false))
          })
        Promise.all([probe('gemini'), probe('codex')]).then(([gemini, codex]) => {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ gemini, codex, mode: 'web-dev' }))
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
          let payload: { provider?: 'gemini' | 'codex'; prompt?: string; timeoutMs?: number } = {}
          try {
            payload = JSON.parse(body || '{}')
          } catch {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }))
            return
          }
          const provider = payload.provider === 'codex' ? 'codex' : 'gemini'
          const prompt = String(payload.prompt || '')
          const timeoutMs = Math.min(Math.max(Number(payload.timeoutMs) || 60000, 5000), 120000)
          if (!prompt.trim()) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: 'Prompt is empty' }))
            return
          }

          const tmpDir = join(tmpdir(), `carddrill-cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
          mkdirSync(tmpDir, { recursive: true })
          const outFile = join(tmpDir, 'out.txt')
          const isWin = process.platform === 'win32'

          const cmd =
            provider === 'gemini'
              ? isWin
                ? 'gemini.cmd'
                : 'gemini'
              : isWin
                ? 'codex.cmd'
                : 'codex'
          const args =
            provider === 'gemini'
              ? ['-p', prompt, '--output-format', 'json']
              : ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '-o', outFile, '-']

          const child = spawn(cmd, args, {
            cwd: tmpDir,
            windowsHide: true,
            shell: isWin,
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
            if (code !== 0 && !raw.trim()) {
              finish(500, { ok: false, error: stderr.trim() || `${provider} exited with code ${code}` })
              return
            }
            finish(200, { ok: true, provider, raw: raw.trim(), stderr: stderr.trim() })
          })

          if (provider === 'codex') {
            child.stdin?.write(prompt, 'utf8')
            child.stdin?.end()
          }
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
