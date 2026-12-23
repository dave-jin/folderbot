// FE · 답이 끝나는 순간에도 맨 아래를 따라간다 (2026-12-23 · 스모크가 가끔 빨갛던 것을 파 보니 배포된 판의 버그였다)
// 답이 끝나는 프레임에 내용이 잠깐 줄었다 늘면 브라우저가 스크롤을 끝으로 당기고, 앱이 그것을 «사람이 올렸다» 로 읽어 마지막 67px 이 가려졌다.
// 한 번으로는 놓친다(고치기 전 판에서 한 번에 약 3분의 2 확률) — 폰 폭 창 4개에서 3번씩 잰다. ② 사람이 올린 것은 끌어내리지 않는다. `npm run qa` 에서 돈다. 실패면 exit 1.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const repo = process.cwd(), port = Number(process.env.FE_PORT || 7527), pages = 4, reps = 3
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), wait = (n) => new Promise((r) => setTimeout(r, n))
const root = tmp('fb-vault-'), REL = '3. Area/제품_Rondo'
for (const d of ['1. Inbox', '2. Projects', REL, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, REL, 'CLAUDE.md'), '# x\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), FOLDERBOT_CLI_BIN: join(repo, 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: tmp('fb-claude-') }
const base = `http://127.0.0.1:${port}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env, cwd: repo }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(port)], { env, cwd: repo }); process.on('exit', () => host.kill())
for (let i = 0; i < 100; i++) { if (await fetch(base + '/api/health').then((r) => r.ok, () => false)) break; await wait(100) }
const api = async (p, b) => (await fetch(base + '/api' + p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : undefined)).json()
const bot = await api('/bots/start', { rel: REL })
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = []; let up = null
await Promise.all(Array.from({ length: pages }, async (_, k) => {
  await wait(k * 350)
  const sid = (await api(`/bots/${bot.id}/sessions`, { name: 'p' + k })).id
  const pg = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true })
  await pg.addInitScript(() => localStorage.setItem('folderbot:token', 'x'))
  await pg.goto(`${base}/#bot=${bot.id}&s=${sid}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await wait(500)
  await api(`/sessions/${sid}/send`, { text: '확인: **굵게**\n- 하나\n- 둘\n링크 https://example.com/a 끝' }); await wait(1500)
  const gap = () => pg.evaluate(() => { const s = document.querySelector('.chat-scroll'); return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight) })
  for (let r = 0; r < reps; r++) {
    const g0 = await gap()
    await api(`/sessions/${sid}/send`, { text: '마크다운스트리밍' })
    await pg.waitForSelector('.md.streaming', { timeout: 8000 }); for (let i = 0; i < 60 && (await pg.$('.md.streaming')); i++) await wait(200)
    await wait(900); const g = await gap()
    out.push({ k, r, g0, g })
    if (g > 2) { await pg.evaluate(() => { const s = document.querySelector('.chat-scroll'); s.scrollTop = s.scrollHeight }); await wait(300) }
  }
  // ② 흘러나오는 중에 사람이 위로 올리면 그 자리에 둔다
  if (k === 0) {
    await api(`/sessions/${sid}/send`, { text: '마크다운스트리밍' }); await pg.waitForSelector('.md.streaming', { timeout: 8000 }); await wait(1200)
    up = await pg.evaluate(async () => { const s = document.querySelector('.chat-scroll'); s.scrollTop -= 200; const at = s.scrollTop; for (let i = 0; i < 60 && document.querySelector('.md.streaming'); i++) await new Promise((r) => setTimeout(r, 200)); await new Promise((r) => setTimeout(r, 900)); return { at: Math.round(at), now: Math.round(s.scrollTop) } })
  }
}))
const bad = out.filter((o) => o.g > 2), pre = out.filter((o) => o.g0 > 2)
const check = (ok, what, got) => { console.log(`${ok ? '✅' : '🔴'} ${what}${ok ? '' : ' · ' + JSON.stringify(got)}`); return ok }
const all = [
  check(out.length === pages * reps && !pre.length, `전제 — ${pages * reps}번 모두 보내기 전에 맨 아래`, pre),
  check(!bad.length, `① 폰 · 답이 끝난 뒤에도 맨 아래에 남는다(${out.length}번 중 끊김 ${bad.length})`, bad),
  check(up && Math.abs(up.at - up.now) <= 2, '② 흘러나오는 중에 사람이 올리면 끌어내리지 않는다', up),
]
await br.close(); host.kill(); process.exit(all.every(Boolean) ? 0 : 1)
