// TS · «할 일» 화면과 시간표 (2026-12-25 Dave «제일 중요한 건 할 일 관리 화면이 따로 있어야 된다» · 승인 목업 `03_디자인/2026-12-25_할일-타임박싱-목업`)
// ① «오늘» 의 시간표: 칸에 올리면 체크박스 → 그 자리에서 끝냄 · 되돌리기 · 24시까지 · 바닥까지 꽉 · 간격 단추와 Ctrl+휠 · 아래 끝을 끌어 길이
// ② 할 일 화면(맥): 목록 다섯과 폴더 · 숫자가 줄 수와 같다 · 세 칸의 머리와 첫 선이 같은 높이 · 가로로 안 넘친다
// ③ 적기(글에서 날·시각·폴더를 읽는다) · 펼쳐 고치기(이름 · 메모 · 마감 · 폴더) · 끌어서 다른 날 시각에 → 구글 · 끌어서 목록으로 → 구글에서도 빠짐 · 왼쪽 목록에 놓기
// ④ 밀린 일 하나씩 · 찾기 · 봇 제안 · 끝낸 일 · 지우기와 되돌리기 · 파일이 바뀌면 따라간다 · 뒤로 가기
// ⑤ 폰 390: 목록 → 고른 목록 → 시트 → 시간표가 한 장씩 · 누를 것 44px · 길게 눌러 끌기 · 적기 시트
// 고치기 전 판(main 36528ae)에는 화면도 /api/tasks 도 없어 모두 빨갛다. `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)); const root = tmp('fb-vault-'), gog = tmp('fb-gog-')
const L = '2. Projects/강의_겨울특강', J = '2. Projects/사업_자문', N = '3. Area/사업_뉴스레터', B = '3. Area/모임_독서', Z = '3. Area/개인_정비', I = '1. Inbox'
for (const d of [I, L, J, N, B, Z, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'); const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const T = new Date(), at0 = (n) => ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + n)), today = at0(0), tom = at0(1), sun = -T.getDay()
/** 오늘 아닌 날 — 끌어 놓을 자리. 지난 날에는 못 놓으므로(일부러) 토요일이면 다음 주로 넘겨 일요일에 놓는다 */
const other = tom, sat = T.getDay() === 6
for (const d of [L, J, N, B, Z]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
const todo = (d, open, done = []) => writeFileSync(join(root, d, 'todo.md'), `# todo\n\n## 할 일\n${open.map((l) => `- [ ] ${l}`).join('\n')}\n\n## 완료\n${done.map((l) => `- [x] ${l}`).join('\n')}\n`)
todo(L, [`강의 슬라이드 넘기기: 42장 중 31장까지 했다. 사례 두 장만 새로 만든다 — 약 50분 · 첫 행동: 31쪽 열기 ⏳ ${today} <!-- at:11:00 -->`, `참가자 명단 확인: 약 15분 📅 ${at0(2)} ⏳ ${today}`, `리허설 한 번 돌리기: 약 1시간 ⏳ ${at0(3)}`, '실습 파일 압축하기: 약 20분', '설문 링크 만들기: 지난 강의 때 빠졌던 일 — 약 10분 <!-- bot:proposed -->'], [`표지 바꾸기 ✅ ${today}`, `커리큘럼 확정 ✅ ${at0(-1)}`])
todo(J, [`견적서 고치기: 약 30분 📅 ${today} ⏳ ${today} <!-- at:15:30 -->`, `계약서 읽기 ⏳ ${at0(-2)}`, `회의록 보내기 ⏳ ${at0(-3)}`])
todo(N, ['뉴스레터 첫 문단: 약 25분', '구독자 설문 읽기 <!-- someday -->'])
todo(B, [`책 2장 읽고 메모: 약 45분 ⏳ ${today}`])
todo(I, ['겨울 코트 맡기기: 약 15분', '읽을 글 — 시간 쓰는 법'])
const iso = (day, m) => { const o = -T.getTimezoneOffset(); return `${day}T${p2(Math.floor(m / 60))}:${p2(m % 60)}:00${o < 0 ? '-' : '+'}${p2(Math.floor(Math.abs(o) / 60))}:${p2(Math.abs(o) % 60)}` }
const ev = (id, summary, day, a, b) => ({ id, summary, start: { dateTime: iso(day, a) }, end: { dateTime: iso(day, b) } })
writeFileSync(join(gog, 'events.json'), JSON.stringify([ev('ev1', '주간 점검', today, 600, 630), ev('ev2', '고객사 미팅', today, 780, 840), ev('ev3', '저녁 모임', today, 1140, 1230), ev('ev4', '주간 회고', at0(sun), 600, 690), ev('ev5', '워크숍 준비 회의', at0(sun + 2), 600, 690), ev('ev6', '현장 강의', at0(sun + 3), 840, 960), { id: 'ev7', summary: '새해 첫날', start: { date: today }, end: { date: tom } }]))
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: join(process.cwd(), 'test/fixtures/stub-gog.mjs'), STUB_GOG_DIR: gog, FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.TS_PORT || 7529), SHOTS = process.env.TS_SHOTS, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const id = {}; for (const d of [L, J, N, B, Z]) id[d] = (await api('/bots/start', { rel: d })).id
await api('/today', { act: 'cal', account: 'one@example.com' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 24) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const md = (d) => { try { return readFileSync(join(root, d, 'todo.md'), 'utf8') } catch { return '' } }
const evs = () => JSON.parse(readFileSync(join(gog, 'events.json'), 'utf8')), evOf = (t) => evs().find((e) => e.summary === t && e.status !== 'cancelled')
const out = {}; let ok = true
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const step = async (k, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 3).join(' ') }); await shot(mac, `x-${k}`) } }
const shot = async (pg, n) => { if (SHOTS) { await wait(250); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); await pg.goto(base + '/'); return pg }
const txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent))

const mac = await open({ width: 1440, height: 900 }), errs = []; mac.on('pageerror', (e) => errs.push(e.message))
const row = (t, pg = mac) => pg.locator('.tk-row', { hasText: t }).first(), blk = (t, pg = mac) => pg.locator('.blk[data-kind=t]', { hasText: t }).first(), nav = (k, pg = mac) => pg.locator(`.tk-nav[data-list="${k}"]`)
const line = (d, t) => md(d).split('\n').find((l) => l.includes(t)) ?? ''
const rows = (pg = mac) => txt(pg, '.tk-row .n')
/** 끌기 — 마우스를 조금 움직여 집고, 놓을 자리로 옮겨 잠깐 멈춘 뒤 놓는다 */
const drag = async (a, b, before) => { await mac.mouse.move(a.x, a.y); await mac.mouse.down(); await mac.mouse.move(a.x + 6, a.y + 8, { steps: 3 }); await mac.mouse.move(b.x, b.y, { steps: 8 }); await wait(60); await mac.mouse.move(b.x + 2, b.y, { steps: 2 }); await wait(80); const v = before ? await before() : null; await mac.mouse.up(); return v }
const mid = async (l) => { const r = await l.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
/** 시간표에서 그 날(칸 차례) 그 시각의 자리. 안 보이면 굴려서 보이게 한다 */
const spot = (i, h) => mac.evaluate(([i, h]) => { const g = document.querySelector('.td-grid'), sc = document.querySelector('.tg-sc'), hr = [...g.querySelectorAll('.hr')].find((x) => x.textContent === `${h}:00`); sc.scrollTop += hr.getBoundingClientRect().top - sc.getBoundingClientRect().top - 200; const c = document.querySelectorAll('.tg-col')[i].getBoundingClientRect(); return { x: c.left + c.width / 2, y: hr.getBoundingClientRect().top + 1 } }, [i, h])

await step('칸에서 바로 끝내기', async () => {
  await mac.waitForSelector('.col.today .td-grid', { timeout: 15000 }); await until(async () => (await blk('강의 슬라이드').getAttribute('data-cal')) === 'ok', 40)
  await mac.evaluate(() => { document.querySelector('.tg-sc').scrollTop = 0 }); await blk('강의 슬라이드').scrollIntoViewIfNeeded(); const chk = blk('강의 슬라이드').locator('.chk')
  const op = () => chk.evaluate((e) => Number(getComputedStyle(e).opacity)); await mac.mouse.move(5, 5); await wait(250); const idle = await op(); await blk('강의 슬라이드').hover(); await wait(250); const over = await op(); await shot(mac, '01_맥-오늘-칸에-올림')
  await chk.click(); const done = await until(() => /- \[x\] 강의 슬라이드 넘기기/.test(md(L))); const fin = await until(async () => /fin/.test(await blk('강의 슬라이드').getAttribute('class'))); const menu = await mac.$('.td-slot'); await shot(mac, '02_맥-오늘-칸에서-끝냄')
  await mac.click('.toast button:has-text("되돌리기")'); const back = await until(() => /- \[ \] 강의 슬라이드 넘기기/.test(md(L)))
  check('칸에서 바로 끝내기', { idle, over, done, fin, menu: !!menu, back, ok: over === 1 && idle < 1 && !!done && !!fin && !menu && !!back })
})
await step('24시까지 꽉', async () => {
  const f = () => mac.evaluate(() => { const sc = document.querySelector('.tg-sc'); sc.scrollTop = 1e6; const R = (e) => e.getBoundingClientRect(), s = R(sc), hr = [...document.querySelectorAll('.td-grid .hr')], h24 = hr.find((x) => x.textContent === '24:00'), t = h24 && R(h24.querySelector('span')); return { n: hr.length, last: hr.at(-1)?.textContent, seen: !!t && t.top >= s.top && t.bottom <= s.bottom + 0.5, gap: Math.round(innerHeight - s.bottom), under: h24 ? Math.round(s.bottom - R(h24).top) : null, per: Math.round(R(hr[2]).top - R(hr[1]).top) } })
  const a = await f(); for (let i = 0; i < 20 && await mac.locator('.tg-gap button').first().isEnabled(); i++) await mac.locator('.tg-gap button').first().click(); await wait(200); const small = await f(); await shot(mac, '03_맥-오늘-간격-좁게')
  for (let i = 0; i < 3; i++) await mac.locator('.tg-gap button').last().click(); await wait(200); const wide = await f(); await shot(mac, '04_맥-오늘-간격-넓게')
  const at = await mid(mac.locator('.tg-sc')); await mac.mouse.move(at.x, at.y); await mac.keyboard.down('Control'); await mac.mouse.wheel(0, 120); await mac.keyboard.up('Control'); await wait(250); const wheel = await f()
  await mac.reload(); await mac.waitForSelector('.td-grid .hr'); await wait(300); const kept = await f()
  check('24시까지 꽉', { a, small, wide, wheel, kept, ok: [a, small, wide].every((x) => x.last === '24:00' && x.seen && x.gap <= 8 && x.under <= 24) && small.per < wide.per && wheel.per < wide.per && kept.per === wheel.per })
})
await step('길이 끌기', async () => {
  await blk('견적서').scrollIntoViewIfNeeded(); const r = await blk('견적서').boundingBox(), per = (await mac.evaluate(() => { const h = [...document.querySelectorAll('.td-grid .hr')]; return h[2].getBoundingClientRect().top - h[1].getBoundingClientRect().top }))
  await mac.mouse.move(r.x + r.width / 2, r.y + r.height - 3); await mac.mouse.down(); await mac.mouse.move(r.x + r.width / 2, r.y + r.height - 3 + per / 2, { steps: 6 }); await wait(100); await mac.mouse.up()
  const longer = await until(() => /약 1시간|약 60분/.test(line(J, '견적서'))); const g = await until(() => { const e = evOf('견적서 고치기'); return e && Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime) === 3600000 }, 40)
  await mac.evaluate(() => document.activeElement?.blur()); await mac.keyboard.press('Meta+z'); const back = await until(() => /약 30분/.test(line(J, '견적서'))); check('길이 끌기', { longer, g, back, ok: !!longer && !!g && !!back })
})
await step('할 일 화면', async () => {
  await mac.click('.td-all'); await mac.waitForSelector('.tk-two .tk-row'); await wait(500); await shot(mac, '05_맥-할-일')
  const n = async (k) => Number((await nav(k).locator('.bd').textContent().catch(() => '0')) ?? 0), got = {}
  for (const k of ['inbox', 'soon', 'any', 'someday', id[L], 'today']) { await nav(k).click(); await until(async () => /\bon\b/.test(await nav(k).getAttribute('class'))); await wait(80); got[k] = [await n(k), await mac.locator('section:not([data-sec=week], [data-sec=props]) .tk-row:not(.fin)').count()] }
  const v = await mac.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), c = (q) => { const r = R(q); return Math.round(r.top + r.height / 2) }; return { heads: [c('.tk-rail .hdr .ttl'), c('.tk-t h2'), c('.tk-th b')], left: [Math.round(R('.tk-t svg').left), Math.round(R('.tk-row .chk').left), Math.round(R('.tk-add .r').left)], bottom: Math.round(innerHeight - R('.tg-sc').bottom), over: document.documentElement.scrollWidth > innerWidth, cols: document.querySelectorAll('.tg-col').length, late: document.querySelector('.tk-nav[data-list=today] .late')?.textContent, secs: [...document.querySelectorAll('.tk-sh b')].map((x) => x.textContent), brow: !!document.querySelector('.brow') } })
  check('할 일 화면', { got, ...v, ok: Object.values(got).every(([a, b]) => a === b) && Math.max(...v.heads) - Math.min(...v.heads) <= 1 && new Set(v.left).size === 1 && v.bottom <= 8 && !v.over && v.cols === 7 && v.late === '2' && v.secs.join().startsWith('시간을 안 정한 일,시간을 정한 일') && !v.brow })
})
await step('적기', async () => {
  await mac.fill('.tk-add input', '내일 3시 견적서 보내기 30분 #자문'); await wait(150); const chips = await txt(mac, '.tk-chips > *'); await shot(mac, '06_맥-적기'); await mac.press('.tk-add input', 'Enter')
  const put = await until(() => new RegExp(`- \\[ \\] 견적서 보내기: 약 30분 ⏳ ${tom} <!-- at:15:00 -->`).test(md(J))); const g = await until(() => evOf('견적서 보내기')?.start.dateTime === iso(tom, 900), 40)
  await nav('any').click(); await mac.fill('.tk-add input', '도메인 갱신 알아보기'); await mac.press('.tk-add input', 'Enter'); const plain = await until(() => /- \[ \] 도메인 갱신 알아보기$/m.test(md(I)))
  await nav('someday').click(); await mac.fill('.tk-add input', '책장 정리'); await mac.press('.tk-add input', 'Enter'); const some = await until(() => /책장 정리 <!-- someday -->/.test(md(I)))
  await nav(id[Z]).waitFor({ timeout: 500 }).catch(() => mac.click('.tk-more')); await nav(id[Z]).click(); await mac.fill('.tk-add input', '필터 갈기'); await mac.press('.tk-add input', 'Enter'); const fold = await until(() => /필터 갈기/.test(md(Z)))
  check('적기', { chips, put, g, plain, some, fold, ok: chips.join('|') === '내일|15:00 · 30분|사업_자문' && !!put && !!g && !!plain && !!some && !!fold })
})
await step('펼쳐 고치기', async () => {
  await nav('any').click(); await row('뉴스레터 첫 문단').locator('.n').click(); await mac.waitForSelector('.tk-row.open .tk-det'); await mac.fill('.tk-det textarea[aria-label="메모"]', '첫 문장부터'); await mac.fill('.tk-det .nm', '뉴스레터 첫 단락'); await mac.press('.tk-det .nm', 'Enter')
  const ren = await until(() => /- \[ \] 뉴스레터 첫 단락: 첫 문장부터 — 약 25분/.test(md(N))); const still = await until(async () => (await mac.inputValue('.tk-row.open .nm')) === '뉴스레터 첫 단락'); await shot(mac, '07_맥-펼쳐-고치기')
  await mac.fill('.tk-det input[aria-label="마감 고르기"]', at0(5)); const due = await until(() => line(N, '첫 단락').includes(`📅 ${at0(5)}`))
  await mac.click('.tk-det .stp button >> nth=1'); const len = await until(() => /약 30분|약 40분/.test(line(N, '첫 단락')))
  await mac.click('.tk-det .rw:has-text("폴더") .btn'); await mac.fill('.td-fold input', '독서'); await mac.press('.td-fold input', 'Enter'); const moved = await until(() => md(B).includes('뉴스레터 첫 단락') && !md(N).includes('뉴스레터 첫 단락')); const open1 = await until(async () => !!(await mac.$('.tk-row.open')))
  await mac.click('.tk-det .tk-ds .btn:has-text("오늘")'); const day = await until(() => line(B, '첫 단락').includes(`⏳ ${today}`)); await mac.keyboard.press('Escape')
  // 봇이 파일을 고치면 화면이 따라온다
  writeFileSync(join(root, B, 'todo.md'), md(B).replace('책 2장 읽고 메모', '책 3장 읽고 메모')); await nav('today').click(); const follow = await until(async () => (await rows()).includes('책 3장 읽고 메모'), 40)
  check('펼쳐 고치기', { ren, still, due, len, moved, open1, day, follow, ok: !!ren && !!still && !!due && !!len && !!moved && !!open1 && !!day && !!follow })
})
await step('끌어서 시간 잡기', async () => {
  await nav('today').click(); if (sat) { await mac.click('.tk-th .ib[aria-label="다음 주"]'); await until(() => mac.$(`.tg-col[data-day="${other}"] .blk`)); await wait(300) }   // 그 주의 일이 와야 «종일» 줄 높이가 굳는다
  const oi = new Date(`${other}T12:00`).getDay(), b = await spot(oi, 16), a = await mid(row('참가자 명단').locator('.b')); const gh = await drag(a, b, async () => { const g = (await txt(mac, '.td-grid .gh')).join(); await shot(mac, '08_맥-끄는-중'); return g })
  const put = await until(() => line(L, '참가자 명단').includes(`⏳ ${other} <!-- at:16:00 -->`)); const g = await until(() => evOf('참가자 명단 확인')?.start.dateTime === iso(other, 960), 40); await shot(mac, '09_맥-다른-날에-놓음')
  // 칸을 목록으로 끌면 시각이 빠지고 구글에서도 빠진다
  await blk('참가자 명단').waitFor(); const c = await mid(blk('참가자 명단')), l = await mid(mac.locator('.tk-sc')); const lit = await drag(c, { x: l.x, y: l.y + 120 }, async () => !!(await mac.$('.tk-list.drop'))); const off = await until(() => line(L, '참가자 명단') && !/at:/.test(line(L, '참가자 명단'))); const gone = await until(() => !evOf('참가자 명단 확인'), 40)
  await mac.click('.toast button:has-text("되돌리기")'); const back = await until(() => /at:16:00/.test(line(L, '참가자 명단')))
  // 왼쪽 목록에 놓기 — 언젠가로, 다른 폴더로
  await nav('inbox').click(); await drag(await mid(row('도메인 갱신').locator('.b')), await mid(nav('someday'))); const some = await until(() => /도메인 갱신 알아보기 <!-- someday -->/.test(md(I)))
  await nav(id[L]).click(); await drag(await mid(row('실습 파일').locator('.b')), await mid(nav(id[J]))); const fold = await until(() => md(J).includes('실습 파일 압축하기') && !md(L).includes('실습 파일 압축하기'))
  if (sat) { await mac.click('.tk-th .btn:has-text("오늘")'); await until(() => mac.$(`.tg-col[data-day="${today}"]`)) }
  check('끌어서 시간 잡기', { gh, put, g, lit, off, gone, back, some, fold, ok: /16:00/.test(gh) && !!put && !!g && lit && !!off && !!gone && !!back && !!some && !!fold })
})
await step('주 옮기기 · 하루', async () => {
  const col = () => txt(mac, '.tg-h button b'); const a = await col(); await mac.click('.tk-th .ib[aria-label="다음 주"]'); const b = await until(async () => { const x = await col(); return x.join() !== a.join() ? x : null }); await mac.click('.tk-th .btn:has-text("오늘")'); await until(async () => (await col()).join() === a.join())
  await mac.click('.tk-th .seg button:has-text("하루")'); const one = await until(async () => (await mac.locator('.tg-col').count()) === 1); await wait(200); await shot(mac, '10_맥-하루'); await mac.click('.tk-th .seg button:has-text("한 주")'); const seven = await until(async () => (await mac.locator('.tg-col').count()) === 7)
  check('주 옮기기 · 하루', { a, b, one, seven, ok: a.length === 7 && b?.length === 7 && !!one && !!seven })
})
await step('밀린 일', async () => {
  await nav('today').click(); await mac.click('.tk-lb .btn'); await mac.waitForSelector('.tk-re'); await shot(mac, '11_맥-밀린-일'); const first = (await txt(mac, '.tk-re b')).join(); await mac.click('.tk-re .btn:has-text("오늘")'); const t1 = await until(() => line(J, '회의록 보내기').includes(`⏳ ${today}`))
  const second = await until(async () => { const x = (await txt(mac, '.tk-re b')).join(); return x !== first ? x : null }); await mac.click('.tk-re .btn:has-text("언젠가")'); const t2 = await until(() => /계약서 읽기 <!-- someday -->/.test(md(J))); const end = await until(async () => /다 정했어요/.test((await txt(mac, '.tk-re')).join())); await mac.keyboard.press('Escape'); const bar = await until(async () => !(await mac.$('.tk-lb')) && !(await mac.$('.tk-nav .late')))
  check('밀린 일', { first, second, t1, t2, end, bar, ok: first === '회의록 보내기' && second === '계약서 읽기' && !!t1 && !!t2 && !!end && !!bar })
})
await step('찾기 · 제안 · 지우기', async () => {
  await mac.fill('.tk-rail .tk-find input', '리허설'); const hit = await until(async () => (await rows()).join() === '리허설 한 번 돌리기'); await mac.press('.tk-rail .tk-find input', 'Escape')
  await nav('inbox').click(); await row('설문 링크').locator('.btn:has-text("넣기")').click(); const acc = await until(() => /- \[ \] 설문 링크 만들기: 지난 강의 때 빠졌던 일 — 약 10분( <!-- bot -->)?$/m.test(md(L)))
  await row('읽을 글').locator('.n').click(); await mac.click('.tk-det .btn:has-text("지우기")'); const del = await until(() => !md(I).includes('읽을 글')); await mac.click('.toast button:has-text("되돌리기")'); const back = await until(() => md(I).includes('읽을 글 — 시간 쓰는 법'))
  await row('겨울 코트').locator('.chk').click(); await until(() => /- \[x\] 겨울 코트/.test(md(I))); await nav('done').click(); const fin = await until(async () => { const r = await rows(); return r.some((x) => /겨울 코트/.test(x)) && r.some((x) => /표지 바꾸기/.test(x)) && r.some((x) => /커리큘럼/.test(x)) }); await shot(mac, '12_맥-완료한-일')
  await mac.keyboard.press('Meta+BracketLeft'); const hist = await until(async () => /\bon\b/.test(await nav('inbox').getAttribute('class'))); await mac.click('.tk-bots'); const bots = await until(async () => !!(await mac.$('.side.left .numrow')) && !(await mac.$('.col.tkpage')))
  check('찾기 · 제안 · 지우기', { hit, acc, del, back, fin, hist, bots, errs, ok: !!hit && !!acc && !!del && !!back && !!fin && !!hist && !!bots && !errs.length })
})
await step('맡기기 · 좁은 창', async () => {
  await mac.click('.td-all'); await nav('soon').click(); await row('리허설').locator('.n').click(); await mac.click('.tk-det .btn:has-text("폴더 봇에게 맡기기")'); const give = await until(async () => /리허설/.test(await mac.evaluate(() => document.querySelector('.composer')?.textContent + [...document.querySelectorAll('.composer textarea')].map((x) => x.value).join()))); const bot = await mac.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('bot'))
  await mac.click('.td-all'); await mac.setViewportSize({ width: 780, height: 800 }); await wait(500); await shot(mac, '13_좁은-창'); const v = await mac.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, seg: !!document.querySelector('.tkpage .td-h .seg') })); await mac.click('.tkpage .td-h .seg button:has-text("시간표")'); const grid = await until(async () => !!(await mac.$('.tk-time .td-grid'))); await mac.setViewportSize({ width: 1440, height: 900 })
  check('맡기기 · 좁은 창', { give, bot: bot === id[L], ...v, grid, ok: !!give && bot === id[L] && !v.over && v.seg && !!grid })
})
await step('밝은 화면', async () => { if (!SHOTS) return; const lt = await open({ width: 1440, height: 900 }, false, 'light'); await lt.click('.td-all'); await lt.waitForSelector('.tk-row'); await wait(500); await shot(lt, '14_맥-밝은-화면'); await lt.close() })

// ── 폰 ──
const ph = await open({ width: 390, height: 844 }, true); ph.on('pageerror', (e) => errs.push(e.message))
/** 누를 것이 44px 보다 작은 것 — 시간표 칸은 빼고 센다 */
const small = () => ph.evaluate(() => [...document.querySelectorAll('.tkpage button, .tkpage .hit, .tkpage a, .modal button, .modal input[type=date]')].filter((b) => b.offsetParent && !b.closest('.td-grid, .tg-ad')).map((b) => [b, b.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5).map(([b, r]) => `${b.className || b.tagName}:${Math.round(r.height)}`))
const over = () => ph.evaluate(() => document.documentElement.scrollWidth > innerWidth)
await step('폰 목록', async () => {
  await ph.waitForSelector('.mhome', { timeout: 15000 }); await ph.tap('.ncell.t-day'); await ph.waitForSelector('.col.today'); await wait(300); await ph.tap('.td-h .btn:has-text("모든 할 일")'); await nav('today', ph).waitFor(); await wait(300); await shot(ph, '20_폰-목록'); const s1 = await small(), o1 = await over()
  await nav('today', ph).tap(); await row('책 3장', ph).waitFor(); await wait(300); await shot(ph, '21_폰-오늘'); const s2 = await small(), o2 = await over(); const ev = await txt(ph, '.tk-ev b')
  await row('책 3장', ph).locator('.n').tap(); await ph.waitForSelector('.modal.tk-one .tk-det'); await wait(350); await shot(ph, '22_폰-시트'); const s3 = await small(), o3 = await over(); await ph.tap('.modal.tk-one .tk-ds .btn:has-text("내일")'); const tomorrow = await until(() => line(B, '책 3장').includes(`⏳ ${tom}`)); await ph.tap('.modal.tk-one .mx'); await until(async () => !(await ph.$('.modal.tk-one')))
  await row('설문 링크', ph).waitFor({ timeout: 300 }).catch(() => {}); await ph.tap('.tk-back'); await nav('inbox', ph).tap(); await row('읽을 글', ph).waitFor(); await wait(200); await shot(ph, '23_폰-인박스'); const s4 = await small(); await row('읽을 글', ph).locator('.btn:has-text("오늘")').tap(); const q = await until(() => /읽을 글 — 시간 쓰는 법 ⏳/.test(md(I)))
  check('폰 목록', { s1, s2, s3, s4, ev, over: o1 || o2 || o3, tomorrow, q, ok: !s1.length && !s2.length && !s3.length && !s4.length && !o1 && !o2 && !o3 && ev.join() === '새해 첫날,주간 점검,고객사 미팅,저녁 모임' && !!tomorrow && !!q })
})
await step('폰 적기', async () => {
  await ph.tap('.tk-back'); await nav(id[N], ph).tap(); await ph.tap('.tk-fab'); await ph.waitForSelector('.tk-new input'); await ph.fill('.tk-new input', '구독자 답장 20분'); await wait(250); await shot(ph, '24_폰-적기'); const s = await small(), chips = await txt(ph, '.tk-new .tk-chips > *'); await ph.tap('.tk-new .btn.primary'); const put = await until(() => /- \[ \] 구독자 답장: 약 20분$/m.test(md(N))); const shut = await until(async () => !(await ph.$('.tk-new')))
  check('폰 적기', { s, chips, put, shut, ok: !s.length && chips.join() === '날짜 없음,20분,사업_뉴스레터' && !!put && !!shut })
})
await step('폰 시간표', async () => {
  await ph.tap('.tk-back'); await nav('today', ph).tap(); await ph.tap('.td-h .seg button:has-text("시간표")'); await ph.waitForSelector('.tk-time .td-grid'); await wait(400); await shot(ph, '25_폰-시간표'); const s = await small(), o = await over()
  const v = await ph.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), sc = document.querySelector('.tg-sc'); sc.scrollTop = 1e6; const h = [...document.querySelectorAll('.td-grid .hr')].at(-1); return { last: h.textContent, seen: h.getBoundingClientRect().top <= R('.tg-sc').bottom, tray: Math.round(R('.tabbar.day').top - R('.tk-tray').bottom), wk: document.querySelectorAll('.tk-wk button').length } })
  // 길게 눌러 끌기 — 손가락 사건을 그대로 보낸다
  const cdp = await ph.context().newCDPSession(ph), T1 = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const a = await ph.evaluate(() => { const b = [...document.querySelectorAll('.tk-tray button')].find((x) => /읽을 글/.test(x.textContent)); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + 60, y: r.top + 20 } }), z = await ph.evaluate(() => { const sc = document.querySelector('.tg-sc'), hr = [...document.querySelectorAll('.td-grid .hr')].find((x) => x.textContent === '17:00'); sc.scrollTop += hr.getBoundingClientRect().top - sc.getBoundingClientRect().top - 90; return { x: 200, y: hr.getBoundingClientRect().top + 25 } })   // 놓일 자리는 손가락보다 24px 위다 — 손가락이 가리지 않게
  await T1('touchStart', a.x, a.y); await wait(550); for (let i = 1; i <= 8; i++) { await T1('touchMove', a.x + (z.x - a.x) * i / 8, a.y + (z.y - a.y) * i / 8); await wait(20) } await wait(150); await shot(ph, '26_폰-끄는-중'); const chip = !!(await ph.$('.tg-chip')), gh = ((await txt(ph, '.td-grid .gh')).join().match(/\d\d:\d\d/) ?? ['없음'])[0]; await T1('touchEnd')   // 가장자리에서는 시간표가 저절로 굴러가므로 «보인 자리에 놓이나» 로 잰다
  const put = await until(() => line(I, '읽을 글').includes(`at:${gh}`)); const g = await until(() => evOf('읽을 글 — 시간 쓰는 법')?.start.dateTime === iso(today, Number(gh.slice(0, 2)) * 60 + Number(gh.slice(3))), 40); await wait(300); await shot(ph, '27_폰-놓음')
  await blk('읽을 글', ph).locator('.chk').tap(); const done = await until(() => /- \[x\] 읽을 글/.test(md(I)))
  check('폰 시간표', { s, o, ...v, chip, gh, put, g, done, errs, ok: !s.length && !o && v.last === '24:00' && v.seen && v.wk === 7 && v.tray >= -1 && chip && !!put && !!g && !!done && !errs.length })
})
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PASS · 할 일' : 'FAIL · 할 일'); await br.close(); host.kill(); process.exit(ok ? 0 : 1)
