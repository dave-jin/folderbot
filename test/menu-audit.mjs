// 나머지 메뉴 정리 — 목업 `03_디자인/2026-12-10_메뉴-전체점검-목업` 그대로다 (MA · 2026-12-10 Dave «이 외에 모든 메뉴의 비효율성을 전체 점검해줘» → 카드 «이대로 고치고 배포»)
// 채팅 + · 새 세션 · 문서 ⋯(그림 · 웹페이지) · 오케스트레이터 ⋯ · 봇 ⋯ · 파일/할 일 머리 단추 · 그림 보기 · 맥 바꾸기 · 메뉴 막대 패널을 데스크톱과 폰(390)에서 본다.
// 뺀 단추마다 «남은 길» 도 본다 — 다 끝난 폴더에서도 폰에 «새 할 일» 줄이 있고, «취소» 없이 빈 곳을 만지면 메뉴가 닫힌다.
// 실패면 exit 1. `npm run qa` 끝에서 돈다.
import { chmodSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const [root, data, fbHome, claudeCfg] = ['vault', 'data', 'home', 'claude'].map((x) => mkdtempSync(join(tmpdir(), `fb-${x}-`)))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const dir = join(root, '3. Area/제품_Rondo'); mkdirSync(join(dir, '자료'))
writeFileSync(join(dir, 'CLAUDE.md'), '# x\n'); writeFileSync(join(dir, '쪽.html'), '<p>쪽</p>\n'); writeFileSync(join(dir, 'todo.md'), '## 할 일\n\n- [ ] 첫째\n\n## 완료\n\n- [x] 끝난 것\n');
const none = join(root, '3. Area/빈할일'); mkdirSync(none); writeFileSync(join(none, 'CLAUDE.md'), '# x\n'); writeFileSync(join(none, 'todo.md'), '## 완료\n\n- [x] 끝난 것\n'); writeFileSync(join(dir, '가.md'), '# 하나\n\n글\n\n## 둘\n\n글\n'); writeFileSync(join(dir, '나.txt'), '나\n')
writeFileSync(join(dir, '그림.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const codex = join(process.cwd(), 'test/fixtures/stub-codex.mjs'); chmodSync(codex, 0o755)
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: codex, FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = 7479, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => (await (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json())
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(150) } return false }
const { bots } = await api('/state').catch(() => ({})); const list = bots ?? await api('/bots')
let bot = list.find((b) => /제품_Rondo/.test(b.rel ?? '')); if (!bot) { await api('/bots/start', { rel: '3. Area/제품_Rondo' }); bot = (await api('/bots')).find((b) => /제품_Rondo/.test(b.rel ?? '')) }
let bot2 = list.find((b) => /빈할일/.test(b.rel ?? '')); if (!bot2) { await api('/bots/start', { rel: '3. Area/빈할일' }); bot2 = (await api('/bots')).find((b) => /빈할일/.test(b.rel ?? '')) }
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = {}; let ok = true
const same = (k, got, want) => { const good = JSON.stringify(got) === JSON.stringify(want); out[k] = good ? 'ok' : { got, want }; if (!good) ok = false }
/** 메뉴의 항목 이름 — 오른쪽 단축키 글자(.k)는 뺀다 */
const names = (pg) => pg.$$eval('.menu button:not(.mb):not(.seg button)', (l) => l.map((b) => [...b.querySelectorAll(':scope > span:not(.k)')].map((x) => x.textContent.trim()).join('') || b.textContent.trim()))
const plus = (pg) => pg.$$eval('.cpop.plus > *', (l) => l.map((e) => (e.tagName === 'HR' ? '—' : e.querySelector('.t b')?.textContent.trim())).filter(Boolean))
const heads = (pg, t) => pg.evaluate((t) => [...([...document.querySelectorAll('.panel .sech, .rfiles .sech')].find((x) => x.querySelector(':scope > span')?.textContent === t)?.querySelectorAll('.tools .ib') ?? [])].map((e) => e.title.split(' — ')[0]), t)
const docMenu = async (pg, rel, ready, tap) => {
  const r = pg.locator(`.trow[data-rel="${rel}"]`); await (tap ? r.tap() : r.click()); await pg.waitForSelector(ready, { timeout: 8000 }); await wait(400)
  await pg.click('.docwrap .dtb .ib[title="더 보기"]'); await pg.waitForSelector('.menu'); await wait(150)
  const got = [...await names(pg), ...await pg.$$eval('.menu .mrow > span:first-child', (l) => l.map((x) => x.textContent.trim()))]; await pg.keyboard.press('Escape'); await wait(200); return got
}
/** 정렬 메뉴 셋이 잘리지 않고 그 자리에서 눌리나 */
const sortOk = (pg) => pg.evaluate(() => { const b = [...document.querySelectorAll('.menu button')].filter((x) => /고친 순|이름 \(|숨김/.test(x.textContent)); return b.length === 3 && b.every((x) => { const r = x.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.left >= 0 && r.right <= innerWidth && x.contains(t) }) })
const enter = (pg) => pg.route('**/api/state*', async (r) => { const a = await r.fetch(); const j = await a.json(); if (j.device) j.device.main = false; await r.fulfill({ response: a, json: j }) })
try {
  // ── 데스크톱 ──
  const pg = await br.newPage({ viewport: { width: 1500, height: 900 } }); const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => {
    if (window.top !== window) return   // 격리된 웹페이지 틀에는 저장소가 없다
    localStorage.setItem('folderbot:token', 'x'); window.__managed = 0
    const macs = [{ id: 'A', name: '가 맥', url: 'http://a', state: 'on', waiting: 0, active: true, shortcut: 1 }, { id: 'B', name: '나 맥', url: 'http://b', state: 'on', waiting: 0, active: false, shortcut: 2 }]
    window.folderbotDesktop = { macs: { list: async () => macs, onChange: () => () => {}, switchTo: () => {}, manage: () => { window.__managed++ } } }
  })
  await pg.goto(base + `/#bot=${bot.id}`); await pg.waitForSelector('.trow[data-rel="가.md"]', { timeout: 15000 }); await wait(500)
  same('파일 머리', await heads(pg, '파일'), ['정렬', '이름으로 거르기 (⌘F)', '새 문서', '모두 접기'])
  await pg.hover('.rfiles .sech:has-text("파일")'); await pg.click('.rfiles .sech .ib[title="정렬"]'); await wait(250); same('정렬 메뉴가 화면 안에서 눌린다', await sortOk(pg), true)
  await pg.click('.rfiles .sech .ib[title="정렬"]'); await wait(200); same('정렬을 다시 누르면 닫힌다', await pg.$$eval('.menu', (l) => l.length), 0)
  same('할 일 머리', await heads(pg, '할 일'), ['새 할 일', '이름으로 거르기', 'todo.md 를 열어 원문 고치기'])
  same('참조 폴더는 아래 줄에', await pg.$$eval('.rfiles .trefadd', (l) => l.length), 1)
  same('웹페이지 ⋯', await docMenu(pg, '쪽.html', '.docwrap .hframe'), ['첨부로 보내기', 'Finder에서 열기', '탭 고정'])
  same('그림 ⋯', await docMenu(pg, '그림.png', '.docwrap .imgv img'), ['첨부로 보내기', 'Finder에서 열기', '탭 고정'])
  same('그림 복사 단추는 위쪽 하나', [await pg.$$eval('.docwrap .zbar .cp', (l) => l.length), await pg.$$eval('.docwrap .dtb .copyb', (l) => l.length)], [0, 1])
  same('글 ⋯ 은 그대로', await docMenu(pg, '가.md', '.docwrap .tocb'), ['첨부로 보내기', 'Finder에서 열기', '탭 고정', 'PDF 로 저장', '글자 크기', '글 폭'])
  await pg.click('.cbar button[title="첨부"]'); await pg.waitForSelector('.cpop.plus'); await wait(150)
  same('채팅 +', await plus(pg), ['파일 올리기', '이 폴더에서 고르기', '—', '할 일 불러오기', '루틴으로 만들기']); await pg.screenshot({ path: 'test/tmp/menu-audit-plus.png' }).catch(() => {})
  await pg.keyboard.press('Escape'); await wait(200)
  await pg.click('.panel .ptools .tb.more'); await pg.waitForSelector('.menu'); await wait(150)
  same('봇 ⋯ 의 은퇴 이름', (await names(pg)).at(-1), '은퇴 (Archive 로)'); await pg.keyboard.press('Escape'); await wait(200)
  await pg.click('button.mac-sw'); await pg.waitForSelector('.macpop'); await wait(150)
  same('맥 바꾸기', await pg.$$eval('.macpop .mact', (l) => l.map((b) => b.textContent.trim())), ['맥 추가 · 관리…'])
  await pg.click('.macpop .mact'); same('맥 추가 · 관리 → 관리 창', await pg.evaluate(() => window.__managed), 1)
  await pg.evaluate(() => { location.hash = 'bot=orch&full=1' }); await wait(900)
  same('오케스트레이터 ⋯ — 안 읽은 것이 없으면 없다', await pg.$$eval('.panel .ptools .tb.more', (l) => l.length), 0)
  await pg.click('.composer .cin'); await pg.click('.cbar button[title="첨부"]'); await pg.waitForSelector('.cpop.plus'); await wait(150)
  same('오케스트레이터 +', await plus(pg), ['파일 올리기', '볼트에서 고르기'])
  await pg.keyboard.press('Escape'); await wait(200)
  // 보고 있지 않은 세션에 답이 오면 ⋯ 가 다시 서고, «모두 읽음» 하나가 있고, 누르면 단추째 사라진다
  const os = await api('/bots/orch/sessions', { name: '안 보는 세션' }); await api(`/sessions/${os.id}/send`, { text: '안녕' })
  const late = async () => { const x = (await api('/bots/orch/sessions')).find((y) => y.id === os.id); return x && x.state !== 'running' && (x.lastReplyAt ?? 0) > (x.readAt ?? 0) }
  same('검사 전제 · 안 읽은 답이 생겼다', await until(late), true)
  same('오케스트레이터 ⋯ — 안 읽은 것이 있으면 선다', await until(async () => !!(await pg.$('.panel .ptools .tb.more'))), true)
  if (await pg.$('.panel .ptools .tb.more')) {
    await pg.click('.panel .ptools .tb.more'); await pg.waitForSelector('.menu'); await wait(150); same('오케스트레이터 ⋯ 항목', await names(pg), ['모두 읽음'])
    await pg.locator('.menu button', { hasText: '모두 읽음' }).click(); same('모두 읽으면 ⋯ 가 사라진다', await until(async () => !(await pg.$('.panel .ptools .tb.more')) && !(await pg.$('.menu'))), true)
  }
  same('오류', errs, []); await pg.close()
  // ── 메뉴 막대 패널 — 살아 있는 코드가 있을 때만 «새 페어링 코드» ──
  for (const [k, pairing, want] of [['메뉴 막대 · 코드 없음', null, 0], ['메뉴 막대 · 지난 코드', { code: '111111', expiresAt: 1 }, 0], ['메뉴 막대 · 코드 있음', { code: '222222', expiresAt: Date.now() + 1e8 }, 1]]) {
    const t = await br.newPage({ viewport: { width: 320, height: 800 } })
    await t.addInitScript((p) => { localStorage.setItem('folderbot:token', 'x'); window.fbTray = { on: (f) => f({ waiting: 0, mood: 'idle', mode: 'host', hostLabel: 'x', root: '/x', pairing: p, update: { current: '1' }, loginItem: false, macs: [] }), act: () => {}, size: () => {} } }, pairing)
    await t.goto(base + '/tray.html'); await t.waitForSelector('.tmi:has-text("폰에서 열 주소 복사")', { timeout: 8000 })
    same(k, await t.$$eval('.tmi .l', (l) => l.filter((x) => x.textContent === '새 페어링 코드').length), want); await t.close()
  }
  // ── 폰 (390) ──
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const ph = await ctx.newPage(); const perrs = []; ph.on('pageerror', (e) => perrs.push(e.message)); await ph.addInitScript(() => localStorage.setItem('folderbot:token', 'x')); await enter(ph)
  await ph.goto(base + `/#bot=${bot.id}`); await ph.waitForSelector('.composer', { timeout: 15000 }); await wait(700)
  await ph.locator('.composer.ph .cleft .plusb').tap(); await ph.waitForSelector('.cpop.plus'); await wait(200)
  same('폰 +', await plus(ph), ['카메라로 찍기', '사진·파일 고르기', '이 폴더에서 고르기', '—', '할 일 불러오기', '루틴으로 만들기']); await ph.screenshot({ path: 'test/tmp/menu-audit-phone-plus.png' }).catch(() => {})
  await ph.locator('.composer.ph .cleft .plusb').tap(); await wait(300)
  // 새 세션 메뉴 — «취소» 없이, 마우스 신호가 안 오는 손가락 누름(iPhone 의 빈 곳)으로도 닫힌다
  await ph.locator('[data-phone-new]').first().tap(); await ph.waitForSelector('.menu'); await wait(200)
  same('폰 새 세션', await names(ph), ['Claude Code', 'Codex'])
  await ph.evaluate(() => document.querySelector('.menu button span').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))); await wait(150)
  same('메뉴 안을 만지면 안 닫힌다', await ph.$$eval('.menu', (l) => l.length), 1)
  await ph.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))); await wait(200)
  same('빈 곳을 만지면 닫힌다', await ph.$$eval('.menu', (l) => l.length), 0)
  await ph.locator('[data-tab="files"]').tap(); await ph.waitForSelector('.trow[data-rel="가.md"]', { timeout: 8000 }); await wait(400)
  same('폰 파일 머리', await heads(ph, '파일'), ['정렬', '이름으로 거르기 (⌘F)', '새 문서', '모두 접기'])
  same('폰 머리 단추는 모두 보이고 손가락 크기', await ph.$$eval('.panel .sech .tools .ib', (l) => l.every((e) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).opacity === '1' && r.width >= 34 && r.right <= innerWidth })), true)
  await ph.locator('.panel .sech .ib[title="정렬"]').tap(); await wait(250)
  same('폰 정렬 메뉴가 화면 안에서 눌린다', await sortOk(ph), true); await ph.screenshot({ path: 'test/tmp/menu-audit-phone-sort.png' }).catch(() => {})
  await ph.locator('.menu button', { hasText: '이름 (폴더 먼저)' }).tap().catch(() => {}); await wait(200)
  same('폰 글 ⋯', await docMenu(ph, '가.md', '.docwrap .dtb', true), ['목차', '첨부로 보내기', '바깥으로 열기…', '탭 고정', '내용 복사', 'PDF 로 저장', '글자 크기'])
  await ph.locator('[data-tab="files"]').tap().catch(() => {}); await ph.waitForSelector('.trow[data-rel="그림.png"]', { timeout: 8000 }); await wait(400)
  same('폰 그림 ⋯', await docMenu(ph, '그림.png', '.docwrap .imgv img', true), ['첨부로 보내기', '바깥으로 열기…', '탭 고정'])
  same('폰 그림 복사는 아래쪽에 남는다', await ph.$$eval('.docwrap .zbar .cp', (l) => l.length), 1)
  for (const [k, b] of [['폰 할 일', bot], ['폰 할 일 · 다 끝난 폴더', bot2]]) {
    await ph.goto(base + `/?r=${b.id}#bot=${b.id}`); await ph.waitForSelector('.composer', { timeout: 15000 }); await wait(600); await ph.locator('[data-tab="todo"]').tap(); await wait(700)
    same(k + ' 머리', await heads(ph, '할 일'), ['이름으로 거르기', 'todo.md 를 열어 원문 고치기'])
    const add = ph.locator('.panel .todo.addbtn:has-text("새 할 일")'); same(k + ' «새 할 일» 줄', await add.count(), 1)
    if (await add.count()) { await add.first().tap(); await wait(300); same(k + ' 줄 → 편집기', await ph.$$eval('.tfull.esheet', (l) => l.length), 1); await ph.locator('.tfull .tf-x').tap(); await wait(200) }
  }
  // 다 끝난 폴더에서 적은 것은 «완료» 절이 아니라 할 일로 남는다 — 폰은 줄, 데스크톱은 머리의 +
  await ph.locator('.panel .todo.addbtn:has-text("새 할 일")').tap(); await ph.waitForSelector('.tfull.esheet'); await ph.locator('.tfull textarea, .tfull input').first().fill('폰에서 적음'); await ph.locator('.tfull .tf-ok').tap(); await wait(700)
  const dk = await br.newPage({ viewport: { width: 1500, height: 900 } }); await dk.addInitScript(() => localStorage.setItem('folderbot:token', 'x'))
  const t1 = await api(`/bots/${bot2.id}/todo`); same('폰에서 적은 할 일', t1.filter((x) => x.title === '폰에서 적음').map((x) => [x.done, /완료/.test(x.section)]), [[false, false]])
  writeFileSync(join(none, 'todo.md'), '## 완료\n\n- [x] 끝난 것\n'); await dk.goto(base + `/#bot=${bot2.id}`); await dk.waitForSelector('.panel .sech', { timeout: 15000 }); await wait(700)
  await dk.hover('.panel .sech:has-text("할 일")'); await dk.click('.panel .sech .ib[title="새 할 일"]'); await wait(200); await dk.keyboard.type('맥에서 적음'); await dk.keyboard.press('Enter'); await wait(700)
  same('맥에서 적은 할 일', (await api(`/bots/${bot2.id}/todo`)).filter((x) => x.title === '맥에서 적음').map((x) => [x.done, /완료/.test(x.section)]), [[false, false]]); await dk.close()
  same('폰 오류', perrs, []); await ctx.close()
  console.log(JSON.stringify({ ok, ...out }, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill(); for (const d of [root, data, fbHome, claudeCfg]) { try { rmSync(d, { recursive: true, force: true }) } catch { /* 호스트가 막 닫히는 중 */ } } }
process.exit(ok ? 0 : 1)
