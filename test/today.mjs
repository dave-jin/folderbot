// DY · «오늘» (2026-12-21 Dave «나머지도 만들어» · 승인 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html`)
// ① 맥 1440: 주소 없이 켜면 «오늘» 이 먼저 선다 · 레일 맨 위 줄이 켜져 있고 폴더 줄은 안 켜진다 · 마감 오늘인 일과 Inbox 일이 서고 제안은 따로
// ② 적기 → 볼트 Inbox 의 todo.md 에 할 날이 오늘로 한 줄 · [시간 잡기] → 시간표에 서고 줄에 시각 표식
// ③ 구글 캘린더(가짜 gog): 계정 둘 중 하나를 고르면 일정이 서고, 시각을 정한 일은 캘린더에 한 칸 · 옮기면 고치고 · 내일로 미루면 지운다 · 만든 칸이 일정으로 한 번 더 서지 않는다
// ④ 끌어다 놓기: 빈 자리에는 들어가고, 겹치는 자리에는 안 들어간다
// ⑤ 습관: 한 줄로 더하고 누르면 채워지고 되돌리기가 된다 · 25분 시작 → 그 폴더로 가고 «오늘» 에 남은 시간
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
const lec = await api('/bots/start', { rel: L }); await api('/bots/start', { rel: R }); await api(`/bots/${lec.id}/sessions`, { name: '보는 세션' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 24) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const md = (d) => { try { return readFileSync(join(root, d, 'todo.md'), 'utf8') } catch { return '' } }
const calls = () => { try { return readFileSync(join(gog, 'calls.log'), 'utf8').trim().split('\n').map((x) => JSON.parse(x)) } catch { return [] } }
const out = {}; let ok = true
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const step = async (k, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n')[0] }) } }
const shot = async (pg, n) => { if (SHOTS) { await wait(250); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); await pg.goto(base + '/'); return pg }
const txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent))
const mac = await open({ width: 1440, height: 900 })
const row = (t) => mac.locator('.td-it', { hasText: t })

await step('맥 첫 화면', async () => {
  await mac.waitForSelector('.col.today .td-now', { timeout: 15000 })
  const v = await mac.evaluate(() => ({ nav: document.querySelector('.td-nav')?.className, bd: document.querySelector('.td-nav .bd')?.textContent, brow: document.querySelectorAll('.brow.on').length, now: document.querySelector('.td-now .t')?.textContent, first: document.querySelector('.td-now')?.textContent.includes('강의안.pdf 열기'), rows: [...document.querySelectorAll('.td-it:not(.pr) .n')].map((x) => x.textContent), pr: [...document.querySelectorAll('.td-it.pr .n')].map((x) => x.textContent), grid: !!document.querySelector('.td-grid'), white: [...document.querySelectorAll('.btn.primary')].filter((b) => b.offsetParent).length, over: document.documentElement.scrollWidth > innerWidth, chat: !!document.querySelector('.composer') }))
  check('맥 첫 화면', { ...v, ok: /\bon\b/.test(v.nav) && v.bd === '2' && v.brow === 0 && v.now === '강의안 보내기' && v.first && v.rows.join() === '강의안 보내기,배포 메모 쓰기' && v.pr.join() === '사진 고르기' && v.grid && v.white === 1 && !v.over && !v.chat })
})
await step('적기', async () => {
  await mac.fill('.td-add input', '우유 사기'); await mac.press('.td-add input', 'Enter')
  const hit = await until(() => md('1. Inbox').includes(`- [ ] 우유 사기 ⏳ ${today}`)); await row('우유 사기').waitFor()
  await mac.fill('.td-add input', '나중'); const sug = await until(async () => (await txt(mac, '.td-hits .td-near .el:first-child')).join())
  await mac.fill('.td-add input', ''); const inbox = (await api('/state')).inbox
  check('적기', { hit, sug, inbox, ok: !!hit && sug === '나중 일' && inbox === 0 })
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
  const r = row('배포 메모 쓰기'); await r.hover(); await r.locator('.td-go').click(); await mac.waitForSelector('.td-pop'); await shot(mac, '02_맥-시간-잡기')
  await mac.fill('.td-pop input[type=time]', '15:00'); await mac.click('.td-pop .own .btn')
  const put = await until(() => /배포 메모 쓰기 ⏳ \S+ <!-- at:15:00 --> <!-- gcal:made\d+ -->/.test(md(R)))
  await mac.locator('.blk[data-kind=t]', { hasText: '배포 메모 쓰기' }).waitFor(); await mac.click('.blk[data-kind=t]')
  await until(async () => (await txt(mac, '.td-side .tt')).join() === '배포 메모 쓰기'); await shot(mac, '03_맥-오늘')
  const c = calls().find((x) => x[1] === 'create') ?? []; await wait(500); const dup = (await txt(mac, '.blk.ev .el:first-child')).includes('배포 메모 쓰기')
  check('시간 잡기', { put, detail: await txt(mac, '.td-side .tt'), create: c.length > 0, leak: c.join(' ').includes('Rondo'), dup, ok: !!put && c.includes('--send-updates=none') && !c.join(' ').includes('Rondo') && !dup })
})
await step('끌어다 놓기', async () => {
  // 눈금 하나(한 시간)의 자리를 재서 그 시각에 떨군다
  const y = async (h) => mac.evaluate((h) => { const e = [...document.querySelectorAll('.td-grid .hr')].find((x) => x.textContent === `${h}:00`).getBoundingClientRect(); return { x: e.left + 60, y: e.top + 1 } }, h)
  const drag = async (h) => { const a = await row('강의안 보내기').boundingBox(), b = await y(h); await mac.mouse.move(a.x + 120, a.y + 12); await mac.mouse.down(); await mac.mouse.move(a.x + 100, a.y + 20, { steps: 3 }); await mac.mouse.move(b.x, b.y, { steps: 6 }); await wait(120); const g = await mac.$eval('.td-grid .gh', (e) => e.className).catch(() => ''); await mac.mouse.up(); return g }
  const bad = await drag(12); await wait(300); const refused = !md(L).includes('at:12') && !md(L).includes('at:11')
  const good = await drag(17); const put = await until(() => /강의안 보내기.*<!-- at:17:00 -->/.test(md(L)))
  check('끌어다 놓기', { bad, refused, good, put, line: md(L).split('\n')[3], ok: /bad/.test(bad) && refused && !/bad/.test(good) && !!put })
})
await step('내일로', async () => {
  await mac.locator('.blk[data-kind=t]', { hasText: '배포 메모 쓰기' }).click(); await mac.click('.td-side .btn:has-text("내일로")')
  const moved = await until(() => new RegExp(`- \\[ \\] 배포 메모 쓰기 ⏳ ${tom}$`, 'm').test(md(R))); const del = await until(() => calls().some((x) => x[1] === 'delete'))
  check('내일로', { moved, del, ok: !!moved && !!del })
})
await step('제안과 폴더', async () => {
  await mac.click('.td-it.pr .btn:has-text("넣기")'); const put = await until(() => md(L).includes(`사진 고르기: 표지 후보 — 약 10분 ⏳ ${today}`))
  await row('우유 사기').locator('.b').click(); await mac.click('.td-side .btn:has-text("폴더 정하기")'); await mac.fill('.td-fold input', 'Rondo'); await mac.press('.td-fold input', 'Enter')
  const went = await until(() => md(R).includes('우유 사기') && !md('1. Inbox').includes('우유 사기'))
  await row('우유 사기').locator('.chk').click(); const done = await until(() => /- \[x\] 우유 사기/.test(md(R)))
  check('제안과 폴더', { put, went, done, ok: !!put && !!went && !!done })
})
await step('습관', async () => {
  await mac.click('.td-sec .btn:has-text("습관 더하기")'); await mac.fill('.td-add.hb input', '읽기 25분'); await mac.press('.td-add.hb input', 'Enter')
  await mac.locator('.hab', { hasText: '읽기' }).click(); const full = await until(async () => /25\/25분/.test((await txt(mac, '.hab')).join())); await shot(mac, '04_맥-습관')
  await mac.click('.toast button:has-text("되돌리기")'); const back = await until(async () => /0\/25분/.test((await txt(mac, '.hab')).join()))
  // 폴더를 이어 두면 집중한 분이 더해진다
  const f = join(root, '.folderbot/habits.md'); writeFileSync(f, readFileSync(f, 'utf8').replace(/- 읽기: 25분$/m, '- 읽기: 25분 · 폴더 강의_노션입문'))
  await mac.click('.td-sec .btn:has-text("파일 열기")'); const file = await until(async () => /읽기: 25분/.test((await txt(mac, '.docwrap')).join())); await shot(mac, '08_맥-습관-파일'); await mac.click('.td-nav')
  check('습관', { full, back, file, ok: !!full && !!back && !!file })
})
await step('집중', async () => {
  await mac.locator('.td-now button.t').waitFor(); const t = (await txt(mac, '.td-now .t')).join(); await mac.click('.td-now .btn.primary')
  const chat = await until(() => mac.evaluate(() => !!document.querySelector('.col.chat > .fband'))); await mac.click('.td-nav')
  const clk = await until(async () => /^2[45]:\d\d$/.test((await txt(mac, '.td-now .clk')).join())); await shot(mac, '05_맥-집중-중')
  await mac.click('.td-now .btn:has-text("멈추기")'); await mac.click('.fpick [data-choice=stop]'); await until(async () => !(await mac.$('.fpick')))
  const idle = await until(async () => !!(await mac.$('.td-now[data-now=idle]')))
  await mac.click('.brow:has-text("강의")'); const left = await until(async () => !!(await mac.$('.composer')) && !(await mac.$('.col.today')))
  await mac.keyboard.press('Meta+BracketLeft'); const back = await until(async () => !!(await mac.$('.col.today')))
  check('집중', { t, chat, clk, idle, left, back, ok: !!chat && !!clk && !!idle && !!left && !!back })
})
await step('좁은 창', async () => {
  await mac.setViewportSize({ width: 1000, height: 800 }); await wait(400); await row('강의안').first().waitFor({ timeout: 1000 }).catch(() => {})
  const v = await mac.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, strip: !!document.querySelector('.strip.left .ib.on'), dock: !!document.querySelector('.dock'), popped: !!document.querySelector('.td-sheet') })); await shot(mac, '06_좁은-창'); await mac.locator('.blk[data-kind=t]').first().click(); const sheet = await until(async () => !!(await mac.$('.td-sheet'))); await shot(mac, '06_좁은-창')
  check('좁은 창', { ...v, sheet, ok: !v.over && v.strip && !v.dock && !v.popped && !!sheet })
})
await step('밝은 화면', async () => { if (!SHOTS) return; const lt = await open({ width: 1440, height: 900 }, false, 'light'); await lt.waitForSelector('.td-now'); await wait(500); await shot(lt, '07_맥-밝은-화면'); await lt.close() })

// ── 폰 ──
await api('/today', { act: 'add', text: '장보기' })
const ph = await open({ width: 390, height: 844 }, true)
await step('폰', async () => {
  await ph.waitForSelector('.mhome', { timeout: 15000 }); const home = await until(async () => (await txt(ph, '.ncell .l')).join()); await shot(ph, '10_폰-홈')
  await ph.tap('.ncell.t-day'); await ph.waitForSelector('.col.today.ph .td-now'); await wait(300); await shot(ph, '11_폰-오늘')
  const v = await ph.evaluate(() => { const R = (e) => e.getBoundingClientRect(); const vis = [...document.querySelectorAll('.today button, .today .hit, .tabbar.day button')].filter((b) => b.offsetParent && !b.closest('.td-grid')); const pill = R(document.querySelector('.qpill')), tab = R(document.querySelector('.tabbar.day'))
    return { start: !!document.querySelector('.today .btn.primary'), small: vis.filter((b) => R(b).height < 43.5).map((b) => `${b.className}:${Math.round(R(b).height)}`), blk: [...document.querySelectorAll('.td-grid .blk')].every((b) => R(b).height >= 41), over: document.documentElement.scrollWidth > innerWidth, pillOk: pill.bottom <= tab.top + 0.5, tabs: [...document.querySelectorAll('.tabbar.day .tb span:last-child')].map((x) => x.textContent), hours: document.querySelectorAll('.td-grid .hr').length } })
  check('폰', { home, ...v, ok: /오늘/.test(home) && !/할 일/.test(home) && !v.start && !v.small.length && v.blk && !v.over && v.pillOk && v.tabs.join() === '세션,알림,오늘,루틴' && v.hours === 4 })
})
await step('폰 시트', async () => {
  await ph.locator('.td-it', { hasText: '장보기' }).locator('.b').tap(); await ph.waitForSelector('.modal.td-sheet'); await wait(300)
  await ph.tap('.td-sheet .btn:has-text("시간 잡기")'); await wait(200); await shot(ph, '12_폰-고른-일'); const v = await ph.evaluate(() => { const r = document.querySelector('.modal.td-sheet').getBoundingClientRect(); return { bottom: Math.round(innerHeight - r.bottom), over: document.documentElement.scrollWidth > innerWidth } })
  await ph.tap('.td-sheet .btn:has-text("내일로")'); const moved = await until(() => md('1. Inbox').includes(`장보기 ⏳ ${tom}`)); const shut = await until(async () => !(await ph.$('.td-sheet')))
  check('폰 시트', { ...v, moved, shut, ok: v.bottom <= 8 && !v.over && !!moved && !!shut })
})
await step('폰 끊김', async () => {
  await ph.context().setOffline(true); await ph.fill('.td-qa input', '끊긴 채 적은 일'); await ph.press('.td-qa input', 'Enter')
  const held = await until(async () => /적어 둔 1개/.test((await txt(ph, '.td-off')).join())); await shot(ph, '13_폰-끊김'); const none = !md('1. Inbox').includes('끊긴 채')
  await ph.context().setOffline(false); const sent = await until(() => md('1. Inbox').includes('끊긴 채 적은 일'), 60); await wait(600)
  check('폰 끊김', { held, none, sent, n: md('1. Inbox').split('끊긴 채 적은 일').length - 1, gone: !(await ph.$('.td-off')), ok: !!held && none && !!sent && md('1. Inbox').split('끊긴 채 적은 일').length === 2 })
})
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PASS · 오늘' : 'FAIL · 오늘'); await br.close(); host.kill(); process.exit(ok ? 0 : 1)
