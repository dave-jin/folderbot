// FM · 포커스 모드 (2026-12-27 Dave «핵심은 지금 내가 무엇에 집중하고 있는지 명확하게 알려주는 거야» · 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-27_습관-포커스-시안`)
//    — 그 전 판은 FT · 집중 타이머 1판(2026-12-18)
// ① 맥 1440: 할 일 줄의 [집중](아이콘 하나 · 줄 가운데를 안 덮는다) → 화면 맨 위 한 줄에 하는 일과 남은 시간 · 아래 칸들이 그만큼 내려간다 · 레일에 남은 시간 · 다른 폴더는 흐리다 · 째깍 소리가 난다
// ② 다른 폴더를 누르면 가지 않고 먼저 묻는다 → 돌아가기 · 생각만 적어 두기(Inbox) · 5분만 들르기 → 줄에 [돌아가기] · «조용히» 면 묻지 않고 «단단히» 면 이유를 적어야 넘어간다 · 플래너는 묻지 않는다
// ③ 폰 390: 시작 단추가 없고 호스트도 막는다(400) · 홈과 채팅의 맨 위에 같은 줄 · 누를 것 44px · 묻지 않는다 · 소리가 없다
// ④ 폰에서 마치기 → 맥은 오른쪽 위 카드, 폰은 아래 시트 → «끝냈어요» → todo.md 완료 · 기록 한 줄(어디까지 했는지) → 쉬는 줄 → 그만 쉬기
// ⑤ 시작 창: 할 일에 없는 것도 적어서 시작한다 · 지난번에 적어 둔 것이 보인다 · 설정 창 · ⑥ 다시 붙기: 새로 연 화면도 첫 화면부터 줄이 선다
// 고치기 전 판(main 44927b4)에는 맨 위 줄 · 되묻기 · 소리가 없어 모두 빨갛다. `npm run qa` 에서 돈다. 실패면 exit 1.
import { existsSync as __ex, readdirSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (__ex('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '3. Area/사업_뉴스레터', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const FOLDER = join(root, '3. Area/제품_Rondo')
writeFileSync(join(FOLDER, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, '3. Area/사업_뉴스레터', 'CLAUDE.md'), '# x\n')
writeFileSync(join(FOLDER, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 강의 슬라이드 넘기기: 사례 두 장\n- [ ] 견적서 고치기\n\n## 완료\n- [x] 지난 일\n')
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = Number(process.env.FT_PORT || 7483), SHOTS = process.env.FT_SHOTS, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
// SO · 소리 묶음을 넣고 지은 판이면 주방 타이머가 받은 소리(2초 안쪽 한 줄)로만 나야 한다. 없이 지은 판이면 만들어 내는 소리
const PACKED = readdirSync('dist/client/assets').some((f) => /^sounds-\w+\.pack$/.test(f))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const raw = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) } }
const api = async (p, body) => (await raw(p, body)).j
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
const a = await api(`/bots/${bot.id}/sessions`, { name: '보는 대화' })
const news = await api('/bots/start', { rel: '3. Area/사업_뉴스레터' }); await api(`/bots/${news.id}/sessions`, { name: '다음 호' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await wait(250) } return null }
const errs = [], shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const open = async (vp, mobile, hash) => {
  const pg = await br.newPage({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) })
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark'); window.__snd = 0; for (const K of [AudioScheduledSourceNode, AudioBufferSourceNode, OscillatorNode]) { const o = K.prototype.start; K.prototype.start = function (...a) { window.__snd++; if (this.buffer) window.__cut = +this.buffer.duration.toFixed(2); else window.__osc = (window.__osc || 0) + 1; return o.apply(this, a) } } })
  pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(String(e)))
  await pg.goto(base + hash)
  return pg
}
let ok = true; const check = (k, v) => { if (!v.ok) ok = false; console.log(`${v.ok ? 'OK  ' : 'FAIL'} ${k} ${JSON.stringify(v)}`) }
const step = async (k, f) => { try { check(k, await f()) } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 14).join(' ') }) } }
const txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent).join('|')), hash = (pg) => pg.evaluate(() => location.hash), on = (pg, id) => until(async () => (await hash(pg)).includes(`bot=${id}`))
const cfg = (c) => api('/focus', { act: 'cfg', cfg: c }), clear = async () => { await raw('/focus', { act: 'stop' }); await raw('/focus', { act: 'pick', choice: 'stop' }); await raw('/focus', { act: 'skiprest' }) }
const mac = await open({ width: 1440, height: 900 }, false, `/#bot=${bot.id}&s=${a.id}`)
const other = () => mac.click('.brow:has-text("뉴스레터")')

await step('맥에서 시작', async () => {
  await mac.waitForSelector('.composer .cin', { timeout: 15000 }); const row = mac.locator('.todo:not(.done)', { hasText: '강의 슬라이드 넘기기' }); await row.hover(); const b = row.locator('[data-focus-go]'); await b.waitFor()
  // 🔴 [집중] 은 다른 도구처럼 아이콘 하나 — 넓으면 겹쳐 뜨는 도구 칸이 줄 가운데를 덮어, 줄을 두 번 눌러 펼치다 집중이 시작된다(12/18 smoke 실측)
  const geo = await b.evaluate((x) => { const r = x.getBoundingClientRect(), row = x.closest('.todo').getBoundingClientRect(), tl = x.closest('.tools').getBoundingClientRect(); return { w: Math.round(r.width), toolsLeft: Math.round(tl.left), mid: Math.round(row.left + row.width / 2) } })
  await b.click(); await mac.waitForSelector('.fo-bar'); await wait(1300)
  const v = await mac.evaluate(() => { const R = (q) => document.querySelector(q)?.getBoundingClientRect(), bar = R('.fo-bar'), dim = (q) => Number(getComputedStyle(document.querySelector(q)).opacity), row = [...document.querySelectorAll('.brow')].find((x) => x.textContent.includes('뉴스레터')); return { top: bar.top, h: bar.height, below: Math.round(R('.th').top), rail: Math.round(R('.col.side.left').top), foot: Math.round(innerHeight - R('.composer').bottom), title: document.querySelector('.fo-bar .ti').textContent, folder: document.querySelector('.fo-bar .fo').textContent, ck: document.querySelector('.fo-bar .ck').textContent, left: document.querySelector('.fo-left')?.textContent, other: Number(getComputedStyle(row).opacity), over: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight, go: !!document.querySelector('[data-focus-go], [data-focus-new]'), snd: window.__snd, cut: window.__cut, osc: window.__osc ?? 0, mine: dim('.brow.on') } })
  await shot(mac, 'fm-01_맥-집중-중'); await mac.click('.fo-bar .ib[title="소리 끄기"]'); await wait(1200); const q0 = await mac.evaluate(() => window.__snd); await wait(1600); const q1 = await mac.evaluate(() => window.__snd); await mac.click('.fo-bar .ib[title="소리 켜기"]')
  await mac.click('.fo-bar .ib[title="잠깐 멈춤"]'); const paused = await until(async () => /잠깐 멈춤/.test(await txt(mac, '.fo-bar .l'))); await mac.click('.fo-bar .ib[title="이어서"]')
  return { geo, ...v, quiet: q1 - q0, paused, ok: geo.w <= 24 && geo.toolsLeft > geo.mid && v.top === 0 && v.h === 48 && v.below >= 48 && v.rail === 48 && v.foot >= 0 && v.title === '강의 슬라이드 넘기기' && /Rondo/.test(v.folder) && /^2[45]:\d\d$/.test(v.ck) && /^2[45]:\d\d$/.test(v.left) && v.other < 0.6 && v.mine === 1 && !v.over && !v.go && v.snd > 0 && (PACKED ? v.cut < 2 && !v.osc : v.osc > 0) && q1 === q0 && !!paused }
})
await step('되묻기', async () => {
  await other(); await mac.waitForSelector('.fo-ask'); const stay = (await hash(mac)).includes(`bot=${bot.id}`), t = await txt(mac, '.fo-ask h3'), q = await txt(mac, '.fo-ask .q'); await shot(mac, 'fm-02_맥-되묻기')
  await mac.keyboard.press('Enter'); const back = await until(async () => !(await mac.$('.fo-ask'))), still = (await hash(mac)).includes(`bot=${bot.id}`)
  await other(); await mac.click('.fo-ask .o button:has-text("생각만 적어 두기")'); await mac.fill('.fo-ask .ln input', '다음 호 제목 생각남'); await mac.press('.fo-ask .ln input', 'Enter'); const memo = await until(() => { try { return readFileSync(join(root, 'todo.md'), 'utf8').includes('다음 호 제목 생각남') } catch { return false } }), stay2 = (await hash(mac)).includes(`bot=${bot.id}`)
  await other(); await mac.click('.fo-ask .o button:has-text("5분만 들르기")'); const went = await on(mac, news.id); await mac.waitForSelector('.fo-bar[data-away]'); const nt = await until(async () => /들르는 중\s*[45]:/.test(await txt(mac, '.fo-bar .vis'))); const seen = await mac.evaluate(() => ['.ti', '.ck', '.btn.primary', '.vis'].every((q) => { const r = document.querySelector(`.fo-bar ${q}`)?.getBoundingClientRect(); return !!r && r.width > 20 && r.right <= innerWidth })); await shot(mac, 'fm-03_맥-들르는-중'); await mac.click('.fo-bar .btn.primary'); const home = await on(mac, bot.id)
  return { stay, t, q, back, still, memo, stay2, went, nt, seen, home, ok: seen && stay && t === '강의 슬라이드 넘기기' && /남았어요/.test(q) && !!back && still && !!memo && stay2 && !!went && !!nt && !!home }
})
await step('조용히와 단단히', async () => {
  await cfg({ ask: 'soft' }); await wait(300); await other(); const soft = await on(mac, news.id), noAsk = !(await mac.$('.fo-ask')); await mac.click('.fo-bar .ti'); const home = await on(mac, bot.id)
  await cfg({ ask: 'hard' }); await wait(300); await other(); await mac.click('.fo-ask .o button:has-text("5분만 들르기")'); const shut = await mac.locator('.fo-ask .ln .btn').isDisabled(); await shot(mac, 'fm-04_맥-단단히'); await mac.fill('.fo-ask .ln input', '마감 확인'); await mac.press('.fo-ask .ln input', 'Enter'); const went = await on(mac, news.id); await mac.click('.fo-bar .btn.primary'); await on(mac, bot.id); await cfg({ ask: 'ask' })
  await mac.click('[data-nav="today"]'); const plan = await until(async () => !!(await mac.$('.col.today'))), free = !(await mac.$('.fo-ask')); await shot(mac, 'fm-05_맥-플래너'); await mac.click('.fo-bar .ti'); await on(mac, bot.id)
  return { soft, noAsk, home, shut, went, plan, free, ok: !!soft && noAsk && !!home && shut && !!went && !!plan && free }
})
let est = (await api(`/bots/${bot.id}/todo`)).find((t) => t.title === '견적서 고치기')
const ph = await open({ width: 390, height: 844 }, true, '/')
await step('폰', async () => {
  const refuse = (await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'phone' })).status
  const look = () => ph.evaluate(() => { const b = document.querySelector('.fo-bar'), R = (x) => x.getBoundingClientRect(); return { top: R(b).top, bottom: Math.round(R(b).bottom), t: b.textContent, small: [...b.querySelectorAll('button')].filter((x) => R(x).height < 43.5).length, over: document.documentElement.scrollWidth > innerWidth, start: !!document.querySelector('[data-focus-go], [data-focus-new]') } })
  await ph.waitForSelector('.planner', { timeout: 15000 }); await ph.waitForSelector('.fo-bar'); const h = await look(), cell = await ph.evaluate(() => Math.round(document.querySelector('.planner').getBoundingClientRect().top)); await shot(ph, 'fm-10_폰-홈')
  await ph.goto(base + `/#bot=${news.id}`); await ph.waitForSelector('.th.ph'); await wait(400); const c = await look(), hdr = await ph.evaluate(() => Math.round(document.querySelector('.th.ph').getBoundingClientRect().top)), ask = !!(await ph.$('.fo-ask')), snd = await ph.evaluate(() => window.__snd); await shot(ph, 'fm-11_폰-다른-폴더')
  await ph.tap('.fo-bar .tx'); const home = await on(ph, bot.id)
  return { refuse, h, cell, c, hdr, ask, snd, home, ok: refuse === 400 && h.top === 0 && /강의 슬라이드/.test(h.t) && !h.small && !h.over && !h.start && cell >= h.bottom - 1 && /강의 슬라이드/.test(c.t) && !c.small && !c.over && !c.start && hdr >= c.bottom - 1 && hdr - c.bottom <= 12 && !ask && snd === 0 && !!home }
})
await step('마치고 고르기', async () => {
  await ph.tap('.fo-bar .ib[title="잠깐 멈춤"]'); await ph.tap('.fo-bar .btn:has-text("마치기")'); await ph.waitForSelector('.fo-endp'); await mac.waitForSelector('.fo-end'); await shot(ph, 'fm-12_폰-고르기'); await shot(mac, 'fm-06_맥-고르기')
  const p = await ph.evaluate(() => { const m = document.querySelector('.fo-endp'), r = m.getBoundingClientRect(); return { t: m.querySelector('.modal-h b').textContent, n: m.querySelectorAll('[data-choice]').length, h: Math.min(...[...m.querySelectorAll('[data-choice], .sin')].map((b) => b.getBoundingClientRect().height)), share: r.height / innerHeight, bottom: Math.round(innerHeight - r.bottom), seen: [...m.querySelectorAll('[data-choice]')].every((b) => getComputedStyle(b).color !== getComputedStyle(b).backgroundColor) } })
  const m = await mac.evaluate(() => { const r = document.querySelector('.fo-end').getBoundingClientRect(); return { right: Math.round(innerWidth - r.right), top: Math.round(r.top), chat: !!document.querySelector('.modal-ov, .ov') } })
  await ph.fill('.fo-endp .sin', '세 장까지'); await ph.tap('.fo-endp [data-choice="done"]')
  const done = await until(async () => { const l = await api(`/bots/${bot.id}/todo`); return (Array.isArray(l) ? l : []).find((t) => t.title === '강의 슬라이드 넘기기')?.done })
  const dir = join(FOLDER, '.folderbot', 'focus'), rec = await until(() => { const f = readdirSync(dir).filter((x) => x.endsWith('.jsonl')); if (!f.length) return null; const r = Object.assign({}, ...readFileSync(join(dir, f[0]), 'utf8').trim().split('\n').map((x) => JSON.parse(x))); return r.pick ? r : null })
  const rest = await until(async () => /쉬는 중/.test(await txt(mac, '.fo-bar[data-focus=rest]'))), gone = await until(async () => !(await mac.$('.fo-end'))), bright = await until(() => mac.evaluate(() => [...document.querySelectorAll('.brow')].every((x) => getComputedStyle(x).opacity === '1'))); await shot(mac, 'fm-07_맥-쉬는-중'); await mac.click('.fo-bar .btn:has-text("그만 쉬기")'); const cleared = await until(async () => !(await mac.$('.fo-bar')))
  return { p, m, done, rec, rest, gone, bright, cleared, ok: /분 집중했어요/.test(p.t) && p.n === 3 && p.h >= 44 && p.seen && p.share < 0.7 && p.bottom >= 0 && p.bottom <= 60 && m.right >= 8 && m.right <= 20 && !!done && rec?.pick === 'done' && rec.title === '강의 슬라이드 넘기기' && JSON.stringify(rec).includes('세 장까지') && !!rest && !!gone && !!bright && !!cleared }
})
await step('시작 창과 설정', async () => {
  await mac.click('[data-th-more]'); await mac.click('.menu [data-focus-new]'); await mac.waitForSelector('.fo-start'); await mac.fill('.fo-start .sin.big', '발표 연습'); const folder = await mac.$eval('.fo-start select', (x) => x.selectedOptions[0].textContent); await shot(mac, 'fm-08_맥-시작-창')
  await mac.click('.fo-start .btn.ghost'); await mac.waitForSelector('.fo-set'); await shot(mac, 'fm-09_맥-설정'); const set = await mac.evaluate(() => ({ rows: document.querySelectorAll('.fo-set .setr').length, wide: document.querySelector('.fo-set .modal-b').scrollWidth > document.querySelector('.fo-set .modal-b').clientWidth + 1 })); await mac.selectOption('.fo-set select[aria-label="집중하는 동안"]', 'clock'); const saved = await until(async () => (await api('/state')).focusCfg.tick === 'clock'); await mac.keyboard.press('Escape'); await until(async () => !(await mac.$('.fo-set')))
  await mac.click('[data-th-more]'); await mac.click('.menu [data-focus-new]'); await mac.fill('.fo-start .sin.big', '강의 슬라이드 넘기기'); const memo = await until(async () => /세 장까지/.test(await txt(mac, '.fo-start .mm'))); await mac.fill('.fo-start .sin.big', '발표 연습'); await mac.press('.fo-start .sin.big', 'Enter'); const t = await until(async () => (await txt(mac, '.fo-bar .ti')) === '발표 연습')
  await clear(); const off = await until(async () => !(await mac.$('.fo-bar')))
  return { folder, set, saved, memo, t, off, ok: /Rondo/.test(folder) && set.rows >= 14 && !set.wide && !!saved && !!memo && !!t && !!off }
})
await step('다시 붙기', async () => {
  // 앞에서 한 줄을 끝내 «완료» 로 옮겼다 — 줄 번호가 밀렸으니 다시 읽는다(옛 번호로 보내면 호스트가 409 로 막는다 · 그것도 계약)
  const stale = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'desktop' }); est = (await api(`/bots/${bot.id}/todo`)).find((t) => t.title === '견적서 고치기')
  const s2 = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'desktop' }), busy = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'desktop' })
  const fresh = await open({ width: 1000, height: 800 }, false, `/#bot=${bot.id}&s=${a.id}`); const first = await until(async () => (await txt(fresh, '.fo-bar .ti')) || null, 12), over = await fresh.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight); await shot(fresh, 'fm-13_좁은-창')
  await clear(); const off = await until(async () => !(await fresh.$('.fo-bar'))); await fresh.close()
  return { stale: stale.status, start: s2.status, busy: busy.status, first, over, off, ok: stale.status === 409 && s2.status === 200 && busy.status === 409 && first === '견적서 고치기' && !over && !!off }
})
check('화면 오류', { errs, ok: !errs.length })
await br.close(); host.kill()
console.log(ok ? 'focus OK' : 'focus FAIL')
process.exit(ok ? 0 : 1)
