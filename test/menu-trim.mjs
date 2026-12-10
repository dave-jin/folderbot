// 파일 · 폴더 · 문서 메뉴는 목업의 목록 그대로다 (MT · 2026-12-10 Dave «쓸데없는 메뉴가 너무 많아» → 목업 `03_디자인/2026-12-10_메뉴-줄이기-목업` «이대로 좋다»)
// 데스크톱 · 폰(390) 각각 — 파일 · 폴더 · 그림 · 여러 개 · 문서 ⋯ 의 항목을 이름과 차례까지 본다. 하나라도 늘거나 줄면 빨강이다.
// ⌥⌘C — 메뉴에서 «경로 복사» 를 뺀 뒤 하나뿐인 길. 맥이 «ç» 로 주는 글쇠로도 경로가 복사돼야 한다.
// 실패면 exit 1. `npm run qa` 끝에서 돈다.
import { chmodSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const [root, data, fbHome, claudeCfg] = ['vault', 'data', 'home', 'claude'].map((x) => mkdtempSync(join(tmpdir(), `fb-${x}-`)))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const dir = join(root, '3. Area/제품_Rondo'); mkdirSync(join(dir, '자료'))
writeFileSync(join(dir, 'CLAUDE.md'), '# x\n'); writeFileSync(join(dir, '가.md'), '# 하나\n\n글\n\n## 둘\n\n글\n'); writeFileSync(join(dir, '나.txt'), '나\n')
writeFileSync(join(dir, '그림.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const codex = join(process.cwd(), 'test/fixtures/stub-codex.mjs'); chmodSync(codex, 0o755)
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: codex, FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = 7478, base = `http://127.0.0.1:${PORT}`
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
/** 메뉴의 항목 이름 — 오른쪽 단축키 글자(.k)는 뺀다 */
const names = (pg) => pg.$$eval('.menu button:not(.mb)', (l) => l.map((b) => [...b.querySelectorAll(':scope > span:not(.k)')].map((x) => x.textContent.trim()).join('') || b.textContent.trim()))
const ctxMenu = async (pg, rel) => {
  await pg.locator(`.panel .trow[data-rel="${rel}"]`).dispatchEvent('contextmenu', { clientX: 200, clientY: 200, bubbles: true }); await pg.waitForSelector('.menu.ctx'); await wait(150)
  const r = await names(pg); await pg.keyboard.press('Escape'); if (!(await until(async () => !(await pg.$('.menu.ctx')), 1500))) { await pg.mouse.click(5, 5); await wait(200) }
  return r
}
const FILE = ['첨부로 보내기', 'Finder에서 열기', '파일 복사', '이름 바꾸기', '복제', '새 노트', '새 폴더', '휴지통으로']
const DIR = ['이 하위 폴더로 새 봇 시작', '폴더째 첨부', 'Finder에서 열기', '폴더 복사', '이름 바꾸기', '복제', '새 노트', '새 폴더', '휴지통으로']
const onPhone = (l) => l.filter((x) => x !== 'Finder에서 열기').map((x) => (/^(파일|폴더) 복사$/.test(x) ? '공유…' : x))
try {
  // ── 데스크톱 ──
  const pg = await br.newPage({ viewport: { width: 1500, height: 900 } }); const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); window.__clip = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip.push(t) } } }) })
  await pg.goto(base + `/#bot=${bot.id}`); await pg.waitForSelector('.panel .trow[data-rel="가.md"]', { timeout: 15000 }); await wait(500)
  same('파일', await ctxMenu(pg, '가.md'), FILE)
  same('그림', await ctxMenu(pg, '그림.png'), [...FILE.slice(0, 3), '이미지 복사', ...FILE.slice(3)])
  same('폴더', await ctxMenu(pg, '자료'), DIR)
  for (const r of ['가.md', '나.txt']) await pg.locator(`.panel .trow[data-rel="${r}"]`).click({ modifiers: ['Meta'] })
  same('여러 개', await ctxMenu(pg, '가.md'), ['파일 복사 (2개)', '휴지통으로 (2개)'])
  await pg.locator('.panel .trow[data-rel="나.txt"]').click(); await wait(400)
  await pg.locator('.panel .trow[data-rel="나.txt"]').dispatchEvent('keydown', { key: 'ç', code: 'KeyC', metaKey: true, altKey: true, bubbles: true }); await wait(300)
  same('⌥⌘C', await pg.evaluate(() => window.__clip), [`${bot.abs}/나.txt`])
  await pg.locator('.panel .trow[data-rel="가.md"]').click(); await pg.waitForSelector('.docwrap .tocb', { timeout: 8000 }); await wait(400)
  await pg.click('.docwrap .dtb .ib[title="더 보기"]'); await pg.waitForSelector('.menu'); await wait(150)
  same('문서 ⋯', await names(pg), ['첨부로 보내기', 'Finder에서 열기', '탭 고정', 'PDF 로 저장', '글줄 넓게'])
  same('오류', errs, []); await pg.screenshot({ path: 'test/tmp/menu-trim-desk.png' }).catch(() => {}); await pg.close()
  // ── 폰 (390) · 원격 기기로 본다(메인이면 Finder 가 있다) ──
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const ph = await ctx.newPage(); await ph.addInitScript(() => localStorage.setItem('folderbot:token', 'x'))
  await ph.route('**/api/state*', async (r) => { const a = await r.fetch(); const j = await a.json(); if (j.device) j.device.main = false; await r.fulfill({ response: a, json: j }) })
  await ph.goto(base + `/#bot=${bot.id}`); await ph.waitForSelector('.composer', { timeout: 15000 }); await wait(700)
  await ph.locator('[data-tab="files"]').tap({ timeout: 5000 }); await ph.waitForSelector('.panel .trow[data-rel="가.md"]', { timeout: 8000 }); await wait(400)
  same('폰 «모두 접기» 단추가 보인다', await ph.$eval('.panel .sech .ib[title="모두 접기"]', (e) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).opacity === '1' && r.width >= 36 && r.right <= innerWidth }), true)
  same('폰 파일', await ctxMenu(ph, '가.md'), onPhone(FILE))
  same('폰 폴더', await ctxMenu(ph, '자료'), onPhone(DIR))
  await ph.locator('.panel .trow[data-rel="자료"]').dispatchEvent('contextmenu', { clientX: 200, clientY: 200, bubbles: true }); await ph.waitForSelector('.menu.ctx'); await wait(200)
  const fit = await ph.evaluate(() => { const r = document.querySelector('.menu.ctx').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && [...document.querySelectorAll('.menu.ctx button')].every((b) => b.getBoundingClientRect().height >= 44) })
  same('폰 메뉴가 화면 안 · 줄 44 이상', fit, true); await ph.screenshot({ path: 'test/tmp/menu-trim-phone.png' }).catch(() => {}); await ph.mouse.click(5, 5); await wait(300)
  await ph.locator('.panel .trow[data-rel="가.md"]').tap(); await ph.waitForSelector('.docwrap .dtb .ib[title="더 보기"]', { timeout: 8000 }); await wait(600)
  await ph.locator('.docwrap .dtb .ib[title="더 보기"]').tap(); await ph.waitForSelector('.menu'); await wait(150)
  same('폰 문서 ⋯', await names(ph), ['목차', '첨부로 보내기', '바깥으로 열기…', '탭 고정', '내용 복사', 'PDF 로 저장', '글줄 넓게'])
  await ctx.close()
  console.log(JSON.stringify({ ok, ...out }, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill(); for (const d of [root, data, fbHome, claudeCfg]) { try { rmSync(d, { recursive: true, force: true }) } catch { /* 호스트가 막 닫히는 중 */ } } }
process.exit(ok ? 0 : 1)
