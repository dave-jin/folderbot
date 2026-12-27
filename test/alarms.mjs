// AL · 일정 · 할 일 알림 (2026-12-27 Dave «구글 캘린더 알림을 끄고 모두 폴더봇으로») — 가짜 구글에 붙은 진짜 앱. docs/PRD.md §4.10. 실패면 exit 1.
// ① 알림 셋(일정 · 시각을 잡은 할 일 · 아침 모음)이 제때 한 번 울려 목록에 선다 ② 누르면 작은 창과 플래너 · 단추가 실제로 일을 한다
// ③ 설정: 처음 값 · 종류마다 맥/폰 · 저장 · 다른 화면에도 바로 ④ 폰: 시트 · 목록 거르기 · 가로 넘침 없음. SHOT=폴더 면 그림도 남긴다
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { FakeApi } from './fixtures/fake-google-api.mjs'
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), SHOTS = process.env.SHOT; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-al-v-'), data = tmp('fb-al-d-'), gog = tmp('fb-al-g-'), L = '1. Projects/강의_겨울특강'; writeFileSync(join(gog, 'events.json'), '[]')
for (const d of ['0. Inbox', L, '2. Area', '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), p2 = (n) => String(n).padStart(2, '0'), ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, hm = (t) => `${p2(new Date(t).getHours())}:${p2(new Date(t).getMinutes())}`
// 자정을 걸치면 «오늘» 이 바뀐다 — 넘긴 뒤에 시작한다
if (new Date().getHours() === 23 && new Date().getMinutes() >= 55) { console.log('자정을 넘기고 시작한다'); await wait(new Date().setHours(24, 0, 5, 0) - Date.now()) }
const today = ymd(new Date()), todo = join(root, L, 'todo.md'); writeFileSync(join(root, L, 'CLAUDE.md'), '# x\n'); writeFileSync(todo, `# todo\n\n## 할 일\n- [ ] 발표 자료 다듬기: 약 40분 ⏳ ${today}\n- [ ] 영수증 정리: 약 15분 ⏳ ${today}\n`)
const g = new FakeApi(), G = await g.listen()
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: tmp('fb-al-h-'), FOLDERBOT_DATA: data, CLAUDE_CONFIG_DIR: tmp('fb-al-c-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: join(process.cwd(), 'test/fixtures/stub-gog.mjs'), STUB_GOG_DIR: gog, FOLDERBOT_GOOGLE_BASE: G, FOLDERBOT_NO_KEYCHAIN: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = 7499, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' }); process.on('exit', () => host.kill())
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v; await wait(200) } return null }
const api = async (p, body) => { const r = await fetch(`${base}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ...(await r.json().catch(() => ({}))) } }
await until(() => fetch(`${base}/api/health`), 15000); await api('/bots/start', { rel: L })
const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] }), errs = []
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const open = async (vp, phone, hash = '') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') }); const pg = await cx.newPage(); pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message.slice(0, 160))); await pg.goto(`${base}/${hash}`); await pg.waitForSelector(phone ? '.app.phone' : '.side.left'); await wait(500); return pg }
const shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `al-${n}.png`) }) } }
const state = () => api('/state'), alarms = async () => (await state()).notifications.filter((n) => ['event', 'task', 'day'].includes(n.kind)), sw = (pg, label) => pg.locator(`[aria-label="${label}"]`)
const settings = async (pg, phone) => { if (phone) { await pg.evaluate(() => window.dispatchEvent(new CustomEvent('fb:settings', { detail: 'notify' }))) } else await pg.evaluate(() => window.dispatchEvent(new CustomEvent('fb:settings', { detail: 'notify' }))); await pg.waitForSelector('.nk') }
const wide = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const VP = { width: 1440, height: 1000 }, PH = { width: 390, height: 844 }
try {
  const mac = await open(VP); let ph = await open(PH, true)
  // 설정 — 캘린더를 잇기 전
  await settings(mac); ok('잇기 전에는 «두 번 울리지 않게» 를 묻지 않는다', !(await mac.$('.nk-dup')) && /이으면 울려요/.test(await mac.textContent('.nk')))
  await mac.keyboard.press('Escape')
  // 1분 안에 울릴 것 셋 — 앱이 재는 시각은 진짜 시계다
  const M = Math.ceil((Date.now() + 25_000) / 60_000) * 60_000, start = M + 10 * 60_000, iso = (t) => new Date(t).toISOString()
  g.put('me@example.com', { id: 'm1', summary: '제품 리뷰 회의', location: '회의실 B', hangoutLink: 'https://meet.google.com/abc', start: { dateTime: iso(start) }, end: { dateTime: iso(start + 3_600_000) }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] } })
  g.put('me@example.com', { id: 'm2', summary: '취소할 회의', start: { dateTime: iso(start) }, end: { dateTime: iso(start + 3_600_000) }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] } })
  g.put('kr@holiday', { id: 'h1', summary: '창립기념일', start: { date: today }, end: { date: ymd(new Date(Date.now() + 86_400_000)) } })
  writeFileSync(todo, `${readFileSync(todo, 'utf8')}- [ ] 견적서 보내기: 약 30분 ⏳ ${today} <!-- at:${hm(M)} -->\n`)
  await mac.click('.side.left .td-nav'); await mac.locator('.pl-v button', { hasText: '계획' }).click(); await mac.click('.td-cal.off .btn'); const a = mac.locator('.gc-login a.btn'); await a.waitFor()
  await fetch((await fetch(await a.getAttribute('href'), { redirect: 'manual' })).headers.get('location')); ok('캘린더를 이으면 화면이 안다', !!(await until(async () => (await state()).calOn)))
  const P = await api('/notify-prefs', { dayAt: hm(M) }); ok('모음 시각을 바꾼다', P.dayAt === hm(M), P)
  await until(async () => (await state()).calOn, 3000); await wait(2500); g.evs.get('me@example.com').get('m2').status = 'cancelled'
  // 설정 — 이은 뒤
  await settings(mac); await mac.waitForSelector('.nk-dup'); await shot(mac, '01-맥-설정')
  const kinds = await mac.$$eval('.setr.nk', (l) => l.map((r) => [r.textContent, ...[...r.querySelectorAll('[aria-checked],[aria-pressed]')].map((b) => (b.getAttribute('aria-checked') ?? b.getAttribute('aria-pressed')) === 'true' ? 'O' : '-')])), on = (t) => kinds.find((k) => k[0].startsWith(t))?.slice(1).join('')
  ok('처음 값 — 일정 · 할 일 · 모음 · 습관 · 내 답은 맥과 폰, 나머지는 맥만', ['일정', '시간을 잡은', '오늘 할 일 모음', '습관', '내 답'].every((t) => on(t) === 'OO') && ['오류', '봇 일', '루틴', '봇이 남긴', '포커스 모드'].every((t) => on(t) === 'O-'), kinds)
  await settings(ph, true); await shot(ph, '02-폰-설정'); ok('폰 설정이 가로로 넘치지 않는다', (await wide(ph)) <= 0)
  await sw(mac, '오류 · 폰').click(); ok('끄고 켠 것이 저장되고 폰 화면에도 바로 선다', !!(await until(async () => (await state()).prefs.kinds.error.phone === true)) && !!(await until(() => sw(ph, '오류 · 폰').evaluate((e) => (e.getAttribute('aria-checked') ?? e.getAttribute('aria-pressed')) === 'true'))))
  const tap = await ph.$$eval('.setr.nk .nk-sw', (l) => l.map((e) => { const r = e.getBoundingClientRect(); return Math.round(Math.min(r.width, r.height)) })); ok('폰의 켜고 끄는 단추는 손가락으로 누를 크기다', tap.length >= 18 && tap.every((x) => x >= 40), tap)
  await mac.locator('.nk-dup .btn', { hasText: '끄는 방법' }).click(); ok('끄는 방법이 펴진다', /Google Calendar/.test(await mac.textContent('.nk-dup'))); await mac.locator('.nk-dup .btn', { hasText: '껐어요' }).click(); ok('«껐어요» 뒤에는 한 줄만 남는다', !!(await until(async () => (await state()).prefs.google === 'off')) && !!(await mac.$('.nk-dup.ok')))
  await mac.evaluate(() => [...document.querySelectorAll('.nkw')].at(-1)?.scrollIntoView({ block: 'center' })); await shot(mac, '03-맥-설정-아래')
  await mac.keyboard.press('Escape'); await ph.reload(); await ph.waitForSelector('.app.phone')
  // 울린다
  ok('제때가 되기 전에는 조용하다', Date.now() >= M || !(await alarms()).length); const three = await until(async () => { const l = await alarms(); return l.length >= 3 ? l : null }, M - Date.now() + 15_000) ?? await alarms(), by = (k) => three.find((n) => n.kind === k)
  ok('셋이 제때 한 번씩 — 그사이 취소한 회의는 안 울린다', three.length === 3 && by('event')?.title === '제품 리뷰 회의' && /^10분 뒤 시작 · /.test(by('event').body) && by('task')?.title === '견적서 보내기' && by('day')?.title === '오늘 할 일 2개 · 종일 일정 1개', three)
  ok('1초 안팎으로 울린다', three.every((n) => n.t - M >= 0 && n.t - M < 6000), three.map((n) => n.t - M))
  // 목록
  await mac.click('.ib:has(.fly b:text-is("알림"))').catch(() => mac.evaluate(() => document.querySelector('.t-note')?.click())); await mac.waitForSelector('.nmodal .nrow'); await mac.locator('.nseg button', { hasText: '일정 · 할 일' }).click(); await shot(mac, '04-맥-목록'); ok('«일정 · 할 일» 만 거른다', (await mac.locator('.nmodal .nrow').count()) === 3)
  await mac.locator('.nrow', { hasText: '제품 리뷰 회의' }).click(); await mac.waitForSelector('.alcard'); await wait(600); await shot(mac, '05-맥-일정-창')
  const c = await mac.evaluate(() => ({ t: document.querySelector('.alcard').textContent, join: document.querySelector('.alcard a.btn')?.href, plan: !!document.querySelector('.pl-v'), line: getComputedStyle(document.querySelector('.alcard a.btn')).textDecorationLine })); ok('일정 창 — 장소 · 회의 링크 · 뒤에는 플래너', /회의실 B/.test(c.t) && c.join === 'https://meet.google.com/abc' && c.plan && c.line === 'none', c)
  await mac.locator('.alcard .btn', { hasText: '10분 뒤 다시' }).click(); ok('«10분 뒤 다시» 가 장부에 남는다', !!(await until(() => { const z = JSON.parse(readFileSync(join(data, 'alarms.json'), 'utf8')).snoozes; return z.length === 1 && Math.abs(z[0].at - Date.now() - 600_000) < 10_000 }))); ok('누르면 창이 닫힌다', !!(await until(async () => !(await mac.$('.alcard')))))
  // 폰 — 잠금 화면에서 눌러 들어온 셈
  const pe = await open(PH, true, `#al=${by('event').id}`); await pe.waitForSelector('.alcard'); await wait(700); await shot(pe, '06-폰-누른-뒤')
  const s = await pe.evaluate(() => { const m = document.querySelector('.alcard').getBoundingClientRect(), b = [...document.querySelectorAll('.alcard .btn')].map((e) => Math.round(e.getBoundingClientRect().height)); return { bottom: Math.round(innerHeight - m.bottom), w: Math.round(m.width), b } }); ok('폰은 아래에서 올라온 시트이고 단추가 크다', s.bottom <= 10 && s.w >= 370 && s.b.every((h) => h >= 44) && (await wide(pe)) <= 0, s)
  await pe.close(); const pt = await open(PH, true, `#al=${by('task').id}`); await pt.waitForSelector('.alcard'); await wait(500); await shot(pt, '07-폰-할일'); await pt.locator('.alcard .btn', { hasText: '끝냄' }).click()
  ok('«끝냄» 이 todo.md 의 그 줄을 끝낸다', !!(await until(() => /- \[x\] 견적서 보내기/.test(readFileSync(todo, 'utf8'))))); await pt.close()
  const again = await api('/alarms/act', { id: by('task').id, act: 'done' }); ok('이미 끝낸 것을 또 누르면 까닭을 말한다', again.status === 409 && /끝냈거나/.test(again.error), again)
  await ph.close(); ph = await open(PH, true); await ph.click('.mplan'); await ph.click('.tb[data-tab=notify]'); await ph.waitForSelector('.nmodal .nrow'); await shot(ph, '08-폰-목록'); ok('폰 목록이 가로로 넘치지 않는다', (await wide(ph)) <= 0)
  await ph.locator('.nrow', { hasText: '오늘 할 일' }).click(); await ph.waitForSelector('.alcard'); await wait(500); await shot(ph, '09-폰-모음'); ok('모음 창에 할 일이 적힌다', /창립기념일 · 발표 자료 다듬기 · 영수증 정리/.test(await ph.textContent('.alcard')))
  const ghost = await open(VP, false, '#al=n_none'); ok('없는 알림이면 창 없이 말한다', !!(await until(async () => /찾지 못했어요/.test((await ghost.locator('.toast').allTextContents()).join()), 12_000)))
  ok('그사이 더 울리지 않았다', (await alarms()).length === 3); ok('콘솔 오류 없음', !errs.length, errs)
} catch (e) { ok('검사가 끝까지 돈다', false, String(e.message).slice(0, 400)) } finally { await br.close(); host.kill() }
process.exit(bad ? 1 : 0)
