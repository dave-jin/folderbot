// PO · 할 일에서 대화로 넘기기 (2026-12-26 «폴더로 넘기기를 클릭하면 기존 세션이 아닌 새 세션에서 실행되어야 해» · OT 2027-01-02 «하나만 보이기» 로 다시 씀)
// ① 넘기기(GD · 12/27): 그 프로젝트의 **새** 대화로 가고 시킬 말이 입력칸에 선다. 보내기 전에는 아무 말도 안 간다 · 고친 글이 간다 · 하던 대화와 입력칸은 그대로 · 두 번 눌러도 하나다
// ② 상태가 목록의 줄에 선다 — 일하는 중 → 끝났어요(그래도 할 일은 열려 있다) · 질문이 오면 «내 답» 묶음과 왼쪽 숫자, 답하면 사라진다
// ③ 프로젝트 없는 일: «대화» 는 아무것도 안 묻고 프로젝트 없는 대화로 · «프로젝트로» 는 골라서 넘긴다
// ④ 프로젝트의 할 일 칸에서 넘기기 · 도는 대화가 있는 일을 끝내면 멈출지 묻는다
// ⑤ 옛 주소(#bot=orch · todo=sess · ss= · today=1)가 새 자리로 간다 · 뒤로 가기
// ⑥ 폰 390: 할 일 → 시킬 말 채우기 · 언젠가로 · 누를 것 44px · 옆으로 안 넘침
// 메뉴 · 적는 칸 · 대화 옮기기 · 제안은 `one-task.mjs`, 왼쪽 칸은 `left-rail.mjs`
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-')
const L = '1. Projects/강의_겨울특강', N = '2. Area/사업_뉴스레터', Z = '2. Area/개인_정비'
for (const d of ['0. Inbox', L, N, Z, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'), T = new Date(), today = `${T.getFullYear()}-${p2(T.getMonth() + 1)}-${p2(T.getDate())}`
for (const d of [L, N, Z]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
const todo = (d, l) => writeFileSync(join(root, d, 'todo.md'), `# todo\n\n## 할 일\n${l.map((x) => `- [ ] ${x}`).join('\n')}\n\n## 완료\n`)
todo(L, [`실습 안내문 다듬기: 약 30분 ⏳ ${today} <!-- note:guide-1 -->`, `느린일 길게 슬라이드 정리: 약 50분 · 첫 행동: 지난 강의 슬라이드 열기 ⏳ ${today} <!-- note:slide-1 -->`, '리허설 날짜 잡기: 약 10분'])
todo(N, [`뉴스레터 첫 문단: 약 25분 ⏳ ${today}`, '구독자 질문 모으기: 약 20분']); todo(Z, ['필터 갈기'])
// GD · 내용 · 링크 · 첨부가 있는 할 일 — 입력칸에는 «☐ 할 일» 칩과 첨부 칩으로 선다
mkdirSync(join(root, L, 'todo.assets/notes'), { recursive: true }); for (const f of ['지난-강의-슬라이드.md', '실습-안내문-초안.md']) writeFileSync(join(root, L, f), '# x\n')
writeFileSync(join(root, L, 'todo.assets/notes/slide-1.md'), '# 느린일 길게 슬라이드 정리\n\n## 내용\n표가 많아 읽기 어렵다. 한 장에 하나씩만 남긴다.\n\n## 링크\n- [강의 신청 페이지](https://example.com/winter)\n\n## 첨부\n- [지난-강의-슬라이드.md](<../../지난-강의-슬라이드.md>)\n')
writeFileSync(join(root, L, 'todo.assets/notes/guide-1.md'), '# 실습 안내문 다듬기\n\n## 첨부\n- [실습-안내문-초안.md](<../../실습-안내문-초안.md>)\n')
writeFileSync(join(root, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 겨울 코트 맡기기: 약 15분\n- [ ] 공유기 비밀번호 바꾸기: 약 10분\n- [ ] 안 쓰는 구독 찾기: 약 20분\n- [ ] 읽을 글 — 시간 쓰는 법 <!-- someday -->\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: '/nonexistent/gog', FOLDERBOT_CODEX_BIN: '/nonexistent/codex', FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.PO_PORT || 7547), SHOTS = process.env.PO_SHOTS, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const id = {}; for (const d of [L, N, Z]) id[d] = (await api('/bots/start', { rel: d })).id
const old = await api(`/bots/${id[L]}/sessions`, { name: '하던 대화' }), oldSid = old.id ?? old.sessionId
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const md = (d) => { try { return readFileSync(join(root, d, 'todo.md'), 'utf8') } catch { return '' } }
const out = {}; let ok = true
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const shot = async (pg, n) => { if (SHOTS) { await wait(250); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const step = async (k, pg, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 4).join(' ') }); await shot(pg, `x-${k}`) } }
const topOf = (pg, sel) => pg.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [.05, .5, .95].every((x) => document.elementFromPoint(b.left + b.width * x, b.top + b.height / 2)?.closest(s)) }, sel)
const errs = []
const open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(e.message)); await pg.goto(base + '/'); return pg }
const txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent)), hash = (pg) => pg.evaluate(() => decodeURIComponent(location.hash)), over = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const sessOf = async (b) => { const s = await api('/state'); const l = s?.sessionsByBot?.[b] ?? s?.sessions?.[b] ?? (Array.isArray(s?.sessions) ? s.sessions.filter((x) => x.botId === b) : null); return l ?? (await api(`/bots/${b}/sessions`)) ?? [] }

const mac = await open({ width: 1440, height: 900 }), nav = (k) => mac.click(`.side.left [data-nav="${k}"]`), row = (t, pg = mac) => pg.locator('.planner .pl-row', { hasText: t }).first(), state = (t) => mac.$$eval('.planner [data-state]', (l, q) => l.filter((e) => (e.closest('.pl-row, [data-work]')?.textContent ?? '').includes(q)).map((e) => e.dataset.state)[0], t), sid = (pg = mac) => pg.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('s'))
/** 넘긴 뒤 새 대화의 입력칸이 다 찰 때까지 — 돌려주는 것은 그 글 */
const filled = (pg, has) => until(async () => (await pg.$$eval('.composer:not([inert]) .cin', (e) => e.map((x) => x.textContent))).find((x) => x.includes(has)), 60), send = (pg = mac) => pg.locator('.composer:not([inert]) .sendb').click()
const users = async (x) => ((await api(`/sessions/${x}/chat`))?.items ?? []).filter((v) => v.kind === 'user').map((v) => v.text), chips = (pg = mac) => pg.locator('.composer:not([inert]) .achip .nm, .composer:not([inert]) .cin .nm').allTextContents(), root0 = () => readFileSync(join(root, 'todo.md'), 'utf8'), give = async (t, sel = '[data-give]') => { await row(t).hover(); await row(t).locator(sel).first().click() }
const SLIDE = '느린일 길게 슬라이드 정리'
await step('넘기기 — 입력칸까지만', mac, async () => {
  await nav('today'); await row('느린일 길게').waitFor(); await shot(mac, '01_맥-오늘'); const n0 = (await sessOf(id[L])).length; await give('느린일 길게'); const box = await filled(mac, SLIDE); await wait(700); await shot(mac, '02_맥-채운-입력칸'); const c1 = await chips()
  const l = await sessOf(id[L]), made = l.find((x) => x.id !== oldSid), before = await users(made.id), head = await mac.textContent('.th .th-t'), seen = await sid(), list = !!(await mac.$('.planner .pl-today'))
  // 고친 뒤 다른 데 갔다가 다시 넘겨도 같은 대화이고 고친 글이 남는다
  await mac.locator('.composer:not([inert]) .cin').click(); await mac.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'); await mac.keyboard.type(' 표는 셋만'); await wait(1100); await nav('all'); await row('구독자 질문').waitFor()
  const at = md(L).split('\n').findIndex((x) => x.includes('느린일 길게')), again = await api('/tasks/give', { botId: id[L], line: at, title: SLIDE }), n2 = (await sessOf(id[L])).length; await row('느린일 길게').locator('.b').click(); const kept = await filled(mac, '표는 셋만'), c2 = await chips(); await send()
  const said = await until(async () => (await users(made.id))[0]), run = await until(async () => (await api(`/sessions/${made.id}/chat`)).info.state === 'running'), left = await mac.locator('.composer:not([inert]) .cin').textContent(), tid = /<!-- t:(\w+) -->/.exec(md(L).split('\n').find((x) => x.includes('느린일 길게')) ?? '')?.[1], was = await users(oldSid)
  check('넘기기 — 입력칸까지만', { box: box?.slice(0, 80), c1, c2, head, list, n0, n: l.length, n2, again, kept: !!kept, said: said?.slice(-160), run, left, was, ok: !!box && !/할 일:|적힌 곳:|지시문/.test(box) && c1.join() === `☐ ${SLIDE},지난-강의-슬라이드.md` && c2.join() === c1.join() && head === SLIDE && seen === made.id && list && !before.length && l.length === n0 + 1 && n2 === l.length && again?.made === false && again.sid === made.id && !!kept && !!said?.includes('표는 셋만') && /slide-1\.md/.test(said) && !!run && !left.includes('표는') && made.task === tid && !!tid && !was.length })
})
await step('목록의 상태', mac, async () => {
  await nav('today'); const run = await until(async () => (await state('느린일 길게')) === 'run', 15); await shot(mac, '03_맥-일하는-중'); const fin = await until(async () => (await state('느린일 길게')) === 'done', 90); await shot(mac, '04_맥-끝났어요'); const still = /- \[ \] 느린일 길게/.test(md(L))
  check('목록의 상태', { run: !!run, fin: !!fin, still, ok: !!run && !!fin && still })
})
await step('질문 → 내 답', mac, async () => {
  await nav('all'); await give('구독자 질문'); await filled(mac, '구독자 질문'); await send(); await nav('today'); const g = await until(async () => (await mac.$$eval('[data-g="w-wait"]', (l) => l.map((x) => x.textContent))).some((x) => x.includes('구독자 질문')), 50), num = await until(async () => (await mac.textContent('.side.left [data-nav="today"] .bd')) === '답 1'); await shot(mac, '05_맥-기다림')
  await mac.locator('[data-g="w-wait"] [data-sid]').first().click(); await mac.waitForSelector('.col.chat .card[data-req]'); await wait(300); await shot(mac, '06_맥-질문-카드'); for (const o of ['가 안', '다 안', '마 안']) await mac.locator('.card[data-req] .opt', { hasText: o }).first().click(); await mac.locator('.card[data-req] button:has-text("보내기")').click(); const gone = await until(async () => !(await mac.$('[data-g="w-wait"]')) && !(await mac.$('.side.left [data-nav="today"] .bd')), 40)
  check('질문 → 내 답', { g: !!g, num: !!num, gone: !!gone, ok: !!g && !!num && !!gone })
})
await step('프로젝트 없는 일 — 바로 대화', mac, async () => {
  const find = async () => (await sessOf('orch')).find((x) => x.name.includes('공유기')); await nav('all'); await give('공유기', '[data-give-loose]'); const box = await filled(mac, '공유기'), pop = await mac.locator('.menu input').count(); await shot(mac, '07_맥-프로젝트-없이'); const made = await until(async () => { const x = await find(); return x?.unsent === 'ready' ? x : null }), chip = await mac.textContent('[data-th-proj]'), said = made ? (await users(made.id)).length : -1
  await send(); const ran = await until(async () => (await users(made.id)).length === 1); await nav('admin'); await mac.waitForSelector('[data-admin]'); const adm = await mac.textContent('[data-admin]'); check('프로젝트 없는 일 — 바로 대화', { box: box?.slice(0, 60), pop, chip, loose: made?.loose, said, ran, ok: !!box && !pop && made?.loose === true && !!made.task && said === 0 && chip === '프로젝트 없음' && !!ran && root0().includes('- [ ] 공유기 비밀번호 바꾸기') && !adm.includes('공유기') })
})
await step('프로젝트 없는 일 — 골라서 넘기기', mac, async () => {
  await nav('all'); await give('겨울 코트'); await mac.waitForSelector('.menu input'); await shot(mac, '08_맥-프로젝트-고르기'); await mac.fill('.menu input', '정비'); await mac.keyboard.press('Enter'); const moved = await until(() => md(Z).includes('겨울 코트') && !root0().includes('겨울 코트')), s = await until(async () => (await sessOf(id[Z])).some((x) => x.name.includes('겨울 코트') && x.unsent === 'ready')), chip = await until(async () => (await mac.textContent('[data-th-proj]')) === '개인_정비')
  check('프로젝트 없는 일 — 골라서 넘기기', { moved, s, chip, ok: !!moved && !!s && !!chip })
})
await step('프로젝트의 할 일 칸에서 넘기기', mac, async () => {
  // Dave 가 누른 자리 — 할 일 줄에 마우스를 올리면 뜨는 단추. 하던 대화에 쓰던 글은 그대로 남는다
  await mac.goto(`${base}/#bot=${id[L]}&s=${oldSid}`); await mac.waitForSelector('.todo [data-give]', { state: 'attached' }); await mac.locator('.composer .cin').click(); await mac.keyboard.type('쓰던 글'); await wait(1100); const r = mac.locator('.todo', { hasText: '리허설 날짜' }).first(); await r.hover(); await r.locator('[data-give]').click(); const box = await filled(mac, '리허설 날짜 잡기'); await shot(mac, '09_맥-프로젝트-채운-입력칸')
  const made = (await sessOf(id[L])).find((x) => x.name.includes('리허설')), said = made ? (await users(made.id)).length : -1, old2 = (await api(`/bots/${id[L]}/draft?sid=${oldSid}`)).draft?.text; check('프로젝트의 할 일 칸에서 넘기기', { box: box?.slice(0, 60), said, old2, at: await sid(), ok: !!box && !box.includes('쓰던 글') && !!made && (await sid()) === made.id && said === 0 && old2 === '쓰던 글' })
})
await step('끝낼 때 도는 대화', mac, async () => {
  const s = (await sessOf(id[L])).find((x) => x.name.includes('느린일')); await api(`/sessions/${s.id}/send`, { text: '느린일 길게 하나 더' }); await nav('today'); await row('느린일 길게').waitFor(); await row('느린일 길게').locator('.b').click(); await mac.waitForSelector('.th .th-c .chk'); await until(async () => (await api(`/sessions/${s.id}/chat`)).info.state === 'running'); await mac.click('.th .th-c .chk'); await mac.waitForSelector('.modal.conf'); await wait(200); await shot(mac, '10_맥-멈출지-묻기'); const top = await topOf(mac, '.modal.conf'); await mac.click('[data-conf=cancel]'); const done = await until(() => /- \[x\] 느린일 길게/.test(md(L))); check('끝낼 때 도는 대화', { top, done: !!done, ok: top && !!done })
})
await step('옛 주소 · 뒤로', mac, async () => {
  let nav0 = 0; const at = async (h, f) => { await mac.goto(`${base}/?n=${++nav0}#${h}`); await mac.waitForSelector('.side.left'); return !!(await until(f, 25)) }, on = (k) => mac.$(`.side.left [data-nav="${k}"].on`)
  const r = { orch: await at('bot=orch', () => on('admin')), sess: await at(`bot=${id[L]}&todo=sess`, () => on('all')), ss: await at(`bot=${id[L]}&todo=sess&ss=${oldSid}`, async () => (await on('all')) && (await sid()) === oldSid), today: await at(`bot=${id[L]}&today=1`, () => on('today')), proj: await at(`bot=${id[L]}&s=${oldSid}`, () => mac.$(`.side.left .brow.on[data-id="${id[L]}"]`)) }
  await nav('today'); await until(() => on('today')); await mac.keyboard.press('Meta+['); r.back = !!(await until(() => mac.$(`.side.left .brow.on[data-id="${id[L]}"]`))); check('옛 주소 · 뒤로', { r, ok: Object.values(r).every(Boolean) })
})
await mac.close()

const ph = await open({ width: 390, height: 844 }, true), small = (sel) => ph.$$eval(sel, (l) => l.filter((e) => e.offsetParent).map((e) => [e.textContent.slice(0, 14) || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44))
await step('폰 — 시킬 말 채우기', ph, async () => {
  await ph.waitForSelector('.planner.ph'); await ph.locator('.planner.ph :is(.pl-row .b, .pt-now .t)', { hasText: '실습 안내문' }).first().tap(); await ph.waitForSelector('.th.ph'); await wait(300); await ph.tap('[data-th-more]'); await ph.waitForSelector('.sheet [data-th-give]'); await shot(ph, '20_폰-더보기'); const s1 = await small('.sheet .sh-b > button'); await ph.tap('.sheet [data-th-give]'); const st = await filled(ph, '실습 안내문'); await wait(1500); await shot(ph, '21_폰-채운-입력칸'); const pc = await chips(ph), q = (await sessOf(id[L])).find((x) => x.name.includes('실습 안내문')), vis = await ph.locator('.composer:not([inert]) .sendb').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth }), ov = await over(ph)
  check('폰 — 시킬 말 채우기', { s1, st: st?.slice(0, 60), pc, unsent: q?.unsent, vis, ov, ok: !s1.length && !!st && !st.includes('@') && pc.join() === '☐ 실습 안내문 다듬기,실습-안내문-초안.md' && q?.unsent === 'ready' && vis && !ov })
})
await step('폰 — 언젠가로', ph, async () => {
  const line = () => root0().split('\n').find((l) => l.includes('안 쓰는 구독')) ?? ''; await ph.locator('[data-th-back]:visible').last().tap(); await ph.tap('.tabbar [data-tab="all"]'); await row('안 쓰는 구독', ph).locator('.b').tap(); await ph.waitForSelector('.th.ph'); await ph.locator('.th-v [data-v=doc]').tap(); await ph.waitForSelector('.tkd.ph'); await wait(300); await shot(ph, '22_폰-할-일-문서'); const some = async () => { await ph.tap('.tkd [data-k=day]'); await ph.waitForSelector('.sheet'); await ph.locator('.sheet button', { hasText: '언젠가' }).first().tap() }
  await some(); const put = await until(() => /<!-- someday -->/.test(line())); await until(async () => !(await ph.$('.shw'))); await ph.locator('[data-th-back]:visible').last().tap(); const gone = await until(async () => !(await row('안 쓰는 구독', ph).count())); await ph.tap('.pl-two [data-tab=someday]'); const see = await until(async () => (await row('안 쓰는 구독', ph).count()) === 1); await shot(ph, '23_폰-언젠가'); check('폰 — 언젠가로', { put: !!put, gone: !!gone, see: !!see, ov: await over(ph), ok: !!put && !!gone && !!see && !(await over(ph)) })
})
await ph.close()
check('오류 없음', { errs, ok: !errs.length })
await br.close(); host.kill()
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PLANNER-SESS OK' : 'PLANNER-SESS FAIL'); process.exit(ok ? 0 : 1)
