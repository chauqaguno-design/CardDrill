#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listLanAddresses, startMobileServer } from './mobile-server.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const PORT = Number(process.env.CARDDRILL_PORT ?? 5177)
const CONNECT_URL = `http://127.0.0.1:${PORT}/connect.html`

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref()
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref()
  }
}

function isAlreadyRunning() {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${PORT}/api/health`, { timeout: 1200 }, (res) => {
      res.resume()
      resolve(res.statusCode === 200)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => { req.destroy(); resolve(false) })
  })
}

async function main() {
  if (process.platform === 'win32') {
    process.stdout.write('\x1b]0;CardDrill 手机联动服务 (关闭此窗口即停止手机连接)\x07')
  }

  if (await isAlreadyRunning()) {
    console.log(`CardDrill 手机联动服务已在端口 ${PORT} 运行，正在打开扫码控制台…`)
    openBrowser(CONNECT_URL)
    return
  }

  const distIndex = path.join(REPO_ROOT, 'dist', 'index.html')
  if (!fs.existsSync(distIndex)) {
    console.log('首次启动：正在构建 CardDrill 移动端前端资源（仅需几秒）…')
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
    const res = spawnSync(npmCmd, ['run', 'build'], { cwd: REPO_ROOT, stdio: 'inherit', shell: process.platform === 'win32' })
    if (res.status !== 0) {
      console.error('构建失败，请按任意键退出。')
      process.exit(1)
    }
  }

  const { port, token, deckDir } = await startMobileServer({ port: PORT })
  const addrs = listLanAddresses()
  const primary = addrs[0]

  console.log('\n==============================================================')
  console.log('   CardDrill · 简卡 手机联动服务已启动')
  console.log('==============================================================')
  console.log(`   共享题库目录 : ${deckDir}`)
  console.log(`   6 位配对码   : ${token}`)
  console.log(`   电脑扫码页面 : ${CONNECT_URL}`)
  if (primary) {
    console.log(`   手机直连地址 : http://${primary.ip}:${port}/?token=${token}`)
    console.log(`   当前优先网卡 : ${primary.iface} (${primary.ip})`)
  }
  console.log('--------------------------------------------------------------')
  console.log('   手机扫码后可「添加到主屏幕」，以后像独立 App 一样点开即用！')
  console.log('   保持本窗口开启即可持续同步与使用电脑端 Gemini/Codex CLI。')
  console.log('   关闭此窗口将停止手机联动服务。')
  console.log('==============================================================\n')

  if (!process.env.CARDDRILL_NO_OPEN) {
    openBrowser(CONNECT_URL)
  }
}

main().catch((err) => {
  console.error('启动失败：', err)
  process.exit(1)
})
