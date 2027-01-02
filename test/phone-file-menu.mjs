// 폰 파일 줄 끝 ⋯ → 아래에서 올라오는 메뉴 (PF · 2026-12-10 Dave «안뜬다. 모바일은 파일 드래그 드롭으로 기능이 되어있음» → 목업 `03_디자인/2026-12-10_폰-파일메뉴-목업` «이대로 만들고 배포»)
// 폰은 파일을 길게 누르면 끌기가 시작돼 우클릭 메뉴가 안 뜬다 — 그래서 **손가락으로 ⋯ 를 눌러서** 잰다(contextmenu 를 흉내 내지 않는다).
// 실패면 exit 1. `npm run qa` 끝에서 돈다.
import { phoneTab } from './fixtures/phone.mjs'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const [root, data, fbHome, claudeCfg] = ['vault', 'data', 'home', 'claude'].map((x) => mkdtempSync(join(tmpdir(), `fb-${x}-`)))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const dir = join(root, '3. Area/제품_Rondo'); mkdirSync(join(dir, '자료')); writeFileSync(join(dir, '자료/속.md'), '속\n')
writeFileSync(join(dir, 'CLAUDE.md'), '# x\n'); writeFileSync(join(dir, '가.md'), '# 하나\n\n글\n\n## 둘\n\n글\n'); writeFileSync(join(dir, '나.txt'), '나\n'); writeFileSync(join(dir, '회의록_2026-12-04_아주-긴-이름의-최종본-검토용.docx'), 'x')
writeFileSync(join(dir, '그림.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const codex = join(process.cwd(), 'test/fixtures/stub-codex.mjs'); chmodSync(codex, 0o755)
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: codex, FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = 7480, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => (await (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json())
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(150) } return false }
const { bots } = await api('/state').catch(() => ({})); const list = bots ?? await api('/bots')
let bot = list.find((b) => /제품_Rondo/.test(b.rel ?? '')); if (!bot) { await api('/bots/start', { rel: '3. Area/제품_Rondo' }); bot = (await api('/bots')).find((b) => /제품_Rondo/.test(b.rel ?? '')) }
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = {}; let ok = true
const same = (k, got, want) => { const good = JSON.stringify(got) === JSON.stringify(want); out[k] = good ? 'ok' : { got, want }; if (!good) ok = false }
const names = (pg) => pg.$$eval('.tsheet.fmenu button', (l) => l.map((b) => b.textContent.trim()))
const row = (pg, rel) => pg.locator(`.trow[data-rel="${rel}"]`)
const more = async (pg, rel) => { await row(pg, rel).locator('.frowmore').tap({ timeout: 4000 }); await pg.waitForSelector('.tsheet.fmenu', { timeout: 3000 }); await wait(200) }
const gone = (pg) => until(async () => !(await pg.$('.tsheet.fmenu')) && !(await pg.$('.backdrop')), 2000)
const FILE = ['첨부로 보내기', '공유…', '이름 바꾸기', '복제', '새 문서', '새 폴더', '휴지통으로']
const DIR = ['이 하위 폴더로 새 봇 시작', '폴더째 첨부', '공유…', '이름 바꾸기', '복제', '새 문서', '새 폴더', '휴지통으로']
const LONG = '회의록_2026-12-04_아주-긴-이름의-최종본-검토용.docx'
try {
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const ph = await ctx.newPage(); const errs = []; ph.on('pageerror', (e) => errs.push(e.message))
  await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:pjtab', 'files') })
  await ph.route('**/api/state*', async (r) => { const a = await r.fetch(); const j = await a.json(); if (j.device) j.device.main = false; await r.fulfill({ response: a, json: j }) })
  const files = async () => { await phoneTab(ph, bot.id, 'files'); await ph.waitForSelector('.trow[data-rel="가.md"]', { timeout: 8000 }); await wait(400) }
  await ph.goto(base + `/#bot=${bot.id}`); await ph.waitForSelector('.composer', { timeout: 15000 }); await wait(700); await files()
  // ── 줄 — ⋯ 는 손가락 크기, 긴 이름·시각과 안 겹치고 화면 안 ──
  same('모든 줄에 ⋯ · 44 · 안 겹침', await ph.$$eval('.trow[data-rel]', (l) => l.map((b) => { const m = b.querySelector('.frowmore'); if (!m) return `${b.dataset.rel} 없음`; const r = m.getBoundingClientRect(), t = b.querySelector('time').getBoundingClientRect(), n = b.querySelector('.n').getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.right <= innerWidth && t.right <= r.left + 0.5 && n.right <= t.left + 0.5 && n.width > 100 ? '' : `${b.dataset.rel} ${JSON.stringify([n, t, r])}` }).filter(Boolean)), [])
  same('줄은 그대로 끌린다', await ph.$$eval('.trow[data-rel]', (l) => l.every((b) => b.draggable)), true)
  await ph.screenshot({ path: 'test/tmp/phone-file-menu-row.png' }).catch(() => {})
  // ── 파일 ──
  await more(ph, '가.md'); same('파일 메뉴', await names(ph), FILE); same('제목은 파일 이름', await ph.$eval('.tsheet.fmenu .ti', (e) => e.textContent), '가.md')
  same('⋯ 는 파일을 열지 않는다', await ph.$('.docwrap .dtb'), null)
  same('화면 안 · 줄 44 이상 · 맨 위에 있다', await ph.evaluate(() => { const r = document.querySelector('.tsheet.fmenu').getBoundingClientRect(); return r.top >= 0 && Math.abs(r.bottom - innerHeight) < 1 && r.left === 0 && r.right === innerWidth && [...document.querySelectorAll('.tsheet.fmenu button')].every((b) => { const q = b.getBoundingClientRect(); return q.height >= 44 && b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)) }) }), true)
  await ph.screenshot({ path: 'test/tmp/phone-file-menu-file.png' }).catch(() => {})
  // ── 닫기 — 뒤의 줄 위를 눌러도 그 파일이 열리지 않고 메뉴만 닫힌다 ──
  const q = await row(ph, '가.md').boundingBox(); await ph.touchscreen.tap(q.x + 80, q.y + q.height / 2); same('어두운 곳을 누르면 닫힌다', await gone(ph), true); await wait(300)
  same('닫으면서 뒤의 파일을 열지 않는다', await ph.$('.docwrap .dtb'), null)
  // ── 폴더 · 그림 ──
  await more(ph, '자료'); same('폴더 메뉴', await names(ph), DIR); same('⋯ 는 폴더를 펼치지 않는다', !(await ph.$('.trow[data-rel="자료/속.md"]')), true)
  await ph.screenshot({ path: 'test/tmp/phone-file-menu-dir.png' }).catch(() => {}); await ph.keyboard.press('Escape'); same('⎋ 로 닫힌다', await gone(ph), true)
  await more(ph, '그림.png'); same('그림 메뉴', await names(ph), [...FILE.slice(0, 2), '이미지 복사', ...FILE.slice(2)]); await ph.touchscreen.tap(200, 60); await gone(ph)
  // ── 실제로 듣는다 — 이름 바꾸기 · 복제 · 휴지통 · 첨부 ──
  const pick = async (rel, name) => { await more(ph, rel); await ph.locator('.tsheet.fmenu button', { hasText: name }).tap() }
  await pick('나.txt', '이름 바꾸기'); await ph.waitForSelector('.modal.ask input', { timeout: 3000 }); same('고르면 메뉴가 닫힌다', !(await ph.$('.tsheet.fmenu')), true)
  await ph.fill('.modal.ask input', '다.txt'); await ph.keyboard.press('Enter'); same('이름 바꾸기', await until(() => existsSync(join(dir, '다.txt')) && !existsSync(join(dir, '나.txt'))), true)
  await ph.waitForSelector('.trow[data-rel="다.txt"]', { timeout: 6000 }); await wait(300)
  await pick('다.txt', '복제'); same('복제', await until(async () => (await ph.$$eval('.trow[data-rel]', (l) => l.map((b) => b.dataset.rel))).filter((r) => /^다.*\.txt$/.test(r)).length === 2), true)
  await pick('다.txt', '휴지통으로'); same('휴지통으로', await until(() => !existsSync(join(dir, '다.txt'))), true); await wait(400)
  await pick(LONG, '첨부로 보내기'); await wait(500); /* 첨부하면 대화가 바로 선다 */
  same('첨부로 보내기', await until(() => ph.evaluate(() => /회의록/.test(document.querySelector('.composer')?.textContent ?? ''))), true)
  same('폰 오류', errs, []); await ctx.close()
  // ── 작은 폰(320 × 568) — 메뉴가 길어도 화면 안 ──
  const c2 = await br.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true }); const p2 = await c2.newPage(); await p2.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:pjtab', 'files') })
  await p2.goto(base + `/#bot=${bot.id}`); await p2.waitForSelector('.composer', { timeout: 15000 }); await wait(600); await phoneTab(p2, bot.id, 'files'); await p2.waitForSelector('.trow[data-rel="자료"]'); await wait(400); await more(p2, '자료')
  same('작은 폰에서도 화면 안', await p2.evaluate(() => { const s = document.querySelector('.tsheet.fmenu'), r = s.getBoundingClientRect(); s.scrollTop = 9999; const z = [...s.querySelectorAll('button')].at(-1).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && z.bottom <= innerHeight && z.height >= 44 }), true); await p2.screenshot({ path: 'test/tmp/phone-file-menu-small.png' }).catch(() => {}); await c2.close()
  // ── 데스크톱은 그대로 — ⋯ 가 없고 우클릭 메뉴가 뜬다 ──
  const pg = await br.newPage({ viewport: { width: 1500, height: 900 } }); await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:pjtab', 'files') })
  await pg.goto(base + `/#bot=${bot.id}`); await pg.waitForSelector('.trow[data-rel="가.md"]', { timeout: 15000 }); await wait(400)
  same('데스크톱에는 ⋯ 가 없다', await pg.$('.trow .frowmore'), null); await row(pg, '가.md').click({ button: 'right' }); same('데스크톱 우클릭은 떠 있는 메뉴', !!(await pg.waitForSelector('.menu.ctx', { timeout: 3000 })) && !(await pg.$('.tsheet')), true)
  console.log(JSON.stringify({ ok, ...out }, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill(); for (const d of [root, data, fbHome, claudeCfg]) { try { rmSync(d, { recursive: true, force: true }) } catch { /* 호스트가 막 닫히는 중 */ } } }
process.exit(ok ? 0 : 1)
