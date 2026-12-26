// PO · 플래너 안의 오케스트레이터와 세션 (2026-12-26 Dave «나는 플래너 안에 오케스트레이터를 넣고 싶어 … 할일은 세션과 연결되고 상태도 함께 표시되어야 하며
//      폴더로 넘기기를 클릭하면 기존 세션이 아닌 새 세션에서 실행되어야 해» · 승인 시안 `03_디자인/2026-12-26_플래너-오케스트레이터-시안`)
// ① 오늘: 오른쪽 칸 오케스트레이터 | 노트 · 거기서 바로 말하고 답을 받는다 · 왼쪽 목록에 오케스트레이터 줄이 없다
// ② 폴더로 넘기기: 있던 화면에 머물고, 그 폴더에 **새** 세션이 생기고, 하던 세션과 입력칸은 그대로 · 할 일 아래에 상태가 선다 · 두 번 눌러도 하나
// ③ 세션 보기: 볼트 전체가 급한 차례로 · 찾기 · 고르면 가운데에서 답한다 · 할 일 칩 · 끝난 세션이 할 일을 끝내지 않는다
// ④ 인박스의 일은 폴더를 고르고 넘긴다 · 폴더 없는 일은 볼트 맨 위 todo.md 에 있다 · 모든 폴더의 할 일이 그대로 보인다
// ⑤ 계획의 오케스트레이터 자리 · 옛 주소 #bot=orch · 뒤로 가기 · 좁은 창(1000 · 800 · 600)
// ⑥ 폰 390: 얼굴 단추 → 오케스트레이터 → ‹ 로 보던 플래너 · «세션» 탭 · 누를 것 44px · 옆으로 안 넘침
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
todo(L, [`실습 안내문 다듬기: 약 30분 ⏳ ${today}`, `느린일 길게 슬라이드 정리: 약 50분 ⏳ ${today}`, '리허설 날짜 잡기: 약 10분'])
todo(N, [`뉴스레터 첫 문단: 약 25분 ⏳ ${today}`, '구독자 질문 모으기: 약 20분']); todo(Z, ['필터 갈기'])
writeFileSync(join(root, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 겨울 코트 맡기기: 약 15분\n- [ ] 읽을 글 — 시간 쓰는 법 <!-- someday -->\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: '/nonexistent/gog', FOLDERBOT_CODEX_BIN: '/nonexistent/codex', FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.PO_PORT || 7547), SHOTS = process.env.PO_SHOTS, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const id = {}; for (const d of [L, N, Z]) id[d] = (await api('/bots/start', { rel: d })).id
const old = await api(`/bots/${id[L]}/sessions`, { name: '하던 세션' }), oldSid = old.id ?? old.sessionId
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

const mac = await open({ width: 1440, height: 900 })
const seg = (t) => mac.click(`.pl-v button:has-text("${t}")`), row = (t) => mac.locator('.planner .pl-row', { hasText: t }).first(), orch = () => mac.locator('.col.chat.cell').last()
await step('오늘 — 오른쪽 칸', mac, async () => {
  await mac.waitForSelector('.col.chat.cell'); await wait(500); await shot(mac, '01_맥-오늘')
  const side = await txt(mac, '.pl-sd button'), rail = await mac.evaluate(() => ({ orch: !!document.querySelector('.side.left .sb-list .brow[data-id=orch]'), cur: document.querySelector('.curf .brow')?.dataset.id, cells: [...document.querySelectorAll('.side.left .ncell .l')].map((e) => e.textContent) }))
  const ed = orch().locator('.composer [contenteditable], .composer textarea').first(); await ed.click(); await mac.keyboard.type('안녕'); await mac.keyboard.press('Enter'); const said = await until(async () => /스텁/.test((await orch().locator('.amsg').allTextContents()).join())); await wait(300)
  await mac.click('.pl-sd button:has-text("노트")'); const note = !!(await until(() => mac.$('.pl-note .ProseMirror, .pl-note .cm-content, .pl-note textarea'))); await shot(mac, '02_맥-오늘-노트'); await mac.click('.pl-sd button:has-text("오케스트레이터")'); await mac.waitForSelector('.col.chat.cell')
  check('오늘 — 오른쪽 칸', { side, rail, said, note, over: await over(mac), ok: side.join() === '오케스트레이터,노트' && !rail.orch && rail.cur !== 'orch' && rail.cells.join() === '알림,루틴,설정' && !!said && note && (await over(mac)) === 0 })
})
await step('폴더로 넘기기 — 새 세션', mac, async () => {
  const h0 = await hash(mac), n0 = (await sessOf(id[L])).length; await row('느린일 길게').hover(); await shot(mac, '03_맥-오늘-단추'); await row('느린일 길게').locator('[data-give]').click()
  const toast = await until(async () => (await txt(mac, '.toast'))[0]?.includes('새 세션으로 넘겼어요')), run = await until(async () => (await row('느린일 길게').locator('.sl').getAttribute('data-state')) === 'run'); await shot(mac, '04_맥-넘긴-뒤')
  const h1 = await hash(mac), l = await sessOf(id[L]), made = l.find((x) => x.id !== oldSid), was = l.find((x) => x.id === oldSid)
  const t = md(L).split('\n').find((x) => x.includes('느린일 길게')); const again = await api('/tasks/give', { botId: id[L], line: md(L).split('\n').indexOf(t), title: '느린일 길게 슬라이드 정리' }).catch(() => null), n2 = (await sessOf(id[L])).length
  const talk = made ? await until(async () => { const c = await api(`/sessions/${made.id}/chat`); return JSON.stringify(c).includes('느린일 길게 슬라이드 정리') }) : null
  const tid = /<!-- t:(\w+) -->/.exec(md(L).split('\n').find((x) => x.includes('느린일 길게')) ?? '')?.[1]
  check('폴더로 넘기기 — 새 세션', { stay: h0 === h1, toast, run, n0, n: l.length, again, n2, name: made?.name, task: made?.task === tid && !!tid, old: was?.state, talk, ok: h0 === h1 && !!toast && !!run && l.length === n0 + 1 && n2 === l.length && again?.made === false && again.sid === made?.id && made?.task === tid && !!tid && was?.state !== 'running' && !!talk })
})
await step('상태 줄 → 세션 보기', mac, async () => {
  await row('느린일 길게').locator('.sl').click(); const v = await until(async () => (await mac.getAttribute('.planner', 'data-view')) === 'sess'); await mac.waitForSelector('.stask'); await wait(300); await shot(mac, '05_맥-세션')
  const heads = await txt(mac, '.pl-sess .sg h3'), chip = await txt(mac, '.stask .n'), cells = await mac.locator('.col.chat.cell').count(), tops = await mac.evaluate(() => [...document.querySelectorAll('.pl-sess .pl-t, .col.chat.cell > .hdr')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)].join('/') }))
  // 끝나면 «끝났어요» — 그래도 할 일은 열려 있다
  await mac.click('.pl-v button:has-text("오늘")'); const fin = await until(async () => (await row('느린일 길게').locator('.sl').getAttribute('data-state')) === 'done', 70); await shot(mac, '06_맥-끝났어요'); const still = /- \[ \] 느린일 길게/.test(md(L)); await row('느린일 길게').hover(); const btn = await txt(mac, '.pl-row:hover .pl-q .btn')
  check('상태 줄 → 세션 보기', { v, heads, chip, cells, tops, fin, still, btn, ok: !!v && heads.some((h) => h.startsWith('일하는 중')) && chip.join() === '느린일 길게 슬라이드 정리' && cells === 2 && new Set(tops).size === 1 && !!fin && still && btn.includes('할 일 끝냄') })
})
await step('질문 → 내 답 기다림', mac, async () => {
  await seg('계획'); await row('구독자 질문').waitFor(); const all = await txt(mac, '.pl-all .pl-gh .t b'), root1 = await txt(mac, '.pl-all [data-g=inbox] .pl-row .n'); await shot(mac, '07_맥-계획'); await row('구독자 질문').hover(); await row('구독자 질문').locator('[data-give]').click()
  const w = await until(async () => (await row('구독자 질문').locator('.sl').getAttribute('data-state')) === 'wait', 50), rail = await until(async () => (await txt(mac, '.td-nav .wt'))[0] === '내 답 1'), dot = !!(await mac.$(`.side.left .brow[data-id="${id[N]}"] .sdot.k-wait`)); await shot(mac, '08_맥-계획-기다림')
  await seg('세션'); const auto = await until(async () => (await mac.locator('.sr.on').getAttribute('data-state')) === 'wait'); const card = await until(() => mac.$('.col.chat.cell .card[data-req]')); await wait(300); await shot(mac, '09_맥-세션-기다림')
  await mac.fill('.pl-find input', '안내문'); const none = await until(() => mac.$('.sg-none')); await mac.fill('.pl-find input', '뉴스레터'); const hit = await until(async () => (await mac.locator('.pl-sess .sr').count()) === 1); await mac.fill('.pl-find input', '')
  const cell = mac.locator('.col.chat.cell').first(); for (const o of ['가 안', '다 안', '마 안']) await cell.locator('.card[data-req] .opt', { hasText: o }).first().click(); await cell.locator('.card[data-req] button:has-text("보내기")').click()
  const gone = await until(async () => (await api('/health')) && !(await mac.$('.td-nav .wt')), 40); await shot(mac, '10_맥-세션-답한-뒤')
  check('질문 → 내 답 기다림', { all, root1, w, rail, dot, auto, card: !!card, none: !!none, hit, gone, ok: all.includes('강의_겨울특강') && all.includes('사업_뉴스레터') && all.includes('개인_정비') && root1.join().includes('겨울 코트') && !!w && !!rail && dot && !!auto && !!card && !!none && !!hit && !!gone })
})
await step('인박스 → 폴더 고르고 넘기기', mac, async () => {
  await seg('계획'); await row('겨울 코트').hover(); await row('겨울 코트').locator('[data-give]').click(); await mac.waitForSelector('.menu input'); await shot(mac, '11_맥-폴더-고르기'); await mac.fill('.menu input', '정비'); await mac.keyboard.press('Enter')
  const moved = await until(() => md(Z).includes('겨울 코트') && !readFileSync(join(root, 'todo.md'), 'utf8').includes('겨울 코트')), s = await until(async () => (await sessOf(id[Z])).some((x) => x.name.includes('겨울 코트')))
  check('인박스 → 폴더 고르고 넘기기', { moved, s, ok: !!moved && !!s })
})
await step('상세 창', mac, async () => {
  await seg('오늘'); await row('느린일 길게').locator('.b').dblclick({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd'); const ses = await mac.locator('.tkd-ses .sr').count(); await shot(mac, '12_맥-상세'); await mac.click('.split .way'); const menu = await txt(mac, '.menu.tkd-m button'); await shot(mac, '13_맥-다른-길'); await mac.click('.menu.tkd-m button:has-text("시킬 말")'); await mac.waitForSelector('.ts-say'); await wait(300); await shot(mac, '14_맥-시킬-말'); const top = await topOf(mac, '.modal.ts-say'), way = await mac.evaluate(() => Math.round(document.querySelector('.split .way')?.getBoundingClientRect().width ?? 0)); await mac.keyboard.press('Escape')
  await wait(200); check('상세 창', { ses, menu, top, way, ok: ses === 1 && menu.length === 3 && top && way > 0 && way < 40 })
})
await step('계획의 오케스트레이터 · 옛 주소 · 뒤로', mac, async () => {
  await mac.keyboard.press('Escape'); await seg('계획'); await mac.click('[data-orch-btn]'); await mac.waitForSelector('.col.chat.cell'); await wait(200); await shot(mac, '15_맥-계획-오케스트레이터'); const h = await txt(mac, '.pl-t h2'); await mac.click('.pl-s button:has-text("하루")'); const back = await until(() => mac.$('.tk-time')); const no = await mac.locator('.col.chat.cell').count()
  await mac.click('[data-orch-btn]'); await mac.waitForSelector('.col.chat.cell'); await mac.click('[data-orch-more]'); await mac.waitForSelector('.orch-m'); await shot(mac, '16_맥-더보기'); const menu = await txt(mac, '.orch-m > button'); await mac.click('[data-orch-files]'); const full = await until(async () => /full=1/.test(await hash(mac)) && (await mac.$('.col.chat:not(.cell)'))); await wait(300); await shot(mac, '17_맥-볼트-전체')
  await mac.goto(`${base}/#bot=orch`); const old1 = await until(async () => (await mac.getAttribute('.planner', 'data-view')) === 'today' && (await mac.$('.col.chat.cell')))
  await mac.click(`.side.left .brow[data-id="${id[N]}"]`); await mac.waitForSelector('.col.chat:not(.cell)'); await mac.keyboard.press('Meta+['); const bk = await until(() => mac.$('.planner'))
  check('계획의 오케스트레이터 · 옛 주소 · 뒤로', { h, back: !!back, no, menu, full: !!full, old1: !!old1, bk: !!bk, ok: h.join() === '모든 할 일,오늘' && !!back && no === 0 && menu.length === 3 && !!full && !!old1 && !!bk })
})
await step('폴더에서 · 새 주제', mac, async () => {
  await mac.goto(`${base}/#bot=${id[L]}&s=${oldSid}`); await mac.waitForSelector('.sstrip'); await wait(300); await shot(mac, '18_맥-폴더'); const cur = await mac.locator('.sstrip > .stab.on').getAttribute('data-sid'), draft = (await txt(mac, '.composer [contenteditable]')).join('')
  await mac.click('.td-nav'); await mac.waitForSelector('.col.chat.cell'); const n0 = (await sessOf('orch')).length; await mac.click('[data-new-topic]'); const made = await until(async () => (await sessOf('orch')).length === n0 + 1); const stay = /today=1/.test(await hash(mac))
  check('폴더에서 · 새 주제', { cur: cur === oldSid, draft, made, stay, ok: cur === oldSid && !draft && !!made && stay })
})
await step('끝낼 때 도는 세션', mac, async () => {
  const at = md(L).split('\n').findIndex((x) => x.includes('느린일 길게')); await api('/tasks/give', { botId: id[L], line: at, title: '느린일 길게 슬라이드 정리', again: true }); await mac.goto(`${base}/#bot=${id[L]}&today=1`); await until(async () => (await row('느린일 길게').locator('.sl').getAttribute('data-state')) === 'run')
  const many = await row('느린일 길게').locator('.sl .c').textContent(); await row('느린일 길게').locator('.b').dblclick({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd'); const give = await mac.locator('.tkd [data-give]').textContent(); await mac.locator('.tkd .tkd-n .chk').click(); await mac.waitForSelector('.modal.conf'); await wait(200); await shot(mac, '19_맥-멈출지-묻기'); const top = await topOf(mac, '.modal.conf'); await mac.click('[data-conf=cancel]'); await wait(300)
  check('끝낼 때 도는 세션', { many, give, top, done: /- \[x\] 느린일 길게/.test(md(L)), ok: many === '세션 2' && give === '새 세션으로 하나 더' && top && /- \[x\] 느린일 길게/.test(md(L)) })
})
await step('좁은 창', mac, async () => {
  const r = {}
  for (const w of [1180, 1060, 1000, 860]) { await mac.setViewportSize({ width: w, height: 820 }); for (const [k, t] of [['today', '오늘'], ['plan', '계획'], ['sess', '세션']]) { if (!(await mac.$('.pl-v'))) { await mac.goto(`${base}/#bot=${id[L]}&today=1`); await mac.waitForSelector('.pl-v') } await seg(t); await wait(350); const b = await mac.$('[data-orch-btn]'); let ov = null; if (b && !(await mac.locator('[data-orch-btn][aria-pressed=true]').count())) { await b.click(); await wait(300); ov = (await mac.locator('.pl-ov').count()) ? 'over' : (await mac.locator('.col.chat.cell').count()) ? 'side' : 'none' } await shot(mac, `20_좁게-${w}-${k}`); const cut = await mac.evaluate(() => [...document.querySelectorAll('.col.chat.cell')].flatMap((c) => { return [...c.querySelectorAll('.composer button, .hdr button')].filter((b) => b.offsetParent && b.getBoundingClientRect().right > b.closest('.composer, .hdr').getBoundingClientRect().right + 1).map((b) => b.title || b.textContent) })); if (cut.length) r.cut = [w, k, cut]; r[`${w}-${k}`] = [ov, await over(mac)]; if (ov === 'over') { await mac.click('.pl-ov [aria-label="오케스트레이터 접기"]'); await wait(150); if (await mac.locator('.pl-ov').count()) r.stuck = `${w}-${k}` } } }
  check('좁은 창', { r, ok: !r.stuck && !r.cut && Object.values(r).every((v) => v[1] === 0 && v[0] !== 'none') })
})
await mac.close()
const lt = await open({ width: 1440, height: 900 }, false, 'light'); await lt.waitForSelector('.col.chat.cell'); await wait(400); await shot(lt, '21_밝게-오늘'); await lt.click('.pl-v button:has-text("세션")'); await wait(500); await shot(lt, '22_밝게-세션'); await lt.close()

const ph = await open({ width: 390, height: 844 }, true), small = (sel) => ph.$$eval(sel, (l) => l.filter((e) => e.offsetParent).map((e) => [e.textContent.slice(0, 14) || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44))
await step('폰', ph, async () => {
  await ph.goto(`${base}/#bot=${id[L]}&today=1`); await ph.waitForSelector('.planner.ph'); await wait(500); await shot(ph, '30_폰-오늘'); 
  await ph.tap('.pl-v button:has-text("계획")'); await wait(300); await shot(ph, '31_폰-계획'); await ph.tap('.pl-v button:has-text("오늘")'); await wait(200); await ph.tap('[data-orch-btn]'); await ph.waitForSelector('.col.chat'); await wait(400); await shot(ph, '32_폰-오케스트레이터'); const tabs = await ph.locator('.tabbar').evaluateAll((l) => l.filter((e) => e.offsetParent).length)
  await ph.tap('[data-orch-more]'); await ph.waitForSelector('.orch-m'); await wait(200); await shot(ph, '33_폰-더보기'); await ph.keyboard.press('Escape'); await wait(200); await ph.tap('.hb-menu'); const back = await until(async () => (await ph.getAttribute('.planner', 'data-view')) === 'today')
  await ph.tap('.tb[data-tab=sessions]'); const v = await until(async () => (await ph.getAttribute('.planner', 'data-view')) === 'sess'); await wait(400); await shot(ph, '34_폰-세션'); const tab = await ph.getAttribute('.tb[data-tab=sessions]', 'aria-current'), tiny = await small('.pl-sess .sr, .pl-cl .btn, .sg-h, .pl-h button'), ov = await over(ph)
  await ph.tap('[data-clean]'); const cl = !!(await until(() => ph.$('.modal.clean.manage'))), none = await ph.locator('.modal.clean tbody input:checked').count(); await ph.keyboard.press('Escape'); await until(async () => !(await ph.$('.modal.clean')))   // 정리 창은 아무것도 안 고른 채 열린다
  await ph.tap('.pl-sess .sr'); const chat = await until(() => ph.$('.col.chat')); await wait(300); await shot(ph, '35_폰-세션-대화'); await ph.goto(`${base}/#bot=${id[L]}&today=1`); await ph.waitForSelector('.planner.ph .pl-row'); await ph.locator('.pl-row', { hasText: '실습 안내문' }).locator('.b').tap(); await ph.waitForSelector('.tkd.ph'); await wait(300); await shot(ph, '36_폰-상세'); const give = await small('.tkd .pl-give .btn'); await ph.tap('.tkd .way'); await ph.tap('.menu.tkd-m button:has-text("시킬 말")'); await ph.waitForSelector('.ts-say'); await wait(300); await shot(ph, '38_폰-시킬-말'); const say = await topOf(ph, '.modal.ts-say'); await ph.tap('.ts-say button:has-text("취소")'); await wait(200); await ph.tap('.tkd [data-give]'); const st = await until(async () => await ph.locator('.pl-row', { hasText: '실습 안내문' }).locator('.sl').count(), 40); await shot(ph, '37_폰-넘긴-뒤')
  check('폰', { tabs, back, v, tab, tiny, ov, cl, none, chat: !!chat, give, say, st, ok: cl && !none && say && tabs === 0 && !!back && !!v && tab === 'page' && !tiny.length && ov === 0 && !!chat && !give.length && !!st })
})
await ph.close()
check('오류 없음', { errs, ok: !errs.length })
await br.close(); host.kill()
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PLANNER-SESS OK' : 'PLANNER-SESS FAIL'); process.exit(ok ? 0 : 1)
