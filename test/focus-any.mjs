// FA · 모든 할 일에서 집중 시작 (2026-12-31 Dave «25분 집중은 모든 할일에서 포커스 모드를 시작할 수 있어야 해»)
//    승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-31_모든-할일에서-집중-시작-시안`
// ① 맥 1500: 오늘 · 계획 · 언젠가의 안 끝난 줄마다 ▶ 가 있고, 누르면 그 일로 시작한다 · 줄 가운데를 두 번 눌러도 집중이 시작되지 않는다
// ② 상세 창의 [25분 집중] 은 적던 첫 행동을 먼저 저장한다 · 시간표 칸 메뉴의 맨 위 · 폴더의 할 일 줄(todo.md 와 문서)
// ③ 🔴 문서에 적은 일: 시작 → 끝냈어요 → 그 문서의 줄이 [x] · 기록에 어느 문서인지 · 알림에서도 시작된다
// ④ 집중하는 동안에는 어디에도 ▶ 가 없다 · 폰에는 단추가 없고 호스트도 막는다(400)
// 고치기 전 판(main 6b7984a)에는 줄의 ▶ 가 없고 문서의 일은 409 라 빨갛다. `npm run qa` 에서 돈다. FA_SHOTS=폴더 면 그림도 남긴다. 실패면 exit 1.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), p2 = (n) => String(n).padStart(2, '0'), ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
// 자정을 걸치면 «오늘» 이 바뀐다 — 넘긴 뒤에 시작한다
if (new Date().getHours() === 23 && new Date().getMinutes() >= 55) { console.log('자정을 넘기고 시작한다'); await wait(new Date().setHours(24, 0, 5, 0) - Date.now()) }
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), SHOTS = process.env.FA_SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-fa-v-'), L = '1. Projects/강의_겨울특강', DOC = '02_작업/회의록.md', now = new Date(), today = ymd(now), late = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2))
for (const d of ['0. Inbox', `${L}/02_작업`, '2. Area', '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
// 문서의 일 하나는 곧 울린다 — 나머지를 보는 동안 때가 된다
const ring = new Date(Math.ceil((Date.now() + 25_000) / 60_000) * 60_000)
writeFileSync(join(root, L, 'CLAUDE.md'), '# x\n')
writeFileSync(join(root, L, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 표지 고르기: 후보 셋 — 약 30분 ⏳ ${today}\n- [ ] 발표 연습 ⏳ ${today} <!-- at:11:00 -->\n- [ ] 밀린 답장 ⏳ ${late}\n- [ ] 날짜 없는 일\n- [ ] 언젠가 할 일 <!-- someday -->\n- [x] 끝난 일 ⏳ ${today}\n`)
writeFileSync(join(root, L, DOC), `# 회의록\n\n- [ ] **견적** 보내기 ⏳ ${today} <!-- t:aaaa1111 -->\n- [ ] 회의실 잡기 <!-- t:bbbb2222 -->\n- [ ] 울릴 일 ⏳ ${today} <!-- at:${p2(ring.getHours())}:${p2(ring.getMinutes())} --> <!-- t:cccc3333 -->\n`)
writeFileSync(join(root, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 우유 사기 ⏳ ${today}\n- [ ] 겨울 코트 맡기기\n`)
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: tmp('fb-fa-h-'), FOLDERBOT_DATA: tmp('fb-fa-d-'), CLAUDE_CONFIG_DIR: tmp('fb-fa-c-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.FA_PORT || 7565), base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { spawn('node', ['bin/folderbot.mjs', 'init', root], { env }).on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' }); process.on('exit', () => host.kill())
const until = async (f, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; await wait(120) } return null }
const raw = async (p, body) => { const r = await fetch(`${base}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) } }
await until(() => fetch(`${base}/api/health`), 15000)
const bot = (await raw('/bots/start', { rel: L })).j; await raw(`/bots/${bot.id}/sessions`, { name: '보는 세션' })
const focus = async () => (await raw('/focus')).j.focus, act = (b) => raw('/focus', { tier: 'desktop', ...b }), clear = async () => { await act({ act: 'stop' }); await act({ act: 'pick', choice: 'stop' }); await act({ act: 'skiprest' }) }
const doc = () => readFileSync(join(root, L, DOC), 'utf8'), todo = () => readFileSync(join(root, L, 'todo.md'), 'utf8')
await until(async () => (await raw(`/bots/${bot.id}/doctodo`)).j?.[0]?.items.length === 3, 10000)

const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] }), errs = []
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const step = async (n, f) => { try { await f() } catch (e) { ok(n, false, String(e.message ?? e).split('\n').slice(0, 3).join(' ')) } finally { await clear() } }
const open = async (vp, phone, hash) => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') }); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(e.message.slice(0, 160))); await pg.goto(`${base}/${hash}`); return pg }
const shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const mac = await open({ width: 1500, height: 950 }, false, '#today'); await mac.waitForSelector('.pl-row', { timeout: 15000 }); await wait(400)
const go = async (v) => { if (!(await mac.$('.planner'))) await mac.click('.td-nav'); await mac.waitForSelector('.planner'); await mac.locator('.pl-v button', { hasText: v }).first().click(); await mac.waitForSelector('.pl-row'); await wait(250); const old = mac.locator('.pl-today button', { hasText: /^밀린 일/ }).first(); if (v === '오늘' && !(await mac.locator('.pl-today .pl-row', { hasText: '밀린 답장' }).count())) { await old.click(); await wait(150) } }
const row = (t) => mac.locator('.pl-row:not(.fin)', { hasText: t }).first(), F = '[data-focus-go]'
/** 시작했나 — 맨 위 줄의 이름과 호스트가 든 값이 함께 맞아야 한다 */
const began = (title, x = {}) => until(async () => { const f = await focus(), bar = (await mac.$('.fo-bar .ti')) && (await mac.textContent('.fo-bar .ti')); return f?.phase === 'focus' && bar === title && Object.entries(x).every(([k, v]) => f[k] === v) ? f : null })
const gone = () => until(async () => !(await mac.$('.fo-bar')))

try {
  // ① 플래너의 줄
  for (const [view, names] of [['오늘', ['표지 고르기', '발표 연습', '밀린 답장', '견적 보내기', '우유 사기']], ['계획', ['표지 고르기', '밀린 답장', '날짜 없는 일', '견적 보내기', '회의실 잡기', '겨울 코트 맡기기']]]) await step(`${view} 의 줄`, async () => {
    await go(view); const v = await mac.$$eval('.pl-row', (l) => l.map((e) => ({ t: e.querySelector('.n').textContent, fin: e.classList.contains('fin'), n: e.querySelectorAll('[data-focus-go]').length, last: !!e.querySelector('.pl-q > :last-child')?.matches('[data-focus-go]') })))
    ok(`${view} · 안 끝난 줄마다 맨 끝에 ▶ 하나, 끝난 줄에는 없다`, v.every((x) => (x.fin ? x.n === 0 : x.n === 1 && x.last)) && names.every((n) => v.some((x) => x.t.includes(n))), v)
    // 이름을 겨냥해 줄 가운데를 두 번 누르면 상세 창이 열리거나 앞쪽 단추가 눌린다 — 어느 쪽이든 ▶ 는 아니어야 한다
    const mid = await mac.$$eval('.pl-row:not(.fin)', (l) => l.map((e) => { const r = e.getBoundingClientRect(), b = e.querySelector('[data-focus-go]')?.getBoundingClientRect(), x = r.left + r.width / 2; return b ? Math.round(b.left - x) : -999 }))
    ok(`${view} · ▶ 가 줄 가운데를 덮지 않는다`, mid.length > 0 && mid.every((x) => x > 40), mid)
    // 맥북 화면(1440)에서 폴더의 줄은 단추 묶음 전체가 가운데를 비켜야 한다 — 덮으면 두 번 눌러 여는 손짓이 «오늘로» 를 누른다
    await mac.setViewportSize({ width: 1440, height: 950 }); await wait(300); const side = await mac.$$eval(view === '계획' ? '.pl-all .pl-row:not([data-bot=inbox])' : '.pl-row:not(.fin):not([data-bot=inbox])', (l) => l.map((e) => { const r = e.getBoundingClientRect(); return Math.round(e.querySelector('.pl-q').getBoundingClientRect().left - r.left - r.width / 2) })); await mac.setViewportSize({ width: 1500, height: 950 }); ok(`${view} · 1440 폭에서 폴더 줄의 단추가 줄 가운데를 비킨다`, side.length > 0 && side.every((x) => x > 0), side)
  })
  for (const [view, name, x] of [['오늘', '표지 고르기', { botId: bot.id }], ['오늘', '밀린 답장', { botId: bot.id }], ['오늘', '발표 연습', { botId: bot.id }], ['오늘', '견적 보내기', { botId: bot.id, rel: DOC }], ['오늘', '우유 사기', { botId: 'inbox' }], ['계획', '겨울 코트 맡기기', { botId: 'inbox' }], ['계획', '회의실 잡기', { botId: bot.id, rel: DOC }]]) await step(`${view} · «${name}» 에서 시작`, async () => {
    await go(view); const r = row(name); await r.scrollIntoViewIfNeeded(); await r.hover(); if (name === '표지 고르기') await shot(mac, '01_맥-오늘-줄'); if (name === '겨울 코트 맡기기') await shot(mac, '02_맥-계획-줄'); await r.locator(F).click()
    const f = await began(name, x); ok(`${view} · «${name}» 에서 시작한다`, !!f && f.len === 25 && (x.rel ? true : f.rel === undefined), await focus())
    if (name === '견적 보내기') { await shot(mac, '03_맥-문서-일로-집중'); await go('오늘'); ok('집중하는 동안에는 ▶ 가 없다', (await mac.locator(F).count()) === 0) }
  })
  await step('언젠가', async () => { await go('계획'); await mac.click('.pl-two [data-tab=someday]'); const r = row('언젠가 할 일'); await r.hover(); await r.locator(F).click(); ok('언젠가 할 일에서도 시작한다', !!(await began('언젠가 할 일')), await focus()) })
  await step('두 번 누르기', async () => {
    await go('오늘'); await gone(); const b = await row('우유 사기').boundingBox(); await mac.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2); await wait(500)
    ok('줄 가운데를 두 번 눌러도 집중이 시작되지 않는다', !(await focus()) && !!(await mac.$('.tkd')), await focus()); await mac.keyboard.press('Escape')
  })

  // ② 상세 창 · 시간표 · 폴더
  await step('상세 창', async () => {
    await go('오늘'); await gone(); await row('표지 고르기').locator('.b').dblclick({ position: { x: 30, y: 10 } }); const b = mac.locator('.tkd .tkd-1r [data-focus-go]'); await b.waitFor(); await wait(400); await shot(mac, '04_맥-상세-창')
    const g = await mac.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), a = R('.tkd .tkd-1'), c = R('.tkd [data-focus-go]'), w = R('.tkd'); return { gap: Math.round(c.left - a.right), in: c.right <= w.right, mid: Math.abs((a.top + a.bottom - c.top - c.bottom) / 2) } })
    await mac.fill('.tkd .tkd-1 textarea', '후보 셋 펴 놓기'); await b.click()
    const f = await began('표지 고르기'), kept = await until(() => /표지 고르기.*첫 행동: 후보 셋 펴 놓기/.test(todo())); ok('상세 창 · 적던 첫 행동을 저장하고 시작한다', !!f && !!kept && b && g.gap === 8 && g.in && g.mid < 1 && !(await mac.$('.tkd')), { f, kept, g })
  })
  await step('시간표 메뉴', async () => {
    await go('오늘'); await gone(); const k = mac.locator('.blk[data-kind=t]', { hasText: '발표 연습' }).first(); await k.scrollIntoViewIfNeeded(); await k.locator('.bb').click(); await mac.waitForSelector('.td-slot'); await wait(200); await shot(mac, '05_맥-시간표-메뉴')
    const top = await mac.$eval('.td-slot', (e) => e.firstElementChild.matches('[data-focus-go].primary') && e.firstElementChild.textContent); await mac.locator(`.td-slot ${F}`).click(); ok('시간표 칸 메뉴의 맨 위에서 시작한다', top === '25분 집중' && !!(await began('발표 연습')), { top, f: await focus() })
  })
  await step('폴더의 할 일', async () => {
    await mac.goto(`${base}/#bot=${bot.id}`); await mac.waitForSelector('.composer .cin'); await gone(); await mac.waitForSelector('.dtodo'); const l = await mac.$$eval('.panel .todo:not(.done):not(.addbtn):not(.add)', (e) => e.map((x) => [x.querySelector('.tt')?.textContent, x.querySelectorAll('[data-focus-go]').length]))
    ok('폴더 · todo.md 의 줄과 문서의 줄에 모두 ▶', l.length >= 6 && l.every((x) => x[1] === 1) && l.some((x) => x[0].includes('회의실')) && l.some((x) => x[0].includes('표지')), l)
    const d = mac.locator('.dtodo', { hasText: '견적 보내기' }); await wait(600); await d.hover(); await shot(mac, '06_맥-폴더-문서-줄'); await d.hover(); await d.locator(F).click(); const f = await began('견적 보내기', { rel: DOC, botId: bot.id })
    // ③ 끝냈어요 → 그 문서의 줄에 완료 표시
    await mac.click('.fo-bar .btn:has-text("마치기")'); await mac.click('.fo-end [data-choice="done"]'); const ticked = await until(() => /- \[x\] \*\*견적\*\* 보내기/.test(doc())), dir = join(root, L, '.folderbot/focus'), rec = readdirSync(dir).flatMap((n) => readFileSync(join(dir, n), 'utf8').trim().split('\n').map((x) => JSON.parse(x)))
    ok('🔴 문서의 일 · 시작 → 끝냈어요 → 그 문서의 줄이 완료된다', !!f && !!ticked && /- \[ \] 회의실 잡기/.test(doc()) && rec.some((x) => x.rel === DOC && x.title === '**견적** 보내기'), { f, doc: doc() })
  })
  await step('줄이 밀린 문서', async () => {
    const t = (await raw(`/bots/${bot.id}/doctodo`)).j[0].items.find((x) => x.title === '회의실 잡기'), b = { act: 'start', botId: bot.id, rel: DOC, line: t.line, title: t.title }; const s = await act(b); writeFileSync(join(root, L, DOC), `머리에 한 줄\n${doc()}`); await wait(300); await act({ act: 'stop' }); const r = await act({ act: 'pick', choice: 'done' })
    ok('집중하는 사이 문서의 줄이 밀려도 그 일이 완료된다', s.status === 200 && r.j.ticked === true && /- \[x\] 회의실 잡기/.test(doc()), { s: s.status, r: r.j?.note })
    const bads = []; for (const x of [{ ...b, rel: '없는.md' }, { ...b, rel: '../../todo.md', line: 4, title: '우유 사기' }, { ...b, title: '다른 이름' }]) bads.push((await act(x)).status); ok('없는 문서 · 폴더 밖 경로 · 바뀐 줄은 409', bads.join() === '409,409,409', bads)
  })
  await step('알림에서 시작', async () => {
    const n = await until(async () => (await raw('/state')).j.notifications.find((x) => x.kind === 'task' && x.title.includes('울릴 일')), Math.max(0, ring.getTime() - Date.now()) + 15_000)
    const r = n ? await raw('/alarms/act', { id: n.id, act: 'start', tier: 'desktop' }) : null, f = await focus(); ok('문서의 일은 알림에서도 시작된다', r?.status === 200 && f?.rel === DOC && f.title === '울릴 일', { n: !!n, r, f })
  })

  // ④ 폰
  await step('폰', async () => {
    const ph = await open({ width: 390, height: 844 }, true, ''); await ph.waitForSelector('.ncell.t-day', { timeout: 15000 }); await ph.tap('.ncell.t-day'); await ph.waitForSelector('.pt-now'); await wait(400); const n = [await ph.locator(F).count()]; await shot(ph, '10_폰-오늘')
    await ph.locator('.pl-row .b, .pt-row .b', { hasText: '우유 사기' }).first().tap(); await ph.waitForSelector('.tkd.ph'); await wait(400); n.push(await ph.locator(F).count(), await ph.locator('.tkd-1r').count()); await shot(ph, '11_폰-상세')
    await ph.goto(`${base}/#bot=${bot.id}`); await ph.waitForSelector('.app.phone'); await wait(400); const tab = ph.locator('button', { hasText: /^할 일/ }).first(); if (await tab.count()) { await tab.tap(); await wait(400) } n.push(await ph.locator(F).count()); await shot(ph, '12_폰-폴더')
    const t = (await raw(`/bots/${bot.id}/doctodo`)).j[0].items.find((x) => !x.done), s = (await act({ act: 'start', botId: bot.id, rel: DOC, line: t?.line, title: t?.title, tier: 'phone' })).status; ok('폰에는 시작 단추가 없고 호스트도 막는다', n.join() === '0,0,0,0' && s === 400, { n, s })
  })
  ok('화면 오류 없음', !errs.length, errs)
} finally { await br.close(); host.kill() }
console.log(bad ? `focus-any FAIL ${bad}` : 'focus-any OK'); process.exit(bad ? 1 : 0)
