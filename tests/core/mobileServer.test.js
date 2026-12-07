// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { startMobileServer } from '../../scripts/mobile-server.mjs'

let cleanupDirs = []
let closeServer = null

afterEach(async () => {
  if (closeServer) { await closeServer(); closeServer = null }
  for (const dir of cleanupDirs) fs.rmSync(dir, { recursive: true, force: true })
  cleanupDirs = []
})

describe('LAN Mobile Companion Server', () => {
  it('serves deck, merges progress atomically, rejects traversal, and renders QR SVGs on /api/local-info', async () => {
    const tmpDeck = fs.mkdtempSync(path.join(os.tmpdir(), 'carddrill-test-deck-'))
    cleanupDirs.push(tmpDeck)
    fs.mkdirSync(path.join(tmpDeck, 'cards', '1.八股基础'), { recursive: true })
    fs.writeFileSync(
      path.join(tmpDeck, 'cards', '1.八股基础', '1.1 Java.md'),
      '# Java\n\n## J-01 测试题\n### 得分点\n- 点1\n- 点2\n- 点3\n### 完整答案\n测试答案\n'
    )

    const srv = await startMobileServer({ port: 0, host: '127.0.0.1', deckDir: tmpDeck })
    closeServer = srv.close
    const base = `http://127.0.0.1:${srv.port}`

    const health = await (await fetch(`${base}/api/health`)).json()
    expect(health.ok).toBe(true)

    const localInfo = await (await fetch(`${base}/api/local-info`)).json()
    expect(localInfo.ok).toBe(true)
    expect(localInfo.token).toMatch(/^\d{6}$/)
    if (localInfo.urls.length) {
      expect(localInfo.urls[0].qrSvg).toContain('<svg')
    }

    const deck = await (await fetch(`${base}/api/deck`, { headers: { 'X-CardDrill-Token': srv.token } })).json()
    expect(deck.files).toHaveLength(1)
    expect(deck.skills['tutor-bagu'].length).toBeGreaterThan(50)
    expect(deck.skills['qa-assistant'].length).toBeGreaterThan(50)

    const p1 = {
      version: 1,
      updatedAt: '2026-12-07T02:00:00Z',
      settings: { theme: 'auto', fontScale: 100, roundSize: 10, cliProvider: 'agy' },
      dailyActivity: { '2026-12-07': 2 },
      cards: {
        'J-01': {
          status: 'mastered', stability: 3, difficulty: 4, streak: 1, lapses: 0, inWrongBook: false,
          intervalDays: 3, lastReviewedAt: '2026-12-07T02:00:00Z', dueAt: '2026-12-10',
          lastScore: 3, maxScore: 3, rubricMissCounts: [0, 0, 0], history: []
        }
      }
    }
    const putRes = await (await fetch(`${base}/api/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CardDrill-Token': srv.token },
      body: JSON.stringify(p1)
    })).json()
    expect(putRes.ok).toBe(true)

    const got = await (await fetch(`${base}/api/progress`, { headers: { 'X-CardDrill-Token': srv.token } })).json()
    expect(got.progress.cards['J-01'].status).toBe('mastered')

    const bad = await fetch(`${base}/api/markdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CardDrill-Token': srv.token },
      body: JSON.stringify({ relativePath: '../escape.md', content: 'x' })
    })
    expect(bad.status).toBe(500)

    // Tunnel-forwarded requests must NEVER bypass localhost-only console or token auth
    const tunneledLocal = await fetch(`${base}/api/local-info`, {
      headers: { 'Cf-Connecting-Ip': '1.2.3.4' }
    })
    expect(tunneledLocal.status).toBe(403)
    const tunneledUnauth = await fetch(`${base}/api/deck`, {
      headers: { 'Cf-Connecting-Ip': '1.2.3.4' }
    })
    expect(tunneledUnauth.status).toBe(401)
  })
})
