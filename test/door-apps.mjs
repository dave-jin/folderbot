// TK-3 · 다른 앱에서 할 일 넣기 (2026-12-28 Dave «다른 사람도 쉽게 할 수 있게» · 안 A «앱이 넣기» · 승인 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-28_할일-연결-목업`)
// ① 맥: 설정 › 연결 → [앱 연결] → Claude Code 를 누르면 설정 파일에 다리가 적히고, 그 명령을 그대로 띄우면 화면이 «연결됐어요» 로 바뀐다
// ② 그 다리로 넣은 할 일이 볼트에 들어가고 목록에 «오늘 …에 마지막으로 넣음» · [끊기] 를 누르면 설정에서 빠지고 다리도 못 들어온다
// ③ 폰 390: 같은 흐름 · 글 복사 · 누를 것 44px · 안 넘친다 ④ 화면과 답 어디에도 열쇠 글자가 없다
// 고치기 전 판(main c15438f)에는 /api/door 와 이 칸이 없어 모두 빨갛다. 진짜 Claude 설정과 열쇠고리는 건드리지 않는다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-'), F = '1. Projects/강의', fx = (n) => join(process.cwd(), 'test/fixtures', n)
for (const d of ['0. Inbox', F, '2. Area', '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, F, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, F, 'todo.md'), '# 할 일\n\n')
const conf = tmp('fb-claude-'), env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: conf, FOLDERBOT_CLI_BIN: fx('stub-claude.mjs'), FOLDERBOT_SECURITY_BIN: fx('stub-security.mjs'), STUB_KEYCHAIN: join(tmp('fb-key-'), 'k.json'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.DA_PORT || 7541), SHOTS = process.env.DA_SHOTS, THEME = process.env.DA_THEME || 'dark', base = `http://127.0.0.1:${PORT}`, wait = (ms) => new Promise((r) => setTimeout(r, ms))
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const api = async (p, body) => (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json().catch(() => null)
await api('/bots/start', { rel: F })
const servers = () => { try { return JSON.parse(readFileSync(join(conf, '.claude.json'), 'utf8')).mcpServers ?? {} } catch { return {} } }
/** 다른 앱이 하듯 — 설정에 적힌 명령을 그대로 띄워 말을 넣고, 나온 줄을 받는다 */
const app = (s, msgs) => new Promise((res) => { let out = ''; const p = spawn(s.command, s.args, { env }); p.stdout.on('data', (d) => { out += d }); p.on('exit', () => res(out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)))); p.stdin.end(msgs.map((m) => JSON.stringify(m) + '\n').join('')) })
const hi = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, call = (name, a = {}) => ({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: a } })
const { chromium } = await import('playwright-core'), br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
let ok = true; const step = async (k, f) => { let v; try { v = await f() } catch (e) { v = { ok: false, err: String(e.message ?? e).split('\n').slice(0, 3).join(' ') } } if (!v.ok) ok = false; console.log(`${v.ok ? 'OK  ' : 'FAIL'} ${k} ${JSON.stringify(v)}`) }
const errs = [], seen = []
const open = async (vp, mobile) => {
  const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, THEME)
  const pg = await cx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(String(e))); pg.on('response', async (r) => { if (r.url().includes('/api/door')) seen.push(await r.text().catch(() => '')) })
  await pg.goto(base); await pg.waitForSelector('.app', { timeout: 15000 }); await wait(1200); await pg.evaluate(() => window.dispatchEvent(new CustomEvent('fb:settings', { detail: 'bridges' }))); await pg.waitForSelector('[data-t="다른 앱에서 할 일 넣기"]'); return pg
}
const shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `${THEME}_${n}.png`) }) } }
const over = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('[data-door], [data-link], .brg-copy')].some((e) => e.scrollWidth > e.clientWidth + 1))
const small = (pg) => pg.$$eval('[data-door] button, [data-link] button, .setr[data-t="다른 앱에서 할 일 넣기"] button', (l) => l.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent))

const mac = await open({ width: 1280, height: 860 }, false); let bridge
await step('맥 · 바로 연결', async () => {
  await shot(mac, '01_맥-목록'); await mac.click('button:has-text("앱 연결")'); const apps = await mac.$$eval('[data-app] b', (l) => l.map((e) => e.textContent)); await until(() => mac.$('[data-app="claude-code"]:not([disabled])')); await shot(mac, '02_맥-고르기'); const alone = !(await mac.$('[data-t="지금 연결"]'))
  await mac.click('[data-app="claude-code"]'); await mac.waitForSelector('[data-door="app"]'); const w = await mac.textContent('[data-door="app"]'); await shot(mac, '03_맥-기다림'); bridge = servers()['folderbot-todo']
  return { apps, alone, bridge, ok: apps.join() === 'Claude Code,Grok Bot,그 밖의 앱' && alone && w.includes('첫 연결을 기다리는 중') && !(await mac.$('.brg-copy')) && bridge?.args.slice(-2).join() === 'todo-mcp,claude-code' && !(await over(mac)) }
})
await step('맥 · 적힌 명령을 띄우면 화면이 바뀐다', async () => {
  const r = await app(bridge, [hi, call('folderbot_folder_list')]); const on = await until(async () => (await mac.textContent('[data-door="app"]')).includes('연결됐어요')); await shot(mac, '04_맥-연결됨')
  return { name: r[0]?.result?.serverInfo?.name, on, ok: r[0]?.result?.serverInfo?.name === 'folderbot-todo' && r[1].result.content[0].text.includes('강의') && !!on }
})
await step('맥 · 넣으면 볼트에 들어가고 목록에 보인다', async () => {
  const r = await app(bridge, [hi, call('folderbot_todo_add', { title: '계산서 보내기', source: '메일', folder: '강의' })]), md = readFileSync(join(root, F, 'todo.md'), 'utf8'); await mac.click('[data-door] button:has-text("완료")')
  const row = await until(async () => { const t = await mac.textContent('[data-link="Claude Code"]'); return /오늘 \d\d:\d\d에 마지막으로 넣음/.test(t) && t }); await shot(mac, '05_맥-연결된-앱'); return { row, ok: r[1].result.content[0].text.includes('넣었어요') && /- \[ \] 계산서 보내기/.test(md) && !!row && !!(await mac.$('[data-t="지금 연결"]')) }
})
const ph = await open({ width: 390, height: 844 }, true)
await step('폰 · 글 복사로 연결', async () => {
  await shot(ph, '06_폰-목록'); const s1 = await small(ph), o1 = await over(ph); await ph.click('button:has-text("앱 연결")'); await shot(ph, '07_폰-고르기'); const s2 = await small(ph), o2 = await over(ph); await ph.click('[data-app="grok-bot"]'); await ph.waitForSelector('.brg-copy'); const t = await ph.textContent('.brg-copy'); await shot(ph, '08_폰-글'); const s3 = await small(ph), o3 = await over(ph)
  await ph.click('[data-door] button:has-text("이전")'); await ph.click('[data-app="other"]'); await ph.waitForSelector('.brg-copy'); const other = JSON.parse(await ph.textContent('.brg-copy')).mcpServers['folderbot-todo'], r = await app(other, [hi]); const on = await until(async () => (await ph.textContent('[data-door="app"]')).includes('연결됐어요')); await ph.click('[data-door] button:has-text("완료")')
  return { small: [s1, s2, s3], over: [o1, o2, o3], on, ok: ![...s1, ...s2, ...s3].length && !o1 && !o2 && !o3 && /실행 위치: 이 컴퓨터/.test(t) && /todo-mcp, grok-bot/.test(t) && !!r[0].result && !!on }
})
await step('폰에서 끊으면 설정에서 빠지고 다리도 못 들어온다', async () => {
  await ph.click('[data-link="Claude Code"] button:has-text("끊기")'); await wait(300); await shot(ph, '09_폰-끊기-확인'); await ph.locator('button:text-is("끊기")').last().click(); const gone = await until(async () => !(await ph.$('[data-link="Claude Code"]'))), left = servers()['folderbot-todo'], r = await app(bridge, [hi]); await shot(ph, '10_폰-끊은-뒤')
  return { gone, left, err: r[0]?.error?.message, ok: !!gone && !left && /다시 연결/.test(r[0]?.error?.message ?? '') && !!(await ph.$('[data-link="Grok Bot"]')) }
})
await step('열쇠 글자는 화면 · 답 · 기록 어디에도 없다', async () => {
  const files = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => readFileSync(join(e.parentPath, e.name), 'utf8')).join('\n'), all = seen.join('\n') + (await mac.content()) + (await ph.content()) + files(env.FOLDERBOT_DATA) + files(conf)
  return { answers: seen.length, ok: seen.length > 6 && !all.includes('fbt_') }
})
await step('화면 오류 없음', async () => ({ errs, ok: !errs.length }))
await br.close(); host.kill(); console.log(ok ? 'door-apps ✓' : 'door-apps ✗'); process.exit(ok ? 0 : 1)
