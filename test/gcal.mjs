// GC · 구글 캘린더 (2026-12-26 Dave «정보가 수정될 수 있어야 하며, 캘린더별 보기가 가능해야 한다» · PRD 4.10) — 가짜 구글(`fixtures/fake-google-api.mjs`)에 붙은 진짜 앱
// ① 로그인: 단추 → 창 → 구글 → 메인의 문으로 돌아와 이어진다 · 폰은 돌아온 주소를 붙여 넣는다 · 풀리면 [다시 로그인]
// ② 캘린더 켜고 끄기 · 캘린더별 보기의 열 ③ 일정: 끌어 옮기기 · 길이 · 이름과 시각 고치기 · 지우기 · 모두 되돌리기 ④ 보기만 하는 일정은 까닭과 링크만
// ⑤ 열쇠 값은 파일 · 답 · 로그에 없다. `npm run qa` 에서 돈다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FakeApi } from './fixtures/fake-google-api.mjs'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-'), data = tmp('fb-data-'), gog = tmp('fb-gog-')
writeFileSync(join(gog, 'events.json'), '[]')
const L = '1. Projects/강의_겨울특강', J = '2. Area/사업_자문'
for (const d of ['0. Inbox', L, J, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'), ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, T = new Date(), day = (n) => ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + n))
const tom = day(1)
for (const d of [L, J]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
writeFileSync(join(root, L, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 슬라이드 마지막 점검: 약 50분 ⏳ ${tom} <!-- at:10:30 -->\n- [ ] 실습 파일 담기: 약 15분 ⏳ ${tom}\n`)
writeFileSync(join(root, J, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 첫 화면 문구 확정: 약 30분 ⏳ ${tom} <!-- at:14:00 -->\n`)
const g = new FakeApi(), G = await g.listen(), iso = (d, m) => new Date(`${d}T${p2(Math.floor(m / 60))}:${p2(m % 60)}:00`).toISOString()
const ev = (cal, id, summary, a, b, more = {}, d = tom) => g.put(cal, { id, summary, start: { dateTime: iso(d, a) }, end: { dateTime: iso(d, b) }, ...more })
ev('me@example.com', 'm1', '주간 점검', 540, 570); ev('me@example.com', 'm2', '고객 미팅', 960, 1020, { attendees: [{ email: 'you@example.com' }, { email: 'me@example.com', self: true }] })
ev('work@group', 'w1', '온도쌤 통화', 690, 750); ev('work@group', 'w2', '사전 미팅', 900, 950); ev('off@group', 'o1', '꺼 둔 일정', 780, 840)
g.put('kr@holiday', { id: 'h1', summary: '창립기념일', start: { date: tom }, end: { date: day(2) } })
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: data, CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: join(process.cwd(), 'test/fixtures/stub-gog.mjs'), STUB_GOG_DIR: gog, FOLDERBOT_GOOGLE_BASE: G, FOLDERBOT_NO_KEYCHAIN: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.GC_PORT || 7543), SHOTS = process.env.SHOT, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); let log = ''; host.stdout.on('data', (x) => (log += x)); host.stderr.on('data', (x) => (log += x)); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: await r.text() } }
await until(() => fetch(base + '/api/health')); for (const d of [L, J]) await api('/bots/start', { rel: d })
const { chromium } = await import('playwright-core'), br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = {}; let ok = true; const check = (k, v) => { out[k] = v; if (!v.ok) ok = false }
const shot = async (pg, n) => { if (SHOTS) { await wait(250); await pg.screenshot({ path: join(SHOTS, `gc-${n}.png`) }) } }
const step = async (k, pg, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 4).join(' ') }); await shot(pg, `x-${k}`) } }
const errs = [], open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message)); await pg.goto(base); return pg }
/** 구글 화면에서 «허용» 을 누른 셈 — 돌아갈 주소를 받는다 */
const allow = async (url) => (await fetch(url, { redirect: 'manual' })).headers.get('location')
const mac = await open({ width: 1440, height: 900 }), blk = (t, pg = mac) => pg.locator('.blk.ev', { hasText: t }).first(), cell = (cal, id) => g.evs.get(cal).get(id), at = (e) => { const d = new Date(e.start.dateTime); return d.getHours() * 60 + d.getMinutes() }, len = (e) => (Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime)) / 60000
const toast = async (re) => until(async () => re.test((await mac.locator('.toast').allTextContents()).join(' '))), undo = () => mac.click('.toast button:has-text("되돌리기")')
const SEG = { week: '한 주', month: '한 달' }, here = (v, pg = mac) => pg.click(`[data-nav="${v}"]`), plan = (pg = mac) => here('all', pg)   // OT · 자리는 왼쪽 메뉴가, 오늘의 보기 넷은 머리가 고른다
const seg = async (v, pg = mac) => { if (v === 'cals') { if (!(await pg.locator('.tk-time [aria-label="캘린더별 보기"][aria-pressed="true"]').count())) await pg.click('.tk-time [aria-label="캘린더별 보기"]'); return } await here('today', pg); if (SEG[v]) await pg.locator('.pl-v button', { hasText: SEG[v] }).click(); else { const on = pg.locator('.tk-time [aria-label="캘린더별 보기"][aria-pressed="true"]'); if (await on.count()) await on.click() } }
const toTom = async (pg) => { if (!(await pg.$(`.tg-col[data-day="${tom}"]`))) await pg.click('.tk-th .ib[aria-label="다음 날"], .tk-th .ib[aria-label="다음 주"]'); await pg.waitForSelector(`.tg-col[data-day="${tom}"]`) }

await step('로그인', mac, async () => {
  await plan(); await mac.waitForSelector('.tk-time .td-cal.off'); await shot(mac, '01-잇기-전'); await mac.click('.td-cal.off .btn'); const a = mac.locator('.gc-login a.btn'); await a.waitFor(); await shot(mac, '02-로그인-창')
  const url = await a.getAttribute('href'), waiting = await until(async () => /기다리고/.test((await mac.locator('.td-cal').allTextContents()).join()))
  const back = await fetch(await allow(url)), page = await back.text(), shut = await until(async () => !(await mac.$('.gc-login'))), btn = await until(async () => (await mac.textContent('.gc-btn span'))?.trim() === '3')
  check('로그인', { waiting, page: page.includes('Folder Bot'), shut, btn, ok: !!waiting && page.includes('Folder Bot') && !!shut && !!btn && new URL(url).searchParams.get('code_challenge_method') === 'S256' })
})
await step('캘린더 고르기', mac, async () => {
  await seg('day'); await toTom(mac); await blk('온도쌤 통화').waitFor(); await wait(400); await shot(mac, '03-하루')
  const bg = (l) => l.evaluate((e) => getComputedStyle(e).backgroundColor), two = [await bg(blk('주간 점검')), await bg(blk('온도쌤 통화'))]
  await mac.click('.gc-btn'); const rows = await mac.$$eval('.gc-pop [role=menuitemcheckbox]', (l) => l.map((x) => [x.textContent, x.getAttribute('aria-checked')].join(':'))); await shot(mac, '04-캘린더-고르기')
  await mac.click('.gc-pop [data-cal="work@group"]'); const off = await until(async () => (await blk('온도쌤 통화').count()) === 0); await mac.click('.gc-pop [data-cal="work@group"]'); const on = await until(async () => (await blk('온도쌤 통화').count()) === 1)
  await mac.click('.gc-pop [data-cal="off@group"]'); const more = await until(async () => (await blk('꺼 둔 일정').count()) === 1); await mac.keyboard.press('Escape')
  check('캘린더 고르기', { two, rows, off, on, more, ok: two[0] !== two[1] && rows.join('|') === '내 캘린더:true|강의:true|꺼 둔 것:false|한국 휴일보기만:true' && !!off && !!on && !!more })
})
await step('캘린더별 보기', mac, async () => {
  await seg('cals'); await mac.waitForSelector('.tg-h.cals'); await wait(300); await shot(mac, '05-캘린더별')
  const v = await mac.evaluate(() => { const names = [...document.querySelectorAll('.tg-h.cals .c')].map((x) => x.textContent), cols = [...document.querySelectorAll('.tg-col')], R = (e) => Math.round(e.getBoundingClientRect().left); return { names, inCol: cols.map((c) => [...c.querySelectorAll('.blk .el:first-child')].map((x) => x.textContent)), line: [...document.querySelectorAll('.tg-h.cals .c')].map((x, i) => Math.abs(R(x) - R(cols[i]))), over: document.documentElement.scrollWidth > innerWidth } })
  check('캘린더별 보기', { ...v, ok: v.names.join() === '내 캘린더,강의,꺼 둔 것,한국 휴일' && v.inCol[0].join() === '주간 점검,슬라이드 마지막 점검,첫 화면 문구 확정,고객 미팅' && v.inCol[1].join() === '온도쌤 통화,사전 미팅' && v.line.every((x) => x <= 1) && !v.over })
})
await step('폴더 화면의 좁은 칸', mac, async () => {   // 단추가 늘어 날짜 제목이 0px 로 밀려난 적이 있다
  const pg = await open({ width: 1440, height: 860 }); await pg.locator('.brow', { hasText: '강의_겨울특강' }).first().click(); await pg.click('[data-look="cal"]'); await pg.waitForSelector('.ftime .gc-btn'); await pg.click('.ftime .ib[aria-label="캘린더별 보기"]'); await pg.waitForSelector('.ftime .tg-h.cals'); await wait(300); await shot(pg, '18-폴더-칸')
  const v = await pg.evaluate(() => { const h = document.querySelector('.ftime .tk-th'), b = h.querySelector('b'); return { title: b.textContent, seen: b.clientWidth >= b.scrollWidth && b.clientWidth > 20, over: h.scrollWidth > h.clientWidth } }); await pg.context().close(); check('폴더 화면의 좁은 칸', { ...v, ok: v.seen && !v.over })
})
const drag = async (l, dy, dx = 0) => { await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(), x = r.x + r.width / 2, y = r.y + 10; await mac.mouse.move(x, y); await mac.mouse.down(); await mac.mouse.move(x + 4, y + 6, { steps: 3 }); await mac.mouse.move(x + dx, y + dy, { steps: 8 }); await wait(80); await mac.mouse.move(x + dx + 1, y + dy, { steps: 2 }); await wait(80); const gh = await mac.locator('.gh').boundingBox().catch(() => null); await mac.mouse.up(); return gh }
const per = () => mac.evaluate(() => { const h = [...document.querySelectorAll('.td-grid .hr')]; return h[2].getBoundingClientRect().top - h[1].getBoundingClientRect().top })
await step('일정 옮기기', mac, async () => {
  const h = await per(), col = await mac.locator('.tg-col[data-col="work@group"]').boundingBox()
  const gh = await drag(blk('사전 미팅'), h, 97), moved = await until(() => at(cell('work@group', 'w2')) === 960), kept = len(cell('work@group', 'w2')) === 50, said = await toast(/옮겼어요/); await shot(mac, '06-옮김')
  await undo(); const back = await until(() => at(cell('work@group', 'w2')) === 900)
  const mute = g.reqs.filter((r) => r.method !== 'GET' && r.path.includes('/events/')).every((r) => r.q.sendUpdates === 'none')
  check('일정 옮기기', { gh, moved, kept, said, back, mute, ok: !!moved && kept && !!said && !!back && mute && !!gh && gh.x >= col.x && gh.x < col.x + col.width })   // 옆 캘린더 위에서 놓아도 제 캘린더에 남는다
})
await step('일정 길이', mac, async () => {
  await seg('day'); const l = blk('온도쌤 통화'); await l.waitFor(); await l.scrollIntoViewIfNeeded(); const h = await per(), r = await l.boundingBox()
  await mac.mouse.move(r.x + r.width / 2, r.y + r.height - 3); await mac.mouse.down(); await mac.mouse.move(r.x + r.width / 2, r.y + r.height - 3 + h / 2, { steps: 6 }); await wait(80); await mac.mouse.up()
  const long = await until(() => len(cell('work@group', 'w1')) === 90); await mac.evaluate(() => document.activeElement?.blur()); await toast(/1시간 30분/); await mac.keyboard.press('Meta+z'); const back = await until(() => len(cell('work@group', 'w1')) === 60)
  check('일정 길이', { long, back, ok: !!long && !!back })
})
await step('손잡이를 스치기만 하면 그대로', mac, async () => {   // 50분짜리는 눈금(15분)에 안 맞아, 1px 만 움직여도 45분이 되던 자리다
  const l = blk('사전 미팅'), n = () => g.reqs.filter((r) => r.method === 'PATCH').length; await l.scrollIntoViewIfNeeded(); const was = n(), r = await l.boundingBox(); await mac.mouse.move(r.x + r.width / 2, r.y + r.height - 3); await mac.mouse.down(); await mac.mouse.move(r.x + r.width / 2, r.y + r.height - 1, { steps: 2 }); await mac.mouse.up(); await wait(400)
  check('손잡이를 스치기만 하면 그대로', { ok: n() === was && len(cell('work@group', 'w2')) === 50 })
})
await step('보내는 중에 되돌리기', mac, async () => {   // 앞의 일(주간 점검)이 아니라 방금 옮기던 것이 돌아온다
  const h = await per(); await drag(blk('주간 점검'), h); await until(() => at(cell('me@example.com', 'm1')) === 600); await toast(/주간 점검.*옮겼어요/); g.slow = 900; await drag(blk('온도쌤 통화'), h); await wait(150); await mac.evaluate(() => document.activeElement?.blur()); await mac.keyboard.press('Meta+z'); await mac.keyboard.press('Meta+z')
  const sent = await until(() => at(cell('work@group', 'w1')) === 750), back = await until(() => at(cell('work@group', 'w1')) === 690, 40), first = at(cell('me@example.com', 'm1')) === 600, said = await toast(/되돌렸어요/); g.slow = 0; ev('me@example.com', 'm1', '주간 점검', 540, 570); await api('/today', { act: 'cal-refresh' }); await mac.click('.gc-btn'); await mac.click('.gc-pop .hd .ib'); await until(async () => /09:00/.test(await blk('주간 점검').textContent())); await mac.keyboard.press('Escape')
  check('보내는 중에 되돌리기', { sent, back, first, said, ok: !!sent && !!back && first && !!said })
})
await step('한 주에서 늘리다 겹쳐도 놓인다', mac, async () => {   // 칸이 «+2» 로 접히면 놓은 것을 못 받아 그날의 끌기가 모두 막히던 자리다
  const d2 = day(2); for (const [id, a, b] of [['z1', 780, 960], ['z2', 795, 840], ['z3', 870, 960]]) ev('work@group', id, id, a, b, {}, d2)
  const pg = await open({ width: 1440, height: 900 }); await plan(pg); await seg('week', pg); if (!(await pg.$(`.tg-col[data-day="${d2}"]`))) await pg.click('.tk-th .ib[aria-label="다음 주"]'); await pg.click('.gc-btn'); await pg.click('.gc-pop .hd .ib'); const l = blk('z2', pg); await l.waitFor(); await pg.keyboard.press('Escape'); await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(), h = await pg.evaluate(() => { const q = [...document.querySelectorAll('.td-grid .hr')]; return q[2].getBoundingClientRect().top - q[1].getBoundingClientRect().top })
  await pg.mouse.move(r.x + r.width / 2, r.y + r.height - 3); await pg.mouse.down(); await pg.mouse.move(r.x + r.width / 2, r.y + r.height - 3 + h, { steps: 8 }); await wait(100); const seen = await blk('z2', pg).count(); await pg.mouse.up(); const long = await until(() => len(cell('work@group', 'z2')) === 105)
  await wait(400); const free = await pg.evaluate((q) => ![...document.querySelectorAll(`.tg-col[data-day="${q}"] .blk.ev`)].some((x) => { const e = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }); return !x.dispatchEvent(e) }), d2); await pg.context().close(); for (const id of ['z1', 'z2', 'z3']) g.evs.get('work@group').delete(id)
  check('한 주에서 늘리다 겹쳐도 놓인다', { seen, long, free, ok: seen === 1 && !!long && free })
})
await step('고치기와 지우기', mac, async () => {
  await blk('주간 점검').locator('.bb').click(); await mac.waitForSelector('.gc-ev .nm'); await shot(mac, '07-고치기'); const idle = await mac.isDisabled('.gc-ev .btn.primary')
  await mac.fill('.gc-ev .nm', '주간 회의'); await mac.fill('.gc-ev input[aria-label="시작"]', '08:00'); const end = await mac.inputValue('.gc-ev input[aria-label="끝"]'); await mac.click('.gc-ev .btn.primary')
  const put = await until(() => { const e = cell('me@example.com', 'm1'); return e.summary === '주간 회의' && at(e) === 480 && len(e) === 30 }), shut = await until(async () => !(await mac.$('.gc-ev'))); await undo(); const back = await until(() => cell('me@example.com', 'm1').summary === '주간 점검' && at(cell('me@example.com', 'm1')) === 540)
  await blk('주간 점검').locator('.bb').click(); await mac.click('.gc-ev .ib[aria-label="일정 지우기"]'); const gone = await until(() => cell('me@example.com', 'm1').status === 'cancelled'), off = await until(async () => (await blk('주간 점검').count()) === 0); await toast(/지웠어요/); await undo(); const alive = await until(() => cell('me@example.com', 'm1').status === 'confirmed'), seen = await until(async () => (await blk('주간 점검').count()) === 1)
  check('고치기와 지우기', { idle, end, put, shut, back, gone, off, alive, seen, ok: idle && end === '08:30' && !!put && !!shut && !!back && !!gone && !!off && !!alive && !!seen })
})
await step('보기만 하는 일정', mac, async () => {
  await mac.locator('.tg-ad button', { hasText: '창립기념일' }).first().click(); await mac.waitForSelector('.gc-ev .why'); await until(async () => !/읽는 중/.test(await mac.textContent('.gc-ev .why'))); const why = await mac.textContent('.gc-ev .why'), inputs = await mac.locator('.gc-ev input').count(), link = await mac.getAttribute('.gc-ev a.ib', 'href'); await shot(mac, '08-보기만'); await mac.keyboard.press('Escape')
  const drg = await blk('고객 미팅').getAttribute('draggable'), was = { title: '고객 미팅', day: tom, at: 960, min: 60 }, force = await api('/today', { act: 'ev-edit', cal: 'me@example.com', id: 'm2', was, to: { ...was, at: 1080 } })
  check('보기만 하는 일정', { why, inputs, link, drg, force: force.status, ok: /볼 수만 있어요/.test(why) && inputs === 0 && /^https:/.test(link) && drg === 'true' && force.status === 409 && at(cell('me@example.com', 'm2')) === 960 })
})
await step('구글에서 먼저 바뀜', mac, async () => {
  await blk('사전 미팅').scrollIntoViewIfNeeded(); await blk('사전 미팅').locator('.bb').click(); await mac.fill('.gc-ev .nm', '내가 바꾼 이름'); ev('work@group', 'w2', '사전 미팅', 1080, 1130); await mac.click('.gc-ev .btn.primary')
  const said = await toast(/그사이 구글에서 바뀐/), kept = cell('work@group', 'w2').summary === '사전 미팅', fresh = await until(async () => /18:00/.test(await blk('사전 미팅').textContent())); await mac.keyboard.press('Escape'); await mac.click('.ev-ask button:has-text("버리기")'); await until(async () => !(await mac.$('.gc-ev'))); check('구글에서 먼저 바뀜', { said, kept, fresh, ok: !!said && kept && !!fresh })
})
await step('로그인이 풀림', mac, async () => {
  g.logout(); await api('/today', { act: 'cal-refresh' }); await mac.click('.gc-btn'); await mac.click('.gc-pop .hd .ib'); const box = await until(async () => /구글 로그인이 풀렸어요/.test((await mac.locator('.td-ask').allTextContents()).join())); await mac.keyboard.press('Escape'); await shot(mac, '09-풀림')
  await mac.click('.td-ask .btn'); const a = mac.locator('.gc-login a.btn'); await a.waitFor(); await fetch(await allow(await a.getAttribute('href'))); const ok2 = await until(async () => !(await mac.$('.td-ask')) && !(await mac.$('.gc-login')) && (await blk('온도쌤 통화').count()) === 1), kept = (await mac.textContent('.gc-btn span')).trim()
  check('로그인이 풀림', { box, back: ok2, kept, ok: !!box && !!ok2 && kept === '4' })   // 켜 둔 캘린더는 그대로
})
await step('폰', mac, async () => {
  await api('/today', { act: 'cal', on: false }); const ph = await open({ width: 390, height: 844 }, true); await ph.waitForSelector('.col.today, .home, .app.phone', { timeout: 15000 }); await wait(600)
  const home = async () => { await ph.waitForSelector('.col.today, .home, .app.phone', { timeout: 15000 }); await wait(600); if (!(await ph.$('.td-cal.off'))) { const t = ph.locator('.ncell.t-day').first(); if (await t.count()) await t.click() } }; await home()
  await ph.locator('.td-cal.off .btn').click(); const a = ph.locator('.gc-login a.btn'); await a.waitFor(); await shot(ph, '10-폰-로그인'); const url = await a.getAttribute('href')
  await ph.reload(); await home(); await ph.locator('.td-cal.off button:has-text("주소 붙여 넣기")').click(); await ph.waitForSelector('.gc-login'); await shot(ph, '10b-폰-다시-읽힘')   // 브라우저에 다녀온 사이 앱이 다시 읽혀도 붙여 넣을 곳이 있다
  await ph.fill('.gc-in input', 'https://example.com/'); const bad = await ph.isDisabled('.gc-in button.btn'); await ph.fill('.gc-in input', await allow(url)); await ph.click('.gc-in button.btn'); const linked = await until(async () => !(await ph.$('.gc-login')) && !(await ph.$('.td-cal.off')))
  await ph.click('.pt-day'); await ph.waitForSelector('.tk-time .tg-col'); if (!(await ph.$(`.tg-col[data-day="${tom}"]`))) { const k = ph.locator('.tk-wk button', { has: ph.locator('b', { hasText: new RegExp(`^${Number(tom.slice(8))}$`) }) }); if (T.getDay() === 6) await ph.click('.tk-wkr .ib[aria-label="다음 주"]'); await k.click() }
  await ph.waitForSelector(`.tg-col[data-day="${tom}"]`); await blk('온도쌤 통화', ph).waitFor(); await wait(500); await shot(ph, '11-폰-하루')
  await blk('온도쌤 통화', ph).locator('.bb').tap(); await ph.waitForSelector('.gc-ev .nm'); await shot(ph, '12-폰-고치기'); const small = await ph.$$eval('.td-sheet button, .td-sheet input, .td-sheet a', (l) => l.filter((x) => x.offsetParent && !['switch'].includes(x.getAttribute('role')) && x.type !== 'time' && x.getBoundingClientRect().height < 43.5).map((x) => x.getAttribute('aria-label') || x.textContent))
  await ph.fill('.gc-ev input[aria-label="시작"]', '12:00'); await ph.tap('.gc-ev .btn.primary'); const moved = await until(() => at(cell('work@group', 'w1')) === 720 && len(cell('work@group', 'w1')) === 60)
  await until(async () => !(await ph.$('.gc-ev'))); const more = '.tk-th .ib[aria-label="더 보기"]'; await ph.tap(more); await ph.waitForSelector('.tk-mo'); await shot(ph, '13b-폰-더-보기'); await ph.tap('.tk-mo button:has-text("캘린더별 보기")'); await ph.waitForSelector('.tg-h.cals'); await wait(300); await shot(ph, '13-폰-캘린더별'); await ph.tap(more); await ph.tap('.tk-mo button:has-text("캘린더 고르기")'); await ph.waitForSelector('.gc-pop'); await shot(ph, '14-폰-캘린더-고르기')
  const tiny = await ph.$$eval('.gc-pop button, .tk-th > .btn', (l) => l.filter((x) => x.getBoundingClientRect().height < 39.5 || x.getBoundingClientRect().width < 39.5).map((x) => x.getAttribute('aria-label') || x.textContent)), over = await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.tk-th > *')].some((x) => x.getBoundingClientRect().right > innerWidth))
  check('폰', { bad, linked, small, moved, tiny, over, ok: bad && !!linked && !small.length && !!moved && !tiny.length && !over })
})
await step('밝은 화면', mac, async () => { const li = await open({ width: 1440, height: 900 }, false, 'light'); await plan(li); await li.waitForSelector('.tk-time .gc-btn'); await seg('cals', li); await toTom(li); await wait(500); await shot(li, '15-밝게-캘린더별'); await seg('week', li); await wait(500); await shot(li, '16-밝게-한-주'); check('밝은 화면', { ok: true }) })
await step('메인이 아닌 맥', mac, async () => {   // 앱이 돌아온 주소를 받아 메인에 넘긴다 — 붙여 넣는 창 없이
  await api('/today', { act: 'cal', on: false }); await mac.waitForSelector('.td-cal.off .btn'); let asked = null
  await mac.exposeFunction('fbCatch', async (port, state) => { asked = { port, state }; const url = await until(() => mac.evaluate(() => window.__opened)); return { ok: true, back: await allow(url) } })
  await mac.evaluate(() => { window.open = (u) => { window.__opened = u; return null }; window.folderbotDesktop = { loginCatch: (p, s) => window.fbCatch(p, s) } }); await mac.click('.td-cal.off .btn')
  const on = await until(async () => (await mac.textContent('.gc-btn span').catch(() => ''))?.trim() === '3'), box = await mac.$('.gc-login'); await mac.evaluate(() => { delete window.folderbotDesktop }); check('메인이 아닌 맥', { on, box: !!box, port: !!asked?.port, ok: !!on && !box && asked.port > 1023 && asked.state.length >= 16 })
})
await step('옛 방식에서 권하기', mac, async () => {
  await api('/today', { act: 'cal', on: false }); await api('/today', { act: 'cal', account: 'one@example.com' }); const box = mac.locator('.td-ask[data-k="direct"]'); await box.waitFor(); await shot(mac, '17-옛-방식'); await box.locator('button:has-text("나중에")').click(); const gone = await until(async () => !(await box.count()))
  await mac.click('.gc-btn'); const menu = await mac.locator('.gc-pop button:has-text("구글에 직접 잇기")').count(), cols = await mac.locator('.tk-time [aria-label="캘린더별 보기"]').count(); await mac.keyboard.press('Escape'); check('옛 방식에서 권하기', { gone, menu, cols, ok: !!gone && menu === 1 && cols === 0 })
})
{ // 열쇠 값 — 접근 열쇠(ya29.) · 새로 받는 열쇠(1//) · 비밀 값이 앱이 쓴 파일과 화면에 가는 답, 로그 어디에도 없어야 한다
  const files = (d) => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? files(f) : [f] }), re = /ya29\.|1\/\/r\d|test-secret/, hit = [...files(data), ...files(env.FOLDERBOT_HOME)].filter((f) => re.test(readFileSync(f, 'latin1'))), ans = (await api('/today')).text + (await api('/tasks')).text
  check('열쇠 값', { hit, ans: re.test(ans), log: re.test(log), ok: !hit.length && !re.test(ans) && !re.test(log) })
}
check('화면 오류', { errs, ok: !errs.length })
await br.close(); host.kill(); g.close(); console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'gcal OK' : 'gcal FAIL'); process.exit(ok ? 0 : 1)
