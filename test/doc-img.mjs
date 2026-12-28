// 문서 안 그림의 자리 (BK · 2026-09-28 Dave: «문서 안에서 이미지는 여전히 안 보여»)
// 하위 폴더 문서의 `images/p.png` 는 그 문서 폴더 기준이 먼저, 없으면 봇 폴더 맨 위 기준. 그림 폭으로 어느 파일이 떴는지 잰다.
// ① 두 자리에 같은 이름 → 문서 옆 것 ② 봇 폴더에만 있는 것(붙여넣기) ③ `%20` 경로 ④ 링크를 두른 그림 ⑤ `/` 로 시작하면 봇 폴더 것 ⑥ `../`. 실패면 exit 1.
// 고치기 전 판에서는 ①④ 가 맨 위 그림으로, ③ 이 안 뜸으로 빨개진다. `npm run qa` 끝에서 돈다.
import { createHmac } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (p) => mkdtempSync(join(tmpdir(), p)), root = tmp('fb-vault-')
const png = (w) => { const p = new PNG({ width: w, height: 12 }); p.data.fill(200); return PNG.sync.write(p) }
const dir = join(root, '3. Area/제품_Rondo')
for (const d of ['1. Inbox', '2. Projects', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
for (const d of ['images', '첨부', '초안/images']) mkdirSync(join(dir, d), { recursive: true })
writeFileSync(join(dir, 'CLAUDE.md'), '# x\n')
const put = (rel, w) => writeFileSync(join(dir, rel), png(w))
put('images/p.png', 91); put('초안/images/p.png', 22); put('첨부/q.png', 33); put('초안/images/빈 칸.png', 44); put('images/up.png', 55)
writeFileSync(join(dir, '초안/글.md'), ['# 그림 글', '![](images/p.png)', '![](첨부/q.png)', '![](images/빈%20칸.png)', '[![](images/p.png)](https://example.com/a)', '![](/images/p.png)', '![](../images/up.png)', ''].join('\n\n'))
const want = [22, 33, 44, 22, 91, 55]
const data = tmp('fb-data-')
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: data, CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = 7469, base = `http://127.0.0.1:${PORT}`, wait = (ms) => new Promise((r) => setTimeout(r, ms))
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const api = async (p, body) => (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json()
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' }), sess = await api(`/bots/${bot.id}/sessions`, { name: 'g' })
/** 임시 호스트의 열쇠로 만드는 세션 토큰(`host/mcpAuth.ts`) — 열쇠 파일은 첫 대화가 돌 때 생긴다 */
const tok = () => createHmac('sha256', Buffer.from(readFileSync(join(data, 'mcp.key'), 'utf8').trim(), 'base64url')).update(`${bot.id}\n${sess.id}`).digest('base64url')
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] }); let ok = true
try {
  for (const [name, o] of [['데스크톱', { viewport: { width: 1600, height: 1000 } }], ['폰', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
    const pg = await br.newPage({ ...o, deviceScaleFactor: 1 }); await pg.addInitScript(() => localStorage.setItem('folderbot:token', 'x'))
    await pg.goto(base + `/#bot=${bot.id}&s=${sess.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await wait(500)
    await api(`/sessions/${sess.id}/send`, { text: '되읊어: 준비' }); await wait(1300)   // 도는 세션이 있어야 문서 띄우기가 화면에 닿는다
    const r = await (await fetch(base + `/mcp/${bot.id}?sid=${sess.id}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok()}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'rondo_open', arguments: { path: '초안/글.md' } } }) })).json(); if (r.error || r.result?.isError) throw new Error('rondo_open ' + JSON.stringify(r))
    const read = () => pg.evaluate(() => [...document.querySelectorAll('.mded .lp-img img')].map((i) => { i.loading = 'eager'; return i.complete ? i.naturalWidth : -1 }))
    let got = []; for (let i = 0; i < 40; i++) { got = await read(); if (got.length === want.length && !got.includes(-1)) break; await wait(250) }
    const good = JSON.stringify(got) === JSON.stringify(want); ok &&= good
    console.log(`${good ? '✓' : '✗'} ${name} — 그림 폭 ${JSON.stringify(got)} · 바라는 값 ${JSON.stringify(want)}`); await pg.close()
  }
} catch (e) { ok = false; console.error('✗ ' + e.message) } finally { await br.close(); host.kill() }
process.exit(ok ? 0 : 1)
