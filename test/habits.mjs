// HB · 습관 (2026-12-27 Dave «습관 관리를 클릭하면 세부적으로 … 주 단위로 할지 설정하고 달성률 같은 것들도 확인할 수 있어야 해» · 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-27_습관-포커스-시안`)
// ① 맥 1440: 머리의 [습관] → 왼쪽 표(이번 주) · 오른쪽 상세 · 지난 4주로 바꾸면 «28일 중 N일» · 4주 비어 있던 것은 접혀 있다
// ② 칸을 누르면 그날이 채워지고 파일에 한 줄 · 되돌리기 · 묶음 한 번에 체크 · 13주 칸
// ③ 설정: 한 주 목표로 바꾸면 파일이 바뀌고 지난 설정이 남는다 · 새 습관 한 줄 · 지우기와 되돌리기(사람이 적은 글은 그대로)
// ④ «오늘» 화면: 누르면 채워지고, 분 습관은 [집중] 으로 시작하면 이어진 폴더로 간다
// ⑤ 좁은 창: 가로로 안 넘치고 상세가 목록 자리에 선다 · 폰 390: 표 · 시트 · 누를 것 44px · 시작 단추 없음
// 고치기 전 판(main 44927b4)에는 «습관» 보기와 /api/habits 가 없어 모두 빨갛다. `npm run qa` 에서 돈다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-'), F = '2. Projects/영어_말하기'
for (const d of ['1. Inbox', F, '3. Area/제품_Rondo', '4. Resources', '5. Archive', '.folderbot/habits']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, F, 'CLAUDE.md'), '# x\n')
const p2 = (n) => String(n).padStart(2, '0'), T = new Date(), day = (n) => { const d = new Date(T.getFullYear(), T.getMonth(), T.getDate() + n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }, today = day(0)
const FILE = join(root, '.folderbot/habits.md'), md = () => readFileSync(FILE, 'utf8')
writeFileSync(FILE, `# 습관\n\n사람이 적은 글은 그대로 남는다.\n\n- 물 마시기: 아침 · 묶음 아침 <!-- h:aa01 -->\n- 스트레칭: 아침 · 묶음 아침 <!-- h:aa02 -->\n  - 아주 작게: 목만 한 번 돌리기\n- 책 읽기: 25분 · 월화수목금토일 · 저녁 <!-- h:aa03 -->\n- 영어 말하기: 20분 · 저녁 · 폴더 영어_말하기 <!-- h:aa04 -->\n  - 왜: 회의에서 먼저 말하려고\n- 운동: 주 3번 <!-- h:aa05 -->\n- 글쓰기: 달 300분 <!-- h:aa06 -->\n- 일기 쓰기: 저녁 <!-- h:aa07 -->\n- 명상: 10분 · 아침 <!-- h:aa08 -->\n`)
const logs = []; const put = (i, h, n, every, from = 90) => { for (let k = from; k > 0; k--) if (every(k)) logs.push({ d: day(-k), h, i, n, at: '08:00' }) }
put('aa01', '물 마시기', 1, (k) => k % 5 !== 0); put('aa02', '스트레칭', 1, (k) => k % 3 !== 0); put('aa03', '책 읽기', 25, (k) => k % 2 === 0); put('aa04', '영어 말하기', 20, (k) => k % 7 < 3, 60); put('aa05', '운동', 1, (k) => k % 3 === 0); put('aa06', '글쓰기', 30, (k) => k % 4 === 0); put('aa07', '일기 쓰기', 1, (k) => k > 40 && k % 6 === 0); put('aa08', '명상', 10, (k) => k > 50 && k % 9 === 0)
writeFileSync(join(root, '.folderbot/habits/old.jsonl'), logs.map((x) => JSON.stringify(x)).join('\n') + '\n')
const own = () => { try { return readdirSync(join(root, '.folderbot/habits')).filter((x) => x !== 'old.jsonl').flatMap((x) => readFileSync(join(root, '.folderbot/habits', x), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))) } catch { return [] } }
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.HB_PORT || 7531), SHOTS = process.env.HB_SHOTS, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: F }); await api(`/bots/${bot.id}/sessions`, { name: '보는 대화' })
const { chromium } = await import('playwright-core'), br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 24) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
let ok = true; const check = (k, v) => { if (!v.ok) ok = false; console.log(`${v.ok ? 'OK  ' : 'FAIL'} ${k} ${JSON.stringify(v)}`) }
const step = async (k, f) => { try { check(k, await f()) } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 3).join(' ') }) } }
const shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const errs = [], open = async (vp, mobile, theme = 'dark', hash = '/') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(String(e))); await pg.goto(base + hash); return pg }
const mac = await open({ width: 1440, height: 900 }), hrow = (n) => mac.locator('.hb-row', { hasText: n }), txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent)), undo = (pg) => pg.click('.toast button:has-text("되돌리기")')

await step('맥 습관 보기', async () => {
  await mac.waitForSelector('.td-h .seg', { timeout: 15000 }); await mac.click('.td-h .seg button:has-text("습관")'); await mac.waitForSelector('.hb-det .big'); await shot(mac, '01_맥-습관')
  const v = await mac.evaluate(() => ({ hash: location.hash, gs: [...document.querySelectorAll('.hb-gr b')].map((x) => x.textContent), n: document.querySelectorAll('.hb-row:not(.hd)').length, big: document.querySelector('.hb-det .big').textContent, fold: document.querySelector('.hb-fd')?.textContent, heat: document.querySelectorAll('.hb-hm button').length, over: document.documentElement.scrollWidth > innerWidth, cut: [...document.querySelectorAll('.hb-row .wk, .hb-row.hd span')].filter((x) => x.scrollWidth > x.clientWidth + 1).length }))
  await mac.click('.pl-t .seg button:has-text("지난 4주")'); const four = await until(async () => { const l = await txt(mac, '.hb-row .wk'); return l.some((x) => /28일 중 \d+일/.test(x)) && l }); await shot(mac, '02_맥-지난-4주'); await mac.click('.pl-t .seg button:has-text("이번 주")')
  return { ...v, four, ok: /todo=hab/.test(v.hash) && v.gs.join() === '아침 묶음,저녁,주마다,달마다' && v.n === 6 && /28일 중 \d+일/.test(v.big) && /2개/.test(v.fold ?? '') && v.heat >= 85 && v.heat <= 91 && !v.over && !v.cut && !!four }
})
await step('칸과 되돌리기', async () => {
  const c = hrow('물 마시기').locator('.hb-dc.n'); await c.click(); const on = await until(() => own().some((l) => l.i === 'aa01' && l.d === today && l.n === 1)); const full = await until(async () => await hrow('물 마시기').locator('.hb-dc.n').count() === 0)
  await hrow('물 마시기').locator('.nn').click(); await mac.click('.hb-det .acts .btn[aria-pressed=true]'); const off = await until(async () => await hrow('물 마시기').locator('.hb-dc.n').count() === 1); await undo(mac); const back = await until(async () => await hrow('물 마시기').locator('.hb-dc.n').count() === 0)
  await mac.click('.hb-gr .btn'); const all = await until(async () => (await txt(mac, '.hb-gr .btn')).join() === '오늘 것을 다 했어요'); const heat = await until(async () => await mac.$('.hb-hm button[tabindex="0"].d'))
  return { on, full, off, back, all, ok: !!on && !!full && !!off && !!back && !!all && !!heat }
})
await step('작게 한 날', async () => { await hrow('스트레칭').locator('.nn').click(); await mac.click('.hb-det .acts .btn:has-text("작게 했어요")'); const s = await until(async () => await hrow('스트레칭').locator('.hb-dc.s').count() === 1); await shot(mac, '03_맥-작게-한-날'); return { s, ok: !!s } })
await step('설정', async () => {
  await hrow('책 읽기').locator('.nn').click(); await mac.click('.hb-det [data-t="목표"] .seg button:has-text("한 주")'); const week = await until(() => /책 읽기: 주 25분/.test(md())); const g = await until(async () => (await txt(mac, '[data-g="주마다"] .nn b')).includes('책 읽기'))
  await mac.click('.hb-det [data-t="목표"] .seg button:has-text("하루")'); await mac.click('.hb-det .dy button[aria-label="일요일"]'); const six = await until(() => /책 읽기: 25분 · 월화수목금토/.test(md()) || /책 읽기: 25분 · .*토 /.test(md())); const line = md().split('\n').find((l) => l.includes('책 읽기'))
  await mac.click('.hb-lnk[aria-expanded=false]'); await mac.fill('.hb-det [data-t="왜"] input', '잠들기 전에 화면을 멀리하려고'); await mac.press('.hb-det [data-t="왜"] input', 'Enter'); const why = await until(() => md().includes('  - 왜: 잠들기 전에 화면을 멀리하려고')); await shot(mac, '04_맥-더-정하기')
  await mac.locator('.hb-det .end').scrollIntoViewIfNeeded(); await shot(mac, '05_맥-더-정하기-아래'); const kept = md().includes('사람이 적은 글은 그대로 남는다.')
  return { week, g, six, line, why, kept, ok: !!week && !!g && !!six && !!why && kept }
})
await step('더하기와 지우기', async () => {
  await mac.click('.pl-t .btn:has-text("습관")'); await mac.fill('.hb-add input', '산책 15분 월수금 저녁'); const chips = (await txt(mac, '.hb-add .hb-chp')).join(' / '); await shot(mac, '06_맥-새-습관'); await mac.press('.hb-add input', 'Enter')
  const made = await until(() => /- 산책: 15분 · 월수금 · 저녁/.test(md())), sel = await until(async () => (await txt(mac, '.hb-det h3')).join() === '산책'); await mac.click('.hb-lnk[aria-expanded=false]'); await mac.click('.hb-det .end .danger'); const gone = await until(() => !md().includes('산책')); await undo(mac); const back = await until(() => /- 산책: 15분 · 월수금 · 저녁/.test(md())); await api('/habits', { act: 'remove', key: (await api('/habits')).rows.find((x) => x.name === '산책').key })
  return { chips, made, sel, gone, back, ok: /산책/.test(chips) && /월수금/.test(chips) && !!made && !!sel && !!gone && !!back }
})
await step('손으로 적은 습관을 고친다', async () => {   // 번호가 없던 습관에 번호가 붙어도 고르던 것이 그대로고, 적힌 글이 남는다
  writeFileSync(FILE, `${md().trimEnd()}\n- [ ] 요가·명상: 10분 · 매일 <!-- 메모 -->\n  - 왜: 허리\n  - 알림: 07:45 · 점심 먹고\n`); await mac.reload(); await mac.waitForSelector('.hb-row .nn'); await hrow('요가·명상').locator('.nn').click(); await mac.click('.hb-lnk[aria-expanded=false]')
  await mac.click('.hb-det [data-t="때"] .seg button:has-text("저녁")'); const line = await until(() => /- \[ \] 요가·명상: 10분 · 저녁 <!-- 메모 --> <!-- h:\w+ -->\n  - 왜: 허리\n  - 알림: 07:45 · 점심 먹고\n/.test(md())); await until(async () => await mac.$('.hb-det [data-t="때"] button.on:has-text("저녁"), .hb-det [data-t="때"] [aria-pressed=true]:has-text("저녁")'), 5)
  const h3 = (await txt(mac, '.hb-det h3')).join(), more = !!(await mac.$('.hb-lnk[aria-expanded=true]')); await mac.fill('.hb-det [data-t="이름"] input', '요가 · 호흡'); await mac.press('.hb-det [data-t="이름"] input', 'Enter'); const named = await until(async () => (await txt(mac, '.hb-det h3')).join() === '요가·호흡'), was = md().includes('  - 옛 이름: 요가·명상')
  await api('/habits', { act: 'remove', key: '요가·호흡' }); return { line, h3, more, named, was, ok: !!line && h3 === '요가·명상' && more && !!named && was }
})
await step('오늘 화면', async () => {
  await mac.click('.td-h .seg button:has-text("오늘")'); await mac.waitForSelector('.hb-td'); await mac.locator('.hb-td').scrollIntoViewIfNeeded(); await shot(mac, '07_맥-오늘의-습관')
  const r = mac.locator('.hb-tr', { hasText: '운동' }); await r.locator('.nm').click(); const plus = await until(() => own().some((l) => l.i === 'aa05' && l.d === today && l.n === 1)); await undo(mac); const back = await until(() => own().filter((l) => l.i === 'aa05' && l.d === today).reduce((a, l) => a + l.n, 0) === 0)
  await mac.locator('.hb-tr', { hasText: '영어 말하기' }).locator('.btn').click(); const bar = await until(async () => (await txt(mac, '.fo-bar .ti')).join()); const at = await until(() => mac.evaluate(() => /bot=/.test(location.hash) && !!document.querySelector('.composer'))); await shot(mac, '08_맥-습관으로-집중'); await api('/focus', { act: 'stop' }); await api('/focus', { act: 'pick', choice: 'stop' })
  return { plus, back, bar, at, ok: !!plus && !!back && bar === '영어 말하기' && !!at }
})
await step('좁은 창', async () => {
  await mac.setViewportSize({ width: 1000, height: 800 }); await mac.goto(base + '/#bot=orch&todo=hab'); await mac.waitForSelector('.hb-row .nn'); await shot(mac, '09_좁은-창'); const a = await mac.evaluate(() => ({ det: !!document.querySelector('.hb-det'), over: document.documentElement.scrollWidth > innerWidth, name: Math.min(...[...document.querySelectorAll('.hb-row .nn')].map((x) => x.clientWidth)) }))
  await hrow('영어 말하기').locator('.nn').click(); await mac.waitForSelector('.hb-det'); await shot(mac, '10_좁은-창-상세'); const b = await mac.evaluate(() => ({ list: !!document.querySelector('.hb-row'), over: document.documentElement.scrollWidth > innerWidth })); await mac.click('.pl-t .ib'); const back = await until(async () => !!(await mac.$('.hb-row')))
  return { a, b, back, ok: !a.det && !a.over && a.name > 90 && !b.list && !b.over && !!back }
})
await step('밝은 화면', async () => { if (!SHOTS) return { ok: true }; const lt = await open({ width: 1440, height: 900 }, false, 'light', '/#bot=orch&todo=hab'); await lt.waitForSelector('.hb-det'); await shot(lt, '11_맥-밝은-화면'); await lt.close(); return { ok: true } })
const ph = await open({ width: 390, height: 844 }, true)
const small = () => ph.evaluate(() => [...document.querySelectorAll('.hb-list button, .hb-det button:not(.hb-hm button), .hb-det input:not(.chk), .hb-det select, .pl-h button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 39.5).map((b) => `${b.className}|${b.textContent.slice(0, 12)}:${Math.round(b.getBoundingClientRect().height)}`))
await step('폰', async () => {
  await ph.waitForSelector('.mhome', { timeout: 15000 }); await ph.tap('.ncell.t-day'); await ph.tap('.pt-l:has-text("오늘 습관")'); await ph.waitForSelector('.hb-td .go'); await ph.locator('.hb-td').scrollIntoViewIfNeeded(); await shot(ph, '20_폰-오늘'); const noStart = !(await ph.$('.hb-tr .btn'))
  await ph.tap('.hb-td .go'); await ph.waitForSelector('.hb-pr[data-habit]'); await shot(ph, '21_폰-습관'); const v = await ph.evaluate(() => ({ n: document.querySelectorAll('.hb-pr[data-habit]').length, over: document.documentElement.scrollWidth > innerWidth, ttl: document.querySelector('.pl-h .ttl')?.textContent })), sm = await small()
  await ph.locator('.hb-pr', { hasText: '영어 말하기' }).locator('.nm').tap(); await ph.waitForSelector('.hb-sheet .hb-det'); await shot(ph, '22_폰-상세'); await ph.tap('.hb-lnk[aria-expanded=false]'); await ph.locator('.hb-det .end').scrollIntoViewIfNeeded(); await shot(ph, '23_폰-더-정하기')
  const d = await ph.evaluate(() => { const m = document.querySelector('.hb-sheet').getBoundingClientRect(), b = document.querySelector('.hb-sheet .modal-b'); return { bottom: Math.round(innerHeight - m.bottom), wide: b.scrollWidth > b.clientWidth + 1 } }), sd = await small()
  await ph.tap('.hb-sheet .modal-h .ib'); await until(async () => !(await ph.$('.hb-sheet'))); await ph.tap('.pl-h button[title="습관 더하기"]'); await ph.fill('.hb-add input', '산책 15분'); await shot(ph, '24_폰-새-습관'); await ph.press('.hb-add input', 'Escape'); await ph.tap('.pl-h button[title="오늘로"]'); const back = await until(async () => !!(await ph.$('.hb-td')))
  return { noStart, ...v, sm, d, sd, back, ok: noStart && v.n === 6 && !v.over && v.ttl === '습관' && !sm.length && d.bottom >= 0 && !d.wide && !sd.length && !!back }
})
check('화면 오류', { errs, ok: !errs.length })
await br.close(); host.kill(); console.log(ok ? 'habits OK' : 'habits FAIL'); process.exit(ok ? 0 : 1)
