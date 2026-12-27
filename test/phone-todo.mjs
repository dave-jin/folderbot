// PT · 폰의 할 일 (2026-12-28 Dave «할일 제목이 제대로 안보이거나 … 뒤로가기(인박스)를 눌렀을때 플래너가 아닌 폴더 위치로 가는 등» · «상세만 닫기» · «셋 다 이어서»)
//      승인 시안 `03_디자인/2026-12-28_폰-할일-다시-그리기-시안` · 기획 `01_기획/2026-12-28_기획_폰-할일-다시-그리기.md`
// ① 돌아오기 — 상세의 왼쪽 끝 쓸기는 상세만 닫는다(그 아래에서는 폴더 목록) · 첨부 문서와 맡긴 대화에서 ‹ 를 누르면 떠난 화면 · 보던 자리 · 열려 있던 할 일로
// ② 이름 — 두 줄까지 폭을 다 쓴다 · 쓸기 오른쪽은 오늘로, 왼쪽은 날짜 창 · 설정에서 바꾼 대로
// ③ 오늘 — 첫 화면에 지금 할 일과 단추 둘 · 고른 일이 없으면 세 건을 권한다
// ④ 계획 — 정리할 일이 맨 위, 폴더는 접힌 채로 · 적는 창은 적은 뒤에도 그대로
// ⑤ 하나씩 정리 — 고르면 다음 것 · 되돌리기 · 맡기고 돌아오면 다음 건부터
// ⑥ 상세 — 앞뒤 화살표 · 네 칸 · 다른 것은 펴면 · 단추 하나로 맡기기
// ⑦ 폭 320 · 360 · 390 · 430 에서 옆으로 안 넘치고 누를 것이 44px 이상
// ⑧ 맥 — 「계획」 목록 칸의 이름도 두 줄까지, 오늘 칸은 한 줄 그대로
// 고치기 전 판(main de6e668)에서는 ①부터 빨갛다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-')
const L = '1. Projects/강의_겨울특강', N = '2. Area/사업_뉴스레터', H = '2. Area/개인_집안일'
for (const d of ['0. Inbox', L, N, H, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'), ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, T = new Date(), day = (n) => ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + n))
for (const d of [L, N, H]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
const todo = (d, l) => writeFileSync(join(root, d, 'todo.md'), `# todo\n\n## 할 일\n${l.map((x) => `- [ ] ${x}`).join('\n')}\n\n## 완료\n`)
const LONG = '겨울특강 실습 자료를 수강생 눈높이에 맞게 다시 고치고 예시 화면을 새로 찍기'
todo(L, [`${LONG}: 약 50분 · 첫 행동: 지난 강의 슬라이드 열기 📅 ${day(2)} ⏳ ${day(0)} <!-- t:aaaaaaa1 --> <!-- note:slide-1 -->`, `수강생 질문에 답장 보내기: 약 20분 ⏳ ${day(0)} <!-- at:16:30 -->`, `강의장 답사 날짜를 담당자와 다시 맞추기: 약 10분 ⏳ ${day(-3)}`, '수료증 문구 정하기: 약 15분', '간식 주문처 알아보기'])
todo(N, [`새해 첫 호에 넣을 독자 사례 세 편을 골라서 짧게 소개 글 쓰기: 약 40분 ⏳ ${day(0)}`, `구독자 설문 결과를 표로 정리하기: 약 30분 ⏳ ${day(-1)}`, `발행 예약 확인: 약 5분 ⏳ ${day(3)}`, '지난 호 오탈자 고치기'])
todo(H, ['현관 전구 갈기: 약 10분', ...Array.from({ length: 14 }, (_, i) => `집안일 목록 ${i + 1}번째로 적어 둔 것`)])
mkdirSync(join(root, L, 'todo.assets/notes'), { recursive: true }); writeFileSync(join(root, L, '지난-강의-슬라이드.md'), `# 지난 강의 슬라이드\n\n${'표가 많아 읽기 어렵다.\n\n'.repeat(30)}`)
writeFileSync(join(root, L, 'todo.assets/notes/slide-1.md'), `# ${LONG}\n\n## 내용\n표가 많아 읽기 어렵다. 한 장에 하나씩만 남긴다.\n\n## 첨부\n- [지난-강의-슬라이드.md](<../../지난-강의-슬라이드.md>)\n`)
writeFileSync(join(root, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 겨울 코트 맡기기: 약 15분\n- [ ] 공유기 비밀번호 바꾸기: 약 10분\n- [ ] 안 쓰는 구독 찾아서 해지하고 카드 명세서와 맞춰 보기: 약 20분\n- [ ] 치과 예약하기\n- [ ] 여권 만료일 확인하기\n- [ ] 읽을 글 — 시간 쓰는 법 <!-- someday -->\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: '/nonexistent/gog', FOLDERBOT_CODEX_BIN: '/nonexistent/codex', FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.PT_PORT || 7561), SHOTS = process.env.PT_SHOTS, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const id = {}; for (const d of [L, N, H]) id[d] = (await api('/bots/start', { rel: d })).id
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(150) } return null }
const md = (d) => readFileSync(join(root, d, 'todo.md'), 'utf8'), line = (d, t) => md(d).split('\n').find((l) => l.includes(t)) ?? ''
const out = {}; let ok = true, cur; const errs = []
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const step = async (k, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 4).join(' ') }); await shot(cur, `x-${k.slice(0, 10)}`) } }
const EV = [{ id: 'e1', title: '주간 회의', from: 660, to: 720 }, { id: 'e2', title: '강의 상담', from: 840, to: 900 }].map((e) => ({ ...e, allDay: false }))
/** 브라우저의 시각은 오전 10시 20분에 세운다 — 몇 시에 돌려도 같은 화면. 캘린더 일정 둘은 응답에 얹는다 */
const open = async (vp, mobile, theme = 'dark') => {
  const cx = await br.newContext({ viewport: vp, locale: 'ko-KR', deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) })
  await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme)
  const pg = await cx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(e.message)); await pg.clock.setFixedTime(new Date(T.getFullYear(), T.getMonth(), T.getDate(), 10, 20))
  const add = async (r) => { const v = await r.fetch(); let j; try { j = await v.json() } catch { return r.fulfill({ response: v }) } if (j?.cal) j.cal = { ...j.cal, state: 'ok', events: EV }; return r.fulfill({ response: v, json: j }) }
  await pg.route(/\/api\/(today|tasks)(\?|$)/, (r) => (r.request().method() === 'GET' ? add(r) : r.continue())); await pg.goto(base + '/'); return pg
}
const ph = await open({ width: 390, height: 844 }, true); cur = ph
const row = (t, pg = ph) => pg.locator('.planner .pl-row', { hasText: t }).first(), txt = (sel, pg = ph) => pg.$$eval(sel, (l) => l.filter((x) => x.offsetParent !== null || x.closest('.shw, .pt-tidy, .tkd')).map((x) => x.textContent)), view = () => ph.getAttribute('.planner', 'data-view').catch(() => null)
const over = (pg = ph) => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)
/** 손가락으로 민다 — 마우스가 아니라 터치로 */
const swipe = async (x0, y, dx, pg = ph) => { const c = await pg.context().newCDPSession(pg), n = 8; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] }); for (let i = 1; i <= n; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / n, y }] }); await wait(16) } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach(); await wait(350) }
/** 알림이 걷힐 때까지 — 목록 아래쪽 줄을 덮고 있는 동안에는 손가락이 알림에 닿는다 */
const quiet = () => ph.locator('.toast').first().waitFor({ state: 'detached', timeout: 12000 }).catch(() => {})
const plan = async () => { await ph.tap('.pl-v button:has-text("계획")'); await ph.waitForSelector('.pl-all') }, tab = async (t) => { await ph.tap(`.pl-v button:has-text("${t}")`); await wait(200) }
const folder = async (t) => { const b = ph.locator('.pl-gh .t', { hasText: t }).first(); await b.scrollIntoViewIfNeeded(); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.tap(); await wait(150) }
await ph.waitForSelector('.mhome', { timeout: 15000 }); await ph.tap('.ncell.t-day'); await ph.waitForSelector('.planner.ph')

await step('오늘 — 첫 화면', async () => {
  await ph.waitForSelector('.pt-now'); await wait(300); await shot(ph, '01_오늘')
  const v = await ph.evaluate(() => { const c = document.querySelector('.pt-now'), b = [...c.querySelectorAll('.a .btn')].map((e) => ({ t: e.textContent, y: e.getBoundingClientRect().bottom })), add = document.querySelector('.pt-add').getBoundingClientRect().top; return { name: c.querySelector('.n').textContent, b, add, word: document.querySelector('.pt-day .w').textContent, i: document.querySelectorAll('.pt-day .ln i').length } }), rest = await txt('[data-g="t-loose"] .n'), lines = await txt('.pt-ls .pt-l .el')
  await ph.tap('.pt-now .a .btn:has-text("다음에 하기")'); await wait(200); const next = await ph.textContent('.pt-now .n'); await ph.tap('.pt-now .a .btn:has-text("다음에 하기")'); await wait(100)
  check('오늘 — 첫 화면', { v, rest, lines, next, over: await over(), ok: !!v.name && v.b.map((x) => x.t).join() === '끝냈어요,다음에 하기' && v.b.every((x) => x.y < v.add) && v.i === 3 && v.word === '11시 주간 회의 전까지 40분 비어요' && rest.length === 2 && lines[0] === '밀린 일 하나씩 정하기' && next !== v.name && !(await over()) })
})
await step('계획 — 이름 두 줄', async () => {
  await plan(); await ph.waitForSelector('.pt-sort'); await shot(ph, '02_계획')
  const heads = await txt('.pl-gh .t b'), sort = await ph.textContent('.pt-sort .b'), shut = await ph.$$eval('.pl-gh.fo .t', (l) => l.every((e) => e.getAttribute('aria-expanded') === 'false')), more = await txt('.pt-more')
  const n = await row('안 쓰는 구독').locator('.n').evaluate((e) => ({ h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width, cut: e.scrollHeight > e.clientHeight + 1 }))
  await folder('강의_겨울특강'); const in1 = await row('수료증').count(); await shot(ph, '03_계획-폴더-폄')
  check('계획 — 이름 두 줄', { heads, sort, shut, more, n, in1, over: await over(), ok: heads.slice(0, 3).join() === '밀린 일,인박스,날짜를 정한 일' && /정리할 일 7건/.test(sort) && /인박스 5건, 밀린 일 2건/.test(sort) && shut && more.join() === '2건 더 보기' && n.h === 48 && n.w > 300 && !n.cut && in1 === 1 && !(await over()) })
})
await step('쓸기', async () => {
  const mid = async (t) => { await row(t).scrollIntoViewIfNeeded(); const b = await row(t).boundingBox(); return b.y + b.height / 2 }
  await swipe(120, await mid('겨울 코트'), 190); const right = await until(() => line('', '겨울 코트').includes(`⏳ ${day(0)}`)); await wait(300)
  await swipe(320, await mid('공유기'), -190); await ph.waitForSelector('.sheet .cal'); await shot(ph, '04_날짜-창'); const s = { t: await txt('.sheet .sh-h b'), q: await txt('.sheet .q button > span:first-child'), cal: await ph.locator('.sheet .cal button').count(), h: await ph.locator('.sheet').evaluate((e) => Math.round(innerHeight - e.getBoundingClientRect().bottom)) }
  await ph.tap('.sheet .q button:has-text("내일")'); const left = await until(() => line('', '공유기').includes(`⏳ ${day(1)}`)), shut = await until(async () => !(await ph.$('.shw')))
  check('쓸기', { right, s, left, shut, ok: !!right && s.t.join() === '언제 할까요?' && s.q.slice(0, 2).join() === '오늘,내일' && s.cal === 21 && s.h === 0 && !!left && !!shut })
})
await step('왼쪽 끝 쓸기', async () => {
  await ph.locator('.pl-sc').evaluate((e) => { e.scrollTop = 160 }); await wait(100); await row('수료증').scrollIntoViewIfNeeded(); const top0 = await ph.locator('.pl-sc').evaluate((e) => e.scrollTop)
  await row('수료증').locator('.b').tap(); await ph.waitForSelector('.tkd.ph'); await wait(300); await swipe(6, 400, 260); const one = { tkd: await ph.$('.tkd') === null, view: await view(), home: !!(await ph.$('.drawer .mhome, .drawer')) , top: await ph.locator('.pl-sc').evaluate((e) => e.scrollTop) }
  // 창이 위에 떠 있으면 창만 닫힌다
  await row('수료증').locator('.b').tap(); await ph.waitForSelector('.tkd.ph'); await wait(200); await ph.tap('.tkd [data-k=day]'); await ph.waitForSelector('.sheet'); await wait(250); await swipe(6, 700, 260); const two = { sheet: await ph.$('.shw') === null, tkd: !!(await ph.$('.tkd')) }; await ph.tap('.tkd .tk-back'); await until(async () => !(await ph.$('.tkd')))
  // 아무것도 안 열려 있으면 줄 위에서 시작해도 폴더 목록이 열린다
  await swipe(6, 400, 260); const three = !!(await until(() => ph.$('.drawer'))); await shot(ph, '05_폴더-목록'); await ph.tap('.ncell.t-day'); await ph.waitForSelector('.planner.ph .pl-v'); await wait(350)
  check('왼쪽 끝 쓸기', { top0, one, two, three, ok: one.tkd && one.view === 'plan' && !one.home && Math.abs(one.top - top0) <= 1 && two.sheet && two.tkd && three })
})
await step('상세', async () => {
  await tab('오늘'); await ph.locator('.pt-now .t').tap(); await ph.waitForSelector('.tkd.ph .cm-content'); await wait(400); await shot(ph, '06_상세')
  const lab = await ph.evaluate(() => document.querySelector('.tkd-lb').getBoundingClientRect().top - document.querySelector('.tkd-1').getBoundingClientRect().bottom), back = await ph.textContent('.tkd .tk-back'), nv = await ph.textContent('.pt-nv > span'), cells = await txt('.tkd .pt-ce small'), mo = await ph.textContent('.pt-mo'), hand = await ph.textContent('.tkd [data-give]'), y0 = await ph.locator('.tkd .cm-content').evaluate((e) => e.getBoundingClientRect().top), name = await ph.inputValue('.tkd .nm')
  await ph.tap('.pt-mo'); const chips = await ph.$$eval('.tkd .tkd-c', (l) => l.map((e) => e.dataset.k)); await ph.tap('.pt-nv [aria-label="다음 할 일"]'); const n2 = await until(async () => { const v = await ph.inputValue('.tkd .nm'); return v !== name && v }), nv2 = await ph.textContent('.pt-nv > span'); await ph.tap('.pt-nv [aria-label="앞의 할 일"]'); const n1 = await until(async () => (await ph.inputValue('.tkd .nm')) === name)
  await ph.tap('.tkd [data-k=len]'); await ph.waitForSelector('.sheet .q'); await ph.tap('.sheet .q button:has-text("45분")'); const len = await until(() => /약 45분/.test(line(L, '겨울특강 실습'))); await wait(250)
  await ph.tap('.tkd .pl-plus'); await ph.waitForSelector('.sheet'); await shot(ph, '07_넣기-창'); const put = await txt('.sheet .sh-b > button'); await ph.locator('.shd').tap({ position: { x: 100, y: 60 } }); await until(async () => !(await ph.$('.shw')))
  await ph.tap('.tkd [aria-label="더 보기"]'); await ph.waitForSelector('.sheet'); await shot(ph, '08_더보기-창'); const more = await txt('.sheet .sh-b > button'); await ph.keyboard.press('Escape'); await until(async () => !(await ph.$('.shw'))); const still = !!(await ph.$('.tkd'))
  check('상세', { lab, back, nv, nv2, cells, mo, hand, y0, n2, n1, chips, len, put, more, still, ok: lab >= 16 && back === '오늘' && nv === '1 / 4' && nv2 === '2 / 4' && cells.join() === '할 날,마감,걸리는 시간,폴더' && mo === '시각, 반복, 섹션, 태그도 정하기' && hand === '강의_겨울특강에 맡기기' && y0 < 560 && !!n2 && !!n1 && chips.join() === 'time,rep,sec,tag' && !!len && put.length === 5 && more.includes('언젠가로') && more.includes('오케스트레이터에게 맡기기') && still })
})
await step('첨부 문서에서 돌아오기', async () => {
  await ph.locator('.tkd-a .o').scrollIntoViewIfNeeded(); await ph.locator('.tkd-a .o').tap(); await ph.waitForSelector('.pt-back'); await wait(400); await shot(ph, '09_첨부-문서'); const away = !(await ph.$('.planner'))
  await ph.tap('.pt-back'); const home = await until(async () => (await view()) === 'today'), tk = await until(async () => /겨울특강 실습/.test(await ph.inputValue('.tkd .nm'))), nv = await ph.textContent('.pt-nv > span').catch(() => ''); await ph.tap('.tkd .tk-back')
  check('첨부 문서에서 돌아오기', { away, home, tk, nv, ok: away && !!home && !!tk && nv === '1 / 4' })
})
await step('맡긴 대화에서 돌아오기', async () => {
  await plan(); await folder('개인_집안일'); await row('집안일 목록 9번째').scrollIntoViewIfNeeded(); await wait(150); const top0 = await ph.locator('.pl-sc').evaluate((e) => e.scrollTop)
  await row('집안일 목록 9번째').locator('.b').tap(); await ph.waitForSelector('.tkd.ph'); await wait(300); await ph.tap('.tkd [data-give]'); const box = await until(async () => (await ph.$$eval('.composer .cin', (l) => l.map((e) => e.textContent).join())).includes('9번째'), 60); await wait(400); await shot(ph, '10_맡긴-대화'); const sent = await ph.locator('.umsg').count(), hd = await ph.evaluate(() => { const a = document.querySelector('.chat-hdr .hb-menu svg').getBoundingClientRect(), b = document.querySelector('.pt-from').getBoundingClientRect(); return { gap: b.left - a.right, glass: getComputedStyle(document.querySelector('.chat-hdr .hb-menu')).backgroundColor !== 'rgba(0, 0, 0, 0)' } })
  await ph.tap('.pt-from'); const home = await until(async () => (await view()) === 'plan'); await wait(300); const top = await ph.locator('.pl-sc').evaluate((e) => e.scrollTop)
  check('맡긴 대화에서 돌아오기', { box, sent, hd, home, top0, top, ok: hd.gap >= 0 && !hd.glass && !!box && !sent && !!home && top0 > 200 && Math.abs(top - top0) < 60 })
})
await step('적기', async () => {
  await ph.locator('.pl-sc').evaluate((e) => { e.scrollTop = 0 }); await ph.tap('.pt-add'); await ph.waitForSelector('.pt-wr input'); const f1 = await ph.evaluate(() => document.activeElement?.matches('.pt-wr input')); await ph.fill('.pt-wr input', '세탁소 들르기'); await ph.tap('.pt-wr [data-ch=next]'); await shot(ph, '11_적기'); const on = await txt('.pt-wr .chs [aria-pressed=true]')
  await ph.tap('.pt-wr .snd'); const put = await until(() => line('', '세탁소').includes(`⏳ ${day(1)}`)); await wait(200); const again = await ph.evaluate(() => ({ v: document.querySelector('.pt-wr input')?.value, f: document.activeElement?.matches('.pt-wr input') }))
  await ph.fill('.pt-wr input', '발행일 정하기'); await ph.tap('.pt-wr [data-ch=folder]'); await ph.waitForSelector('.sheet .td-fold, .sheet .sh-b.td-fold'); await ph.locator('.sh-b.td-fold button', { hasText: '사업_뉴스레터' }).tap(); await wait(200); const f2 = await ph.evaluate(() => document.activeElement?.matches('.pt-wr input')); await ph.tap('.pt-wr .snd'); const to = await until(() => line(N, '발행일 정하기'))
  await ph.locator('.shd').tap({ position: { x: 100, y: 60 } }); await until(async () => !(await ph.$('.shw')))
  check('적기', { f1, on, put, again, f2, to, ok: f1 && on.join() === '내일' && !!put && again.v === '' && again.f && f2 && !!to })
})
await step('하나씩 정리', async () => {
  await quiet(); const n0 = Number(/(\d+)건/.exec(await ph.textContent('.pt-sort b'))[1]); await ph.tap('[data-tidy]'); await ph.waitForSelector('.pt-tidy'); await wait(300); await shot(ph, '12_하나씩')
  const c = () => ph.textContent('.pt-tidy .hd .c').catch(() => ''), h = () => ph.textContent('.pt-tidy h2'), b = async (t) => { await ph.locator('.pt-tidy .btn', { hasText: t }).first().tap(); await wait(450) }
  const first = [await c(), await h(), await ph.textContent('.pt-tidy .cd p')]; await b('내일'); const d1 = await until(() => line(L, '강의장 답사').includes(`⏳ ${day(1)}`)), second = [await c(), await h()]
  await b('되돌리기'); const back = await until(() => line(L, '강의장 답사').includes(`⏳ ${day(-3)}`)), again = [await c(), await h()]; await shot(ph, '13_하나씩-되돌린-뒤'); await b('오늘')
  await b('건너뛰기'); const third = [await c(), await h()]; await b('맡기기'); await ph.waitForSelector('.sheet [data-give-orch]'); await shot(ph, '14_누구에게'); await ph.tap('.sheet [data-give-orch]'); await ph.waitForSelector('.pt-from', { timeout: 12000 }); await wait(300); await ph.tap('.pt-from'); await ph.waitForSelector('.pt-tidy'); await wait(400); const after = [await c(), await h()]
  for (let i = 0; i < 9 && (await c()); i++) await b('언젠가'); await wait(200); await shot(ph, '15_하나씩-끝'); const end = await h(), sums = await txt('.pt-tidy .pt-l'); await ph.locator('.pt-tidy .btn', { hasText: '오늘 할 일 보기' }).tap(); const gone = await until(async () => !(await ph.$('.pt-tidy')) && (await view()) === 'today')
  check('하나씩 정리', { n0, first, d1, second, back, again, third, after, end, sums, gone, ok: first[0] === `1 / ${n0}` && /강의장 답사/.test(first[1]) && /하기로 했던 일이에요/.test(first[2]) && !!d1 && second[0] === `2 / ${n0}` && !!back && again.join() === first.slice(0, 2).join() && third[0] === `3 / ${n0}` && after[0] === `4 / ${n0}` && /건을 정했어요/.test(end) && sums.length >= 3 && !!gone })
})
await step('쓸기 설정', async () => {
  await ph.evaluate(() => { localStorage.setItem('fb:swipe-plan', JSON.stringify({ rightShort: 'someday', rightLong: 'someday' })); window.dispatchEvent(new Event('fb:swipecfg')) }); await plan(); await quiet(); await folder('사업_뉴스레터'); await row('지난 호 오탈자').scrollIntoViewIfNeeded(); const b = await row('지난 호 오탈자').boundingBox(); await swipe(120, b.y + b.height / 2, 190); const some = await until(() => /someday/.test(line(N, '지난 호 오탈자'))); await ph.evaluate(() => { localStorage.removeItem('fb:swipe-plan'); window.dispatchEvent(new Event('fb:swipecfg')) })
  check('쓸기 설정', { some, ok: !!some })
})
await step('폭마다', async () => {
  const r = {}; for (const w of [320, 360, 390, 430]) {
    await ph.setViewportSize({ width: w, height: 780 }); const small = () => ph.evaluate(() => [...document.querySelectorAll('.planner.ph button, .planner.ph label.hit, .planner.ph input:not(.chk), .tkd.ph button, .tkd.ph input:not([hidden]):not(.chk), .shw button, .pt-tidy button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height < 43.5 && !e.closest('.mdtools') }).map((e) => `${e.className}:${(e.getAttribute('aria-label') || e.textContent).slice(0, 12)}:${Math.round(e.getBoundingClientRect().height)}`)), bad = []
    const see = async (k) => { await wait(150); const s = await small(), o = await over(), cut = await ph.evaluate(() => [...document.querySelectorAll('.planner.ph button, .tkd.ph button, .shw button, .pt-tidy button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1) && !e.closest('.chs, .tkd-cs, .mdtools') }).map((e) => e.textContent.slice(0, 12))); if (s.length || o > 0 || cut.length) bad.push({ k, s, o, cut }) }
    await tab('오늘'); await see('오늘'); await ph.tap('.pt-add'); await ph.waitForSelector('.pt-wr'); await see('적기'); await ph.locator('.shd').tap({ position: { x: 60, y: 40 } }); await until(async () => !(await ph.$('.shw'))); await plan(); await see('계획')
    await row('수료증').locator('.b').tap(); await ph.waitForSelector('.tkd.ph'); await wait(200); await see('상세'); await ph.tap('.tkd [data-k=day]'); await ph.waitForSelector('.sheet'); await see('날짜'); if (w === 320) await shot(ph, '16_폭320-날짜'); await ph.keyboard.press('Escape'); await wait(200); if (w === 320) await shot(ph, '17_폭320-상세'); await ph.tap('.tkd .tk-back'); await until(async () => !(await ph.$('.tkd'))); await ph.tap('.pl-two [data-tab=someday]'); await wait(150); await see('언젠가'); await ph.tap('.pl-two [data-tab=all]'); r[w] = bad
  }
  check('폭마다', { r, ok: Object.values(r).every((l) => !l.length) })
})
await step('오늘 — 고른 일이 없을 때', async () => {
  await ph.setViewportSize({ width: 390, height: 844 }); await tab('오늘'); for (let i = 0; i < 12 && (await ph.$('.pt-now .a .btn:has-text("끝냈어요")')); i++) { await ph.tap('.pt-now .a .btn:has-text("끝냈어요")'); await wait(500) }
  await ph.waitForSelector('.pt-now.none'); await quiet(); await shot(ph, '18_오늘-다-했을-때'); const t = await ph.textContent('.pt-now h3'), n = await ph.locator('.pt-now .pk').count(), k = await ph.locator('.pt-now .pk .n').first().textContent(); await ph.locator('.pt-now .pk .btn').first().tap(); const up = await until(async () => (await ph.textContent('.pt-now .n')) === k && !(await ph.$('.pt-now.none')))
  check('오늘 — 고른 일이 없을 때', { t, n, k, up, ok: t === '오늘 할 일을 다 했어요' && n >= 1 && !!up })
})
await step('밝게', async () => { const l = await open({ width: 390, height: 844 }, true, 'light'); cur = l; await l.waitForSelector('.mhome'); await l.tap('.ncell.t-day'); await l.waitForSelector('.pt-now'); await shot(l, '19_밝게-오늘'); await l.tap('.pl-v button:has-text("계획")'); await l.waitForSelector('.pl-all'); await shot(l, '20_밝게-계획'); await l.locator('.pl-row .b').first().tap(); await l.waitForSelector('.tkd.ph'); await wait(300); await shot(l, '21_밝게-상세'); await l.close(); cur = ph; check('밝게', { ok: true }) })
await step('맥 — 목록 칸', async () => {
  const m = await open({ width: 1440, height: 900 }); cur = m; await m.waitForSelector('.planner .td-grid', { timeout: 15000 }); await shot(m, '30_맥-오늘'); await m.click('.pl-v button:has-text("계획")'); await m.waitForSelector('.pl-all .pl-row'); await wait(300); await shot(m, '31_맥-계획')
  const v = await m.evaluate(() => ({ l2: document.querySelectorAll('.pl-all .pl-row').length === document.querySelectorAll('.pl-all .pl-row.l2').length, one: !document.querySelector('.pl-today .pl-row.l2'), sheet: !document.querySelector('.pt-add, .pt-sort, .pt-gh') })); await m.locator('.pl-all .pl-row').first().hover(); await shot(m, '32_맥-계획-올림'); await m.locator('.pl-all .pl-row .b').first().dblclick({ position: { x: 16, y: 8 } }); await m.waitForSelector('.tkd-pop .tkd'); await m.click('.tkd [data-k=day]'); const pop = !!(await until(() => m.$('.menu.pl-dp'))) && !(await m.$('.shw')); await shot(m, '33_맥-상세')
  check('맥 — 목록 칸', { ...v, pop, ok: v.l2 && v.one && v.sheet && pop }); await m.close(); cur = ph
})
check('오류 없음', { errs, ok: !errs.length })
await br.close(); host.kill()
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PHONE-TODO OK' : 'PHONE-TODO FAIL'); process.exit(ok ? 0 : 1)
