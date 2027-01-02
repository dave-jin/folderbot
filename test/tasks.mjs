// PL · 플래너 — 오늘과 계획 (2026-12-26 Dave «전체 할일을 한곳에서 정리하고 매니징 하는 1개의 화면» · 승인 시안 `03_디자인/2026-12-26_플래너-시안`)
//      앞 판은 TS «할 일» 화면(2026-12-25)이었다. 시간표 · 적기 · 끌기 · 밀린 일의 약속은 그대로 옮겨 왔다.
// ① 오늘: 칸에 올리면 체크박스 → 그 자리에서 끝냄 · 되돌리기 · 24시까지 · 바닥까지 꽉 · 간격 단추와 Ctrl+휠 · 아래 끝을 끌어 길이 · 밀린 일 펼침을 기억한다 · 오늘 노트 칸
// ② 계획(맥): 세 칸의 제목이 같은 높이 · 묶음 숫자 = 줄 수 · 오늘 할 일은 왼쪽에 없다 · 왼쪽 폴더 목록은 그대로 · 접은 묶음을 기억한다 · 옛 주소
// ③ 옮기기: [오늘로] · 여러 개 골라 한 번에(오늘 · 날짜 · 폴더 · 언젠가)와 되돌리기 한 번 · 끌어서 오늘 / 시간표 / 폴더 / 언젠가 / 날짜 빼기 → 구글
// ④ 적기(글에서 날·시각·폴더를 읽는다) · 찾기 · 제안 · 완료한 일 · 파일이 바뀌면 따라간다 · 뒤로 가기 · 좁은 창
// ⑤ 폰 390: 오늘 | 계획 한 장씩 · 해 단추 · 고르기 막대 · 누를 것 44px · 길게 눌러 끌기
// 고치기 전 판(main ce3796d)에는 플래너가 없어 ② 부터 빨갛다. `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)); const root = tmp('fb-vault-'), gog = tmp('fb-gog-')
const L = '2. Projects/강의_겨울특강', J = '2. Projects/사업_자문', N = '3. Area/사업_뉴스레터', B = '3. Area/모임_독서', Z = '3. Area/개인_정비', I = ''   // PO · 폴더 없는 일은 볼트 맨 위 todo.md 에 산다
for (const d of ['1. Inbox', L, J, N, B, Z, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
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
/** 계획의 왼쪽 칸 · 오늘 칸의 줄 */
const row = (t, pg = mac) => pg.locator('.pl-all .pl-row', { hasText: t }).first(), trow = (t, pg = mac) => pg.locator('.pl-today .pl-row', { hasText: t }).first(), blk = (t, pg = mac) => pg.locator('.blk[data-kind=t]', { hasText: t }).first(), grp = (k, pg = mac) => pg.locator(`.pl-all [data-g="${k}"]`)
/** 줄은 글이 있는 왼쪽을 누른다 — 가운데는 올렸을 때 뜨는 단추가 덮는다 */
const LEFT = { position: { x: 24, y: 16 } }
/** OT · 자리는 왼쪽의 «오늘» · «모든 일» 이고, «오늘» 안에서 보기 넷(오늘 · 한 주 · 한 달 · 습관)을 고른다 */
const seg = async (t, pg = mac) => { await pg.click(`[data-nav="${t === '모든 일' ? 'all' : 'today'}"]`); if (!['모든 일', '오늘'].includes(t)) await pg.click(`.pl-v button:has-text("${t}")`) }, hash = (pg = mac) => pg.evaluate(() => location.hash)
const line = (d, t) => md(d).split('\n').find((l) => l.includes(t)) ?? ''
const rows = (pg = mac) => txt(pg, '.pl-all .pl-row .n')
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
await step('오늘 — 밀린 일 · 노트 칸', async () => {
  const late = () => mac.locator('.pl-late .t'), n = () => mac.locator('.pl-today [data-g=t-late] .pl-row').count(); const shut = await n(); await late().click(); const open1 = await until(async () => (await n()) === 2); await mac.reload(); await mac.waitForSelector('.pl-late'); await wait(300); const kept = await n()
  const heads = await mac.evaluate(() => [...document.querySelectorAll('.pl-t h2')].map((h) => [h.textContent, Math.round(h.getBoundingClientRect().top)])); const out0 = await late().evaluate((e) => { e.focus(); return 0 }) // eslint-disable-line no-unused-vars
  await mac.click('.pl-note .ib[aria-label="오늘 노트 접기"]'); const row1 = await until(() => mac.$('.pl-today .nt-row')); const gone = !(await mac.$('.pl-note')); await mac.click('.pl-today .nt-row'); const back = await until(() => mac.$('.pl-note')); await late().click(); await until(async () => (await n()) === 0)
  check('오늘 — 밀린 일 · 노트 칸', { shut, open1, kept, heads, row1: !!row1, gone, back: !!back, ok: shut === 0 && !!open1 && kept === 2 && heads.map((h) => h[0]).join() === '시간표,오늘 노트' && new Set(heads.map((h) => h[1])).size === 1 && !!row1 && gone && !!back })
})
await step('계획', async () => {
  const rail = () => mac.evaluate(() => ({ cur: document.querySelector('.curf .brow')?.dataset.id, ids: [...document.querySelectorAll('.side.left .sb-list .brow')].map((b) => b.dataset.id).join(), find: Math.round(document.querySelector('.side.left .lhead').getBoundingClientRect().top) }))
  const r0 = await rail(); await seg('모든 일'); await row('겨울 코트').waitFor(); await wait(400); const r1 = await rail(); await shot(mac, '05_맥-계획')
  const v = await mac.evaluate(() => { const R = (e) => e.getBoundingClientRect(), q = (s) => R(document.querySelector(s)); return { heads: [...document.querySelectorAll('.pl-t h2')].map((h) => [h.textContent, Math.round(R(h).top)]), left: ['.pl-all .pl-t h2', '.pl-all .tk-find', '.pl-all .pl-row .chk', '.pl-all .pl-gh .t'].map((s) => Math.round(q(s).left)), bottom: Math.round(innerHeight - q('.tg-sc').bottom), over: document.documentElement.scrollWidth > innerWidth, groups: [...document.querySelectorAll('.pl-all [data-g]')].map((g) => [g.dataset.g, Number(g.querySelector('.pl-gh .t > span').textContent), g.querySelectorAll('.pl-row').length]), tabs: [...document.querySelectorAll('.pl-two [role=tab]')].map((b) => [b.dataset.tab, Number(b.querySelector('.dd').textContent), b.getAttribute('aria-selected')]), h: Math.round(R(document.querySelector('.pl-all .pl-row')).height), wide: [...document.querySelectorAll('.pl-row')].filter((e) => e.scrollWidth > e.clientWidth + 1).length } })
  const names = await rows(), openN = v.groups.filter(([k]) => k !== 'done'), shutN = v.groups.filter(([k]) => k === 'done')
  check('계획', { r0, r1, ...v, names, ok: JSON.stringify(r0) === JSON.stringify(r1) && v.heads.map((h) => h[0]).join() === '오늘,시간표,할 일,언젠가' && v.tabs.map((x) => `${x[0]}:${x[2]}`).join() === 'all:true,someday:false' && v.tabs[1][1] === 1 && !v.groups.some(([k]) => k === 'someday') && new Set(v.heads.slice(0, 2).map((h) => h[1])).size === 1 && new Set(v.heads.slice(2).map((h) => h[1])).size === 1 && Math.max(...v.left) - Math.min(...v.left) <= 1 && v.bottom <= 8 && !v.over && !v.wide && v.h === 52 && openN.every(([, a, b]) => a === b) && shutN.length === 1 && shutN.every(([, a, b]) => a > 0 && b === 0) && v.groups.map((g) => g[0]).slice(0, 3).join() === 'inbox,late,dated' && !names.some((t) => /참가자 명단|책 2장|견적서|강의 슬라이드/.test(t)) })
})
await step('접힘 기억 · 옛 주소', async () => {
  const has = (k) => grp(k).locator('.pl-row').count(); await grp('inbox').locator('.pl-gh .t').click(); await grp('done').locator('.pl-gh .t').click(); await until(async () => !(await has('inbox')) && (await has('done')) > 0); await mac.reload(); await grp('inbox').waitFor(); await wait(300); const kept = [await has('inbox'), Math.min(1, await has('done'))]
  await mac.click('.pl-lb .btn'); const all = await until(async () => !(await has(`f:${id[L]}`)) && !(await has(`f:${id[N]}`))); await mac.click('.pl-lb .btn'); const open1 = await until(async () => (await has(`f:${id[L]}`)) === 1); await grp('inbox').locator('.pl-gh .t').click(); await grp('done').locator('.pl-gh .t').click()
  // 옛 «할 일» 주소 — 목록 이름과 폴더 id 가 그 묶음을 펴서 연다
  const old = {}; for (const [k, g] of [['someday', `s:${id[N]}`], ['done', 'done'], ['any', 'inbox'], [id[N], `f:${id[N]}`]]) { await mac.goto(`${base}/#bot=${id[L]}&todo=${k}`); old[k] = !!(await until(async () => (await has(g)) > 0 && (await mac.getAttribute('.planner', 'data-view')) === 'plan')) }
  await mac.goto(`${base}/#bot=${id[L]}&todo=today`); old.today = !!(await until(async () => (await mac.getAttribute('.planner', 'data-view')) === 'today')); await seg('모든 일'); if (await has('done')) await grp('done').locator('.pl-gh .t').click()
  check('접힘 기억 · 옛 주소', { kept, all, open1, old, ok: kept.join() === '0,1' && !!all && !!open1 && Object.values(old).every(Boolean) })
})
await step('언젠가', async () => {
  // SD · 줄의 [언젠가] → 할 일에서 빠지고 탭 숫자가 는다 → 되돌리기 · 탭으로 가면 인박스와 폴더로 나뉜다 → [할 일로] · 여러 개 · 다른 탭에 놓기 · 뒤로
  const cnt = () => mac.evaluate(() => [...document.querySelectorAll('.pl-two .dd')].map((e) => Number(e.textContent))), tab = (k) => mac.click(`.pl-two [data-tab=${k}]`), off = async () => until(() => !/someday/.test(line(L, '실습 파일')) && !/someday/.test(line(I, '겨울 코트')), 40)
  const n0 = await cnt(); await row('실습 파일').hover(); const q = await row('실습 파일').locator('.pl-q .btn').evaluateAll((l) => l.map((b) => b.textContent || b.title)); await row('실습 파일').locator('.pl-q .btn:has-text("언젠가")').click(); const put = await until(() => /<!-- someday -->/.test(line(L, '실습 파일'))); const gone = await until(async () => !(await row('실습 파일').count())), n1 = await cnt()
  await mac.click('.toast button:has-text("되돌리기")'); const undo = await off(); await row('실습 파일').waitFor(); await row('실습 파일').hover(); await row('실습 파일').locator('.pl-q .btn:has-text("언젠가")').click(); await until(async () => !(await row('실습 파일').count()))
  await tab('someday'); const g = await until(async () => { const l = await mac.evaluate(() => [...document.querySelectorAll('.pl-all [data-g]')].map((e) => [e.dataset.g, e.querySelectorAll('.pl-row').length])); return l.length === 2 ? l : null }), hash = await mac.evaluate(() => location.hash); await row('실습 파일').hover(); const q2 = await row('실습 파일').locator('.pl-q .btn').evaluateAll((l) => l.map((b) => b.textContent || b.title)); await shot(mac, '05b_맥-언젠가')
  // 폴더 묶음의 이름을 눌러도 접히기만 한다 · 새로 읽어도 탭이 그대로다 · 찾기는 탭과 상관없이 모든 할 일에서
  await mac.reload(); await row('실습 파일').waitFor(); const kept = await mac.getAttribute('.pl-two [data-tab=someday]', 'aria-selected'); await mac.fill('.pl-all .tk-find input', '겨울 코트'); const found = await until(async () => (await rows()).join() === '겨울 코트 맡기기'); await mac.press('.pl-all .tk-find input', 'Escape'); await row('실습 파일').waitFor()
  await row('실습 파일').hover(); await row('실습 파일').locator('.pl-q .btn:has-text("할 일로")').click(); const out = await off(), said = await until(async () => { const v = (await txt(mac, '.toast')).join(); return /꺼냈어요/.test(v) ? v : null }); await until(async () => !(await row('실습 파일').count()))
  await mac.goBack(); const back = await until(async () => (await mac.getAttribute('.pl-two [data-tab=all]', 'aria-selected')) === 'true')
  await row('겨울 코트').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('실습 파일').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await mac.click('.pl-bar .btn:has-text("언젠가")'); const two = await until(() => [line(I, '겨울 코트'), line(L, '실습 파일')].every((l) => /someday/.test(l))); await tab('someday'); await row('겨울 코트').waitFor(); await row('겨울 코트').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('실습 파일').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); const bar = await txt(mac, '.pl-bar .btn'); await mac.click('.pl-bar .btn:has-text("할 일로")'); const two0 = await off()
  // 언젠가 탭의 줄을 «할 일» 이름에 놓으면 꺼내진다
  const read = await until(() => row('구독자 설문').count()); await drag(await mid(row('구독자 설문').locator('.b')), await mid(mac.locator('.pl-two [data-tab=all]'))); const dropOut = await until(() => !/someday/.test(line(N, '구독자 설문'))); const none = await until(async () => /미뤄 둔 일이 없어요/.test((await txt(mac, '.pl-all .td-none')).join())), zero = (await cnt())[1]; await shot(mac, '05c_맥-언젠가-없음')
  await tab('all'); await row('구독자 설문').waitFor(); await drag(await mid(row('구독자 설문').locator('.b')), await mid(mac.locator('.pl-two [data-tab=someday]'))); const dropIn = await until(() => /someday/.test(line(N, '구독자 설문'))); await until(async () => !(await row('구독자 설문').count()))
  check('언젠가', { n0, n1, q, put, gone, undo, g, hash, q2, kept, found, out, said, back, two, bar, two0, read, dropOut, none, zero, dropIn, ok: q.join() === '오늘로,언젠가,프로젝트로 넘기기' && !!put && !!gone && n1[0] === n0[0] - 1 && n1[1] === n0[1] + 1 && !!undo && JSON.stringify(g) === JSON.stringify([[`s:${id[L]}`, 1], [`s:${id[N]}`, 1]]) && /todo=someday/.test(hash) && q2.join() === '할 일로,오늘로' && kept === 'true' && !!found && !!out && /할 일로 꺼냈어요/.test(said) && !!back && !!two && bar.includes('할 일로') && !bar.includes('언젠가') && !!two0 && !!dropOut && !!none && zero === 0 && !!dropIn })
})
await step('오늘로 · 여러 개', async () => {
  await row('실습 파일').hover(); await row('실습 파일').locator('.pl-q .btn:has-text("오늘로")').click(); const one = await until(() => line(L, '실습 파일').includes(`⏳ ${today}`)); const here = await until(async () => (await trow('실습 파일').count()) === 1 && !(await row('실습 파일').count())); await mac.click('.toast button:has-text("되돌리기")'); const back = await until(() => !/⏳/.test(line(L, '실습 파일')))
  await row('실습 파일').waitFor(); await row('겨울 코트').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('실습 파일').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('뉴스레터 첫').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); const n = (await txt(mac, '.pl-bar .c')).join(); await shot(mac, '06_맥-여러-개')
  const all = (re) => [line(I, '겨울 코트'), line(L, '실습 파일'), line(N, '뉴스레터 첫')].every((l) => re.test(l)); await mac.click('.pl-bar .btn.primary'); const t3 = await until(() => all(new RegExp(`⏳ ${today}`))); const shut = await until(async () => !(await mac.$('.pl-bar')))
  await mac.click('.toast button:has-text("되돌리기")'); const back3 = await until(() => all(/^(?!.*⏳)/), 40); await row('실습 파일').waitFor()
  await row('겨울 코트').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('뉴스레터 첫').locator('.b').click({ ...LEFT, modifiers: ['Shift'] }); const range = await mac.locator('.pl-all .pl-row.on').count(); await mac.keyboard.press('Escape'); const esc = await until(async () => !(await mac.$('.pl-bar')))
  // 날짜 · 폴더 — 고른 것만 바뀐다
  const two = async () => { await row('겨울 코트').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('실습 파일').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }) }
  await two(); await mac.click('.pl-bar .btn:has-text("날짜")'); await mac.click('.pl-dp button:has-text("내일")'); const dt = await until(() => [line(I, '겨울 코트'), line(L, '실습 파일')].every((l) => l.includes(`⏳ ${tom}`))); await mac.click('.toast button:has-text("되돌리기")'); await until(() => all(/^(?!.*⏳)/), 40); await row('실습 파일').waitFor()
  await two(); await mac.click('.pl-bar .btn:has-text("프로젝트")'); await mac.fill('.td-fold input', '정비'); await mac.press('.td-fold input', 'Enter'); const fd = await until(() => md(Z).includes('겨울 코트') && md(Z).includes('실습 파일') && !md(L).includes('실습 파일 압축') && !md(I).includes('겨울 코트')); await mac.click('.toast button:has-text("되돌리기")'); const fb = await until(() => md(I).includes('겨울 코트') && md(L).includes('실습 파일 압축') && !md(Z).includes('겨울 코트') && !md(Z).includes('실습 파일'), 40)
  check('오늘로 · 여러 개', { one, here, back, n, t3, shut, back3, range, esc, dt, fd, fb, ok: !!one && !!here && !!back && n === '3개 고름' && !!t3 && !!shut && !!back3 && range > 2 && !!esc && !!dt && !!fd && !!fb })
})
await step('적기', async () => {
  // OT · 적는 칸은 하나다 — 어디서든 ⌘K. Enter 는 담기
  const C = '[data-capture] textarea', cap = async (t) => { await mac.evaluate(() => document.activeElement?.blur()); await mac.keyboard.press('Meta+k'); await mac.fill(C, t) }
  await cap('내일 3시 견적서 보내기 30분 #자문'); await wait(150); const chips = [...await txt(mac, '.cpt-r'), ...await txt(mac, '.cpt-c [aria-pressed=true]')]; await shot(mac, '07_맥-적기'); await mac.press(C, 'Enter')
  const put = await until(() => new RegExp(`- \\[ \\] 견적서 보내기: 약 30분 ⏳ ${tom} <!-- at:15:00 -->`).test(md(J))); const g = await until(() => evOf('견적서 보내기')?.start.dateTime === iso(tom, 900), 40)
  await cap('필터 갈기 #정비'); await mac.click('[data-ch="today"]'); await mac.press(C, 'Enter'); const plain = await until(() => new RegExp(`- \\[ \\] 필터 갈기 ⏳ ${today}`).test(md(Z)))
  await cap('도메인 갱신 알아보기'); await mac.click('[data-capture] [data-cap-add]'); const none = await until(() => /- \[ \] 도메인 갱신 알아보기$/m.test(md(I)))
  // 이미 있는 일이면 아래에 뜬다 — 새로 적지 않고 그리로 간다
  await cap('구독자'); const hit = await until(() => mac.$('.cpt-h [data-hit^="t-"]')); await mac.keyboard.press('Escape'); await until(async () => !(await mac.$('[data-capture]')))
  check('적기', { chips, put, g, plain, none, hit: !!hit, ok: chips.join('|') === '글에서 읽었어요: 15:00, 30분|사업_자문|내일' && !!put && !!g && !!plain && !!none && !!hit })
})
await step('끌어 옮기기', async () => {
  // 모든 할 일 → 오늘 칸 → 시간표 → 오늘 칸(시각 빠짐) → 왼쪽(날짜 빠짐) → 폴더 묶음 → «언젠가» 탭 이름
  const body = async (s) => { const r = await mac.locator(s).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height - 160 } }
  await drag(await mid(row('겨울 코트').locator('.b')), await body('.pl-today')); const day = await until(() => line(I, '겨울 코트').includes(`⏳ ${today}`)); await trow('겨울 코트').waitFor()
  const b = await spot(0, 16), gh = await drag(await mid(trow('겨울 코트').locator('.b')), b, async () => { const g = (await txt(mac, '.td-grid .gh')).join(); await shot(mac, '08_맥-끄는-중'); return g }); const put = await until(() => line(I, '겨울 코트').includes('at:16:00')); const g = await until(() => evOf('겨울 코트 맡기기')?.start.dateTime === iso(today, 960), 40)
  await blk('겨울 코트').waitFor(); const lit = await drag(await mid(blk('겨울 코트')), await body('.pl-today'), async () => !!(await mac.$('.pl-today.drop'))); const off = await until(() => line(I, '겨울 코트') && !/at:/.test(line(I, '겨울 코트'))); const gone = await until(() => !evOf('겨울 코트 맡기기'), 40)
  await trow('겨울 코트').waitFor(); await drag(await mid(trow('겨울 코트').locator('.b')), await body('.pl-all')); const undated = await until(() => !/⏳/.test(line(I, '겨울 코트'))); await row('겨울 코트').waitFor()
  await drag(await mid(row('도메인 갱신').locator('.b')), await mid(grp(`f:${id[N]}`).locator('.pl-gh'))); const fold = await until(() => md(N).includes('도메인 갱신') && !md(I).includes('도메인 갱신')); await row('도메인 갱신').waitFor(); await drag(await mid(row('도메인 갱신').locator('.b')), await mid(mac.locator('.pl-two [data-tab=someday]'))); const some = await until(() => /도메인 갱신 알아보기 <!-- someday -->/.test(md(N)))
  // 여러 개를 함께 끌면 시간표에 차례로 선다
  await row('겨울 코트').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await row('실습 파일').locator('.b').click({ ...LEFT, modifiers: ['Meta'] }); await drag(await mid(row('겨울 코트').locator('.b')), await spot(0, 20)); const both = await until(() => /at:20:00/.test(line(I, '겨울 코트')) && /at:20:15/.test(line(L, '실습 파일'))); await mac.click('.toast button:has-text("되돌리기")'); const both0 = await until(() => !/⏳/.test(line(I, '겨울 코트')) && !/⏳/.test(line(L, '실습 파일')), 40)
  check('끌어 옮기기', { day, gh, put, g, lit, off, gone, undated, fold, some, both, both0, ok: !!day && /16:00/.test(gh) && !!put && !!g && lit && !!off && !!gone && !!undated && !!fold && !!some && !!both && !!both0 })
})
await step('다른 날 · 한 주', async () => {
  await seg('모든 일'); await row('실습 파일').waitFor(); await seg('한 주'); const seven = await until(async () => (await mac.locator('.tg-col').count()) === 7); if (sat) await mac.click('.tk-th .ib[aria-label="다음 주"]'); await until(() => mac.$(`.tg-col[data-day="${other}"] .blk`)); await wait(300)   // 그 주의 일이 와야 «종일» 줄 높이가 굳고, 열리자마자 «지금» 자리로 한 번 맞추는 것도 끝난다(자정 직후에 갈렸다)
  await drag(await mid(mac.locator('.pl-un .pl-row', { hasText: '실습 파일' }).first().locator('.b')), await spot(new Date(`${other}T12:00`).getDay(), 16)); const put = await until(() => line(L, '실습 파일').includes(`⏳ ${other} <!-- at:16:00 -->`)); const g = await until(() => evOf('실습 파일 압축하기')?.start.dateTime === iso(other, 960), 40); await shot(mac, '09_맥-한-주')
  const col = () => txt(mac, '.tg-h button b'); if (sat) { await mac.click('.tk-th .btn:has-text("오늘")'); await until(() => mac.$(`.tg-col[data-day="${today}"]`)) } const a = await col(); await mac.click('.tk-th .ib[aria-label="다음 주"]'); const b = await until(async () => { const x = await col(); return x.join() !== a.join() ? x : null }); await mac.click('.tk-th .btn:has-text("오늘")'); await until(async () => (await col()).join() === a.join())
  await seg('오늘'); const one = await until(async () => (await mac.locator('.tg-col').count()) === 1)
  await seg('한 주'); await until(async () => (await mac.locator('.tg-col').count()) === 7); if (sat) await mac.click('.tk-th .ib[aria-label="다음 주"]'); await blk('실습 파일').waitFor(); await wait(300); const ub = await mac.locator('.pl-un').boundingBox(); await drag(await mid(blk('실습 파일')), { x: ub.x + ub.width / 2, y: ub.y + ub.height - 120 }); const off = await until(() => !/⏳/.test(line(L, '실습 파일'))); await seg('오늘')   // 왼쪽 목록에 도로 놓으면 날짜가 빠진다
  check('다른 날 · 한 주', { off, seven, put, g, a, b, one, ok: !!off && !!seven && !!put && !!g && a.length === 7 && b?.length === 7 && !!one })
})
await step('밀린 일', async () => {
  await seg('모든 일'); await grp('late').locator('.btn:has-text("다시 정하기")').click(); await mac.waitForSelector('.tk-re'); await shot(mac, '11_맥-밀린-일'); const tall = await mac.evaluate(() => { const t = document.querySelector('.toast'); return t ? Math.round(t.getBoundingClientRect().height) : 0 }); if (tall > 60) throw new Error(`되돌리기 알림이 창을 덮는다 · 높이 ${tall}`); const first = (await txt(mac, '.tk-re b')).join(); await mac.click('.tk-re .btn:has-text("오늘")'); const t1 = await until(() => line(J, '회의록 보내기').includes(`⏳ ${today}`))
  const second = await until(async () => { const x = (await txt(mac, '.tk-re b')).join(); return x !== first ? x : null }); await mac.click('.tk-re .btn:has-text("언젠가")'); const t2 = await until(() => /계약서 읽기 <!-- someday -->/.test(md(J))); const end = await until(async () => /다 정했어요/.test((await txt(mac, '.tk-re')).join())); await mac.keyboard.press('Escape'); const bar = await until(async () => !(await grp('late').count()))
  check('밀린 일', { first, second, t1, t2, end, bar, ok: first === '회의록 보내기' && second === '계약서 읽기' && !!t1 && !!t2 && !!end && !!bar })
})
await step('찾기 · 제안 · 완료', async () => {
  const f = '.pl-all .tk-find input'; await mac.fill(f, '리허설'); const hit = await until(async () => (await rows()).join() === '리허설 한 번 돌리기'); await mac.fill(f, '뉴스'); const byFolder = await until(async () => (await rows()).some((t) => /구독자 설문/.test(t)))   // 접힌 묶음도 찾는 동안은 펴진다
  await mac.fill(f, '없는말'); const none = await until(async () => /없어요/.test((await txt(mac, '.pl-all .td-none')).join())); await mac.press(f, 'Escape'); await until(async () => (await rows()).length > 1)
  await seg('오늘'); await mac.locator('.td-it.pr', { hasText: '설문 링크' }).locator('.btn:has-text("넣기")').click(); const acc = await until(() => /- \[ \] 설문 링크 만들기: 지난 강의 때 빠졌던 일 — 약 10분 ⏳ \d{4}-\d\d-\d\d( <!-- bot -->)?$/m.test(md(L)))
  await seg('모든 일'); await row('겨울 코트').hover(); await row('겨울 코트').locator('.chk').click(); await until(() => /- \[x\] 겨울 코트/.test(md(I))); await grp('done').locator('.pl-gh .t').click(); const fin = await until(async () => { const r = await rows(); return r.some((x) => /겨울 코트/.test(x)) && r.some((x) => /표지 바꾸기/.test(x)) && r.some((x) => /커리큘럼/.test(x)) }); await shot(mac, '12_맥-완료한-일'); await grp('done').locator('.pl-gh .t').click()
  writeFileSync(join(root, B, 'todo.md'), md(B).replace('책 2장 읽고 메모', '책 3장 읽고 메모')); const follow = await until(async () => (await trow('책 3장').count()) === 1, 40)   // 봇이 파일을 고치면 화면이 따라온다
  await mac.keyboard.press('Meta+BracketLeft'); const hist = await until(async () => (await mac.getAttribute('.planner', 'data-view')) === 'today'); await mac.click('.side.left .sb-list .brow'); const folder = await until(async () => !(await mac.$('.planner')) && !!(await mac.$('.composer')))
  check('찾기 · 제안 · 완료', { hit, byFolder, none, acc, fin, follow, hist, folder, errs, ok: !!hit && !!byFolder && !!none && !!acc && !!fin && !!follow && !!hist && !!folder && !errs.length })
})
await step('좁은 창', async () => {
  await seg('모든 일'); const v = {}; for (const w of [1100, 1000, 800]) { await mac.setViewportSize({ width: w, height: 800 }); await wait(400); await shot(mac, `13_좁은-창-${w}`); v[w] = await mac.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, heads: [...document.querySelectorAll('.pl-t h2')].map((h) => h.textContent).join(), cut: [...document.querySelectorAll('.pl-h > *, .pl-t > *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'visible').length })) }
  await mac.setViewportSize({ width: 1440, height: 900 }); check('좁은 창', { v, ok: Object.values(v).every((x) => !x.over && /^할 일,언젠가,오늘/.test(x.heads) && !x.cut) })
})
await step('밝은 화면', async () => { if (!SHOTS) return; const lt = await open({ width: 1440, height: 900 }, false, 'light'); await lt.waitForSelector('.planner'); await seg('모든 일', lt); await lt.waitForSelector('.pl-row'); await wait(500); await shot(lt, '14_맥-밝은-화면'); await lt.close() })

// ── 폰 ──
const ph = await open({ width: 390, height: 844 }, true); ph.on('pageerror', (e) => errs.push(e.message))
/** 누를 것이 44px 보다 작은 것 — 시간표 칸은 빼고 센다 */
const small = () => ph.evaluate(() => [...document.querySelectorAll('.planner button, .planner .hit, .planner a, .modal button, .modal input[type=date]')].filter((b) => b.offsetParent && !b.closest('.td-grid, .tg-ad')).map((b) => [b, b.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5).map(([b, r]) => `${b.className || b.tagName}:${b.textContent.slice(0, 8)}:${Math.round(r.height)}`))
const over = () => ph.evaluate(() => document.documentElement.scrollWidth > innerWidth)
const fling = async (l, dx) => { await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(), c = await ph.context().newCDPSession(ph), y = b.y + b.height / 2, x = dx > 0 ? 120 : 320; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 8; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y }] }); await wait(16) } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach() }
/** 폰의 폴더는 접힌 채로 시작한다 */
const openAll = async () => { for (const b of await ph.$$('.pt-gh.fo .t[aria-expanded=false], .pt-more')) await b.tap() }
await step('폰 오늘 · 계획', async () => {
  await ph.waitForSelector('.tabbar', { timeout: 15000 }); await ph.waitForSelector('.pl-today'); await wait(300); await shot(ph, '20_폰-오늘'); const s1 = await small(), o1 = await over()
  await ph.tap('.tabbar [data-tab="all"]'); await ph.waitForSelector('.pt-gh'); await openAll(); await row('읽을 글', ph).waitFor(); await wait(300); await shot(ph, '21_폰-계획'); const s2 = await small(), o2 = await over(); await fling(row('읽을 글', ph), 190); const sun = await until(() => line(I, '읽을 글').includes(`⏳ ${today}`)); await until(async () => !(await row('읽을 글', ph).count()))
  await ph.tap('.pl-ch'); await row('실습 파일', ph).locator('.b').tap(); await row('뉴스레터 첫', ph).locator('.b').tap(); const n = (await txt(ph, '.pl-h.ch b')).join(); await wait(200); await shot(ph, '22_폰-고르기'); const s3 = await small(), o3 = await over(); const seat = await ph.evaluate(() => { const b = document.querySelector('.pl-bar').getBoundingClientRect(), t = document.querySelector('.tabbar')?.getBoundingClientRect(); return t ? Math.round(t.top - b.bottom) : null })
  await ph.tap('.pl-bar .btn:has-text("날짜")'); await ph.tap('.pl-dp button:has-text("내일")'); const tm = await until(() => [line(L, '실습 파일'), line(N, '뉴스레터 첫')].every((l) => l.includes(`⏳ ${tom}`))); const shut = await until(async () => !(await ph.$('.pl-bar')))
  check('폰 오늘 · 계획', { s1, s2, s3, over: o1 || o2 || o3, sun, n, seat, tm, shut, ok: !s1.length && !s2.length && !s3.length && !o1 && !o2 && !o3 && !!sun && n === '2개 고름' && seat !== null && seat >= -1 && !!tm && !!shut })
})
await step('폰 적기', async () => {
  await ph.tap('.pcap'); await ph.fill('[data-capture] textarea', '구독자 답장 20분 #뉴스'); await wait(250); await shot(ph, '24_폰-적기'); const s = await small(), chips = await txt(ph, '.cpt-r, [data-capture] [data-ch=folder]'); await ph.tap('[data-cap-add]'); const put = await until(() => /- \[ \] 구독자 답장: 약 20분$/m.test(md(N)))
  await until(async () => !(await ph.$('[data-capture]'))); check('폰 적기', { s, chips, put, ok: !s.length && /20분/.test(chips.join()) && /사업_뉴스레터/.test(chips.join()) && !!put })
})
await step('폰 시간표', async () => {
  await ph.tap('.tabbar [data-tab="today"]'); await ph.tap('.pt-day'); await ph.waitForSelector('.tk-time .td-grid'); await wait(400); await shot(ph, '25_폰-시간표'); const s = await small(), o = await over()
  const v = await ph.evaluate(() => { const R = (q) => document.querySelector(q).getBoundingClientRect(), sc = document.querySelector('.tg-sc'); sc.scrollTop = 1e6; const h = [...document.querySelectorAll('.td-grid .hr')].at(-1); return { last: h.textContent, seen: h.getBoundingClientRect().top <= R('.tg-sc').bottom, tray: Math.round(R('.tabbar').top - R('.tk-tray').bottom), wk: document.querySelectorAll('.tk-wk button').length } })
  // 길게 눌러 끌기 — 손가락 사건을 그대로 보낸다
  const cdp = await ph.context().newCDPSession(ph), T1 = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const a = await ph.evaluate(() => { const b = [...document.querySelectorAll('.tk-tray button')].find((x) => /읽을 글/.test(x.textContent)); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + 60, y: r.top + 20 } }), z = await ph.evaluate(() => { const sc = document.querySelector('.tg-sc'), hr = [...document.querySelectorAll('.td-grid .hr')].find((x) => x.textContent === '17:00'); sc.scrollTop += hr.getBoundingClientRect().top - sc.getBoundingClientRect().top - 90; return { x: 200, y: hr.getBoundingClientRect().top + 25 } })   // 놓일 자리는 손가락보다 24px 위다 — 손가락이 가리지 않게
  await T1('touchStart', a.x, a.y); await wait(550); for (let i = 1; i <= 8; i++) { await T1('touchMove', a.x + (z.x - a.x) * i / 8, a.y + (z.y - a.y) * i / 8); await wait(20) } await wait(150); await shot(ph, '26_폰-끄는-중'); const chip = !!(await ph.$('.tg-chip')), gh = ((await txt(ph, '.td-grid .gh')).join().match(/\d\d:\d\d/) ?? ['없음'])[0]; await T1('touchEnd')   // 가장자리에서는 시간표가 저절로 굴러가므로 «보인 자리에 놓이나» 로 잰다
  const put = await until(() => line(I, '읽을 글').includes(`at:${gh}`)); const g = await until(() => evOf('읽을 글 — 시간 쓰는 법')?.start.dateTime === iso(today, Number(gh.slice(0, 2)) * 60 + Number(gh.slice(3))), 40); await wait(300); await shot(ph, '27_폰-놓음')
  await blk('읽을 글', ph).locator('.chk').tap(); const done = await until(() => /- \[x\] 읽을 글/.test(md(I)))
  await ph.tap('.pl-wh .btn'); const home = await until(() => ph.$('.pl-today'));
  check('폰 시간표', { s, o, ...v, chip, gh, put, g, done, home: !!home, errs, ok: !!home && !s.length && !o && v.last === '24:00' && v.seen && v.wk === 7 && v.tray >= -1 && chip && !!put && !!g && !!done && !errs.length })
})
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PASS · 플래너' : 'FAIL · 플래너'); await br.close(); host.kill(); process.exit(ok ? 0 : 1)
