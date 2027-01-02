// DY · «오늘» (2026-12-21 Dave «나머지도 만들어» · 승인 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html`)
// ① 맥 1440: 주소 없이 켜면 «오늘» 이 먼저 선다 · 레일 맨 위 줄이 켜져 있고 폴더 줄은 안 켜진다 · 마감 오늘인 일과 Inbox 일이 서고 제안은 따로
// ② 적기 → 볼트 Inbox 의 todo.md 에 할 날이 오늘로 한 줄 · [시간 잡기] → 시간표에 서고 줄에 시각 표식
// ③ 구글 캘린더(가짜 gog): 계정 둘 중 하나를 고르면 일정이 서고, 시각을 정한 일은 캘린더에 한 칸 · 옮기면 고치고 · 내일로 미루면 지운다 · 만든 칸이 일정으로 한 번 더 서지 않는다
// ④ 끌어다 놓기: 겹쳐도 들어가고 겹친 일정 이름과 가까운 빈 시각이 뜬다 · 칸에 캘린더 상태 · [되돌리기] 와 ⌘Z 로 구글에서도 빠진다 · 목록으로 끌어내리면 시각이 빠진다
// ④-2 칸 메뉴(길이 · 내일로 · 캘린더에서 열기 · 시간 빼기) · 못 넣음 → [다시 넣기] · 로그인 풀림 → [다시 잇기] · 여섯 개가 사라지면 묻기 · 구글에서 옮긴 것 되돌리기
// ⑤ 습관: 첫 습관을 한 줄로 더하고 «오늘» 에서 누르면 채워지고 되돌리기가 된다(자세한 것은 habits.mjs) · 집중 시작 → 그 폴더로 가고 «오늘» 에서도 맨 위 줄에 남은 시간
// ⑥ 폰 390: 홈의 «오늘» 칸 → 화면 · 시작 단추 없음 · 누를 것 44px · 가로로 안 넘친다 · 아래 알약이 탭 막대에 안 가린다 · 아래 시트 · 끊긴 사이 적은 것이 이어지면 한 번만 간다
// 고치기 전 판(main 0c59db5)에는 /api/today · 화면이 없어 모두 빨갛다. `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)); const root = tmp('fb-vault-'), gog = tmp('fb-gog-')
for (const d of ['1. Inbox', '2. Projects/강의_노션입문', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'); const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const T = new Date(), today = ymd(T), tom = ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + 1)); const nowM = T.getHours() * 60 + T.getMinutes()
const L = '2. Projects/강의_노션입문', R = '3. Area/제품_Rondo'
for (const d of [L, R]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
writeFileSync(join(root, L, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 강의안 보내기: 표 하나 더 — 약 40분 · 첫 행동: 강의안.pdf 열기 📅 ${today}\n- [ ] 나중 일 📅 2099-01-01\n- [ ] 사진 고르기: 표지 후보 — 약 10분 <!-- bot:proposed -->\n\n## 완료\n`)
writeFileSync(join(root, R, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 배포 메모 쓰기 ⏳ ${today}\n`)
const iso = (m) => { const o = -T.getTimezoneOffset(); return `${today}T${p2(Math.floor(m / 60))}:${p2(m % 60)}:00${o < 0 ? '-' : '+'}${p2(Math.floor(Math.abs(o) / 60))}:${p2(Math.abs(o) % 60)}` }
writeFileSync(join(gog, 'events.json'), JSON.stringify([{ id: 'ev1', summary: '점심 약속', start: { dateTime: iso(12 * 60) }, end: { dateTime: iso(13 * 60) } }, { id: 'ev2', summary: '겹친 회의', start: { dateTime: iso(12 * 60) }, end: { dateTime: iso(12 * 60 + 30) } }, { id: 'ev3', summary: '취소된 것', status: 'cancelled', start: { dateTime: iso(600) }, end: { dateTime: iso(660) } }]))
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: join(process.cwd(), 'test/fixtures/stub-gog.mjs'), STUB_GOG_DIR: gog, FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.DY_PORT || 7517), SHOTS = process.env.DY_SHOTS, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const lec = await api('/bots/start', { rel: L }); await api('/bots/start', { rel: R }); await api(`/bots/${lec.id}/sessions`, { name: '보는 대화' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 24) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const md = (d) => { try { return readFileSync(join(root, d, 'todo.md'), 'utf8') } catch { return '' } }
const calls = () => { try { return readFileSync(join(gog, 'calls.log'), 'utf8').trim().split('\n').map((x) => JSON.parse(x)) } catch { return [] } }
const evs = () => JSON.parse(readFileSync(join(gog, 'events.json'), 'utf8')), saveEvs = (x) => writeFileSync(join(gog, 'events.json'), JSON.stringify(x)), setMode = (m) => writeFileSync(join(gog, 'mode'), m)
const out = {}; let ok = true
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const step = async (k, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n')[0] }) } }
const shot = async (pg, n) => { if (SHOTS) { await wait(250); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); await pg.goto(base + '/'); return pg }
const txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent))
const mac = await open({ width: 1440, height: 900 })
const row = (t) => mac.locator('.pl-today .pl-row', { hasText: t }), blk = (t) => mac.locator('.blk[data-kind=t]', { hasText: t })

await step('맥 첫 화면', async () => {
  await mac.waitForSelector('.pl-today .pl-row', { timeout: 15000 })
  const v = await mac.evaluate(() => ({ nav: document.querySelector('[data-nav="today"]')?.className, brow: document.querySelectorAll('.brow.on').length, rows: [...document.querySelectorAll('.pl-today .pl-row .n')].map((x) => x.textContent), pr: [...document.querySelectorAll('.td-it.pr .n')].map((x) => x.textContent), grid: !!document.querySelector('.td-grid'), note: !!document.querySelector('.pl-note, .nt-row'), over: document.documentElement.scrollWidth > innerWidth }))
  check('맥 첫 화면', { ...v, ok: /\bon\b/.test(v.nav) && v.brow === 0 && v.rows.join() === '강의안 보내기,배포 메모 쓰기' && v.pr.join() === '사진 고르기' && v.grid && v.note && !v.over })   // OT · 켜면 할 일 목록과 시간표가 선다
})
// OT · 적는 칸 하나 — ⌘K 로 열고 Enter 로 담는다. `now` 면 «오늘» 을 골라 둔다
const jot = async (t, now) => { await mac.keyboard.press('Meta+k'); await mac.fill('[data-capture] textarea', t); if (now && (await mac.getAttribute('[data-ch="today"]', 'aria-pressed')) !== 'true') await mac.click('[data-ch="today"]'); await mac.press('[data-capture] textarea', 'Enter'); await until(async () => !(await mac.$('[data-capture]'))) }, here = () => mac.click('[data-nav="today"]')
await step('적기', async () => {
  await jot('우유 사기', true)
  const hit = await until(() => md('').includes(`- [ ] 우유 사기 ⏳ ${today}`)); await row('우유 사기').waitFor()
  await mac.keyboard.press('Meta+k'); await mac.fill('[data-capture] textarea', '나중'); const sug = await until(async () => (await txt(mac, '[data-hit]')).find((x) => x.includes('나중 일'))); await mac.fill('[data-capture] textarea', ''); await mac.keyboard.press('Escape'); const inbox = (await api('/state')).inbox
  check('적기', { hit, sug, inbox, ok: !!hit && !!sug && inbox === 0 })
})
await step('캘린더 잇기', async () => {
  const before = calls().length
  await mac.click('.td-cal.off .btn'); const acc = await until(async () => { const l = await txt(mac, '.menu button'); return l.length ? l : null }); await shot(mac, '01_맥-캘린더-잇기')
  await mac.click('.menu button:has-text("one@example.com")')
  const evs = await until(async () => { const l = await txt(mac, '.blk.ev .el:first-child'); return l.includes('점심 약속') && l.includes('겹친 회의') ? l : null })
  const side = await mac.evaluate(() => { const [a, b] = [...document.querySelectorAll('.blk.ev')].map((x) => x.getBoundingClientRect()); return a.right <= b.left + 1 || b.right <= a.left + 1 })
  check('캘린더 잇기', { before, acc, evs, side, ok: before === 0 && acc?.join() === 'one@example.com,two@example.com' && evs?.length === 2 && side })
})
await step('시간 잡기', async () => {
  const r = row('배포 메모 쓰기'); await r.hover(); await r.locator('.pl-q .btn[title="시간 잡기"]').click(); await mac.waitForSelector('.td-pop'); await shot(mac, '02_맥-시간-잡기')
  await mac.fill('.td-pop input[type=time]', '15:00'); await mac.click('.td-pop .own .btn')
  const put = await until(() => /배포 메모 쓰기 ⏳ \S+ <!-- at:15:00 --> <!-- gcal:made\d+ --> <!-- t:\w{8} -->/.test(md(R)))
  await blk('배포 메모 쓰기').waitFor(); await blk('배포 메모 쓰기').locator('.bb').dblclick()
  const detail = await until(async () => (await mac.inputValue('.tkd .nm')) === '배포 메모 쓰기'); const pop = await mac.$('.td-slot'); await wait(300); await shot(mac, '03_맥-오늘'); await mac.click('.tkd-c[data-k=time]'); await mac.waitForSelector('.td-slots'); const off = (await txt(mac, '.td-slots .btn.pl-off')).join(); await shot(mac, '03b_맥-시각'); await mac.keyboard.press('Escape'); await here(); await until(async () => !(await mac.$('.tkd')))
  const c = calls().find((x) => x[1] === 'create') ?? []; await wait(500); const dup = (await txt(mac, '.blk.ev .el:first-child')).includes('배포 메모 쓰기')
  check('시간 잡기', { put, detail, pop: !!pop, off, create: c.length > 0, leak: c.join(' ').includes('Rondo'), dup, ok: !!put && c.includes('--send-updates=none') && !c.join(' ').includes('Rondo') && !dup && !!detail && !pop && /캘린더에서도 빼요/.test(off) })
})
await step('끌어다 놓기', async () => {
  // 눈금 하나(한 시간)의 자리를 재서 그 시각에 떨군다
  const y = async (h) => mac.evaluate((h) => { const e = [...document.querySelectorAll('.td-grid .hr')].find((x) => x.textContent === `${h}:00`).getBoundingClientRect(); return { x: e.left + 60, y: e.top + 1 } }, h)
  const mid = async (h) => { await mac.evaluate((h) => [...document.querySelectorAll('.td-grid .hr')].find((x) => x.textContent === `${h}:00`).scrollIntoView({ block: 'center' }), h); await wait(150) }   // 끄는 곳이 가장자리면 저절로 굴러 — 도는 시각에 따라 달라지지 않게
  const drag = async (h) => { await mid(h); const a = await row('강의안 보내기').boundingBox(), b = await y(h); await mac.mouse.move(a.x + 120, a.y + 12); await mac.mouse.down(); await mac.mouse.move(a.x + 100, a.y + 20, { steps: 3 }); await mac.mouse.move(b.x, b.y, { steps: 6 }); await wait(120); await mac.mouse.move(b.x + 1, b.y); await wait(80); const g = await mac.$eval('.td-grid .gh', (e) => e.className).catch(() => ''); await mac.mouse.up(); return g }
  const over = await drag(12); const hitPut = await until(() => /강의안 보내기.*<!-- at:12:00 -->/.test(md(L)))
  const warn = await until(async () => (await txt(mac, '.td-ask[data-k=clash]')).join()); await shot(mac, '21_맥-겹칠-때')
  await mac.click('.td-ask[data-k=clash] .btn'); const freed = await until(() => { const m = /강의안 보내기.*<!-- at:(\d\d):(\d\d) -->/.exec(md(L)); const v = m && Number(m[1]) * 60 + Number(m[2]); return v && (v + 40 <= 720 || v >= 780) ? m[0].slice(-40) : null })
  const quiet = await until(async () => !(await mac.$('.td-ask[data-k=clash]')))
  const dragBlk = async (h) => { await mid(h - 2); const a = await blk('강의안 보내기').boundingBox(), b = await y(h); await mac.mouse.move(a.x + 40, a.y + 3); await mac.mouse.down(); await mac.mouse.move(a.x + 44, a.y + 12, { steps: 3 }); await mac.mouse.move(b.x, b.y + 3, { steps: 6 }); await wait(120); await mac.mouse.up() }
  await dragBlk(17); const put = await until(() => /강의안 보내기.*<!-- at:17:00 -->/.test(md(L)))
  check('끌어다 놓기', { over, hitPut, warn, freed, quiet, put, line: md(L).split('\n')[3], ok: /over/.test(over) && !!hitPut && /점심 약속|겹친 회의/.test(warn ?? '') && /겹쳐요/.test(warn ?? '') && !!freed && !!quiet && !!put })
})
await step('들어감과 되돌리기', async () => {
  const evOf = () => evs().find((e) => e.summary === '강의안 보내기' && e.status !== 'cancelled')
  const inn = await until(async () => evOf()?.start.dateTime === iso(17 * 60) && (await blk('강의안 보내기').getAttribute('data-cal')) === 'ok', 40)
  const toast = await until(async () => /17:00 · 캘린더에 들어갔어요/.test((await txt(mac, '.toast')).join())); await shot(mac, '22_맥-들어감')
  // 되돌리기 — 끌기 앞의 시각으로
  await mac.click('.toast button:has-text("되돌리기")'); const undone = await until(() => /강의안 보내기/.test(md(L)) && !md(L).includes('at:17:00'))
  // 글 칸에 있을 때 ⌘Z 는 건드리지 않는다
  await until(async () => (await blk('강의안 보내기').getAttribute('data-cal')) === 'ok', 40); await blk('강의안 보내기').click(); await mac.click('.td-slot .btn:has-text("시간 빼기")'); const off = await until(() => !/강의안 보내기.*at:/.test(md(L))); const gone = await until(() => !evOf(), 40)
  await mac.keyboard.press('Meta+k'); await mac.click('[data-capture] textarea'); await mac.keyboard.press('Meta+z'); await wait(500); const typed = !/강의안 보내기.*at:/.test(md(L))
  await mac.keyboard.press('Escape'); await until(async () => !(await mac.$('[data-capture]'))); await mac.evaluate(() => document.activeElement.blur()); await mac.keyboard.press('Meta+z'); const back = await until(() => /강의안 보내기.*at:/.test(md(L))); const again = await until(() => !!evOf(), 40)
  check('들어감과 되돌리기', { inn, toast, undone, off, gone, typed, back, again, ok: !!inn && !!toast && !!undone && !!off && !!gone && typed && !!back && !!again })
})
await step('칸 메뉴', async () => {
  await blk('강의안 보내기').click(); await mac.waitForSelector('.td-slot'); await until(async () => /들어감/.test((await txt(mac, '.td-slot .cs')).join()), 40); await shot(mac, '23_맥-칸-메뉴'); const b0 = await txt(mac, '.td-slot button, .td-slot a')
  const st = (await txt(mac, '.td-slot .cs')).join(); const href = await mac.getAttribute('.td-slot a', 'href')
  await mac.click('.td-slot button[aria-label="15분 길게"]'); const longer = await until(() => /약 45분/.test(md(L))); const same = await mac.$('.td-slot'); await mac.click('.td-slot button[aria-label="15분 짧게"]'); const shorter = await until(() => /약 30분/.test(md(L)))
  const gl = await until(() => { const e = evs().find((x) => x.summary === '강의안 보내기' && x.status !== 'cancelled'); return e && Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime) === 30 * 60000 }, 40)
  await mac.keyboard.press('Escape'); const a = await blk('강의안 보내기').boundingBox(), l = await mac.locator('.pl-today .pl-sc').boundingBox()
  await mac.mouse.move(a.x + 40, a.y + 3); await mac.mouse.down(); await mac.mouse.move(a.x + 50, a.y + 14, { steps: 3 }); await mac.mouse.move(l.x + 60, l.y + 40, { steps: 6 }); await wait(120); const lit = await until(async () => { await mac.mouse.move(l.x + 60 + Math.random() * 6, l.y + 40); return !!(await mac.$('.pl-today.drop')) }, 24); await mac.mouse.up(); const out1 = await until(() => !/강의안 보내기.*at:/.test(md(L)))
  check('칸 메뉴', { b0, st, href, longer, same: !!same, shorter, gl, lit: !!lit, out1, ok: /들어감/.test(st) && /^https:/.test(href ?? '') && ['내일로', '캘린더에서 열기'].every((x) => b0.join().includes(x)) && b0.join().includes('시간 빼기') && !!longer && !!same && !!shorter && !!gl && !!lit && !!out1 })
})
await step('못 넣었을 때', async () => {
  setMode('fail'); await api('/today', { act: 'plan', botId: lec.id, line: 3, title: '강의안 보내기', day: today, at: 990 })
  const late = await until(async () => (await txt(mac, '.td-ask[data-k=late]')).join()); const mark = await until(async () => (await blk('강의안 보내기').getAttribute('data-cal')) === 'late'); await shot(mac, '24_맥-못-넣음'); const kept = md(L).includes('at:16:30')
  setMode(''); await mac.click('.td-ask[data-k=late] .btn'); const ok1 = await until(async () => (await blk('강의안 보내기').getAttribute('data-cal')) === 'ok' && !(await mac.$('.td-ask[data-k=late]')), 40)
  setMode('fail'); await api('/today', { act: 'plan', botId: lec.id, line: 3, title: '강의안 보내기', day: today, at: 1005 }); await until(async () => !!(await mac.$('.td-ask[data-k=late]'))); setMode(''); const self = await until(async () => (await blk('강의안 보내기').getAttribute('data-cal')) === 'ok', 60)
  setMode('auth'); await api('/today', { act: 'plan', botId: lec.id, line: 3, title: '강의안 보내기', day: today, at: 990 }); const auth = await until(async () => (await txt(mac, '.td-ask[data-k=auth]')).join()); await shot(mac, '25_맥-로그인-풀림')
  setMode(''); await mac.click('.td-ask[data-k=auth] .btn'); const ok2 = await until(async () => (await blk('강의안 보내기').getAttribute('data-cal')) === 'ok' && !(await mac.$('.td-ask[data-k=auth]')), 40)
  check('못 넣었을 때', { late, mark, kept, ok1, self, auth, ok2, ok: /1개가 아직 안 들어갔어요/.test(late ?? '') && !!mark && kept && !!ok1 && !!self && /로그인/.test(auth ?? '') && !!ok2 })
})
await step('구글에서 옮긴 일', async () => {
  const e = evs(); const i = e.findIndex((x) => x.summary === '강의안 보내기' && x.status !== 'cancelled'); e[i] = { ...e[i], start: { dateTime: iso(870) }, end: { dateTime: iso(900) }, updated: new Date(Date.now() + 1000).toISOString() }; saveEvs(e)
  await api('/today', { act: 'cal-refresh' }); const moved = await until(() => md(L).includes('at:14:30'), 40); const news = await until(async () => (await txt(mac, '.td-ask[data-k=news]')).join()); await shot(mac, '26_맥-구글에서-옮김')
  await mac.click('.td-ask[data-k=news] .btn'); const back = await until(() => md(L).includes('at:16:30') && evs()[i].start.dateTime === iso(990), 40)
  check('구글에서 옮긴 일', { moved, news, back, ok: !!moved && /14:30/.test(news ?? '') && /16:30/.test(news ?? '') && !!back })
})
await step('한꺼번에 사라짐', async () => {
  const was = md(R); writeFileSync(join(root, R, 'todo.md'), was + Array.from({ length: 6 }, (_, i) => `- [ ] 묶음${i} ⏳ ${tom} <!-- at:1${i}:00 -->`).join('\n') + '\n')
  const six = () => evs().filter((e) => /^묶음/.test(e.summary) && e.status !== 'cancelled').length; const inn = await until(() => six() === 6, 80)
  const cur = md(R); writeFileSync(join(root, R, 'todo.md'), cur.split('\n').filter((l) => !/묶음/.test(l)).join('\n'))
  const ask = await until(async () => (await txt(mac, '.td-ask[data-k=held]')).join(), 110); const still = six(); await shot(mac, '27_맥-묻기'); await mac.click('.td-ask[data-k=held] .btn:has-text("빼기")'); const cleared = await until(() => six() === 0, 80)
  check('한꺼번에 사라짐', { inn, ask, still, cleared, ok: !!inn && /6개/.test(ask ?? '') && still === 6 && !!cleared })
})
await step('폴더 할 일 화면에서 고치기', async () => {
  const line = md(L).split('\n').findIndex((l) => l.includes('강의안 보내기')); await api(`/bots/${lec.id}/todo/edit`, { line, title: '강의안 보내고 전화', desc: '약 45분' })
  const ren = await until(() => evs().some((e) => e.summary === '강의안 보내고 전화' && e.status !== 'cancelled' && Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime) === 45 * 60000), 40)
  await api(`/bots/${lec.id}/todo/delete`, { line }); await wait(2000); const wait10 = evs().some((e) => e.summary === '강의안 보내고 전화' && e.status !== 'cancelled'); const gone = await until(() => !evs().some((e) => e.summary === '강의안 보내고 전화' && e.status !== 'cancelled'), 80)
  writeFileSync(join(root, L, 'todo.md'), md(L).replace('## 할 일\n', `## 할 일\n- [ ] 강의안 보내기: 표 하나 더 — 약 40분 · 첫 행동: 강의안.pdf 열기 📅 ${today}\n`)); await row('강의안 보내기').waitFor()
  check('폴더 할 일 화면에서 고치기', { ren, wait10, gone, ok: !!ren && wait10 && !!gone })
})
await step('내일로', async () => {
  await blk('배포 메모 쓰기').click(); await mac.click('.td-slot .btn:has-text("내일로")'); const keep = await until(() => new RegExp(`- \\[ \\] 배포 메모 쓰기 ⏳ ${tom} <!-- at:15:00 -->`).test(md(R)))
  await mac.click('.toast button:has-text("되돌리기")'); await blk('배포 메모 쓰기').waitFor(); await blk('배포 메모 쓰기').click(); await mac.click('.td-slot .btn:has-text("시간 빼기")'); await row('배포 메모 쓰기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.click('.tkd-c[data-k=day]'); await mac.click('.pl-dp button:has-text("내일")'); await here()
  const moved = await until(() => new RegExp(`- \\[ \\] 배포 메모 쓰기 ⏳ ${tom} <!-- t:\\w+ -->$`, 'm').test(md(R))); const del = await until(() => calls().some((x) => x[1] === 'delete'))
  check('내일로', { keep, moved, del, ok: !!keep && !!moved && !!del })
})
await step('제안과 폴더', async () => {
  await mac.click('.td-it.pr .btn:has-text("넣기")'); const put = await until(() => md(L).includes(`사진 고르기: 표지 후보 — 약 10분 ⏳ ${today}`))
  await row('우유 사기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.click('.tkd-c[data-k=folder]'); await mac.fill('.td-fold input', 'Rondo'); await mac.press('.td-fold input', 'Enter')
  const went = await until(() => md(R).includes('우유 사기') && !md('').includes('우유 사기'))
  await here(); await until(async () => !(await mac.$('.tkd'))); await row('우유 사기').locator('.chk').click(); const done = await until(() => /- \[x\] 우유 사기/.test(md(R)))
  check('제안과 폴더', { put, went, done, ok: !!put && !!went && !!done })
})
await step('습관', async () => {
  // 자세한 것은 test/habits.mjs — 여기는 비어 있던 볼트에서 첫 습관을 더하고 «오늘» 에서 누르는 길
  await mac.click('.pl-v button:has-text("습관")'); await mac.click('.pl-empty .btn:has-text("첫 습관 적기")'); await mac.fill('.hb-add input', '읽기 25분'); await mac.press('.hb-add input', 'Enter'); await mac.waitForSelector('.hb-det h3'); await mac.click('.td-h .seg button:has-text("오늘")')
  await mac.click('.hb-ch:has-text("읽기")'); const full = await until(async () => (await mac.$$('.hb-ch.on')).length === 1); await shot(mac, '04_맥-습관')
  await mac.click('.toast button:has-text("되돌리기")'); const back = await until(async () => !(await mac.$('.hb-ch.on')))
  await mac.click('.pl-v button:has-text("습관")'); await mac.click('.hb-lnk:has-text("습관을 적은 파일 보기")'); const file = await until(async () => /읽기: 25분/.test((await txt(mac, '.docwrap')).join())); await shot(mac, '08_맥-습관-파일'); await here()
  check('습관', { full, back, file, ok: !!full && !!back && !!file })
})
await step('집중', async () => {
  await here(); const t = '강의안 보내기'; await row(t).locator('.b').click({ position: { x: 16, y: 8 } }); await mac.click('[data-th-more]'); await mac.click('.menu [data-focus-new]')
  const chat = await until(() => mac.evaluate(() => !!document.querySelector('.fo-bar') && !!document.querySelector('.composer'))); await here()
  const clk = await until(async () => /^2[45]:\d\d$/.test((await txt(mac, '.fo-bar .ck')).join())); await shot(mac, '05_맥-집중-중')
  await mac.click('.fo-bar .btn:has-text("마치기")'); await mac.click('.fo-end [data-choice=stop]'); await until(async () => !(await mac.$('.fo-end')))
  const idle = await until(async () => !(await mac.$('.fo-bar')))
  await mac.click('.brow:has-text("강의")'); const left = await until(async () => !!(await mac.$('.composer')) && !(await mac.$('.col.today')))
  await mac.keyboard.press('Meta+BracketLeft'); const back = await until(async () => !!(await mac.$('.col.today')))
  check('집중', { t, chat, clk, idle, left, back, ok: !!chat && !!clk && !!idle && !!left && !!back })
})
await step('좁은 창', async () => {
  await api('/today', { act: 'plan', botId: lec.id, line: 3, title: '강의안 보내기', day: today, at: 1020 }); await blk('강의안 보내기').waitFor(); await mac.setViewportSize({ width: 1000, height: 800 }); await wait(400); await row('강의안').first().waitFor({ timeout: 1000 }).catch(() => {})
  const v = await mac.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, strip: !!document.querySelector('.strip [data-nav="today"].on'), dock: !!document.querySelector('.dock'), popped: !!document.querySelector('.td-sheet') })); await shot(mac, '06_좁은-창'); await mac.locator('.blk[data-kind=t] .bb').first().dblclick(); await mac.waitForSelector('.th'); await shot(mac, '06a_좁은-창-연-일'); if (!(await mac.$('.tkd'))) await mac.click('[data-th-doc]'); await wait(400); const sheet = await until(async () => { const r = await mac.locator('.tkd').boundingBox(); return !!r && r.x >= 0 && r.x + r.width <= 1000 && r.y >= 0 && r.y + r.height <= 800 }); await shot(mac, '06_좁은-창')
  check('좁은 창', { ...v, sheet, ok: !v.over && v.strip && !v.dock && !v.popped && !!sheet })
})
await step('밝은 화면', async () => { if (!SHOTS) return; const lt = await open({ width: 1440, height: 900 }, false, 'light'); await lt.waitForSelector('.pl-row'); await wait(500); await shot(lt, '07_맥-밝은-화면'); await lt.close() })

// ── 폰 ──
await api('/today', { act: 'add', text: '장보기' })
const ph = await open({ width: 390, height: 844 }, true)
await step('폰', async () => {
  await ph.waitForSelector('.col.today.ph .pl-row, .col.today.ph .pt-row', { timeout: 15000 }); await wait(300); await shot(ph, '11_폰-오늘')
  const v = await ph.evaluate(() => { const R = (e) => e.getBoundingClientRect(); const vis = [...document.querySelectorAll('.today button, .today .hit, .tabbar button, .pcap')].filter((b) => b.offsetParent && !b.closest('.td-grid')); const pill = R(document.querySelector('.pcap')), tab = R(document.querySelector('.tabbar'))
    return { start: !!document.querySelector('[data-focus-go], [data-focus-new]'), small: vis.filter((b) => R(b).height < 39.5).map((b) => `${b.className}:${Math.round(R(b).height)}`), over: document.documentElement.scrollWidth > innerWidth, pillOk: pill.bottom <= tab.top + 0.5, tabs: [...document.querySelectorAll('.tabbar .tb > span:first-child')].map((x) => x.textContent), day: !!document.querySelector('.pt-day') } })
  check('폰', { ...v, ok: !v.start && !v.small.length && !v.over && v.pillOk && v.tabs.join() === '오늘,모든 일,프로젝트' && v.day })
})
// OT · 폰에서 연 일은 대화와 문서가 한 장씩 — 날짜 · 시각은 «문서» 에서 고친다
const doc = async () => { await ph.locator('.th-v button', { hasText: '문서' }).tap(); await ph.waitForSelector('.tkd.ph .cm-content') }, leave = async () => { await ph.locator('[data-th-back]:visible').last().tap(); return until(async () => !(await ph.$('.tkd'))) }
await step('폰 시트', async () => {
  await ph.locator(':is(.pl-row .b, .pt-now .t)', { hasText: '장보기' }).first().tap(); await doc(); await wait(300)
  await ph.tap('.pt-mo'); await ph.tap('.tkd-c[data-k=time]'); await ph.waitForSelector('.td-slots'); await wait(300); await shot(ph, '12_폰-고른-일'); const v = await ph.evaluate(() => { const r = document.querySelector('.menu.td-pop').getBoundingClientRect(); return { bottom: Math.round(innerHeight - r.bottom), over: document.documentElement.scrollWidth > innerWidth } }); await ph.keyboard.press('Escape'); await until(async () => !(await ph.$('.td-slots')))
  await ph.tap('.pt-ce[data-k=day]'); await ph.tap('.pl-dp button:has-text("내일")'); const moved = await until(() => md('').includes(`장보기 ⏳ ${tom}`)); const shut = await leave()
  check('폰 시트', { ...v, moved, shut, ok: v.bottom >= 0 && !v.over && !!moved && !!shut })
})
await step('폰 시간 칸', async () => {
  await api('/today', { act: 'add', text: `전화하기 ${p2(Math.min(23, T.getHours()))}:${p2(Math.floor(T.getMinutes() / 15) * 15)}` }); await until(() => evs().some((e) => e.summary === '전화하기'), 40); await ph.tap('.pt-day'); await ph.waitForSelector('.tk-time .td-grid');
  await until(async () => (await ph.locator('.blk[data-kind=t]', { hasText: '전화하기' }).getAttribute('data-cal')) === 'ok', 40); await ph.locator('.blk[data-kind=t]', { hasText: '전화하기' }).locator('.bb').tap(); await doc(); await wait(300); const cover = await ph.evaluate(() => { const t = document.querySelector('.toast')?.getBoundingClientRect(); if (!t) return []; return [...document.querySelectorAll('.tkd button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top }).map((b) => b.textContent || b.title) }); await shot(ph, '14_폰-칸-시트')
  await ph.tap('.tkd-c[data-k=time]'); await ph.waitForSelector('.td-slots .btn.pl-off'); const word = (await txt(ph, '.td-slots .btn.pl-off')).join(); await shot(ph, '14b_폰-시각')
  const v = await ph.evaluate(() => ({ small: [...document.querySelectorAll('.tkd.ph button, .tkd.ph a, .td-slots button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent || b.title), over: document.documentElement.scrollWidth > innerWidth }))
  await ph.tap('.td-slots .btn.pl-off'); const off = await until(() => md('').includes('전화하기') && !/전화하기.*at:/.test(md(''))); const undo = await until(async () => !!(await ph.$('.toast button:has-text("되돌리기")'))); await leave(); await shot(ph, '15_폰-시간-뺀-뒤')
  check('폰 시간 칸', { ...v, word, off, undo, cover, ok: /캘린더에서도 빼요/.test(word) && !cover.length && !v.small.length && !v.over && !!off && !!undo })
})
await step('참석자 있는 일정', async () => {
  // 남이 낀 일정은 구글을 안 건드린다 — 빼도 남는다고 먼저 말하고, 할 일만 옮기면 «구글과 다름» 과 까닭이 선다. 맥 · 폰 둘 다
  await mac.keyboard.press('Escape'); await mac.setViewportSize({ width: 1440, height: 900 }); await here(); await until(async () => !(await mac.$('.td-sheet')))
  const m0 = Math.min(Math.floor(nowM / 15) * 15, 22 * 60), at = `${p2(Math.floor(m0 / 60))}:${p2(m0 % 60)}`; await api('/today', { act: 'add', text: `함께 회의 ${at}` })
  const i = await until(() => { const n = evs().findIndex((e) => e.summary === '함께 회의'); return n >= 0 ? String(n) : null }, 40); const e = evs(); e[+i] = { ...e[+i], attendees: [{ email: 'a@example.com' }], updated: new Date(Date.now() + 1000).toISOString() }; saveEvs(e)
  await until(() => /함께 회의.*gcal:/.test(md('')), 40); await api('/today', { act: 'cal-refresh' })
  const mb = mac.locator('.blk[data-kind=t]', { hasText: '함께 회의' }); await mb.waitFor(); await wait(1500); await mb.click(); const keep = await until(async () => (await txt(mac, '.td-slot .btn.danger')).find((x) => /구글 일정은 남아요/.test(x)), 40); await shot(mac, '28_맥-남는-일정'); await mac.keyboard.press('Escape')
  const t = (await api('/today')).todos.find((x) => x.title === '함께 회의'); await api('/today', { act: 'plan', botId: t.botId, line: t.line, title: t.title, day: today, at: m0 + 60 })
  await until(() => new RegExp(`함께 회의.*at:${p2(Math.floor(m0 / 60) + 1)}`).test(md(''))); await wait(1500); await mb.click(); const why = await until(async () => { const x = (await txt(mac, '.td-slot')).join(); return /구글과 다름/.test(x) && /구글 쪽은 그대로/.test(x) ? x : null }, 40); const both = (await txt(mac, '.blk.ev .el:first-child')).includes('함께 회의'); await shot(mac, '29_맥-구글과-다름'); await mac.keyboard.press('Escape')
  const pb = ph.locator('.blk[data-kind=t]', { hasText: '함께 회의' }); if (await pb.count()) await pb.tap(); else { await ph.locator('.blk.more').first().tap(); await ph.locator('.menu button', { hasText: '함께 회의' }).last().tap() }   // 11시대에 돌리면 옮긴 자리가 점심 약속과 겹쳐 «+N» 으로 접힌다
  await doc(); await ph.waitForSelector('.tkd.ph .tkd-cal .why'); await wait(300); await shot(ph, '16_폰-구글과-다름')
  const v = await ph.evaluate(() => { const R = (x) => x.getBoundingClientRect(), s = document.querySelector('.tkd.ph'), y = s.querySelector('.why'); return { small: [...s.querySelectorAll('button, a')].filter((b) => b.offsetParent && R(b).height < 43.5).map((b) => b.textContent), over: document.documentElement.scrollWidth > innerWidth, cut: y.scrollWidth > y.clientWidth + 1 || R(y).right > R(s).right } })
  await ph.tap('.tkd-c[data-k=time]'); const pkeep = (await txt(ph, '.td-slots .btn.pl-off')).join(); await ph.tap('.td-slots .btn.pl-off'); const off = await until(() => !/함께 회의.*at:/.test(md(''))); await wait(1500); const stay = evs()[+i].status !== 'cancelled' && evs()[+i].start.dateTime === iso(m0); await leave()
  check('참석자 있는 일정', { keep, pkeep, why, both, ...v, off, stay, ok: !!keep && /구글 일정은 남아요/.test(pkeep) && !!why && both && !v.small.length && !v.over && !v.cut && !!off && stay })
})
await step('다른 맥이 맞출 때', async () => {
  // 루틴 주인이 다른 맥이면 여기서는 구글에 아무것도 안 넣고, 어느 맥이 맞추는지 적는다
  mkdirSync(join(root, '.claude'), { recursive: true }); const f = join(root, '.claude/ops.yml'), was = existsSync(f) ? readFileSync(f, 'utf8') : null; writeFileSync(f, 'host: other-mac\n'); const n = calls().filter((x) => x[1] === 'create').length
  const m0 = Math.min(Math.floor(nowM / 15) * 15, 22 * 60); await api('/today', { act: 'add', text: `다른 맥 일 ${p2(Math.floor(m0 / 60))}:${p2(m0 % 60)}` }); await api('/today', { act: 'cal-refresh' })
  const say = await until(async () => (await txt(mac, '.td-cal')).join().match(/시간 칸은 other-mac 에서 맞춰요/)?.[0], 60); await wait(1500); await shot(mac, '30_맥-다른-맥이-맞춤'); await ph.tap('.pl-v button:has-text("오늘")'); const psay = /other-mac/.test((await txt(ph, '.td-cal')).join()); await shot(ph, '17_폰-다른-맥이-맞춤')
  const add = calls().filter((x) => x[1] === 'create').length - n, over = await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth), chip = await mac.locator('.blk[data-kind=t]', { hasText: '다른 맥 일' }).getAttribute('data-cal')
  if (was === null) writeFileSync(f, ''); else writeFileSync(f, was)
  check('다른 맥이 맞출 때', { say, psay, add, over, chip, ok: !!say && psay && add === 0 && !over && !chip })
})
await step('폰 끊김', async () => {
  await ph.tap('.pl-v button:has-text("오늘")'); await ph.context().setOffline(true); await ph.tap('.pcap'); await ph.fill('[data-capture] textarea', '끊긴 채 적은 일'); await ph.tap('[data-cap-add]')
  const held = await until(async () => /적어 둔 1개/.test((await txt(ph, '.td-off')).join())); await shot(ph, '13_폰-끊김'); const none = !md('').includes('끊긴 채')
  await ph.context().setOffline(false); const sent = await until(() => md('').includes('끊긴 채 적은 일'), 60); await wait(600)
  check('폰 끊김', { held, none, sent, n: md('').split('끊긴 채 적은 일').length - 1, gone: !(await ph.$('.td-off')), ok: !!held && none && !!sent && md('').split('끊긴 채 적은 일').length === 2 })
})
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PASS · 오늘' : 'FAIL · 오늘'); await br.close(); host.kill(); process.exit(ok ? 0 : 1)
